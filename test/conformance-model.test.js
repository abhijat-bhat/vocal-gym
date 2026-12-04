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
