# Raga conformance: data, baseline, models and benchmarks

Research code for the raga conformance coach, scoped for now to Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani. The plan and the literature are in `docs/research/raga-conformance-coach.md`. Nothing here is part of the engine (`src/engine` stays dependency-free).

Sections 1 to 4 need Python 3 with `numpy` (and `matplotlib` for plots). Sections 5 to 8 also need PyTorch, scikit-learn, librosa (for planting mistakes) and the pitch trackers; on this project they live in a virtual environment inside the ignored `tmp/` folder, made with every cache on the project's drive:

```
python -m venv tmp/venv
tmp/venv/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
tmp/venv/Scripts/python -m pip install numpy scipy pandas scikit-learn matplotlib soundfile mir_eval onnx onnxruntime pesto-pitch torchcrepe swift-f0 rmvpe-onnx librosa
```

Run with `python -I`, as the other research scripts are. Downloads go to `data/` and outputs to `out/`; both are ignored by git.

## 1. The CompMusic features

```
python -I fetch_compmusic.py data/compmusic              # the four ragas and 13 contrast and allied ragas, 12 recordings each
python -I fetch_compmusic.py data/compmusic --ragas four # only the four
```

Recordings already on disk are skipped, so re-running after a change of ragas fetches only what is new.

This reads only the needed files out of the 3.6 GB archive of the Indian Art Music Raga Recognition Dataset (features), [Zenodo 7278506](https://zenodo.org/records/7278506), CC BY 4.0, with HTTP range requests: per recording, the pitch contour (`.pitch`: time and Hz, 4.44 ms hop, 0 when unvoiced), the tonic (`.tonic`, `.tonicFine`), flat-note segments (`.flatSegNyas`) and the tani's time spans (`.taniSegKNN`). Folders are named by profile id: the four are `mela15` Mayamalavagowla, `mohanam`, `mela22` Kharaharapriya and `mela65` Kalyani. The single-swara contrasts are `mela51` Kamavardhini (Mayamalavagowla with M2), `mela29` Sankarabharanam (Kalyani with M1) and `mela28` Harikambhoji (Kharaharapriya with G3). The allied ragas are `bilahari`, `purvikalyani`, `saveri`, `gaula`, and Kharaharapriya's janyas `sriranjani`, `kapi`, `madhyamavati`, `sri`, `mukhari` and `ritigaula`. `manifest.json` lists the recordings, with artist and title.

The contours were extracted from concert mixes, so they include violin answers and some octave errors. Credit the dataset (Gulati et al.) in anything built from it.

## 2. Contours in cents, and held segments

`contour.py`: pitch to cents above the recording's Sa, a 5-frame median, and held segments (pitch within 30 cents of its running mean for at least 80 ms). Swaras of a raga come from `data/raga-profiles.json`.

## 3. The rule baseline

```
python -I baseline.py data/compmusic out
```

For every recording and each of the four ragas' rules: how many held segments sit clearly (within 35 cents) on a position the raga does not have, per minute of voiced singing, for minimum holds of 0.08 to 0.40 s. On a raga's own recordings these are false alarms; on other ragas' recordings, what the rules catch. It also writes each raga's measured intonation (where each swara's held segments sit relative to the 12-tone reference). Results: `out/baseline.json`.

## 4. Plots

```
python -I plot_contour.py data/compmusic RAGA MBID START LENGTH out/x.png [--rules RAGA]
```

A stretch of contour on the raga's swara grid, with held segments; red where the rules would flag, orange where a held note sits between two positions. `--rules` checks against another raga's swaras.

## 5. The raga contrast model

```
python -I windows.py data/compmusic out/windows3s.npz                       # 3 s windows at a 10 ms hop, and whole contours
git clone --depth 1 https://github.com/MTG/RISE tmp/RISE                     # the pretrained RISE encoder (MIT)
python -I embed_rise.py out/windows3s.npz tmp/RISE/checkpoints/encoder.pth out/rise3s.npy
python -I contrast.py out/windows3s.npz out/rise3s.npy tmp/RISE/checkpoints/encoder.pth out/contrast2 --models hist,pos,rise,tcn
python -I contrast.py out/windows3s.npz out/rise3s.npy tmp/RISE/checkpoints/encoder.pth out/contrast2 --models hist,pos,tcn --oe
```

`contrast.py` scores each window for the 17 ragas with up to five models (`hist`, a pitch-class histogram; `pos`, a head on explicit swara position; `rise`, frozen RISE with that position; `tcn`, a dilated CNN on the contour; `riseft`, RISE fine-tuned), in four-fold cross-validation by whole recording, and tests each against the mistakes the coach must catch: the single-swara pairs, and held-out correct windows that sing the differing swara, warped to the neighbour's position with their gamaka kept (reported also for the windows where the swara is never held, the ones the held-note rule cannot judge). Results: `out/contrast2/contrast.json`; they are written up in section 10 of `docs/research/raga-conformance-coach.md`. **The model carried forward is `tcn --subst` on all 40 ragas, read through the combined flag of `combine.py`; the histogram model is its backup; RISE is dropped.**

Options: `--oe` adds outlier exposure (warped training windows labelled as the neighbour). `--subst` adds a class for every single-swara mistake of the four ragas (a swara moved a semitone, from its profile), trained on warped windows, and tests each. `--exclude RAGAS` and `--exclude-sub CLASSES` leave ragas or mistake classes out of training and test whether the left-out raga's real phrases are still flagged (leave one raga out). `--folds-from OTHER.npz` keeps another windows file's folds for the recordings both share (to compare 17 and 40 ragas on the same recordings). `--only-fold K` runs one fold, in a quarter of the time. `--final` also trains on every window and saves `model_<name>.pt` with the flag thresholds cross-validation set (`--final-only` skips the cross-validation); `load_scorer()` reads one back to score new singing. `--quick` runs one epoch of everything, as a smoke test. `--tcn-epochs N` and `--tcn-channels C` change the TCN's training length (default 12) and width (default 64), and tag the run's name (`tcn-e24`, `tcn-c128`). For `riseft`: `--rise-epochs`, `--rise-enc-lr` (the encoder's rate as a share of the head's) and `--rise-range` (the cents mapped onto RISE's pitch channel). `rise_encoder.py` holds the two RISE classes, copied with their MIT notice.

Fine-tuning RISE (`--models riseft`) needs a GPU: `colab_finetune_rise.ipynb` runs it on a Colab T4, from the bundle `python -I make_colab_zip.py` writes to `out/` (the code, `contour.py` and the windows; no audio). Colab results are kept in `out/colab/`. On this laptop the other models train on the CPU, one job at a time: two at once ran out of its 16 GB.

Forty ragas: `python -I fetch_compmusic.py data/compmusic --ragas every`, then `python -I windows.py data/compmusic out/windows40.npz`, then `contrast.py out/windows40.npz … --subst --folds-from out/windows3s.npz`.

Scoring the saved predictions again: `rescore.py` compares a single named neighbour with "any other raga" (and a version gated on a foreign swara), without retraining. `combine.py WINDOWS LOGP EDITS OUT.json` reads a `--subst` run's predictions (`logp_<name>.npy`) and warped windows (`edits_<name>.npz`) and measures the combined flag: drift into the raga's neighbours (`NEIGHBOURS` in `contrast.py`, from the profiles' allied ragas) or a mistake class, with one shared threshold budget of 2% of correct singing. The results are in section 10.5 of the research document: the model carried forward is `tcn --subst` on all 40 ragas, read through the combined flag.

## 6. The pitch-tracker benchmark

```
python -I fetch_scms.py data/scms                 # 12 excerpts per test artist of Saraga-Carnatic-Melody-Synth (CC BY 4.0)
python -I pitch_bench.py data/scms out/pitch_bench.json
```

The tracker `yin` is the app's (`src/engine/pitch-track.js`): 30 ms windows and the bridge, which keeps a frame the strict threshold drops when it continues the line (section 10.14 of the research document). `yin-strict` is the app's tracker before it (50 ms, strict threshold only), for comparison: `--trackers yin,yin-strict`. Besides accuracy the benchmark reports the share of voiced frames each tracker keeps. `evaluate_singer.CACHE_NAME` gives each tracker's version its own name in `out/pitch_cache/`, so a changed tracker never reads stale contours (the old `yin` contours are `yin-strict`'s).

RMVPE, PESTO, CREPE tiny, SwiftF0 and YIN (the algorithm and settings of `src/engine/pitch-track.js`) on 60 excerpts with exactly known pitch, in three conditions: `mixture`, as published (with accompaniment); `clean`, a synthetic solo voice on the same pitch over a tanpura 10 dB down (the drone from a speaker); `solo`, the same voice with no drone (the drone in earphones). It reports the usual raw pitch accuracy and, for the coach, the error on held notes and on gamaka movement. Results are saved after each excerpt (`out/pitch_bench.json.rows.jsonl`), so an interrupted run resumes; `--conditions` and `--trackers` choose what to run, and CREPE full (`crepe-full`) is left to a GPU. Written up in section 10.4 of the research document: RMVPE for research, YIN in the app with the drone in earphones. CREPE runs on the GPU when PyTorch sees one.

## 7. Checks on real audio

```
python -I fetch_saraga_audio.py data/saraga_audio                 # opening 8 MB of Saraga recordings in the four ragas and their neighbours
python -c "from huggingface_hub import snapshot_download as s; s('sarayusapa/carnatic-ragas', repo_type='dataset', local_dir='data/hf_carnatic_ragas')"
python -I extract_hf_clips.py data/hf_carnatic_ragas data/hf_clips
python -I verify_tonic.py data/saraga_audio out/tonic_saraga.json
python -I verify_tonic.py data/hf_clips out/tonic_hf.json --per-label 25
python -I raga150_check.py SPACE_DIR out/raga150.json data/saraga_audio data/hf_clips --per-label 120
```

`fetch_saraga_audio.py` reads Saraga 1.5's metadata from its 14 GB zip by range requests and fetches only the start of each wanted MP3 (mix and, where there is one, the vocal track) with its tonic and MusicBrainz id. `extract_hf_clips.py` unpacks `sarayusapa/carnatic-ragas` with each clip's Sa; it states no licence, so it is for private evaluation only. `verify_tonic.py` checks each stated Sa against the raga's own swaras under all twelve shifts. `raga150_check.py` tests `jeevster/carnatic-raga-classifier` (its Space downloaded to `SPACE_DIR`; no licence, evaluation only) on 30, 10 and 5 s clips. Written up in section 10.7 of the research document.

## 8. A singer's recordings, and scoring audio end to end

```
python -I ingest_recordings.py data/recordings [--pitch]       # check a session against the protocol; write its manifest
python -I evaluate_singer.py data/recordings out/eval_singer   # score it: report.json and flags.csv
python -I plant_mistakes.py data/hf_clips data/planted_hf --labels Mayamalavagowla --per-label 250
python -I evaluate_singer.py data/planted_hf out/eval_planted_hf
```

The singer records with `recording-kit/` (its README: what to sing for Mayamalavagowla and Mohanam, the mistakes to plant and their label codes, naming, the sheet) and runs `ingest_recordings.py` after each session: it checks every take (WAV, mono, sample rate, clipping, level, the opening silence, the file name against the sheet, the Sa's name against its Hz, and every label against the raga's codes) and, with `--pitch`, the stated Sa against the singing. It writes `manifest.json` for the takes that pass, and a tally against the protocol's goals.

`evaluate_singer.py` hears a recording as the coach would: pitch from RMVPE and YIN, cents above the take's Sa (moved by whole octaves to where CompMusic's singing sits, since a Sa is often stated an octave above the singer's), then the held-note rule and the contrast model saved by `contrast.py --final`, through the combined flag at the thresholds `combine.py` saved (3 s windows every second; overlapping flagged windows are one flag, named by the strongest). With labels, each is caught when a flag overlaps it within 0.5 s, and named when the flag's swara is the label's; flags overlapping no label are false flags. It reads any manifest (`fetch_saraga_audio.py`, `extract_hf_clips.py`, `plant_mistakes.py`, `ingest_recordings.py`); `--skip-suspect` leaves out takes whose stated Sa fails `verify_tonic.check`. `flags.csv` lists every flag with empty `verdict` and `comment` columns, for the singer's review.

`plant_mistakes.py` makes a test set of mistakes inside real audio before the singer's arrive: in each take it finds stretches of 0.3–1.5 s that stay in one swara's region, and pitch-shifts the audio of that stretch alone by the semitone of one of the raga's mistake classes (a held or moving `SW <new> for <old>` label), keeping only shifts the pitch tracker confirms. Anything else sounding at that moment (a drone) shifts too, and a planted mistake is not a real one; it tests the chain, not the singer. `--seed` and `--gap` choose and space the stretches; `--sham F` puts a share F of them through the same processing with no shift (`SHAM <swara>`, a control); `--method world` shifts with the WORLD vocoder (pyworld), which keeps the formants, instead of librosa's phase vocoder. RMVPE reads long takes in 4-minute blocks with 2 s of context (`pitch_bench.rmvpe_long`; on the 5-minute scale take, 99.9% of frames agree in voicing and the 99th percentile differs by 0.4 cents).

```
python -I plant_mistakes.py data/recordings out/planted_day1/librosa_s11 --labels Mayamalavagowla --max-s 800 --seed 11 --gap 8 --sham 0.25 --method librosa
python -I catch_rate.py --planted out/planted_day1/librosa_s11,out/planted_day1/world_s11 --out out/catch_rate_day1
```

`sustain_check.py` measures sustained notes (section 10.13) on the CompMusic recordings: false flags on each raga's own recordings and flags on others', with held notes alone and with held and sustained notes, the time flagged, and any old flag lost. `plant_mistakes.py --min-len 0.8 --max-len 2.5` plants whole sustained notes; `catch_rate.py --sustained` reads them as the app does (`evaluate_singer.held_flags(..., sustained=True)`).

```
python -I sustain_check.py data/compmusic out/sustain_check
```

`catch_rate.py` scores the planted takes and the correct takes they came from with the held-note rule, the turning-point rule and the model. It reports the catch rate of each part and of all together (held and moving, by swara, by take, with Wilson intervals), whether the planted swara is named, false flags a minute on the correct takes, and the sham control against the same stretches untouched. The model's thresholds are set leave one take out, at several rates, with the app's in-sample thresholds and CompMusic's beside them. Each planting run is reported alone: seeds often choose the same stretches, so runs are replications. Section 10.12 of the research document.

Thresholds for other singers: the CompMusic ones do not carry over (section 10.8 of the research document), so set them on correct takes and test on others: `evaluate_singer.py CORRECT_DIR OUT --calibrate out/calib` writes `out/calib_<tracker>.json`, and `evaluate_singer.py TEST_DIR OUT --combine out/calib_rmvpe.json` scores with it. Never test on the takes that set them.

Same-swara neighbours: `combine.py … OUT.json --swara-neighbours` leaves out of the flag the neighbours whose swaras are all the chosen raga's (Saveri for Mayamalavagowla), and saves which it read (`flagNeighbours`), which `evaluate_singer.py` follows. The turning-point rule, for wrong swaras touched in passing: `evaluate_singer.py … --turn` (settings `TURN`, for the ragas it was tuned on; `--turn-all` for every raga), tuned with `python -I tune_turns.py CORRECT_DIR PLANTED_DIR out/tune_turns.json` on clips kept apart from every test. Pitch is cached in `out/pitch_cache/` (`--cache`). Section 10.9 of the research document.

`python -I compare_pitch_sources.py data/compmusic data/saraga_audio out/pitch_sources_vocal.json [--track mix]` puts each performance that is in both Saraga and CompMusic through both pitch sources (CompMusic's contour and RMVPE on Saraga's audio), aligned in time and with the same Sa, and compares their frames and the model's flags: it separates the tracker from the singing.

## 9. The model for the device

```
python -I export_onnx.py [--combine out/calib_yin.json] [--raga-combine mela15=out/calib_day1_yin.json] [--js ../../app/models/raga-coach.json] [--fixture ../../test/fixtures/conformance-model.json]
```

Writes `out/onnx/raga-coach.onnx` (the final model with its log-softmax: input `pos`, N × 6 × 300; output `logp`, N × 60) and `out/onnx/raga-coach.json` (the classes, the windowing, and each raga's thresholds and flag neighbours; by default CompMusic's, with Mayamalavagowla's from `combine40_swara.json`; with `--combine`, a singer's calibrated file). It checks the export against PyTorch and stops if they differ. `src/engine/conformance-model.js` is the engine's reading of the model (grid, octave shift, windows, input, combined flag); `--fixture` rewrites the test that keeps it equal to this code (`test/conformance-model.test.js`), so rerun it whenever `evaluate_singer.py`, `pos_input` or `combine.py` change how a contour is read; the fixture also holds the network's log-probabilities and the turning-point rule's output. `--raga-combine raga=file` takes one raga's thresholds from a calibration file and the rest from `--combine`. `--js` folds each batch-norm into its convolution, checks the folded network in numpy against PyTorch, and writes the weights and thresholds for the app (`app/models/raga-coach.json`, run by `runModel` in the engine; Sing and see's experimental phrase check). Sections 10.10 and 10.11 of the research document.