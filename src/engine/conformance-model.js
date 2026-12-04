/* The raga contrast model's reading of a contour, ported from research/conformance (evaluate_singer.py, contrast.py
   pos_input, combine.py), for when the model runs on the singer's device (docs/research/raga-conformance-coach.md,
   section 10). The model itself is not here: it is exported to ONNX by research/conformance/export_onnx.py, and whatever
   runs it hands its log-probabilities to readModel. Not used by the app yet: the model must first be calibrated and
   fine-tuned on a singer's correct takes (section 10.8).

   gridContour   tracker frames -> cents above Sa on a 10 ms grid (nearest frame), median-smoothed, NaN where unvoiced
   octaveShift   whole octaves that bring the median voiced pitch nearest 900 cents, where the training data sits
   windowStarts  a 3 s window every second, kept when at least half of it is voiced
   posInput      a window as the model's six channels (cents in octaves, unvoiced mask, sine and cosine of the position
                 in the octave and in the semitone)
   readModel     the combined flag: a window is flagged when drift into one of the raga's neighbours, or one of its
                 mistake classes (a swara moved a semitone), passes its threshold; overlapping flagged windows are one
                 flag, named by the strongest window

   test/conformance-model.test.js checks every step against the research code's output (test/fixtures). Browser-safe and
   dependency-free; the same input gives the same output. */
import { toCents, medianSmooth } from './pitch-track.js';

export const MODEL_INPUT = Object.freeze({ grid: 0.01, frames: 300, hop: 100, channels: 6, minVoiced: 0.5, typical: 900, smooth: 5 });

/* numpy's round: halves to the even neighbour */
function roundHalfEven(x) {
  const f = Math.floor(x), d = x - f;
  if (d < 0.5) return f;
  if (d > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

/* Tracker output ({ times, hz } with hz 0 where unvoiced) -> { grid, cents } on a `grid`-second grid from 0. */
export function gridContour(times, hz, sa, opts) {
  const o = { ...MODEL_INPUT, ...(opts || {}) }, m = times.length;
  const n = m ? Math.max(0, Math.ceil(times[m - 1] / o.grid)) : 0;
  const grid = new Float64Array(n), picked = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    const g = i * o.grid;
    grid[i] = g;
    while (j < m && times[j] < g) j++;             // the first frame at or after g
    let k = Math.min(j, m - 1);
    if (k > 0 && Math.abs(times[k - 1] - g) < Math.abs(times[k] - g)) k--;
    picked[i] = hz[k] > 0 ? hz[k] : 0;
  }
  return { grid, cents: medianSmooth(toCents(picked, sa), o.smooth) };
}

/* Whole octaves to add so the median voiced pitch is nearest `typical` cents; 0 when nothing is voiced. */
export function octaveShift(cents, typical = MODEL_INPUT.typical) {
  const v = [];
  for (const c of cents) if (!Number.isNaN(c)) v.push(c);
  if (!v.length) return 0;
  v.sort((a, b) => a - b);
  const h = v.length >> 1, med = v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2;
  const k = -roundHalfEven((med - typical) / 1200);
  return k === 0 ? 0 : k;
}

/* Start frames of the windows the model reads. */
export function windowStarts(cents, opts) {
  const o = { ...MODEL_INPUT, ...(opts || {}) }, out = [];
  for (let s = 0; s + o.frames <= cents.length; s += o.hop) {
    let voiced = 0;
    for (let i = s; i < s + o.frames; i++) if (!Number.isNaN(cents[i])) voiced++;
    if (voiced / o.frames >= o.minVoiced) out.push(s);
  }
  return out;
}

/* One window (frames from `start`) as the model's input, channel by channel: Float32Array(6 * frames). */
export function posInput(cents, start = 0, frames = MODEL_INPUT.frames, out = new Float32Array(6 * frames), at = 0) {
  for (let i = 0; i < frames; i++) {
    const c = cents[start + i], gap = Number.isNaN(c), c0 = gap ? 0 : c, v = gap ? 0 : 1;
    const a1 = 2 * Math.PI * c0 / 1200, a2 = 2 * Math.PI * c0 / 100;
    out[at + i] = c0 / 1200;
    out[at + frames + i] = gap ? 1 : 0;
    out[at + 2 * frames + i] = Math.sin(a1) * v;
    out[at + 3 * frames + i] = Math.cos(a1) * v;
    out[at + 4 * frames + i] = Math.sin(a2) * v;
    out[at + 5 * frames + i] = Math.cos(a2) * v;
  }
  return out;
}

/* Every window at `starts`, as one batch for the model: Float32Array(n * 6 * frames), shape [n, 6, frames]. */
export function modelInput(cents, starts, frames = MODEL_INPUT.frames) {
  const out = new Float32Array(starts.length * 6 * frames);
  starts.forEach((s, w) => posInput(cents, s, frames, out, w * 6 * frames));
  return out;
}

/* The combined flag over the model's log-probabilities.
   logp: one row per window (arrays), or a flat array of rows. model: { ragas, mistakeClasses: [{ raga, swara }] }.
   thresholds: { neighbour, mistake, neighbours: [raga ids] }, as export_onnx.py writes them for each raga.
   Returns { events: [{ start, end, source: 'model', kind: 'neighbour' | 'mistake', what, score }], windows, flagged,
   scores: [{ neighbour, mistake }] }; `what` is the neighbour's raga id or the wrong swara, `score` how far past its
   threshold the strongest window went. */
export function readModel({ logp, starts, model, raga, thresholds, grid = MODEL_INPUT.grid, frames = MODEL_INPUT.frames }) {
  const ragas = model.ragas, nBase = ragas.length, ri = ragas.indexOf(raga);
  if (ri < 0) throw new Error(`readModel: ${raga} is not one of the model's ragas`);
  const nClasses = nBase + model.mistakeClasses.length;
  const row = Array.isArray(logp[0]) || ArrayBuffer.isView(logp[0]) ? w => logp[w] : w => logp.subarray ? logp.subarray(w * nClasses, (w + 1) * nClasses) : logp.slice(w * nClasses, (w + 1) * nClasses);
  const nbIdx = (thresholds.neighbours || []).map(j => ragas.indexOf(j)).filter(j => j >= 0);
  const mcs = [];
  model.mistakeClasses.forEach((m, k) => { if (m.raga === raga) mcs.push({ idx: nBase + k, swara: m.swara }); });
  const events = [], scores = [];
  let flagged = 0;
  starts.forEach((st, w) => {
    const lp = row(w), base = lp[ri];
    let nb = -Infinity, nbBest = -1, mc = -Infinity, mcBest = -1;
    for (const j of nbIdx) if (lp[j] - base > nb) nb = lp[j] - base;
    for (const m of mcs) if (lp[m.idx] - base > mc) mc = lp[m.idx] - base;
    scores.push({ neighbour: nb, mistake: mc });
    if (!(nb > thresholds.neighbour || mc > thresholds.mistake)) return;
    flagged++;
    const s = st * grid, e = st * grid + frames * grid, mNb = nb - thresholds.neighbour, mMc = mc - thresholds.mistake;
    let ev;
    if (mMc >= mNb) {
      for (let k = 0; k < mcs.length; k++) if (mcBest < 0 || lp[mcs[k].idx] > lp[mcs[mcBest].idx]) mcBest = k;
      ev = { kind: 'mistake', what: mcs[mcBest].swara, score: mMc };
    } else {
      for (const j of nbIdx) if (nbBest < 0 || lp[j] > lp[nbBest]) nbBest = j;
      ev = { kind: 'neighbour', what: ragas[nbBest], score: mNb };
    }
    const last = events[events.length - 1];
    if (last && s < last.end) {
      last.end = e;
      if (ev.score > last.score) Object.assign(last, ev);
    } else events.push({ start: s, end: e, source: 'model', ...ev });
  });
  return { events, windows: starts.length, flagged, scores };
}
