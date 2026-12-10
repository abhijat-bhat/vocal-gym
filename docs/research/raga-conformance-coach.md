# Raga conformance coach: literature review, data and plan

Scope: four ragas only, for now: **Mayamalavagowla** (mela 15), **Mohanam** (janya of 28), **Kharaharapriya** (mela 22) and **Kalyani** (mela 65, Mechakalyani). The goal is a pitch tracker that follows what a singer sings, on any Sa, and a model that flags where an alapana leaves the raga.

Written 3 December 2026. The set first had Dheerasankarabharanam and Kamavardhini in place of Kalyani and Kharaharapriya; the same day it was changed to these four. Those two stay in the data as contrast ragas: each differs from one of the four in a single swara (section 2.1). It builds on "Literature survey B" and "Proposed method: raga conformance coach" in `web/research-plan/index.html`, which this does not repeat; what is new here is checked against the datasets themselves.

---

## 1. Summary

1. **Conformance is not recognition.** Closed-set raga recognition is saturated (about 95% on CompMusic subsets, per the research plan's survey; a Hugging Face classifier reports 99.6% validation accuracy on eight ragas [D8]). None of it says where a singer went wrong. The coach knows the raga, because the singer chose it; its job is to find the moments that do not belong to it, and say why.
2. **"Any Sa" is solved by representation, not by learning.** Convert pitch to cents relative to the singer's Sa, and every later model is independent of the tonic by construction. Vocal Gym plays the drone, so it knows the Sa the singer chose; an automatic tonic check (about 90–93% accurate in published work [P10][P11]) only has to confirm it and catch drift.
3. **No dataset has labelled raga mistakes in these four ragas.** The only public mistake-labelled singing set (M3, [P7]) is Hindustani-style beginner imitation, not alapana. But most hard errors sound like a neighbouring raga, and the data has professionals singing those neighbours. So the model learns from **correct singing of the chosen raga and its neighbours**, with synthetic edits only for the gaps, and **you sing a small set of deliberate mistakes only to test it** (section 7.0).
4. **Correct professional singing is available, and openly licensed.** The CompMusic Raga Recognition dataset has **12 concert recordings in each of the four ragas**, and 12 in each of their allied ragas, with pitch contours and tonic, under CC BY 4.0 (checked in its own files, section 5.1). That is 48 recordings, about 12 hours of voiced pitch, without needing the restricted audio.
5. **The four ragas cover every swara variant a beginner confuses.** Mohanam's five swaras are all in Kalyani (Kalyani adds M2 and N3); Kharaharapriya and Kalyani differ in G, M and N; Mayamalavagowla differs from Kalyani in R, M and D and from Kharaharapriya in R, G, D and N. Each of the four also has a contrast raga in the data one swara away: Mayamalavagowla–Kamavardhini (M), Kalyani–Sankarabharanam (M), Kharaharapriya–Harikambhoji (G). Most hard errors are a swara one semitone from where the raga places it, or a varjya swara in Mohanam.
6. **Recommended system (section 7.1), as tested (section 10):** pitch in cents above Sa, then two views of the contour. Held notes are read as swaras and checked by rules from `data/raga-profiles.json` and each raga's measured intonation (built; it flags professionals 0.1–0.3 times a minute). Everything in movement is judged, without transcribing it, by a raga contrast model that flags a moment when a neighbouring raga explains it better than the chosen one, and names that raga: a small temporal CNN trained on correct singing of all 40 CompMusic ragas plus twenty synthetic single-swara mistakes, read through one combined flag: drift into a known neighbouring raga, or a wrong swara, which it names (section 10.5). At 2% false flags, across all four folds, it catches 32–53% of drift into each raga's closest neighbour and 12–74% of wrong swaras sung in movement. A drift unlike anything it was trained on is not caught, so every likely mistake has to be in its training. On real audio of other singers (section 10.8) the held-note rule carries over (on Mayamalavagowla, 0.1–0.2 false flags a minute and 62–90% of held wrong swaras caught), but the model does not yet: it over-flags at CompMusic's thresholds and adds little to the rule at thresholds set on other singing (10–24 points on a few kinds of mistake, section 10.9), so it needs the singer's own correct takes before it can reach the app. The pretrained RISE encoder was tried and dropped. In the app, the pitch tracker is YIN, dependency-free, as accurate as the neural trackers on held notes when the drone is in earphones, with a bridge that keeps the fast movement its strict threshold dropped (section 10.14); RMVPE is used for research. Everything trains on a laptop CPU; no GPU is needed for the chosen models.
7. **Your recordings are needed**, mainly for (a) your correct singing, so your own gamakas are not flagged, (b) the pitch-tracker benchmark on your voice, and (c) a small test set of real mistakes. The recording protocol is in section 8.

---

## 2. The task, made precise

What a "mistake in a raga alapana" can mean, from most to least objective:

| Class | What happened | Example in these ragas | Objectivity |
| --- | --- | --- | --- |
| **Wrong swarasthana** | A swara sung at the raga's neighbouring variant | M1 for M2 in Kalyani (sounds Sankarabharanam); G3 for G2 in Kharaharapriya (sounds Harikambhoji) | High |
| **Varjya swara** | A swara the raga omits | Any M or N in Mohanam | High |
| **Intonation** | Right swarasthana, but sharp or flat beyond tolerance | G3 sung 40 cents flat on a held note | Medium (teachers differ: 12 vs about 22 cents in [P7]) |
| **Allied-raga drift** | Legal swaras, but the phrase belongs to a neighbour | Yamuna Kalyani's "G M1 R" in Kalyani; Mohanam that leans on M2 and N3 (Mohanakalyani) | Medium |
| **Gamaka or nyasa style** | Right swaras, wrong treatment | A long plain hold on R, G or D in Mayamalavagowla; staying long on P in Kalyani | Low (bani-dependent) |

The plan below targets the first three classes first, then drift, and leaves style to teacher-labelled data later.

### 2.1 Hard errors for each raga, from the profiles

Swaras and soft rules are from `data/raga-profiles.json` (source ids in brackets are the profile's). Cents are the 12-tone reference positions above Sa, used only to name the neighbour; real Carnatic intonation differs from them and should be learnt from data.

| Raga | Swaras | Neighbouring wrong swaras (one semitone off) | Soft rules in the profile | Allied ragas the profile names |
| --- | --- | --- | --- | --- |
| Mayamalavagowla | S R1 G3 M1 P D1 N3 | R2, G2, **M2** (gives Kamavardhini), D2, N2 | No long plain holds on R, G, D; no bold M–P gamaka [S40] | Kamavardhini (only M differs), Saveri, Malahari, Sankarabharanam (converse G–M relationship) |
| Mohanam | S R2 G3 P D2 | **Any M or N** (varjya; M2 and N3 lean towards Kalyani); R1, G2, D1 | None sourced; plain straight runs evoke Bhupali; keep R strong (a jiva) [S148][S175] | Bhupali, Deshkar, Hamsadhwani, Shivaranjani, Mohanakalyani, Bilahari |
| Kharaharapriya | S R2 G2 M1 P D2 N2 | R1, **G3** (gives Harikambhoji), M2 (gives Hemavati), D1, **N3** | None sourced. R, G, D and N are both jiva and nyasa swaras; swaras may be sung "with or without gamakam" [S52][S47] | Abheri, Sriranjani, Darbar, Kapi, Madhyamavati, Sri, Mukhari, Reetigowla [S160][S154][S47]; Hemavati (only M differs) |
| Kalyani | S R2 G3 M2 P D2 N3 | R1, G2, **M1** (gives Sankarabharanam), D1, N2 | Hard in the profile: do not stay long on P (about one karvai), no S P S P alternation [S133]. G is a moving note, not a plain one [S144] | Yamuna Kalyani (anya M1 in "G M1 R"; keep M2 audible) [S146]; Mohanakalyani, Saranga, Hamir Kalyani [S133]; Sankarabharanam (only M differs) |

Two notes on the sources. **Kharaharapriya has the thinnest profile of the four**: four phrases of low confidence, no avoid list and no gamaka per swara, so its rules are only its swaras; its soft and drift checks will lean on the data more than on the profile, and the profile is worth strengthening (with sources) before the drift model is built. **Kalyani's P rule is about time**: "about one karvai" assumes a tala, which an alapana does not have, so in alapana it can only be a soft check with a threshold measured from the professional recordings.

The most useful contrasts, and the first experiments, are the **single-swara pairs**: M1/M2 (Kalyani against Sankarabharanam, Mayamalavagowla against Kamavardhini) and G2/G3 (Kharaharapriya against Harikambhoji, and against Mohanam and Kalyani).

### 2.2 Why gamaka makes this hard

A Carnatic contour crosses neighbouring swarasthanas all the time without any mistake. In Mayamalavagowla, R usually oscillates with S and G against a held M [S40]; in Kalyani, G is oscillated to g(r) or (m)g and in descent each note is flicked from the one above [S144]. A detector that marks every frame outside the raga's scale will flag correct singing constantly. Two consequences follow:

- **Judge held notes and stationary points, not raw frames.** The established segmentation is the constant-pitch note: pitch staying within about 0.3 semitone of its mean for at least about 80 ms [P13], plus the turning points of gamakas, whose precision is lower (about 20 cents on held notes, about 60 on turning points [P14]).
- **Do not constrain the transcription to the raga.** A decoder that may only output the raga's swaras, as SwaraScribe does on purpose [T3], hides exactly the errors we want. Decode against all twelve positions, then compare with the raga. The gap between the free decode and a raga-constrained decode is itself a conformance score (section 6.3).

---

## 3. Pitch tracking for Carnatic singing

| Model | What it is | Strengths for this task | Weaknesses | Availability |
| --- | --- | --- | --- | --- |
| **FTANet-Carnatic** [P1] | FTANet trained on Saraga-Carnatic-Melody-Synth | The only tracker trained on Carnatic vocal pitch; the authors report it beats the heuristic extractors used before | Returns no confidence (so no voicing threshold) [T4] | `compiam`, `melody:ftanet-carnatic` |
| **RMVPE** [P2] | Vocal pitch from polyphonic music, about 90M parameters | Built for singing over accompaniment, so robust to the drone | Large for a phone | Weights on Hugging Face (RVC project), ONNX package `rmvpe-onnx` [T5] |
| **PESTO** [P3] | Self-supervised, transposition-equivariant | Very small, under 10 ms latency, streaming; good for the app | Evaluated on general singing and speech, not Carnatic | `pesto-pitch` (pip) |
| **CREPE** [P4] | Supervised CNN on 1200-bin pitch | Long-standing baseline; `torchcrepe` | Slower than the newer models | Weights on Hugging Face via `torchcrepe` |
| **FCPE** [P5], **SwiftF0** [P6] | 2025 fast trackers (10.6M and about 96K parameters) | SwiftF0 reported more robust than CREPE at 10 dB SNR | No Carnatic evaluation | GitHub, ONNX |
| Melodia / PMM | Heuristic predominant-melody extraction | What Saraga and CompMusic pitch files use | Octave errors, violin leakage | Essentia |

There is no published head-to-head on Carnatic singing for these models. One community table puts RMVPE ahead of PESTO and CREPE, but on speech (PTDB-TUG), so it does not settle the question [T5].

**Recommendation.** Benchmark FTANet-Carnatic, RMVPE and PESTO on (a) the test split of Saraga-Carnatic-Melody-Synth (5 artists, about 390 minutes, exact pitch by construction [D2]) and (b) ten minutes of your own singing. Use a hop of 10 ms or less: gamakas are fast, and ornamental detail is typically under 400 ms [P13]. Do not fine-tune at first. If your voice needs it later, copy the SCMS method: resynthesise your recordings on their own extracted pitch with a harmonic model, which gives audio whose pitch is known exactly, then fine-tune on it [P1].

**Result (section 10.4).** The benchmark ran on the Melody Synth test artists, with RMVPE, PESTO, CREPE tiny, SwiftF0 and YIN (FTANet-Carnatic, which runs through compIAM on TensorFlow, was not run and is left for later). RMVPE is the most accurate in every condition. YIN, which a browser can run with no library, matches it on held notes when the drone is kept out of the microphone, and fails when it is not.

---

## 4. Singing on any Sa

There are three routes, and they combine.

1. **The singer declares Sa.** Vocal Gym plays the tanpura, so it already knows the Sa the singer chose (C, C#, D or anything else). Pitch is converted to cents above that Sa: `c = 1200 · log2(f / Sa)`. M3 uses the same normalisation, octave-folded as `log2(p/s) mod 1` [P7]. Keep the octave here rather than folding it: range rules and octave-specific checks (such as Kalyani's P check, measured on madhya P in section 9.2) need it.
2. **The system checks the Sa.** Tonic identification is a solved problem for concert audio: about 93% for the multipitch method [P10], about 90% on average across six datasets in the comparative study, with Carnatic generally easier than Hindustani [P11]. In a practice app the job is smaller: confirm the declared Sa from the voice's own pitch histogram, and correct a small drift. SwaraScribe shifts its grid when the estimated drift reaches 12 cents, reporting a 28.5-cent mean error reduced to 2.1 on a voice sung 30 cents sharp [T3]. That approach is worth copying.
3. **Train on representations that cannot see the Sa.** Every model below consumes cents relative to Sa, never Hz or audio. A model trained on a singer in D then works unchanged for a singer in G#. Augment training with small global offsets (±15 cents) so it tolerates a voice slightly off the drone, and with octave shifts so men's and women's ranges look alike.

Pitch-free alternatives exist (CNNs on mel-spectrograms that need neither pitch nor tonic [P12]), but they recognise ragas; they cannot point to a wrong swara, and they would have to learn tonic invariance from data we do not have.

---

## 5. Datasets

### 5.1 What exists for these four ragas (checked)

The counts below were read from each dataset's own metadata files (the CompMusic and Saraga archives were read remotely, entry by entry, without downloading them).

| Dataset | Size | Mayamalavagowla | Mohanam | Kharaharapriya | Kalyani | What it gives | Licence and access |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **CompMusic Raga Recognition, Carnatic** [D1] | 480 concert recordings, 40 ragas × 12, 124 h | **12** | **12** | **12** | **12** | Pitch contour (raw and post-processed), tonic and fine tonic, flat-note (nyas) segments, tani (percussion solo) segments | Features: **CC BY 4.0, open** (3.6 GB zip). Audio: restricted, on request |
| **Saraga Carnatic 1.5** [D3] | 249 recordings, 52.7 h, 168 multitrack | **0** | 4 | 2 | 4 | Pitch (mix and vocal stem), tonic, sections, sama, phrases | CC BY-NC-SA 4.0 (Zenodo); 14.4 GB |
| Saraga-Carnatic-Melody-Synth [D2] | 2,460 × 30 s, about 20.6 h | from Saraga | — | — | — | Resynthesised vocals with **exact** pitch | CC BY 4.0, 24 GB |
| `sarayusapa/carnatic-ragas` (Hugging Face) [D8] | 3,891 × 20 s, 8 ragas | **708 clips (about 3.9 h)** | 0 | **690 clips (about 3.8 h)** | **526 clips (about 2.9 h)** | Audio and Sa (`shruti_hz`) | **No licence, no stated source.** Evaluation only |
| Sanidha [D4] | 5 concerts, about 8 h, isolated stems, alapana timestamps | not listed | not listed | not listed | not listed | Studio multitrack, video, Melodia pitch | CC BY 4.0 |
| Carnatic Varnam [D5] | 28 solo vocal recordings, 7 varnams in 7 ragas, 5 singers | raga names not given on the page | | | | Tala cycles, notation | CC BY-NC-ND 4.0 |
| M3 (Kumar et al.) [P7][D7] | 501 learner + 155 teacher files, about 7.3 h | — | — | — | — | **The only public mistake labels** (pitch, amplitude, pronunciation, timing) | Zenodo 8332078 |
| Svara-forms annotations [P15] | 1,530 hand-labelled svaras, one Bhairavi performance | — | — | — | — | Svara boundaries on a real gamaka-rich contour | GitHub |
| Vocal Gym repertoire (this repo) | 1,549 notated compositions | about 13 | about 43 | about 14 | about 35 | Notation only, credited to its site | Not for training (see `CLAUDE.md`) |

The CompMusic set also holds **contrast and allied ragas**, each with 12 recordings: the single-swara neighbours Sankarabharanam (Kalyani with M1), Kamavardhini (Mayamalavagowla with M2) and Harikambhoji (Kharaharapriya with G3, and Mohanam's parent); Kharaharapriya's janyas Sriranjani, Kapi, Madhyamavati, Sri, Mukhari and Ritigaula; and Bilahari, Purvikalyani, Saveri and Gaula. Phrases of an allied raga sung by professionals are the best possible "realistic mistake" material for drift detection. Hemavati and Yamuna Kalyani, which the profiles also name, are not in the dataset.

### 5.2 What this means

- **Correct singing, professional:** enough for all four ragas, from CompMusic, under an open licence. Caveats: the contours come from concert mixes, so violin answers and some octave errors are in them; they are mostly kritis with alapanas, not alapanas alone; and 12 performances per raga means a limited number of artists.
- **Correct singing, a learner's voice:** none. The Hugging Face clips (Mayamalavagowla, Kharaharapriya, Kalyani) cannot be used to train anything shipped until their source and licence are known.
- **Mistakes:** none labelled in these ragas. The commonest ones are covered by the neighbouring ragas' recordings; the rest come from synthetic edits, and a small real test set from you (sections 7.0 and 8).
- **Licences:** CompMusic features (CC BY 4.0) can feed a product. Saraga and its derivatives marked NC are fine for research but not for a commercial model.

---

## 6. Related work on judging singing against a raga

### 6.1 Mistake detection in pedagogy

**Kumar, Jaiswal, Singh and Arora (2026)** [P7] is the closest work. Learners imitate a teacher; experts mark the start, end and type of each mistake. Pitch comes from Praat (60 ms window, 10 ms hop), normalised to the tonic; the models are rule-based thresholds, CNN, CRNN and TCN; evaluation is frame F1 and event F1 with a 200 ms collar. Findings that matter here:

- Learned models beat rules clearly. For pitch mistakes, frame F1 is 61.7 (rules) against 79.5 (TCN on pitch) for one teacher, and 65.1 against 87.2 for the other.
- **Localising whole events is still hard**: the best event F1 is 52.9 and 58.8.
- Pitch contours beat chroma, provided the tonic normalisation is reliable.
- **Tolerance is teacher-specific.** The best rule thresholds were about 22 cents for one teacher and 12 for the other. Models move between teachers at a cost of 2 to 13 points.
- Limits stated by the authors: imitation only (there is a reference to compare against), no improvisation, and no timing errors.

An alapana has no reference performance. The coach therefore needs a model of the raga in place of a teacher's take, which is where sections 6.2 and 6.3 come in. Reddy and Rao (2017) score sargam against ideal note ratios, notes only, with no raga grammar [P8].

Three more studies of singers' errors (added 9 December 2026):

- **Kurdish maqam** (2026): a closely comparable task outside India. Errors are detected without a reference in a modal tradition, over 50 songs from 13 vocalists, with 221 annotated error spans: 150 fine pitch, 46 rhythm and 25 modal drift [P35]. A CNN-BiLSTM with attention reaches a validation macro-F1 of only 0.468, and the authors say drift errors still need a human. Their "modal drift" is the nearest thing in the literature to a swara foreign to the raga, and the low score shows how hard the task is with little data.
- **Ornamentation against a model rendition** (Gupta and Rao 2012): pitch-contour features compare a learner's ornaments with a reference, validated against experts' ratings [P40]. Like [P7], it needs a reference performance.
- **A visual pitch meter in Carnatic lessons** (Scientific Reports, 2025): a classroom study measuring deviation in Hz against a set tolerance [P41]. Learners reported their own ways of correcting themselves, such as humming the reference pitch before singing. This is a model for the user study the coach will eventually need; it is not a detector of wrong swaras.

### 6.2 Modelling what is outside a raga

- **Raga verification** (Dutta, Sekhar and Murthy 2015): "is this raga X?" against a cohort of similar ragas, with about 12% error over 17 ragas [P16]. This is the right framing for drift: compare the chosen raga with its allied cohort.
- **The ungrammatical** (Ganguli and Rao 2017, 2018): renditions of an allied raga are treated as ungrammatical performances of the target, and a distributional model of the tonal hierarchy is tuned to separate allied pairs [P17][P18]. That is Hindustani and recording-level, but the idea of using allied ragas as negatives carries over directly, and section 5.1 shows the allied data exists for our four.
- **ShrutiSense** (2025): a finite-state transducer that maps pitch sequences into a raga's grammar, 91.3% accurate on corrupted sequences [P9]. It is Hindustani, on synthetic data only, needs the tonic, and handles gamaka and meend poorly. Its design point is still useful: a grammar that **prohibits** illegal transitions, with a cost that trades pitch fidelity against grammar. Turned around, the cost of the cheapest legal path measures how far the sung line is from the raga.

### 6.3 Raga likelihood as a score

Combining those ideas gives the drift detector. Over a window of 3 to 5 seconds, compute the posterior of the chosen raga against its allied cohort from a model trained on the 40 CompMusic ragas. When the posterior of the chosen raga falls and an allied raga's rises, flag the window and **name the raga it sounds like** ("this phrase leans towards Kalyani: M2"). That explanation is what makes a flag useful to a student, and it is the "allied-raga drift as the explanation" idea already in the research plan.

### 6.4 Transcription into swaras

Stationary-point and constant-pitch segmentation [P13][P14]; an HMM of attack, sustain and decay identifying gamakas at 75.9% [P19]; deep clustering of svara forms and coarticulation [P15]; and a 2025 dynamic-programming framework for contour segmentation and note labels (ALPACA, MIT) [P20]. The coach needs only a coarse version: held segments with a cents value, and gamaka segments with their range.

### 6.5 Synthetic mistakes, and the objection to them

Section 7.0 already takes from [P22] that synthetic mistakes help but do not replace real ones. Two more papers bear on it (added 9 December 2026):

- **Simulating piano mistakes** (Morsi et al., SMC 2024): a taxonomy of beginner and intermediate mistakes applied to mistake-free MIDI performances, with a listening test by three teachers to check the simulated mistakes sound real [P36]. The same check would suit the planted mistakes of section 10.12: let a teacher judge whether they sound like a learner's.
- **LadderSym** (2025) argues that relying on synthetic or scripted mistakes for evaluation does not capture real performances, and builds a benchmark of real beginners [P37]. A reviewer will make the same point about the contrast model, whose mistake classes and catch rates (sections 10.5 and 10.12) are all on synthetic mistakes. The answer is the one section 8 already gives: a learner's real recordings, and, as a first step, scoring M3 [D7], expecting a mismatch because most of its mistakes concern intonation or timing rather than a foreign swara.

### 6.6 Raga recognition, for comparison

- **DeepSRGM**: an LSTM with attention over pitch sequences, 88.1% on the 40-raga CompMusic Carnatic set and 97.1% on a 10-raga subset [P38]. The contrast model names the raga of 92% of recordings among 40 (section 10.5), but the protocols differ (whole recordings scored by a model that never heard them, combined over windows), so the two numbers must not be set side by side without saying so.
- **A theory-driven raga recognition** (November 2026): descriptors defined from theory, combined in one score, against learned representations; Hindustani, and so far tested on Yaman only [P39]. It is the opposite design choice from the contrast model's, and worth citing as such.

---

## 7. Proposed system

Two design questions decide the system. Both were reviewed against the literature on 3 December 2026, after the baseline of section 9.

### 7.0 Two design questions

**(a) Can a model trained only on correct singing find the mistakes by itself?**

Partly, and not on its own. The evidence:

- **One-class and likelihood models flag what is unusual, not what is wrong.** A model of correct singing can score how expected each moment is (the information content of a note, as in IDyOM's models of melodic expectation [P25]), and anomaly detectors are often trained on normal data only [P21]. But likelihood alone is an unreliable detector: deep generative models trained on one distribution can give *higher* likelihood to data from another [P23]. Two fixes work better: comparing likelihoods (a ratio between models) instead of reading one alone, and showing the model some examples of outliers during training, which improves detection even of outlier types it never saw ("outlier exposure" [P24]).
- **An alapana is improvised.** A good singer constantly sings phrases nobody sang in the training data. A novelty detector would flag those as often as real mistakes, and 12 concerts per raga cannot cover the space of correct phrases. Novelty can only be a weak signal here, never a flag on its own.
- **Synthetic mistakes help, but do not replace real ones.** In the closest study that detects mistakes without a score (piano, ISMIR 2023 [P22]), a detector trained on real labelled mistakes reached F = 0.78 on sight-reading data. Pretraining on synthetic mistakes and then fine-tuning reached only 0.62. On harder everyday performances, adding synthetic mistakes or pretraining on 260 hours of correct playing raised F from 0.33 to 0.38, against a ceiling of 0.43 set by how much people agree with each other. The authors report that their synthetic mistakes "sound unnatural": real learners hesitate and recover in ways a random edit does not. Polytune [P26] likewise builds its training sets by injecting errors into correct recordings and reaches an error-detection F1 of 64.1%.
- **What the singer is "wrong towards" is usually another raga.** In Carnatic music most hard errors are a swara the raga does not use, and that swara is exactly what a neighbouring raga uses. Allied ragas have been used as examples of the ungrammatical before [P17]. Our data has natural, professionally sung examples of the commonest mistakes (section 5.1), with real gamakas, which no synthetic edit can match:

| A mistake in… | …sounds like | Professional recordings of it in the data |
| --- | --- | --- |
| Kalyani with M1 | Sankarabharanam | 12 |
| Mayamalavagowla with M2 | Kamavardhini | 12 |
| Kharaharapriya with G3 | Harikambhoji | 12 |
| Mohanam with M2 and N3 | Kalyani | 12 (also one of the four) |
| Mohanam with M1 and N2 | Harikambhoji | 12 |
| Kharaharapriya drifting into a janya | Sri, Sriranjani, Madhyamavati, Ritigaula, Mukhari, Kapi | 12 each |

So the answer is: **train on correct singing, of the chosen raga and of its neighbours**. The model learns what each raga's movements look like and flags a moment when the chosen raga explains it worse than a neighbour does. That is a likelihood ratio (the reliable form, [P23]), its "outliers" are real singing [P24], and every flag comes with an explanation ("this M sounds like Sankarabharanam"). Synthetic edits fill only the gaps the neighbours do not cover (intonation, and swara slips with no raga in the data, such as G2 or N2 in Kalyani). **Your own mistakes are needed only as a small test set**, to measure the system and set its thresholds, not to teach it every kind of error (section 8.2).

**(b) Should the pitch be transcribed into swaras, as Melodyne does, and then checked?**

Only where the transcription is reliable. Melodyne cuts a contour into notes, each with one pitch. Carnatic singing does not divide that way:

- A swara is often sung as movement, not as a pitch: the same swara can be performed in many ways [P15], and an octave-folded pitch histogram has "significant values between the musical notes due to gamakas", while a histogram of constant-pitch notes alone shows sharp peaks at the raga's swaras [P13][P14].
- Precision differs by kind of segment: held notes are sung precisely (mean error about ±3 cents across durations in [P27]), while the turning points of gamakas are far less precise (about 60 cents against 20 [P14]).
- The best automatic svara labelling of gamaka-laden singing needs annotated training data and context: a context-aware model reached a svara F1 of 84.9% on 2,077 expert annotations of two Bhairavi performances, up from 78.3% without context [P28]. One wrong label in six would flood a learner with false flags if every label were judged.
- Our baseline shows the same thing from the other side (section 9.1): judged on held notes, the rules almost never flag professionals (0.10 to 0.32 a minute), but they miss swaras sung in movement (Kalyani's M2 is held for 22 seconds in 221 minutes) and they misread a gamaka that pauses at a neighbouring position (Kharaharapriya's G2).

So the system keeps **two representations**: swaras only for held notes (where a "Melodyne blob" is trustworthy and the rules are explainable), and **the continuous contour** for everything in movement, judged by a learned model that never has to name each swara. A pretrained Carnatic encoder exists for exactly this: RISE, a raga-independent svara encoder trained contrastively on unannotated Carnatic pitch contours (MIT licence, weights released) [P29][T6]. Fine-tuned for svara labels it improves F1 on all seven ragas of the Carnatic Varnam set, and for phrase retrieval it reaches a mean average precision of 69.78% [P28][P29]. Generative models of the contour itself also exist (GaMaDHaNi, Hindustani, about 120 hours [P30]), and are a later option for richer likelihoods. (Tried, and dropped: in this task it did worse than a small model given swara position directly; section 10.3.)

### 7.1 The final design

```
singer ─► pitch tracker ─► cents above Sa ─┬─► held notes (≥ 0.15 s) ─► A. rules and intonation ────────────┐
          (benchmarked     (declared Sa,   │    as swaras                (profiles, measured positions)      │
           on your voice)   checked)       │                                                                 ├─► flags: time, swara,
                                           └─► contour windows ───────► B. raga contrast model ──────────────┤    type, and the raga
                                               (2–4 s, overlapping)       (chosen raga vs neighbours)        │    it sounds like
                                                                        C. novelty score (weak, never alone) ┘
the same contour is drawn for the singer on the swara grid (the "Melodyne" view), with flags on it
```

**A. Rules and intonation on held notes** (built; section 9). A held segment within 35 cents of a position the raga does not have is a hard flag; held swaras are compared with the raga's measured positions and spreads (section 9.2) for intonation; the profiles' soft rules (a long plain hold on R, G or D in Mayamalavagowla, a long P in Kalyani) are soft flags. Explainable, and nearly silent on correct singing.

**B. Raga contrast model on the continuous contour** (tested, sections 10.2–10.5). A small temporal CNN (TCN) over 3 s windows of cents above Sa, with swara position given explicitly, that scores each window for the 40 ragas in the data and for twenty single-swara mistakes of the four ragas (10.5). Its flag is the combined one of 10.5: drift into the chosen raga's neighbours, or one of its mistake classes; the single-neighbour score described next is the first version. For the chosen raga *r* and each neighbour *n*, the flag score is the log ratio log p(n | window) − log p(r | window). A window that every raga explains equally (one without M, say, for Kalyani against Sankarabharanam) scores zero, so nothing is flagged; a window whose M only Sankarabharanam explains scores high, and the flag names Sankarabharanam and the M. Training:

- **Correct singing of all 17 ragas** from CompMusic, labelled only by recording (no per-window labels needed), cross-validated with whole recordings held out.
- **Outlier exposure from synthetic edits**, for the gaps: a held or passing swara moved to its unused neighbour (keeping its gamaka shape), held notes detuned by 20 to 60 cents. Used as extra training, never as the only source, because of [P22].
- **Your correct singing**, so that your own gamakas count as correct.

The pretrained RISE encoder [P29], first planned here, was tried frozen and fine-tuned twice on a Colab T4, and dropped: it encodes a svara's shape independently of the raga, models given swara position directly named the raga as well or better at a fraction of the cost, and none of the RISE variants caught more than 14% of wrong swaras in movement (section 10.3).

**C. A novelty score**: how unexpected a window is under the chosen raga's model alone. It never flags by itself, because an alapana is meant to be new; it only raises the confidence of a flag from A or B.

All of this works on cents above Sa, so it is the same for any Sa (section 4).

**What it can be tested on before your recordings arrive.** Hold out whole CompMusic recordings: for Kalyani against Sankarabharanam, Mayamalavagowla against Kamavardhini and Kharaharapriya against Harikambhoji, do windows containing the differing swara score high, and windows without it score near zero? Then splice a Sankarabharanam phrase into a held-out Kalyani alapana at the same Sa and register, and check that the flag lands on it.

### 7.2 Using Hugging Face, within a T4

| Need | Hugging Face piece |
| --- | --- |
| Pitch model weights | RMVPE and CREPE weights on the Hub [T5]; `compiam` for FTANet-Carnatic |
| Contour encoder | RISE `encoder.pth` (MIT) [T6], fine-tuned on a Colab T4 by `research/conformance/colab_finetune_rise.ipynb`; tried and dropped (section 10.3) |
| Your recordings | A **private** dataset repo (`datasets` with the `Audio` feature), versioned, with labels as a sidecar column |
| Training | PyTorch with `accelerate` (fp16 on the T4); push checkpoints to a private model repo after each epoch, so a dropped Colab session loses nothing |
| Optional audio embeddings | `m-a-p/MERT-v1-95M` via `transformers`, for the later gamaka-style class only; not needed for classes 1–4 |
| Demo for a teacher | A private Gradio Space |
| Into Vocal Gym | Export the contrast model to ONNX and run it in the browser with `onnxruntime-web`, so recordings stay on the device, as with Voice Check |

Compute is not the constraint. Pitch extraction is a one-off pass over the audio, cached as small `.npy` files. The chosen models (the TCN, about 10⁵ parameters, and the histogram model) train on cached contour windows on a laptop CPU: about 21 minutes a fold for the TCN with outlier exposure (85 minutes for four folds, sharing the CPU), under a minute in all for the histogram; the chosen model (40 ragas, mistake classes) took 2 hours 39 minutes for four folds alone on the CPU, and about 45 minutes more to train the final model on every window. Only RISE (9.2 million parameters) needed the T4: 43 minutes for four folds at 8 epochs, 39 minutes for one fold at 25.

### 7.3 Evaluation

- Split by **session and by take**, never by random chunks of the same take (otherwise the model sees the same performance in train and test).
- Report frame F1 and event F1 with a 200 ms collar (comparable to [P7]), and recall for each error class.
- Report **false alarms per minute on correct alapana**, both yours and the professionals'. A coach that flags correct gamakas will not be trusted, so this is the number to protect.
- **Sa invariance test:** the same metrics on your takes in different Sa's should not differ.
- Proposed targets (goals, not results): hard errors held 250 ms or more, recall at least 0.9; false alarms at most 1 per minute of correct alapana.

### 7.4 Milestones

1. **Before any recording** (done, 3 December 2026; section 9): download the CompMusic features, extract the four ragas and their allied ragas, build the cents-and-segments pipeline and the rule detector, and measure its false alarms on professional singing.
2. **The raga contrast model on CompMusic alone** (done, 3 December 2026; section 10): five models, with and without outlier exposure, tested on the single-swara pairs and on swaras warped in movement. The TCN with outlier exposure is chosen; RISE is dropped.
3. **The pitch trackers** (done, 3 December 2026; section 10.4), and **Sing and see** in the app with YIN and the held-note rule.
4. **Beyond the named neighbour** (done, 3 December 2026; section 10.5): the "any other raga" flag tried and dropped; twenty mistake classes; the leave-one-raga-out test; all 40 ragas; the combined flag. The chosen model on all four folds, then trained on every window and saved with its thresholds, done 4 December 2026; also the stated Sa of the test audio checked, and a pretrained 150-raga classifier tried (section 10.7); and the whole chain run on real audio, with mistakes planted in it and thresholds recalibrated (section 10.8).
5. **First batch of your recordings: Mayamalavagowla and Mohanam** (chosen 3 December 2026: Mayamalavagowla is where learners start and the only one of the four with no trustworthy test audio elsewhere, Saraga having none; Mohanam's varjya mistakes are the easiest to hear and label): the pitch trackers on your voice; the rules and the contrast model on your correct singing (false alarms) and your deliberate mistakes (detection).
6. **Into the app** (the contrast model as ONNX), and a teacher's review of a sample of flags, which also gives a tolerance profile per teacher [P7]. The export and the engine's reading of the model are done (4 December 2026; section 10.10). On 9 December 2026 the team decided, for the Phase 2 demonstration, to put the model in the app as an experimental phrase check after one recording session, without the second session or the mistake labels of milestone 5 (section 10.11). The teacher's review is not started.

---

## 8. What to record, and how

Your recordings do three jobs: **your correct gamakas**, so the model learns they are not errors; the **pitch-tracker benchmark on your voice**; and a **small test set of real mistakes**. You do not need to sing every kind of error: the model learns the commonest ones from professionals singing the neighbouring ragas (section 7.0). Quality and labels matter more than hours.

For the first batch, Mayamalavagowla and Mohanam, the step-by-step version of this section is `research/conformance/recording-kit/README.md`: what to sing, the mistakes and their label codes (one file per raga, to copy into Audacity), naming, the sheet, and a checker to run after every session (`ingest_recordings.py`), which also tests the Sa written in the sheet against the singing.

### 8.1 Equipment and settings

- **Format:** WAV, 48 kHz (44.1 is fine), 24-bit (16 is fine), **mono**, uncompressed. No MP3, AAC or Opus, not even from a messaging app.
- **Microphone:** anything decent and the same one every time. A phone works if its recorder writes WAV and you **turn off noise suppression, automatic gain and voice enhancement**. Keep the mic 15–25 cm from your mouth, slightly off-axis, at the same position every take.
- **Room:** quiet, soft furnishings, no fan or air-conditioning noise, no reverberant bathroom acoustics.
- **Level:** peaks between −12 and −6 dBFS. Never clip. Do not normalise, compress, pitch-correct or denoise afterwards; send the raw files.
- **Drone:** for most takes, the tanpura **in earphones**, so the recording is your voice alone. For about one take in five, play it **through a speaker** in the room, as the app will, so the model learns to cope with it. Note the Sa of every take (name and Hz, for example "D, 293.66 Hz").
- **No other accompaniment:** no violin, mridangam or shruti box beyond the tanpura.
- Start each take with 3 seconds of silence (room noise), then sing. **Do not speak** in the takes; put the details in the file name and the sheet.

### 8.2 What to sing, per raga

| Take type | Content | Amount per raga | Notes |
| --- | --- | --- | --- |
| **Scale** | Arohana–avarohana, slow then medium, three times; then each swara held for about 3 s, plain | 2 takes | Gives clean intonation references for your voice |
| **Alapana (correct)** | Full alapanas of varied length (2 to 8 minutes) and shape: some staying in madhya, some exploring mandra and tara | **45–60 min** | The main material. Sing them as you would for a teacher |
| **Composition** | A geetham, varnam or kriti you know, or its pallavi and a few sangatis | 1–2 takes | Phrases in a fixed form, useful for testing |
| **Deliberate mistakes** | Alapana phrases with planted errors (list below), about one error every 15–30 s, the rest sung correctly | **about 10 min** | Only to test and set thresholds, so a few of each listed kind is enough. Label every planted error (section 8.3) |
| **Hard-but-correct** | Phrases with heavy gamaka that a naive detector might flag (for example Mayamalavagowla's G against a held M, Kharaharapriya's G2 swinging towards M, Kalyani's G oscillated to (m)g) | 5 min | Teaches the model what not to flag |
| **Other Sa** | Two of the correct alapanas again at a Sa about 2–3 semitones higher and lower than your usual | 2 takes | Tests that the model is Sa-independent |

Start with **Mayamalavagowla and Mohanam**: for each, 30 minutes correct and 5–10 minutes of mistakes, then build to the full amount before moving on to Kharaharapriya and Kalyani. Full target: about 1.25 hours per raga, about 5 hours in all, nearly all of it correct singing, recorded across several days (voices change from day to day, and the model should see that).

**Mistakes to plant** (from section 2.1):

- **Mayamalavagowla** (the first raga to record): M2 for M1, held and in passing (it then sounds like Kamavardhini); R2 for R1; D2 for D1; G2 for G3; N2 for N3; a long plain hold on G or D; a Sankarabharanam-style M–P gamaka. The five swara slips are the five mistake classes the model has for this raga (section 10.5), so each can be scored against what it was trained on.
- **Mohanam** (recorded first too): an M2 or N3 inserted in passing and held (towards Kalyani), and separately an M1 or N2; R1 for R2, G2 for G3, D1 for D2; a long stretch of plain, gamaka-less straight runs. R1, G2, M1, D1 and N2 are the model's five mistake classes for this raga (section 10.5); M2 and N3 are caught, if at all, as drift into Kalyani.
- **Kharaharapriya:** G3 for G2 (towards Harikambhoji); N3 for N2; M2 for M1; R1 or D1 slips. Sing some of them on its nyasa swaras R, G, D and N, where a held wrong note is most exposed.
- **Kalyani:** M1 for M2, held and in passing (towards Sankarabharanam), and Yamuna Kalyani's "G M1 R"; G2 or N2 slips; G held plain and long; staying long on P; S P S P alternation.
- **Intonation, in any raga:** a held swara deliberately about 25 cents and about 50 cents sharp or flat (note which).

Mix the sizes: some errors on a held note, some brief in passing, because the brief ones are the hard ones.

### 8.3 Labels

- **File names:** `raga_type_sa_take_date.wav`, for example `mohanam_alapana_D_t03_2026-12-08.wav`, `kalyani_mistakes_D_t01_2026-12-09.wav`.
- **A sheet** (CSV), one row per file: file, raga, take type, Sa name, Sa in Hz, drone (earphones or speaker), mic, notes.
- **Mistake labels** in Audacity: open the take, add a label track, select each error from start to end, and type a code, then export the labels (File → Export → Labels) as a `.txt` beside the WAV:

  | Code | Meaning | Example label |
  | --- | --- | --- |
  | `SW` | Wrong swarasthana | `SW M2 for M1` |
  | `VJ` | Varjya swara | `VJ N3` |
  | `IN` | Intonation | `IN G3 +50` |
  | `DR` | Allied-raga drift | `DR Purvikalyani` |
  | `GM` | Gamaka or nyasa style | `GM kampita G` |
  | `ACC` | An accidental slip you noticed in a "correct" take | `ACC D2 for D1` |

- Mark from the start of the wrong note to its end; a tolerance of a tenth of a second either side is fine.
- If a teacher can listen to 20–30 minutes and mark what they would correct, that gives a second opinion and a tolerance profile [P7].

### 8.4 Sharing and consent

Upload the WAVs, label files and the sheet to a private Hugging Face dataset repo, or a shared folder. They stay yours: decide now whether they may ever be released (for example as part of the planned Vocal Gym corpus) and under which licence, and write that in the sheet. One singer is enough to build and test the system, but not to show that it generalises; later, a few other singers (different voices, both sexes, different banis) should record the same protocol, at least for the test set.

---

## 9. First results: the rule baseline on CompMusic

Code and steps: `research/conformance/` (its README). Data: 204 CompMusic recordings, 12 in each of 17 ragas: the four, the three single-swara contrasts (Kamavardhini, Sankarabharanam, Harikambhoji), Kharaharapriya's janyas (Sri, Sriranjani, Madhyamavati, Ritigaula, Mukhari, Kapi) and Bilahari, Purvikalyani, Saveri and Gaula. They were read out of the features archive (218 MB of its 3.6 GB) and give about 2,540 minutes of voiced pitch once tani spans are removed. Each contour is converted to cents above the recording's own fine tonic, smoothed with a 5-frame median, and cut into held segments (within 30 cents of the running mean for at least 80 ms). A segment is flagged when it sits within 35 cents of a position the raga does not have; one further from every position is counted as ambiguous and not flagged. Run on 3 December 2026.

### 9.1 False alarms and detection

Flags per minute of voiced singing, held 0.15 s or more. Rows are the raga sung; columns are the rules checked. The diagonal (bold) is false alarms on correct professional singing.

| Sung \ Rules | Mayamalavagowla | Mohanam | Kharaharapriya | Kalyani |
| --- | --- | --- | --- | --- |
| **Mayamalavagowla** | **0.10** | 16.05 | 3.70 | 15.71 |
| **Mohanam** | 12.47 | **0.28** | 8.41 | 0.17 |
| **Kharaharapriya** | 31.77 | 9.99 | **0.32** | 9.97 |
| **Kalyani** | 7.36 | 4.18 | 9.06 | **0.21** |
| Kamavardhini (Mayamalavagowla with M2) | 1.29 | 5.78 | 9.08 | 3.38 |
| Sankarabharanam (Kalyani with M1) | 3.87 | 2.45 | 15.55 | 2.17 |
| Harikambhoji (Kharaharapriya with G3) | 20.41 | 3.00 | 9.54 | 2.86 |
| Sri | 15.60 | 4.79 | 0.36 | 4.74 |
| Sriranjani | 25.77 | 9.40 | 0.59 | 9.28 |
| Madhyamavati | 13.17 | 5.84 | 0.49 | 5.68 |
| Ritigaula | 23.67 | 28.25 | 0.32 | 28.22 |
| Mukhari | 21.69 | 9.39 | 3.31 | 9.33 |
| Kapi | 15.26 | 19.89 | 9.56 | 15.98 |
| Bilahari | 10.71 | 2.18 | 10.79 | 1.90 |
| Purvikalyani | 5.59 | 2.96 | 8.36 | 1.74 |
| Saveri | 0.12 | 4.46 | 4.70 | 4.42 |
| Gaula | 0.12 | 10.52 | 2.31 | 9.93 |

False alarms on each raga's own recordings, by minimum hold, and held segments between two positions (not flagged):

| Raga | ≥ 0.08 s | ≥ 0.15 s | ≥ 0.25 s | ≥ 0.40 s | Between positions, ≥ 0.15 s |
| --- | --- | --- | --- | --- | --- |
| Mayamalavagowla | 1.22 | 0.10 | 0.01 | 0.01 | 0.04 |
| Mohanam | 4.04 | 0.28 | 0.01 | 0.00 | 0.76 |
| Kharaharapriya | 2.15 | 0.32 | 0.09 | 0.05 | 0.38 |
| Kalyani | 2.85 | 0.21 | 0.04 | 0.01 | 0.21 |

What this shows:

- **Held-note rules are nearly silent on correct singing** from 0.15 s up: one false alarm every 3 to 10 minutes at 0.15 s, and for three of the four ragas one every 25 to 100 minutes at 0.25 s. They are spread across recordings, not caused by one bad file.
- **Kharaharapriya has the most false alarms, and they fall slowest with hold length** (0.05 a minute even at 0.40 s). Nearly all are held notes at the G3 position (18.4 s in total, against 2.2 s for the next cause). The contour shows why (`out/kharaharapriya_g3_flag.png`, Nedunuri Krishnamurthy, "Chakkani Raja", 762–782 s): its G2 is sung with a wide gamaka towards M, swinging between about 1,420 and 1,700 cents in the upper octave, and at 771.6 s it rests for a moment at 1,590 cents, the G3 position, before descending. A rule that sees only held notes calls that G3. **In Kharaharapriya, G2 against G3 cannot be decided from a single held point**; it needs the shape of the movement around it.
- The other false alarms: in Kalyani, mostly R2 sung flat (read as R1); in Mohanam, a held N3 (possibly D2 reaching up towards S, which its profile describes, S174) and G3 or D2 sung very flat (read as G2 and D1); in Mayamalavagowla, R1 sung sharp (read as R2).
- **The rules catch a foreign swara that professionals hold**: Mayamalavagowla's held M1 and D1 against Kalyani's rules (15.7 a minute), Harikambhoji's held G3 against Kharaharapriya's (9.5, against 0.32 false alarms).
- **They cannot see a wrong swara that is not held.** Two of the three single-swara contrasts are hardly separated: Kamavardhini against Mayamalavagowla's rules gives 1.29, and Sankarabharanam against Kalyani's gives 2.17, while Sankarabharanam against Kharaharapriya's gives 15.55. Professionals hold M1 often in Mayamalavagowla (480 s over the 12 recordings) and Sankarabharanam (118 s), but **hold M2 almost never: 52 s in Kamavardhini and 22 s in Kalyani over 221 minutes**. Kalyani's M2 lives inside movement, so a learner singing M1 for it in passing would mostly go unflagged. M1 against M2 in movement (Kalyani against Sankarabharanam, Mayamalavagowla against Kamavardhini) is the learned detector's first task, with G2 against G3 in Kharaharapriya's gamaka the second.
- **A raga whose swaras are a subset is invisible to swara rules**, as expected: Mohanam against Kalyani's rules gives 0.17, and Kharaharapriya's janyas Sri, Sriranjani, Madhyamavati and Ritigaula against Kharaharapriya's give 0.32 to 0.59, the false-alarm level. Those are not wrong swaras for a Kharaharapriya singer; whether a phrase drifted into Sri or Madhyamavati is a question for the phrase-level raga posterior (detector C). Mukhari (D1) and Kapi (G3, N3) are partly caught through their anya swaras.

### 9.2 Where the swaras sit

Duration-weighted median of held segments, in cents from the 12-tone position, with the interquartile range and total held time over the 12 recordings. These are now in the four ragas' profiles (`intonation`, swaras held 5 s or more in all) and shown in Sing and see beside each swara.

| Raga | S | R | G | M | P | D | N |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mayamalavagowla | −2 (894 s) | R1 −19 [−33, 0] (18 s) | G3 −5 [−15, +4] (112 s) | M1 −5 [−14, +3] (480 s) | +4 (750 s) | D1 −22 [−32, −6] (18 s) | N3 +24 [+14, +38] (12 s) |
| Mohanam | −2 (1,450 s) | R2 +2 [−7, +11] (234 s) | G3 −14 [−23, −8] (568 s) | — | −1 (898 s) | D2 −5 [−15, +5] (359 s) | — |
| Kharaharapriya | −1 (1,817 s) | R2 +2 [−5, +9] (1,502 s) | G2 −18 [−29, −7] (200 s) | M1 −6 [−14, 0] (339 s) | 0 (873 s) | D2 −6 [−14, +4] (1,203 s) | N2 −21 [−30, −11] (300 s) |
| Kalyani | −1 (1,633 s) | R2 +8 [0, +14] (398 s) | G3 −8 [−15, −1] (394 s) | M2 +15 [+2, +32] (22 s) | +1 (1,063 s) | D2 +4 [−4, +14] (95 s) | N3 +15 [+6, +23] (351 s) |

- The held swaras are not at equal-tempered positions, and not in the same place in every raga: G3 is 5 to 14 cents flat, Kharaharapriya's G2 and N2 about 20 cents flat, and N3 is sharp (15 to 24 cents) in both Mayamalavagowla and Kalyani. An intonation check must use these per-raga positions and spreads, not equal temperament.
- The held time agrees with the profiles. Kharaharapriya holds R and D for 25 and 20 minutes (its jiva and nyasa swaras are R, G, D and N, S52). Kalyani holds N3 for six minutes but M2 for 22 seconds (N "very prominent and often used as a nyasa", S143). Mayamalavagowla holds R, D and N for seconds in total but M for eight minutes (S40).
- **Kalyani's P rule** ("do not remain too long on panchamam", S133): its madhya P holds look like the other ragas' (median 0.16 s; 99% under 1.17 s, against 1.24 to 2.13 s in the other three; 1.4% over a second). A soft flag for a madhya P held past about 1.2 s matches what professionals do. These durations are lower bounds, because a long note with vibrato wider than 30 cents is split into several segments.

### 9.3 Next

- The rules are the explainable first layer: minimum hold 0.15 s, a 35-cent margin, the per-raga positions above for intonation, and the Kalyani P check as a soft flag. They are in the engine (`src/engine/pitch-track.js`, `readHeld`) and in the app (Sing and see).
- The raga contrast model for what the rules cannot see is tested in section 10.
- Kharaharapriya's profile should get sourced phrases and gamaka notes before the drift model is built, because its janyas are only separable at phrase level.

---

## 10. Second results: the learned contrast model, and the pitch trackers

Run on 3 December 2026, with no recordings of a learner: everything here is on professional concert data and on edits made to it. Code and steps: `research/conformance/` (its README, sections 5 and 6); results in `research/conformance/out/contrast2/` and `out/colab/` (not in git).

### 10.1 Set-up

- **Windows.** Every one of the 204 CompMusic recordings (17 ragas × 12) cut into 3 s windows of cents above its own tonic, at a 10 ms hop, kept when at least half voiced: 56,583 windows.
- **Cross-validation.** Four folds by whole recording (3 of each raga's 12 per fold), so every window is scored by a model that never heard that performance. The fine-tuned RISE with the stronger recipe, and a matching set of local models, were also run on fold 1 alone.
- **Models.** `hist`: a pitch-class histogram (20-cent bins) and logistic regression. `pos`: a small head on explicit swara position (cents in octaves, and the position in the octave and in the semitone as sine and cosine), averaged over 160 ms. `rise`: frozen RISE [P29] with the same position channels. `tcn`: a dilated CNN (5 layers, 64 channels) trained from scratch on the position channels, frame by frame. `riseft`: RISE fine-tuned end to end on a Colab T4. `+oe` is outlier exposure [P24]: warped windows of each chosen raga added to training, labelled as its neighbour (training recordings only).
- **When a swara is "sung".** A held note of 80 ms or more, or a turning point of the contour, inside the swara's region. A first version counted any 0.2 s spent in the region, which mostly caught glides from G to P passing through M; warping those changes a glide's speed, not a swara, so that test overstated the mistakes and was replaced.
- **Tests.** For each chosen raga *r* and its single-swara neighbour *n*, the flag score is log p(n | window) − log p(r | window). *Neighbour*: windows of *n* that sing the differing swara, against all correct windows of *r* (a professional singing "*r* with the wrong swara"). *In movement*: held-out windows of *r* that sing the swara without ever holding it 0.15 s (so the held-note rule cannot judge them), warped to the neighbour's position with the gamaka shape kept (for Kalyani, G3 and P stay where they are and 600 cents moves to 500). Detection is read at the threshold that flags 2% of correct windows, about 0.4 flags a minute of singing.

### 10.2 Results

All four folds. Ragas in the order Kalyani, Mayamalavagowla, Kharaharapriya, Mohanam (the in-movement test has no warp for Mohanam). Accuracy is among 17 ragas, on held-out recordings; a recording's raga is the one with the highest summed score over its windows.

| Model | Windows | Recordings | Neighbour: AUC | Neighbour: caught at 2% | In movement: AUC | In movement: caught at 2% |
| --- | --- | --- | --- | --- | --- | --- |
| hist | 38% | 86% | 0.86 / 0.96 / 0.91 / 0.90 | 32 / 45 / 44 / 41% | 0.57 / 0.92 / 0.61 | 3 / 43 / 3% |
| pos | 38% | 93% | 0.87 / 0.90 / 0.89 / 0.92 | 34 / 23 / 41 / 50% | 0.51 / 0.56 / 0.58 | 2 / 3 / 4% |
| rise (frozen, with position) | 34% | 89% | 0.84 / 0.88 / 0.87 / 0.90 | 25 / 16 / 35 / 46% | 0.51 / 0.55 / 0.58 | 2 / 3 / 3% |
| riseft (8 epochs, Colab) | 24% | 82% | 0.79 / 0.78 / 0.81 / 0.83 | 23 / 8 / 20 / 33% | 0.52 / 0.55 / 0.58 | 3 / 4 / 5% |
| hist+oe | 36% | 83% | 0.82 / 0.95 / 0.86 / 0.90 | 27 / 49 / 40 / 41% | 0.70 / 0.94 / 0.79 | 13 / 66 / 19% |
| pos+oe | 37% | 92% | 0.83 / 0.89 / 0.85 / 0.92 | 29 / 28 / 39 / 50% | 0.57 / 0.68 / 0.62 | 4 / 10 / 5% |
| **tcn+oe** | **52%** | **98%** | **0.90 / 0.97 / 0.91 / 0.96** | **51 / 71 / 52 / 70%** | 0.74 / 0.92 / 0.76 | 20 / 58 / 15% |

Fold 1 only, to compare with RISE fine-tuned by the stronger recipe (25 epochs, the encoder at half the head's rate, its pitch channel spread over ±2,400 cents instead of ±4,200, with outlier exposure):

| Model (fold 1) | Windows | Recordings | Neighbour: caught at 2% | In movement: AUC | In movement: caught at 2% |
| --- | --- | --- | --- | --- | --- |
| riseft, stronger recipe, +oe | 36% | 90% | 37 / 38 / 40 / 52% | 0.59 / 0.67 / 0.59 | 3 / 14 / 5% |
| hist+oe | 38% | 82% | 41 / 69 / 44 / 45% | 0.74 / 0.96 / 0.80 | 19 / 78 / 20% |
| pos+oe | 38% | 90% | 39 / 61 / 45 / 57% | 0.58 / 0.70 / 0.61 | 3 / 13 / 6% |
| **tcn+oe** | **54%** | **96%** | **57 / 78 / 54 / 82%** | 0.77 / 0.94 / 0.79 | **24** / 63 / 18% |

### 10.3 What this shows

- **Outlier exposure is the largest single gain.** Showing the model warped examples of the mistake lifts detection in movement for the histogram from 3 / 43 / 3% to 13 / 66 / 19%, and makes the TCN the best model overall. It is the "show it some outliers" result of [P24], here with outliers made from correct professional singing.
- **The TCN with outlier exposure is the model to carry forward.** It names the raga of 98% of held-out recordings, and catches 51–71% of a neighbour raga's windows that sing the differing swara, at 2% false flags. The histogram with outlier exposure is its simple, explainable backup: weaker at telling ragas apart, as good or better on wrong swaras in movement.
- **A wrong swara sung only in passing is still the hard case** for Kalyani and Kharaharapriya: 13–20% caught at 2% false flags. Mayamalavagowla's is easier (58–78%), because its M is a plain note even when brief. A 3 s window over 17 ragas dilutes the evidence of one fleeting swara; a detector for each pair, and real examples of the mistake from a learner (section 8), are the next steps.
- **RISE does not suit this task.** Its frozen embedding names the raga of 9.5% of windows in a linear probe (chance is 5.9%), against 41% for the histogram on the same windows: it is built to encode a svara's shape independently of the raga [P29], and its input scaling makes a 100-cent difference about 1% of the range. Fine-tuned for 8 epochs it under-trained (training loss about 2.14 and still falling, against 1.6–1.8 for the small heads), so a stronger recipe was tried; it reaches 90% of recordings on fold 1 but still catches only 3–14% of wrong swaras in movement, against 15–78% for the TCN and the histogram. RISE has had a fair trial and is dropped; no GPU is needed for the models chosen.

### 10.4 The pitch trackers

Saraga-Carnatic-Melody-Synth [D2], 60 excerpts of 30 s from its five test artists, with exactly known pitch, in three conditions: *mixture*, as published (resynthesised voice with its concert accompaniment); *clean*, a synthetic solo voice on the same pitch over a synthetic tanpura 10 dB below it (a drone reaching the microphone from a speaker); *solo*, the same voice with no drone (singing with the drone in earphones). The synthetic voice measures pitch following, not robustness to timbre. CREPE full was left out: far too slow on a laptop CPU.

| Condition | Tracker | Within 50 cents | Within 25 cents | Held notes: median error | Held: 95th percentile | Held: share over 35 cents | Gamaka: median error | Time per second of audio |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| solo | RMVPE | 97.9% | 96.9% | 2.2 c | 6.4 c | 0% | 2.6 c | 0.059 s |
| solo | PESTO | 97.9% | 95.4% | 7.7 c | 17.1 c | 0% | 9.2 c | 0.247 s |
| solo | CREPE tiny | 93.1% | 83.4% | 4.2 c | 11.1 c | 0% | 13.4 c | 0.353 s |
| solo | SwiftF0 | 97.6% | 95.7% | 2.1 c | 6.0 c | 0% | 4.7 c | 0.012 s |
| solo | YIN (the app's) | 93.8% | 86.1% | **1.7 c** | **5.4 c** | **0%** | 12.4 c | 0.038 s |
| clean | RMVPE | 97.3% | 95.2% | 2.1 c | 5.9 c | 0% | 4.3 c | 0.069 s |
| clean | SwiftF0 | 93.0% | 91.0% | 3.4 c | 10.1 c | 0.5% | 5.7 c | 0.013 s |
| clean | YIN (the app's) | 81.2% | 73.6% | **50.2 c** | **972 c** | **20.5%** | 14.5 c | 0.039 s |
| mixture | RMVPE | 92.5% | 88.0% | 5.4 c | 76.4 c | 1.8% | 8.0 c | 0.068 s |
| mixture | YIN (the app's) | 59.8% | 51.8% | 175 c | 1622 c | 35.9% | 84.5 c | 0.037 s |

(PESTO and CREPE tiny in the clean and mixture conditions, and SwiftF0 in the mixture, are in `out/pitch_bench.json`. In the clean condition they hold up with the drone, unlike YIN: PESTO 97.8% within 50 cents (held notes: median 7.9 c, none over 35 cents), CREPE tiny 91.4% (4.4 c, 0.3%). In the mixture they sit between RMVPE and YIN: PESTO 86.2%, CREPE tiny 83.5%, SwiftF0 86.4% within 50 cents, with 4–6% of held notes over 35 cents.)

- **With the drone in earphones, YIN is as good as the neural trackers on held notes**, which are what the rules judge: median error 1.7 cents and none beyond the 35-cent margin. It follows fast gamaka less closely (12 cents against RMVPE's 2.6), which matters only for the learned model.
- **With the drone in the microphone, YIN fails**: a fifth of held notes are off by more than 35 cents, and 4.6% of all frames by an octave. A tracker that assumes one periodic source cannot ignore a tanpura 10 dB down.
- **Measured again with the bridge (section 10.14).** The table above is the tracker before it: 50 ms windows and the strict threshold alone, which kept only 65% of the voiced frames in the solo condition (a measure not shown here until then). With 30 ms windows and the bridge: 88%, within 25 cents 93.1%, gamaka median error 8.1 cents, and held notes as before.
- **So the app keeps YIN, dependency-free, and asks for earphones**; Sing and see says so and labels its drone switch "Drone, in earphones". If singing without earphones must be supported, SwiftF0 (MIT, a 135 KB ONNX model, the fastest here) is the replacement, at the cost of the app's first library (onnxruntime-web).
- **For research, and for your recordings, RMVPE**: the most accurate in every condition, including over accompaniment.

### 10.5 Beyond the named neighbour: mistake classes, unseen ragas, 40 ragas, and one combined flag

A flag that compares the chosen raga with one named neighbour misses a mistake that sounds like neither. Four experiments, on fold 1 with the TCN unless stated (`contrast.py --subst`, `--exclude`, `--folds-from`; `rescore.py`; `combine.py`), asked how to catch any likely mistake. Detection is at 2% false flags on correct singing throughout.

1. **"Any other raga" does not work as a flag.** Scoring the chosen raga against the best of all other ragas, instead of one neighbour, cuts detection of a neighbour's windows (TCN with outlier exposure, all folds) from 51 / 71 / 52 / 70% to 10 / 42 / 30 / 59% (Kalyani, Mayamalavagowla, Kharaharapriya, Mohanam). Most correct windows sing only swaras the raga shares with others (Kalyani with Sankarabharanam, Bilahari, Harikambhoji), so another raga is nearly always as plausible and correct singing scores high too. Requiring a foreign swara at a held note or turning point does not rescue it: 73–93% of correct windows contain one, because gamakas turn near almost every position. A model asked "which raga" does not learn "outside this raga".
2. **Mistake classes.** A class for every single-swara mistake in the four ragas: one of the raga's swaras (from its profile; never S or P) moved a semitone to a position the raga does not use, its neighbours held so the gamaka keeps its shape. Twenty classes (five a raga), trained on warped correct singing. The mistake score is the best of the chosen raga's mistake classes against the raga itself. On held-out singing warped to each mistake, sung only in movement, it catches 22–77% (mean 52%), and when it flags it names the right swara 93–100% of the time. The extra classes also sharpen the named-neighbour score (68 / 81 / 59 / 82%, against 57 / 78 / 54 / 82% with outlier exposure alone). But the mistake score barely recognises *real* singing of a neighbour: 4 / 14 / 33 / 3% of its windows. A real Sankarabharanam phrase is not Kalyani with its M bent; synthetic mistakes teach the synthetic mistake [P22].
3. **Leave one raga out.** Training without Sankarabharanam, Kamavardhini and Harikambhoji, and then scoring their real phrases as if a singer of Kalyani, Mayamalavagowla or Kharaharapriya sang them:

   | Neighbour's real phrases (as if sung in…) | Neighbour seen in training | Unseen, its mistake class kept | Unseen, and its mistake class removed |
   | --- | --- | --- | --- |
   | Sankarabharanam (Kalyani) | 68% | 4% | 3% |
   | Kamavardhini (Mayamalavagowla) | 81% | 11% | 2% |
   | Harikambhoji (Kharaharapriya) | 59% | 31% | 2% |

   A drift that resembles nothing the model was trained on is caught at chance (the 2% of correct singing it flags anyway). **What the model has not seen, it does not catch**: every likely mistake has to be shown, ideally as real singing of the raga it drifts into, at least as a mistake class. The held-note rule is the one part that needs no examples.
4. **Forty ragas.** All 480 CompMusic recordings (116,232 windows), tested on the same fold-1 recordings as the 17-raga model. On the four ragas' own tests it is about the same (named neighbours 69 / 84 / 60 / 83%; wrong swaras in movement, mean 54%), while naming the raga of 93% of recordings among 40. Its gain is on real drift into ragas it now knows better, below.

**The combined flag.** A window is flagged when either the neighbour score (the best of the chosen raga's neighbours: the allied ragas its profile names that are in the data, and the ragas one swara away or its parent; `NEIGHBOURS` in `contrast.py`) or the mistake score passes its threshold. Both thresholds sit at the same quantile of correct singing, chosen so that together they flag 2% of it (measured 1.9–2.0%). Forty-raga TCN with mistake classes, fold 1:

| Raga | Real drift into a neighbour, caught | A wrong swara sung only in movement, caught |
| --- | --- | --- |
| Kalyani | Sankarabharanam 51% | R1 57%, G2 36%, M1 20%, D1 72%, N2 33% |
| Mayamalavagowla | Kamavardhini 58%, Saveri 36% | R2 27%, G2 41%, M2 62%, D2 25%, N2 29% |
| Mohanam | Kalyani 64%, Madhyamavati 58%, Harikambhoji 38%, Bilahari 26% | R1 70%, G2 45%, M1 53%, D1 71%, N2 61% |
| Kharaharapriya | Harikambhoji 30%, Sri 29%, Kapi 29%, Madhyamavati 27%, Ritigaula 21%, Sriranjani 15%, Mukhari 12% | R1 67%, G3 18%, M2 49%, D1 75%, N3 43% |

The two scores cover each other: alone, the neighbour score catches 1–5% of most single wrong swaras, and the mistake score 1–18% of most real drifts (Madhyamavati in Mohanam, 40%, is the exception). Sharing the budget costs a few points on each side (Sankarabharanam drift 59% → 51%, Kalyani's R1 64% → 57%). Against the 17-raga model, the 40-raga one catches more real drift (Mohanam into Harikambhoji 22% → 38%, Bilahari 16% → 26%, Kalyani 57% → 64%; Kharaharapriya's janyas a few points each) and about the same share of wrong swaras. The neighbour windows here are all of each neighbour's windows, not only those that sing the differing swara, so the numbers are lower than in 10.2. Two Mohanam mistakes, M2 and N3, have no mistake class (no Mohanam swara a semitone away but P); they are covered by the real Kalyani windows.

Still weak: Kalyani's M1 and Kharaharapriya's G3 sung in passing (about 20%), and drift into Kharaharapriya's janyas, which share its swaras (12–30%). Everything here is professional singing with synthetic mistakes; a learner's real mistakes are the test still to come.

**All four folds** (4 December 2026; `contrast.py out/windows40.npz … --models tcn --subst --folds-from out/windows3s.npz --final`, then `combine.py`). Every one of the 480 recordings scored by a model that never heard it; the raga of 92% of recordings named among 40. The combined flag, at 2% false flags:

| Raga | Real drift into a neighbour, caught | A wrong swara sung only in movement, caught |
| --- | --- | --- |
| Kalyani | Sankarabharanam 41% | R1 48%, G2 28%, M1 13%, D1 59%, N2 27% |
| Mayamalavagowla | Kamavardhini 45%, Saveri 21% | R2 14%, G2 22%, M2 55%, D2 12%, N2 19% |
| Mohanam | Kalyani 53%, Madhyamavati 52%, Harikambhoji 28%, Bilahari 17% | R1 67%, G2 42%, M1 52%, D1 74%, N2 54% |
| Kharaharapriya | Kapi 40%, Harikambhoji 32%, Ritigaula 25%, Madhyamavati 24%, Mukhari 23%, Sri 19%, Sriranjani 15% | R1 61%, G3 16%, M2 47%, D1 70%, N3 43% |

Fold 1 was a kind fold: over all four, the named-neighbour score alone catches 59 / 71 / 62 / 75% of the windows that sing the differing swara (Kalyani, Mayamalavagowla, Kharaharapriya, Mohanam; fold 1: 69 / 84 / 60 / 83%), and the mistake score alone a mean of 48% of wrong swaras in movement (fold 1: 54%). The combined flag loses 5–17 points against fold 1 on most entries; Kharaharapriya's janyas are the exception, about level. **Mayamalavagowla is the weakest of the four on wrong swaras** (12–22% except M2), with fewer windows than the others (2,580 correct, against 4,089–6,320): its 12 recordings are the least singing of the four. Mohanam is the strongest. That makes Mayamalavagowla the raga where the singer's correct takes should help most. The saved model is `out/contrast2/model_tcn+sub[40].pt` (not in git), with the thresholds of these folds.

### 10.6 Decisions, and what is next

- **Kept:** the held-note rules (section 9); as the contrast model, the TCN trained on all 40 CompMusic ragas with the twenty mistake classes, read through the combined flag (10.5), in research only until it holds up on the singer's own sessions (10.8); the histogram model as its simple backup; YIN in the app with earphones; RMVPE for research. **Dropped:** RISE, and the "any other raga" flag.
- **Built from this** (in the app): Sing and see (`#/sing`), the singer's line drawn on the raga's swaras with the held-note rule; `src/engine/pitch-track.js`.
- **Next, without recordings:** making the model hold up on other singers (10.8): its experiments, judged now also on the real audio of 10.8 at thresholds set on other clips, not only on CompMusic's folds; the experiments a GPU makes quick (longer and wider training, 2 s and 4 s windows, one detector per raga pair, CREPE full in the pitch benchmark), each on fold 1 first against the fold-1 numbers above; more neighbours where the data has them; for Kharaharapriya's janyas, sourced phrases in its profile.
- **Next, with your recordings** (section 8; Mayamalavagowla and Mohanam first): the real test. Correct alapanas measure false alarms on a learner's voice; deliberate mistakes measure detection; both set the thresholds. Then RMVPE's contours of your voice against YIN's, to size the gap between the research pipeline and the app, and the saved model fine-tuned on your correct takes, tested on sessions it never saw.

### 10.7 Checks on real audio: the stated Sa, and a pretrained 150-raga classifier

Two checks on audio rather than CompMusic's contours, run 3–4 December 2026. The audio: the opening minutes (the first 8 MB of each MP3) of the 33 Saraga 1.5 recordings in the four ragas and their neighbours, 21 with an isolated vocal track (`fetch_saraga_audio.py`), and the 3,891 Hugging Face clips of [D8] (`extract_hf_clips.py`), the only real audio of Mayamalavagowla found, since Saraga has none. Both are for testing only: Saraga is non-commercial, and the clips state no licence.

**The stated Sa** (`verify_tonic.py`). Each recording's pitch, by RMVPE on the vocal track where there is one, is turned into cents above its stated Sa and cut into held notes; the test is how much held time falls within 35 cents of the raga's own swaras (from its profile), against the same with the Sa moved by each of the other eleven semitones. A recording is suspect when another Sa fits the raga by more than 0.05. (Held time on S and P alone is not a test: ragas that dwell on M or R, such as Harikambhoji and Kharaharapriya, then prefer a Sa a fourth away.)

| Source | Checked | Stated Sa confirmed | Suspect | Fit under the stated Sa (median by raga) | Sung Sa against stated (median by raga) |
| --- | --- | --- | --- | --- | --- |
| Saraga (`.ctonic.txt`) | 27 of 33 (6 in ragas with no profile) | 23 | 4 | 0.77–0.93 | 3–9 cents |
| Hugging Face (`shruti_hz`), 25 clips of each raga with a profile | 100 (Kalyani, Kharaharapriya, Mayamalavagowla, Thodi) | 95 | 5 | 0.86–0.92 | 7–12 cents |

All 25 Mayamalavagowla clips are confirmed. The suspects: two Sriranjani recordings in Saraga, with no held note near the stated Sa at all (the Sa is very likely wrong), a Kalyani and a Sankarabharanam whose stated Sa is held in tune but fits the raga worse than a Sa a fourth away (most likely an opening in another raga), and two Kharaharapriya and three Thodi clips. They are left out of any evaluation. Where the stated Sa is right, it is within about 10 cents of the sung one, so a Sa the singer declares to the app, checked this way, is enough (section 4).

**A pretrained 150-raga classifier** (`raga150_check.py`). `jeevster/carnatic-raga-classifier` [T7] is a ResNet on raw 8 kHz audio in 30 s clips, which its author reports training on more than 10,000 hours of concerts; it states no licence. Loaded as weights only, it was asked to name the raga of clips of 30, 10 and 5 s, and to tell each of the four ragas from its neighbours (the log ratio of 10.1, at 2% false flags):

| Clips | 30 s: right raga first (in top 5) | 10 s | 5 s |
| --- | --- | --- | --- |
| Saraga, vocal track (21 recordings) | 83% (94%) | 49% (78%) | 19% (50%) |
| Saraga, full mix (33 recordings) | 90% (95%) | 57% (85%) | 26% (59%) |
| Hugging Face, 120 clips of each of 8 ragas | 76% (90%)* | 52% (80%) | 18% (50%) |

\* The clips are 20 s, so each is scored whole, padded as its author's app pads.

On whole 30 s clips it is strong, and tells most pairs apart (vocal track: Mohanam from Kalyani, 97% of Kalyani clips caught; Kharaharapriya from Harikambhoji, 97%; Kalyani from Sankarabharanam, 67%, on only 3 clips). On 5 s, about the span of a mistake, it names the raga of one clip in five, and catches 14–85% of a neighbour's clips (vocal track). Saraga's concerts may also be in its training data, which would flatter all of this. **Not used in the coach**: it names the raga of a long stretch, not the moment that leaves it, and has no licence. With its author's permission it could later confirm the raga of a whole take. On all 708 Mayamalavagowla clips alone (`--labels`): right first on 74% of 30 s clips, 40% of 10 s and 7% of 5 s. Mistaken at 30 s mostly for Kamavardhini (37 clips) and Saveri (24), the neighbours the coach watches; at 5 s mostly for Bowli, Khamas, Ahiri and Gowla.

### 10.8 The whole chain on real audio: what carries over

Everything before this section scored CompMusic's own contours. Here the coach hears sound, as it will in use (`evaluate_singer.py`, 4 December 2026): pitch by RMVPE and by YIN (the app's tracker, the drone not in earphones in these recordings), cents above the take's stated Sa (moved by whole octaves to where CompMusic's singing sits; most of the Hugging Face clips state a Sa an octave above the singer's), then the held-note rule and the model's combined flag at the thresholds of 10.5, in 3 s windows every second. Takes whose stated Sa fails the check of 10.7 are left out. The audio: the Saraga recordings of 10.7 in the four ragas (the vocal track where there is one), and 200 Hugging Face clips of each of Mayamalavagowla, Kalyani and Kharaharapriya.

**False flags on correct singing** (RMVPE; flags a minute of singing, and the share of windows the model flags, against its 2% budget):

| Audio | Rule | Model | Windows flagged |
| --- | --- | --- | --- |
| Mayamalavagowla, Hugging Face (60 min sung) | **0.12** | 2.30 | 7.1% |
| Kalyani, Hugging Face (63 min) | 0.51 | 1.21 | 3.5% |
| Kharaharapriya, Hugging Face (53 min) | 1.27 | 2.07 | 7.7% |
| Mohanam, Saraga (19 min) | 0.64 | 0.75 | 1.9% |
| Kalyani, Saraga (18 min) | 0.99 | 1.82 | 6.1% |
| Kharaharapriya, Saraga (13 min) | 0.68 | 1.65 | 5.9% |

On correct Mayamalavagowla, 128 of the model's 145 flags say "drifting into Saveri" (75) or "Kamavardhini" (53); its mistake classes fire 10 times in an hour. Saveri uses Mayamalavagowla's own swaras, so that flag judges phrasing, and a phrasing threshold set on 12 concerts does not hold for other singers.

**Mistakes planted in real audio** (`plant_mistakes.py`): in 181 Mayamalavagowla clips, 332 stretches of 0.3–1.5 s that stay in one swara's region were pitch-shifted by the semitone of one of its mistake classes, each confirmed by tracking the result again (13 dropped). The share caught (a flag within 0.5 s), RMVPE, CompMusic thresholds:

| Mayamalavagowla | Held: rule | Held: model | Held: either (names the swara) | Moving: either |
| --- | --- | --- | --- | --- |
| M2 for M1 (175 held, 7 moving) | 90% | 26% | 93% (90%) | 5 of 7 |
| G2 for G3 (53, 22) | 77% | 36% | 92% (81%) | 36% |
| N2 for N3 (20, 8) | 80% | 35% | 85% (80%) | 5 of 8 |
| R2 for R1 (13, 13) | 62% | 31% | 77% (62%) | 62% |
| D2 for D1 (6, 15) | 5 of 6 | 1 of 6 | 5 of 6 | 53% |

In the two Saraga Mohanam recordings with a vocal track (75 planted, 8.5 minutes): held, 80–100% caught by either flag (R1 for R2 92%, G2 100%, M1 82%, D1 80%, N2 88%), the model alone 45–100%; moving, R1 2 of 2, G2 and M1 1 of 4 each, D1 4 of 7, N2 3 of 6. One of the two (Mati Matiki) was in the model's training, which flatters its share.

**Not the pitch tracker** (`compare_pitch_sources.py`). For the Saraga recordings that are also in CompMusic, the same performance through both pitch sources, aligned in time (the two files can start up to 1.3 s apart), with the same Sa: on the vocal track RMVPE agrees with CompMusic's contour within 50 cents on 79–97% of the frames both call voiced (59–65% on two recordings, with up to 12% an octave apart), and the model's flagged windows rise only from 0.0–0.6% to 0.6–1.2% (recordings it trained on). On the full mix, with violin, RMVPE agrees less (51–97%, up to 30% an octave apart) and one Kalyani recording rose to 14.6%. One Kharaharapriya file could not be aligned (the two datasets hold different parts of it) and is left out.

**New thresholds on correct singing of the same kind** (`--calibrate`). Set on 200 other correct Mayamalavagowla clips, at the same 2% of windows: on 150 further correct clips the model's false flags fall from 2.29 to 1.01 a minute (windows flagged 6.9% → 2.5%), but it then catches 0–28% of the planted held mistakes and 0–14% of the moving ones, and rule and model together catch about what the rule catches alone (10–15 points more on three of the ten kinds: D2 in passing, G2 and R2 held).

**YIN with the drone in the recording** hears a third of the singing RMVPE hears (22 against 60 minutes on the Mayamalavagowla clips) and catches 8–67% of the held planted mistakes (M2 42%) and almost none in movement: the earphones of 10.4 are required, not advised.

**What this shows.**

- **The held-note rule carries over to real audio.** On Mayamalavagowla it flags correct singing 0.1–0.2 times a minute and catches 62–90% of held wrong swaras, naming them; 27–71% of those sung in passing. Across the other sources it flags 0.5–1.3 times a minute.
- **The contrast model does not yet carry over to other singers.** At CompMusic's thresholds it flags correct singing two to four times its budget; at thresholds set on other singing it adds little to the rule on planted mistakes. The pitch tracker is not the cause. The likely causes are the singers and recordings: 12 concerts a raga are too few to cover how other people sing, and a 3 s window's phrasing (Saveri against Mayamalavagowla) is the first thing to differ.
- Caveats: the Hugging Face clips are of unknown source and singers, perhaps students, so some "false" flags may be real slips; a planted mistake is a shifted right note, not a real wrong one; and part of the Saraga audio was in the model's training.

**Decisions.** Sing and see keeps the held-note rule alone (see also 10.9). The model stays in research until it is calibrated and fine-tuned on the singer's correct takes and tested on sessions it never saw (the GPU teammate's fine-tuning, and `--calibrate` on the singer's takes); that test, not CompMusic's, decides whether it reaches the app. Recording advice is unchanged, and the earphones rule is now measured on real audio.

### 10.9 Two follow-ups: same-swara neighbours, and a rule for swaras touched in passing

Both measured on the Mayamalavagowla clips of 10.8, with the calibration clips (200), the held-out correct clips (150) and the planted test set (181 clips, 332 mistakes) kept apart, as there; plus a second planted set made from the calibration clips (`data/planted_calib`, 252 mistakes) for tuning. RMVPE throughout.

**Same-swara neighbours out of the flag** (`combine.py --swara-neighbours`). A neighbour that uses only the chosen raga's own swaras (Saveri for Mayamalavagowla; Sri, Sriranjani and Madhyamavati for Kharaharapriya) differs only in phrasing, the flag that did not carry over. Read without them (no retraining: the neighbours only choose which scores the flag reads), on CompMusic the Mayamalavagowla flag catches 7% of Saveri's windows instead of 21%, and Kamavardhini 50% instead of 45%; Kharaharapriya's janyas fall to 8–10%. On real audio:

| Mayamalavagowla, the model's flag | All neighbours | Without same-swara neighbours |
| --- | --- | --- |
| False flags on held-out correct clips, CompMusic thresholds | 2.29 a minute | 2.00 |
| The same, thresholds set on the calibration clips | 1.01 a minute (2.5% of windows) | 0.88 (2.1%) |
| Planted wrong swaras in passing, rule and model together, set thresholds | D2 40%, G2 27%, N2 38%, R2 38% | D2 40%, G2 36%, N2 62%, R2 38% |

A small gain, on small samples (8–22 mistakes a kind); on Kharaharapriya's clips false flags do not change (2.07 and 2.00 a minute), since its come from the mistake classes, not the neighbours. Kept as an option, used for Mayamalavagowla.

**The turning-point rule** (`evaluate_singer.py --turn`, tuned by `tune_turns.py`). The held-note rule sees a wrong swara only when it is held 0.15 s. A gamaka's turns are where the voice stops for a moment: the rule finds each turn of the contour (the pitch moves away by at least `prominence` cents on both sides within 0.3 s), measures how long the voice sits within 20 cents of it, and flags a turn that sits `dwell` seconds or more (less than a held note) within `margin` cents of a swara the raga does not use. 120 settings were tried on the tuning sets only; at 0.25 false flags a minute (about what the held-note rule costs) the best is a dwell of 0.10 s, a margin of 25 cents and a prominence of 40 cents, which on the tuning set lifts wrong swaras caught in passing from 27% (held-note rule alone) to 42%. Then once on the test sets:

| Mayamalavagowla, test sets | Held-note rule | With the turning-point rule |
| --- | --- | --- |
| False flags on held-out correct clips | 0.11 a minute | 0.29 (the turn rule 0.18) |
| Planted wrong swaras in passing (65) | 35% | 45% (D2 33%, G2 32%, M2 5 of 7, N2 5 of 8, R2 54%) |
| Planted wrong swaras held (267) | 85% | 89% |

It holds up on Mayamalavagowla. It does not carry to the other ragas as tuned: on Mohanam (Saraga) it flags correct singing 0.86 times a minute and on Kalyani 0.45, almost all just below a swara the raga uses (G2 under G3, N2 under N3, M1 under M2): the lower turn of a correct gamaka that dips beneath its swara. In Mayamalavagowla G oscillates against M above it (its profile), so its lower turns do not fall there. So the rule is raga-specific: it runs only for the ragas it was tuned on (`TURN["ragas"]`, Mayamalavagowla), and each further raga needs its own tuning, ideally on the singer's takes. It stays in research until it is tested on the singer's Mayamalavagowla with YIN, the app's tracker.

### 10.10 The model ready for the device, not yet in the app

So that the model can later run where the sound is, on the singer's device, its two halves are ready and checked against the research code:

- **The export** (`research/conformance/export_onnx.py`). The final model with its log-softmax, as ONNX (opset 17, 346 KB): input `pos`, a batch of 6 × 300 windows; output `logp`, the 40 ragas then the 20 mistake classes. On 256 windows of the four ragas it matches PyTorch to within 1e-5 in log-probability, with the same top class on every one. Beside it, `raga-coach.json` holds what is needed to read it: the classes, the windowing, and for each of the four ragas its thresholds and the neighbours its flag reads (Mayamalavagowla's without Saveri, section 10.9). `--combine` takes a singer's calibrated thresholds (`evaluate_singer.py --calibrate`) in place of CompMusic's.
- **The reading, in the engine** (`src/engine/conformance-model.js`, dependency-free like the rest of the engine). Everything around the model: tracker frames onto the 10 ms grid, the octave shift (rounding halves to even, as numpy does), the 3 s windows every second, the six input channels, and the combined flag with its merging and naming of flags. `test/conformance-model.test.js` checks each step against the research code's own output on a real Mayamalavagowla contour sung an octave low, with M1 warped to M2 in one window and a gap (`export_onnx.py --fixture`): the same grid, windows and flags, and the input within 1e-4. The planted M2 is flagged and named.

The model is not run by the app. It waits for the singer's takes: calibration and fine-tuning on them, and a test on sessions it never saw (10.8). Running it in a browser would also add the app's first library (`onnxruntime-web`), a decision for the team. The legacy TorchScript exporter is used; PyTorch now prefers its newer exporter, which needs `onnxscript`.

---

### 10.11 One singer's session, and the model in the app

**The session.** On 9 December 2026 the singer recorded Mayamalavagowla to the protocol of section 8, on a phone voice recorder with the drone in earphones: the scale (5.0 minutes), an alapana (12.1 minutes), two compositions (Meru Samana, 1.5 minutes; Tulasi Dala, 1.3 minutes) and a take with deliberate mistakes. The drone app was set to C, but every take measured C# (138.9–142.5 Hz by `ingest_recordings.py`), so C# was used with each take's measured Sa. Tulasi Dala's Sa is marked suspect. The files were converted from m4a. They are not shared and not in git.

**The correct takes, scored** (`evaluate_singer.py`, all four; RMVPE, with YIN in brackets; 15.8 (12.6) voiced minutes):

| | False flags a minute |
| --- | --- |
| Held-note rule | 0.76 (0.87); 0.34 without the suspect Tulasi Dala take |
| Turning-point rule | 0.38 (0.48) |
| Model, at CompMusic's thresholds | 3.99 (4.29), mostly drift towards Kamavardhini |

The held-note rule carries over to this singer about as it did to the clips of section 10.8. The model, as before, over-flags another voice.

**Calibration.** Mayamalavagowla's thresholds were set on the YIN contours of these four takes (`--calibrate`, 2% of their windows): neighbour 3.99, mistake 4.33, with Kamavardhini (mela51) as the flag neighbour (`out/calib_day1_yin.json`). Since the bridge (section 10.14) they are set again on the new tracker's contours of the same takes: neighbour 6.14, mistake 4.63, on 1013 windows; the first ones are kept as `out/calib_day1_yin_before-bridge.json`. The rate on those same takes, 1.9% of 833 windows, is in sample: it shows only that the thresholds were applied as set. **The second session and the mistake labels were left out by the team's decision** (9 December 2026, for the demonstration), so there is no held-out measure of the calibrated model's false flags or of what it catches on this singer.

**The model in the app.** `export_onnx.py --js` folds each batch-norm into its convolution (the folded network within 7.9e-6 of PyTorch in numpy) and writes the weights, thresholds and classes as JSON (`app/models/raga-coach.json`, 461 KB). `runModel` in `src/engine/conformance-model.js` runs it in plain JavaScript, within 1e-3 of PyTorch's log-probabilities on the fixture and giving the same flags, at about 45 ms a window. The turning-point rule (`turningPoints`, `turnFlags`) is ported too, and its output on the fixture equals the research code's. Sing and see reviews each take, or a recording opened from the device, in a worker: held notes, turns (Mayamalavagowla only), the phrase check (labelled experimental, and off by default since the catch rate of section 10.12), the share of the singing on the raga's swaras (frames within 35 cents of a position), and the ragas whose swaras fit best (`matchRagas`; Mayamalavagowla and the ragas that share its swaras cannot be told apart by swaras alone, and the page says so).

**In the app, on this session** (headless Chrome, YIN):
- the Meru Samana take: 96% on the raga's swaras and no flags (it was among the calibration takes, so this is not independent);
- the mistakes take (10.3 minutes, not used for calibration): 95% on the raga's swaras; 11 held notes outside the raga (M2, D2, N2, G2), 1 M2 touched in passing, 11 phrases flagged (Kamavardhini, G2, M2), the phrase flags often at the same moments as the rules'. Read in about 64 s on a laptop. Without labels, how many of these are the planted mistakes is not measured.

**Turns are counted once.** The research `turning_points` can report one turn once for each extreme it passes, so the turn false-flag rates of section 10.9 and above overcount somewhat. The app merges overlapping flags of the same kind (`mergeFlags`); the research rates were not recomputed.

**What is still owed:** a second session to measure the calibrated model on takes it never saw, the mistake labels to measure what it catches, and fine-tuning on the singer's takes (milestone 5).

### 10.12 A catch rate on the singer's voice: planted mistakes

The session of section 10.11 has no mistake labels, so wrong swaras were planted in the singer's correct takes (`plant_mistakes.py`) and scored with `catch_rate.py` (9 December 2026). Planting errors tests the pipeline, not the coach on a learner's real mistakes: an artificial error is not a real one, and studies that plant errors check them against real ones [P22][P31]. These numbers are for one singer, one session and synthetic mistakes.

**Protocol.**
- *Planting.* In each correct take (Tulasi Dala skipped, its Sa suspect), stretches of 0.3 to 1.5 s that stay on one swara were moved a semitone to a position Mayamalavagowla does not use (R2, G2, M2, D2, N2), at least 8 s apart, so no 3 s window holds two. A planted stretch was kept only if the pitch, tracked again, moved by the semitone within 35 cents. None failed.
- *Two shifters.* The phase vocoder (librosa) moves the formants with the pitch. WORLD [P32] keeps the spectral envelope, so it keeps them. If the catch rate came from the shifter's sound rather than from the pitch, the two would disagree.
- *Sham control.* A quarter of the chosen stretches went through the same processing with no shift. Their flags are compared with flags on the same stretches of the untouched take.
- *Out-of-sample thresholds.* For a planted take, the model's thresholds are set only on the correct takes other than the one it came from (leave one take out), at five rates (0.5–10% of correct windows). The app's in-sample thresholds and CompMusic's are scored beside them.
- *Matching.* A mistake is caught when a flag overlaps it within 0.5 s, the collar of event-based metrics [P33]. A model flag covers a 3 s window, so its match is looser in time than the rules'.
- *Intervals.* Wilson 95% intervals [P34]. They treat mistakes as independent. Mistakes in one take share a voice and a recording, so the true uncertainty is wider; the per-take rates show it.
- *Replication.* Three seeds with the phase vocoder and two with WORLD. Seeds often choose the same stretches, so each run is reported alone, as a replication, never pooled.

**Results with YIN, the app's tracker** (51–52 planted mistakes a run, 39–43 of them containing a held note; ranges over the five runs):

| Model thresholds | Caught by the rules | By the model | By either | Model false flags a minute on the correct takes |
| --- | --- | --- | --- | --- |
| Out of sample, 0.5% | 53–67% | 0–4% | 53–67% | 0.36 |
| Out of sample, 2% (the app's rate) | 53–67% | 12–20% | 55–67% | 0.65 |
| Out of sample, 5% | 53–67% | 25–37% | 61–73% | 1.67 |
| Out of sample, 10% | 53–67% | 35–49% | 67–77% | 3.11 |
| The app's (in sample) | 53–67% | 20–27% | 55–67% | 1.59 |
| CompMusic's | 53–67% | 41–47% | 69–75% | 4.20 |

- **Rules.** The held-note and turning-point rules catch 53–67% of the planted mistakes (67%, 34 of 51, Wilson 53–78%, in the first run). That is 69–81% of mistakes that contain a held note, and 0–33% of those sung only in movement (8–12 a run, too few to say more).
- **Naming.** At the app's rate, when a mistake is caught, the swara named is the one planted in all but at most one case a run.
- **By take.** Catches vary: 78% in the alapana (40 mistakes), 25% in the scale (8), 33% in Meru Samana (3).
- **The model adds little.** At the app's rate it adds 0–2 points to the rules. At 10% it adds 4–14 points, for 3.1 extra false flags a minute. Its thresholds as set for the app, read on the full takes, flag the correct takes 1.6 times a minute and add 0–2 points.
- **Shifter.** WORLD and the phase vocoder agree within the spread between seeds (rules 65–67% with WORLD, 53–67% with the phase vocoder). The catches are not an artefact of the shifter's sound.
- **Sham control.** In every run and at every setting, the sham stretches were flagged at the same rate as the same stretches untouched, to within one stretch (none of 14–17 at 2%, out of sample). The processing itself does not raise flags.
- **False flags on the four correct takes** (13.8 voiced minutes): the held-note rule 0.80 a minute and the turning-point rule 0.58. Without the suspect Tulasi Dala take (13.0 minutes): 0.31 and 0.46, and the model at 2% 0.31.
- **RMVPE** gives the same picture: rules 57–71%, the model adding 0–4 points at 2%.

**What this shows.** On this singer's voice, the held-note rule catches about three wrong swaras in four when the wrong swara is held, at well under one false flag a minute. The turning-point rule and the model add little for wrong swaras sung in movement. At the app's rate the model barely adds to the rules: whatever it would catch, the rules have mostly caught already. Raising its rate buys some catches at several false flags a minute.

**Caveats.**
- The stretches were chosen where the singing stays on one swara, so four in five contain a held note. This favours the held-note rule; real mistakes in movement are likely harder than these.
- The out-of-sample thresholds come from 6–10 minutes of other singing from the same session.
- A real wrong swara is not a shifted right one: a learner's real mistakes, labelled, remain the test (milestone 5).

### 10.13 A sustained wrong swara, with vibrato: sustained notes

The held-note rule reads constant-pitch notes: the pitch within 30 cents of its running mean for at least 80 ms. A voice that holds a swara with a vibrato wider than about ±30 cents breaks into pieces too short to judge. A stress test, a synthetic voice holding each of the 11 positions above Sa for 0.5, 1 and 2 s, low and high voices and three octaves, read through the app's whole-take and live paths, showed it (9 December 2026, `tmp`-only harness; 34 holds a condition and length). The 0.5 s row was first reported as caught: that run used a 0.25 s sustained run, and with the 0.4 s run that was kept (below), a sustain of about 0.6 s or more is found, so 0.5 s holds with wide vibrato are not. Rerunning the harness on the committed engine (10 December) confirmed it:

| Sustained wrong swara | Held notes alone | Held and sustained notes |
| --- | --- | --- |
| Steady, 20–30 cents off, drifting, gliding in, with breaths, 10 dB noise | 100% | 100% |
| Vibrato ±25 cents | 100% | 100% |
| Vibrato ±45 or ±70 cents, also with noise, drift or breaths, held 1 or 2 s | **0%** | 100% |
| The same, held 0.5 s | 0% | **0%** |
| A kampita ±100 or ±150 cents, even or lopsided (not a wrong swara) | 0% | 0% |
| A repeated sweep (not a wrong swara) | 0% | 0% |

**Sustained notes** (`sustainedNotes` in `src/engine/pitch-track.js`, `contour.sustained_segments`, equal on a shared fixture). The contour is averaged over 0.2 s, which cancels a 4.5–7 Hz vibrato to within a few cents and bridges dropouts where 70% of the window is voiced. Its constant-pitch runs (25 cents) of 0.4 s or more, a note of about 0.6 s, are kept when the voice itself stays within 70 cents of their middle for 90% of frames and swings evenly about it (mean and median within 15 cents). The spread separates vibrato from a kampita: at 80 cents, a ±100-cent kampita was read as a note 35–53% of the time (the tracker's window, then 50 ms, and the smoothing shave about a fifth off its swing); at 70, never, while ±70-cent vibrato is still always found. A swing of ±100 cents cannot be told from a kampita by its pitch, and is not read. `holdNotes` joins held and sustained notes: a held note on the same position that the rule reads alike is absorbed into the sustained note, and every other is kept, so merging never takes a flag away. A sustained note is read against 50 cents rather than 35, which is its nearest position.

**On concert singing** (`sustain_check.py`, 480 CompMusic recordings, tani left out, the rule at 0.15 s):
- False flags on each raga's own recordings: Mayamalavagowla 0.095 → 0.104 a minute, Mohanam 0.283 → 0.294, Kharaharapriya 0.324 → 0.324, Kalyani 0.213 → 0.240: 11 more flags in 806 minutes. With a 0.25 s run instead of 0.4 s there were 48 more, nearly all from sustains under half a second (17 on Kalyani's R1), so the longer run was kept.
- On other ragas' recordings, none of the 186,000 flags of held notes alone is lost, and the time flagged rises 14–16% (whole sustains are covered).
- The 50-cent margin for sustained notes adds 23 flags in the same 806 minutes (none in Mayamalavagowla), one in about 35 minutes, and about 6,000 on other ragas' recordings (12–21% more).

**On the singer's voice** (`plant_mistakes.py --min-len 0.8 --max-len 2.5`, whole held notes of the correct takes moved a semitone, phase vocoder and WORLD, a fifth of them sham): 21 sustained wrong swaras of 0.8–2.5 s. Held notes alone catch 19 (90%); the two missed were held 1.4–1.6 s, 36–37 cents from the wrong swara, where the singer's own swara had been sharp. With sustained notes and their margin, 21 of 21 (Wilson 85–100%), each named, with both trackers and both shifters. The rule's false flags on the correct takes are unchanged (0.87 a minute with YIN), and no sham stretch is flagged. This voice holds steadily, so its catches come from the margin, not the vibrato.

**In the app.** The take review, the live line and the retake read `holdNotes`. A sustained wrong swara is found live about 0.6 s after it begins.

### 10.14 Fast movement: the bridge in the tracker

**The problem.** In Sing and see the singer's line broke into many short pieces while they sang without a pause, and a fast avarohana sung with the wrong swaras (Sankarabharanam's R2 and D2 in Mayamalavagowla) was caught once in several runs. Both have one cause. YIN's strict threshold (0.12) leaves a frame unvoiced when the period is not clean, which in fast movement it often is not: within one 50 ms window the pitch moves. Against RMVPE on the singer's five takes of 9 December (30.3 minutes, 26.5 of them voiced by RMVPE), the app's YIN kept 78% of the voiced frames: 98% where the voice was steady, but 52% where it moved faster than 10 cents in 10 ms, which is 40% of this singer's voiced frames. The line broke 177 times a minute of singing (median break 50 ms). Section 10.4 measured YIN only where it gave a pitch, so this was not seen.

**The change** (`src/engine/pitch-track.js`, `research/conformance/pitch_bench.py`, equal: on one take the two agree on 99.99% of frames, with the same pitch). Windows of 30 ms instead of 50, and a bridge: a frame the strict threshold leaves unvoiced is read at a lenient one (0.30) and kept when it continues the line, within 60 cents of the frame before, or within 200 cents of the median of the strictly voiced frames of the last 0.15 s (three or more). It looks only backwards, so the live follower still gives exactly the whole take's frames, and a line never begins on a lenient frame. `PITCH_STRICT` (research: `yin-strict`) is the tracker before it. The pitch cache names the new tracker `yin-bridge`, so no stale contour is read.

**Voicing, on the singer's takes** (RMVPE as reference; `tmp`-only harness, the engine itself):

| Tracker | Voiced frames kept | Steady / moving / fast | Breaks a minute of singing | Within 50 cents | Jumps over 300 cents | Silence read as voice |
| --- | --- | --- | --- | --- | --- | --- |
| Before: 50 ms, strict | 78.0% | 98.0 / 94.5 / 51.8% | 177 (median 50 ms) | 98.0% | 1.3% | 0.5% |
| Strict, threshold 0.30 | 92.5% | 99.1 / 98.0 / 84.4% | 96 | 83.2% | 12.3% | 4.0% |
| Strict, 30 ms | 84.7% | 98.3 / 95.9 / 67.4% | 165 | 97.8% | 1.5% | 0.6% |
| Bridge, 50 ms | 87.0% | 98.6 / 96.3 / 72.4% | 109 | 96.7% | 1.3% | 2.0% |
| Bridge, 40 ms | 89.6% | 98.8 / 96.9 / 78.5% | 105 | 97.4% | 1.4% | 2.3% |
| **Bridge, 30 ms (the app)** | **92.0%** | 98.9 / 97.3 / **84.1%** | **92** (median 30 ms) | 96.8% | 1.5% | 2.2% |

A lenient threshold alone finds the frames but brings wrong ones with them (one in eight jumps by more than 300 cents); the bridge keeps only those that continue the line. Looking both ways it would keep 93.5% (fast 87.7%), but the live line cannot see ahead. A longer memory (0.3 s), a tighter jump (100 cents) or a lenient threshold of 0.25 did no better.

**The benchmark of section 10.4**, run again (`pitch_bench.py --trackers yin,yin-strict`, `out/pitch_bench_v013.json`):

| Condition | Tracker | Within 50 cents | Within 25 cents | Held: median / 95th percentile | Held: over 35 cents | Gamaka: median | Voiced frames kept |
| --- | --- | --- | --- | --- | --- | --- | --- |
| solo | before | 93.8% | 86.1% | 1.7 / 5.4 c | 0% | 12.4 c | 65.4% |
| solo | **bridge** | **96.7%** | **93.1%** | 1.8 / 5.3 c | 0% | **8.1 c** | **88.0%** |
| clean | before | 81.2% | 73.6% | 50.2 / 972 c | 20.5% | 14.5 c | 44.1% |
| clean | bridge | 81.1% | 77.5% | 48.4 / 1006 c | 21.1% | 10.9 c | 74.6% |
| mixture | before | 59.8% | 51.8% | 175 / 1622 c | 35.9% | 84.5 c | 44.7% |
| mixture | bridge | 63.1% | 57.9% | 136 / 1543 c | 33.2% | 72.7 c | 64.4% |

With the drone in earphones, held notes are read as before and everything in movement better. With the drone in the microphone YIN still fails, as before, and octave errors rise slightly (4.6% to 5.1% of frames): the earphones rule stands. Voicing false alarms on the benchmark's unvoiced frames are high for both trackers (84% before, 88% with the bridge); on the singer's takes, 0.5% and 2.2%.

**The rules and the model, again, on the singer's voice** (`catch_rate.py --trackers yin,yin-strict --sustained`, the five planted runs of 10.12 and the sustained ones of 10.13; the model's thresholds set leave one take out on each tracker's own contours):

| | Before | Bridge |
| --- | --- | --- |
| Voiced minutes of the four correct takes | 13.8 | 16.2 |
| Planted mistakes caught by the rules (five runs) | 63–75% | 61–76% |
| … containing a held note / sung in movement | 79–84% / 0–33% | 77–86% / 8–33% |
| … by the model at 2%, out of sample | 10–18% | 12–24% |
| Sustained wrong swaras, 0.8–2.5 s | 21 of 21, named | 21 of 21, named |
| False flags a minute: held-note rule | 0.87 (12) | **0.74** (12) |
| … turning-point rule | 0.43 (6) | 0.55 (9) |
| … the model at 2%, out of sample | 0.65 (9) | 0.74 (12) |
| … without the suspect Tulasi Dala take: rule, turn, model | 0.31, 0.39, 0.31 | 0.33, 0.46, 0.59 |
| Sham stretches flagged | none | none by the rules; the model 1 of 14 in two runs, as on the same stretches untouched |

The held-note rule reads the same notes, and its settings stand. The turning-point rule and the model see more of the movement, so they find more turns and windows, correct ones included; their rates stay within the spread of 10.12. The stress test of 10.13 is unchanged except one of 34 holds of 0.5 s with ±25-cent vibrato, now missed (the 30 ms window shaves less off the swing; the 40 and 50 ms windows catch all 34, at the cost in fast movement shown above).

**The model's thresholds** were set again on the new contours (`evaluate_singer.py data/recordings … --combine out/combine40_swara.json --trackers yin,yin-strict --calibrate`): Mayamalavagowla's neighbour 6.14 and mistake 4.63 (1013 windows), written to `app/models/raga-coach.json` by `export_onnx.py --raga-combine mela15=out/calib_day1_yin.json --js`; nothing else in it changed. The first thresholds (3.99 and 4.33, on 833 windows) are not reproduced by the current code on the strict tracker (4.75 and 5.27, on 896), because the chain has changed since (section 10.13), so the comparison above is between trackers in one run.

**Wrong swaras in fast runs, still.** With every R1 and D1 of the correct takes moved to R2 and D2 at the contour (the Sankarabharanam slip, gamaka and all), the notes sung on those swaras in movement sit flat for a median of only 50–60 ms: a fast note is a small turn, much like a gamaka touching a foreign swara. On RMVPE's contours, rules for such brief touches (a short flat step, two or three foreign touches within a second, or touches inside a run of four or more steps one way) did not reach under 1.25 false flags a minute, and caught at most 39% of them at 2–3 false flags a minute; on the scale take none beat the present rules (31%). Pitch position alone cannot separate a fast wrong swara from a gamaka; that is the model's work, and it needs fast runs sung in a wrong scale among its training mistakes, and the singer's labelled mistakes to measure it.


- **One voice.** A model trained mostly on one singer may treat that singer's habits as the raga. The CompMusic professionals and other singers' test takes are the check.
- **Gamaka against error.** The boundary between a wide gamaka and a wrong swara is exactly where teachers disagree [P7]. Hard flags should require a held segment; brief excursions should only ever be soft.
- **Concert pitch data.** The CompMusic contours were extracted from mixes and include violin and octave errors. Use the tani segments to cut percussion solos, and check a sample by ear.
- **Tolerance.** There is no single correct cents threshold; it should be a setting, defaulting to a measured value and later adjustable per teacher.
- **Not verified here:** the raga names in the Carnatic Varnam and Sanidha datasets (not on their pages), and the source and licence of the Hugging Face clips.

---

## References

**Papers**

- [P1] G. Plaja-Roglans, T. Nuttall, L. Pearson, X. Serra, M. Miron, "Repertoire-Specific Vocal Pitch Data Generation for Improved Melodic Analysis of Carnatic Music", TISMIR 6(1), 2023. https://transactions.ismir.net/articles/10.5334/tismir.137
- [P2] RMVPE: H. Wei et al., "RMVPE: A Robust Model for Vocal Pitch Estimation in Polyphonic Music", Interspeech 2023. https://arxiv.org/abs/2306.15412
- [P3] A. Riou et al., "PESTO: Pitch Estimation with Self-supervised Transposition-equivariant Objective", ISMIR 2023. https://arxiv.org/abs/2309.02265
- [P4] J. W. Kim, J. Salamon, P. Li, J. P. Bello, "CREPE: A Convolutional Representation for Pitch Estimation", ICASSP 2018. https://arxiv.org/abs/1802.06182
- [P5] "FCPE: A Fast Context-based Pitch Estimation Model", 2025. https://arxiv.org/abs/2509.15140
- [P6] "SwiftF0: Fast and Accurate Monophonic Pitch Detection", 2025. https://arxiv.org/abs/2508.18440
- [P7] S. Kumar, S. Jaiswal, P. Singh, V. Arora, "Automatic Detection and Analysis of Singing Mistakes for Music Pedagogy", 2026. https://arxiv.org/abs/2602.06917 (code: https://github.com/madhavlab/2023_narottam_engine)
- [P8] M. Gurunath Reddy, K. S. Rao, "Automatic Evaluation of Hindustani Learner's SARGAM Practice", EUSIPCO 2017.
- [P9] "ShrutiSense: Microtonal Modeling and Correction in Indian Classical Music", 2025. https://arxiv.org/abs/2508.01498
- [P10] J. Salamon, S. Gulati, X. Serra, "A Multipitch Approach to Tonic Identification in Indian Classical Music", ISMIR 2012. https://archives.ismir.net/ismir2012/paper/000499.pdf
- [P11] S. Gulati et al., "Automatic Tonic Identification in Indian Art Music: Approaches and Evaluation", JNMR 43(1), 2014. https://repositori.upf.edu/items/573ae738-e42e-441a-9323-cd37b1de0d83/full
- [P12] CNN raga recognition on mel-spectrogram and modgdgram without pitch extraction, Circuits, Systems, and Signal Processing, 2023. https://link.springer.com/article/10.1007/s00034-023-02301-w
- [P13] Gamaka and stable-note model, constant-pitch notes at 0.3 semitone and 80 ms, ISMIR 2017. https://archives.ismir.net/ismir2017/paper/000082.pdf
- [P14] V. S. Viraraghavan, A. Pal, R. Aravind, H. A. Murthy, "State-Based Transcription of Components of Carnatic Music", ICASSP 2020 (precision figures as cited in the research plan).
- [P15] "Svara-forms and coarticulation in Carnatic music: an investigation using deep clustering", DLfM 2024. https://dl.acm.org/doi/10.1145/3660570.3660580
- [P16] S. Dutta, K. Sekhar PV, H. A. Murthy, "Raga Verification in Carnatic Music Using Longest Common Segment Set", ISMIR 2015.
- [P17] K. K. Ganguli, P. Rao, "Towards Computational Modeling of the Ungrammatical in a Raga Performance", ISMIR 2017. https://archives.ismir.net/ismir2017/paper/000089.pdf
- [P18] K. K. Ganguli, P. Rao, "On the Distributional Representation of Ragas: Experiments with Allied Raga Pairs", TISMIR 1(1), 2018. https://doi.org/10.5334/tismir.11
- [P19] Vyas, Suma, Koolagudi, Guruprasad, "Identifying gamakas in Carnatic music", 2015. https://idr.nitk.ac.in/handle/123456789/8232
- [P20] Parthasarathi, ALPACA (dynamic programming for contour segmentation and transcription), MIT thesis, 2025. https://dspace.mit.edu/handle/1721.1/164659
- [P21] M. Salehi et al., "A Unified Survey on Anomaly, Novelty, Open-Set, and Out-of-Distribution Detection: Solutions and Future Challenges", TMLR 2022. https://arxiv.org/abs/2110.14051
- [P22] A. Morsi, K. Tatsumi, A. Maezawa, T. Fujishima, X. Serra, "Sounds out of Pläce? Score-Independent Detection of Conspicuous Mistakes in Piano Performances", ISMIR 2023. https://archives.ismir.net/ismir2023/paper/000041.pdf
- [P23] E. Nalisnick, A. Matsukawa, Y. W. Teh, D. Gorur, B. Lakshminarayanan, "Do Deep Generative Models Know What They Don't Know?", ICLR 2019. https://arxiv.org/abs/1810.09136
- [P24] D. Hendrycks, M. Mazeika, T. Dietterich, "Deep Anomaly Detection with Outlier Exposure", ICLR 2019. https://arxiv.org/abs/1812.04606
- [P25] M. T. Pearce, "The Construction and Evaluation of Statistical Models of Melodic Structure in Music Perception and Composition" (IDyOM), PhD thesis, City University London, 2005.
- [P26] B. S.-H. Chou et al., "Detecting Music Performance Errors with Transformers" (Polytune), AAAI 2025. https://arxiv.org/abs/2501.02030
- [P27] V. S. Viraraghavan, R. Aravind, H. A. Murthy, "Precision of Sung Notes in Carnatic Music", ISMIR 2018. https://ismir2018.ismir.net/doc/pdfs/120_Paper.pdf
- [P28] V. Vijayan, "Svaras in Space: Representation Learning of Svaras in Carnatic Music", MSc thesis, Universitat Pompeu Fabra, 2026 (ContextGRU; RISE). https://zenodo.org/records/23192675
- [P29] V. Vijayan, T. Nuttall, X. Serra, "A Rāga Independent Encoder for Svara Representation in Carnatic Music", DLfM 2026. https://dl.acm.org/doi/10.1145/3815723.3815730
- [P30] N. Shikarpur et al., "Hierarchical Generative Modeling of Melodic Vocal Contours in Hindustani Classical Music" (GaMaDHaNi), ISMIR 2024. https://arxiv.org/abs/2408.12658
- [P31] X. Cao, Z. Fan, T. Svendsen, G. Salvi, "An Analysis of Goodness of Pronunciation for Child Speech", Interspeech 2023 (artificial errors checked against real ones). https://www.isca-archive.org/interspeech_2023/cao23_interspeech.pdf
- [P32] M. Morise, F. Yokomori, K. Ozawa, "WORLD: A Vocoder-Based High-Quality Speech Synthesis System for Real-Time Applications", IEICE Transactions on Information and Systems E99-D(7), 2016. https://doi.org/10.1587/transinf.2015EDP7457
- [P33] A. Mesaros, T. Heittola, T. Virtanen, "Metrics for Polyphonic Sound Event Detection", Applied Sciences 6(6):162, 2016 (event-based metrics with a collar; sed_eval). https://doi.org/10.3390/app6060162
- [P34] E. B. Wilson, "Probable Inference, the Law of Succession, and Statistical Inference", Journal of the American Statistical Association 22(158):209–212, 1927. https://doi.org/10.1080/01621459.1927.10502953
- [P35] "Voices of the Mountains: Deep Learning-Based Vocal Error Detection System for Kurdish Maqams", arXiv 2602.20744, 2026. https://arxiv.org/html/2602.20744.pdf
- [P36] A. Morsi et al., "Simulating piano performance mistakes for music learning", SMC 2024. https://repositori.upf.edu/items/4e763969-c82c-4e47-98ec-6bc685f707a4
- [P37] "LadderSym: A Multimodal Interleaved Transformer for Music Practice Error Detection", arXiv 2510.08580, 2025. https://arxiv.org/abs/2510.08580
- [P38] "DeepSRGM: Sequence Classification and Ranking in Indian Classical Music with Deep Learning", arXiv 2402.10168. https://arxiv.org/abs/2402.10168
- [P39] "Computational Raga Recognition: A Theory-Driven Approach", arXiv 2611.15242, 2026. https://arxiv.org/abs/2611.15242
- [P40] C. Gupta, P. Rao, "Objective Assessment of Ornamentation in Indian Classical Singing", 2012. https://link.springer.com/chapter/10.1007/978-3-642-31980-8_1
- [P41] "Evaluating the role of a visual pitch meter in Carnatic music", Scientific Reports, 2025. https://www.nature.com/articles/s41598-025-21998-0.pdf

**Datasets**

- [D1] CompMusic Indian Art Music Raga Recognition Dataset: features https://zenodo.org/records/7278506 (CC BY 4.0), audio https://zenodo.org/doi/10.5281/zenodo.7278510 (restricted); description https://compmusic.upf.edu/node/328. Raga counts read from `RagaDataset/Carnatic/_info_/` in the features archive.
- [D2] Saraga-Carnatic-Melody-Synth. https://zenodo.org/records/5553925
- [D3] Saraga 1.5. https://zenodo.org/records/4301737 ; https://mtg.github.io/saraga/ . Raga counts read from the recordings' metadata JSON in `saraga1.5_carnatic.zip`; 65 of 249 recordings have no raga in their metadata.
- [D4] Sanidha. https://arxiv.org/abs/2501.06959 ; https://ccml.gtcmt.gatech.edu/data/Sanidha
- [D5] Carnatic Varnam Dataset. https://zenodo.org/records/7726167
- [D6] Carnatic Kriti Dataset (melody only). https://compmusic.upf.edu/node/320
- [D7] M3. https://zenodo.org/records/8332078
- [D8] `sarayusapa/carnatic-ragas` (https://huggingface.co/datasets/sarayusapa/carnatic-ragas) and the classifier trained on it, `sarayusapa/sam-carnatic` (https://huggingface.co/sarayusapa/sam-carnatic). Counts from the Hugging Face datasets-server statistics.

**Tools**

- [T1] compIAM. https://github.com/MTG/compIAM
- [T2] mirdata loaders for `compmusic_raga` and `saraga_carnatic`. https://mirdata.readthedocs.io
- [T3] SwaraScribe (YIN pitch, raga-constrained Viterbi, tonic drift correction; source public, not licensed for reuse). https://github.com/vinoth4v/swarascribe
- [T4] compIAM issue: FTANet-Carnatic returns no confidence. https://www.github.com/MTG/compIAM/issues/88
- [T5] RMVPE ONNX and weights on Hugging Face. https://huggingface.co/Scicom-intl/rmvpe-onnx ; https://pypi.org/project/rmvpe-onnx/
- [T6] RISE (Raga Independent Svara Encoder), MTG, MIT licence; pretrained `checkpoints/encoder.pth`. https://github.com/MTG/RISE
- [T7] `jeevster/carnatic-raga-classifier`, a 150-raga ResNet on raw audio; no licence stated, used here for evaluation only. https://huggingface.co/spaces/jeevster/carnatic-raga-classifier
