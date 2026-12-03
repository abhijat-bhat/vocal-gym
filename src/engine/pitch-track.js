/* Pitch following and held-note reading, for the raga conformance coach (docs/research/raga-conformance-coach.md).

   trackPitch / PitchFollower: YIN (de Cheveigné and Kawahara 2002) on audio decimated to about 24 kHz, in 50 ms windows every
   10 ms, with parabolic interpolation. Benchmarked against neural trackers on Carnatic singing in
   research/conformance/pitch_bench.py; the same algorithm runs there in numpy.
   toCents, heldNotes, readHeld: the contour in cents above the singer's Sa, its constant-pitch notes (within 30 cents of their
   running mean for at least 80 ms), and the held-note rule measured on the CompMusic recordings: a note held 0.15 s or more
   within 35 cents of a position the raga does not use is flagged; one between two positions is only marked as between.

   Browser-safe and dependency-free; the same input gives the same output. */

export const PITCH_DEFAULTS = Object.freeze({ hop: 0.01, win: 0.05, fmin: 65, fmax: 1100, threshold: 0.12, targetRate: 24000 });
export const HELD_DEFAULTS = Object.freeze({ tol: 30, minDur: 0.08, minHold: 0.15, margin: 35, smooth: 5 });
export const POSITION_NAMES = Object.freeze(['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3']);

function factorFor(rate, target) { return Math.max(1, Math.round(rate / target)); }

/* Average k samples into one: a crude low-pass and decimation, enough for the fundamental of a voice. */
function decimate(x, k) {
  if (k === 1) return Float32Array.from(x);
  const n = Math.floor(x.length / k), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; y[i] = s / k; }
  return y;
}

/* One YIN frame at `start`: { hz, clarity, voiced }. hz is the best period's frequency even when unvoiced. */
function yinFrame(x, start, win, minLag, maxLag, threshold, sr, d, cm) {
  d[0] = 0; cm[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < win; i++) { const a = x[start + i] - x[start + i + tau]; s += a * a; }
    d[tau] = s; run += s;
    cm[tau] = run > 0 ? s * tau / run : 1;
  }
  let t = -1;
  for (let tau = minLag; tau < maxLag; tau++) {
    if (cm[tau] < threshold) { while (tau + 1 < maxLag && cm[tau + 1] < cm[tau]) tau++; t = tau; break; }
  }
  const voiced = t >= 0;
  if (!voiced) { t = minLag; for (let tau = minLag; tau < maxLag; tau++) if (cm[tau] < cm[t]) t = tau; }
  let tt = t;
  if (t >= 1 && t < maxLag) {
    const a = cm[t - 1], b = cm[t], c = cm[t + 1], den = a - 2 * b + c;
    if (Math.abs(den) > 1e-12) tt = t + 0.5 * (a - c) / den;
  }
  return { hz: sr / tt, clarity: Math.max(0, 1 - cm[t]), voiced };
}

function setup(sampleRate, opts) {
  const o = { ...PITCH_DEFAULTS, ...(opts || {}) };
  const k = factorFor(sampleRate, o.targetRate), sr = sampleRate / k;
  const win = Math.round(o.win * sr), hop = Math.round(o.hop * sr);
  const maxLag = Math.floor(sr / o.fmin), minLag = Math.max(2, Math.floor(sr / o.fmax));
  return { o, k, sr, win, hop, maxLag, minLag, d: new Float64Array(maxLag + 2), cm: new Float64Array(maxLag + 2) };
}

/* A whole recording: { hop (s), times, hz (0 where unvoiced), clarity }. Frame i is centred at times[i]. */
export function trackPitch(samples, sampleRate, opts) {
  const s = setup(sampleRate, opts), x = decimate(samples, s.k);
  const n = Math.max(0, 1 + Math.floor((x.length - s.win - s.maxLag) / s.hop));
  const times = new Float64Array(n), hz = new Float64Array(n), clarity = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const f = yinFrame(x, i * s.hop, s.win, s.minLag, s.maxLag, s.o.threshold, s.sr, s.d, s.cm);
    times[i] = (i * s.hop + s.win / 2) / s.sr;
    hz[i] = f.voiced ? f.hz : 0;
    clarity[i] = f.clarity;
  }
  return { hop: s.hop / s.sr, times, hz, clarity };
}

/* Live: push microphone chunks as they arrive; each push returns the frames completed, with times from the first sample. */
export class PitchFollower {
  constructor(sampleRate, opts) {
    this.s = setup(sampleRate, opts);
    this.buf = new Float32Array(0); this.carry = new Float32Array(0);
    this.frame = 0; this.dropped = 0;
  }
  push(chunk) {
    const s = this.s;
    const raw = new Float32Array(this.carry.length + chunk.length);
    raw.set(this.carry); raw.set(chunk, this.carry.length);
    const usable = raw.length - (raw.length % s.k);
    this.carry = raw.slice(usable);
    const dec = decimate(raw.subarray(0, usable), s.k);
    const buf = new Float32Array(this.buf.length + dec.length);
    buf.set(this.buf); buf.set(dec, this.buf.length);
    const out = [];
    let start = 0;
    while (start + s.win + s.maxLag <= buf.length) {
      const f = yinFrame(buf, start, s.win, s.minLag, s.maxLag, s.o.threshold, s.sr, s.d, s.cm);
      out.push({ t: ((this.dropped + start) + s.win / 2) / s.sr, hz: f.voiced ? f.hz : 0, clarity: f.clarity });
      start += s.hop;
    }
    this.buf = buf.slice(start);
    this.dropped += start;
    return out;
  }
}

/* Cents above Sa; NaN where unvoiced. */
export function toCents(hz, sa) {
  const c = new Float64Array(hz.length);
  for (let i = 0; i < hz.length; i++) c[i] = hz[i] > 0 ? 1200 * Math.log2(hz[i] / sa) : NaN;
  return c;
}

/* A k-frame median inside voiced runs; gaps stay gaps. */
export function medianSmooth(c, k = HELD_DEFAULTS.smooth) {
  if (k <= 1) return Float64Array.from(c);
  const h = Math.floor(k / 2), out = new Float64Array(c.length), w = [];
  for (let i = 0; i < c.length; i++) {
    if (Number.isNaN(c[i])) { out[i] = NaN; continue; }
    w.length = 0;
    for (let j = i - h; j <= i + h; j++) if (j >= 0 && j < c.length && !Number.isNaN(c[j])) w.push(c[j]);
    w.sort((a, b) => a - b);
    out[i] = w.length % 2 ? w[(w.length - 1) / 2] : (w[w.length / 2 - 1] + w[w.length / 2]) / 2;
  }
  return out;
}

/* Constant-pitch notes: runs within `tol` cents of their running mean for at least `minDur` seconds. */
export function heldNotes(times, cents, opts) {
  const o = { ...HELD_DEFAULTS, ...(opts || {}) }, notes = [], n = cents.length;
  let i = 0;
  while (i < n) {
    if (Number.isNaN(cents[i])) { i++; continue; }
    const s = i;
    let total = cents[i], j = i + 1;
    while (j < n && !Number.isNaN(cents[j]) && Math.abs(cents[j] - total / (j - s)) <= o.tol) { total += cents[j]; j++; }
    if (times[j - 1] - times[s] >= o.minDur) notes.push({ start: times[s], end: times[j - 1], cents: total / (j - s) });
    i = j > s + 1 ? j : s + 1;
  }
  return notes;
}

/* Octave (0 = madhya), position 0–11 and distance in cents from the 12-tone position. */
export function positionOf(cents) {
  const k = Math.round(cents / 100), pc = ((k % 12) + 12) % 12;
  return { octave: Math.floor(k / 12), pc, dev: cents - 100 * k, name: POSITION_NAMES[pc] };
}

/* The held-note rule. `positions`: the raga's positions 0–11 (e.g. from its arohana and avarohana).
   Each held note gets: inRaga, and flag 'foreign' (held long enough, close to a position the raga does not use) or
   'between' (held long enough, more than `margin` cents from every position) or null. */
export function readHeld(notes, positions, opts) {
  const o = { ...HELD_DEFAULTS, ...(opts || {}) }, allowed = new Set([...positions].map(p => ((p % 12) + 12) % 12));
  return notes.map(nt => {
    const p = positionOf(nt.cents), long = nt.end - nt.start >= o.minHold, inRaga = allowed.has(p.pc);
    const flag = !long || inRaga ? null : Math.abs(p.dev) <= o.margin ? 'foreign' : 'between';
    return { ...nt, ...p, inRaga, flag };
  });
}

/* The positions a raga uses, from an engine raga ({ aro, avaro } in semitones). */
export function ragaPositions(raga) {
  return [...new Set([...(raga.aro || []), ...(raga.avaro || [])].map(p => ((p % 12) + 12) % 12))].sort((a, b) => a - b);
}
