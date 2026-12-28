/* View 2: My Stop — Clean Quick Check Decision Cards (Cyberport Rd Phase 2) */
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

  function etaTone(a) {
    if (a.delayLevel === 'jam') return 'jam';
    return a.conf || 'low';
  }

  function roleLabel(a) {
    if (a.role === 'direct') return 'On your side';
    if (a.role === 'loop') return 'Full loop';
    return 'Turning around';
  }

  function bayFor(ds, route) {
    if (window.MBData && typeof window.MBData.getTerminusBay === 'function') {
      const b = window.MBData.getTerminusBay(ds, route, 'out');
      if (b) return b;
    }
    const mem = ds && ds.terminusMemory;
    return (mem && mem[route + '_out']) || null;
  }

  function bayAgoMin(ds, bay) {
    if (bay && Number.isFinite(Number(bay.agoMin))) return Math.max(0, Math.round(Number(bay.agoMin)));
    const polled = Number(ds && ds.polledMs);
    const arrived = Number(bay && bay.arrivedMs);
    if (Number.isFinite(polled) && Number.isFinite(arrived)) return Math.max(0, Math.round((polled - arrived) / 60000));
    return 0;
  }

  function tdCorridorFor(ds, route) {
    if (window.MBData && typeof window.MBData.getTdCorridor === 'function') {
      const c = window.MBData.getTdCorridor(ds, route);
      if (c && c.text) return c;
    }
    const td = ds && ds.tdTraffic;
    const c = td && td.routeCorridors && td.routeCorridors[route];
    return c && c.text ? c : null;
  }

  function sigFor(first) {
    if (!first) return `<span class="conf-badge low">No GPS Bus</span>`;
    if (window.MBApp && typeof window.MBApp.sigHtml === 'function') return window.MBApp.sigHtml(first, true);
    return window.MBApp.confBadgeHtml(first.conf, first.confLabel);
  }

  function renderCard(dataset, state, cfg) {
    const arrivals = window.MBData.getStopArrivals(dataset, cfg.route, 'out', cfg.stopIdx);
    const first = arrivals[0];
    const rest = arrivals.slice(1, 4);
    const alert = window.MBData.getRouteAlert(dataset, cfg.route, 'out', cfg.stopIdx);
    const pillCls = cfg.route === '69X' ? 'r69x' : 'r58';
    const rawOn = !!state.showRaw;
    const rawArrival = rawOn ? (arrivals.find(a => a.bus.id === state.expandedBusId) || first) : null;
    const tip = alert ? (alert.shortBody || alert.body || '') : '';
    const fleet = alert && Number.isFinite(Number(alert.fleetCount))
      ? Number(alert.fleetCount)
      : (Array.isArray(dataset.buses)
        ? dataset.buses.filter(b => b && b.route === cfg.route).length
        : arrivals.length);
    const bay = bayFor(dataset, cfg.route);
    const td = tdCorridorFor(dataset, cfg.route);
    const heroSub = first
      ? (first.delayTag
        ? `${roleLabel(first)} · ${first.why || first.delayTag}`
        : roleLabel(first))
      : '';
    const restHtml = rest.length
      ? rest.map(n => {
          const inner = `<strong class="${esc(etaTone(n))}">${esc(n.etaLabel)}</strong>${n.role === 'loop' ? ' <span class="mc-loop-mark" aria-hidden="true">↻</span>' : ''}`;
          if (!rawOn) return `<span class="mc-later-item${n.role === 'loop' ? ' loop' : ''}">${inner}</span>`;
          const sel = rawArrival && rawArrival.bus.id === n.bus.id;
          return `<button type="button" class="mc-later-item inspectable${n.role === 'loop' ? ' loop' : ''}${sel ? ' selected' : ''}" data-act="selectBus" data-id="${esc(n.bus.id)}">${inner}</button>`;
        }).join('<span class="mc-sep" aria-hidden="true">·</span>')
      : `<span class="mc-later-empty">No later GPS bus</span>`;

    return `
      <section class="mc-card ${pillCls}">
        <div class="mc-head">
          <div class="mc-route-left">
            <span class="r-code ${pillCls}">${cfg.route}</span>
            <span class="mc-dest">To ${cfg.dest}</span>
            <span class="mc-fleet">· ${fleet} active</span>
          </div>
          ${sigFor(first)}
        </div>

        ${first ? `
          <${rawOn ? 'button type="button"' : 'div'} class="mc-hero ${rawOn ? 'inspectable' : ''} ${rawArrival && rawArrival.bus.id === first.bus.id ? 'selected' : ''}"
               ${rawOn ? `data-act="selectBus" data-id="${esc(first.bus.id)}"` : ''}>
            <span class="mc-big-eta ${esc(etaTone(first))}">${esc(first.etaLabel)}</span>
            <span class="mc-hero-copy">
              <span class="mc-hero-where">${esc(first.where)}</span>
              <span class="mc-hero-sub">${esc(heroSub)}</span>
            </span>
          </${rawOn ? 'button' : 'div'}>
        ` : `<div class="mc-empty">No live GPS bus tracked right now.</div>`}

        ${bay && bay.place ? `
          <div class="mc-term">Observed at ${esc(bay.place)} ~${bayAgoMin(dataset, bay)} min ago — may depart soon</div>
        ` : ''}

        ${alert && (alert.kind === 'warn' || alert.kind === 'jam') ? `
          <div class="mc-advisory ${(alert.kind === 'jam' || (td && td.level === 'jam')) ? 'jam' : 'warn'}" role="status">
            <span class="mc-adv-ico" aria-hidden="true">!</span>
            <span><strong>${esc(alert.title)}</strong>${tip ? ' — ' + esc(tip) : ''}</span>
          </div>
        ` : ''}

        ${rawArrival ? `
          <div class="raw-drawer">
            <div class="mc-raw-hdr">GPS stop data · ${esc(rawArrival.etaLabel)} (${rawArrival.role === 'direct' ? 'On the way' : (rawArrival.role === 'loop' ? 'Full loop' : 'Turnaround')})</div>
            ${esc(rawArrival.bus.raw)}
          </div>
        ` : ''}

        <div class="mc-foot">
          <span class="mc-later">
            <span class="mc-later-lbl">Behind</span>
            ${restHtml}
          </span>
          ${td ? `<span class="mc-td ${td.level === 'jam' ? 'jam' : (td.level === 'warn' ? 'warn' : 'ok')}">TD · ${esc(td.text)}</span>` : ''}
        </div>
      </section>
    `;
  }

  function render(state) {
    const ds = state.dataset;
    if (!ds) return '';
    const isDemo = !!state.isDemo || /^demo\b/i.test(ds.polledAt || '');
    const isStale = !isDemo && !!(state.stale || ds.isStale);

    return `
      <div class="mc-wrap">
        <div class="mc-container">
          <div class="mc-header">
            <h1 class="mc-title">${STOP_NAME} · Quick Check</h1>
            <span class="mc-time ${isStale ? 'stale' : ''}">${esc(formatTimePill(ds, isDemo, isStale))}</span>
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
            <span>Real GPS buses only</span>
            <span class="mc-foot-sep">&nbsp;·&nbsp;</span>
            <button type="button" class="optin-btn mc-raw-toggle" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
          </div>
        </div>
      </div>
    `;
  }

  return { render };
})();
