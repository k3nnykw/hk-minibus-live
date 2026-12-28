/* View 3: Full Route — Vertical Loop Bus Timeline (all 47 stops labeled, zero horizontal scroll) */
window.MBViewRouteTimeline = (() => {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function clamp(v, lo, hi) {
    return Math.min(hi, Math.max(lo, v));
  }

  function shortEta(label) {
    const s = String(label || '');
    if (!s) return '—';
    if (/arriving/i.test(s)) return 'Now';
    return s.replace(/\s*min\b/i, 'm').replace(/\s+/g, ' ').trim();
  }

  function laneKey(route, dir) {
    return `${route}_${dir === 'out' ? '1' : '2'}`;
  }

  function segDrive(key, fromIdx, toIdx) {
    const seg = window.MBData.SEG_MIN && window.MBData.SEG_MIN[key];
    const a = Math.min(fromIdx, toIdx), b = Math.max(fromIdx, toIdx);
    if (!Array.isArray(seg)) return Math.max(0, b - a) * 2;
    let sum = 0;
    for (let s = a; s < b; s++) sum += (seg[s] != null ? seg[s] : 2);
    return sum;
  }

  // Shared visual styling for bus pills (prefers MBApp.busVisual when present)
  function busVisual(route, b) {
    if (window.MBApp && typeof window.MBApp.busVisual === 'function') {
      try {
        const v = window.MBApp.busVisual(route, b);
        if (v && v.cls) return v;
      } catch (_) { /* fall through */ }
    }
    const routeCol = route === '69X' ? '#047857' : '#0369a1';
    if (b.role === 'direct') {
      return {
        cls: b.delayLevel === 'warn' ? 'direct warn-ring' : 'direct',
        dotColor: routeCol,
        bgStyle: ` style="background:${routeCol}"`
      };
    }
    if (b.delayLevel === 'jam') return { cls: 'jam', dotColor: '#dc2626', bgStyle: '' };
    if (b.role === 'turnaround') return { cls: 'turn', dotColor: '#d97706', bgStyle: '' };
    return { cls: 'loop', dotColor: '#64748b', bgStyle: '' };
  }

  function getBayMemory(ds, route, forDir) {
    return window.MBData && typeof window.MBData.getTerminusBay === 'function'
      ? window.MBData.getTerminusBay(ds, route, forDir, ds && ds.polledMs)
      : null;
  }

  function bayText(mem) {
    return mem && mem.agoMin != null
      ? ` · Observed at bay (~${mem.agoMin}m ago)`
      : ' · Observed at bay';
  }

  function zoneLevel(z) {
    if (z.level === 'jam' || z.level === 'warn') return z.level;
    const spd = Number(z.speedKmh);
    if (Number.isFinite(spd) && spd > 0 && spd < 20) return 'jam';
    return 'warn';
  }

  function zoneLabel(z) {
    const spd = z.speedKmh != null && Number.isFinite(Number(z.speedKmh)) ? Number(z.speedKmh) : null;
    const extra = z.extraMin != null && Number.isFinite(Number(z.extraMin))
      ? Number(z.extraMin)
      : (z.delayMin != null && Number.isFinite(Number(z.delayMin)) ? Number(z.delayMin) : null);
    if (spd != null) return `${spd} km/h${extra != null ? ` (+${extra}m)` : ''}`;
    if (extra != null) return `Slow (+${extra}m)`;
    if (z.label && String(z.label).length <= 18) return String(z.label);
    return 'Slow traffic';
  }

  function collectZones(ds) {
    const list = Array.isArray(ds.slowZones) && ds.slowZones.length
      ? ds.slowZones
      : (ds.tdTraffic && Array.isArray(ds.tdTraffic.tdSlowZones) ? ds.tdTraffic.tdSlowZones : []);
    return list.filter(z => z && z.route && z.dir && Number.isFinite(Number(z.segStart)) && Number.isFinite(Number(z.segEnd)));
  }

  // Build one bus's timeline item (role + ETA to boarding stop) with pure-GPS fallback
  function buildLaneItem(bus, route, boardingStop, ds, arrMap) {
    const arr = arrMap.get(bus.id);
    if (arr) {
      const role = arr.role || (bus.dir === 'out' ? 'direct' : 'turnaround');
      return {
        bus, role,
        etaLabel: arr.etaLabel || '—',
        shortEta: shortEta(arr.etaLabel),
        delayLevel: arr.delayLevel || null,
        delayTag: arr.delayTag || null,
        where: arr.where || bus.where || ''
      };
    }
    const key = laneKey(route, bus.dir);
    const stops = window.MBData.STOPS[key] || [];
    const n = stops.length;
    const pos = clamp(Number(bus.pos) || 0, 0, Math.max(0, n - 1));
    let role, etaLabel;
    if (!boardingStop || boardingStop.route !== route) {
      role = bus.dir === 'out' ? 'direct' : 'turnaround';
      const m = Math.max(1, Math.round(segDrive(key, Math.floor(pos), n - 1)));
      etaLabel = role === 'direct' ? `${m} min` : `~${m + 2}–${m + 6} min`;
    } else {
      const targetKey = laneKey(route, boardingStop.dir);
      if (bus.dir !== boardingStop.dir) {
        role = 'turnaround';
        const toTerm = segDrive(key, Math.floor(pos), n - 1);
        const fromTerm = segDrive(targetKey, 0, boardingStop.idx);
        const lo = Math.max(2, Math.round(toTerm + 1 + fromTerm));
        const hi = Math.max(lo + 2, Math.round(toTerm + 4 + fromTerm));
        etaLabel = `~${lo}–${hi} min`;
      } else if (bus.pos > boardingStop.idx) {
        role = 'loop';
        const oppDir = boardingStop.dir === 'out' ? 'in' : 'out';
        const oppKey = laneKey(route, oppDir);
        const oppStops = window.MBData.STOPS[oppKey] || [];
        const remOut = segDrive(key, Math.floor(pos), n - 1);
        const fullOpp = segDrive(oppKey, 0, oppStops.length - 1);
        const toStop = segDrive(targetKey, 0, boardingStop.idx);
        const lo = Math.max(4, Math.round(remOut + 2 + fullOpp + toStop));
        const hi = Math.max(lo + 4, Math.round(remOut + 5 + fullOpp + toStop + 2));
        etaLabel = `~${lo}–${hi} min`;
      } else {
        role = 'direct';
        const m = Math.max(0, Math.round(segDrive(key, Math.floor(pos), boardingStop.idx)));
        etaLabel = m <= 0 ? 'Arriving' : `${m} min`;
      }
    }
    return {
      bus, role, etaLabel, shortEta: shortEta(etaLabel),
      delayLevel: null, delayTag: null, where: bus.where || ''
    };
  }

  function buildCardData(ds, route, boardingStop) {
    const outStops = window.MBData.STOPS[`${route}_1`] || [];
    const topTerm = outStops.length ? outStops[0].short : '';
    const botTerm = outStops.length ? outStops[outStops.length - 1].short : '';
    const allBuses = Array.isArray(ds.buses) ? ds.buses : [];
    const routeBuses = allBuses.filter(b => b && b.route === route);
    const arrMap = new Map();
    if (boardingStop && boardingStop.route === route && typeof window.MBData.getStopArrivals === 'function') {
      const arrs = window.MBData.getStopArrivals(ds, route, boardingStop.dir, boardingStop.idx, ds.tdTraffic);
      for (const a of arrs) if (a && a.bus) arrMap.set(a.bus.id, a);
    }
    const items = routeBuses.map(b => buildLaneItem(b, route, boardingStop, ds, arrMap));
    const fleet = items.length;
    const counts = { direct: 0, turnaround: 0, loop: 0 };
    items.forEach(it => { if (counts[it.role] != null) counts[it.role]++; });
    let statusText = `${fleet} GPS active`;
    if (boardingStop && boardingStop.route === route) {
      const parts = [];
      if (counts.direct) parts.push(`${counts.direct} on your side`);
      if (counts.turnaround) parts.push(`${counts.turnaround} returning`);
      if (counts.loop) parts.push(`${counts.loop} on loop`);
      statusText = parts.length ? parts.join(' · ') : 'No live GPS';
    } else if (!fleet) {
      statusText = 'No live GPS';
    }
    const corridor = (ds.tdTraffic && ds.tdTraffic.routeCorridors && ds.tdTraffic.routeCorridors[route]) || null;
    const zones = collectZones(ds).filter(z => z.route === route);
    const hasJam = (corridor && corridor.level === 'jam') || zones.some(z => zoneLevel(z) === 'jam');
    const hasWarn = (corridor && (corridor.level === 'warn' || corridor.level === 'jam')) || zones.length > 0;
    const statusKind = hasJam ? 'jam' : (hasWarn ? 'warn' : '');
    const tdTone = corridor && corridor.level === 'jam' ? 'jam' : (corridor && corridor.level === 'warn' ? 'warn' : 'ok');
    return {
      route, topTerm, botTerm, fleet, items, counts, statusText, statusKind, corridor, tdTone, zones,
      memTop: getBayMemory(ds, route, 'out'),
      memBot: getBayMemory(ds, route, 'in')
    };
  }

  function pctOf(pos, n, invert) {
    const frac = clamp(pos / Math.max(1, n - 1), 0, 1);
    const p = invert ? (1 - frac) : frac;
    return 3 + p * 94;
  }

  function displayPos(pos, n) {
    const seg = clamp(Math.floor(pos), 0, Math.max(0, n - 2));
    const padFrac = n >= 10 ? 0.45 : 0.30;
    const frac = clamp(pos - seg, padFrac, 1 - padFrac);
    return seg + frac;
  }

  function renderVerticalLane(ds, state, route, dir, card, boardingStop, activeBusId, invert, stackedMobile) {
    const key = laneKey(route, dir);
    const stops = window.MBData.STOPS[key] || [];
    const n = stops.length;
    const isReturn = dir === 'in';
    const col = route === '69X' ? '#047857' : '#0369a1';
    const laneItems = card.items.filter(it => it.bus.dir === dir);
    const arrow = invert ? '↑' : '↓';
    const pillLabel = (it) => it.role === 'loop' ? `${it.shortEta} ↻` : `${it.shortEta} ${arrow}`;

    // Bus dots NEVER touch stop circles or the selected-stop ring; separate bunched pills vertically
    const placed = laneItems.map(it => {
      const p = pctOf(displayPos(Number(it.bus.pos) || 0, n), n, invert);
      return { it, lbl: pillLabel(it), p, pillP: p };
    });
    placed.forEach(x => { x.widthPx = Math.ceil(x.lbl.length * 7.2 + 24); });
    const byY = [...placed].sort((a, b) => a.p - b.p);
    const minPillGap = stackedMobile ? 6.0 : 6.2;
    for (let i = 1; i < byY.length; i++) {
      if (byY[i].pillP - byY[i - 1].pillP < minPillGap) {
        byY[i].pillP = byY[i - 1].pillP + minPillGap;
      }
    }
    if (byY.length && byY[byY.length - 1].pillP > 97) {
      byY[byY.length - 1].pillP = 97;
      for (let i = byY.length - 2; i >= 0; i--) {
        if (byY[i + 1].pillP - byY[i].pillP < minPillGap) {
          byY[i].pillP = Math.max(3, byY[i + 1].pillP - minPillGap);
        }
      }
    }

    let zonesHtml = '';
    for (const z of card.zones) {
      if (z.dir !== dir) continue;
      const s0 = clamp(Number(z.segStart) || 0, 0, n - 1);
      const s1 = clamp(Number(z.segEnd) || 0, 0, n - 1);
      if (s1 <= s0) continue;
      const p0 = pctOf(s0, n, invert), p1 = pctOf(s1, n, invert);
      const lo = Math.min(p0, p1), hi = Math.max(p0, p1), h = hi - lo;
      const level = zoneLevel(z);
      zonesHtml += `<div class="vtrack-jam ${level === 'jam' ? '' : 'warn'}" style="top:${lo.toFixed(2)}%;height:${h.toFixed(2)}%"></div>`;
      const label = zoneLabel(z);
      const inCandidates = [lo + h * 0.14, lo + h * 0.86, lo + h * 0.5];
      let bestP = inCandidates[0], bestClear = -1;
      for (const c of inCandidates) {
        const minGap = placed.length ? Math.min(...placed.map(b => Math.abs(b.pillP - c))) : 99;
        if (minGap > bestClear) { bestClear = minGap; bestP = c; }
      }
      const minNeeded = stackedMobile ? 7.0 : 5.2;
      let posStyle = `top:${bestP.toFixed(2)}%`;
      if (bestClear < minNeeded) {
        const mid = (lo + hi) / 2;
        const nearby = placed.filter(b => Math.abs(b.pillP - mid) < minNeeded + 3);
        const rightPx = (nearby.length ? Math.max(...nearby.map(b => b.widthPx)) : 60) + 10;
        posStyle = `top:${mid.toFixed(2)}%;right:${rightPx}px`;
      }
      zonesHtml += `<span class="vtrack-jam-lbl ${level}" style="${posStyle}">${esc(label)}</span>`;
    }

    const stopsHtml = stops.map((s, i) => {
      const isSelected = !!boardingStop && boardingStop.route === route && boardingStop.dir === dir && boardingStop.idx === i;
      const isHome = !!s.home;
      const isTerm = i === 0 || i === n - 1;
      const cls = ['vstop', isTerm ? 'term' : '', isHome ? 'home' : '', isSelected ? 'selected' : ''].filter(Boolean).join(' ');
      return `
        <button type="button" class="${cls}" style="top:${pctOf(i, n, invert).toFixed(2)}%"
          data-act="selectStop" data-route="${esc(route)}" data-dir="${esc(dir)}" data-idx="${i}"
          title="${esc(s.name)} — Check arrivals from here">
          <span class="vstop-dot"></span>
          <span class="vstop-name">${esc(s.short)}</span>
          ${isSelected ? `<span class="vstop-you">You</span>` : ''}
        </button>`;
    }).join('');

    const busesHtml = placed.map(x => {
      const v = busVisual(route, x.it);
      const dotTop = x.p.toFixed(2) + '%';
      const pillTop = x.pillP.toFixed(2) + '%';
      const selCls = x.it.bus.id === activeBusId ? ' selected' : '';
      const bg = String((v && v.bgStyle) || '').trim();
      const bgStyleAttr = bg ? ' ' + bg : '';
      return `
        <span class="vbus-line" style="top:${pillTop}"></span>
        <span class="vbus-dot" style="top:${dotTop};background:${esc((v && v.dotColor) || '#64748b')}"></span>
        <div class="vbus" style="top:${pillTop}">
          <button type="button" class="vbus-pill ${esc((v && v.cls) || 'loop')}${selCls}"${bgStyleAttr} data-act="selectBus" data-id="${esc(x.it.bus.id)}" title="${esc(x.it.bus.route)} · ${esc(x.it.where || '')}">${esc(x.lbl)}</button>
        </div>`;
    }).join('');

    return `
      <div class="vtrack">
        <div class="vtrack-rail ${isReturn ? 'dashed' : ''}"${isReturn ? '' : ` style="background:${col}"`}></div>
        ${zonesHtml}
        ${stopsHtml}
        ${busesHtml}
      </div>`;
  }
  function renderRouteCard(card, ds, state, boardingStop, activeBusId, isMobile) {
    const route = card.route;
    const is58 = route === '58';
    const activeCls = is58 ? 'out-58' : 'out-69x';
    const title = is58 ? 'Aberdeen ↔ Kennedy Town' : 'Cyberport ↔ Causeway Bay';
    const pillCls = is58 ? 'r58' : 'r69x';
    const topText = `↻ Turns around at ${esc(card.topTerm)}${card.memTop ? bayText(card.memTop) : ''}`;
    const botText = `↻ Turns around at ${esc(card.botTerm)}${card.memBot ? bayText(card.memBot) : ''}`;

    const lanesHtml = isMobile ? `
      <div class="tl-turn-bar top ${card.memTop ? 'has-bay' : ''}">${topText}</div>
      <div class="tl-col">
        <div class="tl-col-hdr ${activeCls}"><span>↓ Outbound</span><span>${esc(card.topTerm)} → ${esc(card.botTerm)}</span></div>
        ${renderVerticalLane(ds, state, route, 'out', card, boardingStop, activeBusId, false, true)}
      </div>
      <div class="tl-turn-bar mid ${card.memBot ? 'has-bay' : ''}">${botText}</div>
      <div class="tl-col">
        <div class="tl-col-hdr ret"><span>↓ Return</span><span>${esc(card.botTerm)} → ${esc(card.topTerm)}</span></div>
        ${renderVerticalLane(ds, state, route, 'in', card, boardingStop, activeBusId, false, true)}
      </div>
      <div class="tl-turn-bar bot">↻ Returns to ${esc(card.topTerm)}</div>` : `
      <div class="tl-turn-bar top ${card.memTop ? 'has-bay' : ''}">${topText}</div>
      <div class="tl-cols">
        <div class="tl-col">
          <div class="tl-col-hdr ${activeCls}"><span>↓ Outbound</span><span>To ${esc(card.botTerm)}</span></div>
          ${renderVerticalLane(ds, state, route, 'out', card, boardingStop, activeBusId, false, false)}
        </div>
        <div class="tl-col">
          <div class="tl-col-hdr ret"><span>↑ Return</span><span>Back to ${esc(card.topTerm)}</span></div>
          ${renderVerticalLane(ds, state, route, 'in', card, boardingStop, activeBusId, true, false)}
        </div>
      </div>
      <div class="tl-turn-bar bot ${card.memBot ? 'has-bay' : ''}">${botText}</div>`;

    return `
      <section class="tl-card ${is58 ? 's58' : ''}">
        <div class="tl-head">
          <div class="tl-route-id">
            <span class="r-code ${pillCls}">${esc(route)}</span>
            <span class="tl-route-title">${esc(title)}</span>
          </div>
          <span class="tl-fleet${card.fleet ? '' : ' empty'}"><span class="tl-dot"></span>${card.fleet} GPS active</span>
        </div>
        <div class="tl-td-strip ${card.statusKind}">
          <span class="tl-status">${esc(card.statusText)}</span>
          ${card.corridor && card.corridor.text ? `<span class="td-speed ${card.tdTone}">TD · ${esc(card.corridor.text)}</span>` : ''}
        </div>
        ${lanesHtml}
      </section>`;
  }

  function renderStopOptions(sel) {
    const groups = [
      { label: '58 · Outbound (Aberdeen → Kennedy Town)', prefix: '58 Out', route: '58', dir: 'out', key: '58_1' },
      { label: '58 · Return (Kennedy Town → Aberdeen)', prefix: '58 Ret', route: '58', dir: 'in', key: '58_2' },
      { label: '69X · Outbound (Cyberport → Causeway Bay)', prefix: '69X Out', route: '69X', dir: 'out', key: '69X_1' },
      { label: '69X · Return (Causeway Bay → Cyberport)', prefix: '69X Ret', route: '69X', dir: 'in', key: '69X_2' }
    ];
    return groups.map(g => {
      const list = window.MBData.STOPS[g.key] || [];
      return `
        <optgroup label="${esc(g.label)}">
          ${list.slice(0, -1).map((s, idx) => {
            const val = `${g.route}|${g.dir}|${idx}`;
            const isSel = sel && sel.route === g.route && sel.dir === g.dir && sel.idx === idx;
            return `<option value="${esc(val)}" ${isSel ? 'selected' : ''}>${esc(g.prefix)} · ${esc(s.name)}${s.home ? ' ★' : ''}</option>`;
          }).join('')}
        </optgroup>`;
    }).join('');
  }

  function renderLoading() {
    return `
      <div class="rt-wrap">
        <div class="rt-container">
          <div class="rt-header">
            <div>
              <h1 class="rt-title">Full Route · Vertical Loop Bus Timeline</h1>
              <div class="rt-sub">All 47 stops across 69X &amp; 58 — every stop labeled, no horizontal scrolling.</div>
            </div>
          </div>
          <div class="tl-card rt-state-card">
            <div class="rt-state-title">Waiting for live GPS data…</div>
            <div class="rt-state-sub">No dataset is loaded yet. Tap <strong>Refresh Live</strong> in the top bar to pull Hong Kong eGMB live positions.</div>
          </div>
        </div>
      </div>`;
  }

  function roleCopy(role) {
    if (role === 'direct') return 'On your side of the road';
    if (role === 'loop') return 'Full loop ↻';
    return 'Returning to turn around first';
  }

  function render(state, mobile) {
    if (!state || !state.dataset) return renderLoading();
    const ds = state.dataset;
    const isMobile = typeof mobile === 'boolean' ? mobile : (window.innerWidth <= 768);
    const sel = state.selectedStop || { route: '58', dir: 'out', idx: 4 };
    const companion = state.routeFilter === 'all'
      ? window.MBData.findCompanionStop(sel.route, sel.dir, sel.idx)
      : null;
    const activeStops = companion ? [sel, companion] : [sel];

    const sections = activeStops.map(stop => {
      const list = window.MBData.STOPS[laneKey(stop.route, stop.dir)] || [];
      const stopObj = list[stop.idx] || list[0] || { name: '', short: '' };
      const arrivals = window.MBData.getStopArrivals(ds, stop.route, stop.dir, stop.idx, ds.tdTraffic);
      return { stop, stopObj, destName: list.length ? list[list.length - 1].short : '', arrivals };
    });

    const primary = sections[0];
    const stopObj = primary.stopObj;
    const destName = primary.destName;
    const companionSection = sections[1] || null;
    const companionDestName = companionSection ? companionSection.destName : '';
    const boarding58 = activeStops.find(s => s.route === '58') || null;
    const boarding69 = activeStops.find(s => s.route === '69X') || null;
    const canFlip = !!(window.MBApp && typeof window.MBApp.canFlipDirection === 'function' && window.MBApp.canFlipDirection(sel));

    const cards = {
      '69X': buildCardData(ds, '69X', boarding69),
      '58': buildCardData(ds, '58', boarding58)
    };
    const allItems = [...cards['69X'].items, ...cards['58'].items];
    const wantedId = state.selectedBusId || state.expandedBusId || null;
    const selectedItem = allItems.find(it => it.bus.id === wantedId) || allItems[0] || null;
    const activeBusId = selectedItem ? selectedItem.bus.id : null;

    const show69 = state.routeFilter === 'all' || state.routeFilter === '69X';
    const show58 = state.routeFilter === 'all' || state.routeFilter === '58';
    const singleCol = isMobile || state.routeFilter !== 'all';

    const summaryRouteText = companionSection
      ? `${esc(sel.route)} → ${esc(destName)} · ${esc(companion.route)} → ${esc(companionDestName)}`
      : `${esc(sel.route)} → ${esc(destName)}`;
    const nextParts = sections.map(sec => {
      const first = sec.arrivals[0];
      return `${esc(sec.stop.route)} <strong>${first ? esc(first.etaLabel) : 'No live GPS'}</strong>`;
    });
    const summaryNextHtml = companionSection
      ? `Next: ${nextParts.join(' · ')}`
      : `Next bus: <strong>${primary.arrivals[0] ? esc(primary.arrivals[0].etaLabel) : 'No live GPS'}</strong>`;

    return `
      <div class="rt-wrap">
        <div class="rt-container">
          <div class="rt-header">
            <div class="rt-head-left">
              <h1 class="rt-title">${esc(stopObj.name)}</h1>
              <div class="rt-sub"><span class="rt-fresh">${esc(ds.polledAt || '')}</span> · Tap any stop or bus pill to inspect · zero horizontal scroll</div>
            </div>
            <div class="rt-controls">
              <div class="rt-filter-pills">
                <button type="button" class="${state.routeFilter === 'all' ? 'active' : ''}" data-act="routeFilter" data-val="all">Both</button>
                <button type="button" class="${state.routeFilter === '69X' ? 'a69' : ''}" data-act="routeFilter" data-val="69X">69X</button>
                <button type="button" class="${state.routeFilter === '58' ? 'a58' : ''}" data-act="routeFilter" data-val="58">58</button>
              </div>
              <select class="rt-stop-select" data-change="stopPicker" aria-label="Choose boarding stop">
                ${renderStopOptions(sel)}
              </select>
              ${canFlip ? `<button type="button" class="rt-flip-btn" data-act="flipDir" title="Switch to opposite direction">⇄ Flip dir</button>` : ''}
            </div>
          </div>

          <div class="rt-board-strip">
            <div class="rt-board-left">
              <span class="rt-board-kicker">Boarding from</span>
              <span class="rt-board-stop">${esc(stopObj.name)}</span>
              <span class="rt-board-dir">${summaryRouteText}</span>
            </div>
            <div class="rt-board-next">${summaryNextHtml}</div>
          </div>

          <div class="tl-grid${singleCol ? ' single' : ''}">
            ${show69 ? renderRouteCard(cards['69X'], ds, state, boarding69, activeBusId, isMobile) : ''}
            ${show58 ? renderRouteCard(cards['58'], ds, state, boarding58, activeBusId, isMobile) : ''}
          </div>

          <div class="tl-legend">
            <span class="tl-leg"><span class="leg-dot" style="background:#047857"></span>69X on your side</span>
            <span class="tl-leg"><span class="leg-dot" style="background:#0369a1"></span>58 on your side</span>
            <span class="tl-leg"><span class="leg-dot" style="background:#d97706"></span>Returning (turns around)</span>
            <span class="tl-leg"><span class="leg-dot" style="background:#dc2626"></span>Traffic delay / jam</span>
            <span class="tl-leg"><span class="leg-dot" style="background:#64748b"></span>Full loop ↻</span>
            <span class="tl-leg"><span class="leg-dot" style="background:#6d28d9"></span>Selected stop · You</span>
            <span class="tl-leg"><span class="leg-bar" style="background:#d97706"></span>TD slow</span>
            <span class="tl-leg"><span class="leg-bar" style="background:#dc2626"></span>TD jam</span>
          </div>

          ${selectedItem ? `
            <div class="rt-detail">
              <div class="rt-detail-head">
                <div class="rt-detail-main">
                  <div class="rt-detail-kicker">Selected bus</div>
                  <div class="rt-detail-title">
                    <span class="route-pill ${selectedItem.bus.route === '69X' ? 'r69x' : 'r58'}">${esc(selectedItem.bus.route)}</span>
                    <strong class="rt-detail-eta">${esc(selectedItem.etaLabel)}</strong>
                    <span class="rt-detail-where">${esc(selectedItem.where)}</span>
                  </div>
                  <div class="rt-detail-sub">${esc(roleCopy(selectedItem.role))}${selectedItem.delayTag ? ` · ${esc(selectedItem.delayTag)}` : ''}</div>
                </div>
                <button type="button" class="optin-btn" data-act="toggleRaw">${state.showRaw ? '▾ Hide GPS stop data' : '▸ See GPS stop data'}</button>
              </div>
              ${state.showRaw ? `
                <div class="raw-drawer">
                  <div class="rt-raw-hdr">${esc(selectedItem.bus.route)} · ${esc(selectedItem.etaLabel)} (${esc(selectedItem.where)})</div>
                  ${esc(selectedItem.bus.raw || '')}
                </div>` : ''}
            </div>
          ` : ''}
        </div>
      </div>`;
  }

  return { render };
})();
