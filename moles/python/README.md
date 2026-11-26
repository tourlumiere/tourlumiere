# La machine de Moles

A working reconstruction of Abraham Moles's information-aesthetic machine for images. You give it a folder of images. It reads them the way Moles's *critique mécanique* was meant to read the world: it translates each image into a repertoire of signs, measures information and redundancy at each level of the supersign hierarchy, and finds the level at which the image fits the window of human apperception. It then scores the image on the mechanical critic's table of values, looks for supraliminal order through autocorrelation, and separates semantic from aesthetic information by degrading the image in the manner of Moles's Gravesano listening experiments. If you ask for it, it also generates permutational variants from the works it retains.

> "The essential contribution of information theory to aesthetics is the interpretation of the Gestalt phenomenon, and this interpretation is purely mechanical, that is to say, arbitrary. However, a method emerges from this … a method of structuring, a method of simulation." (Rosen 2011, quoted in the Compart DADA entry on Moles)

The machine is built in that spirit. It does not try to be a correct aesthetics. It is a simulation of one historical aesthetics, with each of its arbitrary choices left visible, so that it can be run against images, including images of cybernetics and AI, and compared with what a contemporary vision model reports about the same images.

## Opening the app

Double-click **Machine de Moles.command**. The first time, macOS may refuse to open a downloaded script: right-click it, choose **Open**, then **Open** again. The first launch installs the libraries into a private folder (`.venv`), which takes a few minutes. After that the window opens in seconds.

In the window:
1. Choose a folder of images.
2. Optionally choose a repertoire corpus.
3. Set the weights.
4. Press **Run the machine**. The report opens in your browser when it's done.

**Equations & sources** opens the method page.

The app needs Python from python.org, which includes the Tk window toolkit. Homebrew's Python needs `brew install python-tk`.

## Images from the web

You can test images straight from websites without saving them first. In the app, leave **Images** empty and paste one or more addresses into the web box, one per line. From the terminal:

```bash
python mechanical_critic.py --web https://example.org/gallery https://example.org/image.jpg --out RUN/ --max-web 40
```

An address can be a page (the machine collects every image on it, taking the largest version offered and skipping icons under 120 px) or a direct link to an image. The downloaded images are kept in `RUN/web_images/`, with `_sources.tsv` recording where each one came from, and each report card links back to its source.

**Limits:**
- Pages that build themselves with JavaScript, or that sit behind a login, don't expose their images to a simple download. That includes Instagram, Pinterest, and many museum viewers. For those, save the images into a folder instead.
- Some sites block automated downloads.
- The images are only analysed on your computer. What you may do with them afterwards depends on each site's terms.

## Running it from the terminal

```bash
pip install numpy scipy pillow scikit-learn
pip install torch open_clip_torch          # optional: the semantic channel (CLIP ViT-B/32)

python mechanical_critic.py IMAGES/ --out RUN/
python mechanical_critic.py IMAGES/ --out RUN/ --repertoire-from BIG_CORPUS/ --permute 3
python mechanical_critic.py IMAGES/ --out RUN/ --weights red=1,rep=1,sym=1,opt=0   # Moles's literal Birkhoff table
python mechanical_critic.py IMAGES/ --out RUN/ --capacity-bits 160                  # Frank's 16 bits/s × 10 s
```

Outputs in `RUN/`:

- `results.csv`: every measure for every image (about 80 columns).
- `report.html`: cards ranked by the critic's value, each with its *forme fantôme*, plus a scatter of semantic against aesthetic translatability.
- `phantoms/`: the autocorrelation image of each input.
- `memoire/`: the images the critic retains as "works of art" (those above the *taux de valeur*).
- `permutations/` and `permutations.csv`: synthesised variants and their scores, if `--permute` is set.
- `params.json`: the exact parameters of the run.

`methode.html` (in the program folder, also appended to every report, and opened by the app's **Equations & sources** button) shows every equation the machine uses, with a caption, the source and page, and a crop of the printed passage. To add your own scans, such as photographs of *ITEP* pages, put them in `sources/` with a name starting with the entry's id (for example `H_itep_p24.jpg`).

## The five stages and their sources

Moles's own numbers are marked **[M]**. Choices I made to make a concept computable are marked **[I]**. Treat the [I] items as dials: changing them is part of the method, not a correction of it.

### 1. Traducteur: from sensation to machine language

*Art et ordinateur* (1970), Attitude 1, begins with "un traducteur des sensations en langage machine". In *ITEP*, information theory "chops up the world … into simple elements which form the repertoire", and the assembly rules of those elements are its *structure*.

| Step | Computation | Status |
|---|---|---|
| Perceptual field | Image resampled so its long side is 256 px. Detail below this grain disappears, as Moles excludes elements below the threshold of visual acuity. | [I] size |
| Level I, infrasigns | 4 px cells, each coded as one of 8 tones × 7 colour classes (6 hue sectors plus achromatic): a fixed code of 56 "physiological" signs. | 8 tones [M] ("7 u 8 tonos"); cell size and hue sectors [I] |
| Levels II–IV, signs and supersigns | 8, 16 and 32 px tiles described by their internal tonal layout and mean colour, then grouped into normed classes by k-means (64, 64 and 32 classes). This grouping is supersign formation: "a normed set of more elementary signs accepted in perceptual memory as a whole". | Four levels [M] (rarely more than 4 or 5, often 2 or 3); tile sizes, k and the clustering method [I] |
| Repertoire | Fitted on a corpus (`--repertoire-from`), so originality is measured against a cultural norm and not against the image alone. Moles requires overlapping repertoires of sender and receptor, and his aesthetics starts from the observer. | Design choice; the choice of corpus is the observer |

### 2. Analyse: information, redundancy, apperception

| Measure | Computation | Source |
|---|---|---|
| `H` | Shannon information per sign, in bits, with a Miller–Madow small-sample correction | Shannon; *ITEP* ch. 1 |
| `R` | Redundancy, r_calc = 1 − H/H_max | Supersign article; Gunzenhäuser via Nake 2012 |
| `Hcond`, `R_markov` | Information given the neighbouring sign (digram, horizontal and vertical); redundancy that comes from dependency | *Art et ordinateur*: Markov chains of order 2, 3 … n |
| `restriction_effect_II` | R_markov − R: redundancy produced by the rules of assembly and not by the sign frequencies | Moles's r_calc / r_obs gap, attributed to "laws of restriction" |
| `bits` per level | N signs × H_cond: the net information of the field at that level | "net information (not the number of elements)" |
| `critical_level`, `apperception_index` | First level whose net information fits C₀. The index interpolates the crossing continuously (1 = level I … 4 = level IV; above 4 is overload). | C₀ = 100 bits [M]: "inferior a 80 ó 100 bits" in 8–10 s (supersign article p. 31). The often-quoted 16 bits/s × 10 s = 160 bits is Helmar Frank's (1959), available via `--capacity-bits 160`. Critical-level rule from Frank (H_k ≤ C(0) ≤ H_{k−1}), via Nake 2012 p. 68 |
| `load_X` | Net information at level X as a multiple of C₀ | |
| `scan_seconds_I` | Time to exhaust the image at the finest level at 16 bits/s | Frank's rate |
| `originality_I`, `banality_I` | H/H_max at level I and its complement: the banal ↔ original dipole | *ITEP* p. 63 (your notes) |
| `zipf` | Rank–frequency exponent of the signs | Zipf. Check *ITEP* before citing this as Moles's own use for images |

### 3. Critique: the mechanical critic's *table de valeurs*

*Art et ordinateur*, Attitude 1: a filter program, "une table mécanique de valeurs", gauges "le taux de redondance, le nombre de répétitions, le nombre d'éléments de symétrie" (after Birkhoff). The aesthetician combines the partial values into a global value. Works above "un certain taux de valeur" are qualified as works of art and stored in memory.

| Partial value | Computation | Status |
|---|---|---|
| `critic_redundancy` | R_markov at level II | [M] concept |
| `critic_repetitions` | Share of 16 px tiles with a near-identical twin elsewhere in the field (RMS < 0.04) | [M] concept; tolerance [I] |
| `critic_symmetry_elements` | Count of the mirror (vertical and horizontal axes), 180° rotation, and for square fields 90° rotation and diagonal symmetries, with correlation ≥ 0.75 | [M] concept (Birkhoff); test set and threshold [I] |
| `critic_optimum` | Inverted U on originality at level II, peaking at 0.5. It encodes "give the receptor a little too much": value is low at the banal and the chaotic ends and peaks between them. | [M] concept (*ITEP* ch. 8; the value curve in Nake 2012); peak position [I] |
| `critic_value_W` | W = Σαᵢ Wᵢ / Σαᵢ, with weights set by the aesthetician | [M] form, from the supersign article; weights [I] |
| `oeuvre` | W ≥ threshold (default: top quartile of the run). The image is copied to `memoire/`. | [M] concept; level [I] |

Three historical "measures of measure" are also reported, because they disagree with one another: Birkhoff `O/C`, the product `O·C` attributed to Moles in Nake 2012, and Gunzenhäuser `R/H`.

**Note:** with `opt=0` (the literal Birkhoff table) the uniform grey field gets the highest value of all. Redundancy, repetition and symmetry all reward order. Only the "un peu trop" term pulls the critic away from banality. That is a reading of the critic, and possibly a sentence for Chapter 2.

### 4. Machine à voir: supraliminal order and phantom forms

*Art et ordinateur*, Attitude 2: the machine computes the autocorrelation of visual messages to detect large-scale order between disparate elements of the image. Its ferrite memories "record these forms, phantom forms, sometimes new forms".

| Measure | Computation |
|---|---|
| `phantoms/*_fantome.png` | 2-D autocorrelation of luminance. Red marks are off-centre peaks: order at a distance. |
| `phantom_forms` | Number of off-centre peaks of height ≥ 0.30 beyond the correlation length [I] |
| `corr_length_px` / `_frac` | Distance at which the average influence of one element on another falls below 1/e ("autocorrelation distance") |
| `spectral_slope` | Slope of the radial power spectrum. Moles argued for spectral, sonogram-like representation of messages. |
| `noise_ratio` | Variance removed by a 3×3 median filter, relative to total variance. This is only a proxy: for Moles, noise is "a signal the sender does not want to transmit", and the sender's intention cannot be computed. |

### 5. Sémantique / esthétique: the Gravesano protocol, transposed

Moles separated semantic from aesthetic information by degrading recordings at Gravesano: third-octave band filtering (the Albis Terzfilter), reverse playback, and "infinite" peak clipping (Bell, "Cybernetics, listening, and sound-studio phenomenotechnique"). Semantic information is translatable across channels. Aesthetic information is not ("untranslatable", it "shapes states of mind"), and the distinction is one of viewpoint on the same stream of signs.

| Degradation | Image analogue |
|---|---|
| `filtre_grave` | Gaussian low-pass, σ = 4 px |
| `filtre_aigu` | High-pass residual |
| `ecretage` | Infinite clipping: binarised at median luminance |
| `lecture_inverse` | Reverse playback: 32 px tiles shuffled. This keeps local "timbre" and destroys the progression. |

For each degradation:

- **Semantic survival** is the CLIP image-embedding similarity to the original, rescaled so that a noise image scores 0 and identity scores 1.
- **Aesthetic survival** is 1 − the Jensen–Shannon divergence between the level I and level II sign distributions of the original and of the degraded image.

The summary measures are:

- `T_semantic` and `T_aesthetic`: translatability of meaning and of form, averaged over the three channel changes (the two filters and the clipping).
- `semantic_dominance` = T_s − T_a. Moles predicts this is positive.
- `meaning_depends_on_arrangement` = 1 − semantic survival under reversal.

**Iconicity.** Moles's 12-to-0 scale (*L'image, communication fonctionnelle*, 1981, pp. 100–102) is used as zero-shot prompts for CLIP. The results are `iconicity_top`, `iconicity_expected` and `iconicity_confidence`. Level 12, the object itself, is omitted because no image can be it. Treat these as **CLIP's reading of the scale**, to be compared with your own coding. The disagreement is itself data.

### (+) Art permutationnel

This follows *Art et ordinateur*, Attitudes 3 and 5. From a retained work, the machine extracts its repertoire of level II signs and its neighbour rules (transition matrices). A random source then proposes signs, and each is accepted or rejected against the rules ("la source aléatoire … contrôle séquentiel"). The resulting grid is rendered with the work's own tiles, which makes it a détournement of the source by its own grammar. A second sieve keeps only variants that pass the critic's threshold and are *nouvelles*: Jensen–Shannon divergence of their supersign distribution from the source ≥ 0.05 [I].

Raster-order Markov synthesis produces streaks and stripes. This is a known property of the algorithm Moles describes, and I haven't smoothed it away.

## Benchmarks (`etalons/`)

Seven test images built to sit at Moles's limit cases. Repertoire fitted on these seven; default weights and C₀ = 100 bits.

| Image | W | Critical level (index) | H (II) | Repetitions | Symmetry | Phantoms | T_s | T_a | Iconicity (CLIP) |
|---|---|---|---|---|---|---|---|---|---|
| uniform grey (banal) | 0.75 | I (1.00) | 0.00 | 1.00 | 5/5 | 0 | 0.95 | 0.50 | 8 |
| fine noise, below the acuity threshold | 0.25 | II (1.18) | 0.00 | 0.00 | 0/5 | 0 | 0.22 | 0.83 | 0 |
| coarse noise (chaos) | 0.20 | overload (4.27) | 5.10 | 0.10 | 0/5 | 0 | 0.25 | 0.56 | 1 |
| checkerboard | 0.70 | III (2.11) | 1.00 | 1.00 | 2/5 | 68 | 0.76 | 0.50 | 1 |
| random glyphs on yellow | 0.53 | IV (3.08) | 1.20 | 0.65 | 0/5 | 0 | 0.53 | 0.34 | 1 |
| block diagram | 0.63 | IV (3.99) | 1.53 | 0.75 | 1/5 | 0 | 0.48 | 0.38 | **4** |
| symmetric rosette | 0.60 | overload (4.25) | 3.97 | 0.66 | 2/5 | 0 | 0.61 | 0.46 | 1 |

What this shows:

- Fine noise falls below threshold and reads as a grey supersign, so its information collapses to zero. Moles's point that sub-threshold elements don't count shows up as a measurable effect.
- Coarse noise overloads every level and gets the lowest value.
- The checkerboard is all phantom form.
- CLIP puts the block diagram at level 4 ("organigram / block diagram"), which is correct.
- The literal table of values prefers the uniform grey.

## First run: *Cybernetic Images & Imaginaries* (34 pages)

Repertoire fitted on the zine itself.

- Every page is apprehended at level IV or just past it (apperception index 3.0–4.1). The risograph red common to the whole zine works as a shared supersign and flattens the differences between pages. A repertoire fitted on a wider corpus (the Byte covers, the Hertziana photographs) would discriminate better.
- Semantic dominance runs from −0.26 to +0.34 (median 0.14). The text pages and the block diagram sit at the semantic end: their meaning survives filtering and clipping, and the text's line spacing appears as supraliminal periodicity in the phantom forms. The full-colour pages sit at the aesthetic end, where meaning is more fragile than form under a change of channel. These are the Byte covers (pp. 18, 22, 23), the computer advertisement (p. 27) and the 2026 Claude/OpenAI billboards (p. 24). There is a confound: these are also the pages not printed on the red ground, so part of the separation may come from colour alone. Running with a repertoire fitted on a larger corpus is the test.
- CLIP codes the block diagram of automation (p. 29) at iconicity level 4.

These are first readings from one run, not results.

## Where the reconstruction is weakest

- **Levels.** k-means is a stand-in for culturally learned normalisation. The tile sizes fix the hierarchy rather than letting it emerge.
- **Semantic channel.** CLIP stands in for "semantic information" because it is trained to align images with words. That is close to Moles's "translatable" criterion. CLIP is also part of the history the project critiques, so it is both instrument and object.
- **Small samples.** Entropy at level IV rests on as few as 64 tiles. Miller–Madow reduces the bias but doesn't remove it.
- **Value.** Every value judgement sits in the weights and the threshold, which is where Moles put it: measure is objective, value belongs to the aesthetician (Nake 2012).

## Sources

- Moles, *Théorie de l'information et perception esthétique* (Flammarion, 1958); *Information Theory and Esthetic Perception*, trans. J. E. Cohen (Illinois, 1966).
- Moles, "Art et ordinateur", *Communication et langages* 7 (1970): 24–33, doi:10.3406/colan.1970.3816 (PDF via Monoskop).
- Moles, "La mentalidad coordinadora y la aplicación de la teoría de los supersignos en estética" (Universidad Complutense, *BCCU*).
- Moles, *L'image, communication fonctionnelle* (Casterman, 1981), iconicity scale pp. 100–102, as tabulated by R. Colle.
- Frieder Nake, "Information Aesthetics: An heroic experiment", *Journal of Mathematics and the Arts* (2012).
- Eamonn Bell, "Cybernetics, listening, and sound-studio phenomenotechnique in Abraham Moles's *Théorie de l'information et perception esthétique* (1958)" (Durham Research Online, AAM).
- Compart DADA, Database of Digital Art: Abraham André Moles (agent 352).
- Helmar Frank (1959), figures for 16 bits/s and the 10 s present, as reported in *Visible Language*, "Notes", p. 33 (journals.uc.edu, vl/article/5224).
- Ben Pulver's Notion notes on *ITEP*, *Art et ordinateur* and *L'image* (page references above as recorded there).
