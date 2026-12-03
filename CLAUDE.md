# Working on Vocal Gym

Vocal Gym is a Carnatic practice system. This repository holds its rule-based core: a raga–tala constraint engine (`src/engine/`), a command line tool (`bin/`, `src/cli/`) and web pages built from `web/` into `site/`. Read `README.md` before changing anything.

## Commands
- `npm test`: node:test suite (must stay green).
- `npm run build`: bundles the engine with esbuild and writes the `site/` pages.
- `npm run smoke`: loads the built pages in jsdom and drives every control.
- `npm run check`: `npm run profiles`, the tests, the build and the smoke test.
- `npm start`: the web app at http://localhost:3000 (accounts in `var/vocal-gym.db`; Node 22.13+). `npm run e2e`: drives the app in headless Chrome or Edge.
- `node scripts/make-icons.js`: redraws the app's install icons from the logo.
- `node scripts/import-repertoire.js`: re-imports the repertoire from carnaticnotations.blogspot.com into `data/repertoire/` (`--save-feed f.json`, then `--cache f.json` to re-run offline; `--report` lists the lines off the cycle). Edit the importer, never the generated JSON.
- `node scripts/lessons.js --report`: how each lesson from the book in `data/lessons/` compares with the other version, and which notation is used. `python scripts/lessons-extract.py <folder with the PDF> [--lib dir]` re-reads the book (needs pymupdf and numpy; nothing else does).
- `node scripts/octave-review.js`: rewrites `docs/octave-review.md`, every suggestion of the octave checks, strongest first (`--check` to compare).
- `node scripts/repertoire-stats.js`: rewrites the numbers in `docs/repertoire-status.md`, the repertoire's stats and working notes (`--check` to compare). Read that file before changing the repertoire.
- `node scripts/mine-repertoire-phrases.js`: phrases for the rare melas that have none, from the repertoire (`--report` to preview), then `node scripts/check-raga-profiles.js --fix` and `npm run profiles`.
- `node scripts/octave-accuracy.js`: rewrites `docs/octave-accuracy.md`, how far to trust the octave checks, with a sample to mark by hand (`--check` to compare).
- `node scripts/phrase-reviews.js`: lists teachers' verdicts and suggestions from the Phrase review page (`--json`). It changes nothing.
- `node scripts/check-raga-profiles.js`: validates `data/raga-profiles.json`. Add `--fix` to recompute its checked fields.
- `node scripts/solkattu-bank.js`: builds `web/shared/solkattu-bank.js`, the recorded syllables for jathi playback, from WAV recordings (`docs/solkattu-recording.md`). `--clear` empties it.
- `node scripts/mridangam-wav.js --strokes --out dir/` (or `--sollus "tha ka dhi mi" --out x.wav`): renders the synthesized mridangam of `web/shared/mridangam.js`. Its stroke table comes from `research/calibration/mridangam/` (`docs/research/mridangam-synthesis.md`); regenerate it there rather than editing the numbers.
- `research/conformance/`: the raga conformance coach's research code (Python, in a virtual environment under the ignored `tmp/`; its README lists every step): CompMusic and Saraga-Carnatic-Melody-Synth fetchers, the held-note rule baseline, the raga contrast models (`contrast.py`), the pitch-tracker benchmark, checks of the stated Sa and of a pretrained 150-raga classifier on Saraga and Hugging Face audio, and a Colab notebook. Data and outputs stay out of git.

## Rules
- **Hard rules belong in the feasibility tables. Taste belongs in scores.** Never relax a hard guarantee (exact length, raga direction rule, range, landing) to reach a soft goal.
- **Temperature is creativity:** `score = (1 − c)·F + c·N`, with `c = T / 2`, and τ never reaches zero.
- **Determinism:** the same inputs and seed give the same output. Use `rng(seed)` from `src/engine/random.js`; never use `Math.random` in the engine.
- **`src/engine` stays dependency-free and browser-safe.** No Node built-ins.
- **Raga knowledge comes only from `data/raga-profiles.json`, with sources.** Do not invent phrases. The research behind it is in `docs/research/raga-profiles-report.md`. The repertoire (`data/repertoire/`) is notation to read and sing, credited to its site. It feeds the generators in one way only: `scripts/mine-repertoire-phrases.js` writes the runs a composition repeats into the profiles, each with its composition as source, and only for ragas with no phrase from anywhere else. Nothing reads the repertoire at run time. A singer's corrections are rows of `notation_edits` (`server/edits.js`), laid over the imported files when read; nothing writes to `data/repertoire/` but the importer. Lessons from books are merged by the importer too (`scripts/lessons.js`), and the choice between versions follows its measures: add a version to `SAME`, do not pick one by hand. Update the notes in `docs/repertoire-status.md` when a decision changes.
- **Edit `web/` and `src/`, never `site/`.** Rebuild with `npm run build`, and commit the rebuilt `site/`.
- **Keep the public API backward compatible.** Deprecate, don't remove.
- **Update the docs with the code:** README sections, CHANGELOG, tests, and Module C of `web/research-plan/index.html` when the generator changes.

## Current work
The plans in `docs/plans/` (kalpana v0.3 and v0.4, gamaka audio) are implemented; see `CHANGELOG.md` (0.11.0 now: Voice Check, vakra and bhashanga ragas, phrase review, routines assigned by link; 0.10.0: the Kolam Threshold look and sign-in with Google or email; before it, the repertoire, with the lesson books, corrections at import and a singer's own edits). Gamaka stays a rendering layer only: it must never change the generated notes, and raga-specific gamaka rules go in `gamakaRender` in `data/raga-profiles.json`, each with a source.

The app (`app/`, `server/`) follows `DESIGN.md`: keep its navigation, materials, spacing scale, one primary action per region and the reduced-motion fallbacks when adding pages. No eyebrows above headings, and outside the home page's 3D threshold (`app/js/threshold3d.js`) and the melakarta wheel (`app/js/mela-wheel.js`) only the kolam's line moves, only with the music. Sign-in lives in `server/signin.js` and `server/notify.js`, set up with `.env.example`. Voice Check only collects and measures (`src/engine/voice-check.js`, `server/voice-check.js`): it must not judge a voice or be presented as a medical test, and recordings are not uploaded. What Phase 1 still needs is people: the ethics protocol is a draft (`docs/ethics-protocol.md`), and the teacher panel is not recruited. A raga's vakra rules live in `src/engine/ragas.js` (`krama`, `deny`, `oneWay`), with their sources in the profile's `scale.krama`, and are enforced only in `makeProjector`.

Phase 2 has begun with the raga conformance coach, for Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani only (`docs/research/raga-conformance-coach.md`; read it first). In the app it is Sing and see (`app/js/pages/sing.js`) over `src/engine/pitch-track.js`: YIN, and a held-note rule whose settings (0.15 s, 35 cents) were measured on concert recordings; change them only with new measurements. It judges held notes only, never uploads sound, and asks for the drone in earphones, because YIN fails when the drone reaches the microphone. The contrast model for what is sung in movement (a TCN over 40 ragas with twenty synthetic single-swara mistake classes, read through one combined flag; section 10.5 of that document) is still in research; it catches only the kinds of mistake it was shown, so a new raga or mistake must be added to its training to be caught, and what it needs next is a learner's recordings (section 8 of that document).