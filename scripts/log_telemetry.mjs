#!/usr/bin/env node
/**
 * Full-day HK eGMB + HK TD Traffic telemetry recorder (Step B calibration dataset).
 * Polls routes 69X (2000511), 58 (2002580), and corridor probe 69 + TD irnAvgSpeed-all.xml
 * every 30s during HK service hours (05:55-00:45 HKT), appending compact JSONL rows rotated by HKT date.
 *
 * Usage:
 *   node scripts/log_telemetry.mjs [--interval 30] [--hours 24] [--until 2027-01-06T01:00:00+08:00] [--out .telemetry] [--always]
 */
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
function getArg(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] != null ? args[i + 1] : fallback;
}
const INTERVAL_S = Math.max(15, Number(getArg('--interval', '30')) || 30);
const MAX_HOURS = Number(getArg('--hours', '24')) || 24;
const UNTIL_RAW = getArg('--until', '');
const UNTIL_MS = UNTIL_RAW ? Date.parse(UNTIL_RAW) : NaN;
const OUT_DIR = getArg('--out', path.resolve(import.meta.dirname, '..', '.telemetry'));
const ALWAYS_POLL = args.includes('--always');

fs.mkdirSync(OUT_DIR, { recursive: true });

// Single-instance PID guard so repeated logon/task triggers never duplicate polling
const PID_FILE = path.join(OUT_DIR, 'logger.pid');
function isPidAlive(pid) {
  if (!Number.isFinite(pid) || pid <= 0 || pid === process.pid) return false;
  try { process.kill(pid, 0); return true; } catch (_) { return false; }
}
try {
  if (fs.existsSync(PID_FILE)) {
    const existing = Number(fs.readFileSync(PID_FILE, 'utf8').trim());
    if (isPidAlive(existing)) {
      console.log(`Telemetry logger already running (PID ${existing}); exiting.`);
      process.exit(0);
    }
  }
  fs.writeFileSync(PID_FILE, String(process.pid));
} catch (_) { /* best-effort lock */ }
function removePidFile() {
  try {
    if (fs.existsSync(PID_FILE) && Number(fs.readFileSync(PID_FILE, 'utf8').trim()) === process.pid) {
      fs.unlinkSync(PID_FILE);
    }
  } catch (_) { /* ignore */ }
}

// Relevant HK TD detector IDs across 69X, 58, and 69 corridors (Aberdeen Tunnel, Shek Pai Wan Rd, Aberdeen Praya Rd)
const TD_IDS = new Set([
  '1456','1700','1881','3498','2900',
  '1060','2404','2568','2730','3110','3712','3722','4368','5315','5348','5694','64204','725','770',
  '4781','4979','64205',
  '1062','111646','111648','111649','111650','111651','111652','163991','2076','2437','2598','2672',
  '278563','3097','3381','3450','375','4295','4304','5120','5121','5127','5216','5280','5368','5445','64206','707',
  '1862','2145','3563','3574','1944','2173','3034','2184','2847','3613','4100','4847','634'
]);

const LANES = [
  { route: '69X', dir: 'out', rseq: 1, rid: '2000511', count: 14 },
  { route: '69X', dir: 'in',  rseq: 2, rid: '2000511', count: 8 },
  { route: '58',  dir: 'out', rseq: 1, rid: '2002580', count: 14 },
  { route: '58',  dir: 'in',  rseq: 2, rid: '2002580', count: 11 }
];

async function fetchWithTimeout(url, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetch(url, { cache: 'no-store', signal: ctl.signal });
  } finally {
    clearTimeout(t);
  }
}

// Discover Route 69 (Cyberport <-> Quarry Bay via Aberdeen Tunnel) stop counts dynamically at boot
async function discoverProbe69() {
  try {
    const r = await fetchWithTimeout('https://data.etagmb.gov.hk/route/HKI/69', 8000);
    if (!r.ok) return [];
    const j = await r.json();
    const normal = (j.data || []).find(x => /normal/i.test(x.description_en || '')) || (j.data || [])[0];
    if (!normal || !normal.route_id) return [];
    const out = [];
    for (const rseq of [1, 2]) {
      const rs = await fetchWithTimeout(`https://data.etagmb.gov.hk/route-stop/${normal.route_id}/${rseq}`, 8000);
      if (!rs.ok) continue;
      const rj = await rs.json();
      const stops = (rj.data && rj.data.route_stops) || [];
      if (stops.length) {
        out.push({ route: '69', dir: rseq === 1 ? 'out' : 'in', rseq, rid: String(normal.route_id), count: stops.length });
      }
    }
    return out;
  } catch (_) {
    return [];
  }
}

function hktParts(ms) {
  const iso = new Date(ms + 8 * 3600000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19), hour: Number(iso.slice(11, 13)), min: Number(iso.slice(14, 16)) };
}

function inServiceWindow(hkt) {
  if (ALWAYS_POLL) return true;
  const mins = hkt.hour * 60 + hkt.min;
  return mins >= 355 || mins <= 45; // 05:55 - 00:45 HKT
}

function parseCorridorTd(xml) {
  if (!xml) return null;
  const dm = xml.match(/<date>([^<]*)<\/date>/i);
  const tm = xml.match(/<time>([^<]*)<\/time>/i);
  const segRe = /<segment>([\s\S]*?)<\/segment>/gi;
  const segments = {};
  let m, sum = 0, validCount = 0;
  while ((m = segRe.exec(xml))) {
    const block = m[1];
    const vm = block.match(/<valid>\s*([^<\s]+)\s*<\/valid>/i);
    if (vm && vm[1].trim().toUpperCase() !== 'Y') continue;
    const sm = block.match(/<speed>\s*([^<\s]+)\s*<\/speed>/i);
    const sp = sm ? parseFloat(sm[1]) : NaN;
    if (!Number.isFinite(sp) || sp <= 0) continue;
    sum += sp;
    validCount++;
    const idm = block.match(/<segment_id>\s*([^<\s]+)\s*<\/segment_id>/i);
    if (idm && TD_IDS.has(idm[1].trim())) segments[idm[1].trim()] = sp;
  }
  return validCount ? { date: dm ? dm[1].trim() : '', time: tm ? tm[1].trim() : '', avgKmh: Math.round((sum / validCount) * 10) / 10, validCount, segments } : null;
}

async function runSweep(allLanes) {
  const nowMs = Date.now();
  const hkt = hktParts(nowMs);
  const tasks = [];
  for (const lane of allLanes) {
    for (let s = 1; s <= lane.count; s++) {
      const url = `https://data.etagmb.gov.hk/eta/route-stop/${lane.rid}/${lane.rseq}/${s}`;
      tasks.push(
        fetchWithTimeout(url, 8000)
          .then(r => {
            if (!r.ok) throw new Error(`HTTP ${r.status}`);
            return r.json();
          })
          .then(j => {
            const genMs = j && j.generated_timestamp ? Date.parse(j.generated_timestamp) : NaN;
            return {
              route: lane.route, dir: lane.dir, rseq: lane.rseq, sseq: s,
              genMs: Number.isFinite(genMs) ? genMs : null,
              etas: (j && j.data && Array.isArray(j.data.eta))
                ? j.data.eta.map(e => ({
                    diff: e.diff,
                    timestamp: e.timestamp,
                    remarks_en: e.remarks_en || null,
                    remarks_tc: e.remarks_tc || null,
                    remarks_sc: e.remarks_sc || null
                  }))
                : []
            };
          })
          .catch(() => ({ route: lane.route, dir: lane.dir, rseq: lane.rseq, sseq: s, genMs: null, etas: [], err: 1 }))
      );
    }
  }
  const tdPromise = fetchWithTimeout('https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml', 8000)
    .then(r => (r.ok ? r.text() : ''))
    .then(parseCorridorTd)
    .catch(() => null);

  const [results, trafficInfo] = await Promise.all([Promise.all(tasks), tdPromise]);
  const coreResults = results.filter(r => r.route === '69X' || r.route === '58');
  const coreErrs = coreResults.filter(r => r.err).length;
  const errs = results.filter(r => r.err).length;
  if (coreErrs > 5) {
    console.warn(`[${hkt.date} ${hkt.time}] skipping degraded sweep (coreErrs=${coreErrs}/${coreResults.length})`);
    return;
  }
  const gpsRows = results.reduce((n, r) => n + r.etas.filter(e => !e.remarks_en && !e.remarks_tc && !e.remarks_sc).length, 0);

  const logFile = path.join(OUT_DIR, `telemetry_${hkt.date}.jsonl`);
  fs.appendFileSync(logFile, JSON.stringify({ nowMs, hkt: hkt.time, results, trafficInfo }) + '\n');
  console.log(`[${hkt.date} ${hkt.time}] sweeps=${results.length} errs=${errs} gpsRows=${gpsRows} td=${trafficInfo ? trafficInfo.time + '(' + Object.keys(trafficInfo.segments).length + ' segs)' : 'none'} -> ${path.basename(logFile)}`);
}

const stopAt = Number.isFinite(UNTIL_MS) ? UNTIL_MS : (Date.now() + MAX_HOURS * 3600000);
if (Date.now() >= stopAt) {
  console.log(`Telemetry logger past stop time (${new Date(stopAt).toISOString()}); exiting cleanly.`);
  removePidFile();
  process.exit(0);
}
const probe69 = await discoverProbe69();
const allLanes = [...LANES, ...probe69];
console.log(`Telemetry logger started (PID ${process.pid}): ${allLanes.map(l => `${l.route}_${l.rseq}(${l.count})`).join(', ')} | interval=${INTERVAL_S}s | until=${new Date(stopAt + 8 * 3600000).toISOString().slice(0, 19)} HKT | out=${OUT_DIR}`);

let running = true;
let sleepTimer = null;
let sleepResolve = null;
function interruptibleSleep(ms) {
  return new Promise(resolve => {
    if (!running) return resolve();
    sleepResolve = resolve;
    sleepTimer = setTimeout(() => { sleepTimer = null; sleepResolve = null; resolve(); }, ms);
  });
}
function requestStop() {
  running = false;
  if (sleepTimer) { clearTimeout(sleepTimer); sleepTimer = null; }
  if (sleepResolve) { const r = sleepResolve; sleepResolve = null; r(); }
}
process.on('SIGINT', requestStop);
process.on('SIGTERM', requestStop);
process.on('exit', removePidFile);

while (running && Date.now() < stopAt) {
  const hkt = hktParts(Date.now());
  if (inServiceWindow(hkt)) {
    try {
      await runSweep(allLanes);
    } catch (err) {
      console.error(`[${hkt.date} ${hkt.time}] sweep error:`, err && err.message ? err.message : err);
    }
    if (running) await interruptibleSleep(Math.min(INTERVAL_S * 1000, Math.max(0, stopAt - Date.now())));
  } else {
    console.log(`[${hkt.date} ${hkt.time}] outside HK service window (05:55-00:45 HKT), sleeping 5m...`);
    if (running) await interruptibleSleep(Math.min(300000, Math.max(0, stopAt - Date.now())));
  }
}
removePidFile();
console.log('Telemetry logger exited cleanly.');
