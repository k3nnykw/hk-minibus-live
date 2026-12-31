/* Pure-GPS Minibus Engine — real HK eGMB stops, OSRM polylines, bus inference & live fetcher */
window.MBData = (() => {
  'use strict';

  const STOPS = {
    '69X_1': [
      { seq: 1, id: 20003337, lat: 22.26191, lon: 114.13015, name: 'Cyberport Terminus', short: 'Cyberport' },
      { seq: 2, id: 20007719, lat: 22.26096, lon: 114.13142, name: 'Info Crescent', short: 'Info Cres' },
      { seq: 3, id: 20002491, lat: 22.25986, lon: 114.13255, name: 'Cyberport 3', short: 'Cyberport 3' },
      { seq: 4, id: 20002492, lat: 22.25668, lon: 114.13280, name: 'Cyberport Rd (Phase 2)', short: 'Phase 2', home: true },
      { seq: 5, id: 20004115, lat: 22.25474, lon: 114.13364, name: 'Bel-Air on the Peak', short: 'Bel-Air Peak' },
      { seq: 6, id: 20002493, lat: 22.25417, lon: 114.13754, name: 'Victoria Rd (Dept. of Health)', short: 'Victoria Rd' },
      { seq: 7, id: 20000369, lat: 22.24973, lon: 114.14785, name: 'Shek Pai Wan Rd (Man King)', short: 'Man King' },
      { seq: 8, id: 20007449, lat: 22.24906, lon: 114.14901, name: 'Tin Wan', short: 'Tin Wan' },
      { seq: 9, id: 20002494, lat: 22.24740, lon: 114.15532, name: 'Aberdeen Terminus', short: 'Aberdeen' },
      { seq: 10, id: 20002495, lat: 22.24997, lon: 114.17565, name: 'Aberdeen Tunnel Toll', short: 'Tunnel Toll' },
      { seq: 11, id: 20000048, lat: 22.27574, lon: 114.18002, name: 'Morrison Hill Rd', short: 'Morrison Hill' },
      { seq: 12, id: 20000049, lat: 22.27704, lon: 114.18012, name: '32 Morrison Hill', short: '32 Morrison' },
      { seq: 13, id: 20000021, lat: 22.27995, lon: 114.18080, name: 'Lockhart Rd (Wan Chai)', short: 'Wan Chai' },
      { seq: 14, id: 20006944, lat: 22.28070, lon: 114.18349, name: 'Causeway Bay (Cannon St)', short: 'Causeway Bay' }
    ],
    '69X_2': [
      { seq: 1, id: 20006944, lat: 22.28070, lon: 114.18349, name: 'Causeway Bay (Cannon St)', short: 'Causeway Bay' },
      { seq: 2, id: 20000361, lat: 22.24757, lon: 114.15932, name: 'Ocean Court (Aberdeen)', short: 'Ocean Ct' },
      { seq: 3, id: 20000169, lat: 22.24695, lon: 114.15587, name: 'Aberdeen Promenade', short: 'Aberdeen' },
      { seq: 4, id: 20000328, lat: 22.24789, lon: 114.15267, name: 'Jumbo Pier', short: 'Jumbo Pier' },
      { seq: 5, id: 20000329, lat: 22.24861, lon: 114.14821, name: 'Tin Wan', short: 'Tin Wan' },
      { seq: 6, id: 20004118, lat: 22.25483, lon: 114.13377, name: 'Bel-Air on the Peak', short: 'Bel-Air Peak' },
      { seq: 7, id: 20003338, lat: 22.25822, lon: 114.13292, name: 'Bel-Air Phase 1', short: 'Bel-Air Ph1' },
      { seq: 8, id: 20003337, lat: 22.26191, lon: 114.13015, name: 'Cyberport Terminus', short: 'Cyberport' }
    ],
    '58_1': [
      { seq: 1, id: 20000326, lat: 22.24776, lon: 114.15558, name: 'Aberdeen (Wu Nam St)', short: 'Aberdeen' },
      { seq: 2, id: 20000328, lat: 22.24789, lon: 114.15267, name: 'Fish Market', short: 'Fish Market' },
      { seq: 3, id: 20000329, lat: 22.24861, lon: 114.14821, name: 'Tin Wan', short: 'Tin Wan' },
      { seq: 4, id: 20004118, lat: 22.25483, lon: 114.13377, name: 'Bel-Air on the Peak', short: 'Bel-Air Peak' },
      { seq: 5, id: 20009799, lat: 22.25626, lon: 114.13253, name: 'Cyberport Rd (Phase 2)', short: 'Phase 2', home: true },
      { seq: 6, id: 20003338, lat: 22.25822, lon: 114.13292, name: 'Cyberport Rd (Phase 1)', short: 'Phase 1' },
      { seq: 7, id: 20004557, lat: 22.26136, lon: 114.12977, name: 'Cyberport Arcade', short: 'Cyberport' },
      { seq: 8, id: 20000331, lat: 22.26980, lon: 114.12374, name: 'Sha Wan Dr', short: 'Sha Wan' },
      { seq: 9, id: 20000349, lat: 22.27115, lon: 114.12389, name: 'DKCH Hospital', short: 'DKCH' },
      { seq: 10, id: 20009766, lat: 22.27186, lon: 114.12502, name: 'FYK Hospital', short: 'FYK Hosp' },
      { seq: 11, id: 20000332, lat: 22.27288, lon: 114.12548, name: 'West Island School', short: 'West Island' },
      { seq: 12, id: 20006905, lat: 22.27416, lon: 114.11835, name: 'Mount Davis', short: 'Mt Davis' },
      { seq: 13, id: 20007022, lat: 22.28305, lon: 114.12657, name: 'Catchick St', short: 'Catchick St' },
      { seq: 14, id: 20009733, lat: 22.28136, lon: 114.12893, name: 'Kennedy Town MTR', short: 'Kennedy Town' }
    ],
    '58_2': [
      { seq: 1, id: 20009733, lat: 22.28136, lon: 114.12893, name: 'Kennedy Town MTR', short: 'Kennedy Town' },
      { seq: 2, id: 20000334, lat: 22.27323, lon: 114.12644, name: 'Opp. West Island Sch', short: 'West Island' },
      { seq: 3, id: 20009766, lat: 22.27186, lon: 114.12502, name: 'FYK Hospital', short: 'FYK Hosp' },
      { seq: 4, id: 20004594, lat: 22.26979, lon: 114.12388, name: 'Sha Wan Dr', short: 'Sha Wan' },
      { seq: 5, id: 20009736, lat: 22.26147, lon: 114.13024, name: 'Cyberport Arcade', short: 'Cyberport' },
      { seq: 6, id: 20007719, lat: 22.26096, lon: 114.13142, name: 'Info Crescent', short: 'Info Cres' },
      { seq: 7, id: 20002491, lat: 22.25986, lon: 114.13255, name: 'Cyberport 3', short: 'Cyberport 3' },
      { seq: 8, id: 20002492, lat: 22.25668, lon: 114.13280, name: 'Cyberport Rd (Phase 2)', short: 'Phase 2', home: true },
      { seq: 9, id: 20004115, lat: 22.25474, lon: 114.13364, name: 'Bel-Air on the Peak', short: 'Bel-Air Peak' },
      { seq: 10, id: 20000370, lat: 22.24936, lon: 114.14856, name: 'Tin Wan', short: 'Tin Wan' },
      { seq: 11, id: 20000326, lat: 22.24776, lon: 114.15558, name: 'Aberdeen (Wu Nam St)', short: 'Aberdeen' }
    ]
  };

  // Real road-snapped Hong Kong polylines fetched from OSRM (lat, lon)
  const ROAD_GEOM = {
    '69X_1': [[22.26156,114.13008],[22.26089,114.13135],[22.25981,114.13246],[22.25825,114.133],[22.2567,114.13272],[22.25368,114.13196],[22.25295,114.13235],[22.25282,114.13299],[22.25315,114.13357],[22.25474,114.13371],[22.25637,114.13372],[22.25678,114.13417],[22.25635,114.13448],[22.2559,114.13563],[22.25502,114.13616],[22.25409,114.13748],[22.2534,114.13841],[22.2537,114.13921],[22.25287,114.14014],[22.25184,114.14098],[22.25002,114.14157],[22.24944,114.14233],[22.24915,114.14347],[22.2494,114.14608],[22.24979,114.14714],[22.24967,114.14783],[22.24901,114.14897],[22.24744,114.15534],[22.24698,114.15692],[22.24865,114.16157],[22.24847,114.16583],[22.25012,114.16933],[22.25053,114.17086],[22.24991,114.17566],[22.2503,114.17691],[22.25101,114.17767],[22.25492,114.17977],[22.27003,114.18042],[22.27413,114.17931],[22.2757,114.1801],[22.27705,114.18017],[22.28011,114.17915],[22.27942,114.17957],[22.27989,114.18083],[22.28064,114.18349]],
    '69X_2': [[22.28064,114.18349],[22.28146,114.18366],[22.28198,114.18323],[22.28094,114.18078],[22.27925,114.1813],[22.27673,114.18116],[22.27427,114.17951],[22.26945,114.18081],[22.25531,114.18022],[22.25285,114.17927],[22.25061,114.17754],[22.24995,114.17642],[22.24985,114.17459],[22.25039,114.17075],[22.24826,114.16578],[22.24856,114.16174],[22.24762,114.1593],[22.24688,114.15713],[22.24702,114.1559],[22.24798,114.15269],[22.24865,114.14822],[22.24925,114.14539],[22.24908,114.14316],[22.24954,114.14194],[22.25238,114.14051],[22.25347,114.13918],[22.25352,114.13815],[22.25502,114.13616],[22.2559,114.13563],[22.25671,114.13421],[22.25625,114.13371],[22.25483,114.13371],[22.25315,114.13357],[22.25282,114.13299],[22.25295,114.13235],[22.25377,114.13197],[22.25823,114.133],[22.26011,114.13226],[22.26105,114.13114],[22.26148,114.12971],[22.26156,114.13008]],
    '58_1': [[22.24776,114.15566],[22.24926,114.15561],[22.24924,114.15522],[22.24954,114.1552],[22.24928,114.15569],[22.24731,114.15577],[22.24684,114.15551],[22.24677,114.15498],[22.24759,114.15404],[22.24798,114.15269],[22.24865,114.14822],[22.24925,114.14539],[22.24908,114.14316],[22.24954,114.14194],[22.25238,114.14051],[22.25347,114.13918],[22.25352,114.13815],[22.25502,114.13616],[22.2559,114.13563],[22.25671,114.13421],[22.25625,114.13371],[22.25483,114.13371],[22.25315,114.13357],[22.25282,114.13299],[22.25295,114.13235],[22.25368,114.13196],[22.25625,114.13258],[22.25823,114.133],[22.26036,114.13201],[22.2611,114.13103],[22.26132,114.12976],[22.262,114.12793],[22.2632,114.1265],[22.26609,114.12643],[22.26982,114.12378],[22.27062,114.12347],[22.27111,114.12392],[22.27183,114.12504],[22.27317,114.1269],[22.27294,114.12545],[22.27233,114.12368],[22.27209,114.12145],[22.27323,114.1192],[22.27418,114.11838],[22.27538,114.1176],[22.27704,114.11715],[22.27994,114.11823],[22.28092,114.11968],[22.28226,114.12589],[22.28291,114.12594],[22.28301,114.12658],[22.2833,114.12806],[22.2814,114.12842],[22.28136,114.12892]],
    '58_2': [[22.28136,114.12892],[22.28113,114.12883],[22.28146,114.12817],[22.28128,114.12708],[22.28237,114.12686],[22.28092,114.11968],[22.27983,114.11814],[22.27723,114.11718],[22.27543,114.11758],[22.27421,114.11835],[22.27327,114.11914],[22.27285,114.12029],[22.2722,114.121],[22.27203,114.12191],[22.27231,114.12359],[22.27317,114.12644],[22.27317,114.1269],[22.27183,114.12504],[22.27088,114.12358],[22.26976,114.12381],[22.26609,114.12643],[22.2632,114.1265],[22.26181,114.12835],[22.26153,114.13026],[22.26089,114.13135],[22.25981,114.13246],[22.25825,114.133],[22.2567,114.13272],[22.25368,114.13196],[22.25295,114.13235],[22.25282,114.13299],[22.25315,114.13357],[22.25474,114.13371],[22.25637,114.13372],[22.25678,114.13417],[22.25635,114.13448],[22.2559,114.13563],[22.25502,114.13616],[22.25352,114.13815],[22.2534,114.13874],[22.2537,114.13921],[22.25297,114.14003],[22.25204,114.14088],[22.25019,114.14148],[22.24952,114.14215],[22.24915,114.14358],[22.2498,114.14721],[22.24931,114.14852],[22.2487,114.14953],[22.2476,114.15449],[22.24776,114.15566]]
  };

  // Calibrated baseline normal segment drive times (minutes), segment i connects stop index i -> i+1
  // Derived from live HK eGMB daytime telemetry across all 47 stops (Dec 2026)
  const SEG_MIN = {
    '69X_1': [1.4, 0.4, 0.7, 1.2, 2.8, 2.1, 0.5, 1.0, 3.2, 7.1, 0.7, 1.9, 2.2],
    '69X_2': [11.0, 0.5, 0.5, 0.9, 3.6, 1.8, 2.1],
    '58_1':  [4.0, 0.9, 3.6, 1.1, 0.7, 1.3, 2.6, 0.9, 0.5, 1.6, 1.2, 3.4, 1.4],
    '58_2':  [5.7, 0.8, 1.1, 2.5, 0.7, 0.4, 0.7, 1.3, 2.7, 1.4]
  };

  // HK TD road detector segments mapped onto each lane leg
  const TD_SEGMENTS = {
    '69X_1': {
      5: { ids: ['1456','1700','1881','3498'], baseKmh: 55, label: 'Shek Pai Wan Rd' },
      7: { ids: ['2900'], baseKmh: 55, label: 'Aberdeen Praya Rd' },
      8: { ids: ['1060','2404','2568','2730','3110','3712','3722','4368','5315','5348','5694','64204','725','770'], baseKmh: 50, label: 'Aberdeen Tunnel' },
      9: { ids: ['4781','4979','64205'], baseKmh: 50, label: 'Aberdeen Tunnel' }
    },
    '69X_2': {
      0: { ids: ['1062','111646','111648','111649','111650','111651','111652','163991','2076','2437','2598','2672','278563','3097','3381','3450','375','4295','4304','5120','5121','5127','5216','5280','5368','5445','64206','707'], baseKmh: 50, label: 'Aberdeen Tunnel' },
      1: { ids: ['1862','2145'], baseKmh: 50, label: 'Aberdeen Praya Rd' },
      2: { ids: ['3563','3574'], baseKmh: 55, label: 'Aberdeen Praya Rd' },
      3: { ids: ['1944','2173','3034','3563'], baseKmh: 55, label: 'Aberdeen Praya Rd' },
      4: { ids: ['2184','2847','3613','4100','4847','634'], baseKmh: 52, label: 'Shek Pai Wan Rd' }
    },
    '58_1': {
      0: { ids: ['3563'], baseKmh: 55, label: 'Aberdeen Praya Rd' },
      1: { ids: ['1944','2173','3034','3563'], baseKmh: 55, label: 'Aberdeen Praya Rd' },
      2: { ids: ['2184','2847','3613','4100','4847','634'], baseKmh: 52, label: 'Shek Pai Wan Rd' }
    },
    '58_2': {
      8: { ids: ['1700','1881','3498'], baseKmh: 52, label: 'Shek Pai Wan Rd' },
      9: { ids: ['2900'], baseKmh: 55, label: 'Aberdeen Praya Rd' }
    }
  };

  // Lane definitions used by the live 47-stop sweep
  const LANES = [
    { route: '69X', dir: 'out', rseq: 1, rid: '2000511', count: 14 },
    { route: '69X', dir: 'in',  rseq: 2, rid: '2000511', count: 8 },
    { route: '58',  dir: 'out', rseq: 1, rid: '2002580', count: 14 },
    { route: '58',  dir: 'in',  rseq: 2, rid: '2002580', count: 11 }
  ];

  // Precompute monotonic nearest ROAD_GEOM vertex index for each stop
  const STOP_GEOM_IDX = {};
  Object.keys(STOPS).forEach(key => {
    const stops = STOPS[key];
    const geom = ROAD_GEOM[key];
    const idxs = [];
    let cursor = 0;
    stops.forEach((s, si) => {
      if (si === 0) { idxs.push(0); return; }
      if (si === stops.length - 1) { idxs.push(geom.length - 1); return; }
      let bestI = cursor, bestD = Infinity;
      for (let gi = cursor; gi < geom.length; gi++) {
        const d = Math.hypot(geom[gi][0] - s.lat, geom[gi][1] - s.lon);
        if (d < bestD) { bestD = d; bestI = gi; }
      }
      idxs.push(bestI);
      cursor = bestI;
    });
    STOP_GEOM_IDX[key] = idxs;
  });

  function laneKey(route, dir) {
    return `${route}_${dir === 'out' ? '1' : '2'}`;
  }

  function hktHHMM(ms) {
    const d = new Date(ms + 8 * 3600 * 1000);
    return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  // Straight-line trip minutes along baseline segments from fractional pos to target stop index
  function driveMinutes(key, fromPos, toIdx, tdTraffic) {
    const segs = SEG_MIN[key];
    if (!segs || fromPos >= toIdx) return 0;
    const a = Math.max(0, fromPos);
    const b = Math.min(segs.length, toIdx);
    if (a >= b) return 0;
    const lm = tdTraffic && tdTraffic.legMultipliers ? tdTraffic.legMultipliers[key] : null;
    let sum = 0;
    const start = Math.floor(a);
    const end = Math.ceil(b);
    for (let i = start; i < end; i++) {
      const ratio = lm && lm[i] ? lm[i].ratio : 1;
      sum += (segs[i] || 1.2) * (Math.min(b, i + 1) - Math.max(a, i)) * ratio;
    }
    return sum;
  }

  // Weighted TD extra minutes + worst level for covered legs between fractional stop positions
  function tdDelayBetween(key, fromPos, toPos, tdTraffic) {
    const none = { extraMin: 0, level: 'ok', label: '' };
    if (!tdTraffic || !tdTraffic.legMultipliers) return none;
    const lm = tdTraffic.legMultipliers[key];
    if (!lm) return none;
    const a = Math.max(0, fromPos);
    const b = toPos;
    if (!(b > a)) return none;
    const rank = { ok: 0, warn: 1, jam: 2 };
    let extraMin = 0, level = 'ok', label = '', bestRank = 0, bestExtra = -1;
    const start = Math.floor(a);
    const end = Math.ceil(b);
    for (let i = start; i < end; i++) {
      const info = lm[i];
      if (!info) continue;
      const w = Math.min(b, i + 1) - Math.max(a, i);
      if (!(w > 0)) continue;
      extraMin += info.extraMin * w;
      const r = rank[info.level] || 0;
      if (r > bestRank || (r === bestRank && info.extraMin > bestExtra)) {
        bestRank = r;
        bestExtra = info.extraMin;
        level = info.level;
        label = info.label || '';
      }
    }
    return { extraMin, level, label };
  }

  // Project a fractional 0-based stop index onto the road-snapped polyline by arc length
  function busLatLon(bus) {
    const key = laneKey(bus.route, bus.dir);
    const stops = STOPS[key];
    const geom = ROAD_GEOM[key];
    const gIdxs = STOP_GEOM_IDX[key];
    if (!stops || !geom) return [0, 0];
    const clamped = clamp(Number(bus.pos) || 0, 0, stops.length - 1);
    const s0 = Math.min(stops.length - 2, Math.floor(clamped));
    const frac = clamped - s0;
    const g0 = gIdxs[s0];
    const g1 = gIdxs[s0 + 1];
    if (g1 <= g0) {
      return [
        stops[s0].lat + (stops[s0 + 1].lat - stops[s0].lat) * frac,
        stops[s0].lon + (stops[s0 + 1].lon - stops[s0].lon) * frac
      ];
    }
    const segLens = [];
    let totalLen = 0;
    for (let k = g0; k < g1; k++) {
      const len = Math.hypot(geom[k + 1][0] - geom[k][0], geom[k + 1][1] - geom[k][1]);
      segLens.push(len);
      totalLen += len;
    }
    let target = totalLen * frac;
    for (let k = g0; k < g1; k++) {
      const len = segLens[k - g0];
      if (target <= len || k === g1 - 1) {
        const u = len > 0 ? Math.min(1, target / len) : 0;
        return [
          geom[k][0] + (geom[k + 1][0] - geom[k][0]) * u,
          geom[k][1] + (geom[k + 1][1] - geom[k][1]) * u
        ];
      }
      target -= len;
    }
    return geom[g1];
  }

  function parseTrafficXml(xml) {
    if (typeof xml !== 'string' || !xml) return null;
    const dm = xml.match(/<date>([^<]*)<\/date>/i);
    const tm = xml.match(/<time>([^<]*)<\/time>/i);
    const date = dm ? dm[1].trim() : '';
    const time = tm ? tm[1].trim() : '';
    const segRe = /<segment>([\s\S]*?)<\/segment>/gi;
    let m, sum = 0, validCount = 0;
    const segments = {};
    while ((m = segRe.exec(xml))) {
      const block = m[1];
      const vm = block.match(/<valid>\s*([^<\s]+)\s*<\/valid>/i);
      const valid = vm ? vm[1].trim().toUpperCase() : 'Y';
      const sm = block.match(/<speed>\s*([^<\s]+)\s*<\/speed>/i);
      const sp = sm ? parseFloat(sm[1]) : NaN;
      if (valid === 'Y' && isFinite(sp) && sp > 0) {
        sum += sp;
        validCount++;
        const idm = block.match(/<segment_id>\s*([^<\s]+)\s*<\/segment_id>/i);
        if (idm) segments[idm[1].trim()] = sp;
      }
    }
    if (!validCount) return null;
    return { date, time, avgKmh: Math.round((sum / validCount) * 10) / 10, validCount, segments };
  }

  function computeTdTraffic(trafficSummary) {
    if (!trafficSummary || !trafficSummary.segments) return null;
    const segs = trafficSummary.segments;
    const legMultipliers = {};
    const tdSlowZones = [];
    const rank = { ok: 0, warn: 1, jam: 2 };
    for (const key of Object.keys(TD_SEGMENTS)) {
      const def = TD_SEGMENTS[key];
      const parts = key.split('_');
      const route = parts[0];
      const dir = parts[1] === '1' ? 'out' : 'in';
      const lm = legMultipliers[key] = {};
      for (const segIdxStr of Object.keys(def)) {
        const segIdx = Number(segIdxStr);
        const entry = def[segIdxStr];
        let invSum = 0, count = 0;
        for (const id of entry.ids) {
          if (!Object.prototype.hasOwnProperty.call(segs, id)) continue;
          const v = Number(segs[id]);
          if (isFinite(v) && v > 0) { invSum += 1 / Math.max(v, 5); count++; }
        }
        if (!count) continue;
        // Harmonic mean preserves portal bottlenecks (physically exact for segment travel time)
        const speedKmh = count / invSum;
        // Free-flow deadband (>=85% of baseKmh) avoids inflating normal daytime flow
        const ratio = speedKmh >= entry.baseKmh * 0.85
          ? 1.0
          : clamp(entry.baseKmh / Math.max(speedKmh, 8), 1.0, 2.2);
        const extraMin = ((SEG_MIN[key] && SEG_MIN[key][segIdx]) || 1.2) * (ratio - 1);
        let level = 'ok';
        if ((speedKmh <= 16 && extraMin >= 2.5) || extraMin >= 6.0) level = 'jam';
        else if ((speedKmh <= 28 && extraMin >= 0.8) || extraMin >= 1.2) level = 'warn';
        const info = { speedKmh, ratio, extraMin, level, label: entry.label };
        lm[segIdx] = info;
        if (level !== 'ok') {
          const rounded = Math.round(speedKmh);
          const delay = Math.max(1, Math.round(extraMin));
          tdSlowZones.push({
            route, dir, segStart: segIdx, segEnd: segIdx + 1,
            place: entry.label, speedKmh: rounded, extraMin: delay, level,
            label: `${entry.label} ${rounded} km/h (+${delay}m)`,
            source: 'td',
            coords: ROAD_GEOM[key].slice(STOP_GEOM_IDX[key][segIdx], STOP_GEOM_IDX[key][segIdx + 1] + 1)
          });
        }
      }
    }
    const corridorDefs = {
      '69X': [['69X_2', 0], ['69X_2', 4], ['69X_1', 8]],
      '58': [['58_1', 2], ['58_2', 8]]
    };
    const routeCorridors = {};
    for (const route of Object.keys(corridorDefs)) {
      let best = null;
      for (const pair of corridorDefs[route]) {
        const info = legMultipliers[pair[0]] && legMultipliers[pair[0]][pair[1]];
        if (!info) continue;
        if (!best || rank[info.level] > rank[best.level] ||
          (rank[info.level] === rank[best.level] && info.extraMin > best.extraMin)) best = info;
      }
      if (!best) continue;
      const rounded = Math.round(best.speedKmh);
      const delay = Math.round(best.extraMin);
      routeCorridors[route] = {
        label: best.label, speedKmh: rounded, extraMin: delay, level: best.level,
        text: best.level === 'ok'
          ? `${best.label} ${rounded} km/h`
          : `${best.label} ${rounded} km/h (+${Math.max(1, delay)}m)`
      };
    }
    return { legMultipliers, tdSlowZones, routeCorridors };
  }

  function hktTime(ms) {
    return new Date(ms + 8 * 3600 * 1000).toISOString().slice(11, 19);
  }

  // Pure-GPS parser: discards timetable ghosts, infers physical buses, bunching, slow zones, stalled buses
  function parseSweepResults(results, opts = {}) {
    const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const list = Array.isArray(results) ? results : [];
    const byLane = {};

    for (const item of list) {
      if (!item) continue;
      const route = String(item.route);
      const dir = item.dir || (Number(item.rseq) === 1 ? 'out' : 'in');
      const rseq = Number(item.rseq) || (dir === 'out' ? 1 : 2);
      const sseq = Number(item.sseq);
      if (!Number.isFinite(sseq)) continue;
      const key = `${route}_${rseq}`;
      const bucket = byLane[key] || (byLane[key] = {});
      const slot = bucket[sseq] || (bucket[sseq] = { gps: [] });
      const refMs = Number.isFinite(Number(item.genMs)) ? Number(item.genMs) : nowMs;
      const etas = Array.isArray(item.etas) ? item.etas : [];
      for (const e of etas) {
        if (!e) continue;
        if (e.diff == null || e.diff === '') continue;
        // Strict timetable-ghost filter: ANY remarks field means NOT a live GPS bus
        if (e.remarks_en || e.remarks_tc || e.remarks_sc) continue;
        const diff = Number(e.diff);
        if (!Number.isFinite(diff) || diff < -1) continue;
        const parsed = e.timestamp ? Date.parse(e.timestamp) : NaN;
        const ts = Number.isFinite(parsed) ? parsed : refMs + Math.max(0, diff) * 60000;
        const rawRem = (ts - refMs) / 60000;
        // Use exact sub-minute (ts - refMs) when consistent with eGMB's rounded diff (guards synthetic fixtures)
        const remMin = (Number.isFinite(parsed) && Math.abs(rawRem - diff) <= 1.0)
          ? Math.max(0, rawRem)
          : Math.max(0, diff);
        slot.gps.push({ diff, remMin, ts, timestamp: e.timestamp || '' });
      }
    }

    const buses = [];
    const slowZones = [];
    const zoneKeys = new Set();

    for (const lane of LANES) {
      const key = laneKey(lane.route, lane.dir);
      const bucket = byLane[key] || {};
      for (const s in bucket) bucket[s].gps.sort((a, b) => a.ts - b.ts);

      const active = [];
      for (let s = 2; s <= lane.count; s++) {
        const slot = bucket[s];
        const cur = slot ? slot.gps : [];
        if (!cur.length) continue;

        // Order-preserving minimum-cost DP matching: prevents bus-identity swaps across stops!
        const elig = active
          .filter(b => b.lastSeq < s)
          .sort((a, b) => (a.lastTs + driveMinutes(key, a.lastSeq - 1, s - 1) * 60000) - (b.lastTs + driveMinutes(key, b.lastSeq - 1, s - 1) * 60000));
        const M = elig.length;
        const K = cur.length;
        const matchedRowToBus = new Map();

        if (M > 0 && K > 0) {
          const UNMATCH_ROW_PEN = 600000;
          const INF = 1e15;
          const dp = Array.from({ length: M + 1 }, () => new Float64Array(K + 1).fill(INF));
          const choice = Array.from({ length: M + 1 }, () => new Uint8Array(K + 1));
          for (let i = 0; i <= M; i++) dp[i][0] = 0;
          for (let j = 1; j <= K; j++) { dp[0][j] = j * UNMATCH_ROW_PEN; choice[0][j] = 2; }

          for (let i = 1; i <= M; i++) {
            const b = elig[i - 1];
            const gapStops = s - b.lastSeq;
            const expectedMs = driveMinutes(key, b.lastSeq - 1, s - 1) * 60000;
            const minDt = Math.max(8000, expectedMs * 0.42);
            const maxDt = Math.max(480000, expectedMs * 3.2);
            const maxErr = Math.max(300000, expectedMs * 2.2);
            for (let j = 1; j <= K; j++) {
              // Option 1: skip bus i at stop s (e.g. bus fell off 3-ETA cap)
              let best = dp[i - 1][j];
              let bestAct = 1;
              // Option 2: leave cur[j-1] unmatched (spawn new bus)
              const optNew = dp[i][j - 1] + UNMATCH_ROW_PEN;
              if (optNew < best) { best = optNew; bestAct = 2; }
              // Option 3: match bus i -> cur[j-1] if physically plausible
              const dt = cur[j - 1].ts - b.lastTs;
              const err = Math.abs(dt - expectedMs);
              if (dt >= minDt && dt <= maxDt && err <= maxErr) {
                const matchCost = err + (gapStops - 1) * 35000;
                const optMatch = dp[i - 1][j - 1] + matchCost;
                if (optMatch < best) { best = optMatch; bestAct = 3; }
              }
              dp[i][j] = best;
              choice[i][j] = bestAct;
            }
          }
          // Backtrack optimal monotonic assignment
          let i = M, j = K;
          while (i > 0 && j > 0) {
            const act = choice[i][j];
            if (act === 3) {
              matchedRowToBus.set(j - 1, elig[i - 1]);
              i--; j--;
            } else if (act === 2) {
              j--;
            } else {
              i--;
            }
          }
        }

        let sameSegPrevPos = null;
        for (let ci = 0; ci < K; ci++) {
          const row = cur[ci];
          const matched = matchedRowToBus.get(ci);
          if (matched) {
            matched.lastSeq = s;
            matched.lastTs = row.ts;
            matched.latestDiff = row.diff;
            matched.observations.push({ seq: s, ts: row.ts, diff: row.diff, remMin: row.remMin });
          } else {
            const base = s - 2;
            const segMin = (SEG_MIN[key] && SEG_MIN[key][base]) || 2.0;
            const frac = clamp(1 - row.remMin / Math.max(segMin, 0.4), 0.04, 0.96);
            let pos = base + frac;
            if (sameSegPrevPos != null && pos >= sameSegPrevPos - 0.015) {
              pos = Math.max(base + 0.02, sameSegPrevPos - 0.03);
            }
            sameSegPrevPos = pos;
            active.push({
              route: lane.route, dir: lane.dir,
              firstSeq: s, firstDiff: row.diff, firstRemMin: row.remMin, firstTs: row.ts,
              lastSeq: s, lastTs: row.ts, latestDiff: row.diff, pos,
              observations: [{ seq: s, ts: row.ts, diff: row.diff, remMin: row.remMin }]
            });
          }
        }
      }

      // Live segment slowdown detection against baseline SEG_MIN
      for (const b of active) {
        const obs = b.observations;
        for (let i = 1; i < obs.length; i++) {
          const o0 = obs[i - 1], o1 = obs[i];
          if (!(o1.seq > o0.seq)) continue;
          const actualMin = (o1.ts - o0.ts) / 60000;
          if (!(actualMin > 0)) continue;
          let baselineMin = 0;
          for (let seg = o0.seq - 1; seg <= o1.seq - 2; seg++) {
            baselineMin += SEG_MIN[key][seg] != null ? SEG_MIN[key][seg] : 1.2;
          }
          if (!(baselineMin > 0)) continue;
          const extraMin = actualMin - baselineMin;
          if (actualMin > 1.65 * baselineMin && extraMin >= 1.5) {
            const segStart = o0.seq - 1; // 0-based stop index
            const segEnd = o1.seq - 1;
            const zkey = `${lane.route}|${lane.dir}|${segStart}|${segEnd}`;
            if (zoneKeys.has(zkey)) continue;
            zoneKeys.add(zkey);
            const stops = STOPS[key];
            const geom = ROAD_GEOM[key];
            const g0 = STOP_GEOM_IDX[key][segStart];
            const g1 = STOP_GEOM_IDX[key][segEnd];
            const coords = geom.slice(g0, g1 + 1);
            const place = stops[segEnd] ? stops[segEnd].short : '';
            const delayMin = Math.max(1, Math.round(extraMin));
            slowZones.push({
              route: lane.route, dir: lane.dir,
              segStart, segEnd, place,
              label: place ? `Slow traffic near ${place} (~${delayMin} min extra)` : `Slow traffic (~${delayMin} min extra)`,
              coords
            });
          }
        }
      }

      // Materialise bus records, farthest-along first
      active.sort((a, b) => b.pos - a.pos);
      const stops = STOPS[key];
      active.forEach((b, idx) => {
        const fromIdx = clamp(Math.floor(b.pos), 0, stops.length - 2);
        const fromS = stops[fromIdx];
        const toS = stops[fromIdx + 1];
        const first = b.observations[0];
        const last = b.observations[b.observations.length - 1];
        const firstStopName = stops[first.seq - 1] ? stops[first.seq - 1].short : '';
        const lastStopName = stops[last.seq - 1] ? stops[last.seq - 1].short : '';
        const raw = `${lane.route} ${lane.dir === 'out' ? 'Out' : 'In'} · seq ${first.seq} (${firstStopName})=${first.diff}m (${hktTime(first.ts)})` +
          (last.seq !== first.seq ? ` → seq ${last.seq} (${lastStopName})=${last.diff}m (${hktTime(last.ts)})` : '');
        buses.push({
          id: `${lane.route}-${lane.dir}-${idx + 1}`,
          route: b.route, dir: b.dir, pos: b.pos,
          bunched: false, slow: false, stalled: false,
          firstSeq: b.firstSeq, firstDiff: b.firstDiff, diff: b.firstDiff,
          firstTs: b.firstTs, lastSeq: b.lastSeq, lastTs: b.lastTs,
          observations: b.observations,
          where: `Between ${fromS.short} & ${toS.short}`,
          raw
        });
      });
    }

    // Rush-hour bunching: <= 90s apart at a shared observed stop, or estimated
    // headway <= 1.5 min when under 0.85 stops apart (straddling a stop boundary)
    for (const lane of LANES) {
      const key = laneKey(lane.route, lane.dir);
      const laneBuses = buses.filter(b => b.route === lane.route && b.dir === lane.dir);
      for (let i = 0; i < laneBuses.length; i++) {
        for (let j = i + 1; j < laneBuses.length; j++) {
          const a = laneBuses[i], b = laneBuses[j];
          const obsA = Array.isArray(a.observations) ? a.observations : [];
          const obsB = Array.isArray(b.observations) ? b.observations : [];
          let sharedStop = false;
          let bunched = false;
          for (const oa of obsA) {
            if (!oa) continue;
            for (const ob of obsB) {
              if (!ob || Number(oa.seq) !== Number(ob.seq)) continue;
              sharedStop = true;
              if (Number.isFinite(oa.ts) && Number.isFinite(ob.ts) && Math.abs(oa.ts - ob.ts) <= 90000) {
                bunched = true;
                break;
              }
            }
            if (bunched) break;
          }
          if (!sharedStop) {
            const lo = Math.min(a.pos, b.pos), hi = Math.max(a.pos, b.pos);
            const gapMin = driveMinutes(key, lo, hi);
            if (gapMin <= 1.5 && hi - lo < 0.85) bunched = true;
          }
          if (bunched) {
            a.bunched = true;
            b.bunched = true;
          }
        }
      }
    }

    // Attach lane-local GPS slow zones so evaluateBusForStop can scope slowness strictly upstream of target stop
    for (const b of buses) {
      b.gpsSlowZones = slowZones.filter(z => z.route === b.route && z.dir === b.dir && b.pos <= z.segEnd + 0.5);
      if (b.gpsSlowZones.length) b.slow = true;
    }

    // Cross-poll stuck-bus detection: match ALL buses at same firstSeq (incl. diff===0) first so
    // fast-moving trailing buses never steal a leading bus's prior record!
    const prevDs = opts.prevDataset;
    if (prevDs && Array.isArray(prevDs.buses) && Number.isFinite(prevDs.polledMs)) {
      const elapsedSec = (nowMs - prevDs.polledMs) / 1000;
      const elapsedMs = nowMs - prevDs.polledMs;
      if (elapsedSec >= 35 && elapsedSec <= 180) {
        const prevGroups = {};
        for (const pb of prevDs.buses) {
          if (!pb) continue;
          const gk = `${pb.route}_${pb.dir}_${pb.firstSeq}`;
          (prevGroups[gk] || (prevGroups[gk] = [])).push(pb);
        }
        const currGroups = {};
        for (const b of buses) {
          const gk = `${b.route}_${b.dir}_${b.firstSeq}`;
          (currGroups[gk] || (currGroups[gk] = [])).push(b);
        }
        for (const gk of Object.keys(currGroups)) {
          const cList = currGroups[gk].slice().sort((a, b) => (a.firstTs || 0) - (b.firstTs || 0));
          const pList = (prevGroups[gk] || []).slice().sort((a, b) => (a.firstTs || 0) - (b.firstTs || 0));
          if (!pList.length) continue;
          const used = new Set();
          for (const b of cList) {
            let best = null, bestErr = Infinity;
            for (const pb of pList) {
              if (used.has(pb)) continue;
              const bTs = Number(b.firstTs), pTs = Number(pb.firstTs);
              const slipMs = (Number.isFinite(bTs) && Number.isFinite(pTs)) ? (bTs - pTs) : NaN;
              if (Number.isFinite(slipMs)) {
                // Physical continuity window: bus either kept ETA (~0 slip), sped up slightly (-45s), or slipped later (+elapsed+95s)
                if (slipMs < -45000 || slipMs > elapsedMs + 95000) continue;
                const err = Math.abs(slipMs);
                if (err < bestErr) { bestErr = err; best = pb; }
              } else {
                const pd = Number(pb.diff);
                if (!Number.isFinite(pd)) continue;
                const err = Math.abs((b.diff - pd) * 60000);
                if (err < bestErr) { bestErr = err; best = pb; }
              }
            }
            if (!best) continue;
            used.add(best);
            if (!(b.diff >= 1)) continue;
            const pd = Number(best.diff);
            const dd = Number.isFinite(pd) ? (b.diff - pd) : 0;
            if (!(dd >= 0) || dd > 1.5) continue;
            const bTs = Number(b.firstTs), pTs = Number(best.firstTs);
            if (Number.isFinite(bTs) && Number.isFinite(pTs)) {
              const slipMs = bTs - pTs;
              if (slipMs < Math.max(25000, elapsedMs * 0.65) || slipMs > elapsedMs + 95000) continue;
            }
            b.slow = true;
            b.stalled = true;
          }
        }
      }
    }

    const isLive = !!opts.isLive;
    const trafficSummary = opts.trafficInfo !== undefined ? opts.trafficInfo : (opts.trafficSummary !== undefined ? opts.trafficSummary : null);
    const tdTraffic = computeTdTraffic(trafficSummary);
    if (tdTraffic && tdTraffic.tdSlowZones.length) {
      for (const z of tdTraffic.tdSlowZones) {
        const zkey = `${z.route}|${z.dir}|${z.segStart}|${z.segEnd}`;
        if (zoneKeys.has(zkey)) continue;
        zoneKeys.add(zkey);
        slowZones.push(z);
      }
    }
    return {
      polledMs: nowMs,
      polledAt: `${isLive ? 'Live' : 'Snapshot'} · ${hktHHMM(nowMs)} HKT`,
      isLive,
      slowZones,
      buses,
      tdTraffic,
      trafficSummary
    };
  }

  async function fetchTrafficSummary(fetchFn, externalSignal, timeoutMs) {
    const AC = typeof AbortController === 'function' ? AbortController : null;
    const ctl = AC ? new AC() : null;
    let timer = null;
    const onAbort = () => { try { ctl && ctl.abort(); } catch (_) {} };
    if (externalSignal && externalSignal.addEventListener) {
      if (externalSignal.aborted) onAbort();
      else externalSignal.addEventListener('abort', onAbort, { once: true });
    }
    if (ctl) timer = setTimeout(() => { try { ctl.abort(); } catch (_) {} }, timeoutMs);
    try {
      const opts = { cache: 'no-store' };
      const sig = ctl ? ctl.signal : externalSignal;
      if (sig) opts.signal = sig;
      const res = await fetchFn('https://resource.data.one.gov.hk/td/traffic-detectors/irnAvgSpeed-all.xml', opts);
      if (!res || !res.ok) return null;
      const xml = await res.text();
      return parseTrafficXml(xml);
    } catch (_) {
      return null;
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal && externalSignal.removeEventListener) externalSignal.removeEventListener('abort', onAbort);
    }
  }

  // Poll all 47 stops in parallel + best-effort TD real-time traffic summary
  async function fetchLiveDataset(opts = {}) {
    const fetchFn = opts.fetch || (typeof fetch === 'function' ? fetch : null);
    if (!fetchFn) throw new Error('Live fetch unavailable');
    const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
    const timeoutMs = Number.isFinite(opts.timeoutMs) ? opts.timeoutMs : 9000;
    const AC = typeof AbortController === 'function' ? AbortController : null;
    const ctl = AC ? new AC() : null;
    let timedOut = false;
    let timer = null;
    const ext = opts.signal;
    const onExtAbort = () => { try { ctl && ctl.abort(); } catch (_) {} };
    if (ext && ext.addEventListener) {
      if (ext.aborted) onExtAbort();
      else ext.addEventListener('abort', onExtAbort, { once: true });
    }
    if (ctl) timer = setTimeout(() => { timedOut = true; try { ctl.abort(); } catch (_) {} }, timeoutMs);
    const signal = ctl ? ctl.signal : ext;
    const fetchOpts = { cache: 'no-store' };
    if (signal) fetchOpts.signal = signal;

    try {
      const tasks = [];
      for (const lane of LANES) {
        for (let s = 1; s <= lane.count; s++) {
          const url = `https://data.etagmb.gov.hk/eta/route-stop/${lane.rid}/${lane.rseq}/${s}`;
          tasks.push((async () => {
            const res = await fetchFn(url, fetchOpts);
            if (!res || !res.ok) throw new Error(`Live feed HTTP ${res ? res.status : 'ERR'} (${lane.route} seq ${s})`);
            const json = await res.json();
            const etas = (json && json.data && Array.isArray(json.data.eta)) ? json.data.eta : [];
            const genMs = json && json.generated_timestamp ? Date.parse(json.generated_timestamp) : NaN;
            return { route: lane.route, dir: lane.dir, rseq: lane.rseq, sseq: s, genMs: Number.isFinite(genMs) ? genMs : null, etas };
          })());
        }
      }
      const trafficPromise = fetchTrafficSummary(
        fetchFn, signal, Number.isFinite(opts.trafficTimeoutMs) ? opts.trafficTimeoutMs : 2500
      );
      const results = await Promise.all(tasks);
      const trafficSummary = await trafficPromise;
      const ds = parseSweepResults(results, {
        nowMs, prevDataset: opts.prevDataset, trafficInfo: trafficSummary, isLive: true
      });
      return ds;
    } catch (err) {
      try { if (ctl) ctl.abort(); } catch (_) {}
      if (timedOut) throw new Error('Live feed timed out');
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
      if (ext && ext.removeEventListener) ext.removeEventListener('abort', onExtAbort);
    }
  }

  // Compute ETA & confidence for ANY bus relative to ANY target stop (route, dir, stopIdx)
  function evaluateBusForStop(bus, targetRoute, targetDir, targetIdx, tdTraffic) {
    if (!bus || bus.route !== targetRoute) return null;
    const targetKey = laneKey(targetRoute, targetDir);
    const busKey = laneKey(bus.route, bus.dir);
    const targetStops = STOPS[targetKey];
    const busStops = STOPS[busKey];
    if (!targetStops || !busStops) return null;
    const tIdx = clamp(Number(targetIdx) || 0, 0, targetStops.length - 1);
    const targetName = targetStops[tIdx].short;

    function obsMinutes(o) {
      if (o && Number.isFinite(Number(o.remMin))) return Math.max(0, Number(o.remMin));
      return Math.max(0, Number(o && o.diff) || 0);
    }

    // Same direction & upstream of target stop -> Direct GPS!
    if (bus.dir === targetDir && bus.pos <= tIdx) {
      const obsList = Array.isArray(bus.observations) ? bus.observations : [];
      let mins;
      if (obsList.length) {
        const exact = obsList.find(o => o && Number(o.seq) === tIdx + 1 && (Number.isFinite(Number(o.remMin)) || Number.isFinite(Number(o.diff))));
        if (exact) {
          mins = obsMinutes(exact);
        } else {
          let anchor = null;
          for (const o of obsList) {
            if (!o || !Number.isFinite(Number(o.seq)) || (!Number.isFinite(Number(o.remMin)) && !Number.isFinite(Number(o.diff)))) continue;
            if (Number(o.seq) <= tIdx + 1 && (!anchor || Number(o.seq) > Number(anchor.seq))) anchor = o;
          }
          if (anchor) {
            mins = obsMinutes(anchor) + driveMinutes(busKey, Number(anchor.seq) - 1, tIdx, tdTraffic);
          } else {
            mins = driveMinutes(busKey, bus.pos, tIdx, tdTraffic);
          }
        }
      } else {
        mins = driveMinutes(busKey, bus.pos, tIdx, tdTraffic);
      }
      // Scope GPS slowness strictly to segments upstream of target stop (never let downstream jams pollute upstream stops)
      const isSlowUpstream = !!bus.stalled || (Array.isArray(bus.gpsSlowZones)
        ? bus.gpsSlowZones.some(z => z.segStart < tIdx && z.segEnd > bus.pos)
        : !!bus.slow);
      const stopsAway = Math.max(1, tIdx - Math.floor(bus.pos));
      const rounded = Math.round(mins);
      const conf = bus.bunched ? 'med' : (isSlowUpstream ? 'med' : 'high');
      const confLabel = bus.stalled
        ? ('Medium · Stuck' + (bus.bunched ? ' + Bunched' : ''))
        : (bus.bunched ? 'Medium · Bunched' : (isSlowUpstream ? 'Medium · Slow' : 'High'));
      const etaLabel = rounded <= 0 ? 'Arriving' : (conf === 'high' ? `${rounded} min` : `~${Math.max(1, rounded - 1)}–${rounded + 1} min`);
      const shortEta = rounded <= 0 ? 'Arriving' : (conf === 'high' ? `${rounded}m` : `~${Math.max(1, rounded - 1)}–${rounded + 1}m`);
      const tdDelay = tdDelayBetween(busKey, bus.pos, tIdx, tdTraffic);
      const hasDelay = tdDelay.level === 'warn' || tdDelay.level === 'jam';
      const delayLevel = hasDelay ? tdDelay.level : null;
      const delayTag = hasDelay
        ? `+${Math.max(1, Math.round(tdDelay.extraMin))}m ${/tunnel/i.test(tdDelay.label) ? 'tunnel' : 'traffic'}`
        : null;
      const why = bus.stalled
        ? `Bus appears stuck in traffic — ETA has not dropped (${stopsAway} stop${stopsAway > 1 ? 's' : ''} from ${targetName})`
        : (bus.bunched
          ? `Confirmed on the way (${stopsAway} stop${stopsAway > 1 ? 's' : ''} away), running closely with another minibus`
          : (isSlowUpstream
            ? `Confirmed on the way (${stopsAway} stop${stopsAway > 1 ? 's' : ''} away), moving through slower traffic`
            : `Already on your side of the road — ${stopsAway} stop${stopsAway > 1 ? 's' : ''} from ${targetName}`));
      return {
        bus, role: 'direct', sortMin: mins, etaLabel, shortEta, conf, confLabel,
        delayLevel, delayTag,
        where: bus.where, why, stopsAway, bunched: !!bus.bunched, slow: isSlowUpstream, stalled: !!bus.stalled
      };
    }

    // Opposite direction -> Turnaround extrapolation anchored to live eGMB terminus GPS ETA when observed
    if (bus.dir !== targetDir) {
      const obsList = Array.isArray(bus.observations) ? bus.observations : [];
      let furthestObs = null;
      for (const o of obsList) {
        if (!o || !Number.isFinite(Number(o.seq)) || (!Number.isFinite(Number(o.remMin)) && !Number.isFinite(Number(o.diff)))) continue;
        if (!furthestObs || Number(o.seq) > Number(furthestObs.seq)) furthestObs = o;
      }
      const d1 = tdDelayBetween(busKey, bus.pos, busStops.length - 1, tdTraffic);
      const d2 = tdDelayBetween(targetKey, 0, tIdx, tdTraffic);
      const toTerm = furthestObs
        ? obsMinutes(furthestObs) + driveMinutes(busKey, Number(furthestObs.seq) - 1, busStops.length - 1, tdTraffic)
        : driveMinutes(busKey, bus.pos, busStops.length - 1, tdTraffic);
      const fromTermToTarget = driveMinutes(targetKey, 0, tIdx, tdTraffic);
      const isSlowTurn = !!bus.stalled || (Array.isArray(bus.gpsSlowZones) ? bus.gpsSlowZones.length > 0 : !!bus.slow);
      const lo = Math.max(2, Math.round(toTerm + 1 + fromTermToTarget));
      const hi = Math.max(lo + 2, Math.round(toTerm + 4 + fromTermToTarget + (isSlowTurn ? 1.5 : 0)));
      const termName = targetStops[0].short;
      const conf = (bus.bunched || isSlowTurn || bus.stalled) ? 'low' : 'med';
      const confLabel = bus.stalled
        ? ('Low · Stuck' + (bus.bunched ? ' + Bunched' : ''))
        : (bus.bunched ? 'Low · Bunched' : (isSlowTurn ? 'Low · Slow' : 'Medium'));
      const toTermMin = Math.max(1, Math.round(toTerm));
      const tdDelay = {
        extraMin: d1.extraMin + d2.extraMin,
        level: (d2.extraMin > d1.extraMin ? d2.level : d1.level),
        label: (d2.extraMin > d1.extraMin ? d2.label : d1.label)
      };
      const rankLv = { ok: 0, warn: 1, jam: 2 };
      if (rankLv[d2.level] > rankLv[d1.level]) { tdDelay.level = d2.level; tdDelay.label = d2.label || d1.label; }
      else if (rankLv[d1.level] > rankLv[d2.level]) { tdDelay.level = d1.level; tdDelay.label = d1.label || d2.label; }
      const hasDelay = tdDelay.level === 'warn' || tdDelay.level === 'jam';
      const delayLevel = hasDelay ? tdDelay.level : null;
      const delayTag = hasDelay
        ? `+${Math.max(1, Math.round(tdDelay.extraMin))}m ${/tunnel/i.test(tdDelay.label) ? 'tunnel' : 'traffic'}`
        : null;
      const why = bus.stalled
        ? `Bus appears stuck in traffic — ETA has not dropped; reaches ${termName} in ~${toTermMin} min before turning around`
        : (bus.bunched
          ? `Bunched pair heading to ${termName} (${toTermMin} min) before turning around — expect a longer gap after them`
          : `Reaches ${termName} in ~${toTermMin} min, then turns around (+1–4 min driver break)`);
      return {
        bus, role: 'turnaround', sortMin: (lo + hi) / 2, etaLabel: `~${lo}–${hi} min`, shortEta: `~${lo}–${hi}m`, conf, confLabel,
        delayLevel, delayTag,
        where: bus.where, why, bunched: !!bus.bunched, slow: isSlowTurn, stalled: !!bus.stalled
      };
    }

    // Same direction but already past target stop -> Full loop back around (anchored to live end-of-lane GPS ETA)
    if (bus.dir === targetDir && bus.pos > tIdx) {
      const obsList = Array.isArray(bus.observations) ? bus.observations : [];
      let furthestObs = null;
      for (const o of obsList) {
        if (!o || !Number.isFinite(Number(o.seq)) || (!Number.isFinite(Number(o.remMin)) && !Number.isFinite(Number(o.diff)))) continue;
        if (!furthestObs || Number(o.seq) > Number(furthestObs.seq)) furthestObs = o;
      }
      const toEnd = furthestObs
        ? obsMinutes(furthestObs) + driveMinutes(busKey, Number(furthestObs.seq) - 1, busStops.length - 1, tdTraffic)
        : driveMinutes(busKey, bus.pos, busStops.length - 1, tdTraffic);
      const oppKey = laneKey(targetRoute, targetDir === 'out' ? 'in' : 'out');
      const oppStops = STOPS[oppKey];
      const retTrip = oppStops ? driveMinutes(oppKey, 0, oppStops.length - 1, tdTraffic) : 0;
      const fromTermToTarget = driveMinutes(targetKey, 0, tIdx, tdTraffic);
      const lo = Math.max(8, Math.round(toEnd + retTrip + fromTermToTarget + 2));
      const hi = Math.max(lo + 4, Math.round(toEnd + retTrip + fromTermToTarget + 7));
      const endName = busStops[busStops.length - 1].short;
      const termName = targetStops[0].short;
      const dRet = oppStops ? tdDelayBetween(oppKey, 0, oppStops.length - 1, tdTraffic) : { extraMin: 0, level: 'ok', label: '' };
      const hasLoopJam = dRet.level === 'jam';
      return {
        bus, role: 'loop', sortMin: (lo + hi) / 2, etaLabel: `~${lo}–${hi} min`, shortEta: `~${lo}–${hi}m`,
        conf: 'loop', confLabel: 'Full loop',
        delayLevel: hasLoopJam ? 'jam' : null,
        delayTag: hasLoopJam ? `+${Math.max(1, Math.round(dRet.extraMin))}m ${/tunnel/i.test(dRet.label) ? 'tunnel' : 'traffic'}` : null,
        where: bus.where,
        why: `${bus.dir === 'out' ? 'Outbound' : 'Return'} (~${Math.max(1, Math.round(toEnd))} min to ${endName}), then returns via ${termName}`,
        bunched: !!bus.bunched, slow: !!bus.slow, stalled: !!bus.stalled
      };
    }

    return null;
  }

  function getStopArrivals(dataset, route, dir, stopIdx) {
    const list = dataset && Array.isArray(dataset.buses) ? dataset.buses : [];
    const tdTraffic = dataset && dataset.tdTraffic ? dataset.tdTraffic : null;
    return list
      .map(b => evaluateBusForStop(b, route, dir, stopIdx, tdTraffic))
      .filter(Boolean)
      .sort((a, b) => a.sortMin - b.sortMin);
  }

  function getRouteAlert(dataset, route, dir, stopIdx) {
    const ds = dataset || {};
    const arr = getStopArrivals(ds, route, dir, stopIdx);
    const direct = arr.filter(x => x.role === 'direct');
    const turn = arr.filter(x => x.role === 'turnaround');
    const bunchedCount = arr.filter(x => x.bunched).length;
    const key = laneKey(route, dir);
    const stopList = STOPS[key] || [];
    const termName = stopList.length ? stopList[0].short : '';
    const routeZones = (Array.isArray(ds.slowZones) ? ds.slowZones : [])
      .filter(z => z && z.route === route && z.dir === dir && Number(z.segStart) < stopIdx);
    const zonePlace = routeZones.length && routeZones[0].place ? routeZones[0].place : '';
    const loop = arr.filter(x => x.role === 'loop');
    const tdCorridor = (ds.tdTraffic && ds.tdTraffic.routeCorridors && ds.tdTraffic.routeCorridors[route]) || null;
    const nextEta = arr.length ? arr[0].etaLabel : 'none';
    const statusText = tdCorridor && tdCorridor.level !== 'ok'
      ? tdCorridor.text
      : (arr.some(x => x.stalled)
        ? 'Stuck in traffic'
        : (bunchedCount >= 2 ? 'Bus bunching' : (arr.length ? `Next ${nextEta}` : 'No GPS buses')));
    const extras = {
      fleetCount: arr.length,
      counts: { direct: direct.length, turnaround: turn.length, loop: loop.length },
      tdCorridor,
      statusText
    };

    if (direct.length === 0) {
      if (turn.length > 0) {
        const nearTerm = driveMinutes(key, 0, stopIdx) <= 4.0;
        return {
          kind: 'warn',
          title: `No bus on this side yet — next bus is still turning around`,
          body: nearTerm
            ? `Next confirmed GPS bus is heading back to ${termName} first (${turn[0].etaLabel} estimated). Buses waiting at ${termName} only appear on GPS after departing.`
            : `Next confirmed GPS bus is heading back to ${termName} first (${turn[0].etaLabel} estimated).`,
          shortBody: nearTerm
            ? `Next returning bus estimates ${turn[0].etaLabel}; a bus staged at ${termName} appears only after departing.`
            : `Next confirmed returning bus estimates ${turn[0].etaLabel} after turning around.`,
          ...extras
        };
      }
      if (loop.length > 0) {
        return {
          kind: 'warn',
          title: `All active buses have passed your stop`,
          body: `Next confirmed GPS bus estimates ${loop[0].etaLabel} after completing the full loop.`,
          shortBody: `Next confirmed bus is completing the full loop (${loop[0].etaLabel}).`,
          ...extras
        };
      }
      return {
        kind: 'warn',
        title: `No live GPS buses currently detected`,
        body: `Wait time is uncertain right now — check back in 30 seconds.`,
        shortBody: `Check back in 30 seconds for a fresh GPS sweep.`,
        ...extras
      };
    }

    if (arr.some(x => x.stalled)) {
      return {
        kind: 'warn',
        title: 'Minibus appears stuck in traffic',
        body: `A GPS minibus heading your way has not moved closer between sweeps — traffic may be jammed. Next confirmed bus estimates ${direct[0].etaLabel}.`,
        shortBody: `Minibus appears stuck in traffic — ETA has not dropped.`,
        ...extras
      };
    }

    if (bunchedCount >= 2) {
      const hasSlow = arr.some(x => x.slow);
      const slowZone = routeZones[0];
      let title = 'Rush-hour bus bunching detected';
      if (hasSlow) {
        if (slowZone && zonePlace) title = `Rush-hour bunching + slow traffic near ${zonePlace}`;
        else if (Array.isArray(ds.slowZones) && ds.slowZones.length) title = `Rush-hour bunching + slower traffic ahead`;
      }
      return {
        kind: 'warn',
        title,
        body: `Catch the ${direct[0].etaLabel} bus if you can! Later buses are bunched ~30s apart with a noticeably longer empty gap behind them.`,
        shortBody: `Catch the ${direct[0].etaLabel} bus — later buses are bunched closely with a longer gap after.`,
        ...extras
      };
    }

    if (routeZones.length > 0) {
      const z = routeZones[0];
      return {
        kind: 'warn',
        title: zonePlace ? `Slow traffic near ${zonePlace}` : `Slow traffic ahead`,
        body: `${direct.length} GPS bus${direct.length > 1 ? 'es' : ''} heading your way, but live stop-to-stop timing shows a slow stretch.`,
        shortBody: z.label || `Slow traffic ahead for the next bus.`,
        ...extras
      };
    }

    return {
      kind: 'ok',
      title: `Running normally`,
      body: `${direct.length} GPS bus${direct.length > 1 ? 'es' : ''} currently heading your way, plus ${turn.length} returning to turn around.`,
      shortBody: `${direct.length} GPS bus${direct.length > 1 ? 'es' : ''} currently heading your way.`,
      ...extras
    };
  }

  // Track observed minibus bay arrivals at termini across sweeps (12-min expiry)
  function updateTerminusMemory(prevMemory, prevDataset, currDataset, nowMs) {
    const now = Number.isFinite(nowMs) ? nowMs : Date.now();
    const TTL_MS = 12 * 60000;
    const prev = prevMemory && typeof prevMemory === 'object' ? prevMemory : {};
    const curr = currDataset || {};
    const currBuses = Array.isArray(curr.buses) ? curr.buses : [];
    const prevBuses = prevDataset && Array.isArray(prevDataset.buses) ? prevDataset.buses : [];
    const out = {};

    // Carry forward unexpired entries, clearing immediately on a departing bus
    for (const k of Object.keys(prev)) {
      const e = prev[k];
      if (!e || !Number.isFinite(e.arrivedMs)) continue;
      if (now - e.arrivedMs > TTL_MS || e.arrivedMs > now + 60000) continue;
      const departing = currBuses.some(b => b && b.route === e.route && b.dir === e.forDir &&
        Number.isFinite(Number(b.pos)) && Number(b.pos) <= 3.5);
      if (departing) continue;
      out[k] = e;
    }

    // Only infer new bay arrivals from a consecutive recent sweep (<= 180s gap)
    if (!prevDataset || !Number.isFinite(prevDataset.polledMs)) return out;
    const gapMs = now - prevDataset.polledMs;
    if (gapMs < 0 || gapMs > 180000) return out;

    // Positional-rank bus IDs renumber when the leading bus disappears, so compare terminal-zone counts per lane
    for (const lane of LANES) {
      const bStops = STOPS[laneKey(lane.route, lane.dir)];
      if (!bStops || bStops.length < 2) continue;
      const lastIdx = bStops.length - 1;
      const zoneStart = lastIdx - 1.2;
      const prevNear = prevBuses.filter(b => b && b.route === lane.route && b.dir === lane.dir &&
        Number.isFinite(Number(b.pos)) && Number(b.pos) >= zoneStart).length;
      if (!prevNear) continue;
      const currNear = currBuses.filter(b => b && b.route === lane.route && b.dir === lane.dir &&
        Number.isFinite(Number(b.pos)) && Number(b.pos) >= zoneStart - 0.35).length;
      if (currNear >= prevNear) continue;
      const forDir = lane.dir === 'out' ? 'in' : 'out';
      const mk = `${lane.route}_${forDir}`;
      if (out[mk]) continue;
      const departing = currBuses.some(b => b && b.route === lane.route && b.dir === forDir &&
        Number.isFinite(Number(b.pos)) && Number(b.pos) <= 3.5);
      if (departing) continue;
      const lastStop = bStops[lastIdx];
      out[mk] = {
        route: lane.route, forDir, place: lastStop.name,
        lat: lastStop.lat, lon: lastStop.lon, arrivedMs: now
      };
    }
    return out;
  }

  function getTerminusBay(dataset, route, forDir, nowMs) {
    const mem = dataset && dataset.terminusMemory;
    if (!mem || typeof mem !== 'object') return null;
    const e = mem[`${route}_${forDir}`];
    if (!e || !e.place || !Number.isFinite(Number(e.arrivedMs))) return null;
    const dsPolled = dataset && Number.isFinite(Number(dataset.polledMs)) ? Number(dataset.polledMs) : NaN;
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : (Number.isFinite(dsPolled) ? dsPolled : Date.now());
    const arrivedMs = Number(e.arrivedMs);
    if (now - arrivedMs > 12 * 60000 || arrivedMs > now + 60000) return null;
    const place = String(e.place);
    const lat = Number(e.lat), lon = Number(e.lon);
    return {
      route: e.route || route,
      forDir: e.forDir || forDir,
      place,
      placeShort: place.replace(/\s+Terminus$/i, ''),
      lat, lon,
      validLL: Number.isFinite(lat) && Number.isFinite(lon),
      arrivedMs,
      agoMin: Math.max(0, Math.round((now - arrivedMs) / 60000))
    };
  }

  // Find closest stop on the opposite direction of the same route
  function findOppositeStopIdx(route, fromDir, fromIdx) {
    const fromList = STOPS[laneKey(route, fromDir)];
    const toList = STOPS[laneKey(route, fromDir === 'out' ? 'in' : 'out')];
    if (!fromList || !toList) return 0;
    const src = fromList[clamp(Number(fromIdx) || 0, 0, fromList.length - 1)] || fromList[0];
    let bestIdx = 0, bestDist = Infinity;
    toList.forEach((s, i) => {
      const d = Math.hypot(s.lat - src.lat, s.lon - src.lon);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    });
    return bestIdx;
  }

  // Find the matching boarding stop on the companion route (58 <-> 69X) at the same area.
  // Excludes alight-only final termini; returns null when the other route does not serve the area.
  function findCompanionStop(route, dir, idx) {
    if (route !== '69X' && route !== '58') return null;
    const otherRoute = route === '69X' ? '58' : '69X';
    const srcList = STOPS[laneKey(route, dir)];
    if (!srcList) return null;
    const si = clamp(Number(idx) || 0, 0, srcList.length - 1);
    if (si >= srcList.length - 1) return null;
    const srcStop = srcList[si];
    if (!srcStop) return null;

    // Priority 1: Home stop pair (Cyberport Rd Phase 2)
    if (route === '69X' && dir === 'out' && si === 3) return { route: '58', dir: 'out', idx: 4 };
    if (route === '58' && dir === 'out' && si === 4) return { route: '69X', dir: 'out', idx: 3 };

    const dirs = ['out', 'in'];
    // Priority 2: Exact stop ID match
    for (const d of dirs) {
      const list = STOPS[laneKey(otherRoute, d)];
      if (!list) continue;
      for (let i = 0; i < list.length - 1; i++) {
        if (list[i].id === srcStop.id) return { route: otherRoute, dir: d, idx: i };
      }
    }

    // Priority 3: Nearest physical stop within ~200m (0.0018 deg at this latitude)
    const cosLat = Math.cos(srcStop.lat * Math.PI / 180);
    let best = null;
    let bestDist = Infinity;
    for (const d of dirs) {
      const list = STOPS[laneKey(otherRoute, d)];
      if (!list) continue;
      for (let i = 0; i < list.length - 1; i++) {
        const s = list[i];
        const dist = Math.hypot(s.lat - srcStop.lat, (s.lon - srcStop.lon) * cosLat);
        if (dist <= 0.0018 && dist < bestDist) {
          bestDist = dist;
          best = { route: otherRoute, dir: d, idx: i };
        }
      }
    }
    return best;
  }

  // Built-in deterministic rush-hour fixture for ?demo=1 offline/CI verification only.
  // Every bus pos is an exact 0-based fractional stop index.
  function getDemoDataset(nowMs) {
    const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
    const g0 = STOP_GEOM_IDX['58_2'][8];
    const g1 = STOP_GEOM_IDX['58_2'][9];
    const zoneCoords = ROAD_GEOM['58_2'].slice(g0, g1 + 1);
    const demoTrafficSummary = { date: '2026-12-27', time: '18:25:00', avgKmh: 34.2, validCount: 412, segments: {
      '1060': 52, '2404': 52, '2568': 52, '2730': 52, '3110': 52, '3712': 52, '3722': 52, '4368': 52,
      '1062': 52, '5120': 52, '5121': 52, '5127': 52, '5216': 52, '5280': 52,
      '1700': 18, '1881': 18, '3498': 18
    } };
    const demoDataset = {
      polledMs: ms,
      polledAt: 'Demo fixture · 18:25 HKT',
      isLive: true,
      slowZones: [{
        route: '58', dir: 'in', segStart: 8, segEnd: 9, place: 'Tin Wan',
        speedKmh: 18, extraMin: 2, level: 'warn',
        label: 'Slow traffic near Tin Wan (~2 min extra)',
        coords: zoneCoords
      }],
      trafficSummary: demoTrafficSummary,
      tdTraffic: computeTdTraffic(demoTrafficSummary),
      buses: [
        { id: '69X-out-1', route: '69X', dir: 'out', pos: 1.25, bunched: false, slow: false, stalled: false, firstSeq: 3, firstDiff: 1,
          where: 'Between Info Cres & Cyberport 3', raw: '69X Out · seq 3 (Cyberport 3)=1m' },
        { id: '69X-out-2', route: '69X', dir: 'out', pos: 2.35, bunched: false, slow: false, stalled: false, firstSeq: 4, firstDiff: 1,
          where: 'Approaching Cyberport Rd (Phase 2)', raw: '69X Out · seq 4 (Phase 2)=1m' },
        { id: '69X-out-3', route: '69X', dir: 'out', pos: 3.62, bunched: false, slow: false, stalled: false, firstSeq: 5, firstDiff: 0,
          where: 'Passing Cyberport Rd (Phase 2)', raw: '69X Out · seq 5 (Bel-Air Peak)=0m' },
        { id: '69X-out-4', route: '69X', dir: 'out', pos: 7.35, bunched: false, slow: false, stalled: false, firstSeq: 9, firstDiff: 0,
          where: 'Pulling into Aberdeen Terminus', raw: '69X Out · seq 9 (Aberdeen)=0m' },
        { id: '69X-out-5', route: '69X', dir: 'out', pos: 10.6, bunched: false, slow: false, stalled: false, firstSeq: 12, firstDiff: 1,
          where: 'Exiting Aberdeen Tunnel near Morrison Hill', raw: '69X Out · seq 12 (32 Morrison)=1m' },
        { id: '69X-in-1', route: '69X', dir: 'in', pos: 1.35, bunched: false, slow: false, stalled: false, firstSeq: 2, firstDiff: 2,
          where: 'Approaching Aberdeen from Aberdeen Tunnel', raw: '69X In · seq 2 (Ocean Ct)=2m' },
        { id: '69X-in-2', route: '69X', dir: 'in', pos: 4.55, bunched: false, slow: false, stalled: false, firstSeq: 6, firstDiff: 1,
          where: 'Leaving Tin Wan toward Bel-Air', raw: '69X In · seq 6 (Bel-Air Peak)=1m' },
        { id: '58-out-1', route: '58', dir: 'out', pos: 2.35, bunched: false, slow: false, stalled: false, firstSeq: 4, firstDiff: 2,
          where: 'Climbing Victoria Rd from Tin Wan', raw: '58 Out · seq 4 (Bel-Air Peak)=2m' },
        { id: '58-out-2', route: '58', dir: 'out', pos: 3.38, bunched: false, slow: false, stalled: false, firstSeq: 5, firstDiff: 1,
          where: 'Approaching Cyberport Rd (Phase 2)', raw: '58 Out · seq 5 (Phase 2)=1m' },
        { id: '58-out-3', route: '58', dir: 'out', pos: 5.55, bunched: false, slow: false, stalled: false, firstSeq: 7, firstDiff: 0,
          where: 'Passing Cyberport toward Sha Wan', raw: '58 Out · seq 7 (Cyberport)=0m' },
        { id: '58-out-4', route: '58', dir: 'out', pos: 10.65, bunched: true, slow: false, stalled: false, firstSeq: 12, firstDiff: 0,
          where: 'Passing West Island School', raw: '58 Out · seq 12 (Mt Davis)=0m' },
        { id: '58-out-5', route: '58', dir: 'out', pos: 12.08, bunched: true, slow: false, stalled: false, firstSeq: 13, firstDiff: 0,
          where: 'Approaching Catchick St (bunched pair)', raw: '58 Out · seq 13 (Catchick St)=0m' },
        { id: '58-in-1', route: '58', dir: 'in', pos: 5.4, bunched: true, slow: true, stalled: false, firstSeq: 6, firstDiff: 0,
          where: 'Leaving Cyberport (bunched pair)', raw: '58 In · seq 6 (Info Cres)=0m' },
        { id: '58-in-2', route: '58', dir: 'in', pos: 5.62, bunched: true, slow: true, stalled: false, firstSeq: 6, firstDiff: 1,
          where: 'At Info Crescent (28s behind bus ahead)', raw: '58 In · seq 6 (Info Cres)=1m' },
        { id: '58-in-3', route: '58', dir: 'in', pos: 8.15, bunched: false, slow: true, stalled: false, firstSeq: 9, firstDiff: 0,
          where: 'Passing Tin Wan toward Aberdeen', raw: '58 In · seq 9 (Bel-Air Peak)=0m → seq 10 (Tin Wan)=7m' },
        { id: '58-in-4', route: '58', dir: 'in', pos: 2.25, bunched: false, slow: true, stalled: false, firstSeq: 3, firstDiff: 3,
          where: 'Leaving Kennedy Town toward West Island', raw: '58 In · seq 3 (FYK Hosp)=3m' }
      ]
    };
    return demoDataset;
  }

  return {
    STOPS, ROAD_GEOM, SEG_MIN, LANES, STOP_GEOM_IDX, TD_SEGMENTS,
    parseSweepResults, parseTrafficXml, fetchLiveDataset,
    computeTdTraffic, tdDelayBetween,
    evaluateBusForStop, getStopArrivals, getRouteAlert, busLatLon, findOppositeStopIdx, findCompanionStop,
    updateTerminusMemory, getTerminusBay,
    getDemoDataset, laneKey
  };
})();
