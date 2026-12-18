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
function render() {
  const e = E(), el = ELEMENTS[e.at], room = EROOMS.find(r => r.id === el.room);
  const list = ranked(el.id), sel = e.pick[el.id];
  const shown = showAll ? list : list.slice(0, 4);
  if (sel && !shown.some(a => a.p.id === sel)) shown.push(list.find(a => a.p.id === sel));
  $('planRooms').innerHTML = EROOMS.map(r => {
    const els = ELEMENTS.filter(x => x.room === r.id), done = els.filter(x => x.id in e.pick).length;
    return `<button class="${r.id === room.id ? 'on' : ''} ${done === els.length ? 'done' : ''}" data-room="${r.id}">${esc(r.name)}<small>${done}/${els.length}</small></button>`;
  }).join('');
  $('planMain').innerHTML = `
    <div class="plan-head">
      <p class="kicker">${esc(room.name)} · Bauteil ${e.at + 1} von ${ELEMENTS.length}</p>
      <h2>${esc(el.name)}</h2>
      <p class="lead">${esc(el.hint)}</p>
      <div class="budget" role="group" aria-label="Budgetrahmen">${TIERS.slice(1).map((t, i) => `<button class="${e.budget === i + 1 ? 'on' : ''}" data-budget="${i + 1}">${esc(t)}</button>`).join('')}</div>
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
    <h4>Gewählt</h4>
    <ol class="picks">${ELEMENTS.filter(x => e.pick[x.id]).map(x => { const p = PR[e.pick[x.id]]; return `<li data-el="${x.id}"><span>${esc(x.name)}</span><b>${esc(p.brand === 'Typ' ? p.name : p.brand + ' ' + p.name)}</b></li>`; }).join('') || '<li class="empty">Noch nichts gewählt.</li>'}</ol>`;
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
  else if (t.id === 'moreProd') { showAll = !showAll; render(); }
  else if (t.id === 'pPrev') go(e.at - 1);
  else if (t.id === 'pSkip') { if (!e.pick[el.id]) e.pick[el.id] = null; SF.save(); next(); }
  else if (t.id === 'pNext') next();
});
$('planRooms').addEventListener('click', ev => { const b = ev.target.closest('[data-room]'); if (b) go(ELEMENTS.findIndex(x => x.room === b.dataset.room)); });
$('planSide').addEventListener('click', ev => { const li = ev.target.closest('[data-el]'); if (li) go(ELEMENTS.findIndex(x => x.id === li.dataset.el)); });

// ---------- Raumbuch ----------
function listText() {
  const e = E(), pr = profile(), c = consistency();
  const lines = [`RAUMBUCH – Einrichtung im Detail · Stil: ${pr.p1.name}`, `Budgetrahmen: ${TIERS[e.budget]} · Konsistenz: ${c.score ?? '–'}/100`, ''];
  for (const r of EROOMS) {
    const els = ELEMENTS.filter(x => x.room === r.id && e.pick[x.id]);
    if (!els.length) continue;
    lines.push(r.name.toUpperCase());
    for (const x of els) { const p = PR[e.pick[x.id]]; lines.push(`- ${x.name}: ${p.brand === 'Typ' ? p.name : p.brand + ' ' + p.name} (${p.by}) – ${p.mat} · ${TIERS[p.tier]}`); }
    lines.push('');
  }
  lines.push('Hinweise: ' + c.notes.map(n => n[1]).join(' '));
  lines.push('Preisklassen sind Richtwerte; Preise, Ausführungen und Lieferzeiten bitte beim Fachhandel prüfen.');
  return lines.join('\n');
}
function showRaumbuch() {
  SF.show('raumbuch');
  const e = E(), pr = profile(), c = consistency(), { woods, metals } = materials();
  const boden = PR[e.pick.boden], wand = PR[e.pick.wand];
  const theme = `--p1:${pr.p1.palette[2][0]};--p1d:${pr.p1.palette[4][0]};--p1l:${pr.p1.palette[0][0]}`;
  const rooms = EROOMS.map(r => {
    const els = ELEMENTS.filter(x => x.room === r.id && e.pick[x.id]);
    if (!els.length) return '';
    return `<section class="rb-room">
      <div class="rb-room-head"><p class="kicker">${esc(r.hint)}</p><h2>${esc(r.name)}</h2></div>
      <div class="rb-items">${els.map(x => { const p = PR[e.pick[x.id]]; const im = IMG[p.id]; return `
        <article class="rb-item">
          ${art(p, 'sm')}
          <div>
            <p class="kicker">${esc(x.name)}</p>
            <h3>${esc(p.brand === 'Typ' ? p.name : p.brand + ' · ' + p.name)}</h3>
            <p class="by">${esc(p.by)}</p>
            <p class="mat">${esc(p.mat)} · <span class="tier">${esc(TIERS[p.tier])}</span></p>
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
      <p class="lead">${picked().length} ausgewählte Stücke und Materialien, abgestimmt auf Ihr Stilprofil und aufeinander. Budgetrahmen: ${esc(TIERS[e.budget])}.</p>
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
    ${rooms || '<p class="lead">Noch keine Auswahl – zurück zum Planer.</p>'}
    ${open.length ? `<section class="rb-open"><h2>Noch offen</h2><p>${open.map(x => esc(x.name)).join(' · ')}</p></section>` : ''}
    <section class="rb-note"><p class="small">Produktbeispiele sind echte Produkte bzw. Materialtypen mit Beispielherstellern. Preisklassen sind grobe Richtwerte (Stand 2026); Preise, Ausführungen und Lieferzeiten bitte beim Fachhandel prüfen. Produktbilder stammen von öffentlichen Pinterest-Pins, die Rechte liegen bei den Urhebern – nur für den privaten Gebrauch.</p></section>
  </div>`;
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
