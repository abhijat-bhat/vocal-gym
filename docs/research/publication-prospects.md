# Novelty and publication prospects

An assessment of whether Vocal Gym could be published, and as what. Written in December 2026 from the state of the project at version 0.11 and a web literature search run on 9 December 2026. Read the limits of that search (section 6) before relying on it.

## 1. Summary

- **As one paper about the whole system, IEEE Access would very likely reject it.** The engineering is solid, but the paper would lack a clear research claim and any evaluation with people.
- **One focused part could be published.** Two candidates:
  - **Paper A:** detecting wrong swaras with the raga contrast model. This is the strongest candidate.
  - **Paper B:** kalpana swara generation that is guaranteed correct.
- **The literature search found no published work that does what either paper would claim.** Both novelty claims survive, but each has close prior work that reviewers will compare against (sections 4 and 5).
- **Both papers need new data before submission:**
  - Paper A needs recordings from more singers, and tests on sessions it never saw.
  - Paper B needs a blind listening test with teachers.

## 2. What could count as new

| Part | What is new | Strength |
|---|---|---|
| Generation with guarantees (alankara, kalpana swara, korvai) | Correct by construction through exact feasibility tables, with a temperature dial and every phrase traced to a source | The domain modelling is new. The sampling algorithm is not (section 5.1). |
| Raga contrast model (Raga Coach) | A TCN trained with outlier exposure and twenty synthetic single-swara mistake classes, contrasted against neighbouring ragas. Compared against baselines on CompMusic data. | Already shaped like a paper: a method, baselines, a comparison table, and numbers on planted mistakes. |
| Gamaka rendering | Rule-based, with a source for each rule, a swara grammar and a degradation ladder | Incremental. Gamaka synthesis has prior work (Viraraghavan et al.; Sankaranarayanan & Weinberg). |
| Korvai and tihai arithmetic | Solves moras, tihais and korvais exactly for any tala, gati, kalai and eduppu | Probably not enough for a paper on its own (section 5.3). |

## 3. What blocks publication now

1. **No human evaluation.** The 3.3 million checked properties in the test suite prove the output is *legal*, not that it is *musical*.
   - Reviewers will ask whether teachers rate the generated kalpana swaras as good, and whether listeners prefer the rendered gamaka.
   - Gamaka still awaits a listening test, and the teacher panel is not recruited.
   - The ethics protocol is only a draft (`docs/ethics-protocol.md`).
2. **The coach's results don't generalise yet.** The model's Mayamalavagowla thresholds were calibrated on one session of one singer, and it has not been tested on a session it never saw (`raga-conformance-coach.md`, section 10.11). On other singers it over-flags (section 10.8). Any reviewer will reject results from one singer.
3. **Scope.** The coach covers four ragas: Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani. That is acceptable for a first paper if it is stated plainly.
4. **Breadth.** Eight components in one paper means each gets too little depth. Journals want one contribution, evaluated thoroughly.

## 4. Paper A: catching wrong swaras with the contrast model

**The claim:** reference-free, raga-specific detection of wrong swaras in a Carnatic learner's singing, on any Sa. Trained on concert recordings plus synthetic single-swara mistakes, and contrasted against neighbouring ragas.

Every paper below is cited in the project's research notes, [raga-conformance-coach.md](raga-conformance-coach.md) (sections 6.1, 6.5 and 6.6), under the label given here. The ones found by this search were added as [P35]–[P41] on 9 December 2026.

### 4.1 Closest work

- **Kumar, Jaiswal, Singh & Arora (IIT Kanpur), arXiv 2602.06917, 2026** [P7]. The main competitor.
  - **Their setup:** learners imitate a teacher, and expert teachers mark the start, end and type of each pitch, amplitude, pronunciation and rhythm mistake.
  - **Their models and dataset:** rule-based thresholds, CNN, CRNN and TCN, evaluated by frame F1 and event F1. Their dataset (M3) is public.
  - **How Vocal Gym differs:** it needs no reference recording, works on any Sa, judges against the raga's grammar, and contrasts the singing with neighbouring ragas.
  - **Where theirs is stronger:** their mistakes are real, labelled by teachers.
  - **Venue:** not confirmed (arXiv only, as far as the search showed).
- **Vocal error detection in Kurdish maqam singing, arXiv 2602.20744, 2026** [P35].
  - Reference-free error detection in a modal tradition: 50 songs from 13 vocalists, and 221 annotated error spans (150 fine pitch, 46 rhythm, 25 modal drift).
  - A CNN-BiLSTM with attention reaches a validation macro-F1 of only 0.468, and the authors say drift errors still need human review.
  - It is the closest work outside India, and it shows how hard the task is.

### 4.2 Raga-level framing: why the coach contrasts against neighbouring ragas

- **Dutta, Sekhar & Murthy, ISMIR 2015** [P16]: raga verification, which checks a claimed raga against a cohort of similar ragas (for example Darbar and Nayaki).
- **Ganguli & Rao, ISMIR 2017 and TISMIR 2018** [P17][P18]: allied raga pairs. Renditions of an allied raga are treated as ungrammatical performances of the target, and a distributional model is tuned to separate the pair.
- Both work on whole recordings by professional singers. Vocal Gym works on 3-second windows of a learner's singing. State that difference plainly; it is part of the contribution.

### 4.3 Training on synthetic mistakes

- **Morsi et al., SMC 2024** [P36]: a taxonomy of piano mistakes applied to mistake-free MIDI performances, with a listening test by three teachers. Morsi et al. ISMIR 2023 [P22] is already cited.
- **Chou et al., AAAI 2025** [P26]: errors injected into existing transcription datasets, giving error detection across 14 instruments (average F1 64.1%).
- **LadderSym, arXiv 2510.08580** [P37]: argues directly that synthetic or scripted mistakes don't capture real human performance, and builds a benchmark of real beginners. Expect a reviewer to raise the same objection against Paper A.
- **Hendrycks, Mazeika & Dietterich, ICLR 2019** [P24]: outlier exposure, the training method the contrast model uses.

### 4.4 Baselines and background

- **DeepSRGM, arXiv 2402.10168** [P38]:
  - An LSTM with attention, scoring 88.1% on the 40-raga CompMusic Carnatic set and 97.1% on a 10-raga subset.
  - The contrast model's 92% among 40 ragas is not directly comparable, because the test protocols differ. Say so in the paper.
- **Computational Raga Recognition: A Theory-Driven Approach, arXiv 2611.15242, November 2026** [P39]: theory-defined descriptors for Hindustani ragas, tested only on Yaman.
- **Gupta & Rao, 2012** [P40]: objective assessment of a learner's ornamentation against a model rendition, validated against expert ratings.
- **Visual pitch meter in Carnatic lessons, Scientific Reports, 2025** [P41]: a classroom study of pitch feedback for learners. A good model for designing a user study.
- **ShrutiSense, arXiv 2508.01498, 2025** [P9]: grammar-constrained correction of pitch sequences (a finite-state transducer and an HMM), tested only on simulated data for five ragas.
- **Plaja-Roglans et al., TISMIR 2023** [P1]: the SCMS dataset and Carnatic-specific vocal pitch extraction.
- **Vijayan, Nuttall & Serra, DLfM 2026** [P29]: the RISE svara encoder, already one of the contrast model's baselines.

### 4.5 Verdict and what to do

**Verdict:** reference-free, raga-specific detection of wrong swaras for Carnatic learners is still open. Of the papers found, Kumar et al. is the one reviewers will compare against.

**Before submission:**

1. **More singers.** Record 5 to 10 more singers, ideally including learners, and test on sessions held out from calibration.
2. **Report results by raga and by kind of mistake,** next to the baselines already run: pitch histogram, position head, histogram + outlier exposure, and RISE.
3. **Evaluate on Kumar et al.'s public M3 dataset.** This is the strongest single move, because it answers the objection that synthetic mistakes aren't real ones. Expect a mismatch, since many of their mistakes concern intonation or timing rather than wrong swaras, so report results by mistake type.
4. **Keep the claims modest.** Four ragas, an experimental model, and flags that are not verdicts. The same caveats as in the app.

**Venues:**
- IEEE Access, or a signal-processing journal.
- ISMIR or TISMIR would also fit, with reviewers who know the Carnatic literature.

## 5. Paper B: kalpana swara generation that is guaranteed correct

**The claim:** kalpana swara rounds that are guaranteed to obey the raga's direction and vakra rules and the tala, land beside the eduppu, and use graded moras. The phrases come from a knowledge base in which every entry has a source. A temperature dial moves the output from conventional to novel without ever breaking a rule.

### 5.1 The algorithm itself is not new

Vocal Gym builds feasibility tables, then samples left to right with weights exp(score/τ). That is essentially exact sampling of Markov sequences under regular constraints, a line of work by Pachet and colleagues:

- **Roy & Pachet, AAAI 2013:** enforcing meter in finite-length Markov sequences.
- **Papadopoulos, Pachet, Roy & Sakellariou, CP 2015:** exact sampling for regular and Markov constraints with belief propagation.
- **Papadopoulos, Roy & Pachet, AAAI 2014:** a cap on how long a chunk of the training corpus the output may copy (max order). This relates to the Alankara Generator's guarantee of a new pattern never shown before.
- **2026 extensions to variable-order Markov models:** arXiv 2605.07839 and a NeurIPS 2026 poster.

The paper must cite these and claim a different contribution:

- expressing Carnatic rules as constraints: raga direction and vakra rules, landing beside the eduppu, graded moras;
- the knowledge base in which every phrase, gamaka rule and avoid list has a source;
- an evaluation of the temperature dial, both measured (attested phrases 63% → 24% and novelty 9% → 57% from T = 0 to T = 2) and judged by teachers.

### 5.2 Indian-music generation: nothing found guarantees the rules

- **Das & Choudhury, FRSM:** hand-made finite-state (bigram) models of Hindustani ragas, compared with random unigram output.
- **A Springer chapter on generating Carnatic swaras with Markov models and HMMs,** learned from a composition and rated by Carnatic experts. Its authors and year are not confirmed.
- **Padyana & Thomas, IJCST:** kalpana swaras built from basic patterns joined by linking patterns.
- **PyCarnatic and the RagaLakshana LLM:** software projects, not peer-reviewed. The LLM's model card admits it sometimes produces swaras that break the raga's rules.
- **GaMaDHaNi, ISMIR 2024,** and its user study (Shikarpur & Huang, NeurIPS 2024 Creative AI workshop). Practising musicians complained about the "lack of restrictions in model output" and its incoherence. That is Paper B's motivation, in a competitor's own words.
- **ShrutiSense, 2025:** a grammar-constrained HMM for completing melodies, on simulated data.

### 5.3 Rhythm and gamaka

- **Krishnaswamy & Wells,** *Analytical Approaches to Music of South Asia*, vol. 1, 2023: an algorithmic way of composing korvais under special constraints, shown with four new korvais. It is the closest work to the Korvai lab.
- **US patent 8987575, "Automated tihai clock":** computes every possible tihai from any point in any tala.
- **The korvai arithmetic is therefore probably not new enough for a paper of its own.** Keep it as part of the system.
- **Sankaranarayanan & Weinberg, ISMIR 2022:** gamaka synthesis for composed swaras, with an expert listening test (mean opinion score 3.91 out of 5, against 3.1 for the baseline). Copy their listening-test protocol.
- **Viraraghavan et al., ISMIR 2017 and 2018:** the CPN/STA model that the gamaka renderer follows.

### 5.4 Verdict and what to do

**Verdict:** the search found nothing that generates guaranteed kalpana swaras landing correctly on the tala and evaluated by experts. The novelty lies in the domain modelling and the evaluation, not in the sampling algorithm. The blind listening test is not optional.

**Before submission:**

1. **Get the ethics protocol approved** and recruit the teacher panel.
2. **Run a blind listening test.** Teachers rate rounds generated by Vocal Gym at several temperatures against human-composed rounds and an unconstrained baseline (for example a Markov model of the same phrases). Plan the statistical test in advance.
3. **Report the measured properties next to the ratings:** share of moves in the raga's idiom, leaps without a licence, unresolved leaps, and attested phrases against novelty, at each temperature.

**Venues:**
- TISMIR or the Journal of New Music Research would value this more than IEEE Access does.

## 6. Limits of this assessment

- The search used general web search only, not Google Scholar, IEEE Xplore or Scopus. Run one of those before submitting.
- For most papers only abstracts or snippets were read, none in full.
- Two citations are unconfirmed:
  - the Springer chapter on Carnatic swara generation (authors and year);
  - the publication venue of Kumar et al. (only the arXiv listing was found).
- Recent preprints (2025–2026) may have been published since, or may have close neighbours the search missed. Check again just before submitting.
- The IEEE Access publication fee was around US$2,000 when last known; check the current amount.

## 7. Venues at a glance

| Venue | Fit | Notes |
|---|---|---|
| IEEE Access | Paper A | Broad scope. Wants technical soundness and a clear claim. Charges a publication fee. |
| ISMIR conference | Paper A or B | Reviewers know Carnatic music information retrieval. |
| TISMIR | Paper A or B | The ISMIR journal. Open access, free to publish. |
| Journal of New Music Research | Paper B | Computational musicology. |
| FRSM | Either, as a first step | An Indian conference on speech and music research. Lower stakes. |

## 8. References

Labels such as [P7] refer to the reference list in [raga-conformance-coach.md](raga-conformance-coach.md).

### Paper A

- S. Kumar, S. Jaiswal, P. Singh, V. Arora, "Automatic Detection and Analysis of Singing Mistakes for Music Pedagogy", arXiv 2602.06917, 2026. https://arxiv.org/abs/2602.06917
- "Voices of the Mountains: Deep Learning-Based Vocal Error Detection System for Kurdish Maqams", arXiv 2602.20744, 2026. https://arxiv.org/html/2602.20744.pdf
- S. Dutta, K. Sekhar PV, H. A. Murthy, "Raga Verification in Carnatic Music Using Longest Common Segment Set", ISMIR 2015. https://www.ismir2015.uma.es/articles/172_Paper.pdf
- K. K. Ganguli, P. Rao, "Towards Computational Modeling of the Ungrammatical in a Raga Performance", ISMIR 2017. https://archives.ismir.net/ismir2017/paper/000089.pdf
- K. K. Ganguli, P. Rao, "On the Distributional Representation of Ragas: Experiments with Allied Raga Pairs", TISMIR 1(1), 2018. https://doi.org/10.5334/tismir.11
- A. Morsi et al., "Simulating piano performance mistakes for music learning", SMC 2024. https://repositori.upf.edu/items/4e763969-c82c-4e47-98ec-6bc685f707a4
- B. S.-H. Chou et al., "Detecting Music Performance Errors with Transformers", AAAI 2025. https://arxiv.org/abs/2501.02030
- "LadderSym: A Multimodal Interleaved Transformer for Music Practice Error Detection", arXiv 2510.08580, 2025. https://arxiv.org/pdf/2510.08580
- D. Hendrycks, M. Mazeika, T. Dietterich, "Deep Anomaly Detection with Outlier Exposure", ICLR 2019. https://arxiv.org/abs/1812.04606
- "DeepSRGM: Sequence Classification and Ranking in Indian Classical Music with Deep Learning", arXiv 2402.10168. https://arxiv.org/pdf/2402.10168
- "Computational Raga Recognition: A Theory-Driven Approach", arXiv 2611.15242, 2026. https://arxiv.org/pdf/2611.15242
- C. Gupta, P. Rao, "Objective Assessment of Ornamentation in Indian Classical Singing", 2012. https://link.springer.com/chapter/10.1007/978-3-642-31980-8_1
- "Evaluating the role of a visual pitch meter in Carnatic music", Scientific Reports, 2025. https://www.nature.com/articles/s41598-025-21998-0.pdf
- R. Ghosh, J. Athipatla, "ShrutiSense: Microtonal Modeling and Correction in Indian Classical Music", arXiv 2508.01498, 2025. https://arxiv.org/abs/2508.01498
- G. Plaja-Roglans et al., "Repertoire-Specific Vocal Pitch Data Generation for Improved Melodic Analysis of Carnatic Music", TISMIR 6(1), 2023. https://repositori.upf.edu/items/57f74783-1ca0-4396-9065-81bed22da5e5
- V. Vijayan, T. Nuttall, X. Serra, "A Rāga Independent Encoder for Svara Representation in Carnatic Music", DLfM 2026. https://dl.acm.org/doi/full/10.1145/3815723.3815730

### Paper B

- P. Roy, F. Pachet, "Enforcing Meter in Finite-Length Markov Sequences", AAAI 2013. https://csl.sony.fr/wp-content/uploads/2013/06/roy-13a.pdf
- A. Papadopoulos, F. Pachet, P. Roy, J. Sakellariou, "Exact Sampling for Regular and Markov Constraints with Belief Propagation", CP 2015. https://www.francoispachet.fr/wp-content/uploads/2021/01/papadopoulos-15b.pdf
- A. Papadopoulos, P. Roy, F. Pachet, "Avoiding Plagiarism in Markov Sequence Generation", AAAI 2014. https://ojs.aaai.org/index.php/AAAI/article/view/9126
- "Exact Regular-Constrained Variable-Order Markov Generation via Sparse Context-State Belief Propagation", arXiv 2605.07839, 2026. https://arxiv.org/pdf/2605.07839
- "Exact Regular-Constrained Sampling for Variable-Order Markov Generation", NeurIPS 2026 poster. https://neurips.cc/virtual/2026/poster/155888
- D. Das, M. Choudhury, "Finite State Models for Generation of Hindustani Classical Music", FRSM. https://www.cs.cmu.edu/~dipanjan/pubs/frsm_gen.pdf
- "Automatic Synthesis of Notes Based on Carnatic Music Raga Characteristics", Springer (authors and year unconfirmed). https://link.springer.com/chapter/10.1007/978-3-319-07353-8_17
- M. Padyana, B. A. Thomas, IJCST V4I3P66. https://academia.edu/26810225/_IJCST-V4I3P66_Mahesha_Padyana_Bindu_A_Thomas
- PyCarnatic (software). https://github.com/naturalstupid/pycarnatic/blob/master/README.md
- RagaLakshanaLLM (model). https://huggingface.co/sgattup/RagaLakshanaLLM
- N. Shikarpur et al., "Hierarchical Generative Modeling of Melodic Vocal Contours in Hindustani Classical Music" (GaMaDHaNi), ISMIR 2024. https://arxiv.org/abs/2408.12658
- N. Shikarpur, C.-Z. A. Huang, "Exploratory Study of Human-AI Interaction for Hindustani Music", NeurIPS 2024 Creative AI workshop. https://arxiv.org/pdf/2411.13846
- J. A. Krishnaswamy, R. Wells, "A Novel Generative Paradigm for Carnatic Rhythmic Composition", *Analytical Approaches to Music of South Asia* 1, 2023. https://southasia.iftawm.org/volumes/volume1/krishnaswamy-wells/
- US patent 8987575, "Automated tihai clock". https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/8987575
- S. Sankaranarayanan, G. Weinberg, "Gamaka Synthesis for Kalpitha Swaras in Carnatic Music", ISMIR 2022 late-breaking demo. https://archives.ismir.net/ismir2022/latebreaking/000019.pdf
- V. S. Viraraghavan, H. A. Murthy, R. Aravind, ISMIR 2018. https://ismir2018.ismir.net/doc/pdfs/120_Paper.pdf
