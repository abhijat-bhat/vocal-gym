#!/usr/bin/env node
/* The web app as plain files, for a host that serves files itself (v0.12; vercel.json). Writes public/, with every file at the address
   server/app.js serves it at: app/ at /, web/shared/ at /shared/, src/engine/ at /engine/ and the repertoire at /repertoire/.
   The API is not here: api/index.js answers it. public/ is generated and not committed. Run: npm run build:vercel */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => path.join(root, ...p), out = (...p) => at('public', ...p);
const COPY = [['app', ''], ['web/shared', 'shared'], ['src/engine', 'engine'], ['data/repertoire/index.json', 'repertoire/index.json'], ['data/repertoire/c', 'repertoire/c']];

fs.rmSync(out(), { recursive: true, force: true });
for (const [from, to] of COPY) fs.cpSync(at(from), out(to), { recursive: true });

// what the pages ask for must be there: the files the app keeps for offline use, and every module each script imports
const files = fs.readdirSync(out(), { recursive: true, withFileTypes: true }).filter(f => f.isFile()).map(f => path.join(f.parentPath || f.path, f.name));
const missing = [];
const need = (file, by) => { if (!fs.existsSync(file)) missing.push(path.relative(out(), file) + ' (' + by + ')'); };
const shell = /const SHELL = \[([\s\S]*?)\];/.exec(fs.readFileSync(out('sw.js'), 'utf8'));
if (!shell) throw new Error('app/sw.js: the list of shell files was not found.');
for (const m of shell[1].matchAll(/'([^']+)'/g)) need(out(m[1] === '/' ? 'index.html' : m[1]), 'sw.js');
for (const f of files.filter(f => f.endsWith('.js'))) {
  for (const m of fs.readFileSync(f, 'utf8').matchAll(/(?:^|[\s;])(?:import|export)\s*(?:[\w*{][^'";]*?from\s*)?\(?\s*['"]([./][^'"]+\.js)['"]/g)) need(m[1].startsWith('/') ? out(m[1]) : path.resolve(path.dirname(f), m[1]), path.relative(out(), f));
}
if (missing.length) throw new Error('public/ is missing files the app asks for:\n  ' + missing.join('\n  '));

const bytes = files.reduce((n, f) => n + fs.statSync(f).size, 0);
console.log('public/  ' + files.length + ' files, ' + (bytes / 1048576).toFixed(1) + ' MB: the web app, with / as its home page');
