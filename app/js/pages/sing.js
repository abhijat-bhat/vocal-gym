/* Sing and see (v0.12): the singer's pitch drawn on the raga's swaras while they sing, measured in this browser and never
   uploaded or kept. The pitch follower and the held-note rule are the engine's (src/engine/pitch-track.js), the same rule the
   research measured on 120 concert recordings (docs/research/raga-conformance-coach.md, section 9): a note held 0.15 s or more
   on a swara the raga does not use is marked.
   The only thing that moves is the line, drawn by the voice across a fixed page of swaras, which turns when it is full.
   v0.12: where the raga's profile has measured intonation (concert singers' held swaras, data/raga-profiles.json), a small
   bar beside each swara shows the middle half of where they hold it, and the singer's own held swaras are listed against it.
   v0.12, take review: when a take ends (or a recording is opened), the whole take is read in a worker (app/js/take-worker.js):
   held notes outside the raga, swaras touched in passing (Mayamalavagowla only), phrases the raga contrast model flags
   (experimental, section 10.10), and how much of the singing sits on the raga's swaras. Each flag can be heard again; the
   take is kept in this page only, and is gone when the page closes.
   v0.12, practice at a moment: for a held swara or a turn outside the raga, "Hear the difference" plays what was sung and
   the raga's nearest swara (at concert singers' middle, where measured) over the drone, and "Sing it again" listens to a
   short retake and reads it with the same held-note rule. "Where you hold each swara" sets the take's held swaras against
   concert singers' in the review. */
import { PitchFollower, medianSmooth, heldNotes, readHeld, POSITION_NAMES } from '/engine/pitch-track.js';
import { droneFor, cueNote, audioNow, saHz, settings, setSetting, SA, stop as stopAudio } from '../audio.js';
import { pageHead, esc, $, ragaPicker } from '../ui.js';

const PAGE_SECONDS = 12;          // the width of one page of the line
const SPAN = [-500, 1700];        // cents shown around the octave the singer is in: mandra P to tara P
const HEARD = 0.004;              // RMS under which a frame is silence, whatever the tracker says
const MAX_TAKE = 20 * 60 * 100;   // frames kept for review: 20 minutes
const MAX_FILE_SECONDS = 600;     // the longest stretch of an opened recording that is read
const MIN_REVIEW = 3;             // seconds of voice before a take is reviewed
const RETAKE_SECONDS = 8;         // how long a retake listens
const RETAKE_LEAD = 1.6;          // s before it listens: the raga's swara is played once
const INTON_SPAN = 60;            // cents either side of a swara drawn in "Where you hold each swara"

export function mount(root, meta) {
  const ragas = meta.ragas;
  let raga = ragas.find(r => r.id === (localStorage.getItem('vg-sing-raga') || 'mela65')) || ragas.find(r => r.id === 'mela65') || ragas[0];
  let alive = true, running = false, stream = null, node = null, src = null, sink = null, stopDrone = () => {}, raf = 0, lastDraw = 0;
  let follower = null, page = 0, frames = [], heard = [], base = null, dirty = false, startedAt = 0;
  let takeT = [], takeHz = [], recorder = null, chunks = [], audioUrl = null, worker = null, asked = 0, lastInput = null, rv = null, picked = -1;
  let retaking = null, timers = [], stopCue = () => {};
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.innerHTML = '<div class="wrap sing">' + pageHead({ title: 'Sing and see', lead: 'Sing with the drone and watch your pitch drawn across the raga’s swaras. When you stop, the whole take is read back to you: every moment worth listening to again, and how much of your singing sits on the raga’s swaras. The sound stays in this browser: nothing is uploaded.' }) +
    '<div class="sing-bar"><div id="s-raga"></div>' +
    '<div class="sing-controls"><label class="lab">Sa <select id="s-sa" aria-label="Pitch of Sa">' + SA.map((s, i) => '<option value="' + i + '">' + s[0] + '</option>').join('') + '</select></label>' +
    '<label class="acct-check"><input type="checkbox" id="s-drone" checked> Drone, in earphones</label>' +
    '<label class="acct-check"><input type="checkbox" id="s-model"> Phrase check <span class="muted">(experimental)</span></label>' +
    '<label class="btn" for="s-file">Open a recording</label><input type="file" id="s-file" accept="audio/*" class="sr-only">' +
    '<button class="btn primary play" id="s-go">Start singing</button></div></div>' +
    '<p class="pr-err" id="s-err" role="alert"></p>' +
    '<figure class="sing-view"><canvas id="s-canvas" aria-label="Your pitch, drawn on the swaras of the raga"></canvas>' +
    '<figcaption class="hint" id="s-cap">Sing with the drone in earphones. A drone from a speaker reaches the microphone and the line goes wrong, so without earphones turn the drone off.</figcaption></figure>' +
    '<section class="sing-review" id="s-review" hidden aria-labelledby="s-rv-h"><h2 id="s-rv-h">Your take</h2>' +
    '<p class="muted" id="s-rv-status" aria-live="polite"></p><div id="s-rv-sum"></div>' +
    '<figure class="sing-view sing-rv-view"><canvas id="s-rv-canvas" aria-label="The whole take on the raga’s swaras, with the moments to listen to marked"></canvas>' +
    '<figcaption class="hint">Marked in the take: a held swara the raga does not use (block), a swara touched in passing (ring), a phrase the phrase check flags (band along the top). Click a moment to hear it.</figcaption></figure>' +
    '<audio id="s-rv-audio" controls preload="metadata" hidden></audio>' +
    '<figure class="sing-view sing-rv-zoom" id="s-rv-zoom" hidden><canvas id="s-rv-zcanvas" aria-label="A close-up of the chosen moment"></canvas><figcaption class="hint" id="s-rv-zcap"></figcaption></figure>' +
    '<div class="sing-rv-act" id="s-rv-act" hidden><button class="btn" id="s-rv-hear">Hear the difference</button><button class="btn" id="s-rv-again">Sing it again</button>' +
    '<p class="sing-rv-out" id="s-rv-out" aria-live="polite"></p></div>' +
    '<figure class="sing-view sing-rv-rfig" id="s-rv-rfig" hidden><canvas id="s-rv-rcanvas" aria-label="Your retake on the raga’s swaras"></canvas><figcaption class="hint" id="s-rv-rcap">Your retake.</figcaption></figure>' +
    '<div class="sing-rv-cols"><div><h3>Moments to listen to</h3><ol class="sing-rv-flags" id="s-rv-flags"></ol><p class="muted" id="s-rv-note"></p></div>' +
    '<div><h3>Where your voice spent its time</h3><div class="sing-bars" id="s-rv-swaras"></div><p id="s-rv-match"></p>' +
    '<h3 class="sing-int-h">Where you hold each swara</h3><div class="sing-int" id="s-rv-inton"></div><p class="muted" id="s-rv-inton-note"></p></div></div></section>' +
    '<section class="sing-held" aria-live="polite"><h2>Held notes outside the raga</h2><div id="s-held"><p class="muted">None yet.</p></div>' +
    '<p class="muted">A note held for 0.15 seconds or more, within 35 cents of a swara the raga does not use. A mark is a question to listen for, not a verdict.</p></section>' +
    '<section class="sing-held sing-inton" aria-live="polite"><h2>Where you hold the swaras</h2><div id="s-inton"></div></section></div>';

  const canvas = $('#s-canvas', root), ctx2d = canvas.getContext('2d');
  const rvCanvas = $('#s-rv-canvas', root), rvCtx = rvCanvas.getContext('2d'), audio = $('#s-rv-audio', root);
  const zoomCanvas = $('#s-rv-zcanvas', root), zoomCtx = zoomCanvas.getContext('2d');
  $('#s-sa', root).value = settings.sa;
  $('#s-sa', root).onchange = e => { setSetting('sa', +e.target.value); base = null; dirty = true; if (lastInput) review({ ...lastInput, sa: saHz() }); };
  ragaPicker($('#s-raga', root), ragas, raga.id, id => {
    raga = ragas.find(r => r.id === id); try { localStorage.setItem('vg-sing-raga', id); } catch (e) { /* not kept */ }
    dirty = true; drawNow(); listHeld(); listInton();
    if (lastInput) review(lastInput);
  });
  $('#s-model', root).onchange = () => { if (lastInput) review(lastInput); };

  const positions = () => raga.swaras.map(s => s.pc);
  const measured = () => new Map(((raga.intonation && raga.intonation.swaras) || []).map(v => [v.pc, v]));
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';
  const ragaName = id => (ragas.find(r => r.id === id) || {}).name || id;
  const label = pc => { const s = raga.swaras.find(x => x.pc === pc); return s ? s.t : POSITION_NAMES[pc]; };
  const mmss = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');

  /* ---- the picture: a page of the line on the raga's swaras ---- */
  function size(cv, cx) {
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: r.width, h: r.height };
  }
  /* the raga's swaras as lines, labelled at the left, from lo to hi cents; returns the y of a cent value */
  function grid(cx, w, h, lo, hi, oct, left) {
    const y = c => h - 12 - (c - lo) / (hi - lo) * (h - 24);
    const fg = token('--fg'), line = token('--line'), line2 = token('--line-2'), muted = token('--muted');
    cx.font = '500 13px "Hind Madurai", system-ui, sans-serif'; cx.textBaseline = 'middle';
    const inRaga = new Set(positions()), inton = measured();
    for (let k = Math.ceil(lo / 100); k <= Math.floor(hi / 100); k++) {
      const pc = ((k % 12) + 12) % 12, on = inRaga.has(pc), yy = y(k * 100);
      cx.strokeStyle = on ? line2 : line; cx.lineWidth = on ? 1.2 : 1; cx.setLineDash(on ? [] : [2, 4]);
      cx.beginPath(); cx.moveTo(left, yy); cx.lineTo(w, yy); cx.stroke();
      if (on) {
        const o = Math.floor(k / 12) - oct;
        cx.fillStyle = pc === 0 ? fg : muted;
        cx.fillText(label(pc) + (o < 0 ? '·' : o > 0 ? '′' : ''), 6, yy);
        const m = inton.get(pc);   // concert singers' middle half, and their median, beside the swara
        if (m) {
          cx.fillStyle = line2; cx.fillRect(left - 9, y(k * 100 + m.q75), 4, Math.max(2, y(k * 100 + m.q25) - y(k * 100 + m.q75)));
          cx.fillStyle = muted; cx.fillRect(left - 12, y(k * 100 + m.median) - 1, 10, 2);
        }
      }
    }
    cx.setLineDash([]);
    return y;
  }
  function drawNow() {
    const { w, h } = size(canvas, ctx2d), lo = (base || 0) * 1200 + SPAN[0], hi = (base || 0) * 1200 + SPAN[1], left = 52;
    ctx2d.clearRect(0, 0, w, h);
    const y = grid(ctx2d, w, h, lo, hi, base || 0, left), x = t => left + (t - page * PAGE_SECONDS) / PAGE_SECONDS * (w - left - 8);
    const fg = token('--fg'), bad = token('--bad');
    for (const n of heard) {
      if (n.flag !== 'foreign' || n.end < page * PAGE_SECONDS) continue;
      ctx2d.fillStyle = bad; ctx2d.fillRect(x(n.start), y(n.cents) - 3, Math.max(3, x(n.end) - x(n.start)), 6);
      ctx2d.fillText(n.name, x(n.start), y(n.cents) - 13);
    }
    ctx2d.strokeStyle = fg; ctx2d.lineWidth = 2; ctx2d.lineJoin = 'round'; ctx2d.lineCap = 'round';
    ctx2d.beginPath();
    let pen = false;
    for (const f of frames) {
      if (f.t < page * PAGE_SECONDS) continue;
      if (Number.isNaN(f.c)) { pen = false; continue; }
      if (pen) ctx2d.lineTo(x(f.t), y(f.c)); else { ctx2d.moveTo(x(f.t), y(f.c)); pen = true; }
    }
    ctx2d.stroke();
    dirty = false;
  }

  function loop(now) {
    if (!alive || !running) return;
    if (dirty && (!reduced || now - lastDraw > 1000)) { drawNow(); lastDraw = now; }
    raf = requestAnimationFrame(loop);
  }

  /* ---- the held notes, read again from the line as it grows ---- */
  function reread() {
    const recent = frames.filter(f => f.t >= Math.max(0, frames.length ? frames[frames.length - 1].t - 6 : 0));
    const times = recent.map(f => f.t), cents = medianSmooth(recent.map(f => f.c));
    const read = readHeld(heldNotes(times, cents), positions());
    const from = times.length ? times[0] : 0;
    heard = heard.filter(n => n.end < from).concat(read);
    listHeld(); listInton();
  }
  function listHeld() {
    const out = heard.filter(n => n.flag === 'foreign');
    const box = $('#s-held', root); if (!box) return;
    if (!out.length) { box.innerHTML = '<p class="muted">None yet.</p>'; return; }
    const byName = new Map();
    out.forEach(n => byName.set(n.name, (byName.get(n.name) || 0) + 1));
    box.innerHTML = '<ul class="sing-list">' + [...byName].map(([name, k]) => '<li><b>' + esc(name) + '</b>, held ' + k + (k === 1 ? ' time' : ' times') + ' <span class="muted">' + esc(raga.name) + ' does not use ' + esc(name) + '</span></li>').join('') + '</ul>';
  }

  /* where the singer holds each of the raga's swaras, against where concert singers held it */
  function listInton() {
    const box = $('#s-inton', root); if (!box) return;
    const inton = measured(), byPc = new Map();
    heard.filter(n => n.inRaga && n.end - n.start >= 0.15).forEach(n => { if (!byPc.has(n.pc)) byPc.set(n.pc, []); byPc.get(n.pc).push(n); });
    const sign = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
    const about = raga.intonation ? '<p class="muted">The bar beside each swara is where concert singers held it: the middle half of their held notes, and a mark at the middle. Measured on 12 concert recordings of ' + esc(raga.name) + ' (' + esc(raga.intonation.source) + '). A guide to listen against, not a rule: cents are from the equal-tempered position above your Sa.</p>'
      : '<p class="muted">Concert measurements are shown for Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani. For ' + esc(raga.name) + ', only where you hold each swara is listed.</p>';
    if (!byPc.size) { box.innerHTML = '<p class="muted">Hold a swara for a moment to see where you sit on it.</p>' + about; return; }
    const rows = raga.swaras.filter(sw => byPc.has(sw.pc)).map(sw => {
      const ns = byPc.get(sw.pc), devs = ns.map(n => n.dev).sort((a, b) => a - b), mine = devs[devs.length >> 1], m = inton.get(sw.pc);
      let cmp = '';
      if (m) {
        const where = mine < m.q25 ? 'lower than most of their holds' : mine > m.q75 ? 'higher than most of their holds' : 'within the middle half of their holds';
        cmp = ' <span class="muted">· concert singers ' + sign(m.median) + ' (' + sign(m.q25) + ' to ' + sign(m.q75) + ')' + (m.heldSec < 30 ? ', from few holds' : '') + ' · ' + where + '</span>';
      }
      return '<li><b>' + esc(sw.t) + '</b> you ' + sign(mine) + ' cents, ' + ns.length + (ns.length === 1 ? ' hold' : ' holds') + cmp + '</li>';
    });
    box.innerHTML = '<ul class="sing-list sing-inton-list">' + rows.join('') + '</ul>' + about;
  }

  function onFrames(fs, rms) {
    const sa = saHz();
    for (const f of fs) {
      const on = f.hz > 0 && rms > HEARD, c = on ? 1200 * Math.log2(f.hz / sa) : NaN;
      frames.push({ t: f.t, c });
      if (takeT.length < MAX_TAKE) { takeT.push(f.t); takeHz.push(on ? f.hz : 0); }
    }
    if (base === null) {
      const v = frames.filter(f => !Number.isNaN(f.c)).map(f => f.c);
      if (v.length > 50) { v.sort((a, b) => a - b); base = Math.round(v[v.length >> 1] / 1200); }
    }
    const last = frames.length ? frames[frames.length - 1].t : 0;
    if (last >= (page + 1) * PAGE_SECONDS) { page = Math.floor(last / PAGE_SECONDS); }
    if (frames.length > 6000) frames = frames.slice(-3000);
    dirty = true;
  }

  async function start() {
    const err = $('#s-err', root); err.textContent = '';
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { err.textContent = 'This browser cannot listen to the microphone. Try a current Chrome, Edge, Firefox or Safari, over https or on localhost.'; return; }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { err.textContent = e.name === 'NotAllowedError' ? 'The browser was not allowed to use the microphone. Allow it in the address bar and try again.' : 'No microphone could be opened: ' + e.message; return; }
    if (!alive) { release(); return; }
    const { ctx: ac } = audioNow();
    if (!ac) { err.textContent = 'This browser cannot process sound.'; release(); return; }
    if (ac.state === 'suspended') await ac.resume();
    follower = new PitchFollower(ac.sampleRate);
    frames = []; heard = []; page = 0; base = null; startedAt = performance.now(); takeT = []; takeHz = [];
    // the take, for playing back flagged moments in this page; never uploaded
    chunks = []; recorder = null;
    try {
      if (window.MediaRecorder) {
        const rec = new MediaRecorder(stream);
        rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
        rec.onstop = () => { if (alive && chunks.length) setAudio(URL.createObjectURL(new Blob(chunks, { type: rec.mimeType || 'audio/webm' }))); };
        rec.start(1000); recorder = rec;
      }
    } catch (e) { recorder = null; }
    src = ac.createMediaStreamSource(stream);
    node = ac.createScriptProcessor(2048, 1, 1);   // simple and everywhere; the follower keeps its own time from the samples
    sink = ac.createGain(); sink.gain.value = 0;
    let since = 0;
    node.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0);
      let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i];
      onFrames(follower.push(x), Math.sqrt(s / x.length));
      since += x.length / ac.sampleRate;
      if (since > 0.25) { since = 0; reread(); }
    };
    src.connect(node); node.connect(sink); sink.connect(ac.destination);
    if ($('#s-drone', root).checked) stopDrone = droneFor(1800);
    running = true;
    const go = $('#s-go', root); go.textContent = 'Stop'; go.dataset.playing = '';
    $('#s-cap', root).textContent = 'Listening. Sing in ' + raga.name + '; the page turns every ' + PAGE_SECONDS + ' seconds.';
    raf = requestAnimationFrame(loop);
  }
  function release() {
    running = false; cancelAnimationFrame(raf);
    stopDrone(); stopDrone = () => {};
    try { if (recorder && recorder.state !== 'inactive') recorder.stop(); } catch (e) { /* gone */ }
    try { if (node) { node.onaudioprocess = null; node.disconnect(); } if (src) src.disconnect(); if (sink) sink.disconnect(); } catch (e) { /* gone */ }
    node = src = sink = null;
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  function finish() {
    release();
    if (!alive) return;
    reread(); drawNow();
    const go = $('#s-go', root); go.textContent = 'Start singing'; delete go.dataset.playing;
    const sung = frames.filter(f => !Number.isNaN(f.c)).length * 0.01;   // seconds of voice heard (frames are 10 ms)
    $('#s-cap', root).textContent = sung >= 0.3 || heard.length ? 'Stopped after ' + Math.round((performance.now() - startedAt) / 1000) + ' seconds. The last page stays until you start again.' : 'Nothing was heard. Check that the right microphone is chosen, and sing a little louder.';
    if (takeHz.filter(v => v > 0).length * 0.01 >= MIN_REVIEW) review({ live: true, times: Float64Array.from(takeT), hz: Float64Array.from(takeHz), sa: saHz() });
  }
  $('#s-go', root).onclick = () => { if (running) finish(); else { if (retaking) retaking.done(); quiet(); start(); } };

  /* ---- a recording from the singer's disk, read in this browser ---- */
  $('#s-file', root).onchange = async e => {
    const file = e.target.files && e.target.files[0]; e.target.value = '';
    if (!file) return;
    const err = $('#s-err', root); err.textContent = '';
    if (running) finish();
    showReview('Opening ' + file.name + '…');
    try {
      const { ctx: ac } = audioNow();
      const buf = await ac.decodeAudioData(await file.arrayBuffer());
      const n = Math.min(buf.length, Math.round(MAX_FILE_SECONDS * buf.sampleRate)), x = new Float32Array(n);
      for (let ch = 0; ch < buf.numberOfChannels; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < n; i++) x[i] += d[i] / buf.numberOfChannels; }
      setAudio(URL.createObjectURL(file));
      review({ samples: x, sampleRate: buf.sampleRate, sa: saHz(), file: file.name, cut: buf.length > n });
    } catch (ex) {
      err.textContent = 'This file could not be read as audio' + (ex && ex.message ? ': ' + ex.message : '') + '. Try a WAV, MP3 or M4A file.';
      $('#s-rv-status', root).textContent = '';
    }
  };

  /* ---- the review of a whole take ---- */
  function setAudio(url) {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    audioUrl = url; audio.src = url; audio.hidden = false;
  }
  function showReview(status) {
    const sec = $('#s-review', root); sec.hidden = false;
    $('#s-rv-status', root).textContent = status;
  }
  function review(q) {
    lastInput = q;
    showReview(q.file ? 'Reading ' + q.file + '…' : 'Reading your take…');
    if (!worker) {
      worker = new Worker('/js/take-worker.js', { type: 'module' });
      worker.onmessage = ({ data: m }) => {
        if (!alive || m.id !== asked) return;
        if (m.error) { $('#s-rv-status', root).textContent = m.error; return; }
        if (m.stage) { $('#s-rv-status', root).textContent = m.stage + '… ' + Math.round(m.done * 100) + '%'; return; }
        rv = m.result; picked = -1; renderReview();
      };
      worker.onerror = e => { $('#s-rv-status', root).textContent = 'The take could not be read: ' + (e.message || 'an error in the reader') + '.'; };
    }
    asked++;
    worker.postMessage({ ...q, id: asked, raga: { id: raga.id, positions: positions() }, ragas: ragas.map(r => ({ id: r.id, positions: r.swaras.map(s => s.pc) })), useModel: $('#s-model', root).checked });
  }

  function describe(f) {
    const dur = (f.end - f.start).toFixed(2) + ' s';
    if (f.source === 'rule') return '<b>' + esc(f.what) + '</b> held ' + dur + ' <span class="muted">· ' + esc(raga.name) + ' does not use ' + esc(f.what) + '</span>';
    if (f.source === 'turn') return '<b>' + esc(f.what) + '</b> touched in passing, ' + Math.round((f.end - f.start) * 1000) + ' ms <span class="muted">· a turn of a gamaka sitting on a swara the raga does not use</span>';
    if (f.kind === 'mistake') return 'A phrase with <b>' + esc(f.what) + '</b> in it <span class="muted">· the phrase check hears ' + esc(f.what) + ' where ' + esc(raga.name) + ' has another swara</span>';
    return 'A phrase leaning towards <b>' + esc(ragaName(f.what)) + '</b> <span class="muted">· the phrase check</span>';
  }
  function renderReview() {
    if (!rv) return;
    if (retaking) retaking.done();
    $('#s-rv-zoom', root).hidden = true; $('#s-rv-act', root).hidden = true; $('#s-rv-rfig', root).hidden = true;
    const held = rv.flags.filter(f => f.source === 'rule').length, turns = rv.flags.filter(f => f.source === 'turn').length, phrases = rv.flags.filter(f => f.source === 'model').length;
    const pct = Math.round(rv.fit * 100), parts = [held + ' held ' + (held === 1 ? 'note' : 'notes') + ' outside the raga'];
    if (rv.turnsOn) parts.push(turns + ' ' + (turns === 1 ? 'swara' : 'swaras') + ' touched in passing');
    if (rv.model && !rv.model.unavailable) parts.push(phrases + ' ' + (phrases === 1 ? 'phrase' : 'phrases') + ' flagged');
    $('#s-rv-status', root).textContent = (lastInput && lastInput.file ? lastInput.file + ': ' : '') + mmss(rv.seconds) + ' long, ' + mmss(rv.voiced) + ' of it sung' + (lastInput && lastInput.cut ? ' (the first ' + MAX_FILE_SECONDS / 60 + ' minutes read)' : '') + '.';
    $('#s-rv-sum', root).innerHTML = '<p class="sing-rv-fit"><b>' + pct + '%</b> of your singing sits on ' + esc(raga.name) + '’s swaras.</p><p class="muted">' + parts.join(', ') + '.</p>';
    // the moments
    const list = $('#s-rv-flags', root);
    list.innerHTML = rv.flags.length ? rv.flags.map((f, i) => '<li' + (i === picked ? ' aria-current="true"' : '') + '><button class="sing-rv-t" data-i="' + i + '" aria-label="Play from ' + mmss(f.start) + '">' + mmss(f.start) + '</button> ' + describe(f) + '</li>').join('')
      : '<li class="muted">Nothing to listen for: no held note, turn or phrase was flagged.</li>';
    list.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => play(+b.dataset.i); });
    const notes = [];
    if (!rv.turnsOn) notes.push('Swaras touched in passing are checked in Mayamalavagowla only: in other ragas a correct gamaka can dip onto a foreign swara.');
    if (rv.model && rv.model.unavailable) notes.push('The phrase check covers Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani.');
    else if (rv.model) notes.push(rv.model.calibrated ? 'The phrase check is experimental: a model trained on concert recordings, with its thresholds set on one singer’s correct ' + esc(raga.name) + ' from a single session.' : 'The phrase check is experimental: a model trained on concert recordings, with thresholds set on concert singing, so it flags other voices too often.');
    $('#s-rv-note', root).innerHTML = notes.join(' ');
    // where the voice spent its time
    const total = rv.time.reduce((a, b) => a + b, 0) || 1, inRaga = new Set(positions());
    const shown = rv.time.map((s, pc) => ({ pc, share: s / total })).filter(v => inRaga.has(v.pc) || v.share >= 0.01);
    const top = Math.max(...shown.map(v => v.share), 0.01);
    $('#s-rv-swaras', root).innerHTML = shown.map(v => '<div class="sing-bar-row' + (inRaga.has(v.pc) ? '' : ' off') + '"><span class="sing-bar-lab">' + esc(label(v.pc)) + '</span><span class="sing-bar-track"><span class="sing-bar-fill" style="width:' + (100 * v.share / top).toFixed(1) + '%"></span></span><span class="sing-bar-val">' + Math.round(100 * v.share) + '%</span></div>').join('');
    const m = rv.match.matches;
    $('#s-rv-match', root).innerHTML = m.length ? 'By its swaras alone, this take is closest to <b>' + esc(m[0].ids.slice(0, 3).map(ragaName).join(', ')) + '</b>' + (m[0].ids.length > 3 ? ' and ' + (m[0].ids.length - 3) + ' more with the same swaras' : '') + '.' +
      (rv.match.tied ? ' <span class="muted">Tied with ' + esc(m[1].ids.slice(0, 2).map(ragaName).join(', ')) + ': the swaras alone cannot tell them apart.</span>' : '') +
      ' <span class="muted">A guide: a swara sung only with gamaka can sit off its place.</span>' : '<span class="muted">Sing a little longer to see which ragas these swaras fit.</span>';
    heard = rv.notes; listHeld(); listInton(); renderInton();
    drawReview();
  }
  /* the take (or the part of it from t0 to t1) on the raga's swaras, with its flags; `close` draws the close-up */
  function drawTake(cv, cx, t0, t1, close) {
    const { w, h } = size(cv, cx), left = 52, line = rv.line, step = rv.lineStep;
    const v = Array.from(line).filter(c => !Number.isNaN(c)).sort((a, b) => a - b), oct = v.length ? Math.round(v[v.length >> 1] / 1200) : 0;
    const lo = oct * 1200 + SPAN[0], hi = oct * 1200 + SPAN[1], span = Math.max(t1 - t0, 1), bottom = 18;
    cx.clearRect(0, 0, w, h);
    const y = grid(cx, w, h - bottom, lo, hi, oct, left), x = t => left + (t - t0) / span * (w - left - 8);
    const fg = token('--fg'), bad = token('--bad'), warn = token('--warn'), saffron = token('--saffron'), muted = token('--muted'), line2 = token('--line-2');
    // time marks: every minute (or 10 s, or 1 s in the close-up)
    const tick = close ? 1 : span > 240 ? 60 : span > 40 ? 10 : 5;
    cx.fillStyle = muted; cx.font = '500 11px "Hind Madurai", system-ui, sans-serif'; cx.textBaseline = 'alphabetic';
    for (let t = Math.ceil(t0 / tick) * tick; t <= t1; t += tick) {
      cx.fillRect(x(t), h - bottom, 1, 4);
      if (!close || t % 2 === 0) cx.fillText(close ? mmss(t) : mmss(t), x(t) + 3, h - 4);
    }
    cx.strokeStyle = line2; cx.beginPath(); cx.moveTo(left, h - bottom); cx.lineTo(w, h - bottom); cx.stroke();
    cx.fillStyle = token('--saffron-soft');
    rv.flags.forEach(f => { if (f.source === 'model' && f.end > t0 && f.start < t1) cx.fillRect(x(f.start), 0, Math.max(2, x(f.end) - x(f.start)), close ? 14 : 10); });
    cx.strokeStyle = fg; cx.lineWidth = close ? 2.2 : 1.2; cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.beginPath();
    let pen = false, prev = NaN;
    const i0 = Math.max(0, Math.floor(t0 / step)), i1 = Math.min(line.length, Math.ceil(t1 / step) + 1);
    for (let i = i0; i < i1; i++) {
      const c = line[i];
      // a gap, a reading far outside the page, or a jump of more than 3 semitones in 20 ms (a tracking slip) breaks the line
      if (Number.isNaN(c) || c < lo - 300 || c > hi + 300 || (pen && Math.abs(c - prev) > 300)) { pen = false; prev = c; if (Number.isNaN(c) || c < lo - 300 || c > hi + 300) continue; }
      if (pen) cx.lineTo(x(i * step), y(c)); else { cx.moveTo(x(i * step), y(c)); pen = true; }
      prev = c;
    }
    cx.stroke();
    cx.font = '600 13px "Hind Madurai", system-ui, sans-serif'; cx.textBaseline = 'middle';
    rv.flags.forEach((f, i) => {
      if (f.end < t0 || f.start > t1) return;
      const on = i === picked, big = close || on;
      if (f.source === 'rule') { cx.fillStyle = bad; cx.fillRect(x(f.start) - 1, y(f.cents) - (big ? 5 : 3), Math.max(4, x(f.end) - x(f.start) + 2), big ? 10 : 6); }
      else if (f.source === 'turn' && !Number.isNaN(f.cents)) { cx.strokeStyle = bad; cx.lineWidth = big ? 3 : 2; cx.beginPath(); cx.arc(x((f.start + f.end) / 2), y(f.cents), big ? 8 : 5, 0, 2 * Math.PI); cx.stroke(); }
      else if (f.source === 'model' && on) { cx.fillStyle = warn; cx.fillRect(x(f.start), 0, Math.max(2, x(f.end) - x(f.start)), close ? 14 : 10); }
      if (close && f.source !== 'model' && !Number.isNaN(f.cents)) { cx.fillStyle = bad; cx.fillText(f.what, x(f.start), y(f.cents) - 16); }
      if (close && f.source === 'model') { cx.fillStyle = muted; cx.fillText(f.kind === 'mistake' ? 'phrase check: ' + f.what : 'phrase check: ' + ragaName(f.what), Math.max(left, x(f.start)) + 4, 26); }
    });
    if (audio.src && (!audio.paused || audio.currentTime > 0) && audio.currentTime >= t0 && audio.currentTime <= t1) {
      cx.strokeStyle = saffron; cx.lineWidth = 1.5; cx.beginPath(); cx.moveTo(x(audio.currentTime), 0); cx.lineTo(x(audio.currentTime), h - bottom); cx.stroke();
    }
  }
  function drawReview() {
    const sec = alive && $('#s-review', root);
    if (!rv || !sec || sec.hidden) return;
    drawTake(rvCanvas, rvCtx, 0, Math.max(rv.seconds, 1), false);
    const zoom = $('#s-rv-zoom', root);
    if (picked >= 0 && zoom && !zoom.hidden) {
      const f = rv.flags[picked], mid = (f.start + f.end) / 2, half = Math.max(4, (f.end - f.start) / 2 + 2);
      drawTake(zoomCanvas, zoomCtx, Math.max(0, mid - half), mid + half, true);
    }
  }
  function play(i) {
    picked = i; const f = rv.flags[i];
    $('#s-rv-flags', root).querySelectorAll('li').forEach((li, k) => { if (k === i) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current'); });
    const zoom = $('#s-rv-zoom', root); zoom.hidden = false;
    $('#s-rv-zcap', root).innerHTML = 'Close-up at ' + mmss(f.start) + ': ' + describe(f);
    const act = $('#s-rv-act', root), swara = f.source !== 'model' && !Number.isNaN(f.cents);
    act.hidden = !swara; $('#s-rv-out', root).innerHTML = ''; $('#s-rv-rfig', root).hidden = true;
    if (swara) {
      const ts = targets(f), names = ts.map(k => label(pcOf(k))).join(' or ');
      $('#s-rv-hear', root).setAttribute('aria-label', 'Hear ' + f.what + ', then ' + raga.name + '’s ' + names + ', over the drone');
      $('#s-rv-again', root).setAttribute('aria-label', 'Sing this moment again: ' + names + ' instead of ' + f.what);
    }
    drawReview();
    if (audio.src) { audio.currentTime = Math.max(0, f.start - 1); audio.play().catch(() => {}); }
  }

  /* ---- practice at a moment: hear the difference, and sing it again ---- */
  const pcOf = k => ((k % 12) + 12) % 12;
  const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v));
  /* the raga's swaras nearest the one sung, as semitones above Sa in the octave it was sung in (two when it lies
     halfway, as M2 between M1 and P in Mayamalavagowla) */
  function targets(f) {
    const k = Math.round(f.cents / 100), pc = pcOf(k);
    let best = 13, out = [];
    for (const p of positions()) for (const d of [p - pc, p - pc + 12, p - pc - 12]) {
      const a = Math.abs(d);
      if (a === 0) continue;
      if (a < best) { best = a; out = [k + d]; } else if (a === best && !out.includes(k + d)) out.push(k + d);
    }
    return out.sort((a, b) => a - b);
  }
  /* where to sound a swara: concert singers' middle for it where the profile measured one, else equal temperament */
  const swaraCents = k => { const m = measured().get(pcOf(k)); return k * 100 + (m ? m.median : 0); };
  function later(fn, ms) { const id = setTimeout(() => { timers = timers.filter(x => x !== id); if (alive) fn(); }, ms); timers.push(id); }
  function quiet() {
    timers.forEach(clearTimeout); timers = []; stopCue(); stopCue = () => {};
    try { audio.pause(); } catch (e) { /* gone */ }
    stopAudio();
  }
  function hear() {
    const f = rv && rv.flags[picked];
    if (!f || retaking) return;
    quiet();
    const ts = targets(f), per = 1.3, gap = 0.3, seq = [f.cents].concat(ts.map(swaraCents));
    stopCue = droneFor(0.5 + seq.length * (per + gap) + 0.4);
    seq.forEach((c, i) => later(() => cueNote(c / 100, per), 500 + i * (per + gap) * 1000));
    later(() => { stopCue(); stopCue = () => {}; }, (0.5 + seq.length * (per + gap) + 0.4) * 1000);
    const m = ts.map(k => '<b class="ok">' + esc(label(pcOf(k))) + '</b>' + (measured().get(pcOf(k)) ? ' <span class="muted">(where concert singers hold it, ' + signed(measured().get(pcOf(k)).median) + ' cents)</span>' : '')).join(', then ');
    $('#s-rv-out', root).innerHTML = 'Over the drone: what you sang, <b>' + esc(f.what) + '</b> <span class="muted">(' + signed(f.cents - Math.round(f.cents / 100) * 100) + ' cents)</span>, then ' + esc(raga.name) + '’s ' + m + '.';
  }

  async function again() {
    const f = rv && rv.flags[picked];
    if (!f) return;
    if (retaking) { retaking.done(); return; }
    const out = $('#s-rv-out', root);
    if (running) { out.textContent = 'Stop the take first.'; return; }
    quiet();
    const btn = $('#s-rv-again', root), ts = targets(f);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { out.textContent = 'This browser cannot listen to the microphone.'; return; }
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); }
    catch (e) { out.textContent = e.name === 'NotAllowedError' ? 'The browser was not allowed to use the microphone.' : 'No microphone could be opened: ' + e.message; return; }
    if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
    const { ctx: ac } = audioNow();
    if (ac.state === 'suspended') await ac.resume();
    const fol = new PitchFollower(ac.sampleRate), sa = saHz(), fr = [];
    const srcN = ac.createMediaStreamSource(stream), proc = ac.createScriptProcessor(2048, 1, 1), mute = ac.createGain();
    mute.gain.value = 0;
    // the raga's swara once (when there is one nearest), then listen; the drone runs through both
    stopCue = $('#s-drone', root).checked ? droneFor(RETAKE_LEAD + RETAKE_SECONDS + 0.5) : () => {};
    if (ts.length === 1) cueNote(swaraCents(ts[0]) / 100, 1.2);
    out.innerHTML = ts.length === 1 ? 'Listen: ' + esc(raga.name) + '’s <b class="ok">' + esc(label(pcOf(ts[0]))) + '</b>. Then sing the phrase again.' : 'Sing the phrase again, with ' + ts.map(k => '<b class="ok">' + esc(label(pcOf(k))) + '</b>').join(' or ') + ' where you sang ' + esc(f.what) + '.';
    btn.textContent = 'Done'; btn.dataset.playing = '';
    let ended = false, told = false, heardFor = 0;
    const done = () => {
      if (ended) return; ended = true; retaking = null;
      try { proc.onaudioprocess = null; proc.disconnect(); srcN.disconnect(); mute.disconnect(); } catch (e) { /* gone */ }
      stream.getTracks().forEach(t => t.stop());
      stopCue(); stopCue = () => {};
      if (!alive) return;
      btn.textContent = 'Sing it again'; delete btn.dataset.playing;
      readRetake(f, ts, fr);
    };
    retaking = { done };
    proc.onaudioprocess = e => {
      const x = e.inputBuffer.getChannelData(0);
      let p = 0; for (let i = 0; i < x.length; i++) p += x[i] * x[i];
      const rms = Math.sqrt(p / x.length);
      for (const q of fol.push(x)) {
        if (q.t < RETAKE_LEAD) continue;   // the cue, not the singer
        fr.push({ t: q.t - RETAKE_LEAD, c: q.hz > 0 && rms > HEARD ? 1200 * Math.log2(q.hz / sa) : NaN });
      }
      heardFor += x.length / ac.sampleRate;
      if (!told && heardFor >= RETAKE_LEAD) { told = true; out.innerHTML += ' <span class="muted">Listening for ' + RETAKE_SECONDS + ' seconds.</span>'; }
      if (heardFor >= RETAKE_LEAD + RETAKE_SECONDS) done();
    };
    srcN.connect(proc); proc.connect(mute); mute.connect(ac.destination);
    later(() => { if (retaking && retaking.done === done) done(); }, (RETAKE_LEAD + RETAKE_SECONDS + 1.5) * 1000);   // if the microphone goes quiet
  }

  /* the retake, read with the same held-note rule as the take */
  function readRetake(f, ts, fr) {
    const out = $('#s-rv-out', root), times = fr.map(q => q.t), cents = medianSmooth(fr.map(q => q.c));
    const sung = cents.filter(c => !Number.isNaN(c)).length * 0.01;
    if (sung < 0.5) { out.textContent = 'Nothing was heard. Check the microphone, and sing a little louder.'; return; }
    const read = readHeld(heldNotes(times, cents), positions());
    const foreign = read.filter(n => n.flag === 'foreign'), same = foreign.filter(n => n.name === f.what);
    const want = new Set(ts.map(pcOf)), on = read.filter(n => n.inRaga && want.has(n.pc) && n.end - n.start >= 0.15);
    let msg;
    if (same.length) msg = '<b>' + esc(f.what) + '</b> held again, ' + same.map(n => (n.end - n.start).toFixed(2) + ' s').join(', ') + '. Hear the difference, and try once more.';
    else if (foreign.length) msg = 'No ' + esc(f.what) + ' this time, but <b>' + esc([...new Set(foreign.map(n => n.name))].join(', ')) + '</b> held outside the raga.';
    else msg = '<span class="ok">No held note outside the raga this time.</span>';
    if (on.length) {
      const devs = on.map(n => n.dev).sort((a, b) => a - b), mid = devs[devs.length >> 1], pc = on[0].pc, m = measured().get(pc);
      msg += ' ' + esc(label(pc)) + ' held ' + on.length + (on.length === 1 ? ' time' : ' times') + ', at ' + signed(mid) + ' cents' + (m ? ' <span class="muted">(concert singers ' + signed(m.q25) + ' to ' + signed(m.q75) + ')</span>' : '') + '.';
    }
    out.innerHTML = msg;
    const fig = $('#s-rv-rfig', root); fig.hidden = false;
    drawRetake(times, cents, foreign, f);
  }
  function drawRetake(times, cents, foreign, f) {
    const cv = $('#s-rv-rcanvas', root), cx = cv.getContext('2d'), { w, h } = size(cv, cx), left = 52;
    const oct = Math.floor(Math.round(f.cents / 100) / 12), lo = oct * 1200 + SPAN[0], hi = oct * 1200 + SPAN[1];
    cx.clearRect(0, 0, w, h);
    const y = grid(cx, w, h, lo, hi, oct, left), x = t => left + t / RETAKE_SECONDS * (w - left - 8);
    cx.strokeStyle = token('--fg'); cx.lineWidth = 2; cx.lineJoin = 'round'; cx.lineCap = 'round';
    cx.beginPath();
    let pen = false;
    for (let i = 0; i < times.length; i++) {
      const c = cents[i];
      if (Number.isNaN(c) || c < lo - 300 || c > hi + 300) { pen = false; continue; }
      if (pen) cx.lineTo(x(times[i]), y(c)); else { cx.moveTo(x(times[i]), y(c)); pen = true; }
    }
    cx.stroke();
    cx.fillStyle = token('--bad'); cx.font = '600 13px "Hind Madurai", system-ui, sans-serif'; cx.textBaseline = 'middle';
    foreign.forEach(n => { cx.fillRect(x(n.start) - 1, y(n.cents) - 5, Math.max(4, x(n.end) - x(n.start) + 2), 10); cx.fillText(n.name, x(n.start), y(n.cents) - 16); });
  }
  $('#s-rv-hear', root).onclick = hear;
  $('#s-rv-again', root).onclick = again;

  /* ---- where the take holds each swara, against concert singers ---- */
  function renderInton() {
    const box = $('#s-rv-inton', root), note = $('#s-rv-inton-note', root), inton = measured(), byPc = new Map();
    rv.notes.filter(n => n.inRaga && n.end - n.start >= 0.15).forEach(n => { if (!byPc.has(n.pc)) byPc.set(n.pc, []); byPc.get(n.pc).push(n.dev); });
    if (!byPc.size) { box.innerHTML = ''; note.textContent = 'No swara was held long enough to place.'; return; }
    const pos = v => (50 + 50 * Math.max(-INTON_SPAN, Math.min(INTON_SPAN, v)) / INTON_SPAN).toFixed(1) + '%';
    const q = (a, p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
    box.innerHTML = raga.swaras.filter(sw => byPc.has(sw.pc)).map(sw => {
      const d = byPc.get(sw.pc).sort((a, b) => a - b), mid = q(d, 0.5), m = inton.get(sw.pc);
      const mine = d.length >= 3 ? '<span class="sing-int-mine" style="left:' + pos(q(d, 0.25)) + ';right:calc(100% - ' + pos(q(d, 0.75)) + ')"></span>' : '';
      const con = m ? '<span class="sing-int-con" style="left:' + pos(m.q25) + ';right:calc(100% - ' + pos(m.q75) + ')"></span><span class="sing-int-cmed" style="left:' + pos(m.median) + '"></span>' : '';
      const off = m && (mid < m.q25 || mid > m.q75);
      const say = 'you ' + signed(mid) + ' cents over ' + d.length + (d.length === 1 ? ' hold' : ' holds') + (m ? '; concert singers ' + signed(m.median) + ', middle half ' + signed(m.q25) + ' to ' + signed(m.q75) : '');
      return '<div class="sing-int-row' + (off ? ' off' : '') + '"><span class="sing-bar-lab">' + esc(sw.t) + '</span><span class="sing-int-track" title="' + esc(say) + '"><span class="sing-int-zero"></span>' + con + mine + '<span class="sing-int-you" style="left:' + pos(mid) + '"></span></span><span class="sing-int-val">' + signed(mid) + '</span><span class="sr-only">' + esc(say) + '</span></div>';
    }).join('');
    note.textContent = (inton.size ? 'The band is where concert singers hold each swara (the middle half of their held notes in 12 recordings of ' + raga.name + '), the tick their middle; the square is the middle of your holds, the line under it the middle half when there are three or more. ' : 'Concert measurements are shown for Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani; here, only your holds. ') + 'Cents from the equal-tempered swara above your Sa, ' + INTON_SPAN + ' either side. A guide to listen against, not a rule.';
  }
  rvCanvas.onclick = e => {
    if (!rv) return;
    const r = rvCanvas.getBoundingClientRect(), left = 52, t = (e.clientX - r.left - left) / (r.width - left - 8) * Math.max(rv.seconds, 1);
    let best = -1, gap = 1.5;
    rv.flags.forEach((f, i) => { const d = t < f.start ? f.start - t : t > f.end ? t - f.end : 0; if (d < gap) { gap = d; best = i; } });
    if (best >= 0) play(best);
    else if (audio.src) { audio.currentTime = Math.max(0, t); drawReview(); }
  };
  audio.ontimeupdate = () => drawReview();
  audio.onseeked = () => drawReview();

  const onResize = () => { drawNow(); drawReview(); };
  window.addEventListener('resize', onResize);
  drawNow(); listInton();
  return () => {
    alive = false; release(); window.removeEventListener('resize', onResize);
    if (retaking) retaking.done();
    timers.forEach(clearTimeout); timers = []; stopCue();
    if (worker) worker.terminate();
    audio.ontimeupdate = audio.onseeked = null;
    try { audio.pause(); } catch (e) { /* gone */ }
    audio.removeAttribute('src');
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  };
}
