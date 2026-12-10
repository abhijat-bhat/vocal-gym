/* v0.12: accounts in a hosted libSQL database (server/hosted-db.js), and the app as Vercel serves it (api/index.js).
   A small server here speaks the database's HTTP protocol over an in-memory SQLite. Like the real one it opens a new connection for
   each call, so foreign keys are off until the caller turns them on. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { endpoint, hostedDb } from '../server/hosted-db.js';

const sqlite = new DatabaseSync(':memory:');
const TOKEN = 'a-token';
let calls = 0, down = false;
const enc = v => (v === null ? { type: 'null' } : typeof v === 'string' ? { type: 'text', value: v } : Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v });
const dec = a => (a.type === 'null' ? null : a.type === 'integer' ? BigInt(a.value) : a.value);
function step(r) {
  if (r.type === 'close') return { type: 'close' };
  if (r.type === 'sequence') { sqlite.exec(r.sql); return { type: 'sequence' }; }
  const st = sqlite.prepare(r.stmt.sql), args = (r.stmt.args || []).map(dec), cols = st.columns();
  if (cols.length) return { type: 'execute', result: { cols: cols.map(c => ({ name: c.name })), rows: st.all(...args).map(o => cols.map(c => enc(o[c.name]))), affected_row_count: 0, last_insert_rowid: null } };
  const x = st.run(...args);
  return { type: 'execute', result: { cols: [], rows: [], affected_row_count: Number(x.changes), last_insert_rowid: String(x.lastInsertRowid) } };
}
const remote = createServer((req, res) => {
  let body = '';
  req.on('data', d => { body += d; });
  req.on('end', () => {
    calls++;
    const answer = (status, o) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (down) return answer(502, { error: 'down' });
    if (req.url !== '/v2/pipeline' || req.headers.authorization !== 'Bearer ' + TOKEN) return answer(401, { error: 'no' });
    sqlite.exec('PRAGMA foreign_keys = OFF');
    answer(200, { baton: null, base_url: null, results: JSON.parse(body).requests.map(r => { try { return { type: 'ok', response: step(r) }; } catch (e) { return { type: 'error', error: { message: e.message } }; } }) });
  });
});

let app, base, url;
before(async () => {
  await new Promise(r => remote.listen(0, '127.0.0.1', r));
  url = 'http://127.0.0.1:' + remote.address().port;
  delete process.env.VG_DB; delete process.env.TURSO_DATABASE_URL;
  process.env.VERCEL = '1';
  const { default: handler } = await import('../api/index.js');
  app = createServer(handler);
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  base = 'http://127.0.0.1:' + app.address().port;
});
after(() => { app.close(); remote.close(); });

function client(ip) {
  let cookie = '';
  return async (path, body) => {
    const r = await fetch(base + path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, cookie && { Cookie: cookie }, ip && { 'X-Forwarded-For': ip }), body: JSON.stringify(body || {}) });
    const m = /vg_session=([^;]*)/.exec(r.headers.get('set-cookie') || ''); if (m) cookie = m[1] ? 'vg_session=' + m[1] : '';
    return { status: r.status, body: await r.json() };
  };
}
const PW = 'sa ri ga ma 123';

test('on Vercel with no database: the tools work, and accounts say they are not set up', async () => {
  assert.equal((await fetch(base + '/api/meta')).status, 200);
  assert.deepEqual(await (await fetch(base + '/api/auth/methods')).json(), { accounts: false, google: false, email: false, consoleCodes: { email: false } });
  const c = client();
  assert.equal((await c('/api/auth/me')).body.user, null);
  assert.equal((await c('/api/alankara', { raga: 'mela15', fam: 'triputa', L: 4 })).status, 200);
  const r = await c('/api/auth/register', { username: 'meera', password: PW });
  assert.equal(r.status, 503); assert.match(r.body.error, /not set up/);
});

test('a hosted database: accounts, practice, edits, voice and reviews, and all of it deleted with the account', async () => {
  process.env.TURSO_DATABASE_URL = url; process.env.TURSO_AUTH_TOKEN = TOKEN;
  const m = await (await fetch(base + '/api/auth/methods')).json();
  assert.equal(m.accounts, undefined); assert.equal(m.email, false, 'no console codes on Vercel');
  const c = client();
  let r = await c('/api/auth/register', { username: 'meera', displayName: 'Meera ಮೀರಾ', password: PW });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal((await c('/api/auth/me')).body.user.displayName, 'Meera ಮೀರಾ');
  assert.equal((await client()('/api/auth/register', { username: 'MEERA', password: PW })).status, 400);
  r = await c('/api/practice/routines/save', { name: 'Mornings', items: [{ kind: 'alankara', title: 'Slow', minutes: 5 }] });
  assert.equal(r.body.routine.name, 'Mornings'); assert.equal(typeof r.body.routine.id, 'number');
  assert.equal((await c('/api/practice/routines/delete', { id: 999 })).status, 400, 'nothing changed');
  const share = (await c('/api/practice/share', { id: r.body.routine.id })).body.code;
  assert.equal((await client()('/api/practice/shared', { code: share })).body.from, 'Meera ಮೀರಾ');
  const log = { clientId: 'client-0001', localDate: '2026-12-10', startedAt: '2026-12-10T01:00:00Z', endedAt: '2026-12-10T01:20:00Z', seconds: 1200, items: [], rating: null, notes: '' };
  assert.equal((await c('/api/practice/log', log)).body.duplicate, false);
  assert.equal((await c('/api/practice/log', log)).body.duplicate, true);
  r = await c('/api/practice/summary', { today: '2026-12-10' });
  assert.equal(r.body.todayMinutes, 20); assert.equal(r.body.streak.current, 1);
  const comp = '2017-12-vinayaka-ninnu-vinaa-hamsadhwani-adi';
  r = await c('/api/repertoire/edits/save', { comp, action: 'remove', key: 'b:0:0' });
  assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.edits.length, 1);
  r = await c('/api/repertoire/edits/restore', { comp, id: r.body.id, to: 'before' });
  assert.equal(r.body.edits.length, 2);
  assert.equal((await c('/api/repertoire/changes')).body.changes[0].latest, true);
  assert.equal((await c('/api/review/suggest', { raga: 'mela1', swaras: 'S R G M' })).status, 200);
  r = await c('/api/voice/save', { localDate: '2026-12-10', consent: 1, features: { stepsHeard: 3, hnr: 18.5 }, form: {}, context: {} });
  assert.equal(r.body.checks[0].features.hnr, 18.5);
  assert.equal((await c('/api/account/delete', { password: PW })).status, 200);
  for (const t of ['users', 'sessions', 'routines', 'routine_shares', 'logs', 'notation_edits', 'phrase_suggestions', 'voice_checks']) assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM ' + t).get().n, 0, t + ' is empty');
});

test('a sign-in code: guesses sent together share its five tries, and a right one works once', async () => {
  const { setTransport } = await import('../server/notify.js');
  let code; setTransport('email', (to, c) => { code = c; });
  const ask = async value => { assert.equal((await client()('/api/auth/code', { kind: 'email', value })).status, 200); };
  await ask('asha@example.com');
  const wrong = String((Number(code) + 1) % 1000000).padStart(6, '0');
  await Promise.all(Array.from({ length: 12 }, () => client()('/api/auth/code/check', { kind: 'email', value: 'asha@example.com', code: wrong })));
  assert.equal(sqlite.prepare("SELECT tries FROM login_codes WHERE value = 'asha@example.com'").get().tries, 5);
  assert.equal((await client()('/api/auth/code/check', { kind: 'email', value: 'asha@example.com', code })).status, 401);
  await ask('ravi@example.com');
  const both = await Promise.all([1, 2].map(() => client()('/api/auth/code/check', { kind: 'email', value: 'ravi@example.com', code })));
  assert.deepEqual(both.map(r => r.status).sort(), [200, 401]);
  setTransport('email', null);
});

test('failed logins are limited by the singer’s address, not the proxy’s', async () => {
  for (let i = 0; i < 20; i++) assert.equal((await client('203.0.113.9')('/api/auth/login', { username: 'nobody' + i, password: 'x' })).status, 401);
  assert.equal((await client('203.0.113.9')('/api/auth/login', { username: 'nobody', password: 'x' })).status, 429);
  assert.equal((await client('203.0.113.10')('/api/auth/login', { username: 'nobody', password: 'x' })).status, 401);
});

test('a database that is down is a 503 with no detail; addresses and values are checked', async t => {
  const said = []; t.mock.method(console, 'error', m => said.push(m));
  down = true;
  const r = await client()('/api/auth/login', { username: 'meera', password: PW });
  down = false;
  assert.equal(r.status, 503); assert.match(r.body.error, /could not be reached/); assert.match(said.join(), /502/);
  assert.equal(endpoint('libsql://a-b.turso.io'), 'https://a-b.turso.io/v2/pipeline');
  assert.throws(() => endpoint('http://example.com'), /must start with/); assert.throws(() => endpoint('nonsense'), /not an address/);
  const db = hostedDb(url, TOKEN), n = calls;
  await assert.rejects(db.prepare('SELECT ?').get(undefined), /cannot be bound/); assert.equal(calls, n);
  await assert.rejects(db.prepare('SELECT * FROM nowhere').all(), /no such table/);
  assert.deepEqual(await db.prepare('SELECT ? AS a, ? AS b, ? AS c, ? AS d').get(null, 7, 1.5, 'ಸ'), { a: null, b: 7, c: 1.5, d: 'ಸ' });
});
