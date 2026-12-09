/* End-to-end test of the web app in headless Chrome, driven over the DevTools protocol.
   Starts the server, opens every page, uses every preset and the main controls, plays audio,
   and fails on any script error or missing result. Needs Chrome or Edge; set CHROME to its path
   if it is not found. Run: npm run e2e */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
process.env.VG_AUTH_DEV = '1';   // v0.10: the page can read the confirmation code; never in production

const CANDIDATES = [
  process.env.CHROME,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'
].filter(Boolean);
const CHROME = CANDIDATES.find(p => existsSync(p));
if (!CHROME) { console.log('No Chrome or Edge found; set CHROME to run the end-to-end test. Skipping.'); process.exit(0); }

// never call Claude for real from a test: the inspire route answers 'not configured'
delete process.env.ANTHROPIC_API_KEY; delete process.env.ANTHROPIC_AUTH_TOKEN;
const server = createApp();
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const profile = mkdtempSync(join(tmpdir(), 'vg-e2e-'));
// v0.8.7: accounts go to a database of the test's own (opened on first use), never the real one
process.env.VG_DB = join(profile, 'e2e.db');
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + profile, '--window-size=1300,1000', 'about:blank']);
const wsUrl = await new Promise((resolve, reject) => {
  let buf = '';
  chrome.stderr.on('data', d => { buf += d; const m = buf.match(/DevTools listening on (ws:\/\/\S+)/); if (m) resolve(m[1]); });
  // some installs print nothing; the browser also writes its port and path to DevToolsActivePort in the profile
  const poll = setInterval(() => {
    try { const [port, path] = readFileSync(join(profile, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/); if (port && path) { clearInterval(poll); resolve('ws://127.0.0.1:' + port + path); } } catch (e) { /* not yet */ }
  }, 250);
  setTimeout(() => { clearInterval(poll); reject(new Error('Chrome did not start')); }, 30000);
});

/* ---- a minimal DevTools client ---- */
const browser = new WebSocket(wsUrl);
await new Promise(r => browser.addEventListener('open', r));
let id = 0; const pending = new Map(); const errors = [];
browser.addEventListener('message', ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception ? m.params.exceptionDetails.exception.description : m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map(a => a.value || a.description).join(' '));
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); browser.send(JSON.stringify({ id: i, method, params, sessionId })); });
const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const cmd = (m, p) => send(m, p, sessionId);
await cmd('Runtime.enable'); await cmd('Page.enable');

async function js(expr) {
  const r = await cmd('Runtime.evaluate', { expression: '(async () => { ' + expr + ' })()', awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error('In page: ' + (r.exceptionDetails.exception ? r.exceptionDetails.exception.description : r.exceptionDetails.text));
  return r.result.value;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(expr, what, ms = 8000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await js('return !!(' + expr + ')')) return; await sleep(100); }
  throw new Error('Timed out waiting for ' + what);
}
async function go(hash) { await js('location.hash = ' + JSON.stringify(hash)); await sleep(150); }
const click = sel => js('const el = document.querySelector(' + JSON.stringify(sel) + '); if (!el) throw new Error("no element ' + sel.replace(/"/g, '\\"') + '"); el.click();');
let steps = 0;
const step = async (name, fn) => { await fn(); steps++; console.log('  ✓ ' + name); };

try {
  await cmd('Page.navigate', { url: base + '/' });
  await until('document.querySelector("#hd-n .cell")', 'the home sample');

  console.log('home');
  await step('sample plays and the cursor moves', async () => {
    await click('#hd-play'); await until('document.querySelector("#hd-n .cell.now")', 'a lit cell', 4000);
    // the line draws itself in time, and only while the music plays
    await until('!document.querySelector(".th-kolam .kolam.idle") && parseFloat(document.querySelector(".th-kolam .k-line").style.strokeDasharray) > 0', 'the kolam following the music', 6000);
    await click('#hd-play');
    await until('!document.querySelector("#hd-play[data-playing]") && document.querySelector(".th-kolam .kolam.idle")', 'playback to stop, and the kolam at rest');
  });
  await step('glossary pop-up opens from a term', async () => { await click('.term[data-term="raga"]'); await until('!document.getElementById("pop").hidden', 'the pop-up'); await js('document.body.click()'); });

  await step('the Tools menu opens and leads to each of the five tools', async () => {
    for (const r of ['alankara', 'kalpana', 'korvai', 'melakarta', 'judge']) {
      await click('#navdrop'); await until('document.getElementById("navgroup").classList.contains("open")', 'the menu open');
      await click('#toolsmenu a[data-route="' + r + '"]'); await until('location.hash === "#/' + r + '" && document.getElementById("navdrop").classList.contains("current") && !document.getElementById("navgroup").classList.contains("open")', r + ' through the menu');
    }
    await go('#/');
  });

  console.log('alankara');
  await go('#/alankara'); await until('document.querySelector("#a-n .cell")', 'the alankara grid');
  await step('two new patterns, then step back to the sheet', async () => {
    await click('#a-new'); await until('document.getElementById("a-count").textContent === "New pattern 1 of 1"', 'pattern 1');
    await click('#a-new'); await until('document.getElementById("a-count").textContent === "New pattern 2 of 2"', 'pattern 2');
    await click('#a-prev'); await until('document.getElementById("a-count").textContent === "New pattern 1 of 2"', 'previous');
    await click('#a-sheet'); await until('document.getElementById("a-count").textContent.startsWith("Sheet pattern")', 'the sheet');
  });
  await step('every preset loads', async () => {
    const n = await js('return document.querySelectorAll("[data-preset]").length');
    for (let i = 0; i < n; i++) { await click('[data-preset="' + i + '"]'); await sleep(400); await until('document.querySelector("#a-n .cell") && !document.querySelector("#a-explain .notice")', 'preset ' + i); }
  });
  await step('speed, raga search and tala family', async () => {
    await click('#a-speed button[data-v="4"]'); await until('document.querySelector("#a-n .notation.dense")', 'third speed');
    await click('#a-raga .rpick-cur');
    await js('const i = document.querySelector("#a-raga input"); i.value = "hamsa"; i.dispatchEvent(new Event("input"));');
    await click('#a-raga .rpick-opt'); await until('document.getElementById("a-title").textContent.startsWith("Hamsadhwani")', 'Hamsadhwani');
    await js('const s = document.querySelector("#a-tala select"); s.value = "ata"; s.dispatchEvent(new Event("change"));');
    await until('document.getElementById("a-title").textContent.includes("Ata")', 'Ata tala');
  });
  await step('playback lights the grid', async () => {
    await click('#a-tr .play'); await until('document.querySelector("#a-n .cell.now")', 'a lit cell', 4000); await click('#a-tr .play');
  });

  console.log('kalpana');
  await go('#/kalpana'); await until('document.querySelector("#k-n .cell")', 'the kalpana grid');
  await step('every preset loads and lands where asked', async () => {
    const n = await js('return document.querySelectorAll("[data-preset]").length');
    for (let i = 0; i < n; i++) { await click('[data-preset="' + i + '"]'); await sleep(400); await until('document.querySelector("#k-n .cell.land")', 'preset ' + i); }
  });
  await step('new round, landing swara and ending', async () => {
    const before = await js('return document.getElementById("k-n").textContent');
    await click('#k-new'); await until('document.getElementById("k-n").textContent !== ' + JSON.stringify(before), 'a different round');
    await click('#k-land button[data-v="12"]'); await sleep(300);
    await click('#k-ending button[data-v="free"]'); await until('document.querySelector("#k-n .cell.land") || document.querySelector("#k-explain .notice")', 'a result or a reason');
  });
  await step('an impossible request explains itself', async () => {
    await click('#k-len button[data-v="0.5"]'); await click('#k-per button[data-v="1"]');
    await click('#k-start button[data-v="0"]'); await click('#k-land button[data-v="12"]');
    await sleep(300);
    await until('document.querySelector("#k-n .cell.land") || document.querySelector("#k-explain .notice")', 'a result or a reason');
  });

  console.log('korvai lab');
  await go('#/jathi'); await until('location.hash === "#/korvai" && document.querySelector("#kl-app .kl-lesson")', 'the old jathi route opens the lab');
  await step('every lesson draws a grid that lands, in three talas', async () => {
    for (const [fam, L] of [['triputa', '4'], ['ata', '5'], ['chapu', '7']]) {
      await js('const f = document.querySelector("#kl-app [data-fk=fam]"); f.value = "' + fam + '"; f.dispatchEvent(new Event("change"));');
      await js('const j = document.querySelector("#kl-app [data-fk=jati]"); j.value = "' + L + '"; j.dispatchEvent(new Event("change"));');
      const nl = await js('return document.querySelectorAll("#kl-app .kl-rail button").length');
      for (let i = 0; i < nl; i++) {
        await js('document.querySelectorAll("#kl-app .kl-rail button")[' + i + '].click()');
        await until('document.querySelector("#kl-app .kl-c") && !document.querySelector("#kl-app .kl-note.bad, #kl-app .kl-checks li.bad")', fam + L + ' lesson ' + (i + 1));
      }
    }
  });
  await step('build: every form lands; playback lights the grid', async () => {
    await click('#kl-app [data-mode="build"]');
    for (const f of ['mora', 'korvai', 'statements', 'progressive', 'chakradar', 'trikaala']) { await click('#kl-app [data-ck="form"] [data-v="' + f + '"]'); await until('document.querySelectorAll("#kl-app .kl-checks li.ok").length >= 2', 'form ' + f); }
    await click('#kl-app [data-ck="form"] [data-v="mora"]');
    await click('#kl-app .kl-play'); await until('document.querySelector("#kl-app .kl-c.now")', 'a lit cell', 4000); await click('#kl-app .kl-play');
  });
  await step('the lab’s rhythm opens on the kalpana page, sung', async () => {
    await click('#kl-app [data-ck="form"] [data-v="korvai"]'); await click('#kl-app .kl-kalpana');
    await until('location.hash === "#/kalpana" && !document.getElementById("k-rhythm").hidden && document.querySelector("#k-n .cell")', 'the kalpana page following the lab');
    await until('document.getElementById("k-explain").textContent.includes("korvai lab")', 'the summary names the lab');
    // v0.8.5: asking Claude without credentials explains itself and offers copy and paste
    await click('#k-rh-ask'); await until('/not configured/.test(document.getElementById("k-rh-status").textContent) && document.getElementById("k-rh-paste").open', 'the not-configured message');
    await click('#k-rh-prompt'); await until('document.getElementById("k-rh-ptext").value.includes("Arohana")', 'the prompt');
    await js('const n = (document.getElementById("k-rh-ptext").value.match(/^Phrase \\d+ \\(/gm) || []).length; document.getElementById("k-rh-ans").value = JSON.stringify({ idea: "falling runs", phrases: Array.from({ length: n }, (_, k) => ({ phrase: k + 1, swaras: k % 2 ? "P , M G , R S ," : "S R G , M , P D" })) });');
    await click('#k-rh-use'); await until('document.getElementById("k-explain").textContent.includes("suggested lines")', 'the pasted lines sung');
    await click('#k-rh-stop'); await until('document.getElementById("k-rhythm").hidden', 'stop following');
    await go('#/korvai'); await until('document.querySelector("#kl-app .kl-ex")', 'back in the lab');
  });
  await step('a korvai opens in the judge and passes', async () => {
    await click('#kl-app [data-ck="form"] [data-v="korvai"]'); await click('#kl-app .kl-check');
    await until('document.querySelector("#g-res .score-k") && document.getElementById("g-src").value.includes("Korvai lab")', 'the judge verdict');
  });

  console.log('melakartas');
  await step('the 72, a mela worked out, a deep link, the decoder and the builder', async () => {
    await go('#/melakarta/65');
    await until('document.querySelectorAll("#mx-app .mx-m").length === 72 && /65 · Mechakalyani/.test(document.querySelector("#mx-app .mx-detail").textContent)', 'mela 65 from the link');
    await click('#mx-app .mx-m[data-n="57"]'); await until('/an exception/.test(document.querySelector("#mx-app .mx-detail").textContent) && /Sihmendramadhyamam/.test(document.querySelector("#mx-app .mx-detail").textContent)', 'Simhendramadhyamam explained');
    await js('const q = document.getElementById("mx-q"); q.value = "Dhīraśaṅkarābharaṇam"; q.dispatchEvent(new Event("input"));');
    await until('document.querySelector("#mx-app .mx-findout .mx-go[data-n=\\"29\\"]")', 'the decoder finds 29');
    await click('#mx-app .mx-findout .mx-go[data-n="29"]'); await until('/29 · Dheerasankarabharanam/.test(document.querySelector("#mx-app .mx-detail").textContent)', 'mela 29');
    await click('#mx-app .mx-play'); await until('document.querySelector("#mx-app .mx-play[data-playing]")', 'the scale plays', 6000); await click('#mx-app .mx-play');
    await until('document.querySelector(".mw-bar") || getComputedStyle(document.querySelector(".mx-half")).display !== "none"', 'a wheel to turn, or the table');
  });

  console.log('jathi judge');
  await step('every example is judged; the short one shows fixes', async () => {
    await go('#/judge'); await until('document.querySelector("[data-ex=\\"adi\\"]")', 'the judge page');
    for (const ex of ['adi', 'short', 'chapu', 'speed']) {
      await click('[data-ex="' + ex + '"]'); await sleep(250); await until('document.querySelector("#g-res .score-k")', 'example ' + ex);
      if (ex === 'short') await until('document.querySelector("#g-res .fixes li")', 'the fixes');
    }
  });
  await step('typing an error marks the line', async () => {
    await js('const t = document.getElementById("g-src"); t.value = "tala: adi\\n{tha-dhi"; t.dispatchEvent(new Event("input"));');
    await until('document.querySelector("#g-res .errlist li") && document.querySelector("#g-gut .err")', 'the error list');
  });

  console.log('practice and accounts');
  await step('create an account, run a routine across two tools, log it, see the streak', async () => {
    await go('#/account'); await until('document.getElementById("ac-new")', 'the account page');
    await js('const f = (id, v) => { document.getElementById(id).value = v; }; f("ac-nu", "e2e_singer"); f("ac-nn", "E2E Singer"); f("ac-np", "pa da ni sa 123"); f("ac-np2", "pa da ni sa 123"); document.getElementById("ac-new").requestSubmit();');
    await until('location.hash === "#/practice" && document.querySelector("[data-start=\\"starter-quick\\"]")', 'the practice page with the starter routines');
    await until('document.getElementById("acctbtn").textContent === "E2E Singer"', 'the account button names the singer');
    await click('[data-start="starter-quick"]');
    await until('location.hash === "#/alankara" && !document.getElementById("sessionbar").hidden && /1 of 2/.test(document.getElementById("sessionbar").textContent)', 'the first tool, with the session bar');
    await sleep(1200);
    await until('/0:0[1-9]/.test(document.querySelector("#sessionbar .sb-time b").textContent)', 'the timer runs');
    await click('#sessionbar [data-sb="next"]'); await until('location.hash === "#/kalpana" && /2 of 2/.test(document.getElementById("sessionbar").textContent)', 'the second tool');
    await click('#sessionbar [data-sb="finish"]'); await until('location.hash === "#/practice/finish" && document.getElementById("pr-keep") && document.getElementById("sessionbar").hidden', 'the finish page');
    await click('[data-r="4"]'); await js('document.getElementById("pr-notes").value = "steady gamakas";'); await click('#pr-keep');
    await until('location.hash === "#/practice" && /steady gamakas/.test((document.getElementById("pr-logs") || {}).textContent || "")', 'the session in the log');
    await until('document.querySelector(".pr-stat .pr-big") && document.querySelector(".pr-stat .pr-big").textContent.trim() === "1"', 'a one-day streak');
  });
  await step('today is on the threshold: the streak, the note, and one Start', async () => {
    await go('#/'); await until('document.querySelector("#th-start")', 'the Start on the stone', 10000);
    await until('/steady gamakas/.test(document.querySelector(".th").textContent) && /streak/.test(document.querySelector("#th-slab").textContent) && !document.querySelector("#hd-play")', 'today, in place of the sample');
  });
  await step('sign in with a code by email: confirmed, and the same account after', async () => {
    await go('#/account'); await until('document.getElementById("ac-out")', 'the account page, logged in');
    await click('#ac-out'); await until('document.getElementById("acctbtn").textContent === "Log in"', 'logged out');
    await go('#/account'); await until('document.getElementById("ac-send")', 'the code form');
    if (await js('return !!document.querySelector(".ac-google");')) throw new Error('Google is offered with no client id');
    // a mistake is named, and nothing is sent
    await js('document.getElementById("ac-to").value = "not an address"; document.getElementById("ac-ask").requestSubmit();');
    await until('/does not look like an email/.test(document.getElementById("ac-aske").textContent)', 'the address refused');
    await js('document.getElementById("ac-to").value = "Asha.E2E@example.com"; document.getElementById("ac-ask").requestSubmit();');
    await until('document.getElementById("ac-check") && /as•••@example.com/.test(document.querySelector(".ac-sent").textContent)', 'the code step, with the address masked');
    await until('/Send again in/.test(document.getElementById("ac-again").textContent)', 'the wait before resending');
    const code = await js('return document.getElementById("ac-devcode").value;');
    await js('document.getElementById("ac-code").value = "' + (code === '000000' ? '000001' : '000000') + '"; document.getElementById("ac-check").requestSubmit();');
    await until('/wrong or has expired/.test(document.getElementById("ac-checke").textContent) && !document.getElementById("ac-confirm").disabled', 'the wrong code refused');
    await js('document.getElementById("ac-code").value = "' + code + '"; document.getElementById("ac-check").requestSubmit();');
    await until('location.hash === "#/practice" && document.getElementById("acctbtn").textContent !== "Log in"', 'signed in, on the practice page', 10000);
    // the account page lists the ways in, and another email can be added by confirming it
    await go('#/account'); await until('document.querySelector(".ac-ways li") && /asha.e2e@example.com/.test(document.querySelector(".ac-ways").textContent)', 'the ways in', 10000);
    await js('document.querySelector(".ac-add").open = true;');
    await js('const i = document.querySelector(".ac-add #ac-to"); i.value = "second.e2e@example.com"; document.querySelector(".ac-add #ac-ask").requestSubmit();');
    await until('document.querySelector(".ac-add #ac-devcode")', 'the second code', 10000);
    const c2 = await js('return document.querySelector(".ac-add #ac-devcode").value;');
    await js('document.querySelector(".ac-add #ac-code").value = "' + c2 + '"; document.querySelector(".ac-add #ac-check").requestSubmit();');
    await until('/second.e2e@example.com/.test(document.querySelector(".ac-ways").textContent)', 'the second email added', 10000);
    // no password yet: deleting asks for the username; here, set one and log out
    await click('#ac-out'); await until('document.getElementById("acctbtn").textContent === "Log in"', 'logged out again');
  });
  await step('log out, log back in, and the log is still there', async () => {
    await go('#/account'); await until('document.getElementById("ac-login")', 'the login form');
    await js('document.getElementById("ac-lu").value = "e2e_singer"; document.getElementById("ac-lp").value = "pa da ni sa 123"; document.getElementById("ac-login").requestSubmit();');
    await until('location.hash === "#/practice" && /steady gamakas/.test((document.getElementById("pr-logs") || {}).textContent || "")', 'the log after logging back in');
  });
  await step('the app is installable: a manifest with icons and a service worker', async () => {
    let ok = false;
    for (let k = 0; k < 40 && !ok; k++) { ok = await js('const r = await navigator.serviceWorker.getRegistration(); const m = await (await fetch("/manifest.webmanifest")).json(); const i = await fetch(m.icons[0].src); return !!(r && r.active) && m.display === "standalone" && m.icons.length >= 3 && i.ok;'); if (!ok) await sleep(150); }
    if (!ok) throw new Error('no active service worker, manifest or icon');
  });

  console.log('repertoire');
  await step('the list: all compositions, a type filter and a search', async () => {
    await click('#nav a[data-route="repertoire"]');
    await until('location.hash === "#/repertoire" && document.querySelectorAll(".rp-item").length >= 60', 'the repertoire list', 15000);
    await until('/^All 1[,.]?5\\d\\d compositions$/.test(document.getElementById("rp-count").textContent)', 'every composition counted');
    await click('#rp-types [data-type="Geetham"]');
    await until('/^[34]\\d compositions$/.test(document.getElementById("rp-count").textContent)', 'the geethams');
    await js('const q = document.getElementById("rp-q"); q.value = "vandhe madhavam"; q.dispatchEvent(new Event("input"));');
    await until('document.querySelectorAll(".rp-item").length === 1', 'one search result');
  });
  await step('a composition: the grid with sahitya, a section sung, a line looped', async () => {
    await click('.rp-item');
    await until('document.querySelector(".rp-line .rp-sw i") && document.querySelector(".rp-syl")', 'the notation with its sahitya', 10000);
    await click('#rp-tr .play'); await until('document.querySelector(".rp-sw i.now")', 'a lit swara', 20000); await click('#rp-tr .play');
    await until('!document.querySelector("#rp-tr .play[data-playing]")', 'playback to stop');
    await click('[data-loop$=":1"]'); await until('document.querySelector(".rp-line.sel .rp-sw i.now")', 'a lit swara in the looped line', 20000);
    await click('#rp-tr .play'); await until('!document.querySelector("#rp-tr .play[data-playing]")', 'the loop to stop');
  });
  await step('add it to a routine, and the routine opens it', async () => {
    await click('#rp-addr'); await until('document.getElementById("rp-rsel")', 'the routine picker');
    await js('document.getElementById("rp-rsel").value = "new";'); await click('#rp-radd');
    await until('!document.getElementById("rp-rsel")', 'the item added');
    await go('#/practice'); await until('document.querySelector(".pr-rt a[href^=\\"#/repertoire/\\"]")', 'the routine with its composition', 10000);
    await js('const a = Array.from(document.querySelectorAll(".pr-rt")).find(c => c.querySelector("a[href^=\\"#/repertoire/\\"]")); a.querySelector("[data-start]").click();');
    await until('location.hash.startsWith("#/repertoire/") && document.querySelector(".rp-line") && !document.getElementById("sessionbar").hidden', 'the composition, with the session bar', 10000);
    await click('#sessionbar [data-sb="finish"]'); await until('location.hash === "#/practice/finish"', 'the finish page');
    await click('#pr-keep'); await until('location.hash === "#/practice" && /Repertoire/.test((document.getElementById("pr-logs") || {}).textContent || "")', 'the repertoire session in the log', 10000);
  });

  await step('correct a line: the editor, the log, stepping through it and undoing', async () => {
    await go('#/repertoire'); await until('document.querySelectorAll(".rp-item").length >= 1', 'the list', 15000);
    await js('const q = document.getElementById("rp-q"); q.value = "vandhe madhavam"; q.dispatchEvent(new Event("input"));');
    await until('document.querySelectorAll(".rp-item").length === 1', 'one composition'); await click('.rp-item');
    await until('document.querySelector(".rp-line .rp-sw i")', 'the notation', 10000);
    await click('#rp-edit'); await until('document.querySelector(".rp-pen")', 'a pen beside each line');
    const flagBefore = await js('return document.querySelectorAll(".rp-mine").length;');
    if (flagBefore !== 0) throw new Error('a line is marked as edited before any edit');
    // the editor opens with the line, says what is wrong as you type, and shows the grid
    await click('.rp-pen'); await until('document.querySelector(".rp-edit .rp-edin") && document.querySelector(".rp-sylin")', 'the editor with a box for each syllable');
    const was = await js('return document.querySelector(".rp-edin").value;');
    await js('const i = document.querySelector(".rp-edin"); i.value = "S X"; i.dispatchEvent(new Event("input", { bubbles: true }));');
    await until('document.querySelector(".rp-edstat.bad") && document.querySelector(".rp-edin.bad")', 'the mistake pointed out');
    await js('document.querySelector(".rp-edsave").click();');
    await until('/not part of the notation/.test(document.querySelector(".rp-edstat").textContent) && !document.querySelector(".rp-mine")', 'nothing saved');
    // the site's marks are understood; the line is saved, marked and in the log
    await js('const i = document.querySelector(".rp-edin"); i.value = "‘N S’ , ,"; i.dispatchEvent(new Event("input", { bubbles: true })); document.getElementById("rp-ednote").value = "From the recording"; document.querySelector(".rp-edsave").click();');
    await until('document.querySelector(".rp-line .rp-mine") && !document.querySelector(".rp-edit")', 'the edited line', 10000);
    await until('document.querySelector(".rp-log") && /1 change by you/.test(document.querySelector(".rp-log summary").textContent)', 'the log of this composition');
    const lit = await js('return document.querySelector(".rp-line").textContent;');
    if (!/Ṇ/.test(lit) || !/Ṡ/.test(lit)) throw new Error('the new swaras are not on the page: ' + lit.slice(0, 60));
    // it is sung as edited
    await click('[data-loop$=":0"]'); await until('document.querySelector(".rp-line.sel .rp-sw i.now")', 'the edited line sung', 20000);
    await click('#rp-tr .play'); await until('!document.querySelector("#rp-tr .play[data-playing]")', 'the loop to stop');
    // a second change, then step back through the log
    await js('document.querySelectorAll(".rp-pen")[1].click();'); await until('document.querySelector(".rp-edit")', 'the second editor');
    await js('const i = document.querySelector(".rp-edin"); i.value = "S R G M"; i.dispatchEvent(new Event("input", { bubbles: true })); document.querySelector(".rp-edsave").click();');
    await until('/2 changes by you/.test(document.querySelector(".rp-log summary").textContent)', 'the second change', 10000);
    await js('document.querySelector(".rp-log").open = true;');
    await until('document.querySelector(".rp-stepnow") && /Change 2 of 2/.test(document.querySelector(".rp-stepnow").textContent)', 'the stepper at the newest');
    await click('#rp-older');
    await until('/Change 1 of 2/.test(document.querySelector(".rp-stepnow").textContent) && document.querySelector(".rp-line.rp-flash")', 'the earlier change, with its line lit');
    // the imported version is one switch away
    await js('Array.from(document.querySelectorAll("#rp-view button")).find(b => /imported/i.test(b.textContent)).click();');
    await until('!document.querySelector(".rp-mine") && document.querySelector(".rp-line .rp-sw i")', 'the imported version');
    await js('Array.from(document.querySelectorAll("#rp-view button")).find(b => /mine|my/i.test(b.textContent)).click();');
    await until('document.querySelectorAll(".rp-mine").length === 2', 'my version again');
    // the page of all changes, its filter and its way back to the line
    await go('#/repertoire/changes');
    await until('document.querySelectorAll("#rc-list .rp-chg").length === 2 && /From the recording/.test(document.getElementById("rc-list").textContent)', 'every change, with its note', 10000);
    await until('/^2 changes$/.test(document.getElementById("rc-count").textContent)', 'the count');
    await js('document.querySelector("#rc-what [data-what=\\"add\\"]").click();'); await until('/No changes match/.test(document.getElementById("rc-count").textContent)', 'the filter');
    await js('document.querySelector("#rc-what [data-what=\\"\\"]").click();'); await until('document.querySelectorAll("#rc-list .rp-chg").length === 2', 'the filter cleared');
    await js('document.querySelectorAll("#rc-list .rp-chg a.btn")[1].click();');
    await until('location.hash.includes("/change/") && document.querySelector(".rp-log[open]") && document.querySelector(".rp-chg.cur") && document.querySelector(".rp-line.rp-flash")', 'the composition at that change', 10000);
    // undo, in the log: a new entry, and the line is as imported again
    await js('document.querySelector(".rp-chg.cur [data-undo]").click();');
    await until('/3 changes by you/.test(document.querySelector(".rp-log summary").textContent) && document.querySelectorAll(".rp-mine").length === 1', 'the undo', 10000);
    const now = await js('return document.querySelector(".rp-line .rp-mine") ? "" : "gone";');
    if (now) throw new Error('the undone line lost its place: ' + was);
  });

  await step('sustains are written , and ; on the grid and in the editor, and still light as they sound', async () => {
    await go('#/repertoire/2021-07-kamalamanohari-jathiswaram-adi');
    await until('document.querySelector(".rp-line .rp-sw i")', 'the notation', 10000);
    const first = await js('return document.querySelector(".rp-line .rp-cells").textContent.replace(/\\s+/g, " ");');
    if (!/;/.test(first) || /,\s*,/.test(first)) throw new Error('sustains not written as , and ;: ' + first.slice(0, 80));
    await click('[data-loop$=":0"]');
    await until('document.querySelector(".rp-line.sel .rp-sw i.k.now")', 'a sustain lit as it sounds', 25000);
    await click('#rp-tr .play'); await until('!document.querySelector("#rp-tr .play[data-playing]")', 'the loop to stop');
    await click('#rp-edit'); await until('document.querySelector(".rp-pen")', 'a pen');
    await click('.rp-pen'); await until('document.querySelector(".rp-edin")', 'the editor');
    const typed = await js('return document.querySelector(".rp-edin").value;');
    if (!/;/.test(typed) || /,\s+,/.test(typed)) throw new Error('the editor does not write sustains so: ' + typed);
    await click('.rp-edno');
    await js('document.getElementById("rp-edit").click();');
  });
  await step('a line off the cycle says so, explains itself, and clears when corrected', async () => {
    await go('#/repertoire/2025-06-abhayambikayai-ashvaroodayai-yadhukula');
    await until('document.querySelector(".rp-off")', 'the tag on the line with an extra swara', 10000);
    const tags = await js('return Array.from(document.querySelectorAll(".rp-off")).map(b => b.textContent);');
    if (tags.join() !== '1 over') throw new Error('expected one tag, "1 over": ' + tags.join());
    await click('.rp-off');
    await until('document.querySelector(".rp-offnote") && /49 units/.test(document.querySelector(".rp-offnote").textContent) && /cell 2/.test(document.querySelector(".rp-offnote").textContent)', 'the note: how long, and where');
    await click('.rp-off'); await until('!document.querySelector(".rp-offnote")', 'the note to close');
    await click('.rp-off'); await until('document.querySelector(".rp-offnote")', 'the note again');
    await click('.rp-offnote button'); await until('document.querySelector(".rp-edit .rp-edin")', 'the editor on that line');
    await until('/1 over whole cycles of 12, first off at cell 2/.test(document.querySelector(".rp-edstat").textContent)', 'the editor saying the same');
    await js('const i = document.querySelectorAll(".rp-edin")[1]; i.value = "P M P D , S\' D P , P D D"; i.dispatchEvent(new Event("input", { bubbles: true }));');
    await until('/48 units: 4 whole cycles/.test(document.querySelector(".rp-edstat").textContent)', 'the editor seeing it fit');
    await js('document.querySelector(".rp-edsave").click();');
    await until('!document.querySelector(".rp-edit") && !document.querySelector(".rp-off") && document.querySelector(".rp-line .rp-mine")', 'the tag gone once corrected', 10000);
    // the imported version still shows it
    await js('Array.from(document.querySelectorAll("#rp-view button")).find(b => /imported/i.test(b.textContent)).click();');
    await until('document.querySelector(".rp-off")', 'the tag in the imported version');
  });

  await step('a confirmed slip is corrected; check octave offers a fix or correct as written; the editor states its rules and the raga\'s swaras', async () => {
    await go('#/repertoire/2021-08-mahaganapathim-nattai-adi');
    await until('document.querySelector(".rp-line[data-key=\\"b:1:2\\"] .rp-fixed")', 'the confirmed slip behind its fixed tag', 10000);
    if (await js('return !!document.querySelector(".rp-line[data-key=\\"b:1:2\\"] .rp-oct");')) throw new Error('the corrected line still asks about its octave');
    const tag = '.rp-line[data-key="b:0:3"]', before = await js('return document.querySelector(' + JSON.stringify(tag) + ').textContent;');
    await until('document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ') && document.querySelector(' + JSON.stringify(tag + ' .rp-octmark') + ')', 'the tag, and the swara it asks about');
    await click(tag + ' .rp-oct');
    await until('/stay as written/.test(document.querySelector(".rp-octnote").textContent) && document.querySelector(".rp-octnote [data-usefix]") && /far from the swaras/.test(document.querySelector(".rp-octnote").textContent)', 'the suggested fix and why');
    if (await js('return document.querySelector(' + JSON.stringify(tag) + ').textContent;') !== before) throw new Error('opening the note changed the line');
    await click(tag + ' .rp-oct'); await until('!document.querySelector(".rp-octnote")', 'the note to close');
    await click(tag + ' .rp-oct'); await until('document.querySelector(".rp-octnote [data-usefix]")', 'the note again');
    await click('.rp-octnote [data-usefix]');
    await until('document.querySelector(' + JSON.stringify(tag + ' .rp-mine') + ') && !document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ') && /1 change by you/.test(document.querySelector(".rp-log summary").textContent)', 'the fix taken, marked and logged', 10000);
    await js('document.querySelector(".rp-log").open = true;');
    await until('/Octave check: S to S/.test(document.querySelector(".rp-log").textContent)', 'the log saying what it was');
    // undone, the tag comes back
    await click('.rp-log [data-undo]');
    await until('document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ')', 'the tag back after undoing', 10000);
    // correct as written: the tag goes, the notation does not change, it survives a reload, and it can be asked again
    await click(tag + ' .rp-oct'); await until('document.querySelector(".rp-octnote [data-okfix]")', 'the choice to keep it');
    const swaras = 'return Array.from(document.querySelectorAll(' + JSON.stringify(tag + ' .rp-sw') + ')).map(x => x.textContent).join(" ");', asWritten = await js(swaras);
    await click('.rp-octnote [data-okfix]');
    await until('!document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ') && document.querySelector(' + JSON.stringify(tag + ' .rp-octok') + ')', 'the tag settled', 10000);
    if (await js(swaras) !== asWritten) throw new Error('marking it correct changed the notation');
    await js('location.reload();');
    await until('document.querySelector(' + JSON.stringify(tag + ' .rp-octok') + ') && !document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ')', 'still settled after a reload', 15000);
    await js('document.querySelector(".rp-log").open = true;');
    await until('/marked correct as written/.test(document.querySelector(".rp-log summary").textContent) && document.querySelector("[data-askok]")', 'in the log, with a way back');
    await click(tag + ' .rp-octok');
    await until('document.querySelector(' + JSON.stringify(tag + ' .rp-oct') + ') && !document.querySelector(' + JSON.stringify(tag + ' .rp-octok') + ')', 'asked again', 10000);
    // the editor: its rules in view, every mistake named, warnings that do not stop a save
    await click('#rp-edit'); await until('document.querySelector(".rp-pen")', 'the pens');
    await click('.rp-line[data-key="b:0:0"] .rp-pen'); await until('document.querySelector(".rp-edrules[open]") && /no digit/i.test(document.querySelector(".rp-edrules").textContent) && /you can write S R3 G3 M1 P D3 N3/.test(document.querySelector(".rp-edrules").textContent)', 'the notation rules, with this raga\'s swaras');
    const type = v => js('const i = document.querySelector(".rp-edin"); i.value = ' + JSON.stringify(v) + '; i.dispatchEvent(new Event("input", { bubbles: true }));');
    await type('S2 M3'); await until('/S has no variants/.test(document.querySelector(".rp-edstat").textContent) && /M1, M2/.test(document.querySelector(".rp-edstat").textContent) && document.querySelector(".rp-edin[aria-invalid]")', 'both mistakes named');
    await js('document.querySelector(".rp-edsave").click();'); await until('document.querySelector(".rp-edstat.bad")', 'the save refused');
    // a variant the raga does not have is refused; the raga's own go through, and notes beyond three octaves
    await type('R1 D1'); await until('/R1, D1 are not in/.test(document.querySelector(".rp-edstat").textContent) && document.querySelector(".rp-edin[aria-invalid]")', 'variants outside the raga refused');
    await type("R3''' N3.... G3 D3"); await until('!document.querySelector(".rp-edstat.bad") && !document.querySelector(".rp-edin[aria-invalid]") && document.querySelector(".rp-edgrid").textContent.includes("₃")', 'the raga\'s variants, and octaves past three, taken and drawn');
    await type("R' S S' D1"); await until('/D1 is not in/.test(document.querySelector(".rp-edstat").textContent)', 'one wrong variant among good swaras');
    await type("R' S S' D"); await until('/Check the octave/.test(document.querySelector(".rp-edwarn").textContent) && !document.querySelector(".rp-edstat.bad")', 'an octave warning, with no refusal');
    await click('[data-edfix]'); await until('document.querySelector(".rp-edin").value === "R\' S\' S\' D"', 'the suggestion in the box');
    // a line made shorter loses the syllables past its end, says so, and saves
    await js('const a = Array.from(document.querySelectorAll(".rp-edin")); a.slice(1).forEach(i => { i.value = ""; }); a[0].value = "S R"; a[0].dispatchEvent(new Event("input", { bubbles: true }));');
    await until('/will be dropped/.test(document.querySelector(".rp-edwarn").textContent)', 'the warning about syllables');
    await js('document.querySelector(".rp-edsave").click();');
    await until('!document.querySelector(".rp-edit") && document.querySelector(".rp-line[data-key=\\"b:0:0\\"] .rp-mine")', 'a shorter line saved', 10000);
    // notes past three octaves save, and are sung
    await click('.rp-line[data-key="b:0:1"] .rp-pen'); await until('document.querySelector(".rp-edit .rp-edin")', 'the editor again');
    await js('const a = Array.from(document.querySelectorAll(".rp-edin")); a.slice(1).forEach(i => { i.value = ""; }); a[0].value = "S S\'\' S\'\'\' S\'\'\'\' S.. S... S.... R3\'"; a[0].dispatchEvent(new Event("input", { bubbles: true }));');
    await until('!document.querySelector(".rp-edstat.bad")', 'far octaves accepted');
    await js('document.querySelector(".rp-edsave").click();');
    await until('!document.querySelector(".rp-edit") && document.querySelector(".rp-line[data-key=\\"b:0:1\\"] .rp-mine")', 'far octaves saved', 10000);
    await click('.rp-line[data-key="b:0:1"] .rp-loop');
    await until('document.querySelector(".rp-line[data-key=\\"b:0:1\\"] .rp-sw i.now")', 'far octaves sung', 20000);
    await click('#rp-tr .play'); await until('!document.querySelector("#rp-tr .play[data-playing]")', 'the loop to stop');
  });

  await step('chords for an accompanist: only the raga’s, above the swaras, renamed when Sa changes', async () => {
    await go('#/repertoire/2023-12-adikondar-mayamalavagowlam-adi');
    await until('document.querySelector(".rp-line .rp-sw i") && document.getElementById("rp-chords")', 'the composition', 10000);
    const setSa = i => js('const s = document.querySelector("#rp-tr .t-sa"); s.value = "' + i + '"; s.dispatchEvent(new Event("change", { bubbles: true }));');
    await setSa(0);
    await click('#rp-chords');
    await until('document.querySelectorAll(".rp-ch[data-sec]").length > 20 && document.querySelector(".rp-ch[data-sec]").textContent === "Csus4" && /D♭ · E/.test(document.getElementById("rp-chordset").textContent)', 'the chords in C, and the raga’s own');
    if (await js('return Array.from(document.querySelectorAll(".rp-ch[data-sec]")).some(e => /^(G|Dm|Am|F)$/.test(e.textContent));')) throw new Error('a chord outside Mayamalavagowla');
    await setSa(2);
    await until('document.querySelector(".rp-ch[data-sec]").textContent === "Dsus4" && /E♭ · F♯/.test(document.getElementById("rp-chordset").textContent)', 'the chords in D, spelled by their swaras');
    const many = await js('return document.querySelectorAll(".rp-ch[data-sec]").length;');
    await click('#rp-chper [data-v="cycle"]');
    await until('document.querySelectorAll(".rp-ch[data-sec]").length < ' + many + ' && document.querySelector(".rp-ch[data-sec]").textContent.startsWith("D")', 'fewer changes, one a cycle');
    // the piano, rendered offline: it sounds, at the pitch asked for, without clipping
    const heard = await js(`
      const m = await import('/js/audio.js'), sr = 44100, out = {};
      for (const voice of ['piano']) {
        const ac = new OfflineAudioContext(1, sr * 2.5, sr), f = m.saHz() / 2;
        await m.warmChords(ac, voice, [f]);
        m.chordsPlay(ac, ac.destination, voice, [{ t: 0.05, d: 2, p: [-12], again: false }]);
        const d = (await ac.startRendering()).getChannelData(0), w = d.subarray(sr * 0.6, sr * 1.1);
        let peak = 0; for (const x of d) peak = Math.max(peak, Math.abs(x));
        // normalized autocorrelation; the first peak within 10% of the highest (no octave error), refined by a parabola
        const lo = Math.floor(sr / 1000), hi = Math.ceil(sr / 60), r = [];
        for (let L = lo - 1; L <= hi + 1; L++) { let c = 0, n0 = 0, n1 = 0; for (let i = 0; i + L < w.length; i++) { c += w[i] * w[i + L]; n0 += w[i] * w[i]; n1 += w[i + L] * w[i + L]; } r[L] = c / (Math.sqrt(n0 * n1) || 1); }
        let top = 0; for (let L = lo; L <= hi; L++) top = Math.max(top, r[L]);
        let lag = 0; for (let L = lo; L <= hi && !lag; L++) if (r[L] >= 0.9 * top && r[L] >= r[L - 1] && r[L] >= r[L + 1]) lag = L + 0.5 * (r[L - 1] - r[L + 1]) / (r[L - 1] - 2 * r[L] + r[L + 1] || 1);
        out[voice] = { peak, hz: sr / lag, want: f };
      }
      // the volume: half the level is half the peak, and none is silence
      const peakAt = async level => { const ac = new OfflineAudioContext(1, sr, sr); await m.warmChords(ac, 'piano', [m.saHz() / 2]); m.chordsPlay(ac, ac.destination, 'piano', [{ t: 0.05, d: 0.8, p: [-12], again: false }], level); const d = (await ac.startRendering()).getChannelData(0); let p = 0; for (const x of d) p = Math.max(p, Math.abs(x)); return p; };
      out.levels = [await peakAt(1), await peakAt(0.5), await peakAt(0)];
      return out;`);
    if (Math.abs(heard.levels[1] / heard.levels[0] - 0.5) > 0.02 || heard.levels[2] !== 0) throw new Error('the piano volume: ' + heard.levels.join(', '));
    for (const v of ['piano']) {
      const h = heard[v];
      if (!(h.peak > 0.02 && h.peak < 1)) throw new Error(v + ' level ' + h.peak);
      if (Math.abs(1200 * Math.log2(h.hz / h.want)) > 30) throw new Error(v + ' sounds at ' + h.hz.toFixed(1) + ' Hz, not ' + h.want.toFixed(1));
    }
    // a looped line with the chords on the piano: the player starts and lights the swaras; silent stays silent
    // the volume shows with the piano and hides when silent; it is kept on the device
    await click('#rp-chsnd [data-v="off"]');
    await until('document.getElementById("rp-chvolbox").hidden', 'no volume when silent');
    await click('#rp-chsnd [data-v="piano"]');
    await until('!document.getElementById("rp-chvolbox").hidden && /100%/.test(document.getElementById("rp-chvol-v").textContent)', 'the piano volume at 100%');
    await js('const r = document.getElementById("rp-chvol"); r.value = "60"; r.dispatchEvent(new Event("input")); r.dispatchEvent(new Event("change"));');
    await until('/60%/.test(document.getElementById("rp-chvol-v").textContent) && localStorage.getItem("vg-chord-vol") === "60"', 'the volume set and kept');
    for (const v of ['piano']) {
      await click('#rp-chsnd [data-v="' + v + '"]');
      await click('.rp-line[data-s="0"][data-l="0"] .rp-loop');
      await until('document.querySelector("#rp-tr .play[data-playing]") && document.querySelector(".rp-line.sel .rp-sw i.now")', 'the line with the chords on ' + v, 20000);
      // louder while it plays, without stopping it
      await js('const r = document.getElementById("rp-chvol"); r.value = "120"; r.dispatchEvent(new Event("input"));');
      await until('/120%/.test(document.getElementById("rp-chvol-v").textContent) && document.querySelector("#rp-tr .play[data-playing]")', 'the volume changed while playing');
      await click('#rp-tr .play'); await until('!document.querySelector("#rp-tr .play[data-playing]")', 'the loop to stop');
    }
    await setSa(0);
    await click('#rp-chords');
    await until('!document.querySelector(".rp-ch")', 'the chords hidden again');
  });

  await step('a lesson from a book: its source, why this notation was chosen, and a post that gave way', async () => {
    await go('#/repertoire/lesson-gurukulam-vani-veena-pustaka-pani-hindolam');
    await until('document.querySelector(".rp-line .rp-sw i") && /Geetham notes/.test(document.querySelector(".rp-head").textContent)', 'a new lesson, with its source', 10000);
    await go('#/repertoire/2021-01-bhairavi-shreeramachandra-dhruva-geetham');
    await until('document.querySelector(".rp-compared") && document.querySelector(".rp-compared tr.used") && /Geetham notes/.test(document.querySelector(".rp-head").textContent)', 'the notation chosen, and why', 10000);
    await click('.rp-compared summary');
    await until('document.querySelector(".rp-compared[open]") && document.querySelectorAll(".rp-compared tbody tr").length === 2', 'the versions compared');
    // a geetham's meaning: its own card and a place in the sections, also where the site's notation is used
    await go('#/repertoire/2020-12-geetham-janakasutha-saveri-roopakam');
    await until('document.querySelector("#rp-meaning") && /kumkum/.test(document.querySelector("#rp-meaning").textContent) && /Geetham notes/.test(document.querySelector("#rp-meaning .card-sub").textContent)', 'the meaning, credited to its book', 10000);
    await until('document.querySelector("#rp-secnav [data-meaning]")', 'Meaning among the sections');
    await click('#rp-secnav [data-meaning]');
    await click('#rp-meaning .rp-words summary');
    await until('document.querySelector("#rp-meaning .rp-words[open] .rp-lyrics") && document.documentElement.scrollWidth <= innerWidth', 'the word to word meaning, in the page');
    await go('#/repertoire/2020-09-alankaras');
    await until('!document.querySelector(".rp-line") && /No composition/.test(document.body.textContent)', 'an alankara gone from the repertoire', 10000);
    await go('#/repertoire/2020-12-pillari-geethams-malahari-purandaradaasa');
    await until('document.querySelector(".rp-line .rp-sw i") && /Sri Gananatha/.test(document.querySelector(".rp-head h1").textContent)', 'the gathered post, leading to its first lesson', 10000);
  });

  console.log('voice check, phrase review, a routine assigned');
  await step('Voice Check: no recording without consent, then the whole probe on a test signal, and the numbers kept', async () => {
    await js('await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "phase_one", displayName: "Phase One", password: "sa ri ga ma pa 1" }), credentials: "include" }); localStorage.setItem("vg-vc-fast", "0.4"); location.reload();');
    await sleep(1500);
    await go('#/voice'); await until('document.getElementById("vc-start")', 'the consent', 10000);
    await js('document.getElementById("vc-start").click();');
    await until('/Tick the box/.test(document.getElementById("vc-err").textContent)', 'consent is asked for');
    await js('const ac = new AudioContext(); await ac.resume(); const dest = ac.createMediaStreamDestination(), o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0.25; o.type = "sawtooth"; o.frequency.value = 220; o.connect(g).connect(dest); o.start(); navigator.mediaDevices.getUserMedia = async () => { const d = ac.createMediaStreamDestination(); g.connect(d); return d.stream; }; document.getElementById("vc-agree").checked = true; document.getElementById("vc-start").click();');
    await until('document.getElementById("vc-title")', 'the first step', 10000);
    await until('document.getElementById("vc-form")', 'the short form', 70000);
    await js('document.querySelector("[data-q=tired][data-v=\'1\']").click(); document.getElementById("vc-pain").checked = true; document.getElementById("vc-form").requestSubmit();');
    await until('document.querySelector(".vc-today") && document.querySelector(".vc-refer")', 'the numbers, and the referral', 15000);
    await js('localStorage.removeItem("vg-vc-fast");');
  });
  await step('Sing and see: a test voice sings Sa, then holds M1 in Kalyani; the held M1 is marked, and its Sa set against the concert range', async () => {
    await js('localStorage.setItem("vg-sing-raga", "mela65");');
    await go('#/sing'); await until('document.getElementById("s-canvas") && document.getElementById("s-go")', 'the page', 10000);
    // Sa is the player's C (261.63 Hz) unless changed; the voice holds Sa for 0.8 s, then M1 (5 semitones up)
    await js('const sa = [261.63,277.18,293.66,311.13,329.63,349.23,369.99,392,415.3,440,466.16,493.88][JSON.parse(localStorage.getItem("vg-sound") || "{}").sa || 0]; const ac = new AudioContext(); await ac.resume(); let calls = 0; navigator.mediaDevices.getUserMedia = async () => { const d = ac.createMediaStreamDestination(), o = ac.createOscillator(), g = ac.createGain(); g.gain.value = 0.25; o.type = "sawtooth"; if (calls++ === 0) { o.frequency.setValueAtTime(sa, ac.currentTime); o.frequency.setValueAtTime(sa * Math.pow(2, 5 / 12), ac.currentTime + 0.8); } else o.frequency.value = sa * Math.pow(2, 5 / 12); o.connect(g).connect(d); o.start(); return d.stream; }; document.getElementById("s-drone").checked = false; document.getElementById("s-go").click();');
    await until('/Listening/.test(document.getElementById("s-cap").textContent)', 'listening');
    await until('/M1, held/.test(document.getElementById("s-held").textContent)', 'the held M1 marked', 10000);
    await until('/concert singers/.test(document.getElementById("s-inton").textContent) && /middle half|than most/.test(document.getElementById("s-inton").textContent)', 'the held Sa set against where concert singers hold it', 10000);
    await js('await new Promise(r => setTimeout(r, 3500)); document.getElementById("s-go").click();');
    await until('/Stopped/.test(document.getElementById("s-cap").textContent)', 'stopped');
    // v0.12: the whole take is read back: its fit to the raga, the held M1 as a moment to hear again, the swaras' shares
    await until('/% of your singing sits on .*kalyani/i.test(document.getElementById("s-rv-sum").textContent)', 'the take reviewed', 30000);
    await until('/M1/.test(document.getElementById("s-rv-flags").textContent) && document.querySelector("#s-rv-flags [data-i]") && document.querySelectorAll("#s-rv-swaras .sing-bar-row.off").length >= 1', 'the held M1 listed, and marked outside the raga', 10000);
    await js('document.querySelector("#s-rv-flags [data-i]").click();');
    await until('document.querySelector("#s-rv-flags li[aria-current]")', 'a moment chosen to hear again');
    await until('!document.getElementById("s-rv-act").hidden && document.querySelectorAll("#s-rv-inton .sing-int-row").length >= 1', 'practice at the moment offered, and the held swaras set against concert singers');
    await js('document.getElementById("s-rv-hear").click();');
    await until('/what you sang, M1/.test(document.getElementById("s-rv-out").textContent)', 'the difference played: what was sung, then the raga’s swaras');
    await js('document.getElementById("s-rv-again").click();');
    await until('/M1 held again/.test(document.getElementById("s-rv-out").textContent) && !document.getElementById("s-rv-rfig").hidden', 'a retake heard and read with the same rule (the test voice holds M1 again)', 20000).catch(async e => { console.log('retake said: ' + await js('return document.getElementById("s-rv-out").textContent')); throw e; });
  });
  await step('phrase review: hear a phrase, give a verdict, and a suggestion is read as the file reads it', async () => {
    await go('#/review/begada'); await until('document.querySelector(".rv-ph")', 'the phrases', 15000);
    await js('document.querySelector(".rv-ph [data-v=right]").click();');
    await until('document.querySelector(".rv-ph [data-v=right][aria-pressed=true]")', 'the verdict kept');
    await js('document.getElementById("rv-sw").value = "S X"; document.getElementById("rv-sug").requestSubmit();');
    await until('/is not a swara/.test(document.getElementById("rv-se").textContent)', 'the mistake named');
    await js('document.getElementById("rv-sw").value = "S G R G M"; document.getElementById("rv-sug").requestSubmit();');
    await until('document.querySelector(".rv-mine")', 'the suggestion kept', 10000);
  });
  await step('a teacher assigns a routine by link, and a student adds their own copy', async () => {
    const id = await js('const r = await fetch("/api/practice/routines/save", { method: "POST", headers: { "content-type": "application/json" }, credentials: "include", body: JSON.stringify({ name: "Week one", items: [{ kind: "alankara", title: "Sheet alankaras", minutes: 10 }] }) }); return (await r.json()).routine.id;');
    await go('#/practice'); await until('document.querySelector("[data-assign=\'' + id + '\']")', 'Assign to students', 10000);
    await js('document.querySelector("[data-assign=\'' + id + '\']").click();');
    await until('document.querySelector(".pr-assign input")', 'the link');
    const link = await js('return document.querySelector(".pr-assign input").value;'), code = link.split('/').pop();
    await js('await fetch("/api/auth/logout", { method: "POST", credentials: "include" }); await fetch("/api/auth/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "phase_student", displayName: "Student", password: "sa ri ga ma pa 1" }), credentials: "include" }); location.hash = "#/practice/take/' + code + '"; location.reload();');
    await sleep(1500);
    await until('document.getElementById("pr-take") && /Phase One/.test(document.getElementById("main").textContent)', 'the routine and who sent it', 15000);
    await js('document.getElementById("pr-take").click();');
    await until('location.hash === "#/practice" && /Week one, from Phase One/.test(document.getElementById("main").textContent)', 'their own copy', 15000);
    await js('await fetch("/api/auth/logout", { method: "POST", credentials: "include" }); location.hash = "#/"; location.reload();');
    await sleep(1500);
  });

  console.log('learn');
  await step('deep link to a term', async () => { await go('#/learn/teermanam'); await until('document.getElementById("t-teermanam")', 'the teermanam entry'); });

  if (errors.length) throw new Error('Script errors in the page:\n  ' + errors.join('\n  '));
  console.log('End-to-end test passed (' + steps + ' steps)');
} catch (e) {
  console.error('End-to-end test FAILED: ' + e.message);
  try { console.error('On ' + await js('return location.hash + ": " + document.getElementById("main").innerText.slice(0, 600)')); } catch (x) { /* the page is gone */ }
  if (errors.length) console.error('Page errors:\n  ' + errors.join('\n  '));
  process.exitCode = 1;
} finally {
  try { browser.close(); } catch (e) { /* closed */ }
  chrome.kill();
  server.close();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch (e) { /* Chrome may still hold files */ }
}
