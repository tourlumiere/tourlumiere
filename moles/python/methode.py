"""Équations et sources — every computation of mechanical_critic.py, its
equation, its source with page numbers, and (where available) a crop of the
printed passage. Used by the report and to write methode.html.

Add your own scans: put an image in sources/ whose file name starts with an
entry's id (e.g. sources/H_itep_p24.jpg) and it appears under that entry."""
from __future__ import annotations

import base64
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / "sources"

AO = "Moles, “Art et ordinateur”, Communication et langages 7 (1970): 24–33"
SS = "Moles, “La mentalidad coordinadora y la aplicación de la teoría de los supersignos en estética”, Boletín del Centro de Cálculo de la Universidad de Madrid (BCCU), pp. 29–41"
NK = "Nake, “Information Aesthetics: An heroic experiment”, Journal of Mathematics and the Arts 6, nos. 2–3 (2012): 65–75"
IT = "Moles, Information Theory and Esthetic Perception (Univ. of Illinois Press, 1966) [ITEP]"
BL = "Bell, “Cybernetics, listening, and sound-studio phenomenotechnique in Abraham Moles’s Théorie de l’information et perception esthétique (1958)” (Durham Research Online, AAM pagination)"
IM = "Moles, L’image, communication fonctionnelle (Casterman, 1981), pp. 100–102, as tabulated by R. Colle"
VL = "Visible Language, ‘Notes’ (journals.uc.edu, vl/article/5224), p. 33, reporting Helmar Frank (1959)"
SH = "Shannon, “A Mathematical Theory of Communication”, Bell System Technical Journal 27 (1948), §6, Theorem 2"

M, I = "MOLES", "INTERP"

# Each entry: id, stage, title, math (MathML inner), caption, sources [(citation, page, status)],
# quote (short, original language) or None, crops [filenames in sources/]
ENTRIES = [
    dict(id="seuil", stage="1 · Traducteur", title="Perceptual field and threshold",
         math="<mi>field</mi><mo>=</mo><mn>256</mn><mtext> px (long side)</mtext><mo>,</mo><mspace width='1em'/><mi>cell</mi><mo>=</mo><mn>4</mn><mtext> px</mtext>",
         caption="The image is resampled to a fixed perceptual field. Detail smaller than one cell is averaged away: elements below the acuity threshold do not count. The field and cell sizes are my choices; the threshold principle is Moles’s.",
         sources=[(SS, "p. 34 (only elements above perceptual thresholds count); p. 37 (level I just above the threshold)", M), ("Sizes", "—", I)],
         quote="“los únicos elementos que se tienen en cuenta deben sobrepasar los umbrales perceptivos” (SS p. 34)",
         crops=[]),
    dict(id="infrasign", stage="1 · Traducteur", title="Level I: infrasigns (8 tones × 7 colour classes)",
         math="<msub><mi>s</mi><mi>I</mi></msub><mo>=</mo><mn>7</mn><mo>·</mo><mo>⌊</mo><mn>8</mn><mi>L</mi><mo>⌋</mo><mo>+</mo><mi>c</mi><mo>,</mo><mspace width='1em'/><mi>c</mi><mo>∈</mo><mo>{</mo><mn>0</mn><mo>,</mo><mo>…</mo><mo>,</mo><mn>6</mn><mo>}</mo>",
         caption="Each 4 px cell becomes one of 56 elementary signs: its luminance L quantised into 8 equal tone steps, and its colour into achromatic or one of six hue sectors.",
         sources=[(SS, "p. 37 (“7 u 8 tonos de diferenciaciones iguales”)", M), ("Hue sectors", "—", I)],
         quote="“un parámetro de color (7) 8 tonos de diferenciaciones iguales” (SS p. 37)",
         crops=["tonos_SS37.png"]),
    dict(id="supersign", stage="1 · Traducteur", title="Levels II–IV: supersigns",
         math="<msub><mi>s</mi><mi>ℓ</mi></msub><mo>=</mo><munder><mo>argmin</mo><mi>k</mi></munder><mo>‖</mo><mi>φ</mi><mo>(</mo><mtext>tile</mtext><mo>)</mo><mo>−</mo><msub><mi>μ</mi><mi>k</mi></msub><mo>‖</mo><mo>,</mo><mspace width='1em'/><mi>ℓ</mi><mo>∈</mo><mo>{</mo><mi>II</mi><mo>,</mo><mi>III</mi><mo>,</mo><mi>IV</mi><mo>}</mo>",
         caption="Tiles of 8, 16 and 32 px are described by their internal tonal layout φ and grouped into normed classes μₖ (k-means, fitted on the repertoire corpus). A supersign is a normed set of signs taken in as a whole. Moles observes that distinguishable levels rarely exceed 4 or 5 and are often 2 or 3.",
         sources=[(SS, "p. 29 ff. (definition); p. 34 (number of levels)", M), ("k-means, tile sizes, k", "—", I)],
         quote="“sobrepasan raramente 4 ó 5, y se reducen a menudo a 2 ó 3” (SS p. 34)",
         crops=["levels_SS34.png"]),
    dict(id="H", stage="2 · Analyse", title="Information (originality) of a level",
         math="<mi>H</mi><mo>=</mo><mo>−</mo><munderover><mo>∑</mo><mrow><mi>i</mi><mo>=</mo><mn>1</mn></mrow><mi>K</mi></munderover><msub><mi>p</mi><mi>i</mi></msub><msub><mi>log</mi><mn>2</mn></msub><msub><mi>p</mi><mi>i</mi></msub><mspace width='0.5em'/><mo>+</mo><mfrac><mrow><mi>m</mi><mo>−</mo><mn>1</mn></mrow><mrow><mn>2</mn><mi>N</mi><mo>ln</mo><mn>2</mn></mrow></mfrac>",
         caption="Average information per sign in bits, where pᵢ is the frequency of sign i in the repertoire of K signs. The second term (Miller–Madow) corrects the underestimate on small samples: m signs observed among N.",
         sources=[(SH, "BSTJ 27", M), (IT, "ch. 1; numerical definition of originality, p. 133", M), ("Miller, “Note on the bias of information estimates” (1955)", "—", I)],
         quote="“capturing them in a numerical definition of esthetic originality” (ITEP p. 133)",
         crops=[]),
    dict(id="R", stage="2 · Analyse", title="Redundancy",
         math="<msub><mi>r</mi><mtext>calc</mtext></msub><mo>=</mo><mn>1</mn><mo>−</mo><mfrac><mi>H</mi><msub><mi>H</mi><mn>0</mn></msub></mfrac><mo>,</mo><mspace width='1em'/><msub><mi>H</mi><mn>0</mn></msub><mo>=</mo><msub><mi>log</mi><mn>2</mn></msub><mi>K</mi>",
         caption="Theoretical redundancy: how far a level falls short of its maximal information H₀ (all signs equally likely). Moles writes H₀ for the maximum.",
         sources=[(SS, "p. 34", M), (NK, "p. 67 (Gunzenhäuser’s use of the same ratio)", M)],
         quote=None, crops=["rcalc_SS34.png"]),
    dict(id="Rmarkov", stage="2 · Analyse", title="Markov (digram) redundancy",
         math="<msub><mi>H</mi><mtext>cond</mtext></msub><mo>=</mo><mi>H</mi><mo>(</mo><mi>X</mi><mo>,</mo><mi>Y</mi><mo>)</mo><mo>−</mo><mi>H</mi><mo>(</mo><mi>X</mi><mo>)</mo><mo>,</mo><mspace width='1em'/><msub><mi>R</mi><mtext>markov</mtext></msub><mo>=</mo><mn>1</mn><mo>−</mo><mfrac><msub><mi>H</mi><mtext>cond</mtext></msub><msub><mi>H</mi><mn>0</mn></msub></mfrac>",
         caption="Information of a sign once its left or upper neighbour X is known. This is the “near order” of transition matrices of order 2. The image is read in both directions.",
         sources=[(AO, "p. 27 (processus markovien, matrices de transition à 2, 3 ou n dimensions)", M), ("Horizontal + vertical pairs", "—", I)],
         quote="“processus markovien ; il est régi par des matrices de transition” (AO p. 27)",
         crops=["markov_AO27.png"]),
    dict(id="restriction", stage="2 · Analyse", title="Effect of the laws of restriction",
         math="<mi>Δ</mi><mi>r</mi><mo>=</mo><msub><mi>R</mi><mtext>markov</mtext></msub><mo>−</mo><msub><mi>r</mi><mtext>calc</mtext></msub>",
         caption="Moles attributes the gap between calculated and observed redundancy to the laws of restriction, meaning organisation into higher supersigns. With no observer to report r_obs, the machine uses the redundancy added by neighbour rules as its stand-in.",
         sources=[(SS, "p. 35 (r calculado − r observado)", M), ("r_obs replaced by R_markov", "—", I)],
         quote=None, crops=["restriction_SS35.png"]),
    dict(id="bits", stage="2 · Analyse", title="Net information of the field at a level",
         math="<msub><mi>B</mi><mi>ℓ</mi></msub><mo>=</mo><msub><mi>N</mi><mi>ℓ</mi></msub><mo>·</mo><msub><mi>H</mi><mrow><mtext>cond</mtext><mo>,</mo><mi>ℓ</mi></mrow></msub>",
         caption="The number of signs at level ℓ times their conditional information. This is “net information, not the number of elements”.",
         sources=[(SS, "p. 31", M)],
         quote="“la cantidad de información neta (no la cantidad de elementos)” (SS p. 31)",
         crops=[]),
    dict(id="capacity", stage="2 · Analyse", title="Apperception window",
         math="<msub><mi>C</mi><mn>0</mn></msub><mo>≈</mo><mn>80</mn><mtext>–</mtext><mn>100</mn><mtext> bits in 8–10 s</mtext><mspace width='1.5em'/><mtext>(Frank: </mtext><mn>16</mn><mtext> bits/s × </mtext><mn>10</mn><mtext> s = </mtext><mn>160</mn><mtext> bits)</mtext>",
         caption="How much net information the receptor can integrate without forgetting. The default is Moles’s upper bound of 100 bits. Frank’s figure of 160 bits, often repeated as Moles’s, is available as an option.",
         sources=[(SS, "p. 31", M), (VL, "p. 33", I)],
         quote="“debe ser inferior a 80 ó 100 bits” (SS p. 31)",
         crops=["capacity_SS31.png"]),
    dict(id="critical", stage="2 · Analyse", title="Critical level of apprehension",
         math="<msub><mi>H</mi><mi>k</mi></msub><mo>≤</mo><msup><mi>C</mi><mrow><mo>(</mo><mn>0</mn><mo>)</mo></mrow></msup><mo>≤</mo><msub><mi>H</mi><mrow><mi>k</mi><mo>−</mo><mn>1</mn></mrow></msub>",
         caption="The image is apprehended at the first level k whose net information fits the window. The continuous apperception index interpolates this crossing between levels in log-bits (1 = level I … 4 = level IV; above 4 is overload). The index is my addition.",
         sources=[(NK, "p. 68 (Frank 1959, Moles’s student)", M), ("Continuous index", "—", I)],
         quote=None, crops=["frank_N68.png"]),
    dict(id="dipole", stage="2 · Analyse", title="Banal ↔ original",
         math="<mi>o</mi><mo>=</mo><mfrac><msub><mi>H</mi><mi>I</mi></msub><msub><mi>H</mi><mrow><mn>0</mn><mo>,</mo><mi>I</mi></mrow></msub></mfrac><mo>,</mo><mspace width='1em'/><mi>b</mi><mo>=</mo><mn>1</mn><mo>−</mo><mi>o</mi>",
         caption="Position on Moles’s dipoles foreseeable ↔ unforeseeable, intelligible ↔ informative, banal ↔ original.",
         sources=[(IT, "p. 63", M)],
         quote="“banal ↔ original” (ITEP p. 63)",
         crops=[]),
    dict(id="critic", stage="3 · Critique", title="The mechanical critic’s table of values",
         math="<msub><mi>W</mi><mtext>red</mtext></msub><mo>=</mo><msub><mi>R</mi><mtext>markov,II</mtext></msub><mo>,</mo><mspace width='0.8em'/><msub><mi>W</mi><mtext>rep</mtext></msub><mo>=</mo><mfrac><mn>1</mn><mi>N</mi></mfrac><munder><mo>∑</mo><mi>i</mi></munder><mn>𝟙</mn><mo>[</mo><munder><mo>min</mo><mrow><mi>j</mi><mo>≠</mo><mi>i</mi></mrow></munder><mi>d</mi><mo>(</mo><msub><mi>t</mi><mi>i</mi></msub><mo>,</mo><msub><mi>t</mi><mi>j</mi></msub><mo>)</mo><mo>&lt;</mo><mi>ε</mi><mo>]</mo><mo>,</mo><mspace width='0.8em'/><msub><mi>W</mi><mtext>sym</mtext></msub><mo>=</mo><mfrac><mrow><mo>#</mo><mo>{</mo><mi>g</mi><mo>:</mo><mi>ρ</mi><mo>(</mo><mi>x</mi><mo>,</mo><mi>g</mi><mi>x</mi><mo>)</mo><mo>≥</mo><mi>τ</mi><mo>}</mo></mrow><mrow><mo>|</mo><mi>G</mi><mo>|</mo></mrow></mfrac>",
         caption="The three partial values Moles names, after Birkhoff: redundancy rate, number of repetitions (16 px tiles with a near twin, ε = 0.04 RMS), and number of symmetry elements (mirrors, 180° and 90° rotations and the diagonal, counted if their correlation ρ ≥ 0.75).",
         sources=[(AO, "p. 29", M), ("ε, τ, set G of symmetries", "—", I)],
         quote="“le taux de redondance, le nombre de répétitions, le nombre d’éléments de symétrie” (AO p. 29)",
         crops=["critic_table_AO29.png"]),
    dict(id="optimum", stage="3 · Critique", title="“Un peu trop”: the optimum between banal and chaotic",
         math="<msub><mi>W</mi><mtext>opt</mtext></msub><mo>=</mo><mn>1</mn><mo>−</mo><msup><mrow><mo>(</mo><mfrac><mrow><mi>o</mi><mo>−</mo><msup><mi>o</mi><mo>*</mo></msup></mrow><mrow><mo>max</mo><mo>(</mo><msup><mi>o</mi><mo>*</mo></msup><mo>,</mo><mn>1</mn><mo>−</mo><msup><mi>o</mi><mo>*</mo></msup><mo>)</mo></mrow></mfrac><mo>)</mo></mrow><mn>2</mn></msup><mo>,</mo><mspace width='1em'/><msup><mi>o</mi><mo>*</mo></msup><mo>=</mo><mn>0.5</mn>",
         caption="Value is low for the banal and for the chaotic and peaks between them. The work gives the receptor “a little too much”. Moles posits the optimum without a number, so the shape and the peak o* are my choices.",
         sources=[(SS, "p. 30 (“un óptimo de complejidad”, after Berlyne)", M), (IT, "p. 164 (“a little too much”, page reference to be checked)", M), (NK, "p. 68 (value low at both extremes)", M), ("Parabola, o*", "—", I)],
         quote="“es definible un óptimo de complejidad” (SS p. 30)",
         crops=["optimum_SS30.png"]),
    dict(id="W", stage="3 · Critique", title="Global value and the threshold",
         math="<mi>W</mi><mo>=</mo><mfrac><mrow><munderover><mo>∑</mo><mi>i</mi><mi>n</mi></munderover><msub><mi>α</mi><mi>i</mi></msub><msub><mi>W</mi><mi>i</mi></msub></mrow><mrow><munder><mo>∑</mo><mi>i</mi></munder><msub><mi>α</mi><mi>i</mi></msub></mrow></mfrac><mo>,</mo><mspace width='1em'/><mtext>œuvre</mtext><mo>⇔</mo><mi>W</mi><mo>≥</mo><mi>θ</mi>",
         caption="The aesthetician’s weights αᵢ combine the partial values. Works above the “taux de valeur” θ are kept in memory. In the supersign article Moles’s sum runs over perceptual levels; the machine applies the same form across the critic’s criteria. θ defaults to the top quarter of a run.",
         sources=[(SS, "p. 35 (W = f(r); W = Σ αᵢWᵢ → max)", M), (AO, "p. 29 (“un certain taux de valeur”)", M), ("Weights, θ", "—", I)],
         quote="“les spectacles qui dépassent un certain taux de valeur” (AO p. 29)",
         crops=["weighted_sum_SS35.png", "valorizacion_SS35.png", "taux_de_valeur_AO29.png"]),
    dict(id="measures", stage="3 · Critique", title="Measures of measure: Birkhoff, Moles, Gunzenhäuser",
         math="<mi>M</mi><mo>=</mo><mfrac><mi>O</mi><mi>C</mi></mfrac><mspace width='1em'/><mtext>(Birkhoff)</mtext><mspace width='1.5em'/><mi>M</mi><mo>=</mo><mi>O</mi><mo>·</mo><mi>C</mi><mspace width='1em'/><mtext>(Moles)</mtext><mspace width='1.5em'/><mi>m</mi><mo>=</mo><mfrac><mi>R</mi><mi>H</mi></mfrac><mo>=</mo><mfrac><mn>1</mn><mi>H</mi></mfrac><mo>−</mo><mfrac><mn>1</mn><mrow><mi>lg</mi><mi>r</mi></mrow></mfrac><mspace width='1em'/><mtext>(Gunzenhäuser)</mtext>",
         caption="Reported side by side because they disagree. O = mean of redundancy, repetition and continuous symmetry; C = H/H₀ at level II. The product form reaches us through Nake, who prints “M = O ∗ C, as suggested by Moles”. It has not yet been checked in ITEP, so it should not be quoted as Moles’s own.",
         sources=[(NK, "p. 67 (Birkhoff; Gunzenhäuser)", M), (NK, "p. 68 (Moles, O ∗ C)", M)],
         quote=None, crops=["birkhoff_N67.png", "moles_OC_N68.png", "gunzenhauser_N67.png"]),
    dict(id="measure_value", stage="3 · Critique", title="Measure is not value",
         math="<mtext>measure (objective)</mtext><mo>≠</mo><mtext>value (judgement)</mtext>",
         caption="Moles separated measure from value. This is why every value in the machine sits in the aesthetician’s weights and threshold, while the measures stay fixed.",
         sources=[(NK, "p. 68", M)], quote=None, crops=["measure_value_N68.png"]),
    dict(id="autocorr", stage="4 · Machine à voir", title="Autocorrelation and phantom forms",
         math="<mi>A</mi><mo>(</mo><mi>Δ</mi><mo>)</mo><mo>=</mo><mfrac><mrow><munder><mo>∑</mo><mi>p</mi></munder><mi>x</mi><mo>(</mo><mi>p</mi><mo>)</mo><mspace width='0.2em'/><mi>x</mi><mo>(</mo><mi>p</mi><mo>+</mo><mi>Δ</mi><mo>)</mo></mrow><mrow><munder><mo>∑</mo><mi>p</mi></munder><mi>x</mi><msup><mrow><mo>(</mo><mi>p</mi><mo>)</mo></mrow><mn>2</mn></msup></mrow></mfrac><mo>,</mo><mspace width='1em'/><mi>x</mi><mo>=</mo><mi>L</mi><mo>−</mo><mover><mi>L</mi><mo>‾</mo></mover>",
         caption="The average influence of an element on another at displacement Δ (computed by FFT). Off-centre peaks with A ≥ 0.30 beyond the correlation length are the supraliminal “formes fantômes”, marked red in the phantom images.",
         sources=[(AO, "p. 26 (distance d’autocorrélation)", M), (AO, "p. 30 (machine à voir; formes fantômes)", M), ("Peak height, Wiener–Khinchin method", "—", I)],
         quote="“une mesure statistique de l’influence moyenne” (AO p. 26)",
         crops=["autocorrelation_AO26.png", "fantomes_AO30.png"]),
    dict(id="corrlength", stage="4 · Machine à voir", title="Autocorrelation distance",
         math="<mi>ℓ</mi><mo>=</mo><mo>min</mo><mo>{</mo><mi>r</mi><mo>:</mo><mover><mi>A</mi><mo>‾</mo></mover><mo>(</mo><mi>r</mi><mo>)</mo><mo>&lt;</mo><msup><mi>e</mi><mrow><mo>−</mo><mn>1</mn></mrow></msup><mo>}</mo>",
         caption="The radius at which the radially averaged autocorrelation falls below 1/e. This separates near order from far order.",
         sources=[(AO, "p. 26 (ordre proche / ordre lointain)", M), ("1/e criterion", "—", I)],
         quote=None, crops=[]),
    dict(id="spectrum", stage="4 · Machine à voir", title="Spectral slope",
         math="<mi>P</mi><mo>(</mo><mi>f</mi><mo>)</mo><mo>∝</mo><msup><mi>f</mi><mi>β</mi></msup>",
         caption="The slope β of the radial power spectrum. Moles argued for a spectral (sonogram) representation of messages; this is its image analogue.",
         sources=[(BL, "p. 8 n. 20 (sonogram over notation)", M), ("Image analogue", "—", I)],
         quote=None, crops=[]),
    dict(id="noise", stage="4 · Machine à voir", title="Noise ratio (proxy)",
         math="<mi>ν</mi><mo>=</mo><mfrac><mrow><mtext>Var</mtext><mo>(</mo><mi>L</mi><mo>−</mo><msub><mtext>med</mtext><mrow><mn>3</mn><mo>×</mo><mn>3</mn></mrow></msub><mo>(</mo><mi>L</mi><mo>)</mo><mo>)</mo></mrow><mrow><mtext>Var</mtext><mo>(</mo><mi>L</mi><mo>)</mo></mrow></mfrac>",
         caption="Fine-grained variance a median filter removes. This is only a proxy: for Moles noise is defined by the sender’s intention, which cannot be computed.",
         sources=[(IT, "p. 79", M), ("Median-filter proxy", "—", I)],
         quote="“a noise is a signal the sender does not want to transmit” (ITEP p. 79)",
         crops=[]),
    dict(id="gravesano", stage="5 · Sémantique / esthétique", title="Translatability under a change of channel",
         math="<msub><mi>s</mi><mi>d</mi></msub><mo>=</mo><mfrac><mrow><mo>cos</mo><mo>(</mo><mi>e</mi><mo>,</mo><msub><mi>e</mi><mi>d</mi></msub><mo>)</mo><mo>−</mo><mo>cos</mo><mo>(</mo><mi>e</mi><mo>,</mo><msub><mi>e</mi><mtext>noise</mtext></msub><mo>)</mo></mrow><mrow><mn>1</mn><mo>−</mo><mo>cos</mo><mo>(</mo><mi>e</mi><mo>,</mo><msub><mi>e</mi><mtext>noise</mtext></msub><mo>)</mo></mrow></mfrac><mo>,</mo><mspace width='0.8em'/><msub><mi>a</mi><mi>d</mi></msub><mo>=</mo><mn>1</mn><mo>−</mo><mfrac><mn>1</mn><mn>2</mn></mfrac><munder><mo>∑</mo><mrow><mi>ℓ</mi><mo>∈</mo><mo>{</mo><mi>I</mi><mo>,</mo><mi>II</mi><mo>}</mo></mrow></munder><mtext>JSD</mtext><mo>(</mo><msub><mi>p</mi><mi>ℓ</mi></msub><mo>,</mo><msubsup><mi>p</mi><mi>ℓ</mi><mi>d</mi></msubsup><mo>)</mo>",
         caption="Each image is degraded as Moles degraded his recordings at Gravesano: band filtering (low- and high-pass), infinite clipping, and reverse playback (tiles shuffled). s_d is how much meaning survives degradation d (CLIP embeddings e; 0 = as lost as noise, 1 = intact). a_d is how much formal signature survives (sign distributions).",
         sources=[(BL, "pp. 30–34 (Terzfilter, reverse playback, infinite clipping)", M), (IT, "p. 129 (semantic vs. aesthetic information)", M), ("CLIP, JSD (Lin 1991), image analogues", "—", I)],
         quote="aesthetic information is “untranslatable” (ITEP p. 129; Bell p. 19)",
         crops=[]),
    dict(id="dominance", stage="5 · Sémantique / esthétique", title="Semantic dominance",
         math="<msub><mi>T</mi><mi>s</mi></msub><mo>=</mo><mfrac><mn>1</mn><mn>3</mn></mfrac><munder><mo>∑</mo><mi>d</mi></munder><msub><mi>s</mi><mi>d</mi></msub><mo>,</mo><mspace width='0.8em'/><msub><mi>T</mi><mi>a</mi></msub><mo>=</mo><mfrac><mn>1</mn><mn>3</mn></mfrac><munder><mo>∑</mo><mi>d</mi></munder><msub><mi>a</mi><mi>d</mi></msub><mo>,</mo><mspace width='0.8em'/><mi>D</mi><mo>=</mo><msub><mi>T</mi><mi>s</mi></msub><mo>−</mo><msub><mi>T</mi><mi>a</mi></msub>",
         caption="Averages over the three changes of channel (two filters and the clipping). Moles predicts D > 0: meaning travels between channels, form does not. Reversal is reported separately as dependence of meaning on arrangement, 1 − s_reverse.",
         sources=[(IT, "pp. 129–131", M), (BL, "pp. 18–19, 24", M)], quote=None, crops=[]),
    dict(id="iconicity", stage="5 · Sémantique / esthétique", title="Scale of iconicity",
         math="<msub><mi>p</mi><mi>ℓ</mi></msub><mo>=</mo><mtext>softmax</mtext><mo>(</mo><mn>100</mn><mo>·</mo><mo>cos</mo><mo>(</mo><mi>e</mi><mo>,</mo><msub><mi>t</mi><mi>ℓ</mi></msub><mo>)</mo><mo>)</mo><mo>,</mo><mspace width='1em'/><mi>E</mi><mo>[</mo><mi>ℓ</mi><mo>]</mo><mo>=</mo><munderover><mo>∑</mo><mrow><mi>ℓ</mi><mo>=</mo><mn>0</mn></mrow><mn>11</mn></munderover><mi>ℓ</mi><msub><mi>p</mi><mi>ℓ</mi></msub>",
         caption="CLIP compares the image with a text description tₗ of each level of Moles’s scale, from 11 (model) down to 0 (words and formulas); level 12, the object itself, is omitted. This is CLIP’s reading of the scale, to be checked against a human coding.",
         sources=[(IM, "pp. 100–102", M), ("Prompts, CLIP", "—", I)], quote=None, crops=[]),
    dict(id="permutation", stage="+ · Art permutationnel", title="Random source, rules, and the novelty sieve",
         math="<mi>P</mi><mo>(</mo><mtext>accept</mtext><mspace width='0.2em'/><mi>s</mi><mo>)</mo><mo>=</mo><mfrac><mrow><mi>P</mi><mo>(</mo><mi>s</mi><mo>|</mo><mtext>left</mtext><mo>)</mo><mspace width='0.2em'/><mi>P</mi><mo>(</mo><mi>s</mi><mo>|</mo><mtext>up</mtext><mo>)</mo></mrow><mrow><munder><mo>max</mo><msup><mi>s</mi><mo>′</mo></msup></munder><mi>P</mi><mo>(</mo><msup><mi>s</mi><mo>′</mo></msup><mo>|</mo><mtext>left</mtext><mo>)</mo><mi>P</mi><mo>(</mo><msup><mi>s</mi><mo>′</mo></msup><mo>|</mo><mtext>up</mtext><mo>)</mo></mrow></mfrac><mo>,</mo><mspace width='0.8em'/><mtext>keep</mtext><mo>⇔</mo><mi>W</mi><mo>≥</mo><mi>θ</mi><mo>∧</mo><mtext>JSD</mtext><mo>(</mo><msub><mi>p</mi><mtext>III</mtext></msub><mo>,</mo><msubsup><mi>p</mi><mtext>III</mtext><mtext>gen</mtext></msubsup><mo>)</mo><mo>≥</mo><mn>0.05</mn>",
         caption="A random source draws a sign from the work’s repertoire. The sign is accepted or rejected against the work’s neighbour rules, then drawn again until one conforms. Finished variants pass the critic and must be new compared with the source.",
         sources=[(AO, "p. 31 (source d’aléatoire; analyse séquentielle; criterion of originality)", M), (AO, "p. 33 (art permutationnel)", M), ("Acceptance rule, 0.05", "—", I)],
         quote="“Une source d’imagination ou d’aléatoire prélève dans le répertoire” (AO p. 31)",
         crops=["permutation_AO31.png", "nouvelle_AO31.png"]),
]


def _b64(p: Path) -> str:
    return base64.b64encode(p.read_bytes()).decode()


def _mime(p: Path) -> str:
    return {".jpg": "jpeg", ".jpeg": "jpeg", ".png": "png", ".webp": "webp"}.get(p.suffix.lower(), "png")


def _nbsp(math: str) -> str:
    """MathML collapses ordinary spaces inside <mtext>; keep them."""
    import re
    return re.sub(r"<mtext>(.*?)</mtext>", lambda m: "<mtext>" + m.group(1).replace(" ", "\u00a0") + "</mtext>", math)


def section_html() -> str:
    """The equations-and-sources section, self-contained (images embedded)."""
    out, stage = [], None
    for e in ENTRIES:
        if e["stage"] != stage:
            stage = e["stage"]
            out.append(f"<h3 class='stage'>{stage}</h3>")
        srcs = "".join(
            f"<li><span class='tag {'m' if st == M else 'i'}'>{'Moles' if st == M else 'interpretation'}</span> "
            f"{c}{'' if pg == '—' else ', <b>' + pg + '</b>'}</li>" for c, pg, st in e["sources"])
        crops = []
        for fn in e["crops"]:
            p = SRC / fn
            if p.exists():
                crops.append(f"<figure><img src='data:image/png;base64,{_b64(p)}'><figcaption>{fn.rsplit('.', 1)[0]}</figcaption></figure>")
        for p in sorted(SRC.glob(f"{e['id']}_*")):
            if p.suffix.lower() in {".png", ".jpg", ".jpeg", ".webp"} and p.name not in e["crops"]:
                crops.append(f"<figure><img src='data:image/{_mime(p)};base64,{_b64(p)}'><figcaption>your scan · {p.stem}</figcaption></figure>")
        quote = f"<p class='quote'>{e['quote']}</p>" if e.get("quote") else ""
        out.append(f"""<div class='eq' id='eq-{e['id']}'>
<h4>{e['title']}</h4>
<div class='math'><math display='block'>{_nbsp(e['math'])}</math></div>
<p class='cap'>{e['caption']}</p>{quote}
<ul class='src'>{srcs}</ul>
{'<div class=crops>' + ''.join(crops) + '</div>' if crops else ''}
</div>""")
    return "\n".join(out)


CSS = """
.eq{background:#fff;border:1px solid #d8d2c4;padding:1rem 1.2rem;margin:0 0 1rem}
.eq h4{margin:.1rem 0 .4rem;font-weight:normal;font-size:1.1rem}
.stage{font-weight:normal;margin:2rem 0 .6rem;color:#b8321f;letter-spacing:.03em}
.math{font-size:1.25rem;padding:.5rem 0;overflow-x:auto}
.cap{max-width:52rem;line-height:1.45}
.quote{font-style:italic;color:#555;max-width:52rem}
.src{font-size:.85rem;padding-left:1.1rem;color:#333} .src li{margin:.15rem 0}
.tag{font:11px ui-monospace,Menlo,monospace;padding:0 4px;border-radius:2px;margin-right:4px}
.tag.m{background:#1b1b1b;color:#fff} .tag.i{background:#e8e2d4;color:#555}
.crops{display:flex;flex-wrap:wrap;gap:.8rem;margin-top:.6rem}
.crops figure{margin:0;border:1px solid #e2dccd;background:#faf8f3;padding:.4rem;max-width:100%}
.crops img{max-width:560px;width:100%;display:block}
.crops figcaption{font:11px ui-monospace,Menlo,monospace;color:#777;margin-top:.25rem}
"""


def standalone_html() -> str:
    return f"""<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8">
<title>La machine de Moles — équations et sources</title>
<style>body{{font-family:Georgia,serif;background:#f4f1ea;color:#1b1b1b;margin:2rem auto;max-width:1000px;padding:0 1rem}}
h1{{font-weight:normal}} .note{{color:#555;max-width:52rem;line-height:1.45}}{CSS}</style></head><body>
<h1>La machine de Moles — équations et sources</h1>
<p class="note">Every computation the machine performs, in order, with the equation, what it does, and where it comes from.
<span class="tag m" style="font:11px ui-monospace,monospace;background:#1b1b1b;color:#fff;padding:0 4px">Moles</span> marks a concept or number taken from a source;
<span class="tag i" style="font:11px ui-monospace,monospace;background:#e8e2d4;color:#555;padding:0 4px">interpretation</span> marks a choice made to make it computable.
Images are short crops of the printed passages. To add your own scans, put an image in <code>sources/</code> whose name starts with an entry’s id (for example <code>H_itep_p24.jpg</code>) and regenerate this page by running the app or <code>python methode.py</code>.</p>
{section_html()}
</body></html>"""


if __name__ == "__main__":
    (HERE / "methode.html").write_text(standalone_html(), encoding="utf-8")
    print(f"wrote {HERE / 'methode.html'}")
