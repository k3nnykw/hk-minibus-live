/* View 1: My Stop — Clean Expanded View (Cyberport Rd Phase 2) */
window.MBViewMyExpanded = (() => {
  const STOP_NAME = 'Cyberport Rd (Phase 2)';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function confidenceNote(a) {
    if (a.role === 'loop') {
      return 'Already passed your stop on its outbound run — it will finish the route and come back around on the return leg.';
    }
    if (a.stalled) {
      return a.role === 'direct'
        ? 'Stuck in traffic on your side of the road — the arrival estimate will shift once it starts moving again.'
        : 'Stuck in traffic before it can turn around — the arrival estimate will shift once it clears the jam.';
    }
    if (a.role === 'direct') {
      if (a.bunched && a.slow) return 'Already on your side, but running in a bunched pair through slower traffic — arrival time may drift.';
      if (a.bunched) return 'Already on your side, closely following another minibus — watch for a longer wait right after this pair.';
      if (a.slow) return 'Already on your side, but moving through slower rush-hour traffic ahead.';
      return `Already past the terminus and tracked directly toward ${STOP_NAME} with clear traffic ahead.`;
    }
    if (a.bunched && a.slow) return 'Still finishing its return trip in a bunched pair through slower rush-hour traffic — turnaround wait (1–4 min) plus delays widen the estimate.';
    if (a.bunched) return 'Still returning in a bunched pair before turning around — terminus wait (1–4 min) and bunching widen the estimate.';
    if (a.slow) return 'Still returning through slower rush-hour traffic before turning around — driver break (1–4 min) plus traffic widen the estimate.';
    return 'Real GPS bus still completing its return leg — driver break at the terminus varies between 1 and 4 min.';
  }

  function etaTone(a) {
    if (window.MBApp && typeof window.MBApp.etaTone === 'function') return window.MBApp.etaTone(a);
    if (a.role === 'loop') return 'loop';
    if (a.delayLevel === 'jam') return 'jam';
    return a.conf || 'low';
  }

  function sigFor(a, asPill) {
    if (window.MBApp && typeof window.MBApp.sigHtml === 'function') {
      const html = window.MBApp.sigHtml(a, asPill);
      if (html != null) return html;
    }
    if (a.role === 'loop') return '';
    if (window.MBApp && typeof window.MBApp.confBadgeHtml === 'function') {
      return window.MBApp.confBadgeHtml(a.conf, a.confLabel);
    }
    return `<span class="conf-badge ${esc(a.conf)}">${esc(a.confLabel || '')}</span>`;
  }

  function getTerritoryBay(dataset, route) {
    const nowMs = Number.isFinite(Number(dataset.polledMs)) ? Number(dataset.polledMs) : Date.now();
    let bay = null;
    if (window.MBData && typeof window.MBData.getTerminusBay === 'function') {
      try { bay = window.MBData.getTerminusBay(dataset, route, 'out', nowMs); } catch (_) { bay = null; }
    }
    if (!bay && dataset.terminusMemory && typeof dataset.terminusMemory === 'object') {
      bay = dataset.terminusMemory[`${route}_out`] || null;
    }
    if (!bay || !bay.place) return null;
    let agoMin = (bay.agoMin != null && Number.isFinite(Number(bay.agoMin))) ? Number(bay.agoMin) : null;
    if (agoMin == null && Number.isFinite(Number(bay.arrivedMs))) {
      agoMin = Math.max(0, Math.round((nowMs - Number(bay.arrivedMs)) / 60000));
    }
    if (agoMin == null || agoMin > 12) return null;
    return { place: String(bay.place), agoMin: Math.max(0, Math.round(agoMin)) };
  }

  function tdCorridorFor(dataset, route) {
    if (window.MBData && typeof window.MBData.getTdCorridor === 'function') {
      try {
        const direct = window.MBData.getTdCorridor(dataset, route, 'out');
        if (direct && direct.text) return direct;
      } catch (_) { /* fall through */ }
    }
    const corridors = dataset && dataset.tdTraffic && dataset.tdTraffic.routeCorridors;
    if (corridors && corridors[route] && corridors[route].text) return corridors[route];
    return null;
  }

  function statusTextFor(alert, counts) {
    const bits = [];
    if (counts.direct) bits.push(`${counts.direct} arriving`);
    if (counts.turnaround) bits.push(`${counts.turnaround} returning`);
    if (counts.loop) bits.push(`${counts.loop} on loop`);
    if (bits.length) return bits.join(' · ');
    if (alert && alert.title) return alert.title;
    return 'Running normally';
  }

  function detailHtml(a, state, isSel) {
    if (!isSel) return '';
    return `
      <div class="me-bus-detail">
        <div class="me-detail-top">
          <span class="me-detail-note"><strong>Confidence note:</strong> ${esc(confidenceNote(a))}</span>
          <button type="button" class="optin-btn" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
        </div>
        ${state.showRaw ? `<div class="raw-drawer">${esc(a.bus.raw)}</div>` : ''}
      </div>
    `;
  }

  function renderRouteCard(dataset, state, cfg) {
    const arrivals = window.MBData.getStopArrivals(dataset, cfg.route, 'out', cfg.stopIdx);
    const alert = window.MBData.getRouteAlert(dataset, cfg.route, 'out', cfg.stopIdx);
    const pillCls = cfg.route === '69X' ? 'r69x' : 'r58';
    const sheetCls = cfg.route === '58' ? 's58' : 's69x';

    const primary = arrivals.filter(a => a.role !== 'loop');
    const loops = arrivals.filter(a => a.role === 'loop');
    const counts = {
      direct: arrivals.filter(a => a.role === 'direct').length,
      turnaround: arrivals.filter(a => a.role === 'turnaround').length,
      loop: loops.length
    };
    const fleet = arrivals.length;
    const hero = primary[0];
    const restPrimary = primary.slice(1);
    const td = tdCorridorFor(dataset, cfg.route);
    const bay = getTerritoryBay(dataset, cfg.route);
    const needsCallout = !!(alert && alert.kind !== 'ok');
    const calloutCls = ((alert && alert.kind === 'jam') || (td && td.level === 'jam')) ? 'jam' : 'warn';
    const tdCls = td ? (td.level === 'jam' ? 'jam' : (td.level === 'warn' ? 'warn' : 'ok')) : 'ok';

    const heroHtml = hero ? (() => {
      const isSel = hero.bus.id === state.expandedBusId;
      return `
        <div class="me-sheet-row hero-row ${isSel ? 'selected' : ''}">
          <div class="me-bus-main hero-main"
               role="button" tabindex="0" aria-expanded="${isSel}"
               data-act="selectBus" data-id="${esc(hero.bus.id)}">
            <div class="me-eta-col">
              <div class="hero-eta ${esc(etaTone(hero))}">${esc(hero.etaLabel)}</div>
              <div class="hero-kind">${hero.role === 'direct' ? 'On your side' : 'Turning around'}</div>
            </div>
            <div class="hero-right">
              <div class="hero-where">${esc(hero.where)}</div>
              <div class="hero-why">${esc(hero.why)}</div>
              <div class="hero-sig">${sigFor(hero, true)}</div>
            </div>
          </div>
          ${detailHtml(hero, state, isSel)}
        </div>
      `;
    })() : '';

    const rowHtml = a => {
      const isSel = a.bus.id === state.expandedBusId;
      const kindTxt = a.role === 'direct' ? 'On your side' : 'Turning around';
      return `
        <div class="me-sheet-row bus-row ${isSel ? 'selected' : ''}">
          <div class="me-bus-main row-main"
               role="button" tabindex="0" aria-expanded="${isSel}"
               data-act="selectBus" data-id="${esc(a.bus.id)}">
            <div class="me-eta-col">
              <div class="bus-eta ${esc(etaTone(a))}">${esc(a.etaLabel)}</div>
              <div class="bus-kind">${kindTxt}</div>
            </div>
            <div class="me-bus-info">
              <div class="bus-where">${esc(a.where)}</div>
              <div class="bus-why">${esc(a.why)}</div>
            </div>
            <div class="me-badge-col">
              ${sigFor(a, false)}
              <span class="me-chev" aria-hidden="true">▾</span>
            </div>
          </div>
          ${detailHtml(a, state, isSel)}
        </div>
      `;
    };

    const loopHtml = a => {
      const isSel = a.bus.id === state.expandedBusId;
      return `
        <div class="me-sheet-row bus-row loop-row ${isSel ? 'selected' : ''}">
          <div class="me-bus-main row-main loop-main"
               role="button" tabindex="0" aria-expanded="${isSel}"
               data-act="selectBus" data-id="${esc(a.bus.id)}">
            <div class="me-eta-col">
              <div class="bus-eta loop">${esc(a.etaLabel)}</div>
            </div>
            <div class="me-bus-info">
              <div class="bus-where">${esc(a.where)}</div>
              <div class="bus-why">${esc(a.why)}</div>
            </div>
          </div>
          ${detailHtml(a, state, isSel)}
        </div>
      `;
    };

    const bodyHtml = arrivals.length
      ? `${heroHtml}${restPrimary.map(rowHtml).join('')}${loops.length ? `
          <div class="me-subhead"><span>Further back on loop</span><span>Passed Phase 2</span></div>
          ${loops.map(loopHtml).join('')}
        ` : ''}`
      : `<div class="me-empty">No live GPS minibuses tracked on Route ${cfg.route} right now.</div>`;

    return `
      <section class="me-sheet ${sheetCls}">
        <div class="me-sheet-head">
          <div class="me-sheet-head-top">
            <div class="me-sheet-route">
              <span class="r-code ${pillCls}">${cfg.route}</span>
              <span class="me-dest">To ${cfg.dest}</span>
            </div>
            <span class="me-fleet"><span class="me-dot ${fleet ? 'live' : 'empty'}"></span>${fleet} GPS active</span>
          </div>
          ${alert && alert.kind === 'ok' ? `
            <div class="sheet-status">
              <span class="sheet-status-msg"><span class="me-dot live"></span>${esc(statusTextFor(alert, counts))}</span>
              ${td ? `<span class="td-speed ${tdCls}">TD · ${esc(td.text)}</span>` : ''}
            </div>
          ` : ''}
        </div>
        ${needsCallout ? `
          <div class="sheet-callout ${calloutCls}" role="status">
            <span class="sheet-callout-left"><span class="me-dot ${calloutCls}"></span>${esc(alert.title)}</span>
            ${td ? `<span class="td-speed ${tdCls}">TD · ${esc(td.text)}</span>` : ''}
          </div>
        ` : ''}
        ${bay ? `
          <div class="me-term-row">
            <div>
              <div class="me-term-title">At ${esc(bay.place.replace(/\s+Terminus$/i, ''))}? · Arrived ~${bay.agoMin}m ago</div>
              <div class="me-term-sub">Watched a live GPS bus enter the terminus ${bay.agoMin} min ago — clears on departure</div>
            </div>
            <span class="me-term-pill">Observed</span>
          </div>
        ` : ''}
        ${bodyHtml}
      </section>
    `;
  }

  function render(state) {
    const ds = state.dataset;
    if (!ds) return '';
    const isDemo = !!state.isDemo || /^demo\b/i.test(ds.polledAt || '');
    const isStale = !isDemo && !!(state.stale || ds.isStale);
    const pillText = isDemo ? 'Demo · GPS only' : (isStale ? 'Stale · GPS only' : (ds.isLive ? 'Live GPS' : 'Snapshot · GPS only'));
    const dotCls = isDemo ? ' demo' : ((isStale || !ds.isLive) ? ' stale' : '');
    const subText = isDemo
      ? 'Demo rush-hour snapshot — tap any bus to see why we rate its confidence.'
      : ((isStale || !ds.isLive)
        ? 'Showing the last saved GPS snapshot — tap any bus to see why we rate its confidence.'
        : 'Live GPS minibuses heading to your stop — tap any bus to see why we rate its confidence.');

    return `
      <div class="me-wrap">
        <div class="me-container">
          <div class="me-header">
            <div>
              <h1 class="me-title">${STOP_NAME}</h1>
              <p class="me-sub">${subText}</p>
            </div>
            <div class="me-trust-pill">
              <span class="me-trust-dot${dotCls}"></span>
              <span>${pillText}</span>
            </div>
          </div>

          ${isStale ? `
            <div class="me-stale-note" role="status">
              <span class="me-stale-ico" aria-hidden="true">!</span>
              <span>Showing the last saved snapshot — live updates are paused, so these times may be out of date.</span>
            </div>
          ` : ''}

          <div class="me-cols">
            ${renderRouteCard(ds, state, { route: '58',  stopIdx: 4, dest: 'Kennedy Town', sub: 'From Aberdeen · Opposite side of Cyberport Rd' })}
            ${renderRouteCard(ds, state, { route: '69X', stopIdx: 3, dest: 'Causeway Bay', sub: 'From Cyberport · ~1–2 min from terminus' })}
          </div>

          <div class="me-footer">
            <span>Data: ${esc(ds.polledAt || 'Unknown time')}${isStale ? ' · Stale' : ''}</span>
            <span>Confidence: <strong>High</strong> = on your side &nbsp;·&nbsp; <strong>Medium</strong> = turning around &nbsp;·&nbsp; <strong>Low</strong> = bunched or slow turnaround</span>
          </div>
        </div>
      </div>
    `;
  }

  return { render };
})();
