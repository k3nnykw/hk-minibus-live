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
  let anchorLayers = [];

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

  // Shared non-cumulative screen-space collision solver for Leaflet + Google Maps pills.
  // entries: [{ id, etaMin, labelLen, origPt }]. Returns an array of {dx, dy} aligned with entries.
  function computeMarkerOffsets(entries, selPt, activeBusId, mobile) {
    const pillHH = mobile ? 14 : 15;
    const selHW = mobile ? 40 : 46, selHH = mobile ? 15 : 16;
    const placed = [
      { cx: selPt.x, cy: selPt.y, hw: 7, hh: 6, sel: true },
      { cx: selPt.x, cy: selPt.y - (mobile ? 28 : 30), hw: selHW, hh: selHH, sel: true }
    ];
    const xs = mobile ? [0, 32, -32, 66, -66, 98, -98] : [0, 36, -36, 72, -72, 108, -108];
    const ys = mobile ? [0, -28, 28, -56, 56, -84, 84] : [0, -30, 30, -60, 60];
    const candidates = [];
    for (const dx of xs) for (const dy of ys) candidates.push([dx, dy]);
    candidates.sort((a, b) => (a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1]));

    const ordered = entries.slice().sort((a, b) => {
      const aa = a.id === activeBusId ? 0 : 1;
      const bb = b.id === activeBusId ? 0 : 1;
      if (aa !== bb) return aa - bb;
      return (a.etaMin == null ? Infinity : a.etaMin) - (b.etaMin == null ? Infinity : b.etaMin);
    });

    function overlapScore(cx, cy, hw) {
      let any = 0, sel = 0;
      for (const r of placed) {
        const ox = (hw + r.hw) - Math.abs(cx - r.cx);
        const oy = (pillHH + r.hh) - Math.abs(cy - r.cy);
        if (ox > 0 && oy > 0) {
          const area = ox * oy;
          any += area;
          if (r.sel) sel += area;
        }
      }
      return { any, score: any + sel * 9 };
    }

    const out = new Array(entries.length).fill(null).map(() => ({ dx: 0, dy: 0 }));
    for (const item of ordered) {
      const idx = entries.indexOf(item);
      const hw = Math.max(mobile ? 32 : 36, Math.ceil((item.labelLen || 8) * (mobile ? 3.4 : 3.6)) + 10);
      const orig = item.origPt;
      const origSouth = orig.y >= selPt.y - 4;
      let best = null;
      for (const [dx, dy] of candidates) {
        const cx = orig.x + dx, cy = orig.y + dy;
        const s = overlapScore(cx, cy, hw);
        const flipped = origSouth ? (cy < selPt.y - 6) : (cy > selPt.y + 6);
        const dist = dx * dx + dy * dy;
        const cost = s.score * 1000 + (flipped ? 50000 : 0) + dist;
        if (!best || cost < best.cost) best = { dx, dy, cx, cy, cost, any: s.any, flipped };
        if (s.any === 0 && !flipped) break;
      }
      placed.push({ cx: best.cx, cy: best.cy, hw, hh: pillHH, sel: false });
      out[idx] = { dx: best.dx, dy: best.dy };
    }
    return out;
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
    anchorLayers.forEach(l => {
      try {
        if (mapInst && mapKind === 'leaflet' && typeof mapInst.removeLayer === 'function') mapInst.removeLayer(l);
      } catch (_) { /* ignore */ }
    });
    anchorLayers = [];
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
    if (!arrivals.length) return `<div style="font-size:12.5px;color:var(--ink-3);padding:6px 0">No incoming GPS buses currently tracked for this stop.</div>`;
    return arrivals.map(a => `
      <div class="rm-bus-row ${a.bus.id === activeBusId ? 'selected' : ''}" role="button" tabindex="0" data-act="selectBus" data-id="${esc(a.bus.id)}">
        <div style="min-width:0;flex:1">
          <div class="rm-bus-eta ${esc(a.conf)}">${esc(a.etaLabel)}</div>
          <div style="font-size:12px;font-weight:600;color:var(--ink-1)">${esc(a.where)}</div>
          <div style="font-size:11px;color:var(--ink-3)">${a.role === 'direct' ? 'On your side' : 'Turning around first'}</div>
        </div>
        ${window.MBApp.confBadgeHtml(a.conf, a.confLabel)}
      </div>
    `).join('');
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
        alert: window.MBData.getRouteAlert(ds, stop.route, stop.dir, stop.idx)
      };
    });

    const combinedArrivals = sections.flatMap(s => s.arrivals);
    const activeArr = combinedArrivals.find(a => a.bus.id === state.selectedBusId) || combinedArrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;

    const primary = sections[0];
    const stopObj = primary.stopObj;
    const destName = primary.destName;
    const companionSection = sections[1] || null;

    let bodyHtml;
    if (companionSection) {
      const expandedRoutes = state.rmExpandedRoutes || {};
      bodyHtml = sections.map(sec => {
        const r = sec.stop.route;
        const hasSelBeyond = sec.arrivals.slice(2).some(a => a.bus.id === activeBusId);
        const showAll = !!expandedRoutes[r] || hasSelBeyond;
        const shown = showAll ? sec.arrivals : sec.arrivals.slice(0, 2);
        const extra = sec.arrivals.length - shown.length;
        return `
        <section class="rm-route-sec">
          <div class="rm-route-sec-head">
            <span class="route-pill ${r === '69X' ? 'r69x' : 'r58'}" style="font-size:11.5px;padding:3px 7px">${esc(r)}</span>
            <span>To ${esc(sec.destName)}</span>
          </div>
          ${window.MBApp.alertBoxHtml(sec.alert)}
          <div class="rm-bus-list">${renderBusRowsHtml(shown, activeBusId)}</div>
          ${extra > 0 ? `<button type="button" class="optin-btn" data-act="rmToggleMore" data-route="${esc(r)}">▸ Show ${extra} more ${esc(r)} bus${extra === 1 ? '' : 'es'}</button>` : (sec.arrivals.length > 2 && expandedRoutes[r] ? `<button type="button" class="optin-btn" data-act="rmToggleMore" data-route="${esc(r)}">▾ Show fewer ${esc(r)} buses</button>` : '')}
        </section>
      `;
      }).join('');
    } else {
      bodyHtml = `
        ${window.MBApp.alertBoxHtml(primary.alert)}
        <div style="display:flex;flex-direction:column;gap:7px">${renderBusRowsHtml(primary.arrivals, activeBusId)}</div>
        ${state.routeFilter === 'all' ? `<div class="rm-only-note">Only ${esc(sel.route)} stops here — tap a shared Cyberport, Bel-Air, Tin Wan, or Aberdeen stop on the map to see both routes.</div>` : ''}
      `;
    }

    bodyHtml += activeArr ? `
      <div style="border-top:1px solid var(--border);padding-top:8px">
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
                    <div class="rm-stop-name" style="font-size:15px">${esc(stopObj.name)}</div>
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
                <div class="rm-stop-name">${esc(stopObj.name)}</div>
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
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#059669"></span>69X Direct</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#0284c7"></span>58 Direct</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#d97706"></span>Turning around ↺</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#ea580c"></span>Bunched / Slow</span>
          <span class="rm-leg-item"><span class="rm-leg-dot" style="background:#6d28d9"></span>Selected Stop</span>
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
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#059669', weight: 4.2, opacity: 0.92 }).addTo(mapInst);
    }
    if (show58) {
      const prim = dir58 === 'out' ? '58_1' : '58_2';
      const opp  = dir58 === 'out' ? '58_2' : '58_1';
      L.polyline(window.MBData.ROAD_GEOM[opp],  { color: '#d97706', weight: 2.5, dashArray: '6 6', opacity: 0.45 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#ffffff', weight: 7.5, opacity: 0.92 }).addTo(mapInst);
      L.polyline(window.MBData.ROAD_GEOM[prim], { color: '#0284c7', weight: 4.2, opacity: 0.92 }).addTo(mapInst);
    }

    // Slow traffic highlight
    for (const sz of (ds.slowZones || [])) {
      if ((sz.route === '69X' && show69) || (sz.route === '58' && show58)) {
        L.polyline(sz.coords, { color: '#f97316', weight: 10, opacity: 0.25 }).addTo(mapInst);
        L.polyline(sz.coords, { color: '#ea580c', weight: 4.5, dashArray: '5 5', opacity: 0.9 }).addTo(mapInst);
      }
    }

    // Clickable stop pins for active direction of each visible route
    const lanes = [];
    if (show69) lanes.push({ route: '69X', dir: dir69, key: `69X_${dir69 === 'out' ? '1' : '2'}`, col: '#059669' });
    if (show58) lanes.push({ route: '58',  dir: dir58, key: `58_${dir58 === 'out' ? '1' : '2'}`,  col: '#0284c7' });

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

    // Live GPS bus markers with clean hierarchy & screen-space collision avoidance!
    const arrivals = activeStops.flatMap(st => window.MBData.getStopArrivals(ds, st.route, st.dir, st.idx));
    const activeArr = arrivals.find(a => a.bus.id === state.selectedBusId) || arrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;

    const visBuses = ds.buses.filter(b => state.routeFilter === 'all' || b.route === state.routeFilter);
    const busEntries = visBuses.map(b => {
      const stopForBus = activeStops.find(st => st.route === b.route);
      const ev = stopForBus ? window.MBData.evaluateBusForStop(b, stopForBus.route, stopForBus.dir, stopForBus.idx) : null;
      return { b, ev, origLL: window.MBData.busLatLon(b), marker: null };
    });

    // Render non-serving buses first (compact subtle dots), then serving ETA pills on top
    busEntries.sort((a, b) => (a.ev ? 1 : 0) - (b.ev ? 1 : 0));

    for (const entry of busEntries) {
      const { b, ev, origLL } = entry;
      // Derive turnaround state relative to the active route direction / arrival role!
      const activeDir = b.route === '69X' ? dir69 : dir58;
      const isTurn = ev ? ev.role === 'turnaround' : (b.dir !== activeDir);
      const bg = (b.bunched || b.slow) ? '#ea580c' : (isTurn ? '#d97706' : (b.route === '69X' ? '#059669' : '#0284c7'));
      const isSel = b.id === activeBusId;

      if (ev) {
        const etaTxt = ev.etaLabel.replace(' min', 'm');
        const icon = L.divIcon({
          className: '',
          html: `<div class="mb-bus-pin ${isSel ? 'selected' : ''} ${isTurn ? 'turn' : ''}" style="background:${bg}">${esc(b.route)} · ${esc(etaTxt)}</div>`,
          iconSize: [0, 0]
        });
        entry.marker = L.marker(origLL, { icon, zIndexOffset: isSel ? 950 : 750 }).addTo(mapInst);
        entry.marker.on('click', () => selectBusById(b.id));
        entry.anchorDot = L.circleMarker(origLL, {
          radius: 3.5, fillColor: bg, fillOpacity: 1, color: '#ffffff', weight: 1.5, interactive: false
        });
        anchorLayers.push(entry.anchorDot);
        entry.leaderLine = L.polyline([origLL, origLL], { color: bg, weight: 1.5, opacity: 0.72, dashArray: '3 3', interactive: false });
        anchorLayers.push(entry.leaderLine);
      } else {
        const shortTag = b.route === '69X' ? '69' : '58';
        const icon = L.divIcon({
          className: '',
          html: `<div class="mb-bus-dot" style="background:${bg}">${esc(shortTag)}</div>`,
          iconSize: [0, 0]
        });
        entry.marker = L.marker(origLL, { icon, zIndexOffset: 300 }).addTo(mapInst);
        entry.marker.bindTooltip(`${esc(b.route)} · ${esc(b.where)}`, { direction: 'top', className: 'mb-stop-label', offset: [0, -8] });
      }
    }

    // Shared screen-space collision avoidance (same solver as Google Maps provider)
    function spreadOverlappingMarkers() {
      if (!mapInst) return;
      const selPt = mapInst.latLngToContainerPoint([selStop.lat, selStop.lon]);
      const serving = busEntries
        .filter(e => e.ev && e.marker)
        .map(entry => ({
          entry,
          id: entry.b.id,
          etaMin: entry.ev.sortMin,
          labelLen: `${entry.b.route} · ${entry.ev.etaLabel.replace(' min', 'm')}`.length,
          origPt: mapInst.latLngToContainerPoint(entry.origLL)
        }));
      const offsets = computeMarkerOffsets(serving, selPt, activeBusId, mobile);
      serving.forEach((s, i) => {
        const off = offsets[i];
        const chosen = L.point(s.origPt.x + off.dx, s.origPt.y + off.dy);
        const chosenLL = mapInst.containerPointToLatLng(chosen);
        s.entry.marker.setLatLng(chosenLL);
        const anchor = s.entry.anchorDot;
        if (!anchor) return;
        const displaced = Math.hypot(off.dx, off.dy) > 10;
        if (displaced && !mapInst.hasLayer(anchor)) anchor.addTo(mapInst);
        else if (!displaced && mapInst.hasLayer(anchor)) mapInst.removeLayer(anchor);
        const leader = s.entry.leaderLine;
        if (leader) {
          if (displaced) {
            leader.setLatLngs([s.entry.origLL, chosenLL]);
            if (!mapInst.hasLayer(leader)) leader.addTo(mapInst);
          } else if (mapInst.hasLayer(leader)) {
            mapInst.removeLayer(leader);
          }
        }
      });
    }

    spreadOverlappingMarkers();
    mapInst.on('zoomend', spreadOverlappingMarkers);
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
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#059669', strokeOpacity: 0.95, strokeWeight: 4.4 });
    }
    if (show58) {
      const prim = dir58 === 'out' ? '58_1' : '58_2';
      const opp  = dir58 === 'out' ? '58_2' : '58_1';
      addLine(window.MBData.ROAD_GEOM[opp], dashedAmber);
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#ffffff', strokeOpacity: 0.94, strokeWeight: 8 });
      addLine(window.MBData.ROAD_GEOM[prim], { strokeColor: '#0284c7', strokeOpacity: 0.95, strokeWeight: 4.4 });
    }

    // Slow traffic highlight overlay
    for (const sz of (ds.slowZones || [])) {
      if ((sz.route === '69X' && show69) || (sz.route === '58' && show58)) {
        addLine(sz.coords, { strokeColor: '#f97316', strokeOpacity: 0.25, strokeWeight: 11 });
        addLine(sz.coords, {
          strokeColor: '#ea580c', strokeOpacity: 0, strokeWeight: 4.5,
          icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 0.9, scale: 3 }, offset: '0', repeat: '10px' }]
        });
      }
    }

    // Clickable stop markers (circle symbol) for active direction of each visible route
    const lanes = [];
    if (show69) lanes.push({ route: '69X', dir: dir69, key: `69X_${dir69 === 'out' ? '1' : '2'}`, col: '#059669' });
    if (show58) lanes.push({ route: '58',  dir: dir58, key: `58_${dir58 === 'out' ? '1' : '2'}`,  col: '#0284c7' });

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

    // Live GPS buses: serving ETA pills vs subtle non-serving dots (same CSS classes as Leaflet)
    const arrivals = activeStops.flatMap(st => window.MBData.getStopArrivals(ds, st.route, st.dir, st.idx));
    const activeArr = arrivals.find(a => a.bus.id === state.selectedBusId) || arrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;

    const visBuses = ds.buses.filter(b => state.routeFilter === 'all' || b.route === state.routeFilter);
    const busEntries = visBuses.map(b => {
      const stopForBus = activeStops.find(st => st.route === b.route);
      const ev = stopForBus ? window.MBData.evaluateBusForStop(b, stopForBus.route, stopForBus.dir, stopForBus.idx) : null;
      const rawLL = window.MBData.busLatLon(b);
      const origLL = Array.isArray(rawLL) ? { lat: rawLL[0], lng: rawLL[1] } : rawLL;
      return { b, ev, origLL, overlay: null };
    });
    busEntries.sort((a, b) => (a.ev ? 1 : 0) - (b.ev ? 1 : 0));

    for (const entry of busEntries) {
      const { b, ev, origLL } = entry;
      const activeDir = b.route === '69X' ? dir69 : dir58;
      const isTurn = ev ? ev.role === 'turnaround' : (b.dir !== activeDir);
      const bg = (b.bunched || b.slow) ? '#ea580c' : (isTurn ? '#d97706' : (b.route === '69X' ? '#059669' : '#0284c7'));
      const isSel = b.id === activeBusId;

      if (ev) {
        const etaTxt = ev.etaLabel.replace(' min', 'm');
        entry.overlay = createHtmlOverlay(g, mapInst, {
          latlng: origLL,
          className: 'rm-bus-ov',
          zIndex: isSel ? 950 : 750,
          title: `${b.route} · ${b.where}`,
          html: `<div class="mb-bus-pin ${isSel ? 'selected' : ''} ${isTurn ? 'turn' : ''}" style="background:${bg}">${esc(b.route)} · ${esc(etaTxt)}</div>`,
          onClick: () => selectBusById(b.id)
        });
        entry.anchorDot = new g.Marker({
          map: null,
          position: origLL,
          icon: {
            path: g.SymbolPath.CIRCLE,
            scale: 3.5,
            fillColor: bg, fillOpacity: 1,
            strokeColor: '#ffffff', strokeWeight: 1.5
          },
          clickable: false,
          zIndex: 700
        });
        gmMarkers.push(entry.anchorDot);
        entry.leaderLine = new g.Polyline({
          map: null,
          path: [origLL, origLL],
          strokeColor: bg,
          strokeOpacity: 0.72,
          strokeWeight: 1.5,
          clickable: false,
          zIndex: 680
        });
        gmPolylines.push(entry.leaderLine);
      } else {
        const shortTag = b.route === '69X' ? '69' : '58';
        entry.overlay = createHtmlOverlay(g, mapInst, {
          latlng: origLL,
          className: 'rm-bus-ov',
          zIndex: 300,
          title: `${b.route} · ${b.where}`,
          html: `<div class="mb-bus-dot" style="background:${bg}">${esc(shortTag)}</div>`
        });
      }
      if (entry.overlay) gmBusOverlays.push(entry.overlay);
    }

    // Shared screen-space collision avoidance (same solver as Leaflet provider)
    function spreadGoogleOverlays() {
      if (!mapInst || mapKind !== 'google' || !gmProjectionOverlay) return;
      const proj = gmProjectionOverlay.getProjection();
      if (!proj) return;
      const selPt = proj.fromLatLngToContainerPixel(selLL);
      if (!selPt) return;
      const serving = busEntries
        .filter(e => e.ev && e.overlay)
        .map(entry => {
          const origPt = proj.fromLatLngToContainerPixel(entry.origLL);
          if (!origPt) return null;
          return {
            entry,
            id: entry.b.id,
            etaMin: entry.ev.sortMin,
            labelLen: `${entry.b.route} · ${entry.ev.etaLabel.replace(' min', 'm')}`.length,
            origPt
          };
        })
        .filter(Boolean);
      const offsets = computeMarkerOffsets(serving, selPt, activeBusId, mobile);
      serving.forEach((s, i) => {
        const off = offsets[i];
        s.entry.overlay.setOffset(off.dx, off.dy);
        const displaced = Math.hypot(off.dx, off.dy) > 10;
        if (s.entry.anchorDot) {
          s.entry.anchorDot.setMap(displaced ? mapInst : null);
        }
        const leader = s.entry.leaderLine;
        if (leader) {
          const chosenLL = displaced ? proj.fromContainerPixelToLatLng(new g.Point(s.origPt.x + off.dx, s.origPt.y + off.dy)) : null;
          if (displaced && chosenLL) {
            leader.setPath([s.entry.origLL, chosenLL]);
            leader.setMap(mapInst);
          } else {
            leader.setMap(null);
          }
        }
      });
    }

    gmListeners.push(g.event.addListener(mapInst, 'idle', spreadGoogleOverlays));
    g.event.trigger(mapInst, 'idle');
    setTimeout(() => {
      if (seq !== mountSeq) return;
      if (mapKind === 'google' && mapInst) spreadGoogleOverlays();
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
