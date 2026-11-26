#!/usr/bin/env python3
"""
LA MACHINE DE MOLES — a computable reconstruction of Abraham Moles's
information-aesthetic machine for images.

Built from: Théorie de l'information et perception esthétique (1958; Eng. 1966),
"Art et ordinateur" (Communication et langages 7, 1970) and the book (1971),
"La mentalidad coordinadora y la aplicación de la teoría de los supersignos en
estética", and L'image, communication fonctionnelle (1981).
See README.md for the source of every measure and every parameter that is an
interpretation rather than Moles's own number.

Usage
-----
    python mechanical_critic.py IMAGES/ --out RUN/
    python mechanical_critic.py IMAGES/ --out RUN/ --repertoire-from CORPUS/ --permute 3
    python mechanical_critic.py IMAGES/ --out RUN/ --no-semantic          # no CLIP

The machine runs in five stages, following the "attitudes" of Art et ordinateur:
  1. Traducteur   — sensations -> machine language (perceptual field, repertoire of signs)
  2. Analyse      — information, redundancy, supersign hierarchy, apperception limit
  3. Critique     — the mechanical critic's "table de valeurs" (redundancy,
                    repetitions, symmetry elements) and its threshold
  4. Machine à voir — autocorrelation, "formes fantômes" (supraliminal order)
  5. Sémantique / esthétique — Gravesano degradation protocol + iconicity scale
  (+) Art permutationnel — optional synthesis from a retained work's repertoire
"""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import io
import json
import math
import os
import shutil
import sys
import warnings
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
from scipy.spatial.distance import jensenshannon
from sklearn.cluster import KMeans

warnings.filterwarnings("ignore")

IMG_EXT = {".png", ".jpg", ".jpeg", ".tif", ".tiff", ".bmp", ".webp", ".gif"}

# ---------------------------------------------------------------------------
# Parameters. Moles's own numbers are marked [MOLES]; my interpretive choices
# are marked [INTERP] and are meant to be changed by the aesthetician.
# ---------------------------------------------------------------------------
FIELD = 256            # [INTERP] long side of the perceptual field, px
CELL = 4               # [INTERP] level-I cell (infrasign) size on the field, px
TONES = 8              # [MOLES]  "7 u 8 tonos" — equal tone steps (supersign article)
HUES = 6               # [INTERP] hue sectors; +1 achromatic class
BITS_PER_SECOND = 16   # [FRANK 1959] conscious apperception rate, used only for scan time
CAPACITY_BITS = 100    # [MOLES]  net information per 8–10 s window: "inferior a 80 ó 100 bits" (SS p. 31)
                       #          Frank's 16 bits/s x 10 s = 160 bits is available with --capacity-bits 160
LEVELS = {             # [MOLES] "rarely more than 4 or 5 levels, often 2 or 3"; sizes [INTERP]
    "I":   {"tile": CELL, "k": TONES * (HUES + 1)},   # infrasigns: fixed physiological code
    "II":  {"tile": 8,    "k": 64},                    # signs
    "III": {"tile": 16,   "k": 64},                    # supersigns
    "IV":  {"tile": 32,   "k": 32},                    # supersigns of supersigns
}
OPT_PEAK = 0.5         # [INTERP] position of the value peak on the banal→original axis (Moles gives no number)
REP_EPS = 0.04         # [INTERP] RMS tolerance for two tiles to count as a repetition
NOUV_MIN = 0.05        # [INTERP] minimum novelty (JSD of supersign distributions) for a permutation to be kept
SYM_TAU = 0.75         # [INTERP] correlation above which a symmetry "element" is counted
PEAK_MIN = 0.30        # [INTERP] autocorrelation peak height for a phantom form


# ---------------------------------------------------------------------------
# 1. TRADUCTEUR — "un traducteur des sensations en langage machine"
# ---------------------------------------------------------------------------
def perceptual_field(img: Image.Image, long_side: int = FIELD) -> Image.Image:
    """Resample to the perceptual field. Elements below acuity vanish here
    (Moles: points below visual threshold do not count as elements)."""
    img = img.convert("RGB")
    w, h = img.size
    s = long_side / max(w, h)
    W = max(64, int(round(w * s / 32)) * 32)
    H = max(64, int(round(h * s / 32)) * 32)
    return img.resize((W, H), Image.LANCZOS)


def tiles(arr: np.ndarray, t: int) -> np.ndarray:
    """(H,W,C) -> (H/t, W/t, t, t, C)"""
    H, W = arr.shape[:2]
    a = arr[: H - H % t, : W - W % t]
    return a.reshape(H // t, t, W // t, t, -1).swapaxes(1, 2)


def luminance(rgb: np.ndarray) -> np.ndarray:
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def infrasigns(rgb: np.ndarray) -> np.ndarray:
    """Level I: each cell -> one of TONES x (HUES+1) elementary signs."""
    cells = tiles(rgb, CELL).mean(axis=(2, 3))            # (h,w,3) in 0..1
    lum = luminance(cells)
    tone = np.clip((lum * TONES).astype(int), 0, TONES - 1)
    mx, mn = cells.max(-1), cells.min(-1)
    sat = np.where(mx > 0, (mx - mn) / np.maximum(mx, 1e-9), 0)
    r, g, b = cells[..., 0], cells[..., 1], cells[..., 2]
    d = np.maximum(mx - mn, 1e-9)
    hue = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    chroma = np.where(sat < 0.2, 0, 1 + np.clip((hue * HUES).astype(int), 0, HUES - 1))
    return tone * (HUES + 1) + chroma


def tile_features(rgb: np.ndarray, t: int) -> np.ndarray:
    """Features of a tile at level II–IV: its internal tonal layout (sub-grid
    of luminance) plus its mean colour. Grouping these into normed classes is
    supersign formation."""
    T = tiles(rgb, t)                                       # (h,w,t,t,3)
    h, w = T.shape[:2]
    sub = 2 if t <= 8 else 4
    lum = luminance(T)                                      # (h,w,t,t)
    lay = lum.reshape(h, w, sub, t // sub, sub, t // sub).mean(axis=(3, 5)).reshape(h, w, sub * sub)
    col = T.mean(axis=(2, 3))
    return np.concatenate([lay, col * 0.5], axis=-1)        # (h,w,F)


@dataclass
class Repertoire:
    """The receptor's repertoire of signs. Fitted on a corpus = the cultural
    norm against which originality is measured (Moles: communication requires
    overlapping repertoires of sender and receptor)."""
    models: dict = field(default_factory=dict)

    def fit(self, fields: list[np.ndarray], seed: int = 0):
        for lvl, spec in LEVELS.items():
            if lvl == "I":
                continue
            X = np.concatenate([tile_features(f, spec["tile"]).reshape(-1, (4 if spec["tile"] <= 8 else 16) + 3)
                                for f in fields])
            k = min(spec["k"], max(2, len(np.unique(X.round(3), axis=0))))
            self.models[lvl] = KMeans(n_clusters=k, n_init=3, random_state=seed).fit(X)
        return self

    def encode(self, rgb: np.ndarray) -> dict[str, np.ndarray]:
        out = {"I": infrasigns(rgb)}
        for lvl, spec in LEVELS.items():
            if lvl == "I":
                continue
            F = tile_features(rgb, spec["tile"])
            h, w, d = F.shape
            out[lvl] = self.models[lvl].predict(F.reshape(-1, d)).reshape(h, w)
        return out

    def size(self, lvl: str) -> int:
        return LEVELS["I"]["k"] if lvl == "I" else self.models[lvl].n_clusters


# ---------------------------------------------------------------------------
# 2. ANALYSE — information, redundancy, supersigns, apperception
# ---------------------------------------------------------------------------
def entropy_counts(counts: np.ndarray) -> float:
    """Shannon H in bits with Miller–Madow small-sample correction."""
    counts = counts[counts > 0]
    N = counts.sum()
    if N == 0:
        return 0.0
    p = counts / N
    H = -(p * np.log2(p)).sum()
    return float(H + (len(counts) - 1) / (2 * N * math.log(2)))


def level_stats(grid: np.ndarray, K: int) -> dict:
    flat = grid.ravel()
    N = flat.size
    counts = np.bincount(flat, minlength=K)
    H = entropy_counts(counts)
    Hmax = math.log2(K)
    # digram (Markov order-1) dependency, horizontal + vertical neighbours
    pairs = np.concatenate([
        np.stack([grid[:, :-1].ravel(), grid[:, 1:].ravel()], 1),
        np.stack([grid[:-1, :].ravel(), grid[1:, :].ravel()], 1)])
    joint = np.bincount(pairs[:, 0] * K + pairs[:, 1], minlength=K * K)
    Hx = entropy_counts(np.bincount(pairs[:, 0], minlength=K))
    Hcond = max(0.0, min(H, entropy_counts(joint) - Hx))
    # Zipf rank–frequency exponent
    f = np.sort(counts[counts > 0])[::-1].astype(float)
    zipf = float(-np.polyfit(np.log(np.arange(1, len(f) + 1)), np.log(f), 1)[0]) if len(f) > 3 else float("nan")
    return {
        "N": N, "K": K, "used": int((counts > 0).sum()),
        "H": min(H, Hmax), "Hmax": Hmax,
        "R": max(0.0, 1 - min(H, Hmax) / Hmax),          # r_calc = 1 - H/Hmax
        "Hcond": Hcond,
        "R_markov": max(0.0, 1 - Hcond / Hmax),
        "bits": N * Hcond,                                # net information of the field at this level
        "zipf": zipf,
        "counts": counts,
    }


def apperception(levels: dict, capacity: float) -> dict:
    """Frank's critical-level criterion applied to Moles's supersign hierarchy:
    the image is apprehended at the first level whose net information fits the
    perceptual window (H_k <= C0 <= H_{k-1})."""
    names = list(LEVELS)
    k = next((n for n in names if levels[n]["bits"] <= capacity), None)
    out = {"critical_level": k or "overload"}
    for n in names:
        out[f"load_{n}"] = levels[n]["bits"] / capacity
    out["scan_seconds_I"] = levels["I"]["bits"] / BITS_PER_SECOND
    # continuous position of the capacity crossing on the level ladder (1 = I ... 4 = IV),
    # interpolated in log-bits; >4 means even the coarsest supersigns overload the window
    lb = np.log2(np.array([max(levels[n]["bits"], 1e-6) for n in names]))
    c = math.log2(capacity)
    idx = float("nan")
    if lb[0] <= c:
        idx = 1.0
    else:
        for i in range(len(lb) - 1):
            if lb[i] > c >= lb[i + 1]:
                idx = 1 + i + (lb[i] - c) / (lb[i] - lb[i + 1])
                break
        else:
            idx = len(lb) + (lb[-1] - c) / max(lb[-2] - lb[-1], 1e-6)
    out["apperception_index"] = idx
    if k:
        i = names.index(k)
        out["richness_at_k"] = levels[k]["bits"] / capacity            # <=1 by construction
        out["surplus_below_k"] = (levels[names[i - 1]]["bits"] / capacity) if i > 0 else 0.0
    else:
        out["richness_at_k"] = float("nan")
        out["surplus_below_k"] = levels["IV"]["bits"] / capacity
    return out


# ---------------------------------------------------------------------------
# 3. CRITIQUE — "une table mécanique de valeurs qui jauge le taux de
#    redondance, le nombre de répétitions, le nombre d'éléments de symétrie"
# ---------------------------------------------------------------------------
def pearson(a: np.ndarray, b: np.ndarray) -> float:
    a, b = a.ravel() - a.mean(), b.ravel() - b.mean()
    d = math.sqrt((a * a).sum() * (b * b).sum())
    return 1.0 if d < 1e-12 else float((a * b).sum() / d)


def symmetry_elements(lum_cells: np.ndarray) -> dict:
    tests = {
        "mirror_vertical_axis": np.fliplr(lum_cells),
        "mirror_horizontal_axis": np.flipud(lum_cells),
        "rotation_180": np.rot90(lum_cells, 2),
    }
    if lum_cells.shape[0] == lum_cells.shape[1]:
        tests["rotation_90"] = np.rot90(lum_cells, 1)
        tests["diagonal"] = lum_cells.T
    scores = {k: pearson(lum_cells, v) for k, v in tests.items()}
    return {"scores": scores, "count": sum(s >= SYM_TAU for s in scores.values()), "tested": len(scores)}


def repetitions(rgb: np.ndarray, t: int = 16, eps: float = REP_EPS) -> float:
    """Share of level-III tiles that are repeated elsewhere in the field
    (a near-identical twin within RMS distance eps)."""
    T = tiles(rgb, t)
    h, w = T.shape[:2]
    lum = luminance(T).reshape(h, w, 8, t // 8, 8, t // 8).mean(axis=(3, 5)).reshape(h * w, 64)
    X = np.concatenate([lum, T.mean(axis=(2, 3)).reshape(h * w, 3)], 1)
    sq = (X * X).sum(1)
    D = np.sqrt(np.maximum(sq[:, None] + sq[None, :] - 2 * X @ X.T, 0) / X.shape[1])
    np.fill_diagonal(D, np.inf)
    return float((D.min(1) < eps).mean())


# ---------------------------------------------------------------------------
# 4. MACHINE À VOIR — autocorrelation, supraliminal order, phantom forms
# ---------------------------------------------------------------------------
def autocorrelation(lum: np.ndarray) -> np.ndarray:
    x = lum - lum.mean()
    H, W = x.shape
    F = np.fft.rfft2(x, s=(2 * H, 2 * W))
    ac = np.fft.irfft2(np.abs(F) ** 2, s=(2 * H, 2 * W))
    ac = np.fft.fftshift(ac)[H // 2: H // 2 + H, W // 2: W // 2 + W]
    c = ac[H // 2, W // 2]
    return ac / c if c > 1e-12 else np.ones_like(ac)


def machine_a_voir(lum: np.ndarray) -> dict:
    ac = autocorrelation(lum)
    H, W = ac.shape
    yy, xx = np.indices(ac.shape)
    r = np.hypot(yy - H // 2, xx - W // 2).astype(int)
    prof = ndimage.mean(ac, labels=r, index=np.arange(r.max() + 1))
    below = np.where(prof < 1 / math.e)[0]
    ell = int(below[0]) if len(below) else int(r.max())
    mf = ndimage.maximum_filter(ac, size=9)
    peaks = (ac == mf) & (ac >= PEAK_MIN) & (r > max(ell, 4))
    # spectral slope (Moles insisted on spectral representation of the message)
    x = (lum - lum.mean()) * np.outer(np.hanning(H), np.hanning(W))
    P = np.abs(np.fft.fftshift(np.fft.fft2(x))) ** 2
    pr = ndimage.mean(P, labels=r, index=np.arange(r.max() + 1))
    f = np.arange(2, min(H, W) // 2)
    slope = float(np.polyfit(np.log(f), np.log(pr[f] + 1e-12), 1)[0]) if lum.var() > 1e-6 else float("nan")
    # noise: what the sender presumably did not want to transmit (proxy only)
    resid = lum - ndimage.median_filter(lum, size=3)
    noise = float(resid.var() / max(lum.var(), 1e-12))
    return {"ac": ac, "corr_length_px": ell, "corr_length_frac": ell / max(H, W),
            "phantom_forms": int(peaks.sum() // 2), "spectral_slope": slope, "noise_ratio": noise,
            "peaks": np.argwhere(peaks)}


def phantom_image(ac: np.ndarray, peaks: np.ndarray, scale: int = 2) -> Image.Image:
    v = np.clip(ac, -1, 1)
    g = (np.sign(v) * np.abs(v) ** 0.5 + 1) / 2
    rgb = np.stack([g, g, g], -1)
    for (y, x) in peaks:
        rgb[max(0, y - 2): y + 3, max(0, x - 2): x + 3] = [0.85, 0.15, 0.1]
    im = Image.fromarray((rgb * 255).astype(np.uint8))
    return im.resize((im.width * scale, im.height * scale), Image.NEAREST)


# ---------------------------------------------------------------------------
# 5. SÉMANTIQUE / ESTHÉTIQUE — the Gravesano protocol, transposed to images.
# Moles separated the two kinds of information by degrading recordings:
# band filtering (Terzfilter), reverse playback, infinite peak-clipping.
# Semantic information is translatable: it should survive a change of channel.
# Aesthetic information is untranslatable: it should not.
# ---------------------------------------------------------------------------
def degradations(img: Image.Image, seed: int) -> dict[str, Image.Image]:
    a = np.asarray(img).astype(float) / 255
    lum = luminance(a)
    out = {}
    out["filtre_grave"] = img.filter(ImageFilter.GaussianBlur(4))                 # low-pass
    blur = np.asarray(img.filter(ImageFilter.GaussianBlur(4))).astype(float) / 255
    hp = np.clip(0.5 + (a - blur) * 3, 0, 1)
    out["filtre_aigu"] = Image.fromarray((hp * 255).astype(np.uint8))               # high-pass
    clip = (lum > np.median(lum)).astype(float)
    out["ecretage"] = Image.fromarray((np.stack([clip] * 3, -1) * 255).astype(np.uint8))  # infinite clipping
    T = tiles(a, 32)
    h, w = T.shape[:2]
    rng = np.random.default_rng(seed)
    perm = rng.permutation(h * w)
    S = T.reshape(h * w, 32, 32, 3)[perm].reshape(h, w, 32, 32, 3)
    rev = S.swapaxes(1, 2).reshape(h * 32, w * 32, 3)
    out["lecture_inverse"] = Image.fromarray((rev * 255).astype(np.uint8))         # "reverse playback"
    return out


ICONICITY = {  # Moles, L'image, communication fonctionnelle (1981), pp. 100–102
    11: "a photograph of a scale model or maquette",
    10: "a three-dimensional map or a globe",
    9: "a realistic photograph",
    8: "a line drawing or a high-contrast photograph",
    7: "an anatomical cutaway or cross-section diagram",
    6: "an exploded-view technical drawing",
    5: "a schematic circuit diagram or a schematic metro map",
    4: "a block diagram, organigram or flowchart",
    3: "a chemical structural formula or a sociogram",
    2: "a diagram of forces in a structure or an oscilloscope trace",
    1: "a vector diagram",
    0: "a page of printed text or algebraic equations",
}


class SemanticChannel:
    def __init__(self):
        import open_clip
        import torch
        self.torch = torch
        self.model, _, self.pre = open_clip.create_model_and_transforms("ViT-B-32", pretrained="openai")
        self.model.eval()
        tok = open_clip.get_tokenizer("ViT-B-32")
        with torch.no_grad():
            t = self.model.encode_text(tok(list(ICONICITY.values())))
        self.text = t / t.norm(dim=-1, keepdim=True)
        rng = np.random.default_rng(0)
        self.noise = self.embed(Image.fromarray((rng.random((224, 224, 3)) * 255).astype(np.uint8)))

    def embed(self, img: Image.Image):
        with self.torch.no_grad():
            e = self.model.encode_image(self.pre(img.convert("RGB")).unsqueeze(0))[0]
        return e / e.norm()

    def survival(self, e0, img: Image.Image) -> float:
        s = float(e0 @ self.embed(img))
        s0 = float(e0 @ self.noise)
        return float(np.clip((s - s0) / (1 - s0), 0, 1))  # 1 = meaning intact, 0 = as lost as noise

    def iconicity(self, e0) -> dict:
        logits = 100 * (self.text @ e0)
        p = self.torch.softmax(logits, 0).numpy()
        lv = np.array(list(ICONICITY))
        return {"iconicity_top": int(lv[p.argmax()]), "iconicity_expected": float((p * lv).sum()),
                "iconicity_confidence": float(p.max())}


def jsd(p: np.ndarray, q: np.ndarray) -> float:
    p, q = p + 1e-12, q + 1e-12
    return float(jensenshannon(p / p.sum(), q / q.sum(), base=2) ** 2)


def aesthetic_signature(rep: Repertoire, rgb: np.ndarray) -> list[np.ndarray]:
    codes = rep.encode(rgb)
    return [np.bincount(codes[l].ravel(), minlength=rep.size(l)) for l in ("I", "II")]


# ---------------------------------------------------------------------------
# ART PERMUTATIONNEL — Attitude 3/5: random source + accept/reject against the
# rules extracted from a work, then a second sieve on originality ("nouvelle").
# ---------------------------------------------------------------------------
def permute(rgb: np.ndarray, rep: Repertoire, n: int, seed: int) -> list[np.ndarray]:
    t = LEVELS["II"]["tile"]
    grid = rep.encode(rgb)["II"]
    T = tiles(rgb, t)
    h, w = grid.shape
    K = rep.size("II")
    signs = np.unique(grid)
    trans = np.full((K, K), 0.01)
    np.add.at(trans, (grid[:, :-1].ravel(), grid[:, 1:].ravel()), 1)
    np.add.at(trans, (grid[:-1, :].ravel(), grid[1:, :].ravel()), 1)
    trans /= trans.sum(1, keepdims=True)
    exemplars = {s: np.argwhere(grid == s) for s in signs}
    freq = np.bincount(grid.ravel(), minlength=K)[signs].astype(float)
    rng = np.random.default_rng(seed)
    outs = []
    for _ in range(n):
        g = np.zeros_like(grid)
        for y in range(h):
            for x in range(w):
                if x == 0 and y == 0:
                    g[y, x] = rng.choice(signs, p=freq / freq.sum())
                    continue
                score = np.ones(len(signs))
                if x > 0:
                    score *= trans[g[y, x - 1], signs]
                if y > 0:
                    score *= trans[g[y - 1, x], signs]
                score /= score.max()
                for _try in range(200):                      # source aléatoire + test des règles
                    i = rng.integers(len(signs))
                    if rng.random() < score[i]:
                        break
                else:
                    i = int(score.argmax())
                g[y, x] = signs[i]
        out = np.zeros((h * t, w * t, 3))
        for y in range(h):
            for x in range(w):
                ex = exemplars[g[y, x]]
                yy, xx = ex[rng.integers(len(ex))]
                out[y * t:(y + 1) * t, x * t:(x + 1) * t] = T[yy, xx]
        outs.append(out)
    return outs


# ---------------------------------------------------------------------------
# The machine
# ---------------------------------------------------------------------------
def load_fields(folder: Path) -> list[tuple[str, Image.Image, np.ndarray]]:
    items = []
    for p in sorted(folder.rglob("*")):
        if p.suffix.lower() in IMG_EXT:
            try:
                im = perceptual_field(Image.open(p))
            except Exception as e:  # noqa
                print(f"  skip {p.name}: {e}", file=sys.stderr)
                continue
            items.append((str(p.relative_to(folder)), im, np.asarray(im).astype(float) / 255))
    return items


def analyse(name, img, rgb, rep, capacity, sem, weights):
    codes = rep.encode(rgb)
    lv = {l: level_stats(codes[l], rep.size(l)) for l in LEVELS}
    ap = apperception(lv, capacity)
    lum_cells = luminance(tiles(rgb, CELL).mean(axis=(2, 3)))
    sym = symmetry_elements(lum_cells)
    rep_frac = repetitions(rgb)
    mav = machine_a_voir(luminance(rgb))

    # table de valeurs (all partial values in 0..1)
    W_red = lv["II"]["R_markov"]
    W_rep = rep_frac
    W_sym = sym["count"] / sym["tested"]
    # "un peu trop": value is low at both ends (banal, chaotic) and peaks between
    o = lv["II"]["H"] / lv["II"]["Hmax"]
    W_opt = max(0.0, 1 - ((o - OPT_PEAK) / max(OPT_PEAK, 1 - OPT_PEAK)) ** 2)
    a = weights
    W = (a["red"] * W_red + a["rep"] * W_rep + a["sym"] * W_sym + a["opt"] * W_opt) / max(1e-9, sum(a.values()))
    sym_cont = float(np.mean([max(0, s) for s in sym["scores"].values()]))
    order = (W_red + rep_frac + sym_cont) / 3
    complexity = lv["II"]["H"] / lv["II"]["Hmax"]

    row = {"image": name, "field_w": img.width, "field_h": img.height}
    for l in LEVELS:
        for k in ("used", "H", "R", "Hcond", "R_markov", "bits", "zipf"):
            row[f"{l}_{k}"] = lv[l][k]
    row.update({k: v for k, v in ap.items()})
    row.update({
        "originality_I": lv["I"]["H"] / lv["I"]["Hmax"],
        "banality_I": 1 - lv["I"]["H"] / lv["I"]["Hmax"],
        "restriction_effect_II": lv["II"]["R_markov"] - lv["II"]["R"],     # r_calc vs dependency
        "critic_redundancy": W_red, "critic_repetitions": W_rep, "critic_optimum": W_opt,
        "critic_symmetry_elements": sym["count"], "critic_symmetry_tested": sym["tested"],
        **{f"sym_{k}": v for k, v in sym["scores"].items()},
        "critic_value_W": W,
        "birkhoff_O_over_C": order / complexity if complexity > 1e-3 else float("nan"),
        "moles_O_times_C": order * complexity,
        "gunzenhauser_R_over_H": lv["II"]["R"] / lv["II"]["H"] if lv["II"]["H"] > 1e-3 else float("nan"),
        "corr_length_px": mav["corr_length_px"], "corr_length_frac": mav["corr_length_frac"],
        "phantom_forms": mav["phantom_forms"], "spectral_slope": mav["spectral_slope"],
        "noise_ratio": mav["noise_ratio"],
    })

    if sem is not None:
        seed = int(hashlib.md5(name.encode()).hexdigest()[:8], 16)
        e0 = sem.embed(img)
        sig0 = aesthetic_signature(rep, rgb)
        S, A = {}, {}
        for dname, dimg in degradations(img, seed).items():
            drgb = np.asarray(dimg.resize(img.size)).astype(float) / 255
            S[dname] = sem.survival(e0, dimg)
            sig = aesthetic_signature(rep, drgb)
            A[dname] = 1 - float(np.mean([jsd(p, q) for p, q in zip(sig0, sig)]))
            row[f"sem_{dname}"] = S[dname]
            row[f"aes_{dname}"] = A[dname]
        chan = ("filtre_grave", "filtre_aigu", "ecretage")
        row["T_semantic"] = float(np.mean([S[c] for c in chan]))     # translatability of meaning
        row["T_aesthetic"] = float(np.mean([A[c] for c in chan]))    # translatability of form
        row["semantic_dominance"] = row["T_semantic"] - row["T_aesthetic"]
        row["meaning_depends_on_arrangement"] = 1 - S["lecture_inverse"]
        row.update(sem.iconicity(e0))
    return row, mav


def parse_weights(s: str) -> dict:
    w = {"red": 1.0, "rep": 1.0, "sym": 1.0, "opt": 1.0}
    if s:
        for kv in s.split(","):
            k, v = kv.split("=")
            w[k.strip()] = float(v)
    return w


def threshold_value(spec: str, values: list[float]) -> float:
    if spec.startswith("q"):
        return float(np.quantile(values, float(spec[1:])))
    return float(spec)


def thumb_b64(img: Image.Image, size=180) -> str:
    im = img.copy()
    im.thumbnail((size, size))
    b = io.BytesIO()
    im.save(b, "PNG")
    return base64.b64encode(b.getvalue()).decode()


def write_report(out: Path, rows, thumbs, phantoms, params):
    def f(x, n=2):
        return "—" if x is None or (isinstance(x, float) and math.isnan(x)) else (f"{x:.{n}f}" if isinstance(x, float) else str(x))

    has_sem = "T_semantic" in rows[0]
    try:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import methode
        methode_html, methode_css = methode.section_html(), methode.CSS
    except Exception as e:  # noqa
        methode_html, methode_css = f"<p>(methode.py not found: {e})</p>", ""
    cards = []
    for r in sorted(rows, key=lambda r: -r["critic_value_W"]):
        n = r["image"]
        badge = '<span class="oeuvre">œuvre retenue</span>' if r["oeuvre"] else ""
        sem = ""
        if has_sem:
            sem = f"""<tr><td>sémantique T<sub>s</sub></td><td>{f(r['T_semantic'])}</td></tr>
            <tr><td>esthétique T<sub>a</sub></td><td>{f(r['T_aesthetic'])}</td></tr>
            <tr><td>dominance sém.</td><td>{f(r['semantic_dominance'])}</td></tr>
            <tr><td>iconicité (CLIP)</td><td>{r['iconicity_top']} · E={f(r['iconicity_expected'],1)}</td></tr>"""
        cards.append(f"""<div class="card"><div class="imgs"><img src="data:image/png;base64,{thumbs[n]}">
        <img src="data:image/png;base64,{phantoms[n]}" title="forme fantôme"></div>
        <div class="name">{n} {badge}</div>{('<div class="src"><a href="' + r['source_url'] + '">source ↗</a></div>') if r.get('source_url') else ''}<table>
        <tr><td>valeur W</td><td><b>{f(r['critic_value_W'])}</b></td></tr>
        <tr><td>niveau critique</td><td>{r['critical_level']} · {f(r['apperception_index'])}</td></tr>
        <tr><td>charge niveau I</td><td>{f(r['load_I'],1)}×C₀</td></tr>
        <tr><td>originalité I</td><td>{f(r['originality_I'])}</td></tr>
        <tr><td>redondance II (Markov)</td><td>{f(r['II_R_markov'])}</td></tr>
        <tr><td>répétitions III</td><td>{f(r['critic_repetitions'])}</td></tr>
        <tr><td>optimum (un peu trop)</td><td>{f(r['critic_optimum'])}</td></tr>
        <tr><td>éléments de symétrie</td><td>{r['critic_symmetry_elements']}/{r['critic_symmetry_tested']}</td></tr>
        <tr><td>formes fantômes</td><td>{r['phantom_forms']}</td></tr>
        <tr><td>pente spectrale</td><td>{f(r['spectral_slope'])}</td></tr>{sem}</table></div>""")
    scatter = ""
    if has_sem:
        pts = []
        for r in rows:
            x = 40 + 520 * max(0, min(1, r["T_aesthetic"]))
            y = 340 - 300 * max(0, min(1, r["T_semantic"]))
            pts.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="4" class="pt"><title>{r["image"]}</title></circle>'
                       f'<text x="{x+6:.1f}" y="{y+3:.1f}" class="lbl">{Path(r["image"]).stem}</text>')
        scatter = f"""<h2>Traductibilité : sémantique contre esthétique</h2>
        <p class="note">Moles: semantic information is translatable from one channel to another; aesthetic information is not.
        Each point is an image put through band-filtering and infinite clipping. Up = its meaning (CLIP) survives the change of channel;
        right = its formal signature (sign distributions) survives. The diagonal is equal survival.</p>
        <svg viewBox="0 0 600 380" class="sc"><line x1="40" y1="340" x2="560" y2="40" class="diag"/>
        <line x1="40" y1="340" x2="560" y2="340" class="ax"/><line x1="40" y1="340" x2="40" y2="40" class="ax"/>
        <text x="300" y="372" class="axl">T esthétique →</text><text x="12" y="190" class="axl" transform="rotate(-90 12 190)">T sémantique →</text>
        {''.join(pts)}</svg>"""
    html = f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>La machine de Moles — rapport</title>
<style>
body{{font-family:Georgia,serif;background:#f4f1ea;color:#1b1b1b;margin:2rem auto;max-width:1200px;padding:0 1rem}}
h1{{font-weight:normal;letter-spacing:.02em}} h2{{font-weight:normal;margin-top:2.5rem}}
.note{{font-size:.9rem;color:#555;max-width:60rem}}
.grid{{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:1rem}}
.card{{background:#fff;border:1px solid #d8d2c4;padding:.6rem;font-family:ui-monospace,Menlo,monospace;font-size:.72rem}}
.imgs{{display:flex;gap:4px}} .imgs img{{width:50%;height:130px;object-fit:contain;background:#eee}}
.name{{margin:.4rem 0;font-weight:bold;word-break:break-all}} table{{width:100%;border-collapse:collapse}}
td{{padding:1px 0;border-bottom:1px dotted #ddd}} td:last-child{{text-align:right}}
.src a{{color:#b8321f;font-size:.7rem}} .oeuvre{{background:#b8321f;color:#fff;padding:0 4px;font-weight:normal}}
.sc{{width:100%;max-width:760px;background:#fff;border:1px solid #d8d2c4}} .pt{{fill:#b8321f;opacity:.8}}
.lbl{{font:8px ui-monospace,monospace;fill:#444}} .ax{{stroke:#999}} .diag{{stroke:#ccc;stroke-dasharray:4 4}} .axl{{font:11px Georgia;fill:#555}}
pre{{background:#fff;border:1px solid #d8d2c4;padding:.6rem;font-size:.75rem;overflow:auto}}
{methode_css}
</style></head><body>
<h1>La machine de Moles — rapport du critique mécanique</h1>
<p class="note">{len(rows)} images · apperception window C₀ = {params['capacity']:.0f} bits ·
threshold for retention W ≥ {params['threshold']:.3f} · weights {params['weights']}.
Right-hand image on each card: the autocorrelation ("forme fantôme"); red marks are supraliminal peaks.</p>
<p class="note"><a href="#oeuvres">Les œuvres</a> · <a href="#methode">Équations et sources</a></p>
{scatter}
<h2 id="oeuvres">Les œuvres, rangées par valeur</h2><div class="grid">{''.join(cards)}</div>
<h2 id="methode">Équations et sources</h2>
<p class="note">Every computation above, with its equation, source and page. Black tags mark Moles's concepts and numbers; grey tags mark my interpretations. Images are crops of the printed passages.</p>
{methode_html}
<h2>Paramètres</h2><pre>{json.dumps(params, indent=1, ensure_ascii=False)}</pre>
</body></html>"""
    (out / "report.html").write_text(html, encoding="utf-8")


def main():
    ap = argparse.ArgumentParser(description="La machine de Moles — mechanical critic for images")
    ap.add_argument("images", type=Path, nargs="?", default=None,
                    help="folder of images (or use --web)")
    ap.add_argument("--web", nargs="+", default=None, metavar="ADDRESS",
                    help="web pages or image links to collect and analyse instead of a folder")
    ap.add_argument("--max-web", type=int, default=60, help="maximum images to collect from the web")
    ap.add_argument("--out", type=Path, default=Path("moles_run"))
    ap.add_argument("--repertoire-from", type=Path, default=None,
                    help="corpus whose signs form the receptor's repertoire (default: the input folder)")
    ap.add_argument("--capacity-bits", type=float, default=CAPACITY_BITS,
                    help="apperception window C0 in bits (Moles: 80–100 bits in 8–10 s; Frank: 160)")
    ap.add_argument("--weights", default="", help="table de valeurs weights, e.g. red=1,rep=1,sym=1,opt=1 (opt=0 gives Moles's literal Birkhoff table)")
    ap.add_argument("--threshold", default="q0.75",
                    help="'taux de valeur' for retention: number, or qX for a corpus quantile")
    ap.add_argument("--no-semantic", action="store_true", help="skip the CLIP semantic channel")
    ap.add_argument("--permute", type=int, default=0, help="permutations to synthesise per retained work")
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()

    out = args.out
    for sub in ("phantoms", "memoire", "permutations"):
        (out / sub).mkdir(parents=True, exist_ok=True)

    if args.web:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        import webfetch
        print("0 · collecte: downloading images from the web")
        args.images = out / "web_images"
        if not webfetch.collect(args.web, args.images, args.max_web):
            sys.exit("no usable images found at those addresses")
    if args.images is None:
        sys.exit("give a folder of images or --web ADDRESS")

    print("1 · traducteur: reading images into the perceptual field")
    items = load_fields(args.images)
    if not items:
        sys.exit("no images found")
    corpus = load_fields(args.repertoire_from) if args.repertoire_from else items
    print(f"  {len(items)} images; repertoire fitted on {len(corpus)} images")
    rep = Repertoire().fit([c[2] for c in corpus], seed=args.seed)

    sem = None
    if not args.no_semantic:
        try:
            print("  loading semantic channel (CLIP ViT-B/32)")
            sem = SemanticChannel()
        except Exception as e:  # noqa
            print(f"  semantic channel unavailable ({e}); continuing without it")

    weights = parse_weights(args.weights)
    rows, thumbs, phantoms = [], {}, {}
    print("2–5 · analyse, critique, machine à voir, sémantique")
    for name, img, rgb in items:
        row, mav = analyse(name, img, rgb, rep, args.capacity_bits, sem, weights)
        ph = phantom_image(mav["ac"], mav["peaks"])
        stem = Path(name).with_suffix("").as_posix().replace("/", "__")
        ph.save(out / "phantoms" / f"{stem}_fantome.png")
        thumbs[name], phantoms[name] = thumb_b64(img), thumb_b64(ph)
        rows.append(row)
        print(f"  {name}: W={row['critic_value_W']:.3f}  level={row['critical_level']}"
              + (f"  Ts={row['T_semantic']:.2f} Ta={row['T_aesthetic']:.2f}" if sem else ""))

    tsv = args.images / "_sources.tsv"
    if tsv.exists():
        src = dict(l.split("\t")[:2] for l in tsv.read_text(encoding="utf-8").splitlines() if "\t" in l)
        for r in rows:
            r["source_url"] = src.get(Path(r["image"]).name, "")

    thr = threshold_value(args.threshold, [r["critic_value_W"] for r in rows])
    for r in rows:
        r["oeuvre"] = r["critic_value_W"] >= thr
        if r["oeuvre"]:
            shutil.copy2(args.images / r["image"], out / "memoire" / Path(r["image"]).name)

    if args.permute:
        print("+ · art permutationnel")
        prow = []
        for (name, img, rgb), r in zip(items, rows):
            if not r["oeuvre"]:
                continue
            src_III = np.bincount(rep.encode(rgb)["III"].ravel(), minlength=rep.size("III"))
            seed = args.seed + int(hashlib.md5(name.encode()).hexdigest()[:6], 16)
            for j, p in enumerate(permute(rgb, rep, args.permute, seed)):
                pim = Image.fromarray((p * 255).astype(np.uint8))
                prgb = np.asarray(pim).astype(float) / 255
                pr, _ = analyse(name, pim, prgb, rep, args.capacity_bits, None, weights)
                gen_III = np.bincount(rep.encode(prgb)["III"].ravel(), minlength=rep.size("III"))
                nouveaute = jsd(src_III, gen_III)
                keep = pr["critic_value_W"] >= thr and nouveaute >= NOUV_MIN   # second sieve: "nouvelle"
                fn = f"{Path(name).stem}_perm{j+1}.png"
                pim.save(out / "permutations" / fn)
                prow.append({"source": name, "file": fn, "W": pr["critic_value_W"],
                             "nouveaute_vs_source": nouveaute, "retenue": keep})
        with open(out / "permutations.csv", "w", newline="") as fh:
            if prow:
                w = csv.DictWriter(fh, fieldnames=list(prow[0]))
                w.writeheader()
                w.writerows(prow)

    keys = list(rows[0].keys())
    for r in rows:
        for k in r:
            if k not in keys:
                keys.append(k)
    with open(out / "results.csv", "w", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=keys)
        w.writeheader()
        w.writerows(rows)
    params = {"field_long_side": FIELD, "cell": CELL, "tones": TONES, "hue_sectors": HUES,
              "levels": LEVELS, "capacity": args.capacity_bits, "weights": weights,
              "threshold_spec": args.threshold, "threshold": thr, "symmetry_tau": SYM_TAU,
              "phantom_peak_min": PEAK_MIN, "optimum_peak": OPT_PEAK, "repetition_eps": REP_EPS, "novelty_min": NOUV_MIN, "repertoire_from": str(args.repertoire_from or args.images),
              "semantic_channel": "CLIP ViT-B/32 (OpenAI weights via open_clip)" if sem else None}
    (out / "params.json").write_text(json.dumps(params, indent=1, ensure_ascii=False))
    write_report(out, rows, thumbs, phantoms, params)
    print(f"done → {out}/results.csv, report.html, phantoms/, memoire/"
          + (", permutations/" if args.permute else ""))


if __name__ == "__main__":
    main()
