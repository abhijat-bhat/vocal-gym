/* Vocal Gym engine · chords: a chord chart for a composition of the repertoire, for an accompanist (v0.12)
   Carnatic music is not harmonised: its accompaniment is the drone, the violin and the mridangam. This module
   writes a chart for a keyboard or guitar player who wants to play along, from the composition's own notation.

   The hard rule: a chord may hold only the raga's own swaras (its arohana and avarohana), so a chord never
   sounds a note the raga forbids. A raga without the notes of a chord simply has no such chord.
   The taste: the chords are chosen per tala section (each anga, or each cycle), by how much of the melody in
   the section they hold, weighted by how long each swara lasts and whether it falls on a beat. A change of chord
   costs a little, and the first and last chords lean to the ones that hold Sa. A dynamic-programming search
   (Viterbi) finds the best chain for the whole section at once, as melody-harmonisation research does with
   hidden-Markov models (Simon, Morris and Basu, MySong, CHI 2008; Temperley, The Cognition of Basic Musical
   Structures, 2001, for preference rules over chord tones, length and metre).

   Everything is worked out with Sa = C and transposed afterwards: the same composition in C♯ is every chord a
   semitone up. A chord is spelled by its root's swara, as a key signature would: Sa's letter, then R on the next
   letter, G on the third and so on, so Mayamalavagowla in D is D E♭ F♯ G A B♭ C♯ and Kharaharapriya in C has E♭
   and B♭. Sa itself is written C♯ or D♭, whichever needs fewer accidentals (and no double ones).

     chordsIn(raga)                         → the chords the raga holds, Sa = C: [{ root, kind, sym, tones, name }]
     harmonise(lines, { raga, tala, unitsPerBeat, per })
                                            → { chords: [{ from, to, root, kind, sym, tones, name, fit, change, at }],
                                                palette, per, offset }  (names in C; at is the token the chord starts on)
     chordSpelling(raga, sa)                → { sa, names }: Sa's name and each raga position's, with Sa sa semitones above C
     chordName(chord, sa, spell)            → the chord's name in that Sa (spell: a chordSpelling, or 'sharp' / 'flat')
     chordVoicing(chord)                    → the notes to sound, in semitones from Sa: the root in the bass, below
                                              the octave under Sa, and the chord close in that octave, under the voice
   Deterministic and browser-safe. */
import { playPlan } from './repertoire.js';

export const CHORD_KINDS = Object.freeze([
  { kind: 'maj', sym: '', iv: [0, 4, 7], cost: 0 },
  { kind: 'min', sym: 'm', iv: [0, 3, 7], cost: 0 },
  { kind: 'five', sym: '5', iv: [0, 7], cost: 0.06 },
  { kind: 'sus4', sym: 'sus4', iv: [0, 5, 7], cost: 0.1 },
  { kind: 'sus2', sym: 'sus2', iv: [0, 2, 7], cost: 0.1 },
  { kind: 'dim', sym: 'dim', iv: [0, 3, 6], cost: 0.12 },
  { kind: 'aug', sym: '+', iv: [0, 4, 8], cost: 0.12 }
]);
/* the choice's settings: a change of chord, Sa at the ends, the bass on a melody note, accents */
export const CHORD_DEFAULTS = Object.freeze({ change: 0.15, endsSa: 0.3, endsRoot: 0.2, rootHeard: 0.1, onStart: 0.5, onBeat: 0.25, last: 0.5 });

const NAMES = {
  sharp: ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
  flat: ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B']
};
const pc = p => ((Math.round(p) % 12) + 12) % 12;

/* the raga's positions in the octave, Sa always among them */
function positions(raga) {
  const s = new Set([0]);
  ((raga && raga.aro) || []).concat((raga && raga.avaro) || []).forEach(p => s.add(pc(p)));
  return s;
}

export function chordName(ch, sa, spell) {
  const named = spell && spell.names && spell.names[pc(ch.root)];
  return (named || NAMES[spell === 'flat' ? 'flat' : 'sharp'][pc(ch.root + (sa || 0))]) + ch.sym;
}

const LETTERS = 'CDEFGAB', LETTER_PC = [0, 2, 4, 5, 7, 9, 11], DEGREE = { S: 0, R: 1, G: 2, M: 3, P: 4, D: 5, N: 6 };
const ACC = { '-2': '𝄫', '-1': '♭', 0: '', 1: '♯', 2: '𝄪' };
const accOf = (target, letter) => ((pc(target) - LETTER_PC[letter] + 18) % 12) - 6;
/* each position of the raga on the letter of its swara, counted from Sa's letter */
export function chordSpelling(raga, sa) {
  sa = pc(sa || 0);
  const labels = (raga && raga.labels) || { 0: 'S' };
  let best = null;
  // Sa on its own letter (C), or a letter either side with one accidental (C♯ or D♭); on a tie, natural, then sharp
  [0, 1, 2, 3, 4, 5, 6].map(L => ({ L, a: accOf(sa, L) })).filter(x => Math.abs(x.a) <= 1).sort((x, y) => Math.abs(x.a) - Math.abs(y.a) || y.a - x.a).forEach(({ L, a }) => {
    const names = new Array(12).fill(null);
    let cost = Math.abs(a);
    positions(raga).forEach(p => {
      const l = labels[p] && DEGREE[labels[p][0]];
      if (l == null) return;
      const letter = (L + l) % 7, acc = accOf(sa + p, letter);
      if (Math.abs(acc) > 2) { cost += 100; return; }
      cost += Math.abs(acc) + (Math.abs(acc) === 2 ? 10 : 0);
      names[p] = LETTERS[letter] + ACC[acc];
    });
    if (!best || cost < best.cost) best = { sa: LETTERS[L] + ACC[a], names, cost };
  });
  return { sa: best.sa, names: best.names };
}

/* every chord whose tones are all in the raga; a set of tones is named once (Dsus4 and Gsus2 are one chord) */
export function chordsIn(raga) {
  const pos = positions(raga), seen = new Set(), out = [], spell = chordSpelling(raga, 0);
  CHORD_KINDS.forEach(k => {
    for (let r = 0; r < 12; r++) {
      const tones = k.iv.map(i => (r + i) % 12);
      if (!tones.every(t => pos.has(t))) continue;
      const key = tones.slice().sort((a, b) => a - b).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const ch = { root: r, kind: k.kind, sym: k.sym, tones, cost: k.cost };
      out.push(ch);
    }
  });
  out.forEach(ch => { ch.name = chordName(ch, 0, spell); });
  return out;
}

/* lines: a section's lines as the page has them ({ cells, at, join, tail, … }) */
export function harmonise(lines, opts) {
  const o = Object.assign({}, CHORD_DEFAULTS, opts || {});
  const raga = o.raga, tl = o.tala || null;
  const palette = chordsIn(raga);
  const plan = playPlan((lines || []).map(l => Object.assign({ raga }, l)), { tala: tl, unitsPerBeat: o.unitsPerBeat || 1 });
  const per = plan.per, offset = plan.offset;
  const notes = [];
  let t = offset;
  plan.notes.forEach(n => { if (n.p != null) notes.push({ p: n.p, from: t, to: t + n.slots }); t += n.slots; });
  const end = t;
  if (!notes.length || !palette.length) return { chords: [], palette, per, offset, tokens: plan.tokens };

  // where a chord may change: each anga (or each cycle) of the tala; without a tala, every four beats
  const cyc = tl ? tl.total * per : 4 * per;
  const marks = tl && o.per !== 'cycle' ? Array.from(plan.angaStarts).map(b => b * per).sort((a, b) => a - b) : [0];
  const bounds = [];
  for (let c0 = Math.floor(offset / cyc) * cyc; c0 < end; c0 += cyc) marks.forEach(m => { const b = c0 + m; if (b < end) bounds.push(b); });
  // a lead-in before the first mark is sung over the first chord
  while (bounds.length > 1 && bounds[1] <= offset) bounds.shift();
  if (bounds.length > 1 && bounds[0] < offset) bounds.shift();
  bounds[0] = Math.min(bounds[0], offset);
  const segs = bounds.map((b, k) => ({ from: b, to: k + 1 < bounds.length ? bounds[k + 1] : end, w: new Array(12).fill(0) }));

  // the melody in each section: beats sounded, more for a swara on the section's start or on a beat
  const lastNote = notes[notes.length - 1];
  segs.forEach(s => notes.forEach(n => {
    const ov = Math.min(n.to, s.to) - Math.max(n.from, s.from);
    if (ov <= 0) return;
    let w = ov / per;
    if (n.from <= s.from && s.from < n.to) w += o.onStart;
    if (n.from >= s.from && n.from % per === 0) w += o.onBeat;
    if (n === lastNote) w += o.last;
    s.w[pc(n.p)] += w;
  }));

  const fit = (ch, s) => {
    const W = s.w.reduce((a, b) => a + b, 0);
    if (!W) return 0;
    const inn = ch.tones.reduce((a, x) => a + s.w[x], 0);
    return (2 * inn - W) / W + (s.w[ch.root] > 0 ? o.rootHeard : 0) - ch.cost;
  };
  const ends = ch => (ch.tones.includes(0) ? o.endsSa : 0) + (ch.root === 0 ? o.endsRoot : 0);
  const emit = segs.map((s, k) => palette.map(ch => fit(ch, s) + (k === 0 || k === segs.length - 1 ? ends(ch) : 0)));

  // Viterbi over the chain of sections; a tie keeps the chord listed first
  let score = emit[0].slice();
  const back = [];
  for (let k = 1; k < segs.length; k++) {
    const next = [], from = [];
    palette.forEach((ch, j) => {
      let best = -Infinity, arg = 0;
      palette.forEach((_, i) => { const v = score[i] - (i === j ? 0 : o.change); if (v > best + 1e-12) { best = v; arg = i; } });
      next.push(best + emit[k][j]); from.push(arg);
    });
    score = next; back.push(from);
  }
  let j = 0;
  score.forEach((v, i) => { if (v > score[j] + 1e-12) j = i; });
  const path = [j];
  for (let k = back.length - 1; k >= 0; k--) { j = back[k][j]; path.unshift(j); }

  // the notation token each chord starts on (the one sounding at the section's start)
  const tokAt = x => plan.tokens.find(tk => tk.from + offset <= x && x < tk.to + offset) || plan.tokens.find(tk => tk.from + offset >= x) || null;
  const chords = segs.map((s, k) => {
    const ch = palette[path[k]], tk = tokAt(Math.max(s.from, offset));
    return { from: s.from, to: s.to, root: ch.root, kind: ch.kind, sym: ch.sym, tones: ch.tones.slice(), name: ch.name,
      fit: Math.round(fit(ch, s) * 1000) / 1000, change: k === 0 || path[k] !== path[k - 1],
      at: tk ? { line: tk.line, cell: tk.cell, tok: tk.tok } : null };
  });
  return { chords, palette, per, offset, tokens: plan.tokens };
}

/* the bass on the root (−24 to −13), the chord's tones in the octave below Sa (−12 to −1): under the singer, and a
   change of chord moves its notes by a step or two, since they all stay in one octave */
export function chordVoicing(ch) {
  const bass = pc(ch.root) - 24, up = ch.tones.map(t => pc(t) - 12).sort((a, b) => a - b);
  return [bass].concat(up);
}
