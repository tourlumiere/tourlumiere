/* The machine runs here, off the main thread. Images never leave the browser. */
importScripts('critic.js?v=3');
const ORT_VER = '1.20.1', ORT_CDN = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ORT_VER}/dist/`;
const MODEL_URL = 'https://huggingface.co/Xenova/clip-vit-base-patch32/resolve/main/onnx/vision_model_fp16.onnx';
const S = { items: new Map(), rep: null, sem: null };

function post(type, o = {}, transfer = []) { self.postMessage(Object.assign({ type }, o), transfer); }

// level views: each sign painted with the mean colour of all its occurrences in this image
function levelViews(field, codes) {
  const out = {};
  for (const lvl of MC.LV) {
    const t = lvl === 'I' ? MC.P.CELL : MC.LEVELS[lvl].tile, g = codes[lvl], sum = new Map();
    for (let ty = 0; ty < g.gh; ty++) for (let tx = 0; tx < g.gw; tx++) {
      const c = g.codes[ty * g.gw + tx]; let s = sum.get(c); if (!s) sum.set(c, s = [0, 0, 0, 0]);
      for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) { const o = ((ty * t + y) * field.w + tx * t + x) * 3; s[0] += field.data[o]; s[1] += field.data[o + 1]; s[2] += field.data[o + 2]; s[3]++; }
    }
    const W = g.gw * t, H = g.gh * t, px = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const s = sum.get(g.codes[Math.floor(y / t) * g.gw + Math.floor(x / t)]), o = (y * W + x) * 4;
      px[o] = s[0] / s[3]; px[o + 1] = s[1] / s[3]; px[o + 2] = s[2] / s[3]; px[o + 3] = 255;
      if (t >= 8 && (x % t === 0 || y % t === 0)) { px[o] = px[o] * 0.7; px[o + 1] = px[o + 1] * 0.7; px[o + 2] = px[o + 2] * 0.7; }
    }
    out[lvl] = { w: W, h: H, data: px, signs: sum.size };
  }
  return out;
}
const rgba = im => { const d = new Uint8ClampedArray(im.w * im.h * 4); for (let i = 0; i < im.w * im.h; i++) { d[i * 4] = im.data[i * 3]; d[i * 4 + 1] = im.data[i * 3 + 1]; d[i * 4 + 2] = im.data[i * 3 + 2]; d[i * 4 + 3] = 255; } return { w: im.w, h: im.h, data: d }; };

async function fetchModel() {
  let cache = null; try { cache = await caches.open('moles-clip-v1'); const hit = await cache.match(MODEL_URL); if (hit) { post('clip', { stage: 'cache' }); return new Uint8Array(await hit.arrayBuffer()); } } catch (e) { cache = null; }
  const res = await fetch(MODEL_URL); if (!res.ok) throw new Error('model ' + res.status);
  const total = +res.headers.get('content-length') || 175e6, reader = res.body.getReader(), parts = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); got += value.length; post('clip', { stage: 'download', got, total }); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  try { if (cache) await cache.put(MODEL_URL, new Response(buf, { headers: { 'content-type': 'application/octet-stream' } })); } catch (e) {}
  return buf;
}
async function loadClip() {
  if (S.sem) return S.sem;
  importScripts(ORT_CDN + 'ort.wasm.min.js');
  ort.env.wasm.wasmPaths = ORT_CDN; ort.env.wasm.numThreads = 1;
  const [text, noise, model] = await Promise.all([fetch('../models/iconicity_text.json').then(r => r.json()), fetch('../models/noise_embed.json').then(r => r.json()), fetchModel()]);
  post('clip', { stage: 'compile' });
  const sess = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
  const embed = async t => { const r = await sess.run({ pixel_values: new ort.Tensor('float32', t, [1, 3, 224, 224]) }), e = r.image_embeds.data; let n = 0; for (const v of e) n += v * v; n = Math.sqrt(n); return Float32Array.from(e, v => v / n); };
  S.sem = { embed, text: text.embeds, noise: noise.noise_f };
  post('clip', { stage: 'ready' });
  return S.sem;
}

self.onmessage = async ({ data: m }) => {
  try {
    if (m.type === 'add') {
      const field = MC.perceptualField({ w: m.w, h: m.h, data: new Uint8ClampedArray(m.data) });
      S.items.set(m.id, { name: m.name, field }); S.rep = null;
      const v = rgba(field); post('added', { id: m.id, field: v }, [v.data.buffer]);
    } else if (m.type === 'remove') { S.items.delete(m.id); S.rep = null; }
    else if (m.type === 'run') {
      const ids = [...S.items.keys()]; if (!ids.length) return post('done', { rows: [] });
      if (m.semantic) { try { await loadClip(); } catch (e) { post('clip', { stage: 'error', msg: String(e.message || e) }); m.semantic = false; } }
      post('stage', { stage: 'repertoire' });
      if (!S.rep || S.rep.seed !== m.seed) { S.rep = MC.fitRepertoire(ids.map(id => MC.toFloat(S.items.get(id).field)), m.seed); S.rep.seed = m.seed; }
      const rows = [];
      for (let i = 0; i < ids.length; i++) {
        const it = S.items.get(ids[i]), other = ids.length > 1 ? S.items.get(ids[(i + 1) % ids.length]).field : null;
        post('progress', { i, n: ids.length, name: it.name });
        const { row, extra } = await MC.analyse(it.name, it.field, S.rep, m.capacity, m.weights, m.semantic ? S.sem : null, st => post('stage', { stage: st, name: it.name }), { other });
        row.id = ids[i]; rows.push(row);
        it.sigIII = MC.counts(extra.codes.III, S.rep.size('III'));
        const views = levelViews(it.field, extra.codes), ph = MC.phantomRGBA(extra.mav.ac, extra.mav.peaks, it.field.h, it.field.w, 1), tr = [ph.data.buffer];
        for (const l in views) tr.push(views[l].data.buffer);
        let degr = null;
        if (extra.degr) {
          degr = { bands: extra.degr.bands.map(b => { const v = rgba(b.img); tr.push(v.data.buffer); return { lo: b.lo, hi: b.hi, img: v }; }) };
          for (const k of ['ecretage', 'masquage', 'contraction', 'expansion', 'lecture_inverse']) { degr[k] = rgba(extra.degr[k]); tr.push(degr[k].data.buffer); }
        }
        let diag = null;
        if (extra.diag) { diag = { M: extra.diag.M, img: {} }; for (const f in extra.diag.pert) if (extra.diag.pert[f]) { const v = rgba(MC.resample(extra.diag.pert[f], Math.round(extra.diag.pert[f].w / 2), Math.round(extra.diag.pert[f].h / 2), 'bicubic')); diag.img[f] = v; tr.push(v.data.buffer); } }
        const lv = {}; for (const l of MC.LV) { const s = extra.levels[l]; lv[l] = { bits: s.bits, H: s.H, Hmax: s.Hmax, Hcond: s.Hcond, used: s.used, K: s.K, N: s.N, R: s.R, R_markov: s.R_markov }; }
        post('row', { id: ids[i], row, views, phantom: ph, degr, diag, levels: lv, order: { lags_px: extra.order.lags_px, values: extra.order.values } }, tr);
      }
      post('done', { rows });
    } else if (m.type === 'permute') { // third attitude, synthetic part: random source + sequential rule test, then the second memory
      const it = S.items.get(m.id); if (!S.rep || !it) return;
      const memory = (m.memory || []).map(id => S.items.get(id)).filter(x => x && x.sigIII);
      const outs = MC.permute(MC.toFloat(it.field), it.field, S.rep, m.n, m.seed), res = [];
      for (let k = 0; k < outs.length; k++) {
        const o = outs[k], { row } = await MC.analyse(it.name + ' · var ' + (k + 1), o, S.rep, m.capacity, m.weights, null, null, { light: true });
        const gen = MC.counts(MC.encode(S.rep, MC.toFloat(o)).III, S.rep.size('III'));
        const src = it.sigIII || MC.counts(MC.encode(S.rep, MC.toFloat(it.field)).III, S.rep.size('III'));
        let nov = MC.jsd(src, gen), nearest = it.name; for (const w of memory) { const d = MC.jsd(w.sigIII, gen); if (d < nov) { nov = d; nearest = w.name; } }
        const v = rgba(o); res.push({ img: v, W: row.critic_value_W, novelty: nov, nearest, level: row.critical_level, row });
      }
      post('permuted', { id: m.id, res, memorySize: memory.length }, res.map(r => r.img.data.buffer));
    } else if (m.type === 'permutational') { // fifth attitude: exhaustive exploration of a combinatorial field, sieved
      const it = S.items.get(m.id); if (!S.rep || !it) return;
      post('stage', { stage: 'permutational', name: it.name });
      const field = MC.permutationalField(it.field, S.rep, m.m || 2), all = MC.exploreField(field);
      all.sort((a, b) => b.score - a.score);
      const memory = (m.memory || []).map(id => S.items.get(id)).filter(x => x && x.sigIII), keep = [];
      const distinct = [], keys = new Set(); for (const c of all) { if (keys.has(c.key)) continue; keys.add(c.key); distinct.push(c); if (distinct.length >= (m.top || 8)) break; }
      for (const cand of distinct) {
        const im = MC.motifImage(field.tiles, field.t, cand.combo, 4), { row } = await MC.analyse('perm', im, S.rep, m.capacity, m.weights, null, null, { light: true });
        const gen = MC.counts(MC.encode(S.rep, MC.toFloat(im)).III, S.rep.size('III')); let nov = Infinity; for (const w of memory.concat([it])) { if (!w.sigIII) continue; nov = Math.min(nov, MC.jsd(w.sigIII, gen)); }
        const v = rgba(MC.resample(im, 128, 128, 'bicubic')); keep.push({ img: v, score: cand.score, intel: cand.intel, sym: cand.sym, opt: cand.opt, W: row.critic_value_W, novelty: isFinite(nov) ? nov : 1, level: row.critical_level, combo: cand.combo });
      }
      const hist = new Array(20).fill(0); for (const c of all) hist[Math.min(19, Math.floor(c.score * 20))]++;
      const tiles = field.tiles.map(t => rgba({ w: field.t, h: field.t, data: t }));
      post('permutational', { id: m.id, explored: all.length, distinctWorks: new Set(all.map(c => c.key)).size, size: field.size, elements: field.elements, hist, keep, tiles }, keep.map(k => k.img.data.buffer).concat(tiles.map(t => t.data.buffer)));
    } else if (m.type === 'sequence') { // second attitude in time
      const ids = (m.ids || [...S.items.keys()]).filter(id => S.items.has(id)); if (ids.length < 2) return post('sequence', { error: 'n<2' });
      const sq = MC.sequence(ids.map(id => S.items.get(id).field), 128);
      const toImg = (L, n) => { const d = new Uint8ClampedArray(n * n * 4); let mn = Infinity, mx = -Infinity; for (const v of L) { mn = Math.min(mn, v); mx = Math.max(mx, v); } for (let i = 0; i < n * n; i++) { const g = Math.round(255 * (L[i] - mn) / Math.max(mx - mn, 1e-9)); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = g; d[i * 4 + 3] = 255; } return { w: n, h: n, data: d }; };
      const sup = toImg(sq.superposition, sq.size), ph = MC.phantomRGBA(sq.mav.ac, sq.mav.peaks, sq.size, sq.size, 1), strobe = {}, tr = [sup.data.buffer, ph.data.buffer];
      for (const k in sq.strobe) { strobe[k] = { img: toImg(sq.strobe[k].img, sq.size), phantom_forms: sq.strobe[k].phantom_forms }; tr.push(strobe[k].img.data.buffer); }
      post('sequence', { n: ids.length, lags: sq.lags, phantom_forms: sq.phantom_forms, corr_length_px: sq.mav.corr_length_px, sup, phantom: ph, strobe }, tr);
    } else if (m.type === 'clip') { try { await loadClip(); } catch (e) { post('clip', { stage: 'error', msg: String(e.message || e) }); } }
  } catch (e) { post('error', { msg: String(e && e.stack || e) }); }
};
