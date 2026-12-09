/* v0.12 chords for an accompanist: only the raga's swaras, chosen from the melody per anga, worked out with
   Sa = C and transposed; deterministic; every imported composition keeps the hard rule. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { E } from './helpers.js';

const scale = (name, aro, avaro) => E.ragaOf({ name, aro: aro.split(' '), avaro: (avaro || aro.split(' ').reverse().join(' ')).split(' ') });
const MMG = scale('Mayamalavagowla', "S R1 G3 M1 P D1 N3 S'");
const MOHANAM = scale('Mohanam', "S R2 G3 P D2 S'");
const KALYANI = scale('Kalyani', "S R2 G3 M2 P D2 N3 S'");
const ADI = E.talaOf('Adi').tala;
const names = r => E.chordsIn(r).map(c => c.name);

test('a raga has only the chords its swaras hold', () => {
  assert.deepEqual(names(MOHANAM), ['C', 'Am', 'C5', 'D5', 'G5', 'A5', 'Dsus4', 'Gsus4', 'Asus4']);
  const mmg = names(MMG);
  ['C', 'D♭', 'E', 'Fm', 'D♭m'].forEach(n => assert.ok(mmg.includes(n), n));
  ['G', 'Dm', 'Am', 'F'].forEach(n => assert.ok(!mmg.includes(n), n + ' needs a swara Mayamalavagowla lacks'));
  ['C', 'D', 'Em', 'G', 'Am', 'Bm', 'F♯dim'].forEach(n => assert.ok(names(KALYANI).includes(n), n));
  // one set of tones, one name: Dsus4 and Gsus2 are the same three swaras
  assert.ok(!names(MOHANAM).includes('Gsus2'));
});

test('names in C, transposed to any Sa, each root on the letter of its swara', () => {
  const ch = { root: 1, sym: 'm' };
  assert.equal(E.chordName(ch, 0, 'sharp'), 'C♯m');
  assert.equal(E.chordName(ch, 0, 'flat'), 'D♭m');
  assert.equal(E.chordName({ root: 0, sym: '' }, 7), 'G');
  const spelled = (r, sa) => E.chordSpelling(r, sa).names.filter(Boolean);
  // R1 is a second above Sa and D1 a sixth, so Mayamalavagowla in C has D♭ and A♭, in D E♭, F♯, B♭ and C♯
  assert.deepEqual(spelled(MMG, 0), ['C', 'D♭', 'E', 'F', 'G', 'A♭', 'B']);
  assert.deepEqual(spelled(MMG, 2), ['D', 'E♭', 'F♯', 'G', 'A', 'B♭', 'C♯']);
  assert.ok(names(MMG).includes('D♭') && names(MMG).includes('D♭m'));
  const kh = scale('Kharaharapriya', "S R2 G2 M1 P D2 N2 S'");
  assert.deepEqual(spelled(kh, 0), ['C', 'D', 'E♭', 'F', 'G', 'A', 'B♭']);
  assert.deepEqual(spelled(KALYANI, 0), ['C', 'D', 'E', 'F♯', 'G', 'A', 'B']);
  // Sa is written C♯ or D♭, whichever the raga's swaras spell with fewer accidentals
  assert.equal(E.chordSpelling(kh, 1).sa, 'C♯');     // C♯ D♯ E F♯ G♯ A♯ B
  assert.equal(E.chordSpelling(KALYANI, 1).sa, 'D♭');  // D♭ E♭ F G A♭ B♭ C
  assert.equal(E.chordSpelling(MOHANAM, 6).sa, 'F♯');
  const pal = E.chordsIn(MMG), sp = E.chordSpelling(MMG, 3);
  assert.equal(sp.sa, 'E♭');
  assert.equal(E.chordName(pal.find(c => c.name === 'D♭'), 3, sp), 'F♭');
  assert.equal(E.chordName(pal.find(c => c.name === 'Fm'), 3, sp), 'A♭m');
});

test('the chord follows the melody, changes only when it gains, and starts and ends on Sa', () => {
  // Adi at two swaras a beat: the laghu on S G P, a drutam on R M2 D (Kalyani's D major), the last on S G P
  const lines = [{ cells: ['S , G , P , G ,', 'R M2 D M2', 'S G P S'] }];
  const r = E.harmonise(lines, { raga: KALYANI, tala: ADI, unitsPerBeat: 2 });
  assert.deepEqual(r.chords.map(c => c.name), ['C', 'D', 'C']);
  assert.deepEqual(r.chords.map(c => c.change), [true, true, true]);
  assert.deepEqual(r.chords.map(c => c.at && c.at.cell), [0, 1, 2]);
  // Sa held through: no change at all
  const still = E.harmonise([{ cells: ['S , , , , , , ,', 'S , , ,', 'S , , ,'] }], { raga: MOHANAM, tala: ADI, unitsPerBeat: 2 });
  assert.deepEqual(still.chords.map(c => c.name), ['C', 'C', 'C']);
  assert.deepEqual(still.chords.map(c => c.change), [true, false, false]);
  // one chord a cycle
  const cyc = E.harmonise(lines, { raga: KALYANI, tala: ADI, unitsPerBeat: 2, per: 'cycle' });
  assert.equal(cyc.chords.length, 1);
  assert.equal(cyc.chords[0].name, 'C');
});

test('a melody that spells a foreign chord still gets the raga’s own', () => {
  // R2 M2 D2 is D major, but Mohanam has no M; its chords stay inside S R2 G3 P D2
  const r = E.harmonise([{ cells: ['R , M2 , D , R ,'] }], { raga: MOHANAM, tala: ADI, unitsPerBeat: 2 });
  const pos = new Set([0, 2, 4, 7, 9]);
  r.chords.forEach(c => c.tones.forEach(t => assert.ok(pos.has(t), c.name)));
});

test('the voicing: the root in the bass, the chord close in the octave under Sa', () => {
  const by = n => E.chordsIn(MMG).find(c => c.name === n);
  assert.deepEqual(E.chordVoicing(by('C')), [-24, -12, -8, -5]);
  assert.deepEqual(E.chordVoicing(by('Fm')), [-19, -12, -7, -4]);
  assert.deepEqual(E.chordVoicing(by('C5')), [-24, -12, -5]);
  // every chord of every test raga stays under Sa, its bass below the rest, its notes the chord's
  [MMG, MOHANAM, KALYANI].forEach(r => E.chordsIn(r).forEach(c => {
    const v = E.chordVoicing(c);
    assert.ok(v.every(p => p < 0 && p >= -24) && v.slice(1).every(p => p >= -12 && p > v[0]), c.name);
    assert.deepEqual(new Set(v.map(p => ((p % 12) + 12) % 12)), new Set(c.tones), c.name);
  }));
});

test('the same notation gives the same chart', () => {
  const lines = [{ cells: ['S R G M P , D ,', 'N S\' , , ', 'D P M G R S , ,'] }];
  const a = JSON.stringify(E.harmonise(lines, { raga: MMG, tala: ADI, unitsPerBeat: 2 }));
  assert.equal(JSON.stringify(E.harmonise(lines, { raga: MMG, tala: ADI, unitsPerBeat: 2 })), a);
});

test('every imported composition: chords only of the raga’s swaras, on its own tokens, end to end', () => {
  const dir = new URL('../data/repertoire/c/', import.meta.url);
  let sections = 0, charts = 0;
  readdirSync(dir).forEach(n => {
    const c = JSON.parse(readFileSync(new URL(n, dir), 'utf8'));
    const tl = c.tala ? E.talaOf(c.tala.name) : null;
    c.sections.forEach(s => {
      if (!s.lines.length) return;
      const sc = c.ragas[s.raga != null && c.ragas[s.raga] ? s.raga : 0], raga = sc && E.ragaOf(sc);
      if (!raga) return;
      sections++;
      const pos = new Set([0].concat(raga.aro, raga.avaro).map(p => ((p % 12) + 12) % 12));
      const r = E.harmonise(s.lines, { raga, tala: tl && tl.tala, unitsPerBeat: s.unitsPerBeat || (c.tala ? c.tala.unitsPerBeat : 1) });
      if (r.chords.length) charts++;
      r.chords.forEach((ch, k) => {
        ch.tones.forEach(t => assert.ok(pos.has(t), c.id + ' ' + s.title + ': ' + ch.name));
        assert.ok(ch.at && s.lines[ch.at.line], c.id + ': a chord without its token');
        if (k) assert.ok(ch.from === r.chords[k - 1].to, c.id + ': a gap between chords');
      });
    });
  });
  assert.ok(sections > 1000 && charts / sections > 0.98, sections + ' sections, ' + charts + ' charts');
});
