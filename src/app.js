/* Production Live-First PWA Controller — 4-view router, persistence, refresh loop & error reporting */
window.MBApp = (() => {
  'use strict';

  const VIEWS = ['my-expanded', 'my-condensed', 'route-timeline', 'route-map'];
  const VIEW_META = {
    'my-expanded': { tab: 'Expanded', aria: 'My Stop — Clean Expanded', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h6"/></svg>' },
    'my-condensed': { tab: 'Cards', aria: 'My Stop — Decision Cards', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/></svg>' },
    'route-timeline': { tab: 'Timeline', aria: 'Full Route — Bus Timeline', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16"/><circle cx="7" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="17" cy="12" r="2"/></svg>' },
    'route-map': { tab: 'Map', aria: 'Full Route — Live Street Map', icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>' }
  };
  const REFRESH_MS = 25000;
  const STALE_MS = 90000;
  const FETCH_TIMEOUT_MS = 10000;
  const STORE_VIEW = 'mb_view';
  const STORE_GMAPS_KEY = 'mb_gmaps_key';
  const STORE_MAP_PROVIDER = 'mb_map_provider';
  const STORE_TERMINUS = 'mb_terminus_memory';
  const TERMINUS_TTL_MS = 12 * 60 * 1000;
  // Public browser Maps JS key restricted to https://k3nnykw.github.io/hk-minibus-live/*
  // (Maps JavaScript API only, daily quota capped within the 10k/mo free tier).
  const PUBLIC_GMAPS_KEY = 'AIzaSyCqS-80KxG5uUrGQsWRboDQhaUuY7-wO24';
  const params = new URLSearchParams(window.location.search || '');
  const isDemo = params.get('demo') === '1';

  function safeGet(key) {
    try { return window.localStorage.getItem(key); } catch (_) { return null; }
  }
  function safeSet(key, val) {
    try {
      if (val == null) window.localStorage.removeItem(key);
      else window.localStorage.setItem(key, val);
    } catch (_) { /* storage unavailable / private mode */ }
  }
  function loadTerminusMemory(nowMs) {
    const raw = safeGet(STORE_TERMINUS);
    if (!raw) return {};
    let parsed;
    try { parsed = JSON.parse(raw); } catch (_) { return {}; }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const out = {};
    for (const key of Object.keys(parsed)) {
      const entry = parsed[key];
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const arrived = Number(entry.arrivedMs);
      if (!Number.isFinite(arrived) || now - arrived > TERMINUS_TTL_MS || arrived > now + 60000) continue;
      out[key] = entry;
    }
    return out;
  }
  function saveTerminusMemory(mem) {
    safeSet(STORE_TERMINUS, JSON.stringify(mem || {}));
  }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // ── Map provider + Google Maps key persistence ──
  function getCustomGoogleMapsKey() {
    const v = safeGet(STORE_GMAPS_KEY);
    return v ? String(v).trim() : '';
  }
  function getGoogleMapsKey() {
    return getCustomGoogleMapsKey() || PUBLIC_GMAPS_KEY;
  }
  function setGoogleMapsKey(key) {
    const k = key == null ? '' : String(key).trim();
    safeSet(STORE_GMAPS_KEY, k || null);
    return k;
  }
  function getMapProvider() {
    const stored = safeGet(STORE_MAP_PROVIDER);
    if (stored === 'esri') return 'esri';
    if (stored === 'google') return 'google';
    return PUBLIC_GMAPS_KEY ? 'google' : 'esri';
  }
  function setMapProvider(provider, opts) {
    const p = provider === 'google' ? 'google' : 'esri';
    safeSet(STORE_MAP_PROVIDER, p);
    state.mapProvider = p;
    state.showGmapsModal = p === 'google' ? !getGoogleMapsKey() : false;
    if (!opts || !opts.skipRender) render();
    return p;
  }

  // One-click #gmaps_key=... import: save locally, use Google Maps, strip hash from address bar
  function consumeHashKey() {
    const hash = window.location.hash || '';
    if (!hash || hash.indexOf('gmaps_key=') === -1) return false;
    const m = hash.match(/[#&]gmaps_key=([^&]*)/);
    if (!m) return false;
    let key = '';
    try { key = decodeURIComponent(m[1].replace(/\+/g, ' ')); } catch (_) { key = m[1]; }
    key = key.trim();
    if (key) {
      safeSet(STORE_GMAPS_KEY, key);
      safeSet(STORE_MAP_PROVIDER, 'google');
    }
    try {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } catch (_) { /* history unavailable */ }
    return !!key;
  }
  consumeHashKey();

  // ── Canonical selection helpers ──
  function normalizeStop(route, dir, idx) {
    const safeRoute = (route === '69X' || route === '58') ? route : '58';
    let safeDir = (dir === 'in') ? 'in' : 'out';
    const list = window.MBData.STOPS[`${safeRoute}_${safeDir === 'out' ? '1' : '2'}`];
    let safeIdx = Number.isFinite(Number(idx)) ? Math.max(0, Math.min(list.length - 1, Math.floor(Number(idx)))) : 0;
    // Alight-only final terminus auto-flips to the departing opposite direction
    if (safeIdx === list.length - 1) {
      safeDir = safeDir === 'out' ? 'in' : 'out';
      safeIdx = 0;
    }
    return { route: safeRoute, dir: safeDir, idx: safeIdx };
  }

  function defaultStopForRoute(route) {
    return route === '69X' ? { route: '69X', dir: 'out', idx: 3 } : { route: '58', dir: 'out', idx: 4 };
  }

  function syncSelection(nextStop, keepFilter = true) {
    const norm = normalizeStop(nextStop.route, nextStop.dir, nextStop.idx);
    state.selectedStop = norm;
    if (!keepFilter && state.routeFilter !== 'all' && state.routeFilter !== norm.route) {
      state.routeFilter = 'all';
    }
    if (state.dataset) {
      const arr = window.MBData.getStopArrivals(state.dataset, norm.route, norm.dir, norm.idx);
      if (arr.length) {
        state.selectedBusId = arr[0].bus.id;
        state.expandedBusId = arr[0].bus.id;
      }
    }
  }

  function canFlipDirection(stop) {
    const oppDir = stop.dir === 'out' ? 'in' : 'out';
    const oppList = window.MBData.STOPS[`${stop.route}_${oppDir === 'out' ? '1' : '2'}`];
    const oppIdx = window.MBData.findOppositeStopIdx(stop.route, stop.dir, stop.idx);
    return oppIdx < oppList.length - 1;
  }

  function ensureBusSelection() {
    const ds = state.dataset;
    if (!ds) return;
    const all = Array.isArray(ds.buses) ? ds.buses : [];
    const ids = new Set(all.map(b => b.id));
    if (!state.expandedBusId || !ids.has(state.expandedBusId)) {
      const arr = window.MBData.getStopArrivals(ds, state.selectedStop.route, state.selectedStop.dir, state.selectedStop.idx);
      const pick = arr.length ? arr[0].bus.id : (all[0] ? all[0].id : '');
      state.expandedBusId = pick;
      state.selectedBusId = pick;
    }
    if (!state.selectedBusId || !ids.has(state.selectedBusId)) {
      state.selectedBusId = state.expandedBusId;
    }
  }

  // ── Presentation helpers shared across views ──
  function confBadgeHtml(conf, label) {
    const c = (conf === 'high' || conf === 'med' || conf === 'low') ? conf : 'low';
    return `<span class="conf-badge ${c}"><span class="bars ${c}"><i></i><i></i><i></i></span>${esc(label || '')}</span>`;
  }

  function etaTone(item) {
    if (item && item.delayLevel === 'jam') return 'jam';
    return (item && item.conf) || 'low';
  }

  function sigHtml(item, asPill) {
    if (!item || item.conf === 'loop') return '';
    if (item.conf === 'term') {
      return asPill ? '<span class="sig-pill term">Observed</span>' : '<span class="sig term">Observed</span>';
    }
    const c = (item.conf === 'high' || item.conf === 'med' || item.conf === 'low') ? item.conf : 'low';
    const core = `<span class="sig ${c}"><span class="sig-bars"><i></i><i></i><i></i></span>${esc(item.confLabel || '')}</span>`;
    const sig = asPill ? `<span class="sig-pill ${c}">${core}</span>` : core;
    const delay = item.delayTag
      ? `<span class="delay-tag ${item.delayLevel === 'jam' ? 'jam' : 'warn'}">${esc(item.delayTag)}</span>`
      : '';
    return `<span class="sig-group">${sig}${delay}</span>`;
  }

  function busVisual(route, b) {
    const isDirect = !!b && b.role === 'direct';
    const routeColor = route === '69X' ? '#047857' : '#0369a1';
    let cls;
    let dotColor;
    if (b && b.delayLevel === 'jam') {
      cls = 'jam';
      dotColor = '#dc2626';
    } else if (isDirect) {
      cls = b.delayLevel === 'warn' ? 'direct warn-ring' : 'direct';
      dotColor = routeColor;
    } else if (b && b.role === 'turnaround') {
      cls = 'turn';
      dotColor = '#d97706';
    } else {
      cls = 'loop';
      dotColor = '#64748b';
    }
    return {
      cls,
      dotColor,
      color: dotColor,
      bgStyle: cls.startsWith('direct') ? 'style="background:' + routeColor + '"' : ''
    };
  }

  function alertBoxHtml(alert) {
    if (!alert) return '';
    const cls = alert.kind === 'warn' ? 'warn' : 'ok';
    const ico = alert.kind === 'warn' ? '!' : '✓';
    return `
      <div class="alert-box ${cls}" role="status">
        <span class="alert-ico" aria-hidden="true">${ico}</span>
        <div>
          <strong style="display:block;font-weight:700">${esc(alert.title)}</strong>
          <span style="display:block;margin-top:2px;font-size:11.5px;opacity:0.92">${esc(alert.body)}</span>
        </div>
      </div>
    `;
  }

  // ── Application state ──
  const queryView = VIEWS.includes(params.get('view')) ? params.get('view') : null;
  const storedView = safeGet(STORE_VIEW);
  const initialView = queryView || (VIEWS.includes(storedView) ? storedView : 'my-expanded');
  const initialProvider = getMapProvider();
  const initialStopRaw = {
    route: params.get('sr') || '58',
    dir: params.get('sd') || 'out',
    idx: params.has('si') ? Number(params.get('si')) : 4
  };

  const state = {
    view: initialView,
    dataset: null,
    loading: !isDemo,
    error: null,
    errorDetail: '',
    stale: false,
    isDemo,
    expandedBusId: params.get('bus') || '',
    showRaw: params.get('raw') === '1',
    routeFilter: (params.get('rf') === '69X' || params.get('rf') === '58') ? params.get('rf') : 'all',
    selectedStop: normalizeStop(initialStopRaw.route, initialStopRaw.dir, initialStopRaw.idx),
    selectedBusId: params.get('bus') || '',
    showGmapsModal: params.get('gmaps') === '1',
    mapProvider: initialProvider
  };
  if (state.routeFilter !== 'all' && state.selectedStop.route !== state.routeFilter) {
    state.selectedStop = defaultStopForRoute(state.routeFilter);
  }
  let terminusMemory = loadTerminusMemory(Date.now());
  let lastLiveDataset = null;

  // ── Uncaught error capture for automated verification ──
  const mbErrors = [];
  function recordError(err) {
    let msg = err;
    if (err && typeof err === 'object') msg = err.message || (err.reason && (err.reason.message || err.reason)) || String(err);
    msg = String(msg || 'Unknown error');
    mbErrors.push(msg);
    if (mbErrors.length > 8) mbErrors.shift();
    document.documentElement.dataset.mbErrors = mbErrors.join(' | ');
  }
  window.__mbErrors = mbErrors;

  // ── Skeleton / boot error templates ──
  function skeletonHtml() {
    return `
      <div class="boot-scroll">
      <div class="app-skeleton" aria-busy="true" aria-label="Loading live GPS sweep">
        <div class="sk-head">
          <div class="sk-line sk-w40"></div>
          <div class="sk-pill"></div>
        </div>
        <div class="sk-grid">
          <div class="sk-card">
            <div class="sk-row"><div class="sk-blob"></div><div class="sk-line sk-w50"></div></div>
            <div class="sk-line sk-huge sk-w70"></div>
            <div class="sk-line sk-w90"></div>
            <div class="sk-line sk-w60"></div>
          </div>
          <div class="sk-card">
            <div class="sk-row"><div class="sk-blob"></div><div class="sk-line sk-w50"></div></div>
            <div class="sk-line sk-huge sk-w60"></div>
            <div class="sk-line sk-w90"></div>
            <div class="sk-line sk-w50"></div>
          </div>
        </div>
        <div class="sk-foot">Connecting to HK eGMB live GPS sweep · 47 stops…</div>
      </div>
      </div>
    `;
  }

  function bootErrorHtml() {
    return `
      <div class="boot-scroll">
      <div class="boot-error" role="alert">
        <div class="boot-error-ico" aria-hidden="true">!</div>
        <h2>Can't reach the live GPS feed</h2>
        <p>${esc(state.error || 'The live sweep failed. Check your connection and try again.')}</p>
        <button type="button" class="retry-btn" data-act="retry">Retry live sweep</button>
      </div>
      </div>
    `;
  }

  // ── Shell chrome (topbar meta, refresh button, error banner) ──
  function ensureMobileTabbar() {
    if (document.querySelector('.mobile-tabbar, #tabBar')) return;
    const nav = document.createElement('nav');
    nav.className = 'mobile-tabbar';
    nav.id = 'tabBar';
    nav.setAttribute('aria-label', 'View switcher');
    nav.innerHTML = VIEWS.map(v =>
      `<button type="button" class="tab-btn" data-view="${v}" aria-label="${VIEW_META[v].aria}"><span class="tab-ico">${VIEW_META[v].icon}</span><span class="tab-lbl">${VIEW_META[v].tab}</span></button>`
    ).join('');
    document.body.appendChild(nav);
  }

  function ensureBanner() {
    let el = document.getElementById('errBanner');
    if (el) return el;
    const stage = document.getElementById('appStage');
    if (!stage || !stage.parentNode) return null;
    el = document.createElement('div');
    el.id = 'errBanner';
    el.className = 'err-banner';
    el.setAttribute('role', 'status');
    stage.parentNode.insertBefore(el, stage);
    return el;
  }

  function updateErrorBanner() {
    const el = ensureBanner();
    if (!el) return;
    if (state.error && state.dataset) {
      const note = state.dataset.polledAt
        ? ` Showing last sweep (${state.dataset.polledAt}).`
        : '';
      el.innerHTML = `<span class="err-msg"><strong>${esc(state.error)}</strong>${esc(note)}</span><button type="button" class="err-retry" data-act="retry">Retry</button>`;
      el.classList.add('on');
      el.removeAttribute('hidden');
    } else {
      el.innerHTML = '';
      el.classList.remove('on');
      el.setAttribute('hidden', '');
    }
  }

  function updateChrome() {
    const root = document.documentElement;
    root.dataset.mbView = state.view;
    root.dataset.mbStale = state.stale ? '1' : '0';
    root.dataset.mbLoading = state.loading ? '1' : '0';
    root.dataset.mbDemo = state.isDemo ? '1' : '0';
    root.dataset.mbOnline = navigator.onLine === false ? '0' : '1';

    const meta = document.getElementById('brandMeta');
    if (meta) {
      const ds = state.dataset;
      if (state.loading && !ds) meta.textContent = 'Connecting to live GPS sweep…';
      else if (ds) {
        const count = Array.isArray(ds.buses) ? ds.buses.length : 0;
        const staleTxt = state.stale ? ' · Stale' : '';
        meta.textContent = `${ds.polledAt || 'Live'} · ${count} GPS bus${count === 1 ? '' : 'es'}${staleTxt}`;
      } else if (state.error) meta.textContent = 'Live feed offline';
    }

    const spin = !!state.loading || refreshInFlight;
    const btn = document.getElementById('fetchLiveBtn');
    if (btn) {
      btn.disabled = state.loading && !state.dataset;
      btn.classList.toggle('is-spin', spin);
      btn.classList.toggle('is-loading', spin);
      btn.setAttribute('aria-busy', spin ? 'true' : 'false');
    }
    const ft = document.getElementById('fetchLiveTxt');
    if (ft) ft.textContent = spin ? 'Updating…' : (state.error ? 'Retry Live' : 'Refresh Live');
  }

  // ── Render pipeline ──
  function render() {
    document.querySelectorAll('[data-view]').forEach(btn => {
      const v = btn.dataset.view;
      if (!VIEWS.includes(v)) return;
      const on = v === state.view;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (btn.classList.contains('tab-btn')) btn.setAttribute('aria-current', on ? 'page' : 'false');
    });

    const stage = document.getElementById('appStage');
    if (!stage) { updateErrorBanner(); return; }

    if (window.MBViewRouteMap && typeof window.MBViewRouteMap.cleanup === 'function') {
      window.MBViewRouteMap.cleanup();
    }

    const mobile = window.innerWidth <= 768;
    document.body.classList.toggle('is-mobile', mobile);
    stage.classList.toggle('is-stale', !!state.stale);

    if (!state.dataset) {
      stage.innerHTML = state.error ? bootErrorHtml() : skeletonHtml();
      updateChrome();
      updateErrorBanner();
      return;
    }

    let inner = '';
    let fullBleed = false;
    try {
      if (state.view === 'my-expanded' && window.MBViewMyExpanded) {
        inner = window.MBViewMyExpanded.render(state, mobile);
      } else if (state.view === 'my-condensed' && window.MBViewMyCondensed) {
        inner = window.MBViewMyCondensed.render(state, mobile);
      } else if (state.view === 'route-timeline' && window.MBViewRouteTimeline) {
        inner = window.MBViewRouteTimeline.render(state, mobile);
      } else if (state.view === 'route-map' && window.MBViewRouteMap) {
        inner = window.MBViewRouteMap.render(state, mobile);
        fullBleed = true;
      } else {
        inner = `<div class="boot-error"><h2>View unavailable</h2><p>Could not load ${esc(state.view)}.</p></div>`;
      }
    } catch (err) {
      recordError(err);
      inner = `<div class="boot-error" role="alert"><div class="boot-error-ico" aria-hidden="true">!</div><h2>View failed to render</h2><p>${esc(err && err.message ? err.message : err)}</p><button type="button" class="retry-btn" data-act="retry">Retry</button></div>`;
    }

    stage.innerHTML = `<div class="desktop-shell${fullBleed ? ' full-bleed' : ''}">${inner}</div>`;

    if (state.view === 'route-map' && window.MBViewRouteMap && typeof window.MBViewRouteMap.mount === 'function') {
      try {
        window.MBViewRouteMap.mount(state, mobile);
      } catch (err) {
        recordError(err);
      }
    }

    if (params.get('scroll') === 'bottom') {
      const scroller = stage.querySelector('.me-wrap, .mc-wrap, .rt-wrap') || stage.querySelector('.desktop-shell');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
    }

    updateChrome();
    updateErrorBanner();
  }

  function setState(patch) {
    if (patch && typeof patch === 'object') Object.assign(state, patch);
    render();
  }

  function setView(view) {
    if (!VIEWS.includes(view)) return;
    state.view = view;
    safeSet(STORE_VIEW, view);
    render();
  }

  // ── Live refresh loop (chained setTimeout + AbortController + reqSeq guard) ──
  let activeCtl = null;
  let reqSeq = 0;
  let pollTimer = 0;
  let ageTimer = 0;
  let refreshInFlight = false;
  let lastMobile = window.innerWidth <= 768;
  let pollHistory = [];

  function pickStuckBaseline(history, nowMs) {
    const snaps = (Array.isArray(history) ? history : [])
      .filter(s => {
        if (!s || !Number.isFinite(s.polledMs)) return false;
        const age = nowMs - s.polledMs;
        return age >= 0 && age <= 180000;
      });
    if (!snaps.length) return null;
    const eligible = snaps.filter(s => (nowMs - s.polledMs) >= 35000);
    if (eligible.length) {
      return eligible.reduce((a, b) => (b.polledMs > a.polledMs ? b : a));
    }
    return snaps.reduce((a, b) => (b.polledMs < a.polledMs ? b : a));
  }

  function updateStale() {
    const ds = state.dataset;
    const now = Date.now();
    const stale = !state.isDemo && !!(ds && Number.isFinite(ds.polledMs) && (now - ds.polledMs) >= STALE_MS);
    let memChanged = false;
    if (!state.isDemo && ds && ds.terminusMemory && typeof ds.terminusMemory === 'object') {
      const pruned = {};
      for (const k of Object.keys(ds.terminusMemory)) {
        const e = ds.terminusMemory[k];
        if (e && Number.isFinite(Number(e.arrivedMs)) && (now - Number(e.arrivedMs)) <= TERMINUS_TTL_MS && Number(e.arrivedMs) <= now + 60000) {
          pruned[k] = e;
        } else {
          memChanged = true;
        }
      }
      if (memChanged) {
        terminusMemory = pruned;
        ds.terminusMemory = pruned;
        saveTerminusMemory(pruned);
      }
    }
    const changed = stale !== state.stale || memChanged;
    state.stale = stale;
    if (ds) ds.isStale = stale;
    const root = document.documentElement;
    root.dataset.mbStale = stale ? '1' : '0';
    document.body.classList.toggle('data-stale', stale);
    const stage = document.getElementById('appStage');
    if (stage) stage.classList.toggle('is-stale', stale);
    if (changed) {
      if (state.dataset) render();
      else updateChrome();
    }
  }

  function scheduleNext(delay) {
    clearTimeout(pollTimer);
    pollTimer = 0;
    if (state.isDemo || document.hidden) return;
    pollTimer = setTimeout(() => {
      pollTimer = 0;
      refreshLive(false);
    }, Number.isFinite(delay) ? delay : REFRESH_MS);
  }

  function pausePolling() {
    clearTimeout(pollTimer);
    pollTimer = 0;
    reqSeq++;
    if (activeCtl) {
      const c = activeCtl;
      activeCtl = null;
      try { c.abort(); } catch (_) { /* already settled */ }
    }
    refreshInFlight = false;
    updateChrome();
  }

  async function refreshLive(userInitiated) {
    if (state.isDemo) {
      state.dataset = window.MBData.getDemoDataset(Date.now());
      state.loading = false;
      state.error = null;
      state.errorDetail = '';
      state.stale = false;
      ensureBusSelection();
      render();
      return;
    }

    clearTimeout(pollTimer);
    pollTimer = 0;
    reqSeq++;
    const seq = reqSeq;
    if (activeCtl) {
      try { activeCtl.abort(); } catch (_) { /* already settled */ }
    }
    const Ctl = typeof AbortController === 'function' ? AbortController : null;
    const ctl = Ctl ? new Ctl() : null;
    activeCtl = ctl;
    refreshInFlight = true;

    if (!state.dataset) {
      state.loading = true;
      state.error = null;
      render();
    } else {
      updateChrome();
    }

    let ds;
    try {
      ds = await window.MBData.fetchLiveDataset({
        signal: ctl ? ctl.signal : undefined,
        prevDataset: pickStuckBaseline(pollHistory, Date.now()) || undefined,
        timeoutMs: FETCH_TIMEOUT_MS
      });
    } catch (err) {
      if (seq !== reqSeq) return; // superseded or paused
      refreshInFlight = false;
      activeCtl = null;
      state.loading = false;
      state.error = 'Live GPS sweep failed — retrying automatically.';
      state.errorDetail = err && err.message ? err.message : String(err || '');
      document.documentElement.dataset.mbLastError = state.errorDetail;
      if (!state.dataset) render();
      else { updateChrome(); updateErrorBanner(); }
      scheduleNext(REFRESH_MS);
      return;
    }

    if (seq !== reqSeq) return;
    refreshInFlight = false;
    activeCtl = null;
    state.loading = false;
    state.error = null;
    state.errorDetail = '';
    state.dataset = ds;
    if (window.MBData && typeof window.MBData.updateTerminusMemory === 'function') {
      terminusMemory = window.MBData.updateTerminusMemory(terminusMemory, lastLiveDataset, ds, ds.polledMs);
      saveTerminusMemory(terminusMemory);
      ds.terminusMemory = terminusMemory;
      lastLiveDataset = ds;
    }
    if (Number.isFinite(ds.polledMs)) {
      pollHistory.push(ds);
      pollHistory = pollHistory.filter(s => s && Number.isFinite(s.polledMs) && (ds.polledMs - s.polledMs) <= 180000);
      if (pollHistory.length > 8) pollHistory = pollHistory.slice(-8);
    }
    state.stale = false;
    updateStale();
    ensureBusSelection();
    render();
    scheduleNext(REFRESH_MS);
  }

  // ── Delegated interactions ──
  function handleAction(el, ev) {
    const act = el.dataset.act;
    if (!act) return;
    if (act === 'selectBus') {
      state.expandedBusId = el.dataset.id;
      state.selectedBusId = el.dataset.id;
      render();
    } else if (act === 'toggleRaw') {
      state.showRaw = !state.showRaw;
      render();
    } else if (act === 'routeFilter') {
      const val = el.dataset.val;
      state.routeFilter = (val === '69X' || val === '58') ? val : 'all';
      if (state.routeFilter !== 'all' && state.selectedStop.route !== state.routeFilter) {
        syncSelection(defaultStopForRoute(state.routeFilter), true);
      }
      render();
    } else if (act === 'selectStop') {
      syncSelection({
        route: el.dataset.route,
        dir: el.dataset.dir,
        idx: Number(el.dataset.idx)
      }, false);
      render();
    } else if (act === 'flipDir') {
      const s = state.selectedStop;
      if (canFlipDirection(s)) {
        const nextDir = s.dir === 'out' ? 'in' : 'out';
        const nextIdx = window.MBData.findOppositeStopIdx(s.route, s.dir, s.idx);
        syncSelection({ route: s.route, dir: nextDir, idx: nextIdx }, true);
        render();
      }
    } else if (act === 'retry' || act === 'refresh') {
      refreshLive(true);
    }
  }

  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const target = e.target && e.target.closest ? e.target : null;
      if (!target) return;
      const viewBtn = target.closest('[data-view]');
      if (viewBtn && VIEWS.includes(viewBtn.dataset.view)) {
        setView(viewBtn.dataset.view);
        return;
      }
      const refreshBtn = target.closest('#fetchLiveBtn, [data-act="refresh"]');
      if (refreshBtn) {
        e.preventDefault();
        refreshLive(true);
        return;
      }
      const actEl = target.closest('[data-act]');
      if (actEl) handleAction(actEl, e);
    });

    document.addEventListener('change', (e) => {
      const sel = e.target && e.target.closest ? e.target.closest('[data-change="stopPicker"]') : null;
      if (!sel) return;
      const parts = String(sel.value || '').split('|');
      syncSelection({ route: parts[0], dir: parts[1], idx: Number(parts[2]) }, false);
      render();
    });

    // Keyboard activation (Enter / Space) for role="button" elements
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      const el = e.target && e.target.closest ? e.target.closest('[role="button"][data-act]') : null;
      if (!el) return;
      if (e.target !== el && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
      e.preventDefault();
      el.click();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        pausePolling();
      } else {
        updateStale();
        if (!state.isDemo) refreshLive(false);
      }
    });
    window.addEventListener('pagehide', () => pausePolling());
    window.addEventListener('pageshow', (e) => {
      if (!document.hidden && !state.isDemo && e.persisted) refreshLive(false);
    });
    window.addEventListener('online', () => {
      updateChrome();
      if (!document.hidden && !state.isDemo) refreshLive(false);
    });
    window.addEventListener('offline', () => updateChrome());
    window.addEventListener('hashchange', () => {
      if (consumeHashKey()) {
        state.mapProvider = getMapProvider();
        state.showGmapsModal = false;
        render();
      }
    });

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const mobile = window.innerWidth <= 768;
        if (mobile !== lastMobile) {
          lastMobile = mobile;
          render();
        }
      }, 150);
    });
  }

  function init() {
    window.addEventListener('error', (ev) => recordError(ev.error || ev.message || 'Script error'));
    window.addEventListener('unhandledrejection', (ev) => recordError(ev.reason || 'Unhandled rejection'));
    document.documentElement.dataset.mbErrors = '';

    ensureMobileTabbar();
    lastMobile = window.innerWidth <= 768;

    if (state.isDemo) {
      state.dataset = window.MBData.getDemoDataset(Date.now());
      state.loading = false;
      state.error = null;
      ensureBusSelection();
    }

    safeSet(STORE_VIEW, state.view);
    bindGlobalEvents();
    updateStale();
    render();

    if (!ageTimer) ageTimer = setInterval(updateStale, 1000);
    if (!state.isDemo) refreshLive(false);

    if ('serviceWorker' in navigator) {
      try {
        const hadController = !!navigator.serviceWorker.controller;
        let reloaded = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController || reloaded) return;
          reloaded = true;
          window.location.reload();
        });
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
      } catch (_) { /* unsupported */ }
    }
  }

  return {
    state, init, render, setState, setView,
    normalizeStop, syncSelection, canFlipDirection,
    confBadgeHtml, alertBoxHtml, etaTone, sigHtml, busVisual,
    getGoogleMapsKey, getCustomGoogleMapsKey, setGoogleMapsKey, getMapProvider, setMapProvider,
    pickStuckBaseline, updateStale,
    refreshNow: () => refreshLive(true)
  };
})();
