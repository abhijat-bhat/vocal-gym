/* Vocal Gym server · the accounts database on a host with no lasting disk (v0.12)
   A serverless host such as Vercel throws away any file the server writes, so there the same SQLite tables live in a
   hosted libSQL database (Turso), reached over HTTPS with its JSON protocol ("Hrana over HTTP", version 2: POST
   <url>/v2/pipeline). No package to install. It answers like node:sqlite's prepare().get, .all and .run, as promises,
   which is why the server awaits every statement. */
export class HostedDbError extends Error {}

const encode = v => {
  if (v === null) return { type: 'null' };
  if (typeof v === 'string') return { type: 'text', value: v };
  if (typeof v === 'number' && Number.isFinite(v)) return Number.isSafeInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  throw new TypeError('A value of type ' + typeof v + ' cannot be bound to a statement.');
};
const decode = v => (v.type === 'null' ? null : v.type === 'integer' ? Number(v.value) : v.value);

/* url: libsql://… or https://…; plain http only for a database on this machine */
export function endpoint(url) {
  let u;
  try { u = new URL(String(url).trim().replace(/^libsql:/i, 'https:')); } catch { throw new HostedDbError('TURSO_DATABASE_URL is not an address.'); }
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname))) throw new HostedDbError('TURSO_DATABASE_URL must start with libsql:// or https://.');
  return u.origin + '/v2/pipeline';
}

export function hostedDb(url, token) {
  const to = endpoint(url), headers = Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + String(token).trim() } : {});
  /* the requests run in order on one connection, which then closes; → the last one's result */
  async function pipeline(request) {
    // foreign keys are a setting of the connection, and each call has its own: without it, deleting a user would leave their rows
    const requests = [{ type: 'execute', stmt: { sql: 'PRAGMA foreign_keys = ON', want_rows: false } }, request, { type: 'close' }];
    let res, body;
    try {
      res = await fetch(to, { method: 'POST', headers, body: JSON.stringify({ baton: null, requests }), signal: AbortSignal.timeout(15000) });
      body = await res.json();
    } catch (e) { throw new HostedDbError('The database did not answer' + (res ? ' properly (' + res.status + ')' : '') + ': ' + e.message); }
    if (!res.ok || !Array.isArray(body.results)) throw new HostedDbError('The database answered ' + res.status + '.');
    for (const r of body.results.slice(0, 2)) if (r.type !== 'ok') throw new Error('SQL: ' + ((r.error && r.error.message) || 'failed'));
    return body.results[1].response.result;
  }
  const execute = (sql, args, rows) => pipeline({ type: 'execute', stmt: { sql, args: args.map(encode), want_rows: rows } });
  async function all(sql, args) {
    const r = await execute(sql, args, true);
    return r.rows.map(row => Object.fromEntries(row.map((v, i) => [r.cols[i].name, decode(v)])));
  }
  return {
    exec: async sql => { await pipeline({ type: 'sequence', sql }); },
    prepare: sql => ({
      all: (...args) => all(sql, args),
      get: async (...args) => (await all(sql, args))[0],
      run: async (...args) => { const r = await execute(sql, args, false); return { changes: r.affected_row_count, lastInsertRowid: r.last_insert_rowid == null ? 0 : Number(r.last_insert_rowid) }; }
    })
  };
}
