/* Vocal Gym server · the database (v0.8.7)
   One SQLite file on this machine, through Node's built-in node:sqlite (Node 22.13 or later; no package to
   install). The file is var/vocal-gym.db, or VG_DB to put it elsewhere (VG_DB=:memory: keeps nothing).
   It opens on first use, so the rest of the server runs on older Node versions with accounts unavailable.
   Tables: users, sessions (login tokens, stored hashed), routines (a user's practice routines) and logs
   (finished practice sessions); v0.9.1: notation_edits (a singer's corrections to the repertoire, server/edits.js); v0.9.5: octave_ok (octave questions a singer has settled as correct as written); v0.10: identities and login_codes (signing in with Google, or with an email or phone and a code, server/signin.js).
   v0.11: voice_checks (a singer's daily numbers, server/voice-check.js), phrase_reviews and phrase_suggestions (server/review.js).
   Foreign keys cascade, so deleting a user deletes everything of theirs.
   v0.12: on a host with no lasting disk (Vercel) the same tables live in a hosted libSQL database, named by TURSO_DATABASE_URL and
   TURSO_AUTH_TOKEN (server/hosted-db.js). It answers in promises, so every statement is awaited, here and everywhere. */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hostedDb, HostedDbError } from './hosted-db.js';

export class Unavailable extends Error {}
const DEFAULT_FILE = fileURLToPath(new URL('../var/vocal-gym.db', import.meta.url));
const SCHEMA = `
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  pass TEXT NOT NULL,
  daily_goal_min INTEGER NOT NULL DEFAULT 20,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS routines (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  items TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS routines_user ON routines(user_id);
CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  routine_id INTEGER,
  routine_name TEXT NOT NULL,
  local_date TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT NOT NULL,
  seconds INTEGER NOT NULL,
  items TEXT NOT NULL,
  rating INTEGER,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  UNIQUE (user_id, client_id)
);
CREATE INDEX IF NOT EXISTS logs_user_date ON logs(user_id, local_date);
CREATE TABLE IF NOT EXISTS notation_edits (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comp TEXT NOT NULL,
  line_key TEXT NOT NULL,
  action TEXT NOT NULL,
  section INTEGER NOT NULL,
  line INTEGER,
  anchor TEXT,
  base TEXT,
  before TEXT,
  after TEXT,
  note TEXT NOT NULL DEFAULT '',
  revert_of INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS notation_edits_comp ON notation_edits(user_id, comp, line_key, id);
CREATE TABLE IF NOT EXISTS identities (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  label TEXT,
  created_at TEXT NOT NULL,
  PRIMARY KEY (kind, value)
);
CREATE INDEX IF NOT EXISTS identities_user ON identities(user_id);
CREATE TABLE IF NOT EXISTS login_codes (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  salt TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  consumed INTEGER NOT NULL DEFAULT 0,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS login_codes_to ON login_codes(kind, value, created_at);
CREATE TABLE IF NOT EXISTS routine_shares (
  code TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  routine_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  items TEXT NOT NULL,
  taken INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, routine_id)
);
CREATE TABLE IF NOT EXISTS voice_checks (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  local_date TEXT NOT NULL,
  features TEXT NOT NULL,
  form TEXT NOT NULL,
  context TEXT NOT NULL,
  consent_version INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, local_date)
);
CREATE TABLE IF NOT EXISTS phrase_reviews (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raga TEXT NOT NULL,
  phrase_id TEXT NOT NULL,
  swaras TEXT NOT NULL,
  verdict TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, raga, phrase_id)
);
CREATE TABLE IF NOT EXISTS phrase_suggestions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  raga TEXT NOT NULL,
  swaras TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS octave_ok (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comp TEXT NOT NULL,
  line TEXT NOT NULL,
  fix TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (user_id, comp, line, fix)
);
INSERT OR IGNORE INTO meta (key, value) VALUES ('schema', '1');
`;

/* where accounts are kept: VG_DB's file, a hosted database, this machine's own file, or nowhere (on Vercel with no database set up:
   a file there would vanish, and the singer's log with it) */
export const storage = () => (process.env.VG_DB ? 'file' : process.env.TURSO_DATABASE_URL ? 'hosted' : process.env.VERCEL ? null : 'file');

let db = null, opening = null;
/* the open database (opened, and its tables created, on first use) */
export async function getDb() {
  if (db) return db;
  if (!opening) opening = (async () => {
    const where = storage();
    if (!where) throw new Unavailable('Accounts are not set up on this server yet. Everything that needs no account still works.');
    if (where === 'hosted') {
      const d = reachable(hostedDb(process.env.TURSO_DATABASE_URL, process.env.TURSO_AUTH_TOKEN));
      await d.exec(SCHEMA);
      db = d;
      return d;
    }
    let DatabaseSync;
    try { ({ DatabaseSync } = await import('node:sqlite')); } catch (e) {
      throw new Unavailable('Accounts need Node 22.13 or later (for its built-in SQLite); this server runs Node ' + process.version + '.');
    }
    const file = process.env.VG_DB || DEFAULT_FILE;
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    const d = new DatabaseSync(file);
    if (file !== ':memory:') d.exec('PRAGMA journal_mode = WAL;');
    d.exec(SCHEMA);
    db = d;
    return d;
  })().catch(e => { opening = null; throw e; });
  return opening;
}
/* a hosted database that cannot be reached is a 503 for the singer, with the reason on the server's log */
function reachable(d) {
  const tell = e => { if (!(e instanceof HostedDbError)) throw e; console.error('[db] ' + e.message); throw new Unavailable('Your account could not be reached. Try again in a minute.'); };
  return {
    exec: sql => d.exec(sql).catch(tell),
    prepare: sql => { const s = d.prepare(sql); return { all: (...a) => s.all(...a).catch(tell), get: (...a) => s.get(...a).catch(tell), run: (...a) => s.run(...a).catch(tell) }; }
  };
}
export const now = () => new Date().toISOString();
