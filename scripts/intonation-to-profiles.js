/* Vocal Gym · write measured intonation into data/raga-profiles.json (v0.12)
   Reads the intonation the rule baseline measured on CompMusic concert recordings (research/conformance/baseline.py,
   section 9.2 of docs/research/raga-conformance-coach.md): for each raga's swaras, where held notes sit in cents from
   the 12-tone position, as the median and quartiles of held time. Writes it as each raga's `intonation`, with the
   dataset as its source (added once), for Sing and see. Swaras held less than MIN_HELD seconds in all are left out.
   The file is rewritten byte for byte except for these fields; then run npm run profiles.

   Usage: node scripts/intonation-to-profiles.js research/conformance/out/baseline.json */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { validateProfiles } from './check-raga-profiles.js';

const MIN_HELD = 5;   // seconds of held notes, over all of a raga's recordings
const SOURCE = {
  title: 'CompMusic Indian Art Music Raga Recognition Dataset (features): held-note intonation measured by Vocal Gym',
  url: 'https://zenodo.org/records/7278506',
  reliability: 'high',
  note: 'Pitch contours and fine tonic of 12 concert recordings a raga (CC BY 4.0). Held segments (within 30 cents of their running mean for 80 ms or more) measured by research/conformance/baseline.py; the median and quartiles of their deviation from the 12-tone position, weighted by duration (docs/research/raga-conformance-coach.md, section 9.2). Professional singers in concert, not a rule.',
  key: 'compmusic-raga-intonation'
};

const file = join(dirname(fileURLToPath(import.meta.url)), '..', 'data', 'raga-profiles.json');
const raw = readFileSync(file, 'utf8'), nl = raw.includes('\r\n') ? '\r\n' : '\n';
const doc = JSON.parse(raw);
const base = JSON.parse(readFileSync(process.argv[2] || 'research/conformance/out/baseline.json', 'utf8'));

let sid = Object.keys(doc.sources).find(k => doc.sources[k].key === SOURCE.key);
if (!sid) {
  sid = 'S' + (Math.max(...Object.keys(doc.sources).map(k => +k.slice(1))) + 1);
  doc.sources[sid] = SOURCE;
}
const done = [];
for (const [id, table] of Object.entries(base.intonation)) {
  if (!doc.ragas[id]) continue;
  const swaras = {};
  for (const [name, v] of Object.entries(table)) {
    if (!v.inRaga || v.heldSec < MIN_HELD) continue;
    swaras[name] = { median: v.median, q25: v.q25, q75: v.q75, heldSec: v.heldSec };
  }
  doc.ragas[id].intonation = {
    source: sid, basis: 'measured', swaras,
    note: 'Where professional singers held each swara in concert: cents from the equal-tempered position, median and middle half of held time. A guide to listen against, not a rule.'
  };
  done.push(id + ' (' + Object.keys(swaras).join(' ') + ')');
}
const errs = validateProfiles(doc);
if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
writeFileSync(file, JSON.stringify(doc, null, 2).replace(/\n/g, nl) + nl);
console.log('intonation from ' + sid + ' for ' + done.join('; '));
