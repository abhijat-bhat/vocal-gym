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

/* ---- v0.12: the model itself, the turning-point rule, and the raga from the swaras held ---- */

/* The turning-point rule's settings (research/conformance/evaluate_singer.py TURN, tuned by tune_turns.py on
   Mayamalavagowla only, section 10.9 of the research document). In Mohanam and Kalyani it fires on correct gamakas. */
export const TURN_DEFAULTS = Object.freeze({ dwell: 0.10, margin: 25, prominence: 40, tol: 20, reach: 0.3, minHold: 0.15, ragas: Object.freeze(['mela15']) });

/* Turns of the contour: local extremes from which the pitch moves away by at least `prominence` cents on both sides
   within `reach` seconds. Each: [first frame, last frame, mean cents] of the frames around it within `tol` cents. */
export function turningPoints(c, opts) {
  const o = { ...TURN_DEFAULTS, grid: MODEL_INPUT.grid, ...(opts || {}) }, n = c.length, R = Math.round(o.reach / o.grid), out = [];
  const v = i => !Number.isNaN(c[i]);
  let i = 1;
  while (i < n - 1) {
    if (!(v(i - 1) && v(i) && v(i + 1))) { i++; continue; }
    let j = i;
    while (j + 1 < n && v(j + 1) && c[j + 1] === c[i]) j++;
    if (j + 1 >= n || !v(j + 1)) { i = j + 1; continue; }
    const hi = c[i - 1] < c[i] && c[j + 1] < c[i], lo = c[i - 1] > c[i] && c[j + 1] > c[i];
    if (hi || lo) {
      const sign = hi ? 1 : -1;
      const reachOut = (from, to) => {
        let best = -Infinity, any = false;
        for (let k = Math.max(0, from); k < Math.min(n, to); k++) if (v(k)) { any = true; best = Math.max(best, sign * (c[i] - c[k])); }
        return any && best >= o.prominence;
      };
      if (reachOut(i - R, i) && reachOut(j + 1, j + 1 + R)) {
        let a = i, b = j;
        while (a > 0 && v(a - 1) && Math.abs(c[a - 1] - c[i]) <= o.tol) a--;
        while (b + 1 < n && v(b + 1) && Math.abs(c[b + 1] - c[i]) <= o.tol) b++;
        let s = 0; for (let k = a; k <= b; k++) s += c[k];
        out.push([a, b, s / (b - a + 1)]);
      }
    }
    i = j + 1;
  }
  return out;
}

/* The turning-point rule: a turn that stays at least `dwell` s (and less than a held note) within `margin` cents of a
   position the raga does not use: a wrong swara touched in passing. Events as readModel's, source 'turn'. */
export function turnFlags(c, positions, opts) {
  const o = { ...TURN_DEFAULTS, grid: MODEL_INPUT.grid, ...(opts || {}) }, allowed = new Set([...positions].map(p => ((p % 12) + 12) % 12)), out = [];
  for (const [a, b, m] of turningPoints(c, o)) {
    const d = (b - a + 1) * o.grid, k = Math.round(m / 100), pc = ((k % 12) + 12) % 12, dev = m - 100 * k;
    if (o.dwell <= d && d < o.minHold && !allowed.has(pc) && Math.abs(dev) <= o.margin) {
      out.push({ start: a * o.grid, end: b * o.grid + o.grid, source: 'turn', kind: 'turn', what: NAMES[pc], score: d });
    }
  }
  return out;
}
const NAMES = ['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3'];

/* Flags that overlap merged into one, keeping the strongest's name: for showing a take's flags. */
export function mergeFlags(events) {
  const out = [];
  for (const e of [...events].sort((a, b) => a.start - b.start || b.score - a.score)) {
    const last = out[out.length - 1];
    if (last && last.source === e.source && e.start < last.end) {
      last.end = Math.max(last.end, e.end);
      if (e.score > last.score) Object.assign(last, { what: e.what, kind: e.kind, score: e.score });
    } else out.push({ ...e });
  }
  return out;
}

function f32(b64) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Float32Array(u.buffer);
}

/* The model as research/conformance/export_onnx.py --js writes it (app/models/raga-coach.json), ready for runModel. */
export function loadModel(json) {
  if (!json || json.format !== 'vocal-gym-tcn-1') throw new Error('loadModel: not a vocal-gym-tcn-1 model');
  return {
    ragas: json.ragas, mistakeClasses: json.mistakeClasses, thresholds: json.thresholds, input: json.input, note: json.note,
    layers: json.layers.map(L => ({ cin: L.cin, cout: L.cout, k: L.k, dilation: L.dilation, w: f32(L.w), b: f32(L.b) })),
    out: { cin: json.out.cin, cout: json.out.cout, w: f32(json.out.w), b: f32(json.out.b) },
    nClasses: json.out.cout
  };
}

/* The model's log-probabilities for a batch from modelInput ([n, 6, frames]): one Float64Array of classes per window.
   Dilated convolutions (batch norm folded in) with ReLU, the mean over time, a linear layer, log-softmax. */
export function runModel(model, batch, frames = MODEL_INPUT.frames) {
  const T = frames, c0 = model.layers[0].cin, n = Math.floor(batch.length / (c0 * T));
  const maxC = Math.max(c0, ...model.layers.map(L => L.cout));
  let bufA = new Float32Array(maxC * T), bufB = new Float32Array(maxC * T);
  const rows = [];
  for (let w = 0; w < n; w++) {
    let h = batch.subarray(w * c0 * T, (w + 1) * c0 * T), cin = c0;
    for (const L of model.layers) {
      const y = h === bufA ? bufB : bufA, K = L.k, d = L.dilation, half = K >> 1;
      for (let o = 0; o < L.cout; o++) {
        const yo = o * T;
        y.fill(L.b[o], yo, yo + T);
        for (let i = 0; i < cin; i++) {
          const hi = i * T, wo = (o * cin + i) * K;
          for (let k = 0; k < K; k++) {
            const wv = L.w[wo + k], off = (k - half) * d, t0 = Math.max(0, -off), t1 = Math.min(T, T - off);
            for (let t = t0; t < t1; t++) y[yo + t] += wv * h[hi + t + off];
          }
        }
        for (let t = yo; t < yo + T; t++) if (y[t] < 0) y[t] = 0;
      }
      h = y; cin = L.cout;
    }
    const m = new Float64Array(cin);
    for (let i = 0; i < cin; i++) { let s = 0; for (let t = 0; t < T; t++) s += h[i * T + t]; m[i] = s / T; }
    const z = new Float64Array(model.out.cout);
    let top = -Infinity;
    for (let o = 0; o < z.length; o++) {
      let s = model.out.b[o];
      for (let i = 0; i < cin; i++) s += model.out.w[o * cin + i] * m[i];
      z[o] = s; if (s > top) top = s;
    }
    let sum = 0; for (let o = 0; o < z.length; o++) sum += Math.exp(z[o] - top);
    const lse = top + Math.log(sum);
    for (let o = 0; o < z.length; o++) z[o] -= lse;
    rows.push(z);
  }
  return rows;
}

/* Seconds held on each of the 12 positions: held notes (heldNotes) within `margin` cents of a position. */
export function swaraTime(notes, margin = 35) {
  const time = new Float64Array(12);
  for (const nt of notes) {
    const k = Math.round(nt.cents / 100), dev = nt.cents - 100 * k;
    if (Math.abs(dev) <= margin) time[((k % 12) + 12) % 12] += nt.end - nt.start;
  }
  return time;
}

/* Seconds the voice spends within `margin` cents of each of the 12 positions, over every voiced frame of a contour
   (frames `grid` seconds apart). Unlike held notes, this counts swaras sung with gamaka. */
export function contourTime(cents, margin = 35, grid = MODEL_INPUT.grid) {
  const time = new Float64Array(12);
  for (const v of cents) {
    if (Number.isNaN(v)) continue;
    const k = Math.round(v / 100);
    if (Math.abs(v - 100 * k) <= margin) time[((k % 12) + 12) % 12] += grid;
  }
  return time;
}

/* The share of the time in `time` (from swaraTime or contourTime) that is on the given positions. */
export function fitShare(time, positions) {
  const allowed = new Set([...positions].map(p => ((p % 12) + 12) % 12));
  let on = 0, all = 0;
  time.forEach((s, p) => { all += s; if (allowed.has(p)) on += s; });
  return all > 0 ? on / all : 0;
}

/* Which ragas the swaras fit: for each raga ({ id, positions }), the share of the time on its positions (inside) times
   the share of its positions sung at least `minShare` of the time (covered). Ragas with the same positions are one
   match. `notes` is held notes (heldNotes) or a 12-long array of seconds (contourTime). Returns { time, total, used,
   matches: [{ positions, ids, score, inside, covered, missing, extra }], tied }, best first; `tied` when the best two
   are within `tie` of each other, so the swaras alone cannot tell them apart. No matches under `minSeconds`.
   A swara sung only with gamaka (Mayamalavagowla's R1) can sit off its position, so read this as a guide. */
export function matchRagas(notes, ragas, opts) {
  const o = { minShare: 0.03, minSeconds: 2, top: 3, margin: 35, tie: 0.03, ...(opts || {}) };
  const time = notes.length === 12 && typeof notes[0] === 'number' ? Float64Array.from(notes) : swaraTime(notes, o.margin);
  const total = time.reduce((a, b) => a + b, 0);
  const used = [...time.keys()].filter(p => total > 0 && time[p] / total >= o.minShare);
  if (total < o.minSeconds) return { time, total, used, matches: [], tied: false };
  const groups = new Map();
  for (const r of ragas) {
    const P = [...new Set(r.positions.map(p => ((p % 12) + 12) % 12))].sort((a, b) => a - b), key = P.join(',');
    if (!groups.has(key)) {
      let inside = 0; for (const p of P) inside += time[p];
      inside /= total;
      const covered = P.filter(p => time[p] / total >= o.minShare).length / P.length;
      groups.set(key, { positions: P, ids: [], score: inside * covered, inside, covered,
        missing: P.filter(p => time[p] / total < o.minShare), extra: used.filter(p => !P.includes(p)) });
    }
    groups.get(key).ids.push(r.id);
  }
  const matches = [...groups.values()].sort((a, b) => b.score - a.score || b.positions.length - a.positions.length).slice(0, o.top);
  return { time, total, used, matches, tied: matches.length > 1 && matches[0].score - matches[1].score < o.tie };
}
