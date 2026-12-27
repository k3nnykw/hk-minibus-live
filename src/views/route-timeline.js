/* View 3: Full Route — Visual Bus Timeline (Interactive Any-Stop Perspective) */
window.MBViewRouteTimeline = (() => {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  // Greedy priority label placer guaranteeing zero x-collisions for ANY stop count/selection
  function pickVisibleLabels(stops, sel, route, dir, padX, step) {
    const n = stops.length;
    const minGap = 78;
    const placed = [];
    const visible = new Set();

    function tryPlace(idx) {
      if (idx < 0 || idx >= n || visible.has(idx)) return;
      const x = padX + idx * step;
      if (placed.every(px => Math.abs(x - px) >= minGap)) {
        visible.add(idx);
        placed.push(x);
      }
    }

    // Priority 1: Selected boarding stop
    if (sel && sel.route === route && sel.dir === dir) tryPlace(sel.idx);
    // Priority 2: Terminus endpoints
    tryPlace(0);
    tryPlace(n - 1);
    // Priority 3: Home stop (Bel-Air Ph2)
    stops.forEach((s, i) => { if (s.home) tryPlace(i); });
    // Priority 4: Evenly spaced milestones
    const stride = n <= 9 ? 2 : 3;
    for (let i = stride; i < n - 1; i += stride) tryPlace(i);
    // Fill any wide gaps
    for (let i = 1; i < n - 1; i++) tryPlace(i);

    return visible;
  }

  function renderLaneSvg(dataset, state, route, dir, activeBusId, selectableIds, boardingStop) {
    const key = `${route}_${dir === 'out' ? '1' : '2'}`;
    const stops = window.MBData.STOPS[key];
    const buses = dataset.buses.filter(b => b.route === route && b.dir === dir);
    const hasBoarding = !!boardingStop && boardingStop.route === route;
    // Direct-vs-turnaround polarity matches active boarding direction (identical to route-map!)
    const isTurnLane = hasBoarding ? (dir !== boardingStop.dir) : (dir === 'in');
    const baseCol = route === '69X' ? '#059669' : '#0284c7';
    const laneCol = isTurnLane ? '#d97706' : baseCol;
    const W = 860, padX = 52, yLine = 52;
    const n = stops.length;
    const step = (W - padX * 2) / (n - 1);

    let svg = '';

    // Base route line
    svg += `<line x1="${padX}" y1="${yLine}" x2="${W - padX}" y2="${yLine}" stroke="${laneCol}" stroke-width="${isTurnLane ? 3.5 : 5}" ${isTurnLane ? 'stroke-dasharray="7 5"' : ''} stroke-linecap="round" opacity="${isTurnLane ? 0.55 : 0.86}"/>`;

    // Slow traffic segment highlight
    for (const sz of (dataset.slowZones || [])) {
      if (sz.route === route && sz.dir === dir) {
        const x1 = padX + sz.segStart * step;
        const x2 = padX + sz.segEnd * step;
        const midX = (x1 + x2) / 2;
        svg += `<line x1="${x1}" y1="${yLine}" x2="${x2}" y2="${yLine}" stroke="#f97316" stroke-width="10" stroke-linecap="round" opacity="0.25"/>`;
        svg += `<line x1="${x1}" y1="${yLine}" x2="${x2}" y2="${yLine}" stroke="#ea580c" stroke-width="4.2" stroke-linecap="round"/>`;
        svg += `<rect x="${midX - 38}" y="${yLine + 35}" width="76" height="17" rx="8.5" fill="#fff7ed" stroke="#fed7aa" stroke-width="1"/>`;
        svg += `<text x="${midX}" y="${yLine + 46.5}" text-anchor="middle" fill="#c2410c" font-size="9.2" font-weight="700">Slow traffic</text>`;
      }
    }

    // Stops with collision-free labels
    const visibleLabels = pickVisibleLabels(stops, boardingStop, route, dir, padX, step);
    for (let i = 0; i < n; i++) {
      const s = stops[i];
      const x = padX + i * step;
      const isSelected = hasBoarding && boardingStop.dir === dir && boardingStop.idx === i;
      const anchor = i === 0 ? 'start' : (i === n - 1 ? 'end' : 'middle');
      const labelX = i === 0 ? Math.max(8, x - 6) : (i === n - 1 ? Math.min(W - 8, x + 6) : x);

      svg += `
        <g class="rt-stop-hit" data-act="selectStop" data-route="${esc(route)}" data-dir="${esc(dir)}" data-idx="${i}">
          <title>${esc(s.name)} — Click to check arrivals from here</title>
          <circle cx="${x}" cy="${yLine}" r="13" fill="transparent"/>
          ${isSelected ? `<circle cx="${x}" cy="${yLine}" r="11" fill="rgba(109,40,217,0.16)"/>` : ''}
          <circle class="stop-ring" cx="${x}" cy="${yLine}" r="${isSelected ? 6.5 : (s.home ? 4.8 : 3.8)}"
            fill="${isSelected ? '#6d28d9' : '#ffffff'}"
            stroke="${isSelected ? '#ffffff' : laneCol}"
            stroke-width="${isSelected ? 2.5 : 2}"/>
          ${visibleLabels.has(i) ? `
            <text x="${labelX}" y="${yLine + 24}" text-anchor="${anchor}"
              fill="${isSelected ? '#5b21b6' : '#475569'}"
              font-size="${isSelected ? 10.5 : 9.8}" font-weight="${isSelected ? 800 : 600}">
              ${isSelected ? '★ ' + esc(s.short) : esc(s.short)}
            </text>
          ` : ''}
        </g>
      `;
    }

    // Cluster ONLY genuinely close/bunched dots (< 30px), and run a 1D left-to-right pill de-overlap pass!
    const sortedBuses = [...buses].sort((a, b) => a.pos - b.pos);
    const clusters = [];
    for (const b of sortedBuses) {
      const bx = padX + Math.max(0, Math.min(n - 1, b.pos)) * step;
      const last = clusters[clusters.length - 1];
      const shouldCluster = last && (Math.abs(bx - last.avgX) < 30 || (b.bunched && last.items.some(it => it.b.bunched) && Math.abs(bx - last.avgX) < 52));
      if (shouldCluster) {
        last.items.push({ b, bx });
        last.avgX = last.items.reduce((acc, it) => acc + it.bx, 0) / last.items.length;
      } else {
        clusters.push({ avgX: bx, items: [{ b, bx }] });
      }
    }

    // Build top pills first and run 1D left-to-right de-overlap with >= 6px gap
    const pillSpecs = clusters.map(cl => {
      if (cl.items.length > 1) {
        const isBunchedCl = cl.items.some(it => it.b.bunched);
        const tag = isBunchedCl ? `${cl.items.length} bunched` : `${cl.items.length} buses`;
        const w = Math.max(68, Math.ceil(tag.length * 6.4 + 16));
        return { cl, tag, w, cx: cl.avgX, isMulti: true, isBunchedCl };
      }
      const b = cl.items[0].b;
      let tag = '';
      if (hasBoarding) {
        const ev = window.MBData.evaluateBusForStop(b, boardingStop.route, boardingStop.dir, boardingStop.idx);
        if (ev) tag = ev.etaLabel;
        else if (b.dir === boardingStop.dir && b.pos > boardingStop.idx) tag = b.bunched ? 'Bunched' : 'Passed';
        else tag = isTurnLane ? 'Returning' : 'En route';
      } else {
        tag = b.bunched ? 'Bunched' : (isTurnLane ? 'Returning' : 'En route');
      }
      const w = Math.max(62, Math.ceil(tag.length * 6.4 + 16));
      return { cl, tag, w, cx: cl.items[0].bx, isMulti: false, isBunchedCl: false };
    });

    // 1D pill de-overlap (left-to-right push + right-edge clamp)
    let prevRight = 6;
    for (const ps of pillSpecs) {
      let left = Math.max(8, Math.min(W - ps.w - 8, ps.cx - ps.w / 2));
      if (left < prevRight + 6) left = prevRight + 6;
      ps.left = left;
      prevRight = left + ps.w;
    }
    if (pillSpecs.length) {
      const last = pillSpecs[pillSpecs.length - 1];
      const overflow = (last.left + last.w) - (W - 8);
      if (overflow > 0) {
        last.left -= overflow;
        for (let i = pillSpecs.length - 2; i >= 0; i--) {
          const maxLeft = pillSpecs[i + 1].left - 6 - pillSpecs[i].w;
          if (pillSpecs[i].left > maxLeft) pillSpecs[i].left = Math.max(8, maxLeft);
        }
      }
    }

    for (const ps of pillSpecs) {
      const cl = ps.cl;
      if (ps.isMulti) {
        const bg = ps.isBunchedCl ? '#fff7ed' : '#f8fafc';
        const bd = ps.isBunchedCl ? '#fb923c' : '#94a3b8';
        const tx = ps.isBunchedCl ? '#c2410c' : '#334155';
        svg += `
          <rect x="${ps.left}" y="${yLine - 34}" width="${ps.w}" height="18" rx="9" fill="${bg}" stroke="${bd}" stroke-width="1.2"/>
          <text x="${ps.left + ps.w / 2}" y="${yLine - 22}" text-anchor="middle" fill="${tx}" font-size="9.5" font-weight="800">${esc(ps.tag)}</text>
        `;
      }

      cl.items.forEach(({ b, bx }, k) => {
        const isSel = b.id === activeBusId;
        const canSelect = selectableIds.has(b.id);
        const fill = (b.bunched || b.slow) ? '#ea580c' : (isTurnLane ? '#d97706' : baseCol);
        const drawX = cl.items.length > 1 ? bx + (k - (cl.items.length - 1) / 2) * 11 : bx;

        svg += `
          <g ${canSelect ? `class="rt-bus-hit" data-act="selectBus" data-id="${esc(b.id)}"` : ''}>
            <title>${esc(b.route)} · ${esc(b.where)}</title>
            ${!ps.isMulti ? `
              <rect x="${ps.left}" y="${yLine - 34}" width="${ps.w}" height="18" rx="9" fill="#ffffff" stroke="${fill}" stroke-width="1.2"/>
              <text x="${ps.left + ps.w / 2}" y="${yLine - 22}" text-anchor="middle" fill="${fill}" font-size="9.5" font-weight="800">${esc(ps.tag)}</text>
            ` : ''}
            <g transform="translate(${drawX},${yLine})">
              ${isSel ? `<circle r="13.5" fill="rgba(109,40,217,0.16)" stroke="#6d28d9" stroke-width="2"/>` : ''}
              <circle r="8.5" fill="${fill}" stroke="#ffffff" stroke-width="2.2"/>
              <path d="M-2.2,-2.8 L3.2,0 L-2.2,2.8 Z" fill="#ffffff"/>
            </g>
          </g>
        `;
      });
    }

    return `<svg class="rt-svg" viewBox="0 0 ${W} 108">${svg}</svg>`;
  }

  function renderRouteCard(dataset, state, route, title, activeBusId, selectableIds, boardingStop) {
    const outStops = window.MBData.STOPS[`${route}_1`];
    const inStops  = window.MBData.STOPS[`${route}_2`];
    const outCount = dataset.buses.filter(b => b.route === route && b.dir === 'out').length;
    const inCount  = dataset.buses.filter(b => b.route === route && b.dir === 'in').length;
    const pillCls  = route === '69X' ? 'r69x' : 'r58';
    const activeCls = route === '69X' ? 'out-69x' : 'out-58';
    const hasBoarding = !!boardingStop && boardingStop.route === route;
    const outIsTurn = hasBoarding && boardingStop.dir === 'in';
    const inIsTurn = hasBoarding ? boardingStop.dir === 'out' : true;

    return `
      <section class="rt-track-card">
        <div class="rt-card-head">
          <div class="rt-card-head-left">
            <span class="route-pill ${pillCls}">${esc(route)}</span>
            <span class="rt-card-route-name">${esc(title)}</span>
          </div>
          <span class="rt-card-hint">Tap any stop circle to check arrivals from there</span>
        </div>

        <div class="rt-lane-block">
          <div class="rt-lane-hdr ${outIsTurn ? 'ret' : activeCls}">
            <span>OUTBOUND · ${esc(outStops[0].short)} → ${esc(outStops[outStops.length - 1].short)}${outIsTurn ? ' (turns around)' : ''}</span>
            <span class="rt-lane-count">${outCount} live GPS</span>
          </div>
          <div class="rt-svg-wrap">
            <div class="rt-svg-scroll">${renderLaneSvg(dataset, state, route, 'out', activeBusId, selectableIds, boardingStop)}</div>
          </div>
        </div>

        <div class="rt-lane-divider"></div>

        <div class="rt-lane-block">
          <div class="rt-lane-hdr ${inIsTurn ? 'ret' : activeCls}">
            <span>RETURN · ${esc(inStops[0].short)} → ${esc(inStops[inStops.length - 1].short)}${inIsTurn ? ' (turns around)' : ''}</span>
            <span class="rt-lane-count">${inCount} live GPS</span>
          </div>
          <div class="rt-svg-wrap">
            <div class="rt-svg-scroll">${renderLaneSvg(dataset, state, route, 'in', activeBusId, selectableIds, boardingStop)}</div>
          </div>
          <div class="rt-swipe-hint">Swipe track horizontally →</div>
        </div>
      </section>
    `;
  }

  function renderStopOptions(sel) {
    const groups = [
      { label: '58 · Outbound (Aberdeen → Kennedy Town)', prefix: '58 Out', route: '58', dir: 'out', key: '58_1' },
      { label: '58 · Return (Kennedy Town → Aberdeen)', prefix: '58 Ret', route: '58', dir: 'in', key: '58_2' },
      { label: '69X · Outbound (Cyberport → Causeway Bay)', prefix: '69X Out', route: '69X', dir: 'out', key: '69X_1' },
      { label: '69X · Return (Causeway Bay → Cyberport)', prefix: '69X Ret', route: '69X', dir: 'in', key: '69X_2' }
    ];
    return groups.map(g => {
      const list = window.MBData.STOPS[g.key];
      // Exclude alight-only final terminus from boarding dropdown
      return `
        <optgroup label="${esc(g.label)}">
          ${list.slice(0, -1).map((s, idx) => {
            const val = `${g.route}|${g.dir}|${idx}`;
            const isSel = sel.route === g.route && sel.dir === g.dir && sel.idx === idx;
            return `<option value="${esc(val)}" ${isSel ? 'selected' : ''}>${esc(g.prefix)} · ${esc(s.name)}${s.home ? ' ★' : ''}</option>`;
          }).join('')}
        </optgroup>
      `;
    }).join('');
  }

  function renderLoading() {
    return `
      <div class="rt-wrap">
        <div class="rt-container">
          <div class="rt-header">
            <div>
              <h1 class="rt-title">Full Route · Visual Bus Timeline</h1>
              <p class="rt-sub">Spot bus bunching, empty gaps, and slow traffic across the whole route — tap any stop to check arrivals from there.</p>
            </div>
          </div>
          <div class="rt-track-card rt-state-card">
            <div class="rt-state-title">Waiting for live GPS data…</div>
            <div class="rt-state-sub">No dataset is loaded yet. Tap <strong>Refresh Live</strong> in the top bar to pull Hong Kong eGMB live positions.</div>
          </div>
        </div>
      </div>
    `;
  }

  function render(state) {
    if (!state || !state.dataset) return renderLoading();
    const ds = state.dataset;
    const sel = state.selectedStop;
    const companion = state.routeFilter === 'all' ? window.MBData.findCompanionStop(sel.route, sel.dir, sel.idx) : null;
    const activeStops = companion ? [sel, companion] : [sel];

    const sections = activeStops.map(stop => {
      const key = `${stop.route}_${stop.dir === 'out' ? '1' : '2'}`;
      const list = window.MBData.STOPS[key];
      return {
        stop,
        stopObj: list[stop.idx] || list[0],
        destName: list[list.length - 1].short,
        arrivals: window.MBData.getStopArrivals(ds, stop.route, stop.dir, stop.idx),
        alert: window.MBData.getRouteAlert(ds, stop.route, stop.dir, stop.idx)
      };
    });

    const primary = sections[0];
    const stopObj = primary.stopObj;
    const destName = primary.destName;
    const arrivals = primary.arrivals;
    const alert = primary.alert;
    const companionSection = sections[1] || null;
    const companionDestName = companionSection ? companionSection.destName : '';
    const allArrivals = sections.flatMap(s => s.arrivals);
    const show69 = state.routeFilter === 'all' || state.routeFilter === '69X';
    const show58 = state.routeFilter === 'all' || state.routeFilter === '58';

    // Scope active bus & clickable track markers to every active boarding stop's arrivals
    const selectableIds = new Set(allArrivals.map(a => a.bus.id));
    const activeArr = allArrivals.find(a => a.bus.id === state.selectedBusId) || allArrivals[0] || null;
    const activeBusId = activeArr ? activeArr.bus.id : null;
    const firstArr = allArrivals[0] || null;

    const boarding58 = activeStops.find(s => s.route === '58') || null;
    const boarding69 = activeStops.find(s => s.route === '69X') || null;
    const canFlip = window.MBApp.canFlipDirection(sel);
    const summaryRouteText = companionSection
      ? `${esc(sel.route)} → ${esc(destName)} · ${esc(companion.route)} → ${esc(companionDestName)}`
      : `${esc(sel.route)} → ${esc(destName)}`;
    const summaryNextHtml = companionSection
      ? `Next: ${sections.map(sec => `${esc(sec.stop.route)} <strong>${sec.arrivals[0] ? esc(sec.arrivals[0].etaLabel) : 'No live GPS'}</strong>`).join(' · ')}`
      : `Next bus: <strong>${firstArr ? esc(firstArr.etaLabel) : 'No live GPS'}</strong>${firstArr ? ' · ' + esc(firstArr.confLabel) : ''}`;

    const renderArrRows = (list) => list.length ? list.map(a => `
      <div class="rt-arr-row ${a.bus.id === activeBusId ? 'selected' : ''}" role="button" tabindex="0" data-act="selectBus" data-id="${esc(a.bus.id)}">
        <div class="rt-arr-main">
          <div class="rt-arr-eta ${esc(a.conf)}">${esc(a.etaLabel)}</div>
          <div class="rt-arr-where">${esc(a.where)}</div>
          <div class="rt-arr-sub">${a.role === 'direct' ? 'On your side' : 'Turning around first'}</div>
        </div>
        ${window.MBApp.confBadgeHtml(a.conf, a.confLabel)}
      </div>
    `).join('') : `<div class="rt-empty-arr">No incoming GPS buses currently tracked for this stop.</div>`;

    const sideScheduleHtml = companionSection
      ? sections.map(sec => `
          <section class="rt-route-sec">
            <div class="rt-route-sec-head">
              <span class="route-pill ${sec.stop.route === '69X' ? 'r69x' : 'r58'}">${esc(sec.stop.route)}</span>
              <span>To ${esc(sec.destName)}</span>
            </div>
            ${window.MBApp.alertBoxHtml(sec.alert)}
            <div class="rt-arr-list">${renderArrRows(sec.arrivals)}</div>
          </section>
        `).join('')
      : `
          ${window.MBApp.alertBoxHtml(alert)}
          <div class="rt-arr-list">${renderArrRows(arrivals)}</div>
          ${state.routeFilter === 'all' ? `<div class="rt-only-note">Only ${esc(sel.route)} stops here — pick a shared Cyberport, Bel-Air, Tin Wan, or Aberdeen stop to see both routes.</div>` : ''}
        `;

    return `
      <div class="rt-wrap">
        <div class="rt-container">
          <div class="rt-header">
            <div>
              <h1 class="rt-title">Full Route · Visual Bus Timeline</h1>
              <p class="rt-sub">Spot bus bunching, empty gaps, and slow traffic across the whole route — tap any stop to check arrivals from there.</p>
            </div>
            <div class="rt-controls">
              <div class="rt-filter-pills">
                <button type="button" class="${state.routeFilter==='all'?'active':''}" data-act="routeFilter" data-val="all">Both</button>
                <button type="button" class="${state.routeFilter==='69X'?'a69':''}" data-act="routeFilter" data-val="69X">69X</button>
                <button type="button" class="${state.routeFilter==='58'?'a58':''}" data-act="routeFilter" data-val="58">58</button>
              </div>
              <select class="rt-stop-select" data-change="stopPicker" aria-label="Choose boarding stop">
                ${renderStopOptions(sel)}
              </select>
            </div>
          </div>

          <div class="rt-mob-summary">
            <div class="rt-mob-sum-left">
              <div class="rt-mob-sum-stop">★ ${esc(stopObj.name)} (${summaryRouteText})</div>
              <div class="rt-mob-sum-next">${summaryNextHtml}</div>
            </div>
            ${canFlip ? `<button type="button" class="rt-flip-btn" data-act="flipDir">⇄ Flip dir</button>` : ''}
          </div>

          <div class="rt-main-grid">
            <div class="rt-tracks-col">
              ${show58 ? renderRouteCard(ds, state, '58', 'Aberdeen ↔ Kennedy Town', activeBusId, selectableIds, boarding58) : ''}
              ${show69 ? renderRouteCard(ds, state, '69X', 'Cyberport ↔ Causeway Bay', activeBusId, selectableIds, boarding69) : ''}

              <div class="rt-legend-bar">
                <span class="rt-leg-item"><span class="rt-leg-dot" style="background:#059669"></span>69X Direct</span>
                <span class="rt-leg-item"><span class="rt-leg-dot" style="background:#0284c7"></span>58 Direct</span>
                <span class="rt-leg-item"><span class="rt-leg-dot" style="background:#d97706"></span>Turning around ↺</span>
                <span class="rt-leg-item"><span class="rt-leg-dot" style="background:#ea580c"></span>Bunched / Slow</span>
                <span class="rt-leg-item"><span class="rt-leg-dot" style="background:#6d28d9"></span>Selected Stop</span>
              </div>
            </div>

            <aside class="rt-side-card">
              <div class="rt-stop-banner">
                <div>
                  <div class="rt-stop-kicker">Boarding From</div>
                  <div class="rt-stop-title">${esc(stopObj.name)}</div>
                  <div class="rt-stop-dir">${companionSection
                    ? `${esc(sel.route)} → ${esc(destName)} · ${esc(companion.route)} → ${esc(companionDestName)}`
                    : `Route <strong>${esc(sel.route)}</strong> · Heading to ${esc(destName)}`}</div>
                </div>
                ${canFlip ? `<button type="button" class="rt-flip-btn" data-act="flipDir" title="Switch to opposite direction">⇄ Flip dir</button>` : ''}
              </div>

              ${sideScheduleHtml}

              ${activeArr ? `
                <div class="rt-raw-wrap">
                  <button type="button" class="optin-btn" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
                  ${state.showRaw ? `
                    <div class="raw-drawer">
                      <div class="rt-raw-hdr">${esc(activeArr.bus.route)} · ${esc(activeArr.etaLabel)} (${esc(activeArr.where)})</div>
                      ${esc(activeArr.bus.raw)}
                    </div>
                  ` : ''}
                </div>
              ` : ''}
            </aside>
          </div>
        </div>
      </div>
    `;
  }

  return { render };
})();
