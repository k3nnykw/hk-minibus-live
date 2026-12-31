#!/usr/bin/env node
/**
 * Deterministic Offline A/B Backtest Harness for HK Minibus Live Pure-GPS Engine.
 * Evaluates any src/data.js file against recorded JSONL telemetry sweeps and reports:
 *   - Direct GPS ETA accuracy across all 47 stops + Route 58 & 69X at Phase 2 (MAE, bias, P90)
 *   - Live terminus GPS anchoring error (turnaround & loop vs eGMB's own terminus ETA)
 *   - Structural health: stitching inversions, false slowZones, downstream pollution, stalled flags, pos clamp rate
 *
 * Usage:
 *   node scripts/backtest.mjs <sweeps.jsonl> [--engine src/data.js] [--compare <baseline_data.js>]
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const args = process.argv.slice(2);
const logPath = args[0];
if (!logPath) {
  console.error('Usage: node scripts/backtest.mjs <sweeps.jsonl> [--engine src/data.js] [--compare <baseline_data.js>]');
  process.exit(1);
}
function getArg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] != null ? args[i + 1] : fallback;
}
const defaultEngine = path.resolve(import.meta.dirname, '..', 'src', 'data.js');
const enginePath = getArg('--engine', defaultEngine);
const comparePath = getArg('--compare', null);

function loadEngine(filePath) {
  const code = fs.readFileSync(filePath, 'utf8');
  const ctx = {
    window: {}, console, Date, Math, Number, Array, Object, Set, Map, Promise, JSON,
    parseFloat, parseInt, isFinite, isNaN, String, Boolean, Error, RegExp, setTimeout, clearTimeout
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx.MBData;
}

function pickStuckBaseline(history, nowMs) {
  const snaps = history.filter(s => s && Number.isFinite(s.polledMs) && (nowMs - s.polledMs) >= 0 && (nowMs - s.polledMs) <= 180000);
  if (!snaps.length) return null;
  const eligible = snaps.filter(s => (nowMs - s.polledMs) >= 35000);
  if (eligible.length) return eligible.reduce((a, b) => (b.polledMs > a.polledMs ? b : a));
  return snaps.reduce((a, b) => (b.polledMs < a.polledMs ? b : a));
}

function quantile(arr, q) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}

function mean(arr) {
  return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;
}

function sumSegs(MB, key, fromIdx, toIdx, tdTraffic) {
  const segs = MB.SEG_MIN[key] || [];
  const lm = tdTraffic && tdTraffic.legMultipliers ? tdTraffic.legMultipliers[key] : null;
  let total = 0;
  for (let i = fromIdx; i < Math.min(toIdx, segs.length); i++) {
    const ratio = lm && lm[i] ? lm[i].ratio : 1;
    total += (segs[i] || 1.2) * ratio;
  }
  return total;
}

function evaluateEngine(MB, sweeps) {
  const history = [];
  let mem = {};
  let prevDs = null;
  const runs = [];

  let inversions = 0;
  let totalSlowZones = 0;
  let falseSlowZones = 0;
  let totalStalled = 0;
  let totalBuses = 0;
  let clampedPos = 0;
  const turnTermGaps = [];
  const loopEndErrs = [];
  let pollutedDirectEvals = 0;

  // Empirical reference leg times (Cyberport->P2 = 2.5m, 69X_2 full return = 20.4m)
  const REF_CYB_TO_P2 = 2.5;
  const REF_69X_RET = 20.4;

  for (const sw of sweeps) {
    const coreResults = (sw.results || []).filter(r => r.route === '69X' || r.route === '58');
    const trafficInfo = sw.trafficInfo || (sw.ds && sw.ds.trafficSummary) || null;
    const baseDs = pickStuckBaseline(history, sw.nowMs);
    const ds = MB.parseSweepResults(coreResults, {
      nowMs: sw.nowMs,
      prevDataset: baseDs,
      trafficInfo,
      isLive: true
    });
    mem = MB.updateTerminusMemory(mem, prevDs, ds, sw.nowMs);
    ds.terminusMemory = mem;
    prevDs = ds;
    history.push(ds);
    while (history.length > 8) history.shift();

    const tdOkRoutes = new Set(
      Object.entries((ds.tdTraffic && ds.tdTraffic.routeCorridors) || {})
        .filter(([, v]) => v && v.level === 'ok').map(([k]) => k)
    );
    for (const z of (ds.slowZones || [])) {
      totalSlowZones++;
      if (!z.source && tdOkRoutes.has(z.route)) falseSlowZones++;
    }

    // Check bus-order inversions per lane (higher pos must not have later arrival at a shared stop)
    for (const lane of MB.LANES) {
      const lb = ds.buses.filter(b => b.route === lane.route && b.dir === lane.dir).sort((a, b) => b.pos - a.pos);
      for (let i = 0; i < lb.length; i++) {
        for (let j = i + 1; j < lb.length; j++) {
          const obsA = lb[i].observations || [];
          const obsB = lb[j].observations || [];
          for (const oa of obsA) {
            const ob = obsB.find(o => o.seq === oa.seq);
            if (ob && oa.ts > ob.ts + 15000) {
              inversions++;
              break;
            }
          }
        }
      }
    }

    for (const b of ds.buses) {
      totalBuses++;
      if (b.stalled) totalStalled++;
      const frac = b.pos - Math.floor(b.pos);
      if (frac <= 0.125 || frac >= 0.875) clampedPos++;
    }

    for (const lane of MB.LANES) {
      const stops = MB.STOPS[MB.laneKey(lane.route, lane.dir)];
      const gpsZones = (ds.slowZones || []).filter(z => !z.source && z.route === lane.route && z.dir === lane.dir);
      if (!gpsZones.length) continue;
      for (let tIdx = 1; tIdx < stops.length; tIdx++) {
        if (gpsZones.some(z => z.segStart < tIdx)) continue;
        const arrs = MB.getStopArrivals(ds, lane.route, lane.dir, tIdx);
        for (const a of arrs) {
          if (a.role === 'direct' && /Slow/i.test(a.confLabel)) pollutedDirectEvals++;
        }
      }
    }

    for (const b of ds.buses) {
      if (b.route === '69X' && b.dir === 'in') {
        const termObs = (b.observations || []).find(o => o.seq === 8);
        if (termObs) {
          const ev = MB.evaluateBusForStop(b, '69X', 'out', 3, ds.tdTraffic);
          const obsTermMin = Number.isFinite(termObs.remMin) ? termObs.remMin : Math.max(0, (termObs.ts - sw.nowMs) / 60000);
          if (ev) turnTermGaps.push(ev.sortMin - (obsTermMin + REF_CYB_TO_P2 + 2.5));
        }
      }
      if (b.route === '69X' && b.dir === 'out' && b.pos > 3) {
        const endObs = (b.observations || []).find(o => o.seq === 14);
        if (endObs) {
          const ev = MB.evaluateBusForStop(b, '69X', 'out', 3, ds.tdTraffic);
          const obsEndMin = Number.isFinite(endObs.remMin) ? endObs.remMin : Math.max(0, (endObs.ts - sw.nowMs) / 60000);
          const tdRetExtra = Math.max(0, sumSegs(MB, '69X_2', 0, 7, ds.tdTraffic) - sumSegs(MB, '69X_2', 0, 7, null));
          if (ev) loopEndErrs.push(ev.sortMin - (obsEndMin + REF_69X_RET + tdRetExtra + REF_CYB_TO_P2 + 4.5));
        }
      }
    }

    runs.push({ sw, ds });
  }

  // Empirical direct-arrival backtest across ALL stops on 69X_1, 69X_2, 58_1, 58_2
  const directErrsAll = [];
  const directErrs58P2 = [];
  const directErrs69P2 = [];
  const isLiveZero = (e) => e && !e.remarks_en && !e.remarks_tc && !e.remarks_sc &&
    e.diff != null && e.diff !== '' && Number(e.diff) === 0;

  for (const lane of MB.LANES) {
    for (let s = 2; s <= lane.count; s++) {
      for (let i = 1; i < runs.length; i++) {
        const curEtas = (runs[i].sw.results || []).find(r => r.route === lane.route && r.rseq === lane.rseq && r.sseq === s)?.etas || [];
        const prevEtas = (runs[i - 1].sw.results || []).find(r => r.route === lane.route && r.rseq === lane.rseq && r.sseq === s)?.etas || [];
        if (!curEtas.some(isLiveZero) || prevEtas.some(isLiveZero)) continue;
        const arrMs = runs[i].sw.nowMs;
        for (let j = Math.max(0, i - 10); j < i; j++) {
          const actualMin = (arrMs - runs[j].sw.nowMs) / 60000;
          if (actualMin < 0.3 || actualMin > 8) continue;
          const direct = MB.getStopArrivals(runs[j].ds, lane.route, lane.dir, s - 1).filter(a => a.role === 'direct');
          if (!direct.length) continue;
          const best = direct.reduce((a, b) => (Math.abs(a.sortMin - actualMin) < Math.abs(b.sortMin - actualMin) ? a : b));
          if (Math.abs(best.sortMin - actualMin) > 4) continue;
          const err = best.sortMin - actualMin;
          directErrsAll.push(err);
          if (lane.route === '58' && lane.rseq === 1 && s === 5) directErrs58P2.push(err);
          if (lane.route === '69X' && lane.rseq === 1 && s === 4) directErrs69P2.push(err);
        }
      }
    }
  }

  return {
    sweeps: sweeps.length,
    directAllCount: directErrsAll.length,
    directAllMAE: mean(directErrsAll.map(Math.abs)),
    directAllBias: mean(directErrsAll),
    directAllP90: quantile(directErrsAll.map(Math.abs), 0.9),
    direct58P2Count: directErrs58P2.length,
    direct58P2MAE: mean(directErrs58P2.map(Math.abs)),
    direct69P2Count: directErrs69P2.length,
    direct69P2MAE: mean(directErrs69P2.map(Math.abs)),
    turn69MAE: mean(turnTermGaps.map(Math.abs)),
    turn69Bias: mean(turnTermGaps),
    loop69MAE: mean(loopEndErrs.map(Math.abs)),
    loop69Bias: mean(loopEndErrs),
    inversions,
    totalSlowZones,
    falseSlowZones,
    pollutedDirectEvals,
    totalStalled,
    clampRatePct: totalBuses ? (100 * clampedPos / totalBuses) : 0
  };
}

const rawLines = fs.readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean);
const sweeps = rawLines.map(l => JSON.parse(l));
const fmt = (v, u = '') => (v == null ? 'n/a' : `${v.toFixed(2)}${u}`);

function printMetrics(label, m) {
  console.log(`\n=== ${label} (${m.sweeps} sweeps) ===`);
  console.log(`  Direct GPS (all 47 stops, n=${m.directAllCount}): MAE=${fmt(m.directAllMAE,'m')} | Bias=${fmt(m.directAllBias,'m')} | P90=${fmt(m.directAllP90,'m')}`);
  console.log(`  Direct GPS (58 @ Phase 2, n=${m.direct58P2Count}): MAE=${fmt(m.direct58P2MAE,'m')}`);
  console.log(`  Direct GPS (69X @ Phase 2, n=${m.direct69P2Count}): MAE=${fmt(m.direct69P2MAE,'m')}`);
  console.log(`  69X Turnaround vs live eGMB term:   MAE=${fmt(m.turn69MAE,'m')} | Bias=${fmt(m.turn69Bias,'m')}`);
  console.log(`  69X Full-Loop vs live eGMB CWB:     MAE=${fmt(m.loop69MAE,'m')} | Bias=${fmt(m.loop69Bias,'m')}`);
  console.log(`  Stitching bus-order inversions:     ${m.inversions}`);
  console.log(`  Slow zones (false / total):         ${m.falseSlowZones} / ${m.totalSlowZones}`);
  console.log(`  Downstream-polluted direct evals:   ${m.pollutedDirectEvals}`);
  console.log(`  Cross-poll stalled flags:           ${m.totalStalled}`);
  console.log(`  Position hard-clamp rate:           ${fmt(m.clampRatePct,'%')}`);
}

const mMain = evaluateEngine(loadEngine(enginePath), sweeps);
if (comparePath) {
  const mBase = evaluateEngine(loadEngine(comparePath), sweeps);
  printMetrics(`BASELINE (${path.basename(comparePath)})`, mBase);
  printMetrics(`CANDIDATE (${path.basename(enginePath)})`, mMain);
} else {
  printMetrics(`ENGINE (${path.basename(enginePath)})`, mMain);
}
