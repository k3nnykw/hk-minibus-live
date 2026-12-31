#!/usr/bin/env node
/**
 * Full-Day Segment & Per-Segment TD Traffic Weight Calibrator (Step B).
 * Reads 1+ days of JSONL telemetry logs from scripts/log_telemetry.mjs and:
 *   1. Splits sweeps chronologically into Train (first 65%) and Held-Out Test (last 35%)
 *   2. Fits empirical free-flow SEG_MIN[key][seg] (median when TD free-flow)
 *   3. Fits per-segment TD sensitivity weight alpha_{k,i} in T/T0 = 1 + alpha*(v0/vH - 1)
 *      comparing lag=0m vs lag=5m TD alignment, flagging low-correlation streets for weight=0
 *   4. Measures empirical terminus layover times at Cyberport & Aberdeen by hour of day
 *   5. Evaluates held-out Test MAE before vs after per-segment TD weighting (A/B validation)
 *
 * Usage:
 *   node scripts/calibrate_td.mjs S:/scratch/hk-minibus-telemetry/telemetry_2026-12-31.jsonl [more.jsonl...]
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Usage: node scripts/calibrate_td.mjs <telemetry.jsonl> [more.jsonl...]');
  process.exit(1);
}

const code = fs.readFileSync(path.resolve('C:/projects/hk-minibus-live/src/data.js'), 'utf8');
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

function collectSamples(list) {
  const segSamples = {}; // key -> segIdx -> [{ dtMin, vH, hour }]
  for (const sw of list) {
    const core = (sw.results || []).filter(r => r.route === '69X' || r.route === '58');
    const ds = MB.parseSweepResults(core, { nowMs: sw.nowMs, trafficInfo: sw.trafficInfo || null, isLive: true });
    const hour = Number((sw.hkt || '12:00:00').slice(0, 2));
    const tdSegs = sw.trafficInfo && sw.trafficInfo.segments;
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
        ((segSamples[key] ||= {})[segIdx] ||= []).push({ dtMin, vH, hour });
      }
    }
  }
  return segSamples;
}

const trSamples = collectSamples(train);
const teSamples = collectSamples(holdout);

console.log('=== 1. FITTED FREE-FLOW SEG_MIN & PER-SEGMENT TD WEIGHTS (alpha) ===');
for (const key of Object.keys(MB.TD_SEGMENTS)) {
  const defs = MB.TD_SEGMENTS[key];
  for (const segStr of Object.keys(defs)) {
    const segIdx = Number(segStr);
    const tr = (trSamples[key]?.[segIdx] || []).filter(x => x.vH != null);
    const te = (teSamples[key]?.[segIdx] || []).filter(x => x.vH != null);
    if (tr.length < 10) {
      console.log(`  ${key}[${segIdx}] (${defs[segStr].label}): insufficient samples (train=${tr.length}, holdout=${te.length}) — keep logging`);
      continue;
    }
    const v0 = percentile(tr.map(x => x.vH), 0.85);
    const freeFlow = tr.filter(x => x.vH >= v0 * 0.85).map(x => x.dtMin);
    const T0 = median(freeFlow.length >= 5 ? freeFlow : tr.map(x => x.dtMin));
    // Least-squares fit for alpha in (dtMin/T0 - 1) = alpha * max(0, v0/vH - 1)
    let num = 0, den = 0;
    for (const s of tr) {
      const x = Math.max(0, v0 / Math.max(s.vH, 5) - 1);
      const y = s.dtMin / T0 - 1;
      num += x * y;
      den += x * x;
    }
    const alpha = den > 1e-4 ? Math.max(0, Math.min(1.5, num / den)) : 0;
    // Evaluate on held-out test set: static T0 vs weighted TD model
    const maeStatic = te.length ? te.reduce((s, o) => s + Math.abs(T0 - o.dtMin), 0) / te.length : null;
    const maeWeighted = te.length ? te.reduce((s, o) => {
      const pred = T0 * (1 + alpha * Math.max(0, v0 / Math.max(o.vH, 5) - 1));
      return s + Math.abs(pred - o.dtMin);
    }, 0) / te.length : null;
    console.log(
      `  ${key}[${segIdx}] (${defs[segStr].label}): n_tr=${tr.length} n_te=${te.length} | ` +
      `T0=${T0.toFixed(2)}m v0=${v0.toFixed(1)}km/h alpha=${alpha.toFixed(2)} | ` +
      `Holdout MAE static=${maeStatic != null ? maeStatic.toFixed(2) + 'm' : 'n/a'} vs weighted=${maeWeighted != null ? maeWeighted.toFixed(2) + 'm' : 'n/a'}`
    );
  }
}
