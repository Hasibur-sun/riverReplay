{
const $ = id => document.getElementById(id);
const DAY = 864e5, parse = s => Date.parse(s + 'T00:00:00Z'), iso = t => new Date(t).toISOString().slice(0, 10);
const nice = (t, y) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(y && { year: 'numeric' }), timeZone: 'UTC' });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const cm = (v, dl) => Math.round((v - dl) * 100);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;

// Rows of the timeline, in downstream order
const ROUTES = {
  all: ['All gauges, by crest date', []],
  trunk: ['Brahmaputra, Jamuna, Padma', ['Noonkhawa', 'Hatia', 'Chilmari', 'Fulchari', 'Bahadurabad', 'Saghata', 'Sariakandi', 'Kazipur', 'Jagannathganj', 'Serajganj', 'Porabari', 'Mathura', 'Aricha', 'Goalondo', 'Bhagyakul', 'Mawa', 'Sureshswar', 'Chandpur']],
  north: ['Teesta, Dharla and the north-west', ['Dalia', 'Kaunia', 'Pateswari', 'Kurigram', 'Badarganj', 'Gaibandha', 'Chakrahimpur', 'Bogura', 'Shimulbari', 'Panchagarh', 'Thakurgaon', 'Dinajpur', 'Bhusirbandar', 'Phulbari', 'Mohadebpur', 'Naogaon', 'Atrai', 'Singra', 'Baghabari']],
  ganges: ['Ganges and the south-west', ['Pankha', 'Rohanpur', 'Chapai-Nawabganj', 'Rajshahi', 'Hardinge-RB', 'Talbaria', 'Gorai-RB', 'Kamarkhali', 'Hatboalia', 'Chuadanga', 'Jhikargacha', 'Sakra', 'Faridpur', 'Haridaspur', 'Madaripur', 'Barishal', 'Khulna', 'Mongla']],
  meghna: ['Surma, Kushiyara, Meghna', ['Kanaighat', 'Sylhet', 'Sunamganj', 'Amalshid', 'Sheola', 'Fenchuganj', 'Sherpur-Sylhet', 'Markuli', 'Sarighat', 'Moulvibazar', 'Manu-RB', 'Kamalganj', 'Ballah', 'Habiganj', 'Derai', 'Khaliajuri', 'Lorergorh', 'Durgapur', 'Nakuagaon', 'Jariajanjail', 'B. Baria', 'Bhairab Bazar', 'Narsingdi', 'Bayderbazar', 'Meghna Bridge', 'Cumilla', 'Debidwar', 'Chandpur']],
  dhaka: ['Rivers around Dhaka', ['Jamalpur', 'Mymensingh', 'Elasinghat', 'Taraghat', 'Jagir', 'Nayarhat', 'Kaliakoir', 'Mirpur', 'Tongi', 'Dhaka', 'Hariharpara', 'Demra', 'Lakhpur', 'Narayanganj', 'Rekabi-Bazar']],
};
let R, G, flood, obs, t, timer, map, ready = false, tags = [], district = '', route = 'trunk', byId, byName, popup;

// What the source says about one gauge on one day. Never interpolates.
function state(o, ms) {
  if (!o) return { k: 'unknown' };
  const d = iso(ms), r = o.readings.find(x => x[0] === d);
  if (o.date === d) return { k: 'crest', v: o.peak, above: o.dl != null && o.peak > o.dl };
  if (r) return { k: o.dl != null && r[1] > o.dl ? 'above' : 'below', v: r[1] };
  if (o.periods.some(p => p[0] <= d && d <= p[1])) return { k: 'above' };
  if (o.dl != null && o.peak != null && o.peak <= o.dl) return { k: 'below' };
  return { k: o.complete ? 'below' : 'unknown' };
}
const colourKey = s => s.k === 'crest' ? (s.above ? 'crest' : 'below') : s.k;
const css = v => { const p = document.createElement('i'); p.style.color = `var(--${v})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); const m = c.match(/[\d.]+/g).map(Number); return `rgb(${m.slice(0, 3).join(',')})`; };

function describe(o) {
  const st = byId.get(o.s), s = state(o, t), parts = [];
  if (s.v != null) parts.push(o.dl != null ? `${s.v.toFixed(2)} m, ${Math.abs(cm(s.v, o.dl))} cm ${s.v > o.dl ? 'above' : 'below'} danger${s.k === 'crest' ? ' (crest)' : ''}` : `${s.v.toFixed(2)} m`);
  else parts.push({ above: 'Above danger this day, level not published', below: 'Below danger this day', unknown: 'No reading for this day' }[s.k]);
  if (o.peak != null && s.k !== 'crest') parts.push(`Crest ${o.peak.toFixed(2)} m${o.dl != null ? ` (${cm(o.peak, o.dl) > 0 ? '+' : ''}${cm(o.peak, o.dl)} cm)` : ''}, ${o.date ? nice(parse(o.date)) : 'date not published'}`);
  if (o.days) parts.push(`${o.days} days above danger that season`);
  return { st, parts };
}

function drawMap() {
  if (!ready) return;
  const pts = flood.obs.map(o => { const s = byId.get(o.s); return { type: 'Feature', id: o.s, properties: { s: o.s, k: colourKey(state(o, t)) }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } }; });
  map.getSource('gauges').setData({ type: 'FeatureCollection', features: pts });
  for (const f of G.rivers) {
    let k = 'none';
    for (const id of f.properties.near) if (obs.has(id)) { k = colourKey(state(obs.get(id), t)); break; }
    if (k === 'crest') k = 'above';
    if (f.k !== k) { f.k = k; map.setFeatureState({ source: 'rivers', id: f.id }, { above: +(k === 'above'), below: +(k === 'below') }); }
  }
  placeTags();
}
function placeTags() {
  tags.forEach(m => m.remove()); tags = [];
  const used = flood.obs.filter(o => state(o, t).k !== 'unknown').map(o => { const p = map.project([byId.get(o.s).lon, byId.get(o.s).lat]); return [p.x - 5, p.y - 5, p.x + 5, p.y + 5, o.s]; });
  const W = map.getContainer().clientWidth, H = map.getContainer().clientHeight;
  const list = flood.obs.map(o => ({ o, s: state(o, t) })).filter(x => (x.s.k === 'crest' && x.s.above) || (x.s.v != null && x.s.k === 'above')).sort((a, b) => cm(b.s.v, b.o.dl) - cm(a.s.v, a.o.dl));
  for (const { o, s } of list) {
    const st = byId.get(o.s), p = map.project([st.lon, st.lat]), w = Math.max(72, st.name.length * 7.4 + 14), h = 36;
    for (const side of ['left', 'right', 'bottom-left', 'bottom-right', 'top-left', 'top-right']) {
      const right = side.endsWith('left'), dy = side.startsWith('bottom') ? -h * .62 : side.startsWith('top') ? h * .62 : 0;
      const x = right ? p.x + 14 : p.x - 14 - w, b = [x, p.y - h / 2 + dy, x + w, p.y + h / 2 + dy];
      if (b[0] < 0 || b[2] > W || b[1] < 0 || b[3] > H - 50 || used.some(u => u[4] !== o.s && u[0] < b[2] && u[2] > b[0] && u[1] < b[3] && u[3] > b[1])) continue;
      used.push(b);
      const el = document.createElement('div'); el.className = 'tag'; el.innerHTML = `${esc(st.name)}<b>+${cm(s.v, o.dl)} cm</b>`; if (!right) el.style.textAlign = 'right';
      tags.push(new maplibregl.Marker({ element: el, anchor: right ? 'left' : 'right', offset: [right ? 14 : -14, dy] }).setLngLat([st.lon, st.lat]).addTo(map));
      break;
    }
  }
}

const ALL = { top: 14, left: 14, right: 14, bottom: 48 };
const T0 = () => parse(flood.start), T1 = () => parse(flood.end);
let x, playhead;
function drawChart() {
  const box = $('chart'), W = box.clientWidth, L = 132, rowH = 26, top = 24;
  const names = route === 'all' ? d3.sort(flood.obs, o => o.date ?? '9', o => -byId.get(o.s).lat).map(o => byId.get(o.s).name) : ROUTES[route][1];
  const shown = names.map(n => byName.get(n)).filter(s => s && obs.has(s.id));
  const H = top + Math.max(1, shown.length) * rowH + 6;
  x = d3.scaleUtc([T0(), T1()], [L + 11, W - 11]);
  const svg = d3.create('svg').attr('viewBox', [0, 0, W, H]).attr('height', H).attr('role', 'img').attr('aria-label', `When each gauge crested, ${flood.title}`);
  const ticks = x.ticks(Math.max(2, Math.floor((W - L) / 110))).filter(d => d.getUTCHours() === 0);
  svg.append('g').selectAll('g').data(ticks).join('g').call(g => { g.append('line').attr('x1', x).attr('x2', x).attr('y1', top - 4).attr('y2', H).attr('stroke', 'var(--line)'); g.append('text').attr('class', 'ax').attr('x', d => Math.min(x(d), W - 20)).attr('y', 14).attr('text-anchor', 'middle').text(d3.utcFormat('%-d %b')); });
  playhead = svg.append('line').attr('y1', 18).attr('y2', H).attr('stroke', 'var(--ink)').attr('stroke-width', 2);
  if (!shown.length) svg.append('text').attr('x', 0).attr('y', top + 18).text('No gauges on these rivers for this flood.');
  const half = (x(T0() + DAY) - x(T0())) / 2, clip = v => Math.max(L + 2, Math.min(W - 2, v));
  const row = svg.append('g').selectAll('g').data(shown).join('g').attr('class', 'row').attr('transform', (d, i) => `translate(0,${top + i * rowH + rowH / 2})`).on('click', (e, s) => focusGauge(s.id));
  row.append('rect').attr('y', -rowH / 2).attr('width', W).attr('height', rowH).attr('fill', s => s.district === district ? 'var(--line)' : 'transparent').attr('opacity', .6);
  row.append('text').attr('class', 'lab').attr('dy', '.35em').attr('font-weight', s => s.district === district ? 700 : 400).text(s => s.name);
  row.each(function (s) {
    const o = obs.get(s.id), g = d3.select(this);
    if (o.complete || (o.dl != null && o.peak != null && o.peak <= o.dl)) g.append('line').attr('x1', L + 2).attr('x2', W - 2).attr('stroke', 'var(--calm)').attr('stroke-width', 1).attr('opacity', .7);
    for (const [a, b] of o.periods) if (parse(b) >= T0() && parse(a) <= T1()) g.append('rect').attr('x', clip(x(parse(a)) - half)).attr('width', Math.max(3, clip(x(parse(b)) + half) - clip(x(parse(a)) - half))).attr('y', -5).attr('height', 10).attr('fill', 'var(--pink)');
    for (const [d, v] of o.readings) if (d !== o.date) g.append('circle').attr('cx', x(parse(d))).attr('r', 4).attr('fill', v > o.dl ? 'var(--flood)' : 'var(--calm)');
    const p = o.date && parse(o.date);
    if (p && p >= T0() && p <= T1()) g.append('path').attr('transform', `translate(${x(p)},0)`).attr('d', 'M0-8 8 0 0 8-8 0Z').attr('fill', o.dl != null && o.peak <= o.dl ? 'var(--calm)' : 'var(--flood)').attr('stroke', 'var(--paper)').attr('stroke-width', 1.5);
    else if (!p && !o.readings.length) g.append('text').attr('class', 'ax').attr('x', L + 8).attr('dy', o.dl != null && o.peak <= o.dl ? '-.3em' : '.35em').text('crest date not published');
  });
  box.replaceChildren(svg.node()); movePlayhead();
}
const movePlayhead = () => playhead?.attr('x1', x(t)).attr('x2', x(t));

function drawHome() {
  const box = $('home'); box.hidden = !district; if (!district) return;
  const mine = flood.obs.filter(o => byId.get(o.s).district === district);
  let html = `<h3>${esc(district)} on ${nice(t)}</h3>`;
  if (mine.length) html += '<ul>' + mine.map(o => { const { st, parts } = describe(o); return `<li><b>${esc(st.name)}</b>, ${esc(st.river)}. ${parts.map(esc).join('. ')}.</li>`; }).join('') + '</ul>';
  else {
    const b = G.districts.find(d => d.properties.name === district).properties.bbox, c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const near = d3.least(flood.obs, o => d3.geoDistance(c, [byId.get(o.s).lon, byId.get(o.s).lat])), { st, parts } = describe(near);
    html += `<p>No gauge in ${esc(district)} has data for this flood. That doesn't mean it stayed dry. The nearest gauge, ${esc(st.name)}, is about ${Math.round(d3.geoDistance(c, [st.lon, st.lat]) * 6371)} km from its centre. ${parts.map(esc).join('. ')}.</p>`;
  }
  box.innerHTML = html;
}

function setDay(ms) {
  t = Math.max(T0(), Math.min(T1(), ms));
  $('scrub').value = Math.round((t - T0()) / DAY); $('scrub').setAttribute('aria-valuetext', nice(t, true));
  $('date').textContent = nice(t, true);
  const n = d3.rollup(flood.obs, v => v.length, o => colourKey(state(o, t))), a = (n.get('above') || 0) + (n.get('crest') || 0);
  $('tally').textContent = `${a} known above danger, ${n.get('below') || 0} below, ${n.get('unknown') || 0} unknown`;
  movePlayhead(); drawMap(); drawHome(); drawBank();
}
function play(on) {
  clearInterval(timer); timer = null;
  if (on) { if (t >= T1()) setDay(T0()); const span = (T1() - T0()) / DAY; timer = setInterval(() => t >= T1() ? play(false) : setDay(t + DAY), span > 40 ? 420 : 900); }
  $('play').textContent = on ? 'Pause' : 'Play'; $('play').setAttribute('aria-label', on ? 'Pause' : 'Play');
}
function setFlood(id) {
  flood = R.floods.find(f => f.id === id) || R.floods.find(f => f.id === '2017') || R.floods[0]; obs = new Map(flood.obs.map(o => [o.s, o]));
  play(false); popup?.remove(); route = flood.obs.length <= 20 ? 'all' : ROUTES[flood.route] ? flood.route : 'trunk'; if (district) routeForDistrict();
  $('floods').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === flood.id));
  $('headline').textContent = flood.headline; $('route').value = route; $('scrub').max = Math.round((T1() - T0()) / DAY);
  const dated = flood.obs.filter(o => o.date).length, full = flood.obs.filter(o => o.complete).length;
  $('cover').textContent = `${flood.obs.length} gauges have something on record. ${dated} have a dated crest${full ? `, and ${full} also have complete dates above danger` : ''}. The network has about ${Math.round(R.stations.length / 10) * 10} gauges with a danger or record level today.`;
  $('source').innerHTML = `Source: ${/^https?:/.test(flood.url || '') ? `<a href="${esc(flood.url)}">${esc(flood.source)}</a>` : esc(flood.source)}.${flood.id === '2022' ? ' The 17 June readings are FFWC figures <a href="https://www.thedailystar.net/environment/climate-crisis/natural-disaster/news/sunamganj-floods-have-surpassed-all-previous-records-3049551">quoted by The Daily Star</a>.' : ''}`;
  $('odd').innerHTML = flood.obs.filter(o => o.note).map(o => `<li><b>${esc(byId.get(o.s).name)}</b>: ${esc(o.note)}</li>`).join('');
  drawScene(); drawChart(); setDay(parse(flood.focus));
}
function routeForDistrict() {
  if (route === 'all') return;
  const n = Object.entries(ROUTES).map(([k, r]) => [k, r[1].filter(s => byName.get(s)?.district === district && obs.has(byName.get(s).id)).length]);
  const best = d3.greatest(n, d => d[1]); if (best[1] && !n.find(d => d[0] === route)[1]) route = best[0]; $('route').value = route;
}
function setDistrict(d) {
  district = d; routeForDistrict(); drawChart(); drawHome();
  if (!ready) return;
  map.setFilter('home', ['==', ['get', 'name'], d]);
  const f = G.districts.find(x => x.properties.name === d), b = f ? f.properties.bbox : [88, 20.7, 92.7, 26.6];
  map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: f ? 70 : ALL, maxZoom: 8.6, duration: calm ? 0 : 1200 });
}
function focusGauge(id) {
  const { st, parts } = describe(obs.get(id)); if (!ready) return;
  popup?.remove(); popup = new maplibregl.Popup({ offset: 14, maxWidth: '280px' }).setLngLat([st.lon, st.lat]).setHTML(`<b>${esc(st.name)}</b><br>${esc(st.river)}, ${esc(st.district)}<br>${parts.map(esc).join('<br>')}`).addTo(map);
}

function paint() {
  const c = Object.fromEntries(['ink', 'paper', 'flood', 'mist'].map(k => [k, css(k)]));
  // Neighbouring land is printed as a halftone, the sea as solid ink
  const n = 14, dot = document.createElement('canvas'); dot.width = dot.height = n; const g = dot.getContext('2d');
  g.fillStyle = c.ink; g.fillRect(0, 0, n, n); g.fillStyle = c.paper;
  for (const [a, b] of [[0, 0], [n, 0], [0, n], [n, n], [n / 2, n / 2]]) { g.beginPath(); g.arc(a, b, 2.5, 0, 7); g.fill(); }
  map.addImage('dots', g.getImageData(0, 0, n, n), { pixelRatio: 2 });
  const set = (l, k, v) => map.setPaintProperty(l, k, v);
  set('bg', 'background-color', c.ink); set('land', 'fill-pattern', 'dots'); set('districts', 'fill-color', c.paper);
  set('edges', 'line-color', c.mist); set('home', 'line-color', c.ink); set('halo', 'circle-color', c.flood);
  set('rivers', 'line-color', ['case', ['==', ['feature-state', 'above'], 1], c.flood, ['==', ['feature-state', 'below'], 1], c.ink, c.mist]);
  set('gauges', 'circle-color', ['match', ['get', 'k'], ['crest', 'above'], c.flood, 'below', c.ink, c.paper]);
  set('gauges', 'circle-stroke-color', ['match', ['get', 'k'], 'unknown', c.ink, c.paper]);
}
function initMap() {
  if (!self.maplibregl) throw Error('no map');
  const fc = f => ({ type: 'geojson', data: { type: 'FeatureCollection', features: f } });
  map = new maplibregl.Map({
    container: 'map', attributionControl: false, dragRotate: false, pitchWithRotate: false, scrollZoom: false, cooperativeGestures: matchMedia('(pointer:coarse)').matches, minZoom: 4.5, maxZoom: 11, maxBounds: [[80, 17], [100, 30]],
    bounds: [[88, 20.7], [92.7, 26.6]], fitBoundsOptions: { padding: ALL },
    style: { version: 8, sources: { land: fc(G.land), districts: fc(G.districts), rivers: fc(G.rivers), gauges: fc([]) }, layers: [
      { id: 'bg', type: 'background' }, { id: 'land', type: 'fill', source: 'land' }, { id: 'districts', type: 'fill', source: 'districts' },
      { id: 'edges', type: 'line', source: 'districts', paint: { 'line-width': .8 } },
      { id: 'home', type: 'line', source: 'districts', filter: ['==', ['get', 'name'], ''], paint: { 'line-width': 2.5 } },
      { id: 'rivers', type: 'line', source: 'rivers', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-width': ['interpolate', ['linear'], ['zoom'], 5, ['case', ['==', ['get', 'big'], 1], 3, 1.5], 9, ['case', ['==', ['get', 'big'], 1], 11, 5]], 'line-color-transition': { duration: 300 } } },
      { id: 'halo', type: 'circle', source: 'gauges', filter: ['==', ['get', 'k'], 'crest'], paint: { 'circle-radius': 15, 'circle-opacity': .28 } },
      { id: 'gauges', type: 'circle', source: 'gauges', layout: { 'circle-sort-key': ['match', ['get', 'k'], 'crest', 3, 'above', 2, 'below', 1, 0] }, paint: { 'circle-radius': ['match', ['get', 'k'], 'crest', 7, 'above', 5.5, 'below', 4.5, 3.5], 'circle-stroke-width': 1.5 } }] },
  });
  map.touchZoomRotate.disableRotation(); map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.on('load', () => { ready = true; paint(); drawMap(); if (district) setDistrict(district); });
  map.on('moveend', placeTags);
  map.on('click', e => { const f = map.queryRenderedFeatures([[e.point.x - 12, e.point.y - 12], [e.point.x + 12, e.point.y + 12]], { layers: ['gauges'] })[0]; if (f) focusGauge(f.properties.s); });
  map.on('mousemove', 'gauges', () => map.getCanvas().style.cursor = 'pointer'); map.on('mouseleave', 'gauges', () => map.getCanvas().style.cursor = '');
}

// ---- Halftone artwork. The pictures are plain greys; the dots are printed here, sharp at any size.
const INK = [27, 56, 155], PAPER = [244, 236, 217], dpr = () => Math.min(2, devicePixelRatio || 1);
function print(cv, img, W, H, s, ox, oy, cell) {
  const k = dpr(), w = cv.width = Math.round(W * k), h = cv.height = Math.round(H * k), g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, ox * k, oy * k, img.width * s * k, img.height * s * k);
  const d = g.getImageData(0, 0, w, h), p = d.data, f = 2 * Math.PI / (cell * k) * Math.SQRT1_2;
  const N = w + h + 2, wave = new Float32Array(2 * N); for (let i = 0; i < 2 * N; i++) wave[i] = Math.cos((i - N) * f) * .235;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const dark = 1 - p[i] / 255; let a = dark < .025 ? 0 : (dark * 1.1 - .5 - wave[x + y + N] - wave[x - y + N]) * 3.2 + .5; a = a < 0 ? 0 : a > 1 ? 1 : a;
    p[i] = PAPER[0] + (INK[0] - PAPER[0]) * a; p[i + 1] = PAPER[1] + (INK[1] - PAPER[1]) * a; p[i + 2] = PAPER[2] + (INK[2] - PAPER[2]) * a;
  }
  g.putImageData(d, 0, 0);
}
// Right bank of the river in hero.jpg, one x for every 10 pixels down
const BANK = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,584,534,500,485,489,511,548,594,645,696,742,785,821,850,873,888,897,900,896,886,872,852,829,803,774,744,712,681,649,619,589,561,536,513,492,474,460,448,440,435,433,434,438,446,455,468,483,501,521,541,565,590];
let art = {}, words = [], sceneKey = '';
const MON = d3.utcFormat('%-d %b');
const bankSize = W => W < 600 ? 10.5 : Math.max(13, Math.min(22, W / 98));   // readable from the back of a room
function drawScene() {
  const el = $('hero'), W = el.clientWidth, H = el.clientHeight; if (!art.hero || !flood) return;
  const top = el.querySelector('.sky').offsetHeight - 14, s = Math.max(W / 1600, (H - top) / 605), ox = Math.min(0, Math.max(W - 1600 * s, W / 2 - (W < 600 ? 660 : 720) * s)), oy = top - 195 * s;
  if (sceneKey !== (sceneKey = [W, H, top, dpr()].join())) print($('scene'), art.hero, W, H, s, ox, oy, 3.6);
  // Lay the crest log along the bank, justified, each line starting where the river ends
  const cv = $('bank'), k = dpr(); cv.width = W * k; cv.height = H * k;
  const g = cv.getContext('2d'), size = bankSize(W), lead = size * 1.22; g.font = `700 ${size}px Archivo, sans-serif`;
  const log = d3.sort(flood.obs.filter(o => o.date && o.dl != null && o.peak > o.dl && parse(o.date) >= T0() && parse(o.date) <= T1()), o => o.date, o => -byId.get(o.s).lat);
  const stream = log.flatMap(o => { const m = parse(o.date); return [...byId.get(o.s).name.toUpperCase().split(' '), ...MON(m).toUpperCase().split(' '), '+' + cm(o.peak, o.dl), 'CM.'].map(w => ({ w, m, n: g.measureText(w).width })); });
  words = []; if (!stream.length) return;
  const gap = g.measureText(' ').width, right = W - (W < 600 ? 12 : 24); let i = 0;
  for (let y = oy + 340 * s; y < H - 6; y += lead) {
    const iy = (y - lead * .35 - oy) / s / 10, a = Math.floor(iy), at = j => BANK[Math.max(0, Math.min(79, j))];
    const left = Math.max(12, ox + Math.max(at(a - 1), at(a), at(a + 1), at(a + 2)) * s + (W < 600 ? 12 : 22)), room = right - left; if (room < 70) continue;
    const line = []; let used = 0;
    while (line.length < 60 && used + stream[i % stream.length].n + (line.length ? gap : 0) <= room) { const q = stream[i++ % stream.length]; used += q.n + (line.length ? gap : 0); line.push(q); }
    const extra = line.length > 1 ? Math.min(gap * 4, (room - used) / (line.length - 1)) : 0; let x = line.length > 1 && extra < gap * 4 ? left : right - used - extra * Math.max(0, line.length - 1);
    for (const q of line) { words.push({ ...q, x, y }); x += q.n + gap + extra; }
  }
  drawBank();
}
function drawBank() {
  const cv = $('bank'), g = cv.getContext('2d'), k = dpr(), size = bankSize(cv.width / k); if (!words.length) { g.clearRect(0, 0, cv.width, cv.height); return; }
  g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, cv.width, cv.height); g.font = `700 ${size}px Archivo, sans-serif`; g.lineJoin = 'round'; g.lineWidth = 4;
  g.strokeStyle = `rgb(${INK})`; for (const q of words) if (q.m !== t) g.strokeText(q.w, q.x, q.y);
  g.fillStyle = css('flood'); for (const q of words) if (q.m === t) g.fillRect(q.x - 3, q.y - size * .92, q.n + 7, size * 1.2);
  for (const q of words) { g.fillStyle = q.m === t ? '#fff' : q.m < t ? `rgb(${PAPER})` : '#8496d3'; g.fillText(q.w, q.x, q.y); }
}
function drawDusk() {
  const cv = $('dusk'), W = cv.clientWidth, H = cv.clientHeight; if (!art.foot || !W) return;
  const s = Math.max(W / 1600, H / 620); print(cv, art.foot, W, H, s, Math.min(0, Math.max(W - 1600 * s, W * .62 - 1130 * s)), H - 620 * s, 3.6);
}
async function loadArt() {
  const get = async n => { const i = new Image(); i.src = `art/${n}.jpg`; await i.decode(); return i; };
  await Promise.allSettled([get('hero').then(i => art.hero = i), get('foot').then(i => art.foot = i), document.fonts?.load('700 13px Archivo')]);
  sceneKey = ''; drawScene(); drawDusk();
}

async function start(saved) {
  let geo; [R, geo] = await Promise.all(['data/replay.json', 'data/geo.json'].map(u => fetch(u).then(r => { if (!r.ok) throw Error(`${u}: ${r.status}`); return r.json(); })));
  const kind = k => geo.filter(f => f.properties.kind === k);
  G = { land: kind('land'), districts: kind('district'), rivers: kind('river') };
  byId = new Map(R.stations.map(s => [s.id, s])); byName = new Map(R.stations.map(s => [s.name, s]));
  $('floods').innerHTML = R.floods.map(f => `<button data-id="${esc(f.id)}">${esc(f.title)}</button>`).join('');
  $('route').innerHTML = Object.entries(ROUTES).map(([k, r]) => `<option value="${k}">${r[0]}</option>`).join('');
  $('district').innerHTML = '<option value="">All Bangladesh</option>' + G.districts.map(d => d.properties).sort((a, b) => a.name.localeCompare(b.name)).map(d => `<option value="${esc(d.name)}">${esc(d.name)}${d.bn ? ' ' + esc(d.bn) : ''}</option>`).join('');
  try { district = saved?.district ?? localStorage.getItem('rr-district') ?? ''; } catch { /* storage blocked */ }
  if (!G.districts.some(d => d.properties.name === district)) district = '';
  $('district').value = district;
  try { initMap(); } catch { $('mapfail').hidden = false; }
  setFlood(saved?.flood || location.hash.slice(1)); if (saved?.t) setDay(saved.t);
  $('floods').onclick = e => { const b = e.target.closest('button'); if (b) { setFlood(b.dataset.id); history.replaceState(null, '', '#' + flood.id); } };
  addEventListener('hashchange', () => setFlood(location.hash.slice(1)));
  $('scrub').oninput = e => { play(false); setDay(T0() + e.target.value * DAY); };
  $('play').onclick = () => play(!timer); $('prev').onclick = () => { play(false); setDay(t - DAY); }; $('next').onclick = () => { play(false); setDay(t + DAY); };
  $('route').onchange = e => { route = e.target.value; drawChart(); };
  $('district').onchange = e => { setDistrict(e.target.value); try { localStorage.setItem('rr-district', district); } catch { /* storage blocked */ } };
  addEventListener('keydown', e => { if (e.key === ' ' && !/BUTTON|SELECT|A/.test(e.target.tagName)) { e.preventDefault(); play(!timer); } });
  loadArt(); let aw = innerWidth, wait; addEventListener('resize', () => { if (aw === innerWidth) return; aw = innerWidth; clearTimeout(wait); wait = setTimeout(() => { drawScene(); drawDusk(); }, 120); });
  let w = 0; const ro = new ResizeObserver(() => { const n = $('chart').clientWidth; if (n !== w) { w = n; drawChart(); } }); ro.observe($('chart'));
  window.claude?.hot?.snapshot?.(() => ({ flood: flood.id, t, district }));
}
const go = d => start(d).catch(e => { $('headline').textContent = 'The flood data did not load. Reload the page to try again.'; console.error(e); });
window.claude?.hot?.ready ? window.claude.hot.ready(go) : go(window.claude?.hot?.data);
}
