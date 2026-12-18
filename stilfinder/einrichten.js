// Stilfinder – Prozess 2: Einrichtungsplaner. Bauteil für Bauteil echte Produkte wählen, mit Konsistenz-Check
// (Holztöne, Metalloberflächen, Stil-Match) und druckbarem Raumbuch.
{
const SF = window.SF;
const $ = id => document.getElementById(id);
const esc = SF.esc;
const IMG = typeof PRODUCT_IMG !== 'undefined' ? PRODUCT_IMG : {};
const EL = Object.fromEntries(ELEMENTS.map(e => [e.id, e]));
const PR = Object.fromEntries(PRODUCTS.map(p => [p.id, p]));
const WOOD_ORDER = ['hell', 'natur', 'warm', 'dunkel'];
const clamp = v => Math.max(0, Math.min(1, v));

function E() { const st = SF.st(); return st.einr ||= { budget: 3, pick: {}, at: 0 }; }
const picked = () => Object.entries(E().pick).filter(([, id]) => id && PR[id]).map(([el, id]) => ({ el, p: PR[id] }));

// ---------- Kosten ----------
const UNIT = id => EUNIT[id] || { one: 'Stück', many: 'Stück', basis: '', step: 1 };
const r5 = v => Math.max(5, Math.round(v / 5) * 5), r10 = v => Math.max(10, Math.round(v / 10) * 10);
// Hausdaten: Wohnfläche aus der Baurecht-Grundfläche (Geschosse, DG zu 70 %, 75 % Wohnflächenanteil), sonst 150 m²
function house() {
  const b = SF.st().bau, h = E().house ||= {};
  const fromBau = !!(b && b.set && typeof area === 'function');
  const auto = fromBau ? r5(area(b) * (b.st + (b.dg ? 0.7 : 0)) * 0.75) : 150;
  const wf = h.wf || auto;
  return { wf, auto, fromBau, baths: h.baths ?? (wf >= 130 ? 2 : 1), kids: h.kids ?? (wf >= 140 ? 2 : 1) };
}
const DEF_QTY = {
  boden: h => r5(h.wf * 0.8), wand: h => r10(h.wf * 2.2), schalter: h => Math.round(h.wf / 3.5), griff: h => Math.round(h.wf / 13),
  stuhl: () => 6, textil: () => 2, badflaeche: h => h.baths * 22, waschtisch: h => h.baths, barmatur: h => h.baths, kind: h => h.kids,
};
function qty(el) { const q = E().qty?.[el]; return q ?? (DEF_QTY[el] ? DEF_QTY[el](house()) : 1); }
function cost(p, el = p.el) { const pr = PRICE[p.id]; if (!pr) return null; const q = qty(el); return { lo: pr[0] * q, hi: pr[1] * q, per: pr, q }; }
// Hochrechnung für offene Bauteile: Mittel der Produkte im gewählten Budgetrahmen (bzw. dem nächstgelegenen)
function typical(el) {
  const b = E().budget, ps = PRODUCTS.filter(p => p.el === el && PRICE[p.id]);
  if (!ps.length) return { lo: 0, hi: 0 };
  const d = Math.min(...ps.map(p => Math.abs(p.tier - b))), sel = ps.filter(p => Math.abs(p.tier - b) === d), q = qty(el);
  return { lo: sel.reduce((a, p) => a + PRICE[p.id][0], 0) / sel.length * q, hi: sel.reduce((a, p) => a + PRICE[p.id][1], 0) / sel.length * q };
}
function costs() {
  const e = E(), rooms = Object.fromEntries(EROOMS.map(r => [r.id, { lo: 0, hi: 0, n: 0 }]));
  let lo = 0, hi = 0, olo = 0, ohi = 0, open = 0, n = 0;
  for (const x of ELEMENTS) {
    const id = e.pick[x.id];
    if (id && PR[id]) { const c = cost(PR[id], x.id); if (!c) continue; lo += c.lo; hi += c.hi; n++; const r = rooms[x.room]; r.lo += c.lo; r.hi += c.hi; r.n++; }
    else if (id !== null) { const t = typical(x.id); olo += t.lo; ohi += t.hi; open++; }
  }
  return { lo, hi, mid: (lo + hi) / 2, n, olo, ohi, open, plo: lo + olo, phi: hi + ohi, pmid: (lo + hi + olo + ohi) / 2, rooms, target: e.target || 0 };
}
const nf = new Intl.NumberFormat('de-DE');
const rnd = v => v >= 10000 ? Math.round(v / 500) * 500 : v >= 1000 ? Math.round(v / 100) * 100 : v >= 100 ? Math.round(v / 10) * 10 : Math.round(v);
const eur = v => nf.format(rnd(v)) + ' €';
const span = (lo, hi) => `${nf.format(rnd(lo))}–${eur(hi)}`;
const qtyText = (el, q) => { const u = UNIT(el); return u.one === 'm²' ? `${nf.format(q)} m²` : `${q} ${q === 1 ? u.one : u.many}`; };
function priceHtml(p, el) {
  const c = cost(p, el); if (!c) return '';
  const u = UNIT(el), m2 = u.one === 'm²', note = PRICE_NOTE[p.id] || '';
  const head = `ca. ${span(...c.per)}${m2 ? ' / m²' : c.q > 1 ? ' / ' + u.one : ''}`;
  const sub = c.q > 1 || m2 ? `≈ ${span(c.lo, c.hi)} für ${qtyText(el, c.q)}${note ? ' · ' + note : ''}` : note;
  return `<p class="price"><b>${esc(head)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</p>`;
}

// ---------- Bewertung eines Produkts ----------
function profile() {
  const r = SF.ranking();
  const w = Object.fromEntries(r.map(x => [x.id, (x.pct / 100) ** 2]));
  const max = Math.max(...Object.values(w), 0.01);
  const fp = SF.facetPrefs();
  const top = [fp[0].top?.k, fp[1].top?.k, fp[3].top?.k];
  const wsum = r.slice(0, 3).reduce((a, x) => a + w[x.id], 0) || 1;
  return { r, w, max, wsum, top, p1: SF.S[r[0].id] };
}
function materials(except) {
  const woods = new Map(), metals = new Map();
  for (const { el, p } of picked()) {
    if (el === except) continue;
    if (p.wood && p.wood !== 'schwarz') (woods.get(p.wood) || woods.set(p.wood, []).get(p.wood)).push(EL[el].name);
    if (p.metal && p.metal !== 'weiss') (metals.get(p.metal) || metals.set(p.metal, []).get(p.metal)).push(EL[el].name);
  }
  return { woods, metals };
}
function assess(p, pr, mats) {
  const notes = [];
  // Stil-Match: bester Einzeltreffer (75 %) plus Breite über die Spitzenstile (25 %)
  let best = 0, sum = 0;
  for (const s in p.styles) { const v = p.styles[s] / 3 * (pr.w[s] || 0); best = Math.max(best, v); sum += v; }
  const fit = clamp(0.75 * best / pr.max + 0.25 * sum / pr.wsum);
  let score = fit;
  const fm = p.f ? p.f.filter((x, i) => x && x === pr.top[i]).length : 0;
  score += fm * 0.06;
  if (fm >= 2) notes.push(['ok', 'trifft Ihre Feinheiten']);
  // Holzton
  if (p.wood && p.wood !== 'schwarz' && mats.woods.size) {
    const i = WOOD_ORDER.indexOf(p.wood);
    const dist = Math.min(...[...mats.woods.keys()].map(k => Math.abs(WOOD_ORDER.indexOf(k) - i)));
    const lead = E().pick.boden && PR[E().pick.boden]?.wood === p.wood;
    if (dist === 0) { score += 0.15; notes.push(['ok', lead ? 'gleicher Holzton wie Ihr Boden' : `Holzton wie ${mats.woods.get(p.wood)[0]}`]); }
    else if (mats.woods.size >= 2) { score -= 0.3; notes.push(['warn', `wäre der dritte Holzton (${WOODS[p.wood][0]})`]); }
    else if (dist === 1) { score += 0.04; notes.push(['ok', 'harmoniert mit Ihrem Holzton']); }
    else { score -= 0.1; notes.push(['info', `Kontrast zum Holzton – bewusst als Akzent einsetzen`]); }
  }
  // Metall
  if (p.metal && p.metal !== 'weiss' && mats.metals.size) {
    if (mats.metals.has(p.metal)) { score += 0.12; notes.push(['ok', `${METALS[p.metal][0]} wie ${mats.metals.get(p.metal)[0]}`]); }
    else if (mats.metals.size >= 2) { score -= 0.3; notes.push(['warn', `dritte Metallfarbe (${METALS[p.metal][0]})`]); }
    else { score -= 0.06; notes.push(['info', `zweite Metallfarbe – gut als Akzent`]); }
  }
  // Budget
  const b = E().budget, d = p.tier - b;
  if (d > 0) { score -= 0.17 * d; notes.push(['info', 'über Ihrem Budgetrahmen']); }
  else if (d < 0) score -= 0.03 * -d;
  return { p, fit, score, notes };
}
function ranked(elId) {
  const pr = profile(), mats = materials(elId);
  return PRODUCTS.filter(p => p.el === elId).map(p => assess(p, pr, mats)).sort((a, b) => b.score - a.score);
}

// ---------- Gesamt-Konsistenz ----------
function consistency() {
  const pr = profile(), { woods, metals } = materials();
  const ps = picked();
  let score = 100; const notes = [];
  if (!ps.length) return { score: null, notes: [['info', 'Noch nichts gewählt – beginnen Sie mit dem Boden, er setzt den Holzton.']] };
  if (woods.size > 2) { score -= 15 * (woods.size - 2); notes.push(['warn', `${woods.size} Holztöne – zwei reichen: ein Leitholz und ein Akzent.`]); }
  else if (woods.size) notes.push(['ok', `Holz: ${[...woods.keys()].map(k => WOODS[k][0]).join(' + ')} – ruhig und stimmig.`]);
  if (metals.size > 2) { score -= 15 * (metals.size - 2); notes.push(['warn', `${metals.size} Metallfarben – auf zwei reduzieren (z. B. Armaturen und Griffe gleich).`]); }
  else if (metals.size) notes.push(['ok', `Metall: ${[...metals.keys()].map(k => METALS[k][0]).join(' + ')}.`]);
  const ka = PR[E().pick.karmatur], ba = PR[E().pick.barmatur], gr = PR[E().pick.griff];
  if (ka && ba && ka.metal !== ba.metal) { score -= 5; notes.push(['info', 'Küchen- und Badarmaturen in unterschiedlichen Metallen – möglich, aber eine Linie wirkt ruhiger.']); }
  if (gr && ba && gr.metal !== ba.metal && gr.metal !== 'weiss') notes.push(['info', 'Tipp: Türdrücker im Metall der Armaturen wiederholen.']);
  const off = ps.filter(({ p }) => assess(p, pr, { woods: new Map(), metals: new Map() }).fit < 0.3);
  if (off.length) { score -= 8 * off.length; notes.push(['warn', `Stilbruch: ${off.map(x => x.p.brand === 'Typ' ? x.p.name : x.p.brand + ' ' + x.p.name).join(', ')} passt kaum zu ${pr.p1.short}.`]); }
  else notes.push(['ok', `Alle Stücke sprechen die Sprache von ${pr.p1.short}${pr.r[1] ? ' bzw. ' + SF.S[pr.r[1].id].short : ''}.`]);
  return { score: Math.max(0, Math.round(score)), notes };
}

// ---------- Darstellung ----------
function art(p, cls = '') {
  const im = IMG[p.id];
  if (im) return `<div class="p-img ${cls}"><img src="${esc(im.src)}" alt="${esc(p.brand + ' ' + p.name)}" referrerpolicy="no-referrer" loading="lazy" onerror="this.parentNode.classList.add('noimg');this.remove()">${swatch(p)}</div>`;
  return `<div class="p-img noimg ${cls}">${swatch(p)}</div>`;
}
function swatch(p) {
  const wood = p.wood && WOODS[p.wood], metal = p.metal && METALS[p.metal];
  return `<div class="p-swatch" style="--c:${p.col}">
    <span class="p-tex ${p.wood ? 'wood' : ''}"></span>
    <b>${esc(p.brand === 'Typ' ? p.name : p.brand)}</b>
    <small>${esc(p.mat)}</small>
    <i>${wood ? `<em style="background:${wood[1]}"></em>` : ''}${metal ? `<em style="background:${metal[1]}"></em>` : ''}</i>
  </div>`;
}
const searchUrl = p => 'https://www.google.com/search?q=' + encodeURIComponent((p.brand === 'Typ' ? p.name + ' ' + (p.by || '') : p.brand + ' ' + p.name).replace(/z\. B\.|\(.*?\)/g, ''));
function card(a, sel) {
  const p = a.p;
  return `<article class="p-card ${sel ? 'sel' : ''}" data-id="${p.id}">
    ${art(p)}
    <div class="p-body">
      <p class="kicker">${esc(p.brand === 'Typ' ? 'Material & Typ' : p.brand)} <span class="tier">${esc(TIERS[p.tier].split(' ')[0])}</span></p>
      <h3>${esc(p.name)}</h3>
      <p class="by">${esc(p.by)}</p>
      ${priceHtml(p, p.el)}
      <p class="why">${esc(p.why)}</p>
      <ul class="p-notes"><li class="match">${Math.round(a.fit * 100)} % Stil-Match</li>${a.notes.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>
      <div class="p-act">
        <button class="btn small ${sel ? 'primary' : ''}" data-pick="${p.id}">${sel ? 'Ausgewählt ✓' : 'Auswählen'}</button>
        <a class="btn small link" href="${esc(searchUrl(p))}" target="_blank" rel="noopener">Ansehen ↗</a>
      </div>
    </div>
  </article>`;
}
let showAll = false;
function costChip() { const c = costs(); return `Gewählt ≈ <b>${eur(c.mid)}</b> · Hochrechnung ≈ <b>${eur(c.pmid)}</b>`; }
// Nach Eingaben im Kostentracker: nur Zahlen im Hauptbereich erneuern (keine Bilder neu laden, kein Layoutsprung)
function softMain() {
  const el = ELEMENTS[E().at].id, m = $('planMain');
  m.querySelector('.cost-chip').innerHTML = costChip();
  m.querySelector('.qty b').textContent = qtyText(el, qty(el));
  for (const cd of m.querySelectorAll('.p-card[data-id]')) { const pe = cd.querySelector('.price'); if (pe) pe.outerHTML = priceHtml(PR[cd.dataset.id], el); }
}
function render(soft = false) {
  if (soft && $('planMain').querySelector('.cost-chip')) { softMain(); softSide(); return; }
  const e = E(), el = ELEMENTS[e.at], room = EROOMS.find(r => r.id === el.room);
  const list = ranked(el.id), sel = e.pick[el.id];
  const shown = showAll ? list : list.slice(0, 4);
  if (sel && !shown.some(a => a.p.id === sel)) shown.push(list.find(a => a.p.id === sel));
  $('planRooms').innerHTML = EROOMS.map(r => {
    const els = ELEMENTS.filter(x => x.room === r.id), done = els.filter(x => x.id in e.pick).length;
    return `<button class="${r.id === room.id ? 'on' : ''} ${done === els.length ? 'done' : ''}" data-room="${r.id}">${esc(r.name)}<small>${done}/${els.length}</small></button>`;
  }).join('');
  const u = UNIT(el.id), q = qty(el.id), own = e.qty?.[el.id] != null, c = costs();
  $('planMain').innerHTML = `
    <div class="plan-head">
      <div class="plan-top">
        <p class="kicker">${esc(room.name)} · Bauteil ${e.at + 1} von ${ELEMENTS.length}</p>
        <p class="cost-chip" title="Summe der gewählten Stücke · Hochrechnung inkl. offener Posten">${costChip()}</p>
      </div>
      <h2>${esc(el.name)}</h2>
      <p class="lead">${esc(el.hint)}</p>
      <div class="budget" role="group" aria-label="Budgetrahmen">${TIERS.slice(1).map((t, i) => `<button class="${e.budget === i + 1 ? 'on' : ''}" data-budget="${i + 1}">${esc(t)}</button>`).join('')}</div>
      <div class="plan-meta">
        <div class="qty" role="group" aria-label="Menge"><span>Menge</span><button data-q="-1" aria-label="weniger">−</button><b>${esc(qtyText(el.id, q))}</b><button data-q="1" aria-label="mehr">+</button>${own ? '<button class="reset" data-q="0">automatisch</button>' : ''}</div>
        <p class="basis">Preise: ${esc(u.basis)}${!own && DEF_QTY[el.id] ? ' · Menge geschätzt aus Ihren Hausdaten' : ''}</p>
      </div>
    </div>
    <div class="p-grid">${shown.map(a => card(a, a.p.id === sel)).join('')}</div>
    ${list.length > 4 ? `<button class="btn link" id="moreProd">${showAll ? 'Weniger anzeigen' : `Alle ${list.length} Vorschläge anzeigen`}</button>` : ''}
    <div class="plan-nav">
      <button class="btn ghost" id="pPrev" ${e.at ? '' : 'disabled'}>← Zurück</button>
      <button class="btn link" id="pSkip">${e.pick[el.id] === null ? 'Übersprungen' : 'Überspringen'}</button>
      <button class="btn primary" id="pNext">${e.at === ELEMENTS.length - 1 ? 'Zum Raumbuch' : 'Weiter →'}</button>
    </div>`;
  renderSide();
}
function renderSide() {
  const e = E(), { woods, metals } = materials(), c = consistency();
  const boden = PR[e.pick.boden], wand = PR[e.pick.wand];
  const sw = (col, label, sub) => `<div class="m-sw"><i style="background:${col}"></i><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</div>`;
  $('planSide').innerHTML = `
    <h3>Ihr Materialkonzept</h3>
    <div class="m-board">
      ${boden ? sw(boden.col, 'Boden', boden.name) : sw('#eee', 'Boden', 'noch offen')}
      ${wand ? sw(wand.col, 'Wand', wand.name) : sw('#f6f6f6', 'Wand', 'noch offen')}
      ${[...woods.keys()].map(k => sw(WOODS[k][1], WOODS[k][0], woods.get(k).join(', '))).join('')}
      ${[...metals.keys()].map(k => sw(METALS[k][1], METALS[k][0], metals.get(k).join(', '))).join('')}
    </div>
    <div class="cons">
      <div class="ring" style="--v:${c.score ?? 0}"><b>${c.score ?? '–'}</b><small>Konsistenz</small></div>
      <ul>${c.notes.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>
    </div>
    ${tracker()}
    <h4>Gewählt</h4>
    <ol class="picks">${ELEMENTS.filter(x => e.pick[x.id]).map(x => { const p = PR[e.pick[x.id]], k = cost(p, x.id); return `<li data-el="${x.id}"><span>${esc(x.name)}</span><b>${esc(p.brand === 'Typ' ? p.name : p.brand + ' ' + p.name)}</b>${k ? `<em>${eur((k.lo + k.hi) / 2)}</em>` : ''}</li>`; }).join('') || '<li class="empty">Noch nichts gewählt.</li>'}</ol>`;
}
let houseOpen = false;
function trackerOut() {
  const c = costs(), t = c.target;
  const scale = Math.max(t, c.phi, 1) * 1.04, pc = v => `${Math.min(100, v / scale * 100).toFixed(1)}%`;
  return `<div class="t-sum"><b>${eur(c.mid)}</b><small>${c.n ? `${c.n} gewählte Posten · Spanne ${span(c.lo, c.hi)}` : 'noch nichts gewählt'}</small></div>
    <div class="t-bar" aria-hidden="true"><i style="width:${pc(c.mid)}"></i><s style="left:${pc(c.lo)};width:calc(${pc(c.hi)} - ${pc(c.lo)})"></s><em class="proj" style="left:${pc(c.pmid)}"></em>${t ? `<em class="goal" style="left:${pc(t)}"></em>` : ''}</div>
    <p class="t-legend"><span class="a">gewählt</span><span class="b">Spanne</span><span class="c">Hochrechnung</span>${t ? '<span class="d">Ihr Budget</span>' : ''}</p>
    <p class="t-proj">${c.open ? `Hochrechnung mit ${c.open} offenen Posten: <b>≈ ${eur(c.pmid)}</b> <small>(${span(c.plo, c.phi)})</small>` : `Alle Posten entschieden: <b>≈ ${eur(c.pmid)}</b>`}</p>`;
}
function trackerOut2() {
  const c = costs(), t = c.target, rooms = EROOMS.filter(r => c.rooms[r.id].n);
  let status = '';
  if (t) {
    const d = t - c.pmid;
    status = d >= 0 ? `<p class="t-status ok">Puffer ≈ ${eur(d)} gegenüber Ihrem Budget${c.phi > t ? ' – im oberen Preisbereich wird es knapp' : ''}.</p>`
      : `<p class="t-status warn">Hochrechnung ≈ ${eur(-d)} über Ihrem Budget – günstigere Varianten oder Budgetrahmen „${esc(TIERS[Math.max(1, E().budget - 1)])}“ prüfen.</p>`;
  }
  return status + (rooms.length ? `<table class="t-rooms">${rooms.map(r => `<tr><th>${esc(r.name)}</th><td>${eur((c.rooms[r.id].lo + c.rooms[r.id].hi) / 2)}</td></tr>`).join('')}</table>` : '');
}
const houseLine = h => `Grundlage: ${h.wf} m² Wohnfläche · ${h.baths} ${h.baths === 1 ? 'Bad' : 'Bäder'} · ${h.kids} Kinderzimmer`;
function tracker() {
  const h = house(), t = costs().target;
  return `<div class="tracker">
    <h3>Kosten</h3>
    <div class="t-out">${trackerOut()}</div>
    <details class="t-house" ${houseOpen ? 'open' : ''}>
      <summary>${houseLine(h)}</summary>
      <div class="t-inputs">
        <label>Wohnfläche <span><input type="number" min="40" max="600" step="5" value="${h.wf}" data-house="wf"> m²</span></label>
        <label>Bäder <span><input type="number" min="0" max="6" value="${h.baths}" data-house="baths"></span></label>
        <label>Kinderzimmer <span><input type="number" min="0" max="6" value="${h.kids}" data-house="kids"></span></label>
      </div>
      <p class="small">${h.fromBau ? `Aus Ihrer Baurecht-Eingabe geschätzt: ca. ${h.auto} m² Wohnfläche.` : 'Ohne Baurecht-Eingabe gehen wir von 150 m² aus.'} Davon hängen Bodenfläche, Wandfläche, Schalter, Türen und Bäder ab.</p>
    </details>
    <label class="t-target">Ihr Einrichtungsbudget <span><input type="number" inputmode="numeric" min="0" step="5000" placeholder="z. B. 120000" value="${t || ''}" data-target> €</span></label>
    <div class="t-out2">${trackerOut2()}</div>
  </div>`;
}
// Nach Eingaben im Tracker nur die Zahlen erneuern – Eingabefelder bleiben stehen, damit kein Fokus oder Tipp verloren geht
function softSide() {
  const side = $('planSide'), h = house(), e = E();
  side.querySelector('.t-out').innerHTML = trackerOut();
  side.querySelector('.t-out2').innerHTML = trackerOut2();
  side.querySelector('.t-house summary').textContent = houseLine(h);
  for (const [k, v] of [['wf', h.wf], ['baths', h.baths], ['kids', h.kids]]) { const i = side.querySelector(`[data-house="${k}"]`); if (i && document.activeElement !== i) i.value = v; }
  const pk = side.querySelector('.picks');
  for (const li of pk.querySelectorAll('[data-el]')) { const x = li.dataset.el, k = cost(PR[e.pick[x]], x), em = li.querySelector('em'); if (k && em) em.textContent = eur((k.lo + k.hi) / 2); }
}
function go(i) { E().at = Math.max(0, Math.min(ELEMENTS.length - 1, i)); showAll = false; SF.save(); render(); scrollTo({ top: 0, behavior: 'smooth' }); }
function next() { const e = E(); if (e.at === ELEMENTS.length - 1) showRaumbuch(); else go(e.at + 1); }

$('planMain').addEventListener('click', ev => {
  const t = ev.target.closest('button'); if (!t) return;
  const e = E(), el = ELEMENTS[e.at];
  if (t.dataset.pick) {
    const same = e.pick[el.id] === t.dataset.pick;
    e.pick[el.id] = same ? undefined : t.dataset.pick;
    if (same) delete e.pick[el.id];
    SF.save(); render();
    if (!same) setTimeout(next, 450);
  } else if (t.dataset.budget) { e.budget = +t.dataset.budget; SF.save(); render(); }
  else if (t.dataset.q) {
    e.qty ||= {};
    const d = +t.dataset.q, step = UNIT(el.id).step;
    if (!d) delete e.qty[el.id];
    else e.qty[el.id] = Math.max(step, qty(el.id) + d * step);
    SF.save(); render();
  }
  else if (t.id === 'moreProd') { showAll = !showAll; render(); }
  else if (t.id === 'pPrev') go(e.at - 1);
  else if (t.id === 'pSkip') { if (!e.pick[el.id]) e.pick[el.id] = null; SF.save(); next(); }
  else if (t.id === 'pNext') next();
});
$('planRooms').addEventListener('click', ev => { const b = ev.target.closest('[data-room]'); if (b) go(ELEMENTS.findIndex(x => x.room === b.dataset.room)); });
$('planSide').addEventListener('click', ev => { const li = ev.target.closest('[data-el]'); if (li) go(ELEMENTS.findIndex(x => x.id === li.dataset.el)); });
$('planSide').addEventListener('toggle', ev => { if (ev.target.matches?.('.t-house')) houseOpen = ev.target.open; }, true);
$('planSide').addEventListener('change', ev => {
  const i = ev.target, e = E(), v = Math.max(0, Math.round(+i.value || 0));
  if (i.dataset.target !== undefined) e.target = v || 0;
  else if (i.dataset.house) {
    e.house ||= {};
    if (i.dataset.house === 'wf') { e.house.wf = v >= 40 ? v : undefined; delete e.house.baths; delete e.house.kids; }
    else e.house[i.dataset.house] = Math.min(6, v);
  } else return;
  SF.save(); render(true);
});

// ---------- Raumbuch ----------
function listText() {
  const e = E(), pr = profile(), c = consistency();
  const lines = [`RAUMBUCH – Einrichtung im Detail · Stil: ${pr.p1.name}`, `Budgetrahmen: ${TIERS[e.budget]} · Konsistenz: ${c.score ?? '–'}/100`, ''];
  for (const r of EROOMS) {
    const els = ELEMENTS.filter(x => x.room === r.id && e.pick[x.id]);
    if (!els.length) continue;
    lines.push(r.name.toUpperCase());
    for (const x of els) { const p = PR[e.pick[x.id]], k = cost(p, x.id); lines.push(`- ${x.name}: ${p.brand === 'Typ' ? p.name : p.brand + ' ' + p.name} (${p.by}) – ${p.mat} · ${TIERS[p.tier]}${k ? ` · ${qtyText(x.id, k.q)} · ca. ${span(k.lo, k.hi)}` : ''}`); }
    lines.push('');
  }
  const k = costs();
  lines.push(`KOSTEN (Richtwerte): gewählt ca. ${span(k.lo, k.hi)}` + (k.open ? ` · mit ${k.open} offenen Posten hochgerechnet ca. ${span(k.plo, k.phi)}` : '') + (k.target ? ` · Budget ${eur(k.target)}` : ''));
  lines.push('');
  lines.push('Hinweise: ' + c.notes.map(n => n[1]).join(' '));
  lines.push('Preise sind grobe Richtwerte (Stand 2026, Listenpreise inkl. MwSt.); Preise, Ausführungen und Lieferzeiten bitte beim Fachhandel prüfen.');
  return lines.join('\n');
}
function showRaumbuch() {
  SF.show('raumbuch');
  const e = E(), pr = profile(), c = consistency(), { woods, metals } = materials();
  const boden = PR[e.pick.boden], wand = PR[e.pick.wand];
  const theme = `--p1:${pr.p1.palette[2][0]};--p1d:${pr.p1.palette[4][0]};--p1l:${pr.p1.palette[0][0]}`;
  const k = costs(), h = house();
  const rooms = EROOMS.map(r => {
    const els = ELEMENTS.filter(x => x.room === r.id && e.pick[x.id]);
    if (!els.length) return '';
    const rc = k.rooms[r.id];
    return `<section class="rb-room">
      <div class="rb-room-head"><p class="kicker">${esc(r.hint)}</p><h2>${esc(r.name)}</h2><p class="rb-sub">ca. ${span(rc.lo, rc.hi)}</p></div>
      <div class="rb-items">${els.map(x => { const p = PR[e.pick[x.id]]; const im = IMG[p.id]; return `
        <article class="rb-item">
          ${art(p, 'sm')}
          <div>
            <p class="kicker">${esc(x.name)}</p>
            <h3>${esc(p.brand === 'Typ' ? p.name : p.brand + ' · ' + p.name)}</h3>
            <p class="by">${esc(p.by)}</p>
            <p class="mat">${esc(p.mat)} · <span class="tier">${esc(TIERS[p.tier])}</span></p>
            ${priceHtml(p, x.id)}
            <p class="links"><a href="${esc(searchUrl(p))}" target="_blank" rel="noopener">Produkt suchen ↗</a>${im ? ` · <a href="${esc(im.link)}" target="_blank" rel="noopener">Bild auf Pinterest ↗</a>` : ''}</p>
          </div>
        </article>`; }).join('')}</div>
    </section>`;
  }).join('');
  const open = ELEMENTS.filter(x => !e.pick[x.id]);
  $('raumbuchBody').innerHTML = `<div class="rb" style="${theme}">
    <header class="rb-cover">
      <p class="kicker">Raumbuch · Einrichtung im Detail</p>
      <h1>${esc(pr.p1.name)}, bis ins Detail</h1>
      <p class="lead">${picked().length} ausgewählte Stücke und Materialien, abgestimmt auf Ihr Stilprofil und aufeinander. Budgetrahmen: ${esc(TIERS[e.budget])} · Richtwert ca. ${eur(k.mid)}.</p>
    </header>
    <section class="rb-concept">
      <div>
        <h2>Materialkonzept</h2>
        <div class="m-board big">
          ${boden ? `<div class="m-sw"><i style="background:${boden.col}"></i><b>Boden</b><small>${esc(boden.name)}</small></div>` : ''}
          ${wand ? `<div class="m-sw"><i style="background:${wand.col}"></i><b>Wand</b><small>${esc(wand.name)}</small></div>` : ''}
          ${[...woods.keys()].map(k => `<div class="m-sw"><i style="background:${WOODS[k][1]}"></i><b>${esc(WOODS[k][0])}</b><small>${esc(woods.get(k).join(', '))}</small></div>`).join('')}
          ${[...metals.keys()].map(k => `<div class="m-sw"><i style="background:${METALS[k][1]}"></i><b>${esc(METALS[k][0])}</b><small>${esc(metals.get(k).join(', '))}</small></div>`).join('')}
          ${pr.p1.palette.slice(0, 5).map(([h, n]) => `<div class="m-sw"><i style="background:${h}"></i><b>${esc(n)}</b><small>Stilpalette</small></div>`).join('')}
        </div>
      </div>
      <div class="cons big">
        <div class="ring" style="--v:${c.score ?? 0}"><b>${c.score ?? '–'}</b><small>Konsistenz</small></div>
        <ul>${c.notes.map(([k, t]) => `<li class="${k}">${esc(t)}</li>`).join('')}</ul>
      </div>
    </section>
    ${k.n ? costTable(k, h) : ''}
    ${rooms || '<p class="lead">Noch keine Auswahl – zurück zum Planer.</p>'}
    ${open.length ? `<section class="rb-open"><h2>Noch offen</h2><p>${open.map(x => esc(x.name)).join(' · ')}</p></section>` : ''}
    <section class="rb-note"><p class="small">Produktbeispiele sind echte Produkte bzw. Materialtypen mit Beispielherstellern. Preise sind grobe Richtwerte (Stand 2026); Preise, Ausführungen und Lieferzeiten bitte beim Fachhandel prüfen. Produktbilder stammen von öffentlichen Pinterest-Pins, die Rechte liegen bei den Urhebern – nur für den privaten Gebrauch.</p></section>
  </div>`;
}

function costTable(k, h) {
  const rows = EROOMS.filter(r => k.rooms[r.id].n).map(r => { const c = k.rooms[r.id];
    return `<tr><th>${esc(r.name)}</th><td>${c.n}</td><td>${eur((c.lo + c.hi) / 2)}</td><td>${span(c.lo, c.hi)}</td></tr>`; }).join('');
  const diff = k.target ? k.target - k.pmid : 0;
  return `<section class="rb-costs">
    <div><p class="kicker">Richtwerte für Ihr Haus</p><h2>Kostenübersicht</h2></div>
    <table>
      <thead><tr><th>Raum</th><th>Posten</th><th>Richtwert</th><th>Spanne</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr><th>Gewählt</th><td>${k.n}</td><td>${eur(k.mid)}</td><td>${span(k.lo, k.hi)}</td></tr>
        ${k.open ? `<tr class="muted"><th>Offene Posten, hochgerechnet</th><td>${k.open}</td><td>${eur((k.olo + k.ohi) / 2)}</td><td>${span(k.olo, k.ohi)}</td></tr>
        <tr class="total"><th>Gesamt inkl. Hochrechnung</th><td>${k.n + k.open}</td><td>${eur(k.pmid)}</td><td>${span(k.plo, k.phi)}</td></tr>` : ''}
        ${k.target ? `<tr class="${diff >= 0 ? 'ok' : 'warn'}"><th>Ihr Budget</th><td></td><td>${eur(k.target)}</td><td>${diff >= 0 ? `Puffer ≈ ${eur(diff)}` : `≈ ${eur(-diff)} darüber`}</td></tr>` : ''}
      </tfoot>
    </table>
    <p class="small">Grundlage: ${h.wf} m² Wohnfläche, ${h.baths} ${h.baths === 1 ? 'Bad' : 'Bäder'}, ${h.kids} Kinderzimmer. Richtpreise Stand 2026, Listenpreise inkl. MwSt.; Einbau nur, wo angegeben (Boden, Wand, Bad, Küche, Ofen). Nicht enthalten: Elektrogeräte, Matratzen, Elektroinstallation, Lieferung und Planung. Offene Posten sind mit dem Mittel Ihres Budgetrahmens hochgerechnet.</p>
  </section>`;
}

// ---------- Einstieg ----------
window.openPlan = () => { SF.show('plan'); render(); };
$('planHome').onclick = () => SF.home();
$('toRaumbuch').onclick = showRaumbuch;
$('rbBack').onclick = window.openPlan;
$('rbBook').onclick = () => SF.book();
$('rbPrint').onclick = () => print();
$('rbCopy').onclick = () => navigator.clipboard.writeText(listText()).then(() => SF.toast('Einkaufsliste kopiert.'), () => SF.toast('Kopieren nicht möglich – bitte Text markieren.'));
}
