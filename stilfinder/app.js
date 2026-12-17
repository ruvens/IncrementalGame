// Stilfinder – Logik: Bildsuche, Wischen, Profil und Lookbook.
{
const KEY = 'stilfinder.v1';
const PER_CAT = STYLES.length;          // Runde 1: jeder Stil einmal pro Kategorie
const MIN_READY = 66;                  // so viele Bewertungen schalten das Profil frei
const MIN_PER_CAT = 5;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const S = Object.fromEntries(STYLES.map(s => [s.id, s]));
const C = Object.fromEntries(CATS.map(c => [c.id, c]));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---------- Zustand ----------
let st = load() || fresh();
function fresh() { return { plan: [], votes: [], pool: {}, used: [], bad: [], round: 0 }; }
function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch { /* voll oder gesperrt */ } }

function roundOne() {
  // Kategorien abwechseln, damit es nicht monoton wird; pro Kategorie jeder Stil einmal.
  const perCat = Object.fromEntries(CATS.map(c => [c.id, shuffle(STYLES.map(s => s.id))]));
  const plan = [];
  for (let r = 0; r < PER_CAT; r++) for (const c of shuffle(CATS.map(c => c.id))) plan.push({ cat: c, style: perCat[c][r] });
  return plan;
}
function refineRound() {
  // Runde 2+: die drei Spitzenstile gegeneinander schärfen, plus Kategorie-Sieger.
  const top = ranking().slice(0, 3).map(r => r.id);
  const plan = [];
  for (const c of CATS) {
    const cw = ranking(c.id)[0].id;
    const set = [...new Set([...top, cw])];
    for (const s of set) plan.push({ cat: c.id, style: s });
  }
  return shuffle(plan);
}

// ---------- Bildsuche (Openverse, Fallback Wikimedia Commons) ----------
const inflight = {};
let lastReq = 0, ovBlocked = false;
const wait = ms => new Promise(r => setTimeout(r, ms));
async function pace() { const d = lastReq + 1600 - Date.now(); lastReq = Math.max(Date.now(), lastReq + 1600); if (d > 0) await wait(d); }

function pool(style, cat) {
  const k = style + '|' + cat;
  if (st.pool[k]) return Promise.resolve(st.pool[k]);
  if (!inflight[k]) inflight[k] = fetchPool(style, cat).then(list => { st.pool[k] = list; save(); delete inflight[k]; return list; });
  return inflight[k];
}
async function fetchPool(style, cat) {
  const q = S[style].q[cat];
  let list = [];
  if (!ovBlocked) {
    try { await pace(); list = await openverse(q); } catch (e) { if (e.status === 429 || e.status === 401) ovBlocked = true; }
  }
  if (list.length < 4) {
    try { list = list.concat(await commons(q)); } catch { /* beide Quellen leer */ }
  }
  return list;
}
async function openverse(q) {
  const u = 'https://api.openverse.org/v1/images/?page_size=20&mature=false&category=photograph&q=' + encodeURIComponent(q);
  const r = await fetch(u);
  if (!r.ok) throw Object.assign(new Error('openverse'), { status: r.status });
  const d = await r.json();
  return (d.results || [])
    .filter(x => x.url && (!x.width || x.width >= 640) && (!x.width || !x.height || (x.width / x.height > 0.55 && x.width / x.height < 2.3)))
    .map(x => ({
      id: 'ov:' + x.id, src: x.url, alt: x.thumbnail,
      title: x.title || '', creator: x.creator || 'unbekannt',
      license: ((x.license || '').toUpperCase() === 'CC0' ? 'CC0' : (x.license || '').toLowerCase() === 'pdm' ? 'Public Domain' : 'CC ' + (x.license || '').toUpperCase() + ' ' + (x.license_version || '')).trim(),
      link: x.foreign_landing_url || x.url, source: x.source || 'openverse',
    }));
}
async function commons(q) {
  const u = 'https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=20'
    + '&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=1280&gsrsearch=' + encodeURIComponent(q + ' filetype:bitmap');
  const r = await fetch(u);
  if (!r.ok) throw new Error('commons');
  const d = await r.json();
  const strip = h => { const t = document.createElement('div'); t.innerHTML = h || ''; return t.textContent.trim(); };
  return Object.values(d.query?.pages || {})
    .map(p => ({ p, i: p.imageinfo?.[0] }))
    .filter(({ i }) => i && i.thumburl && i.width >= 800 && i.width / i.height > 0.55 && i.width / i.height < 2.3)
    .map(({ p, i }) => ({
      id: 'wc:' + p.pageid, src: i.thumburl, alt: i.url,
      title: p.title.replace(/^File:|\.\w+$/g, ''), creator: strip(i.extmetadata?.Artist?.value).slice(0, 80) || 'unbekannt',
      license: strip(i.extmetadata?.LicenseShortName?.value) || 'siehe Quelle', link: i.descriptionurl, source: 'Wikimedia Commons',
    }));
}

// Bild für einen Planeintrag auswählen und vorladen
const preloaded = {};
function preload(img) {
  if (preloaded[img.id]) return preloaded[img.id];
  return preloaded[img.id] = new Promise(res => {
    const el = new Image();
    el.referrerPolicy = 'no-referrer';
    el.onload = () => res(true);
    el.onerror = () => { if (img.alt && el.src !== img.alt) { img.src = img.alt; el.src = img.alt; } else res(false); };
    el.src = img.src;
  });
}
async function resolve(item) {
  if (item.img) return item;
  const list = await pool(item.style, item.cat);
  for (const img of list) {
    if (st.used.includes(img.id) || st.bad.includes(img.id) || plannedIds().has(img.id)) continue;
    item.img = img;
    if (await preload(img)) return item;
    st.bad.push(img.id); item.img = null;
  }
  item.dead = true;
  return item;
}
const plannedIds = () => new Set(st.plan.filter(p => p.img).map(p => p.img.id));

// Vorausladen: die nächsten Karten auflösen, weitere Suchen im Hintergrund anstoßen
function warm() {
  st.plan.slice(0, 4).forEach(p => resolve(p).then(() => {
    if ($('swipe').hidden || document.querySelector('.card.drag')) return;
    const deck = $('deck');
    if ((p === st.plan[0] && !deck.querySelector('.card.top')) || (p === st.plan[1] && !deck.querySelector('.card.under'))) render();
  }));
  st.plan.slice(0, 24).forEach(p => pool(p.style, p.cat));
}

// ---------- Bewertung ----------
function ranking(cat) {
  const acc = Object.fromEntries(STYLES.map(s => [s.id, { s: 0, n: 0, love: 0, like: 0, nope: 0 }]));
  for (const v of st.votes) {
    if (!v.v || (cat && v.cat !== cat)) continue;
    const a = acc[v.style]; a.s += v.v; a.n++;
    if (v.v === 2) a.love++; else if (v.v === 1) a.like++; else a.nope++;
  }
  return STYLES.map(s => {
    const a = acc[s.id], aff = a.s / (a.n + 1.5);
    return { id: s.id, ...a, aff, pct: Math.round(Math.max(0, Math.min(1, (aff + 1) / 3)) * 100) };
  }).sort((x, y) => y.aff - x.aff || y.love - x.love);
}
const rated = () => st.votes.filter(v => v.v !== 0);
function perCat() { const m = Object.fromEntries(CATS.map(c => [c.id, 0])); rated().forEach(v => m[v.cat]++); return m; }
function ready() { const pc = perCat(); return rated().length >= MIN_READY && CATS.every(c => pc[c.id] >= MIN_PER_CAT); }
function confidence() {
  const r = ranking(), n = rated().length;
  const gap = r[0].aff - r[3].aff;
  if (n >= 100 && gap > 0.5) return ['hoch', 'Ihr Profil ist klar und gut abgesichert.'];
  if (n >= MIN_READY && gap > 0.3) return ['gut', 'Das Profil ist aussagekräftig. Eine Verfeinerungsrunde macht es noch schärfer.'];
  return ['vorläufig', 'Die Spitzenstile liegen eng beieinander – eine Verfeinerungsrunde hilft.'];
}

function vote(v) {
  const item = st.plan[0];
  if (!item || !item.img || busy) return;
  busy = true;
  const card = $('deck').querySelector('.card.top');
  const dir = v === 2 ? 'up' : v === 1 ? 'right' : v === -1 ? 'left' : 'down';
  if (card) { card.classList.add('fly-' + dir); card.style.transform = ''; }
  const i = item.img;
  st.votes.push({ cat: item.cat, style: item.style, v, id: i.id, src: i.src, title: i.title, creator: i.creator, license: i.license, link: i.link, source: i.source });
  st.used.push(i.id);
  st.plan.shift();
  if (v === 0) {
    // Ersatzbild desselben Stils nachschieben, damit die Stichprobe vollständig bleibt
    const tries = st.votes.filter(x => x.v === 0 && x.cat === item.cat && x.style === item.style).length;
    if (tries < 3) st.plan.splice(Math.min(3, st.plan.length), 0, { cat: item.cat, style: item.style });
  }
  save();
  setTimeout(() => { busy = false; afterVote(); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260);
}
let busy = false;
function afterVote() {
  if (!st.plan.length) { showResult(true); return; }
  render(); warm();
  if (ready() && !st.readyShown) { st.readyShown = true; save(); toast('Ihr Profil ist bereit – tippen Sie oben auf „Profil“ oder wischen Sie weiter für mehr Genauigkeit.'); }
}
function undo() {
  const last = st.votes.pop();
  if (!last) return;
  st.used = st.used.filter(id => id !== last.id);
  st.plan.unshift({ cat: last.cat, style: last.style, img: { id: last.id, src: last.src, title: last.title, creator: last.creator, license: last.license, link: last.link, source: last.source } });
  save(); render();
}

// ---------- Darstellung Wischen ----------
function show(id) { for (const s of document.querySelectorAll('.screen')) s.hidden = s.id !== id; scrollTo(0, 0); }

function render() {
  // tote Einträge (keine Bilder gefunden) überspringen
  while (st.plan[0]?.dead) st.plan.shift();
  if (!st.plan.length) { showResult(true); return; }
  const item = st.plan[0];
  $('catLabel').textContent = C[item.cat].label;
  $('catHint').textContent = C[item.cat].hint;
  const pc = perCat();
  $('progress').innerHTML = CATS.map(c => `<span title="${esc(c.label)}: ${pc[c.id]} bewertet"><i style="width:${Math.min(100, pc[c.id] / PER_CAT * 100)}%"></i></span>`).join('');
  const n = rated().length, total = n + st.plan.length;
  $('count').textContent = `${n} von ca. ${total} Bildern bewertet` + (ready() ? ' · Profil bereit' : ` · Profil ab ${MIN_READY}`);
  $('toProfile').disabled = !ready();
  $('bUndo').disabled = !st.votes.length;

  const deck = $('deck');
  deck.querySelectorAll('.card').forEach(c => c.remove());
  if (!item.img) {
    $('loading').hidden = false;
    $('loadMsg').textContent = 'Bilder werden geladen …';
    resolve(item).then(() => { if (st.plan[0] === item) render(); });
    return;
  }
  $('loading').hidden = true;
  const next = st.plan[1]?.img;
  if (next) deck.insertAdjacentHTML('beforeend', cardHtml(next, 'under'));
  deck.insertAdjacentHTML('beforeend', cardHtml(item.img, 'top'));
  bindDrag(deck.querySelector('.card.top'));
}
function cardHtml(img, cls) {
  return `<div class="card ${cls}">
    <img src="${esc(img.src)}" alt="${esc(img.title)}" referrerpolicy="no-referrer" draggable="false">
    <span class="stamp like">Ja</span><span class="stamp nope">Nein</span><span class="stamp love">Liebe</span>
    <a class="credit" href="${esc(img.link)}" target="_blank" rel="noopener">Foto: ${esc(img.creator)} · ${esc(img.license)}</a>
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
    card.style.setProperty('--like', Math.max(0, Math.min(1, dx / 110)));
    card.style.setProperty('--nope', Math.max(0, Math.min(1, -dx / 110)));
    card.style.setProperty('--love', Math.max(0, Math.min(1, -dy / 110)) * (Math.abs(dx) < 80 ? 1 : 0));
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

// ---------- Profil ----------
function showResult(auto) {
  if (!rated().length) { show('swipe'); return; }
  show('result');
  const r = ranking(), [conf, confText] = confidence();
  const best = (styleId, cats) => st.votes.filter(v => v.style === styleId && v.v > 0 && (!cats || cats.includes(v.cat))).sort((a, b) => b.v - a.v)[0];
  const medal = ['Ihr Stil', 'Platz 2', 'Platz 3'];
  $('resultBody').innerHTML = `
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
    <h2 class="sec">Nach Kategorie</h2>
    <div class="catgrid">${CATS.map(c => { const w = ranking(c.id)[0]; return `
      <div><small>${esc(c.label)}</small><b>${w.s > 0 ? esc(S[w.id].short) : '—'}</b></div>`; }).join('')}</div>
    <div class="res-actions">
      <button class="btn primary" id="openBook">Lookbook erstellen</button>
      <button class="btn ghost" id="refine">Verfeinern (ca. ${CATS.length * 3} Bilder)</button>
    </div>
    ${auto ? '<p class="small">Alle geplanten Bilder sind bewertet. Mit „Verfeinern“ werden Ihre Spitzenstile noch einmal gegeneinander getestet.</p>' : ''}`;
  $('openBook').onclick = showBook;
  $('refine').onclick = () => { st.round++; st.plan = st.plan.concat(refineRound()); save(); show('swipe'); render(); warm(); };
}

// ---------- Lookbook ----------
function showBook() {
  show('book');
  const r = ranking(), [p1, p2, p3] = r.map(x => S[x.id]);
  const likes = st.votes.filter(v => v.v > 0).sort((a, b) => b.v - a.v);
  const imgsFor = (cat, n) => likes.filter(v => v.cat === cat).slice(0, n);
  const hero = likes.find(v => ['fassade', 'dach', 'garten'].includes(v.cat)) || likes[0];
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
        <p class="body">${esc(ws.t[c.id])}</p>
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

    <section class="spread kaffee">
      <div>
        <p class="kicker">Die Kaffeemühle in Ihrem Stil</p>
        <h2>Ein Würfel mit Zeltdach – neu gelesen</h2>
        <p class="body">Die Münchner Kaffeemühle ist ein nahezu quadratischer, zweigeschossiger Baukörper mit flachem Zelt- oder Walmdach. Ihre Stärke ist die ruhige, kompakte Form – sie verträgt sehr unterschiedliche Stilsprachen.</p>
        <p class="body big">${esc(p1.kaffee)}</p>
        <p class="body muted">Variante mit Platz 2: ${esc(p2.kaffee)}</p>
        <p class="small">Hinweis: Dachform, Dachneigung, Farbe und Material können durch Bebauungsplan oder Gestaltungssatzung vorgegeben sein – bitte mit Architekt und Lokalbaukommission abstimmen.</p>
      </div>
      <svg viewBox="0 0 400 400" class="house big" aria-hidden="true">
        <rect x="0" y="352" width="400" height="48" fill="var(--p1l)"/>
        <polygon points="62,160 200,${p1.id === 'modern' || p1.id === 'midcentury' ? 128 : p1.id === 'alpin' ? 80 : 96} 338,160" fill="var(--p1d)"/>
        <rect x="86" y="160" width="228" height="192" fill="var(--p1l)" stroke="var(--p1d)" stroke-width="2"/>
        <g fill="var(--p1)">${p1.id === 'klassisch' ? '<rect x="86" y="250" width="228" height="6"/>' : ''}
          <rect x="110" y="184" width="46" height="${p1.id === 'modern' ? 70 : 52}"/><rect x="177" y="184" width="46" height="${p1.id === 'modern' ? 70 : 52}"/><rect x="244" y="184" width="46" height="${p1.id === 'modern' ? 70 : 52}"/>
          <rect x="110" y="276" width="46" height="62"/><rect x="244" y="276" width="46" height="62"/></g>
        <rect x="181" y="278" width="38" height="74" fill="var(--p1d)"/>
      </svg>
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

    <section class="spread credits">
      <p class="kicker">Bildnachweise</p>
      <h2>Fotografinnen und Fotografen</h2>
      <p class="small">Alle Fotos stammen aus Openverse bzw. Wikimedia Commons und stehen unter den genannten Lizenzen. Die Rechte liegen bei den Urhebern.</p>
      <ol>${[...used.values()].map(v => `<li><a href="${esc(v.link)}" target="_blank" rel="noopener">${esc(v.title || 'Foto')}</a> – ${esc(v.creator)}, ${esc(v.license)} (${esc(v.source)})</li>`).join('')}</ol>
    </section>
  </div>`;
  $('copyBrief').onclick = () => navigator.clipboard.writeText(brief).then(() => toast('Briefing kopiert.'), () => toast('Kopieren nicht möglich – bitte Text im Lookbook markieren.'));
}

function briefing(r) {
  const [a, b, c] = r.map(x => S[x.id]);
  const lines = [
    'STILBRIEFING – Neubau Einfamilienhaus (Kaffeemühle), München',
    `Hauptstil: ${a.name} (${r[0].pct}% Match) – ${a.tagline}`,
    `Platz 2: ${b.name} (${r[1].pct}%)  ·  Platz 3: ${c.name} (${r[2].pct}%)`,
    `Mischung: 70 / 20 / 10  ·  Basis ${rated().length} bewertete Fotos`,
    '',
    'Kaffeemühle: ' + a.kaffee,
    '',
  ];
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
  if (!st.plan.length && !st.votes.length) { st.plan = roundOne(); save(); }
  show('swipe'); render(); warm();
}
function initIntro() {
  const has = st.votes.length > 0;
  $('resume').hidden = !has; $('reset').hidden = !has;
  $('start').textContent = has ? 'Profil ansehen' : 'Los geht’s';
  $('start').onclick = () => has && !st.plan.length ? showResult(true) : has ? showResult(false) : start();
  if (!has) { if (!st.plan.length) { st.plan = roundOne(); save(); } warm(); } // schon während des Lesens vorladen
}
$('resume').onclick = start;
$('reset').onclick = () => { st = fresh(); st.plan = roundOne(); save(); initIntro(); toast('Neu gestartet.'); };
$('home').onclick = $('home2').onclick = () => { show('intro'); initIntro(); };
$('toProfile').onclick = () => showResult(false);
$('backSwipe').onclick = () => { if (!st.plan.length) { st.plan = refineRound(); save(); } show('swipe'); render(); warm(); };
$('bookBack').onclick = () => showResult(false);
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
// alte Planeinträge ohne Bild-Promise nach Reload sauber halten
st.plan.forEach(p => { if (p.dead) delete p.dead; });
initIntro();
}
