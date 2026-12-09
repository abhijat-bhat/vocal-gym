/* Playback with Web Audio: a sung voice for swaras (with the raga's gamaka, rendered by the server's
   engine: docs/research/expressive-voice.md), a synthesized mridangam (or recorded syllables) for sollus,
   tala clicks and an optional tanpura-style drone. While a piece plays, the matching cell in the notation
   and the beat in the ruler light up. Sound settings are shared by every page. */
import '/shared/solkattu-bank.js';   // globalThis.VG_SOLKATTU_BANK (scripts/solkattu-bank.js)
import '/shared/solkattu.js';        // globalThis.VGSolkattu, the recorded-syllable voice
import '/shared/mridangam.js';       // globalThis.VGMridangam, the synthesized mridangam
import '/shared/voice.js';           // globalThis.VGVoice, the singing voice
import { api } from './api.js';

export const SA = [['C', 261.63], ['C♯', 277.18], ['D', 293.66], ['D♯', 311.13], ['E', 329.63], ['F', 349.23], ['F♯', 369.99], ['G', 392.00], ['G♯', 415.30], ['A', 440.00], ['A♯', 466.16], ['B', 493.88]];

// solluVoice: 'mrd' mridangam, 'rec' recorded syllables, 'both' syllables over the mridangam
// voice: 'aa' sung on aa, 'swaram' sung swara names, 'tone' the simple tone; gamaka: 0-100 (0 straight notes)
const DEFAULTS = { sa: 0, bpm: 72, drone: true, loop: false, clicks: true, solluVoice: 'mrd', voice: 'aa', gamaka: 55 };
export const settings = Object.assign({}, DEFAULTS);
try { Object.assign(settings, JSON.parse(localStorage.getItem('vg-sound') || '{}')); } catch (e) { /* defaults */ }
if (!['mrd', 'rec', 'both'].includes(settings.solluVoice)) settings.solluVoice = 'mrd';
if (!['aa', 'swaram', 'tone'].includes(settings.voice)) settings.voice = 'aa';
if (!(settings.gamaka >= 0 && settings.gamaka <= 100)) settings.gamaka = 55;
delete settings.sollu;   // the earlier on/off recorded-syllable switch
const listeners = new Set();
export function setSetting(k, v) {
  settings[k] = v;
  try { localStorage.setItem('vg-sound', JSON.stringify(settings)); } catch (e) { /* not persisted */ }
  listeners.forEach(fn => fn(k, v));
}
export function onSettings(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export const saHz = () => SA[settings.sa][1];

let AC = null;
function ctx() {
  if (!AC) { const C = window.AudioContext || window.webkitAudioContext; if (!C) return null; AC = new C(); }
  if (AC.state === 'suspended') AC.resume();
  return AC;
}

/* one beat, when a singer touches it: heard whatever the click setting, because they asked for it */
export function tick(strong) {
  const ac = ctx(); if (!ac) return;
  const t = ac.currentTime + .005, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.value = strong ? 880 : 620;
  g.gain.setValueAtTime(strong ? .34 : .2, t); g.gain.exponentialRampToValueAtTime(.0001, t + .13);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + .15);
}

/* v0.11: for Voice Check. The context; a drone that holds until stopped, whatever the drone setting (the probe is sung to it);
   a note to find the pitch by; and clicks for the sarali. */
export function audioNow() { return { ctx: ctx() }; }
export function droneFor(seconds) {
  const ac = ctx(); if (!ac) return () => {};
  const master = ac.createGain(); master.gain.value = 0.75; master.connect(ac.destination);
  const was = settings.drone; settings.drone = true; drone(ac, master, ac.currentTime + 0.05, seconds); settings.drone = was;
  return () => { try { master.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => { try { master.disconnect(); } catch (e) { /* gone */ } }, 400); } catch (e) { /* gone */ } };
}
export function cueNote(semitones, seconds) {
  const ac = ctx(); if (!ac) return;
  const t = ac.currentTime + 0.02, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'triangle'; o.frequency.value = saHz() * Math.pow(2, semitones / 12);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16, t + 0.08); g.gain.setValueAtTime(0.16, t + Math.max(0.1, seconds - 0.2)); g.gain.linearRampToValueAtTime(0.0001, t + seconds);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + seconds + 0.05);
}
export function clickSoon(after, strong) {
  const ac = ctx(); if (!ac) return;
  const t = ac.currentTime + after, o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.value = strong ? 1650 : 1100;
  g.gain.setValueAtTime(strong ? 0.16 : 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + 0.07);
}

/* ---- voices ---- */
export function tone(ac, out, f, t, d) {
  const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
  o.type = 'triangle'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 2400;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32, t + 0.02); g.gain.setTargetAtTime(0.18, t + 0.06, 0.08); g.gain.setTargetAtTime(0.0001, t + Math.max(0.05, d - 0.06), 0.03);
  o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + d + 0.2);
}
export function click(ac, out, t, strong) {
  if (!settings.clicks) return;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.value = strong ? 1650 : 1100;
  g.gain.setValueAtTime(strong ? 0.2 : 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.07);
}
function drone(ac, out, t, d) {
  if (!settings.drone) return;
  const sa = saHz();
  [[sa / 2, 0.05], [sa, 0.04], [sa * 1.5, 0.03]].forEach(([f, v]) => {
    const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.6); g.gain.setValueAtTime(v, t + d); g.gain.linearRampToValueAtTime(0.0001, t + d + 0.5);
    o.connect(lp).connect(g).connect(out); o.start(t); o.stop(t + d + 0.6);
  });
}
export function perc(ac, out, t, syl) {
  const low = /^(dhi|tha|thom|jham|nam|tho|dhit|THA|DHI|THOM)$/i.test(syl);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(low ? 190 : 620, t); o.frequency.exponentialRampToValueAtTime(low ? 110 : 420, t + 0.08);
  g.gain.setValueAtTime(low ? 0.5 : 0.28, t); g.gain.exponentialRampToValueAtTime(0.0001, t + (low ? 0.22 : 0.09));
  o.connect(g).connect(out); o.start(t); o.stop(t + 0.25);
  const len = Math.floor(ac.sampleRate * 0.03), buf = ac.createBuffer(1, len, ac.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const n = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain();
  n.buffer = buf; bp.type = 'bandpass'; bp.frequency.value = low ? 900 : 3200; ng.gain.value = low ? 0.12 : 0.18;
  n.connect(bp).connect(ng).connect(out); n.start(t);
}

/* v0.12: chords under the melody, for an accompanist (the Repertoire). parts: [{ t, d, p: [semitones from Sa], again }],
   again when the chord goes on from the one before. Both instruments are synthesized here, with no samples:
     piano    a grand: each pitch rendered once (OfflineAudioContext) from slightly stretched partials, each on two strings
              a cent apart, that die away faster the higher they are, with a felt hammer's thump; struck at each part
              (softer when the chord goes on) and damped when it ends
     strings  a section: two sawtooths a note, 12 cents apart, through a soft lowpass, swelling in over 0.35 s with a
              slow vibrato, held across parts while the chord goes on, crossfading into the next */
const PIANO = new Map();
const pianoKey = (ac, f) => ac.sampleRate + ':' + f.toFixed(2);
function renderPiano(sr, f) {
  const O = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  if (!O) return Promise.resolve(null);
  const L = Math.min(7, Math.max(2.5, 4.5 * Math.sqrt(220 / f))), oc = new O(1, Math.ceil(L * sr), sr);
  const B = 0.00025 * Math.max(1, f / 220), ring = 2.4 * Math.sqrt(261.63 / f);
  for (let n = 1; n <= 16; n++) {
    const fn = n * f * Math.sqrt(1 + B * n * n);
    if (fn > Math.min(7000, sr / 2.3)) break;
    const amp = Math.pow(n, -1.1) * Math.exp(-fn / 3500), tau = Math.max(0.08, ring / (1 + 0.18 * n * n));
    [-0.9, 0.9].forEach(c => {
      const o = oc.createOscillator(), g = oc.createGain();
      o.frequency.value = fn * Math.pow(2, c / 1200);
      g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(amp, 0.004);
      // the prompt sound, then the slower aftersound
      g.gain.setTargetAtTime(amp * 0.3, 0.004, tau); g.gain.setTargetAtTime(0, 0.004 + 2 * tau, tau * 3);
      o.connect(g).connect(oc.destination); o.start(0); o.stop(L);
    });
  }
  const len = Math.floor(sr * 0.03), buf = oc.createBuffer(1, len, sr), ch = buf.getChannelData(0);
  let seed = Math.round(f * 100) % 2147483647 || 1;
  for (let i = 0; i < len; i++) { seed = (seed * 16807) % 2147483647; ch[i] = (seed / 2147483647 * 2 - 1) * Math.exp(-i / (len / 5)); }
  const nz = oc.createBufferSource(), lp = oc.createBiquadFilter(), ng = oc.createGain();
  nz.buffer = buf; lp.type = 'lowpass'; lp.frequency.value = Math.min(4000, f * 3); ng.gain.value = 0.25;
  nz.connect(lp).connect(ng).connect(oc.destination); nz.start(0);
  return oc.startRendering().then(b => {
    const d = b.getChannelData(0); let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    if (peak > 0) for (let i = 0; i < d.length; i++) d[i] *= 0.5 / peak;
    return b;
  });
}
export function warmChords(ac, voice, freqs) {
  if (voice !== 'piano') return Promise.resolve();
  return Promise.all(freqs.map(f => {
    const k = pianoKey(ac, f);
    if (!PIANO.has(k)) PIANO.set(k, renderPiano(ac.sampleRate, f).then(b => { PIANO.set(k, b); return b; }, () => { PIANO.delete(k); return null; }));
    return PIANO.get(k);
  })).then(() => {});
}
export function chordsPlay(ac, out, voice, parts) {
  const sa = saHz(), hz = p => sa * Math.pow(2, p / 12);
  if (voice === 'piano') {
    parts.forEach(x => x.p.forEach((p, k) => {
      const b = PIANO.get(pianoKey(ac, hz(p)));
      if (!(b instanceof AudioBuffer)) return;
      const s = ac.createBufferSource(), g = ac.createGain(), t = x.t + k * 0.012;   // a hand, not a block
      s.buffer = b; g.gain.value = (k === 0 ? 0.3 : 0.22) * (x.again ? 0.7 : 1);
      g.gain.setTargetAtTime(0, x.t + x.d, 0.07);   // the damper
      s.connect(g).connect(out); s.start(t); s.stop(Math.min(t + b.duration, x.t + x.d + 0.6));
    }));
    return;
  }
  // strings: a chord that goes on is one held chord
  const held = [];
  parts.forEach(x => { const h = held[held.length - 1]; if (h && x.again && h.p.join() === x.p.join() && Math.abs(h.t + h.d - x.t) < 1e-3) h.d += x.d; else held.push({ t: x.t, d: x.d, p: x.p }); });
  held.forEach(x => {
    const g = ac.createGain(), lp = ac.createBiquadFilter(), lfo = ac.createOscillator(), depth = ac.createGain();
    const v = 0.05 / Math.sqrt(x.p.length), swell = Math.min(0.35, x.d / 3), end = x.t + x.d;
    lp.type = 'lowpass'; lp.frequency.value = 1700; lp.Q.value = 0.4;
    lfo.frequency.value = 5.1; depth.gain.setValueAtTime(0, x.t); depth.gain.linearRampToValueAtTime(7, x.t + 0.6); lfo.connect(depth);
    g.gain.setValueAtTime(0.0001, x.t); g.gain.linearRampToValueAtTime(1, x.t + swell); g.gain.setTargetAtTime(0, end, 0.22);
    lp.connect(g).connect(out);
    x.p.forEach((p, k) => [-6, 6].forEach(c => {
      const o = ac.createOscillator(), og = ac.createGain();
      o.type = 'sawtooth'; o.frequency.value = hz(p); o.detune.value = c; depth.connect(o.detune);
      og.gain.value = v * (k === 0 ? 1.2 : 1);
      o.connect(og).connect(lp); o.start(x.t); o.stop(end + 1.2);
    }));
    lfo.start(x.t); lfo.stop(end + 1.2);
  });
}

/* sollus, voiced by settings.solluVoice: the synthesized mridangam (sollus realized as strokes group by
   group, docs/research/mridangam-synthesis.md), the recorded syllables (falling back to the mridangam for
   any not recorded, docs/solkattu-recording.md), or both. hits: [{ t, s }] in time order; a syllable is
   cut where the next one starts and a karvai lets it ring on. */
export const solluInfo = () => (globalThis.VGSolkattu && globalThis.VGSolkattu.info()) || null;
export const solluGaps = times => times.map((t, i) => i + 1 < times.length ? times[i + 1] - t : 0.4);
export function solluPlay(ac, out, hits) {
  const M = globalThis.VGMridangam, V = globalThis.VGSolkattu, mode = settings.solluVoice, gaps = solluGaps(hits.map(h => h.t));
  const strokes = M ? M.realize(hits.map(h => h.s)) : [];
  const drum = M ? M.voice(ac, out, saHz(), mode === 'both' ? 0.5 : 1) : null;
  const say = mode !== 'mrd' && V && V.available() ? V.voice(ac, out, 0.9) : null;
  hits.forEach((h, i) => {
    const spoke = !!(say && say(h.t, h.s, gaps[i]));
    if (spoke && mode === 'rec') return;
    if (!(drum && drum(h.t, strokes[i], gaps[i])) && !spoke) perc(ac, out, h.t, h.s);
  });
}
// render the drum's strokes for the current Sa in the background, and again when Sa changes
const warmDrum = () => { if (globalThis.VGMridangam) globalThis.VGMridangam.prepare(saHz()); };
setTimeout(warmDrum, 400);
onSettings(k => { if (k === 'sa') warmDrum(); });

/* ---- the player ----
   job = { schedule(ac, out, t0) → { end, slot }, root, per, total }
   schedule places every sound; slot is the length of one notation cell in seconds, counted
   from t0 (cell 0 sounds at t0). root holds the notation, whose cells carry data-i and whose
   ruler beats carry data-b. */
let cur = null;
/* v0.10: where the music is, for whatever keeps the tala on the page (the kolam). Each frame fn gets { beats, total }: beats
   from the sam before the first note, and the beats of a cycle. fn(null) when it stops. */
const clockFns = new Set();
export function onClock(fn) { clockFns.add(fn); return () => clockFns.delete(fn); }
export function stop() {
  if (!cur) return;
  const c = cur; cur = null;
  clockFns.forEach(fn => fn(null));
  try { c.master.gain.setTargetAtTime(0, AC.currentTime, 0.04); setTimeout(() => { try { c.master.disconnect(); } catch (e) { /* gone */ } }, 400); } catch (e) { /* gone */ }
  cancelAnimationFrame(c.raf); clearTimeout(c.timer);
  if (c.root) c.root.querySelectorAll('.now,.on').forEach(el => el.classList.remove('now', 'on'));
  if (c.btn) { c.btn.removeAttribute('data-playing'); setBtn(c.btn, false); }
}
export const isPlaying = btn => !!(cur && cur.btn === btn);
function setBtn(btn, playing) {
  btn.innerHTML = playing
    ? '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><rect x="2" y="2" width="10" height="10" rx="1.5" fill="currentColor"/></svg>Stop'
    : '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.8v10.4L12 7z" fill="currentColor"/></svg>' + (btn.dataset.label || 'Play');
}
export function initPlayButton(btn, label) { btn.dataset.label = label || 'Play'; setBtn(btn, false); }

let pending = null;
export function toggle(btn, job) {
  if (isPlaying(btn)) { stop(); return; }
  stop();
  const ac = ctx();
  if (!ac) { btn.textContent = 'No audio in this browser'; return; }
  if (!job.prepare) { start(btn, job, ac); return; }
  // a sung job first fetches its contour; a second click (or another play) while it loads cancels it
  if (pending && pending.btn === btn) { pending = null; setBtn(btn, false); return; }
  const me = pending = { btn };
  btn.setAttribute('aria-busy', 'true');
  job.prepare(ac).catch(() => null).then(() => {
    btn.removeAttribute('aria-busy');
    if (pending !== me) return;
    pending = null;
    start(btn, job, ac);
  });
}
function start(btn, job, ac) {
  const master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
  const t0 = ac.currentTime + 0.15;
  const { end, slot } = job.schedule(ac, master, t0);
  drone(ac, master, t0, end - t0);
  cur = { btn, master, root: job.root, raf: 0, timer: 0 };
  btn.setAttribute('data-playing', ''); setBtn(btn, true);
  const me = cur;
  let lastIdx = -1, lastRow = null;
  const cells = job.root ? Array.from(job.root.querySelectorAll('[data-i]')) : [];
  const byIdx = new Map(cells.map(el => [+el.dataset.i, el]));
  const beats = job.root ? Array.from(job.root.querySelectorAll('[data-b]')) : [];
  const frame = () => {
    if (cur !== me) return;
    const at = Math.floor((ac.currentTime - t0) / slot), idx = job.cellOf ? job.cellOf(at) : at;
    if (job.clock && job.clock.total) { const ck = job.clock, position = (ac.currentTime - t0) / slot + (ck.off || 0); clockFns.forEach(fn => fn({ beats: position / ck.per, total: ck.total })); }
    if (idx !== lastIdx) {
      const prev = byIdx.get(lastIdx); if (prev) prev.classList.remove('now');
      const el = byIdx.get(idx);
      if (el) {
        el.classList.add('now');
        const row = el.closest('.nrow');
        if (row !== lastRow) { lastRow = row; if (job.follow && row) row.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); const wrap = el.closest('.notation-wrap'); if (wrap) { const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect(); if (r.right > w.right || r.left < w.left) wrap.scrollLeft += r.left - w.left - 60; } }
      }
      if (job.per && job.total && at >= 0) {
        const b = Math.floor(at / job.per) % job.total;
        beats.forEach(x => x.classList.toggle('on', +x.dataset.b === b));
      }
      lastIdx = idx;
    }
    me.raf = requestAnimationFrame(frame);
  };
  me.raf = requestAnimationFrame(frame);
  me.timer = setTimeout(() => {
    if (cur !== me) return;
    if (settings.loop || job.loop) { stop(); start(btn, job, ac); }
    else stop();
  }, (end - ac.currentTime) * 1000 + 250);
}

/* ---- common jobs ---- */
/* notes: [{ p: semitones from Sa or null for a rest, slots }]; per: cells per beat; total: beats per cycle; angaStarts: Set of beat positions.
   opts.raga (an id) lets the voice sing the line with the raga's gamaka (settings.gamaka, or opts.gamaka to fix
   it for this job; 0 sings straight notes); opts.units (kalpana's units, [{ kind, notes }]) shape its phrasing. Without a raga, or with the
   simple tone, or if the server cannot render, the swaras play as plain tones.
   v0.9 (the repertoire): opts.scale ({ name, aro, avaro } as printed) sings a raga the engine does not list;
   opts.tempo() scales the tempo (practice speed); opts.offset is how many cells the first note comes after a sam
   (so the clicks fall on the beats); opts.cellOf(cell) maps a grid cell to the notation's data-i to light;
   opts.loop repeats this job whatever the Loop setting; opts.follow scrolls each new row of the notation into view.
   v0.12: opts.chords() → null or { voice: 'piano' | 'strings', parts: [{ from, to, p, again }] }, times in beats from the
   first note: chords played under the melody (chordsPlay). */
export function pitchedJob(root, notes, per, total, angaStarts, opts) {
  const o = opts || {};
  let sung = null, renderedAt = null;
  const sing = () => settings.voice !== 'tone' && (o.raga || o.scale) && globalThis.VGVoice;
  const gamaka = () => (o.gamaka != null ? o.gamaka : settings.gamaka);
  const bpm = () => settings.bpm * (o.tempo ? o.tempo() : 1);
  const key = () => [bpm(), gamaka(), settings.voice, settings.sa].join('|');
  const off = o.offset || 0;
  const job = {
    root, per, total: o.offset != null ? null : total, cellOf: o.cellOf, loop: !!o.loop, follow: !!o.follow, clock: { per, total, off },
    schedule(ac, out, t0) {
      const beat = 60 / bpm(), slot = beat / per;
      let t = t0, cells = 0;
      if (sung && sing() && renderedAt === key()) {
        globalThis.VGVoice.play(ac, out, t0, sung, { sa: saHz(), timbre: settings.voice, seed: o.seed || 1 });
        notes.forEach(n => { cells += n.slots; });
        t = t0 + cells * slot;
      } else notes.forEach(n => { if (n.p !== null) tone(ac, out, saHz() * Math.pow(2, n.p / 12), t, n.slots * slot * 0.95); t += n.slots * slot; cells += n.slots; });
      // the beats, counted from the sam before the first note
      for (let k = Math.ceil(off / per); k * per - off < cells; k++) { const inCyc = k % total; click(ac, out, t0 + (k * per - off) * slot, inCyc === 0 || angaStarts.has(inCyc)); }
      const ch = o.chords && o.chords();
      if (ch && ch.parts.length) chordsPlay(ac, out, ch.voice, ch.parts.map(x => ({ t: t0 + x.from * beat, d: (x.to - x.from) * beat, p: x.p, again: x.again })));
      return { end: t + (sung && sing() ? 0.2 : 0), slot };
    }
  };
  // the contour comes from the server's engine and is sung here, before the first beat is placed; both are
  // redone only when tempo, gamaka, voice or Sa change
  job.prepare = ac => {
    const ch = o.chords && o.chords();
    const warm = ch ? warmChords(ac, ch.voice, Array.from(new Set(ch.parts.flatMap(x => x.p))).map(p => saHz() * Math.pow(2, p / 12))) : Promise.resolve();
    if (!sing() || (sung && renderedAt === key())) return warm;
    const k = key(), V = globalThis.VGVoice;
    return warm.then(() => api.render({ raga: o.raga, scale: o.raga ? undefined : o.scale, notes: notes.map(n => ({ p: n.p, dur: n.slots })), bpm: bpm(), per, intensity: gamaka() / 100,
      seed: o.seed || 1, cycleBeats: total, angaStarts: Array.from(angaStarts), units: o.units })
      .then(c => { sung = V.render(V.lineOf(c), { sr: ac.sampleRate, sa: saHz(), timbre: settings.voice, seed: o.seed || 1 }); renderedAt = k; }));
  };
  return job;
}
/* sylls: one entry per cell from the start of the grid ('' for empty lead cells, ',' for karvai) */
export function rhythmJob(root, sylls, per, total, angaStarts) {
  return {
    root, per, total, clock: { per, total, off: 0 },
    schedule(ac, out, t0) {
      const beat = 60 / settings.bpm, slot = beat / per;
      const hits = []; sylls.forEach((s, i) => { if (s && s !== ',') hits.push({ t: t0 + i * slot, s }); });
      solluPlay(ac, out, hits);
      const beats = Math.ceil(sylls.length / per);
      for (let k = 0; k < beats; k++) click(ac, out, t0 + k * beat, angaStarts.has(k % total));
      return { end: t0 + sylls.length * slot + 0.2, slot };
    }
  };
}
