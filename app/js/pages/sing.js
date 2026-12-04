/* Sing and see (v0.12): the singer's pitch drawn on the raga's swaras while they sing, measured in this browser and never
   uploaded or kept. The pitch follower and the held-note rule are the engine's (src/engine/pitch-track.js), the same rule the
   research measured on 120 concert recordings (docs/research/raga-conformance-coach.md, section 9): a note held 0.15 s or more
   on a swara the raga does not use is marked. Swaras sung in movement are not judged yet; the model for that is in research.
   The only thing that moves is the line, drawn by the voice across a fixed page of swaras, which turns when it is full.
   v0.12: where the raga's profile has measured intonation (concert singers' held swaras, data/raga-profiles.json), a small
   bar beside each swara shows the middle half of where they hold it, and the singer's own held swaras are listed against it. */
import { PitchFollower, medianSmooth, heldNotes, readHeld } from '/engine/pitch-track.js';
import { droneFor, audioNow, saHz, settings, setSetting, SA, stop as stopAudio } from '../audio.js';
import { pageHead, esc, $, ragaPicker } from '../ui.js';

const PAGE_SECONDS = 12;          // the width of one page of the line
const SPAN = [-500, 1700];        // cents shown around the octave the singer is in: mandra P to tara P
const HEARD = 0.004;              // RMS under which a frame is silence, whatever the tracker says

export function mount(root, meta) {
  const ragas = meta.ragas;
  let raga = ragas.find(r => r.id === (localStorage.getItem('vg-sing-raga') || 'mela65')) || ragas.find(r => r.id === 'mela65') || ragas[0];
  let alive = true, running = false, stream = null, node = null, src = null, sink = null, stopDrone = () => {}, raf = 0, lastDraw = 0;
  let follower = null, t0 = 0, page = 0, frames = [], heard = [], base = null, dirty = false, startedAt = 0;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.innerHTML = '<div class="wrap sing">' + pageHead({ title: 'Sing and see', lead: 'Sing with the drone and watch your pitch drawn across the raga’s swaras. A note you hold on a swara the raga does not use is marked as you sing. The sound stays in this browser: nothing is recorded or uploaded.' }) +
    '<div class="sing-bar"><div id="s-raga"></div>' +
    '<div class="sing-controls"><label class="lab">Sa <select id="s-sa" aria-label="Pitch of Sa">' + SA.map((s, i) => '<option value="' + i + '">' + s[0] + '</option>').join('') + '</select></label>' +
    '<label class="acct-check"><input type="checkbox" id="s-drone" checked> Drone, in earphones</label>' +
    '<button class="btn primary play" id="s-go">Start singing</button></div></div>' +
    '<p class="pr-err" id="s-err" role="alert"></p>' +
    '<figure class="sing-view"><canvas id="s-canvas" aria-label="Your pitch, drawn on the swaras of the raga"></canvas>' +
    '<figcaption class="hint" id="s-cap">Sing with the drone in earphones. A drone from a speaker reaches the microphone and the line goes wrong, so without earphones turn the drone off.</figcaption></figure>' +
    '<section class="sing-held" aria-live="polite"><h2>Held notes outside the raga</h2><div id="s-held"><p class="muted">None yet.</p></div>' +
    '<p class="muted">Only held notes are checked: a note held for 0.15 seconds or more, within 35 cents of a swara the raga does not use. Notes sung in movement, gamakas and phrases are not judged here yet, and a mark is a question to listen for, not a verdict.</p></section>' +
    '<section class="sing-held sing-inton" aria-live="polite"><h2>Where you hold the swaras</h2><div id="s-inton"></div></section></div>';

  const canvas = $('#s-canvas', root), ctx2d = canvas.getContext('2d');
  $('#s-sa', root).value = settings.sa;
  $('#s-sa', root).onchange = e => { setSetting('sa', +e.target.value); base = null; dirty = true; };
  ragaPicker($('#s-raga', root), ragas, raga.id, id => { raga = ragas.find(r => r.id === id); try { localStorage.setItem('vg-sing-raga', id); } catch (e) { /* not kept */ } dirty = true; drawNow(); listHeld(); listInton(); });

  const positions = () => raga.swaras.map(s => s.pc);
  const measured = () => new Map(((raga.intonation && raga.intonation.swaras) || []).map(v => [v.pc, v]));
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888';

  /* ---- the picture: a page of the line on the raga's swaras ---- */
  function size() {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr);
    ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w: r.width, h: r.height };
  }
  function drawNow() {
    const { w, h } = size(), lo = (base || 0) * 1200 + SPAN[0], hi = (base || 0) * 1200 + SPAN[1], left = 52;
    const y = c => h - 12 - (c - lo) / (hi - lo) * (h - 24), x = t => left + (t - page * PAGE_SECONDS) / PAGE_SECONDS * (w - left - 8);
    const fg = token('--fg'), line = token('--line'), line2 = token('--line-2'), muted = token('--muted'), bad = token('--bad');
    ctx2d.clearRect(0, 0, w, h);
    ctx2d.font = '500 13px "Hind Madurai", system-ui, sans-serif'; ctx2d.textBaseline = 'middle';
    const inRaga = new Set(positions()), inton = measured();
    for (let k = Math.ceil(lo / 100); k <= Math.floor(hi / 100); k++) {
      const pc = ((k % 12) + 12) % 12, on = inRaga.has(pc), yy = y(k * 100);
      ctx2d.strokeStyle = on ? line2 : line; ctx2d.lineWidth = on ? 1.2 : 1; ctx2d.setLineDash(on ? [] : [2, 4]);
      ctx2d.beginPath(); ctx2d.moveTo(left, yy); ctx2d.lineTo(w, yy); ctx2d.stroke();
      if (on) {
        const oct = Math.floor(k / 12) - (base || 0), label = raga.swaras.find(s => s.pc === pc).t;
        ctx2d.fillStyle = pc === 0 ? fg : muted;
        ctx2d.fillText(label + (oct < 0 ? '·' : oct > 0 ? '′' : ''), 6, yy);
        const m = inton.get(pc);   // concert singers' middle half, and their median, beside the swara
        if (m) {
          ctx2d.fillStyle = line2; ctx2d.fillRect(left - 9, y(k * 100 + m.q75), 4, Math.max(2, y(k * 100 + m.q25) - y(k * 100 + m.q75)));
          ctx2d.fillStyle = muted; ctx2d.fillRect(left - 12, y(k * 100 + m.median) - 1, 10, 2);
        }
      }
    }
    ctx2d.setLineDash([]);
    // held notes outside the raga, under the line
    for (const n of heard) {
      if (n.flag !== 'foreign' || n.end < page * PAGE_SECONDS) continue;
      ctx2d.fillStyle = bad; ctx2d.fillRect(x(n.start), y(n.cents) - 3, Math.max(3, x(n.end) - x(n.start)), 6);
      ctx2d.fillText(n.name, x(n.start), y(n.cents) - 13);
    }
    // the line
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
    // keep what is settled (older than the recent window), replace the rest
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
      const c = f.hz > 0 && rms > HEARD ? 1200 * Math.log2(f.hz / sa) : NaN;
      frames.push({ t: f.t, c });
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
    frames = []; heard = []; page = 0; base = null; startedAt = performance.now();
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
  }
  $('#s-go', root).onclick = () => { if (running) finish(); else { stopAudio(); start(); } };
  const onResize = () => drawNow();
  window.addEventListener('resize', onResize);
  drawNow(); listInton();
  return () => { alive = false; release(); window.removeEventListener('resize', onResize); };
}
