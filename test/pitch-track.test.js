/* v0.12 pitch following and the held-note rule, on signals whose answer is known */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackPitch, PitchFollower, toCents, medianSmooth, heldNotes, positionOf, readHeld, ragaPositions, POSITION_NAMES } from '../src/engine/pitch-track.js';
import { melakarta, JANYA } from '../src/engine/ragas.js';

const SR = 48000, SA = 220;
/* a voice-like tone on a pitch curve f(t) in Hz (0 for silence), harmonics falling away */
function sing(seconds, f, sr = SR) {
  const n = Math.floor(seconds * sr), x = new Float32Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const fi = f(i / sr);
    if (fi <= 0) { x[i] = 0; continue; }
    phase += 2 * Math.PI * fi / sr;
    let s = 0; for (let h = 1; h <= 8; h++) s += Math.sin(h * phase) / h;
    x[i] = 0.2 * s;
  }
  return x;
}
const cents = (hz, ref) => 1200 * Math.log2(hz / ref);

test('steady pitches are found within a few cents, across the singing range', () => {
  for (const f of [82.41, 110, 146.83, 220, 329.63, 523.25, 880]) {
    const r = trackPitch(sing(1, () => f), SR);
    const voiced = [...r.hz].filter(h => h > 0);
    assert.ok(voiced.length > 0.9 * r.hz.length, f + ' Hz: voiced ' + voiced.length + ' of ' + r.hz.length);
    const med = voiced.sort((a, b) => a - b)[voiced.length >> 1];
    assert.ok(Math.abs(cents(med, f)) < 3, f + ' Hz read as ' + med.toFixed(2));
  }
});

test('a gamaka is followed: a ±100-cent oscillation at 1.5 Hz, within 5 cents almost everywhere', () => {
  const f = t => SA * 2 ** (100 * Math.sin(2 * Math.PI * 1.5 * t) / 1200);
  const r = trackPitch(sing(2, f), SR);
  const errs = [...r.times].map((t, i) => Math.abs(cents(r.hz[i], f(t)))).sort((a, b) => a - b);
  assert.ok(errs[Math.floor(errs.length * 0.95)] < 5, '95th percentile ' + errs[Math.floor(errs.length * 0.95)].toFixed(2) + ' cents');
});

test('silence and noise are unvoiced', () => {
  const r = trackPitch(new Float32Array(SR), SR);
  assert.equal([...r.hz].filter(h => h > 0).length, 0);
  let seed = 7; const noise = new Float32Array(SR).map(() => { seed = (seed * 1664525 + 1013904223) >>> 0; return 0.2 * (seed / 2147483648 - 1); });
  const rn = trackPitch(noise, SR);
  assert.ok([...rn.hz].filter(h => h > 0).length < 0.1 * rn.hz.length, 'noise voiced in ' + [...rn.hz].filter(h => h > 0).length + ' frames');
});

test('the live follower gives the same frames as the whole-recording tracker, whatever the chunk size', () => {
  const x = sing(1.5, t => SA * 2 ** (200 * t / 1200));
  const whole = trackPitch(x, SR);
  for (const chunk of [128, 1000, 4096]) {
    const pf = new PitchFollower(SR), live = [];
    for (let i = 0; i < x.length; i += chunk) live.push(...pf.push(x.subarray(i, i + chunk)));
    assert.equal(live.length, whole.hz.length, 'chunk ' + chunk);
    live.forEach((fr, i) => { assert.ok(Math.abs(fr.t - whole.times[i]) < 1e-9); assert.ok(Math.abs(fr.hz - whole.hz[i]) < 1e-6); });
  }
});

test('the same input gives the same output', () => {
  const x = sing(0.8, t => SA * (1 + 0.05 * Math.sin(9 * t)));
  assert.deepEqual([...trackPitch(x, SR).hz], [...trackPitch(x, SR).hz]);
});

test('held notes: steps are found as notes, and a glide between them is not', () => {
  // S for 0.4 s, glide to G3 over 0.2 s, G3 for 0.5 s, silence, P for 0.3 s
  const f = t => t < 0.4 ? SA : t < 0.6 ? SA * 2 ** (400 * (t - 0.4) / 0.2 / 1200) : t < 1.1 ? SA * 2 ** (400 / 1200) : t < 1.3 ? 0 : SA * 1.5;
  const r = trackPitch(sing(1.6, f), SR);
  const notes = heldNotes(r.times, medianSmooth(toCents(r.hz, SA)));
  const near = target => notes.filter(n => Math.abs(n.cents - target) < 15);
  assert.ok(near(0).some(n => n.end - n.start > 0.3), 'S held');
  assert.ok(near(400).some(n => n.end - n.start > 0.4), 'G3 held');
  assert.ok(near(702).some(n => n.end - n.start > 0.2), 'P held');
  assert.ok(notes.every(n => n.end - n.start >= 0.08));
});

test('positions: name, octave and distance from the 12-tone position', () => {
  assert.deepEqual(positionOf(0), { octave: 0, pc: 0, dev: 0, name: 'S' });
  assert.equal(positionOf(1210).octave, 1);
  assert.equal(positionOf(-100).name, 'N3');
  assert.equal(positionOf(-100).octave, -1);
  assert.equal(positionOf(585).name, 'M2');
  assert.equal(positionOf(585).dev, -15);
  assert.equal(POSITION_NAMES.length, 12);
});

test('the held-note rule: a held M1 in Kalyani is flagged, a passing one is not, and a note between positions is only "between"', () => {
  const kalyani = ragaPositions(melakarta(65));
  assert.deepEqual(kalyani, [0, 2, 4, 6, 7, 9, 11]);
  const read = readHeld([
    { start: 0, end: 0.5, cents: 498 },    // M1 held: foreign
    { start: 1, end: 1.1, cents: 502 },    // M1 in passing (0.1 s): not judged
    { start: 2, end: 2.6, cents: 595 },    // M2 held: in raga
    { start: 3, end: 3.4, cents: 450 },    // half way between G3 and M1: between
    { start: 4, end: 4.3, cents: 1700 }    // tara M1: foreign
  ], kalyani);
  assert.deepEqual(read.map(r => r.flag), ['foreign', null, null, 'between', 'foreign']);
  assert.deepEqual(read.map(r => r.inRaga), [false, false, true, false, false]);
});

test('Mohanam: any held M or N is foreign', () => {
  const mohanam = ragaPositions(JANYA.find(r => r.id === 'mohanam'));
  assert.deepEqual(mohanam, [0, 2, 4, 7, 9]);
  const read = readHeld([500, 600, 1000, 1100].map((c, i) => ({ start: i, end: i + 0.3, cents: c })), mohanam);
  assert.ok(read.every(r => r.flag === 'foreign'));
});
