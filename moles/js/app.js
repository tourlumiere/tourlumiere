/* La machine de Moles — interface */
(() => {
'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
let lang = (localStorage.getItem('moles-lang') || (navigator.language || '').slice(0, 2)) === 'en' ? 'en' : 'fr';
const T = (fr, en) => lang === 'en' ? en : fr;
const fmt = (v, d = 2) => (v === null || v === undefined || Number.isNaN(v)) ? '—' : (typeof v === 'number' ? v.toFixed(d) : v);
const items = new Map(); let order = [], sel = null, running = false, nextId = 1;
const params = { capacity: 100, weights: { red: 1, rep: 1, sym: 1, opt: 1 }, thr: 'q0.75', semantic: false, seed: 0, compose: 'criteria', levelW: { I: 1, II: 1, III: 1, IV: 1 } };
let seqResult = null;
let theta = NaN, clipState = '';
const worker = new Worker('js/worker.js?v=3');

/* ---------- small helpers */
function canvasOf(im, cls) { const c = document.createElement('canvas'); c.width = im.w; c.height = im.h; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(im.data), im.w, im.h), 0, 0); if (cls) c.className = cls; return c; }
function el(tag, attrs = {}, html) { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (html !== undefined) e.innerHTML = html; return e; }
function err(msg) { const e = $('#err'); e.textContent = msg; e.hidden = false; setTimeout(() => e.hidden = true, 9000); }
function state(html) { $('#state').innerHTML = html || ''; }

/* ---------- recomputation that does not need the worker: apperception, W, verdicts */
function partialW(r, l) { // the critic's table at one level
  const a = params.weights, sw = Math.max(1e-9, a.red + a.rep + a.sym + a.opt);
  return (a.red * r[l + '_R_markov'] + a.rep * r['lvl_' + l + '_rep'] + a.sym * r['lvl_' + l + '_sym'] + a.opt * r['lvl_' + l + '_opt']) / sw;
}
function recompute() {
  const its = order.map(id => items.get(id)).filter(it => it && it.row), rows = its.map(it => it.row);
  for (const it of its) {
    const r = it.row, lv = {}; MC.LV.forEach(l => lv[l] = { bits: r[l + '_bits'] });
    Object.assign(r, MC.apperception(lv, params.capacity));
    const a = params.weights, sw = Math.max(1e-9, a.red + a.rep + a.sym + a.opt);
    r.W_criteria = (a.red * r.critic_redundancy + a.rep * r.critic_repetitions + a.sym * r.critic_symmetry_elements / r.critic_symmetry_tested + a.opt * r.critic_optimum) / sw;
    let sl = 0, bw = 0; MC.LV.forEach(l => { const w = params.levelW[l]; r['W_level_' + l] = partialW(r, l); sl += w * r['W_level_' + l]; bw += w; });
    r.W_levels = sl / Math.max(bw, 1e-9);
    r.critic_value_W = params.compose === 'levels' ? r.W_levels : r.W_criteria;
    r.composition = params.compose;
    // the observer: perceived redundancy entered on the bench (SS p. 35, steps 3c–3d)
    MC.LV.forEach(l => { const o = it.obs && it.obs[l]; r['r_observed_' + l] = o ? (o - 1) / 4 : null; r['restriction_' + l] = o ? r[l + '_R'] - (o - 1) / 4 : null; });
  }
  theta = rows.length ? MC.thresholdValue(params.thr, rows.map(r => r.critic_value_W)) : NaN;
  rows.forEach(r => r.oeuvre = r.critic_value_W >= theta - 1e-12);
  $('#v-thr').textContent = Number.isNaN(theta) ? '' : 'θ = ' + theta.toFixed(3);
  renderStrip(); renderBench(); renderOeuvres(); renderCartes();
  $('#b-csv').disabled = $('#b-json').disabled = !rows.length;
}

/* ---------- adding images */
const MAXSIDE = 2048;
async function addBlob(blob, name) {
  let bmp; try { bmp = await createImageBitmap(blob); } catch (e) { err(T('Image illisible : ', 'Unreadable image: ') + name); return; }
  const s = Math.min(1, MAXSIDE / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, 0, 0, w, h);
  const rgba = g.getImageData(0, 0, w, h).data, rgb = new Uint8ClampedArray(w * h * 3); for (let i = 0; i < w * h; i++) { rgb[i * 3] = rgba[i * 4]; rgb[i * 3 + 1] = rgba[i * 4 + 1]; rgb[i * 3 + 2] = rgba[i * 4 + 2]; }
  let nm = name, k = 2; const names = new Set(order.map(id => items.get(id).name)); while (names.has(nm)) nm = name.replace(/(\.\w+)?$/, ` (${k++})$1`);
  const id = nextId++; items.set(id, { id, name: nm, row: null }); order.push(id);
  worker.postMessage({ type: 'add', id, name: nm, w, h, data: rgb.buffer }, [rgb.buffer]);
}
async function addFiles(files) {
  const imgs = [...files].filter(f => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp|bmp|tiff?)$/i.test(f.name)).sort((a, b) => (a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
  if (!imgs.length) return;
  state(T('Traducteur · lecture de ', 'Translator · reading ') + imgs.length + ' images…');
  for (const f of imgs) await addBlob(f, f.name);
  markStale();
}
const ETALONS = ['01_banal_uniforme.png', '02a_bruit_fin_sous_seuil.png', '02b_chaos_bruit_gros.png', '03_damier_periodique.png', '04_glyphes_aleatoires.png', '05_schema_bloc.png', '06_rosace_symetrique.png'];
async function loadEtalons() { state(T('Chargement des étalons…', 'Loading the test images…')); for (const n of ETALONS) { const b = await fetch('etalons/' + n).then(r => r.blob()); await addBlob(b, n); } markStale(); run(); }
function markStale() {
  for (const id of order) items.get(id).row = null;
  $('#empty').hidden = order.length > 0; $('#stage').hidden = !order.length; $('#b-run').disabled = !order.length || running;
  $('#corpus-line').innerHTML = order.length ? T(`<b>${order.length}</b> image${order.length > 1 ? 's' : ''} dans le corpus. `, `<b>${order.length}</b> image${order.length > 1 ? 's' : ''} in the corpus. `) + T('Le répertoire sera appris sur l’ensemble.', 'The repertoire will be learned from all of them.') : '';
  if (!sel && order.length) sel = order[0];
  if (!running) state(order.length ? T('En attente · lancez la machine', 'Waiting · run the machine') : '');
  recompute();
}

/* ---------- run */
function run() {
  if (!order.length || running) return;
  running = true; $('#b-run').disabled = true;
  worker.postMessage({ type: 'run', capacity: params.capacity, weights: params.weights, semantic: params.semantic, seed: params.seed });
}
const STAGES = { permutational: ['++ · Art permutationnel · exploration du champ', '++ · Permutational art · exploring the field'], repertoire: ['1 · Traducteur · apprentissage du répertoire', '1 · Translator · learning the repertoire'], voir: ['4 · Machine à voir', '4 · Seeing machine'], semantique: ['5 · Sémantique · changements de canal', '5 · Semantics · changes of channel'] };
worker.onmessage = ({ data: m }) => {
  if (m.type === 'added') { const it = items.get(m.id); if (!it) return; it.field = m.field; it.thumb = canvasOf(m.field).toDataURL(); renderStrip(); if (m.id === sel) renderBench(); }
  else if (m.type === 'stage') state(T(...STAGES[m.stage]) + (m.name ? ' · <i>' + m.name + '</i>' : '') + '…');
  else if (m.type === 'progress') state(`2–5 · ${T('analyse', 'analysis')} ${m.i + 1}/${m.n} · <i>${m.name}</i><span class="bar"><i style="width:${(100 * m.i / m.n).toFixed(0)}%"></i></span>`);
  else if (m.type === 'row') { const it = items.get(m.id); if (!it) return; Object.assign(it, { row: m.row, views: m.views, phantom: m.phantom, degr: m.degr, diag: m.diag, order: m.order, levels: m.levels, perms: null, pf: null }); recompute(); }
  else if (m.type === 'done') { running = false; $('#b-run').disabled = !order.length; const k = order.filter(id => items.get(id).row && items.get(id).row.oeuvre).length; state(order.length ? T(`Jugement rendu · ${k} œuvre${k > 1 ? 's' : ''} gardée${k > 1 ? 's' : ''} en mémoire sur ${order.length}`, `Judgement returned · ${k} work${k > 1 ? 's' : ''} kept in memory out of ${order.length}`) : ''); }
  else if (m.type === 'clip') {
    clipState = m.stage;
    if (m.stage === 'download') state(T('5 · Téléchargement du modèle CLIP', '5 · Downloading the CLIP model') + ` ${(m.got / 1e6).toFixed(0)} / ${(m.total / 1e6).toFixed(0)} Mo<span class="bar"><i style="width:${(100 * m.got / m.total).toFixed(0)}%"></i></span>`);
    else if (m.stage === 'compile' || m.stage === 'cache') state(T('5 · Préparation de CLIP…', '5 · Preparing CLIP…'));
    else if (m.stage === 'error') { err(T('Le canal sémantique n’a pas pu se charger : ', 'The semantic channel could not load: ') + m.msg); $('#c-sem').checked = params.semantic = false; }
  }
  else if (m.type === 'permuted') { const it = items.get(m.id); if (!it) return; it.perms = m.res; it.permMemory = m.memorySize; it.permBusy = false; if (m.id === sel) renderBench(); }
  else if (m.type === 'permutational') { const it = items.get(m.id); if (!it) return; it.pf = m; it.pfBusy = false; state(T(`Art permutationnel · ${m.explored.toLocaleString()} œuvres explorées`, `Permutational art · ${m.explored.toLocaleString()} works explored`)); if (m.id === sel) renderBench(); }
  else if (m.type === 'sequence') { seqResult = m; renderCartes(); }
  else if (m.type === 'error') { running = false; $('#b-run').disabled = false; err(m.msg); state(''); }
};

/* ---------- filmstrip */
function renderStrip() {
  const s = $('#strip'); s.querySelectorAll('.th').forEach(e => e.remove()); const add = $('#b-add');
  for (const id of order) {
    const it = items.get(id), d = el('div', { class: 'th' + (id === sel ? ' on' : '') + (it.row && it.row.oeuvre ? ' keep' : ''), title: it.name });
    d.innerHTML = (it.thumb ? `<img src="${it.thumb}" alt="">` : '<div style="width:76px;height:76px"></div>') + (it.row ? `<span class="w">W ${it.row.critic_value_W.toFixed(2)}</span>` : '') + '<button class="x" title="×">×</button>';
    d.onclick = e => { if (e.target.classList.contains('x')) { remove(id); return; } sel = id; renderStrip(); renderBench(); };
    s.insertBefore(d, add);
  }
}
function remove(id) { items.delete(id); order = order.filter(x => x !== id); worker.postMessage({ type: 'remove', id }); if (sel === id) sel = order[0] || null; markStale(); }

/* ---------- the bench */
const LVL_TXT = { I: ['4 px · 56 infrasignes', '4 px · 56 infrasigns'], II: ['8 px · supersignes', '8 px · supersigns'], III: ['16 px · supersignes', '16 px · supersigns'], IV: ['32 px · supersignes', '32 px · supersigns'] };
function ladderSVG(r) {
  const W = 330, H = 190, pad = { l: 34, r: 10, t: 14, b: 26 }, bits = MC.LV.map(l => Math.max(1, r[l + '_bits'])), lc = Math.log2(params.capacity);
  const ymax = Math.max(14, Math.ceil(Math.max(...bits.map(Math.log2), lc) + 1)), y = v => pad.t + (H - pad.t - pad.b) * (1 - v / ymax), bw = (W - pad.l - pad.r) / 4;
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  for (let v = 0; v <= ymax; v += 2) s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="#25211b"/><text x="${pad.l - 4}" y="${y(v) + 3}" text-anchor="end">2${String(v).split('').map(d=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[d]).join('')}</text>`;
  MC.LV.forEach((l, i) => {
    const v = Math.log2(bits[i]), crit = r.critical_level === l, over = bits[i] > params.capacity, x = pad.l + i * bw + bw * 0.22;
    s += `<rect x="${x}" width="${bw * 0.56}" y="${y(v)}" height="${y(0) - y(v)}" fill="${crit ? '#e2a03f' : over ? '#5a2a22' : '#4a4336'}"/>`;
    s += `<text x="${x + bw * 0.28}" y="${y(v) - 4}" text-anchor="middle" fill="${crit ? '#e2a03f' : '#bfb5a0'}">${bits[i] < 10 ? bits[i].toFixed(1) : Math.round(bits[i])}</text>`;
    s += `<text class="serif" x="${x + bw * 0.28}" y="${H - 8}" text-anchor="middle">${l}</text>`;
  });
  s += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(lc)}" y2="${y(lc)}" stroke="#d4553f" stroke-dasharray="4 3"/><text x="${pad.l + 4}" y="${y(lc) - 4}" fill="#d4553f">C₀ = ${params.capacity} bits</text>`;
  return s + '</svg>';
}
function dial(v, label, sub) {
  const a0 = Math.PI, a = a0 - Math.PI * Math.max(0, Math.min(1, v)), r = 34, cx = 44, cy = 42, p = (t) => `${cx + r * Math.cos(t)},${cy - r * Math.sin(t)}`;
  return `<div><svg viewBox="0 0 88 52"><path d="M${p(Math.PI)} A${r} ${r} 0 0 1 ${p(0)}" fill="none" stroke="#2e2a24" stroke-width="5"/><path d="M${p(Math.PI)} A${r} ${r} 0 0 1 ${p(a)}" fill="none" stroke="#efe6d2" stroke-width="5"/><line x1="${cx}" y1="${cy}" x2="${p(a).split(',')[0]}" y2="${p(a).split(',')[1]}" stroke="#e2a03f" stroke-width="1.5"/><text x="${cx}" y="${cy + 9}" text-anchor="middle" class="serif" style="font-size:14px">${sub || v.toFixed(2)}</text></svg><div class="lab">${label}</div></div>`;
}
function renderBench() {
  const st = $('#stage'); if (!sel || !items.get(sel)) { st.innerHTML = ''; return; }
  const it = items.get(sel), r = it.row;
  const b = el('div', { class: 'bench' });
  const verdict = r ? (r.oeuvre ? `<span class="verdict keep">${T('retenue · gardée en mémoire', 'kept · stored in memory')}</span>` : `<span class="verdict drop">${T('sous le taux de valeur · oubliée', 'below the rate of value · forgotten')}</span>`) : `<span class="verdict drop">${T('pas encore jugée', 'not yet judged')}</span>`;
  b.append(el('div', { class: 'title-row' }, `<h2>${it.name}</h2>${verdict}`));
  // 1 · levels
  const c1 = el('div', { class: 'card span12' }, `<h3><span class="n">1</span>${T('Traducteur · ce que voit le critique', 'Translator · what the critic sees')}</h3>`), lv = el('div', { class: 'levels' });
  const f0 = el('figure'); if (it.field) f0.append(canvasOf(it.field)); f0.append(el('figcaption', {}, `<b>${T('champ', 'field')}</b>${it.field ? it.field.w + '×' + it.field.h + ' px' : ''}`)); lv.append(f0);
  for (const l of MC.LV) {
    const f = el('figure', { class: r && r.critical_level === l ? 'crit' : '' });
    if (it.views) f.append(canvasOf(it.views[l])); else f.append(el('div', { style: 'aspect-ratio:1;border:1px solid var(--line)' }));
    f.append(el('figcaption', {}, `<b>${l}</b>${T(...LVL_TXT[l])}` + (r ? `<br>${it.levels[l].used}/${it.levels[l].K} ${T('signes', 'signs')} · H ${fmt(r[l + '_H'])} · ${fmt(r[l + '_bits'], 0)} bits` : '')));
    lv.append(f);
  }
  c1.append(lv); c1.append(el('p', { class: 'q' }, T('Chaque signe est peint de la couleur moyenne de ses occurrences : le critique ne distingue que des classes. Le niveau encadré est celui où l’image tient dans la fenêtre d’aperception.', 'Each sign is painted in the mean colour of its occurrences: the critic tells apart only classes. The framed level is the one at which the image fits the apperception window.'))); b.append(c1);
  // the observer (SS p. 35): perceived redundancy at each level, rated 1–5 as in the HfG seminars
  const obs = el('div', { class: 'obs' }, `<span class="obs-l">${T('Votre lecture · redondance perçue par niveau (1 = désordre, 5 = tout prévisible)', 'Your reading · perceived redundancy per level (1 = disorder, 5 = fully predictable)')}</span>`);
  for (const l of MC.LV) {
    const g = el('span', { class: 'obs-g' }, `<b>${l}</b>`);
    for (let k = 1; k <= 5; k++) { const bt = el('button', { class: 'obs-b' + (it.obs && it.obs[l] === k ? ' on' : '') }, String(k)); bt.onclick = () => { it.obs = it.obs || {}; it.obs[l] = it.obs[l] === k ? null : k; recompute(); }; g.append(bt); }
    if (r && r['r_observed_' + l] !== null && r['r_observed_' + l] !== undefined) g.append(el('span', { class: 'obs-v' }, `r<sub>calc</sub> ${fmt(r[l + '_R'])} − r<sub>obs</sub> ${fmt(r['r_observed_' + l])} = ${fmt(r['restriction_' + l])}`));
    obs.append(g);
  }
  c1.append(obs);
  if (!r) { st.replaceChildren(b); return; }
  // 2 · ladder
  const ai = r.apperception_index, lvlName = r.critical_level === 'overload' ? T('surcharge', 'overload') : T('niveau ', 'level ') + r.critical_level;
  b.append(el('div', { class: 'card span5' }, `<h3><span class="n">2</span>${T('Échelle d’aperception', 'Apperception ladder')}</h3>${ladderSVG(r)}<div class="kv"><span>${T('niveau critique', 'critical level')}</span><span>${lvlName}</span><span>${T('indice d’aperception', 'apperception index')}</span><span>${fmt(ai)}</span><span>${T('balayage du niveau I', 'scan of level I')} (16 bits/s)</span><span>${fmt(r.scan_seconds_I, 1)} s</span><span>${T('re-présentations pour épuiser le niveau I', 're-presentations to exhaust level I')}</span><span>${fmt(r.representations_I, 1)}</span><span>${T('banal ↔ original (I)', 'banal ↔ original (I)')}</span><span>${fmt(r.originality_I)}</span></div>`));
  // 3 · table of values
  const symTxt = `${r.critic_symmetry_elements}/${r.critic_symmetry_tested}`;
  const byLevel = MC.LV.map(l => `<tr><td>${l}</td><td>${fmt(r[l + '_R_markov'])}</td><td>${fmt(r['lvl_' + l + '_rep'])}</td><td>${fmt(r['lvl_' + l + '_sym'])}</td><td>${fmt(r['lvl_' + l + '_opt'])}</td><td><b>${fmt(r['W_level_' + l], 3)}</b></td><td>β ${params.levelW[l]}</td></tr>`).join('');
  b.append(el('div', { class: 'card span7' }, `<h3><span class="n">3</span>${T('Table de valeurs du critique', 'The critic’s table of values')}</h3><div class="dials">${dial(r.critic_redundancy, T('redondance', 'redundancy') + ' · α ' + params.weights.red)}${dial(r.critic_repetitions, T('répétitions', 'repetitions') + ' · α ' + params.weights.rep)}${dial(r.critic_symmetry_elements / r.critic_symmetry_tested, T('éléments de symétrie', 'symmetry elements') + ' · α ' + params.weights.sym, symTxt)}${dial(r.critic_optimum, T('« un peu trop »', '“a little too much”') + ' · α ' + params.weights.opt)}</div>
    <table class="lt"><tr><th>${T('niveau', 'level')}</th><th>R<sub>m</sub></th><th>${T('rép.', 'rep.')}</th><th>${T('sym.', 'sym.')}</th><th>opt.</th><th>W<sub>ℓ</sub></th><th></th></tr>${byLevel}</table>
    <div class="bigW"><span class="v" style="color:${r.oeuvre ? 'var(--ochre)' : 'var(--paper)'}">${r.critic_value_W.toFixed(3)}</span><span class="t">${params.compose === 'levels' ? T('composé par niveaux', 'composed over levels') + '<br>W = Σ β<sub>ℓ</sub> W<sub>ℓ</sub> / Σ β' : T('composé par critères (niveau II)', 'composed over criteria (level II)') + '<br>W = Σ αᵢ Wᵢ / Σ αᵢ'}<br>θ = ${fmt(theta, 3)} (${params.thr})</span><span class="t" style="margin-left:auto;text-align:right">Birkhoff O/C ${fmt(r.birkhoff_O_over_C)}<br>Moles O·C ${fmt(r.moles_O_times_C)} · Gunzenhäuser R/H ${fmt(r.gunzenhauser_R_over_H)}</span></div>
    <p class="q">${T('« une valeur globale résultant de la composition des valeurs partielles aux différents niveaux » (AO p. 29)', '“une valeur globale résultant de la composition des valeurs partielles aux différents niveaux” (AO p. 29)')}</p>`));
  // 3b · order: near, far, total; interaction of levels
  b.append(el('div', { class: 'card span6' }, `<h3><span class="n">3</span>${T('Ordre proche, ordre lointain', 'Near order, far order')}</h3>${orderSVG(it.order, r)}
    <div class="kv"><span>${T('ordre proche (4 px)', 'near order (4 px)')}</span><span>${fmt(r.order_near)}</span><span>${T('ordre lointain (32–64 px)', 'far order (32–64 px)')}</span><span>${fmt(r.order_far)}</span><span>${T('ordre total', 'total order')}</span><span>${fmt(r.order_total)}</span><span>${T('périodicité', 'periodicity')}</span><span>${fmt(r.periodicity)}</span><span>${T('interférence des niveaux', 'interference of levels')} I·II / II·III / III·IV</span><span>${fmt(r.interference_I_II)} / ${fmt(r.interference_II_III)} / ${fmt(r.interference_III_IV)}</span></div>
    <p class="q">${T('« Il peut arriver que l’ordre soit à la fois proche et lointain : nous dirons alors qu’il y a ordre total » (AO p. 27). Les courbes forment le « spectre d’ordre » de l’article sur les supersignes (fig. 2, p. 31 ; p. 32).', '“It may happen that order is both near and far: we shall then say there is total order” (AO p. 27). The curves make up the “spectrum of order” of the supersign article (fig. 2, p. 31; p. 32).')}</p>`));
  // 3c · aesthetic information as the field of dispersion
  const dbar = (sm, ae) => { const t = Math.max(sm + ae, 1e-9); return `<div class="dbar"><i class="s" style="width:${100 * sm / t}%"></i><i class="a" style="width:${100 * ae / t}%"></i></div>`; };
  b.append(el('div', { class: 'card span6' }, `<h3><span class="n">3</span>${T('Sémantique et esthétique, sans CLIP', 'Semantic and aesthetic, without CLIP')}</h3>
    <p class="q" style="margin-top:0">${T('Le message esthétique est « l’ensemble des variations » que subit un signe « tout en restant reconnaissable » (Moles 1978, p. 682). Information sémantique : quel signe ; information esthétique : quelle variation perceptible à l’intérieur du signe.', 'The aesthetic message is “the aggregate of the variations” a sign undergoes “while continuing to be recognizable” (Moles 1978, p. 682). Semantic information: which sign; aesthetic information: which perceptible variation within the sign.')}</p>
    <div class="kv"><span>${T('niveau II · sémantique / esthétique', 'level II · semantic / aesthetic')}</span><span>${fmt(r.H_semantic_II)} / ${fmt(r.H_aesthetic_II)} bits</span></div>${dbar(r.H_semantic_II, r.H_aesthetic_II)}
    <div class="kv"><span>${T('niveau III · sémantique / esthétique', 'level III · semantic / aesthetic')}</span><span>${fmt(r.H_semantic_III)} / ${fmt(r.H_aesthetic_III)} bits</span></div>${dbar(r.H_semantic_III, r.H_aesthetic_III)}
    <div class="legend-s"><i class="s"></i>${T('sémantique', 'semantic')} <i class="a"></i>${T('esthétique', 'aesthetic')}</div>`));
  // 4 · phantom
  const c4 = el('div', { class: 'card span4 phantom' }, `<h3><span class="n">4</span>${T('Machine à voir · forme fantôme', 'Seeing machine · phantom form')}</h3>`);
  if (it.phantom) c4.append(canvasOf(it.phantom));
  c4.append(el('div', { class: 'kv' }, `<span>${T('formes fantômes', 'phantom forms')}</span><span>${r.phantom_forms}</span><span>${T('distance de corrélation', 'correlation distance')}</span><span>${r.corr_length_px} px</span><span>${T('pente spectrale β', 'spectral slope β')}</span><span>${fmt(r.spectral_slope)}</span><span>${T('taux de bruit (approx.)', 'noise ratio (proxy)')}</span><span>${fmt(r.noise_ratio, 3)}</span>`));
  b.append(c4);
  // 4b · diagnostic matrix
  if (it.diag) {
    const F = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6'], FN = { F1: ['occultation aléatoire', 'random occlusion'], F2: ['réseau en quinconce', 'checkerboard net'], F3: ['bruit aléatoire', 'random noise'], F4: ['négatif', 'negative'], F5: ['superposition', 'superposition'], F6: ['coup d’œil', 'glimpse'] };
    let tbl = `<table class="diag"><tr><th></th>${F.map(f => `<th title="${T(...FN[f])}">${f}<br><span>${T(...FN[f])}</span></th>`).join('')}</tr>`;
    for (const l of MC.LV) tbl += `<tr><td>${l}</td>${F.map(f => { const v = it.diag.M[f] ? it.diag.M[f][l] : null; return v === null || v === undefined ? '<td class="na">—</td>' : `<td style="background:rgba(226,160,63,${(1 - v).toFixed(2)})">${(1 - v).toFixed(2)}</td>`; }).join('')}</tr>`;
    tbl += '</table>';
    const c4b = el('div', { class: 'card span8' }, `<h3><span class="n">4</span>${T('Matrice de diagnostic', 'Diagnostic matrix')}</h3>${tbl}`);
    const g = el('div', { class: 'thumbs' }); F.forEach(f => { if (it.diag.img[f]) { const fg = el('figure'); fg.append(canvasOf(it.diag.img[f])); fg.append(el('figcaption', {}, f)); g.append(fg); } }); c4b.append(g);
    c4b.append(el('p', { class: 'q' }, T('Chaque fonction perturbatrice détruit certains niveaux et en épargne d’autres (SS pp. 38–39) : la case donne la part de la distribution des signes du niveau qui est détruite (0 = intacte).', 'Each perturbing function destroys some levels and spares others (SS pp. 38–39): each cell gives the share of the level’s sign distribution that is destroyed (0 = intact).')));
    b.append(c4b);
  }
  // 5 · semantics (CLIP)
  const c5 = el('div', { class: 'card span12' }, `<h3><span class="n">5</span>${T('Changements de canal · Gravesano', 'Changes of channel · Gravesano')}</h3>`);
  if (it.degr) {
    c5.append(el('div', { html: '' }, bankSVG(r, it.degr.bands)));
    const NAMES = { ecretage: ['écrêtage infini', 'infinite clipping'], masquage: ['masquage (bruit)', 'masking (noise)'], contraction: ['contraction', 'contraction'], expansion: ['expansion', 'expansion'], lecture_inverse: ['lecture à l’envers', 'reverse playback'] }, g = el('div', { class: 'degr five' });
    for (const k in NAMES) { const f = el('figure'); f.append(canvasOf(it.degr[k])); f.append(el('figcaption', {}, `${T(...NAMES[k])}<br>s ${fmt(r['sem_' + k])}<div class="meter"><i style="width:${100 * r['sem_' + k]}%"></i></div>a ${fmt(r['aes_' + k])}<div class="meter a"><i style="width:${100 * r['aes_' + k]}%"></i></div>`)); g.append(f); }
    c5.append(g);
    c5.append(el('div', { class: 'kv' }, `<span>T_s ${T('(sens qui passe : filtrage, écrêtage, masquage, échelle)', '(meaning that travels: filtering, clipping, masking, scale)')}</span><span>${fmt(r.T_semantic)}</span><span>T_a ${T('(forme qui passe)', '(form that travels)')}</span><span>${fmt(r.T_aesthetic)}</span><span>D = T_s − T_a</span><span style="color:${r.semantic_dominance > 0 ? 'var(--ochre)' : 'var(--paper)'}">${fmt(r.semantic_dominance)}</span><span>${T('dépendance du sens envers l’agencement (1 − s, lecture à l’envers)', 'dependence of meaning on arrangement (1 − s, reverse playback)')}</span><span>${fmt(r.meaning_depends_on_arrangement)}</span>`));
    c5.append(el('p', { class: 'q' }, T('Moles faisait juger ces dégradations par des auditeurs ; ici, le « sens » qui survit est mesuré par CLIP, un modèle entraîné sur des images et légendes du web. C’est une substitution, non une reproduction de l’expérience.', 'Moles had listeners judge these degradations; here the “meaning” that survives is measured by CLIP, a model trained on web images and captions. This is a substitution, not a reproduction of the experiment.')));
  } else c5.append(el('p', { class: 'q' }, T('Canal sémantique éteint. Activez CLIP dans l’onglet Machine puis relancez : l’image sera filtrée bande par bande, écrêtée, masquée, contractée, dilatée et lue à l’envers, comme Moles traitait ses bandes à Gravesano.', 'Semantic channel off. Switch on CLIP in the Machine tab and run again: the image will be filtered band by band, clipped, masked, contracted, expanded and read backwards, as Moles treated his tapes at Gravesano.')));
  b.append(c5);
  // 6 · dimensions of the image (1976)
  const icon = r.iconicity_top !== undefined;
  let iconHTML = '';
  if (icon) { const levels = MC.ICONICITY_LEVELS, top = r.iconicity_top, exp = r.iconicity_expected; let bars = '', labs = ''; for (let i = levels.length - 1; i >= 0; i--) { const L = levels[i], h = L === top ? 100 : Math.max(6, 100 - 14 * Math.abs(L - exp)); bars += `<div class="${L === top ? 'top' : ''}" style="height:${h}%"></div>`; labs += `<span>${L}</span>`; } iconHTML = `<div class="icon-scale">${bars}</div><div class="icon-scale-l">${labs}</div>`; }
  const crit = r.critical_level === 'overload' ? 'IV' : r.critical_level;
  b.append(el('div', { class: 'card span6' }, `<h3><span class="n">6</span>${T('Dimensions de l’image (Moles 1976)', 'Dimensions of the image (Moles 1976)')}</h3>${iconHTML}
    <div class="kv"><span>${T('iconicité (lecture de CLIP ; 12 = l’objet, 0 = mots)', 'iconicity (CLIP’s reading; 12 = the object, 0 = words)')}</span><span>${icon ? r.iconicity_top + ' · ' + fmt(r.iconicity_expected, 1) : '—'}</span>
    <span>${T('complexité (bits nets, niveau I)', 'complexity (net bits, level I)')}</span><span>${fmt(r.I_bits, 0)}</span>
    <span>${T('prégnance (redondance au niveau critique)', 'pregnance (redundancy at the critical level)')}</span><span>${fmt(r[crit + '_R_markov'])}</span>
    <span>${T('trame sous le seuil (part de variance)', 'grain below threshold (share of variance)')}</span><span>${fmt(r.subliminal_grain)}</span>
    <span>${T('grandeur (part du champ visuel)', 'size (share of the visual field)')}</span><span>${T('dépend de la vision, non du fichier', 'depends on viewing, not on the file')}</span></div>`));
  // + · third attitude: applied aesthetics
  const cp = el('div', { class: 'card span6' }, `<h3><span class="n">+</span>${T('Esthétique appliquée (3ᵉ attitude)', 'Applied aesthetics (3rd attitude)')}</h3><p class="q" style="margin-bottom:6px">${T('Une source aléatoire prélève dans le répertoire de l’œuvre ; chaque signe est accepté ou rejeté selon ses règles de voisinage (première mémoire). La variante repasse devant le critique, puis est comparée à toutes les œuvres en mémoire (seconde mémoire) : elle doit être nouvelle.', 'A random source draws from the work’s repertoire; each sign is accepted or rejected against its neighbour rules (first memory). The variant goes back before the critic, then is compared with every work in memory (second memory): it must be new.')}</p>`);
  const pb = el('button', { class: 'btn' }, it.permBusy ? T('synthèse…', 'synthesising…') : T('Produire 4 variantes', 'Produce 4 variants')); pb.disabled = !!it.permBusy || running;
  pb.onclick = () => { it.permBusy = true; renderBench(); worker.postMessage({ type: 'permute', id: it.id, n: 4, seed: params.seed + MC.hashStr(it.name) % 100000 + Math.floor(Math.random() * 1000), capacity: params.capacity, weights: params.weights, memory: memoryIds() }); };
  cp.append(pb);
  if (it.perms) {
    const g = el('div', { class: 'perms' });
    it.perms.forEach(p => { const W = wOf(p.row), keep = W >= theta && p.novelty >= MC.P.NOUV_MIN, f = el('figure'); f.append(canvasOf(p.img)); f.append(el('figcaption', {}, `W ${W.toFixed(3)} · ${T('nouveauté', 'novelty')} ${p.novelty.toFixed(3)}<br>${T('plus proche', 'nearest')} : ${p.nearest}<br><span class="${keep ? 'keep' : ''}">${keep ? T('retenue', 'kept') : W < theta ? T('rejetée : valeur', 'rejected: value') : T('rejetée : déjà vue', 'rejected: already seen')}</span>`)); g.append(f); });
    cp.append(g); cp.append(el('p', { class: 'q' }, T(`Seconde mémoire : ${it.permMemory} œuvre(s) retenue(s), plus la source.`, `Second memory: ${it.permMemory} kept work(s), plus the source.`)));
  }
  b.append(cp);
  // ++ · fifth attitude: permutational art
  const cq = el('div', { class: 'card span12' }, `<h3><span class="n">++</span>${T('Art permutationnel (5ᵉ attitude)', 'Permutational art (5th attitude)')}</h3><p class="q" style="margin-bottom:6px">${T('Répertoire : les deux supersignes de niveau IV les plus fréquents de l’œuvre, dans leurs orientations distinctes (jusqu’à 8 éléments). Algorithme combinatoire : un motif de 2 × 2 cases répété en multiple. Le champ des possibles (jusqu’à 8⁴ = 4 096 œuvres) est exploré en entier, puis passé au crible de valeurs a priori (intelligibilité, symétrie, optimum) ; les meilleures repassent devant le critique et doivent être nouvelles.', 'Repertoire: the work’s two most frequent level-IV supersigns, in their distinct orientations (up to 8 elements). Combinatorial algorithm: a 2 × 2 motif repeated as a multiple. The field of possibilities (up to 8⁴ = 4,096 works) is explored in full, then sieved by a-priori values (intelligibility, symmetry, optimum); the best go back before the critic and must be new.')}</p>`);
  const qb = el('button', { class: 'btn' }, it.pfBusy ? T('exploration…', 'exploring…') : T('Explorer le champ des possibles', 'Explore the field of possibilities')); qb.disabled = !!it.pfBusy || running;
  qb.onclick = () => { it.pfBusy = true; renderBench(); worker.postMessage({ type: 'permutational', id: it.id, m: 2, top: 8, capacity: params.capacity, weights: params.weights, memory: memoryIds() }); };
  cq.append(qb);
  if (it.pf) {
    const p = it.pf, head = el('div', { class: 'pf-head' });
    const tl = el('div', { class: 'pf-tiles' }); p.tiles.forEach(t => tl.append(canvasOf(t))); head.append(tl);
    head.append(el('div', { class: 'pf-hist' }, histSVG(p.hist) + `<div class="kv"><span>${T('éléments du répertoire', 'repertoire elements')}</span><span>${p.elements}</span><span>${T('combinaisons explorées', 'combinations explored')}</span><span>${p.explored.toLocaleString()}</span><span>${T('œuvres distinctes', 'distinct works')}</span><span>${p.distinctWorks.toLocaleString()}</span></div>`));
    cq.append(head);
    const g = el('div', { class: 'perms eight' });
    p.keep.forEach(k => { const W = wOf(k.row || { critic_value_W: k.W }), keep = W >= theta && k.novelty >= MC.P.NOUV_MIN, f = el('figure'); f.append(canvasOf(k.img)); f.append(el('figcaption', {}, `${T('crible', 'sieve')} ${k.score.toFixed(2)} · W ${W.toFixed(2)}<br><span class="${keep ? 'keep' : ''}">${keep ? T('retenue', 'kept') : T('rejetée', 'rejected')}</span>`)); g.append(f); });
    cq.append(g);
  }
  b.append(cq);
  st.replaceChildren(b);
}
function memoryIds() { return order.filter(id => { const it = items.get(id); return it && it.row && it.row.oeuvre; }); }
function wOf(r) { if (!r) return NaN; if (r.lvl_I_rep === undefined) return r.critic_value_W; const a = params.weights, sw = Math.max(1e-9, a.red + a.rep + a.sym + a.opt); if (params.compose !== 'levels') return (a.red * r.critic_redundancy + a.rep * r.critic_repetitions + a.sym * r.critic_symmetry_elements / r.critic_symmetry_tested + a.opt * r.critic_optimum) / sw; let s = 0, bw = 0; MC.LV.forEach(l => { s += params.levelW[l] * partialW(r, l); bw += params.levelW[l]; }); return s / Math.max(bw, 1e-9); }
function orderSVG(o, r) { // after Fig. 2 of the supersign article (SS p. 31): restriction against autocorrelation distance
  if (!o) return '';
  const W = 360, H = 140, p = { l: 32, r: 26, t: 10, b: 30 }, lx = d => Math.log2(d / 4), xmax = lx(64), X = d => p.l + (W - p.l - p.r) * lx(d) / xmax, Y = v => p.t + (H - p.t - p.b) * (1 - v);
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  [0, .5, 1].forEach(v => s += `<line x1="${p.l}" x2="${W - p.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#25211b"/><text x="${p.l - 4}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`);
  s += `<path d="${o.values.map((v, i) => (i ? 'L' : 'M') + X(o.lags_px[i]) + ' ' + Y(v)).join('')}" fill="none" stroke="#e2a03f" stroke-width="1.6"/>`;
  o.values.forEach((v, i) => s += `<circle cx="${X(o.lags_px[i])}" cy="${Y(v)}" r="3" fill="#e2a03f"/><text x="${X(o.lags_px[i])}" y="${H - 16}" text-anchor="middle">${o.lags_px[i]} px</text>`);
  if (r) { const pts = MC.LV.map((l, i) => [4 * 2 ** i, r[l + '_R_markov'], l]); s += `<path d="${pts.map((q, i) => (i ? 'L' : 'M') + X(q[0]) + ' ' + Y(q[1])).join('')}" fill="none" stroke="#efe6d2" stroke-dasharray="3 3"/>`; pts.forEach(q => s += `<rect x="${X(q[0]) - 3}" y="${Y(q[1]) - 3}" width="6" height="6" fill="#efe6d2"/><text x="${X(q[0]) + 6}" y="${Y(q[1]) - 5}" fill="#efe6d2">${q[2]}</text>`); }
  s += `<text x="${(p.l + W - p.r) / 2}" y="${H - 3}" text-anchor="middle" fill="#efe6d2">${T('distance d’autocorrélation · ocre : signes du niveau I · blanc : chaque niveau à sa distance', 'autocorrelation distance · ochre: level-I signs · white: each level at its own distance')}</text>`;
  return s + '</svg>';
}
function bankSVG(r, bands) {
  const n = bands.length, W = 760, H = 150, p = { l: 34, r: 10, t: 12, b: 34 }, bw = (W - p.l - p.r) / n, Y = v => p.t + (H - p.t - p.b) * (1 - v);
  let s = `<svg viewBox="0 0 ${W} ${H}" class="bank">`;
  [0, .5, 1].forEach(v => s += `<line x1="${p.l}" x2="${W - p.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#25211b"/><text x="${p.l - 4}" y="${Y(v) + 3}" text-anchor="end">${v}</text>`);
  bands.forEach((bd, i) => { const sv = r['sem_band' + i], av = r['aes_band' + i], x = p.l + i * bw; s += `<rect x="${x + bw * 0.18}" width="${bw * 0.3}" y="${Y(sv)}" height="${Y(0) - Y(sv)}" fill="#efe6d2"/><rect x="${x + bw * 0.52}" width="${bw * 0.3}" y="${Y(av)}" height="${Y(0) - Y(av)}" fill="#e2a03f"/><text x="${x + bw / 2}" y="${H - 18}" text-anchor="middle">${bd.lo}–${bd.hi}</text>`; });
  s += `<text x="${(p.l + W - p.r) / 2}" y="${H - 3}" text-anchor="middle" fill="#efe6d2">${T('bande retirée (cycles par champ) · blanc : sens qui survit (s) · ocre : forme qui survit (a)', 'band removed (cycles per field) · white: meaning that survives (s) · ochre: form that survives (a)')}</text>`;
  return s + '</svg>';
}
function histSVG(h) {
  const W = 300, H = 90, mx = Math.max(...h, 1), bw = W / h.length;
  let s = `<svg viewBox="0 0 ${W} ${H + 14}">`; h.forEach((v, i) => { const hh = H * v / mx; s += `<rect x="${i * bw + 1}" width="${bw - 2}" y="${H - hh}" height="${hh}" fill="${i >= 14 ? '#e2a03f' : '#4a4336'}"/>`; });
  s += `<text x="0" y="${H + 12}">0</text><text x="${W}" y="${H + 12}" text-anchor="end">1 · ${T('valeur au crible', 'sieve value')}</text></svg>`; return s;
}

/* ---------- œuvres */
function renderOeuvres() {
  const t = $('#t-oeuvres'), rows = order.map(id => items.get(id)).filter(it => it.row).sort((a, b) => b.row.critic_value_W - a.row.critic_value_W);
  if (!rows.length) { t.innerHTML = `<p>${T('Aucun jugement encore. Lancez la machine.', 'No judgements yet. Run the machine.')}</p>`; return; }
  let html = `<h2>${T('Mémoire du critique', 'The critic’s memory')}</h2><p style="font-size:13.5px">${T('Classées par valeur globale W. Au-dessus du trait, les œuvres gardées en mémoire.', 'Ranked by global value W. Above the line, the works kept in memory.')}</p>`, crossed = false;
  for (const it of rows) {
    const r = it.row;
    if (!crossed && !r.oeuvre) { html += `<div class="theta">θ = ${theta.toFixed(3)} · ${T('taux de valeur', 'rate of value')}</div>`; crossed = true; }
    html += `<div class="oe ${r.oeuvre ? 'keep' : ''}" data-id="${it.id}"><img src="${it.thumb}" alt=""><div><div class="nm">${it.name}</div><div class="mt">W ${r.critic_value_W.toFixed(3)} · ${r.critical_level === 'overload' ? T('surcharge', 'overload') : T('niveau ', 'level ') + r.critical_level} · ${T('indice', 'index')} ${fmt(r.apperception_index)}${r.T_semantic !== undefined ? ' · D ' + fmt(r.semantic_dominance) : ''}</div><div class="wb"><i style="width:${100 * r.critic_value_W}%"></i></div></div></div>`;
  }
  t.innerHTML = html; t.querySelectorAll('.oe').forEach(d => d.onclick = () => { sel = +d.dataset.id; renderStrip(); renderBench(); });
}

/* ---------- cartes */
function scatter(rows, fx, fy, xl, yl, opts = {}) {
  const W = 360, H = 280, p = { l: 38, r: 10, t: 10, b: 32 }, X = v => p.l + (W - p.l - p.r) * (v - opts.x0) / (opts.x1 - opts.x0), Y = v => p.t + (H - p.t - p.b) * (1 - (v - opts.y0) / (opts.y1 - opts.y0));
  let s = `<svg viewBox="0 0 ${W} ${H}">`;
  for (let i = 0; i <= 4; i++) { const xv = opts.x0 + (opts.x1 - opts.x0) * i / 4, yv = opts.y0 + (opts.y1 - opts.y0) * i / 4; s += `<line x1="${X(xv)}" x2="${X(xv)}" y1="${p.t}" y2="${H - p.b}" stroke="#1f1c17"/><line x1="${p.l}" x2="${W - p.r}" y1="${Y(yv)}" y2="${Y(yv)}" stroke="#1f1c17"/><text x="${X(xv)}" y="${H - p.b + 12}" text-anchor="middle">${xv.toFixed(2)}</text><text x="${p.l - 4}" y="${Y(yv) + 3}" text-anchor="end">${yv.toFixed(2)}</text>`; }
  if (opts.extra) s += opts.extra(X, Y);
  s += `<text x="${(p.l + W - p.r) / 2}" y="${H - 4}" text-anchor="middle" fill="#efe6d2">${xl}</text><text transform="translate(10 ${(p.t + H - p.b) / 2}) rotate(-90)" text-anchor="middle" fill="#efe6d2">${yl}</text>`;
  for (const it of rows) { const x = fx(it.row), y = fy(it.row); if (!isFinite(x) || !isFinite(y)) continue; s += `<g class="pt" data-id="${it.id}" style="cursor:pointer"><image href="${it.thumb}" x="${X(x) - 11}" y="${Y(y) - 11}" width="22" height="22"/><rect x="${X(x) - 11}" y="${Y(y) - 11}" width="22" height="22" fill="none" stroke="${it.row.oeuvre ? '#e2a03f' : '#5a5246'}" stroke-width="${it.id === sel ? 2 : 1}"/><title>${it.name}</title></g>`; }
  return s + '</svg>';
}
function renderCartes() {
  const t = $('#t-cartes'), rows = order.map(id => items.get(id)).filter(it => it.row && it.thumb);
  if (!rows.length) { t.innerHTML = `<p>${T('Les cartes apparaissent après un premier jugement.', 'The maps appear after a first judgement.')}</p>`; return; }
  const seqHTML = `<h2>${T('Machine à voir · la séquence', 'Seeing machine · the sequence')}</h2><p style="font-size:13.5px">${T('La 2ᵉ attitude lit une série de messages t₁ … tₙ (ici, le bandeau dans l’ordre) : autocorrélation d’une image à l’autre, et superposition de toutes, où peuvent surgir des formes fantômes comme dans la moire (AO pp. 29–30).', 'The 2nd attitude reads a series of messages t₁ … tₙ (here, the strip in order): autocorrelation from one image to the next, and the superposition of all of them, where phantom forms may emerge as in moiré (AO pp. 29–30).')}</p><button class="btn" id="b-seq">${T('Lire la séquence', 'Read the sequence')}</button><div id="seq-out"></div>`;
  const peak = MC.P.OPT_PEAK, curve = (X, Y) => { let d = ''; for (let o = 0; o <= 1.0001; o += 0.02) { const w = Math.max(0, 1 - ((o - peak) / Math.max(peak, 1 - peak)) ** 2); d += (d ? 'L' : 'M') + X(o).toFixed(1) + ' ' + Y(w).toFixed(1); } return `<path d="${d}" fill="none" stroke="#e2a03f" stroke-dasharray="3 3" opacity=".6"/>` + (isFinite(theta) ? `<line x1="${X(0)}" x2="${X(1)}" y1="${Y(theta)}" y2="${Y(theta)}" stroke="#d4553f" stroke-dasharray="4 3"/><text x="${X(1) - 2}" y="${Y(theta) - 3}" text-anchor="end" fill="#d4553f">θ</text>` : ''); };
  let html = seqHTML + `<h2>${T('Banal ↔ original', 'Banal ↔ original')}</h2><p style="font-size:13.5px">${T('Complexité au niveau II (H/H₀) contre valeur globale W. La courbe pointillée est l’optimum « un peu trop ».', 'Complexity at level II (H/H₀) against global value W. The dotted curve is the “a little too much” optimum.')}</p>`;
  html += scatter(rows, r => 1 - r.II_R, r => r.critic_value_W, 'H/H₀ (II)', 'W', { x0: 0, x1: 1, y0: 0, y1: 1, extra: curve });
  html += `<h2>${T('Fenêtre d’aperception', 'Apperception window')}</h2><p style="font-size:13.5px">${T('Indice d’aperception (1 = niveau I … 4 = niveau IV ; au-delà, surcharge) contre W.', 'Apperception index (1 = level I … 4 = level IV; beyond, overload) against W.')}</p>`;
  const ai = rows.map(it => it.row.apperception_index).filter(isFinite);
  html += scatter(rows, r => r.apperception_index, r => r.critic_value_W, T('indice d’aperception', 'apperception index'), 'W', { x0: 1, x1: Math.max(5, Math.ceil(Math.max(...ai, 1))), y0: 0, y1: 1 });
  const sem = rows.filter(it => it.row.T_semantic !== undefined);
  html += `<h2>${T('Sens contre forme', 'Meaning against form')}</h2>`;
  if (sem.length) { html += `<p style="font-size:13.5px">${T('Au-dessus de la diagonale, le sens passe mieux que la forme (D > 0), comme Moles le prévoit.', 'Above the diagonal, meaning travels better than form (D > 0), as Moles predicts.')}</p>` + scatter(sem, r => r.T_aesthetic, r => r.T_semantic, 'T_a', 'T_s', { x0: 0, x1: 1, y0: 0, y1: 1, extra: (X, Y) => `<line x1="${X(0)}" y1="${Y(0)}" x2="${X(1)}" y2="${Y(1)}" stroke="#5a5246" stroke-dasharray="4 3"/>` }); }
  else html += `<p style="font-size:13.5px">${T('Activez le canal sémantique pour cette carte.', 'Switch on the semantic channel for this map.')}</p>`;
  t.innerHTML = html; t.querySelectorAll('.pt').forEach(g => g.onclick = () => { sel = +g.dataset.id; renderStrip(); renderBench(); renderCartes(); });
  $('#b-seq').onclick = () => { $('#b-seq').disabled = true; worker.postMessage({ type: 'sequence', ids: order }); };
  if (seqResult && !seqResult.error) {
    const o = $('#seq-out'), g = el('div', { class: 'seq' });
    const f1 = el('figure'); f1.append(canvasOf(seqResult.sup)); f1.append(el('figcaption', {}, T('superposition de la séquence', 'superposition of the sequence'))); g.append(f1);
    const f2 = el('figure'); f2.append(canvasOf(seqResult.phantom)); f2.append(el('figcaption', {}, T(`formes fantômes : ${seqResult.phantom_forms}`, `phantom forms: ${seqResult.phantom_forms}`))); g.append(f2);
    for (const k in seqResult.strobe) { const f = el('figure'); f.append(canvasOf(seqResult.strobe[k].img)); f.append(el('figcaption', {}, T(`stroboscopie 1/${k} · ${seqResult.strobe[k].phantom_forms} f. f.`, `stroboscopy 1/${k} · ${seqResult.strobe[k].phantom_forms} p. f.`))); g.append(f); }
    o.append(g); o.append(el('div', { class: 'kv' }, seqResult.lags.map((v, i) => `<span>${T('autocorrélation au décalage', 'autocorrelation at lag')} ${i + 1}</span><span>${fmt(v)}</span>`).join('')));
  }
}

/* ---------- méthode */
function renderMethode() {
  const t = $('#t-methode'); let html = `<h2>${T('Méthode', 'Method')}</h2><p style="font-size:13.5px">${T('Les équations de la machine, avec leurs sources. <span class="tag m">MOLES</span> : tiré de Moles. <span class="tag i">INTERP</span> : choix d’interprétation.', 'The machine’s equations, with their sources. <span class="tag m">MOLES</span>: from Moles. <span class="tag i">INTERP</span>: interpretive choice.')}</p>`;
  for (const e of METHODE) {
    html += `<div class="me"><div class="st">${e.stage}</div><h5>${lang === 'en' ? e.title : e.title_fr}</h5><math display="block">${e.math}</math><div class="cap">${lang === 'en' ? e.caption : e.caption_fr}</div>${e.quote ? `<div class="qt">${e.quote}</div>` : ''}<ul>${e.sources.map(s => `<li>${s[0]}${s[1] && s[1] !== '—' ? ', ' + s[1] : ''}<span class="tag ${s[2] === 'MOLES' ? 'm' : 'i'}">${s[2]}</span></li>`).join('')}</ul>${e.crops.length ? `<div class="crops">${e.crops.map(c => `<img src="img/sources/${c}" alt="" data-cap="${(lang === 'en' ? e.title : e.title_fr).replace(/"/g, '&quot;')}">`).join('')}</div>` : ''}</div>`;
  }
  t.innerHTML = html; t.querySelectorAll('.crops img').forEach(i => i.onclick = () => { $('#lightbox img').src = i.src; $('#lb-cap').textContent = i.dataset.cap; $('#lightbox').hidden = false; });
}
$('#lightbox').onclick = () => $('#lightbox').hidden = true;

/* ---------- controls */
const WNAMES = { red: ['redondance (markovienne, II)', 'redundancy (Markov, II)', 'MOLES'], rep: ['répétitions', 'repetitions', 'MOLES'], sym: ['éléments de symétrie', 'symmetry elements', 'MOLES'], opt: ['optimum « un peu trop »', '“a little too much” optimum', 'INTERP'] };
function renderControls() {
  $('#compose').innerHTML = `<div class="ctl"><label>${T('Composition de la valeur globale', 'Composition of the global value')}</label><span></span>
    <span style="grid-column:span 2;display:flex;gap:6px"><button class="btn ${params.compose === 'criteria' ? 'on' : ''}" data-c="criteria">${T('par critères', 'over criteria')}</button><button class="btn ${params.compose === 'levels' ? 'on' : ''}" data-c="levels">${T('par niveaux', 'over levels')}</button></span>
    <small>${T('Par critères : les quatre valeurs partielles au niveau II. Par niveaux : la table du critique à chaque niveau, puis W = Σ βℓ Wℓ, comme dans « Art et ordinateur » (p. 29) et l’article sur les supersignes (p. 35).', 'Over criteria: the four partial values at level II. Over levels: the critic’s table at each level, then W = Σ βℓ Wℓ, as in “Art et ordinateur” (p. 29) and the supersign article (p. 35).')}</small></div>` +
    (params.compose === 'levels' ? MC.LV.map(l => `<div class="ctl"><label>β · ${T('niveau', 'level')} ${l}</label><span class="val" id="v-b-${l}">${params.levelW[l].toFixed(2)}</span><input type="range" min="0" max="3" step="0.05" value="${params.levelW[l]}" data-b="${l}"></div>`).join('') : '');
  $$('#compose [data-c]').forEach(b => b.onclick = () => { params.compose = b.dataset.c; renderControls(); recompute(); });
  $$('#compose [data-b]').forEach(i => i.oninput = () => { params.levelW[i.dataset.b] = +i.value; $('#v-b-' + i.dataset.b).textContent = (+i.value).toFixed(2); recompute(); });
  $('#weights').innerHTML = Object.keys(WNAMES).map(k => `<div class="ctl"><label>α · ${T(WNAMES[k][0], WNAMES[k][1])}<span class="tag ${WNAMES[k][2] === 'MOLES' ? 'm' : 'i'}">${WNAMES[k][2]}</span></label><span class="val" id="v-w-${k}">${params.weights[k].toFixed(2)}</span><input type="range" min="0" max="3" step="0.05" value="${params.weights[k]}" data-w="${k}"></div>`).join('');
  $$('#weights input').forEach(i => i.oninput = () => { params.weights[i.dataset.w] = +i.value; $('#v-w-' + i.dataset.w).textContent = (+i.value).toFixed(2); recompute(); });
  $('#v-cap').textContent = params.capacity + ' bits';
}
$('#r-cap').oninput = e => { params.capacity = +e.target.value; $('#v-cap').textContent = params.capacity + ' bits'; recompute(); };
$$('[data-cap]').forEach(b => b.onclick = () => { params.capacity = +b.dataset.cap; $('#r-cap').value = params.capacity; $('#v-cap').textContent = params.capacity + ' bits'; recompute(); });
$('#s-thr').onchange = e => { params.thr = e.target.value; recompute(); };
$('#c-sem').onchange = e => { params.semantic = e.target.checked; if (params.semantic && clipState !== 'ready') worker.postMessage({ type: 'clip' }); };
$('#n-seed').onchange = e => { params.seed = Math.max(0, Math.round(+e.target.value) || 0); };
$('#b-run').onclick = run;
$('#b-etalons').onclick = $('#b-etalons2').onclick = loadEtalons;
$('#b-files').onclick = $('#b-add').onclick = () => $('#f-files').click();
$('#b-folder').onclick = () => $('#f-folder').click();
$('#f-files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#f-folder').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
$('#b-clear').onclick = () => { for (const id of [...order]) { items.delete(id); worker.postMessage({ type: 'remove', id }); } order = []; sel = null; markStale(); };
$$('#tabbar button').forEach(b => b.onclick = () => { $$('#tabbar button').forEach(x => x.classList.toggle('on', x === b)); $$('#tabs .tab').forEach(s => s.hidden = s.id !== 't-' + b.dataset.t); });
// drag and drop, folders included
async function walk(entry, out) { if (entry.isFile) await new Promise(res => entry.file(f => { out.push(f); res(); }, res)); else if (entry.isDirectory) { const r = entry.createReader(); let batch; do { batch = await new Promise(res => r.readEntries(res, () => res([]))); for (const e of batch) await walk(e, out); } while (batch.length); } }
document.addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('drag'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('drag'); });
document.addEventListener('drop', async e => { e.preventDefault(); document.body.classList.remove('drag'); const out = [], its = [...(e.dataTransfer.items || [])]; if (its.length && its[0].webkitGetAsEntry) { for (const i of its) { const en = i.webkitGetAsEntry(); if (en) await walk(en, out); } } else out.push(...e.dataTransfer.files); addFiles(out); });
document.addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' || !order.length) return; const i = order.indexOf(sel); if (e.key === 'ArrowRight' && i < order.length - 1) { sel = order[i + 1]; renderStrip(); renderBench(); } if (e.key === 'ArrowLeft' && i > 0) { sel = order[i - 1]; renderStrip(); renderBench(); } if (e.key === 'Escape') $('#lightbox').hidden = true; });

/* ---------- exports */
function download(name, text, type) { const a = el('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); a.remove(); }
$('#b-csv').onclick = () => {
  const rows = order.map(id => items.get(id).row).filter(Boolean), keys = []; rows.forEach(r => Object.keys(r).forEach(k => { if (k !== 'id' && !keys.includes(k)) keys.push(k); }));
  const q = v => { if (v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v))) return 'nan'; const s = String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  download('results.csv', [keys.join(',')].concat(rows.map(r => keys.map(k => q(r[k])).join(','))).join('\n'), 'text/csv');
};
$('#b-json').onclick = () => download('params.json', JSON.stringify({ field_long_side: MC.P.FIELD, cell: MC.P.CELL, tones: MC.P.TONES, hue_sectors: MC.P.HUES, levels: MC.LEVELS, capacity: params.capacity, weights: params.weights, composition: params.compose, level_weights: params.levelW, threshold_spec: params.thr, threshold: theta, symmetry_tau: MC.P.SYM_TAU, phantom_peak_min: MC.P.PEAK_MIN, optimum_peak: MC.P.OPT_PEAK, repetition_eps: MC.P.REP_EPS, novelty_min: MC.P.NOUV_MIN, seed: params.seed, semantic_channel: params.semantic ? 'CLIP ViT-B/32 (OpenAI weights, ONNX fp16 in the browser)' : null, images: order.map(id => items.get(id).name) }, null, 1), 'application/json');

/* ---------- language */
function setLang(l) { lang = l; localStorage.setItem('moles-lang', l); document.body.classList.toggle('en', l === 'en'); document.documentElement.lang = l; $$('#langsw button').forEach(b => b.classList.toggle('on', b.dataset.l === l)); renderControls(); renderMethode(); markStale.call ? 0 : 0; recompute(); if (order.length && !running) { const k = order.filter(id => items.get(id).row && items.get(id).row.oeuvre).length; if (order.every(id => items.get(id).row)) state(T(`Jugement rendu · ${k} œuvre${k > 1 ? 's' : ''} gardée${k > 1 ? 's' : ''} en mémoire sur ${order.length}`, `Judgement returned · ${k} work${k > 1 ? 's' : ''} kept in memory out of ${order.length}`)); } $('#corpus-line').innerHTML = order.length ? T(`<b>${order.length}</b> images dans le corpus.`, `<b>${order.length}</b> images in the corpus.`) : ''; }
$$('#langsw button').forEach(b => b.onclick = () => setLang(b.dataset.l));
setLang(lang);
})();
