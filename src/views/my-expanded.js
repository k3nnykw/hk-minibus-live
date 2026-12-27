/* View 1: My Stop — Clean Expanded View (Cyberport Rd Phase 2) */
window.MBViewMyExpanded = (() => {
  const STOP_NAME = 'Cyberport Rd (Phase 2)';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function confidenceNote(a) {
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

  function hiddenGuessesLabel(count, isStale) {
    const n = Number(count) || 0;
    if (n <= 0) return isStale ? 'GPS only · Last saved buses' : 'GPS only · All live buses';
    if (n === 1) return 'GPS only · 1 timetable guess hidden';
    return `GPS only · ${n} timetable guesses hidden`;
  }

  function renderRouteCard(dataset, state, cfg) {
    const arrivals = window.MBData.getStopArrivals(dataset, cfg.route, 'out', cfg.stopIdx).slice(0, 4);
    const alert = window.MBData.getRouteAlert(dataset, cfg.route, 'out', cfg.stopIdx);
    const pillCls = cfg.route === '69X' ? 'r69x' : 'r58';

    const itemsHtml = arrivals.length
      ? arrivals.map(a => {
          const isSel = a.bus.id === state.expandedBusId;
          const kindTxt = a.role === 'direct' ? 'On the way' : 'Turning around';
          return `
            <div class="me-bus-item ${isSel ? 'selected' : ''} ${(a.bunched || a.slow || a.stalled) ? 'warn-tint' : ''}">
              <div class="me-bus-main"
                   role="button" tabindex="0" aria-expanded="${isSel}"
                   data-act="selectBus" data-id="${esc(a.bus.id)}">
                <div class="me-eta-col">
                  <div class="me-eta-val ${esc(a.conf)}">${esc(a.etaLabel)}</div>
                  <div class="me-eta-kind">${kindTxt}</div>
                </div>
                <div class="me-bus-info">
                  <div class="me-bus-where">${esc(a.where)}</div>
                  <div class="me-bus-why">${esc(a.why)}</div>
                </div>
                <div class="me-badge-col">
                  ${window.MBApp.confBadgeHtml(a.conf, a.confLabel)}
                  <span class="me-chev" aria-hidden="true">▾</span>
                </div>
              </div>
              ${isSel ? `
                <div class="me-bus-detail">
                  <div class="me-detail-top">
                    <span class="me-detail-note"><strong>Confidence note:</strong> ${confidenceNote(a)}</span>
                    <button type="button" class="optin-btn" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
                  </div>
                  ${state.showRaw ? `<div class="raw-drawer">${esc(a.bus.raw)}</div>` : ''}
                </div>
              ` : ''}
            </div>
          `;
        }).join('')
      : `<div class="me-empty">No live GPS minibuses tracked on Route ${cfg.route} right now.</div>`;

    return `
      <section class="me-route-card">
        <div class="me-card-top">
          <div class="me-route-id">
            <span class="route-pill ${pillCls}">${cfg.route}</span>
            <div>
              <div class="me-dest">To ${cfg.dest}</div>
              <div class="me-stop-note">${cfg.sub}</div>
            </div>
          </div>
        </div>
        ${window.MBApp.alertBoxHtml(alert)}
        <div class="me-bus-list">${itemsHtml}</div>
      </section>
    `;
  }

  function render(state) {
    const ds = state.dataset;
    if (!ds) return '';
    const isDemo = !!state.isDemo || /^demo\b/i.test(ds.polledAt || '');
    const isStale = !!(state.stale || ds.isStale);
    const subText = isDemo
      ? 'Demo rush-hour snapshot — tap any bus to see why we rate its confidence.'
      : (isStale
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
              <span class="me-trust-dot${isDemo ? ' demo' : ''}${isStale ? ' stale' : ''}"></span>
              <span>${isDemo ? 'Demo · ' : ''}${hiddenGuessesLabel(ds.ignoredScheduledHome, isStale)}</span>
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
