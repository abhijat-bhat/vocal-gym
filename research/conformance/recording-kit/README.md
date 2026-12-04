# Recording kit: Mayamalavagowla and Mohanam

Everything the singer needs to record and label the first two ragas for the raga conformance coach, and to check each session before sending it. The reasons behind each step are in section 8 of `docs/research/raga-conformance-coach.md`. Kharaharapriya and Kalyani will follow the same steps later.

Files here:

| File | What it is |
| --- | --- |
| `sheet-template.csv` | The recording sheet: copy it to your recordings folder as `sheet.csv`, one row per WAV |
| `label-codes-mayamalavagowla.txt` | Every label for Mayamalavagowla, ready to copy into Audacity |
| `label-codes-mohanam.txt` | The same for Mohanam |
| `../ingest_recordings.py` | The checker: run it after every session |

**Recordings never go into git.** Keep them in `research/conformance/data/recordings/` (git ignores that folder) or anywhere else on your disk, and share them only through the team's private drive or a private Hugging Face dataset.

## 1. Before the first session

- **Recorder:** WAV, mono, 48 kHz (44.1 is fine), 24-bit (16 is fine). On a phone, turn off noise suppression, automatic gain and any "voice enhancement". No MP3, no voice-note apps.
- **Microphone:** the same one every session, 15–25 cm from your mouth, slightly to the side, in the same place each time.
- **Room:** quiet; no fan or air-conditioner; not a bathroom.
- **Drone in earphones,** so the recording holds your voice alone (the app's pitch tracker fails when the drone reaches the microphone). For about one take in five, play it through a speaker instead, as some learners will, and write `speaker` in the sheet.
- **Level:** your loudest phrases peak between −12 and −6 dBFS, never in the red. Do not edit, normalise, denoise or pitch-correct afterwards.
- **Your Sa:** the drone's Sa, as a note name and in Hz (C 261.63, C# 277.18, D 293.66, D# 311.13, E 329.63, F 349.23, F# 369.99, G 392.00, G# 415.30, A 440.00, A# 466.16, B 493.88; halve for the octave below). Note it exactly as the drone app shows it.
- Every take: **3 seconds of silence first, and never speak.** Details go in the file name and the sheet.

## 2. What to sing, for each raga

| Type (in the file name) | What to sing | Amount per raga |
| --- | --- | --- |
| `scale` | Arohana and avarohana, slow then medium, three times; then each swara held about 3 s, plain | 2 takes |
| `alapana` | Correct alapanas of 2–8 minutes: some staying in madhya sthayi, some going into mandra and tara. Sing as you would for your teacher | **30 min first, 45–60 in all** |
| `composition` | A geetham, varnam or kriti you know, or its pallavi with a few sangatis | 1–2 takes |
| `mistakes` | Alapana with one planted mistake every 15–30 s, the rest correct (section 3), labelled | **5 min first, 10 in all** |
| `hardcorrect` | Correct phrases a naive checker might flag. Mayamalavagowla: G oscillating against a held M, R oscillating with S and D with P, and N held a little flat before rising to S. Mohanam: D oscillating up towards S. (Each from the raga's profile in `data/raga-profiles.json`, with its source.) | 5 min |
| `othersa` | Two of the correct alapanas again, on a Sa 2–3 semitones above and below your usual | 2 takes |

Spread it over **at least three days**. Suggested order: day 1 Mayamalavagowla scale, 15 min of alapana and 5 min of mistakes, then run the checker and send it (the team tests the scoring on it while you go on); day 2 Mohanam the same; day 3 onwards the rest of both.

## 3. The mistakes to plant

Plant each kind several times: some **held** (half a second or more) and some **in passing** (a quick touch inside a gamaka or a run). The passing ones are the hard cases and matter most. Keep everything around the mistake correct, so the label marks exactly one thing.

**Mayamalavagowla** (S R1 G3 M1 P D1 N3). The labels are in `label-codes-mayamalavagowla.txt`.

| Mistake | Label | Notes |
| --- | --- | --- |
| M2 in place of M1 | `SW M2 for M1` | Sounds like Kamavardhini. The most important: plant it most |
| R2 in place of R1 | `SW R2 for R1` | |
| G2 in place of G3 | `SW G2 for G3` | |
| D2 in place of D1 | `SW D2 for D1` | |
| N2 in place of N3 | `SW N2 for N3` | |
| A long plain hold on R, G or D | `GM plain R`, `GM plain G`, `GM plain D` | They are sung with oscillation in this raga |
| A Sankarabharanam-style M–P gamaka | `GM M-P` | |
| A held swara 25 or 50 cents off | `IN G3 +50`, `IN D1 -25`, … | The swara, then + for sharp or − for flat |

**Mohanam** (S R2 G3 P D2). The labels are in `label-codes-mohanam.txt`.

| Mistake | Label | Notes |
| --- | --- | --- |
| M1 inserted | `VJ M1` | Mohanam has no M |
| M2 inserted | `VJ M2` | Leans towards Kalyani |
| N2 inserted | `VJ N2` | Mohanam has no N |
| N3 inserted | `VJ N3` | Leans towards Kalyani |
| R1 in place of R2 | `SW R1 for R2` | |
| G2 in place of G3 | `SW G2 for G3` | |
| D1 in place of D2 | `SW D1 for D2` | |
| A stretch of plain, gamaka-less straight runs | `GM plain runs` | Sounds like Hindustani Bhupali |
| A held swara 25 or 50 cents off | `IN D2 -25`, … | |

**Mistakes you did not plan:** if one slips into a correct take, label it too, with `ACC`: `ACC D2 for D1` (a wrong swara in place of a right one) or `ACC M1` (a swara the raga does not use). These are the most valuable labels of all. If a whole phrase drifts into another raga, `DR` and the raga: `DR Kamavardhini`.

## 4. Labelling in Audacity

1. Open the take. Make a label track: **Edit → Labels → Add Label at Selection** (Ctrl+B).
2. For each mistake, drag across it on the waveform, from where the wrong note starts to where it ends (a tenth of a second either way is fine), press Ctrl+B and paste its label from the code list.
3. **File → Export → Export Labels**, saved beside the WAV with the same name and `.txt`: `mohanam_mistakes_D_t01_2026-12-07.wav` → `mohanam_mistakes_D_t01_2026-12-07.txt`.

About 2–3 minutes of work per minute of mistakes. A label must be a span, not a single point.

## 5. Naming and the sheet

- **File names:** `raga_type_sa_take_date.wav`, all lower case except the Sa: `mayamalavagowla_alapana_D_t03_2026-12-06.wav`, `mohanam_mistakes_C#_t01_2026-12-07.wav`. Raga: `mayamalavagowla` or `mohanam`. Type: one of the six in section 2. Take: `t01`, `t02`, … counting each type of each raga separately.
- **The sheet** (`sheet.csv`, from `sheet-template.csv`), one row per WAV:

  | Column | What to write |
  | --- | --- |
  | `file` | The WAV's path inside the recordings folder, e.g. `mayamalavagowla/mayamalavagowla_alapana_D_t03_2026-12-06.wav` |
  | `raga`, `type` | As in the file name |
  | `sa_name`, `sa_hz` | The drone's Sa: `D`, `293.66` |
  | `drone` | `earphones` or `speaker` |
  | `mic` | Which microphone or phone, the same words each time |
  | `session_date` | `YYYY-MM-DD` |
  | `share` | `yes` if these takes may ever be shared beyond the team (for example in a published dataset), otherwise `no` |
  | `notes` | Anything unusual: a cold, a noisy moment, a different room |

- **Folder:** `recordings/mayamalavagowla/` and `recordings/mohanam/` with each WAV and its `.txt`, and `recordings/sheet.csv`.

## 6. After every session: run the checker

From `research/conformance/`, with the project's Python environment (its README):

```
python -I ingest_recordings.py data/recordings            # format, level, clipping, names, sheet, labels
python -I ingest_recordings.py data/recordings --pitch    # also: does the Sa in the sheet match your singing?
```

It lists each take as `ok`, `warn` or `FIX`, with what to fix, and ends with how far each raga is towards the goals in section 2 and which labels you have so far. Fix every `FIX` (usually a sheet entry or a label) and run it again; re-record only for clipping, the wrong sample rate or a wrong Sa. It writes `manifest.json`, which the scoring uses, and `problems.txt`. When a session shows no `FIX`, upload the new WAVs, their `.txt` files and `sheet.csv`.

## 7. Done when

- **First goal:** both ragas with 30 minutes of correct alapana and 5 minutes of labelled mistakes, every kind in section 3 at least twice, over at least two days, the checker clean.
- **Full goal:** 45–60 minutes of alapana and 10 minutes of mistakes per raga, over three days or more, with the scale, composition, hard-but-correct and other-Sa takes.

Then the pipeline teammate scores your takes (`evaluate_singer.py`) and sends you `flags.csv`, every moment the coach flagged. For each row, listen and fill in `verdict` (`right`, `wrong` or `unsure`) and, if useful, `comment`.
