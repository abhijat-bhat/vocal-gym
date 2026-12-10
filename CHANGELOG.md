# Changelog

## 0.12.0 (unreleased)

- **The web app deploys on Vercel**, with its home page at `/` (`vercel.json`; README, section 15). `npm run build:vercel` puts the app's files together in `public/` (`scripts/build-app.js`), and `api/index.js` answers the API with the same code as `npm start`.
- **Accounts can live in a hosted database** (`server/hosted-db.js`): with `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` set, the same SQLite tables are kept in a hosted libSQL database, for a host that keeps no files. With none set on Vercel, the sign-in page says that accounts are not open yet. `npm start` is unchanged.
- **A sign-in code's five tries are counted before it is checked**, so guesses sent at the same moment cannot share one, and a right code works once however many requests carry it.
- **The pitch line no longer breaks in fast movement** (section 10.14 of the research document). YIN's strict threshold dropped about half the frames of fast singing: on the singer's takes it kept 78% of the frames RMVPE hears as voiced, and 52% where the voice moved fast, so Sing and see's line broke about three times a second. The tracker now reads 30 ms windows, and a frame the strict threshold leaves unvoiced is kept at a lenient one when it continues the line (the bridge, looking only backwards, so live and whole-take frames stay equal): 92% of voiced frames, 84% in fast movement, half the breaks. On the benchmark with the drone in earphones, 88% of voiced frames instead of 65%, gamaka error 8.1 cents instead of 12.4, held notes as before. Measured again on the singer's voice: the held-note rule catches as before (61–76% of planted mistakes, 21 of 21 sustained ones) with fewer false flags (0.74 a minute, from 0.87); the turning-point rule and the phrase check see more turns and windows (0.55 and 0.74 false flags a minute, from 0.43 and 0.65). The phrase check's Mayamalavagowla thresholds were set again on the new contours. `PITCH_STRICT` gives the tracker before (`research/conformance`: `yin-strict`; the pitch cache now names each tracker's version). Wrong swaras in fast runs are still mostly missed: no rule on pitch position alone separates them from gamakas (section 10.14), and section 10.13's stress table is corrected (0.5 s holds with wide vibrato were never caught by the kept setting).
- **A line one swara short is no longer read as a "link".** The importer called any row shorter than a cycle a link (a short phrase leading back into a line), and links are not checked against the cycle, so a line of 31 units in a cycle of 32 (Abhogi's jathiswaram, its charanam) showed no off-cycle tag while its beat lines fell one swara early. A link is now half a cycle or less, or ends on an anga line (`linkFits`, `isLink` in `src/engine/repertoire.js`), applied when the page reads a line, so no re-import is needed; the importer, `scripts/lessons.js` and a singer's edits use the same rule. 145 lines move from "link" to off the cycle, and the repertoire's score from 88% to 82.2% (`docs/repertoire-status.md`). The choice between lesson versions is unchanged.
- **A third octave check, `leap`**: one swara more than an octave from both its neighbours, both on one side, is offered an octave toward them. The `spike` check asks that the moved swara land within two steps of both, so a slip whose right reading is itself a leap went unflagged: Abhogi's jathiswaram prints `D S. R` (for `D S R`) and `S' S. D`. It adds 10 suggestions over the repertoire, each a plain slip, and lifts the catch of planted slips from 36.3% to 37.0% (`docs/octave-accuracy.md`, `docs/octave-review.md`). The page explains it: the swara sits more than an octave from both sides, and an octave toward them is still a leap, but one a singer makes.
- **Chords for an accompanist, in the Repertoire.** Tick *Show chords above the swaras* on a composition's page and each line shows the chords for a keyboard or guitar playing along, in the player's Sa: change Sa and they are renamed in place. They can also be played with the melody on a grand piano, synthesized in the browser with no samples, at a volume of your choosing (0 to 150%, changed live and kept on the device) (`chordsPlay`, `warmChords` in `app/js/audio.js`; `chordVoicing` puts the root in the bass and the chord close under Sa, below the voice). Carnatic music is not harmonised, so the page says this is a suggestion. The hard rule is that a chord holds only the raga's own swaras, so Mayamalavagowla gets C, D♭, E, Fm and their kin and never G or Am. Within that, a chord is chosen per anga (or per cycle) by how much of the melody it holds, weighted by length and beat, with a cost for each change and Sa favoured at the ends, by a Viterbi search over the section (`src/engine/chords.js`: `chordsIn`, `harmonise`, `chordSpelling`, `chordName`, `CHORD_KINDS`, `CHORD_DEFAULTS`). It is worked out with Sa = C and transposed, each root spelled on the letter of its swara (Mayamalavagowla in D: D E♭ F♯ G A B♭ C♯). `test/chords.test.js`, 6 tests, one over every imported composition.
- **The raga conformance coach begins**, scoped to Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani (`docs/research/raga-conformance-coach.md`): a literature review; the datasets checked raga by raga (the CompMusic Raga Recognition features hold 12 recordings of each, CC BY 4.0; Saraga has none of Mayamalavagowla); the design, swaras read only from held notes plus a model of the contour for everything in movement, chosen over a Melodyne-style transcription because gamaka swaras cannot be labelled reliably enough; and a recording protocol for a singer's correct alapanas and deliberate mistakes.
- **Sing and see** (`#/sing`, in Tools). Sing with the drone and see your pitch drawn across the raga's swaras, a fixed page of 12 seconds that turns when full, so the line is the only thing that moves. A note held 0.15 s or more on a swara the raga does not use is marked and listed. The sound stays in the browser: nothing is recorded, kept or uploaded. It asks for the drone in earphones, because a drone from a speaker reaches the microphone. It judges held notes only.
- **Where concert singers hold each swara**, in Sing and see, for Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani: a small bar beside each swara (the middle half of held notes in 12 CompMusic concert recordings a raga), and the singer's own held swaras listed against it, as a guide to listen against. The measurements are a new sourced field of the profiles, `intonation` (`scripts/intonation-to-profiles.js`, validated by `check-raga-profiles.js`, compiled for the engine and never used by the generators).
- **Take review in Sing and see.** When a take ends (3 s of voice or more), or when a recording is opened from the device (any audio the browser can decode; the first 10 minutes are read), the whole take is read in a worker (`app/js/take-worker.js`) and shown at once: how much of the singing sits on the raga's swaras ("95% of your singing sits on Mayamalavagowla's swaras"), the whole line with every flagged moment marked, a close-up of any moment with its swaras named, the take to play back from that moment, a bar per swara for the time spent on it (swaras outside the raga in turmeric), and which ragas the swaras sung fit best, with a note when the swaras alone cannot tell two apart. Three kinds of flag: a held swara the raga does not use (the held-note rule), a swara touched in passing (the turning-point rule, Mayamalavagowla only), and a phrase the contrast model flags (below). The sound stays in the browser: the take is played back from memory and nothing is uploaded or kept.
- **A sustained wrong swara is caught with vibrato** (section 10.13 of the research document). A swara outside the raga held with a vibrato wider than about ±30 cents broke into pieces too short for the held-note rule, and a 2-second R2 in Mayamalavagowla sung with ±45 cents of vibrato was missed entirely. The engine now reads sustained notes too (`sustainedNotes`, `holdNotes`, `SUSTAIN_DEFAULTS` in `src/engine/pitch-track.js`; `contour.sustained_segments` in the research code, kept equal by a fixture test): the contour averaged over 0.2 s, runs of 0.4 s or more, the voice within 70 cents of their middle, so a kampita is not read as a note. A sustained note is read by its nearest position (`HELD_DEFAULTS.sustainMargin`, 50 cents). In a stress test over every position, voice and octave, whole-take and live, sustains with vibrato up to ±70 cents are caught 100% (0% before) and kampitas and sweeps never; on 480 concert recordings it adds one false flag in about 25 minutes of a raga's own singing and loses none of the old catches (`sustain_check.py`); in the singer's own takes, 21 of 21 planted sustained wrong swaras are caught and named (19 before). Sing and see, its review and the retake use it. `test/pitch-track.test.js`, 15 tests.
- **Practice at a flagged moment, in Sing and see.** For a held swara or a turn outside the raga, *Hear the difference* plays, over the drone, the pitch that was sung and then the raga's nearest swara (both when it lies halfway, as M2 between M1 and P), at the place concert singers hold it where the profile measured it. *Sing it again* plays that swara once, listens for 8 seconds, reads the retake with the same held-note rule and draws it: the wrong swara held again, another one, or none, and where the right swara was held against concert singers. Nothing is recorded or kept.
- **Where you hold each swara, in the take review**: a strip per swara, 60 cents either side of its equal-tempered place, with concert singers' middle half and middle (the profile's `intonation`, four ragas) and the middle of the singer's own holds; a swara held outside their middle half is marked. A guide, not a rule.
- **The contrast model runs in the app, as an experimental phrase check** (off by default: on planted mistakes it added 0–2 points to the rules at its thresholds, section 10.12; tick it to see its flags). `export_onnx.py --js` folds each batch-norm into its convolution and writes the weights as `app/models/raga-coach.json` (461 KB); `runModel` in `src/engine/conformance-model.js` runs the network in plain JavaScript (about 45 ms a window, within 1e-3 of PyTorch on the fixture), with `loadModel`, `turningPoints`, `turnFlags` and `mergeFlags` (the research code's turning-point rule, overlapping flags merged), `swaraTime`, `contourTime`, `fitShare` and `matchRagas`. Mayamalavagowla's thresholds are calibrated on one session of one singer's correct takes (four takes, 2026-12-09; section 10.11 of the research document); the other ragas keep CompMusic's. It has not been tested on a second session, so it is labelled experimental, its flags are drawn as a band of their own along the top of the line, and each says it comes from the phrase check. `test/conformance-model.test.js`, 9 tests.
- **A catch rate on the singer's voice** (section 10.12 of the research document). Wrong swaras were planted in the singer's correct Mayamalavagowla takes, with two shifters (phase vocoder, WORLD) and a sham control, and scored with the model's thresholds set leave one take out (`catch_rate.py`; `plant_mistakes.py --seed --gap --sham --method`). With YIN, the held-note and turning-point rules catch 53–67% of them (69–81% of those with a held note) and name the planted swara. At the app's rate the model adds 0–2 points; at 10% it adds 4–14, for 3.1 false flags a minute. The sham stretches are flagged no more than the same stretches untouched. RMVPE now reads long takes in blocks, so a 12-minute take fits in memory.
- **Pitch following in the engine** (`src/engine/pitch-track.js`): YIN in 50 ms windows every 10 ms, for a whole recording (`trackPitch`) or live from the microphone (`PitchFollower`, which gives the same frames whatever the chunk size); cents above Sa; held notes; and the held-note rule (`readHeld`): held 0.15 s or more, within 35 cents of a position the raga does not use. Dependency-free and deterministic. `test/pitch-track.test.js`, 9 tests.
- **The held-note rule, measured** on 204 CompMusic concert recordings (17 ragas): it flags correct professional singing 0.10–0.32 times a minute, and fires 10 to 100 times as often on a raga that holds a swara the rule excludes (a raga whose swaras are a subset, like Mohanam against Kalyani, it cannot tell apart). It cannot see a swara sung only in passing: in 221 minutes of Kalyani, M2 is held for 22 seconds in all. Each raga's held swaras were also measured against equal temperament (G3 5–14 cents flat, Kharaharapriya's G2 and N2 about 20 cents flat, N3 15–24 cents sharp).
- **A raga contrast model, chosen from five** (`research/conformance/contrast.py`). A small TCN over 3 s windows, given swara position explicitly and trained with outlier exposure (warped windows labelled as the neighbouring raga), names the raga of 98% of held-out recordings among 17 and catches 51–71% of a neighbour raga's windows at 2% false flags. A wrong swara sung only in passing is still hard: 15–58% caught. The pretrained RISE encoder (MTG) was tried frozen and fine-tuned twice on a Colab T4 (`research/conformance/colab_finetune_rise.ipynb`) and dropped: it encodes a svara's shape, not its position, and caught at most 14% of those mistakes.
- **Beyond one named neighbour.** Scoring against "any other raga" fails (correct singing that uses shared swaras looks like several ragas), so twenty mistake classes were added, one for every single-swara mistake of the four ragas, made by warping correct singing; they name the wrong swara 93–100% of the time. A leave-one-raga-out test showed that a drift unlike anything in training is caught only at chance, so every likely mistake has to be shown. Trained on all 40 CompMusic ragas and read through one combined flag (drift into a neighbour named in the raga's profile, or a mistake class, together 2% of correct singing), it catches 32–53% of drift into each raga's closest neighbour and 12–74% of wrong swaras sung in movement, over all four folds (`contrast.py --subst --final`, `combine.py`; section 10.5 of the research document). Mayamalavagowla, with the least data, is the weakest on wrong swaras. The final model is trained on every window and saved with its thresholds. `--tcn-epochs` and `--tcn-channels` set the TCN's training length and width for experiments.
- **Checks on real audio** (section 10.7 of the research document). The stated Sa of Saraga recordings and of the Hugging Face clips, the only real Mayamalavagowla audio found, was tested against the raga's own swaras (`verify_tonic.py`): 23 of 27 and 95 of 100 confirmed, the right ones within about 10 cents of the sung Sa, and the suspects left out. A pretrained 150-raga classifier (`raga150_check.py`) names the raga of 76–90% of 30 s clips but only about one 5 s clip in five, so it cannot place a mistake and is not used.
- **The whole chain on real audio** (section 10.8 of the research document). `evaluate_singer.py` hears a recording as the coach would (RMVPE or YIN, cents above the Sa, the held-note rule and the model's combined flag) and scores it against labels; `plant_mistakes.py` plants wrong swaras in real audio by pitch-shifting single stretches; `compare_pitch_sources.py` puts one performance through CompMusic's contour and RMVPE. The held-note rule carries over: on Mayamalavagowla clips it flags correct singing 0.1–0.2 times a minute and catches 62–90% of planted held wrong swaras, naming them. The model does not yet: it flags correct singing of other singers two to four times its budget, and at thresholds set on other clips (`--calibrate`) adds little to the rule. The tracker is not the cause (RMVPE agrees with CompMusic's contour on 79–97% of frames of the same performance). So Sing and see keeps the rule alone, and the model waits for the singer's own takes. YIN with the drone in the recording hears a third of the singing: earphones are required.
- **Two follow-ups on real audio** (section 10.9). Same-swara neighbours (Saveri for Mayamalavagowla) can be left out of the model's flag (`combine.py --swara-neighbours`): a small gain, fewer false flags and a few more wrong swaras caught in passing. A turning-point rule for wrong swaras touched in passing (`evaluate_singer.py --turn`, tuned by `tune_turns.py` on clips kept apart from the tests) lifts those caught in Mayamalavagowla from 35% to 45% for 0.18 more false flags a minute, but fires on correct gamakas that dip below their swara in Mohanam and Kalyani, so it runs only for the raga it was tuned on and stays in research. `evaluate_singer.py` keeps each take's pitch in a cache.
- **A recording kit for Mayamalavagowla and Mohanam** (`research/conformance/recording-kit/`): what to sing, the mistakes to plant with a label code for each (one file per raga, checked against the raga profiles), naming, the sheet, and `ingest_recordings.py`, a checker to run after each session (format, level, clipping, names, labels, and the stated Sa against the singing), which writes the manifest the scoring reads. `combine.py` now saves its thresholds.
- **The model ready for the device, not in the app** (section 10.10). `research/conformance/export_onnx.py` exports the contrast model to ONNX (346 KB; within 1e-5 of PyTorch on 256 windows) with `raga-coach.json`: its classes, windowing, and each raga's thresholds and flag neighbours, CompMusic's or a singer's calibrated ones. The engine reads it as the research code does: `src/engine/conformance-model.js` (`gridContour`, `octaveShift`, `windowStarts`, `posInput`, `modelInput`, `readModel`, `MODEL_INPUT`), checked step by step against the research code's output on a real contour (`test/conformance-model.test.js`, 5 tests; its fixture is rewritten by `export_onnx.py --fixture`). Nothing in the app runs the model: it waits for calibration and fine-tuning on a singer's takes.
- **Pitch trackers benchmarked** on Saraga-Carnatic-Melody-Synth with exactly known pitch (`research/conformance/pitch_bench.py`): RMVPE, PESTO, CREPE tiny, SwiftF0 and YIN. With the drone in earphones YIN is as accurate on held notes as any (median error 1.7 cents); with the drone in the microphone it fails (a fifth of held notes off by more than 35 cents). RMVPE is the most accurate in every condition and is the research tracker.
- **The research code** is in `research/conformance/`: data fetchers that read only the files needed from the large Zenodo archives, the rule baseline, the contrast models, the benchmark, contour plots, and the Colab notebook. Downloads, outputs and its Python environment stay out of git.

## 0.11.0

- **Voice Check** (`#/voice`). A daily sung probe of about 90 seconds to the drone: sustained "aa" on Sa, soft "oo" on upper Pa, an "ng" siren, a messa di voce and the first sarali. The browser measures it (`src/engine/voice-check.js`): pitch steadiness, distance from Sa, harmonics to noise, cepstral peak, spectral tilt, soft onset, range, swell, drift. Recordings are never uploaded, and stay on the device only if the singer asks. The numbers, a three-item short form (not validated yet) and the context go to the account, and can be downloaded or deleted. It collects and does not judge: there is no strain estimate. Pain, a lost voice or about four weeks of hoarseness brings a referral to an ENT doctor or speech-language pathologist. `docs/ethics-protocol.md` is a draft for a committee and has not been approved.
- **Vakra and bhashanga ragas.** A raga can now carry its krama, denied moves and one-way variants (`src/engine/ragas.js`), and `makeProjector` enforces them, so every generator does. Fourteen janyas join: Begada, Sahana, Sri, Darbar, Nayaki, Kanada, Anandabhairavi, Bhairavi, Mukhari, Kapi, Huseni, Devagandhari, Dhanyasi and Sama, for 100 ragas. An anya swara enters only inside a sourced phrase, sung whole (`allowExceptions: 'documented'`, which the app uses). The raga picker shows the krama. Existing seeds keep their rounds unless they ask for this.
- **More sourced phrases.** 73 ragas now have usable phrases, up from 30. New: Darbar pages for the new janyas and for Ganamurti, Dhenuka, Ramapriya, Vakulabharanam, Natabhairavi and Simhendramadhyamam; repeated runs from shivkumar.org notation for Dheerasankarabharanam, Natakapriya, Bhavapriya, Shubhapantuvarali, Nasikabhushani, Rasikapriya and Bhairavi, with octaves inferred and marked so. For 17 rare melas with no published phrases, `scripts/mine-repertoire-phrases.js` reads the runs their compositions repeat, at a lower weight, with the composition as source and the raga's phrase confidence held at low; that evidence is thin, one or two compositions a raga. Because they change the mix of ragas, two tests now measure by group: unresolved leaps stay at 10% or less for every other raga and are counted per round in these, and the share of rounds with repetition or a yati is measured separately for ragas with and without phrases. 27 rare melas still have none, because neither a source nor a usable notation was found, and none were invented.
- **Phrase review** (`#/review`). A teacher hears each raga's phrases, gives a verdict and suggests others. Verdicts change nothing by themselves: `scripts/phrase-reviews.js` lists them, and what is accepted goes into the profiles with its source.
- **A teacher can assign a routine** by a link. A student adds their own copy; the teacher sees how many have, and nothing of their practice.
- **How far to trust the octave checks** (`scripts/octave-accuracy.js`, `docs/octave-accuracy.md`). They catch about a third of slips planted at random, and nearly always suggest the right fix for those. How many of the 933 real flags are right is still unknown: that needs the marked sample in that file.
- **The static pages take the Kolam Threshold look.** Eyebrows, emoji and text-glyph icons are gone from the app and the shared labs, with square corners throughout, and flour rather than turmeric for what is merely selected.
- The 3D threshold's performance check no longer counts its own idle frame cap as lateness.

## 0.10.0

- **A new look, built around Carnatic music: the Kolam Threshold.** The page is a polished red-oxide floor, with rice-flour white for the line and the type, turmeric for the one live or primary thing, black kadappa stone for the slabs that hold the work, and Athangudi tile between regions. There is a limewashed daylight theme with a kaavi line. Type is Arima and Hind Madurai, self-hosted. The glass, gradients, glows, tilt and aurora are gone. Every existing feature stays.
- **The threshold in three dimensions** (`app/js/threshold3d.js`, WebGL2 with no library). On the home page the kolam is laid in rice flour on a polished floor, by a brass lamp whose flame shows in the polish. The music lays the line with flour falling at its head, and sam goes through the floor as a ring. The pointer moves the eye and leans the flame, a drag walks round the figure, and touching a dot sounds its beat. A returning singer finds today's kolam there. The picture coarsens on a slow device, the drawn kolam returns if WebGL2 is missing or lost, and with reduced motion it stays still. Practice pages have no scene.
- **The melakarta wheel** (`app/js/mela-wheel.js`). The 72 ragas as a carved stone dial on the Melakartas page: twelve chakras of six, with the two madhyama halves facing, so straight across from any raga is the same scale with the other madhyama. Turn it, with weight, or click a raga to bring it to the index and hear it. In the hub, the raga's seven swaras are one line of flour, its own shape, and the swara being sung lights up. Arrow keys move a raga, Page keys a chakra. It takes the page's width, with the raga's name beside the index and its description below. The table is one press away, beside the description as before, stays in step, and takes over where the wheel cannot run.
- **The kolam keeps the tala.** `src/engine/kolam.js` makes a real pulli kolam for any tala: one dot per beat, and one closed line by construction (a mirror curve, its loops joined at crossings). In every player the audio clock draws the line around the dots, and it closes on sam. Nothing else moves it.
- **Home and Practice lead with today.** A returning student sees today's minutes, streak, last note and one Start, on the home page and at the top of Practice. A week is seven kolams, larger the longer you sang, and a missed day is bare floor. Routines are rows, with one primary Start. A newcomer can press Play and watch the line.
- **Sign in with Google, or with an email address and a code** (`server/signin.js`, `server/notify.js`). A code is six digits, kept only as a salted hash, good for 10 minutes, one use and five tries, with limits on how many can be asked for. Google uses the authorization-code flow with PKCE, state and nonce. An account can hold several ways in, and can never lose its last one. Usernames and passwords still work. Set up with `.env.example`: without a mail service, a server not in production prints the code on its console, and in production the method is not offered.
- **A session you can trust.** Time stops counting when you have been away for over five minutes, and the bar says when you left. On the finish page Spent can be corrected and Keep going resumes the session, and Back returns to the item before. A log is clamped to six hours rather than refused. The screen stays awake during a session, and in a session the player comes first on the page.
- **Practise first.** The Korvai lab now stacks its panels, with lessons or settings above and the lesson or result below. Alankaras and Kalpana swaras put the name, the player, the notation and the kolam on the floor, with the explanation after them and the settings on one stone threshold at the foot of the page. On a wide screen the kolam stands beside the notation; on a phone, while singing, the player shrinks to its clock and Stop and stays on screen, and the notation follows the lit line. A jathi's score is a kolam closed as far as the score goes.
- **Honest wording:** "Why this is correct" is now "What was checked", and Learn says what is guaranteed and what is not checked yet. Composers' names run together on the site are split for display.
- **Time this:** practice started in a tool can now be timed and logged. Alankaras and kalpana swaras open on the raga and tala you left.
- **The home page's claims are corrected.** 35 talas (with the chapu talas named separately), 86 ragas spelt out as 72 melakartas and 14 janyas, what works offline, and what "new patterns" actually avoids. "0 rules broken" and "any raga" are gone. The repertoire now appears on the page.
- **Accessibility:** controls are at least 44 px, the skip link no longer vanishes on hover, content is never hidden waiting for an animation, and print hides the chrome.

## 0.9.5

- **A review list of possible octave slips.** A mark left off a swara fills the tala just the same, so nothing caught it. Two checks now look for it (`octaveChecks` in `src/engine/repertoire.js`): one swara far from both its neighbours that an octave's move would bring close, and a run of swaras that reads differently from the same run elsewhere in the piece. `docs/octave-review.md`, written by `scripts/octave-review.js`, lists every suggestion, strongest evidence first. A flag is a question: how many are real slips has not been measured yet.
- **A "check octave" tag with a suggested fix.** A flagged line is tagged and the swara underlined. The note says why, and the fix is one click away. The swaras stay as written until a singer takes it; it then goes in their log of changes, where it can be undone. Nothing is corrected automatically, because a real leap would be damaged.
- **"Correct as written".** A singer can settle an octave question without changing anything. The tag becomes a quiet "octave ok", for that singer, on every line that reads the same. It lasts across visits and re-imports, returns if the line changes, and can be asked again from the line or the log (table `octave_ok`).
- **A raga's swaras, and only those.** A correction can use any variant, but only one its raga has: its printed scale, plus the anya swaras it is written with, like D2 in Bhairavi or N3 in Khamas. The raga profiles do not list anya swaras, so the importer finds them in the notation (`scale.also`): a swara the composition itself writes, one at least two other posts print, or one written in at least three cells of at least two other compositions, ragamalikas aside. Anything else is refused, on the page and on the server, and the rules panel lists what the raga allows. A swara the line already has may stay, so the rest of it can be corrected.
- **Octaves as far as needed.** Up to four marks each way (`S''''`, `N....`), drawn with that many dots and sung at that pitch.
- **Mahaganapathim corrected.** The Samashti charanam's `[S' , R' S]` is `[S' , R' S']` each of the 4 times, as a singer confirmed; the site has it wrong. It shows behind the "fixed" tag with what the site printed. `CONFIRMED_SLIPS` in `scripts/import-repertoire.js` holds such slips, so a re-import keeps them.
- **The editor states the notation's rules** in a panel beside the cells, and enforces more of them: variants that do not exist (`S2`, `M3`, `R4`), a variant after its octave mark (`R'2`) and a mark before its swara (`.N`). Every mistake is named, not only the first. A line off the cycle or an unusual octave only warns, and an octave warning offers its fix in the box.
- **Fixed:** a line with syllables could not be saved once made shorter, because the syllables past its new end were refused with no way to remove them. They are now dropped, and the editor says so first.
- **Tests:** the checks, what they leave alone, that every suggestion in the repertoire moves only octaves, the editor's rules, Mahaganapathim, and that the list matches the data. The end-to-end test takes a fix, undoes it, marks a line correct as written, and goes through the editor's rules.

## 0.9.4

- **Taken out of the repertoire:** Brahma Kadigina Padamu and everything of type Basics (Sarali, Janta, Datu, the sthayi and briga varisais, the alankarams, and the pages on swara representation, swara positions and melakarta ragas), leaving 1,549 compositions. `isRemoved` in `scripts/lessons.js` keeps them out at each re-import. The app's Alankara page and exercises are not the repertoire, and stay. An address or a routine item that pointed to one now says the composition is not in the repertoire.
- **The geetham meanings.** All 31 geethams of the Gurukulam notes have their meaning and word to word meaning in `data/lessons/gurukulam-meanings.json`, shown in a Meaning card of their own and listed with the sections. They go with the geetham whichever version's notation is used (17 show the site's notation, 14 the book's own), and are credited to the book with their pages. The notes have no text layer, so the pages were read by eye and checked against the book's glyph shapes. Their English spelling and grammar were then corrected, keeping each sentence's sense; the lyric lines and the glosses in brackets stay as printed.
- **`docs/repertoire-status.md`:** the repertoire's numbers in detail (the score, the marks, every marked composition, the versions compared) and working notes for changing it. `scripts/repertoire-stats.js` writes the numbers, the importer runs it, and a test fails if they fall behind the data.
- **Tests:** `test/lessons.test.js` checks every geetham of the notes has its meaning on the composition kept, and that the removed lessons are gone. The end-to-end test opens a meaning and a removed address.
- **Fixed:** `node scripts/lessons.js --report` stopped on a lesson whose site version a book had replaced. It now prints the decisions the last import stored.

## 0.9.3

- **The Gurukulam geetham notes are in the repertoire**, read into `data/lessons/` by `scripts/lessons-extract.py`. The PDF has no text at all: every letter is a vector shape, grouped by how it looks and labelled once. Of 441 swara rows, all fill their tala, once the book's own slips are read (`Pa` for P, a lower-case p, a dash for a karvai).
- **Where a geetham is in both the book and the repertoire, the notation that holds up is used** (`scripts/lessons.js`). Overlaps are found by comparing the swaras, because the titles differ too much, and were then checked by hand. Each version is measured on tala fit, raga, octave leaps, how much of the piece it has, and what the other confirms. The rules, in order: a line or two is no version to judge by; a version must fill the tala about as well as the best, so a garbled reading never wins by looking long; one with under half of the longest is a fragment; of the rest, the cleanest; between equals, what is already in the repertoire stays unless another is clearly better. Of 19 geethams in both, 17 keep the repertoire's notation and 2 use the book's.
- **What came in new (12 geethams):** Sri Gananatha Lambodara, Kunda Gaura, Kereya Neeranu, Padumanabha, Ganavidya Durandhara, Sri Himachala Suthe, Pahi Sri Ramachandra, Palaya Nagesvara, Bhuvanatraya Mohana, Janakiramana Te Namo, Vani Veena Pustaka Pani and Harihara Vinuta.
- **A composition keeps its id when another notation replaces it**, so routines and logs still find it. The post that gathered four Malahari geethams gives way to the four, and its old address leads to the first (`redirects` in the index).
- **The page says where each notation comes from**, and "Why this notation" shows the versions side by side. The app also corrects what a scale prints in this book: it numbers G and N by the twelve notes on most pages, so its scales are in the usual names, checked against the parent mela it names, with what it prints kept (`was`).
- **A re-import keeps all this:** `scripts/import-repertoire.js` merges the book each time it writes the data. `node scripts/lessons.js --report` prints every decision.
- **Tests:** `test/lessons.test.js`: the book as read, the measures, the rules, and what the repertoire ends up with. The end-to-end test opens a lesson, its comparison and a post that gave way.

## 0.9.2

Checked line by line against the site, the import had six kinds of mistake, and all were in the importer, not on the site. They are fixed there, so a re-import keeps them fixed.

- **Each line is now sung in the raga printed above it (ragamalikas).** A scale row after lines starts a new section in that raga, so a Mohanam passage is no longer sung in the Mayamalavagowla before it. So do a raga named beside a row, on a line of a heading (`Anandhabhairavi`), as a heading, in brackets (`pallavi (ranjani)`), first in a heading's words (`charaNam 4 - ranjani - …`) or numbered (`4. Nattai - …`). Scales listed together at the top start with the first, not the last. A raga named with no scale printed takes the scale other posts print, and says so.
- **The arohana is the arohana.** A name written `AbhEri- S …`, `bahudhAri - - S …`, or with no dash at all before its scale lost the arohana, and the avarohana stood in for it. The dash is now read in any spacing, as are `S’- S’`, `S’N3` and `Av:`.
- **A page's own scale is used**, wherever it is printed: above or below the table, or beside a note on the tala. Before, a post with its scale outside the table borrowed the scale other posts print; 32 differed. Now 52 posts borrow one (172 before), because they print none.
- **Typing slips in a scale are corrected, and the scale says what the site prints** (`was`, shown on the page): `F3` for G3 (the key beside it), `N#` and `Nn3` for N3, `P1` for P, `S1` for an upper S, `S 12 M1` for R, a top S with no mark, a last S with one, and a descending scale with no digits, which takes them from the arohana (so Vakulabharanam's N stays N2, not the common N3).
- **Rows that were lost are back.** Beside swaras, a note (`2 times`, `Repeat …`) or a raga's name made the importer throw away the whole row, or read it as sahitya. With the first cells below, that is 113 more lines in 22 compositions, each kept with the note beside it (`line.note`). So are the first cells of rows in a table whose first column is mostly numbers (5 compositions, 68 notes), and two blocks side by side (a line, and the next section's chittaswaram). A letter that is no swara in a row of swaras is read as the key beside it, if the raga has that swara and the rest of the row is swaras: `E` for R, `F` for G, `O` for P, and a stray syllable (`thaP`). Such a line is marked `fixed`.
- **The raga's name is the raga's name.** 212 compositions change: no more `AbhEri- S G2 M1 P N2 S’`, `sarasAngi - 27th mELakartha`, `01`, `Jathiswara`, `Nottuswaram` or `Kharaharapriya Janya` over Madhyamavathi. The raga filter no longer splits one raga under several names this way.
- **Lyrics printed outside the tables are kept**, as a section of their own, and so are headings squeezed into a narrow cell under swaras, which were read as syllables or lost. Links and requests to the reader are left out.
- **Sustains are written as singers write them: `,` for one unit and `;` for two.** `P , , ,` is `P, ;`: an odd one first, the first mark against its swara. On the grid, in the editor and in the log. A `;` never crosses a beat line or hides a syllable, and lights as one as it sounds. `;` can be typed in the editor. The stored notation keeps one comma a unit. `sustainText` and `sustainLayout` in the engine.
- **Left as they are:** the tables of `Alankaras` and `mELakartha rAgas`, which are reference sheets rather than lines to sing, and the slips that are not clear (`S‘`, `.` for a karvai).
- **On a phone, a long cell wraps** rather than running past the edge of the screen.
- **Tests:** posts in the site's markup for each of these; that every stored scale runs up then down, every section with lines has its raga, every name is a name, and every stored cell's sustains read back and draw every token. 125 tests in all. The end-to-end test sings a sustain and reads it in the editor.

## 0.9.1

- **The importer corrects the site's typing slips in the octave marks.** Checked against the site, line by line, the repertoire agreed on 21,534 of its 21,578 lines, but some marks were read literally and sung in the wrong octave. 371 slips in 142 compositions (257 lines) are now corrected (`swaraCell`, `scripts/import-repertoire.js`):
  - `‘N’D` is two lower notes, however long the run (it was an upper N and a middle D): a swara cannot be both lower and upper, so the `’` stands for `‘` on the next swara.
  - `’N`, with no swara before the mark, is a lower N (it was a middle N).
  - `R”` is an upper R (the `”` was dropped).
  - A corrected line keeps what the site prints (`fixed: [{ cell, was, why }]`), and the page marks it. `--report` lists every correction.
  - Left as written, because the intent is not clear: `S‘` (7; `M‘ R’` looks upper, `S‘ N D S` may mean `S ‘N`), `.` for a karvai (8), and rows with a letter that is not a swara, such as `S , R , G , F ,` (about 6, which are not imported as notes). The editor below can fix them.
- **Fixed: an octave mark on the far side of an underline's edge was lost.** The site's `NS’`, with only `NS` underlined, was read as `[N S]`, and `‘N,SS` lost its lower mark. The marks are now read across a cell's runs (19 lines).
- **A line off the cycle says so.** A tag beside a line tells how far it is from whole cycles of its tala (`1 over`, `½ short`), on 354 lines in 186 compositions. Pressing it opens a note: how long the line is, the cell where it first goes off, and a way into the editor. These are usually slips in the source, like abhayAmbikAyai's `P M P D , S’ D P , P D , D`, thirteen swaras in a cell of twelve, which shifts every sam line after it. They are shown and sung as written, because the right correction is a singer's call. Links, lead-ins, overlap cells and split lines are short or long on purpose and have no tag; nor do the 13 lines that fill whole cycles with uneven cells. The editor reports the same as you type, and the tag goes when the line fits. `cycleGap` and `offCycle` in the engine.
- **Correct the notation, and keep a log of it.** A singer can change any line for their own account: its swaras, its sahitya and its label, or add and remove lines. The app then sings their version.
  - **The editor** (a composition's page, Correct the notation, then ✎ beside a line): one box per cell, in the compact notation or the site's own marks; the line on the tala grid as you type, with a box under each swara for its syllable; what is wrong in words, and how the line fits the tala. A line that does not fill a cycle can still be saved.
  - **The log of changes** (on the composition's page): every change with what the line was and what it became, the swaras that differ marked, the time and an optional reason. Earlier and Later step through the changes and go to each line. Undo, and Use this version, are new entries, so nothing in the log is ever rewritten. The slips corrected at import are listed with what the site prints. **As imported** shows the piece without your changes, and **Back to the imported line** resets one line.
  - **All my changes** (`#/repertoire/changes`): every change, by day, with filters by composition and kind and a link to each line (`#/repertoire/<id>/change/<n>`).
  - **The imported files never change.** The edits are rows in a new table, `notation_edits` (`server/edits.js`), and the engine's `applyEdits` lays them over a composition when it is read, so they outlast a re-import: an edit finds its line by its text if the line has moved, and says so if the line has gone. They belong to one account, and are deleted with it.
  - **The engine:** `cleanCell`, `cleanLine`, `lineText`, `sameLine` and `applyEdits` (exported from the index), used by both the page and the server. Routes: `POST /api/repertoire/edits`, `edits/save`, `edits/restore` and `changes`, all needing a login.
  - **Tests:** the slips; typed cells; edits laid over a composition (changed, added, removed, moved and lost lines); that all 71,491 stored cells read back as written; the routes (one singer's edits stay theirs, a stale page cannot overwrite a newer change, the imported file is untouched, and deleting the account deletes the edits); and an end-to-end run through the editor and the log. 120 tests in all.

## 0.9.0

- **The repertoire: every composition of Carnatic Music Notations, to read and to sing.** [carnaticnotations.blogspot.com](https://carnaticnotations.blogspot.com/) (Balaji J.) offers 1,548 notations, "free for anyone to download and use". All of them are now in the app, each linking to its page there.
  - **The import** (`scripts/import-repertoire.js`, `scripts/repertoire-html.js`): the blog's JSON feed → `data/repertoire/index.json` and one `data/repertoire/c/<id>.json` per composition. The tables are laid out on their column grids (rowspan, colspan and label columns), and every swara row becomes a line of cells in a compact text: underlined groups (double speed) as `[ … ]`, `S’` and `‘N` as `S'` and `N.`. Sangatis are the stacked lines of a block; the sahitya row under them is lined up with the swaras by character column (the site uses a monospace font), so each syllable sits under its swara. The scale row gives each section its raga (a ragamalika changes it); posts without one take the scale other compositions in the raga print. The tala comes from the title, and the units per beat from the rows themselves (per section, when the nadai changes); a notation that does not follow its named tala is laid out on the tala it fills, and says so.
  - **Rows that are not a plain cycle** are kept in time: lead-ins that end on sam, lines split over two rows, a last cell that fills the next line's opening rests, and short links. Where a row fits only with a cell's underlined groups at four times speed, they are read so. Of 21,578 lines, 98.3% fill the tala's cycles or are one of these; the 361 others are slips in the source and are sung as written (`--report` lists them).
  - **The engine** (`src/engine/repertoire.js`, exported from the index): `parseCell`, `cellUnits`, `ragaOf` (a raga from a printed scale; a scale that is an engine raga's takes its id, so its sourced gamaka applies), `talaOf` (the site's tala names), `lineTokens` and `linePitches` (a swara without a digit takes its raga's variant for the direction it moves in), `playPlan` (a section's lines on one grid) and `rowFits`/`unitsPerBeat`. It only reads notation: nothing is added to the raga profiles.
  - **The page** (`#/repertoire`, `app/js/pages/repertoire.js`): search and filters by type, raga, tala, composer and language, with counts, and the pieces opened recently. A composition shows its raga's scale, tala and composer, its sections with their lyrics, and each line on the tala grid (sam, anga and beat lines, double-speed groups underlined, the sahitya under the swaras). Play sings a section with the raga's gamaka and lights each swara as it sounds, following down the page; ⟲ loops one line or sangati. Practice speed plays at ½, ¾ or the full tempo.
  - **Practice:** a new routine kind, `repertoire`, whose items can name a composition (`ref`), so Start opens it; "Start a session" times the piece and "Add to a routine" appends it to one of your routines. Logs keep the composition. A new starter routine, Repertoire.
  - **The player** (`pitchedJob`): `opts.scale` sings a printed scale, `opts.tempo` scales the tempo, `opts.offset` places the clicks for a lead-in, `opts.cellOf` maps the grid to the notation's cells, `opts.loop` loops one job and `opts.follow` keeps the playing row in view. `/api/render` accepts `scale` in place of `raga`.
  - **Navigation:** Practice · Repertoire · Tools · Learn. The service worker caches the list with the shell, and each composition once opened (cache vg-shell-0.9.0).
  - **Tests:** `test/repertoire.test.js` (the notation, ragas, talas, the play plan, the importer on a post in the site's markup, every imported composition, the routes and practice items); 116 tests in all. The end-to-end test finds a composition, plays a section, loops a line, adds it to a routine and logs a session of it.
- **Fixed: a slow page could overwrite the next one.** Moving on while a page was still loading (logging out, then opening Account at once) let the first page's error card replace the second page. `route()` now ignores a page whose move has been superseded.
- **The end-to-end test starts on more machines:** when the browser prints no DevTools address, it reads the `DevToolsActivePort` file the browser writes in its profile.

## 0.8.8

- **The website is for singers and their teachers.** Dancers are no longer mentioned anywhere in the app, the landing page, the playground, the research plan or the pitch: page labels, the glossary (karvai, jathi, chapu), the Learn page, a judge example and the audience lists are reworded. The jathi judge's sixth aspect is now called **Breathing room**, as it measures karvais, run length and phrase length; its id stays `dance` for the API, and its notes speak of reciting, not dancing. Two bibliography entries keep the titles of their sources.
- **The home page sample plays plain swaras** (no gamaka), whatever the gamaka setting: `pitchedJob` takes `opts.gamaka` to fix it for one job.
- **A cleaner, calmer layout** (`docs/design.md`; the "v0.8.8 layout" block in `app/css/app.css`). It follows the Nielsen Norman Group's usability heuristics and visual-hierarchy guidance and the Laws of UX, cited in the note. Every tool, control and route is still there; they are rearranged, not removed.
  - **Navigation.** Practice · Tools · Learn. The five tools sit in a menu, each with a one-line description and its colour. It opens on click or hover; Escape or a click outside closes it. Tools is lit while you are on one of them. On a phone, the drawer lists everything, and the brand no longer wraps.
  - **Page heads.** The quick starts are one scrolling line, and "How to use this page" is a small button that opens a popover (Escape or a click outside closes it). Each tool starts about 120 px higher.
  - **Tools.** The settings panel is glass like the cards, with faint rules between its steps, and stays beside the result on a desktop. On a phone or a narrow window the result comes first, and a Settings button jumps to the controls (the judge keeps its editor first).
  - **Rhythm.** One spacing scale (4–64 px), three heading sizes, and one gold primary action per region.
  - **Tests.** The end-to-end test reaches each of the five tools through the Tools menu.
- **A new look for the app: depth, glass and motion** (`app/css/app.css`, the design layer at its end; `app/js/fx.js`). Everything is hand-written; there is no library and nothing extra to download.
  - **A live 3D hero.** The home page stands on a "sound field": a mesh of travelling waves seen in perspective, in the saffron, violet and teal of the palette, with threads running into the distance like tanpura strings. It swells under the pointer, pauses when off screen or in a hidden tab, and follows the light and dark themes.
  - **3D cards.** Tool cards, practice cards and the floating sample panel lean toward the pointer, with a glare that follows it and their contents standing off the surface. The equalizer art moves while a card is held.
  - **Surfaces and type.** Glass panels with a lit top edge and deep, soft shadows, under a slowly drifting aurora and a fine film grain. Primary buttons are gold gradients with a passing sheen. Headlines and figures use gold-gradient type, the top bar has a hairline of light, and the home hero has figures (86 ragas, 38 talas, 72 melakartas decoded).
  - **Motion.** Content rises into place as it scrolls into view, one item after another, and each page enters with a short rise. On the practice page the streak is gold, the goal bar shimmers and the week's bars grow.
  - **Restraint.** With the system setting "reduce motion", all movement stops and the field draws one still frame. Tilt is skipped on touch screens. Both themes were checked.
  - The service worker caches the new script (cache vg-shell-0.8.8).

## 0.8.7

- **Accounts, practice sessions, logs and streaks; the app installs (PWA).** This builds the Phase 1 item "session flow, timers, logs, streaks (PWA)" from the research plan.
  - **The database.** A single SQLite file on this machine, `var/vocal-gym.db` (git-ignored; set `VG_DB` to move it). It uses Node's built-in `node:sqlite`, which needs Node 22.13 or later and no new package. On older Node, every other page works, and accounts answer 503 with the reason. Node prints a one-time "SQLite is experimental" warning (`server/db.js`).
  - **Accounts** (`server/auth.js`):
    - creating an account, logging in and out, changing the name, the daily goal and the password, and deleting the account with all its data;
    - passwords hashed with scrypt and a random salt;
    - logins kept as a random token in an HttpOnly, SameSite=Lax cookie (Secure over HTTPS), with only the token's SHA-256 stored, lasting 30 days;
    - five failed logins for a name, or twenty from one address, block further tries for 15 minutes;
    - these routes accept only JSON, which, with the SameSite cookie, stops cross-site request forgery.
  - **Practice** (`server/practice.js`, `app/js/pages/practice.js`, `app/js/session.js`):
    - **Routines:** three starter routines and the singer's own, as lists of timed items, each one of the tools or free practice. Routines can be written, reordered, copied and deleted.
    - **The session flow:** Start opens the first item's tool. A bar at the foot of every page shows the item, a timer (with a soft chime when its time is up), and Open, Pause, Next and Finish. It survives moving between pages, reloads and closed tabs. Finishing shows planned against spent time, a 1–5 rating and notes, saved to the log.
    - **The dashboard:** the streak and the best streak, today's minutes against the daily goal, the last seven days, and the history with older sessions on demand and deletion.
    - **Days and streaks** are counted on the singer's own calendar (the page sends its local date). A streak is still alive until the end of a day with no practice.
    - **Offline:** a session saved without a connection waits in the browser and is sent when the connection returns. The server stores it once, by its client id.
  - **Installable** (`app/manifest.webmanifest`, `app/sw.js`, `app/icons/`, drawn by `scripts/make-icons.js` from the logo). The service worker fetches every page file from the network first, so a running server always serves the newest code, and the cached shell opens offline. The API is never cached, except the raga and tala lists the shell needs.
    - Browsers install a PWA only from HTTPS or localhost. On a phone on your network the app works in the browser, but installing it needs the server behind HTTPS.
  - **API:** `/api/auth/register`, `login`, `logout`, `me`; `/api/account/update`, `password`, `delete`; `/api/practice/routines`, `routines/save`, `routines/delete`, `log`, `logs`, `logs/delete`, `summary`.
  - **The app:** Practice is first in the navigation, and an account button in the header shows who is logged in. The home page lists these as working now, not as coming next.
  - **Tests.** `test/accounts.test.js` runs on a fresh database file. It covers accounts (validation, case-insensitive names, the throttle, password change, refusing non-JSON posts), privacy between users, routines, logs stored once, the summary and streaks (across a year and a leap day, and a missed day), and deletion. The end-to-end test, with a database of its own, creates an account, runs a routine across two tools with the bar, logs it, sees a one-day streak, logs out and back in, and checks that the app is installable.
- **A melakarta and katapayadi explorer** (`src/engine/melakarta.js`, `web/shared/mela-explorer.js`, `docs/research/melakarta-katapayadi.md`). This builds the Phase 1 item "melakarta and katapayadi explorer" from the research plan. All the facts come from two sources, Wikipedia's "Katapayadi system" and "Melakarta" (read 2026-11-02), cited in the module and the note.
  - **The 72 in their 12 chakras.** For any mela it shows:
    - its swaras, worked out step by step from the number (the madhyama from the half; (n − 1) ÷ 6 gives R and G from the quotient, D and N from the remainder);
    - its chakra, and the number the chakra's name stands for (Indu, the one moon, is 1);
    - its six chakra siblings, its twin with the other madhyama, and the engine's janyas of it;
    - the scale on the twelve semitones, which can be played.
  - **The name gives the number.** The first two syllables of the IAST name are read by the stated rule: the last consonant of a conjunct counts, a vowel alone is 0, and the digits are reversed.
    - 65 names give their number by the rule.
    - Five (Cakravākam, Divyamaṇi, Viśvambharī, Citrāmbarī, Jyotisvarūpiṇī) need the ya, ra or va written beneath a consonant to be passed over. This convention is not in the sources, and the explorer labels it as such.
    - Two are exceptions: Siṃhendramadhyamam (the source notes it reads 87, and the spelling Sihmendra- gives 57) and Naṭabhairavī (it reads 10; the sources do not explain it).
  - **A decoder for any word,** in IAST or plain letters. Plain letters are ambiguous ("Natakapriya" reads 60 unless its t is ṭ), so the decoder lists the other readings they allow.
  - **A builder.** Choose R, G, M, D and N to find the mela. The 90 choices that are not melakartas are refused with the reason (two swaras on one pitch, or out of order).
  - **Engine:** `katapayadi`, `melaName`, `melakartaInfo`, `melaFromSwaras`, `katapayadiLetters`, `KATAPAYADI`, `CHAKRA_MEANING`, `MELA_IAST`.
  - **Command line:** `vocal-gym mela <n | raga>` and `vocal-gym katapayadi <word>`.
  - **API:** `POST /api/mela` and `POST /api/katapayadi`.
  - **Pages.** The app has a Melakartas page in the navigation, on the home page and in the glossary (chakra, katapayadi); `#/melakarta/29` opens mela 29. The playground and research-plan pages have a Melakartas tab.
  - **Tests.** `test/melakarta.test.js` covers the table and rules, every name's reading, every number's swaras, and all 162 builder choices. The server, CLI, smoke and end-to-end tests cover the new routes, commands and pages. The end-to-end judge step now opens its own page.
- **The voice sings an octave lower** (`web/shared/voice.js`). At the drone's Sa (C4 and up) the voice sat in a thin, high register that was unpleasant to hear. It now sings an octave below Sa (madhya Sa at C3 when Sa is C4) in the app, the playground and WAV export. Its vowel formants are a lower voice's (Peterson & Barney's men's means), so it sounds like a lower voice, not a high one transposed. `render(line, { octave: 0 })` keeps the old register. The drone, tones and percussion are unchanged, and the voice stays in tune with them (an octave apart). The voice test checks both registers.
- **No more hiss in the singing voice** (`web/shared/voice.js`, `docs/research/expressive-voice.md` §3.3). The voice's breath was broadband white noise centred at 2.7 kHz, a constant 2.2% of the voice and more in soft passages. Above 4 kHz the voice has little energy, and above 5.4 kHz none, so the noise was only about 20 dB down there and was heard as hiss throughout.
  - **Breath.** It now sits under the voice's own spectrum (band-passed at 1.5 kHz, low-passed twice at 3.2 kHz) at 0.6% of the voice, follows the voice's loudness, and pulses with the opening phase of each glottal cycle so it fuses with the voice. Breathy phrase onsets remain, gentler.
  - **The "s" of sa** (swara names): a narrower band at 5.2 kHz at 7% (it was 16% at 6.2 kHz).
  - **Measured.** Over a kalpana round, all the noise together is now 58 dB under the voice on "aa" (it was 37). In the band above the voice's harmonics (9 kHz) it is 77 dB under (it was 52); on the swara names, whose consonants are noise by nature, 53 dB (it was 40).
  - **Tests.** A new voice test holds the 9 kHz band at least 65 dB under the voice on "aa" and 47 dB on the swara names.
  - The drone (a filtered sawtooth) has no noise; the percussion's short noise click is unchanged.

## 0.8.6

- **Ragas whose arohana and avarohana differ now sing lab rhythms** (Saveri, Malahari, Arabhi, Kedaragowla, Abheri). Before, most rhythms in these ragas failed as "unsingable": Saveri on 22 of 32 tries and Malahari on 15 of 28; the committed 0.8.5 failed less often, but still failed. There were two causes.
  - **Joins.** Each phrase's line kept the direction rule inside itself, but the move into the next phrase often broke it (in Saveri, G and N may only be reached descending), and a korvai has many joins. When a join breaks the rule, the next phrase's first one or two swaras now move to the nearest swaras that join legally; its ending is kept. Bridging costs score, so passages that need none are preferred, and each phrase reports `bridged`.
  - **Traps.** Tara Ga, the top of a line's range, can only be reached from above in these ragas, so a line that touched it stuck there (Ġ Ġ Ġ Ṙ Ṡ). Swaras with no legal way in inside the range are now never stepped on and never rested on.
  - **Landing.** A varied last mora statement whose raga repair moved its final swara now falls back to the plain statement, so it always lands.
  - **Coverage.** All 86 ragas now sing lab rhythms for every eduppu: a new test covers 2,022 passages. An unsingable answer reports which rules failed (`failed`).
- **Contours: a line is not always a rise and a fall** (`src/engine/kalpana/rhythm.js`). Every line used to be built backwards from its ending, a step above the next, turning only at the edge of an octave window. A long phrase therefore became a triangle wave (down about seven steps, bounce, up seven), and sequences moved the same hump around.
  - **Segments.** A line is now a chain of short segments (three to six moves, longer at higher creativity). Each has its own shape, never the same shape twice running: a run down or up, an arch, a valley, janta (each swara doubled: S S R R G G), a zigzag of skips (dhatu: S G R M G P), or circling one swara.
  - **Creativity.** Low creativity leans on runs down (Field 2018); higher creativity brings janta, zigzags and rising lines.
  - **The cadence.** The mora statements and the uttaranga still close on a run down into the landing.
  - **Rules.** The line is still built from its ending, so it always arrives. A move the direction rule forbids becomes a smaller or larger move, the opposite move or a repeated swara.
  - **No swinging between two swaras.** The old fallback (the opposite move, at the top of the range or against the direction rule) made lines bounce between two swaras (Ṡ Ṙ Ṡ Ṙ Ṡ, Ḋ Ṡ Ḋ Ṡ), above all in pentatonic ragas. A line now refuses a move that makes A B A B or a third repeat of one swara, if any other legal move exists. Across the passage a pair swung five times (A B A B A) breaks a hard rule, and a single A B A B costs score. Over 60 khanda passages in the pentatonic ragas, A B A B fell from 1,595 to 18 and A B A B A from 1,046 to 0.
  - **Measured.** Over 12 khanda korvais × 3 creativities × 3 seeds, the mean run in one direction is 2.0 moves (the triangle ran about seven), and the cadence ends with a descent 96% of the time.
  - **Explanation.** The audit names each family's contours (`families[].shapes`), and the inspiration prompt asks for varied contours too.
- **Held swaras are rare, and at word ends** (`src/engine/kalpana/rhythm.js`). 0.8.5 held weak pulses at random: about 30% of syllables, scattered across the sollu words, so the korvai's groupings could no longer be heard. A first fix lengthened the end of every long word, which made the holds a predictable pattern of their own. Now a run of syllables is mostly sung continuously, and a held swara (a karvai) comes only now and then:
  - **How often.** About one for every 18 syllables in tisra, 14 in chatusra and 11 in faster gatis, by chance, so a phrase may have none, one or more. About 95% of syllables start a swara.
  - **Where.** Always at the end of a sollu word of three or more syllables (tha ka dhi mi → S R G ,), or now and then the second syllable of "tha dhi gi na thom" (the lab's own "tha , dhi gi na thom"). Places are drawn at random, leaning towards the phrase's end, at least six syllables apart. The words come from the sollu vocabulary: each run is split into the fewest words of up to five syllables, and `rhythmPhrases` now gives each phrase's `words`.
  - **Structure kept.** A family shares its held places, so repeated phrases and the mora statements keep one rhythm, and a yati's lines stay the ends of one line. Every word's first syllable and every phrase's last sound; the lab's own karvais and a trikaala's syllables are unchanged.
- **Honest labels.** A sequence or variation that could not move anywhere in the raga is reported as identical.
- **Tests.** The rhythm sweep checks that no pair of swaras swings five times (S R S R S) and that a four-note swing is rare. A contour test checks that all seven shapes are used, that lines turn (mean run under three moves, few runs of six or more) and that the cadence runs down into its landing. The rhythm sweep checks that every sollu word starts on a swara, that holds come only at word ends and at least six syllables apart, that repeated phrases share them, and that most syllables (86–97%) start a swara.
- **Prompt.** The inspiration prompt asks for the same: most syllables sung, a held swara now and then at a word end, never as a pattern.
- **Pages.** The Swaras menu reads "a few held swaras".

## 0.8.5

- **Breath: not every syllable needs its own swara** (`src/engine/kalpana/rhythm.js`). A continuous run of syllables (tha ka dhi mi tha) is the rhythm, not a demand for a new swara on every pulse.
  - **What always sounds.** A swara still starts on every phrase's first syllable, on the first pulse of the beat and its strong subdivisions (4 = 2 + 2, 5 = 2 + 3, 7 = 3 + 4, 9 = 3 + 3 + 3), and on a cadence's last syllable.
  - **Weak pulses.** These are often held from the swara before. The faster the gati, the more is held, and creativity adds a little density back.
  - **Sharing.** A family shares its breath, counted from the end, so repeats breathe alike and a yati's lines stay the ends of one line.
  - **Unchanged.** The lab's own karvais (the "D , ," at a phrase end) are kept. A trikaala keeps every syllable.
  - Over the test passages, about 70% of syllables now start a swara, and 83% of beats do. `density: 'full'` restores one swara a syllable.
  - The result reports `breath: { density, syllables, swaras }` and each phrase's `mask`.
- **Inspiration from a language model.**
  - **The prompt.** `rhythmPrompt(raga, template, { eduppuPitch | targetPitch, T })` (`src/engine/kalpana/inspire.js`) writes everything a model needs:
    - the arohana and avarohana and the direction rule;
    - the profile's resting, jiva, weak and avoided swaras, and up to eight attested phrases with their sources (from `data/raga-profiles.json` only);
    - the range;
    - the tala and gati, with every phrase of the rhythm beat by beat and its family (a yati, a repeat, the cadence);
    - the landing and the creativity;
    - the answer's JSON shape (`INSPIRATION_SCHEMA`): one token a syllable, a swara or a comma to hold.
  - **Reading the answer.** `parseInspiration` and `parseSwaras` (`src/engine/kalpana/sargam.js`) read the answer: JSON alone or inside other text, variant numbers (R2), and octave marks (S', P.).
  - **Singing it.** `kalpanaRhythm(..., { inspiration })` treats the answer as inspiration:
    - each suggested phrase is fitted to its rhythm (its own holds when it has one token a syllable, else spread over the engine's breath);
    - it is moved onto the raga, repaired to the direction rule, and keeps its fixed ending (the landing, a yati's shared ending);
    - it is sung only if the whole passage still keeps every hard rule;
    - phrases that do not fit are reported with the reason, and the engine's own phrase stays.
  - The engine stays pure: it never calls a model.
- **Server.**
  - `POST /api/kalpana/prompt` returns the prompt.
  - `POST /api/kalpana/inspire` asks Claude (`claude-opus-5-5`, structured JSON output, adaptive thinking, server-side refusal fallbacks `fallbacks: "default"`) through the official `@anthropic-ai/sdk`, loaded only on first use (`server/llm.js`). It then sings the rhythm with the answer.
  - Credentials: `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`). Without them the route answers 503 with an explanation.
  - `POST /api/kalpana` accepts `density` and `inspiration`.
  - API routes may now be asynchronous.
  - The SDK is the server's first runtime dependency; the engine has none.
- **Pages.**
  - **Playground** (no server, no key): the kalpana tab's lab banner has a Swaras density choice and an "Inspiration from an AI assistant" panel that copies the prompt and sings a pasted answer. Inspired phrases are underlined.
  - **App:** "Ask Claude for lines" and the same copy-and-paste fallback.
- **Tests.**
  - The rhythm sweep now checks that onsets are syllables, that phrase starts and cadence endings sound, that the breath is counted and that most beats sound.
  - New tests cover the breath, and the prompt, parsing and fitting of inspiration.
  - The server routes are tested with Claude mocked and without credentials.
  - Smoke and e2e cover the new controls.

## 0.8.4

- **A repeated rhythm is not a repeated melody** (`src/engine/kalpana/rhythm.js`). Before, phrases with the same rhythm were sung with the same swaras, so a korvai's statements came back note for note.
  - **Low creativity** keeps a phrase's melodic shape and starts it from another swara, as an alankara climbs the scale. Each occurrence follows a plan: a step lower each time (the Todi korvai's mora), a step higher, by thirds, an arch or a wave. Where a moved swara breaks the raga's direction rule, the projector's repair restores it, as for janya alankaras.
  - **Higher creativity** varies the repetitions: a new opening on the same ending, the contour turned upside down, or a fresh line to the same rhythm. Exact repetition is rare.
  - **A yati that comes back whole** (the purvanga of each of three statements) moves as one round. The round's line is shifted and repaired once, so every line keeps one ending. Above creativity 1 the lines' openings are re-sung too.
  - **Kept as they were:** a trikaala's three speeds (one phrase), and the cadence's last repetition landing next to the eduppu.
  - **Explanations:** each family's treatment is reported (`families[].how`) and shown in the playground's audit and the app's summary.
  - **Tests:** the rounds of a repeated yati differ (≥ 90%); sequences keep their scale shape in a sampurna raga (≥ 80%); at creativity 1.8 exact repetition is rare (≤ 15%); every earlier guarantee holds over 1,666 passages.

## 0.8.3

- **Kalpana swaras on a rhythm from the korvai lab** (`src/engine/kalpana/rhythm.js`).
  - **Handing over.** In the lab, "Sing it as kalpana swaras →" passes the chosen variation to the kalpana generator: in the playground it switches tabs, and in the app it opens #/kalpana. `rhythmTemplate(frame, layout)` holds every pulse, its role and where each phrase starts.
  - **Singing it.** `kalpanaRhythm(raga, template, { eduppuPitch | targetPitch, T, seed, karvai, melody })` sings that exact rhythm:
    - every swara starts where the lab put a syllable;
    - held syllables and the lab's gaps become karvais (or rests);
    - the span, the cadence and the landing are unchanged.
  - **Families from the syllables.**
    - Identical phrases repeat.
    - Phrases that are the ends of one longer phrase form a nested family: a yati, an AP, GP, Fibonacci-like, squares or kuraippu purvanga, a shaped mora.
    - A family is sung from one stepwise line that descends into a resting swara. Each member is the end of that line, so the shape is heard in the melody and every line keeps its ending (Field 2018: "the melodic contour in each unit usually descends").
    - Repeats are identical, or at higher creativity a sequence a step lower each time (Field's Todi korvai).
    - The three speeds of a trikaala share one line.
    - The cadence ends next to the eduppu.
  - **Hard rules:** the exact onsets, the raga's direction rule on every move, no hard-avoid phrase, no leap over a fifth inside a line or a sixth at a join.
  - **Where it runs.**
    - **Playground:** a banner on the kalpana tab, with Back to the lab and Stop following. The lab's tala, length, speed and ending are hidden while following; the audit explains each family.
    - **App:** `POST /api/kalpana` accepts `{ raga, rhythm, land, T, seed }`; `/api/render` allows up to 18 swaras a beat.
- **Explorer filters count what they would leave** (`exploreFacetCounts`). Each facet's values are counted among the variations matching every other active filter, as shop filters do, and values that would leave none are greyed out.
- **Tests.**
  - `test/kalpana-rhythm.test.js`: 1,679 passages from lab variations in five forms, four frames and seven ragas, checking exact onsets, the direction rule, the landing next to the eduppu, nested families as the ends of one line, and identical repeats; also the shapes in the melody, trikaala, determinism, and template errors.
  - The facet-count test.
  - The server route.
  - The smoke and e2e handoffs.

## 0.8.2

- **Explore every variation** in the korvai and tihai lab (`src/engine/korvai/explore.js`).
  - **What it covers.** `exploreSpace(frame, form, constraints)` enumerates the complete variations of each form under the learner's settings:
    - a mora's P, G, series (× 3, × 6, × 9, build-up) and shape, with half-pulse gaps;
    - a korvai's split, uttaranga, purvanga (the best of every kind first, so AP, GP, Fibonacci-like, squares, kuraippu and the yatis are never crowded out) and mora shape;
    - the three-statement korvais and how their remainder is handled;
    - the progressive korvais;
    - the tihais of tihais.

    Each variation comes in two sollu textures, the standard tadiginathom endings and takadhom endings with tha ri ki ta phrases. Each has facets to filter by.
  - **Creative, by the project's rule.** Every variation has a familiarity score F (the builders' own ranking) and a novelty score N (rare patterns, shaped moras, cross-rhythms, extreme balances, the second texture).
    - `exploreOrder` blends them, score = (1 − c)·F + c·N with c = T/2. It then spreads the leading 300 so each variation differs from the last few, the purvanga counting double.
    - `exploreSurprise` draws one at the dial's τ from a seed, avoiding what was seen.
    - Traditional starts on Balaji's 33 + 31; adventurous reaches for GP, kuraippu and squares purvangas with shaped moras.
  - **Hard rules intact.** `exploreRealize` builds every variation with the same plan builders, checked cell by cell; the second texture changes syllables only.
  - **The explorer in the lab.**
    - Previous and next, a variation number, and a jump slider.
    - 🎲 Surprise me.
    - A creativity dial and an order menu: by creativity, most familiar, most unusual, shortest, longest.
    - A filter per facet, with counts.
    - The current variation, with familiarity and novelty meters.
    - A list that suits the count: chips up to 12, a dropdown up to 80, and beyond that a searchable, paged list ("gopuccha 33 takadhom").
    - Shown in Build for every form but trikaala, and in the korvai and three-statement lessons. The mora and tihai-of-tihais forms gain "Any" constraints.
  - **Tests.**
    - `test/korvai-explore.test.js` checks:
      - that the spaces are complete, faceted and deterministic;
      - every variation of the smaller spaces and a spread of the large ones;
      - the dial's direction, neighbours that differ, the sorts, filters and surprise;
      - the second texture against the judge;
      - 2,062 explored variations over the 35 talas, all landing.
    - The smoke test steps, filters, sorts, searches and surprises in every form.

## 0.8.1

- **The korvai and tihai lab covers the Unit 3 notes** (MA375TGR *Mathematics of Music*, Unit 3 "Rhythm, Tala and Combinatorial Structures", `research/UNIT 3 Notes.pdf`; `docs/research/korvai-tihai.md` §8).
  - **Purvanga patterns** (`src/engine/korvai/patterns.js`):
    - AP, GP, Fibonacci-like (any two seeds; three terms only when truly Fibonacci), squares, polite numbers and kuraippu, each with its sum formula worked;
    - polite numbers by the odd-divisor recipe, (odd divisors − 1) runs and none for a power of 2;
    - `patternsFor(V)` finds every pattern that sums to V, and the korvai builder offers them all as purvangas.
  - **The six yatis:**
    - sama, srotovaha, gopuccha, mridanga, damaru (pippilika) and vishama, with any step and size;
    - the closed forms (2m + 1)a + dm² and (2m + 1)b − dm²;
    - `fitYati` solves for the first phrase to fill a span, and `classifyYati` names any list of lengths.
    - Gopuccha is now one phrase trimmed from the front (tha dhi gi na thom, dhi gi na thom, gi na thom …), and srotovaha grows it back, so the ending is never disturbed.
  - **Constructions** (`src/engine/korvai/compose.js`):
    - the notes' korvai of three statements, 3(P + U) = kN, with the length condition S ≡ 0 (mod N/gcd(N, 3)), unequal statements (21, 21, 22) or an eduppu absorbing the remainder, and the korvai type;
    - progressive korvais, r(mP + d·m(m − 1)/2 + mU) = kN;
    - the Samam algorithm (T(U) = (n − M) + kn) and the Edapu algorithm (the smallest m with 3 | mn + k, and why it fails when 3 | n);
    - Methods A and B for a new korvai with the same total;
    - tihai solution sets with half-pulse gaps, drawn at twice the resolution;
    - the chakkardar 9P₁ + 6G₁ + 2G₂;
    - drift (graha-bheda and nadai-bheda) by lcm and gcd.
  - **Syllables:**
    - mora statements of 6, 7, 8 and 10 use the slides' Thadhin,ginathom family;
    - the build-up uttaranga (1, 2, 3 statements, 6P + 2G) is a series form;
    - sounded kaarvais (Dhin, Dhinku …) are available on request.
  - **Lab.**
    - Fifteen lessons, up from nine. The new ones cover drift, the six yatis, purvanga patterns, three statements and progressive korvais, the Samam and Edapu algorithms, and the same total in a new korvai.
    - Existing lessons gain the build-up, half-pulse gaps, damdar and bedam, and the pure chakkardar.
    - Build adds korvai as three statements, progressive korvais and the chakkardar.
  - **Hearing the structure** (`web/shared/mridangam.js`: `arrange`, `playArranged`).
    - **Problem:** played one stroke a syllable at one level, a korvai was a stream of near-identical right-hand strokes, and its phrases could not be told apart.
    - **Phrases:** each one is realized on its own. Its first stroke is accented and doubled by a bass thom, and the strokes inside it are lighter.
    - **The cadence:** mora statements, uttarangas and mukhras open on tham, so the arrival of the cadence is heard. The closing syllable is a full tham.
    - **Phrase tones:** a soft pitched tone at each phrase start, an octave above Sa, rising 7·log₂(length / shortest) semitones on the Sankarabharanam scale. A gopuccha is heard falling and a srotovaha rising; a mridanga yati rises then falls; kuraippu halves in fifths; a GP climbs faster than an AP; equal statements repeat one note.
    - **Pitch:** the tones and the drum follow the playback Sa (C to B).
    - **Controls:** the lab's player has its own Sa, tempo and phrase-tone controls, in the playground and the app.
  - **CLI.** `korvai --form statements|progressive|chakkardar`, `--series buildup`, `--kind`, `--terms`, `--halves`.
  - **Performance.** Purvanga shapes are cached, and the korvai search scores every split quickly before searching patterns for the best of them.
  - **Tests.**
    - `test/korvai-unit3.test.js` reproduces every worked example and practice answer the lab computes, and checks 4,831 constructions over the 35 talas.
    - The CLI, smoke and e2e tests drive the new forms and all fifteen lessons.

## 0.8.0

- **The korvai and tihai lab** replaces the jathi creator in the playground and the app (`docs/research/korvai-tihai.md`). It is an educational tool for the arithmetic that makes a mora, a tihai or a korvai land, for any of the 35 suladi talas (and the chapu talas), any gati and kalai, from any start to any eduppu.
  - **Research.** J. Balaji, "Korvais in Karnatak Music – Improvisation through Training" (*Shanlax IJASH* 12(2), 2024; open access, read in full), for the jati table, trikaala, the series charts with their offsets, purvanga and uttaranga, yatis and the 1-2-4 rule. digitabla for Hindustani tihai counting (16 + 1 = 17), damdar and bedam, and chakradars. Raberg (*Berklee Today* 2017) and Nelson (via Field 2018) for the mora's rules.
  - **Engine** (`src/engine/korvai/`, `E.korvai`):
    - frames (`korvaiFrame`: pulses per avartanam, the space between start and eduppu, counting to the landing or on it);
    - every solution of 3P + 2G (and the series 6a + 2k, 9a + 2k);
    - learners' guesses with fixes (`checkMora`);
    - Balaji's offsets and charts;
    - shaped moras;
    - purvanga shapes (phrase (gap) × 3, gopuccha, srotovaha, mridanga, damaru, 1-2-4);
    - korvai plans with the 30–70 balance;
    - chakradars;
    - trikaala (full and both concert forms);
    - gati changes;
    - "played three times";
    - cell-by-cell layouts that check themselves;
    - export to JathiScript for the judge.
  - **Lab** (`web/shared/korvai-lab.js`, `.css`; shared by the playground, the research plan and the app):
    - one tala bar;
    - **Learn**, nine short lessons live for the chosen tala: the cycle in pulses, the mora, counting back from sam with Balaji's chart, every solution of a span, shapes and series, the korvai, the eduppu, trikaala, the tihai of tihais;
    - **Build**, every form with every solution listed, a playable tala grid with kriya and the cell lit, the worked steps and the checks;
    - **Check**, the jathi judge, with any built korvai written out in it.
  - **App.**
    - New page `#/korvai`; `#/jathi` redirects to it, and the jathi studio page is gone.
    - The nav reads Korvai lab and Judge; the glossary adds korvai, tihai, purvanga, uttaranga and trikaala.
    - The server serves `src/engine/` at `/engine/`, so the lab computes in the page.
  - **CLI.** `vocal-gym korvai --tala T [--form mora|korvai|chakradar|trikaala] …`, with `--script` to pipe into `judge`.
  - **Kept.** `jathi()`, its API route and the `jathi` command are unchanged (backward compatible); only the pages no longer show the generator.
  - **Tests.**
    - `test/korvai.test.js`:
      - all 264 entries of Balaji's four charts;
      - his worked korvais and trikaalas, and the digitabla chakradars;
      - 12,600 frames of the 35 talas × gati × kalai × spans × start and eduppu × counting, laying out 113,064 moras, 14,735 korvais and 1,640 chakradars cell by cell;
      - 4,653 exported scripts passing the jathi judge's gate.
    - The CLI and server tests cover the new command and route; the smoke and e2e tests drive every lesson and form.
- **Kalpana: fewer sustained notes.**
  - The phrase-end karvai is now one slot (two in a long phrase at four a beat), and about a third of inner phrase ends flow on.
  - Sustained swaras fall from 25–28% of a round to 14.5–19.7%, against 13.3% in the attested phrases.
  - In the playground, a whole session is drawn one round at a time, each at its own speed, with the composition's line as a divider between rounds.
- **Playground redesign.**
  - Tabs with subtitles.
  - A one-line sound bar that opens to change Sa, tempo, drone, voice, gamaka and sollus.
  - The essential controls first, the rest under More options.
  - Presets as chips.
  - Checks folded under Why this is correct.
  - Clearer buttons.
  - The pages now declare UTF-8.

## 0.7.0

- **Kalpana rounds with structure** (kalpana engine v0.4; `docs/research/kalpana-structure.md`, `docs/plans/kalpana-v0.4.md`).
  - **Problem:** rounds were note-to-note idiomatic but sounded like "a soup of notes" with "huge random jumps". 8.1% of the joins between devices leapt three or more raga steps, 1.7% an octave, and nothing grouped the devices into phrases.
  - **Research:** Sambamoorthy (*South Indian Music* Book IV), Field (*AAWM* 2018, with its transcriptions, and 2024), Vidya Subramanian's essay, and Morris (*AAWM* 2011).
- **Joins.** A move into the next device may step, skip a third, or make a move the raga's attested phrases make.
  - A phrase that starts after a held swara may restart up to a fifth away.
  - An octave join only echoes the phrase's focal note.
  - Mora statements restart within a fifth.
  - Unattested jumps inside a phrase: 0. Octave joins: 0, except the echo.
- **Phrase plan** (`src/engine/kalpana/phrases.js`).
  - Rounds are planned as tala-shaped phrases (`opts.angas`; about half an avartanam of Adi), each ending on a held swara the raga rests on.
  - Each phrase group has a focal note that moves across the round and ends on the landing.
  - Each phrase has a contour, descending by default.
  - A per-phrase lookahead keeps the focus reachable. At T 0 about 70% of phrases end on their focal note (84% within a step), and 84% of karvais end a unit, against 50% before.
  - New restart cells open phrases; the focal echo restarts on the focus an octave away.
- **Repetition.** Initial rhymes, sequences a raga step lower, and end rhymes moved to the new focus. 76% of rounds at T 0 repeat or design something.
- **Designs.**
  - Gopuccha and srotovaha yatis onto the phrase's focus.
  - Timed moras `expand` and `contract`: the same swaras, statements of u, u + 1, u + 2 slots or the reverse, after Field and Nelson.
  - `ending: 'korvai'`: three descending units, each a run with shrinking rests and a mora, after Field's Todi korvai. It falls back to a mora, then a free ending.
- **Sessions.** `kalpanaSession(raga, opts)`:
  - first speed ½, 1 and 2 avartanams, favouring the raga's phrases (`pidi`);
  - second speed 1 and 2;
  - a koraippu of 1, 1, ½, ½, ¼, ¼ around one focal note;
  - a final korvai.

  The focus climbs across the rounds, and every round lands next to the eduppu.
- **Interfaces.**
  - CLI: `--session`, `--ending korvai`, `--mora-style expand|contract`, `--phrases off`, and a "Phrases:" line.
  - Playground: a Scope select (one round or a whole session, laid out on the tala grid with a cycle of the theme between rounds), the korvai ending, the new mora styles, and the phrase plan in the audit.
  - App server: `/api/kalpana` passes the tala's angas and accepts `korvai`.
- **Compatibility.** Every v0.3 guarantee holds. `opts.phrases: false` gives a v0.3 round (with the join rule). Rounds too short for a plan, or infeasible with one, fall back to the v0.3 sampler; the leap filter's last level lifts the join rule, as before.
- **Other changes.**
  - The unresolved-leap penalty rises from 0.6 to 1.0, and the lone skip is a less familiar filler.
  - The gamaka overshoot cap is 0.22 semitone (was 0.25), so long held swaras stay inside the ±0.3 band with drift.
- **Tests: 65.**
  - New `test/kalpana-structure.test.js`: joins, plan, focal ends, repetition, yatis, korvai and session over the 86 ragas.
  - Timed-mora arithmetic in the mora test.
  - The karvai a planned phrase adds is allowed for in the phrase test.
  - The smoke test covers the plan text, the korvai and the session scope.

## 0.6.0

- **What the research folder adds to the gamaka renderer** (`docs/research/gamaka-papers.md`). Eight papers, now sources S204–S211:
  - M. Subramanian 2009 and 2012;
  - Pearson 2016;
  - Nuttall, Serra & Pearson 2024 and 2025;
  - Krishna & Ishwar 2012;
  - Srikumar K. Subramanian's 2013 thesis and the 2012 two-component paper.
- **Timing.**
  - A swing between two turns takes at least 50 ms a semitone, up to 160 ms (S210).
  - An oscillation cycle is never shorter than 250 ms (S205), so fast notes get fewer cycles, not faster ones.
  - The dwell side of a kampita is an anchor. A long note's spare time slows it, up to 500 ms a cycle, before the holds lengthen (S205's "remains at a lower note … and moves up in spurts").
  - Short peaks of deep oscillations overshoot by 25 c a semitone of depth beyond one, in the sung contour; the targets keep their raga pitch (S210).
  - New constants: `SEMITONE_SEC`, `LEAP_MAX`, `CYCLE_MIN`, `CYCLE_MAX`, `ANCHOR_SHARE`, `PEAK_CENTS`, `PEAK_SHORT`, `VOICE_GLIDE`.
- **Coarticulation** (`coarticulate` in `resolve.js`).
  - An oscillation starts on the turn where the previous swara left the voice, with no detour to its own pitch (S206, S208, S210 §6.3.4).
  - Rising to a swara its upper turn reaches, it touches that swara once more before it settles (S209).
  - Each note's `why` says so.
- **Grammar.**
  - G2 (R1, D1) rests on S and P and rises to the swara (S205, S207).
  - New G3c: N3 and M2 next to S and P are a kampita close to them (S209). It yields to the whole-tone rule, so D2 N3 S still gives D2 the gamaka and N3 none, as R2 G3.
  - New G4m: M1 rising from G3 to P is sung G3 P G3 (S209, S205, S203). Sankarabharanam *g m p* now prints `M~(G–P)`.
- **Data.**
  - Todi's ga and ni turn at the R2 and D2 positions (`-100c`, measured and off the scale), with Pearson's wide schema (to M, rising or held) and narrow schema (S206; S201 agrees).
  - Mayamalavagowla's ri rests on S (S205).
  - Off-scale turns print with a star (`G~(R₂*–M)`), and rendered notes carry `offScale`.
- **Expression layer** (`src/engine/gamaka/expression.js`, exported as `gamakaExpression`). `renderGamaka` returns `expression: { phrases, notes, gain }`:
  - phrases, with breaths between phrases sung without a rest;
  - stress on the samam, anga starts (new options `per`, `cycleBeats`, `angaStarts`), phrase starts and long swaras;
  - a lighter swara after a gamaka (S209);
  - a loudness curve with phrase arches, swells, softer phrase endings and a long final release;
  - each swara's syllable.
- **Legato straight voice.** `renderGamaka(notes, { intensity: 0, voice: true })` sings straight notes legato with natural motion and no gamaka. Without `voice`, intensity 0 is still the stepped contour.
- **The sung voice** (`web/shared/voice.js`, `docs/research/expressive-voice.md`), replacing the triangle and oscillator tones for kalpana and alankara.
  - **Synthesis:** a source–filter voice computed per harmonic, with vowel formants (F1 tuned above the pitch) and a brightness that follows loudness.
  - **Texture:** breath noise, jitter and shimmer.
  - **Onsets:** sung on "aa", or on the swara names with consonants placed before the beat.
  - It is deterministic, and in tune within 15 cents in the tests.
  - **Playground:** a "Voice" select (Sung on "aa", Sung swara names, Simple tone); the gamaka slider now applies to alankaras; Download WAV uses the voice.
  - **App:** Voice and Gamaka transport controls; the kalpana, alankara and home sample are sung with the raga's gamaka through the new `POST /api/render`. The app had plain tones before.
  - **Node:** `scripts/render-wav.js --timbre aa|swaram|tone`. `vocal-gym kalpana --contour json` adds `groups` and `expression`, and `--voice` gives the legato straight voice. The listening kit keeps the tone its protocol describes.
- **Fixes.**
  - The truncated-inflexion rung (`cycles = 0.5`) produced one and a half cycles and could never fit; it is now a single turn.
  - An oscillation flowing in on its resting turn could collapse into a hold that never sounded the swara; flowing in now always makes a whole cycle.
- **Tests: 60** (2.64 million checks), with new and updated suites:
  - `test/voice.test.js`: determinism, level, tuning by autocorrelation, consonant closure, fades, the JSON path;
  - `/api/render` in `test/server.test.js`;
  - two new gamaka tests, for the papers' rules and for the expression layer and legato voice;
  - golden case 10 and the grammar tests updated for Todi's R2-position turn, G3c and G4m;
  - the smoke test checks the sung buffer on both pages and keeps the simple-tone checks.

## 0.5.0

- **Natural gamaka.** v0.4 gamakas sounded mechanical. `docs/research/gamaka-naturalness.md` records why, from pitch-track and singing-synthesis research (S193–S195, and new S200 Saitou et al. and S201 Krishnaswamy). It also specifies the fix:
  - Stationary points are rounded turns, not 60 ms plateaus.
  - Moves take about 80–130 ms depending on the interval. A boundary costs only the distance the voice travels.
  - Each turn's reach and each move's timing vary slightly (seeded), and the variation yields whenever time is short.
  - The voice overshoots a little on arriving at a held note and prepares before leaving it, with a few cents of slow drift and fine flutter.
  - A truncated inflexion (one turn) is a new ladder rung before a gamaka is dropped. Swaras held plain stay inside the ±0.3-semitone constant-pitch band.
- **Gamaka intensity dial.** `renderGamaka(notes, { intensity })`, 0–1.
  - It decides which gamakas are sung (raga-identity rules first, the generic default only from about 0.5), how far they reach (from 60% up to the full raga notes) and how many cycles they offer.
  - 0 is straight notes. About 0.55 is performative, with the most natural variation. 1 is heavy and accurate: every rule at full reach on the raga's notes, the medium default on unmentioned swaras, longer gamaka chains and no jitter.
  - `depth` is deprecated: alone, it is read as the intensity. `natural: false` (or `buildContour` without `natural`) reproduces the v0.4 contour.
- **Demo.** A 0–100 Gamaka slider (default 55, remembered; the old off/light/full setting is carried over) replaces the select. Playback adds loudness that follows the pitch, a softer swara articulation (12% instead of 25%), 16 harmonics and a third formant. Download WAV uses the slider's level.
- **CLI.** `--gamaka` takes 0–100 or `off`, `light` (30), `performative` (55) and `full` (100). `--contour json` reports the intensity. `scripts/render-wav.js` matches the demo voice.
- **Swara-specific gamaka (the swara grammar),** replacing the light generic swing that every data-less note got (`src/engine/gamaka/grammar.js`, `docs/research/gamaka-grammar.md`).
  - Sources: R. Vedavalli's Music Academy lecture-demonstration on gamakas (S202) and Schachter's *Structural Levels in South Indian Music* (MTO 2015, after Powers; S203).
  - The rules, per swara, read the raga's scale around the note, where the phrase goes next, and the duration:
    - S and P plain;
    - R1 and D1 into S and P;
    - a swara a semitone below the next held straight (R2 before G2, D2 before N2, G3 before M1, N3 before S), unless an augmented second lies below it, in which case it rises into that neighbour;
    - a swara with a whole tone above oscillating toward where the phrase goes;
    - long notes a kampita, middling notes one swing, quick notes a single touch;
    - one of two adjacent oscillating svaras held flat, unless they split outwards.
  - **R2 then G2 gives R2 straight and G2 with gamaka; R2 then G3 gives R2 with gamaka and G3 straight.** The same pairing a fifth up holds for D2 and N.
  - Rules marked `text-vague` ("takes gamaka") now take their shape from the grammar. Specific raga rules still take precedence and win adjacency contests.
  - New sourced Kambhoji rules (S203): R slides toward G and flicks down; M oscillates between G and P.
  - Pitch-view tooltips name each decision's rule, reason and source, and `notes[i].grammar` exposes the rule id.
  - Tests: a new swara-grammar test over every data-less raga with the relevant swaras, and plan test 15 rewritten for the grammar.
- **Synthesized mridangam for jathi playback,** replacing the generic drum hits (`docs/research/mridangam-synthesis.md`).
  - `web/shared/mridangam.js`: ten strokes (thi, tha, ta, thom, num, dhin, dheem, tham, cha, bheem; plus Mi and gumki), each up to 20 decaying partials and 1/3-octave noise bands.
  - Calibration: fitted and iteratively calibrated against the CompMusic Mridangam Stroke Dataset (measured only; no audio shipped), by `research/calibration/mridangam/`.
  - Tuning: every frequency is a ratio to Sa, with chapu on Sa as on a tuned mridangam. The thoppi bass glides down as measured.
  - Sollus to strokes: realized group by group (Karya's standard realizations, then a default stroke per syllable).
  - Accuracy: the nearest real stroke type is the right one for 25 of 45 synthetic strokes across five tonics, against 6 of 45 for the old hits (the same test on single real strokes: 86%).
  - Rendering: strokes render in the background per Sa, about 0.1 s each.
  - Controls: "Sollu voice" (demo) and "Sollus" (app) offer mridangam (default), recorded syllables, or syllables with mridangam.
  - `scripts/mridangam-wav.js` renders strokes or a sollu line to WAV.
  - Tests: realization, determinism, Sa tracking, thoppi glide, decays, and background preparation.
- **Recorded sollus for jathi playback.** No freely licensed recordings of individual solkattu syllables exist online. The one CC0 konnakol clip (Freesound) is a single phrase, and the IIT Kharagpur sollukattu set is all rights reserved. So this release adds the means to record them.
  - `docs/solkattu-recording.md`: how to record the 28 syllables the jathi engine uses, in order, on a phone, and how the speaker's licence is stored.
  - `scripts/solkattu-bank.js` (Node, no dependencies): reads WAVs (one session file or one file per syllable). It finds each utterance, keeps the 2 most typical takes, trims them a few ms before the consonant and 30 dB into the decay, level-matches and resamples them to 16 kHz, and writes 8-bit µ-law to `web/shared/solkattu-bank.js`, with a preview WAV to check by ear.
  - `web/shared/solkattu.js`: the voice. It handles any spelling or case through the engine's aliases, alternates takes, cuts each take at the next syllable, and falls back to the synthesized hit per syllable. It is used by the playground, the research plan and the app; the server now serves `web/shared` at `/shared/`.
  - Controls: "Sollu voice" on the demo pages and "Recorded sollus" on the app's jathi and judge pages, disabled while the bank is empty, as it ships.
  - Tests: µ-law, resampling, slicing a synthetic session (onsets within 20 ms, grouping, take choice, refusals), the voice, coverage of the jathi vocabulary, the committed bank, `/shared/` serving, and the smoke test.
  - Fixed while building it: frame times now use the real hop length, so a long recording no longer drifts by about 1 ms every 2 seconds.
- **Fixed.** A gamaka rung that fitted its note only within rounding could collapse the swara onto its onset pitch. This affected v0.4 too.
- **Tests.** Two new gamaka tests: the natural contour's timing, slope, anchor and rate guarantees at three intensities; and the dial's guarantees (0 is plain, gamaka never decreases with the dial, full is exact, the middle varies by seed, plain swaras stay in band, legacy options). The smoke test drives the slider and the loudness curve. 46 tests.
- **Not done yet.** As before, nothing has been tuned by ear in a listening session. `gamaka-naturalness.md` §4 lists the questions for one.

## 0.4.0

- **Gamaka rendering for kalpana playback** (`docs/plans/gamaka-audio.md`).
  - Data: `gamakaRender` rules transcribed from the gamaka text of 23 ragas (5 heavy, 6 medium, 12 light), each with a source and, where it needed judgement, an interpretation note for review. Seven gamaka research sources (S193–S199). Validated by `scripts/check-raga-profiles.js` and compiled to semitone offsets per raga; the other 63 ragas get a conservative light default.
  - Engine: `src/engine/gamaka/` and `renderGamaka(notes, opts)`. Swaras become CPN and STA targets on raga notes, joined by half-cosine transitions that keep their length in seconds. A degradation ladder lightens fast kalams. Rule choice by context, with overrides for the landing swara, wide leaps, long gamaka chains and mora consistency. Deterministic. It never changes the notes, and depth 0 is plain playback.
  - Demo: a Gamaka select (off, light, full), one continuous voice per legato group, a pitch view with per-swara rules and sources, a raga badge and Download WAV.
  - CLI: `--gamaka` marks, `--contour json`, `--bpm`; `scripts/render-wav.js` renders a WAV in Node.
- **Evaluation kit.** `npm run listening-kit` writes blind, seeded WAV clips, a response form and an answer key for an A/B idiom rating and a raga-identification test. `docs/research/gamaka-eval.md` has the protocol, the rule-review step, the analysis plan and the reasoning behind every constant.
- **Tests.** `test/gamaka.test.js` covers plan tests 1–16 and the kit, and the smoke test covers 17: 36 tests, 1,199,784 checks, about 15 seconds.
- **Not done yet.** The listening sessions, the musician review of the rules and the calibration against pitch-track data need people and data; until then no constant has been tuned by ear and the demo defaults to light gamaka.

## 0.3.1

- **Kalpana swaras: no more erratic jumps.** Rounds could open S → N (11 semitones) straight into a phrase fragment, or drop a seventh, because a leap onto any resting swara counted as licensed and the jump into a phrase was never measured.
  - A resting swara now licenses a leap only up to a fifth.
  - Leaps outside attested phrases are capped by a three-level filter: a fifth below T = 1.5 (the octave excepted), a major sixth above, relaxed a level at a time only when a short span cannot be filled.
  - A first-order idiom model learned from each raga's attested phrases and scale: moves the raga never makes cost familiarity, and so does leap size beyond a major third and the distance of a jump into a phrase. These idiom terms keep at least half their weight at every temperature.
  - The same scoring applies to mora statements.
  - Measured in the 32 ragas with phrases: 97% of moves follow the raga's idiom at T = 0 (85% before), 90% at T = 1 (78%); no leap wider than a fifth outside attested phrases below T = 1.5 in any raga; at T = 0 the 32 ragas have 30 leaps wider than a fifth, all inside attested phrases, against 125 before.
- **Tests.** A regression test for erratic jumps, including the reported Kalyani openings. 29 tests, 594,406 checks, about 15 seconds.

## 0.3.0

- **Raga profiles.**
  - `data/raga-profiles.json`: sourced swara roles, phrases, avoid lists and allied ragas for all 86 ragas, with its documentation, research notes, checker and tests.
  - `npm run profiles` validates it and compiles what the generator needs into `src/engine/data/profiles.generated.js`; the build recompiles it and a test fails when the committed module is stale.
  - `getProfile`, `setProfiles` and `getSource` in the engine.
- **Kalpana swaras: phrase-driven generation.**
  - Attested phrases, their 3–5 swara fragments and octave shifts become devices, weighted by source reliability, phrase type and confidence.
  - Out-of-the-box variants (phrases shifted along the scale; inverted fragments at T ≥ 1) count as novelty.
  - A phrase-share controller (target 0.70 − 0.20 T) keeps rounds predominantly characteristic. Generic devices, janta and dattu are scaled by the profile, holds are scored from its landing, nyasa and alpa swaras, and hard avoid lists are enforced.
  - Ragas without phrases fall back to the generic devices; `stats.profileCoverage` says which applies.
  - `allowExceptions` offers the documented direction-rule exceptions, whole.
- **Kalpana swaras: reasoned jumps.**
  - Leaps, including junctions between devices, are licensed (attested phrase, structural swara, fourth, fifth or octave, arpeggio at T ≥ 1), resolved and budgeted.
  - Below T = 1.5 the tritone, leaps over an octave, leaps onto alpa swaras and same-direction double leaps are excluded by the feasibility tables; a short span that becomes infeasible is rebuilt with the filter relaxed (`stats.relaxed`).
  - `stats.leaps`.
- **Kalpana swaras: landing next to the eduppu.**
  - New option `eduppuPitch`, the swara the composition resumes on. The round ends on its lower neighbour (rising into it) or upper neighbour (falling into it), never on it; `ending.approach` records which.
  - `eduppuNeighbours()`, and `kalpanaRound()`, which returns `{ error, code }` where `kalpana()` returns `null`.
  - `targetPitch` keeps its meaning and is deprecated.
- **Kalpana swaras: graded mora.**
  - Three similar statements, not identical ones: `shift` (one contour, a step nearer the eduppu each time), `gopuccha` (shorter each time) and `srotovaha` (longer each time), from attested or generic contours. `moraStyle: 'identical'` keeps the v0.2 mora.
  - `ending` gains `style`, `statements`, `direction`, `template` and `adjusted`; `ending.phrase` stays for old callers.
- **Interfaces.**
  - The generator moved to `src/engine/kalpana/` (`devices`, `leaps`, `landing`, `mora`, `index`); `src/engine/kalpana.js` re-exports it.
  - CLI: `--eduppu-swara` (with `--land` as a deprecated alias), `--mora-style`, `--allow-exceptions`; phrase sources, phrase share, leaps and mora style in the output.
  - Demo: "Composition resumes on" and "Mora style" controls, phrase colours with sources, and the phrases, leaps and mora in the audit.
- **Tests.** 28 tests and 593,940 checks, including the plan's acceptance tables (printed as diagnostics), a golden mora and `test/kalpana-phrases.test.js`. The smoke test checks the new controls and times 100 rounds.

## 0.2.0

- **Alankaras.**
  - The first pattern for each of the 35 talas now comes from the *35 Tāla Alankāra-s* sheet, verified note for note (ascending and descending first lines, row counts, and every line of 1.1 Chaturashra Dhruva).
  - "New pattern" generates patterns that never repeat the sheet line or an earlier variation for the same raga and tala.
  - Patterns are drawn by exact sampling, with a familiarity model learned from the sheet. When sampling cannot find an unseen pattern in a tiny tala, every legal pattern is enumerated.
- **Temperature is creativity.** Every generator scores choices as `(1 − c) · familiarity + c · novelty`, with `c = T / 2` and a sampling width that never reaches zero.
- **Kalpana swaras.**
  - Rounds are built from named conventional and unconventional devices.
  - Optional mora endings: three identical statements with equal gaps.
  - Creativity statistics per round.
- **Jathis.**
  - JathiScript, a deterministic text format.
  - A judge with a correctness gate (span and landing, opening at the eduppu, nothing after the landing, bars, a teermanam with equal gaps), six craft aspects and computed fixes.
  - Chapu talas, atita eduppu, end-at-sam landing, and sama, mridanga and damaru yatis in the generator.
  - Generated jathis export to JathiScript.
- **Repository.**
  - The engine split into ES modules.
  - node:test suite (449,886 checks).
  - Command line tool.
  - Page build with esbuild into self-contained HTML.
  - jsdom smoke test.
  - Playground page.

## 0.1.0

- Single-file engine with the 72 melakartas, 14 janyas, 35 talas, alankaras from formulas in the laghu length, a single-swara kalpana sampler and a jathi generator.
- The formulas matched the later-supplied sheet in only 17 of 35 talas; see README section 20.
