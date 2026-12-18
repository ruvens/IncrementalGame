// Stilfinder – Baurecht: Grundriss zeichnen, Geschosse und Dach wählen, isometrische Hausgrafik, Bildfilter.
const ROOFS = [
  { id: 'walm',    name: 'Walmdach',    hint: 'Vier geneigte Flächen, First' },
  { id: 'zelt',    name: 'Zeltdach',    hint: 'Vier Flächen, Spitze' },
  { id: 'sattel',  name: 'Satteldach',  hint: 'Zwei Flächen, Giebel' },
  { id: 'mansard', name: 'Mansarddach', hint: 'Geknickte Flächen' },
  { id: 'pult',    name: 'Pultdach',    hint: 'Eine geneigte Fläche' },
  { id: 'flach',   name: 'Flachdach',   hint: 'Attika, begrünbar' },
];
const THUMB_PITCH = { walm: { p: 40, q: 45 }, zelt: { p: 35, q: 35 }, sattel: { p: 42, q: 42 }, mansard: { p: 30, q: 30 }, pult: { p: 15, q: 15 }, flach: { p: 0, q: 0 } };
const BAU_DEFAULT = { set: false, main: { x: 6, y: 6, l: 10, w: 10 }, wing: null, st: 2, dg: false, roofs: [], p: 45, q: 45 };

// ---------- Isometrische Hausgrafik ----------
function isoHouse(b, o = {}) {
  const col = Object.assign({ wall: '#f3efe7', roof: '#3d3632', glass: '#2f3437', door: '#7a2c1e', ground: null, line: 'rgba(0,0,0,.18)' }, o.colors || {});
  const roof = o.roof || (b.roofs && b.roofs[0]) || 'walm';
  const H = b.st * 3 + (b.dg && roof !== 'flach' ? 0.6 : 0.3);
  const faces = [];
  const rad = d => d * Math.PI / 180;
  const add = (pts, color, kind) => faces.push({ pts, color, kind });
  const boxes = [b.main, b.wing].filter(Boolean);
  for (const bx of boxes) {
    const { x, y, l, w } = bx;
    const X = x + l, Y = y + w;
    // Wände
    add([[x, y, 0], [X, y, 0], [X, y, H], [x, y, H]], col.wall, 'wall');
    add([[x, Y, 0], [X, Y, 0], [X, Y, H], [x, Y, H]], col.wall, 'wall');
    add([[x, y, 0], [x, Y, 0], [x, Y, H], [x, y, H]], col.wall, 'wall');
    add([[X, y, 0], [X, Y, 0], [X, Y, H], [X, y, H]], col.wall, 'wall');
    // Fenster auf den sichtbaren Seiten (y = Y und x = X)
    for (let s = 0; s < b.st; s++) {
      const z0 = s * 3 + 0.9, z1 = z0 + 1.5;
      const nX = Math.max(1, Math.round(l / 3.2)), nY = Math.max(1, Math.round(w / 3.2));
      for (let i = 0; i < nX; i++) {
        const cx = x + (i + 0.5) * l / nX;
        if (s === 0 && bx === b.main && i === Math.floor(nX / 2)) { add([[cx - 0.55, Y + 0.01, 0], [cx + 0.55, Y + 0.01, 0], [cx + 0.55, Y + 0.01, 2.3], [cx - 0.55, Y + 0.01, 2.3]], col.door, 'win'); continue; }
        add([[cx - 0.6, Y + 0.01, z0], [cx + 0.6, Y + 0.01, z0], [cx + 0.6, Y + 0.01, z1], [cx - 0.6, Y + 0.01, z1]], col.glass, 'win');
      }
      for (let i = 0; i < nY; i++) {
        const cy = y + (i + 0.5) * w / nY;
        add([[X + 0.01, cy - 0.6, z0], [X + 0.01, cy + 0.6, z0], [X + 0.01, cy + 0.6, z1], [X + 0.01, cy - 0.6, z1]], col.glass, 'win');
      }
    }
    roofFaces(roof, x, y, l, w, H, b.p, b.q, add, col);
  }
  // Projektion
  const c30 = Math.cos(Math.PI / 6), s30 = 0.5;
  const P = ([px, py, pz]) => [(px - py) * c30, (px + py) * s30 - pz];
  const L = norm([0.35, 0.9, 1.1]);
  const order = f => { const c = f.pts.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map(v => v / f.pts.length); return c[0] + c[1] + (f.kind === 'roof' ? 0.5 + c[2] * 0.05 : 0) + (f.kind === 'win' ? 0.02 : 0); };
  faces.forEach(f => f.o = order(f));
  faces.sort((a, b2) => a.o - b2.o);
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  const polys = faces.map(f => {
    const n = normal(f.pts); const d = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
    const lit = f.kind === 'win' ? 1 : f.kind === 'roof' ? 0.6 + 0.75 * d : 0.72 + 0.28 * d;
    const pts = f.pts.map(P); pts.forEach(([a, c]) => { minX = Math.min(minX, a); maxX = Math.max(maxX, a); minY = Math.min(minY, c); maxY = Math.max(maxY, c); });
    return `<polygon points="${pts.map(p => p.map(v => v.toFixed(2)).join(',')).join(' ')}" fill="${shade(f.color, lit)}" stroke="${col.line}" stroke-width="0.06" stroke-linejoin="round"/>`;
  });
  const pad = 2;
  const vb = [minX - pad, minY - pad, maxX - minX + 2 * pad, maxY - minY + 2 * pad].map(v => v.toFixed(1)).join(' ');
  const ground = col.ground ? `<ellipse cx="${((minX + maxX) / 2).toFixed(1)}" cy="${(maxY - 0.5).toFixed(1)}" rx="${((maxX - minX) / 2 + 1).toFixed(1)}" ry="${((maxX - minX) / 7).toFixed(1)}" fill="${col.ground}"/>` : '';
  return `<svg viewBox="${vb}" class="${o.cls || 'iso'}" role="img" aria-label="${o.label || 'Hausmodell'}">${ground}${polys.join('')}</svg>`;
}
function roofFaces(type, x, y, l, w, H, p, q, add, col) {
  const t = d => Math.tan(d * Math.PI / 180);
  const o = type === 'flach' ? 0 : 0.5; // Dachüberstand
  const x0 = x - o, y0 = y - o, x1 = x + l + o, y1 = y + w + o, L = x1 - x0, W = y1 - y0;
  const R = (pts) => add(pts, col.roof, 'roof');
  const G = (pts) => add(pts, col.wall, 'wall');
  if (type === 'flach') {
    R([[x0, y0, H + 0.4], [x1, y0, H + 0.4], [x1, y1, H + 0.4], [x0, y1, H + 0.4]]);
    G([[x0, y1, H], [x1, y1, H], [x1, y1, H + 0.4], [x0, y1, H + 0.4]]); G([[x1, y0, H], [x1, y1, H], [x1, y1, H + 0.4], [x1, y0, H + 0.4]]);
    return;
  }
  if (type === 'pult') {
    const h = W * t(Math.min(p, 25));
    R([[x0, y1, H], [x1, y1, H], [x1, y0, H + h], [x0, y0, H + h]]);
    G([[x, y, H], [x + l, y, H], [x + l, y, H + h], [x, y, H + h]]);
    G([[x + l, y + w, H], [x + l, y, H], [x + l, y, H + h * (w + o) / W]]);
    G([[x, y + w, H], [x, y, H], [x, y, H + h * (w + o) / W]]);
    return;
  }
  const alongX = L >= W;
  const short = alongX ? W : L, long = alongX ? L : W;
  if (type === 'sattel') {
    const h = short / 2 * t(p);
    if (alongX) {
      const ym = (y0 + y1) / 2;
      R([[x0, y0, H], [x1, y0, H], [x1, ym, H + h], [x0, ym, H + h]]); R([[x0, y1, H], [x1, y1, H], [x1, ym, H + h], [x0, ym, H + h]]);
      G([[x + l, y0 + o, H], [x + l, y1 - o, H], [x + l, ym, H + h - o * t(p)]]); G([[x, y0 + o, H], [x, y1 - o, H], [x, ym, H + h - o * t(p)]]);
    } else {
      const xm = (x0 + x1) / 2;
      R([[x0, y0, H], [x0, y1, H], [xm, y1, H + h], [xm, y0, H + h]]); R([[x1, y0, H], [x1, y1, H], [xm, y1, H + h], [xm, y0, H + h]]);
      G([[x0 + o, y + w, H], [x1 - o, y + w, H], [xm, y + w, H + h - o * t(p)]]); G([[x0 + o, y, H], [x1 - o, y, H], [xm, y, H + h - o * t(p)]]);
    }
    return;
  }
  if (type === 'mansard') {
    const hl = 2.6, i = hl / t(72);
    const a = [x0 + i, y0 + i, x1 - i, y1 - i];
    R([[x0, y1, H], [x1, y1, H], [a[2], a[3], H + hl], [a[0], a[3], H + hl]]);
    R([[x1, y0, H], [x1, y1, H], [a[2], a[3], H + hl], [a[2], a[1], H + hl]]);
    R([[x0, y0, H], [x1, y0, H], [a[2], a[1], H + hl], [a[0], a[1], H + hl]]);
    R([[x0, y0, H], [x0, y1, H], [a[0], a[3], H + hl], [a[0], a[1], H + hl]]);
    hip(a[0], a[1], a[2] - a[0], a[3] - a[1], H + hl, 28, 28, R);
    return;
  }
  if (type === 'zelt') { const h = short / 2 * t(p), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; pyramid(x0, y0, x1, y1, cx, cy, H, h, R); return; }
  hip(x0, y0, L, W, H, p, q, R);
}
function hip(x0, y0, L, W, H, p, q, R) {
  const t = d => Math.tan(d * Math.PI / 180);
  const x1 = x0 + L, y1 = y0 + W;
  const alongX = L >= W, short = alongX ? W : L, long = alongX ? L : W;
  const h = short / 2 * t(p);
  let ins = h / t(q);
  if (ins * 2 >= long) { pyramid(x0, y0, x1, y1, (x0 + x1) / 2, (y0 + y1) / 2, H, h, R); return; }
  if (alongX) {
    const ym = (y0 + y1) / 2, ra = [x0 + ins, ym, H + h], rb = [x1 - ins, ym, H + h];
    R([[x0, y0, H], [x1, y0, H], rb, ra]); R([[x0, y1, H], [x1, y1, H], rb, ra]);
    R([[x0, y0, H], [x0, y1, H], ra]); R([[x1, y0, H], [x1, y1, H], rb]);
  } else {
    const xm = (x0 + x1) / 2, ra = [xm, y0 + ins, H + h], rb = [xm, y1 - ins, H + h];
    R([[x0, y0, H], [x0, y1, H], rb, ra]); R([[x1, y0, H], [x1, y1, H], rb, ra]);
    R([[x0, y0, H], [x1, y0, H], ra]); R([[x0, y1, H], [x1, y1, H], rb]);
  }
}
function pyramid(x0, y0, x1, y1, cx, cy, H, h, R) {
  const A = [cx, cy, H + h];
  R([[x0, y0, H], [x1, y0, H], A]); R([[x1, y0, H], [x1, y1, H], A]); R([[x1, y1, H], [x0, y1, H], A]); R([[x0, y1, H], [x0, y0, H], A]);
}
function normal(p) {
  const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  n = norm(n); if (n[0] + n[1] + n[2] * 0.5 < 0) n = n.map(a => -a); return n;
}
function norm(v) { const m = Math.hypot(...v) || 1; return v.map(a => a / m); }
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v * f))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

// ---------- Kennzahlen & Texte ----------
function kubatur(b) {
  if (b.wing) return 'gegliedert';
  const r = Math.max(b.main.l, b.main.w) / Math.min(b.main.l, b.main.w);
  return r <= 1.3 ? 'kubisch' : 'lang';
}
const KUB = { kubisch: 'Kubisch (Kaffeemühle)', lang: 'Langgestreckt', gegliedert: 'Gegliedert (L-Form)' };
const pitchClass = p => p < 25 ? 'flach' : p <= 45 ? 'mittel' : 'steil';
function area(b) { return b.main.l * b.main.w + (b.wing ? b.wing.l * b.wing.w : 0); }
function bauSummary(b) {
  if (!b.set) return null;
  const r = b.roofs.length ? b.roofs.map(id => ROOFS.find(x => x.id === id).name).join(' oder ') : 'Dachform offen';
  const pitch = b.roofs.some(x => x !== 'flach') ? (b.roofs.includes('walm') ? ` · ${b.p}° / ${b.q}°` : ` · ${b.p}°`) : '';
  return {
    roof: r + pitch,
    floors: `${b.st} Vollgeschoss${b.st > 1 ? 'e' : ''}${b.dg ? ' + ausgebautes Dachgeschoss' : ''}`,
    body: KUB[kubatur(b)],
    size: `${fmt(b.main.l)} × ${fmt(b.main.w)} m${b.wing ? ` + Anbau ${fmt(b.wing.l)} × ${fmt(b.wing.w)} m` : ''} · ${fmt(area(b))} m² Grundfläche`,
  };
}
const fmt = v => String(Math.round(v * 10) / 10).replace('.', ',');

// ---------- Bildfilter ----------
// strikt: Dachform, Neigung, Geschosse; weich: Kubatur (nur Reihenfolge)
function bauMatch(im, b, level) {
  if (!b.set || !im.rf) return true;
  if (b.roofs.length && im.rf !== 'none') {
    if (!b.roofs.includes(im.rf)) return false;
  }
  if (level < 2 && b.roofs.length && !b.roofs.every(r => r === 'flach') && im.pt && im.pt !== 'na' && im.rf !== 'none' && im.rf !== 'flach') {
    if (im.pt !== pitchClass(b.p)) return false;
  }
  if (level < 1 && im.st && im.st !== 'na') {
    const s = im.st === '3' ? 3 : +im.st;
    if (s !== Math.min(3, b.st)) return false;
  }
  return true;
}

// ---------- Eingabe-UI ----------
function initBau(root, b, onChange) {
  const GRID = 26, U = 10; // 26 m Raster, 10 SVG-Einheiten pro Meter
  root.innerHTML = `
    <div class="bau-grid">
      <section class="bau-card plan">
        <h3><span>1</span> Grundriss zeichnen</h3>
        <p class="small">Ziehen Sie auf dem Raster ein Rechteck auf – oder ziehen Sie an der Ecke. Ein Kästchen = 1 m.</p>
        <svg id="planSvg" viewBox="0 0 ${GRID * U} ${GRID * U}" class="plan-svg" aria-label="Grundriss-Raster"></svg>
        <div class="row-btns">
          <button class="chip" id="bWing" type="button"></button>
          <button class="chip" id="bPlanReset" type="button">Zurücksetzen</button>
        </div>
        <p class="plan-info" id="planInfo"></p>
      </section>
      <section class="bau-card">
        <h3><span>2</span> Vollgeschosse</h3>
        <div class="opts floors" id="floorOpts"></div>
        <label class="toggle"><input type="checkbox" id="dg"> Dachgeschoss wird ausgebaut</label>
        <h3 class="mt"><span>3</span> Dachform laut Bebauungsplan</h3>
        <p class="small">Eine oder mehrere zulässige Formen antippen – keine Auswahl = noch offen.</p>
        <div class="opts roofs" id="roofOpts"></div>
        <div class="pitch" id="pitchBox">
          <label>Neigung Hauptflächen <b id="pV"></b><input type="range" id="p" min="5" max="70" step="1"></label>
          <label id="qWrap">Neigung Walmflächen <b id="qV"></b><input type="range" id="q" min="15" max="70" step="1"></label>
        </div>
      </section>
      <section class="bau-card preview">
        <h3>Ihr Haus</h3>
        <div id="isoBig" class="iso-big"></div>
        <dl id="bauFacts" class="facts"></dl>
      </section>
    </div>`;
  const svg = root.querySelector('#planSvg');
  let drag = null, mode = 'main';
  const snap = v => Math.round(v * 2) / 2;
  const pt = e => { const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY; const r = p.matrixTransform(svg.getScreenCTM().inverse()); return [Math.max(0, Math.min(GRID, r.x / U)), Math.max(0, Math.min(GRID, r.y / U))]; };
  function drawPlan() {
    let g = '';
    for (let i = 0; i <= GRID; i++) g += `<line x1="${i * U}" y1="0" x2="${i * U}" y2="${GRID * U}" class="${i % 5 ? 'g1' : 'g5'}"/><line x1="0" y1="${i * U}" x2="${GRID * U}" y2="${i * U}" class="${i % 5 ? 'g1' : 'g5'}"/>`;
    const rect = (r, cls, key) => `<g class="pr ${cls}" data-k="${key}"><rect x="${r.x * U}" y="${r.y * U}" width="${r.l * U}" height="${r.w * U}"/>
      <text x="${(r.x + r.l / 2) * U}" y="${(r.y + r.w / 2) * U + 4}">${fmt(r.l)} × ${fmt(r.w)}</text>
      <circle class="hd" data-k="${key}" cx="${(r.x + r.l) * U}" cy="${(r.y + r.w) * U}" r="8"/></g>`;
    svg.innerHTML = `<g>${g}</g>${rect(b.main, 'main', 'main')}${b.wing ? rect(b.wing, 'wing', 'wing') : ''}`;
    root.querySelector('#bWing').textContent = b.wing ? 'Anbau entfernen' : mode === 'wing' ? 'Jetzt Anbau aufziehen …' : '+ Anbau (L-Form)';
    root.querySelector('#planInfo').textContent = bauSummary({ ...b, set: true }).size + ' · ' + KUB[kubatur(b)];
  }
  svg.addEventListener('pointerdown', e => {
    const [px, py] = pt(e);
    const hd = e.target.closest('.hd'), body = e.target.closest('.pr');
    if (hd) drag = { k: hd.dataset.k, type: 'size' };
    else if (body && mode !== 'wing') { const r = b[body.dataset.k]; drag = { k: body.dataset.k, type: 'move', dx: px - r.x, dy: py - r.y }; }
    else { const k = mode === 'wing' ? 'wing' : 'main'; b[k] = { x: snap(px), y: snap(py), l: 1, w: 1 }; drag = { k, type: 'size' }; mode = 'main'; }
    svg.setPointerCapture(e.pointerId); e.preventDefault();
  });
  svg.addEventListener('pointermove', e => {
    if (!drag) return;
    const [px, py] = pt(e), r = b[drag.k];
    if (drag.type === 'size') { r.l = Math.max(3, snap(px - r.x)); r.w = Math.max(3, snap(py - r.y)); r.l = Math.min(r.l, GRID - r.x); r.w = Math.min(r.w, GRID - r.y); }
    else { r.x = Math.max(0, Math.min(GRID - r.l, snap(px - drag.dx))); r.y = Math.max(0, Math.min(GRID - r.w, snap(py - drag.dy))); }
    drawPlan(); update(false);
  });
  const end = () => { if (drag) { drag = null; update(true); } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  root.querySelector('#bWing').onclick = () => {
    if (b.wing) { b.wing = null; mode = 'main'; }
    else { b.wing = { x: b.main.x, y: Math.min(GRID - 5, b.main.y + b.main.w), l: Math.max(4, Math.round(b.main.l / 2)), w: 5 }; }
    drawPlan(); update(true);
  };
  root.querySelector('#bPlanReset').onclick = () => { b.main = { ...BAU_DEFAULT.main }; b.wing = null; drawPlan(); update(true); };
  // Geschosse
  const floorOpts = root.querySelector('#floorOpts');
  function drawFloors() {
    floorOpts.innerHTML = [1, 2, 3].map(n => `<button type="button" class="opt ${b.st === n ? 'on' : ''}" data-n="${n}" aria-pressed="${b.st === n}">
      ${isoHouse({ ...b, wing: null, main: { x: 0, y: 0, l: 9, w: 9 }, st: n, dg: false }, { cls: 'iso-s' })}<b>${n}</b></button>`).join('');
  }
  floorOpts.onclick = e => { const o = e.target.closest('.opt'); if (!o) return; b.st = +o.dataset.n; drawFloors(); drawRoofs(); update(true); };
  root.querySelector('#dg').onchange = e => { b.dg = e.target.checked; update(true); };
  // Dach
  const roofOpts = root.querySelector('#roofOpts');
  function drawRoofs() {
    roofOpts.innerHTML = ROOFS.map(r => `<button type="button" class="opt ${b.roofs.includes(r.id) ? 'on' : ''}" data-r="${r.id}" aria-pressed="${b.roofs.includes(r.id)}">
      ${isoHouse({ ...b, wing: null, main: { x: 0, y: 0, l: r.id === 'zelt' ? 10 : 13, w: r.id === 'zelt' ? 10 : 9 }, st: 2, dg: false, roofs: [r.id], ...THUMB_PITCH[r.id] }, { cls: 'iso-s', roof: r.id })}
      <b>${r.name}</b><small>${r.hint}</small></button>`).join('');
  }
  roofOpts.onclick = e => {
    const o = e.target.closest('.opt'); if (!o) return;
    const id = o.dataset.r; b.roofs = b.roofs.includes(id) ? b.roofs.filter(x => x !== id) : [...b.roofs, id];
    drawRoofs(); update(true);
  };
  const p = root.querySelector('#p'), q = root.querySelector('#q');
  p.value = b.p; q.value = b.q;
  p.oninput = () => { b.p = +p.value; update(false); };
  q.oninput = () => { b.q = +q.value; update(false); };
  p.onchange = q.onchange = () => { drawRoofs(); update(true); };
  root.querySelector('#dg').checked = b.dg;
  function update(commit) {
    const showPitch = b.roofs.some(r => r !== 'flach');
    root.querySelector('#pitchBox').hidden = !showPitch;
    root.querySelector('#qWrap').hidden = !b.roofs.includes('walm');
    root.querySelector('#pV').textContent = b.p + '°'; root.querySelector('#qV').textContent = b.q + '°';
    root.querySelector('#isoBig').innerHTML = isoHouse(b, { cls: 'iso-l', colors: { ground: 'rgba(120,120,110,.12)' } });
    const s = bauSummary({ ...b, set: true });
    root.querySelector('#bauFacts').innerHTML = [['Dach', s.roof], ['Geschosse', s.floors], ['Kubatur', s.body], ['Maße', s.size]]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
    onChange(b, commit);
  }
  drawPlan(); drawFloors(); drawRoofs(); update(false);
}
