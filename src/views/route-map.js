/* View 4: Full Route — Real Interactive Street Map (Native Google Maps + Traffic OR Keyless Esri Light Streets) */
window.MBViewRouteMap = (() => {
  const HM_BOUNDS = [[22.244, 114.115], [22.285, 114.186]];
  const ESRI_TILES = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';

  let mapInst = null;
  let mapKind = null; // 'leaflet' | 'google'
  let lastBounds = null;
  let lastPadOpts = null;
  let currentMobile = false;
  let mountSeq = 0;

  // Preserved viewport (kept across bus-selection / raw-drawer / popover re-renders)
  let savedView = null; // { key, provider, center: {lat,lng}, zoom }
  let activeViewKey = '';

  // Google loader / failure state
  let gmPromise = null;
  let gmScriptKey = null;
  let gmAuthFailed = false;
  let gmLoadFailed = false;
  let gmErrorMessage = '';
  let gmListeners = [];
  let gmTrafficLayer = null;
  let gmMarkers = [];
  let gmPolylines = [];
  let gmBusOverlays = [];
  let gmProjectionOverlay = null;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function getGmapsKey() {
    try {
      if (window.MBApp && typeof window.MBApp.getGoogleMapsKey === 'function') {
        const k = window.MBApp.getGoogleMapsKey();
        if (k) return String(k).trim();
      }
    } catch (_) { /* fall through to localStorage */ }
    try {
      return String(window.localStorage.getItem('mb_gmaps_key') || '').trim();
    } catch (_) {
      return '';
    }
  }

  function saveGmapsKey(key) {
    const k = String(key || '').trim();
    try {
      if (k) window.localStorage.setItem('mb_gmaps_key', k);
      else window.localStorage.removeItem('mb_gmaps_key');
    } catch (_) { /* storage unavailable (private mode) */ }
    try {
      if (window.MBApp && typeof window.MBApp.setGoogleMapsKey === 'function') {
        window.MBApp.setGoogleMapsKey(k);
      }
    } catch (_) { /* optional helper */ }
  }

  function getTrafficPref(state) {
    if (state && typeof state.gmapsTraffic === 'boolean') return state.gmapsTraffic;
    try {
      return window.localStorage.getItem('mb_gmaps_traffic') !== '0';
    } catch (_) {
      return true;
    }
  }

  function setTrafficPref(on) {
    try { window.localStorage.setItem('mb_gmaps_traffic', on ? '1' : '0'); } catch (_) { /* ignore */ }
  }

  function getProvider(state) {
    const p = (state && state.mapProvider) || 'esri';
    return p === 'google' ? 'google' : 'esri';
  }

  function isPopoverOpen(state) {
    return !!(state && state.showGmapsModal);
  }

  // ── Shared presentation helpers (mirror app.js, with safe fallbacks) ──
  function etaTone(item) {
    if (window.MBApp && typeof window.MBApp.etaTone === 'function') return window.MBApp.etaTone(item);
    if (item && item.delayLevel === 'jam') return 'jam';
    return (item && item.conf) || 'low';
  }

  function sigHtml(item, asPill) {
    if (window.MBApp && typeof window.MBApp.sigHtml === 'function') return window.MBApp.sigHtml(item, asPill);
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
    let v = null;
    if (window.MBApp && typeof window.MBApp.busVisual === 'function') {
      try { v = window.MBApp.busVisual(route, b); } catch (_) { v = null; }
    }
    if (!v) {
      const routeCol = route === '69X' ? '#047857' : '#0369a1';
      if (b && b.role === 'direct') {
        v = { cls: b.delayLevel === 'warn' ? 'direct warn-ring' : 'direct', color: routeCol };
      } else if (b && b.delayLevel === 'jam') {
        v = { cls: 'jam', color: '#dc2626' };
      } else if (b && b.role === 'turnaround') {
        v = { cls: 'turn', color: '#d97706' };
      } else {
        v = { cls: 'loop', color: '#64748b' };
      }
    }
    const cls = v.cls || '';
    const color = v.color || v.dotColor || (route === '69X' ? '#047857' : '#0369a1');
    const bgStyle = /^direct\b/.test(cls) ? `style="background:${color}"` : '';
    return { cls, color, bgStyle };
  }

  function shortEta(ev) {
    if (!ev) return '';
    if (ev.shortEta) return String(ev.shortEta);
    const lbl = String(ev.etaLabel || '');
    if (lbl === 'Arriving') return 'Now';
    return lbl.replace(/\s*min\b/i, 'm');
  }

  function normalizeBay(e, ds) {
    if (!e) return null;
    const place = String(e.place || e.placeName || '').trim();
    if (!place) return null;
    const base = ds && Number.isFinite(Number(ds.polledMs)) ? Number(ds.polledMs) : Date.now();
    const arrived = Number(e.arrivedMs);
    const agoMin = Number.isFinite(arrived)
      ? Math.max(0, Math.round((base - arrived) / 60000))
      : Math.max(0, Math.round(Number(e.agoMin) || 0));
    const placeShort = e.placeShort || place.replace(/\s+Terminus$/i, '');
    let lat = Number(e.lat);
    let lon = Number(e.lon != null ? e.lon : e.lng);
    if (Array.isArray(e.ll)) { lat = Number(e.ll[0]); lon = Number(e.ll[1]); }
    const validLL = Number.isFinite(lat) && Number.isFinite(lon);
    return { place, placeShort, agoMin, lat, lon, validLL };
  }

  function resolveTerminusBay(ds, route, dir) {
    if (!ds) return null;
    if (window.MBData && typeof window.MBData.getTerminusBay === 'function') {
      try {
        const b = window.MBData.getTerminusBay(ds, route, dir);
        if (b) { const n = normalizeBay(b, ds); if (n) return n; }
      } catch (_) { /* fall through to raw memory */ }
    }
    const mem = ds.terminusMemory;
    if (!mem || typeof mem !== 'object') return null;
    const direct = mem[`${route}_${dir}`];
    if (direct) { const n = normalizeBay(direct, ds); if (n) return n; }
    for (const k of Object.keys(mem)) {
      const e = mem[k];
      if (!e) continue;
      if (e.route === route && (e.forDir || e.dir) === dir) {
        const n = normalizeBay(e, ds);
        if (n) return n;
      }
    }
    return null;
  }

  function getTdCorridor(ds, route) {
    const t = ds && ds.tdTraffic;
    const c = t && t.routeCorridors && t.routeCorridors[route];
    return c && c.text ? c : null;
  }

  function pinHtml(id, lid, color, cls, bgStyle, label) {
    return `<div class="mb-pin-wrap">`
      + `<svg class="mb-pin-leader" aria-hidden="true"><line id="${lid}" x1="0" y1="0" x2="0" y2="0" stroke="${color}" stroke-width="1.5" stroke-dasharray="2.5 2.5" opacity="0"/></svg>`
      + `<div class="mb-anchor-dot" style="background:${color}"></div>`
      + `<div class="mb-pin ${cls}" id="${id}" ${bgStyle}>${esc(label)}</div>`
      + `</div>`;
  }

  // Exact Liang–Barsky segment-vs-AABB intersection starting just outside the pin's own 6px anchor dot
  function segHitsBox(x1, y1, x2, y2, box) {
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len < 1) return false;
    let t0 = Math.min(0.9, 6 / len), t1 = 1.0;
    const minX = box.x - box.w / 2, maxX = box.x + box.w / 2;
    const minY = box.y - box.h / 2, maxY = box.y + box.h / 2;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const r = q / p;
      if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
      else { if (r < t0) return false; if (r < t1) t1 = r; }
      return true;
    };
    return clip(-dx, x1 - minX) && clip(dx, maxX - x1) && clip(-dy, y1 - minY) && clip(dy, maxY - y1) && t0 <= t1;
  }

  function segHitsSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    const ccw = (p1x, p1y, p2x, p2y, p3x, p3y) => (p3y - p1y) * (p2x - p1x) > (p2y - p1y) * (p3x - p1x);
    return (ccw(ax, ay, cx, cy, dx, dy) !== ccw(bx, by, cx, cy, dx, dy)) &&
           (ccw(ax, ay, bx, by, cx, cy) !== ccw(ax, ay, bx, by, dx, dy));
  }

  // Screen-space collision declutterer using marker-local SVG leaders (shared by Leaflet + Google Maps)
  function runDeclutter(opts) {
    const { toPt, size, compact, panelRight, homeLL, items } = opts;
    if (!toPt || !size || !size.x || !size.y || !items || !items.length) return;
    let homePt;
    try { homePt = toPt(homeLL); } catch (_) { homePt = null; }
    if (!homePt) return;

    const bounds = {
      left: panelRight,
      right: size.x - 8,
      top: 12,
      bottom: compact ? size.y - 280 : size.y - 46
    };
    const lblEl = document.querySelector('.mb-sel-stop-lbl');
    const lblW = (lblEl && lblEl.offsetWidth) ? lblEl.offsetWidth : 116;
    const placed = [
      { id: '__home_lbl', x: homePt.x - 10 - lblW / 2, y: homePt.y, w: lblW + 12, h: 26 },
      { id: '__home_dot', x: homePt.x, y: homePt.y, w: 24, h: 24 }
    ];
    const allAnchorBoxes = [];
    for (const item of items) {
      let p;
      try { p = toPt(item.ll); } catch (_) { p = null; }
      allAnchorBoxes.push(p ? { id: item.id, x: p.x, y: p.y, w: 10, h: 10 } : null);
    }
    const validAnchors = allAnchorBoxes.filter(Boolean);
    const placedLeaders = [];
    const placedCorridor = [];
    const sorted = [...items].sort((a, b) => (b.ll[0] - a.ll[0]) || (b.prio - a.prio));
    const offsets = [
      [0, -20], [0, 22], [68, 0], [-68, 0],
      [66, -24], [-66, -24], [66, 26], [-66, 26],
      [0, -46], [0, 48], [98, 0], [-98, 0],
      [98, -28], [-98, -28], [98, 30], [-98, 30],
      [58, -54], [-58, -54], [58, 56], [-58, 56],
      [120, -46], [-120, -46], [120, 48], [-120, 48],
      [0, -74], [0, 76], [136, 0], [-136, 0],
      [98, -72], [-98, -72], [98, 74], [-98, 74],
      [136, -64], [-136, -64], [136, 66], [-136, 66],
      [0, -100], [0, 102], [72, -96], [-72, -96], [72, 98], [-72, 98],
      [0, -126], [0, 128]
    ];

    for (const item of sorted) {
      const node = document.getElementById(item.id);
      const lineEl = document.getElementById(item.lid);
      if (!node) continue;
      let pt;
      try { pt = toPt(item.ll); } catch (_) { pt = null; }
      if (!pt) continue;
      // Off-screen skip: never clamp hidden pins onto the viewport edge
      if (pt.x < bounds.left - 12 || pt.x > bounds.right + 12 || pt.y < bounds.top - 12 || pt.y > bounds.bottom + 12) {
        node.style.left = '0px';
        node.style.top = '-20px';
        if (lineEl) lineEl.setAttribute('opacity', '0');
        continue;
      }
      const w = (node.offsetWidth || 86) + 8;
      const h = (node.offsetHeight || 24) + 6;
      const otherAnchors = validAnchors.filter(a => a.id !== item.id);
      const nearCorridor = Math.abs(pt.x - homePt.x) < 42;
      let best = null, bestScore = Infinity;
      let fallback = null, fallbackScore = Infinity;
      for (const [dx, dy] of offsets) {
        const cx = Math.min(bounds.right - w / 2, Math.max(bounds.left + w / 2, pt.x + dx));
        const cy = Math.min(bounds.bottom - h / 2, Math.max(bounds.top + h / 2, pt.y + dy));
        const overlapBoxes = placed.filter(p =>
          Math.abs(cx - p.x) < (w + p.w) / 2 && Math.abs(cy - p.y) < (h + p.h) / 2
        );
        const hitsAnchor = otherAnchors.some(a =>
          Math.abs(cx - a.x) < (w + a.w) / 2 && Math.abs(cy - a.y) < (h + a.h) / 2
        );
        const dist = Math.hypot(cx - pt.x, cy - pt.y);
        if (overlapBoxes.length || hitsAnchor) {
          const hitsHome = overlapBoxes.some(p => p.id === '__home_lbl' || p.id === '__home_dot');
          const fbScore = dist + (hitsHome ? 5000 : 0) + overlapBoxes.length * 400 + (hitsAnchor ? 250 : 0);
          if (fbScore < fallbackScore) { fallbackScore = fbScore; fallback = { x: cx, y: cy }; }
          continue;
        }
        const crossesBox = placed.some(p => segHitsBox(pt.x, pt.y, cx, cy, p)) ? 260 : 0;
        const crossesDot = otherAnchors.some(a => segHitsBox(pt.x, pt.y, cx, cy, a)) ? 220 : 0;
        const crossesLine = placedLeaders.some(l => segHitsSeg(pt.x, pt.y, cx, cy, l.x1, l.y1, l.x2, l.y2)) ? 1200 : 0;
        const homeOrderPen = nearCorridor && ((item.ll[0] > homeLL[0] && cy > homePt.y + 8) || (item.ll[0] < homeLL[0] && cy < homePt.y - 8)) ? 120 : 0;
        const sibOrderPen = placedCorridor.some(s =>
          Math.abs(pt.x - s.ptX) < 20 && ((item.ll[0] < s.lat && cy < s.cy - 4) || (item.ll[0] > s.lat && cy > s.cy + 4))
        ) ? 320 : 0;
        const score = dist + crossesBox + crossesDot + crossesLine + homeOrderPen + sibOrderPen;
        if (score < bestScore) { bestScore = score; best = { x: cx, y: cy }; }
      }
      if (!best) {
        best = fallback || {
          x: Math.min(bounds.right - w / 2, Math.max(bounds.left + w / 2, pt.x)),
          y: Math.min(bounds.bottom - h / 2, Math.max(bounds.top + h / 2, pt.y + 32))
        };
      }
      placed.push({ x: best.x, y: best.y, w, h });
      placedCorridor.push({ ptX: pt.x, lat: item.ll[0], cy: best.y });
      const rx = best.x - pt.x, ry = best.y - pt.y;
      if (Math.hypot(rx, ry) > 12) placedLeaders.push({ x1: pt.x, y1: pt.y, x2: best.x, y2: best.y });
      node.style.left = rx.toFixed(1) + 'px';
      node.style.top = ry.toFixed(1) + 'px';
      if (lineEl) {
        if (Math.hypot(rx, ry) > 12) {
          lineEl.setAttribute('x2', rx.toFixed(1));
          lineEl.setAttribute('y2', ry.toFixed(1));
          lineEl.setAttribute('opacity', '0.8');
        } else {
          lineEl.setAttribute('opacity', '0');
        }
      }
    }
  }

  function defaultVisibleArrivals(arrivals) {
    if (arrivals.length <= 4) return arrivals.slice();
    const prim = arrivals.filter(a => a.role !== 'loop');
    const loops = arrivals.filter(a => a.role === 'loop');
    if (!prim.length) return arrivals.slice(0, 4);
    const chosen = new Set([...prim.slice(0, 3), ...loops.slice(0, 1)]);
    return arrivals.filter(a => chosen.has(a));
  }


  // Persist provider via app.js + localStorage so reload never desyncs.
  function persistProvider(val, showModal) {
    const p = val === 'google' ? 'google' : 'esri';
    try { window.localStorage.setItem('mb_map_provider', p); } catch (_) { /* storage unavailable */ }
    try {
      if (window.MBApp && typeof window.MBApp.setMapProvider === 'function') {
        window.MBApp.setMapProvider(p, { skipRender: true });
      }
    } catch (_) { /* optional helper */ }
    patchState({ mapProvider: p, showGmapsModal: !!showModal });
  }

  function patchState(patch) {
    const app = window.MBApp;
    if (!app) return;
    if (typeof app.setState === 'function') {
      app.setState(patch);
      return;
    }
    if (app.state) Object.assign(app.state, patch);
    if (typeof app.render === 'function') app.render();
  }

  function cleanup() {
    // Remember viewport before tearing down so bus selection / drawer toggles do not jump
    captureViewport();
    mountSeq += 1;
    const mapEl = document.getElementById('mbLeafletMap');
    if (mapEl) mapEl.classList.remove('is-google');
    const gmEvent = window.google && window.google.maps && window.google.maps.event;
    if (gmListeners.length) {
      gmListeners.forEach(l => {
        try {
          if (gmEvent && typeof gmEvent.removeListener === 'function') gmEvent.removeListener(l);
          else if (l && typeof l.remove === 'function') l.remove();
        } catch (_) { /* ignore */ }
      });
      gmListeners = [];
    }
    if (gmTrafficLayer) {
      try { gmTrafficLayer.setMap(null); } catch (_) { /* ignore */ }
      gmTrafficLayer = null;
    }
    gmMarkers.forEach(m => { try { m.setMap(null); } catch (_) { /* ignore */ } });
    gmMarkers = [];
    gmPolylines.forEach(p => { try { p.setMap(null); } catch (_) { /* ignore */ } });
    gmPolylines = [];
    gmBusOverlays.forEach(o => { try { o.setMap(null); } catch (_) { /* ignore */ } });
    if (gmProjectionOverlay) { try { gmProjectionOverlay.setMap(null); } catch (_) { /* ignore */ } }
    gmBusOverlays = [];
    gmProjectionOverlay = null;
    if (mapInst) {
      try {
        if (mapKind === 'leaflet' && typeof mapInst.remove === 'function') mapInst.remove();
        else if (mapKind === 'google' && typeof mapInst.getDiv === 'function') {
          if (window.google && window.google.maps && window.google.maps.event) {
            window.google.maps.event.clearInstanceListeners(mapInst);
          }
          const div = mapInst.getDiv();
          mapInst = null;
          if (div) div.innerHTML = '';
        }
      } catch (_) { /* ignore teardown errors */ }
      mapInst = null;
      mapKind = null;
    }
  }

  function captureViewport() {
    if (!mapInst) return;
    try {
      if (mapKind === 'leaflet') {
        const c = mapInst.getCenter();
        const z = mapInst.getZoom();
        savedView = { key: activeViewKey, provider: 'esri', center: { lat: c.lat, lng: c.lng }, zoom: z };
      } else if (mapKind === 'google') {
        const c = mapInst.getCenter();
        const z = mapInst.getZoom();
        savedView = { key: activeViewKey, provider: 'google', center: { lat: c.lat(), lng: c.lng() }, zoom: z };
      }
    } catch (_) { /* map may be mid-teardown */ }
  }

  function canRestoreView(provider) {
    return !!(savedView && savedView.provider === provider && savedView.key === activeViewKey);
  }

  function googleAuthFailure() {
    gmAuthFailed = true;
    gmLoadFailed = false;
    gmErrorMessage = 'Google Maps rejected this API key. Showing Light Streets (free Esri map) instead. Check that the key has Maps JavaScript API enabled and allows this site.';
    gmPromise = null;
    persistProvider('esri', true);
  }

  function loadGoogleMaps(key) {
    if (window.google && window.google.maps) return Promise.resolve(window.google.maps);
    if (gmPromise && gmScriptKey === key) return gmPromise;

    gmScriptKey = key;
    gmPromise = new Promise((resolve, reject) => {
      // Auth-failure hook must exist before the script loads
      window.gm_authFailure = () => {
        googleAuthFailure();
        reject(new Error('Google Maps API key rejected'));
      };

      const old = document.getElementById('mb-gmaps-script');
      if (old && old.parentNode) old.parentNode.removeChild(old);

      const s = document.createElement('script');
      s.id = 'mb-gmaps-script';
      s.async = true;
      s.defer = true;
      s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}&v=weekly&libraries=maps`;
      s.onload = () => {
        if (window.google && window.google.maps) resolve(window.google.maps);
        else reject(new Error('Google Maps script loaded without API'));
      };
      s.onerror = () => {
        gmPromise = null;
        reject(new Error('Could not load Google Maps script (offline or blocked)'));
      };
      document.head.appendChild(s);
    });
    return gmPromise;
  }

  function renderBusRowsHtml(arrivals, activeBusId) {
    if (!arrivals.length) return `<div class="rm-empty-row">No incoming GPS buses currently tracked for this stop.</div>`;
    return arrivals.map(a => {
      const isLoop = a.role === 'loop';
      const tone = isLoop ? 'loop' : etaTone(a);
      const sig = isLoop
        ? `<span class="sig-group"><span class="sig loop">↻ Full loop</span></span>`
        : sigHtml(a, false);
      return `
      <div class="rm-row ${isLoop ? 'loop' : ''} ${a.bus.id === activeBusId ? 'selected' : ''}" role="button" tabindex="0" data-act="selectBus" data-id="${esc(a.bus.id)}">
        <div style="min-width:0">
          <div class="rm-eta ${esc(tone)}">${esc(a.etaLabel)}</div>
          <div class="rm-where">${esc(a.where)}</div>
        </div>
        ${sig}
      </div>
    `;
    }).join('');
  }

  function renderStopPanelBody(state) {
    const ds = state.dataset;
    const sel = state.selectedStop;
    const companion = state.routeFilter === 'all' ? window.MBData.findCompanionStop(sel.route, sel.dir, sel.idx) : null;
    const activeStops = companion ? [sel, companion] : [sel];

    const sections = activeStops.map(stop => {
      const list = window.MBData.STOPS[`${stop.route}_${stop.dir === 'out' ? '1' : '2'}`];
      return {
        stop,
        stopObj: list[stop.idx] || list[0],
        destName: list[list.length - 1].short,
        arrivals: window.MBData.getStopArrivals(ds, stop.route, stop.dir, stop.idx),
        bay: resolveTerminusBay(ds, stop.route, stop.dir),
        td: getTdCorridor(ds, stop.route)
      };
    });

    const combinedArrivals = sections.flatMap(s => s.arrivals);
    const activeArr = combinedArrivals.find(a => a.bus.id === state.selectedBusId) || combinedArrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;

    const primary = sections[0];
    const stopObj = primary.stopObj;
    const destName = primary.destName;
    const companionSection = sections[1] || null;

    function sectionHead(sec) {
      const r = sec.stop.route;
      return `
        <div class="rm-sec-head">
          <span class="rm-sec-route">
            <span class="r-code sm ${r === '69X' ? 'r69x' : 'r58'}">${esc(r)}</span>
            <span>To ${esc(sec.destName)}</span>
          </span>
          <span class="rm-sec-fleet">${sec.arrivals.length} active</span>
        </div>`;
    }
    function tdBar(sec) {
      if (!sec.td) return '';
      const cls = sec.td.level === 'jam' ? 'jam' : (sec.td.level === 'warn' ? 'warn' : '');
      return `<div class="rm-td-bar ${cls}"><span class="dot ${cls || 'live'}"></span><span>TD live · ${esc(sec.td.text)}</span></div>`;
    }
    function bayRow(sec) {
      if (!sec.bay) return '';
      return `
        <div class="rm-row term">
          <div style="min-width:0">
            <div class="rm-eta term">At ${esc(sec.bay.placeShort)}? (~${sec.bay.agoMin}m)</div>
            <div class="rm-where">Observed entering terminus</div>
          </div>
          ${sigHtml({ conf: 'term' }, false)}
        </div>`;
    }

    let bodyHtml;
    if (companionSection) {
      const expandedRoutes = state.rmExpandedRoutes || {};
      bodyHtml = sections.map(sec => {
        const r = sec.stop.route;
        const compactList = defaultVisibleArrivals(sec.arrivals);
        const hasSelBeyond = compactList.every(a => a.bus.id !== activeBusId)
          && sec.arrivals.some(a => a.bus.id === activeBusId);
        const showAll = !!expandedRoutes[r] || hasSelBeyond;
        const shown = showAll ? sec.arrivals : compactList;
        const extra = sec.arrivals.length - shown.length;
        return `
        <section class="rm-sec">
          ${sectionHead(sec)}
          ${tdBar(sec)}
          ${bayRow(sec)}
          <div class="rm-rows">${renderBusRowsHtml(shown, activeBusId)}</div>
          ${extra > 0 ? `<div class="rm-more-wrap"><button type="button" class="optin-btn" data-act="rmToggleMore" data-route="${esc(r)}">▸ Show ${extra} more ${esc(r)} bus${extra === 1 ? '' : 'es'}</button></div>` : (showAll && sec.arrivals.length > compactList.length ? `<div class="rm-more-wrap"><button type="button" class="optin-btn" data-act="rmToggleMore" data-route="${esc(r)}">▾ Show fewer ${esc(r)} buses</button></div>` : '')}
        </section>
      `;
      }).join('');
    } else {
      bodyHtml = `
        <section class="rm-sec">
          ${sectionHead(primary)}
          ${tdBar(primary)}
          ${bayRow(primary)}
          <div class="rm-rows">${renderBusRowsHtml(primary.arrivals, activeBusId)}</div>
          ${state.routeFilter === 'all' ? `<div class="rm-only-note">Only ${esc(sel.route)} stops here — tap a shared Cyberport, Bel-Air, Tin Wan, or Aberdeen stop on the map to see both routes.</div>` : ''}
        </section>
      `;
    }

    bodyHtml += activeArr ? `
      <div class="rm-raw-wrap">
        <button type="button" class="optin-btn" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
        ${state.showRaw ? `
          <div class="raw-drawer">
            <div style="font-family:var(--font);font-size:11px;font-weight:700;color:var(--ink-2);margin-bottom:3px">${esc(activeArr.bus.route)} · ${esc(activeArr.etaLabel)} (${esc(activeArr.where)})</div>
            ${esc(activeArr.bus.raw)}
          </div>
        ` : ''}
      </div>
    ` : '';

    return {
      stopObj, destName, companion, companionDestName: companionSection ? companionSection.destName : '', activeBusId,
      bodyHtml
    };
  }

  function getCustomGmapsKey() {
    try {
      if (window.MBApp && typeof window.MBApp.getCustomGoogleMapsKey === 'function') {
        return String(window.MBApp.getCustomGoogleMapsKey() || '').trim();
      }
    } catch (_) { /* fall through */ }
    try {
      return String(window.localStorage.getItem('mb_gmaps_key') || '').trim();
    } catch (_) {
      return '';
    }
  }

  function renderGmapsPopover(state, effectiveErr) {
    const key = getGmapsKey();
    const customKey = getCustomGmapsKey();
    const provider = getProvider(state);
    const trafficOn = getTrafficPref(state);
    const googleLive = provider === 'google' && key && !gmAuthFailed && !gmLoadFailed;
    const keySource = customKey ? 'custom key' : 'built-in key';
    const status = googleLive
      ? `Active: Google Maps + Live Traffic (${trafficOn ? 'On' : 'Off'}) · ${keySource}`
      : 'Active: Light Streets — Free Esri World Streets (no API key needed)';
    return `
      <div class="rm-gmaps-pop" role="dialog" aria-label="Google Maps API key settings">
        <div class="rm-pop-head">
          <strong class="rm-pop-title">Google Maps + Live Traffic</strong>
          <button type="button" class="rm-pop-close" data-act="rmTogglePop" aria-label="Close">✕</button>
        </div>
        <div class="rm-pop-status ${googleLive ? 'on' : ''}">${esc(status)}</div>
        ${effectiveErr ? `<div class="rm-pop-err">${esc(effectiveErr)}</div>` : ''}
        <label class="rm-pop-lbl" for="rmGmapsKeyInput">${key && !customKey ? 'Optional custom Google Maps API key' : 'Google Maps API key'}</label>
        <input id="rmGmapsKeyInput" class="rm-pop-input" type="password" autocomplete="off" spellcheck="false"
          placeholder="${key && !customKey ? 'Built-in key active — paste your own to override' : 'Paste Google Maps API key'}" value="${esc(customKey)}" />
        <div class="rm-pop-note">${key && !customKey ? 'Using the site’s built-in Maps JavaScript API key. You can optionally paste your own key (saved only on this device).' : 'Saved only on this device, never uploaded. Enable “Maps JavaScript API” for this key in Google Cloud Console.'}</div>
        <div class="rm-pop-actions">
          <button type="button" class="rm-pop-btn primary" data-act="rmSaveKey">Save &amp; Switch to Google Maps</button>
          ${customKey ? `<button type="button" class="rm-pop-btn danger" data-act="rmRemoveKey">${key && key !== customKey ? 'Use Built-In Key' : 'Remove Key'}</button>` : ''}
        </div>
        <label class="rm-pop-toggle">
          <input type="checkbox" id="rmTrafficToggle" data-act="rmToggleTraffic" ${trafficOn ? 'checked' : ''} />
          <span>Live Traffic: <strong>${trafficOn ? 'On' : 'Off'}</strong></span>
        </label>
        <div class="rm-pop-note">Fallback: if the key is missing or rejected (e.g. daily quota reached), this map automatically switches to free Light Streets (Esri).</div>
      </div>
    `;
  }

  function renderLoading() {
    return `
      <div class="rm-wrap">
        <div class="rm-state-veil">
          <div class="rm-state-card">
            <div class="rm-state-title">Waiting for live GPS data…</div>
            <div class="rm-state-sub">No dataset is loaded yet. Tap <strong>Refresh Live</strong> in the top bar to pull Hong Kong eGMB live positions.</div>
          </div>
        </div>
      </div>
    `;
  }

  function render(state, mobile) {
    if (!state || !state.dataset) return renderLoading();
    const sel = state.selectedStop;
    const { stopObj, destName, companion, companionDestName, bodyHtml } = renderStopPanelBody(state);
    const pillCls = sel.route === '69X' ? 'r69x' : 'r58';
    const companionPillCls = companion ? (companion.route === '69X' ? 'r69x' : 'r58') : '';
    const dirLabel = sel.dir === 'out' ? 'Outbound' : 'Return';
    const destSubHtml = companion
      ? `${esc(sel.route)} → ${esc(destName)} · ${esc(companion.route)} → ${esc(companionDestName)}`
      : `${esc(dirLabel)} → <strong>${esc(destName)}</strong>`;
    const canFlip = window.MBApp.canFlipDirection(sel);
    const provider = getProvider(state);
    const hasKey = !!getGmapsKey();
    const googleLive = provider === 'google' && hasKey && !gmAuthFailed && !gmLoadFailed;
    const effectiveErr = gmErrorMessage || (provider === 'google' && !hasKey
      ? 'No Google Maps API key saved yet. Showing Light Streets (free Esri map) until you paste a key.'
      : '');

    return `
      <div class="rm-wrap">
        <div id="mbLeafletMap" class="rm-map-el"></div>

        <div class="rm-top-left">
          <div class="rm-pill-bar">
            <button type="button" class="${state.routeFilter==='all'?'active':''}" data-act="routeFilter" data-val="all">Both</button>
            <button type="button" class="${state.routeFilter==='69X'?'a69':''}" data-act="routeFilter" data-val="69X">69X</button>
            <button type="button" class="${state.routeFilter==='58'?'a58':''}" data-act="routeFilter" data-val="58">58</button>
          </div>
        </div>

        <div class="rm-top-right">
          <div class="rm-pill-bar">
            <button type="button" class="${!googleLive ? 'active' : ''}" data-act="rmProvider" data-val="esri">Light Streets</button>
            <button type="button" class="${googleLive ? 'active' : ''}" data-act="rmProvider" data-val="google">Google Maps${googleLive && getTrafficPref(state) ? ' · Live' : ''}</button>
            <button type="button" class="rm-key-btn" data-act="rmTogglePop" title="Google Maps API key settings" aria-label="Google Maps API key settings">🔑</button>
          </div>
        </div>

        ${isPopoverOpen(state) ? renderGmapsPopover(state, effectiveErr) : ''}

        ${effectiveErr && !isPopoverOpen(state) ? `<div class="rm-gm-warn"><span>⚠ ${esc(effectiveErr)}</span><button type="button" data-act="rmTogglePop">Fix key</button></div>` : ''}

        <div class="rm-zoom-stack" aria-label="Map zoom controls">
          <button type="button" id="rmZoomIn" title="Zoom in">+</button>
          <button type="button" id="rmZoomOut" title="Zoom out">−</button>
          <button type="button" id="rmZoomReset" title="Reset view">⌖</button>
        </div>

        ${mobile ? `
          <div class="rm-sheet">
            <div class="rm-sheet-handle"></div>
            <div class="rm-sheet-scroll">
              <div class="rm-stop-chip">
                <div style="min-width:0;display:flex;align-items:center;gap:8px">
                  <span class="rm-route-pills">
                    <span class="route-pill ${pillCls}" style="font-size:12px;padding:4px 8px;flex-shrink:0">${esc(sel.route)}</span>
                    ${companion ? `<span class="route-pill ${companionPillCls}" style="font-size:12px;padding:4px 8px;flex-shrink:0">${esc(companion.route)}</span>` : ''}
                  </span>
                  <div style="min-width:0">
                    <h1 class="rm-stop-name" style="font-size:15px;margin:0">${esc(stopObj.name)}</h1>
                    <div class="rm-stop-sub">${destSubHtml} · Tap map stops to switch</div>
                  </div>
                </div>
                ${canFlip ? `<button type="button" class="rm-flip-btn" data-act="flipDir">⇄ Flip dir</button>` : ''}
              </div>
              ${bodyHtml}
            </div>
          </div>
        ` : `
          <aside class="rm-panel">
            <div class="rm-panel-head">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <span style="font-size:10.5px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;color:var(--c-home)">Boarding From</span>
                ${canFlip ? `<button type="button" class="rm-flip-btn" data-act="flipDir" title="Switch between outbound and return directions">⇄ Flip dir</button>` : ''}
              </div>
              <div class="rm-stop-chip" style="margin-top:4px">
                <h1 class="rm-stop-name">${esc(stopObj.name)}</h1>
                <span class="rm-route-pills">
                  <span class="route-pill ${pillCls}" style="font-size:13px;padding:4px 9px">${esc(sel.route)}</span>
                  ${companion ? `<span class="route-pill ${companionPillCls}" style="font-size:13px;padding:4px 9px">${esc(companion.route)}</span>` : ''}
                </span>
              </div>
              <div class="rm-stop-sub">${destSubHtml} · Click any stop on the map to hop on elsewhere</div>
            </div>
            <div class="rm-panel-body">${bodyHtml}</div>
          </aside>
        `}

        <div class="rm-legend">
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#047857"></span>69X</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#0369a1"></span>58</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#d97706"></span>Returning</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#64748b"></span>Full loop ↻</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#4338ca"></span>At bay?</span>
          <span class="rm-leg-item"><span class="leg-bar" style="background:#d97706"></span>TD slow</span>
          <span class="rm-leg-item"><span class="leg-bar" style="background:#dc2626"></span>TD jam</span>
        </div>
      </div>
    `;
  }

  function selectBusById(id) {
    patchState({ selectedBusId: id, expandedBusId: id });
  }

  function resetGmapsLoader() {
    const old = document.getElementById('mb-gmaps-script');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    try { window.google = undefined; } catch (_) { /* ignore */ }
    try { delete window.gm_authFailure; } catch (_) { /* ignore */ }
    gmPromise = null;
    gmScriptKey = null;
  }

  function bindMapControls(wrap, state) {
    wrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const act = btn.dataset.act;
      if (!act || act.indexOf('rm') !== 0) return;
      if (act === 'rmToggleTraffic') return; // handled by the change listener so the checkbox state is real
      e.preventDefault();
      e.stopPropagation();

      if (act === 'rmTogglePop') {
        patchState({ showGmapsModal: !isPopoverOpen(state) });
        return;
      }
      if (act === 'rmToggleMore') {
        const r = btn.dataset.route;
        if (r === '69X' || r === '58') {
          const cur = Object.assign({}, state.rmExpandedRoutes || {});
          cur[r] = !cur[r];
          patchState({ rmExpandedRoutes: cur });
        }
        return;
      }
      if (act === 'rmProvider') {
        const val = btn.dataset.val === 'google' ? 'google' : 'esri';
        if (val === 'google') {
          const k = getGmapsKey();
          if (k && !gmAuthFailed) {
            gmLoadFailed = false;
            gmErrorMessage = '';
            persistProvider('google', false);
          } else {
            patchState({ showGmapsModal: true });
          }
        } else {
          if (!gmAuthFailed) gmErrorMessage = '';
          persistProvider('esri', false);
        }
        return;
      }
      if (act === 'rmSaveKey') {
        const input = wrap.querySelector('#rmGmapsKeyInput');
        const val = input ? input.value.trim() : '';
        if (!val) { if (input) input.focus(); return; }
        if (val !== getGmapsKey() || gmAuthFailed || gmLoadFailed) resetGmapsLoader();
        saveGmapsKey(val);
        gmAuthFailed = false;
        gmLoadFailed = false;
        gmErrorMessage = '';
        persistProvider('google', false);
        return;
      }
      if (act === 'rmRemoveKey') {
        saveGmapsKey('');
        resetGmapsLoader();
        gmAuthFailed = false;
        gmLoadFailed = false;
        gmErrorMessage = '';
        persistProvider(getGmapsKey() ? 'google' : 'esri', false);
        return;
      }
    });

    wrap.addEventListener('change', (e) => {
      if (!e.target || e.target.id !== 'rmTrafficToggle') return;
      const on = !!e.target.checked;
      setTrafficPref(on);
      state.gmapsTraffic = on;
      const label = e.target.parentElement && e.target.parentElement.querySelector('strong');
      if (label) label.textContent = on ? 'On' : 'Off';
      if (mapKind === 'google' && mapInst && window.google && window.google.maps) {
        if (!gmTrafficLayer) gmTrafficLayer = new window.google.maps.TrafficLayer();
        gmTrafficLayer.setMap(on ? mapInst : null);
        const btn = wrap.querySelector('[data-act="rmProvider"][data-val="google"]');
        if (btn) {
          const googleLive = getProvider(state) === 'google' && !!getGmapsKey() && !gmAuthFailed && !gmLoadFailed;
          btn.textContent = `Google Maps${googleLive && on ? ' · Live' : ''}`;
          btn.classList.toggle('active', googleLive);
        }
        const status = wrap.querySelector('.rm-pop-status');
        if (status) status.textContent = `Active: Google Maps + Live Traffic (${on ? 'On' : 'Off'})`;
      }
    });

    wrap.addEventListener('keydown', (e) => {
      if (!e.target || e.target.id !== 'rmGmapsKeyInput' || e.key !== 'Enter') return;
      e.preventDefault();
      const btn = wrap.querySelector('[data-act="rmSaveKey"]');
      if (btn) btn.click();
    });
  }

  function mapZoomIn() {
    if (!mapInst) return;
    if (mapKind === 'google') mapInst.setZoom((mapInst.getZoom() || 12) + 1);
    else if (typeof mapInst.zoomIn === 'function') mapInst.zoomIn();
  }

  function mapZoomOut() {
    if (!mapInst) return;
    if (mapKind === 'google') mapInst.setZoom((mapInst.getZoom() || 12) - 1);
    else if (typeof mapInst.zoomOut === 'function') mapInst.zoomOut();
  }

  function mapFitBounds() {
    if (!mapInst) return;
    if (mapKind === 'google' && window.google && window.google.maps) {
      const bounds = {
        north: HM_BOUNDS[1][0], south: HM_BOUNDS[0][0],
        east: HM_BOUNDS[1][1], west: HM_BOUNDS[0][1]
      };
      mapInst.fitBounds(bounds, googlePad(currentMobile));
    } else if (mapKind === 'leaflet' && lastBounds && lastPadOpts) {
      mapInst.fitBounds(lastBounds, lastPadOpts);
    }
  }

  function mapZoomReset() {
    savedView = null;
    mapFitBounds();
  }

  function googlePad(mobile) {
    return mobile
      ? { top: 64, right: 18, bottom: 272, left: 18 }
      : { top: 68, right: 34, bottom: 64, left: 390 };
  }

  function mountLeaflet(state, mobile, el) {
    if (typeof window.L === 'undefined') {
      el.innerHTML = '<div class="rm-loading-veil"><span>Map library (Leaflet) is unavailable — check your connection.</span></div>';
      return;
    }
    const L = window.L;
    mapKind = 'leaflet';
    el.classList.remove('is-google');
    mapInst = L.map(el, { zoomControl: false, attributionControl: true, zoomSnap: 0.25, zoomDelta: 0.5 });

    // Keyless real Hong Kong street map (Esri World Street Map — verified 200 OK, zero watermarks)
    L.tileLayer(ESRI_TILES, {
      maxZoom: 19,
      attribution: '&copy; Esri, HERE, Garmin, OpenStreetMap'
    }).addTo(mapInst);

    lastBounds = L.latLngBounds(HM_BOUNDS[0], HM_BOUNDS[1]);
    lastPadOpts = {
      paddingTopLeft: mobile ? [18, 56] : [388, 66],
      paddingBottomRight: mobile ? [18, 268] : [34, 62]
    };
    if (canRestoreView('esri')) {
      mapInst.setView([savedView.center.lat, savedView.center.lng], savedView.zoom, { animate: false });
    } else {
      mapInst.fitBounds(lastBounds, lastPadOpts);
    }

    const zin = document.getElementById('rmZoomIn');
    const zout = document.getElementById('rmZoomOut');
    const zrst = document.getElementById('rmZoomReset');
    if (zin) zin.onclick = mapZoomIn;
    if (zout) zout.onclick = mapZoomOut;
    if (zrst) zrst.onclick = mapZoomReset;

    const ds = state.dataset;
    const sel = state.selectedStop;
    const companion = state.routeFilter === 'all' ? window.MBData.findCompanionStop(sel.route, sel.dir, sel.idx) : null;
    const activeStops = companion ? [sel, companion] : [sel];
    const show69 = state.routeFilter === 'all' || state.routeFilter === '69X';
    const show58 = state.routeFilter === 'all' || state.routeFilter === '58';

    // Derive each route's active direction from activeStops (companion includes its own dir)
    const stop69 = activeStops.find(st => st.route === '69X');
    const stop58 = activeStops.find(st => st.route === '58');
    const dir69 = stop69 ? stop69.dir : 'out';
    const dir58 = stop58 ? stop58.dir : 'out';

    // Road-snapped polylines (solid for active direction, dashed amber for return/opposite leg)
    if (show69) {
      const prim = dir69 === 'out' ? '69X_1' : '69X_2';
      const opp  = dir69 === 'out' ? '69X_2' : '69X_1';
      L.polyline(window.MBData.ROAD_GEOM[opp],  { color: '#d97706', weight: 2.5, dashArray: '6 6', opacity: 0.5 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#ffffff', weight: 7.5, opacity: 0.92 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#047857', weight: 4.2, opacity: 0.92 }).addTo(mapInst);
    }
    if (show58) {
      const prim = dir58 === 'out' ? '58_1' : '58_2';
      const opp  = dir58 === 'out' ? '58_2' : '58_1';
      L.polyline(window.MBData.ROAD_GEOM[opp],  { color: '#d97706', weight: 2.5, dashArray: '6 6', opacity: 0.45 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#ffffff', weight: 7.5, opacity: 0.92 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#0369a1', weight: 4.2, opacity: 0.92 }).addTo(mapInst);
    }

    // Slow/jam road overlays from live TD corridor speeds (crimson jam, amber slow)
    for (const sz of (ds.slowZones || [])) {
      if (!sz || !sz.coords) continue;
      if ((sz.route === '69X' && show69) || (sz.route === '58' && show58)) {
        const col = sz.level === 'jam' ? '#dc2626' : '#d97706';
        L.polyline(sz.coords, { color: col, weight: 10, opacity: 0.18 }).addTo(mapInst);
        L.polyline(sz.coords, { color: col, weight: 4.5, dashArray: '5 5', opacity: 0.92 }).addTo(mapInst);
      }
    }

    // Clickable stop pins for active direction of each visible route
    const lanes = [];
    if (show69) lanes.push({ route: '69X', dir: dir69, key: `69X_${dir69 === 'out' ? '1' : '2'}`, col: '#047857' });
    if (show58) lanes.push({ route: '58',  dir: dir58, key: `58_${dir58 === 'out' ? '1' : '2'}`,  col: '#0369a1' });

    for (const lane of lanes) {
      const list = window.MBData.STOPS[lane.key];
      list.forEach((s, idx) => {
        const isSel = sel.route === lane.route && sel.dir === lane.dir && sel.idx === idx;
        if (isSel) return; // Rendered below as dedicated high-zIndex beacon!
        const m = L.circleMarker([s.lat, s.lon], {
          radius: s.home ? 6 : 5,
          fillColor: '#ffffff',
          color: lane.col,
          weight: 2.2,
          fillOpacity: 1
        }).addTo(mapInst);
        m.bindTooltip(`${esc(s.name)} (${esc(lane.route)})`, { direction: 'top', className: 'mb-stop-label', offset: [0, -6] });
        m.on('click', () => {
          window.MBApp.syncSelection({ route: lane.route, dir: lane.dir, idx }, true);
          window.MBApp.render();
        });
      });
    }

    // Dedicated high-zIndex purple selected boarding stop beacon (never buried under bus pills!)
    const selList = window.MBData.STOPS[`${sel.route}_${sel.dir === 'out' ? '1' : '2'}`];
    const selStop = selList[sel.idx] || selList[0];
    const selIcon = L.divIcon({
      className: '',
      html: `<div class="mb-sel-stop"><div class="mb-sel-stop-lbl">★ ${esc(selStop.short)}</div><div class="mb-sel-stop-pin"></div></div>`,
      iconSize: [0, 0]
    });
    L.marker([selStop.lat, selStop.lon], { icon: selIcon, zIndexOffset: 1100, interactive: false }).addTo(mapInst);

    // Live GPS bus markers: serving ETA/loop pins with marker-local SVG leaders, non-serving dots below
    const arrivals = activeStops.flatMap(st => window.MBData.getStopArrivals(ds, st.route, st.dir, st.idx));
    const activeArr = arrivals.find(a => a.bus.id === state.selectedBusId) || arrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;
    const pinItems = [];
    const registerPin = (ll, color, cls, bgStyle, label, prio, onClick) => {
      const idx = pinItems.length;
      const id = 'pin_' + idx, lid = 'pin_line_' + idx;
      const marker = L.marker(ll, {
        icon: L.divIcon({
          className: '',
          html: pinHtml(id, lid, color, cls, bgStyle, label),
          iconSize: [0, 0]
        }),
        zIndexOffset: prio
      }).addTo(mapInst);
      if (onClick) marker.on('click', onClick);
      pinItems.push({ id, lid, ll, prio });
    };

    const visBuses = ds.buses.filter(b => state.routeFilter === 'all' || b.route === state.routeFilter);
    const busEntries = visBuses.map(b => {
      const stopForBus = activeStops.find(st => st.route === b.route);
      const ev = stopForBus ? window.MBData.evaluateBusForStop(b, stopForBus.route, stopForBus.dir, stopForBus.idx, ds.tdTraffic) : null;
      return { b, ev, origLL: window.MBData.busLatLon(b) };
    });
    busEntries.sort((a, b) => (a.ev ? 1 : 0) - (b.ev ? 1 : 0));

    for (const entry of busEntries) {
      const { b, ev, origLL } = entry;
      const activeDir = b.route === '69X' ? dir69 : dir58;
      const isTurn = ev ? ev.role === 'turnaround' : (b.dir !== activeDir);
      if (ev) {
        const v = busVisual(b.route, ev || b);
        const lbl = `${b.route} · ${shortEta(ev)}${ev.role === 'loop' ? ' ↻' : ''}`;
        const prio = ev.role === 'direct' ? 920 : (ev.role === 'turnaround' ? 840 : 780);
        registerPin(origLL, v.color, v.cls, v.bgStyle, lbl, prio, () => selectBusById(b.id));
      } else {
        const color = (b.bunched || b.slow) ? '#ea580c' : (isTurn ? '#d97706' : (b.route === '69X' ? '#047857' : '#0369a1'));
        const shortTag = b.route === '69X' ? '69' : '58';
        const icon = L.divIcon({
          className: '',
          html: `<div class="mb-bus-dot" style="background:${color}">${esc(shortTag)}</div>`,
          iconSize: [0, 0]
        });
        const mk = L.marker(origLL, { icon, zIndexOffset: 300 }).addTo(mapInst);
        mk.bindTooltip(`${esc(b.route)} · ${esc(b.where)}`, { direction: 'top', className: 'mb-stop-label', offset: [0, -8] });
      }
    }

    // Observed Bay Memory pin anchored at the exact terminus lat/lon (dashed indigo)
    const visibleRoutes = [];
    if (show69) visibleRoutes.push(['69X', dir69]);
    if (show58) visibleRoutes.push(['58', dir58]);
    for (const [route, dir] of visibleRoutes) {
      const bay = resolveTerminusBay(ds, route, dir);
      if (bay && bay.validLL) {
        registerPin([bay.lat, bay.lon], '#4338ca', 'term', '', `${route} · At bay? (${bay.agoMin}m)`, 900);
      }
    }

    const runMapDeclutter = () => {
      if (!mapInst || mapKind !== 'leaflet') return;
      const size = mapInst.getSize();
      const panelEl = document.querySelector('.rm-panel');
      const panelRight = (!currentMobile && panelEl) ? (panelEl.offsetWidth + 28) : 8;
      runDeclutter({
        toPt: (ll) => {
          const p = mapInst.latLngToContainerPoint(ll);
          return { x: p.x, y: p.y };
        },
        size: { x: size.x, y: size.y },
        compact: currentMobile,
        panelRight,
        homeLL: [selStop.lat, selStop.lon],
        items: pinItems
      });
    };
    runMapDeclutter();
    mapInst.on('zoomend moveend', runMapDeclutter);
  }

  function toGPath(list) {
    return (list || []).map(p => Array.isArray(p) ? { lat: p[0], lng: p[1] } : p);
  }

  function createHtmlOverlay(g, map, opts) {
    function HtmlOverlay() {
      this.latlng = opts.latlng;
      this.offset = { x: 0, y: 0 };
      this.div = null;
    }
    HtmlOverlay.prototype = new g.OverlayView();
    HtmlOverlay.prototype.onAdd = function () {
      const d = document.createElement('div');
      d.className = 'rm-ov ' + (opts.className || '');
      d.innerHTML = opts.html || '';
      if (opts.zIndex != null) d.style.zIndex = String(opts.zIndex);
      if (opts.title) d.title = opts.title;
      if (opts.onClick) {
        d.addEventListener('click', (ev) => { ev.stopPropagation(); opts.onClick(); });
        d.style.cursor = 'pointer';
      } else {
        d.style.pointerEvents = 'none';
      }
      this.div = d;
      this.getPanes().floatPane.appendChild(d);
    };
    HtmlOverlay.prototype.draw = function () {
      if (!this.div) return;
      const proj = this.getProjection();
      if (!proj) return;
      const p = proj.fromLatLngToDivPixel(this.latlng);
      if (!p) return;
      this.div.style.left = (p.x + this.offset.x) + 'px';
      this.div.style.top = (p.y + this.offset.y) + 'px';
    };
    HtmlOverlay.prototype.onRemove = function () {
      if (this.div && this.div.parentNode) this.div.parentNode.removeChild(this.div);
      this.div = null;
    };
    HtmlOverlay.prototype.setOffset = function (x, y) {
      this.offset = { x, y };
      this.draw();
    };
    const ov = new HtmlOverlay();
    ov.setMap(map);
    return ov;
  }

  function initGoogleMap(g, state, mobile, el) {
    const seq = mountSeq;
    el.innerHTML = '';
    el.classList.add('is-google');
    mapKind = 'google';

    mapInst = new g.Map(el, {
      center: { lat: 22.2645, lng: 114.153 },
      zoom: 12,
      minZoom: 10,
      maxZoom: 19,
      disableDefaultUI: true,
      clickableIcons: false,
      gestureHandling: mobile ? 'greedy' : 'auto',
      zoomControl: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false
    });

    // Live real-time Hong Kong traffic layer (Google TrafficLayer)
    const trafficOn = getTrafficPref(state);
    if (trafficOn) {
      gmTrafficLayer = new window.google.maps.TrafficLayer();
      gmTrafficLayer.setMap(mapInst);
    }

    // Restore viewport for same provider/selection, otherwise fit whole HK Island corridor
    if (canRestoreView('google')) {
      mapInst.setCenter(savedView.center);
      mapInst.setZoom(savedView.zoom);
    } else {
      mapInst.fitBounds({
        north: HM_BOUNDS[1][0], south: HM_BOUNDS[0][0],
        east: HM_BOUNDS[1][1], west: HM_BOUNDS[0][1]
      }, googlePad(mobile));
    }

    const zin = document.getElementById('rmZoomIn');
    const zout = document.getElementById('rmZoomOut');
    const zrst = document.getElementById('rmZoomReset');
    if (zin) zin.onclick = mapZoomIn;
    if (zout) zout.onclick = mapZoomOut;
    if (zrst) zrst.onclick = mapZoomReset;

    const ds = state.dataset;
    const sel = state.selectedStop;
    const companion = state.routeFilter === 'all' ? window.MBData.findCompanionStop(sel.route, sel.dir, sel.idx) : null;
    const activeStops = companion ? [sel, companion] : [sel];
    const show69 = state.routeFilter === 'all' || state.routeFilter === '69X';
    const show58 = state.routeFilter === 'all' || state.routeFilter === '58';
    const stop69 = activeStops.find(st => st.route === '69X');
    const stop58 = activeStops.find(st => st.route === '58');
    const dir69 = stop69 ? stop69.dir : 'out';
    const dir58 = stop58 ? stop58.dir : 'out';

    function addLine(path, style) {
      const line = new g.Polyline(Object.assign({
        map: mapInst,
        path: toGPath(path),
        geodesic: true
      }, style));
      gmPolylines.push(line);
      return line;
    }

    // Road-snapped polylines (OSRM geometry): solid active leg + white halo + dashed amber opposite leg
    const dashedAmber = {
      strokeColor: '#d97706', strokeOpacity: 0, strokeWeight: 2.5,
      icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.75, scale: 3.5 }, offset: '0', repeat: '12px' }]
    };
    if (show69) {
      const prim = dir69 === 'out' ? '69X_1' : '69X_2';
      const opp  = dir69 === 'out' ? '69X_2' : '69X_1';
      addLine(window.MBData.ROAD_GEOM[opp], dashedAmber);
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#ffffff', strokeOpacity: 0.94, strokeWeight: 8 });
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#047857', strokeOpacity: 0.95, strokeWeight: 4.4 });
    }
    if (show58) {
      const prim = dir58 === 'out' ? '58_1' : '58_2';
      const opp  = dir58 === 'out' ? '58_2' : '58_1';
      addLine(window.MBData.ROAD_GEOM[opp], dashedAmber);
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#ffffff', strokeOpacity: 0.94, strokeWeight: 8 });
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#0369a1', strokeOpacity: 0.95, strokeWeight: 4.4 });
    }

    // Slow/jam road overlays from live TD corridor speeds (crimson jam, amber slow)
    for (const sz of (ds.slowZones || [])) {
      if (!sz || !sz.coords) continue;
      if ((sz.route === '69X' && show69) || (sz.route === '58' && show58)) {
        const col = sz.level === 'jam' ? '#dc2626' : '#d97706';
        addLine(sz.coords, { strokeColor: col, strokeOpacity: 0.18, strokeWeight: 11 });
        addLine(sz.coords, {
          strokeColor: col, strokeOpacity: 0, strokeWeight: 4.5,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.92, scale: 3 }, offset: '0', repeat: '10px' }]
        });
      }
    }

    // Clickable stop markers (circle symbol) for active direction of each visible route
    const lanes = [];
    if (show69) lanes.push({ route: '69X', dir: dir69, key: `69X_${dir69 === 'out' ? '1' : '2'}`, col: '#047857' });
    if (show58) lanes.push({ route: '58',  dir: dir58, key: `58_${dir58 === 'out' ? '1' : '2'}`,  col: '#0369a1' });

    for (const lane of lanes) {
      const list = window.MBData.STOPS[lane.key];
      list.forEach((s, idx) => {
        const isSel = sel.route === lane.route && sel.dir === lane.dir && sel.idx === idx;
        if (isSel) return; // Dedicated high-zIndex purple beacon overlay below
        const m = new g.Marker({
          map: mapInst,
          position: { lat: s.lat, lng: s.lon },
          title: `${s.name} (${lane.route}) — click to check arrivals`,
          icon: {
            path: g.SymbolPath.CIRCLE,
            scale: s.home ? 6.2 : 5.4,
            fillColor: '#ffffff', fillOpacity: 1,
            strokeColor: lane.col, strokeWeight: 2.2
          },
          zIndex: s.home ? 40 : 30
        });
        gmMarkers.push(m);
        gmListeners.push(m.addListener('click', () => {
          window.MBApp.syncSelection({ route: lane.route, dir: lane.dir, idx }, true);
          window.MBApp.render();
        }));
      });
    }

    // Dedicated high-zIndex purple selected boarding stop beacon overlay (never buried under bus pills!)
    const selList = window.MBData.STOPS[`${sel.route}_${sel.dir === 'out' ? '1' : '2'}`];
    const selStop = selList[sel.idx] || selList[0];
    const selLL = { lat: selStop.lat, lng: selStop.lon };
    gmProjectionOverlay = createHtmlOverlay(g, mapInst, {
      latlng: selLL,
      className: 'rm-sel-ov',
      zIndex: 1100,
      html: `<div class="mb-sel-stop"><div class="mb-sel-stop-lbl">★ ${esc(selStop.short)}</div><div class="mb-sel-stop-pin"></div></div>`
    });

    // Live GPS buses: serving ETA/loop pins with marker-local SVG leaders, non-serving dots below
    const arrivals = activeStops.flatMap(st => window.MBData.getStopArrivals(ds, st.route, st.dir, st.idx));
    const activeArr = arrivals.find(a => a.bus.id === state.selectedBusId) || arrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;
    const pinItems = [];
    const registerPin = (ll, color, cls, bgStyle, label, prio, onClick) => {
      const idx = pinItems.length;
      const id = 'pin_' + idx, lid = 'pin_line_' + idx;
      const ov = createHtmlOverlay(g, mapInst, {
        latlng: { lat: ll[0], lng: ll[1] },
        className: 'rm-bus-ov' + (onClick ? '' : ' rm-pin-ov-static'),
        zIndex: prio,
        title: label,
        html: pinHtml(id, lid, color, cls, bgStyle, label),
        onClick
      });
      gmBusOverlays.push(ov);
      pinItems.push({ id, lid, ll, prio });
    };

    const visBuses = ds.buses.filter(b => state.routeFilter === 'all' || b.route === state.routeFilter);
    const busEntries = visBuses.map(b => {
      const stopForBus = activeStops.find(st => st.route === b.route);
      const ev = stopForBus ? window.MBData.evaluateBusForStop(b, stopForBus.route, stopForBus.dir, stopForBus.idx, ds.tdTraffic) : null;
      const rawLL = window.MBData.busLatLon(b);
      const llArr = Array.isArray(rawLL) ? [Number(rawLL[0]), Number(rawLL[1])] : [Number(rawLL.lat), Number(rawLL.lng)];
      return { b, ev, llArr };
    });
    busEntries.sort((a, b) => (a.ev ? 1 : 0) - (b.ev ? 1 : 0));

    for (const entry of busEntries) {
      const { b, ev, llArr } = entry;
      const activeDir = b.route === '69X' ? dir69 : dir58;
      const isTurn = ev ? ev.role === 'turnaround' : (b.dir !== activeDir);
      if (ev) {
        const v = busVisual(b.route, ev || b);
        const lbl = `${b.route} · ${shortEta(ev)}${ev.role === 'loop' ? ' ↻' : ''}`;
        const prio = ev.role === 'direct' ? 920 : (ev.role === 'turnaround' ? 840 : 780);
        registerPin(llArr, v.color, v.cls, v.bgStyle, lbl, prio, () => selectBusById(b.id));
      } else {
        const color = (b.bunched || b.slow) ? '#ea580c' : (isTurn ? '#d97706' : (b.route === '69X' ? '#047857' : '#0369a1'));
        const shortTag = b.route === '69X' ? '69' : '58';
        const ov = createHtmlOverlay(g, mapInst, {
          latlng: { lat: llArr[0], lng: llArr[1] },
          className: 'rm-bus-ov',
          zIndex: 300,
          title: `${b.route} · ${b.where}`,
          html: `<div class="mb-bus-dot" style="background:${color}">${esc(shortTag)}</div>`
        });
        gmBusOverlays.push(ov);
      }
    }

    // Observed Bay Memory pin anchored at the exact terminus lat/lon (dashed indigo)
    const visibleRoutes = [];
    if (show69) visibleRoutes.push(['69X', dir69]);
    if (show58) visibleRoutes.push(['58', dir58]);
    for (const [route, dir] of visibleRoutes) {
      const bay = resolveTerminusBay(ds, route, dir);
      if (bay && bay.validLL) {
        registerPin([bay.lat, bay.lon], '#4338ca', 'term', '', `${route} · At bay? (${bay.agoMin}m)`, 900);
      }
    }

    const runGoogleDeclutter = () => {
      if (!mapInst || mapKind !== 'google' || !gmProjectionOverlay) return;
      const proj = gmProjectionOverlay.getProjection();
      if (!proj) return;
      const div = mapInst.getDiv();
      const panelEl = document.querySelector('.rm-panel');
      const panelRight = (!currentMobile && panelEl) ? (panelEl.offsetWidth + 28) : 8;
      runDeclutter({
        toPt: (ll) => {
          const pt = new g.LatLng(ll[0], ll[1]);
          const p = proj.fromLatLngToContainerPixel(pt);
          return p ? { x: p.x, y: p.y } : null;
        },
        size: { x: div.clientWidth || 0, y: div.clientHeight || 0 },
        compact: currentMobile,
        panelRight,
        homeLL: [selStop.lat, selStop.lon],
        items: pinItems
      });
    };

    gmListeners.push(g.event.addListener(mapInst, 'idle', runGoogleDeclutter));
    g.event.trigger(mapInst, 'idle');
    setTimeout(() => {
      if (seq !== mountSeq) return;
      if (mapKind === 'google' && mapInst) runGoogleDeclutter();
    }, 60);
  }

  function mountGoogle(state, mobile, el, key) {
    const seq = ++mountSeq;
    el.innerHTML = '<div class="rm-loading-veil"><span>Loading Google Maps + Live Traffic…</span></div>';
    loadGoogleMaps(key).then((g) => {
      if (seq !== mountSeq || gmAuthFailed) return;
      if (!document.getElementById('mbLeafletMap')) return;
      initGoogleMap(g, state, mobile, el);
    }).catch((err) => {
      if (seq !== mountSeq || gmAuthFailed) return;
      gmLoadFailed = true;
      const reason = err && err.message ? err.message : 'network error';
      gmErrorMessage = `Could not load Google Maps (${reason}). Showing Light Streets (free Esri map) instead.`;
      persistProvider('esri', true);
    });
  }

  function mount(state, mobile) {
    cleanup();
    const el = document.getElementById('mbLeafletMap');
    if (!el) return;
    const wrap = el.closest('.rm-wrap') || document.querySelector('.rm-wrap');
    if (wrap) bindMapControls(wrap, state);
    if (!state || !state.dataset) return;

    currentMobile = !!mobile;
    const sel = state.selectedStop;
    const provider = getProvider(state);
    activeViewKey = `${provider}|${mobile ? 'm' : 'd'}|${state.routeFilter}|${sel.route}|${sel.dir}`;
    const key = getGmapsKey();

    if (provider === 'google' && key && gmScriptKey && key !== gmScriptKey) {
      resetGmapsLoader();
      gmAuthFailed = false;
      gmLoadFailed = false;
      gmErrorMessage = '';
    }

    if (provider === 'google' && key && !gmAuthFailed && !gmLoadFailed) {
      mountGoogle(state, mobile, el, key);
    } else {
      mountLeaflet(state, mobile, el);
    }
  }

  return { render, mount, cleanup, getGoogleMapsKey: getGmapsKey };
})();
