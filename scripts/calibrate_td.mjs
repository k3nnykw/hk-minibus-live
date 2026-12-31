#!/usr/bin/env node
/**
 * Full-Day Segment & Per-Segment TD Traffic Weight Calibrator (Step B).
 * Reads 1+ days of JSONL telemetry logs from scripts/log_telemetry.mjs and:
 *   1. Splits sweeps chronologically into Train (first 65%) and Held-Out Test (last 35%)
 *   2. Fits per-segment TD sensitivity weight alpha_{k,i} in T/T0 = 1 + alpha*(v0/vH - 1)
 *      across observed GPS legs (segIdx >= 1) and seq1->seq2 Scheduled deltas (segIdx === 0),
 *      comparing lag=0m vs lag=5m TD alignment and evaluating held-out Test MAE (A/B validation)
 *   3. Reports empirical free-flow SEG_MIN medians across all 43 legs
 *
 * Usage:
 *   node scripts/calibrate_td.mjs <telemetry.jsonl> [more.jsonl...]
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: node scripts/calibrate_td.mjs <telemetry.jsonl> [more.jsonl...]');
  process.exit(1);
}

const engineFile = path.resolve(import.meta.dirname, '..', 'src', 'data.js');
const code = fs.readFileSync(engineFile, 'utf8');
const ctx = {
  window: {}, console, Date, Math, Number, Array, Object, Set, Map, Promise, JSON,
  parseFloat, parseInt, isFinite, isNaN, String, Boolean, Error, RegExp, setTimeout, clearTimeout
};
ctx.window = ctx;
vm.createContext(ctx);
vm.runInContext(code, ctx);
const MB = ctx.MBData;

const sweeps = [];
for (const f of files) {
  const lines = fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean);
  for (const l of lines) sweeps.push(JSON.parse(l));
}
sweeps.sort((a, b) => a.nowMs - b.nowMs);
console.log(`Loaded ${sweeps.length} sweeps spanning ${sweeps[0]?.hkt} -> ${sweeps[sweeps.length - 1]?.hkt} HKT`);

const splitIdx = Math.max(1, Math.floor(sweeps.length * 0.65));
const train = sweeps.slice(0, splitIdx);
const holdout = sweeps.slice(splitIdx);
console.log(`Chronological split: train=${train.length} sweeps | holdout=${holdout.length} sweeps\n`);

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
function percentile(arr, p) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
}
function harmonicSpeed(tdSegs, ids) {
  if (!tdSegs) return null;
  let inv = 0, n = 0;
  for (const id of ids) {
    const v = Number(tdSegs[id]);
    if (Number.isFinite(v) && v > 0) { inv += 1 / Math.max(v, 5); n++; }
  }
  return n ? n / inv : null;
}

// Find TD segments snapshot closest to targetMs (supports lag=0m vs lag=5m alignment)
function tdAt(allSweeps, targetMs) {
  let best = null, bestDiff = Infinity;
  for (const s of allSweeps) {
    if (!s.trafficInfo || !s.trafficInfo.segments) continue;
    const d = Math.abs(s.nowMs - targetMs);
    if (d < bestDiff) { bestDiff = d; best = s.trafficInfo.segments; }
  }
  return bestDiff <= 120000 ? best : null;
}

function collectSamples(list, allSweeps, lagMs) {
  const segSamples = {}; // key -> segIdx -> [{ dtMin, vH }]
  for (const sw of list) {
    const core = (sw.results || []).filter(r => r.route === '69X' || r.route === '58');
    const ds = MB.parseSweepResults(core, { nowMs: sw.nowMs, trafficInfo: sw.trafficInfo || null, isLive: true });
    const tdSegs = lagMs ? tdAt(allSweeps, sw.nowMs + lagMs) : (sw.trafficInfo && sw.trafficInfo.segments);

    // 1. Live GPS consecutive-stop travel times (segIdx >= 1)
    for (const b of ds.buses) {
      const key = MB.laneKey(b.route, b.dir);
      const obs = b.observations || [];
      for (let i = 1; i < obs.length; i++) {
        if (obs[i].seq !== obs[i - 1].seq + 1) continue;
        const dtMin = (obs[i].ts - obs[i - 1].ts) / 60000;
        if (!(dtMin > 0.05 && dtMin < 30)) continue;
        const segIdx = obs[i - 1].seq - 1;
        const tdDef = MB.TD_SEGMENTS[key] && MB.TD_SEGMENTS[key][segIdx];
        const vH = tdDef ? harmonicSpeed(tdSegs, tdDef.ids) : null;
        ((segSamples[key] ||= {})[segIdx] ||= []).push({ dtMin, vH });
      }
    }

    // 2. First-leg (segIdx === 0) eGMB baseline delta from seq 1 -> seq 2 Scheduled trips
    // Constrained tightly around SEG_MIN[key][0] to avoid cross-trip mismatches
    for (const lane of MB.LANES) {
      const key = MB.laneKey(lane.route, lane.dir);
      const base0 = (MB.SEG_MIN[key] && MB.SEG_MIN[key][0]) || 2.0;
      const r1 = core.find(r => r.route === lane.route && r.rseq === lane.rseq && r.sseq === 1);
      const r2 = core.find(r => r.route === lane.route && r.rseq === lane.rseq && r.sseq === 2);
      const s1 = (r1?.etas || []).filter(e => e.remarks_en === 'Scheduled');
      const s2 = (r2?.etas || []).filter(e => e.remarks_en === 'Scheduled');
      if (!s1.length || !s2.length) continue;
      for (const a of s1) {
        const t0 = Date.parse(a.timestamp);
        if (!Number.isFinite(t0)) continue;
        let bestD = null, bestErr = Infinity;
        for (const b of s2) {
          const d = (Date.parse(b.timestamp) - t0) / 60000;
          if (d >= base0 * 0.5 && d <= base0 * 2.5) {
            const err = Math.abs(d - base0);
            if (err < bestErr) { bestErr = err; bestD = d; }
          }
        }
        if (bestD != null) {
          const tdDef = MB.TD_SEGMENTS[key] && MB.TD_SEGMENTS[key][0];
          const vH = tdDef ? harmonicSpeed(tdSegs, tdDef.ids) : null;
          ((segSamples[key] ||= {})[0] ||= []).push({ dtMin: bestD, vH });
          break;
        }
      }
    }
  }
  return segSamples;
}

const allBaseSamples = collectSamples(sweeps, sweeps, 0);
console.log('=== EMPIRICAL SEG_MIN MEDIANS (ALL 43 LEGS) ===');
for (const lane of MB.LANES) {
  const key = MB.laneKey(lane.route, lane.dir);
  const segs = MB.SEG_MIN[key] || [];
  const fitted = segs.map((cur, i) => {
    const arr = (allBaseSamples[key]?.[i] || []).map(x => x.dtMin);
    const med = median(arr);
    return med != null ? `${med.toFixed(1)}(n=${arr.length})` : `${cur.toFixed(1)}*`;
  });
  console.log(`  ${key}: [${fitted.join(', ')}]`);
}
console.log('');

for (const [lagLabel, lagMs] of [['lag=0m (live TD)', 0], ['lag=+5m (compensated TD)', 300000]]) {
  // Prevent train/holdout leakage: train only looks up TD snapshots within train!
  const trSamples = collectSamples(train, train, lagMs);
  const teSamples = collectSamples(holdout, holdout, lagMs);
  console.log(`=== PER-SEGMENT TD WEIGHTS (${lagLabel}, 85% deadband hinge) ===`);
  for (const key of Object.keys(MB.TD_SEGMENTS)) {
    const defs = MB.TD_SEGMENTS[key];
    for (const segStr of Object.keys(defs)) {
      const segIdx = Number(segStr);
      const tr = (trSamples[key]?.[segIdx] || []).filter(x => x.vH != null);
      const te = (teSamples[key]?.[segIdx] || []).filter(x => x.vH != null);
      if (tr.length < 10) {
        console.log(`  ${key}[${segIdx}] (${defs[segStr].label}): insufficient samples (train=${tr.length}, holdout=${te.length})`);
        continue;
      }
      const v0 = percentile(tr.map(x => x.vH), 0.85);
      const deadKmh = v0 * 0.85;
      const freeFlow = tr.filter(x => x.vH >= deadKmh).map(x => x.dtMin);
      const T0 = median(freeFlow.length >= 5 ? freeFlow : tr.map(x => x.dtMin));
      let num = 0, den = 0;
      for (const s of tr) {
        const x = s.vH >= deadKmh ? 0 : Math.min(1.2, deadKmh / Math.max(s.vH, 5) - 1);
        const y = s.dtMin / T0 - 1;
        num += x * y;
        den += x * x;
      }
      const alpha = den > 1e-4 ? Math.max(0, Math.min(1.5, num / den)) : 0;
      const maeStatic = te.length ? te.reduce((s, o) => s + Math.abs(T0 - o.dtMin), 0) / te.length : null;
      const maeWeighted = te.length ? te.reduce((s, o) => {
        const x = o.vH >= deadKmh ? 0 : Math.min(1.2, deadKmh / Math.max(o.vH, 5) - 1);
        const pred = T0 * (1 + alpha * x);
        return s + Math.abs(pred - o.dtMin);
      }, 0) / te.length : null;
      console.log(
        `  ${key}[${segIdx}] (${defs[segStr].label}): n_tr=${tr.length} n_te=${te.length} | ` +
        `T0=${T0.toFixed(2)}m v0=${v0.toFixed(1)}km/h alpha=${alpha.toFixed(2)} | ` +
        `Holdout MAE static=${maeStatic != null ? maeStatic.toFixed(2) + 'm' : 'n/a'} vs weighted=${maeWeighted != null ? maeWeighted.toFixed(2) + 'm' : 'n/a'}`
      );
    }
  }
  console.log('');
}
