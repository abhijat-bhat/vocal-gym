/* v0.12 the contrast model's reading of a contour, against the research code's own output
   (test/fixtures/conformance-model.json, written by research/conformance/export_onnx.py --fixture) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MODEL_INPUT, gridContour, octaveShift, windowStarts, posInput, modelInput, readModel } from '../src/engine/conformance-model.js';
import * as engine from '../src/engine/index.js';

const fx = JSON.parse(readFileSync(new URL('./fixtures/conformance-model.json', import.meta.url), 'utf8'));
const nan = a => Float64Array.from(a, v => (v === null ? NaN : v));
const raw = nan(fx.cents);
const model = { ragas: fx.ragas, mistakeClasses: fx.mistakeClasses };

function shifted() {
  const k = octaveShift(raw);
  return raw.map(c => c + 1200 * k);
}

test('tracker frames go onto the 10 ms grid as in the research code', () => {
  const g = fx.gridCase, { grid, cents } = gridContour(g.times, g.hz, g.sa);
  assert.equal(grid.length, g.grid);
  g.cents.forEach((v, i) => {
    if (v === null) assert.ok(Number.isNaN(cents[i]), `frame ${i} should be unvoiced`);
    else assert.ok(Math.abs(cents[i] - v) < 1e-3, `frame ${i}: ${cents[i]} vs ${v}`);
  });
});

test('the octave shift, the windows and the model input match', () => {
  assert.equal(octaveShift(raw), fx.octaveShift);
  assert.equal(fx.octaveShift, 1, 'the fixture is sung an octave low');
  const c = shifted();
  assert.deepEqual(windowStarts(c), fx.starts);
  const x = posInput(c, fx.starts[0]);
  const want = fx.firstWindowInput.flat();
  assert.equal(x.length, want.length);
  let worst = 0;
  for (let i = 0; i < x.length; i++) worst = Math.max(worst, Math.abs(x[i] - want[i]));
  assert.ok(worst < 1e-4, `largest difference ${worst}`);
  const batch = modelInput(c, fx.starts);
  assert.equal(batch.length, fx.starts.length * 6 * MODEL_INPUT.frames);
  assert.deepEqual(Array.from(batch.subarray(0, x.length)), Array.from(x));
});

test('the combined flag reads the log-probabilities as the research code does', () => {
  const r = readModel({ logp: fx.logp, starts: fx.starts, model, raga: fx.raga, thresholds: fx.thresholds });
  assert.equal(r.windows, fx.windows);
  assert.equal(r.flagged, fx.windowsFlagged);
  assert.equal(r.events.length, fx.events.length);
  r.events.forEach((e, i) => {
    const w = fx.events[i];
    assert.equal(e.start, w.start); assert.equal(e.end, w.end);
    assert.equal(e.kind, w.kind); assert.equal(e.what, w.what); assert.equal(e.source, 'model');
    assert.ok(Math.abs(e.score - w.score) < 1e-5);
  });
  assert.ok(r.events.some(e => e.kind === 'mistake' && e.what === 'M2'), 'the M1 warped to M2 is caught and named');
  const flat = Float32Array.from(fx.logp.flat());
  const f = readModel({ logp: flat, starts: fx.starts, model, raga: fx.raga, thresholds: fx.thresholds });
  assert.deepEqual(f.events.map(e => [e.start, e.end, e.kind, e.what]), r.events.map(e => [e.start, e.end, e.kind, e.what]));
});

test('edge cases: halves round to even, empty and silent contours, no neighbours', () => {
  assert.equal(octaveShift([1500, 1500]), 0);       // 0.5 octave above 900 rounds to 0, as numpy does
  assert.equal(octaveShift([2700]), -2);            // 1.5 rounds to 2
  assert.equal(octaveShift([NaN, NaN]), 0);
  assert.deepEqual(windowStarts(new Float64Array(299)), []);
  assert.deepEqual(windowStarts(new Float64Array(400).fill(NaN)), []);
  assert.deepEqual(gridContour([], [], 220).grid.length, 0);
  const r = readModel({ logp: fx.logp, starts: fx.starts, model, raga: fx.raga, thresholds: { ...fx.thresholds, neighbours: [] } });
  assert.ok(r.scores.every(s => s.neighbour === -Infinity));
  assert.throws(() => readModel({ logp: [], starts: [], model, raga: 'nope', thresholds: fx.thresholds }));
});

test('the engine exports the port', () => {
  for (const k of ['MODEL_INPUT', 'gridContour', 'octaveShift', 'windowStarts', 'posInput', 'modelInput', 'readModel']) assert.ok(engine[k], k);
});

/* v0.12: the network in JavaScript, the turning-point rule, and the raga from the held swaras */
import { TURN_DEFAULTS, turningPoints, turnFlags, mergeFlags, loadModel, runModel, swaraTime, contourTime, fitShare, matchRagas } from '../src/engine/conformance-model.js';
import { ragaPositions } from '../src/engine/pitch-track.js';
import { allRagas } from '../src/engine/ragas.js';

const weights = JSON.parse(readFileSync(new URL('../app/models/raga-coach.json', import.meta.url), 'utf8'));

test('the network in JavaScript gives PyTorch’s log-probabilities, and the same flags', () => {
  const m = loadModel(weights), c = shifted();
  assert.equal(m.nClasses, fx.logp[0].length);
  const rows = runModel(m, modelInput(c, fx.starts));
  assert.equal(rows.length, fx.logp.length);
  let worst = 0;
  rows.forEach((r, w) => r.forEach((v, k) => { worst = Math.max(worst, Math.abs(v - fx.logp[w][k])); }));
  assert.ok(worst < 1e-3, `largest difference ${worst}`);
  const r = readModel({ logp: rows, starts: fx.starts, model: m, raga: fx.raga, thresholds: m.thresholds[fx.raga] });
  assert.deepEqual(r.events.map(e => [e.start, e.end, e.kind, e.what]), fx.events.map(e => [e.start, e.end, e.kind, e.what]));
  assert.throws(() => loadModel({ format: 'other' }));
});

test('the turning-point rule finds the research code’s turns and flags', () => {
  const c = shifted(), opts = fx.turn;
  const tp = turningPoints(c, opts);
  assert.equal(tp.length, fx.turningPoints.length);
  tp.forEach(([a, b, m], i) => { assert.equal(a, fx.turningPoints[i][0]); assert.equal(b, fx.turningPoints[i][1]); assert.ok(Math.abs(m - fx.turningPoints[i][2]) < 1e-2); });
  const tf = turnFlags(c, fx.positions, opts);
  assert.deepEqual(tf.map(e => [+e.start.toFixed(6), +e.end.toFixed(6), e.what]), fx.turnEvents.map(e => [e.start, e.end, e.what]));
  assert.ok(tf.some(e => e.what === 'M2'), 'the warped M2 is touched in passing');
  assert.deepEqual(TURN_DEFAULTS.ragas, ['mela15']);
  const merged = mergeFlags(tf);
  assert.ok(merged.length < tf.length && merged.every((e, i) => i === 0 || e.start >= merged[i - 1].end || e.source !== merged[i - 1].source));
});

test('the raga is read from the swaras held: Mayamalavagowla, Mohanam, and too little to say', () => {
  const all = allRagas(), ragas = all.melakartas.concat(all.janyas).map(r => ({ id: r.id, positions: ragaPositions(r) }));
  const notesOn = (pcs, secs = 1) => pcs.map((p, i) => ({ start: i * 2, end: i * 2 + secs, cents: p * 100 + 5 }));
  const maya = matchRagas(notesOn([0, 1, 4, 5, 7, 8, 11, 12, 11, 8, 7, 5, 4, 1, 0]), ragas);
  assert.ok(maya.matches[0].ids.includes('mela15'), JSON.stringify(maya.matches[0]));
  assert.equal(maya.matches[0].score, 1);
  const moh = matchRagas(notesOn([0, 2, 4, 7, 9, 12, 9, 7, 4, 2, 0]), ragas);
  assert.ok(moh.matches[0].ids.includes('mohanam'), JSON.stringify(moh.matches[0]));
  assert.equal(matchRagas(notesOn([0, 7], 0.5), ragas).matches.length, 0);
  const t = swaraTime([{ start: 0, end: 1, cents: 450 }, { start: 1, end: 2, cents: 505 }]);
  assert.equal(t[5], 1, 'a note 50 cents from every position counts nowhere');
});

test('the time on each swara is read from the contour, and the share of it the raga uses', () => {
  // 10 ms frames: 50 on Sa, 30 on G3 an octave up (1600 cents), 20 between swaras, 10 silent.
  const c = Float64Array.from([...Array(50).fill(5), ...Array(30).fill(1590), ...Array(20).fill(250), ...Array(10).fill(NaN)]);
  const time = contourTime(c);
  assert.ok(Math.abs(time[0] - 0.5) < 1e-9 && Math.abs(time[4] - 0.3) < 1e-9);
  assert.equal(time.reduce((a, b) => a + b, 0).toFixed(6), '0.800000');
  assert.ok(Math.abs(contourTime(c, 9)[4]) < 1e-9);
  assert.ok(Math.abs(fitShare(time, [0, 2, 4, 7, 9]) - 1) < 1e-9);
  assert.ok(Math.abs(fitShare(time, [0, 7]) - 0.625) < 1e-9);
  assert.equal(fitShare(new Float64Array(12), [0]), 0);
});
