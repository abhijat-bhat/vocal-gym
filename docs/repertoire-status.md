# The repertoire: status and working notes

Everything needed to change the repertoire section safely, and where it stands. The numbers below are generated; the notes are written by hand, so update them when a decision changes. `README.md` ("The repertoire") describes the format and the import in full; this file holds what that does not.

Refresh the numbers with `node scripts/repertoire-stats.js` (the importer also does it). A test fails if they fall behind the data.

## The repertoire and the generators

The generators do not read the repertoire at run time. One script, `scripts/mine-repertoire-phrases.js`, writes phrases from it into `data/raga-profiles.json`, only for rare melas with no other source (17 of them), each naming its composition. Re-run it after an import that changes those compositions, then `node scripts/check-raga-profiles.js --fix` and `npm run profiles`.

## How to read the score

The score is the share of compositions with notation that carry no off-cycle tag. It says the notation **fits the tala**, not that it is **musically right**:

- A wrong swara that still fills the count gets no mark.
- "link" lines are not checked against the cycle, but only a short one is a link: half a cycle or less, or ending on an anga line (`linkFits`, v0.12). A row the importer marked as a link that runs longer and stops short of the cycle (most are 31 units of 32) is a line with a swara missing, and is tagged off the cycle. That moved 145 lines from "link" to off the cycle and the score from 88% to 82.2%. The importer's own counts in the table below change only at the next import.
- The "fixed" tags are not counted against the score: those are slips already corrected.
- The "check octave" tags are not counted either. They are questions until someone measures how many are real.

Treat it as a ceiling until a singer has reviewed the pieces. A real measure of musical accuracy would need a sample checked by ear against a trusted source.

## What is where

| Thing | Where |
|---|---|
| Generated compositions (never edit by hand) | `data/repertoire/c/<id>.json`, `data/repertoire/index.json` |
| The site's posts → compositions | `scripts/import-repertoire.js`, `scripts/repertoire-html.js` |
| The book → compositions, and the choice between versions | `scripts/lessons.js` |
| Reading the book's PDF | `scripts/lessons-extract.py` → `data/lessons/gurukulam.raw.json` (committed) |
| Geetham meanings (hand-typed; edit here) | `data/lessons/gurukulam-meanings.json` |
| Notation rules: cells, tala fit, off-cycle, sustains, edits | `src/engine/repertoire.js` |
| A singer's corrections and their log | `server/edits.js`, table `notation_edits`, laid over the files when read |
| The pages | `app/js/pages/repertoire.js`, `.rp-*` in `app/css/app.css` |
| Octave checks | `octaveChecks` in `src/engine/repertoire.js`; `scripts/octave-review.js` writes the list `docs/octave-review.md` |
| Slips a singer confirmed | `CONFIRMED_SLIPS` in `scripts/import-repertoire.js` |
| Tests | `test/repertoire.test.js`, `test/lessons.test.js`, the "repertoire" steps of `scripts/e2e.js` |

## Common changes

- **Re-import:** `node scripts/import-repertoire.js` fetches the site live, so new posts change the counts. Keep a copy with `--save-feed feed.json`, re-run offline with `--cache feed.json`, and use `--dry` to look without writing and `--report` for the lists. The last feed used was saved on 2026-11-04; it is not in the repo.
- **Remove compositions:** add to `isRemoved` in `scripts/lessons.js`, drop any `SAME` group that names them, and take the type off `TYPES` in `app/js/pages/repertoire.js` if none is left. Never delete the JSON by hand: the importer rewrites the folder each time.
- **Add a version of a lesson:** add a group to `SAME`. Do not pick the winner by hand; `choose` decides by the measures.
- **Change a meaning:** edit `data/lessons/gurukulam-meanings.json`, then re-import. `pages` must stay the book's pages. Lyric lines and bracketed glosses are as printed; only the English is corrected.
- **Correct a slip for everyone:** add `[id, as the site has it, as meant]` to `CONFIRMED_SLIPS`, then re-import. It shows behind the "fixed" tag with what the site printed. Use this only for a slip a singer has confirmed.
- **Tune the octave checks:** the constants are at the top of the octave section of `src/engine/repertoire.js`. Re-run `node scripts/octave-review.js` and compare the group sizes.
- **Keep ids stable:** routines, logs and singers' edits refer to a composition's id. A site composition keeps its id when the book's notation replaces it. A post that goes away with a successor needs an entry in `redirects` (see `GATHERED`).
- **After any data change:** run `npm run check` and `npm run e2e`.
- **Release:** the version lives in `package.json`, `package-lock.json`, `src/engine/index.js`, `app/sw.js` (`CACHE`), `CHANGELOG.md` and `CLAUDE.md`.

## Decisions to keep

- **A link is short (v0.12).** `linkFits` and `isLink` in `src/engine/repertoire.js` decide it, for the importer, `scripts/lessons.js`, a singer's edits and the page alike: shorter than a cycle, and half a cycle or less or with every cell ending on an anga line. Before, anything shorter than a cycle was a link, which hid lines one swara short from the off-cycle check.
- **Off-cycle lines are tagged, never corrected automatically.** The right fix is a musical judgement, so the swaras are shown and sung as written.
- **Typing slips are corrected at import**, each with what the site printed (`fixed[].was`) and why, behind a "fixed" tag.
- **Octave checks ask, they never correct.** A real leap would be damaged by correcting it unasked, so the page tags the line, underlines the swara, and offers the fix one click away. Taking it edits the singer's own copy and goes in their log. `S S' S` is left alone as a deliberate octave phrase. A singer can settle a tag as "correct as written" (`octave_ok`, by the line's text and the fix). That is per account, changes no notation, and does not shorten `docs/octave-review.md`.
- **A raga's swaras are restricted by the notation itself.** `data/raga-profiles.json` has no anya swaras and no entry for many ragas, including Bhairavi, so `allowAnyaSwaras` in the importer writes `scale.also`: what the composition writes, what at least two other posts print, or what at least three cells of at least two non-ragamalika compositions write. A real anya swara nobody has written yet would be refused. Add anya swaras to the profiles, with sources, if that happens. Editing keeps swaras the line already has.
- **The next step on octaves is measuring:** review a sample of each group in `docs/octave-review.md`. Until then, the share of real slips is unknown. A tag that proves unreliable should be restricted to the "both checks" group.
- **The editor's rules** are enforced by `cleanCell` and `cleanLine`, which the server also runs, and are stated in `rulesHtml` in the page. Keep the two together. A mistake in the marks or a swara the raga does not have stops the save; an off-cycle line or an unusual octave only warns.
- **Sustains display** as `,` for one unit and `;` for two, so `P , , ,` shows as `P, ;`. This is display only; the stored notation is unchanged.
- **Removed by request (v0.9.4):** Brahma Kadigina Padamu, Sarali Varisai, all alankarams and everything else of type Basics (the other varisais, and the pages on swara representation, swara positions and melakarta ragas). The app's Alankara page is separate and stays. An old link or routine item to one of these shows "No composition … in the repertoire".
- **Sources:** the repertoire uses only Carnatic Music Notations (Balaji J., "free for anyone to download and use") and the Gurukulam geetham notes (Gurukulam & SF, used with their permission, as the project's owner confirmed in November 2026). The PDFs in `lessons/` are kept out of git.

## The Gurukulam notes

- The PDF has **no text layer**: every letter is a vector shape. The extractor reads swara and sahitya rows by geometry and shape clusters labelled once by eye.
- The **meanings were read by eye** from page images and checked against the PDF's glyph shapes, then their English spelling and grammar were corrected. That glyph check only holds for the text as printed, so the corrected text can no longer be checked that way; compare with the book's page (`pages`) instead.
- **Readings worth a second look**, because the printed sentence was unclear: Vani Veena ("so fortunate that the lotus bears you"), Bhuvanatraya Mohana ("they create an illusion for the bees"), Kamsasura ("a propitiated raga, played even with zig-zag movement"; "a long stay"; "sits next to"), Ganavidya Durandhara ("I offer this geetam"). Vande Madhavam's first line, on "Goddess Parvati's husband", is as printed though odd.
- These were corrected for English by someone not reading the original languages. They are not checked translations.

## Working in this repo

- Files check out with CRLF on Windows. A script that patches a file should read it, normalise to `\n`, patch, and restore.
- Bash heredocs on this machine collapse double backslashes, so write patch scripts to a file rather than through a heredoc.
- Check repertoire layout changes at phone width (390 px): syllable grids and reading cells have overflowed before.
- Books once read for notation and since dropped may still be cited in `data/raga-profiles.json`, `docs/research/raga-profiles-report.md`, the research plan and the README's references. Those are citations for raga and alankara research, not repertoire notation, and they stay, because raga knowledge must keep its sources.

## Open questions

- Should the "link" label be renamed ("ending" or "short")? It marks a section's short closing phrase, and the word has confused readers.

<!-- stats:begin (scripts/repertoire-stats.js writes this part; do not edit it by hand) -->

## The numbers

### Quality

**Score: 82.2%**, the share of compositions with notation that have no error mark: 1272 of 1548. By lines it is 97.7%.

| Mark | Compositions | Lines |
| --- | --- | --- |
| Off the cycle (likely errors, left as written) | 275 (17.8%) | 492 of 21486 (2.3%) |
| "fixed" (typing slips corrected at import) | 149 (9.6%) | 263 |
| Either | 375 |  |
| Could not be checked (no tala) | 1 | 7 |

Off-cycle share within a marked composition: up to 5%: 41 · 5 to 20%: 199 · 20 to 50%: 35 · over 50%: 0.

The measures of `scripts/lessons.js`, weighted by lines: tala fit 0.976, swaras in the raga 0.999, no unexplained octave leap 0.999.

### Octave checks

943 suggestions on 859 lines (4.0%) in 508 compositions, listed in [`docs/octave-review.md`](octave-review.md). These are questions, not findings, and they do not count against the score above. 897 compositions (57.9%) have neither an off-cycle tag nor an octave question.

| Group | Suggestions |
| --- | --- |
| Both checks agree | 200 |
| One swara far from both neighbours | 407 |
| One swara over an octave from both neighbours | 10 |
| The same swaras read differently elsewhere in the piece | 326 |

### Size

|  | Count |
| --- | --- |
| Compositions | 1549 |
| With swara lines | 1548 |
| Words only, no swara lines | 2018-01-navavaranasampoojye-guharanjani-adi (1) |
| Lines | 21486 |
| Ragamalikas | 35 |
| With a meaning | 31 |
| With versions compared | 19 |
| Newest post in the data | 2026-11-01 |

### What the lines are

| Kind | Lines |
| --- | --- |
| table rows read, swaras and sahitya together | 41033 |
| swara lines | 21486 |
| fill whole cycles | 19902 |
| lead-ins that end on sam | 8 |
| in split lines that fill cycles together | 127 |
| short "link" lines (a section's closing phrase; not checked as a cycle) | 1074 |
| with an overlap cell | 22 |
| off the cycle by the importer's count | 353 |
| with sahitya under the swaras | 17418 |
| octave-mark slips corrected | 379 |
| in compositions read with four-times groups (count of compositions) | 26 |
| lines with a character the importer could not read | 1 |

The importer's off-the-cycle count is a little higher than the tags, because the page shows no tag on lead-ins, overlaps and split lines.

### By type

| Type | Compositions | With off-cycle tags | Lines | Off-cycle lines | Fixed lines | With a meaning |
| --- | --- | --- | --- | --- | --- | --- |
| Krithi | 1007 | 189 | 14564 | 366 | 173 | 0 |
| Varnam | 207 | 44 | 3366 | 61 | 53 | 0 |
| Jathiswaram | 72 | 10 | 823 | 13 | 21 | 0 |
| Dasara pada | 70 | 11 | 864 | 17 | 9 | 0 |
| Geetham | 44 | 0 | 335 | 0 | 1 | 26 |
| Nottuswaram | 43 | 5 | 304 | 9 | 0 | 0 |
| Swarajathi | 25 | 3 | 325 | 4 | 0 | 0 |
| Lakshana geetham | 23 | 1 | 229 | 1 | 1 | 5 |
| Thillana | 21 | 6 | 266 | 7 | 0 | 0 |
| Vachana | 15 | 2 | 98 | 3 | 1 | 0 |
| Thiruppavai | 9 | 1 | 62 | 1 | 1 | 0 |
| Shlokam | 5 | 1 | 110 | 1 | 1 | 0 |
| Thiruppugazh | 5 | 0 | 43 | 0 | 0 | 0 |
| Ashtapadi | 1 | 1 | 41 | 1 | 0 | 0 |
| Daru | 1 | 0 | 22 | 0 | 0 | 0 |
| Mallari | 1 | 1 | 34 | 8 | 2 | 0 |

### By where the notation comes from

| Source | Compositions |
| --- | --- |
| Carnatic Music Notations | 1535 |
| Geetham notes (Gurukulam & SF) | 14 |

### By tala

| Tala | Compositions |
| --- | --- |
| Adi | 936 |
| Roopakam | 312 |
| Misra Chapu | 64 |
| Tisra Triputa | 41 |
| Khanda Chapu | 33 |
| Tisra Eka | 26 |
| Chatusra Eka | 18 |
| Misra Jhampa | 17 |
| Ata (Khanda Ata) | 14 |
| Khanda Triputa | 12 |
| Adi (tisra nadai) | 11 |
| Triputa (Tisra Triputa) | 9 |
| Dhruva (Chatusra Dhruva) | 7 |
| Eka (Chatusra Eka) | 6 |
| Chatusra Matya | 5 |
| Chatusra Rupaka | 4 |
| Khanda Ata | 4 |
| Khanda Eka | 4 |
| Khanda Jhampa | 3 |
| Matya (Chatusra Matya) | 3 |
| Tisra Dhruva | 3 |
| Chatusra Ata | 2 |
| Sankeerna Triputa | 2 |
| Tisra Rupaka | 2 |
| (none) | 1 |
| Chatusra Dhruva | 1 |
| Chatusra Jhampa | 1 |
| Chatusra Triputa (Adi) | 1 |
| Jhampa (Misra Jhampa) | 1 |
| Khanda Matya | 1 |
| Khanda Rupaka | 1 |
| Misra Eka | 1 |
| Misra Triputa | 1 |
| Roopakam (tisra nadai) | 1 |
| Sankeerna Chapu | 1 |

### Ragas

379 distinct names, as the sources spell them. The 30 most used: Shankarabharanam 46, Kalyani 35, Mohanam 30, Hamsadhwani 27, Bilahari 26, Bhairavi 25, Hindolam 22, Nattai 21, Aarabhi 20, Vasantha 20, Madhyamavathi 19, Thodi 18, AnandhaBhairavi 17, Kedaragowlam 17, Dhanyasi 16, Poornachandrika 16, Reethigowla 16, Abhogi 15, Gowlam 15, Kambhoji 15, Poorvikalyani 15, Begade 14, Hamsanandhi 14, Kaanada 14, Kedaram 14, Kharaharapriya 14, Natakurunji 14, Saveri 13, Sahana 12, shrI 12.

### Composers and languages

234 composer names. The 20 most used: MuthuswamiDikshithar 220, Thyagaraja 191, MuthaiahBhagavathar 83, (not named) 79, Mysore Vasudevacharya 66, Purandaradasa 56, SwathiThirunal 44, PapanasamSivan 43, PatnamSubramanyaIyer 33, GN Balasubramaniam 32, OothukaduVenkatasubbaiyer 27, ShyamaShastri 26, Shankarabharanam 23, SriJayachamarajaWodeyar 22, Annamacharya 16, Lalgudi G. Jayaraman 16, Oothukadu Venkatasubbaier 16, Prof.R.Visweswaran 16, VeenaSeshanna 15, Dr.M.Balamuralikrishna 14.

Languages: Sanskrit 658, Telugu 480, Tamil 188, Kannada 116, (not named) 102, Hindi 3, Malayalam 1, Manipravalam 1.

### Tala oddities

- No tala (1): `2021-08-mohanavamshee-revathi-gathipanchakam`.
- Tala inferred from the lines (10): `2021-01-santhatham-paahimaam-nottuswaram`, `2021-08-jathiswara-ragamalika-saptha-talamalika`, `2022-10-english-notes`, `2023-09-eppadi-padinaro-karnataka-dhevagandhari`, `2024-01-mallari-notes`, `2025-02-swarajathi-balakrishna-mohana-mohanam`, `2025-05-shri-thyagesha-ragamalika-talamalika`, `2026-08-nalinakanthi-nottuswaram`, `2026-08-ragamalika-nottuswaram`, `2026-10-sharadhamba-reethigowlam-meenakshi-sutha`.
- Named tala differs from the written cycles (15): `2021-02-guruguhapadhapankaja-nottuswaram` (Chatusra Eka → Roopakam), `2021-02-shankharabharanam-chalamela-varnam-ata` (Ata (Khanda Ata) → Adi), `2021-05-thiruppavai-02-vaiyathu-vazhveergal` (Khanda Chapu → Misra Chapu), `2021-05-thiruppavai-06-pullum-shankarabharanam` (Khanda Chapu → Misra Chapu), `2021-05-thiruppavai-07-keesukeesu-bhairavi` (Khanda Chapu → Misra Chapu), `2021-06-reethigowla-vanajaksha-varnam-ata-veena` (Ata (Khanda Ata) → Adi), `2022-04-viriboni-bhairavi-varnam-ata` (Ata (Khanda Ata) → Adi), `2022-11-mundu-venuka-dubar-adi-thyagaraja` (Adi → Chatusra Eka), `2023-04-chinnanchiru-kiliye-ragamalika-adi` (Adi (tisra nadai) → Roopakam), `2023-06-ninnu-nammi-nanu-janani-abhogi-kanda` (Khanda Chapu → Misra Chapu), `2025-05-arputha-chirpiyadi-ragamalika-adi-tisra` (Adi (tisra nadai) → Roopakam), `2025-05-notes-kadanakuthoohalam-s-panchaapakesa` (Tisra Triputa → Adi), `2025-10-swagatham-krishna-mohanam-thriputa` (Triputa (Tisra Triputa) → Adi), `2025-11-shri-ramya-chithalankara-jayamanohari` (Roopakam → Adi), `2026-09-gandhamu-puyyaruga-punnagavarali-adi` (Adi → Chatusra Eka).

### Corrections at import, by reason

| Reason | Cells |
| --- | --- |
| lower-mark | 179 |
| lower-run | 96 |
| upper-mark | 17 |
| letter | 7 |
| confirmed | 2 |

### Versions compared

Used by the rules in `scripts/lessons.js`; each row is a composition with two versions. Columns are the winner's fit, raga and octave against the other version's.

| Composition | Used | Fit | Raga | Octave | Complete |
| --- | --- | --- | --- | --- | --- |
| ShuddhaSaveri `2020-12-geetham-aanalekara-shuddhasaveri-tisra` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 97% / 100% |
| Saveri `2020-12-geetham-janakasutha-saveri-roopakam` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 99% | 75% / 77% |
| kamala jadhala `2020-12-geetham-kamalajadhala-kalyani-tisra` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 90% / 85% |
| AnandhaBhairavi `2020-12-geetham-kamalasulochana-anandhabhairavi` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 84% / 84% |
| Kambhoji `2020-12-geetham-mandharoddhare-kambhoji-aadhi` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 87% / 81% |
| Shree `2020-12-geetham-meenakshi-shree-dhruva-paidala` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 78% / 80% |
| Mohanam `2020-12-geetham-varaveena-mohanam-roopakam` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 82% / 80% |
| Aarabhi `2021-01-aarabhi-rey-rey-shree-ramachandhra` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 92% / 93% |
| Sri Rama Chandra `2021-01-bhairavi-shreeramachandra-dhruva-geetham` | Geetham notes | 100% / 100% | 100% / 100% | 100% / 98% | 91% / 91% |
| Dhanyasi `2021-04-dhanyasi-jayakarunasindho-lakshana` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 88% / 88% |
| Kamsasura Khandana `2021-04-sahana-kamsasura-lakshana-geetham` | Geetham notes | 100% / 100% | 100% / 100% | 100% / 99% | 63% / 60% |
| malayamArutham `2021-10-malayamarutham-shri-lola-geetham` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 100% / 100% |
| Shankarabharanam `2022-01-geetham-govindahare-shankarabharanam` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 99% / 98% | 86% / 92% |
| nAttai `2022-04-nattai-amari-kabari-geetham-eka` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 100% / 100% |
| bEgadE `2023-08-begade-saraswathi-nanna-naligeyalli` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 63% / 65% |
| bhayasamaya dhEvuni `2023-08-bhayasamaya-dhevuni-dhesakshi-geetham` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 84% / 87% |
| Lakshana Geetham `2025-11-lakshana-geetham-arabhi-mishra-jhampe` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 94% / 93% |
| shrI rAmachandhra `2025-11-shri-ramachandhra-gowlam-geetham` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 100% / 100% |
| vandhE mAdhavam `2025-11-vandhe-madhavam-varali-geetham` | Carnatic Music Notations | 100% / 100% | 100% / 100% | 100% / 100% | 100% / 100% |

### Geethams with no meaning (36)

The notes do not have these: Malahari, Mohanam, Begade, Hindolam, Shanmukhapriya, Madhyamavathi, Bilahari, Bowli, Gowlam, Hamsadhwani, Jaganmohini, Kalyani, MayamalavaGowlam, MayamalavaGowlam, Gowlam, Shankarabharanam, Shree, Paras, bahudAri, Abheri, Saraswathi, jaya prahlAdha, Vasantha Bhairavi, kEdAragowlam, kharaharapriya, Suraranjani, sAvEri, hamsadhwani, gambheera nAttai, rEvagupthi, madhiyum gangaiyum, shivanEriyE, keeravANi, pArvathi janani, chakravAkam, lakshaNa geetham.

### Every composition with an off-cycle tag (275)

Worst share first.

| Composition | Type | Off / lines | Id |
| --- | --- | --- | --- |
| shrI sathyanArAyaNam | Krithi | 4 / 9 | `2022-10-shri-sathyanarayanam-shubhapanthuvarali` |
| mOkshamu galadhA | Krithi | 9 / 21 | `2022-07-mokshamu-galadha-saramathi-adi` |
| singAra vElavan vandhAn | Krithi | 5 / 12 | `2022-02-singara-velavan-vandhan-anandhabhairavi` |
| mithri bhAgyamE | Krithi | 6 / 15 | `2022-11-mithri-bhagyame-kharaharapriya-adi` |
| ThungatharangE | Krithi | 4 / 10 | `2021-05-thungatharange-kunthalavarali-aadhi` |
| mahAlakshmI jaganmAthA | Krithi | 4 / 10 | `2023-09-mahalakshmi-jaganmatha-shankarabharanam` |
| marakathavalli | Krithi | 6 / 17 | `2022-09-marakathavalli-kambhoji-adi` |
| swararAga sudhArasa | Krithi | 9 / 26 | `2024-01-swararaga-sudharasa-shankarabharanam` |
| valachiyunna | Varnam | 4 / 12 | `2021-08-valachiyunna-amruthavahini-varnam` |
| Nannu kanna Thalli | Krithi | 3 / 9 | `2017-12-nannu-kanna-thalli-thyagaraja` |
| JayathiJayathi | Krithi | 3 / 9 | `2021-03-jayathijayathi-khamas-adi-mayuram` |
| pibarE rAma rasam | Krithi | 2 / 6 | `2025-08-pibare-rama-rasam-ahir-bhairav-adhi` |
| sundhara dhasharatha nandhana | Krithi | 2 / 6 | `2026-09-sundhara-dhasharatha-nandhana-kapi-adi` |
| Jagajjanani | Krithi | 4 / 13 | `2020-10-jagajjanani-rathipathipriya-adi-ghanam` |
| rAma rAma guNa seemA | Krithi | 4 / 14 | `2022-06-rama-rama-guna-seema-simhendramadhyamam` |
| paralOka sAdhanamE | Krithi | 4 / 14 | `2022-07-paraloka-sadhaname-poorvikalyani-adi` |
| neelAyathAkshi neevE | Krithi | 4 / 14 | `2024-07-neelayathakshi-neeve-pharas-thriputa` |
| KrishnamKalaya | Krithi | 2 / 7 | `2020-12-krishnamkalaya-mukhari-aadhi` |
| lAvaNya rAma | Krithi | 2 / 7 | `2022-07-lavanya-rama-poornashadja-roopakam` |
| thumbidhudhu | Vachana | 2 / 7 | `2026-06-thumbidhudhu-kalyana-vasantha` |
| inkA dhaya | Krithi | 5 / 18 | `2022-11-inka-dhaya-chakravakam-adi` |
| apparAma bhakthi | Krithi | 3 / 11 | `2022-11-apparama-bhakthi-panthuvarali-roopakam` |
| mahAgaNapathi vA vA | Krithi | 3 / 11 | `2025-06-mahaganapathi-va-va-nattai-sankeerna` |
| kaddhanu vAriki | Krithi | 4 / 16 | `2025-04-kaddhanu-variki-thodi-adi-thyagaraja` |
| ubhaya kAvEri ranga | Krithi | 3 / 12 | `2024-08-ubhaya-kaveri-ranga-gamanashrama` |
| hEmagirIsha manOnmaNi | Krithi | 2 / 8 | `2022-07-hemagirisha-manonmani-eeshamanohari-adi` |
| poorva janmadhali | Dasara pada | 2 / 8 | `2025-06-poorva-janmadhali-ukavani-adi` |
| guruguha padha pankaja | Nottuswaram | 1 / 4 | `2021-02-guruguhapadhapankaja-nottuswaram` |
| mallAri notes | Mallari | 8 / 34 | `2024-01-mallari-notes` |
| shankari shankuru | Krithi | 3 / 13 | `2022-11-shankari-shankuru-saveri-adi-tisra` |
| shrI mahagaNapathi | Krithi | 3 / 13 | `2025-07-shri-mahaganapathi-gowlam-mishrachapu` |
| Charukeshi | Thillana | 2 / 9 | `2021-01-charukeshi-dhimdhimdhim-thillana-adi` |
| shrI bhArgavi | Krithi | 2 / 9 | `2025-07-shri-bhargavi-mangala-kaishiki-mishra` |
| nagumOmu ganalEni | Krithi | 4 / 19 | `2023-11-nagumomu-ganaleni-abheri-adi-thyagaraja` |
| bhAvayAmi raghurAmam | Krithi | 11 / 54 | `2022-10-bhavayami-raghuramam-ragamalika-rupakam` |
| Neevera | Varnam | 3 / 15 | `2021-01-varnam-neevera-kadanakuthuhalam-adi` |
| raavEy | Swarajathi | 2 / 10 | `2021-01-swarajathi-thodi-aadhi-shyamashastri` |
| jAlandhara supeetasthE | Krithi | 2 / 10 | `2022-10-jalandhara-supeetasthe-valachi-rupakam` |
| shEshAdhri vAsa | Krithi | 2 / 10 | `2024-08-sheshadhri-vasa-lathangi-roopakam` |
| nee pAdhamE gathi | Krithi | 3 / 16 | `2022-01-nee-padhame-gathi-nalinakanthi-roopakam` |
| pAlinchu kAmAkshi | Krithi | 3 / 16 | `2022-04-palinchu-kamakshi-madhyamavathi-adi` |
| amba neelAmbari | Krithi | 3 / 16 | `2024-08-amba-neelambari-neelambari-adi-ponnaiah` |
| BhavayAmiGopAlabAlam | Krithi | 4 / 22 | `2021-04-bhavayamigopalabalam-yamankalyani` |
| marEya bEda manavE | Dasara pada | 2 / 11 | `2021-09-mareya-beda-manave-begade-roopakam` |
| kRshNAmoorthi kaNNamundhE | Dasara pada | 2 / 11 | `2024-02-krshnamoorthi-kannamundhe` |
| mAmava meenAkshi | Krithi | 2 / 11 | `2024-09-mamava-meenakshi-manirangu-mishrachapu` |
| giripai nElakOna | Krithi | 3 / 17 | `2022-08-giripai-nelakona-sahana-adi-thyagaraja` |
| Ninnukori | Varnam | 2 / 12 | `2021-01-mohanam-ninnukori-varnam-adi` |
| chinthayEham | Nottuswaram | 2 / 12 | `2021-04-chinthayeham-nottuswaram-muthuswami` |
| Palumaru | Varnam | 2 / 12 | `2021-05-palumaru-nattai-varnam-adi-patnam` |
| kaa vaa vaa | Krithi | 2 / 12 | `2022-02-kaa-vaa-vaa-varali-adhi-papanasamsivan` |
| navAkshara manusthuthE | Krithi | 2 / 12 | `2023-03-navakshara-manusthuthe-navarathnavilasa` |
| lalithE suramahithE | Krithi | 2 / 12 | `2025-06-lalithe-suramahithe-salaga-bhairavi` |
| Thiruppavai | Thiruppavai | 1 / 6 | `2021-05-thiruppavai-03-ongi-ulagalandha-arabhi` |
| parama pAvani | Krithi | 1 / 6 | `2026-02-parama-pavani-sindhugowri-rupakam` |
| kamalajAsya | Krithi | 10 / 61 | `2023-10-kamalajasya-ragamalika-adi` |
| kamalAmbikE ambA | Krithi | 4 / 25 | `2024-01-kamalambike-amba-thodi-thishra-eka` |
| shankarAbharaNam | Jathiswaram | 3 / 19 | `2026-02-jathiswara-shankarabharanam-adi-veena` |
| yEnu sukRthava | Dasara pada | 2 / 13 | `2026-07-yenu-sukrthava-yamunakalyani-roopakam` |
| Sharavanabhava | Krithi | 3 / 20 | `2018-01-sharavanabhava-pashupathipriya-adi` |
| vadavaraiyai | Krithi | 5 / 34 | `2022-10-vadavaraiyai-ragamalika-adi-ilango` |
| English Notes | Nottuswaram | 4 / 28 | `2022-10-english-notes` |
| siddhi vinAyakam | Krithi | 2 / 14 | `2023-01-siddhi-vinayakam-shanmukhapriya` |
| lalithE shrI vANi | Krithi | 2 / 14 | `2025-06-lalithe-shri-vani-lalitha-adi` |
| vEnkataramaNa | Krithi | 2 / 14 | `2026-07-venkataramana-lathangi-rupakam` |
| shrI kAmAkshi | Krithi | 1 / 7 | `2022-07-shri-kamakshi-hindolam-adi` |
| kanukOnTini | Krithi | 4 / 30 | `2022-05-kanukontini-bilahari-adi-thyagaraja` |
| sadhAshrayE | Krithi | 4 / 30 | `2022-12-sadhashraye-chamaram-rupakam` |
| vanajAkshi | Varnam | 2 / 15 | `2021-10-vanajakshi-janaranjani-varnam` |
| KamalAmbAm bhajarEy | Krithi | 2 / 15 | `2022-01-kamalambam-bhajarey-kalyani-adi` |
| Anandha natana | Krithi | 2 / 15 | `2022-11-anandha-natana-kedharam-mishrachapu` |
| ninnu joochi | Krithi | 2 / 15 | `2024-07-ninnu-joochi-hemavathi-roopakam-veena` |
| AnandhaNatamaduvar | Krithi | 2 / 16 | `2020-10-anandhanatamaduvar-poorvikalyani` |
| MaatheMalayadhwaja | Varnam | 2 / 16 | `2021-03-maathemalayadhwaja-khamas-daru-varnam` |
| SakalaGrahaBala | Dasara pada | 2 / 16 | `2021-05-sakalagrahabala-atana-khandachapu` |
| bhakthi biCHa | Krithi | 2 / 16 | `2022-11-bhakthi-bicha-shankarabharanam-roopakam` |
| Kannada | Jathiswaram | 1 / 8 | `2020-11-jathiswara-kannada-adi` |
| shrI kamalAmbikE | Krithi | 1 / 8 | `2022-07-shri-kamalambike-shri-khanda-eka` |
| hoydhavarEnna | Vachana | 1 / 8 | `2022-12-hoydhavarenna-neelambari-roopakam` |
| santhatham gOvindharAjam | Nottuswaram | 1 / 8 | `2023-07-santhatham-govindharajam-nottuswaram` |
| shrI guruna pAlithOsmi | Krithi | 1 / 8 | `2024-02-shri-guruna-palithosmi-padi-roopakam` |
| vEdha mAthE | Krithi | 1 / 8 | `2024-10-vedha-mathe-nattai-adi-muthaiah` |
| piLLangOviya chEluva krshNana | Dasara pada | 1 / 8 | `2024-12-pillangoviya-cheluva-krshnana-mohanam` |
| shuddhasAveri | Jathiswaram | 1 / 8 | `2026-07-shuddhasaveri-jathiswara-roopakam` |
| ShriChakraRaja | Krithi | 3 / 25 | `2021-03-shrichakraraja-ragamalika-adi-agasthiyar` |
| Entha bhAgyamu | Krithi | 3 / 25 | `2023-09-entha-bhagyamu-saranga-adi-thyagaraja` |
| EnthO prEmathonu | Varnam | 2 / 17 | `2021-11-entho-premathonu-bahudhari-varnam-adi` |
| innam yEn manam | Varnam | 2 / 17 | `2022-06-innam-yen-manam-charukeshi-varnam-adi` |
| nEkkurugi | Krithi | 2 / 17 | `2022-07-nekkurugi-abhogi-adi-papanasamsivan` |
| sangeetha gnAnamu | Krithi | 2 / 17 | `2025-06-sangeetha-gnanamu-dhanyasi-adi` |
| thathvamariya tharama | Krithi | 3 / 26 | `2023-06-thathvamariya-tharama-reethigowlam-adi` |
| Ghanaraga Navaragamalika | Varnam | 2 / 18 | `2021-01-ghanaraga-navaragamalika-varnam-intha` |
| sooryamoorthE | Krithi | 2 / 18 | `2022-08-sooryamoorthe-saurashtram-dhruva` |
| shrI krishNam bhaja mAnasa | Krithi | 2 / 18 | `2023-01-shri-krishnam-bhaja-manasa-thodi-adi` |
| sukhi Evvaro | Krithi | 2 / 18 | `2023-12-sukhi-evvaro-kanada-adhi-thyagaraja` |
| shrI shukra bhagavantham | Krithi | 2 / 18 | `2024-02-shri-shukra-bhagavantham-pharaju-khanda` |
| Poornachandrika | Thillana | 1 / 9 | `2021-03-poornachandrika-thomthom-thillana-adi` |
| rAmanAmoralincharA | Swarajathi | 1 / 9 | `2021-04-ramanamoralinchara-harikambhoji` |
| rAmachandhra pAhi | Krithi | 1 / 9 | `2022-01-ramachandhra-pahi-poornachandrika` |
| thuLasi bilva | Krithi | 1 / 9 | `2022-03-thulasi-bilva-kedharagowla-adi` |
| veera hanumathE | Krithi | 1 / 9 | `2024-08-veera-hanumathe-karnataka-kapi-roopakam` |
| rAja rAjEshwari | Krithi | 1 / 9 | `2024-11-raja-rajeshwari-hamsanadham-rupakam` |
| bRndhAvani | Thillana | 1 / 9 | `2024-12-thillana-dheem-na-na-na-brndhavani-adi` |
| abhayAmbikAyai ashvAroodAyAi | Krithi | 1 / 9 | `2025-06-abhayambikayai-ashvaroodayai-yadhukula` |
| neelothpalAmbikAyA | Krithi | 1 / 9 | `2025-09-neelothpalambikaya-mayamalavagowlam` |
| Chalamela | Varnam | 2 / 19 | `2021-02-shankharabharanam-chalamela-varnam-ata` |
| KanjadhalayadhAkshi | Krithi | 2 / 19 | `2021-03-kanjadhalayadhakshi-kamalamanohari-adi` |
| chEthulAra | Krithi | 2 / 19 | `2024-01-chethulara-bhairavi-adi-thyagaraja` |
| Neelambari | Jathiswaram | 2 / 20 | `2021-03-neelambari-jathiswara-adi-veena` |
| InthaChalamu | Varnam | 2 / 20 | `2021-03-varnam-inthachalamu-begade-adi-veena` |
| niravathi sukhadha | Krithi | 2 / 20 | `2022-08-niravathi-sukhadha-ravichandrika-adi` |
| sogasugA mRdhanga | Krithi | 2 / 20 | `2022-11-sogasuga-mrdhanga-shri-ranjani-roopakam` |
| Agama rAjagopAla | Krithi | 2 / 20 | `2026-01-agama-rajagopala-kedharam-khandachapu` |
| Devamanohari | Jathiswaram | 1 / 10 | `2020-11-jathiswara-devamanohari-adi` |
| PuraharaNandana | Krithi | 1 / 10 | `2020-11-puraharanandana-hameerkalyani-adi` |
| Abhogi | Jathiswaram | 1 / 10 | `2021-01-abhogi-jathiswara-adi` |
| rAja rAja ArAdhithE | Krithi | 1 / 10 | `2021-01-rajarajaradhithe-niroshta-rupakam` |
| neevEpAlincharA | Krithi | 1 / 10 | `2021-02-neevepalinchara-chakravakam-rupakam` |
| vErEgathilEdhani | Krithi | 1 / 10 | `2021-03-veregathiledhani-vasantha-adi-veena` |
| Ramachandhrasya | Krithi | 1 / 10 | `2021-04-ramachandhrasya-dharmavathi-dhamavathi` |
| sAmidhayameera | Swarajathi | 1 / 10 | `2021-04-samidhayameera-mohanam-swarajathi-aadhi` |
| karikalabhamukham | Krithi | 1 / 10 | `2021-06-karikalabhamukham-saveri-roopakam` |
| valachi vachchi | Varnam | 1 / 10 | `2023-01-varnam-valachi-vachchi-hindhola` |
| rAmam bhajatha manuja | Krithi | 1 / 10 | `2023-06-ramam-bhajatha-manuja-shri-adi` |
| gurumoorthE | Nottuswaram | 1 / 10 | `2023-07-gurumoorthe-nottuswaram-muthuswami` |
| vEnkatEshwara yETTappa | Krithi | 1 / 10 | `2023-12-venkateshwara-yettappa-megha-ranjani` |
| rAga sudhArasa | Krithi | 1 / 10 | `2024-02-raga-sudharasa-andholika-adi-thyagaraja` |
| bRhadheeshwarO | Krithi | 1 / 10 | `2025-12-brhadheeshwaro-ganasamavarali-roopakam` |
| CHAyAvathim | Krithi | 1 / 10 | `2026-06-chayavathim-chayavathi-adi` |
| OrajoopujuchEdhi | Krithi | 2 / 21 | `2021-06-orajoopujuchedhi-kannadagowla-adi` |
| shrI kamalAmbAyAh | Krithi | 2 / 21 | `2025-07-shri-kamalambayah-bhairavi-mishra` |
| aruL shEiyya | Krithi | 3 / 33 | `2026-07-arul-sheiyya-rasikapriya-adi-koteeswara` |
| HimadhriSuthe | Krithi | 2 / 22 | `2020-11-himadhrisuthe-kalyani-rupakam` |
| MayamalavaGowla | Varnam | 2 / 22 | `2021-02-mayamalavagowla-mayamyetho-varnam-adi` |
| MurugaMuruga | Krithi | 2 / 22 | `2021-09-murugamuruga-saveri-mishrachapu` |
| nAma kusuma | Krithi | 2 / 22 | `2023-01-nama-kusuma-shri-adi-thyagaraja` |
| karugadhA neeku rAma | Krithi | 2 / 22 | `2024-06-karugadha-neeku-rama-revathi-adi-g` |
| DeviBrovaSamayamidhe | Krithi | 1 / 11 | `2020-12-devibrovasamayamidhe-chinthamani-aadhi` |
| dhEva dhEva | Krithi | 1 / 11 | `2023-01-dheva-dheva-mayamalavagowlam-rupakam` |
| sakala kalA vANiyE | Krithi | 1 / 11 | `2023-09-sakala-kala-vaniye-kedharam-adi` |
| dhEvi ramE | Krithi | 1 / 11 | `2024-03-dhevi-rame-vasantha-adi` |
| shrI rAmam | Krithi | 1 / 11 | `2024-03-shri-ramam-narayanagowlam-adi` |
| shrI chAmundEshwarIm | Krithi | 1 / 11 | `2024-09-shri-chamundeshwarim-madhyamavathi` |
| shrI vAsudhEva | Krithi | 1 / 11 | `2026-01-shri-vasudheva-ramapriya-tisra-roopakam` |
| kanakana ruchirA | Krithi | 3 / 34 | `2021-08-kanakana-ruchira-varali-adi-thyagaraja` |
| thElisi rAma | Krithi | 2 / 23 | `2022-09-thelisi-rama-poornachandhrika-adi` |
| kamalAmbikAyai kanakAmshukAyai | Krithi | 2 / 24 | `2025-02-kamalambikayai-kankamshukayai-kambhoji` |
| Mangalavaradayaki | Krithi | 1 / 12 | `2020-10-mangalavaradayaki-kadanakuthoohalam-adi` |
| Saraswatheem | Krithi | 1 / 12 | `2021-01-saraswatheem-antharakaishikee-rupakam` |
| Shanmukhapriya | Lakshana geetham | 1 / 12 | `2021-01-shanmukhapriya-lakshana-geetham-tisra` |
| hariyuvathIm haimavathIm | Krithi | 1 / 12 | `2021-07-hariyuvathim-haimavathim-haimavathi` |
| karuNisou thAyE | Krithi | 1 / 12 | `2022-07-karunisou-thaye-saraswathi-manohari-adi` |
| marakathalingam | Krithi | 1 / 12 | `2022-10-marakathalingam-vasantha-adi` |
| brOchevArevare | Krithi | 1 / 12 | `2022-12-brochevarevare-shriranjani-adi` |
| rAma manthrava japiso | Dasara pada | 1 / 12 | `2024-08-rama-manthrava-japiso-jonpuri-adi` |
| viribONi | Varnam | 3 / 37 | `2022-04-viriboni-bhairavi-varnam-ata` |
| bArO krishnayyA | Dasara pada | 2 / 25 | `2022-06-baro-krishnayya-ragamalika-adi` |
| manavi nAlagincha rAdhatE | Krithi | 2 / 25 | `2023-06-manavi-nalagincha-radhate-nalinakanthi` |
| mAkElarA | Krithi | 2 / 26 | `2024-08-makelara-ravichandhrika-adi-thyagaraja` |
| pAhi mAm shrI | Krithi | 1 / 13 | `2022-05-pahi-mam-shri-janaranjani-adi-maha` |
| namOsthuthE saraswathI | Krithi | 1 / 13 | `2022-09-namosthuthe-saraswathi-vagadheeshwari` |
| soorya | Thillana | 1 / 13 | `2023-10-thillana-tham-tham-soorya-adi-rukmini` |
| kanakasabhApathi dharisanam | Krithi | 1 / 13 | `2023-11-kanakasabhapathi-dharisanam-dhanyasi` |
| vishwEshwara darashana kar | Krithi | 1 / 13 | `2024-02-vishweshwara-darashana-kar-sindhu` |
| yEntha ninnu vEdithinE | Krithi | 1 / 13 | `2024-10-yentha-ninnu-vedithine-chandhrahasitham` |
| shrInivAsa thiru | Krithi | 1 / 13 | `2025-03-shrinivasa-thiru-hamsanandhi-adi` |
| rasikapriya | Jathiswaram | 1 / 13 | `2025-08-jathiswara-rasikapriya-adi-lalgudi` |
| neelOthpalAmbikayA | Krithi | 1 / 13 | `2025-09-neelothpalambikaya-kannada-gowlam-adi` |
| padhmanAbham bhajeham | Krithi | 1 / 13 | `2026-05-padhmanabham-bhajeham-yadhukulakambhoji` |
| rAmAbhirAmA manasu | Krithi | 2 / 28 | `2022-12-ramabhirama-manasu-dhanyasi-adi` |
| PaahiSadhaaPadmanabha | Krithi | 1 / 14 | `2020-10-paahisadhaapadmanabha-mukhari-rupakam` |
| Hamsanandhi | Jathiswaram | 1 / 14 | `2021-01-hamsanandhi-jathiswara-rupakam` |
| Samayamidhe | Krithi | 1 / 14 | `2021-01-samayamidhe-kedaram-roopakam` |
| Neeerathasama | Krithi | 1 / 14 | `2021-05-neeerathasama-jayanthashri-adi` |
| adhivOalladhivO | Krithi | 1 / 14 | `2023-02-adhivoalladhivo-madhyamavathi-adi` |
| neekanna dhikkEvarurA | Krithi | 1 / 14 | `2023-02-neekanna-dhikkevarura-pushpalathika` |
| santhAna rAma swAminam | Krithi | 1 / 14 | `2023-07-santhana-rama-swaminam-hindhola` |
| nAnoru viLaiyAtti bommaiyA | Krithi | 1 / 14 | `2023-10-nanoru-vilaiyatti-bommaiya-navarasa` |
| kakAra roopA pAthu mAm shrI | Krithi | 1 / 14 | `2024-03-kakara-roopa-pathu-mam-shri-kanakangi` |
| rAma neeyEda | Krithi | 1 / 14 | `2024-04-rama-neeyeda-kharaharapriya-adi` |
| AndavanE unnai nambinEn | Krithi | 1 / 14 | `2024-07-andavane-unnai-nambinen-shanmukhapriya` |
| mAyamma nannu | Krithi | 1 / 14 | `2024-11-mayamma-nannu-natakurunji-aadhi` |
| mahAlakshmi mAm pAhi | Krithi | 1 / 14 | `2026-10-mahalakshmi-mam-pahi-manirangu-rupakam` |
| Durbar | Varnam | 1 / 15 | `2021-01-durbar-chalamela-varnam-adi` |
| Saami Ninne Kori | Varnam | 1 / 15 | `2021-01-shankharabharanam-saami-ninne-kori` |
| AnandhaBhairavi | Varnam | 1 / 15 | `2021-02-anandhabhairavi-raaraa-saami-varnam-adi` |
| GathiNee | Varnam | 1 / 15 | `2021-03-gathinee-saraswathi-varnam-adi` |
| NavarasaKannada | Varnam | 1 / 15 | `2021-03-navarasakannada-evarunnarura-varnam-adi` |
| NeerajAnau | Varnam | 1 / 15 | `2021-05-neerajanau-saama-varnam-adi-kothavasal` |
| Paramakaruna sagara | Varnam | 1 / 15 | `2021-07-paramakaruna-sagara-garudadhwani-varnam` |
| vAchaspathi | Jathiswaram | 1 / 15 | `2021-12-vachaspathi-jathiswaram-adi` |
| manasu vishaya | Krithi | 1 / 15 | `2022-10-manasu-vishaya-natakurunji-adi` |
| shrI chAmundEshwari | Krithi | 1 / 15 | `2022-11-shri-chamundeshwari-bilahari-adi` |
| nAdhupai balikEru | Krithi | 1 / 15 | `2022-12-nadhupai-balikeru-madhyamavathi` |
| chandhrakauns | Thillana | 1 / 15 | `2024-08-thillana-tha-tha-dhim-chandhrakauns` |
| valavu varshamujEyu | Varnam | 1 / 15 | `2024-08-varnam-valavu-varshamujeyu-parjanya-adi` |
| vENugAna lOluni | Krithi | 1 / 15 | `2024-11-venugana-loluni-kedharagowlam-rupakam` |
| bhajarE gOpAlam | Krithi | 1 / 15 | `2025-06-bhajare-gopalam-behag-adi` |
| uyyum vagaiyE | Varnam | 1 / 15 | `2025-09-uyyum-vagaiye-malayamarutham-varnam-adi` |
| sAkEthanAthA | Varnam | 1 / 15 | `2026-10-sakethanatha-bahudhari-varnam-adi-c` |
| Kuvalayakshi | Varnam | 1 / 16 | `2021-02-kadanakuthuhalam-kuvalayakshi-varnam` |
| Navaragamalika | Varnam | 1 / 16 | `2021-02-navaragamalika-saamininne-varnam` |
| Jathiswara | Jathiswaram | 1 / 16 | `2021-04-kalyani-3-jathiswara-adi` |
| DhEvAdhiDhEva | Krithi | 1 / 16 | `2021-05-dhevadhidheva-sunadhavinodhini-adi` |
| thuLasiJagadjanani | Krithi | 1 / 16 | `2021-05-tulasijagadjanani-saveri-roopakam` |
| saraseeruhAkshi | Krithi | 1 / 16 | `2022-02-saraseeruhakshi-saraswathi-adi-muthaiah` |
| Endhuku nannitu jEsEvura | Varnam | 1 / 16 | `2024-09-endhuku-nannitu-jesevura-ramapriya` |
| dhEvi paramEshwari | Krithi | 1 / 16 | `2026-02-dhevi-parameshwari-hemavathi-rupakam` |
| ninnE nEranammi | Varnam | 1 / 16 | `2026-04-ninne-neranammi-atana-padha-varnam-adi` |
| sAmaja vara gamana | Krithi | 2 / 33 | `2022-09-samaja-vara-gamana-hindholam-adi` |
| EnnaiNeeMaravaadhe | Krithi | 1 / 17 | `2020-10-ennaineemaravaadhe-amruthavarshini-adi` |
| Vasantha | Varnam | 1 / 17 | `2021-01-vasantha-chiruthapraayamunaatinundi` |
| NinneNammithinayya | Varnam | 1 / 17 | `2021-05-ninnenammithinayya-devamanohari-varnam` |
| nee dhaya rAdhA | Varnam | 1 / 17 | `2021-11-nee-dhaya-radha-andholika-varnam-adi-g` |
| rAma ee vELa | Varnam | 1 / 17 | `2022-06-varnam-rama-ee-vela-kharaharapriya-adi` |
| rAma bhakthi | Krithi | 1 / 17 | `2022-07-rama-bhakthi-shuddha-bangala-adi` |
| ANma gnyAna | Varnam | 1 / 17 | `2022-09-daru-varnam-anma-gnyana-shuddhadhanyasi` |
| shrIman nArAyaNa | Krithi | 1 / 17 | `2022-11-shriman-narayana-bowli-adi-annamacharya` |
| manasija kOTi lAvanya | Varnam | 1 / 17 | `2023-05-manasija-koti-lavanya-hindholam-varnam` |
| kAmAkshi | Krithi | 1 / 17 | `2023-11-kamakshi-varali-mishrachapu-shyama` |
| shrI jatAdharA | Krithi | 1 / 17 | `2024-06-shri-jatadhara-sindhumandhari-adi` |
| Dhanashri | Thillana | 1 / 18 | `2021-05-geethadhuniki-dhanashri-adi` |
| pugalvAi | Varnam | 1 / 18 | `2022-03-pugalvai-amruthavarshini-varnam-adi` |
| bhajarE rEy mAnasa | Krithi | 1 / 18 | `2023-12-bhajare-rey-manasa-abheri-adi` |
| Endaro mahAnubhAvulu | Krithi | 3 / 56 | `2021-07-endaro-mahanubhavulu-shree-adi` |
| BhoShambho | Krithi | 1 / 19 | `2020-12-bhoshambho-revathi-aadhi-dayanandha` |
| gnyAnAmbikayA samrakshithOham | Krithi | 1 / 19 | `2022-12-gnyanambikaya-samrakshithoham` |
| namO namO lakshmI narasimha | Krithi | 1 / 19 | `2023-01-namo-namo-lakshmi-narasimha` |
| Om namO nArAyaNA | Krithi | 1 / 19 | `2023-09-om-namo-narayana-karnaranjani-khanda` |
| dhivAkara thanujam | Krithi | 1 / 19 | `2024-02-dhivakara-thanujam-yadhukula-kambhoji` |
| maguva ninnE | Varnam | 1 / 19 | `2024-03-maguva-ninne-narayanagowlam-varnam-ata` |
| siddhi vinAyakam bhajEham | Krithi | 1 / 19 | `2025-11-siddhi-vinayakam-bhajeham-gambhira` |
| sendhil vAzh murugaiyA | Varnam | 1 / 19 | `2025-12-sendhil-vazh-murugaiya-hameer-kalyani` |
| raghuvamsha sudhAmbudhi | Krithi | 2 / 39 | `2022-09-raghuvamsha-sudhambudhi` |
| AnandhaBhairavi | Varnam | 1 / 20 | `2021-01-anandhabhairavi-varnam-adi-b-k` |
| Sogasujoodatharama | Krithi | 1 / 20 | `2021-06-sogasujoodatharama-kannadagowla` |
| nijamuga rAma | Krithi | 1 / 20 | `2022-10-nijamuga-rama-keeravani-adi` |
| seethamma | Krithi | 1 / 20 | `2022-12-seethamma-vasantha-roopakam-thyagaraja` |
| murugan thuNai varuvAn | Krithi | 1 / 20 | `2023-06-murugan-thunai-varuvan-poorvikalyani` |
| bhArathi bhagavathi | Krithi | 1 / 20 | `2023-10-bharathi-bhagavathi-madhyamavathi-adhi` |
| sEvE shrIkAntham | Krithi | 1 / 20 | `2024-12-seve-shrikantham-mohanakalyani-adi` |
| nee mahimalanu | Krithi | 1 / 20 | `2025-06-nee-mahimalanu-sahana-adi` |
| InthaChowka | Varnam | 1 / 21 | `2021-03-inthachowka-bilahari-varnam-adi` |
| Reethigowla | Varnam | 1 / 21 | `2021-06-reethigowla-vanajaksha-varnam-ata-veena` |
| shrI kAnthimathIm | Krithi | 1 / 21 | `2021-11-shri-kanthimathim-haimavathi-rupakam` |
| raghunAtha nannu | Krithi | 1 / 21 | `2022-07-raghunatha-nannu-suraranjani-adi` |
| thAyE yashOdha | Krithi | 1 / 21 | `2023-01-thaye-yashodha-thodi-adi-oothukadu` |
| anaghAm akhilANda nAyakam | Krithi | 1 / 21 | `2023-03-anagham-akhilanda-nayakam-mandhari` |
| alai pAyudhE | Krithi | 1 / 21 | `2023-04-alai-payudhe-kanada-adi` |
| rAga rathna mAlikachE | Krithi | 1 / 21 | `2024-01-raga-rathna-malikache-reethigowlam` |
| hari nArAyaNa | Dasara pada | 1 / 21 | `2025-07-hari-narayana-shubhapanthuvarali-adi` |
| rA rA rAjeevalOchana | Krithi | 1 / 21 | `2026-01-ra-ra-rajeevalochana-mohanam-adi` |
| shyAma sundharAnga | Krithi | 1 / 21 | `2026-06-shyama-sundharanga-dhanyasi-adi` |
| indha parAmugam | Krithi | 1 / 21 | `2026-10-indha-paramugam-poorvikalyani-adi` |
| vAthApi gaNapathim | Krithi | 2 / 44 | `2022-10-vathapi-ganapathim-hamasdhwani-adi` |
| Shankari Sadananda Lahari | Krithi | 1 / 22 | `2017-12-shankari-sadananda-lahari-malavi-adi` |
| jagadhODHArana | Dasara pada | 1 / 22 | `2023-09-jagadhodharana-hindhusthani-kapi-adi` |
| neekEla nAyEda | Krithi | 1 / 22 | `2024-03-neekela-nayeda-dhevamanohari-adi-ramnad` |
| punnagai ondrE | Krithi | 1 / 22 | `2026-10-punnagai-ondre-hamsanandhi-adi-ambujam` |
| Nalinakanthi | Varnam | 1 / 23 | `2021-01-nalinakanthi-neevegathiyani-varnam-adi` |
| padhmAvathi ramaNam | Krithi | 1 / 23 | `2025-11-padhmavathi-ramanam-poorvikalyani` |
| sarasijamukhirO nIku | Varnam | 1 / 25 | `2022-03-sarasijamukhiro-niku-arabhi-varnam-adi` |
| jagadheeshwari | Krithi | 1 / 25 | `2024-03-jagadheeshwari-bindhumalini-adi` |
| gOpa nandhana | Krithi | 1 / 26 | `2024-12-gopa-nandhana-bhushavali-adi-swathi` |
| bAla sarasa muraLi | Krithi | 1 / 28 | `2021-09-bala-sarasa-murali-keeravani-adi` |
| hari ninnOlumEyu | Dasara pada | 1 / 29 | `2022-11-hari-ninnolumeyu-ragamalika-adi` |
| bhAvamulOna | Krithi | 1 / 30 | `2025-10-bhavamulona-shuddha-dhanyasi-adi` |
| angayarkaNNi | Varnam | 1 / 34 | `2026-07-angayarkanni-navaragamalika-padha` |
| RanjaniMridhuPankajalochani | Krithi | 1 / 35 | `2020-11-ranjanimridhupankajalochani` |
| kurai onRum illai | Krithi | 1 / 35 | `2023-10-kurai-onrum-illai-ragamalika-adi-c` |
| karuNimchuta | Krithi | 1 / 36 | `2021-01-karunimchuta-sindhumandhari-adi` |
| vanajAkshi | Varnam | 1 / 36 | `2026-10-vanajakshi-kalyani-varnam-ata-pallavi` |
| lalitha lavanga | Ashtapadi | 1 / 41 | `2025-07-lalitha-lavanga-ashtapadhi-ragamalika` |
| pannagEndhra shayanA | Krithi | 1 / 47 | `2024-05-pannagendhra-shayana-ragamalika` |
| bhaja govindham | Shlokam | 1 / 73 | `2024-02-bhaja-govindham-ragamalika-adi-adi` |

### Every composition with a "fixed" tag (149)

`2022-04-viriboni-bhairavi-varnam-ata` 13 · `2023-06-shri-vishwanatham-chathurdasha` 10 · `2022-10-manasu-vishaya-natakurunji-adi` 7 · `2024-04-mohanam-thava-mohanam-adi-swathi` 7 · `2022-07-paripahimam-nruhare-mohanam-mishrachapu` 5 · `2023-01-shri-rajeevaksha-yadhukulakambhoji` 5 · `2024-03-maguva-ninne-narayanagowlam-varnam-ata` 5 · `2021-01-hamsanandhi-jathiswara-rupakam` 4 · `2021-05-sarasijanabha-kambhoji-varnam-ata` 4 · `2022-06-vizhimizhalai-vazhiraiva` 4 · `2023-05-krupaya-palaya-shaurey-charukeshi` 4 · `2024-04-jathiswara-shri-ranjani-roopakam` 4 · `2024-09-kanakashaila-viharini-punnagavarali` 4 · `2020-10-mangalavaradayaki-kadanakuthoohalam-adi` 3 · `2020-12-gowrinaatham-vakulabharanam-adi` 3 · `2021-01-kaanada-neranammithi-ata-varnam` 3 · `2021-02-srijaalandhara-gambheeranattai-adi` 3 · `2022-11-emi-neramo-nannu-brova-shankarabharanam` 3 · `2022-12-gnyanambikaya-samrakshithoham` 3 · `2023-01-shri-krishnam-bhaja-manasa-thodi-adi` 3 · `2023-09-jagadhodharana-hindhusthani-kapi-adi` 3 · `2023-12-sukhi-evvaro-kanada-adhi-thyagaraja` 3 · `2024-02-nannu-palimpa-mohanam-adi-thyagaraja` 3 · `2020-12-devibrovasamayamidhe-chinthamani-aadhi` 2 · `2020-12-maaruthenamosthuthe-kaanada` 2 · `2020-12-marakathamanimaya-aarabhi-aadi` 2 · `2020-12-shivakaameshwaram-aarabhi-aadi` 2 · `2021-01-karunimchuta-sindhumandhari-adi` 2 · `2021-03-shrichakraraja-ragamalika-adi-agasthiyar` 2 · `2021-08-krishna-nee-begane-baro-yamankalyan` 2 · `2021-11-parayo-sumanesaranjani-varnam-adi` 2 · `2022-02-kaa-vaa-vaa-varali-adhi-papanasamsivan` 2 · `2022-04-palinchu-kamakshi-madhyamavathi-adi` 2 · `2022-04-sharanagatha-vathsaley` 2 · `2022-11-inka-dhaya-chakravakam-adi` 2 · `2022-11-shri-chamundeshwari-bilahari-adi` 2 · `2022-12-panthuvarali-chalamujesedhi-varnam-ata` 2 · `2022-12-shri-dhurge-harikambhoji-varnam-ata` 2 · `2023-11-na-jeevadhara-bilahari-adi-thyagaraja` 2 · `2024-01-chethulara-bhairavi-adi-thyagaraja` 2 · `2024-01-mallari-notes` 2 · `2024-02-krshnamoorthi-kannamundhe` 2 · `2024-02-parvathi-nayaka-bowli-adi-swathi` 2 · `2024-03-intha-sowkhyamani-hindhusthani-kapi-adi` 2 · `2024-09-neelothpalambam-bhajare-reethigowlam` 2 · `2024-10-karunimchi-kapadu-yadhukula-kambhoji` 2 · `2024-11-thalli-ninnu-nera-nammi-kalyani` 2 · `2024-12-jaya-dhevi-jaganmathe-gowdamalhar` 2 · `2025-01-guruguha-bhavantharanginim` 2 · `2025-03-nadhopasana-begade-adi-thyagaraja` 2 · `2025-07-kamalambikaya-sthava-bhakthoham` 2 · `2025-07-shri-kamalambikayam-sahana-thisra` 2 · `2025-11-saghara-shayana-vibho-bageshri-adi-md` 2 · `2026-10-indha-paramugam-poorvikalyani-adi` 2 · `2018-01-sharavanabhava-pashupathipriya-adi` 1 · `2020-10-paahisadhaapadmanabha-mukhari-rupakam` 1 · `2020-11-brindhaavanagopaala-yamunakalyani` 1 · `2020-11-jathiswara-bhairavi-adi` 1 · `2020-12-poorayamamakaamam-bilahari-aadhi` 1 · `2020-12-shreesaambashivam-bilahari-adi` 1 · `2020-12-swaaminannubrova-kaanada-aadi` 1 · `2021-01-abhogi-jathiswara-adi` 1 · `2021-01-durbar-chalamela-varnam-adi` 1 · `2021-01-hamsanadham-jathiswara-rupakam` 1 · `2021-01-kaliyuga-varadhan-brindhavana-saaranga` 1 · `2021-01-kedaram-jathiswara-adi` 1 · `2021-02-neevepalinchara-chakravakam-rupakam` 1 · `2021-02-shankharabharanam-chalamela-varnam-ata` 1 · `2021-03-kamakshi-madhyamavathi-geetham-thriputa` 1 · `2021-03-neelambari-jathiswara-adi-veena` 1 · `2021-03-veregathiledhani-vasantha-adi-veena` 1 · `2021-05-paramapurusha-vasantha-adi` 1 · `2021-05-thiruppavai-05-maayanai-shree-adi-andal` 1 · `2021-06-reethigowla-vanajaksha-varnam-ata-veena` 1 · `2021-07-hemavathi-jathiswara-rupakam-thanjavur` 1 · `2021-07-shree-raghuvaraprameya-kambhoji-adi` 1 · `2021-08-mahaganapathim-nattai-adi` 1 · `2021-10-kala-beda-shuddha-dhanyasi-khandachapu` 1 · `2021-11-ranjaniniranjani-ranjani-adi-gn` 1 · `2021-12-vachaspathi-jathiswaram-adi` 1 · `2022-01-kamalamba-samrakshathu-mam-anandha` 1 · `2022-02-poornachandrabimba-shadragamalika` 1 · `2022-02-sheshachala-vasa-kedharagowla-roopakam` 1 · `2022-04-varnam-chalamela-hemavathi-adi-veena` 1 · `2022-05-pahi-mam-shri-janaranjani-adi-maha` 1 · `2022-07-dharmasamvardhini-madhyamavathi-rupakam` 1 · `2022-07-shri-kamakshi-hindolam-adi` 1 · `2022-08-giripai-nelakona-sahana-adi-thyagaraja` 1 · `2022-09-marakathavalli-kambhoji-adi` 1 · `2022-10-nijamuga-rama-keeravani-adi` 1 · `2022-10-ramachandhram-bhavayami-vasantha` 1 · `2022-10-saraswathi-nannu-brova-kharaharapriya` 1 · `2022-10-varnam-chalamela-bilahari-adi` 1 · `2022-10-vathapi-ganapathim-hamasdhwani-adi` 1 · `2022-11-ni-chithamu-dhanyasi-mishrachapu` 1 · `2022-11-shriman-narayana-bowli-adi-annamacharya` 1 · `2022-12-kalaharana-melarahare-shuddhasaveri` 1 · `2023-01-nama-kusuma-shri-adi-thyagaraja` 1 · `2023-01-nenaruleni-balahamsa-varnam-ata` 1 · `2023-03-shuddha-dhanyasi-jathiswara-mishrachapu` 1 · `2023-05-mamava-sadha-janani-kanada-rupakam` 1 · `2023-06-mahadheva-shiva-shambho-revathi-adi` 1 · `2023-06-mamayoora-meedhileri-va-bilahari-adi` 1 · `2023-07-akhilandeshwari-rakshamam-dwijavanthi` 1 · `2023-07-sami-ninne-narayani-varnam-ata` 1 · `2023-11-kamakshi-varali-mishrachapu-shyama` 1 · `2023-11-sendhil-andavan-kharaharapriya-rupakam` 1 · `2023-12-adikondar-mayamalavagowlam-adi` 1 · `2023-12-bhajare-rey-manasa-abheri-adi` 1 · `2024-01-kamalambike-amba-thodi-thishra-eka` 1 · `2024-02-dhinamani-vamsha-harikambhoji-adi` 1 · `2024-02-yethavunara-kalyani-adi-thyagaraja` 1 · `2024-03-jagadheeshwari-bindhumalini-adi` 1 · `2024-03-narmadha-kaveri-namadheshi-mishrachapu` 1 · `2024-03-roopamu-joochi-thodi-varnam-adi` 1 · `2024-04-rama-neeyeda-kharaharapriya-adi` 1 · `2024-04-yentha-mathramuna-ragamalika-mishra` 1 · `2024-05-pannagendhra-shayana-ragamalika` 1 · `2024-07-kambhoji-adi-jathiswara-veena-sheshanna` 1 · `2024-08-bhairavi-2-adi-jathiswara` 1 · `2024-08-harivarasanam-madhyamavathi-adi-tisra` 1 · `2024-08-shri-ramana-vibho-arabhi-adi-swathi` 1 · `2024-09-bhairavam-bhavayeham-bhairavam-adi` 1 · `2024-09-kalabhairavam-bhajeham-bhairavam-adi` 1 · `2024-09-mamava-meenakshi-manirangu-mishrachapu` 1 · `2024-09-pankajasane-pahimam-shri-adi` 1 · `2024-09-rasa-keli-vilasa-kharaharapriya-adi` 1 · `2024-09-shri-chamundeshwarim-madhyamavathi` 1 · `2024-09-shri-ramachandhra-kamalamanohari-varnam` 1 · `2024-09-shri-saraswathi-shuddha-saveri-adi` 1 · `2024-10-palaya-mam-vijayanagari-khanda-jhampe` 1 · `2024-12-ashtadhasha-supeetasthe-simhendhra` 1 · `2025-02-shri-kamalambikaya-shankarabharanam` 1 · `2025-05-gajananam-bhavaye-hamsadhwani-rupakam` 1 · `2025-05-kalyani-adi-jathiswara-dandayudhapani` 1 · `2025-06-aryam-abhayambam-bhajare-bhairavi` 1 · `2025-06-lalithe-shri-vani-lalitha-adi` 1 · `2025-08-shankarabharanam-jathiswara-roopakam` 1 · `2025-08-shri-mathrbhootham-kannada-mishra-chapu` 1 · `2025-09-adadhu-asangadhu-vaa-madhyamavathi-adi` 1 · `2025-09-neelothpalambikaya-kannada-gowlam-adi` 1 · `2025-11-ekadhantha-vinayakam-nattai-khanda` 1 · `2025-12-chidhambara-nataraja-thanukeerthi` 1 · `2025-12-idhi-nyayama-malavi-adi` 1 · `2026-02-jathiswara-shankarabharanam-adi-veena` 1 · `2026-04-chandhrachooda-shiva-darbari-kanada-adi` 1 · `2026-04-mandagamane-ivan-yare-khamas-adi` 1 · `2026-05-shwetha-ganapathim-ragachoodamani` 1 · `lesson-gurukulam-sri-himachala-suthe-nata` 1

<!-- stats:end -->
