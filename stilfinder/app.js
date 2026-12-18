// Stilfinder – Logik: Baurecht-Filter, adaptive Bildauswahl in drei Phasen, Profil und Lookbook.
{
const KEY = 'stilfinder.v3';
const P1_N = 24;        // Phase 1 „Orientierung“: grob alle Stile kennenlernen (3 Bilder je Stil)
// Phase 2 „Eingrenzen“ endet dynamisch, sobald die Spitzenstile feststehen – frühestens/spätestens nach:
const MIN_READY = 36, MAX_READY = 72;
// Phase 3 „Feinschliff“ endet dynamisch, sobald die Feinheiten stabil sind – frühestens/spätestens nach:
const FINE_MIN = 8, FINE_MAX = 20;
const MAX_N = 100;      // harte Obergrenze: danach ist immer Schluss
const MORE = 15;        // „Weiter wischen“ nach dem Ende: so viele Bilder zusätzlich
const STABLE_TOP = 10, STABLE_FACET = 8;
const LOOK = 3;         // Karten im Voraus auswählen und laden
const MIN_CAT_IMGS = 8; // so viele Bilder je Kategorie, bevor der Baurecht-Filter gelockert wird
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = Object.fromEntries(STYLES.map(s => [s.id, s]));
const C = Object.fromEntries(CATS.map(c => [c.id, c]));
const clamp = v => Math.max(0, Math.min(1, v));
const EXT = ['dach', 'fassade', 'fenster', 'eingang', 'garten'];

// ---------- Zustand ----------
let st = load() || fresh();
function fresh() { return { bau: JSON.parse(JSON.stringify(BAU_DEFAULT)), bauDone: false, plan: [], votes: [], used: [], bad: [] }; }
function load() { try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) s.bau = Object.assign(JSON.parse(JSON.stringify(BAU_DEFAULT)), s.bau || {}); return s; } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* voll oder gesperrt */ } }

// ---------- Bilder ----------
const ALL = (typeof IMAGES !== 'undefined' ? IMAGES : []).map(im => ({
  id: im.id, style: im.style, cat: im.cat, src: im.src, alt: im.src.replace('/736x/', '/564x/'), title: im.title || '',
  creator: im.by || 'via Pinterest', license: 'Rechte beim Urheber', link: im.link, source: 'Pinterest',
  q: im.q || 4, k: im.k || 0, rf: im.rf, pt: im.pt, st: im.st, bd: im.bd,
  f: im.l ? [im.l, im.w, im.m, im.c] : null, noise: Math.random() * 0.9,
}));
const BYID = Object.fromEntries(ALL.map(im => [im.id, im]));
let POOL = {}, LEVEL = {}, CATN = {};
function bauBoost(im) {
  const b = st.bau; if (!b.set || !im.rf) return 0;
  let x = 0;
  if (im.rf !== 'none' && b.roofs.includes(im.rf) && im.pt === pitchClass(b.p)) x += 0.8;
  if (im.bd && im.bd === kubatur(b)) x += 0.4;
  if (im.st && +im.st === Math.min(3, b.st)) x += 0.3;
  return x;
}
function poolsFor(b) {
  const pool = {}, level = {}, n = {};
  for (const c of CATS) {
    let list = [], lvl = 0;
    // Bei Dachvorgabe zeigen auch Fassadenfotos mit erkennbarer, zulässiger Dachform das Dach
    const inCat = im => im.cat === c.id || (c.id === 'dach' && b.set && b.roofs.length && im.cat === 'fassade' && im.rf && b.roofs.includes(im.rf));
    for (; lvl <= 2; lvl++) { list = ALL.filter(im => inCat(im) && bauMatch(im, b, lvl)); if (list.length >= MIN_CAT_IMGS) break; }
    level[c.id] = Math.min(lvl, 2); n[c.id] = list.length;
    for (const im of list) (pool[im.style + '|' + c.id] ||= []).push(im);
  }
  return { pool, level, n };
}
function rebuildPools() {
  ({ pool: POOL, level: LEVEL, n: CATN } = poolsFor(st.bau));
  for (const k in POOL) { POOL[k].forEach(im => im.r = im.q + im.k * 0.6 + bauBoost(im) + im.noise); POOL[k].sort((a, b) => b.r - a.r); }
  // geplante Karten verwerfen, die nicht mehr zum Baurecht passen
  st.plan = st.plan.filter(p => (POOL[p.style + '|' + p.cat] || []).some(im => im.id === p.id));
}
const need = cat => Math.min(3, CATN[cat] || 0);
const planned = () => new Set(st.plan.map(p => p.id));
function avail(style, cat, taken) {
  return (POOL[style + '|' + cat] || []).filter(im => !taken.has(im.id));
}

// Bilder vorladen (Pinterest-Hotlinks, Ersatzgröße bei Fehler)
const loaded = {}, loading = {};
function preload(img) {
  if (loading[img.id]) return loading[img.id];
  return loading[img.id] = new Promise(res => {
    const el = new Image();
    el.referrerPolicy = 'no-referrer';
    el.onload = () => { loaded[img.id] = true; res(true); };
    el.onerror = () => { if (img.alt && el.src !== img.alt) { img.src = img.alt; el.src = img.alt; } else res(false); };
    el.src = img.src;
  });
}

// ---------- Bewertung ----------
const rated = () => st.votes.filter(v => v.v !== 0);
function ranking(cat, votes = st.votes) {
  const acc = Object.fromEntries(STYLES.map(s => [s.id, { s: 0, q: 0, n: 0, love: 0, like: 0, nope: 0 }]));
  for (const v of votes) {
    if (!v.v || (cat && v.cat !== cat)) continue;
    const a = acc[v.style]; a.s += v.v; a.q += v.v * v.v; a.n++;
    if (v.v === 2) a.love++; else if (v.v === 1) a.like++; else a.nope++;
  }
  return STYLES.map(s => {
    const a = acc[s.id], aff = a.s / (a.n + 1.5);
    const vr = a.n > 1 ? Math.max(0.5, a.q / a.n - (a.s / a.n) ** 2) : 1.5; // Streuung der Urteile
    return { id: s.id, ...a, aff, se: Math.sqrt(vr / (a.n + 1.5)), pct: Math.round(clamp((aff + 1) / 3) * 100) };
  }).sort((x, y) => y.aff - x.aff || y.love - x.love);
}
function perCat() { const m = Object.fromEntries(CATS.map(c => [c.id, 0])); rated().forEach(v => m[v.cat]++); return m; }
const covered = () => { const pc = perCat(); return CATS.every(c => pc[c.id] >= need(c.id)); };
// Trennschärfe: Abstand zwischen Platz 3 und 4 in Standardfehlern – ab ca. 1 ist die Top 3 belastbar
const sepScore = (r = ranking()) => (r[2].aff - r[3].aff) / Math.hypot(r[2].se, r[3].se);
// Wie viele der letzten Bewertungen am Ergebnis nichts mehr geändert haben
function stableFor(key, max = 30) {
  const vs = rated(), now = key(vs); let k = 0;
  while (k < Math.min(max, vs.length - 1) && key(vs.slice(0, vs.length - k - 1)) === now) k++;
  return k;
}
const topKey = vs => { const r = ranking(null, vs); return r[0].id + '|' + r.slice(0, 3).map(x => x.id).sort().join(','); };
const facetKey = vs => facetPrefs(vs).map(x => x.top ? x.top.k : '-').join('|');
// Dynamisches Ende: Phase 2 endet, wenn Spitzenreiter und Top 3 stabil und klar getrennt sind;
// Phase 3 endet, wenn sich die Feinheiten nicht mehr ändern. Harte Grenzen sichern ein Ende.
function checkReady() {
  const n = rated().length;
  if (st.readyAt && n < st.readyAt) st.readyAt = 0; // nach Rücknahme
  if (st.doneAt && n < st.doneAt) st.doneAt = 0;
  if (!st.readyAt && n >= MIN_READY) {
    const stab = stableFor(topKey), sep = sepScore();
    if (n >= MAX_READY || (covered() && ((stab >= STABLE_TOP && sep >= 0.8) || stab >= STABLE_TOP + 6))) st.readyAt = n;
  }
  if (n >= MAX_N) { st.readyAt ||= n; st.doneAt ||= n; }
  if (st.readyAt && !st.doneAt) {
    const f = n - st.readyAt;
    if (f >= FINE_MAX || (f >= FINE_MIN && stableFor(facetKey) >= STABLE_FACET)) st.doneAt = n;
  }
}
const ready = () => !!st.readyAt;
function phase() { const n = rated().length; return n < P1_N ? 1 : ready() ? 3 : 2; }
function confidence() {
  const r = ranking(), sep = sepScore(r), stab = stableFor(topKey);
  if (st.doneAt && sep >= 1 && stab >= STABLE_TOP) return ['hoch', 'Ihr Profil ist klar und gut abgesichert.'];
  if (ready() && (sep >= 0.6 || stab >= STABLE_TOP)) return ['gut', 'Das Profil ist aussagekräftig.'];
  return ['vorläufig', 'Die Spitzenstile liegen eng beieinander – ein paar Bilder mehr machen das Profil sicherer.'];
}
// noch ca. so viele Bilder bis zum Profil bzw. bis zum Ende des Feinschliffs
function remaining() {
  const n = rated().length;
  if (!ready()) {
    const est = Math.max(MIN_READY - n, STABLE_TOP - (n >= P1_N ? stableFor(topKey) : 0), 1);
    return Math.min(est, MAX_READY - n);
  }
  if (st.doneAt) return 0;
  const f = n - st.readyAt;
  return Math.max(1, Math.min(FINE_MAX - f, Math.max(FINE_MIN - f, STABLE_FACET - stableFor(facetKey))));
}
function focusStyles() {
  const r = ranking();
  const f = [r[0].id, r[1].id];
  if (r[1].aff - r[2].aff < 0.15) f.push(r[2].id);
  return f;
}

// ---------- Adaptive Auswahl ----------
// Phase 1: alle Stile gleich oft, prototypische (beste) Bilder, Kategorien wechseln.
// Phase 2: die vier Spitzenstile ausgewogen gegeneinander, jede 6. Karte ein Außenseiter (Mittelwert + Unsicherheitsbonus),
//          Kategorien mit zu wenigen Bewertungen werden gezielt nachgeholt.
// Phase 3: nur noch 2–3 Spitzenstile; Bilder mit noch wenig getesteten Facetten (Licht, Wärme, Material, Charakter).
function pick() {
  const taken = new Set([...st.used, ...st.bad, ...planned()]);
  const ph = phase(), n = rated().length + st.plan.length;
  const shown = Object.fromEntries(STYLES.map(s => [s.id, 0])), shownCat = Object.fromEntries(CATS.map(c => [c.id, 0])), shownSC = {};
  for (const v of [...rated(), ...st.plan]) { shown[v.style]++; shownCat[v.cat]++; shownSC[v.style + '|' + v.cat] = (shownSC[v.style + '|' + v.cat] || 0) + 1; }
  const lastCat = (st.plan.at(-1) || st.votes.at(-1) || {}).cat;
  const has = s => CATS.some(c => avail(s, c.id, taken).length);
  const pc = perCat();
  const r = ranking(), mu = Object.fromEntries(r.map(x => [x.id, x.aff]));
  let cands = STYLES.map(s => s.id).filter(has);
  if (!cands.length) return null;
  let style, cat;
  // Kategorien, die noch zu wenig Bewertungen haben, gezielt nachholen (mit dem bestplatzierten Stil, der dort Bilder hat)
  const gap = CATS.map(c => c.id).filter(c => pc[c] + st.plan.filter(p => p.cat === c).length < need(c));
  const due = gap.length && ph === 2 && (n % 3 === 1 || rated().length >= MIN_READY - 2 * gap.length);
  if (due) {
    cat = gap.sort((a, b) => (pc[a] - need(a)) - (pc[b] - need(b)))[0];
    style = r.map(x => x.id).find(s => avail(s, cat, taken).length);
  }
  if (style) { /* schon gewählt */ }
  else if (ph === 1) {
    style = cands.sort((a, b) => shown[a] - shown[b] || Math.random() - 0.5)[0];
  } else if (ph === 2) {
    // Die vier Spitzenstile ausgewogen gegeneinander testen (die Rangfolge unter ihnen ist offen),
    // jede 6. Karte ein Außenseiter mit dem höchsten Optimismus-Wert (Mittelwert + Unsicherheitsbonus).
    const top = r.map(x => x.id).filter(has).slice(0, 4);
    const ucb = s => mu[s] + 0.9 / Math.sqrt(shown[s] + 1);
    const out = cands.filter(s => !top.includes(s));
    if (n % 6 === 5 && out.length) style = out.sort((a, b) => ucb(b) - ucb(a))[0];
    else style = (top.length ? top : cands).sort((a, b) => shown[a] - shown[b] || mu[b] - mu[a])[0];
  } else {
    const focus = focusStyles().filter(has);
    const pool = n % 10 === 9 ? r.slice(2, 5).map(x => x.id).filter(has) : focus;
    style = (pool.length ? pool : cands).sort((a, b) => shown[a] - shown[b] || Math.random() - 0.5)[0];
  }
  // Kategorie
  const cats = CATS.map(c => c.id).filter(c => avail(style, c, taken).length);
  const cscore = c => (ph === 1 ? shownCat[c] : (shownSC[style + '|' + c] || 0) + shownCat[c] / 6 - (pc[c] < need(c) ? 3 : 0))
    + (c === lastCat ? 100 : 0) + Math.random() * 0.5;
  if (!cat || !avail(style, cat, taken).length) cat = cats.sort((a, b) => cscore(a) - cscore(b))[0];
  // Bild
  const list = avail(style, cat, taken);
  let img = list[0];
  if (ph === 3) {
    const focus = new Set(focusStyles());
    const cnt = FACETS.map(() => ({}));
    for (const v of rated()) if (v.f && focus.has(v.style)) v.f.forEach((x, i) => cnt[i][x] = (cnt[i][x] || 0) + 1);
    const nov = im => (im.f ? im.f.reduce((a, x, i) => a + 1 / (1 + (cnt[i][x] || 0)), 0) : 0) + 0.15 * im.q + im.noise * 0.2;
    img = list.sort((a, b) => nov(b) - nov(a))[0];
  }
  return { id: img.id, style, cat, ph };
}
function fill() {
  while (st.plan.length < LOOK) {
    const item = pick();
    if (!item) break;
    st.plan.push(item);
    const img = BYID[item.id];
    preload(img).then(ok => {
      if (!ok) { st.bad.push(item.id); st.plan = st.plan.filter(p => p !== item); fill(); }
      if ($('swipe').hidden || document.querySelector('.card.drag')) return;
      const deck = $('deck');
      if ((item === st.plan[0] && !deck.querySelector('.card.top')) || (item === st.plan[1] && !deck.querySelector('.card.under')) || !ok) render();
    });
  }
  save();
}

function vote(v) {
  const item = st.plan[0];
  if (!item || !loaded[item.id] || busy) return;
  busy = true;
  const card = $('deck').querySelector('.card.top');
  const dir = v === 2 ? 'up' : v === 1 ? 'right' : v === -1 ? 'left' : 'down';
  if (card) { card.classList.add('fly-' + dir); card.style.transform = ''; }
  const i = BYID[item.id];
  st.votes.push({ cat: item.cat, style: item.style, v, ph: item.ph, id: i.id, src: i.src, title: i.title, creator: i.creator, license: i.license, link: i.link, source: i.source, f: i.f });
  st.used.push(i.id);
  st.plan.shift();
  // Die Vorschau-Karten wurden mit älterem Wissen gewählt: alles hinter der nächsten Karte neu bestimmen
  st.plan = st.plan.slice(0, 1);
  fill();
  setTimeout(() => { busy = false; afterVote(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
}
let busy = false;
function afterVote() {
  const wasReady = ready();
  checkReady(); save();
  const n = rated().length;
  if (!st.plan.length) { showResult(true); return; }
  // Ende erreicht (oder die zusätzlichen Bilder nach „Weiter wischen“ sind bewertet): Profil zeigen
  if (st.doneAt && n >= Math.max(st.doneAt, st.moreTo || 0)) { showResult('done'); return; }
  render();
  if (ready() && !wasReady) toast(`Ihre Stilrichtung steht nach ${n} Bildern fest. Zum Schluss ein paar Bilder Feinschliff in ${focusStyles().map(id => S[id].short).join(' & ')}.`);
}
function keepSwiping() {
  if (st.doneAt) st.moreTo = rated().length + MORE;
  save(); show('swipe'); fill(); render();
}
function undo() {
  const last = st.votes.pop();
  if (!last) return;
  st.used = st.used.filter(id => id !== last.id);
  st.plan.unshift({ id: last.id, style: last.style, cat: last.cat, ph: last.ph });
  st.plan = st.plan.slice(0, LOOK);
  if (BYID[last.id]) preload(BYID[last.id]);
  save(); render();
}

// Feinheiten: welche Facetten-Ausprägungen innerhalb der Spitzenstile gefallen
function facetPrefs(all = rated()) {
  const focus = new Set(ranking(null, all).slice(0, 3).map(x => x.id));
  let vs = all.filter(v => v.f && focus.has(v.style));
  if (vs.length < 12) vs = all.filter(v => v.f);
  return FACETS.map((F, i) => {
    const acc = {};
    for (const v of vs) { const a = acc[v.f[i]] ||= { s: 0, n: 0 }; a.s += v.v; a.n++; }
    const vals = Object.entries(acc).map(([k, a]) => { const aff = a.s / (a.n + 2); return { k, label: F.vals[k] || k, n: a.n, aff, pct: Math.round(clamp((aff + 1) / 3) * 100) }; })
      .sort((a, b) => b.aff - a.aff);
    const top = vals.find(x => x.n >= 3 && x.aff > 0.1);
    return { F, vals, top };
  });
}
function facetSentence(fp, styleName) {
  const t = Object.fromEntries(fp.map(x => [x.F.id, x.top]));
  const parts = [];
  if (t.l) parts.push({ hell: 'helle, luftige Räume', mittel: 'ausgewogenes Licht', dunkel: 'dunklere, geborgene Räume' }[t.l.k]);
  if (t.w) parts.push({ warm: 'warme Töne', neutral: 'neutrale Töne', kuehl: 'kühle, klare Töne' }[t.w.k]);
  if (t.m) parts.push('viel ' + t.m.label);
  if (!parts.length && !t.c) return '';
  return `Innerhalb von ${styleName} mögen Sie ${parts.join(', ') || 'eine klare Linie'}${t.c ? ` – im Charakter eher ${t.c.label.toLowerCase()}` : ''}.`;
}

// ---------- Darstellung Wischen ----------
function show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; scrollTo(0, 0); }
const PHASES = [['Orientierung', 'Wir lernen Ihre Richtung kennen – alle Stile kommen gleich oft dran.'], ['Eingrenzen', ''], ['Feinschliff', '']];
function render() {
  if (!st.plan.length) fill();
  if (!st.plan.length) { showResult(true); return; }
  const item = st.plan[0];
  $('catLabel').textContent = C[item.cat].label;
  $('catHint').textContent = C[item.cat].hint;
  const n = rated().length, ph = phase();
  const left = remaining();
  const p2 = ready() ? 1 : n < P1_N ? 0 : Math.min(0.95, (n - P1_N) / (n - P1_N + left));
  const p3 = !ready() ? 0 : st.doneAt ? 1 : (n - st.readyAt) / (n - st.readyAt + left);
  const fills = [n / P1_N, p2, p3].map(clamp);
  $('progress').innerHTML = PHASES.map(([name], i) => `<div class="ph ${i + 1 === ph ? 'on' : i + 1 < ph ? 'done' : ''}"><span><i style="width:${fills[i] * 100}%"></i></span><b>${name}</b></div>`).join('');
  const r = ranking();
  const msg = ph === 1 ? PHASES[0][1]
    : ph === 2 ? `Im Rennen: ${r.slice(0, 4).map(x => S[x.id].short).join(' · ')}`
    : `Details in ${focusStyles().map(id => S[id].short).join(' & ')}: Licht, Farbe, Material, Charakter`;
  $('phaseMsg').textContent = msg;
  $('count').textContent = `${n} bewertet · ` + (st.doneAt ? 'Profil fertig – Sie wischen freiwillig weiter'
    : ready() ? `Profil bereit · Feinschliff noch ${left === 1 ? 'ein Bild' : `ca. ${left} Bilder`}` : `Profil ${left === 1 ? 'nach dem nächsten Bild' : `in ca. ${left} Bildern`}`);
  $('toProfile').disabled = !ready();
  $('bUndo').disabled = !st.votes.length;

  const deck = $('deck');
  deck.querySelectorAll('.card').forEach(c => c.remove());
  const img = BYID[item.id];
  if (!loaded[item.id]) {
    $('loading').hidden = false;
    $('loadMsg').textContent = 'Bild wird geladen …';
    preload(img).then(() => { if (st.plan[0] === item) render(); });
    return;
  }
  $('loading').hidden = true;
  const next = st.plan[1] && loaded[st.plan[1].id] ? BYID[st.plan[1].id] : null;
  if (next) deck.insertAdjacentHTML('beforeend', cardHtml(next, 'under'));
  deck.insertAdjacentHTML('beforeend', cardHtml(img, 'top'));
  bindDrag(deck.querySelector('.card.top'));
}
function cardHtml(img, cls) {
  return `<div class="card ${cls}">
    <img src="${esc(img.src)}" alt="${esc(img.title)}" referrerpolicy="no-referrer" draggable="false">
    <span class="stamp like">Ja</span><span class="stamp nope">Nein</span><span class="stamp love">Liebe</span>
    <a class="credit" href="${esc(img.link)}" target="_blank" rel="noopener">Pin ansehen · ${esc(img.creator)}</a>
  </div>`;
}
function bindDrag(card) {
  if (!card) return;
  let x0, y0, dx = 0, dy = 0, on = false;
  card.addEventListener('pointerdown', e => {
    if (e.target.closest('a')) return;
    on = true; x0 = e.clientX; y0 = e.clientY; card.setPointerCapture(e.pointerId); card.classList.add('drag');
  });
  card.addEventListener('pointermove', e => {
    if (!on) return;
    dx = e.clientX - x0; dy = e.clientY - y0;
    card.style.transform = `translate(${dx}px,${dy}px) rotate(${dx / 18}deg)`;
    card.style.setProperty('--like', clamp(dx / 110));
    card.style.setProperty('--nope', clamp(-dx / 110));
    card.style.setProperty('--love', clamp(-dy / 110) * (Math.abs(dx) < 80 ? 1 : 0));
  });
  const end = () => {
    if (!on) return; on = false; card.classList.remove('drag');
    if (dy < -110 && Math.abs(dx) < 90) vote(2);
    else if (dx > 110) vote(1);
    else if (dx < -110) vote(-1);
    else { card.style.transform = ''; ['--like', '--nope', '--love'].forEach(p => card.style.setProperty(p, 0)); }
    dx = dy = 0;
  };
  card.addEventListener('pointerup', end);
  card.addEventListener('pointercancel', end);
}

// ---------- Baurecht ----------
const KAFFEE = { set: false, main: { x: 0, y: 0, l: 10, w: 10 }, wing: null, st: 2, dg: false, roofs: ['zelt'], p: 22, q: 22 };
function houseFor(s, cls) {
  const b = st.bau.set ? st.bau : KAFFEE;
  return isoHouse(b, { cls, roof: b.roofs[0] || 'zelt', label: 'Ihr Haus im Stil ' + s.name,
    colors: { wall: s.palette[0][0], roof: DACH[s.id].col, glass: s.palette[4][0], door: s.palette[2][0], ground: 'rgba(120,120,110,.14)' } });
}
function showBau() {
  show('bau');
  initBau($('bauUi'), st.bau, (b, commit) => {
    const { pool, level } = poolsFor({ ...b, set: true });
    const ids = new Set(); for (const k in pool) if (EXT.includes(k.split('|')[1])) pool[k].forEach(im => ids.add(im.id));
    const ext = ids.size, all = ALL.filter(im => EXT.includes(im.cat)).length;
    const relaxed = EXT.filter(c => level[c] > 0).map(c => C[c].label);
    $('bauCount').innerHTML = `<b>${ext}</b> von ${all} Außenbildern passen zu Ihren Vorgaben` +
      (relaxed.length ? `<br><small>Bei ${esc(relaxed.join(', '))} gibt es wenige exakte Treffer – dort werden auch ähnliche Neigungen bzw. Geschosszahlen gezeigt.</small>` : '');
    if (commit) save();
  });
}
function applyBau(set) {
  st.bau.set = set; st.bauDone = true;
  rebuildPools(); save();
  show('swipe'); fill(); render();
}

// ---------- Profil ----------
function facetBlock(fp) {
  return `<div class="facets">${fp.map(({ F, vals, top }) => `
    <div class="facet"><h4>${esc(F.name)}${top ? ` · <span>${esc(top.label)}</span>` : ''}</h4>
      ${vals.slice(0, 4).map(x => `<div class="frow ${top && x.k === top.k ? 'top' : ''}"><span>${esc(x.label)}</span><div class="track"><i style="width:${x.pct}%"></i></div></div>`).join('')}
    </div>`).join('')}</div>`;
}
function showResult(auto) {
  if (!rated().length) { show('swipe'); render(); return; }
  show('result');
  $('toast').classList.remove('on');
  const r = ranking(), [conf, confText] = confidence(), fp = facetPrefs(), ph = phase();
  const best = styleId => st.votes.filter(v => v.style === styleId && v.v > 0).sort((a, b) => b.v - a.v)[0];
  const medal = ['Ihr Stil', 'Platz 2', 'Platz 3'];
  const sent = facetSentence(fp, S[r[0].id].short);
  const bs = bauSummary(st.bau);
  $('resultBody').innerHTML = `
    ${auto === 'done' ? `<p class="done-note">Fertig! Nach ${rated().length} Bildern hat sich Ihr Ergebnis nicht mehr verändert – mehr Bilder würden es kaum noch verschieben.</p>` : ''}
    <div class="res-head">
      <p class="kicker">Ihr Stilprofil · ${rated().length} Bewertungen · Sicherheit ${esc(conf)}</p>
      <h1>${esc(S[r[0].id].name)}</h1>
      <p class="lead">${esc(S[r[0].id].tagline)} ${esc(confText)}</p>
    </div>
    <div class="podium">
      ${r.slice(0, 3).map((x, i) => { const b = best(x.id); const s = S[x.id]; return `
        <article class="pod p${i}">
          ${b ? `<img src="${esc(b.src)}" alt="" referrerpolicy="no-referrer">` : `<div class="pal">${s.palette.map(p => `<i style="background:${p[0]}"></i>`).join('')}</div>`}
          <div><p class="kicker">${medal[i]}</p><h3>${esc(s.name)}</h3><p class="pct">${x.pct}<small>% Match</small></p></div>
        </article>`; }).join('')}
    </div>
    <h2 class="sec">Stil-DNA</h2>
    <div class="bars">${r.map((x, i) => `
      <div class="row ${i < 3 ? 'top' : ''}"><span>${esc(S[x.id].name)}</span><div class="track"><i style="width:${x.pct}%"></i></div><b>${x.pct}%</b>
      <small>${x.love}★ ${x.like}♥ ${x.nope}✕</small></div>`).join('')}</div>
    <h2 class="sec">Ihre Feinheiten</h2>
    ${sent ? `<p class="lead">${esc(sent)}</p>` : '<p class="small">Noch zu wenige Bewertungen für Details – der Feinschliff am Ende ergänzt das.</p>'}
    ${facetBlock(fp)}
    <h2 class="sec">Nach Kategorie</h2>
    <div class="catgrid">${CATS.map(c => { const w = ranking(c.id)[0]; return `
      <div><small>${esc(c.label)}</small><b>${w.s > 0 ? esc(S[w.id].short) : '—'}</b></div>`; }).join('')}</div>
    ${bs ? `<div class="res-bau">${houseFor(S[r[0].id], 'iso-m')}<div><p class="kicker">Baurecht</p><p><b>${esc(bs.roof)}</b><br>${esc(bs.floors)} · ${esc(bs.body)}</p><button class="btn link" id="editBau">Vorgaben ändern</button></div></div>` : ''}
    <div class="res-actions">
      <button class="btn primary" id="openBook">Lookbook erstellen</button>
      <button class="btn ghost" id="openPlan">Einrichtung im Detail</button>
      <button class="btn ghost" id="refine">${st.doneAt ? `${MORE} Bilder mehr für mehr Sicherheit` : ph < 3 ? 'Weiter wischen' : 'Feinschliff abschließen'}</button>
    </div>
    ${auto === true ? '<p class="small">Für Ihre Vorgaben sind alle passenden Bilder bewertet.</p>' : ''}`;
  $('openBook').onclick = showBook;
  $('openPlan').onclick = () => window.openPlan();
  $('refine').onclick = keepSwiping;
  if ($('editBau')) $('editBau').onclick = showBau;
}
// ---------- Lookbook ----------
function showBook() {
  show('book');
  const r = ranking(), [p1, p2, p3] = r.map(x => S[x.id]);
  const likes = st.votes.filter(v => v.v > 0).sort((a, b) => b.v - a.v);
  const imgsFor = (cat, n) => likes.filter(v => v.cat === cat).slice(0, n);
  const ext = v => ['fassade', 'dach', 'garten'].includes(v.cat);
  const fits = v => !st.bau.set || (BYID[v.id] && bauMatch(BYID[v.id], st.bau, 1));
  const hero = likes.find(v => v.style === p1.id && ext(v) && fits(v)) || likes.find(v => ext(v) && fits(v)) || likes[0];
  const fp = facetPrefs(), sent = facetSentence(fp, p1.short), bs = bauSummary(st.bau);
  const tops = fp.map(x => x.top && x.top.k);
  const fmatch = v => v.f ? v.f.filter((x, i) => x === tops[i]).length : 0;
  const fineImgs = likes.filter(v => v.v > 0 && fmatch(v) >= 2).sort((a, b) => fmatch(b) - fmatch(a) || b.v - a.v).slice(0, 3);
  const today = new Date().toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' });
  const used = new Map();
  const pic = (v, cls = '') => { if (!v) return ''; used.set(v.id, v); return `<figure class="${cls}"><img src="${esc(v.src)}" alt="${esc(v.title)}" referrerpolicy="no-referrer" loading="lazy"><figcaption>${esc(C[v.cat].label)} · ${v.v === 2 ? 'Favorit' : 'gefällt'}</figcaption></figure>`; };
  const swatches = s => `<div class="swatches">${s.palette.map(([h, n]) => `<div><i style="background:${h}"></i><b>${esc(n)}</b><small>${h}</small></div>`).join('')}</div>`;
  const theme = `--p1:${p1.palette[2][0]};--p1d:${p1.palette[4][0]};--p1l:${p1.palette[0][0]};--p2:${p2.palette[2][0]};--p3:${p3.palette[2][0]}`;

  const catSpread = (c, i) => {
    const w = ranking(c.id)[0];
    const ws = w.s > 0 ? S[w.id] : p1;
    const im = imgsFor(c.id, 3);
    const differs = ws.id !== p1.id;
    return `<section class="spread cat ${i % 2 ? 'flip' : ''}">
      <div class="pics n${im.length}">${im.length ? im.map((v, k) => pic(v, k ? '' : 'big')).join('') : `<div class="nopic">${swatches(ws)}</div>`}</div>
      <div class="copy">
        <p class="kicker">${esc(c.group)} · ${esc(c.label)}</p>
        <h2>${esc(c.label)}</h2>
        <p class="stylechip" style="background:${ws.palette[2][0]}">${esc(ws.name)}${differs ? ` <span>– hier weicht Ihr Geschmack von „${esc(p1.short)}“ ab</span>` : ''}</p>
        ${c.id === 'dach' && bs && st.bau.roofs.length ? `<p class="body"><b>Vorgabe: ${esc(bs.roof)}.</b> Deckung im Stil ${esc(ws.short)}: ${esc(DACH[ws.id].mat)}.</p>` : `<p class="body">${esc(ws.t[c.id])}</p>`}
        ${differs ? `<p class="body muted">Im Hauptstil wäre es: ${esc(p1.t[c.id])}</p>` : `<p class="body muted">Akzent aus Platz 2 (${esc(p2.short)}): ${esc(p2.t[c.id])}</p>`}
      </div>
    </section>`;
  };

  const nopes = r.slice(-2).reverse().filter(x => x.nope > 0);
  const brief = briefing(r);

  $('bookBody').innerHTML = `<div class="lookbook" style="${theme}">
    <section class="spread cover">
      ${hero ? `<img src="${esc(hero.src)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div class="cover-text">
        <p class="kicker">Lookbook · Einfamilienhaus Kaffeemühle · München</p>
        <h1>${esc(p1.name)}</h1>
        <p class="tag">${esc(p1.tagline)}</p>
        <p class="meta">mit Akzenten aus ${esc(p2.name)} und ${esc(p3.name)} · ${esc(today)}</p>
      </div>
    </section>

    <section class="spread intro">
      <div>
        <p class="kicker">Editorial</p>
        <h2>Ihre Stil-DNA</h2>
        <p class="body">Aus ${rated().length} bewerteten Fotos in ${CATS.length} Kategorien ergibt sich ein klares Bild: Ihr Zuhause spricht die Sprache von <b>${esc(p1.name)}</b>. ${esc(p1.desc)}</p>
        <p class="body">Für Spannung sorgen <b>${esc(p2.name)}</b> als zweite Stimme und <b>${esc(p3.name)}</b> als feiner Akzent. Als Faustregel für die Mischung gilt 70 / 20 / 10.</p>
      </div>
      <div class="dna">
        ${r.map((x, i) => `<div class="row ${i < 3 ? 'top' : ''}"><span>${esc(S[x.id].name)}</span><div class="track"><i style="width:${x.pct}%"></i></div><b>${x.pct}%</b></div>`).join('')}
        <div class="mix"><i style="flex:70;background:var(--p1)">70 % ${esc(p1.short)}</i><i style="flex:20;background:var(--p2)">20 % ${esc(p2.short)}</i><i style="flex:10;background:var(--p3)">10</i></div>
      </div>
    </section>

    <section class="spread style-main">
      <div class="copy">
        <p class="kicker">Hauptstil</p>
        <h2>${esc(p1.name)}</h2>
        <p class="lead">${esc(p1.tagline)}</p>
        <p class="body">${esc(p1.desc)}</p>
        ${swatches(p1)}
        <div class="cols">
          <div><h4>Materialien</h4><ul>${p1.materials.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
          <div><h4>Klassiker & Ikonen</h4><ul>${p1.classics.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
          <div><h4>Lieber nicht</h4><ul>${p1.donts.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
        </div>
      </div>
      <div class="pics n2">${likes.filter(v => v.style === p1.id).slice(0, 2).map((v, k) => pic(v, k ? '' : 'big')).join('')}</div>
    </section>

    ${sent ? `<section class="spread fine">
      <div class="copy">
        <p class="kicker">Feinschliff</p>
        <h2>Ihre Feinheiten</h2>
        <p class="lead">${esc(sent)}</p>
        ${facetBlock(fp)}
      </div>
      <div class="pics n${fineImgs.length}">${fineImgs.map((v, k) => pic(v, k ? '' : 'big')).join('')}</div>
    </section>` : ''}

    <section class="spread kaffee">
      <div>
        <p class="kicker">${bs ? 'Ihr Haus · Rahmenbedingungen' : 'Die Kaffeemühle in Ihrem Stil'}</p>
        <h2>${bs ? 'Ihr Haus in Ihrem Stil' : 'Ein Würfel mit Zeltdach – neu gelesen'}</h2>
        ${bs ? `<dl class="facts"><div><dt>Dach</dt><dd>${esc(bs.roof)}</dd></div><div><dt>Geschosse</dt><dd>${esc(bs.floors)}</dd></div><div><dt>Kubatur</dt><dd>${esc(bs.body)}</dd></div><div><dt>Maße</dt><dd>${esc(bs.size)}</dd></div></dl>
          <p class="body"><b>Dachdeckung:</b> ${esc(DACH[p1.id].mat)}.</p>`
        : `<p class="body">Die Münchner Kaffeemühle ist ein nahezu quadratischer, zweigeschossiger Baukörper mit flachem Zelt- oder Walmdach. Ihre Stärke ist die ruhige, kompakte Form – sie verträgt sehr unterschiedliche Stilsprachen.</p>`}
        <p class="body big">${esc(p1.kaffee)}</p>
        <p class="body muted">Variante mit Platz 2: ${esc(p2.kaffee)}</p>
        <p class="small">Hinweis: Dachform, Dachneigung, Farbe und Material können durch Bebauungsplan oder Gestaltungssatzung vorgegeben sein – bitte mit Architekt und Lokalbaukommission abstimmen.</p>
      </div>
      <div class="houses">${houseFor(p1, 'iso-l')}<div class="variants"><figure>${houseFor(p2, 'iso-s')}<figcaption>${esc(p2.short)}</figcaption></figure><figure>${houseFor(p3, 'iso-s')}<figcaption>${esc(p3.short)}</figcaption></figure></div></div>
    </section>

    <section class="spread divider"><p class="kicker">Kapitel 1</p><h2>Außen</h2><p class="body">Dach, Fassade, Fenster, Eingang und Garten – der erste Eindruck Ihres Hauses.</p></section>
    ${CATS.filter(c => c.group === 'Außen').map(catSpread).join('')}
    <section class="spread divider"><p class="kicker">Kapitel 2</p><h2>Innen</h2><p class="body">Vom Wohnzimmer bis zum Bad – Räume, die sich nach Ihnen anfühlen.</p></section>
    ${CATS.filter(c => c.group === 'Innen').map((c, i) => catSpread(c, i + 1)).join('')}

    <section class="spread materials">
      <p class="kicker">Material- & Farbkonzept</p>
      <h2>Die Palette Ihres Hauses</h2>
      <div class="pal3">
        <div><h4>70 % · ${esc(p1.name)}</h4>${swatches(p1)}</div>
        <div><h4>20 % · ${esc(p2.name)}</h4>${swatches(p2)}</div>
        <div><h4>10 % · ${esc(p3.name)}</h4>${swatches(p3)}</div>
      </div>
      <div class="cols">
        <div><h4>Basis</h4><ul>${p1.materials.slice(0, 4).map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
        <div><h4>Zweite Stimme</h4><ul>${p2.materials.slice(0, 3).map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
        <div><h4>Akzent</h4><ul>${p3.materials.slice(0, 2).map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>
      </div>
    </section>

    ${[p2, p3].map((s, i) => `
    <section class="spread second ${i ? 'flip' : ''}">
      <div class="pics n2">${likes.filter(v => v.style === s.id).slice(0, 2).map((v, k) => pic(v, k ? '' : 'big')).join('')}</div>
      <div class="copy">
        <p class="kicker">Platz ${i + 2}</p>
        <h2>${esc(s.name)}</h2>
        <p class="lead">${esc(s.tagline)}</p>
        <p class="body">${esc(s.desc)}</p>
        <p class="body"><b>So mischen Sie es ein:</b> ${i ? 'Als Akzent in einzelnen Objekten – eine Leuchte, ein Stuhl, ein Stoff.' : 'Als zweite Stimme in ganzen Räumen oder Materialien – etwa im Bad, im Garten oder bei Textilien.'} Zum Beispiel: ${esc(s.classics.slice(0, 2).join(' und '))}.</p>
        ${swatches(s)}
      </div>
    </section>`).join('')}

    <section class="spread mood">
      <p class="kicker">Moodboard</p>
      <h2>Alles, was Ihnen gefallen hat</h2>
      <div class="masonry">${likes.slice(0, 30).map(v => pic(v)).join('')}</div>
    </section>

    ${nopes.length ? `<section class="spread nope">
      <p class="kicker">Klare Absage</p>
      <h2>Das sind Sie nicht</h2>
      <div class="cols">${nopes.map(x => `<div><h4>${esc(S[x.id].name)}</h4><p class="body">${x.nope} von ${x.n} Bildern abgelehnt. ${esc(S[x.id].tagline)} – nicht Ihre Sprache.</p></div>`).join('')}</div>
    </section>` : ''}

    <section class="spread brief">
      <p class="kicker">Für Architekt & Innenarchitektur</p>
      <h2>Briefing auf einen Blick</h2>
      <pre>${esc(brief)}</pre>
    </section>

    <section class="spread next no-print">
      <p class="kicker">Prozess 2</p>
      <h2>Einrichtung im Detail</h2>
      <p class="body">Vom Boden über Schalter und Türdrücker bis zu Sofa, Leuchten und Armaturen: Wählen Sie Bauteil für Bauteil aus echten Produkten. Der Planer achtet darauf, dass Holztöne, Metalle und Stil im ganzen Haus zusammenpassen, und erstellt ein Raumbuch.</p>
      <button class="btn primary" id="bookToPlan">Einrichtung planen →</button>
    </section>

    <section class="spread credits">
      <p class="kicker">Bildnachweise</p>
      <h2>Fotografinnen und Fotografen</h2>
      <p class="small">Alle Bilder stammen von öffentlichen Pinterest-Boards und sind mit dem jeweiligen Pin verlinkt. Die Rechte liegen bei den jeweiligen Urhebern; das Lookbook ist nur für den privaten Gebrauch bestimmt.</p>
      <ol>${[...used.values()].map(v => `<li><a href="${esc(v.link)}" target="_blank" rel="noopener">${esc(v.title || 'Foto')}</a> – ${esc(v.creator)}, ${esc(v.license)} (${esc(v.source)})</li>`).join('')}</ol>
    </section>
  </div>`;
  $('bookToPlan').onclick = () => window.openPlan();
  $('copyBrief').onclick = () => navigator.clipboard.writeText(brief).then(() => toast('Briefing kopiert.'), () => toast('Kopieren nicht möglich – bitte Text im Lookbook markieren.'));
}

function briefing(r) {
  const [a, b, c] = r.map(x => S[x.id]);
  const bs = bauSummary(st.bau), fp = facetPrefs(), sent = facetSentence(fp, a.short);
  const lines = [
    'STILBRIEFING – Neubau Einfamilienhaus (Kaffeemühle), München',
    `Hauptstil: ${a.name} (${r[0].pct}% Match) – ${a.tagline}`,
    `Platz 2: ${b.name} (${r[1].pct}%)  ·  Platz 3: ${c.name} (${r[2].pct}%)`,
    `Mischung: 70 / 20 / 10  ·  Basis ${rated().length} bewertete Fotos`,
  ];
  if (sent) lines.push('Feinheiten: ' + sent);
  if (bs) lines.push('', `Baurecht: ${bs.roof} · ${bs.floors} · ${bs.body}`, `Grundriss: ${bs.size}`, `Dachdeckung (${a.short}): ${DACH[a.id].mat}`);
  lines.push('', 'Kaffeemühle: ' + a.kaffee, '');
  for (const cat of CATS) {
    const w = ranking(cat.id)[0], s = w.s > 0 ? S[w.id] : a;
    lines.push(`${cat.label} [${s.short}]: ${s.t[cat.id]}`);
  }
  lines.push('', 'Farben: ' + a.palette.map(p => `${p[1]} ${p[0]}`).join(', '));
  lines.push('Materialien: ' + a.materials.join(', '));
  lines.push('Vermeiden: ' + a.donts.join(', '));
  return lines.join('\n');
}

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 4200); }

// ---------- Ereignisse ----------
function start() {
  if (!st.bauDone) { showBau(); return; }
  show('swipe'); fill(); render();
}
function initIntro() {
  if (!ALL.length) { $('start').disabled = true; $('start').textContent = 'Bilder werden gerade kuratiert …'; return; }
  const has = st.votes.length > 0;
  $('resume').hidden = !has; $('reset').hidden = !has;
  $('start').textContent = has ? 'Profil ansehen' : 'Los geht’s';
  $('start').onclick = () => has ? showResult(false) : start();
  const bs = bauSummary(st.bau);
  $('bauInfo').hidden = !st.bauDone;
  $('bauInfo').innerHTML = bs ? `${houseFor(S.klassisch, 'iso-xs')}<span><b>Baurecht:</b> ${esc(bs.roof)} · ${esc(bs.floors)}</span><button class="btn link" id="bauEdit">ändern</button>`
    : `<span><b>Baurecht:</b> keine Vorgaben</span><button class="btn link" id="bauEdit">festlegen</button>`;
  if ($('bauEdit')) $('bauEdit').onclick = showBau;
  if (st.bauDone && !has) fill(); // schon während des Lesens vorladen
}
$('resume').onclick = keepSwiping;
$('reset').onclick = () => { const bau = st.bau, done = st.bauDone; st = fresh(); st.bau = bau; st.bauDone = done; rebuildPools(); save(); initIntro(); toast('Bewertungen zurückgesetzt – Ihre Baurecht-Angaben bleiben erhalten.'); };
$('home').onclick = $('home2').onclick = $('home3').onclick = () => { show('intro'); initIntro(); };
$('bauGo').onclick = () => applyBau(true);
$('bauNone').onclick = () => applyBau(false);
$('toProfile').onclick = () => showResult(false);
$('backSwipe').onclick = keepSwiping;
$('bookBack').onclick = () => showResult(false);
$('toPlan').onclick = () => window.openPlan();
$('printBook').onclick = () => window.print();
$('bNope').onclick = () => vote(-1);
$('bLike').onclick = () => vote(1);
$('bLove').onclick = () => vote(2);
$('bSkip').onclick = () => vote(0);
$('bUndo').onclick = undo;
addEventListener('keydown', e => {
  if ($('swipe').hidden || e.metaKey || e.ctrlKey) return;
  const k = { ArrowRight: 1, ArrowLeft: -1, ArrowUp: 2, ArrowDown: 0 }[e.key];
  if (k !== undefined) { e.preventDefault(); vote(k); }
  else if (e.key === 'z' || e.key === 'Backspace') { e.preventDefault(); undo(); }
});
st.plan = st.plan.filter(p => BYID[p.id]);
window.SF = { st: () => st, save, show, toast, esc, ranking: () => ranking(), facetPrefs: () => facetPrefs(), S,
  home: () => { show('intro'); initIntro(); }, book: showBook };
rebuildPools();
checkReady(); save();
initIntro();
}
