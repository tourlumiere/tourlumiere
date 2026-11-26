/* ==========================================================================
   LA MACHINE DE MOLES — the mechanical critic, in the browser.
   A line-by-line port of mechanical_critic.py (the Python reference, kept in
   python/). Same parameters, same equations, same order of operations.
   Where Python relies on PIL or NumPy behaviour (Lanczos and bicubic
   resampling, Gaussian blur as three box blurs, round-half-even, truncating
   casts), that behaviour is reproduced here.
   Runs in a Web Worker or in Node; no DOM.
   ========================================================================== */
(function (root) {
  'use strict';
  // ---- parameters: [MOLES] Moles's own numbers, [INTERP] interpretive choices
  const P = {
    FIELD: 256,          // [INTERP] long side of the perceptual field, px
    CELL: 4,             // [INTERP] level-I cell (infrasign) size, px
    TONES: 8,            // [MOLES]  "7 u 8 tonos" (SS p. 37)
    HUES: 6,             // [INTERP] hue sectors; +1 achromatic class
    BITS_PER_SECOND: 16, // [FRANK 1959]
    CAPACITY_BITS: 100,  // [MOLES]  "inferior a 80 ó 100 bits" (SS p. 31)
    OPT_PEAK: 0.5,       // [INTERP]
    REP_EPS: 0.04,       // [INTERP]
    NOUV_MIN: 0.05,      // [INTERP]
    SYM_TAU: 0.75,       // [INTERP]
    PEAK_MIN: 0.30,      // [INTERP]
    MASK_SIGMA: 0.25     // [INTERP] masking noise, as a fraction of the luminance range
  };
  const LEVELS = { I: { tile: 4, k: 56 }, II: { tile: 8, k: 64 }, III: { tile: 16, k: 64 }, IV: { tile: 32, k: 32 } };
  const LV = ['I', 'II', 'III', 'IV'];

  // ---------------- helpers
  const pyRound = x => { const f = Math.floor(x), d = x - f; return d > 0.5 ? f + 1 : d < 0.5 ? f : (f % 2 === 0 ? f : f + 1); };
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function hashStr(s) { let h = 2166136261 >>> 0; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function polyfitSlope(x, y) { const n = x.length; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n; let sxy = 0, sxx = 0; for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; } return sxy / sxx; }
  const lumOf = (r, g, b) => r * 0.299 + g * 0.587 + b * 0.114;

  // ---------------- PIL-compatible resampling (ImagingResample, two passes, 8-bit intermediate)
  const FILTERS = {
    lanczos: { support: 3, f: x => { if (x === 0) return 1; if (x <= -3 || x >= 3) return 0; const px = Math.PI * x; return (Math.sin(px) / px) * (Math.sin(px / 3) / (px / 3)); } },
    bicubic: { support: 2, f: x => { const a = -0.5; x = Math.abs(x); if (x < 1) return ((a + 2) * x - (a + 3)) * x * x + 1; if (x < 2) return (((x - 5) * x + 8) * x - 4) * a; return 0; } }
  };
  function coeffs(inSize, outSize, filt) {
    const scale = inSize / outSize, fs = Math.max(scale, 1), support = filt.support * fs, ss = 1 / fs, out = [];
    for (let xx = 0; xx < outSize; xx++) {
      const center = (xx + 0.5) * scale;
      const xmin = Math.max(Math.trunc(center - support + 0.5), 0), xmax = Math.min(Math.trunc(center + support + 0.5), inSize) - xmin;
      const k = new Float64Array(xmax); let ww = 0;
      for (let x = 0; x < xmax; x++) { const w = filt.f((x + xmin - center + 0.5) * ss); k[x] = w; ww += w; }
      if (ww !== 0) for (let x = 0; x < xmax; x++) k[x] /= ww;
      out.push({ xmin, k });
    }
    return out;
  }
  // PIL quantises coefficients to fixed point (22 bits) and rounds; we mirror that
  const PREC = 22, ONE = 1 << PREC, HALF = 1 << (PREC - 1);
  function resample(img, W, H, kind) {
    const filt = FILTERS[kind]; let { w, h, data } = img; // data: Uint8ClampedArray RGB (3 per px)
    if (W !== w) {
      const cs = coeffs(w, W, filt), out = new Uint8ClampedArray(W * h * 3);
      const kq = cs.map(c => Int32Array.from(c.k, v => v < 0 ? Math.trunc(-0.5 + v * ONE) : Math.trunc(0.5 + v * ONE)));
      for (let y = 0; y < h; y++) for (let xx = 0; xx < W; xx++) {
        const { xmin } = cs[xx], k = kq[xx]; let r = HALF, g = HALF, b = HALF;
        for (let x = 0; x < k.length; x++) { const o = (y * w + x + xmin) * 3; r += data[o] * k[x]; g += data[o + 1] * k[x]; b += data[o + 2] * k[x]; }
        const o = (y * W + xx) * 3; out[o] = Math.floor(r / ONE); out[o + 1] = Math.floor(g / ONE); out[o + 2] = Math.floor(b / ONE);
      }
      data = out; w = W;
    }
    if (H !== h) {
      const cs = coeffs(h, H, filt), out = new Uint8ClampedArray(w * H * 3);
      const kq = cs.map(c => Int32Array.from(c.k, v => v < 0 ? Math.trunc(-0.5 + v * ONE) : Math.trunc(0.5 + v * ONE)));
      for (let yy = 0; yy < H; yy++) { const { xmin } = cs[yy], k = kq[yy]; for (let x = 0; x < w; x++) {
        let r = HALF, g = HALF, b = HALF;
        for (let y = 0; y < k.length; y++) { const o = ((y + xmin) * w + x) * 3; r += data[o] * k[y]; g += data[o + 1] * k[y]; b += data[o + 2] * k[y]; }
        const o = (yy * w + x) * 3; out[o] = Math.floor(r / ONE); out[o + 1] = Math.floor(g / ONE); out[o + 2] = Math.floor(b / ONE);
      } }
      data = out; h = H;
    }
    return { w, h, data };
  }

  // ---------------- 1. TRADUCTEUR
  function perceptualField(img, long = P.FIELD) { // img: {w,h,data RGB uint8}
    const s = long / Math.max(img.w, img.h);
    const W = Math.max(64, pyRound(img.w * s / 32) * 32), H = Math.max(64, pyRound(img.h * s / 32) * 32);
    return resample(img, W, H, 'lanczos');
  }
  function toFloat(img) { const f = new Float64Array(img.data.length); for (let i = 0; i < f.length; i++) f[i] = img.data[i] / 255; return { w: img.w, h: img.h, f }; }
  // mean of each t×t tile: returns {gw, gh, rgb Float64Array(gw*gh*3)}
  function tileMeans(F, t) {
    const gw = Math.floor(F.w / t), gh = Math.floor(F.h / t), out = new Float64Array(gw * gh * 3), n = t * t;
    for (let ty = 0; ty < gh; ty++) for (let tx = 0; tx < gw; tx++) {
      let r = 0, g = 0, b = 0;
      for (let y = 0; y < t; y++) { let o = ((ty * t + y) * F.w + tx * t) * 3; for (let x = 0; x < t; x++, o += 3) { r += F.f[o]; g += F.f[o + 1]; b += F.f[o + 2]; } }
      const q = (ty * gw + tx) * 3; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n;
    }
    return { gw, gh, rgb: out };
  }
  function infrasigns(F) {
    const { gw, gh, rgb } = tileMeans(F, P.CELL), codes = new Int32Array(gw * gh);
    for (let i = 0; i < gw * gh; i++) {
      const r = rgb[i * 3], g = rgb[i * 3 + 1], b = rgb[i * 3 + 2], lum = lumOf(r, g, b);
      const tone = Math.min(P.TONES - 1, Math.max(0, Math.trunc(lum * P.TONES)));
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b), sat = mx > 0 ? (mx - mn) / Math.max(mx, 1e-9) : 0, d = Math.max(mx - mn, 1e-9);
      let hue;
      if (mx === r) { const v = (g - b) / d; hue = ((v % 6) + 6) % 6; } else if (mx === g) hue = (b - r) / d + 2; else hue = (r - g) / d + 4;
      hue /= 6;
      const chroma = sat < 0.2 ? 0 : 1 + Math.min(P.HUES - 1, Math.max(0, Math.trunc(hue * P.HUES)));
      codes[i] = tone * (P.HUES + 1) + chroma;
    }
    return { gw, gh, codes };
  }
  function tileFeatures(F, t) {
    const gw = Math.floor(F.w / t), gh = Math.floor(F.h / t), sub = t <= 8 ? 2 : 4, s = t / sub, D = sub * sub + 3, X = new Float64Array(gw * gh * D);
    for (let ty = 0; ty < gh; ty++) for (let tx = 0; tx < gw; tx++) {
      const q = (ty * gw + tx) * D; let R = 0, G = 0, Bb = 0;
      for (let a = 0; a < sub; a++) for (let c = 0; c < sub; c++) {
        let L = 0;
        for (let y = 0; y < s; y++) { let o = ((ty * t + a * s + y) * F.w + tx * t + c * s) * 3; for (let x = 0; x < s; x++, o += 3) { const r = F.f[o], g = F.f[o + 1], b = F.f[o + 2]; L += lumOf(r, g, b); R += r; G += g; Bb += b; } }
        X[q + a * sub + c] = L / (s * s);
      }
      X[q + sub * sub] = R / (t * t) * 0.5; X[q + sub * sub + 1] = G / (t * t) * 0.5; X[q + sub * sub + 2] = Bb / (t * t) * 0.5;
    }
    return { gw, gh, D, X };
  }

  // ---------------- k-means (k-means++ greedy init as in scikit-learn, Lloyd iterations, best of n_init)
  function kmeans(X, n, D, k, nInit, seed) {
    const R = rng(seed), best = { inertia: Infinity, C: null };
    let varSum = 0; { const m = new Float64Array(D); for (let i = 0; i < n; i++) for (let d = 0; d < D; d++) m[d] += X[i * D + d]; for (let d = 0; d < D; d++) m[d] /= n; for (let i = 0; i < n; i++) for (let d = 0; d < D; d++) varSum += (X[i * D + d] - m[d]) ** 2; varSum /= n * D; }
    const tol = 1e-4 * varSum, d2 = (i, C, c) => { let s = 0; for (let d = 0; d < D; d++) { const v = X[i * D + d] - C[c * D + d]; s += v * v; } return s; };
    for (let run = 0; run < nInit; run++) {
      const C = new Float64Array(k * D), trials = 2 + Math.floor(Math.log(k));
      let first = Math.floor(R() * n); for (let d = 0; d < D; d++) C[d] = X[first * D + d];
      const closest = new Float64Array(n); let pot = 0; for (let i = 0; i < n; i++) { closest[i] = d2(i, C, 0); pot += closest[i]; }
      for (let c = 1; c < k; c++) {
        let bestCand = -1, bestPot = Infinity, bestD = null;
        for (let t = 0; t < trials; t++) {
          let r = R() * pot, cand = 0; for (; cand < n - 1; cand++) { r -= closest[cand]; if (r <= 0) break; }
          let p2 = 0; const nd = new Float64Array(n);
          for (let i = 0; i < n; i++) { let s = 0; for (let d = 0; d < D; d++) { const v = X[i * D + d] - X[cand * D + d]; s += v * v; } nd[i] = Math.min(closest[i], s); p2 += nd[i]; }
          if (p2 < bestPot) { bestPot = p2; bestCand = cand; bestD = nd; }
        }
        for (let d = 0; d < D; d++) C[c * D + d] = X[bestCand * D + d]; closest.set(bestD); pot = bestPot;
      }
      const lab = new Int32Array(n); let inertia = 0;
      for (let it = 0; it < 300; it++) {
        inertia = 0;
        for (let i = 0; i < n; i++) { let bc = 0, bd = Infinity; for (let c = 0; c < k; c++) { const v = d2(i, C, c); if (v < bd) { bd = v; bc = c; } } lab[i] = bc; inertia += bd; }
        const S = new Float64Array(k * D), cnt = new Int32Array(k);
        for (let i = 0; i < n; i++) { cnt[lab[i]]++; for (let d = 0; d < D; d++) S[lab[i] * D + d] += X[i * D + d]; }
        let shift = 0;
        for (let c = 0; c < k; c++) { if (!cnt[c]) continue; for (let d = 0; d < D; d++) { const v = S[c * D + d] / cnt[c]; shift += (v - C[c * D + d]) ** 2; C[c * D + d] = v; } }
        if (shift <= tol) break;
      }
      if (inertia < best.inertia) { best.inertia = inertia; best.C = C; }
    }
    return best.C;
  }
  function predict(X, n, D, C, k) { const lab = new Int32Array(n); for (let i = 0; i < n; i++) { let bc = 0, bd = Infinity; for (let c = 0; c < k; c++) { let s = 0; for (let d = 0; d < D; d++) { const v = X[i * D + d] - C[c * D + d]; s += v * v; } if (s < bd) { bd = s; bc = c; } } lab[i] = bc; } return lab; }

  // ---------------- the receptor's repertoire
  function fitRepertoire(fields, seed = 0) {
    const models = {};
    for (const lvl of LV.slice(1)) {
      const t = LEVELS[lvl].tile, parts = fields.map(F => tileFeatures(F, t)), D = parts[0].D;
      const n = parts.reduce((s, p) => s + p.gw * p.gh, 0), X = new Float64Array(n * D); let o = 0;
      parts.forEach(p => { X.set(p.X, o); o += p.X.length; });
      const uniq = new Set(); for (let i = 0; i < n; i++) { let key = ''; for (let d = 0; d < D; d++) key += (Math.round(X[i * D + d] * 1000)) + ','; uniq.add(key); }
      const k = Math.min(LEVELS[lvl].k, Math.max(2, uniq.size));
      models[lvl] = { k, D, C: kmeans(X, n, D, k, 3, seed + LV.indexOf(lvl) * 101) };
    }
    return { models, size: lvl => lvl === 'I' ? LEVELS.I.k : models[lvl].k, toJSON() { return { models }; } };
  }
  function repertoireFrom(json) { const models = json.models; return { models, size: lvl => lvl === 'I' ? LEVELS.I.k : models[lvl].k }; }
  function encode(rep, F) {
    const out = { I: infrasigns(F) };
    for (const lvl of LV.slice(1)) { const tf = tileFeatures(F, LEVELS[lvl].tile), m = rep.models[lvl]; out[lvl] = { gw: tf.gw, gh: tf.gh, codes: predict(tf.X, tf.gw * tf.gh, tf.D, m.C, m.k) }; }
    return out;
  }

  // ---------------- 2. ANALYSE
  function entropyCounts(counts) {
    let N = 0, m = 0; for (const c of counts) if (c > 0) { N += c; m++; }
    if (N === 0) return 0; let H = 0; for (const c of counts) if (c > 0) { const p = c / N; H -= p * Math.log2(p); }
    return H + (m - 1) / (2 * N * Math.LN2);
  }
  function levelStats(g, K) {
    const { gw, gh, codes } = g, N = codes.length, counts = new Float64Array(K);
    for (const c of codes) counts[c]++;
    const H = entropyCounts(counts), Hmax = Math.log2(K);
    const joint = new Float64Array(K * K), first = new Float64Array(K);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw - 1; x++) { const a = codes[y * gw + x], b = codes[y * gw + x + 1]; joint[a * K + b]++; first[a]++; }
    for (let y = 0; y < gh - 1; y++) for (let x = 0; x < gw; x++) { const a = codes[y * gw + x], b = codes[(y + 1) * gw + x]; joint[a * K + b]++; first[a]++; }
    const Hx = entropyCounts(first), Hcond = Math.max(0, Math.min(H, entropyCounts(joint) - Hx));
    const f = Array.from(counts).filter(c => c > 0).sort((a, b) => b - a);
    const zipf = f.length > 3 ? -polyfitSlope(f.map((_, i) => Math.log(i + 1)), f.map(v => Math.log(v))) : NaN;
    const Hc = Math.min(H, Hmax);
    return { N, K, used: f.length, H: Hc, Hmax, R: Math.max(0, 1 - Hc / Hmax), Hcond, R_markov: Math.max(0, 1 - Hcond / Hmax), bits: N * Hcond, zipf, counts };
  }
  function apperception(lv, capacity) {
    const k = LV.find(n => lv[n].bits <= capacity) || null, out = { critical_level: k || 'overload' };
    LV.forEach(n => out['load_' + n] = lv[n].bits / capacity);
    out.scan_seconds_I = lv.I.bits / P.BITS_PER_SECOND;
    out.representations_I = lv.I.bits / capacity; // successive re-presentations needed to exhaust level I (ITEP)
    const lb = LV.map(n => Math.log2(Math.max(lv[n].bits, 1e-6))), c = Math.log2(capacity);
    let idx = NaN;
    if (lb[0] <= c) idx = 1;
    else { let found = false; for (let i = 0; i < lb.length - 1; i++) if (lb[i] > c && c >= lb[i + 1]) { idx = 1 + i + (lb[i] - c) / (lb[i] - lb[i + 1]); found = true; break; }
      if (!found) idx = lb.length + (lb[lb.length - 1] - c) / Math.max(lb[lb.length - 2] - lb[lb.length - 1], 1e-6); }
    out.apperception_index = idx;
    if (k) { const i = LV.indexOf(k); out.richness_at_k = lv[k].bits / capacity; out.surplus_below_k = i > 0 ? lv[LV[i - 1]].bits / capacity : 0; }
    else { out.richness_at_k = NaN; out.surplus_below_k = lv.IV.bits / capacity; }
    return out;
  }

  // ---------------- 3. CRITIQUE
  function pearson(a, b) { const n = a.length; let ma = 0, mb = 0; for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; } ma /= n; mb /= n; let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { const x = a[i] - ma, y = b[i] - mb; sab += x * y; saa += x * x; sbb += y * y; } const d = Math.sqrt(saa * sbb); return d < 1e-12 ? 1 : sab / d; }
  function symmetryElements(L, w, h) {
    const T = (f) => { const o = new Float64Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = f(y, x); return o; };
    const tests = {
      mirror_vertical_axis: T((y, x) => L[y * w + (w - 1 - x)]),
      mirror_horizontal_axis: T((y, x) => L[(h - 1 - y) * w + x]),
      rotation_180: T((y, x) => L[(h - 1 - y) * w + (w - 1 - x)])
    };
    if (w === h) { tests.rotation_90 = T((y, x) => L[x * w + (w - 1 - y)]); tests.diagonal = T((y, x) => L[x * w + y]); }
    const scores = {}; let count = 0; for (const k in tests) { scores[k] = pearson(L, tests[k]); if (scores[k] >= P.SYM_TAU) count++; }
    return { scores, count, tested: Object.keys(tests).length };
  }
  function repetitions(F, t = 16, eps = P.REP_EPS) {
    const g8 = Math.min(8, t), gw = Math.floor(F.w / t), gh = Math.floor(F.h / t), n = gw * gh, D = g8 * g8 + 3, s = t / g8, X = new Float64Array(n * D);
    for (let ty = 0; ty < gh; ty++) for (let tx = 0; tx < gw; tx++) {
      const q = (ty * gw + tx) * D; let R = 0, G = 0, B = 0;
      for (let a = 0; a < g8; a++) for (let c = 0; c < g8; c++) { let L = 0; for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const o = ((ty * t + a * s + y) * F.w + tx * t + c * s + x) * 3; const r = F.f[o], g = F.f[o + 1], b = F.f[o + 2]; L += lumOf(r, g, b); R += r; G += g; B += b; } X[q + a * g8 + c] = L / (s * s); }
      X[q + g8 * g8] = R / (t * t); X[q + g8 * g8 + 1] = G / (t * t); X[q + g8 * g8 + 2] = B / (t * t);
    }
    if (n > 2048) { // level I: too many cells for pairwise distances; a repetition is a twin within the same differential threshold (hashed)
      const seen = new Map(), key = i => { let k = ''; for (let d = 0; d < D; d++) k += Math.round(X[i * D + d] / (2 * eps)) + ','; return k; };
      for (let i = 0; i < n; i++) { const k = key(i); seen.set(k, (seen.get(k) || 0) + 1); }
      let rep = 0; for (let i = 0; i < n; i++) if (seen.get(key(i)) > 1) rep++; return rep / n;
    }
    const sq = new Float64Array(n); for (let i = 0; i < n; i++) { let v = 0; for (let d = 0; d < D; d++) v += X[i * D + d] ** 2; sq[i] = v; }
    let rep = 0;
    for (let i = 0; i < n; i++) { let mn = Infinity; for (let j = 0; j < n; j++) { if (i === j) continue; let dot = 0; for (let d = 0; d < D; d++) dot += X[i * D + d] * X[j * D + d]; const v = Math.sqrt(Math.max(sq[i] + sq[j] - 2 * dot, 0) / D); if (v < mn) mn = v; } if (mn < eps) rep++; }
    return rep / n;
  }

  // ---------------- order spectrum: near order, far order, total order (AO pp. 26–27; SS p. 32, Fig. 2)
  // the information a level-I sign shares with the sign at distance d, as a share of its own information
  function sharedAtLag(g, K, d) {
    const { gw, gh, codes } = g, joint = new Float64Array(K * K), a = new Float64Array(K), b = new Float64Array(K);
    const add = (u, v) => { joint[u * K + v]++; a[u]++; b[v]++; };
    for (let y = 0; y < gh; y++) for (let x = 0; x + d < gw; x++) add(codes[y * gw + x], codes[y * gw + x + d]);
    for (let y = 0; y + d < gh; y++) for (let x = 0; x < gw; x++) add(codes[y * gw + x], codes[(y + d) * gw + x]);
    const Hx = entropyCounts(a); if (Hx < 1e-6) return 1;
    return Math.max(0, Math.min(1, (Hx + entropyCounts(b) - entropyCounts(joint)) / Hx));
  }
  const ORDER_LAGS = [1, 2, 4, 8, 16]; // in level-I cells (4, 8, 16, 32, 64 px)
  function orderSpectrum(gI, K) {
    const v = ORDER_LAGS.map(d => sharedAtLag(gI, K, d)), near = v[0], far = (v[3] + v[4]) / 2;
    return { lags_px: ORDER_LAGS.map(d => d * P.CELL), values: v, near, far, total: Math.sqrt(near * far) };
  }
  // ---------------- interaction of levels (SS p. 35, step 6; the "tasa de interferencia" column of the table p. 36)
  // share of a sign's information that its parent supersign already determines
  function levelInterference(codes, rep) {
    const out = {};
    for (let i = 0; i < 3; i++) {
      const c = codes[LV[i]], p = codes[LV[i + 1]], Kc = rep.size(LV[i]), Kp = rep.size(LV[i + 1]);
      const tileOf = l => l === 'I' ? P.CELL : LEVELS[l].tile, r = tileOf(LV[i + 1]) / tileOf(LV[i]);
      const joint = new Float64Array(Kc * Kp), a = new Float64Array(Kc), b = new Float64Array(Kp);
      for (let y = 0; y < p.gh * r; y++) for (let x = 0; x < p.gw * r; x++) { if (y >= c.gh || x >= c.gw) continue; const u = c.codes[y * c.gw + x], v = p.codes[Math.floor(y / r) * p.gw + Math.floor(x / r)]; joint[u * Kp + v]++; a[u]++; b[v]++; }
      const Hc = entropyCounts(a);
      out[LV[i] + '_' + LV[i + 1]] = Hc < 1e-6 ? 1 : Math.max(0, Math.min(1, (Hc + entropyCounts(b) - entropyCounts(joint)) / Hc));
    }
    return out;
  }
  // ---------------- aesthetic information as the field of dispersion (Moles 1978, pp. 682–683)
  // semantic: which sign it is (the class); aesthetic: the perceptible variations within the sign that leave it recognisable
  function dispersionField(F, rep, lvl = 'II') {
    const tf = tileFeatures(F, LEVELS[lvl].tile), m = rep.models[lvl], lab = predict(tf.X, tf.gw * tf.gh, tf.D, m.C, m.k), n = tf.gw * tf.gh, step = 1 / P.TONES;
    const byClass = new Map(), classCounts = new Float64Array(m.k);
    for (let i = 0; i < n; i++) {
      const c = lab[i]; classCounts[c]++; let key = '';
      for (let d = 0; d < tf.D; d++) key += Math.round((tf.X[i * tf.D + d] - m.C[c * tf.D + d]) / step) + ',';
      let mm = byClass.get(c); if (!mm) byClass.set(c, mm = new Map()); mm.set(key, (mm.get(key) || 0) + 1);
    }
    let Haes = 0; for (const [c, mm] of byClass) Haes += (classCounts[c] / n) * entropyCounts([...mm.values()]);
    const Hsem = entropyCounts(classCounts);
    return { H_sem: Hsem, H_aes: Haes, share_aes: Hsem + Haes > 1e-9 ? Haes / (Hsem + Haes) : 0, bits_aes: n * Haes };
  }
  // ---------------- per-level partial values, for composing W over levels (AO p. 28; SS p. 35)
  function tileLum(F, t) { const { gw, gh, rgb } = tileMeans(F, t), L = new Float64Array(gw * gh); for (let i = 0; i < L.length; i++) L[i] = lumOf(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); return { gw, gh, L }; }
  function levelPartials(F) {
    const out = {};
    for (const l of LV) {
      const t = l === 'I' ? P.CELL : LEVELS[l].tile, g = tileLum(F, t);
      const sym = g.gw >= 2 && g.gh >= 2 ? symmetryElements(g.L, g.gw, g.gh) : { count: 0, tested: 1 };
      out[l] = { rep: repetitions(F, t), sym: sym.count / sym.tested };
    }
    return out;
  }
  // ---------------- grain of the image relative to the perceptual threshold (Moles 1976, p. 337: trames subliminaires)
  function subliminalGrain(F, L) {
    const c = tileLum(F, P.CELL), r = new Float64Array(L.length);
    for (let y = 0; y < F.h; y++) for (let x = 0; x < F.w; x++) r[y * F.w + x] = L[y * F.w + x] - c.L[Math.min(c.gh - 1, Math.floor(y / P.CELL)) * c.gw + Math.min(c.gw - 1, Math.floor(x / P.CELL))];
    return variance(r) / Math.max(variance(L), 1e-12);
  }

  // ---------------- 4. MACHINE À VOIR — FFTs
  function fft1(re, im, inv) { // in-place radix-2
    const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]]; } }
    for (let len = 2; len <= n; len <<= 1) { const ang = 2 * Math.PI / len * (inv ? 1 : -1), wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) { let cr = 1, ci = 0; for (let j = 0; j < len / 2; j++) { const a = i + j, b = a + len / 2, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr; } } }
  }
  function fft2(re, im, H, W, inv) {
    const r = new Float64Array(W), i = new Float64Array(W);
    for (let y = 0; y < H; y++) { r.set(re.subarray(y * W, y * W + W)); i.set(im.subarray(y * W, y * W + W)); fft1(r, i, inv); re.set(r, y * W); im.set(i, y * W); }
    const c = new Float64Array(H), d = new Float64Array(H);
    for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) { c[y] = re[y * W + x]; d[y] = im[y * W + x]; } fft1(c, d, inv); for (let y = 0; y < H; y++) { re[y * W + x] = c[y]; im[y * W + x] = d[y]; } }
  }
  function dft2power(x, H, W) { // |DFT|² for any size (separable direct DFT)
    const reR = new Float64Array(H * W), imR = new Float64Array(H * W), cw = new Float64Array(W * W), sw = new Float64Array(W * W);
    for (let k = 0; k < W; k++) for (let n = 0; n < W; n++) { const a = -2 * Math.PI * ((k * n) % W) / W; cw[k * W + n] = Math.cos(a); sw[k * W + n] = Math.sin(a); }
    for (let y = 0; y < H; y++) for (let k = 0; k < W; k++) { let a = 0, b = 0; for (let n = 0; n < W; n++) { const v = x[y * W + n]; a += v * cw[k * W + n]; b += v * sw[k * W + n]; } reR[y * W + k] = a; imR[y * W + k] = b; }
    const ch = new Float64Array(H * H), sh = new Float64Array(H * H);
    for (let k = 0; k < H; k++) for (let n = 0; n < H; n++) { const a = -2 * Math.PI * ((k * n) % H) / H; ch[k * H + n] = Math.cos(a); sh[k * H + n] = Math.sin(a); }
    const Pw = new Float64Array(H * W);
    for (let x0 = 0; x0 < W; x0++) for (let k = 0; k < H; k++) { let a = 0, b = 0; for (let n = 0; n < H; n++) { const r = reR[n * W + x0], i = imR[n * W + x0], c = ch[k * H + n], s = sh[k * H + n]; a += r * c - i * s; b += r * s + i * c; } Pw[k * W + x0] = a * a + b * b; }
    return Pw;
  }
  const nextPow2 = n => { let p = 1; while (p < n) p <<= 1; return p; };
  function autocorrelation(L, H, W) {
    let m = 0; for (const v of L) m += v; m /= L.length;
    const Ph = nextPow2(2 * H), Pw = nextPow2(2 * W), re = new Float64Array(Ph * Pw), im = new Float64Array(Ph * Pw);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) re[y * Pw + x] = L[y * W + x] - m;
    fft2(re, im, Ph, Pw, false);
    for (let i = 0; i < re.length; i++) { re[i] = re[i] * re[i] + im[i] * im[i]; im[i] = 0; }
    fft2(re, im, Ph, Pw, true);
    const ac = new Float64Array(H * W), h2 = Math.floor(H / 2), w2 = Math.floor(W / 2);
    for (let i = 0; i < H; i++) for (let j = 0; j < W; j++) { const dy = ((i - h2) % Ph + Ph) % Ph, dx = ((j - w2) % Pw + Pw) % Pw; ac[i * W + j] = re[dy * Pw + dx]; }
    const c = ac[h2 * W + w2]; if (c > 1e-12) for (let i = 0; i < ac.length; i++) ac[i] /= c; else ac.fill(1);
    return ac;
  }
  const reflect = (i, n) => { while (i < 0 || i >= n) i = i < 0 ? -i - 1 : 2 * n - i - 1; return i; };
  function maxFilter(A, H, W, size) {
    const r = Math.floor(size / 2), T = new Float64Array(H * W), O = new Float64Array(H * W);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = -Infinity; for (let k = -r; k <= r; k++) m = Math.max(m, A[y * W + reflect(x + k, W)]); T[y * W + x] = m; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let m = -Infinity; for (let k = -r; k <= r; k++) m = Math.max(m, T[reflect(y + k, H) * W + x]); O[y * W + x] = m; }
    return O;
  }
  function median3(A, H, W) {
    const O = new Float64Array(H * W), v = new Float64Array(9);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let k = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) v[k++] = A[reflect(y + dy, H) * W + reflect(x + dx, W)]; v.sort(); O[y * W + x] = v[4]; }
    return O;
  }
  const variance = A => { let m = 0; for (const v of A) m += v; m /= A.length; let s = 0; for (const v of A) s += (v - m) ** 2; return s / A.length; };
  function machineAVoir(L, H, W) {
    const ac = autocorrelation(L, H, W), h2 = Math.floor(H / 2), w2 = Math.floor(W / 2), r = new Int32Array(H * W); let rmax = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const v = Math.trunc(Math.hypot(y - h2, x - w2)); r[y * W + x] = v; if (v > rmax) rmax = v; }
    const radial = A => { const s = new Float64Array(rmax + 1), c = new Float64Array(rmax + 1); for (let i = 0; i < A.length; i++) { s[r[i]] += A[i]; c[r[i]]++; } return Array.from(s, (v, i) => c[i] ? v / c[i] : NaN); };
    const prof = radial(ac); let ell = rmax; for (let i = 0; i < prof.length; i++) if (prof[i] < 1 / Math.E) { ell = i; break; }
    const mf = maxFilter(ac, H, W, 9), peaks = [], lim = Math.max(ell, 4);
    for (let i = 0; i < ac.length; i++) if (ac[i] === mf[i] && ac[i] >= P.PEAK_MIN && r[i] > lim) peaks.push([Math.floor(i / W), i % W]);
    // spectral slope
    const v = variance(L); let slope = NaN;
    if (v > 1e-6) {
      let m = 0; for (const x of L) m += x; m /= L.length;
      const han = n => Float64Array.from({ length: n }, (_, i) => n === 1 ? 1 : 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (n - 1)));
      const hy = han(H), hx = han(W), x = new Float64Array(H * W);
      for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) x[y * W + q] = (L[y * W + q] - m) * hy[y] * hx[q];
      const Pw = dft2power(x, H, W), Ps = new Float64Array(H * W);
      for (let y = 0; y < H; y++) for (let q = 0; q < W; q++) Ps[y * W + q] = Pw[((y + H - h2) % H) * W + ((q + W - w2) % W)];
      const pr = radial(Ps), fx = [], fy = [];
      for (let f = 2; f < Math.floor(Math.min(H, W) / 2); f++) { fx.push(Math.log(f)); fy.push(Math.log(pr[f] + 1e-12)); }
      slope = polyfitSlope(fx, fy);
    }
    const med = median3(L, H, W), resid = new Float64Array(L.length); for (let i = 0; i < L.length; i++) resid[i] = L[i] - med[i];
    const noise = variance(resid) / Math.max(v, 1e-12);
    return { ac, corr_length_px: ell, corr_length_frac: ell / Math.max(H, W), phantom_forms: Math.floor(peaks.length / 2), spectral_slope: slope, noise_ratio: noise, peaks };
  }
  function phantomRGBA(ac, peaks, H, W, scale = 2) { // RGBA uint8 at scale
    const out = new Uint8ClampedArray(W * scale * H * scale * 4), col = new Float64Array(H * W * 3);
    for (let i = 0; i < H * W; i++) { const v = Math.max(-1, Math.min(1, ac[i])), g = (Math.sign(v) * Math.sqrt(Math.abs(v)) + 1) / 2; col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = g; }
    for (const [y, x] of peaks) for (let yy = Math.max(0, y - 2); yy < Math.min(H, y + 3); yy++) for (let xx = Math.max(0, x - 2); xx < Math.min(W, x + 3); xx++) { const o = (yy * W + xx) * 3; col[o] = 0.85; col[o + 1] = 0.15; col[o + 2] = 0.1; }
    for (let y = 0; y < H * scale; y++) for (let x = 0; x < W * scale; x++) { const s = (Math.floor(y / scale) * W + Math.floor(x / scale)) * 3, o = (y * W * scale + x) * 4; out[o] = Math.trunc(col[s] * 255); out[o + 1] = Math.trunc(col[s + 1] * 255); out[o + 2] = Math.trunc(col[s + 2] * 255); out[o + 3] = 255; }
    return { w: W * scale, h: H * scale, data: out };
  }

  // ---------------- 5. SÉMANTIQUE / ESTHÉTIQUE — degradations, as PIL does them
  function boxBlurRadius(radius, passes) { const s2 = radius * radius / passes, L = Math.sqrt(12 * s2 + 1), l = Math.floor((L - 1) / 2); let a = (2 * l + 1) * (l * (l + 1) - 3 * s2); a /= 6 * (s2 - (l + 1) * (l + 1)); return l + a; }
  function lineBlur(inp, out, n, stride, offset, fr) { // PIL ImagingLineBoxBlur, 8-bit, edge pixels extended
    const ri = Math.trunc(fr), ww = Math.floor((1 << 24) / (fr * 2 + 1)), fw = Math.floor(((1 << 24) - (ri * 2 + 1) * ww) / 2), get = i => inp[offset + Math.min(n - 1, Math.max(0, i)) * stride];
    for (let x = 0; x < n; x++) { let acc = 0; for (let k = -ri; k <= ri; k++) acc += get(x + k); const v = acc * ww + (get(x - ri - 1) + get(x + ri + 1)) * fw; out[offset + x * stride] = Math.floor((v + (1 << 23)) / (1 << 24)); }
  }
  function gaussianBlur(img, radius = 4, passes = 3) {
    const fr = boxBlurRadius(radius, passes), { w, h } = img; let a = new Uint8ClampedArray(img.data), b = new Uint8ClampedArray(a.length);
    for (let p = 0; p < passes; p++) { for (let y = 0; y < h; y++) for (let c = 0; c < 3; c++) lineBlur(a, b, w, 3, y * w * 3 + c, fr); [a, b] = [b, a]; }
    for (let p = 0; p < passes; p++) { for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) lineBlur(a, b, h, w * 3, x * 3 + c, fr); [a, b] = [b, a]; }
    return { w, h, data: a };
  }
  // ---- changes of channel (Moles's Gravesano manipulations: filtering, infinite clipping, masking,
  //      expansion/contraction of time, reverse playback; ITEP via Bell 2021, and Moles 1978 p. 687)
  // filtering as a bank: each octave band of spatial frequency removed in turn (his Terzfilter bank removed bands)
  function bandBank(img) {
    const { w, h, data } = img, Pw = nextPow2(w), Ph = nextPow2(h), K = Math.log2(Math.max(Pw, Ph)), bands = [];
    for (let k = 0; k < K; k++) bands.push([2 ** k, 2 ** (k + 1)]); // cycles per padded field: [1,2), [2,4) … the highest octave last
    const outs = bands.map(() => new Uint8ClampedArray(w * h * 3));
    for (let c = 0; c < 3; c++) {
      const re = new Float64Array(Ph * Pw), im = new Float64Array(Ph * Pw);
      for (let y = 0; y < Ph; y++) for (let x = 0; x < Pw; x++) { const sy = reflect(y, h), sx = reflect(x, w); re[y * Pw + x] = data[(sy * w + sx) * 3 + c] / 255; }
      fft2(re, im, Ph, Pw, false);
      bands.forEach(([lo, hi], b) => {
        const r2 = Float64Array.from(re), i2 = Float64Array.from(im);
        for (let y = 0; y < Ph; y++) for (let x = 0; x < Pw; x++) {
          const fy = y <= Ph / 2 ? y : y - Ph, fx = x <= Pw / 2 ? x : x - Pw, f = Math.hypot(fy * Pw / Ph, fx);
          if (f >= lo && (f < hi || b === bands.length - 1)) { r2[y * Pw + x] = 0; i2[y * Pw + x] = 0; }
        }
        fft2(r2, i2, Ph, Pw, true);
        const o = outs[b], nn = Ph * Pw; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[(y * w + x) * 3 + c] = Math.round(r2[y * Pw + x] / nn * 255);
      });
    }
    return bands.map(([lo, hi], b) => ({ lo, hi, img: { w, h, data: outs[b] } }));
  }
  function degradations(img, seed) { // img: field uint8 RGB
    const { w, h, data } = img, n = w * h, out = {}, R = rng(seed);
    out.bands = bandBank(img);
    // infinite clipping: two values about the median
    const lum = new Float64Array(n); for (let i = 0; i < n; i++) lum[i] = lumOf(data[i * 3] / 255, data[i * 3 + 1] / 255, data[i * 3 + 2] / 255);
    const s = Float64Array.from(lum).sort(), med = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    const cl = new Uint8ClampedArray(n * 3); for (let i = 0; i < n; i++) { const v = lum[i] > med ? 255 : 0; cl[i * 3] = cl[i * 3 + 1] = cl[i * 3 + 2] = v; }
    out.ecretage = { w, h, data: cl };
    // masking: white noise added at a signal-to-noise ratio near 1 (σ = 0.25)
    const ms = new Uint8ClampedArray(n * 3), gauss = () => { let u = 0, v = 0; while (!u) u = R(); v = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
    for (let i = 0; i < n * 3; i++) ms[i] = Math.round(data[i] + 255 * P.MASK_SIGMA * gauss());
    out.masquage = { w, h, data: ms };
    // contraction and expansion (the image analogue of speeding up and slowing down a tape)
    let mr = 0, mg = 0, mb = 0; for (let i = 0; i < n; i++) { mr += data[i * 3]; mg += data[i * 3 + 1]; mb += data[i * 3 + 2]; }
    const small = resample(img, Math.round(w / 2), Math.round(h / 2), 'bicubic'), ct = new Uint8ClampedArray(n * 3), ox = Math.floor((w - small.w) / 2), oy = Math.floor((h - small.h) / 2);
    for (let i = 0; i < n; i++) { ct[i * 3] = mr / n; ct[i * 3 + 1] = mg / n; ct[i * 3 + 2] = mb / n; }
    for (let y = 0; y < small.h; y++) for (let x = 0; x < small.w; x++) for (let c = 0; c < 3; c++) ct[((y + oy) * w + x + ox) * 3 + c] = small.data[(y * small.w + x) * 3 + c];
    out.contraction = { w, h, data: ct };
    const cw = Math.round(w / 2), chh = Math.round(h / 2), crop = new Uint8ClampedArray(cw * chh * 3), cx = Math.floor((w - cw) / 2), cy = Math.floor((h - chh) / 2);
    for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) crop[(y * cw + x) * 3 + c] = data[((y + cy) * w + x + cx) * 3 + c];
    out.expansion = resample({ w: cw, h: chh, data: crop }, w, h, 'bicubic');
    // reverse playback: local substance kept, order of reading destroyed (32 px tiles shuffled)
    const gw = Math.floor(w / 32), gh = Math.floor(h / 32), N = gw * gh, perm = Array.from({ length: N }, (_, i) => i);
    for (let i = N - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
    const rv = new Uint8ClampedArray(gw * 32 * gh * 32 * 3), W2 = gw * 32;
    for (let t = 0; t < N; t++) { const src = perm[t], sy = Math.floor(src / gw) * 32, sx = (src % gw) * 32, dy = Math.floor(t / gw) * 32, dx = (t % gw) * 32;
      for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) for (let c = 0; c < 3; c++) rv[((dy + y) * W2 + dx + x) * 3 + c] = data[((sy + y) * w + sx + x) * 3 + c]; }
    out.lecture_inverse = { w: W2, h: gh * 32, data: rv };
    return out;
  }
  // ---- diagnostic matrix (SS pp. 35, 38–39: methods of networks and destruction): levels × perturbing functions
  function perturbations(img, other, seed) {
    const { w, h, data } = img, n = w * h, R = rng(seed ^ 0x5bd1e995), out = {}, t = 16, gw = Math.ceil(w / t), gh = Math.ceil(h / t);
    let m = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) m[c] += data[i * 3 + c] / n;
    const occlude = test => { const o = Uint8ClampedArray.from(data); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (test(Math.floor(x / t), Math.floor(y / t))) for (let c = 0; c < 3; c++) o[(y * w + x) * 3 + c] = m[c]; return { w, h, data: o }; };
    const mask = Array.from({ length: gw * gh }, () => R() < 0.25);
    out.F1 = occlude((a, b) => mask[b * gw + a]);                 // random occlusion by a square net
    out.F2 = occlude((a, b) => (a + b) % 2 === 1);                // occlusion by a checkerboard net (en tresbolillo)
    const ns = new Uint8ClampedArray(n * 3); for (let i = 0; i < n * 3; i++) { let u = 0; while (!u) u = R(); ns[i] = Math.round(data[i] + 255 * P.MASK_SIGMA * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R())); }
    out.F3 = { w, h, data: ns };                                  // random noise (Meyer-Eppler; Götz)
    out.F4 = { w, h, data: Uint8ClampedArray.from(data, v => 255 - v) }; // negative print (tirada en negativo)
    const ot = other ? resample(other, w, h, 'bicubic') : null;
    out.F5 = ot ? { w, h, data: Uint8ClampedArray.from(data, (v, i) => (v + ot.data[i]) / 2) } : null; // superposition of two images
    const sm = resample(img, Math.round(w / 8), Math.round(h / 8), 'bicubic'); out.F6 = resample(sm, w, h, 'bicubic'); // tachistoscopic glimpse
    return out;
  }
  function diagnosticMatrix(rep, img, other, seed) {
    const base = encode(rep, toFloat(img)), K = l => rep.size(l), M = {};
    const pert = perturbations(img, other, seed);
    for (const f in pert) {
      if (!pert[f]) { M[f] = null; continue; }
      const e = encode(rep, toFloat(pert[f])); M[f] = {};
      for (const l of LV) M[f][l] = 1 - jsd(counts(base[l], K(l)), counts(e[l], K(l)));
    }
    return { M, pert };
  }
  // CLIP preprocessing as open_clip/torchvision does it: shortest side → 224 (bicubic), centre crop, normalise
  const MEAN = [0.48145466, 0.4578275, 0.40821073], STD = [0.26862954, 0.26130258, 0.27577711];
  function clipTensor(img) {
    const { w, h } = img, short = Math.min(w, h), long = Math.max(w, h), nl = Math.trunc(224 * long / short);
    const W = w <= h ? 224 : nl, H = w <= h ? nl : 224, r = resample(img, W, H, 'bicubic');
    const top = pyRound((H - 224) / 2), left = pyRound((W - 224) / 2), t = new Float32Array(3 * 224 * 224);
    for (let y = 0; y < 224; y++) for (let x = 0; x < 224; x++) { const o = ((y + top) * W + x + left) * 3; for (let c = 0; c < 3; c++) t[c * 224 * 224 + y * 224 + x] = (r.data[o + c] / 255 - MEAN[c]) / STD[c]; }
    return t;
  }
  function jsd(p, q) {
    const a = Float64Array.from(p, v => v + 1e-12), b = Float64Array.from(q, v => v + 1e-12); let sa = 0, sb = 0; for (const v of a) sa += v; for (const v of b) sb += v;
    let d = 0; for (let i = 0; i < a.length; i++) { const x = a[i] / sa, y = b[i] / sb, m = (x + y) / 2; d += 0.5 * x * Math.log2(x / m) + 0.5 * y * Math.log2(y / m); }
    return Math.max(0, d);
  }
  function counts(g, K) { const c = new Float64Array(K); for (const v of g.codes) c[v]++; return c; }
  function signature(rep, F) { const e = encode(rep, F); return [counts(e.I, rep.size('I')), counts(e.II, rep.size('II'))]; }

  // ---------------- art permutationnel
  function permute(F, img, rep, n, seed) {
    const t = LEVELS.II.tile, grid = encode(rep, F).II, h = grid.gh, w = grid.gw, K = rep.size('II'), codes = grid.codes;
    const signs = Array.from(new Set(codes)).sort((a, b) => a - b), trans = new Float64Array(K * K).fill(0.01);
    for (let y = 0; y < h; y++) for (let x = 0; x < w - 1; x++) trans[codes[y * w + x] * K + codes[y * w + x + 1]]++;
    for (let y = 0; y < h - 1; y++) for (let x = 0; x < w; x++) trans[codes[y * w + x] * K + codes[(y + 1) * w + x]]++;
    for (let a = 0; a < K; a++) { let s = 0; for (let b = 0; b < K; b++) s += trans[a * K + b]; for (let b = 0; b < K; b++) trans[a * K + b] /= s; }
    const ex = {}; signs.forEach(s => ex[s] = []); for (let i = 0; i < codes.length; i++) ex[codes[i]].push(i);
    const freq = signs.map(s => ex[s].length), fsum = freq.reduce((a, b) => a + b, 0), R = rng(seed), outs = [];
    for (let k = 0; k < n; k++) {
      const g = new Int32Array(w * h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!x && !y) { let r = R() * fsum, i = 0; while (r > freq[i] && i < signs.length - 1) r -= freq[i++]; g[0] = signs[i]; continue; }
        const score = signs.map(s => (x > 0 ? trans[g[y * w + x - 1] * K + s] : 1) * (y > 0 ? trans[g[(y - 1) * w + x] * K + s] : 1)), mx = Math.max(...score);
        let pick = -1; for (let tr = 0; tr < 200; tr++) { const i = Math.floor(R() * signs.length); if (R() < score[i] / mx) { pick = i; break; } }
        if (pick < 0) pick = score.indexOf(mx);
        g[y * w + x] = signs[pick];
      }
      const out = new Uint8ClampedArray(w * t * h * t * 3), W = w * t;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const list = ex[g[y * w + x]], src = list[Math.floor(R() * list.length)], sy = Math.floor(src / w) * t, sx = (src % w) * t;
        for (let yy = 0; yy < t; yy++) for (let xx = 0; xx < t; xx++) for (let c = 0; c < 3; c++) out[((y * t + yy) * W + x * t + xx) * 3 + c] = img.data[((sy + yy) * img.w + sx + xx) * 3 + c];
      }
      outs.push({ w: W, h: h * t, data: out });
    }
    return outs;
  }

  // ---------------- the machine
  const ICONICITY_LEVELS = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
  const CHANNELS = ['filtrage', 'ecretage', 'masquage', 'echelle']; // the changes of channel over which T_s and T_a are averaged
  /* analyse one image. img: field uint8 RGB. sem: optional {embed(tensor)->Float32Array(512) unit, text:[[512]], noise:[512]} (async)
     opts: { other: a second field for the superposition test, light: skip the diagnostic matrix } */
  async function analyse(name, img, rep, capacity, weights, sem, onStage, opts = {}) {
    const F = toFloat(img), codes = encode(rep, F), lv = {};
    LV.forEach(l => lv[l] = levelStats(codes[l], rep.size(l)));
    const ap = apperception(lv, capacity);
    const cells = tileMeans(F, P.CELL), Lc = new Float64Array(cells.gw * cells.gh); for (let i = 0; i < Lc.length; i++) Lc[i] = lumOf(cells.rgb[i * 3], cells.rgb[i * 3 + 1], cells.rgb[i * 3 + 2]);
    const sym = symmetryElements(Lc, cells.gw, cells.gh), repFrac = repetitions(F);
    const L = new Float64Array(F.w * F.h); for (let i = 0; i < L.length; i++) L[i] = lumOf(F.f[i * 3], F.f[i * 3 + 1], F.f[i * 3 + 2]);
    onStage && onStage('voir');
    const mav = machineAVoir(L, F.h, F.w);
    const W_red = lv.II.R_markov, W_rep = repFrac, W_sym = sym.count / sym.tested, o = lv.II.H / lv.II.Hmax;
    const opt = o => Math.max(0, 1 - ((o - P.OPT_PEAK) / Math.max(P.OPT_PEAK, 1 - P.OPT_PEAK)) ** 2), W_opt = opt(o);
    const a = weights, sw = Math.max(1e-9, a.red + a.rep + a.sym + a.opt);
    const W = (a.red * W_red + a.rep * W_rep + a.sym * W_sym + a.opt * W_opt) / sw;
    const symCont = Object.values(sym.scores).reduce((s, v) => s + Math.max(0, v), 0) / sym.tested;
    const order = (W_red + repFrac + symCont) / 3, complexity = lv.II.H / lv.II.Hmax;
    const row = { image: name, field_w: img.w, field_h: img.h };
    LV.forEach(l => ['used', 'H', 'R', 'Hcond', 'R_markov', 'bits', 'zipf'].forEach(k => row[l + '_' + k] = lv[l][k]));
    Object.assign(row, ap, {
      originality_I: lv.I.H / lv.I.Hmax, banality_I: 1 - lv.I.H / lv.I.Hmax, restriction_effect_II: lv.II.R_markov - lv.II.R,
      critic_redundancy: W_red, critic_repetitions: W_rep, critic_optimum: W_opt, critic_symmetry_elements: sym.count, critic_symmetry_tested: sym.tested
    });
    for (const k in sym.scores) row['sym_' + k] = sym.scores[k];
    Object.assign(row, {
      critic_value_W: W, birkhoff_O_over_C: complexity > 1e-3 ? order / complexity : NaN, moles_O_times_C: order * complexity,
      gunzenhauser_R_over_H: lv.II.H > 1e-3 ? lv.II.R / lv.II.H : NaN, corr_length_px: mav.corr_length_px, corr_length_frac: mav.corr_length_frac,
      phantom_forms: mav.phantom_forms, spectral_slope: mav.spectral_slope, noise_ratio: mav.noise_ratio
    });
    // additions read from the sources (see Method)
    const os = orderSpectrum(codes.I, rep.size('I'));
    os.lags_px.forEach((d, i) => row['order_' + d + 'px'] = os.values[i]);
    Object.assign(row, { order_near: os.near, order_far: os.far, order_total: os.total });
    const inter = levelInterference(codes, rep); for (const k in inter) row['interference_' + k] = inter[k];
    const dfII = dispersionField(F, rep, 'II'), dfIII = dispersionField(F, rep, 'III');
    Object.assign(row, { H_semantic_II: dfII.H_sem, H_aesthetic_II: dfII.H_aes, aesthetic_share_II: dfII.share_aes, aesthetic_bits_II: dfII.bits_aes, H_semantic_III: dfIII.H_sem, H_aesthetic_III: dfIII.H_aes, aesthetic_share_III: dfIII.share_aes });
    let per = 0; for (const [y, x] of mav.peaks) per = Math.max(per, mav.ac[y * F.w + x]); row.periodicity = per;
    row.subliminal_grain = subliminalGrain(F, L);
    const lp = levelPartials(F);
    LV.forEach(l => { row['lvl_' + l + '_rep'] = lp[l].rep; row['lvl_' + l + '_sym'] = lp[l].sym; row['lvl_' + l + '_opt'] = opt(lv[l].H / lv[l].Hmax); });
    const extra = { codes, levels: lv, mav, degr: null, order: os, diag: null };
    if (!opts.light) extra.diag = diagnosticMatrix(rep, img, opts.other || null, hashStr(name));
    if (extra.diag) for (const f in extra.diag.M) if (extra.diag.M[f]) for (const l of LV) row['diag_' + f + '_' + l] = extra.diag.M[f][l];
    if (sem) {
      onStage && onStage('semantique');
      const seed = hashStr(name), e0 = await sem.embed(clipTensor(img)), sig0 = signature(rep, F), D = degradations(img, seed);
      const dot = (x, y) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * y[i]; return s; }, s0 = dot(e0, sem.noise);
      const measure = async di => { const e = await sem.embed(clipTensor(di)), sig = signature(rep, toFloat(di)); return { s: Math.max(0, Math.min(1, (dot(e0, e) - s0) / (1 - s0))), a: 1 - (jsd(sig0[0], sig[0]) + jsd(sig0[1], sig[1])) / 2 }; };
      const bank = [];
      for (let b = 0; b < D.bands.length; b++) { const r = await measure(D.bands[b].img); bank.push(r); row[`sem_band${b}`] = r.s; row[`aes_band${b}`] = r.a; }
      const res = {};
      for (const dn of ['ecretage', 'masquage', 'contraction', 'expansion', 'lecture_inverse']) { res[dn] = await measure(D[dn]); row['sem_' + dn] = res[dn].s; row['aes_' + dn] = res[dn].a; }
      const mean = (arr, k) => arr.reduce((s, r) => s + r[k], 0) / arr.length;
      const ch = { filtrage: { s: mean(bank, 's'), a: mean(bank, 'a') }, ecretage: res.ecretage, masquage: res.masquage, echelle: { s: (res.contraction.s + res.expansion.s) / 2, a: (res.contraction.a + res.expansion.a) / 2 } };
      for (const c of CHANNELS) { row['sem_' + c] = ch[c].s; row['aes_' + c] = ch[c].a; }
      row.T_semantic = CHANNELS.reduce((s, c) => s + ch[c].s, 0) / CHANNELS.length; row.T_aesthetic = CHANNELS.reduce((s, c) => s + ch[c].a, 0) / CHANNELS.length;
      row.semantic_dominance = row.T_semantic - row.T_aesthetic; row.meaning_depends_on_arrangement = 1 - res.lecture_inverse.s;
      const logits = sem.text.map(t => 100 * dot(t, e0)), mx = Math.max(...logits), ex = logits.map(v => Math.exp(v - mx)), z = ex.reduce((s, v) => s + v, 0), p = ex.map(v => v / z);
      const top = p.indexOf(Math.max(...p));
      row.iconicity_top = ICONICITY_LEVELS[top]; row.iconicity_expected = p.reduce((s, v, i) => s + v * ICONICITY_LEVELS[i], 0); row.iconicity_confidence = p[top];
      extra.degr = D;
    }
    return { row, extra };
  }

  // ---------------- second attitude, in time: the machine à voir over a sequence t1 … tn (AO pp. 28–29)
  function sequence(fields, size = 64) {
    const n = fields.length, frames = fields.map(f => { const r = resample(f, size, size, 'lanczos'), L = new Float64Array(size * size); for (let i = 0; i < L.length; i++) L[i] = lumOf(r.data[i * 3] / 255, r.data[i * 3 + 1] / 255, r.data[i * 3 + 2] / 255); return L; });
    const lags = []; for (let l = 1; l <= Math.max(1, Math.floor(n / 2)); l++) { let s = 0, c = 0; for (let t = 0; t + l < n; t++) { s += pearson(frames[t], frames[t + l]); c++; } lags.push(c ? s / c : NaN); }
    const sup = new Float64Array(size * size); frames.forEach(fr => { for (let i = 0; i < sup.length; i++) sup[i] += fr[i] / n; });
    const mav = machineAVoir(sup, size, size);
    const strobe = {}; for (const k of [2, 3]) { if (n < 2 * k) continue; const s2 = new Float64Array(size * size); let m = 0; frames.forEach((fr, t) => { if (t % k === 0) { m++; for (let i = 0; i < s2.length; i++) s2[i] += fr[i]; } }); for (let i = 0; i < s2.length; i++) s2[i] /= m; strobe[k] = { img: s2, phantom_forms: machineAVoir(s2, size, size).phantom_forms }; }
    return { lags, superposition: sup, size, mav, phantom_forms: mav.phantom_forms, strobe };
  }

  // ---------------- fifth attitude: permutational art (AO p. 33) — a combinatorial algorithm over a coded repertoire, explored exhaustively
  function rot90(tile, t) { const o = new Uint8ClampedArray(tile.length); for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) for (let c = 0; c < 3; c++) o[(x * t + (t - 1 - y)) * 3 + c] = tile[(y * t + x) * 3 + c]; return o; }
  function permutationalField(img, rep, m = 2) {
    const t = LEVELS.IV.tile, F = toFloat(img), tf = tileFeatures(F, t), M = rep.models.IV, lab = predict(tf.X, tf.gw * tf.gh, tf.D, M.C, M.k), cnt = new Map();
    for (const c of lab) cnt.set(c, (cnt.get(c) || 0) + 1);
    const order = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]), picks = [];
    const nearest = c => { let best = -1, bd = Infinity; for (let i = 0; i < lab.length; i++) if (lab[i] === c) { let d = 0; for (let k = 0; k < tf.D; k++) d += (tf.X[i * tf.D + k] - M.C[c * tf.D + k]) ** 2; if (d < bd) { bd = d; best = i; } } return best; };
    for (const c of order.slice(0, m)) picks.push(nearest(c)); // the member nearest its class centre stands for the supersign
    while (picks.length < m) { // fewer classes than wanted: add the tile farthest from those already chosen
      let best = -1, bd = -1; for (let i = 0; i < lab.length; i++) { let d = Infinity; for (const j of picks) { let e = 0; for (let k = 0; k < tf.D; k++) e += (tf.X[i * tf.D + k] - tf.X[j * tf.D + k]) ** 2; d = Math.min(d, e); } if (d > bd) { bd = d; best = i; } }
      if (best < 0 || bd < 1e-6) break; picks.push(best);
    }
    const tiles = [], seen = new Set();
    for (const best of picks) {
      const sy = Math.floor(best / tf.gw) * t, sx = (best % tf.gw) * t; let tile = new Uint8ClampedArray(t * t * 3);
      for (let y = 0; y < t; y++) for (let x = 0; x < t; x++) for (let k = 0; k < 3; k++) tile[(y * t + x) * 3 + k] = img.data[((sy + y) * img.w + sx + x) * 3 + k];
      for (let r = 0; r < 4; r++) { const key = hashStr(String.fromCharCode.apply(null, tile.subarray(0, Math.min(tile.length, 3072)))) + ':' + tile.reduce((s, v, i) => (s + v * (i % 97 + 1)) % 1000003, 0); if (!seen.has(key)) { seen.add(key); tiles.push(tile); } tile = rot90(tile, t); }
    }
    return { tiles, t, elements: tiles.length, positions: 4, size: tiles.length ** 4 };
  }
  // the a-priori sieve: scored on the motif alone (intelligibility = near-order redundancy; symmetry; the optimum), fast enough to pass every work
  function motifImage(tiles, t, combo, reps = 4) { const S = 2 * t * reps, d = new Uint8ClampedArray(S * S * 3); for (let Y = 0; Y < 2 * reps; Y++) for (let X = 0; X < 2 * reps; X++) { const tile = tiles[combo[(Y % 2) * 2 + (X % 2)]]; for (let y = 0; y < t; y++) d.set(tile.subarray(y * t * 3, (y + 1) * t * 3), ((Y * t + y) * S + X * t) * 3); } return { w: S, h: S, data: d }; }
  function exploreField(field) {
    const { tiles, t, elements } = field, E = elements, out = [];
    for (let a = 0; a < E; a++) for (let b = 0; b < E; b++) for (let c = 0; c < E; c++) for (let d = 0; d < E; d++) {
      const combo = [a, b, c, d], im = motifImage(tiles, t, combo, 1), F = toFloat(im), g = infrasigns(F), st = levelStats(g, LEVELS.I.k);
      const lum = tileLum(F, P.CELL), sy = symmetryElements(lum.L, lum.gw, lum.gh), o = st.H / st.Hmax;
      const intel = st.R_markov, symv = sy.count / sy.tested, optv = Math.max(0, 1 - ((o - P.OPT_PEAK) / Math.max(P.OPT_PEAK, 1 - P.OPT_PEAK)) ** 2);
      out.push({ combo, score: (intel + symv + optv) / 3, intel, sym: symv, opt: optv, key: hashStr(String.fromCharCode.apply(null, im.data.subarray(0, 4096))) + ':' + im.data.reduce((s, v, i) => (s + v * (i % 89 + 1)) % 1000003, 0) });
    }
    return out;
  }
  function quantile(vals, q) { const s = [...vals].sort((a, b) => a - b), pos = q * (s.length - 1), lo = Math.floor(pos), hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); }
  function thresholdValue(spec, vals) { return String(spec).startsWith('q') ? quantile(vals, parseFloat(String(spec).slice(1))) : parseFloat(spec); }

  const api = { P, LEVELS, LV, ORDER_LAGS, CHANNELS, perceptualField, toFloat, resample, fitRepertoire, repertoireFrom, encode, levelStats, apperception, analyse, phantomRGBA, degradations, perturbations, clipTensor, permute, jsd, counts, signature, thresholdValue, hashStr, gaussianBlur, sequence, permutationalField, exploreField, motifImage, machineAVoir, ICONICITY_LEVELS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MC = api;
})(typeof self !== 'undefined' ? self : this);
