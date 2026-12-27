/* View 2: My Stop — Condensed Decision Cards (Cyberport Rd Phase 2) */
window.MBViewMyCondensed = (() => {
  const STOP_NAME = 'Cyberport Rd (Phase 2)';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function formatTimePill(ds, isDemo, isStale) {
    const match = (ds.polledAt || '').match(/(\d{1,2}:\d{2})\s*HKT/);
    const demo = !!isDemo || /^demo\b/i.test(ds.polledAt || '');
    const prefix = demo ? 'Demo' : (isStale ? 'Stale' : (ds.isLive ? 'Live' : 'Snapshot'));
    return match ? `${prefix} · ${match[1]} HKT` : prefix;
  }

  function hiddenGuessesText(count) {
    const n = Number(count) || 0;
    if (n <= 0) return 'Real GPS buses only';
    if (n === 1) return 'Real GPS buses only (1 unverified timetable guess hidden)';
    return `Real GPS buses only (${n} unverified timetable guesses hidden)`;
  }

  function chipLabel(n) {
    if (n.stalled) return n.role === 'direct' ? 'Stuck' : 'Stuck turnaround';
    if (n.bunched) return 'Bunched';
    if (n.role === 'direct') return n.slow ? 'Slow' : 'On the way';
    return n.slow ? 'Slow turnaround' : 'Turnaround';
  }

  function renderCard(dataset, state, cfg) {
    const arrivals = window.MBData.getStopArrivals(dataset, cfg.route, 'out', cfg.stopIdx).slice(0, 4);
    const first = arrivals[0];
    const nextOnes = arrivals.slice(1, 4);
    const alert = window.MBData.getRouteAlert(dataset, cfg.route, 'out', cfg.stopIdx);
    const pillCls = cfg.route === '69X' ? 'r69x' : 'r58';
    const rawOn = !!state.showRaw;
    const rawArrival = rawOn ? (arrivals.find(a => a.bus.id === state.expandedBusId) || first) : null;
    const tip = alert ? (alert.shortBody || alert.body || '') : '';

    return `
      <section class="mc-card">
        <div class="mc-top-row">
          <div class="mc-route-left">
            <span class="route-pill ${pillCls}">${cfg.route}</span>
            <span class="mc-dest">To ${cfg.dest}</span>
          </div>
          ${first
            ? window.MBApp.confBadgeHtml(first.conf, first.confLabel)
            : `<span class="conf-badge low">No GPS Bus</span>`}
        </div>

        ${first ? `
          <${rawOn ? 'button type="button"' : 'div'} class="mc-hero ${rawOn ? 'inspectable' : ''} ${rawArrival && rawArrival.bus.id === first.bus.id ? 'selected' : ''}"
               ${rawOn ? `data-act="selectBus" data-id="${esc(first.bus.id)}"` : ''}>
            <span class="mc-big-eta ${esc(first.conf)}">${esc(first.etaLabel)}</span>
            <span class="mc-hero-copy">
              <span class="mc-hero-where">${esc(first.where)}</span>
              <span class="mc-hero-sub">${first.role === 'direct' ? 'On your side of the road' : 'Returning to turn around first'}</span>
            </span>
          </${rawOn ? 'button' : 'div'}>
        ` : `<div class="mc-empty">No live GPS bus tracked right now.</div>`}

        ${nextOnes.length ? `
          <div class="mc-next-strip">
            <span class="mc-next-lbl">After that</span>
            ${nextOnes.map(n => `
              <${rawOn ? 'button type="button"' : 'div'} class="mc-chip ${(n.bunched || n.slow || n.stalled) ? 'warn' : ''} ${rawOn ? 'inspectable' : ''} ${rawArrival && rawArrival.bus.id === n.bus.id ? 'selected' : ''}"
                 ${rawOn ? `data-act="selectBus" data-id="${esc(n.bus.id)}"` : ''}>
                <strong class="${esc(n.conf)}">${esc(n.etaLabel)}</strong>
                <span>${chipLabel(n)}</span>
              </${rawOn ? 'button' : 'div'}>
            `).join('')}
          </div>
        ` : ''}

        ${alert && alert.kind === 'warn' ? `
          <div class="mc-advisory">
            <span class="alert-ico mc-adv-ico">!</span>
            <span><strong>${esc(alert.title)}.</strong>${tip ? ' ' + esc(tip) : ''}</span>
          </div>
        ` : ''}

        ${rawArrival ? `
          <div class="raw-drawer">
            <div class="mc-raw-hdr">GPS stop data · ${esc(rawArrival.etaLabel)} (${rawArrival.role === 'direct' ? 'On the way' : 'Turnaround'})</div>
            ${esc(rawArrival.bus.raw)}
          </div>
        ` : ''}
      </section>
    `;
  }

  function render(state) {
    const ds = state.dataset;
    if (!ds) return '';
    const isStale = !!(state.stale || ds.isStale);

    return `
      <div class="mc-wrap">
        <div class="mc-container">
          <div class="mc-header">
            <h1 class="mc-title">${STOP_NAME} · Quick Check</h1>
            <span class="mc-time ${isStale ? 'stale' : ''}">${esc(formatTimePill(ds, state.isDemo, isStale))}</span>
          </div>

          ${isStale ? `
            <div class="mc-stale-note" role="status">
              <span class="mc-stale-ico" aria-hidden="true">!</span>
              <span>Showing the last saved snapshot — live updates are paused, so these times may be out of date.</span>
            </div>
          ` : ''}

          ${renderCard(ds, state, { route: '58',  stopIdx: 4, dest: 'Kennedy Town' })}
          ${renderCard(ds, state, { route: '69X', stopIdx: 3, dest: 'Causeway Bay' })}

          <div class="mc-footnote">
            <span>${hiddenGuessesText(ds.ignoredScheduledHome)}</span>
            <span class="mc-foot-sep">&nbsp;·&nbsp;</span>
            <button type="button" class="optin-btn mc-raw-toggle" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
          </div>
        </div>
      </div>
    `;
  }

  return { render };
})();
