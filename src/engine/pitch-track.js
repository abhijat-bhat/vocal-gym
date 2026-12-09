/* Pitch following and held-note reading, for the raga conformance coach (docs/research/raga-conformance-coach.md).

   trackPitch / PitchFollower: YIN (de Cheveigné and Kawahara 2002) on audio decimated to about 24 kHz, in 30 ms windows every
   10 ms, with parabolic interpolation. Benchmarked against neural trackers on Carnatic singing in
   research/conformance/pitch_bench.py; the same algorithm runs there in numpy.
   The bridge: a frame YIN's strict threshold (0.12) leaves unvoiced is read at a lenient one (0.30) and kept when it
   continues the line: within 60 cents of the frame before, or within 200 cents of the median of the strictly voiced frames of
   the last 0.15 s (three or more). It looks only backwards, so the live follower and the whole-take tracker stay equal. In fast
   movement the strict threshold dropped about half the frames a singer was voicing, and the line broke into pieces;
   section 10.14 of the research document measures both. { win: 0.05, lenient: 0 } (PITCH_STRICT) gives the tracker before it.
   toCents, heldNotes, readHeld: the contour in cents above the singer's Sa, its constant-pitch notes (within 30 cents of their
   running mean for at least 80 ms), and the held-note rule measured on the CompMusic recordings: a note held 0.15 s or more
   within 35 cents of a position the raga does not use is flagged; one between two positions is only marked as between.

   Browser-safe and dependency-free; the same input gives the same output. */

export const PITCH_DEFAULTS = Object.freeze({ hop: 0.01, win: 0.03, fmin: 65, fmax: 1100, threshold: 0.12, lenient: 0.30, bridgeTol: 60, bridgeJump: 200, bridgeReach: 0.15, targetRate: 24000 });
/* The tracker before the bridge (50 ms windows, the strict threshold alone), for comparison and for results measured with it. */
export const PITCH_STRICT = Object.freeze({ win: 0.05, lenient: 0 });
export const HELD_DEFAULTS = Object.freeze({ tol: 30, minDur: 0.08, minHold: 0.15, margin: 35, sustainMargin: 50, smooth: 5 });
export const POSITION_NAMES = Object.freeze(['S', 'R1', 'R2', 'G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2', 'N2', 'N3']);

function factorFor(rate, target) { return Math.max(1, Math.round(rate / target)); }

/* Average k samples into one: a crude low-pass and decimation, enough for the fundamental of a voice. */
function decimate(x, k) {
  if (k === 1) return Float32Array.from(x);
  const n = Math.floor(x.length / k), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; y[i] = s / k; }
  return y;
}

/* The frequency of lag t, refined by a parabola through its neighbours. */
function refine(cm, t, maxLag, sr) {
  let tt = t;
  if (t >= 1 && t < maxLag) {
    const a = cm[t - 1], b = cm[t], c = cm[t + 1], den = a - 2 * b + c;
    if (Math.abs(den) > 1e-12) tt = t + 0.5 * (a - c) / den;
  }
  return sr / tt;
}

/* One YIN frame at `start`: { hz, clarity, voiced, loose }. hz is the best period's frequency even when unvoiced; loose is
   the frequency at the lenient threshold (the strict one's when voiced; 0 when no dip reaches it, or lenient is off). */
function yinFrame(x, start, win, minLag, maxLag, threshold, lenient, sr, d, cm) {
  d[0] = 0; cm[0] = 1;
  let run = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    let s = 0;
    for (let i = 0; i < win; i++) { const a = x[start + i] - x[start + i + tau]; s += a * a; }
    d[tau] = s; run += s;
    cm[tau] = run > 0 ? s * tau / run : 1;
  }
  const first = th => {
    for (let tau = minLag; tau < maxLag; tau++) if (cm[tau] < th) { while (tau + 1 < maxLag && cm[tau + 1] < cm[tau]) tau++; return tau; }
    return -1;
  };
  let t = first(threshold), loose = 0;
  const voiced = t >= 0;
  if (voiced) loose = refine(cm, t, maxLag, sr);
  else {
    if (lenient > threshold) { const u = first(lenient); if (u >= 0) loose = refine(cm, u, maxLag, sr); }
    t = minLag; for (let tau = minLag; tau < maxLag; tau++) if (cm[tau] < cm[t]) t = tau;
  }
  return { hz: voiced ? loose : refine(cm, t, maxLag, sr), clarity: Math.max(0, 1 - cm[t]), voiced, loose };
}

/* The bridge: the frame's pitch, or 0. Strictly voiced frames pass; a lenient reading is kept only when it continues the
   line (see the header). State: the strict readings of the last bridgeReach seconds, and the last frame given. */
class Bridge {
  constructor(o, hopSeconds) {
    this.on = o.lenient > o.threshold;
    this.tol = o.bridgeTol; this.jump = o.bridgeJump;
    this.size = Math.max(1, Math.round(o.bridgeReach / hopSeconds));
    this.past = []; this.prev = 0;
  }
  step(f) {
    let out = f.voiced ? f.hz : 0;
    if (!out && this.on && f.loose > 0) {
      const v = this.past.filter(h => h > 0);
      if (v.length >= 3) {
        v.sort((a, b) => a - b);
        const med = v[v.length >> 1], ref = this.prev > 0 ? this.prev : med;
        if (Math.abs(1200 * Math.log2(f.loose / ref)) <= this.tol || Math.abs(1200 * Math.log2(f.loose / med)) <= this.jump) out = f.loose;
      }
    }
    this.past.push(f.voiced ? f.hz : 0);
    if (this.past.length > this.size) this.past.shift();
    this.prev = out;
    return out;
  }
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
  const br = new Bridge(s.o, s.hop / s.sr);
  for (let i = 0; i < n; i++) {
    const f = yinFrame(x, i * s.hop, s.win, s.minLag, s.maxLag, s.o.threshold, s.o.lenient, s.sr, s.d, s.cm);
    times[i] = (i * s.hop + s.win / 2) / s.sr;
    hz[i] = br.step(f);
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
    this.bridge = new Bridge(this.s.o, this.s.hop / this.s.sr);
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
      const f = yinFrame(buf, start, s.win, s.minLag, s.maxLag, s.o.threshold, s.o.lenient, s.sr, s.d, s.cm);
      out.push({ t: ((this.dropped + start) + s.win / 2) / s.sr, hz: this.bridge.step(f), clarity: f.clarity });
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

/* Sustained notes, for a swara held with vibrato (v0.12). heldNotes needs the pitch within `tol` cents of its running mean,
   so a voice with a vibrato wider than about ±30 cents breaks into pieces too short to judge, and a sustained wrong swara
   was missed (a synthetic voice holding it 2 s at ±45 cents: none caught). Here the contour is first averaged over `avg`
   seconds, which cancels a 4.5-7 Hz vibrato to within a few cents and bridges short dropouts (where at least `minVoiced`
   of the window is voiced), and its constant-pitch runs of `minDur` seconds or more are kept when the voice itself stays
   within `spread` cents of their middle for 90% of the frames and swings evenly about it (mean and median within `skew`).
   A kampita between two swaras swings wider than `spread`, so its middle, which can fall on a third position, is not
   read as a note. With the default 0.2 s average and 0.4 s run, a sustain of about 0.6 s or more is found (shorter ones with vibrato added false flags on concert singing; section 10.13).
   Returns { start, end, cents, sustained: true }. Settings measured in section 10.13 of the research
   document. */
export const SUSTAIN_DEFAULTS = Object.freeze({ avg: 0.2, minVoiced: 0.7, tol: 25, minDur: 0.4, spread: 70, skew: 15 });
export function sustainedNotes(times, cents, opts) {
  const o = { ...SUSTAIN_DEFAULTS, ...(opts || {}) }, n = cents.length;
  if (n < 3) return [];
  const hop = (times[n - 1] - times[0]) / (n - 1) || 0.01, h = Math.max(1, Math.round(o.avg / hop / 2));
  const sum = new Float64Array(n + 1), cnt = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const v = !Number.isNaN(cents[i]); sum[i + 1] = sum[i] + (v ? cents[i] : 0); cnt[i + 1] = cnt[i] + (v ? 1 : 0); }
  const avg = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - h), b = Math.min(n, i + h + 1), k = cnt[b] - cnt[a];
    avg[i] = k > 0 && k >= o.minVoiced * (b - a) ? (sum[b] - sum[a]) / k : NaN;
  }
  const out = [], first = t => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] < t) lo = m + 1; else hi = m; } return lo; };
  for (const seg of heldNotes(times, avg, { tol: o.tol, minDur: o.minDur })) {
    const v = [];
    for (let i = first(seg.start); i < n && times[i] <= seg.end; i++) if (!Number.isNaN(cents[i])) v.push(cents[i]);
    if (v.length < 3) continue;
    const mean = v.reduce((x, y) => x + y, 0) / v.length;
    const dev = v.map(c => Math.abs(c - mean)).sort((x, y) => x - y), sorted = v.slice().sort((x, y) => x - y);
    const p90 = dev[Math.min(dev.length - 1, Math.floor(0.9 * dev.length))], median = sorted[sorted.length >> 1];
    if (p90 <= o.spread && Math.abs(median - mean) <= o.skew) out.push({ start: seg.start, end: seg.end, cents: mean, sustained: true });
  }
  return out;
}
/* Held notes and sustained notes together, for the held-note rule. A held note overlapping a sustained one on the same
   position, and read alike by the rule (each against its own margin, `margin` and `sustainMargin`), is the same note: it is absorbed,
   and the sustained note spans both. Any other held note is kept, so merging never takes a flag away. */
export function holdNotes(times, cents, opts) {
  const o = { ...HELD_DEFAULTS, ...(opts || {}) }, held = heldNotes(times, cents, o);
  const sus = sustainedNotes(times, cents, o.sustain).map(s => ({ ...s }));
  const rest = [];
  for (const nt of held) {
    const k = Math.round(nt.cents / 100), near = (c, m) => Math.abs(c - 100 * Math.round(c / 100)) <= m;
    const s = sus.find(x => nt.start < x.end && nt.end > x.start && Math.round(x.cents / 100) === k && near(x.cents, o.sustainMargin) === near(nt.cents, o.margin));
    if (s) { s.start = Math.min(s.start, nt.start); s.end = Math.max(s.end, nt.end); } else rest.push(nt);
  }
  return rest.concat(sus).sort((a, b) => a.start - b.start);
}
/* Octave (0 = madhya), position 0–11 and distance in cents from the 12-tone position. */
export function positionOf(cents) {
  const k = Math.round(cents / 100), pc = ((k % 12) + 12) % 12;
  return { octave: Math.floor(k / 12), pc, dev: cents - 100 * k, name: POSITION_NAMES[pc] };
}

/* The held-note rule. `positions`: the raga's positions 0–11 (e.g. from its arohana and avarohana).
   Each held note gets: inRaga, and flag 'foreign' (held long enough, close to a position the raga does not use) or
   'between' (held long enough, more than `margin` cents from every position) or null. A sustained note (holdNotes) is read
   against `sustainMargin` (50 cents) instead, which reads it by its nearest position: held about 0.6 s or more, a swara
   35-50 cents from a foreign position is heard as wrong, and on concert singing the wider margin added one false flag in about 35 minutes (section 10.13). */
export function readHeld(notes, positions, opts) {
  const o = { ...HELD_DEFAULTS, ...(opts || {}) }, allowed = new Set([...positions].map(p => ((p % 12) + 12) % 12));
  return notes.map(nt => {
    const p = positionOf(nt.cents), long = nt.end - nt.start >= o.minHold, inRaga = allowed.has(p.pc);
    const flag = !long || inRaga ? null : Math.abs(p.dev) <= (nt.sustained ? o.sustainMargin : o.margin) ? 'foreign' : 'between';
    return { ...nt, ...p, inRaga, flag };
  });
}

/* The positions a raga uses, from an engine raga ({ aro, avaro } in semitones). */
export function ragaPositions(raga) {
  return [...new Set([...(raga.aro || []), ...(raga.avaro || [])].map(p => ((p % 12) + 12) % 12))].sort((a, b) => a - b);
}
