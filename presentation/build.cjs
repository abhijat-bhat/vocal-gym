// Builds the Vocal Gym project presentation (PowerPoint, 16:9 wide).
// Run from this folder: node build.cjs (see README.md for what it needs)
const path = require('path');
const fs = require('fs');
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');
const React = require('react');
const RDS = require('react-dom/server');
const fa = require('react-icons/fa');
const SKILL = process.env.PPTX_SKILL;
const { applyTheme } = require(path.join(SKILL, 'scripts', 'apply_theme.js'));

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(__dirname, 'Vocal_Gym_Project_Presentation.pptx');

// ---------- theme: the app's Kolam Threshold palette (DESIGN.md) ----------
const HEX = {
  ink: '2C120B', paper: 'FBFAF2', stone: '1D1410', tint: 'ECE8DA',
  kaavi: '8C2F18', turmeric: 'E8AE2D', verd: '0F655C', sand: '6E3A22',
  verdLight: '6CC6B8', muted: '5B3A2E', flour: 'E6DCCB', flourMuted: 'D3C5B0',
  raised: '2D2019', high: '3F2D23', grey: 'C9C3B2',
};
const THEME = {
  name: 'Vocal Gym Kolam',
  headFontFace: 'Cambria',
  bodyFontFace: 'Calibri',
  colors: {
    dk1: HEX.ink, lt1: HEX.paper, dk2: HEX.stone, lt2: HEX.tint,
    accent1: HEX.kaavi, accent2: HEX.turmeric, accent3: HEX.verd,
    accent4: HEX.sand, accent5: HEX.verdLight, accent6: HEX.muted,
    hlink: HEX.verd, folHlink: HEX.sand,
  },
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = 'Vocal Gym: project presentation';
pres.subject = 'A rule-guaranteed practice system for Carnatic vocalists';
const C = pres.SchemeColor;
const S = pres.shapes;
const W = 13.333;

// colour roles (scheme colours, so a theme change restyles the deck)
const INK = C.text1, PAPER = C.background1, STONE = C.text2, TINT = C.background2;
const KAAVI = C.accent1, TURM = C.accent2, VERD = C.accent3, SAND = C.accent4;
const VERDL = C.accent5, MUTED = C.accent6;

const shadow = () => ({ type: 'outer', color: HEX.ink, opacity: 0.14, blur: 6, offset: 2, angle: 90 });

// ---------- assets ----------
const ICONS = {};
async function icon(name, hex) {
  const key = name + hex;
  if (ICONS[key]) return ICONS[key];
  const svg = RDS.renderToStaticMarkup(React.createElement(fa[name], { color: '#' + hex, size: 256 }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  ICONS[key] = 'image/png;base64,' + buf.toString('base64');
  return ICONS[key];
}

const contour = JSON.parse(fs.readFileSync(path.join(__dirname, 'contour.json'), 'utf8'));

async function waveImage(hex, strokePx, wPx, hPx) {
  // the real gamaka contour of a Kalyani kalpana round, drawn as the logo's line
  const pts = contour.points;
  const t1 = pts[pts.length - 1][0];
  const ys = pts.map(p => p[1]);
  const lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = strokePx * 1.5;
  const d = pts.filter((_, i) => i % 2 === 0).map((p, i) => {
    const x = pad + (p[0] / t1) * (wPx - 2 * pad);
    const y = pad + (1 - (p[1] - lo) / (hi - lo)) * (hPx - 2 * pad);
    return (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
  }).join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${wPx}" height="${hPx}"><path d="${d}" fill="none" stroke="#${hex}" stroke-width="${strokePx}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return 'image/png;base64,' + buf.toString('base64');
}

const LOGO = 'image/png;base64,' + fs.readFileSync(path.join(ROOT, 'app', 'icons', 'icon-512.png')).toString('base64');

// ---------- helpers ----------
function card(s, x, y, w, h, fill = TINT, opts = {}) {
  s.addShape(S.ROUNDED_RECTANGLE, {
    x, y, w, h, fill: { color: fill }, line: { color: opts.line || fill, width: opts.lineW || 0.75 },
    rectRadius: opts.r ?? 0.08, shadow: opts.noShadow ? undefined : shadow(), objectName: opts.name,
  });
}
function circle(s, x, y, d, fill) {
  s.addShape(S.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { color: fill } });
}
async function iconCircle(s, name, x, y, d, fill, iconHex = 'FFFFFF') {
  circle(s, x, y, d, fill);
  const pad = d * 0.24;
  s.addImage({ data: await icon(name, iconHex), x: x + pad, y: y + pad, w: d - 2 * pad, h: d - 2 * pad, altText: name.replace(/^Fa/, '') + ' icon' });
}
function numCircle(s, n, x, y, d, fill, color = PAPER, size = 16) {
  circle(s, x, y, d, fill);
  s.addText(String(n), { x, y, w: d, h: d, align: 'center', valign: 'middle', fontSize: size, bold: true, color, margin: 0, isTextBox: true });
}
function text(s, t, o) {
  s.addText(t, Object.assign({ isTextBox: true, margin: 0, valign: 'top', color: INK, fontSize: 14 }, o));
}
function arrow(s, x1, y1, x2, y2, color = MUTED, width = 1.75) {
  const o = {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(Math.abs(x2 - x1), 0.001), h: Math.max(Math.abs(y2 - y1), 0.001),
    line: { color, width, endArrowType: 'triangle' },
  };
  if (x2 < x1) o.flipH = true;
  if (y2 < y1) o.flipV = true;
  s.addShape(S.LINE, o);
}
function chip(s, t, x, y, w, fill, color = PAPER, size = 11, h = 0.3) {
  s.addShape(S.ROUNDED_RECTANGLE, { x, y, w, h, fill: { color: fill }, line: { color: fill }, rectRadius: h / 2 });
  s.addText(t, { x, y, w, h, align: 'center', valign: 'middle', fontSize: size, bold: true, color, margin: 0, isTextBox: true });
}
// a diagram box: title and optional detail, centred
function box(s, x, y, w, h, title, detail, o = {}) {
  card(s, x, y, w, h, o.fill || PAPER, { line: o.line || HEX.grey, noShadow: o.noShadow, r: 0.06 });
  const runs = [{ text: title, options: { bold: true, fontSize: o.tSize || 13, color: o.tColor || INK, breakLine: !!detail } }];
  if (detail) runs.push({ text: detail, options: { fontSize: o.dSize || 11, color: o.dColor || MUTED } });
  s.addText(runs, { x: x + 0.08, y: y + 0.04, w: w - 0.16, h: h - 0.08, align: o.align || 'center', valign: 'middle', margin: 0, isTextBox: true, paraSpaceAfter: 2 });
}

const AX = { // chart text, the same on every chart
  catAxisLabelColor: HEX.muted, valAxisLabelColor: HEX.muted, catAxisLabelFontSize: 11, valAxisLabelFontSize: 11,
  catAxisLabelFontFace: '+mn-lt', valAxisLabelFontFace: '+mn-lt', dataLabelFontFace: '+mn-lt', legendFontFace: '+mn-lt',
  titleFontFace: '+mn-lt', dataLabelFontSize: 11, dataLabelColor: HEX.ink, legendFontSize: 11, legendColor: HEX.ink,
  valAxisTitleFontFace: '+mn-lt', catAxisTitleFontFace: '+mn-lt', valAxisTitleColor: HEX.muted, catAxisTitleColor: HEX.muted,
  valAxisTitleFontSize: 11, catAxisTitleFontSize: 11,
  catAxisLineColor: HEX.grey, valAxisLineShow: false,
};
const grid = () => ({ color: 'DDD8C8', size: 0.75 });

// ---------- layouts ----------
const FOOT = 'Vocal Gym  ·  a practice system for Carnatic vocalists';

function master(def) {
  def.objects = (def.objects || []).concat(def.placeholders || []);
  delete def.placeholders;
  pres.defineSlideMaster(def);
}

async function defineLayouts() {
  const waveDark = await waveImage(HEX.turmeric, 9, 2600, 640);
  const waveSection = await waveImage(HEX.turmeric, 7, 2000, 700);

  master({
    title: 'VG_TITLE',
    background: { color: HEX.stone },
    objects: [
      { image: { data: waveDark, x: 0.6, y: 4.55, w: 12.13, h: 2.0, altText: 'Gamaka contour of a Kalyani kalpana round' } },
      { image: { data: LOGO, x: 0.6, y: 0.6, w: 0.75, h: 0.75, altText: 'Vocal Gym logo' } },
    ],
    placeholders: [
      { placeholder: { options: { name: 'title', type: 'title', align: 'left', x: 0.6, y: 1.65, w: 12.1, h: 1.25, fontSize: 60, bold: true, color: PAPER, valign: 'bottom', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 2.95, w: 11.0, h: 1.2, fontSize: 22, color: C.accent2, valign: 'top', margin: 0 }, text: '' } },
    ],
  });

  const waveCover = await waveImage(HEX.turmeric, 6, 3000, 270);
  master({
    title: 'VG_COVER',
    background: { color: HEX.stone },
    objects: [
      { image: { data: waveCover, x: 0.6, y: 6.12, w: 12.13, h: 1.09, altText: 'Gamaka contour of a Kalyani kalpana round' } },
      { image: { data: LOGO, x: 0.6, y: 0.5, w: 0.62, h: 0.62, altText: 'Vocal Gym logo' } },
    ],
    placeholders: [
      { placeholder: { options: { name: 'title', type: 'title', align: 'left', x: 0.6, y: 1.3, w: 12.1, h: 1.0, fontSize: 56, bold: true, color: PAPER, valign: 'bottom', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 2.4, w: 12.1, h: 0.5, fontSize: 20, color: C.accent2, valign: 'top', margin: 0 }, text: '' } },
    ],
  });

  master({
    title: 'VG_SECTION',
    background: { color: HEX.stone },
    objects: [
      { image: { data: waveSection, x: 7.4, y: 4.2, w: 5.33, h: 1.87, altText: 'Gamaka contour motif' } },
    ],
    placeholders: [
      { placeholder: { options: { name: 'title', type: 'title', align: 'left', x: 0.9, y: 3.0, w: 9.5, h: 1.1, fontSize: 44, bold: true, color: PAPER, valign: 'top', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.9, y: 4.2, w: 6.2, h: 1.5, fontSize: 18, color: VERDL, valign: 'top', margin: 0 }, text: '' } },
    ],
  });

  master({
    title: 'VG_CONTENT',
    background: { color: HEX.paper },
    margin: [0.5, 0.6, 0.7, 0.6],
    objects: [
      { image: { data: LOGO, x: 0.6, y: 6.98, w: 0.26, h: 0.26, altText: 'Vocal Gym logo' } },
      { text: { text: FOOT, options: { x: 0.95, y: 6.98, w: 7, h: 0.26, fontSize: 10, color: MUTED, valign: 'middle', margin: 0 } } },
    ],
    slideNumber: { x: 12.23, y: 6.98, w: 0.5, h: 0.26, fontSize: 10, color: MUTED, align: 'right', margin: 0 },
    placeholders: [
      { placeholder: { options: { name: 'title', type: 'title', align: 'left', x: 0.6, y: 0.38, w: 12.13, h: 0.72, fontSize: 34, bold: true, color: INK, valign: 'middle', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 1.1, w: 12.13, h: 0.45, fontSize: 17, color: KAAVI, valign: 'middle', margin: 0 }, text: '' } },
    ],
  });

  master({
    title: 'VG_DARK',
    background: { color: HEX.stone },
    objects: [
      { image: { data: LOGO, x: 0.6, y: 6.98, w: 0.26, h: 0.26, altText: 'Vocal Gym logo' } },
      { text: { text: FOOT, options: { x: 0.95, y: 6.98, w: 7, h: 0.26, fontSize: 10, color: C.accent5, valign: 'middle', margin: 0 } } },
    ],
    slideNumber: { x: 12.23, y: 6.98, w: 0.5, h: 0.26, fontSize: 10, color: C.accent5, align: 'right', margin: 0 },
    placeholders: [
      { placeholder: { options: { name: 'title', type: 'title', align: 'left', x: 0.6, y: 0.38, w: 12.13, h: 0.72, fontSize: 34, bold: true, color: PAPER, valign: 'middle', margin: 0 }, text: '' } },
      { placeholder: { options: { name: 'body', type: 'body', x: 0.6, y: 1.1, w: 12.13, h: 0.45, fontSize: 17, color: TURM, valign: 'middle', margin: 0 }, text: '' } },
    ],
  });
}

function content(section, title, takeaway, dark = false) {
  const s = pres.addSlide({ masterName: dark ? 'VG_DARK' : 'VG_CONTENT', sectionTitle: section });
  s.addText(title, { placeholder: 'title' });
  if (takeaway) s.addText(takeaway, { placeholder: 'body' });
  return s;
}
function sectionSlide(section, num, title, desc, notes) {
  const s = pres.addSlide({ masterName: 'VG_SECTION', sectionTitle: section });
  text(s, num, { x: 0.9, y: 1.35, w: 3, h: 1.4, fontSize: 88, bold: true, color: TURM, fontFace: 'Cambria', valign: 'bottom' });
  s.addText(title, { placeholder: 'title' });
  s.addText(desc, { placeholder: 'body' });
  if (notes) s.addNotes(notes);
  return s;
}

// ---------- slides ----------
async function build() {
  await defineLayouts();

  // ===== 1. Title =====
  pres.addSection({ title: 'Introduction' });
  {
    const s = pres.addSlide({ masterName: 'VG_COVER', sectionTitle: 'Introduction' });
    s.addText('Vocal Gym', { placeholder: 'title' });
    s.addText('A rule-guaranteed practice system for Carnatic vocalists that generates, sings and listens', { placeholder: 'body' });
    text(s, 'Semester 7 project  ·  December 2026', { x: 1.4, y: 0.5, w: 8, h: 0.62, fontSize: 15, color: C.accent5, valign: 'middle' });
    // team
    card(s, 0.6, 3.15, 7.0, 2.7, HEX.raised, { noShadow: true, r: 0.08 });
    text(s, 'Team', { x: 0.9, y: 3.3, w: 3, h: 0.32, fontSize: 13, bold: true, color: TURM });
    const team = [['Abhijat Bhat', '1RV23CS007'], ['Aditya Narayan', '1RV23CS019'], ['Pranav V Jambur', '1RV23CS176']];
    team.forEach(([n, u], i) => {
      const y = 3.72 + i * 0.5;
      text(s, n, { x: 0.9, y, w: 3.8, h: 0.45, fontSize: 19, bold: true, color: PAPER, valign: 'middle', fontFace: 'Cambria' });
      text(s, [{ text: 'USN  ', options: { color: HEX.flourMuted, fontSize: 12 } }, { text: u, options: { color: VERDL, fontSize: 16, bold: true } }],
        { x: 4.7, y, w: 2.7, h: 0.45, valign: 'middle' });
    });
    text(s, 'Department of Computer Science Engineering', { x: 0.9, y: 5.32, w: 6.5, h: 0.4, fontSize: 14, italic: true, color: HEX.flour });
    // guide and course
    card(s, 7.85, 3.15, 4.88, 2.7, HEX.raised, { noShadow: true, r: 0.08 });
    text(s, 'Under the guidance of', { x: 8.15, y: 3.3, w: 4.3, h: 0.32, fontSize: 13, bold: true, color: TURM });
    text(s, 'Prof Venugopal K', { x: 8.15, y: 3.7, w: 4.3, h: 0.48, fontSize: 21, bold: true, color: PAPER, fontFace: 'Cambria', valign: 'middle' });
    text(s, 'Department of Mathematics', { x: 8.15, y: 4.18, w: 4.3, h: 0.35, fontSize: 14, color: VERDL });
    text(s, 'Course', { x: 8.15, y: 4.75, w: 4.3, h: 0.32, fontSize: 13, bold: true, color: TURM });
    text(s, 'Mathematics for Music, MA375TGR', { x: 8.15, y: 5.1, w: 4.4, h: 0.45, fontSize: 17, color: PAPER, valign: 'middle' });
    s.addNotes('Vocal Gym, by Abhijat Bhat, Aditya Narayan and Pranav V Jambur, under Prof Venugopal K, for Mathematics for Music (MA375TGR). The line at the bottom is real output: the gamaka pitch contour the engine renders for a Kalyani kalpana round.');
  }

  // ===== 2. Problem statement =====
  {
    const s = content('Introduction', 'Problem statement', 'Between lessons, a Carnatic student practises alone, with no fresh material and no one listening');
    const rows = [
      ['FaBookOpen', 'The same few exercises', 'Books give a handful of alankaras in one raga. Students repeat the same lines instead of meeting all 35 talas and the ragas they are learning.'],
      ['FaRandom', 'Kalpana swaras need a model', 'Improvised swaras must obey the raga, fit the tala and land beside the eduppu. Without a teacher to imitate, students have nothing to practise against.'],
      ['FaAssistiveListeningSystems', 'No one hears the mistakes', 'A held swara that slips into a neighbouring raga (M1 for M2 in Kalyani) goes unnoticed until the next class.'],
      ['FaBan', 'Generic tools break the music', 'Note generators ignore raga grammar, and a plain tuner flags correct gamaka, because a Carnatic contour crosses neighbouring swaras all the time.'],
    ];
    let y = 1.85;
    for (const [ic, h, d] of rows) {
      await iconCircle(s, ic, 0.6, y + 0.05, 0.62, KAAVI);
      text(s, [
        { text: h, options: { bold: true, fontSize: 17, breakLine: true } },
        { text: d, options: { fontSize: 14, color: MUTED } },
      ], { x: 1.45, y, w: 6.3, h: 1.15, paraSpaceAfter: 3 });
      y += 1.22;
    }
    card(s, 8.15, 1.85, 4.58, 4.85, STONE, { r: 0.1 });
    text(s, 'The problem we address', { x: 8.5, y: 2.15, w: 3.9, h: 0.4, fontSize: 14, bold: true, color: TURM });
    text(s, 'Build a practice system whose generated exercises can never break the rules of raga or tala, that sings them with authentic gamaka, and that listens for where the singer leaves the raga.',
      { x: 8.5, y: 2.65, w: 3.9, h: 2.6, fontSize: 20, color: PAPER, fontFace: 'Cambria' });
    text(s, 'Rules are a hard guarantee, not a score.', { x: 8.5, y: 5.75, w: 3.9, h: 0.6, fontSize: 14, italic: true, color: VERDL });
    s.addNotes('Four gaps: material, a model for kalpana swaras, feedback, and tools that respect the music. The last point matters for the coach: gamaka means a frame-by-frame tuner would flag correct singing constantly.');
  }

  // ===== 3. Objectives =====
  {
    const s = content('Introduction', 'Objectives', 'Six goals, each one measurable in the code or in the research');
    const obj = [
      ['Guarantee correctness', 'Alankaras, kalpana swaras and korvais that satisfy every raga and tala rule by construction, at any creativity.', 'Measured: no rule broken across 3.3 million checked properties'],
      ['Make creativity a dial', 'One temperature control moves output from conventional to out-of-the-box, always inside the rules.', 'Measured: attested phrases 63% → 24%, novelty 9% → 57% (T 0 → 2)'],
      ['Ground knowledge in sources', 'Every raga phrase, gamaka rule and avoid list carries a citation in data/raga-profiles.json. Nothing is invented.', 'Measured: 100 raga profiles, 266 cited sources'],
      ['Sing it naturally', 'Render gamaka and a sung voice so learners hear the raga, not keyboard tones.', 'Built: sourced gamaka for 23 ragas, a grammar for every raga'],
      ['Listen and coach', 'Follow pitch on any Sa and flag wrong swaras in Mayamalavagowla, Mohanam, Kharaharapriya and Kalyani.', 'Measured: 0.1–0.3 false flags a minute on 204 concert recordings'],
      ['Build a daily habit', 'Routines, sessions, a log and streaks, a repertoire of 1,548 compositions, offline as an installable app.', 'Built: 13 app pages, 13 database tables, works offline'],
    ];
    const w = 3.84, h = 2.32, gx = 0.305, gy = 0.3;
    obj.forEach(([t, d, ms], i) => {
      const x = 0.6 + (i % 3) * (w + gx), y = 1.85 + Math.floor(i / 3) * (h + gy);
      card(s, x, y, w, h);
      numCircle(s, i + 1, x + 0.25, y + 0.25, 0.55, i < 3 ? KAAVI : VERD);
      text(s, t, { x: x + 0.95, y: y + 0.25, w: w - 1.15, h: 0.55, fontSize: 17, bold: true, valign: 'middle' });
      text(s, d, { x: x + 0.25, y: y + 0.95, w: w - 0.5, h: 0.75, fontSize: 13, color: MUTED });
      text(s, ms, { x: x + 0.25, y: y + 1.75, w: w - 0.5, h: 0.45, fontSize: 12, bold: true, color: i < 3 ? KAAVI : VERD, valign: 'bottom' });
    });
    s.addNotes('Objectives 1 to 3 are about generation, 4 about hearing, 5 about listening, and 6 about the product.');
  }

  // ===== 4. Architecture =====
  {
    const s = content('Introduction', 'System architecture', 'Sourced knowledge feeds one dependency-free engine; the app, the command line and the web pages all use it');
    const top = 1.85, bot = 6.72;
    // column labels
    text(s, 'Knowledge, with sources', { x: 0.6, y: top, w: 2.95, h: 0.3, fontSize: 13, bold: true, color: KAAVI });
    text(s, 'Constraint engine  (src/engine: browser-safe, no dependencies)', { x: 4.05, y: top, w: 5.5, h: 0.3, fontSize: 13, bold: true, color: KAAVI });
    text(s, 'Delivery', { x: 10.05, y: top, w: 2.68, h: 0.3, fontSize: 13, bold: true, color: KAAVI });
    // knowledge
    const kn = [
      ['Raga profiles', '100 ragas: swara roles, phrases, avoid lists, gamaka rules, measured intonation'],
      ['35 Tala Alankara sheet', 'The first line of every tala, transcribed note for note'],
      ['Repertoire', '1,548 notated compositions, credited to their site'],
      ['Concert pitch data', 'CompMusic: 480 recordings, 40 ragas (research only)'],
    ];
    kn.forEach(([t, d], i) => box(s, 0.6, top + 0.42 + i * 1.11, 2.95, 0.98, t, d, { fill: TINT, line: HEX.tint, align: 'left' }));
    // engine
    const ex = 4.05, ew = 5.5;
    box(s, ex, top + 0.42, ew, 0.9, 'Constraint core',
      'Ragas and talas · direction and vakra rules · contour-preserving projection · feasibility tables · seeded random numbers',
      { fill: STONE, line: HEX.stone, tColor: TURM, dColor: PAPER });
    const gens = ['Alankara', 'Kalpana swara', 'Korvai & tihai', 'Jathi judge'];
    const gw = (ew - 3 * 0.15) / 4;
    gens.forEach((g, i) => {
      const x = ex + i * (gw + 0.15);
      box(s, x, top + 1.55, gw, 0.75, g, 'generator', { fill: PAPER, line: HEX.kaavi, tColor: KAAVI, dSize: 10 });
      arrow(s, x + gw / 2, top + 1.32, x + gw / 2, top + 1.55, MUTED, 1.25);
    });
    box(s, ex, top + 2.6, 2.6, 0.95, 'Gamaka renderer', 'sourced rules + swara grammar', { fill: PAPER, line: HEX.verd, tColor: VERD });
    arrow(s, ex + 2.6, top + 3.075, ex + 2.9, top + 3.075, VERD);
    box(s, ex + 2.9, top + 2.6, 2.6, 0.95, 'Sung voice & mridangam', 'source–filter synthesis', { fill: PAPER, line: HEX.verd, tColor: VERD });
    box(s, ex, top + 3.8, 2.6, 0.95, 'Pitch tracker (YIN)', 'cents above the singer’s Sa', { fill: PAPER, line: HEX.sand, tColor: SAND });
    arrow(s, ex + 2.6, top + 4.275, ex + 2.9, top + 4.275, SAND);
    box(s, ex + 2.9, top + 3.8, 2.6, 0.95, 'Raga Coach', 'held-note rules + contrast model', { fill: PAPER, line: HEX.sand, tColor: SAND });
    // delivery
    const dl = [
      ['FaMobileAlt', 'Web app (PWA)', 'Practice, repertoire, Sing and see; offline'],
      ['FaDatabase', 'Node server', 'Accounts, routines, logs (SQLite)'],
      ['FaTerminal', 'Command line', 'vocal-gym alankara | kalpana | jathi'],
      ['FaGlobe', 'Playground pages', 'Built from web/ into site/'],
    ];
    for (let i = 0; i < dl.length; i++) {
      const [ic, t, d] = dl[i];
      const y = top + 0.42 + i * 1.11;
      card(s, 10.05, y, 2.68, 0.98, TINT, { noShadow: true });
      await iconCircle(s, ic, 10.17, y + 0.24, 0.5, KAAVI);
      text(s, [{ text: t, options: { bold: true, fontSize: 13, breakLine: true } }, { text: d, options: { fontSize: 11, color: MUTED } }],
        { x: 10.77, y: y + 0.08, w: 1.9, h: 0.82, valign: 'middle' });
    }
    // big arrows between columns
    s.addShape(S.RIGHT_ARROW, { x: 3.63, y: 3.85, w: 0.36, h: 0.55, fill: { color: TURM }, line: { color: TURM } });
    s.addShape(S.RIGHT_ARROW, { x: 9.63, y: 3.85, w: 0.36, h: 0.55, fill: { color: TURM }, line: { color: TURM } });
    s.addNotes('Knowledge lives in data files with sources. The engine is plain ES modules that run unchanged in Node and the browser. The generators share one constraint core; the renderer only reads finished notes; the coach reads the singer’s pitch.');
  }

  // ===== implementation at a glance =====
  {
    const s = content('Introduction', 'Implementation at a glance', 'About 31,800 lines of JavaScript and Python; the engine has no dependencies, so the same code runs in Node and the browser');
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 13 } });
    const rows = [
      ['Engine', 'Plain ES modules, no dependencies', 'Node 18+ and any current browser; seeded, so the same inputs give the same output'],
      ['Web app', 'ES modules, no framework, no build step', 'PWA with a service worker; Web Audio playback, Web Workers, WebGL2, IndexedDB'],
      ['Server', 'Node http + node:sqlite', 'JSON API validated in server/api.js; 13 tables; login throttle; Google or email sign-in'],
      ['Build', 'esbuild', 'Bundles the engine (window.VGEngine) and expands web/ templates into site/'],
      ['Tests', 'node:test, jsdom, headless Chrome', '182 tests; a smoke test drives every control; e2e drives every app page'],
      ['Research', 'Python, PyTorch, librosa, RMVPE', 'CompMusic and Saraga data; Colab T4; ONNX and JSON export into the app'],
    ];
    const body = rows.map((r, i) => r.map((c, k) => ({ text: c, options: { fontSize: k === 0 ? 13 : 12, bold: k === 0, color: k === 0 ? KAAVI : INK, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' }, fontFace: k === 1 ? 'Calibri' : undefined } })));
    s.addTable([[H('Layer'), H('Technology'), H('Details')]].concat(body), {
      x: 0.6, y: 1.85, w: 7.6, colW: [1.25, 2.35, 4.0], rowH: [0.4, 0.62, 0.62, 0.62, 0.62, 0.62, 0.62], valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.05, 0.1, 0.05, 0.1],
    });
    text(s, [
      { text: 'Commands  ', options: { bold: true, color: KAAVI } },
      { text: 'npm test · npm run build · npm run smoke · npm run check · npm start · npm run e2e', options: { fontFace: 'Courier New', fontSize: 11 } },
    ], { x: 0.6, y: 6.12, w: 7.6, h: 0.55, fontSize: 12, valign: 'middle' });
    const loc = [['Engine (src/engine)', 9886], ['Tests (test/)', 5329], ['App (app/js)', 5225], ['Research (Python)', 4044], ['Scripts (import, build)', 3713], ['Server', 1722], ['Shared web (voice, labs)', 1450], ['Command line', 414]].reverse();
    s.addChart(pres.charts.BAR, [{ name: 'Lines', labels: loc.map(l => l[0]), values: loc.map(l => l[1]) }], Object.assign({}, AX, {
      x: 8.5, y: 1.8, w: 4.23, h: 4.9, barDir: 'bar', chartColors: [HEX.verd], barGapWidthPct: 40,
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '#,##0', valAxisHidden: true, valAxisMaxVal: 12500,
      valGridLine: { style: 'none' }, catGridLine: { style: 'none' }, showLegend: false,
      showTitle: true, title: 'Lines of code by area', titleFontSize: 12, titleColor: HEX.ink,
    }));
    s.addNotes('Line counts include comments and blank lines. The engine is the largest part and is shared by the command line, the server, the app and the static pages.');
  }

  // ===== 5. Components at a glance =====
  {
    const s = content('Introduction', 'Components at a glance', 'Eight components; the first four generate, the next two sing and listen, the last two make it a practice room');
    const comps = [
      ['FaLayerGroup', 'Alankara Generator', '35 talas × 86 ragas: the sheet’s pattern, then new patterns never shown before', 'Done', VERD, 'engine/alankara/'],
      ['FaRandom', 'Kalpana Swara Generator', 'Phrase-driven rounds that land beside the eduppu, with graded moras and sessions', 'Done', VERD, 'engine/kalpana/'],
      ['FaDrum', 'Korvai & Tihai Lab', 'The arithmetic of moras, tihais and korvais for any tala, gati, kalai and eduppu', 'Done', VERD, 'engine/korvai/'],
      ['FaBalanceScale', 'JathiScript & Judge', 'A text notation for jathis; a judge that checks the arithmetic and scores craft', 'Done', VERD, 'engine/jathi/'],
      ['FaWaveSquare', 'Gamaka Renderer & Voice', 'Sourced gamaka for 23 ragas, a swara grammar for the rest, a sung voice', 'Awaits listening test', SAND, 'engine/gamaka/ · voice.js'],
      ['FaMicrophoneAlt', 'Raga Coach (Sing and see)', 'Pitch on any Sa; held wrong swaras flagged in 4 ragas; a learned phrase check', 'Model experimental', KAAVI, 'pitch-track · take-worker'],
      ['FaBookOpen', 'Repertoire & Chords', '1,548 compositions on the tala grid with sahitya; chords for an accompanist', 'Done', VERD, 'repertoire.js · chords.js'],
      ['FaCalendarCheck', 'Practice App & Voice Check', 'Routines, sessions, log, streaks, teacher links; a daily sung probe', 'Done', VERD, 'server/ · app/js/pages/'],
    ];
    const w = 2.845, h = 2.38, gx = 0.25, gy = 0.25;
    for (let i = 0; i < comps.length; i++) {
      const [ic, t, d, st, col, mod] = comps[i];
      const x = 0.6 + (i % 4) * (w + gx), y = 1.85 + Math.floor(i / 4) * (h + gy);
      card(s, x, y, w, h);
      await iconCircle(s, ic, x + 0.2, y + 0.2, 0.55, i < 4 ? KAAVI : (i < 6 ? VERD : SAND));
      text(s, t, { x: x + 0.85, y: y + 0.18, w: w - 1.0, h: 0.6, fontSize: 14, bold: true, valign: 'middle' });
      text(s, d, { x: x + 0.2, y: y + 0.88, w: w - 0.4, h: 0.72, fontSize: 12, color: MUTED });
      text(s, mod, { x: x + 0.2, y: y + 1.58, w: w - 0.4, h: 0.28, fontSize: 10, color: SAND, fontFace: 'Courier New', bold: true });
      chip(s, st, x + 0.2, y + h - 0.45, Math.min(w - 0.4, 0.3 + st.length * 0.085), col, PAPER, 10, 0.27);
    }
    s.addNotes('Status chips are honest: the gamaka rules have not had a listening test, and the coach’s learned model is experimental by the team’s decision.');
  }

  // ===== Section: core method =====
  pres.addSection({ title: 'Core methodology' });
  sectionSlide('Core methodology', '01', 'Core methodology', 'One idea runs through every generator: rules live in feasibility tables, taste lives in scores.');

  // ===== music as numbers =====
  {
    const s = content('Core methodology', 'Music as numbers', 'Swaras are integers, ragas are sets, melakartas follow from a formula and talas are sums: the engine’s representation');
    const names = ['S', 'R1', 'R2 · G1', 'R3 · G2', 'G3', 'M1', 'M2', 'P', 'D1', 'D2 · N1', 'D3 · N2', 'N3'];
    const kal = new Set([0, 2, 4, 6, 7, 9, 11]);
    const cw = 12.13 / 12;
    names.forEach((n, i) => {
      const x = 0.6 + i * cw, on = kal.has(i);
      s.addShape(S.RECTANGLE, { x: x + 0.02, y: 1.85, w: cw - 0.04, h: 0.92, fill: { color: on ? KAAVI : TINT }, line: { color: PAPER, width: 1 } });
      text(s, String(i), { x, y: 1.9, w: cw, h: 0.3, fontSize: 11, color: on ? HEX.flour : MUTED, align: 'center' });
      text(s, n, { x, y: 2.22, w: cw, h: 0.45, fontSize: 14, bold: true, color: on ? PAPER : INK, align: 'center', valign: 'middle' });
    });
    text(s, [
      { text: 'One octave, in semitones above Sa. ', options: { bold: true } },
      { text: 'Highlighted: Kalyani = {0, 2, 4, 6, 7, 9, 11}; tara Ṡ = 12, mandra Ṇ = −1. Direction rule: a step up lands on an arohana swara, a step down on an avarohana swara (makeProjector(raga).valid).', options: { color: MUTED } },
    ], { x: 0.6, y: 2.85, w: 12.13, h: 0.5, fontSize: 12 });
    const cards = [
      ['Melakarta from its number', [
        ['i = (n − 1) mod 36', true], ['Ma = M1 if n ≤ 36, else M2', true], ['(R, G) = pair[⌊i / 6⌋]', true], ['(D, N) = pair[i mod 6]', true],
        ['pairs: 1·1, 1·2, 1·3, 2·2, 2·3, 3·3', false], ['n = 65: i = 28 → R2 G3, D2 N3, M2 = Kalyani', false], ['2 × 6 × 6 = 72 scales; of 162 choices, 90 refused', false]]],
      ['Name gives the number', [
        ['katapayadi digits:', false], ['ka…ña 1…0 · ṭa…na 1…0', true], ['pa…ma 1…5 · ya…ha 1…8', true],
        ['first two syllables, digits reversed:', false], ['Me-ca 5 6 → 65', true], ['Dhī-ra 9 2 → 29 · Ha-ri 8 2 → 28', true],
        ['65 names by the rule, 5 by a convention, 2 exceptions', false]]],
      ['Talas are sums', [
        ['laghu |L, L ∈ {3, 4, 5, 7, 9}', true], ['dhrutam O = 2 · anudhrutam U = 1', true], ['Adi = |4 O O = 4 + 2 + 2 = 8', true],
        ['7 families × 5 jatis = 35 talas', false], ['shortest 3 (Tisra Eka), longest 29 (Sankeerna Dhruva)', false],
        ['C = aksharas × kalai × gati', true], ['pulses in a cycle; Adi, chatusra gati: 8 × 1 × 4 = 32', false]]],
    ];
    const w = 3.88;
    cards.forEach(([t, lines], i) => {
      const x = 0.6 + i * (w + 0.245);
      card(s, x, 3.5, w, 3.2);
      text(s, t, { x: x + 0.22, y: 3.62, w: w - 0.44, h: 0.36, fontSize: 15, bold: true, color: KAAVI });
      text(s, lines.map(([l, code], k) => ({ text: l, options: { fontFace: code ? 'Courier New' : undefined, fontSize: code ? 12 : 12, bold: code, color: code ? INK : MUTED, breakLine: k < lines.length - 1 } })),
        { x: x + 0.22, y: 4.05, w: w - 0.4, h: 2.55, paraSpaceAfter: 3 });
    });
    s.addNotes('This is the mathematical core of the course content. ragas.js computes all 72 melakartas from the number; melakarta.js reads the number from the name; talas.js builds the 35 suladi talas and the chapu talas from these sums.');
  }

  // ===== raga profiles =====
  {
    const s = content('Core methodology', 'The knowledge base: raga profiles', 'One JSON file holds every raga fact the generators use, each with its source; a script compiles it for the engine');
    card(s, 0.6, 1.85, 5.6, 4.85, STONE);
    text(s, 'data/raga-profiles.json  ·  Kalyani (mela65), a phrase', { x: 0.85, y: 1.98, w: 5.2, h: 0.3, fontSize: 12, bold: true, color: TURM });
    const js = [
      ['{', HEX.flour], ['  "swaras": "G D P M P G , R S N. R ,",', HEX.paper], ['  "type": "signature",', HEX.paper],
      ['  "features": ["dattu", "vakra", "mandra"],', HEX.paper], ['  "weight": 0.9,', HEX.paper], ['  "source": "S143",', HEX.turmeric],
      ['  "octaveCertain": true,', HEX.paper], ['  "directionRuleOk": true', HEX.paper], ['}', HEX.flour],
      ['"swaraRoles": { "jiva": ["R","G"],', HEX.verdLight], ['   "nyasa": ["S","P","R","G","N"] }', HEX.verdLight],
      ['S143 → Darbar Raga Explorer: Kalyani', HEX.turmeric], ['        reliability: high', HEX.turmeric],
    ];
    text(s, js.map(([t, c], i) => ({ text: t, options: { color: c, breakLine: i < js.length - 1 } })),
      { x: 0.85, y: 2.4, w: 5.25, h: 4.2, fontFace: 'Courier New', fontSize: 12, paraSpaceAfter: 2 });
    // pipeline
    const steps = [
      ['raga-profiles.json', 'source of truth: 100 ragas, 266 sources; roles, phrases, avoid lists, allied ragas, gamakaRender, intonation'],
      ['check-raga-profiles.js', 'validates against the engine; --fix recomputes checked fields (directionRuleOk, inEngineRange)'],
      ['compile-profiles.js', 'keeps phrases that obey the direction rule with weight ≥ 0.15; roles; avoid subsequences'],
      ['profiles.generated.js', 'committed; getProfile(), getSource(), setProfiles() in the engine'],
    ];
    steps.forEach(([t, d], i) => {
      const y = 1.85 + i * 0.86;
      numCircle(s, i + 1, 6.55, y + 0.1, 0.45, KAAVI, PAPER, 13);
      text(s, [{ text: t, options: { bold: true, fontSize: 13, fontFace: 'Courier New', breakLine: true } }, { text: d, options: { fontSize: 12, color: MUTED } }],
        { x: 7.15, y, w: 5.58, h: 0.8 });
      if (i < steps.length - 1) arrow(s, 6.775, y + 0.57, 6.775, y + 0.94, MUTED, 1.25);
    });
    // weights table
    card(s, 6.55, 5.35, 6.18, 1.35, TINT, { noShadow: true });
    text(s, [
      { text: 'How a phrase weighs in the generator  ', options: { bold: true, color: KAAVI, breakLine: true } },
      { text: 'F0 = 2.0 × weight × type × confidence', options: { fontFace: 'Courier New', bold: true, breakLine: true } },
      { text: 'type: signature 1.0 · ending 0.9 · janta/dattu 0.8 · connective 0.6;  confidence: high 1.0 · medium 0.8 · low 0.5', options: { color: MUTED, breakLine: true } },
      { text: 'Usable phrases for 73 ragas (17 rare melas only from mined repertoire runs); 27 fall back to generic devices.', options: { color: MUTED } },
    ], { x: 6.75, y: 5.42, w: 5.85, h: 1.22, fontSize: 12, paraSpaceAfter: 2 });
    s.addNotes('Raga knowledge comes only from this file, with sources. The research behind it is docs/research/raga-profiles-report.md. Teachers can check any phrase on the Phrase review page.');
  }

  // ===== 6. Rules in tables =====
  {
    const s = content('Core methodology', 'Rules in tables, taste in scores', 'Illegal moves are never offered, so no output can break a rule, at any temperature');
    const steps = [
      ['Hard constraints', 'Exact length · raga direction · range · landing · karvai inside the anga', STONE, TURM, PAPER],
      ['Backward feasibility table', 'reach(t, s): can the sequence still be completed from here?', PAPER, KAAVI, MUTED],
      ['Legal moves only', 'A move is offered only if reach stays true after it', PAPER, KAAVI, MUTED],
      ['Score the legal moves', 'score = (1 − c)·F + c·N', PAPER, KAAVI, MUTED],
      ['Sample', 'p(move) ∝ exp(score / τ), seeded', PAPER, KAAVI, MUTED],
    ];
    const bw = 2.2, gap = 0.28, y = 1.95, h = 1.35;
    steps.forEach(([t, d, fill, tc, dc], i) => {
      const x = 0.6 + i * (bw + gap);
      box(s, x, y, bw, h, t, d, { fill, line: fill === PAPER ? HEX.grey : HEX.stone, tColor: tc, dColor: dc, tSize: 14, dSize: 12 });
      if (i < steps.length - 1) arrow(s, x + bw + 0.03, y + h / 2, x + bw + gap - 0.03, y + h / 2, KAAVI, 2);
    });
    // result chip
    chip(s, 'Output: valid by construction, no rejection sampling, no backtracking', 0.6, 3.55, 12.13, VERD, PAPER, 14, 0.45);
    // equations card
    card(s, 0.6, 4.3, 6.4, 2.4, STONE, { r: 0.08 });
    text(s, 'The recurrence', { x: 0.9, y: 4.45, w: 5.8, h: 0.3, fontSize: 13, bold: true, color: TURM });
    text(s, [
      { text: 'reach(t, s) = OR over legal moves m of', options: { breakLine: true } },
      { text: '             reach(t + dur(m), next(s, m))', options: { breakLine: true } },
      { text: 'reach(end, s) = [s is an allowed final state]', options: { breakLine: true } },
      { text: ' ', options: { breakLine: true } },
      { text: 'Alankaras: OR → log-sum-exp, giving exact', options: { breakLine: true } },
      { text: 'p(x) ∝ exp(Σ score / τ) over all legal patterns', options: {} },
    ], { x: 0.9, y: 4.8, w: 6.0, h: 1.8, fontFace: 'Courier New', fontSize: 13, color: PAPER });
    // why bullets
    const why = [
      ['Taste cannot buy a rule break', 'Scores only weight moves already known to be legal.'],
      ['The ending shapes the opening', 'Exact forward-filtering, backward-sampling weighs the landing when choosing the first swara.'],
      ['Reproducible', 'mulberry32 seeds: same inputs and seed, same output, so tests and teacher review can repeat any result.'],
    ];
    why.forEach(([t, d], i) => {
      const y2 = 4.3 + i * 0.82;
      numCircle(s, '✓', 7.3, y2 + 0.05, 0.45, VERD, PAPER, 14);
      text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: MUTED } }],
        { x: 7.95, y: y2, w: 4.78, h: 0.8 });
    });
    s.addNotes('This is the key engineering decision. Constraint satisfaction is moved into a dynamic-programming table computed backwards. Sampling then walks forwards among moves that keep the table true, so every partial sequence can always be finished.');
  }

  // ===== 7. Temperature =====
  {
    const s = content('Core methodology', 'Temperature is creativity', 'One dial, T from 0 to 2, moves rounds from the raga’s own phrases towards novel variants, still inside the rules');
    s.addChart(pres.charts.LINE, [
      { name: 'Swaras from attested phrases', labels: ['T = 0', 'T = 1', 'T = 2'], values: [63, 41, 24] },
      { name: 'Novelty: phrase variants and unconventional devices', labels: ['T = 0', 'T = 1', 'T = 2'], values: [9, 34, 57] },
      { name: 'Moves in the raga’s idiom', labels: ['T = 0', 'T = 1', 'T = 2'], values: [97, 90, 75] },
    ], Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 7.4, h: 4.95, chartColors: [HEX.kaavi, HEX.turmeric, HEX.verd], lineSize: 3, lineDataSymbol: 'circle', lineDataSymbolSize: 9,
      showValue: true, dataLabelPosition: 'r', dataLabelFormatCode: '0"%"', valAxisMaxVal: 100, valAxisMinVal: 0, valAxisMajorUnit: 25,
      valAxisLabelFormatCode: '0"%"', valGridLine: grid(), catGridLine: { style: 'none' }, showLegend: true, legendPos: 'b',
      showTitle: true, title: 'Kalpana rounds, measured (27 phrase-rich ragas; idiom: 32 ragas)', titleFontSize: 13, titleColor: HEX.ink,
    }));
    card(s, 8.4, 1.8, 4.33, 1.5, STONE);
    text(s, 'The dial', { x: 8.62, y: 1.9, w: 3.8, h: 0.3, fontSize: 13, bold: true, color: TURM });
    text(s, [
      { text: 'c = T / 2', options: { breakLine: true } },
      { text: 'τ = 0.3 + 0.45·T   (never 0)', options: { breakLine: true } },
      { text: 'score = (1 − c)·F + c·N', options: {} },
    ], { x: 8.62, y: 2.22, w: 3.95, h: 1.0, fontFace: 'Courier New', fontSize: 13, color: PAPER });
    card(s, 8.4, 3.45, 4.33, 1.55, TINT, { noShadow: true });
    text(s, [
      { text: 'Alankara move score', options: { bold: true, color: KAAVI, fontSize: 13, breakLine: true } },
      { text: 'F = 0.6 · Σ max(−4, lp(key))', options: { fontFace: 'Courier New', bold: true, fontSize: 12, breakLine: true } },
      { text: 'lp: log-frequency of the move’s step, karvai and contour keys in the 35 sheet lines (add-½ smoothing)', options: { color: MUTED, fontSize: 11, breakLine: true } },
      { text: 'N: +1.0 leap of 2 · +1.4 leap of 3 · +0.8 turn · +0.6 karvai inside an anga · −1.0 repeat', options: { fontSize: 11 } },
    ], { x: 8.58, y: 3.52, w: 4.0, h: 1.42, paraSpaceAfter: 2 });
    card(s, 8.4, 5.15, 4.33, 1.55, TINT, { noShadow: true });
    text(s, [
      { text: 'Kalpana score', options: { bold: true, color: KAAVI, fontSize: 13, breakLine: true } },
      { text: '(1 − c)·F + c·N + (1 − c/2)·I', options: { fontFace: 'Courier New', bold: true, fontSize: 12, breakLine: true } },
      { text: 'I: idiom terms keep at least half their weight, so high T means new phrases of the raga, not jumps it never makes', options: { color: MUTED, fontSize: 11, breakLine: true } },
      { text: 'Phrase-share target(T) = 0.70 − 0.20·T', options: { fontFace: 'Courier New', fontSize: 11 } },
    ], { x: 8.58, y: 5.22, w: 4.0, h: 1.42, paraSpaceAfter: 2 });
    s.addNotes('Measured by the test suite, free endings, one avartanam of Adi. Because tau never reaches zero, asking again at T = 0 still gives a different but conventional result.');
  }

  // ===== Section: components =====
  pres.addSection({ title: 'Components and methodology' });
  sectionSlide('Components and methodology', '02', 'Components and methodology', 'How each part works: alankaras, kalpana swaras, korvais, jathis, gamaka and the voice, the Raga Coach, the repertoire and the app.');

  // ===== 8. Alankara =====
  {
    const s = content('Components and methodology', 'Alankara Generator', 'The sheet’s pattern in every raga first, then new patterns the singer has not seen');
    const steps = [
      ['Transcribe the source', 'All 35 first lines of the 35 Tala Alankara sheet, note for note (sheet.js).'],
      ['Shift through the raga', 'Lines climb to tara Sa and mirror down: 9 − span lines each way, matching the sheet’s row counts.'],
      ['Adapt to janya ragas', 'A contour-preserving projection (dynamic programme) repairs illegal steps; changed swaras are flagged.'],
      ['New pattern on request', 'Exact sampling, up to 160 tries (τ widened 5% a try after the 40th), else enumerate ≤ 20,000 legal motifs; must differ in ≥ ¼ of slots.'],
    ];
    steps.forEach(([t, d], i) => {
      const y = 1.85 + i * 0.9;
      numCircle(s, i + 1, 0.6, y + 0.05, 0.55, KAAVI);
      text(s, [{ text: t, options: { bold: true, fontSize: 15, breakLine: true } }, { text: d, options: { fontSize: 13, color: MUTED } }],
        { x: 1.35, y, w: 5.2, h: 0.88 });
    });
    card(s, 0.6, 5.65, 5.95, 1.05, TINT, { noShadow: true });
    text(s, [
      { text: 'Hard constraints on a new motif  ', options: { bold: true, color: KAAVI, breakLine: true } },
      { text: 'exact tala length · starts on degree 0, ends on the top degree so lines connect · durations 1 or 2 · a karvai never crosses an anga line · steps ≤ 3 degrees (except a restart on Sa)', options: { color: INK } },
    ], { x: 0.8, y: 5.71, w: 5.6, h: 0.95, fontSize: 12, paraSpaceAfter: 2 });
    // tala grid table: Mohanam in Adi (real output)
    const lines = ['S R G R|S R|G P', 'R G P G|R G|P D', 'G P D P|G P|D Ṡ', 'Ṡ D P D|Ṡ D|P G', 'D P G P|D P|G R', 'P G R G|P G|R S'];
    const head = ['1', '2', '3', '4', '5', '6', '7', '8'];
    const border = (ci) => {
      const thick = { type: 'solid', pt: 2.5, color: HEX.kaavi }, thin = { type: 'solid', pt: 0.75, color: 'D8D2C2' };
      return [thin, (ci === 3 || ci === 5) ? thick : thin, thin, ci === 0 ? thick : thin];
    };
    const rows = [head.map((h, ci) => ({ text: h, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, align: 'center', fontSize: 12, border: border(ci) } }))];
    lines.forEach((ln, ri) => {
      const sw = ln.replace(/\|/g, ' ').split(/\s+/);
      rows.push(sw.map((x, ci) => ({ text: x, options: { align: 'center', fontSize: 16, bold: true, color: ri < 3 ? KAAVI : VERD, fill: { color: ri % 2 ? HEX.tint : 'F6F3EA' }, border: border(ci) } })));
    });
    text(s, 'Real output: Mohanam in Adi tala, the sheet’s line 5.1 adapted', { x: 6.9, y: 1.85, w: 5.83, h: 0.3, fontSize: 12, italic: true, color: MUTED });
    s.addTable(rows, { x: 6.9, y: 2.2, w: 5.83, colW: Array(8).fill(5.83 / 8), rowH: 0.36, fontFace: 'Calibri', valign: 'middle' });
    text(s, [{ text: 'Ascending  ', options: { color: KAAVI, bold: true } }, { text: '·  ', options: { color: MUTED } }, { text: 'Descending', options: { color: VERD, bold: true } },
      { text: '   ·   thick lines are anga boundaries', options: { color: MUTED } }], { x: 6.9, y: 4.8, w: 5.83, h: 0.3, fontSize: 12 });
    // stats
    const st = [['217,320', 'notes checked in 86 ragas × 35 talas'], ['0.30%', 'adjusted, all in 7 asymmetric janyas'], ['1,248', 'new patterns: legal, none repeated']];
    st.forEach(([n, l], i) => {
      const x = 6.9 + i * 1.98;
      text(s, n, { x, y: 5.3, w: 1.9, h: 0.6, fontSize: 28, bold: true, color: KAAVI, fontFace: 'Cambria' });
      text(s, l, { x, y: 5.92, w: 1.85, h: 0.7, fontSize: 12, color: MUTED });
    });
    s.addNotes('Hard constraints on a new motif: exact tala length; starts on degree 0 and ends on the top degree so lines connect; durations of 1 or 2; a karvai never crosses an anga line; steps of at most 3 degrees except a restart to Sa. Familiarity is learned from the 35 sheet lines with add-half smoothing.');
  }

  // ===== 9. Kalpana pipeline =====
  {
    const s = content('Components and methodology', 'Kalpana Swara Generator', 'A round is planned as tala-shaped phrases, then sampled left to right among moves that can still land correctly');
    const st = [
      ['Phrase plan', 'Half-avartanam phrases on the angas, each with a focal note'],
      ['Landing', 'The legal neighbours of the eduppu: lo(e) or hi(e)'],
      ['Forward reach', 'States: slot, swara, the move that arrived'],
      ['Ending', 'Graded mora, korvai or a free ending'],
      ['Backward feasibility', 'Which states can still reach the ending'],
      ['Sample', 'exp(score/τ) with idiom terms and a phrase-share target'],
    ];
    const bw = 1.86, gap = 0.192, y = 1.9;
    st.forEach(([t, d], i) => {
      const x = 0.6 + i * (bw + gap);
      card(s, x, y, bw, 1.75, i === 5 ? STONE : PAPER, { line: i === 5 ? HEX.stone : HEX.grey, r: 0.06 });
      numCircle(s, i + 1, x + bw / 2 - 0.22, y + 0.15, 0.44, i === 5 ? TURM : KAAVI, i === 5 ? INK : PAPER, 13);
      text(s, [{ text: t, options: { bold: true, fontSize: 13, color: i === 5 ? TURM : INK, breakLine: true } }, { text: d, options: { fontSize: 11, color: i === 5 ? PAPER : MUTED } }],
        { x: x + 0.1, y: y + 0.66, w: bw - 0.2, h: 1.05, align: 'center' });
      if (i < st.length - 1) arrow(s, x + bw + 0.01, y + 0.87, x + bw + gap - 0.01, y + 0.87, KAAVI, 1.75);
    });
    // real round
    card(s, 0.6, 3.95, 12.13, 2.75, TINT, { noShadow: true });
    text(s, 'Real output: Kalyani, Adi tala, second speed, creativity T = 0, seed 3, the composition resuming on Pa', { x: 0.85, y: 4.08, w: 11.6, h: 0.3, fontSize: 12, italic: true, color: MUTED });
    const tok = (t, c, b = true) => ({ text: t, options: { color: c, bold: b } });
    text(s, [
      tok('S  ', INK), tok('R  G  G  ', VERD), tok('M  ,  ', INK), tok('P  ', INK),
      tok('Ṡ  ', KAAVI), tok('|  ', MUTED, false), tok('Ṙ  Ṡ   ', KAAVI), tok('N  Ṡ  ', KAAVI), tok('|  ', MUTED, false), tok('N   ', KAAVI), tok('D  N  ', KAAVI), tok('D  ', TURM), tok('||', MUTED, false),
      tok('   → eduppu P', MUTED, false),
    ], { x: 0.85, y: 4.5, w: 11.6, h: 0.75, fontSize: 30, fontFace: 'Calibri', valign: 'middle' });
    const leg = [
      [VERD, 'R G G', 'attested janta fragment of a sourced Kalyani phrase (S144)'],
      [KAAVI, 'Ṡ Ṙ Ṡ · N Ṡ N · D N D', 'shift mora: one contour, a step nearer the eduppu each time'],
      [TURM, 'D', 'the round lands on D, the swara just above P, and never on P itself'],
    ];
    leg.forEach(([c, a, b], i) => {
      circle(s, 0.88, 5.45 + i * 0.4 + 0.08, 0.16, c);
      text(s, [{ text: a + '   ', options: { bold: true } }, { text: b, options: { color: MUTED } }], { x: 1.15, y: 5.45 + i * 0.4, w: 7.6, h: 0.32, fontSize: 13 });
    });
    card(s, 8.95, 5.3, 3.6, 1.3, PAPER, { noShadow: true, line: HEX.grey });
    text(s, [
      { text: 'Device catalogue (devices.js)', options: { bold: true, color: KAAVI, breakLine: true } },
      { text: 'Conventional: ', options: { bold: true } }, { text: 'run3–5, janta, dattu, turn, seq3/4, cadence', options: { color: MUTED, breakLine: true } },
      { text: 'Novel: ', options: { bold: true } }, { text: 'leap3/4, arpeggio, leap-fill, zig-zag, synco', options: { color: MUTED, breakLine: true } },
      { text: 'Phrase: ', options: { bold: true } }, { text: 'whole, octave ±1, fragment, sequence, inversion', options: { color: MUTED } },
    ], { x: 9.1, y: 5.36, w: 3.35, h: 1.2, fontSize: 11, paraSpaceAfter: 1 });
    s.addNotes('The six-stage pipeline keeps every v0.3 guarantee. The example is unedited output of the command line: vocal-gym kalpana --raga kalyani --aksharas 8 --temp 0 --seed 3.');
  }

  // ===== 10. Kalpana: landing, mora and measured =====
  {
    const s = content('Components and methodology', 'Kalpana: graded moras and guarantees', 'Three statements, two equal gaps, landing beside the eduppu: exact arithmetic in every one of 1,032 test moras');
    // mora diagrams
    const styles = [['shift', [3, 3, 3], 'same contour, one step nearer the eduppu each time'], ['gopuccha', [4, 3, 2], 'one swara dropped from the front each time'], ['srotovaha', [2, 3, 4], 'one swara added at the front each time']];
    const unit = 0.42, gapU = 1;
    text(s, 'Mora = S1 · q · S2 · q · S3  →  eduppu', { x: 0.6, y: 1.85, w: 6.8, h: 0.35, fontSize: 15, bold: true, color: KAAVI });
    styles.forEach(([name, lens, d], r) => {
      const y = 2.38 + r * 1.12;
      text(s, name, { x: 0.6, y, w: 1.4, h: 0.45, fontSize: 14, bold: true, valign: 'middle' });
      let x = 2.0;
      lens.forEach((L, k) => {
        s.addShape(S.ROUNDED_RECTANGLE, { x, y, w: L * unit, h: 0.45, fill: { color: [KAAVI, SAND, VERD][k] }, line: { color: PAPER, width: 1 }, rectRadius: 0.05 });
        s.addText(`S${k + 1}`, { x, y, w: L * unit, h: 0.45, fontSize: 12, bold: true, color: PAPER, align: 'center', valign: 'middle', margin: 0, isTextBox: true });
        x += L * unit;
        if (k < 2) {
          s.addShape(S.RECTANGLE, { x: x + 0.02, y: y + 0.1, w: gapU * unit - 0.04, h: 0.25, fill: { color: TURM, transparency: 55 }, line: { color: TURM, width: 0.75, dashType: 'dash' } });
          x += gapU * unit;
        }
      });
      s.addShape(S.LINE, { x: x + 0.08, y: y - 0.05, w: 0, h: 0.55, line: { color: INK, width: 2.25 } });
      text(s, 'eduppu', { x: x + 0.15, y, w: 0.9, h: 0.45, fontSize: 11, color: MUTED, valign: 'middle' });
      text(s, d, { x: 2.0, y: y + 0.5, w: 5.4, h: 0.35, fontSize: 12, color: MUTED });
    });
    // doughnut of mora styles
    s.addChart(pres.charts.DOUGHNUT, [{ name: 'Moras by style', labels: ['shift', 'gopuccha', 'srotovaha'], values: [642, 277, 113] }],
      Object.assign({}, AX, {
        x: 0.6, y: 5.6, w: 2.6, h: 1.15, chartColors: [HEX.kaavi, HEX.sand, HEX.verd], holeSize: 55, showLegend: false,
        showValue: false, showPercent: false, dataLabelColor: HEX.paper,
      }));
    text(s, [{ text: '1,032 moras over 86 ragas', options: { bold: true, breakLine: true } }, { text: '642 shift · 277 gopuccha · 113 srotovaha; 345 built from attested contours', options: { color: MUTED } }],
      { x: 3.25, y: 5.75, w: 4.2, h: 0.9, fontSize: 13 });
    // guarantees
    card(s, 7.8, 1.85, 4.93, 4.88, STONE);
    text(s, 'Every round, guaranteed', { x: 8.1, y: 2.05, w: 4.4, h: 0.35, fontSize: 16, bold: true, color: TURM });
    const g = [
      'Exactly aksharas × speed slots',
      'Ends on a legal neighbour of the eduppu, never on it (2,022 of 2,022 rounds)',
      'Stays between mandra Pa and tara Pa',
      'Obeys the raga’s direction rule on every step',
      'No hard-avoid subsequence from the profile',
      'No leap wider than a sixth outside attested phrases (no wider than a fifth, no tritone below T = 1.5)',
    ];
    g.forEach((t, i) => {
      text(s, '✓', { x: 8.1, y: 2.6 + i * 0.66, w: 0.3, h: 0.5, fontSize: 16, bold: true, color: VERDL });
      text(s, t, { x: 8.45, y: 2.6 + i * 0.66, w: 4.1, h: 0.62, fontSize: 13, color: PAPER });
    });
    s.addNotes('Mora arithmetic: shift uses u, u, u slots plus 2q; gopuccha u, u−1, u−2; srotovaha u, u+1, u+2. Junctions must step legally and never repeat. Asymmetric ragas may need one projected swara per statement; such moras are marked adjusted (6 of 1,032).');
  }

  // ===== kalpana scoring =====
  {
    const s = content('Components and methodology', 'Kalpana: scoring, idiom and leaps', 'Taste is a sum of small, named terms; leaps need a licence; the measured result at each temperature');
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 12 } });
    const terms = [
      ['Starts on a beat / off the beat', '+0.6 / −0.4', '— / +0.5'],
      ['Same device and direction as the previous', '+0.5', '−0.4'],
      ['Literal repeat of the previous device', '+0.2', '−1.0'],
      ['A phrase already used in this round', '−0.8', '—'],
      ['Held swara the raga does not rest on / alpa', '−0.4 / −0.3', '—'],
      ['Jiva swaras in the device', '+0.2 each, ≤ +0.4', '—'],
      ['Soft-avoid subsequence created', '−1.0', '—'],
      ['Generic device leaving Sa – tara Sa', '−0.3', '+0.5'],
      ['Move the raga’s phrases never make (idiom)', '−0.8 leap / −0.15 step', '—'],
      ['Each semitone of a leap beyond a major third', '−0.15', '—'],
    ];
    const body = terms.map((r, i) => r.map((c, k) => ({ text: c, options: { fontSize: 12, color: k === 0 ? INK : (k === 1 ? KAAVI : VERD), bold: k > 0, align: k ? 'center' : 'left', fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } })));
    s.addTable([[H('Context'), H('F (familiar)'), H('N (novel)')]].concat(body), {
      x: 0.6, y: 1.85, w: 7.0, colW: [4.0, 1.75, 1.25], rowH: 0.37, valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.03, 0.1, 0.03, 0.1],
    });
    card(s, 0.6, 6.05, 7.0, 0.65, STONE, { noShadow: true });
    text(s, [{ text: 'Sampling: ', options: { bold: true, color: TURM } }, { text: 'scores in two passes (an upper bound, then exact leap, register and avoid terms) until the rest is 15τ below the best; then ∝ exp(score / τ)', options: { color: PAPER } }],
      { x: 0.8, y: 6.07, w: 6.65, h: 0.6, fontSize: 12, valign: 'middle' });
    // leap rules
    card(s, 7.9, 1.85, 4.83, 2.45, TINT, { noShadow: true });
    text(s, [
      { text: 'A leap is licensed when it', options: { bold: true, color: KAAVI, breakLine: true } },
      { text: 'lies inside an attested phrase; lands on S, P or a nyasa, jiva or landing swara within a fifth; is a fourth, fifth or octave; or is inside an arpeggio at T ≥ 1', options: { breakLine: true } },
      { text: 'Hard filters outside attested phrases', options: { bold: true, color: KAAVI, breakLine: true } },
      { text: 'T < 1.5: no leap over a fifth (but the octave), no tritone, none onto an alpa swara, no two leaps one way.  T ≥ 1.5: none over a major sixth.  A span that cannot fill is rebuilt a level lower (stats.relaxed).', options: {} },
    ], { x: 8.1, y: 1.93, w: 4.5, h: 2.3, fontSize: 12, paraSpaceAfter: 3 });
    const HM = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 12, align: 'center' } });
    const meas = [
      ['Moves in the raga’s idiom', '97%', '90%', '75%'],
      ['Leaps in the raga’s idiom', '79%', '49%', '27%'],
      ['Unlicensed leaps per 8 slots', '0.06', '0.22', '1.00'],
      ['Unresolved, share of leaps', '6%', '15%', '42%'],
      ['Hard-avoid subsequences', '0', '0', '0'],
    ];
    const mb = meas.map((r, i) => r.map((c, k) => ({ text: c, options: { fontSize: 12, align: k ? 'center' : 'left', bold: k > 0, color: k ? KAAVI : INK, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } })));
    text(s, 'Measured over 86 ragas (idiom: 32 ragas with phrases)', { x: 7.9, y: 4.42, w: 4.83, h: 0.3, fontSize: 12, bold: true, color: KAAVI });
    s.addTable([[HM('Measure'), HM('T = 0'), HM('T = 1'), HM('T = 2')]].concat(mb), {
      x: 7.9, y: 4.75, w: 4.83, colW: [2.43, 0.8, 0.8, 0.8], rowH: 0.32, valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.02, 0.08, 0.02, 0.08],
    });
    s.addNotes('Scores from section 12.3 of the README; leap rules from 12.4; measurements from 12.8, printed by the test suite.');
  }

  // ===== 11. Korvai & tihai lab =====
  {
    const s = content('Components and methodology', 'Korvai & Tihai Lab', 'Counting in pulses turns every mora, tihai and korvai into a small equation the lab solves exactly');
    const f = [
      ['One avartanam', 'C = aksharas × kalai × gati', 'Adi, chatusra: 8 × 1 × 4 = 32'],
      ['Space to fill', 'N = cycles × C + eduppu − start', 'counted to the landing'],
      ['Mora / tihai', '3P + 2G = N', 'every solution, half-pulse gaps too'],
      ['Korvai', 'V + U = N,  30% ≤ V/N ≤ 70%', 'purvanga + uttaranga'],
      ['Chakradar', '3 × (M + 3t + 2g) + 2G = N', 'three statements of a tihai'],
    ];
    f.forEach(([t, eq, d], i) => {
      const y = 1.85 + i * 0.86;
      card(s, 0.6, y, 5.6, 0.76, i % 2 ? TINT : PAPER, { noShadow: true, line: HEX.tint });
      text(s, t, { x: 0.8, y, w: 1.6, h: 0.76, fontSize: 13, bold: true, color: KAAVI, valign: 'middle' });
      text(s, [{ text: eq, options: { fontFace: 'Courier New', bold: true, fontSize: 13, breakLine: true } }, { text: d, options: { fontSize: 11, color: MUTED } }],
        { x: 2.4, y: y + 0.06, w: 3.75, h: 0.66, valign: 'middle' });
    });
    // tihai on a 32-pulse Adi cycle
    text(s, 'A tihai filling one cycle of Adi (32 pulses):  P = 8, G = 4  →  8 + 4 + 8 + 4 + 8 = 32', { x: 6.6, y: 1.85, w: 6.13, h: 0.35, fontSize: 13, bold: true });
    const cw = 6.13 / 16, cy = 2.35;
    const kind = (p) => (p < 8 || (p >= 12 && p < 20) || p >= 24) ? 'P' : 'G';
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 16; c++) {
        const p = r * 16 + c, k = kind(p);
        const x = 6.6 + c * cw, y = cy + r * 0.75;
        const stmt = p < 8 ? 0 : p < 20 ? 1 : 2;
        s.addShape(S.RECTANGLE, { x: x + 0.02, y, w: cw - 0.04, h: 0.48, fill: { color: k === 'P' ? [KAAVI, SAND, VERD][stmt] : TINT }, line: { color: k === 'P' ? PAPER : HEX.grey, width: 0.75 } });
        if (c % 4 === 0) text(s, String(p + 1), { x, y: y + 0.5, w: cw, h: 0.2, fontSize: 9, color: MUTED, align: 'center' });
      }
    }
    text(s, [{ text: 'Three statements of 8 pulses, two gaps of 4: ', options: { bold: true } }, { text: 'the third statement ends on the last pulse, so the passage lands on the next sam.', options: { color: MUTED } }],
      { x: 6.6, y: 3.9, w: 6.13, h: 0.55, fontSize: 12 });
    // verification + lessons
    const st = [['264', 'entries of Balaji’s four charts reproduced'], ['113,064', 'moras laid out cell by cell over the 35 talas'], ['15', 'lessons, each worked live in the learner’s tala']];
    st.forEach(([n, l], i) => {
      const x = 6.6 + i * 2.06;
      text(s, n, { x, y: 4.7, w: 1.95, h: 0.6, fontSize: 28, bold: true, color: KAAVI, fontFace: 'Cambria' });
      text(s, l, { x, y: 5.32, w: 1.9, h: 0.7, fontSize: 12, color: MUTED });
    });
    text(s, [{ text: 'Engine: ', options: { bold: true, color: KAAVI } }, { text: 'korvaiFrame · moraSolutions · korvaiPlans · chakradarSolutions · trikaala · exploreSpace', options: { fontFace: 'Courier New', fontSize: 10 } }],
      { x: 0.6, y: 6.2, w: 5.6, h: 0.5, fontSize: 11 });
    text(s, 'Method after J. Balaji, \u201cKorvais in Karnatak Music\u201d (2024); mora rules after Nelson via Field (2018).', { x: 6.6, y: 6.25, w: 6.13, h: 0.45, fontSize: 12, italic: true, color: MUTED });
    s.addNotes('The lab replaced the jathi creator as the main rhythm tool. It covers the 35 suladi talas and the chapu talas, any gati, kalai, start and eduppu. 14,735 korvais and 1,640 chakradars were also laid out and checked; 4,653 exported scripts pass the jathi judge.');
  }

  // ===== 12. JathiScript & judge =====
  {
    const s = content('Components and methodology', 'JathiScript and the Jathi Judge', 'Students write jathis as text; the judge checks the arithmetic exactly, then scores six aspects of craft');
    card(s, 0.6, 1.85, 6.1, 4.85, STONE);
    text(s, 'examples/adi.jathi  (scores 100)', { x: 0.85, y: 1.98, w: 5.6, h: 0.3, fontSize: 12, bold: true, color: TURM });
    const code = [
      ['tala: adi   nadai: 4   avartanams: 2', VERDL],
      ['eduppu: sam   land: sam', VERDL],
      ['let A = tha-ka-dhi-mi', HEX.flour],
      ['let B = tha-ka-jho-nu', HEX.flour],
      ['$A $B $A $B |', HEX.paper],
      ['tha , dhi , $A |', HEX.paper],
      ['tha-ka-tha-ki-ta tha-ki-ta ||', HEX.paper],
      ['tha-ka-tha-ki-ta ka-tha-ki-ta tha-ki-ta', HEX.paper],
      ['{tha-dhi-gi-na-thom}/3', HEX.turmeric],
    ];
    text(s, code.map(([t, c], i) => ({ text: t, options: { color: c, breakLine: i < code.length - 1 } })),
      { x: 0.85, y: 2.4, w: 5.7, h: 3.3, fontFace: 'Courier New', fontSize: 14, paraSpaceAfter: 4 });
    text(s, 'gopuccha yati 5 → 4 → 3, then a teermanam of 3 × 5 + 2 × 3 = 21 matras landing on sam', { x: 0.85, y: 5.85, w: 5.7, h: 0.7, fontSize: 12, italic: true, color: VERDL });
    // gate
    text(s, '1  Correctness gate (any failure caps the score at 49)', { x: 7.05, y: 1.85, w: 5.7, h: 0.35, fontSize: 14, bold: true, color: KAAVI });
    const gates = ['Span and landing', 'Bars on anga lines', 'Opens at the eduppu', 'Ends with a teermanam'];
    gates.forEach((g, i) => chip(s, g, 7.05 + (i % 2) * 2.86, 2.3 + Math.floor(i / 2) * 0.42, 2.76, TINT, INK, 12, 0.34));
    text(s, '2  Six craft aspects (100 points)', { x: 7.05, y: 3.3, w: 5.7, h: 0.35, fontSize: 14, bold: true, color: KAAVI });
    s.addChart(pres.charts.DOUGHNUT, [{ name: 'Points', labels: ['Rhythmic integrity', 'Structure and form', 'Teermanam quality', 'Sollu idiom', 'Variety and creativity', 'Breathing room'], values: [20, 20, 15, 15, 15, 15] }],
      Object.assign({}, AX, {
        x: 7.0, y: 3.7, w: 5.75, h: 2.55, chartColors: [HEX.kaavi, HEX.sand, HEX.verd, HEX.turmeric, HEX.verdLight, HEX.muted], holeSize: 50,
        showLegend: true, legendPos: 'r', showValue: true, showPercent: false, dataLabelColor: HEX.paper, dataLabelFontSize: 11,
      }));
    text(s, '3  A computed fix: “Start with line 11: the phrases before the bar there are 1 matra short.”', { x: 7.05, y: 6.3, w: 5.7, h: 0.42, fontSize: 12, color: MUTED, italic: true });
    s.addNotes('The jathi generator stays in the API and command line. 12,417 generated jathis over 38 talas pass the gate; the judge’s weights are proposals until calibrated with teachers.');
  }

  // ===== 13. Gamaka renderer =====
  {
    const s = content('Components and methodology', 'Gamaka renderer', 'A rendering layer: it reads the finished notes and never changes them; every turn targets a raga note');
    // contour chart: rendered (every 4th point) vs plain notes
    const pts = contour.points.filter((_, i) => i % 4 === 0);
    const xs = pts.map(p => +p[0].toFixed(3));
    const plainY = xs.map(x => { const r = contour.rendered.find(n => x >= n.t0 && x < n.t1) || contour.rendered[contour.rendered.length - 1]; return r.p; });
    s.addChart(pres.charts.SCATTER, [
      { name: 'time', values: xs },
      { name: 'Notes as written (plain playback)', values: plainY },
      { name: 'Rendered gamaka contour', values: pts.map(p => +p[1].toFixed(3)) },
    ], Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 7.5, h: 3.55, chartColors: [HEX.grey, HEX.kaavi], lineSize: 2.5, lineDataSymbol: 'none',
      valAxisMinVal: -2, valAxisMaxVal: 16, valAxisMajorUnit: 2, valGridLine: grid(), catGridLine: { style: 'none' },
      catAxisMinVal: 0, catAxisMaxVal: 7, catAxisMajorUnit: 1,
      showValAxisTitle: true, valAxisTitle: 'Semitones above Sa  (S 0 · G 4 · P 7 · Ṡ 12)', showCatAxisTitle: true, catAxisTitle: 'Seconds',
      showLegend: true, legendPos: 't',
    }));
    text(s, 'Real output: the Kalyani round of the earlier slides at 100% gamaka. G swings between R and M; descending notes are touched from above (nokku).', { x: 0.6, y: 5.37, w: 7.5, h: 0.45, fontSize: 11, italic: true, color: MUTED });
    text(s, 'Degradation ladder: when a shape does not fit the note’s time', { x: 0.6, y: 5.85, w: 7.5, h: 0.3, fontSize: 12, bold: true, color: KAAVI });
    const lad = ['0  full shape', '1  fewer cycles', '2  onset + CPN only', '3  plain note'];
    lad.forEach((t, i) => {
      const x = 0.6 + i * 1.9;
      box(s, x, 6.2, 1.72, 0.5, t, null, { fill: [PAPER, TINT, TINT, TINT][i], line: HEX.grey, tSize: 11, noShadow: true });
      if (i < 3) arrow(s, x + 1.72, 6.45, x + 1.9, 6.45, MUTED, 1.25);
    });
    // model + dial
    card(s, 8.45, 1.8, 4.28, 2.35, TINT, { noShadow: true });
    text(s, 'The model (Viraraghavan et al.)', { x: 8.65, y: 1.92, w: 3.9, h: 0.3, fontSize: 14, bold: true, color: KAAVI });
    text(s, [
      { text: 'CPN: ', options: { bold: true } }, { text: 'constant-pitch note, within ±0.3 semitone for ≥ 80 ms', options: { breakLine: true } },
      { text: 'STA: ', options: { bold: true } }, { text: 'a stationary point, the turn inside a movement', options: { breakLine: true } },
      { text: 'Joins: ', options: { bold: true } }, { text: 'half-cosine moves that keep their length in seconds as tempo rises', options: {} },
    ], { x: 8.65, y: 2.3, w: 3.9, h: 1.8, fontSize: 13, paraSpaceAfter: 4 });
    text(s, 'The intensity dial', { x: 8.45, y: 4.3, w: 4.2, h: 0.3, fontSize: 14, bold: true, color: KAAVI });
    const dial = [['0', 'straight notes, exactly the plain playback'], ['0.3', 'natural motion, raga-defining gamakas only'], ['0.55', 'performative: rules at 70–90% reach (default)'], ['1', 'heavy: every rule at full reach and cycles']];
    dial.forEach(([v, d], i) => {
      const y = 4.68 + i * 0.5;
      chip(s, v, 8.45, y + 0.04, 0.62, [TINT, TURM, SAND, KAAVI][i], i < 2 ? INK : PAPER, 11, 0.32);
      text(s, d, { x: 9.2, y, w: 3.55, h: 0.42, fontSize: 13, valign: 'middle' });
    });
    s.addNotes('Rules for 23 ragas are transcribed from sourced prose (5 heavy, 6 medium, 12 light); the other ragas get a conservative light default plus the swara grammar. When a shape does not fit a note, a ladder drops cycles, then keeps only the onset, then goes plain.');
  }

  // ===== gamaka implementation =====
  {
    const s = content('Components and methodology', 'Gamaka: how a note becomes a contour', 'renderGamaka(notes, { raga, slotSec, intensity, seed }) resolves each note, then shapes, fits and humanises it');
    const st = [
      ['Context', 'neighbours, direction, length in seconds, janta, leap (resolve.js)'],
      ['Choose a rule', 'most specific gamakaRender rule → swara grammar G1–G6 → light default'],
      ['Overrides', 'landing held plain ≥ 0.25 s; no jaru over a wide leap; plain after 4 oscillating notes'],
      ['Shape', 'kampita, andolita, nokku, odukkal, jaru, sphurita, orikkai (shapes.js)'],
      ['Fit to time', 'ladder rungs 0–3; transitions keep their seconds (contour.js)'],
      ['Natural motion', 'rounded turns, overshoot, drift, seeded variation; then expression'],
    ];
    const bw = 1.86, gap = 0.192, y = 1.85;
    st.forEach(([t, d], i) => {
      const x = 0.6 + i * (bw + gap);
      card(s, x, y, bw, 1.65, PAPER, { line: HEX.grey, r: 0.06 });
      numCircle(s, i + 1, x + 0.12, y + 0.12, 0.38, VERD, PAPER, 12);
      text(s, t, { x: x + 0.56, y: y + 0.12, w: bw - 0.62, h: 0.38, fontSize: 13, bold: true, valign: 'middle' });
      text(s, d, { x: x + 0.12, y: y + 0.6, w: bw - 0.22, h: 1.0, fontSize: 11, color: MUTED });
      if (i < st.length - 1) arrow(s, x + bw + 0.01, y + 0.82, x + bw + gap - 0.01, y + 0.82, VERD, 1.5);
    });
    // constants table
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 12 } });
    const k = [
      ['SEMITONE_SEC', '0.05 s', 'shortest swing per semitone', 'S210'],
      ['CYCLE_MIN / MAX', '0.25 / 0.5 s', 'oscillation cycle; fewer, never faster', 'S205'],
      ['PEAK_CENTS', '25 c', 'overshoot per semitone of depth', 'S210'],
      ['CPN', '≥ 80 ms', 'within ±0.3 st; kept by notes ≥ 0.2 s', 'S193'],
      ['LEAP_MAX', '0.16 s', 'no move is slowed past this', '—'],
    ];
    const kb = k.map((r, i) => r.map((c, j) => ({ text: c, options: { fontSize: 11, fontFace: j === 0 ? 'Courier New' : undefined, bold: j < 2, color: j === 1 ? KAAVI : (j === 3 ? VERD : INK), fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } })));
    text(s, 'Timing constants (constants.js), each from a source', { x: 0.6, y: 3.7, w: 6.4, h: 0.3, fontSize: 13, bold: true, color: KAAVI });
    s.addTable([[H('Constant'), H('Value'), H('Meaning'), H('Src')]].concat(kb), {
      x: 0.6, y: 4.05, w: 6.4, colW: [1.6, 1.05, 3.15, 0.6], rowH: 0.42, valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.02, 0.07, 0.02, 0.07],
    });
    // marks on the real round
    card(s, 7.3, 3.7, 5.43, 3.0, STONE);
    text(s, '$ vocal-gym kalpana --raga kalyani --gamaka full', { x: 7.5, y: 3.8, w: 5.1, h: 0.3, fontSize: 11, bold: true, color: TURM, fontFace: 'Courier New' });
    text(s, [
      { text: 'S R G~(R–M) G~(R–M) M , P Ṡ |', options: { breakLine: true } },
      { text: 'Ṙ~(Ṡ–Ṙ) (Ṙ)Ṡ N Ṡ | (Ṡ)N D N~(D–N) (N)D ||', options: {} },
    ], { x: 7.5, y: 4.15, w: 5.1, h: 0.75, fontSize: 15, bold: true, color: PAPER });
    text(s, [
      { text: 'G~(R–M)', options: { bold: true, color: TURM } }, { text: '  kampita between R and M (rule from S144)', options: { breakLine: true } },
      { text: '(Ṙ)Ṡ', options: { bold: true, color: TURM } }, { text: '  touched from the swara above: nokku', options: { breakLine: true } },
      { text: 'R held plain:', options: { bold: true, color: TURM } }, { text: ' "R2 held flat beside the oscillating G3" (grammar G6, S202)', options: { breakLine: true } },
      { text: 'Data: ', options: { bold: true, color: TURM } }, { text: 'gamakaRender rules for 23 ragas: 5 heavy, 6 medium, 12 light; every rule has a source and, where judged, an interpretation note', options: {} },
    ], { x: 7.5, y: 4.95, w: 5.1, h: 1.7, fontSize: 11, color: PAPER, paraSpaceAfter: 3 });
    s.addNotes('Every decision the resolver makes names its rule and source, which the pitch view shows on hover. The mora statements share statement 1’s template, moved along the scale.');
  }

  // ===== 14. Gamaka grammar & voice =====
  {
    const s = content('Components and methodology', 'Swara grammar and the sung voice', 'Rules from the literature decide each swara’s gamaka; an expression layer and a source–filter voice sing it');
    const rules = [
      ['S and P are plain', 'They are achala; the voice rests on them.'],
      ['R1 and D1 lean into S and P', 'They rest below and rise to the swara in spurts.'],
      ['One of two neighbours is flat', 'If G3 oscillates in Kalyani, the R2 beside it is held straight.'],
      ['A semitone below the next is straight', 'R2 before G2 stays plain and G2 takes the gamaka.'],
      ['Timing has limits', '≥ 50 ms per semitone; a cycle takes 250–500 ms; fewer cycles at speed, never faster ones.'],
      ['Coarticulation', 'An oscillation starts where the previous swara left the voice.'],
    ];
    const w = 3.0, h = 1.42;
    rules.forEach(([t, d], i) => {
      const x = 0.6 + (i % 2) * (w + 0.22), y = 1.85 + Math.floor(i / 2) * (h + 0.2);
      card(s, x, y, w, h);
      text(s, [{ text: t, options: { bold: true, fontSize: 14, color: KAAVI, breakLine: true } }, { text: d, options: { fontSize: 12, color: MUTED } }],
        { x: x + 0.18, y: y + 0.14, w: w - 0.36, h: h - 0.25, paraSpaceAfter: 3 });
    });
    // voice pipeline (vertical)
    const vx = 7.35, vw = 5.38;
    text(s, 'From notes to a singing voice', { x: vx, y: 1.85, w: vw, h: 0.35, fontSize: 15, bold: true, color: KAAVI });
    const vp = [
      ['FaMusic', 'Notes from a generator', 'unchanged: gamaka is a rendering layer only'],
      ['FaWaveSquare', 'renderGamaka', 'pitch contour from rules, grammar and natural motion'],
      ['FaSlidersH', 'Expression layer', 'phrases and breaths, stress on samam and angas, swells, soft endings'],
      ['FaMicrophoneAlt', 'Source–filter voice', 'harmonics to 5.4 kHz through vowel formants; breath, jitter, shimmer; consonants lead the beat by 0.1 s'],
    ];
    for (let i = 0; i < vp.length; i++) {
      const [ic, t, d] = vp[i];
      const y = 2.3 + i * 1.1;
      await iconCircle(s, ic, vx, y + 0.12, 0.6, i === 3 ? VERD : KAAVI);
      text(s, [{ text: t, options: { bold: true, fontSize: 14, breakLine: true } }, { text: d, options: { fontSize: 12, color: MUTED } }],
        { x: vx + 0.8, y: y + 0.02, w: vw - 0.8, h: 0.85, valign: 'middle' });
      if (i < vp.length - 1) arrow(s, vx + 0.3, y + 0.74, vx + 0.3, y + 1.2, MUTED, 1.5);
    }
    chip(s, 'Same voice in the playground, the app (POST /api/render) and WAV export', vx, 6.42, vw, TINT, INK, 11, 0.3);
    s.addNotes('Every rule names its source in the pitch view. The grammar follows Vedavalli (2002) and Schachter (2015, after Powers); timing follows the papers on the literature slides. None of this has had a listening test yet; that is in the future scope.');
  }

  // ===== 15. Raga Coach pipeline =====
  {
    const s = content('Components and methodology', 'Raga Coach: Sing and see', 'Pitch in cents above the singer’s own Sa, then two readings of the contour; sound never leaves the device');
    const r1 = 2.95, h = 0.95;
    box(s, 0.6, r1, 1.85, h, 'Singer', 'drone in earphones', { fill: TINT, line: HEX.tint });
    arrow(s, 2.45, r1 + h / 2, 2.75, r1 + h / 2, KAAVI, 2);
    box(s, 2.75, r1, 1.95, h, 'YIN pitch tracker', '10 ms frames, on the device', { fill: PAPER, line: HEX.kaavi, tColor: KAAVI });
    arrow(s, 4.7, r1 + h / 2, 5.0, r1 + h / 2, KAAVI, 2);
    box(s, 5.0, r1, 1.95, h, 'Cents above Sa', '1200·log2(f / Sa): any Sa', { fill: PAPER, line: HEX.kaavi, tColor: KAAVI });
    // branch A
    const ax = 7.45, aw = 2.4, rx = 10.25, rw = 2.48;
    const ya = 1.85, yb = 4.05;
    box(s, ax, ya, aw, 1.0, 'Held and sustained notes', '≥ 0.15 s steady, or ≥ 0.6 s with vibrato', { fill: PAPER, line: HEX.verd, tColor: VERD });
    box(s, rx, ya, rw, 1.0, 'A · Rules', 'swara outside the raga within 35 c (50 c sustained); measured intonation', { fill: VERD, line: HEX.verd, tColor: PAPER, dColor: PAPER });
    arrow(s, ax + aw, ya + 0.5, rx, ya + 0.5, VERD, 2);
    box(s, ax, yb, aw, 1.0, '3 s contour windows', 'octave-shifted, six input channels', { fill: PAPER, line: HEX.sand, tColor: SAND });
    box(s, rx, yb, rw, 1.0, 'B · Contrast model', 'TCN: 40 ragas + 20 mistake classes; experimental, off by default', { fill: SAND, line: HEX.sand, tColor: PAPER, dColor: PAPER });
    arrow(s, ax + aw, yb + 0.5, rx, yb + 0.5, SAND, 2);
    arrow(s, 6.95, r1 + 0.3, ax, ya + 0.6, KAAVI, 2);
    arrow(s, 6.95, r1 + 0.65, ax, yb + 0.4, KAAVI, 2);
    // review
    const yr = 5.45;
    card(s, 0.6, yr, 12.13, 1.25, STONE);
    text(s, 'Take review', { x: 0.85, y: yr + 0.13, w: 3, h: 0.35, fontSize: 15, bold: true, color: TURM });
    text(s, 'Flagged moments with the swara named  ·  hear the difference, sing it again  ·  time on each swara  ·  where concert singers hold each swara  ·  the ragas the take fits',
      { x: 0.85, y: yr + 0.5, w: 11.6, h: 0.65, fontSize: 14, color: PAPER });
    arrow(s, rx + rw / 2, ya + 1.0, rx + rw / 2 - 0.0, yb, VERD, 1.75);
    arrow(s, rx + rw / 2, yb + 1.0, rx + rw / 2, yr, SAND, 2);
    // scope chips
    text(s, 'Scope', { x: 0.6, y: 4.15, w: 1, h: 0.3, fontSize: 12, bold: true, color: MUTED });
    ['Mayamalavagowla', 'Mohanam', 'Kharaharapriya', 'Kalyani'].forEach((r, i) => chip(s, r, 0.6 + (i % 2) * 2.0, 4.5 + Math.floor(i / 2) * 0.4, 1.9, TINT, INK, 11, 0.32));
    text(s, 'The phrase check is off by default; its flags are drawn apart from the rules, never as verdicts.', { x: 4.7, y: 4.4, w: 2.55, h: 0.95, fontSize: 11, italic: true, color: MUTED });
    s.addNotes('Two views of one contour. Held notes are read as swaras and checked by explainable rules. Everything in movement goes to the learned contrast model, which flags a window when a neighbouring raga or a known mistake explains it better than the chosen raga. A take is reviewed in a web worker.');
  }

  // ===== coach implementation =====
  {
    const s = content('Components and methodology', 'Raga Coach: implementation', 'Three stages, all in the browser: YIN pitch, the held-note rules, and the contrast network in plain JavaScript');
    const w = 3.88;
    const cols = [0.6, 0.6 + w + 0.245, 0.6 + 2 * (w + 0.245)];
    // YIN
    text(s, '1  YIN pitch (pitch-track.js)', { x: cols[0], y: 1.85, w, h: 0.32, fontSize: 14, bold: true, color: KAAVI });
    card(s, cols[0], 2.22, w, 1.45, STONE, { noShadow: true });
    text(s, [
      { text: 'd(τ)  = Σᵢ (xᵢ − xᵢ₊τ)²', options: { breakLine: true } },
      { text: 'd′(τ) = d(τ) · τ / Σⱼ≤τ d(j)', options: { breakLine: true } },
      { text: 'τ*    = first dip of d′ below 0.12', options: { breakLine: true } },
      { text: 'f₀    = sr / parabola-refined τ*', options: { breakLine: true } },
      { text: 'clarity = 1 − d′(τ*)', options: {} },
    ], { x: cols[0] + 0.18, y: 2.3, w: w - 0.3, h: 1.6, fontFace: 'Courier New', fontSize: 12, color: PAPER });
    text(s, [
      { text: 'Audio decimated to ~24 kHz; 30 ms window every 10 ms; 65–1100 Hz.', options: { bullet: true, breakLine: true } },
      { text: 'A bridge keeps a lenient reading (0.30) only when it continues the line (within 60 c, or 200 c of the last 0.15 s median).', options: { bullet: true, breakLine: true } },
      { text: 'PitchFollower.push(chunk) gives exactly trackPitch’s frames, for any chunk size.', options: { bullet: true } },
    ], { x: cols[0], y: 3.85, w, h: 2.8, fontSize: 12, paraSpaceAfter: 6 });
    // rules
    text(s, '2  Reading the line', { x: cols[1], y: 1.85, w, h: 0.32, fontSize: 14, bold: true, color: VERD });
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 11 } });
    const rr = [
      ['cents', '1200·log₂(f / Sa), median of 5'],
      ['held note', 'within 30 c of its mean ≥ 80 ms'],
      ['judged', 'held ≥ 0.15 s'],
      ['foreign', 'within 35 c of a missing position'],
      ['sustained', '0.2 s mean; ≥ 0.4 s runs within 25 c'],
      ['vibrato ok', 'voice within 70 c for 90% of frames'],
      ['sustain margin', '50 c, nearest position'],
      ['turns', 'turning-point rule, Mayamalavagowla'],
    ];
    const rb = rr.map((r, i) => r.map((c, j) => ({ text: c, options: { fontSize: 11, bold: j === 0, color: j === 0 ? VERD : INK, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } })));
    s.addTable([[H('Step'), H('Setting (HELD_ / SUSTAIN_DEFAULTS)')]].concat(rb), {
      x: cols[1], y: 2.22, w, colW: [1.2, w - 1.2], rowH: 0.4, valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.02, 0.07, 0.02, 0.07],
    });
    text(s, 'Settings measured on 204 concert recordings; change them only with new measurements.', { x: cols[1], y: 6.0, w, h: 0.6, fontSize: 11, italic: true, color: MUTED });
    // model
    text(s, '3  The network in the browser', { x: cols[2], y: 1.85, w, h: 0.32, fontSize: 14, bold: true, color: SAND });
    const ms = [
      ['gridContour', '10 ms grid, cents above Sa'],
      ['octaveShift', 'median voiced pitch moved near 900 c'],
      ['modelInput', '3 s windows every 1 s, ≥ 50% voiced → [n, 6, 300]'],
      ['runModel', 'batch-norm folded into convs; 461 KB of base64 weights; ~45 ms a window; within 1e-3 of PyTorch'],
      ['readModel', 'combined flag; Mayamalavagowla: neighbour 6.14, mistake 4.63, set on the current tracker'],
    ];
    ms.forEach(([f, d], i) => {
      const y = 2.22 + i * 0.78;
      card(s, cols[2], y, w, 0.7, TINT, { noShadow: true });
      text(s, [{ text: f, options: { bold: true, fontFace: 'Courier New', fontSize: 11, color: SAND, breakLine: true } }, { text: d, options: { fontSize: 11 } }],
        { x: cols[2] + 0.12, y: y + 0.03, w: w - 0.24, h: 0.64, valign: 'middle' });
    });
    text(s, 'take-worker.js runs all three off the main thread: a 10-minute take is read in about a minute on a laptop.', { x: cols[2], y: 6.18, w, h: 0.5, fontSize: 11, italic: true, color: MUTED });
    s.addNotes('The JavaScript must stay equal to the research code: evaluate_singer.py, pos_input, combine.py, turning_points. A shared fixture in test/conformance-model.test.js checks it. Since version 0.12 the tracker reads 30 ms windows with the bridge: on the singer\u2019s takes it keeps 92% of the frames RMVPE hears as voiced (78% before) and 84% in fast movement (52% before), and the line breaks half as often. The Mayamalavagowla thresholds were set again on its contours (section 10.14 of the research document).');
  }

  // ===== 16. Held-note rule results =====
  {
    const s = content('Components and methodology', 'Why judge held notes', 'On 204 concert recordings the rule is nearly silent on correct singing, and loud when a foreign swara is held');
    s.addChart(pres.charts.BAR, [
      { name: 'Correct singing of the raga (false flags)', labels: ['Mayamalavagowla', 'Mohanam', 'Kharaharapriya', 'Kalyani'], values: [0.10, 0.28, 0.32, 0.21] },
      { name: 'Its neighbour sung: Kamavardhini, Kalyani, Harikambhoji, Sankarabharanam', labels: ['Mayamalavagowla', 'Mohanam', 'Kharaharapriya', 'Kalyani'], values: [1.29, 4.18, 9.54, 2.17] },
    ], Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 7.3, h: 4.9, barDir: 'col', barGrouping: 'clustered', chartColors: [HEX.verd, HEX.kaavi], barGapWidthPct: 60,
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0.00', valAxisMinVal: 0, valAxisMaxVal: 10, valAxisMajorUnit: 2,
      valGridLine: grid(), catGridLine: { style: 'none' }, showLegend: true, legendPos: 'b',
      showTitle: true, title: 'Flags per minute of singing, held 0.15 s or more (CompMusic)', titleFontSize: 13, titleColor: HEX.ink,
    }));
    const f = [
      ['One false flag every 3–10 minutes', 'on professionals’ correct singing (35 c, 0.15 s). Sustained notes add 11 flags in 806 minutes.'],
      ['Gamaka is why frames fail', 'Kharaharapriya’s G2 swings up to the G3 position: one held point cannot decide G2 from G3.'],
      ['Some mistakes are never held', 'Kalyani’s M2 is held 22 s in 221 minutes; M1 sung for it in passing needs the learned model.'],
      ['Swaras are not equal-tempered', 'G3 sits 5–14 c flat, N3 15–24 c sharp: Sing and see shows where concert singers hold each swara.'],
    ];
    f.forEach(([t, d], i) => {
      const y = 1.85 + i * 1.22;
      numCircle(s, i + 1, 8.25, y + 0.04, 0.45, i < 1 ? VERD : KAAVI, PAPER, 13);
      text(s, [{ text: t, options: { bold: true, fontSize: 14, breakLine: true } }, { text: d, options: { fontSize: 12, color: MUTED } }],
        { x: 8.85, y, w: 3.88, h: 1.15 });
    });
    s.addNotes('The diagonal of the CompMusic table. The neighbour bars are low for Kamavardhini and Sankarabharanam because professionals rarely hold M2: the rule cannot see a wrong swara that is not held. That is the job of model B. With sustained notes added (section 10.13), the false-flag rates are 0.10, 0.29, 0.32 and 0.24 a minute.');
  }

  // ===== 17. Contrast model =====
  {
    const s = content('Components and methodology', 'The raga contrast model', 'A small TCN trained with outlier exposure beat histogram, position and pretrained-encoder models');
    const labels = ['RISE, fine-tuned', 'RISE, frozen', 'Position head + OE', 'Position head', 'Histogram + OE', 'Pitch histogram', 'TCN + OE (chosen)'];
    const vals = [21, 31, 37, 37, 39, 41, 61];
    s.addChart(pres.charts.BAR, [
      { name: 'Other models', labels, values: vals.map((v, i) => (i === 6 ? 0 : v)) },
      { name: 'Chosen', labels, values: vals.map((v, i) => (i === 6 ? v : 0)) },
    ], Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 6.9, h: 4.6, barDir: 'bar', barGrouping: 'stacked', chartColors: [HEX.grey, HEX.kaavi], barGapWidthPct: 45,
      showValue: true, dataLabelPosition: 'inEnd', dataLabelFormatCode: '0"%";;;', valAxisMinVal: 0, valAxisMaxVal: 70, valAxisMajorUnit: 10,
      valAxisLabelFormatCode: '0"%"', valGridLine: grid(), catGridLine: { style: 'none' }, showLegend: false,
      showTitle: true, title: 'Neighbour windows caught at 2% false flags (mean of 4 ragas)', titleFontSize: 12, titleColor: HEX.ink,
    }));
    text(s, 'OE = outlier exposure: warped correct singing added as examples of the mistake.', { x: 0.6, y: 6.42, w: 6.9, h: 0.3, fontSize: 11, italic: true, color: MUTED });
    // architecture strip
    const ax = 7.85, aw = 4.88;
    text(s, 'Network', { x: ax, y: 1.8, w: aw, h: 0.3, fontSize: 14, bold: true, color: KAAVI });
    const net = [['3 s window', '6 channels: cents, position sin/cos'], ['Dilated CNN', '5 layers, 64 channels, ~10⁵ weights'], ['60 classes', '40 ragas + 20 single-swara mistakes']];
    net.forEach(([t, d], i) => {
      const x = ax + i * 1.66;
      box(s, x, 2.15, 1.5, 1.05, t, d, { fill: i === 1 ? STONE : PAPER, line: i === 1 ? HEX.stone : HEX.grey, tColor: i === 1 ? TURM : INK, dColor: i === 1 ? PAPER : MUTED, tSize: 12, dSize: 10 });
      if (i < 2) arrow(s, x + 1.5, 2.675, x + 1.66, 2.675, KAAVI, 1.5);
    });
    card(s, ax, 3.4, aw, 0.62, TINT, { noShadow: true });
    text(s, [{ text: 'flag = log p(n | w) − log p(r | w)', options: { fontFace: 'Courier New', bold: true, fontSize: 13, breakLine: true } }, { text: 'n: a neighbouring raga or mistake class · r: the chosen raga · w: a window', options: { fontSize: 11, color: MUTED } }], { x: ax + 0.15, y: 3.4, w: aw - 0.3, h: 0.62, valign: 'middle' });
    const pts = [
      ['98%', 'of held-out recordings named among 17 ragas (92% among 40)'],
      ['12–74%', 'of wrong swaras sung only in movement caught at 2% false flags, the swara named'],
    ];
    card(s, ax, 5.75, aw, 0.95, STONE, { noShadow: true });
    text(s, [{ text: 'Training: ', options: { bold: true, color: TURM } }, { text: '480 CompMusic recordings (40 ragas × 12), 116,232 windows, 4 folds by whole recording, outlier exposure + 20 mistake classes; 2 h 39 min for 4 folds on a laptop CPU', options: { color: PAPER } }],
      { x: ax + 0.15, y: 5.78, w: aw - 0.3, h: 0.9, fontSize: 11, valign: 'middle' });
    pts.forEach(([n, d], i) => {
      const y = 4.2 + i * 0.75;
      text(s, n, { x: ax, y, w: 1.45, h: 0.7, fontSize: 20, bold: true, color: KAAVI, fontFace: 'Cambria', valign: 'middle' });
      text(s, d, { x: ax + 1.5, y, w: aw - 1.5, h: 0.7, fontSize: 12, color: INK, valign: 'middle' });
    });
    s.addNotes('Means are of the per-raga figures for Kalyani, Mayamalavagowla, Kharaharapriya and Mohanam (TCN + OE: 51, 71, 52 and 70%). Cross-validation is by whole recording, so no performance is in both train and test. On other singers the model over-flags, which is why it stays experimental.');
  }

  // ===== 18. Pitch tracker benchmark =====
  {
    const s = content('Components and methodology', 'Choosing the pitch tracker', 'YIN matches neural trackers on held notes when the drone is in earphones, and fails when it reaches the microphone');
    s.addChart(pres.charts.BAR, [
      { name: 'Drone in earphones (solo voice)', labels: ['RMVPE', 'SwiftF0', 'PESTO', 'CREPE tiny', 'YIN + bridge (app)'], values: [97.9, 97.6, 97.9, 93.1, 96.7] },
      { name: 'Drone reaching the microphone', labels: ['RMVPE', 'SwiftF0', 'PESTO', 'CREPE tiny', 'YIN + bridge (app)'], values: [97.3, 93.0, 97.8, 91.4, 81.1] },
    ], Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 7.4, h: 4.9, barDir: 'col', barGrouping: 'clustered', chartColors: [HEX.verd, HEX.kaavi], barGapWidthPct: 55,
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0.0;;;', valAxisMinVal: 0, valAxisMaxVal: 100, valAxisMajorUnit: 20,
      valAxisLabelFormatCode: '0"%"', valGridLine: grid(), catGridLine: { style: 'none' }, showLegend: true, legendPos: 'b',
      showTitle: true, title: 'Frames within 50 cents of the true pitch (Saraga Melody Synth, exact pitch)', titleFontSize: 12, titleColor: HEX.ink,
    }));
    const st = [
      ['1.8 c', 'YIN’s median error on held notes with earphones: the best of five trackers', VERD],
      ['21.1%', 'of held notes off by more than 35 cents when the drone is in the microphone', KAAVI],
      ['88%', 'of voiced frames kept with earphones (65% before the bridge); gamaka error 8.1 c, from 12.4', SAND],
    ];
    st.forEach(([n, d, c], i) => {
      const y = 1.85 + i * 1.22;
      card(s, 8.35, y, 4.38, 1.08, TINT, { noShadow: true });
      text(s, n, { x: 8.55, y, w: 1.6, h: 1.08, fontSize: 26, bold: true, color: c, fontFace: 'Cambria', valign: 'middle' });
      text(s, d, { x: 10.15, y, w: 2.45, h: 1.08, fontSize: 12, valign: 'middle' });
    });
    card(s, 8.35, 5.6, 4.38, 1.1, STONE);
    text(s, [{ text: 'Decision: ', options: { bold: true, color: TURM } }, { text: 'YIN with the bridge in the app, no library, drone in earphones; RMVPE for research; SwiftF0 if earphones cannot be required.', options: { color: PAPER } }],
      { x: 8.55, y: 5.68, w: 4.0, h: 0.95, fontSize: 13, valign: 'middle' });
    s.addNotes('60 excerpts of 30 s from the five test artists of Saraga-Carnatic-Melody-Synth, where pitch is known exactly. The earphone rule is now measured on real audio too. YIN is the app\u2019s tracker since version 0.12: 30 ms windows, with a bridge that keeps a lenient reading when it continues the line (out/pitch_bench_v013.json). The other trackers are from out/pitch_bench.json. With the drone in the microphone, the neural trackers hold up and YIN does not: median error on held notes RMVPE 2.1 c, SwiftF0 3.4 c, CREPE tiny 4.4 c, PESTO 7.9 c, YIN 48 c.');
  }

  // ===== 19. Results on the singer =====
  {
    const s = content('Components and methodology', 'Raga Coach on a real singer’s voice', 'One singer, one Mayamalavagowla session, wrong swaras planted a semitone off, scored with the current tracker');
    const st = [
      ['77–86%', 'of wrong swaras that contain a held note caught by the rules, the swara named', KAAVI],
      ['21 / 21', 'sustained wrong swaras, held 0.8–2.5 s, caught once sustained notes were added', VERD],
      ['0.33', 'false flags a minute on the correct takes (held-note rule, suspect take left out)', SAND],
      ['12–24%', 'caught by the phrase check alone at 2% false flags, out of sample; off by default', MUTED],
    ];
    st.forEach(([n, d, c], i) => {
      const x = 0.6 + i * 3.1;
      card(s, x, 1.85, 2.88, 2.25);
      text(s, n, { x: x + 0.2, y: 2.0, w: 2.5, h: 0.9, fontSize: 36, bold: true, color: c, fontFace: 'Cambria', valign: 'middle' });
      text(s, d, { x: x + 0.2, y: 2.95, w: 2.5, h: 1.05, fontSize: 13, color: MUTED });
    });
    text(s, 'How it was tested', { x: 0.6, y: 4.35, w: 6, h: 0.35, fontSize: 15, bold: true, color: KAAVI });
    const how = ['Two pitch shifters (phase vocoder and WORLD) agree: catches are not an artefact', 'Sham stretches processed without a shift are never flagged more than untouched ones', 'Model thresholds set on the other takes only (leave one take out), five replications'];
    how.forEach((t, i) => {
      text(s, '✓', { x: 0.6, y: 4.8 + i * 0.6, w: 0.3, h: 0.5, fontSize: 15, bold: true, color: VERD });
      text(s, t, { x: 0.95, y: 4.8 + i * 0.6, w: 5.6, h: 0.55, fontSize: 13 });
    });
    card(s, 7.0, 4.35, 5.73, 2.35, STONE);
    text(s, 'Read with care', { x: 7.25, y: 4.5, w: 5.2, h: 0.35, fontSize: 15, bold: true, color: TURM });
    text(s, [
      { text: 'A planted mistake is a shifted right note, not a learner’s real error.', options: { bullet: true, breakLine: true } },
      { text: 'Four in five planted stretches contain a held note, which favours the rules.', options: { bullet: true, breakLine: true } },
      { text: 'Wrong swaras in fast runs are still mostly missed: pitch alone cannot tell them from gamaka.', options: { bullet: true, breakLine: true } },
      { text: 'The model stays experimental: its thresholds come from one session of one singer.', options: { bullet: true } },
    ], { x: 7.25, y: 4.88, w: 5.3, h: 1.78, fontSize: 12, color: PAPER, paraSpaceAfter: 4 });
    s.addNotes('Recorded on 9 December 2026 on a phone, drone in earphones: scale, alapana and two compositions. With YIN and the bridge (version 0.12), the rules catch 61–76% of all planted mistakes over five runs, and 8–33% of those sung only in movement; on all four correct takes the held-note rule flags 0.74 times a minute and the turning-point rule 0.55. How much the model adds to the rules was measured only before the bridge (0–2 points). Sections 10.12–10.14 of the research document have the Wilson intervals.');
  }

  // ===== repertoire pipeline =====
  {
    const s = content('Components and methodology', 'Repertoire: import, read and sing', '1,548 blog posts become notation on the tala grid; 98% of 21,578 lines fill whole cycles; only the importer writes the data');
    const st = [
      ['Blogger JSON feed', 'Carnatic Music Notations (Balaji J.), credited; 25 posts a request'],
      ['repertoire-html.js', 'each table on its column grid: rowspan, colspan, underline runs'],
      ['import-repertoire.js', 'scale rows, sections, sangatis, sahitya under swaras, tala and units per beat'],
      ['Corrections', '371 marking slips in 142 compositions fixed, the original kept'],
      ['data/repertoire/', 'index.json + c/<id>.json, one per composition, 11 MB'],
    ];
    const bw = 2.27, gap = 0.195, y = 1.85;
    st.forEach(([t, d], i) => {
      const x = 0.6 + i * (bw + gap);
      box(s, x, y, bw, 1.25, t, d, { fill: i === 4 ? STONE : PAPER, line: i === 4 ? HEX.stone : HEX.grey, tColor: i === 4 ? TURM : KAAVI, dColor: i === 4 ? PAPER : MUTED, tSize: 13, dSize: 11 });
      if (i < st.length - 1) arrow(s, x + bw + 0.01, y + 0.62, x + bw + gap - 0.01, y + 0.62, KAAVI, 1.5);
    });
    const cols = [
      ['Reading and singing', KAAVI, [
        'repertoire.js reads the compact cell notation; a swara without a digit takes its raga’s variant in that direction',
        'units per beat: the largest that makes rows fill whole cycles with every cell on an anga line',
        'playPlan: one grid per section, 2 cells a unit at double speed, 4 at four times; lead-ins, joins, links kept in time',
        '/api/render sings it with the raga’s gamaka (434 compositions) or the swara grammar',
      ]],
      ['A singer’s corrections', VERD, [
        'each change is a row of notation_edits (server/edits.js): before, after, time, reason',
        'rows are only added; an undo is a new row; applyEdits lays them over the import when read',
        'cleanCell / cleanLine enforce real swaras the raga has; a line off the cycle only warns',
        'octaveChecks: spike, leap and piece tests give 933 octave questions to review',
      ]],
      ['Chords (chords.js)', SAND, [
        'chordsIn(raga): triads (major, minor, sus, power, dim, aug) whose tones are all raga swaras',
        'harmonise: per anga or cycle, the chord that holds most of the melody, weighted by duration, with bonuses on beats',
        'changes only when it gains; worked out with Sa = C, then named in the player’s Sa',
        'voicing: root −24 to −13, chord under Sa; played on a synthesized grand piano',
      ]],
    ];
    const w = 3.88;
    cols.forEach(([t, c, items], i) => {
      const x = 0.6 + i * (w + 0.245);
      card(s, x, 3.35, w, 3.35);
      text(s, t, { x: x + 0.2, y: 3.45, w: w - 0.4, h: 0.35, fontSize: 15, bold: true, color: c });
      text(s, items.map((it, k) => ({ text: it, options: { bullet: true, breakLine: k < items.length - 1 } })),
        { x: x + 0.2, y: 3.85, w: w - 0.35, h: 2.8, fontSize: 12, paraSpaceAfter: 5 });
    });
    s.addNotes('Of the 21,578 swara lines, 19,983 fill whole cycles; 354 are tagged off the cycle and sung as written, because the right correction is a singer’s call. The repertoire is never used to train anything.');
  }

  // ===== app and server =====
  {
    const s = content('Components and methodology', 'The app and the server', 'An installable web app over a small Node server: the engine runs in both, and accounts stay on one machine');
    // pages
    card(s, 0.6, 1.85, 3.9, 4.85);
    text(s, 'App pages (app/js/pages/)', { x: 0.8, y: 1.95, w: 3.5, h: 0.35, fontSize: 14, bold: true, color: KAAVI });
    const pages = ['Home', 'Practice', 'Repertoire', 'Alankaras', 'Kalpana', 'Korvai lab', 'Melakartas', 'Jathi judge', 'Sing and see', 'Voice Check', 'Phrase review', 'Learn', 'Account'];
    pages.forEach((p, i) => chip(s, p, 0.8 + (i % 2) * 1.75, 2.4 + Math.floor(i / 2) * 0.38, 1.65, i === 8 ? VERD : PAPER, i === 8 ? PAPER : INK, 11, 0.3));
    text(s, [
      { text: 'Hash routes (#/sing); a practice timer bar that follows the user across tools; ', options: {} },
      { text: 'sw.js', options: { fontFace: 'Courier New' } }, { text: ' caches the shell for offline use; Web Audio for drone, tala and voice.', options: { breakLine: true } },
      { text: 'Voice Check ', options: { bold: true, color: VERD } }, { text: 'collects a daily sung probe, measured on the device; it does not judge a voice and is not a medical test.', options: {} },
    ], { x: 0.8, y: 5.08, w: 3.55, h: 1.55, fontSize: 11, color: MUTED, paraSpaceAfter: 4 });
    // routes
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 12 } });
    const routes = [
      ['Generate', '/api/alankara · /api/kalpana · /api/jathi/generate · judge · /api/mela · /api/katapayadi'],
      ['Sing', '/api/render: notes → contour + expression for the voice'],
      ['Inspire', '/api/kalpana/inspire: optional suggested lines from Claude, fitted and checked by the engine'],
      ['Accounts', '/api/auth/* (password, email code, Google) · /api/account/*'],
      ['Practice', 'routines · log · summary (streaks) · share a routine by link'],
      ['Repertoire', 'edits · edits/save · restore · changes · octave-ok'],
      ['Research', '/api/voice/* (numbers only) · /api/review/* (phrase review)'],
    ];
    const rb = routes.map((r, i) => r.map((c, j) => ({ text: c, options: { fontSize: 11, bold: j === 0, color: j === 0 ? KAAVI : INK, fontFace: j === 1 ? 'Calibri' : undefined, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } })));
    text(s, 'JSON API (server/api.js validates and explains)', { x: 4.75, y: 1.85, w: 4.6, h: 0.35, fontSize: 14, bold: true, color: KAAVI });
    s.addTable([[H('Group'), H('Routes')]].concat(rb), {
      x: 4.75, y: 2.25, w: 4.6, colW: [1.1, 3.5], rowH: [0.36, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56, 0.56], valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.03, 0.08, 0.03, 0.08],
    });
    // db
    card(s, 9.6, 1.85, 3.13, 4.85, STONE);
    text(s, 'SQLite: 13 tables', { x: 9.8, y: 1.95, w: 2.8, h: 0.35, fontSize: 14, bold: true, color: TURM });
    const tables = ['users', 'sessions', 'identities', 'login_codes', 'routines', 'routine_shares', 'logs', 'notation_edits', 'octave_ok', 'voice_checks', 'phrase_reviews', 'phrase_suggestions', 'meta'];
    text(s, tables.map((t, i) => ({ text: t, options: { breakLine: i < tables.length - 1 } })),
      { x: 9.8, y: 2.4, w: 2.8, h: 3.4, fontFace: 'Courier New', fontSize: 12, color: PAPER, paraSpaceAfter: 2 });
    text(s, 'node:sqlite (Node 22.13+), var/vocal-gym.db; recordings are never uploaded', { x: 9.8, y: 5.85, w: 2.8, h: 0.75, fontSize: 11, color: VERDL });
    s.addNotes('The korvai lab and the repertoire compute in the page: the server also serves src/engine as ES modules at /engine/. The inspiration route needs an API key and returns 503 without one; the engine checks every suggested line before it is sung.');
  }

  // ===== 21. Testing =====
  {
    const s = content('Components and methodology', 'Verification', 'Each guarantee is a property the test suite checks over every raga and tala, not over a few examples');
    s.addChart(pres.charts.BAR, [
      { name: 'Checked properties', labels: ['Jathi', 'Kalpana phrases', 'Kalpana rhythm', 'Raga profiles', 'Kalpana', 'Repertoire', 'Alankara', 'Korvai'], values: [50.6, 31.0, 24.0, 16.0, 185.5, 250.0, 310.7, 350.0] },
    ].map(sr => {
      const order = sr.values.map((v, i) => [v, sr.labels[i]]).sort((a, b) => a[0] - b[0]);
      return { name: sr.name, labels: order.map(o => o[1]), values: order.map(o => o[0]) };
    }), Object.assign({}, AX, {
      x: 0.6, y: 1.8, w: 7.3, h: 4.9, barDir: 'bar', chartColors: [HEX.kaavi], barGapWidthPct: 45,
      showValue: true, dataLabelPosition: 'outEnd', dataLabelFormatCode: '0"k"', valAxisMinVal: 0, valAxisMaxVal: 400, valAxisMajorUnit: 100,
      valAxisLabelFormatCode: '0"k"', valGridLine: grid(), catGridLine: { style: 'none' }, showLegend: false,
      showTitle: true, title: 'Checked properties by test file (largest suites; several are lower bounds)', titleFontSize: 12, titleColor: HEX.ink,
    }));
    card(s, 8.25, 1.85, 4.48, 2.1, STONE);
    text(s, '3.3 million', { x: 8.5, y: 2.0, w: 4.0, h: 0.85, fontSize: 40, bold: true, color: TURM, fontFace: 'Cambria' });
    text(s, 'checked properties in 182 tests, about 70 seconds on a laptop CPU', { x: 8.5, y: 2.85, w: 4.0, h: 0.9, fontSize: 14, color: PAPER });
    const t = [
      ['Smoke test', 'jsdom drives every control of the built pages'],
      ['End to end', 'the app in headless Chrome or Edge'],
      ['Research parity', 'the JavaScript model matches PyTorch within 1e-3 on a shared fixture'],
    ];
    t.forEach(([a, b], i) => {
      const y = 4.2 + i * 0.85;
      numCircle(s, '✓', 8.25, y + 0.05, 0.42, VERD, PAPER, 13);
      text(s, [{ text: a, options: { bold: true, fontSize: 14, breakLine: true } }, { text: b, options: { fontSize: 12, color: MUTED } }], { x: 8.85, y, w: 3.88, h: 0.8 });
    });
    s.addNotes('Examples: every one of the 35 sheet lines note for note; the direction rule on 217,320 notes; 12,600 korvai frames with every solution of 3P + 2G; every imported composition within range. npm run check runs the profiles, the tests, the build and the smoke test.');
  }

  // ===== Section: literature =====
  pres.addSection({ title: 'Literature review' });
  sectionSlide('Literature review', '03', 'Literature review', 'The papers behind the hardest parts: constrained generation, rhythm, gamaka, pitch tracking and raga conformance.');

  async function litSlide(title, takeaway, cards, notes, cols = 3) {
    const s = content('Literature review', title, takeaway);
    const rows = Math.ceil(cards.length / cols);
    const gx = 0.25, gy = 0.25;
    const w = (12.13 - (cols - 1) * gx) / cols, h = (4.88 - (rows - 1) * gy) / rows;
    cards.forEach(([cite, venue, finding, use], i) => {
      const x = 0.6 + (i % cols) * (w + gx), y = 1.85 + Math.floor(i / cols) * (h + gy);
      card(s, x, y, w, h);
      text(s, [
        { text: cite, options: { bold: true, fontSize: 15, color: KAAVI, breakLine: true } },
        { text: venue, options: { italic: true, fontSize: 12, color: MUTED, breakLine: true } },
        { text: finding, options: { fontSize: 13, color: INK, breakLine: true } },
        { text: '→ ', options: { bold: true, fontSize: 13, color: VERD } },
        { text: use, options: { fontSize: 13, color: VERD, bold: true } },
      ], { x: x + 0.2, y: y + 0.15, w: w - 0.4, h: h - 0.25, paraSpaceAfter: 5 });
    });
    if (notes) s.addNotes(notes);
    return s;
  }

  await litSlide('Constrained generation and rhythm', 'Making rules hard and taste soft, and what a kalpana round and a korvai are', [
    ['Pachet & Roy (2011)', 'Markov constraints: steerable generation of Markov sequences. Constraints 16(2)', 'Compiles control constraints into Markov generation so every sequence produced satisfies them, without generate-and-test.', 'Feasibility tables with weighted sampling'],
    ['Geng et al. (2023)', 'Grammar-constrained decoding for structured NLP tasks without finetuning. EMNLP', 'Masks every token a grammar forbids at decoding time, so outputs are well formed by construction.', 'Offer only legal moves, then sample'],
    ['Sambamoorthy; Morris (2011)', 'South Indian Music, Book IV; Morris on kalpana svaras', 'What a svara kalpana is: rounds of growing length, phrases resting on the raga’s notes, a koraippu and a closing korvai.', 'Phrase plan and kalpana sessions'],
    ['R. Field (2018, 2024)', 'Analyses of kalpana svaras and moras, AAWM; after D. Nelson', 'Transcriptions show phrases with focal notes, streams that run on, and moras of three statements with two equal gaps.', 'Focal notes, rhymes, graded moras'],
    ['J. Balaji (2024)', 'Korvais in Karnatak Music: improvisation through training. Shanlax IJASH 12(2), CC BY-SA', 'Charts of mora totals and offsets per tala, purvanga and uttaranga ratios, yatis and the 1-2-4 rule, worked korvais.', 'Korvai lab, tested on his 264 chart entries'],
    ['Raberg (2017); digitabla', 'Carnatic rhythmic elements, Berklee Today; Hindustani tihai and chakradar forms', 'The mora as statement–gap–statement–gap–statement; damdar and bedam tihais; chakradar lengths 33, 81 and 113.', 'Tihai and chakradar arithmetic'],
  ], 'Generation literature gives the method; Carnatic musicology gives the structure the generators must respect.');

  await litSlide('Gamaka: how Carnatic pitch moves', 'Measured pitch curves and performers’ accounts became the renderer’s rules and constants', [
    ['Viraraghavan, Aravind & Murthy', 'ISMIR 2017; ISMIR 2018; arXiv 1711.02318', 'Pitch is constant-pitch notes plus stationary points; a transient lasts ~100 ms; at double speed, held notes stretch 6–12× but transients only 2–3.5×.', 'CPN + STA model; transitions keep their seconds'],
    ['S. K. Subramanian (2013)', 'Modeling gamakas of Carnatic music, PhD thesis, NUS (and Subramanian, Wyse & McGee 2012)', 'A movement takes at least 50 ms per semitone; short peaks overshoot by 25 c per semitone of depth; a stage-plus-dance view of gamaka.', 'Speed limit and peak overshoot'],
    ['M. Subramanian (2009, 2012)', 'Automatic computer synthesis of gamakams (Gaayaka); 2nd CompMusic Workshop', 'An oscillation cycle takes 250–500 ms; at speed there are fewer cycles, not faster ones; the voice anchors on one side.', 'Cycle limits and anchors'],
    ['L. Pearson (2016)', 'Coarticulation and gesture in South Indian raga performance. Music Analysis 35(3)', 'A gamaka starts where the previous svara ended; in Todi, ga and ni turn at the R2 and D2 positions, foreign to the scale.', 'Coarticulation; Todi’s measured turns'],
    ['Nuttall, Serra & Pearson', 'DLfM 2024; ICASSP 2025 workshops', 'Deep clustering of 2,077 svaras in Bhairavi: the neighbouring svaras and the duration decide a svara’s form.', 'Context-dependent swara grammar'],
    ['Krishna & Ishwar (2012)', 'Karnatik music: svara, gamaka, phraseology and raga identity. CompMusic Workshop', 'A kampita meanders between neighbours (M1 as G3 P G3); N3 and M2 sit close to S and P; an articulated svara is followed by a lighter one.', 'Grammar rules G3c and G4m'],
  ], 'Eight papers are summarised with what was and was not implemented in docs/research/gamaka-papers.md.');

  await litSlide('Raga Coach: pitch, tonic and data', 'What to track pitch with, how to work on any Sa, and what data exists', [
    ['Plaja-Roglans et al. (2023)', 'Repertoire-specific vocal pitch data generation for Carnatic music. TISMIR 6(1)', 'Resynthesises Carnatic vocals on their own pitch, giving audio with exactly known pitch; trains FTANet-Carnatic.', 'Benchmark data with exact pitch'],
    ['Wei et al. (2023); Riou et al. (2023)', 'RMVPE, Interspeech; PESTO, ISMIR', 'RMVPE tracks vocal pitch robustly over accompaniment; PESTO is a tiny self-supervised, transposition-equivariant tracker.', 'RMVPE for research; both benchmarked'],
    ['de Cheveigné & Kawahara (2002)', 'YIN, a fundamental frequency estimator for speech and music. JASA 111(4)', 'A difference-function estimator with no learned weights, fast enough for live use.', 'The app’s tracker, 1.7 c on held notes'],
    ['Kim et al. (2018); SwiftF0 (2025)', 'CREPE, ICASSP; SwiftF0, arXiv 2508.18440', 'A long-standing CNN baseline, and a ~96K-parameter tracker reported robust at low SNR.', 'Benchmarked; SwiftF0 is the fallback'],
    ['Salamon, Gulati & Serra (2012); Gulati et al. (2014)', 'Tonic identification, ISMIR; JNMR 43(1)', 'Automatic tonic identification reaches about 90–93% on Indian art music.', 'Declare Sa, convert to cents, check it'],
    ['CompMusic Raga Recognition dataset', '480 concert recordings, 40 ragas × 12; pitch and tonic, CC BY 4.0', '12 recordings in each of the four ragas and in each single-swara neighbour, about 124 hours.', 'Rule measurement and model training'],
  ], 'All pitch is converted to cents above the declared Sa, so every later model is independent of the tonic by construction.');

  await litSlide('Raga Coach: mistakes and raga models', 'Recognising a raga is solved; saying where a singer left it is not', [
    ['Kumar, Jaiswal, Singh & Arora (2026)', 'Automatic detection and analysis of singing mistakes for music pedagogy. arXiv 2602.06917', 'The only public mistake-labelled singing set (M3); rule, CNN, CRNN and TCN detectors; frame and event F1 with a 200 ms collar.', 'Evaluation protocol; TCN family'],
    ['Morsi et al. (2023)', 'Score-independent detection of conspicuous mistakes in piano performances. ISMIR', 'Synthetic mistakes help but do not replace real ones (F 0.78 real vs 0.62 synthetic pretraining).', 'Planted mistakes only test; learner data next'],
    ['Hendrycks, Mazeika & Dietterich (2019)', 'Deep anomaly detection with outlier exposure. ICLR', 'Showing a model examples of outliers in training sharpens its detection of unseen ones.', 'Warped mistakes: the largest single gain'],
    ['Ganguli & Rao (2017, 2018)', 'Modeling the ungrammatical in a raga performance, ISMIR; allied raga pairs, TISMIR 1(1)', 'Ungrammatical moments and allied ragas are separable through pitch distributions and phrase-level evidence.', 'Contrast with neighbour ragas'],
    ['ShrutiSense (2025)', 'Microtonal modelling and correction in Indian classical music. arXiv 2508.01498', 'A finite-state grammar prohibits illegal transitions; the cheapest legal path measures distance from the raga.', 'Decode against all 12 positions, not the raga'],
    ['Vijayan, Nuttall & Serra (2026)', 'A raga-independent encoder for svara representation (RISE). DLfM', 'A pretrained encoder of svara shape, independent of the raga by design.', 'Tried on a Colab T4 and dropped'],
  ], 'Closed-set raga recognition reaches about 95% on CompMusic subsets, but none of it says where a singer went wrong.');

  // ===== research gap =====
  {
    const s = content('Literature review', 'Research gap and our contribution', 'What prior work leaves open, and what Vocal Gym adds');
    const H = (t) => ({ text: t, options: { bold: true, color: PAPER, fill: { color: HEX.stone }, fontSize: 14, valign: 'middle' } });
    const row = (a, b, c, i) => [
      { text: a, options: { bold: true, color: KAAVI, fontSize: 13, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } },
      { text: b, options: { color: INK, fontSize: 13, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } },
      { text: c, options: { color: INK, fontSize: 13, fill: { color: i % 2 ? HEX.tint : 'F6F3EA' } } },
    ];
    const data = [
      ['Exercise generation', 'Fixed books; music generators with no hard rules', 'Alankaras, kalpana swaras and korvais valid by construction, with creativity as a dial'],
      ['Raga feedback', 'Recognition says which raga, not where the singer left it', 'Flags the moment, names the swara and the raga it sounds like'],
      ['Mistake detection', 'Needs a reference take to compare against', 'An alapana has none: a model of the raga stands in for it'],
      ['Gamaka synthesis', 'Per-composition systems; rules spread over many papers', 'Sourced rules for 23 ragas, a grammar for every raga, an intensity dial'],
      ['Rhythm pedagogy', 'Korvais taught through worked examples', 'Every solution for any tala, gati, kalai and eduppu, checked cell by cell'],
    ];
    const rows = [[H('Aspect'), H('Prior work'), H('Vocal Gym')]].concat(data.map((d, i) => row(d[0], d[1], d[2], i)));
    s.addTable(rows, {
      x: 0.6, y: 1.85, w: 12.13, colW: [2.4, 4.4, 5.33], rowH: [0.5, 0.82, 0.82, 0.82, 0.82, 0.82], fontFace: 'Calibri', valign: 'middle',
      border: { type: 'solid', pt: 0.75, color: 'D8D2C2' }, margin: [0.06, 0.15, 0.06, 0.15],
    });
    s.addNotes('Prior raga-recognition systems reach about 95% on closed sets but do not localise errors. The M3 dataset is the closest mistake-detection work, but it compares a learner to a teacher’s take.');
  }

  // ===== Conclusion =====
  pres.addSection({ title: 'Conclusion and future scope' });
  {
    const s = content('Conclusion and future scope', 'Conclusion', 'A practice room whose exercises cannot break the music, that sings them, and is beginning to listen', true);
    const pts = [
      ['FaShieldAlt', 'Hard guarantees hold', '3.3 million checked properties; no generated output breaks a raga or tala rule, at any temperature.'],
      ['FaSlidersH', 'Creativity is measurable', 'From T = 0 to 2, swaras from attested phrases fall from 63% to 24% while novelty rises from 9% to 57%.'],
      ['FaBookOpen', 'Knowledge is sourced', '100 raga profiles with citations; gamaka rules for 23 ragas drawn from eight papers and performers’ accounts.'],
      ['FaMicrophoneAlt', 'Listening has begun', 'Held-note rules: 0.1–0.3 false flags a minute on concert singing, about three in four held wrong swaras caught on a real voice.'],
      ['FaFlask', 'Honest about the limits', 'The learned model stays experimental; gamaka awaits a listening test; teachers have not yet reviewed the phrases.'],
    ];
    for (let i = 0; i < pts.length; i++) {
      const [ic, t, d] = pts[i];
      const y = 1.85 + i * 0.97;
      await iconCircle(s, ic, 0.6, y + 0.08, 0.62, i === 4 ? SAND : KAAVI, HEX.paper);
      text(s, t, { x: 1.45, y, w: 3.4, h: 0.8, fontSize: 18, bold: true, color: TURM, valign: 'middle', fontFace: 'Cambria' });
      text(s, d, { x: 4.9, y, w: 7.83, h: 0.8, fontSize: 15, color: PAPER, valign: 'middle' });
    }
    s.addNotes('The central claim is the architecture: rules as feasibility, taste as scores. It is what makes "temperature can never produce a wrong answer" true by construction.');
  }

  // ===== Future scope =====
  {
    const s = content('Conclusion and future scope', 'Future scope', 'From one singer’s session to a coach tested on learners, then personalisation');
    const ph = [
      ['Phase 2', 'Listening', 'months 4–10', ['Learners’ recordings with labelled mistakes', 'Fine-tune and test the model on unseen sessions', 'Kalpana tutor: swara-name vs pitch check', 'Drone cancellation; more ragas']],
      ['Phase 3', 'Personalisation', 'months 10–18', ['Personal strain model from Voice Check', 'Safe bandit warm-up prescription', 'Judge and gamaka calibrated with teachers', 'Teacher dashboard; dataset release']],
      ['Phase 4', 'Expansion', 'months 18–24', ['Hindustani packs', 'A style-agnostic Voice Check', 'Institutions and teachers', 'Papers on generation, conformance and tutoring']],
    ];
    // timeline line
    s.addShape(S.LINE, { x: 0.9, y: 2.25, w: 11.5, h: 0, line: { color: HEX.grey, width: 2 } });
    const w = 3.88;
    ph.forEach(([p, t, m, items], i) => {
      const x = 0.6 + i * (w + 0.245);
      numCircle(s, i + 2, x + w / 2 - 0.3, 1.95, 0.6, [KAAVI, VERD, SAND][i], PAPER, 18);
      card(s, x, 2.8, w, 3.9);
      text(s, [{ text: `${p}: ${t}`, options: { bold: true, fontSize: 17, color: [KAAVI, VERD, SAND][i], breakLine: true } }, { text: m, options: { fontSize: 12, color: MUTED } }],
        { x: x + 0.25, y: 2.95, w: w - 0.5, h: 0.75 });
      text(s, items.map((it, k) => ({ text: it, options: { bullet: true, breakLine: k < items.length - 1 } })),
        { x: x + 0.25, y: 3.8, w: w - 0.45, h: 2.75, fontSize: 15, paraSpaceAfter: 10 });
    });
    s.addNotes('Phase 1 (practice core and engine) is what this project delivered, with Phase 2 begun through the Raga Coach. The most important next input is people: a teacher panel and learners’ recordings sung to the protocol in section 8 of the coach document.');
  }

  // ===== Thank you =====
  {
    const s = pres.addSlide({ masterName: 'VG_TITLE', sectionTitle: 'Conclusion and future scope' });
    s.addText('Thank you', { placeholder: 'title' });
    s.addText('Questions and a live demonstration: alankaras, a kalpana round with gamaka, the korvai lab and Sing and see', { placeholder: 'body' });
    text(s, 'Vocal Gym  ·  MoM EL', { x: 1.5, y: 0.6, w: 8, h: 0.75, fontSize: 16, color: C.accent5, valign: 'middle' });
    s.addNotes('Suggested demo order: npm start, then the playground or app: an alankara in Misra Jhampa, a Kalyani kalpana round at 55% gamaka, the korvai lab for Adi, and Sing and see on Mayamalavagowla with earphones.');
  }

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log('wrote', OUT);
}

build().catch(e => { console.error(e); process.exit(1); });
