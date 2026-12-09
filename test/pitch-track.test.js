/* v0.12 pitch following and the held-note rule, on signals whose answer is known */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trackPitch, PitchFollower, PITCH_STRICT, toCents, medianSmooth, heldNotes, holdNotes, sustainedNotes, positionOf, readHeld, ragaPositions, POSITION_NAMES } from '../src/engine/pitch-track.js';
import { melakarta, JANYA } from '../src/engine/ragas.js';
import { readFileSync } from 'node:fs';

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

/* The bridge. A fast descending run (notes of 120 ms joined by 30 ms glides) in noise: the strict threshold alone
   drops many of its frames, and the bridge keeps them, on the line */
const RUN = [1200, 1100, 900, 700, 500, 400, 200, 100, 0];
const run = t => { const k = Math.min(RUN.length - 2, Math.floor(t / 0.15)), u = t - k * 0.15; return SA * 2 ** ((u < 0.12 ? RUN[k] : RUN[k] + (RUN[k + 1] - RUN[k]) * (u - 0.12) / 0.03) / 1200); };
function noisy(x, amount, seed = 3) { const y = Float32Array.from(x); for (let i = 0; i < y.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; y[i] += amount * (seed / 2147483648 - 1); } return y; }
const voicedShare = r => [...r.hz].filter(h => h > 0).length / r.hz.length;

test('the bridge keeps a fast run in noise that the strict threshold breaks, and keeps it on the line', () => {
  const x = noisy(sing(1.2, run), 0.15);
  const old = trackPitch(x, SR, PITCH_STRICT), now = trackPitch(x, SR);
  assert.ok(voicedShare(old) < 0.8, 'strict voiced ' + voicedShare(old).toFixed(2));
  assert.ok(voicedShare(now) > 0.95, 'bridged voiced ' + voicedShare(now).toFixed(2));
  const errs = [...now.times].map((t, i) => now.hz[i] > 0 ? Math.abs(cents(now.hz[i], run(t))) : null).filter(e => e !== null).sort((a, b) => a - b);
  assert.ok(errs[Math.floor(errs.length * 0.95)] < 20, '95th percentile ' + errs[Math.floor(errs.length * 0.95)].toFixed(1) + ' cents');
});

test('PITCH_STRICT is the tracker before the bridge: every voiced frame passed the 0.12 threshold; the bridge adds frames only after a line', () => {
  const x = noisy(sing(1.2, run), 0.15);
  const old = trackPitch(x, SR, PITCH_STRICT), now = trackPitch(x, SR);
  old.hz.forEach((h, i) => { if (h > 0) assert.ok(old.clarity[i] > 0.88, 'frame ' + i); });
  assert.ok(now.hz.some((h, i) => h > 0 && now.clarity[i] <= 0.88), 'the bridge kept no lenient frame');
  // the first frames of a note after silence cannot be bridged: three strictly voiced frames must come first
  const pre = new Float32Array(SR / 2), y = new Float32Array(pre.length + x.length); y.set(x, pre.length);
  const r = trackPitch(y, SR), first = [...r.hz].findIndex(h => h > 0);
  assert.ok(first < 0 || r.clarity[first] > 0.88, 'a line began on a lenient frame');
});

test('with the bridge, the live follower still gives the whole-take frames, whatever the chunk size', () => {
  const x = noisy(sing(1.2, run), 0.15), whole = trackPitch(x, SR);
  for (const chunk of [128, 1000, 4096]) {
    const pf = new PitchFollower(SR), live = [];
    for (let i = 0; i < x.length; i += chunk) live.push(...pf.push(x.subarray(i, i + chunk)));
    assert.equal(live.length, whole.hz.length, 'chunk ' + chunk);
    live.forEach((fr, i) => assert.ok(Math.abs(fr.hz - whole.hz[i]) < 1e-6, 'chunk ' + chunk + ' frame ' + i));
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

/* v0.12, sustained notes: a swara outside the raga held with vibrato, read from a sung signal end to end */
const mayamalavagowla = () => ragaPositions(melakarta(15));
function foreignHeld(seconds, f, positions, sa = SA) {
  const r = trackPitch(sing(seconds, f), SR), c = medianSmooth(toCents(r.hz, sa));
  return readHeld(holdNotes(Array.from(r.times), Array.from(c)), positions).filter(n => n.flag === 'foreign');
}
const around = (cents, depth, rate = 5.6) => t => (t < 0.5 || t > 2.5 ? SA : SA * Math.pow(2, (cents + depth * Math.sin(2 * Math.PI * rate * t)) / 1200));

test('a sustained R2 in Mayamalavagowla is flagged once, steady or with vibrato up to about ±70 cents', () => {
  assert.deepEqual(mayamalavagowla(), [0, 1, 4, 5, 7, 8, 11]);
  for (const depth of [0, 25, 45, 70]) {
    const got = foreignHeld(3, around(200, depth), mayamalavagowla());
    assert.equal(got.length, 1, 'R2 at ±' + depth + ' cents: ' + JSON.stringify(got.map(n => [n.name, n.start, n.end])));
    assert.equal(got[0].name, 'R2');
    assert.ok(got[0].end - got[0].start > 1.6, 'R2 at ±' + depth + ': held ' + (got[0].end - got[0].start).toFixed(2) + ' s');
  }
  // held notes alone lose it once the vibrato is wider than their 30 cents: the reason sustained notes are read
  const r = trackPitch(sing(3, around(200, 45)), SR), c = medianSmooth(toCents(r.hz, SA));
  assert.equal(readHeld(heldNotes(Array.from(r.times), Array.from(c)), mayamalavagowla()).filter(n => n.flag === 'foreign').length, 0);
});

test('sustained notes: other foreign swaras, other octaves, a low voice, and a short sustain', () => {
  const P = mayamalavagowla();
  // G2, M2, D2 and N2 in the middle octave, D2 in the lower one and R2 in the upper one
  for (const [c, name] of [[300, 'G2'], [600, 'M2'], [900, 'D2'], [1000, 'N2'], [-300, 'D2'], [1400, 'R2']]) {
    const got = foreignHeld(3, around(c, 50), P);
    assert.ok(got.length === 1 && got[0].name === name, c + ' cents: ' + JSON.stringify(got.map(n => n.name)));
  }
  const low = 130.81, g = t => (t < 0.5 || t > 2.5 ? low : low * Math.pow(2, (200 + 50 * Math.sin(2 * Math.PI * 5 * t)) / 1200));
  assert.equal(foreignHeld(3, g, P, low).length, 1, 'a low voice');
  const short = t => (t < 0.5 || t > 1.1 ? SA : SA * Math.pow(2, (200 + 45 * Math.sin(2 * Math.PI * 5.6 * t)) / 1200));
  assert.equal(foreignHeld(1.6, short, P).length, 1, 'R2 sustained 0.6 s with vibrato');
});

test('not flagged: the raga’s own swaras with vibrato, a kampita between two swaras, and a sweep', () => {
  const P = mayamalavagowla();
  for (const c of [100, 400, 500, 800, 1100]) assert.equal(foreignHeld(3, around(c, 50), P).length, 0, c + ' cents with vibrato');
  // a kampita swinging ±100 cents about R2 (between R1 and G2, both a semitone away): its middle is R2, but it is not a note
  assert.equal(foreignHeld(3, around(200, 100, 5), P).length, 0, 'a kampita about R2');
  const sweep = t => (t < 0.5 || t > 2.5 ? SA : SA * Math.pow(2, (50 + 300 * ((t - 0.5) % 0.6) / 0.6) / 1200));
  assert.equal(foreignHeld(3, sweep, P).length, 0, 'a repeated sweep from S to G3');
});

test('sustained notes: silence and empty contours, and a dropout inside a sustain is bridged', () => {
  assert.deepEqual(sustainedNotes([], []), []);
  assert.deepEqual(sustainedNotes([0, 0.01, 0.02], [NaN, NaN, NaN]), []);
  const t = Array.from({ length: 200 }, (_, i) => i * 0.01), c = t.map(x => 200 + 50 * Math.sin(2 * Math.PI * 5.5 * x));
  for (let i = 90; i < 94; i++) c[i] = NaN;
  const s = sustainedNotes(t, c);
  assert.equal(s.length, 1);
  assert.ok(Math.abs(s[0].cents - 200) < 10 && s[0].end - s[0].start > 1.5 && s[0].sustained);
});

test('a sustained swara 35-50 cents from a foreign position is flagged; a short held note there is only "between"', () => {
  const P = mayamalavagowla();
  const got = foreignHeld(3, around(560, 30), P);   // M1 sung 60 cents sharp for 2 s: 40 cents from M2
  assert.equal(got.length, 1); assert.equal(got[0].name, 'M2');
  const short = readHeld([{ start: 0, end: 0.3, cents: 560 }], P);
  assert.equal(short[0].flag, 'between');
  assert.equal(readHeld([{ start: 0, end: 1, cents: 560, sustained: true }], P)[0].flag, 'foreign');
  // at 50 cents a sustained note is read by its nearest position: 545 is nearer M1, which the raga uses
  assert.equal(readHeld([{ start: 0, end: 1, cents: 545, sustained: true }], P)[0].flag, null);
});

test('sustained and held notes equal the research code (contour.py) on its fixture', () => {
  const d = JSON.parse(readFileSync(new URL('./fixtures/sustained-notes.json', import.meta.url), 'utf8'));
  const c = Float64Array.from(d.c, v => (v === null ? NaN : v)), r = a => a.map(x => x.map(v => +(+v).toFixed(3)));
  assert.deepEqual(r(sustainedNotes(d.t, c).map(n => [n.start, n.end, n.cents])), r(d.sustained));
  assert.deepEqual(r(holdNotes(d.t, c).map(n => [n.start, n.end, n.cents, n.sustained ? 1 : 0])), r(d.hold));
});
