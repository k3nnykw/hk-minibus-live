import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

function loadDataModule() {
  const code = fs.readFileSync(path.join(ROOT, 'src', 'data.js'), 'utf8');
  const ctx = {
    window: {}, console, Date, Math, Number, Array, Object, Set, Map, Promise,
    parseFloat, parseInt, isFinite, AbortController, setTimeout, clearTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  assert.ok(ctx.window.MBData, 'window.MBData must be exported');
  return ctx.window.MBData;
}

test('STOPS contains all 47 real eGMB stops across 69X_1, 69X_2, 58_1, 58_2 with valid WGS84 coords', () => {
  const MB = loadDataModule();
  assert.equal(MB.STOPS['69X_1'].length, 14);
  assert.equal(MB.STOPS['69X_2'].length, 8);
  assert.equal(MB.STOPS['58_1'].length, 14);
  assert.equal(MB.STOPS['58_2'].length, 11);
  for (const [k, list] of Object.entries(MB.STOPS)) {
    for (const s of list) {
      assert.ok(s.lat > 22.24 && s.lat < 22.29, `${k} stop ${s.seq} lat out of HK Island South/West bounds`);
      assert.ok(s.lon > 114.11 && s.lon < 114.19, `${k} stop ${s.seq} lon out of HK Island South/West bounds`);
    }
  }
  // Privacy invariant: no residential tower names in public repo stop definitions
  const rawSrc = fs.readFileSync(path.join(ROOT, 'src', 'data.js'), 'utf8');
  assert.ok(!/south\s+tower/i.test(rawSrc), 'Must not include personal residential tower names in public repo');
});

test('ROAD_GEOM contains road-snapped polylines for all 4 directions', () => {
  const MB = loadDataModule();
  for (const k of ['69X_1', '69X_2', '58_1', '58_2']) {
    assert.ok(Array.isArray(MB.ROAD_GEOM[k]), `Missing ROAD_GEOM[${k}]`);
    assert.ok(MB.ROAD_GEOM[k].length >= 30, `ROAD_GEOM[${k}] should be road-snapped (>=30 pts)`);
  }
});

test('Pure-GPS inference strictly discards Scheduled / 未開出 / 未开出 timetable ghosts', () => {
  const MB = loadDataModule();
  assert.equal(typeof MB.parseSweepResults, 'function', 'MBData.parseSweepResults must exist');
  const nowIso = '2026-12-27T18:25:15+08:00';
  const results = [
    {
      route: '69X', dir: 'out', rseq: 1, sseq: 4,
      etas: [
        { diff: 9, timestamp: '2026-12-27T18:34:00+08:00', remarks_en: 'Scheduled', remarks_tc: '未開出', remarks_sc: '未开出' },
        { diff: 16, timestamp: '2026-12-27T18:41:00+08:00', remarks_en: null, remarks_tc: '未開出', remarks_sc: null },
        { diff: 26, timestamp: '2026-12-27T18:51:00+08:00', remarks_en: null, remarks_tc: null, remarks_sc: '未开出' }
      ]
    }
  ];
  const ds = MB.parseSweepResults(results, { nowMs: Date.parse(nowIso) });
  assert.equal(ds.buses.length, 0, 'Zero scheduled rows may appear as real GPS buses');
  assert.equal('ignoredScheduledHome' in ds, false, 'No timetable-guess counters should be emitted');
  assert.equal('homeTimetableClaim' in ds, false, 'No timetable-guess claims should be emitted');

  const mixed = MB.parseSweepResults([
    {
      route: '58', dir: 'out', rseq: 1, sseq: 5,
      etas: [
        { diff: 4, timestamp: '2026-12-27T18:29:00+08:00', remarks_en: null, remarks_tc: null, remarks_sc: null },
        { diff: 9, timestamp: '2026-12-27T18:34:00+08:00', remarks_en: 'Scheduled', remarks_tc: '未開出', remarks_sc: '未开出' },
        { diff: 16, timestamp: '2026-12-27T18:41:00+08:00', remarks_en: null, remarks_tc: '未開出', remarks_sc: null }
      ]
    }
  ], { nowMs: Date.parse(nowIso) });
  assert.equal(mixed.buses.length, 1, 'Mixed payload must keep ONLY the real GPS bus');
  assert.equal(mixed.buses[0].route, '58');
  assert.equal(mixed.buses[0].dir, 'out');
  assert.equal(mixed.buses[0].firstDiff, 4);
});

test('Pure-GPS inference detects real GPS buses, rush-hour bunching (<=90s), and segment slowdowns', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-27T18:25:15+08:00');
  const iso = (sec) => new Date(base + sec * 1000).toISOString();
  const results = [
    // Two 58 inbound buses bunched 28 seconds apart at seq 6 (Info Cres), plus a 4m46s slow stretch from seq 9 -> seq 10
    { route: '58', dir: 'in', rseq: 2, sseq: 5, etas: [] },
    {
      route: '58', dir: 'in', rseq: 2, sseq: 6,
      etas: [
        { diff: 0, timestamp: iso(27), remarks_en: null, remarks_tc: null, remarks_sc: null },
        { diff: 1, timestamp: iso(55), remarks_en: null, remarks_tc: null, remarks_sc: null }
      ]
    },
    {
      route: '58', dir: 'in', rseq: 2, sseq: 9,
      etas: [
        { diff: 2, timestamp: iso(147), remarks_en: null, remarks_tc: null, remarks_sc: null },
        { diff: 3, timestamp: iso(176), remarks_en: null, remarks_tc: null, remarks_sc: null }
      ]
    },
    {
      route: '58', dir: 'in', rseq: 2, sseq: 10,
      etas: [
        { diff: 7, timestamp: iso(433), remarks_en: null, remarks_tc: null, remarks_sc: null },
        { diff: 8, timestamp: iso(462), remarks_en: null, remarks_tc: null, remarks_sc: null }
      ]
    }
  ];
  const ds = MB.parseSweepResults(results, { nowMs: base });
  const in58 = ds.buses.filter(b => b.route === '58' && b.dir === 'in');
  assert.equal(in58.length, 2, 'Should detect both bunched 58 inbound GPS buses');
  assert.ok(in58.every(b => b.bunched === true), 'Both buses within 28s must be flagged bunched=true');
  assert.ok(ds.slowZones.some(z => z.route === '58' && z.dir === 'in'), 'Should detect slow segment when live delta greatly exceeds baseline');
});

test('Cross-poll stuck-bus detection flags a bus whose ETA does not drop across polls', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-27T18:25:00+08:00');
  const mk = (ts, diff) => [{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [{ diff, timestamp: new Date(ts + diff * 60000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
  }];
  const prev = MB.parseSweepResults(mk(t0, 4), { nowMs: t0 });
  // 50 seconds later, bus is STILL reporting 4 min at the exact same stop!
  const curr = MB.parseSweepResults(mk(t0 + 50000, 4), { nowMs: t0 + 50000, prevDataset: prev });
  assert.equal(curr.buses.length, 1);
  assert.equal(curr.buses[0].slow, true, 'Bus stalled across polls should be flagged slow=true');
});

test('busLatLon projects accurately between consecutive stops along ROAD_GEOM', () => {
  const MB = loadDataModule();
  // 69X_2 idx 0 is Causeway Bay (~22.2807), idx 1 is Ocean Court (~22.2476)
  const llStart = MB.busLatLon({ route: '69X', dir: 'in', pos: 0.0 });
  const llMid   = MB.busLatLon({ route: '69X', dir: 'in', pos: 0.95 });
  assert.ok(llStart[0] > 22.275, 'pos=0.0 on 69X_2 must be near Causeway Bay');
  assert.ok(llMid[0] < 22.255, 'pos=0.95 on 69X_2 must be south of Aberdeen Tunnel near Ocean Court');
});

test('getRouteAlert returns concise shortBody and never leaks stale Tin Wan text when no slow zone exists', () => {
  const MB = loadDataModule();
  const ds = {
    polledAt: 'Live · 19:00 HKT', isLive: true,
    slowZones: [],
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 2.5, bunched: false, slow: false, where: 'Near Aberdeen', raw: '' }
    ]
  };
  const al69 = MB.getRouteAlert(ds, '69X', 'out', 3);
  assert.equal(al69.kind, 'warn');
  assert.ok(al69.shortBody && al69.shortBody.length > 5, 'Alert must include shortBody');
  assert.ok(!/Tin Wan/i.test(al69.title), 'Non-slow alert must not mention Tin Wan');
});

function loadAppModule({ search = '', hash = '' } = {}) {
  const store = new Map();
  const location = { search, hash, pathname: '/' };
  let replacedUrl = null;
  const localStorage = {
    getItem: k => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => { store.set(k, String(v)); },
    removeItem: k => { store.delete(k); }
  };
  const history = { replaceState: (_s, _t, url) => { replacedUrl = url; location.hash = ''; } };
  const window = { location, history, localStorage, innerWidth: 1024, addEventListener() {}, MBData: null };
  const stage = {
    innerHTML: '',
    parentNode: null,
    classList: { toggle() {}, add() {}, remove() {} },
    querySelector() { return null; }
  };
  const doc = {
    hidden: false,
    documentElement: { dataset: {} },
    body: { classList: { toggle() {} } },
    querySelectorAll() { doc.__queryCount++; return []; },
    getElementById(id) { return id === 'appStage' ? stage : null; },
    addEventListener() {},
    createElement() { return { className: '', id: '', innerHTML: '', setAttribute() {} }; },
    __queryCount: 0,
    __stage: stage
  };
  const navigator = { onLine: true };
  const ctx = {
    window, document: doc, navigator, console, Date, Math, Number, Array, Object, Set, Map, Promise,
    parseFloat, parseInt, isFinite, URLSearchParams, decodeURIComponent, String, JSON
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'data.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8'), ctx);
  assert.ok(ctx.window.MBApp, 'window.MBApp must be exported');
  return { MB: ctx.window.MBApp, store, location, window, document: doc, getReplacedUrl: () => replacedUrl };
}

test('Multi-stop parseSweepResults keeps b.pos anchored to firstSeq and uses live observation ETA', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-27T18:25:15+08:00');
  const iso = (sec) => new Date(base + sec * 1000).toISOString();
  const results = [
    {
      route: '58', dir: 'out', rseq: 1, sseq: 5,
      etas: [{ diff: 2, timestamp: iso(0), remarks_en: null, remarks_tc: null, remarks_sc: null }]
    },
    {
      route: '58', dir: 'out', rseq: 1, sseq: 8,
      etas: [{ diff: 4, timestamp: iso(120), remarks_en: null, remarks_tc: null, remarks_sc: null }]
    }
  ];
  const ds = MB.parseSweepResults(results, { nowMs: base });
  assert.equal(ds.buses.length, 1);
  const b = ds.buses[0];
  assert.equal(b.firstSeq, 5);
  assert.ok(b.pos >= 3 && b.pos < 4, `b.pos must stay anchored between seq 4-5 (base 3), got ${b.pos}`);
  assert.equal(b.observations.length, 2);
  assert.equal(b.observations[1].seq, 8);

  // Target stop index 7 => seq 8: exact live observation diff used directly
  const arrExact = MB.getStopArrivals(ds, '58', 'out', 7);
  assert.equal(arrExact.length, 1);
  assert.equal(arrExact[0].role, 'direct');
  assert.equal(arrExact[0].sortMin, 4, 'Exact live observation diff must be used directly');

  // Target stop index 9 => seq 10: anchor from seq 8 (index 7) + calibrated baseline segs 7..8
  const expectedAnchored = 4 + MB.SEG_MIN['58_1'][7] + MB.SEG_MIN['58_1'][8];
  const arrAnchored = MB.getStopArrivals(ds, '58', 'out', 9);
  assert.equal(arrAnchored.length, 1);
  assert.ok(Math.abs(arrAnchored[0].sortMin - expectedAnchored) < 1e-9, `anchored ETA should be ${expectedAnchored}, got ${arrAnchored[0].sortMin}`);
});

test('parseSweepResults rejects null and empty diff values without fabricating ghost buses', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-27T18:25:15+08:00');
  const ts = new Date(base).toISOString();
  const results = [
    {
      route: '58', dir: 'out', rseq: 1, sseq: 5,
      etas: [
        { diff: null, timestamp: ts, remarks_en: null, remarks_tc: null, remarks_sc: null },
        { diff: '', timestamp: ts, remarks_en: null, remarks_tc: null, remarks_sc: null }
      ]
    }
  ];
  const ds = MB.parseSweepResults(results, { nowMs: base });
  assert.equal(ds.buses.length, 0, 'null/empty diff must not coerce to 0-min phantom buses');
});

test('Cross-poll stuck bus lowers confidence in evaluateBusForStop and warns in getRouteAlert', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-27T18:25:00+08:00');
  const mk = (ts, diff) => [{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [{ diff, timestamp: new Date(ts + diff * 60000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
  }];
  const prev = MB.parseSweepResults(mk(t0, 2), { nowMs: t0 });
  const curr = MB.parseSweepResults(mk(t0 + 50000, 2), { nowMs: t0 + 50000, prevDataset: prev });
  assert.equal(curr.buses.length, 1);
  const b = curr.buses[0];
  assert.equal(b.stalled, true);
  assert.equal(b.slow, true);

  const ev = MB.evaluateBusForStop(b, '58', 'out', 5);
  assert.ok(ev);
  assert.equal(ev.role, 'direct');
  assert.equal(ev.conf, 'med');
  assert.match(ev.confLabel, /Stuck/);
  assert.match(ev.why, /stuck in traffic/i);
  assert.match(ev.why, /ETA has not dropped/i);

  const al = MB.getRouteAlert(curr, '58', 'out', 5);
  assert.equal(al.kind, 'warn');
  assert.match(al.title, /stuck in traffic/i);
  assert.ok(al.shortBody && al.shortBody.length > 5);
  assert.notEqual(al.title, 'Running normally');

  const evTurn = MB.evaluateBusForStop(b, '58', 'in', 0);
  assert.ok(evTurn);
  assert.equal(evTurn.role, 'turnaround');
  assert.equal(evTurn.conf, 'low');
  assert.match(evTurn.confLabel, /Stuck/);
  assert.match(evTurn.why, /stuck in traffic/i);
});

test('#gmaps_key hash import strips hash, keeps modal closed when key exists, and normalizes stops', () => {
  const imported = loadAppModule({ search: '', hash: '#gmaps_key=TEST_KEY_123' });
  assert.equal(imported.store.get('mb_gmaps_key'), 'TEST_KEY_123');
  assert.equal(imported.store.get('mb_map_provider'), 'google');
  assert.equal(imported.MB.state.mapProvider, 'google');
  assert.equal(imported.MB.state.showGmapsModal, false, 'Modal must stay closed when a key is imported');
  assert.equal(imported.getReplacedUrl(), '/', 'Hash must be stripped from address bar');
  imported.MB.setMapProvider('esri', { skipRender: true });
  imported.MB.setMapProvider('google', { skipRender: true });
  assert.equal(imported.MB.state.showGmapsModal, false, 'Saved key must prevent modal auto-open');

  const defaults = loadAppModule({ search: '', hash: '' });
  assert.equal(defaults.MB.state.mapProvider, 'google', 'Built-in public browser key defaults map provider to Google Maps');
  assert.equal(defaults.MB.state.showGmapsModal, false, 'Default Google Maps boot keeps modal closed');
  assert.ok(defaults.MB.getGoogleMapsKey().startsWith('AIza'), 'Default key falls back to built-in public browser key');
  assert.equal(defaults.MB.getCustomGoogleMapsKey(), '', 'No custom localStorage override by default');

  const queryPop = loadAppModule({ search: '?gmaps=1', hash: '' });
  assert.equal(queryPop.MB.state.showGmapsModal, true, 'Only ?gmaps=1 opens modal on initial boot');
  queryPop.MB.setMapProvider('esri', { skipRender: true });
  assert.equal(queryPop.MB.getMapProvider(), 'esri', 'Explicit Esri choice persists over built-in Google default');
  queryPop.MB.setGoogleMapsKey('SAVED_KEY');
  assert.equal(queryPop.MB.getCustomGoogleMapsKey(), 'SAVED_KEY');
  assert.equal(queryPop.MB.getGoogleMapsKey(), 'SAVED_KEY', 'Custom key overrides built-in key');
  queryPop.MB.setMapProvider('google', { skipRender: true });
  assert.equal(queryPop.MB.state.showGmapsModal, false, 'With a key available, selecting Google keeps modal closed');

  const MB = imported.MB;
  const normIn = MB.normalizeStop('58', 'out', 13);
  assert.equal(normIn.route, '58');
  assert.equal(normIn.dir, 'in');
  assert.equal(normIn.idx, 0);
  const normOut = MB.normalizeStop('69X', 'in', 7);
  assert.equal(normOut.route, '69X');
  assert.equal(normOut.dir, 'out');
  assert.equal(normOut.idx, 0);
  const normBad = MB.normalizeStop('bogus', 'weird', -5);
  assert.equal(normBad.route, '58');
  assert.equal(normBad.dir, 'out');
  assert.equal(normBad.idx, 0);

  assert.equal(MB.canFlipDirection({ route: '58', dir: 'out', idx: 0 }), false, 'Terminus maps to opposite terminus');
  assert.equal(MB.canFlipDirection({ route: '58', dir: 'out', idx: 4 }), true, 'Mid-route stop has a flippable opposite stop');
});

test('fetchLiveDataset sweeps all 47 stops, merges best-effort traffic XML, and rejects on HTTP errors', async () => {
  const MB = loadDataModule();
  const now = Date.parse('2026-12-28T08:30:00+08:00');
  const xml = `<traffic><date>2026-12-28</date><time>08:30:00</time>
    <segment><valid>Y</valid><speed>40</speed></segment>
    <segment><valid>Y</valid><speed>20</speed></segment>
    <segment><valid>N</valid><speed>99</speed></segment></traffic>`;
  const etaUrls = [];
  let trafficCalls = 0;
  const fetchFn = async (url) => {
    if (url.includes('traffic-detectors')) {
      trafficCalls++;
      return { ok: true, status: 200, text: async () => xml };
    }
    etaUrls.push(url);
    const m = url.match(/\/eta\/route-stop\/(\d+)\/(\d+)\/(\d+)$/);
    assert.ok(m, `unexpected URL ${url}`);
    const sseq = Number(m[3]);
    const etas = sseq === 3
      ? [{ diff: 2, timestamp: new Date(now + 120000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
      : [];
    return { ok: true, status: 200, json: async () => ({ data: { eta: etas } }) };
  };
  const ds = await MB.fetchLiveDataset({ fetch: fetchFn, nowMs: now });
  assert.equal(etaUrls.length, 47, 'Must poll all 47 stop URLs');
  assert.equal(new Set(etaUrls).size, 47, 'Stop URLs must be unique');
  assert.equal(trafficCalls, 1, 'Must request traffic XML once');
  assert.equal(ds.isLive, true);
  assert.equal(ds.polledMs, now);
  assert.equal(ds.buses.length, 4, 'One GPS bus per lane from seq 3 observations');
  assert.equal(ds.trafficSummary.date, '2026-12-28');
  assert.equal(ds.trafficSummary.time, '08:30:00');
  assert.equal(ds.trafficSummary.avgKmh, 30);
  assert.equal(ds.trafficSummary.validCount, 2);

  // Traffic failure is best-effort: sweep still resolves with trafficSummary null
  const noTraffic = async (url) => {
    if (url.includes('traffic-detectors')) return { ok: false, status: 503, text: async () => '' };
    return { ok: true, status: 200, json: async () => ({ data: { eta: [] } }) };
  };
  const ds2 = await MB.fetchLiveDataset({ fetch: noTraffic, nowMs: now });
  assert.equal(ds2.trafficSummary, null);
  assert.equal(ds2.buses.length, 0);

  // HTTP error on any stop URL rejects the sweep
  const badFetch = async (url) => {
    if (url.includes('traffic-detectors')) return { ok: false, status: 503, text: async () => '' };
    if (url.endsWith('/2000511/1/5')) return { ok: false, status: 503, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ data: { eta: [] } }) };
  };
  await assert.rejects(
    () => MB.fetchLiveDataset({ fetch: badFetch, nowMs: now }),
    /HTTP 503/
  );
});

test('parseTrafficXml parses valid segments and ignores invalid or negative speeds', () => {
  const MB = loadDataModule();
  assert.equal(MB.parseTrafficXml(''), null);
  assert.equal(MB.parseTrafficXml(null), null);
  assert.equal(MB.parseTrafficXml('<traffic><segment><valid>N</valid><speed>50</speed></segment></traffic>'), null);

  const parsed = MB.parseTrafficXml(`<traffic>
    <date>2026-12-28</date><time>08:30:00</time>
    <segment><valid>Y</valid><speed>40</speed></segment>
    <segment><speed>20</speed></segment>
    <segment><valid>Y</valid><speed>-5</speed></segment>
    <segment><valid>N</valid><speed>99</speed></segment>
  </traffic>`);
  assert.equal(parsed.date, '2026-12-28');
  assert.equal(parsed.time, '08:30:00');
  assert.equal(parsed.avgKmh, 30);
  assert.equal(parsed.validCount, 2);
});

test('Multi-bus cross-stop association uses baseline segment time (no swap or false slow zone)', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-28T08:30:00+08:00');
  const iso = (sec) => new Date(base + sec * 1000).toISOString();
  const met = (diff, sec) => ({ diff, timestamp: iso(sec), remarks_en: null, remarks_tc: null, remarks_sc: null });
  // 58_out seq2 -> seq4 baseline is SEG_MIN[1]+SEG_MIN[2] = 1.1 + 3.0 = 4.1 min = 246s
  const results = [
    { route: '58', dir: 'out', rseq: 1, sseq: 2, etas: [met(6, 0), met(4, 150)] },
    { route: '58', dir: 'out', rseq: 1, sseq: 4, etas: [met(1, 350), met(2, 390)] }
  ];
  const ds = MB.parseSweepResults(results, { nowMs: base });
  assert.equal(ds.buses.length, 2);
  const busA = ds.buses.find(b => b.firstTs === base);
  const busB = ds.buses.find(b => b.firstTs === base + 150000);
  assert.ok(busA && busB, 'Both buses must be materialized');
  // Order-preserving global min-cost: Bus A (0->350s, err 80s) + Bus B (150->390s, err 30s) = 110s total vs swapped 190s
  assert.equal(busA.observations[1].ts, base + 350000, 'Leading Bus A must match the earlier 350s arrival (no swap)');
  assert.equal(busB.observations[1].ts, base + 390000, 'Trailing Bus B must match the later 390s arrival (no swap)');
  assert.equal(ds.slowZones.length, 0, 'Neither cross-stop delta exceeds the slow-zone threshold');
});

test('Leading bus departing does not flag trailing bus moving 4->3 as stalled', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-28T08:30:00+08:00');
  const met = (diff, ms) => ({ diff, timestamp: new Date(ms).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null });
  const prev = MB.parseSweepResults([{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [met(1, t0 + 60000), met(4, t0 + 240000)]
  }], { nowMs: t0 });
  assert.equal(prev.buses.length, 2);
  // Bus A (diff=1) has departed; Bus B moves 4 -> 3 at the same stop
  const curr = MB.parseSweepResults([{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [met(3, t0 + 50000 + 180000)]
  }], { nowMs: t0 + 50000, prevDataset: prev });
  assert.equal(curr.buses.length, 1);
  assert.equal(curr.buses[0].stalled, false, 'Trailing bus 4->3 must not inherit Bus A stall');
  assert.equal(curr.buses[0].slow, false);
});

test('Rolling pollHistory keeps stuck detection continuous across 3+ polls without flicker', () => {
  const MB = loadDataModule();
  const App = loadAppModule().MB;
  const t0 = Date.parse('2026-12-28T08:30:00+08:00');
  const mk = (pollMs, diff) => [{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [{ diff, timestamp: new Date(pollMs + diff * 60000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
  }];
  const d0 = MB.parseSweepResults(mk(t0, 4), { nowMs: t0 });
  const d25 = MB.parseSweepResults(mk(t0 + 25000, 4), { nowMs: t0 + 25000 });
  assert.equal(App.pickStuckBaseline([d0, d25], t0 + 25000), d0, 'Falls back to oldest snapshot before 35s');
  assert.equal(App.pickStuckBaseline([], t0), null);

  const base50 = App.pickStuckBaseline([d0, d25], t0 + 50000);
  assert.equal(base50, d0, 'At t=50s newest snapshot >=35s old is t=0');
  const d50 = MB.parseSweepResults(mk(t0 + 50000, 4), { nowMs: t0 + 50000, prevDataset: base50 });
  assert.equal(d50.buses[0].stalled, true, 'Stuck detected at t=50s');

  const base75 = App.pickStuckBaseline([d0, d25, d50], t0 + 75000);
  assert.equal(base75, d25, 'At t=75s newest snapshot >=35s old is t=25s');
  const d75 = MB.parseSweepResults(mk(t0 + 75000, 4), { nowMs: t0 + 75000, prevDataset: base75 });
  assert.equal(d75.buses[0].stalled, true, 'Stuck stays detected at t=75s without flicker');
});

test('Stuck-bus baseline expires after 180s so post-background polls never flag unrelated new buses', () => {
  const MB = loadDataModule();
  const App = loadAppModule().MB;
  const t0 = Date.parse('2026-12-28T08:30:00+08:00');
  const mk = (pollMs, diff) => [{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [{ diff, timestamp: new Date(pollMs + diff * 60000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
  }];
  const oldSnap = MB.parseSweepResults(mk(t0, 4), { nowMs: t0 });
  const t600 = t0 + 600000;
  assert.equal(App.pickStuckBaseline([oldSnap], t600), null, 'Snapshots older than 180s must expire');
  const resumed = MB.parseSweepResults(mk(t600, 4), { nowMs: t600, prevDataset: oldSnap });
  assert.equal(resumed.buses.length, 1);
  assert.equal(resumed.buses[0].stalled, false, 'New bus 10min later must not inherit stale stall flag');
  assert.equal(resumed.buses[0].slow, false, 'New bus 10min later must not inherit stale slow flag');
});

test('updateStale renders in-view stale banner at 90s and skips redundant renders', () => {
  const { MB, document: doc, window: win } = loadAppModule();
  win.MBViewMyExpanded = { render: () => '<div class="me-stale-note">stale</div>' };
  MB.state.dataset = { polledMs: Date.now() - 91000, polledAt: 'Live · old', buses: [], slowZones: [] };
  MB.state.stale = false;
  doc.__queryCount = 0;
  MB.updateStale();
  assert.equal(MB.state.stale, true);
  assert.ok(doc.__queryCount > 0, 'updateStale must call render() when stale flips on');
  assert.ok(doc.__stage.innerHTML.includes('me-stale-note'), 'Stale banner must be rendered in view');
  const after = doc.__queryCount;
  MB.updateStale();
  assert.equal(doc.__queryCount, after, 'Unchanged stale state must not re-render');
});

test('Bunching does not false-positive across unrelated stops with identical firstTs', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-28T08:30:00+08:00');
  const ts = new Date(base).toISOString();
  const met = (diff) => ({ diff, timestamp: ts, remarks_en: null, remarks_tc: null, remarks_sc: null });
  const ds = MB.parseSweepResults([
    { route: '69X', dir: 'out', rseq: 1, sseq: 3, etas: [met(1)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 11, etas: [met(1)] }
  ], { nowMs: base });
  const out69 = ds.buses.filter(b => b.route === '69X' && b.dir === 'out');
  assert.equal(out69.length, 2);
  assert.ok(out69.every(b => b.bunched === false), 'Buses far apart at different stops must not be bunched');

  const iso = (sec) => new Date(base + sec * 1000).toISOString();
  const same = MB.parseSweepResults([{
    route: '58', dir: 'in', rseq: 2, sseq: 6,
    etas: [
      { diff: 0, timestamp: iso(27), remarks_en: null, remarks_tc: null, remarks_sc: null },
      { diff: 1, timestamp: iso(55), remarks_en: null, remarks_tc: null, remarks_sc: null }
    ]
  }], { nowMs: base });
  const in58 = same.buses.filter(b => b.route === '58' && b.dir === 'in');
  assert.equal(in58.length, 2);
  assert.ok(in58.every(b => b.bunched === true), 'Buses at the same stop <=90s apart must be bunched');
});

test('Bunching detects buses straddling a long segment with a short true gap and rejects a long gap', () => {
  const MB = loadDataModule();
  const base = Date.parse('2026-12-28T08:30:00+08:00');
  const ts = new Date(base).toISOString();
  const met = (diff) => ({ diff, timestamp: ts, remarks_en: null, remarks_tc: null, remarks_sc: null });
  // 69X_2: SEG_MIN[3]=0.7 (idx 3->4), SEG_MIN[4]=3.4 (idx 4->5)
  // seq5 diff=0 => pos 3.88; seq6 diff=3 => pos 4.12; gap ~0.49 min (~30s), no shared stop
  const close = MB.parseSweepResults([
    { route: '69X', dir: 'in', rseq: 2, sseq: 5, etas: [met(0)] },
    { route: '69X', dir: 'in', rseq: 2, sseq: 6, etas: [met(3)] }
  ], { nowMs: base });
  const closeIn = close.buses.filter(b => b.route === '69X' && b.dir === 'in');
  assert.equal(closeIn.length, 2, 'Expected two distinct buses');
  assert.ok(closeIn.every(b => b.bunched === true), 'Straddling a 3.4-min segment with ~30s gap must be bunched');

  // Same straddle but seq6 diff=0.95 => pos 4.7206; hi-lo=0.84 < 0.85, gap ~2.53 min > 1.5
  const far = MB.parseSweepResults([
    { route: '69X', dir: 'in', rseq: 2, sseq: 5, etas: [met(0)] },
    { route: '69X', dir: 'in', rseq: 2, sseq: 6, etas: [met(0.95)] }
  ], { nowMs: base });
  const farIn = far.buses.filter(b => b.route === '69X' && b.dir === 'in');
  assert.equal(farIn.length, 2, 'Expected two distinct buses');
  assert.ok(farIn.every(b => b.bunched === false), 'Straddling a long segment with >1.5 min gap must not be bunched');
});

test('Constant firstTs across polls does not flag a normally moving bus as stuck', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-28T08:30:00+08:00');
  const mk = (pollMs, diff, etaOffsetMs) => [{
    route: '58', dir: 'out', rseq: 1, sseq: 5,
    etas: [{ diff, timestamp: new Date(pollMs + etaOffsetMs).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null }]
  }];
  // 2m55s at t0, then 2m05s at t0+50s => identical absolute arrival timestamp, unchanged diff 2
  const prev = MB.parseSweepResults(mk(t0, 2, 175000), { nowMs: t0 });
  const curr = MB.parseSweepResults(mk(t0 + 50000, 2, 125000), { nowMs: t0 + 50000, prevDataset: prev });
  assert.equal(curr.buses.length, 1);
  assert.equal(curr.buses[0].firstTs, prev.buses[0].firstTs, 'Test setup: arrival timestamps must be identical');
  assert.equal(curr.buses[0].stalled, false, 'Zero arrival slip must not be treated as stuck');
  assert.equal(curr.buses[0].slow, false);
});

test('findCompanionStop links shared 69X/58 corridor stops and returns null off-corridor', () => {
  const MB = loadDataModule();
  assert.equal(typeof MB.findCompanionStop, 'function', 'MBData.findCompanionStop must exist');

  // Priority 1: Home stop pair Cyberport Rd (Phase 2)
  const home69 = MB.findCompanionStop('69X', 'out', 3);
  assert.deepEqual({ ...home69 }, { route: '58', dir: 'out', idx: 4 });
  assert.equal(MB.STOPS['69X_1'][3].short, 'Phase 2');
  assert.equal(MB.STOPS['58_1'][4].short, 'Phase 2');
  const home58 = MB.findCompanionStop('58', 'out', 4);
  assert.deepEqual({ ...home58 }, { route: '69X', dir: 'out', idx: 3 });

  // Priority 2: Exact stop ID match (Cyberport 3 on 69X out -> 58 in)
  const cyb3 = MB.findCompanionStop('69X', 'out', 2);
  assert.deepEqual({ ...cyb3 }, { route: '58', dir: 'in', idx: 6 });
  assert.equal(MB.STOPS['58_2'][cyb3.idx].id, MB.STOPS['69X_1'][2].id);

  // Off-corridor stops have no companion
  assert.equal(MB.findCompanionStop('69X', 'out', 12), null);
  assert.equal(MB.findCompanionStop('58', 'out', 12), null);
});

test('Turnaround-only alert uses pure-GPS copy on both outbound and inbound stops even with legacy homeTimetableClaim', () => {
  const MB = loadDataModule();
  const ds = {
    polledAt: 'Live · 19:00 HKT', isLive: true, ignoredScheduledHome: 1, slowZones: [],
    homeTimetableClaim: { '58': 6, '58_1': 6, '58_2': 6 },
    buses: [
      { id: '58-out-1', route: '58', dir: 'out', pos: 8, bunched: false, slow: false, stalled: false, where: '', raw: '' },
      { id: '58-in-1', route: '58', dir: 'in', pos: 8, bunched: false, slow: false, stalled: false, where: '', raw: '' }
    ]
  };
  for (const [label, dir, idx] of [['inbound', 'in', 7], ['outbound', 'out', 4]]) {
    const alert = MB.getRouteAlert(ds, '58', dir, idx);
    assert.equal(alert.kind, 'warn');
    assert.equal(alert.title, 'No bus on this side yet — next bus is still turning around', `${label} title must use pure-GPS turnaround copy`);
    assert.match(alert.body, /^Next confirmed GPS bus is heading back to .+ first \(.+ estimated\)\.$/, `${label} body must use pure-GPS turnaround copy`);
    assert.match(alert.shortBody, /^Next confirmed returning bus estimates .+ after turning around\.$/, `${label} shortBody must use pure-GPS turnaround copy`);
    const allText = `${alert.title} ${alert.body} ${alert.shortBody}`;
    assert.ok(!/timetable\s+claims|schedule\s+guess|timetable\s+guess/i.test(allText), `${label} alert must not mention timetable claims or schedule guesses`);
  }
});

test('TD_SEGMENTS maps HK TD road detectors onto 69X & 58 corridors and stretches ETAs during jams', () => {
  const MB = loadDataModule();
  assert.ok(MB.TD_SEGMENTS, 'MBData.TD_SEGMENTS must be exported');
  assert.ok(MB.TD_SEGMENTS['69X_2'] && MB.TD_SEGMENTS['69X_2'][0], '69X_2 leg 0 (Aberdeen Tunnel) must have TD segments');
  assert.ok(MB.TD_SEGMENTS['58_1'] && MB.TD_SEGMENTS['58_1'][2], '58_1 leg 2 (Shek Pai Wan Rd) must have TD segments');

  // Parse per-segment speeds from XML
  const jamXml = `<traffic><date>2026-12-28</date><time>18:20:00</time>
    <segment><segment_id>1062</segment_id><valid>Y</valid><speed>13.0</speed></segment>
    <segment><segment_id>5120</segment_id><valid>Y</valid><speed>13.0</speed></segment>
    <segment><segment_id>2184</segment_id><valid>Y</valid><speed>18.0</speed></segment>
    <segment><segment_id>3613</segment_id><valid>Y</valid><speed>18.0</speed></segment>
    <segment><segment_id>1944</segment_id><valid>Y</valid><speed>58.0</speed></segment>
    <segment><segment_id>2900</segment_id><valid>N</valid><speed>5.0</speed></segment>
  </traffic>`;
  const parsed = MB.parseTrafficXml(jamXml);
  assert.ok(parsed && parsed.segments, 'parseTrafficXml must include per-segment speeds map');
  assert.equal(parsed.segments['1062'], 13);
  assert.equal(parsed.segments['2184'], 18);
  assert.equal(parsed.segments['2900'], undefined, 'Invalid segment N must be ignored');

  const td = MB.computeTdTraffic(parsed);
  assert.ok(td && td.legMultipliers && td.routeCorridors && Array.isArray(td.tdSlowZones));
  assert.equal(td.routeCorridors['69X'].level, 'jam');
  assert.match(td.routeCorridors['69X'].text, /13\s*km\/h/i);
  assert.equal(td.routeCorridors['58'].level, 'warn');
  assert.match(td.routeCorridors['58'].text, /18\s*km\/h/i);
  assert.ok(td.tdSlowZones.some(z => z.route === '69X' && z.dir === 'in' && z.segStart === 0 && z.level === 'jam'));
  assert.ok(td.tdSlowZones.some(z => z.route === '58' && z.dir === 'out' && z.segStart === 2 && z.level === 'warn'));

  // Compare ETA with normal vs jammed TD speeds on 69X returning through tunnel
  const busInTunnel = { id: '69X-in-1', route: '69X', dir: 'in', pos: 0.2, bunched: false, slow: false, stalled: false, where: 'Entering tunnel', raw: '' };
  const normalEv = MB.evaluateBusForStop(busInTunnel, '69X', 'out', 3);
  const jammedEv = MB.evaluateBusForStop(busInTunnel, '69X', 'out', 3, td);
  assert.ok(jammedEv.sortMin >= normalEv.sortMin + 4, `Tunnel jam must stretch ETA by >=4 min (normal=${normalEv.sortMin}, jammed=${jammedEv.sortMin})`);
  assert.equal(jammedEv.delayLevel, 'jam');
  assert.ok(jammedEv.delayTag && /\+\d+m/.test(jammedEv.delayTag), 'Jammed bus must carry explicit +Nm delayTag');

  // Direct bus in moderate TD slow traffic keeps High confidence separated from amber delayTag
  const bus58Approach = { id: '58-out-1', route: '58', dir: 'out', pos: 2.35, bunched: false, slow: false, stalled: false, where: 'Climbing Tin Wan', raw: '' };
  const ev58 = MB.evaluateBusForStop(bus58Approach, '58', 'out', 4, td);
  assert.equal(ev58.role, 'direct');
  assert.equal(ev58.conf, 'high', 'Moderate TD slowdown must not downgrade direct bus confidence below High');
  assert.equal(ev58.delayLevel, 'warn');
  assert.ok(ev58.delayTag && /\+\d+m/.test(ev58.delayTag), 'Slow direct bus must surface separate delayTag');
});

test('Full-loop bus visibility evaluates buses that already passed target stop as role="loop"', () => {
  const MB = loadDataModule();
  const ds = {
    polledAt: 'Live · 11:19 HKT', isLive: true, slowZones: [],
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 0.57, bunched: false, slow: false, stalled: false, where: 'Between CWB & Ocean Ct', raw: '' },
      { id: '69X-out-1', route: '69X', dir: 'out', pos: 11.8, bunched: false, slow: false, stalled: false, where: 'Approaching Causeway Bay', raw: '' },
      { id: '69X-out-2', route: '69X', dir: 'out', pos: 6.3, bunched: false, slow: false, stalled: false, where: 'Passing Man King', raw: '' }
    ]
  };
  const arrivals = MB.getStopArrivals(ds, '69X', 'out', 3);
  assert.equal(arrivals.length, 3, 'All 3 active 69X buses must be evaluated (1 turnaround + 2 full loop)');
  assert.equal(arrivals[0].role, 'turnaround');
  assert.equal(arrivals[1].role, 'loop');
  assert.equal(arrivals[2].role, 'loop');
  assert.equal(arrivals[1].conf, 'loop');
  assert.match(arrivals[1].etaLabel, /^~\d+–\d+\s+min$/);
  assert.ok(arrivals[1].sortMin < arrivals[2].sortMin, 'Closer full-loop bus must sort ahead of farther one');

  const al = MB.getRouteAlert(ds, '69X', 'out', 3);
  assert.equal(al.fleetCount, 3, 'getRouteAlert must report exact active fleetCount');
  assert.deepEqual({ ...al.counts }, { direct: 0, turnaround: 1, loop: 2 });
});

test('updateTerminusMemory records bay arrival, clears on departure, and expires after 12 minutes', () => {
  const MB = loadDataModule();
  assert.equal(typeof MB.updateTerminusMemory, 'function', 'MBData.updateTerminusMemory must exist');
  const t0 = Date.parse('2026-12-28T11:16:00+08:00');

  // Prev sweep: 69X return bus right next to Cyberport terminus (pos 6.6 on 8-stop lane 69X_2)
  const prevDs = {
    polledMs: t0,
    buses: [{ id: '69X-in-1', route: '69X', dir: 'in', pos: 6.6, firstDiff: 1 }]
  };
  // Curr sweep 30s later: returning bus vanished into Cyberport bay, no new outbound bus yet
  const currArrived = {
    polledMs: t0 + 30000,
    buses: []
  };
  const mem1 = MB.updateTerminusMemory({}, prevDs, currArrived, t0 + 30000);
  const entry = mem1['69X_out'];
  assert.ok(entry, 'Must record Cyberport terminus bay arrival for 69X outbound');
  assert.match(entry.place, /Cyberport/i);
  assert.equal(entry.arrivedMs, t0 + 30000);

  // 3 min later: still waiting at bay
  const mem2 = MB.updateTerminusMemory(mem1, currArrived, { polledMs: t0 + 210000, buses: [] }, t0 + 210000);
  assert.ok(mem2['69X_out'], 'Bay observation should persist while bus has not departed');

  // New outbound bus departs Cyberport (pos 0.8) -> clears bay memory immediately!
  const currDeparted = {
    polledMs: t0 + 240000,
    buses: [{ id: '69X-out-1', route: '69X', dir: 'out', pos: 0.8, firstDiff: 1 }]
  };
  const mem3 = MB.updateTerminusMemory(mem2, currArrived, currDeparted, t0 + 240000);
  assert.equal(mem3['69X_out'], undefined, 'Departing outbound bus must clear bay memory immediately');

  // Expiry: after >12 minutes without departure, entry auto-expires
  const memExpired = MB.updateTerminusMemory(mem1, currArrived, { polledMs: t0 + 13 * 60000, buses: [] }, t0 + 13 * 60000);
  assert.equal(memExpired['69X_out'], undefined, 'Bay memory must expire after 12 minutes');

  // Multi-bus lane renumbering: leading 69X-in-1 vanishes into bay while trailing 69X-in-2 renumbers to 69X-in-1
  const prevTwo = {
    polledMs: t0,
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 6.6, firstDiff: 1 },
      { id: '69X-in-2', route: '69X', dir: 'in', pos: 2.0, firstDiff: 3 }
    ]
  };
  const currOne = {
    polledMs: t0 + 30000,
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 2.4, firstDiff: 2 }
    ]
  };
  const memMulti = MB.updateTerminusMemory({}, prevTwo, currOne, t0 + 30000);
  assert.ok(memMulti['69X_out'], 'Multi-bus ID renumbering must still record Cyberport bay arrival');

  // Post-background gap (>180s) must NOT fabricate bay arrival
  const memAfterBg = MB.updateTerminusMemory({}, prevTwo, { polledMs: t0 + 600000, buses: [] }, t0 + 600000);
  assert.equal(memAfterBg['69X_out'], undefined, 'Stale >180s sweep gap must not fabricate terminus arrival');

  // getTerminusBay enforces 12-min TTL using ds.polledMs
  assert.equal(MB.getTerminusBay({ polledMs: t0 + 13 * 60000, terminusMemory: mem1 }, '69X', 'out'), null);
  const activeBay = MB.getTerminusBay({ polledMs: t0 + 3 * 60000, terminusMemory: mem1 }, '69X', 'out');
  assert.ok(activeBay && activeBay.agoMin === 3 && activeBay.placeShort === 'Cyberport');
});

test('getRouteAlert returns loop-specific pure-GPS copy when all active buses are role="loop"', () => {
  const MB = loadDataModule();
  const ds = {
    polledAt: 'Live · 11:30 HKT', isLive: true, slowZones: [],
    buses: [
      { id: '69X-out-1', route: '69X', dir: 'out', pos: 11.2, bunched: false, slow: false, stalled: false, where: 'Approaching Causeway Bay', raw: '' },
      { id: '69X-out-2', route: '69X', dir: 'out', pos: 6.5, bunched: false, slow: false, stalled: false, where: 'Passing Tin Wan', raw: '' }
    ]
  };
  const al = MB.getRouteAlert(ds, '69X', 'out', 3);
  assert.equal(al.fleetCount, 2);
  assert.doesNotMatch(al.title, /No live GPS buses/i, 'Must not contradict active loop fleet');
  assert.match(al.title, /passed your stop/i);
  assert.match(al.body, /full loop/i);
});

test('Order-preserving stitching prevents live 69X tunnel & 58_2 Tin Wan bus-identity swaps', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-31T11:17:46+08:00');
  const met = (min) => ({
    diff: Math.round(min),
    timestamp: new Date(t0 + min * 60000).toISOString(),
    remarks_en: null, remarks_tc: null, remarks_sc: null
  });
  // Exact Sweep 6 live 69X_1 geometry: Bus A inside tunnel (s11=5.85, s14=10.83), Bus B at Aberdeen (s9=0.54, s10=3.79, s11=11.52, s14=16.51)
  const ds = MB.parseSweepResults([
    { route: '69X', dir: 'out', rseq: 1, sseq: 9, etas: [met(0.54)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 10, etas: [met(3.79)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 11, etas: [met(5.85), met(11.52)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 14, etas: [met(10.83), met(16.51)] }
  ], { nowMs: t0 });
  const out69 = ds.buses.filter(b => b.route === '69X' && b.dir === 'out').sort((a, b) => b.pos - a.pos);
  assert.equal(out69.length, 2, 'Must track 2 distinct 69X outbound buses without merging');
  const leadEnd = out69[0].observations.find(o => o.seq === 14);
  const trailEnd = out69[1].observations.find(o => o.seq === 14);
  assert.ok(leadEnd && trailEnd && leadEnd.ts < trailEnd.ts, 'Leading bus must reach CWB earlier than trailing bus (no swap)');
  assert.equal(ds.slowZones.length, 0, 'Normal 7.1m tunnel leg must not fire a false slow zone');
});

test('Turnaround & full-loop evaluateBusForStop anchor to live eGMB terminus GPS ETA', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-31T11:17:46+08:00');
  const met = (min) => ({
    diff: Math.round(min),
    timestamp: new Date(t0 + min * 60000).toISOString(),
    remarks_en: null, remarks_tc: null, remarks_sc: null
  });
  // Returning 69X bus with live eGMB terminus arrival = 17.8m at seq 8 (Cyberport)
  const ds = MB.parseSweepResults([
    { route: '69X', dir: 'in', rseq: 2, sseq: 2, etas: [met(8.6)] },
    { route: '69X', dir: 'in', rseq: 2, sseq: 8, etas: [met(17.8)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 10, etas: [met(2.0)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 14, etas: [met(14.1)] }
  ], { nowMs: t0 });
  const arrs = MB.getStopArrivals(ds, '69X', 'out', 3);
  const turn = arrs.find(a => a.role === 'turnaround');
  const loop = arrs.find(a => a.role === 'loop');
  assert.ok(turn, 'Expected turnaround evaluation');
  assert.ok(turn.sortMin >= 17.8 + 2.4 + 1.0, `Turnaround ETA (${turn.sortMin}) must exceed live Cyberport arrival (17.8m) + drive to Phase 2 (2.5m) + break`);
  assert.ok(loop, 'Expected full-loop evaluation');
  assert.ok(loop.sortMin >= 14.1 + 20.0 + 2.4, `Full-loop ETA (${loop.sortMin}) must reflect live CWB arrival (14.1m) + full calibrated return + drive to Phase 2`);
});

test('Downstream GPS slow zones do not pollute upstream direct bus evaluations', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-31T11:18:00+08:00');
  const met = (min) => ({
    diff: Math.round(min),
    timestamp: new Date(t0 + min * 60000).toISOString(),
    remarks_en: null, remarks_tc: null, remarks_sc: null
  });
  // Bus approaching Phase 2 (seq 4, diff=1) with a severe slowdown far downstream at Aberdeen Tunnel (seq 10 -> seq 11 = 15m)
  const ds = MB.parseSweepResults([
    { route: '69X', dir: 'out', rseq: 1, sseq: 4, etas: [met(1.0)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 10, etas: [met(10.0)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 11, etas: [met(25.0)] }
  ], { nowMs: t0 });
  assert.ok(ds.slowZones.some(z => z.segStart === 9 && z.segEnd === 10), 'Severe 15m tunnel leg should create a slow zone');
  const evP2 = MB.getStopArrivals(ds, '69X', 'out', 3).find(a => a.role === 'direct');
  assert.ok(evP2, 'Direct bus at Phase 2 must exist');
  assert.equal(evP2.conf, 'high', 'Downstream tunnel slow zone must not downgrade upstream Phase 2 direct bus');
  assert.equal(evP2.etaLabel, '1 min', 'Direct GPS ETA at Phase 2 must stay clean and unpolluted');
});

test('Fast-moving trailing bus is not falsely flagged stalled when leading bus drops to diff=0', () => {
  const MB = loadDataModule();
  const t0 = Date.parse('2026-12-31T11:15:15+08:00');
  const met = (pollMs, min) => ({
    diff: Math.round(min),
    timestamp: new Date(pollMs + min * 60000).toISOString(),
    remarks_en: null, remarks_tc: null, remarks_sc: null
  });
  // Sweep 1: leading bus at 0.75m (diff=1), trailing bus at 2.37m (diff=2)
  const prev = MB.parseSweepResults([
    { route: '58', dir: 'in', rseq: 2, sseq: 5, etas: [met(t0, 0.75), met(t0, 2.37)] }
  ], { nowMs: t0 });
  // Sweep 2 (60s later): leading bus at 0.0m (diff=0), trailing bus progressed faster to 0.97m (diff=1)
  const curr = MB.parseSweepResults([
    { route: '58', dir: 'in', rseq: 2, sseq: 5, etas: [met(t0 + 60000, 0.0), met(t0 + 60000, 0.97)] }
  ], { nowMs: t0 + 60000, prevDataset: prev });
  assert.equal(curr.buses.length, 2);
  assert.ok(curr.buses.every(b => !b.stalled), 'Neither moving bus may be flagged as stalled');
});

test('STOPS 58_2 stop 10 ID matches live eGMB, late-locking 69X clears bay memory, and TD uses harmonic mean with deadband', () => {
  const MB = loadDataModule();
  assert.equal(MB.STOPS['58_2'][9].id, 20000370, '58_2 seq 10 Tin Wan stop_id must match live HK eGMB');

  const t0 = Date.parse('2026-12-31T11:16:00+08:00');
  const mem = { '69X_out': { route: '69X', forDir: 'out', place: 'Cyberport Terminus', lat: 22.26191, lon: 114.13015, arrivedMs: t0 } };
  // Late-locking 69X bus first appears right at Phase 2 (pos 2.88)
  const cleared = MB.updateTerminusMemory(mem, { polledMs: t0, buses: [] }, {
    polledMs: t0 + 60000,
    buses: [{ id: '69X-out-1', route: '69X', dir: 'out', pos: 2.88 }]
  }, t0 + 60000);
  assert.equal(cleared['69X_out'], undefined, 'Late-locking departing 69X bus at Phase 2 (pos 2.88) must clear Cyberport bay memory');

  // TD harmonic mean + deadband + faulty 0 km/h sensor rejection
  const xml = `<traffic><date>2026-12-31</date><time>11:20:00</time>
    <segment><segment_id>1062</segment_id><valid>Y</valid><speed>60.0</speed></segment>
    <segment><segment_id>5120</segment_id><valid>Y</valid><speed>15.0</speed></segment>
    <segment><segment_id>2184</segment_id><valid>Y</valid><speed>45.0</speed></segment>
    <segment><segment_id>2900</segment_id><valid>Y</valid><speed>0.0</speed></segment>
  </traffic>`;
  const parsed = MB.parseTrafficXml(xml);
  assert.equal(parsed.segments['2900'], undefined, 'Faulty 0 km/h detector must be ignored');
  const td = MB.computeTdTraffic(parsed);
  // Harmonic mean of 60 and 15 is 2 / (1/60 + 1/15) = 24 km/h (vs arithmetic 37.5 km/h!)
  assert.ok(Math.abs(td.legMultipliers['69X_2'][0].speedKmh - 24) < 0.2, `Expected harmonic mean ~24 km/h, got ${td.legMultipliers['69X_2'][0].speedKmh}`);
  // 45 km/h is >= 85% of baseKmh=52 (44.2 km/h), so deadband keeps ratio === 1.0 (no free-flow inflation!)
  assert.equal(td.legMultipliers['58_1'][2].ratio, 1.0, 'Normal 45 km/h flow within deadband must not inflate ETA');

  // Continuous deadband hinge: 0.1 km/h below deadband (42.4 vs 42.5) must NOT jump discontinuously
  const edgeXml = `<traffic><date>2026-12-31</date><time>11:20:00</time>
    <segment><segment_id>1062</segment_id><valid>Y</valid><speed>42.4</speed></segment>
  </traffic>`;
  const edgeTd = MB.computeTdTraffic(MB.parseTrafficXml(edgeXml));
  assert.ok(edgeTd.legMultipliers['69X_2'][0].extraMin < 0.1, `Expected smooth hinge near deadband, got +${edgeTd.legMultipliers['69X_2'][0].extraMin}m`);

  // Null genMs / null remMin must never coerce to 0 (Unix epoch 1970 or 0 min Arriving)
  const dsNullGen = MB.parseSweepResults([
    { route: '58', dir: 'out', rseq: 1, sseq: 5, genMs: null, etas: [{ diff: 6, timestamp: '', remarks_en: null, remarks_tc: null, remarks_sc: null }] }
  ], { nowMs: t0 });
  assert.equal(dsNullGen.buses[0].firstTs, t0 + 6 * 60000, 'genMs: null must fall back to nowMs, never epoch 0');
  const evNullRem = MB.evaluateBusForStop({
    id: '58-out-1', route: '58', dir: 'out', pos: 3.1,
    observations: [{ seq: 5, diff: 6, remMin: null }]
  }, '58', 'out', 4);
  assert.equal(evNullRem.sortMin, 6, 'remMin: null must fall back to diff (6m), never 0');

  // Severe 17.5m Aberdeen Tunnel jam must stitch as 1 bus + slowZone (not split into 2 phantom buses)
  const metMin = (m) => ({ diff: Math.round(m), timestamp: new Date(t0 + m * 60000).toISOString(), remarks_en: null, remarks_tc: null, remarks_sc: null });
  const jamDs = MB.parseSweepResults([
    { route: '69X', dir: 'out', rseq: 1, sseq: 10, etas: [metMin(1.0)] },
    { route: '69X', dir: 'out', rseq: 1, sseq: 11, etas: [metMin(18.5)] }
  ], { nowMs: t0 });
  assert.equal(jamDs.buses.length, 1, 'Severe 17.5m tunnel jam must stitch as 1 bus, not split');
  assert.ok(jamDs.slowZones.some(z => z.segStart === 9 && z.segEnd === 10), 'Severe tunnel jam must emit a slowZone');

  // Time-based bay memory: a 58 bus 8+ min downstream (pos 3.0) must NOT suppress Aberdeen bay arrival
  const mem58 = MB.updateTerminusMemory({}, {
    polledMs: t0,
    buses: [{ id: '58-in-1', route: '58', dir: 'in', pos: 9.7 }]
  }, {
    polledMs: t0 + 30000,
    buses: [{ id: '58-out-1', route: '58', dir: 'out', pos: 3.0 }]
  }, t0 + 30000);
  assert.ok(mem58['58_out'], '58 bus 8.5m downstream (pos 3.0) must not suppress new Aberdeen bay arrival');

  // Long first-leg lanes (69X_2 11m, 58_2 5.7m): any departing bus still on leg 0 (pos <= 1.0) must clear bay memory
  const memIn = {
    '69X_in': { route: '69X', forDir: 'in', place: 'Causeway Bay (Cannon St)', lat: 22.2807, lon: 114.1835, arrivedMs: t0 },
    '58_in': { route: '58', forDir: 'in', place: 'Kennedy Town MTR', lat: 22.2814, lon: 114.1289, arrivedMs: t0 }
  };
  const clearedIn = MB.updateTerminusMemory(memIn, { polledMs: t0, buses: [] }, {
    polledMs: t0 + 60000,
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 0.75 },
      { id: '58-in-1', route: '58', dir: 'in', pos: 0.85 }
    ]
  }, t0 + 60000);
  assert.equal(clearedIn['69X_in'], undefined, 'Departing 69X_in bus on leg 0 (pos 0.75) must clear Causeway Bay memory');
  assert.equal(clearedIn['58_in'], undefined, 'Departing 58_in bus on leg 0 (pos 0.85) must clear Kennedy Town memory');
});
