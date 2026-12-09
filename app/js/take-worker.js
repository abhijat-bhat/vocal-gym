/* Sing and see, take review (v0.12): reads a whole take in a worker, so the page stays responsive. Everything stays in this
   browser. The steps are the research pipeline's (research/conformance/evaluate_singer.py), as the engine ports them:
   pitch (YIN), cents above Sa on a 10 ms grid, the held-note rule, the turning-point rule (only for the ragas it was tuned
   on), and the raga contrast model (app/models/raga-coach.json, experimental), plus the swaras the voice spent its time on.

   In:  { id, samples?: Float32Array, sampleRate?, times?: Float64Array, hz?: Float64Array, sa, raga: { id, positions },
          ragas: [{ id, positions }], useModel }
   Out: { id, stage, done } as it goes, then { id, result } or { id, error }. */
import { trackPitch, toCents, medianSmooth, holdNotes, readHeld } from '/engine/pitch-track.js';
import { gridContour, octaveShift, windowStarts, modelInput, runModel, readModel, loadModel, turnFlags, mergeFlags, contourTime, fitShare, matchRagas, TURN_DEFAULTS, MODEL_INPUT } from '/engine/conformance-model.js';

let model = null;
async function getModel() {
  if (!model) model = loadModel(await (await fetch('/models/raga-coach.json')).json());
  return model;
}

self.onmessage = async ({ data: q }) => {
  const say = (stage, done) => self.postMessage({ id: q.id, stage, done });
  try {
    let times = q.times, hz = q.hz;
    if (q.samples) {
      say('Following your pitch', 0);
      const tr = trackPitch(q.samples, q.sampleRate);
      times = tr.times; hz = tr.hz;
    }
    if (!times || !times.length) throw new Error('Nothing was heard in this take.');
    say('Reading held notes and turns', 0.4);
    const cents = medianSmooth(toCents(hz, q.sa));
    const notes = readHeld(holdNotes(times, cents), q.raga.positions);   // held and sustained notes (a swara held with vibrato)
    const held = notes.filter(n => n.flag === 'foreign').map(n => ({ start: n.start, end: n.end, source: 'rule', kind: 'held', what: n.name, score: n.end - n.start, cents: n.cents }));
    const grid = gridContour(times, hz, q.sa), shift = octaveShift(grid.cents);
    const c = shift ? grid.cents.map(v => v + 1200 * shift) : grid.cents;
    const turnsOn = TURN_DEFAULTS.ragas.includes(q.raga.id);
    const turns = turnsOn ? mergeFlags(turnFlags(c, q.raga.positions)) : [];
    for (const t of turns) { const a = Math.round(t.start / MODEL_INPUT.grid), b = Math.round(t.end / MODEL_INPUT.grid); let s = 0, k = 0; for (let i = a; i < b; i++) if (!Number.isNaN(c[i])) { s += c[i]; k++; } t.cents = k ? s / k - 1200 * shift : NaN; }

    let phrases = [], modelInfo = null;
    if (q.useModel) {
      const m = await getModel(), th = m.thresholds[q.raga.id];
      if (th) {
        const starts = windowStarts(c), rows = [], batch = 16;
        for (let i = 0; i < starts.length; i += batch) {
          say('Listening for phrases that drift', 0.5 + 0.45 * i / Math.max(1, starts.length));
          const part = starts.slice(i, i + batch);
          rows.push(...runModel(m, modelInput(c, part)));
        }
        const r = readModel({ logp: rows, starts, model: m, raga: q.raga.id, thresholds: th });
        phrases = r.events;
        modelInfo = { windows: r.windows, flagged: r.flagged, calibrated: /calib/.test(th.from || ''), neighbours: th.neighbours };
      } else modelInfo = { unavailable: true };
    }
    say('Putting it together', 0.97);
    const time = contourTime(cents.filter(v => !Number.isNaN(v)), 35, 0.01);
    const match = matchRagas(time, q.ragas);
    const voiced = cents.reduce((s, v) => s + (Number.isNaN(v) ? 0 : 1), 0) * (times.length > 1 ? times[1] - times[0] : 0.01);
    // the line for drawing: cents above Sa (not shifted), every 20 ms
    const line = new Float32Array(Math.ceil(grid.cents.length / 2));
    for (let i = 0; i < line.length; i++) line[i] = grid.cents[2 * i];
    self.postMessage({ id: q.id, result: {
      seconds: times[times.length - 1], voiced, line, lineStep: 0.02,
      flags: [...held, ...turns, ...phrases].sort((a, b) => a.start - b.start),
      notes: notes.map(n => ({ start: n.start, end: n.end, cents: n.cents, pc: n.pc, dev: n.dev, inRaga: n.inRaga, flag: n.flag, name: n.name })),
      time: Array.from(time), fit: fitShare(time, q.raga.positions), match: { matches: match.matches, tied: match.tied, total: match.total },
      turnsOn, model: modelInfo, shift
    } });
  } catch (e) {
    self.postMessage({ id: q.id, error: e.message || String(e) });
  }
};
