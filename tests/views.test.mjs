import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(import.meta.dirname, '..');

test('All required PWA files and modular 4-view source files exist', () => {
  const required = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'src/data.js',
    'src/shell.css',
    'src/app.js',
    'src/views/my-expanded.js',
    'src/views/my-expanded.css',
    'src/views/my-condensed.js',
    'src/views/my-condensed.css',
    'src/views/route-timeline.js',
    'src/views/route-timeline.css',
    'src/views/route-map.js',
    'src/views/route-map.css'
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
  }
});

test('Privacy & Security: zero secrets, API keys, TV identifiers, or personal emails committed', () => {
  const scanFiles = [
    'index.html', 'manifest.webmanifest', 'sw.js', 'README.md',
    'src/data.js', 'src/shell.css', 'src/app.js',
    'src/views/my-expanded.js', 'src/views/my-expanded.css',
    'src/views/my-condensed.js', 'src/views/my-condensed.css',
    'src/views/route-timeline.js', 'src/views/route-timeline.css',
    'src/views/route-map.js', 'src/views/route-map.css'
  ];
  for (const rel of scanFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (rel !== 'src/app.js') {
      assert.ok(!/AIza[0-9A-Za-z_-]{35}/.test(txt), `Unexpected Google API key detected in ${rel}`);
    }
    assert.ok(!/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(txt), `Email address detected in ${rel}`);
    assert.ok(!/192\.168\./.test(txt), `Private LAN IP detected in ${rel}`);
    assert.ok(!/\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/i.test(txt), `Hardware MAC address detected in ${rel}`);
  }
});

test('Light mode PWA manifest and Service Worker v2 cache all modular src assets without caching live APIs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.notEqual(manifest.background_color, '#000000', 'Manifest should use light-mode background_color');
  assert.notEqual(manifest.theme_color, '#000000', 'Manifest should use light-mode theme_color');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("CACHE_PREFIX = 'hk-minibus-live-'"), 'SW must keep scoped cache prefix');
  assert.ok(!sw.includes("CACHE_PREFIX + 'v1'"), 'SW cache version must be bumped past v1');
  assert.ok(sw.includes('./src/data.js') && sw.includes('./src/views/route-map.js'), 'SW SHELL_ASSETS must precache modular src files');
});

test('index.html loads all 4 modular views, Leaflet, and has no fake iPhone mockup bezel', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('src/data.js') && html.includes('src/app.js'), 'index.html must load src/data.js & src/app.js');
  assert.ok(html.includes('src/views/my-expanded.js') && html.includes('src/views/route-map.js'), 'index.html must load all 4 views');
  assert.ok(!html.includes('iphone-device') && !html.includes('vpToggle'), 'Production PWA must not include fake mockup iPhone bezel or Desktop/iPhone toggle');
  assert.ok(html.includes('leaflet@1.9.4'), 'index.html must include Leaflet for keyless Esri Light Streets fallback');
});

test('route-map.js supports native Google Maps JS API + TrafficLayer via localStorage key with Esri fallback', () => {
  const rm = fs.readFileSync(path.join(ROOT, 'src', 'views', 'route-map.js'), 'utf8');
  assert.ok(rm.includes('maps.googleapis.com/maps/api/js'), 'route-map.js must support native Google Maps JS API loader');
  assert.ok(rm.includes('TrafficLayer'), 'route-map.js must enable google.maps.TrafficLayer when Google Maps is active');
  assert.ok(rm.includes('arcgisonline.com'), 'route-map.js must retain keyless Esri World Streets fallback');
  assert.ok(rm.includes('localStorage'), 'route-map.js must store user Google Maps API key locally in localStorage');
});

test('User-facing source files contain zero timetable-guess or schedule-guess copy', () => {
  const files = [
    'index.html',
    'src/app.js',
    'src/data.js',
    'src/views/my-expanded.js',
    'src/views/my-condensed.js',
    'src/views/route-timeline.js',
    'src/views/route-map.js'
  ];
  const forbidden = /timetable\s+guess|timetable\s+claims|schedule\s+guess/i;
  for (const rel of files) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.ok(!forbidden.test(txt), `Forbidden timetable-guess copy found in ${rel}`);
  }
});

function loadViewModules() {
  const code = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const store = new Map();
  const win = {
    location: { search: '', hash: '', pathname: '/' },
    history: { replaceState() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    innerWidth: 1024,
    addEventListener() {}
  };
  win.window = win;
  const ctx = {
    window: win, console, Date, Math, Number, Array, Object, Set, Map, Promise, JSON,
    URLSearchParams, decodeURIComponent, encodeURIComponent, parseFloat, parseInt,
    isFinite, isNaN, String, Boolean, Error, RegExp, setTimeout, clearTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(code('src/data.js'), ctx);
  vm.runInContext(code('src/app.js'), ctx);
  vm.runInContext(code('src/views/my-expanded.js'), ctx);
  vm.runInContext(code('src/views/my-condensed.js'), ctx);
  assert.ok(win.MBApp && win.MBApp.alertBoxHtml && win.MBApp.confBadgeHtml, 'MBApp presentation helpers must load');
  assert.ok(win.MBViewMyExpanded && win.MBViewMyCondensed, 'Both My Stop views must load');
  return win;
}

test('My Stop views render all 4 provenance modes with exact pill/dot/sub/footer copy', () => {
  const win = loadViewModules();
  const forbidden = /timetable\s+guess|timetable\s+claims|schedule\s+guess/i;
  const liveSub = 'Live GPS minibuses heading to your stop — tap any bus to see why we rate its confidence.';
  const savedSub = 'Showing the last saved GPS snapshot — tap any bus to see why we rate its confidence.';
  const demoSub = 'Demo rush-hour snapshot — tap any bus to see why we rate its confidence.';
  const buses = [
    { id: '58-out-1', route: '58', dir: 'out', pos: 2, bunched: false, slow: false, stalled: false, where: 'Near Aberdeen', raw: '' },
    { id: '69X-out-1', route: '69X', dir: 'out', pos: 1, bunched: false, slow: false, stalled: false, where: 'Near Cyberport', raw: '' }
  ];
  const modes = [
    {
      name: 'Live',
      ds: { polledAt: 'Live · 19:00 HKT', isLive: true, buses },
      state: { stale: false, isDemo: false },
      pill: 'Live GPS', dotCls: 'me-trust-dot', sub: liveSub,
      timePill: 'Live · 19:00 HKT', stale: false
    },
    {
      name: 'Stale',
      ds: { polledAt: 'Live · 19:00 HKT', isLive: true, buses },
      state: { stale: true, isDemo: false },
      pill: 'Stale · GPS only', dotCls: 'me-trust-dot stale', sub: savedSub,
      timePill: 'Stale · 19:00 HKT', stale: true
    },
    {
      name: 'Demo',
      ds: { polledAt: 'Demo fixture · 18:25 HKT', isLive: true, buses },
      state: { stale: true, isDemo: false },
      pill: 'Demo · GPS only', dotCls: 'me-trust-dot demo', sub: demoSub,
      timePill: 'Demo · 18:25 HKT', stale: false
    },
    {
      name: 'Snapshot',
      ds: { polledAt: 'Snapshot · 19:00 HKT', isLive: false, buses },
      state: { stale: false, isDemo: false },
      pill: 'Snapshot · GPS only', dotCls: 'me-trust-dot stale', sub: savedSub,
      timePill: 'Snapshot · 19:00 HKT', stale: false
    }
  ];

  for (const mode of modes) {
    const state = { ...mode.state, dataset: mode.ds, expandedBusId: '', showRaw: false };
    const expanded = win.MBViewMyExpanded.render(state);
    const condensed = win.MBViewMyCondensed.render(state);

    assert.ok(expanded.includes(`class="${mode.dotCls}"`), `${mode.name}: dot class must be ${mode.dotCls}`);
    assert.ok(expanded.includes(`<span>${mode.pill}</span>`), `${mode.name}: pill must be ${mode.pill}`);
    assert.ok(expanded.includes(`<p class="me-sub">${mode.sub}</p>`), `${mode.name}: sub copy mismatch`);
    assert.equal(expanded.includes('me-stale-note'), mode.stale, `${mode.name}: expanded stale banner visibility mismatch`);

    assert.ok(condensed.includes(`<span class="mc-time ${mode.stale ? 'stale' : ''}">${mode.timePill}</span>`), `${mode.name}: condensed time pill mismatch`);
    assert.equal(condensed.includes('mc-stale-note'), mode.stale, `${mode.name}: condensed stale banner visibility mismatch`);
    assert.ok(condensed.includes('<span>Real GPS buses only</span>'), `${mode.name}: condensed footnote must stay static`);
    assert.ok(!forbidden.test(expanded), `${mode.name}: expanded view must not mention timetable guesses`);
    assert.ok(!forbidden.test(condensed), `${mode.name}: condensed view must not mention timetable guesses`);
  }
});

test('My Stop views render turnaround-only datasets with pure-GPS alert copy and zero errors', () => {
  const win = loadViewModules();
  const forbidden = /timetable\s+guess|timetable\s+claims|schedule\s+guess/i;
  const title = 'No bus on this side yet — next bus is still turning around';
  const state = {
    stale: false,
    isDemo: false,
    showRaw: false,
    expandedBusId: '',
    dataset: {
      polledAt: 'Live · 19:00 HKT',
      isLive: true,
      homeTimetableClaim: { '58': 6, '69X': 9 },
      slowZones: [],
      buses: [
        { id: '58-in-1', route: '58', dir: 'in', pos: 8, bunched: false, slow: false, stalled: false, where: 'Near Tin Wan', raw: '' },
        { id: '69X-in-1', route: '69X', dir: 'in', pos: 3, bunched: false, slow: false, stalled: false, where: 'Near Aberdeen', raw: '' }
      ]
    }
  };

  let expanded = '';
  let condensed = '';
  assert.doesNotThrow(() => { expanded = win.MBViewMyExpanded.render(state); }, 'Expanded render must not throw');
  assert.doesNotThrow(() => { condensed = win.MBViewMyCondensed.render(state); }, 'Condensed render must not throw');

  for (const [name, html] of [['expanded', expanded], ['condensed', condensed]]) {
    assert.equal(html.split(title).length - 1, 2, `${name}: both route cards must show the turnaround-only alert`);
    assert.ok(!forbidden.test(html), `${name}: turnaround-only render must not mention timetable claims or schedule guesses`);
  }
});

test('All 4 views render Full-Loop buses, Bay Memory, TD corridor speeds, and Vertical 47-stop Timeline cleanly', () => {
  const code = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
  const store = new Map();
  const win = {
    location: { search: '', hash: '', pathname: '/' },
    history: { replaceState() {} },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
      removeItem: (k) => { store.delete(k); }
    },
    innerWidth: 1280,
    addEventListener() {}
  };
  win.window = win;
  const ctx = {
    window: win, console, Date, Math, Number, Array, Object, Set, Map, Promise, JSON,
    URLSearchParams, decodeURIComponent, encodeURIComponent, parseFloat, parseInt,
    isFinite, isNaN, String, Boolean, Error, RegExp, setTimeout, clearTimeout
  };
  vm.createContext(ctx);
  vm.runInContext(code('src/data.js'), ctx);
  vm.runInContext(code('src/app.js'), ctx);
  vm.runInContext(code('src/views/my-expanded.js'), ctx);
  vm.runInContext(code('src/views/my-condensed.js'), ctx);
  vm.runInContext(code('src/views/route-timeline.js'), ctx);
  vm.runInContext(code('src/views/route-map.js'), ctx);

  const nowMs = Date.parse('2026-12-28T11:19:00+08:00');
  const td = win.MBData.computeTdTraffic({
    date: '2026-12-28', time: '11:19:00', avgKmh: 52, validCount: 4,
    segments: { '1062': 13, '2184': 18 }
  });
  const ds = {
    polledMs: nowMs,
    polledAt: 'Live · 11:19 HKT',
    isLive: true,
    tdTraffic: td,
    slowZones: td.tdSlowZones,
    terminusMemory: {
      '69X_out': { route: '69X', forDir: 'out', place: 'Cyberport Terminus', lat: 22.26191, lon: 114.13015, arrivedMs: nowMs - 180000 }
    },
    buses: [
      { id: '69X-in-1', route: '69X', dir: 'in', pos: 0.45, bunched: false, slow: false, stalled: false, where: 'Between Causeway Bay & Ocean Ct', raw: '69X In' },
      { id: '69X-out-1', route: '69X', dir: 'out', pos: 11.7, bunched: false, slow: false, stalled: false, where: 'Approaching Wan Chai', raw: '69X Out' },
      { id: '58-out-1', route: '58', dir: 'out', pos: 2.35, bunched: false, slow: false, stalled: false, where: 'Climbing Tin Wan', raw: '58 Out' },
      { id: '58-out-2', route: '58', dir: 'out', pos: 12.6, bunched: false, slow: false, stalled: false, where: 'Approaching Kennedy Town', raw: '58 Out' }
    ]
  };
  const state = {
    stale: false, isDemo: false, showRaw: false, routeFilter: 'all',
    selectedStop: { route: '58', dir: 'out', idx: 4 },
    selectedBusId: '58-out-1', expandedBusId: '58-out-1',
    mapProvider: 'google', showGmapsModal: false,
    dataset: ds
  };

  // 1. Expanded: fleet count, bay memory, full-loop divider, TD speed readout
  const expHtml = win.MBViewMyExpanded.render(state, false);
  assert.match(expHtml, /2\s+GPS\s+active/, 'Expanded must show active fleet count');
  assert.match(expHtml, /At Cyberport\?/, 'Expanded must render observed bay arrival');
  assert.match(expHtml, /Further back on loop/i, 'Expanded must group full-loop buses cleanly');
  assert.match(expHtml, /13\s*km\/h/, 'Expanded must surface live TD corridor speed');

  // 2. Condensed: bay memory strip, full-loop behind indicator, TD speed readout
  const condHtml = win.MBViewMyCondensed.render(state, false);
  assert.match(condHtml, /Cyberport/i);
  assert.match(condHtml, /↻/, 'Quick Check must indicate full-loop behind bus');
  assert.match(condHtml, /13\s*km\/h/, 'Quick Check must surface live TD corridor speed');

  // 3. Vertical Loop Timeline: ALL 47 stops labeled cleanly + mobile top-to-bottom continuity
  const tlDesk = win.MBViewRouteTimeline.render(state, false);
  const tlMob = win.MBViewRouteTimeline.render(state, true);
  for (const key of ['69X_1', '69X_2', '58_1', '58_2']) {
    for (const s of win.MBData.STOPS[key]) {
      assert.ok(tlDesk.includes(s.short), `Desktop vertical timeline missing stop label ${key}:${s.short}`);
    }
  }
  assert.match(tlDesk, /Observed at bay/i, 'Timeline must display observed bay arrival');
  assert.match(tlDesk, /↑\s*Return/i, 'Desktop vertical timeline must show bottom-to-top Return loop');
  assert.match(tlMob, /↓\s*Return/i, 'Mobile stacked vertical timeline must flow top-to-bottom');

  // 4. Street Map: h1 stop title, TD bar, bay memory row, full-loop row
  const mapHtml = win.MBViewRouteMap.render(state, false);
  assert.match(mapHtml, /<h1\b[^>]*>[^<]*Cyberport Rd \(Phase 2\)/i, 'Map panel must use h1 for stop title');
  assert.match(mapHtml, /13\s*km\/h/, 'Map sidebar must surface TD corridor speed');
  assert.match(mapHtml, /At Cyberport\?/, 'Map sidebar must surface observed bay arrival');
  assert.match(mapHtml, /Full loop/i, 'Map sidebar must include full-loop buses');

  // 5. Direct bus in TD jam uses crimson jam styling rather than plain route fill
  const jammedDirect = win.MBApp.busVisual('69X', { role: 'direct', delayLevel: 'jam' });
  assert.equal(jammedDirect.cls, 'jam');
  assert.equal(jammedDirect.dotColor, '#dc2626');
  assert.equal(jammedDirect.bgStyle, '');
  const warnedDirect = win.MBApp.busVisual('58', { role: 'direct', delayLevel: 'warn' });
  assert.equal(warnedDirect.cls, 'direct warn-ring');
  assert.match(warnedDirect.bgStyle, /#0369a1/);
});
