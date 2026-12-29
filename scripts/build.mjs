// Builds the README's static SVG assets into assets/, each in a dark and a light variant.
//
//   npm run build        (plain Node 20+, no dependencies)
//
// What the page says lives in scripts/content.mjs; colours and type in scripts/lib/theme.mjs.
// Full-width assets use a 1200-unit viewBox and are shown 820 px wide; cards use 840 units and are shown
// 410 px wide, so two sit side by side on desktop and stack on a phone. Every asset keeps a transparent
// gutter on its right edge only: panels start at x = 0, in line with the README's text, and two cards placed
// with no whitespace between them end up 8 px apart.
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Doc, rect, line, circle, path, group, n } from './lib/svg.mjs';
import { measure, wrapBalanced } from './lib/text.mjs';
import { themes, type } from './lib/theme.mjs';
import * as content from './content.mjs';

const OUT = fileURLToPath(new URL('../assets/', import.meta.url));
const FULL = 1200;
const FULL_R = FULL - 12; // right edge of full-width panels (an 8 px gutter at 820 px)
const CARD = 840;
const CARD_R = CARD - 16; // right edge of card panels (an 8 px gutter at 410 px)
const PAD = 40;
const CL = PAD; // card content, left and right
const CR = CARD_R - PAD;
const CMID = CARD_R / 2;

const up = (s) => s.toUpperCase();
const hex2rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => {
  const A = hex2rgb(a);
  const B = hex2rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('');
};
const hair = (t, extra = {}) => ({ stroke: t.hair, 'stroke-opacity': t.hairOpacity, 'stroke-width': 2, ...extra });
const toneOf = (t, tone) => (tone === 'cyan' ? t.cyan : tone === 'amber' && !t.quiet ? t.amber : t.text);

function panel(doc, t, w, h) {
  if (t.quiet) return void doc.add(line(0, 1, w, 1, hair(t, { 'stroke-opacity': t.hairOpacity * 1.8 })));
  doc.add(rect(0, 0, w, h, { fill: t.panel }));
  doc.add(rect(1, 1, w - 2, h - 2, { fill: 'none', ...hair(t) }));
}

// A number that may mix faces: strings in the number face, {mono: '→'} in JetBrains Mono.
function value(doc, t, v, { size, x, y, fill }) {
  const parts = (Array.isArray(v) ? v : [v]).map((s) =>
    typeof s === 'string' ? { str: s, ...type('number', size) } : { str: s.mono, font: 'mono-500', size: size * 0.82, tracking: 0 },
  );
  let cx = x;
  for (const p of parts) {
    doc.text(p.str, { font: p.font, size: p.size, tracking: p.tracking, x: cx, y, fill });
    cx += measure(p.str, p);
  }
  return cx - x;
}

// Outlined, square-cornered chips in a row; wraps when the row is full. Returns the y below the last row.
function chips(doc, t, labels, { x, y, maxWidth, size = 16, h = 40, gap = 10, stroke, fill }) {
  let cx = x;
  let cy = y;
  for (const label of labels) {
    const opts = type('label', size, { tracking: size * 0.22 });
    const w = measure(up(label), opts) + 28;
    if (cx > x && cx + w > x + maxWidth) {
      cx = x;
      cy += h + gap;
    }
    doc.add(rect(cx + 1, cy + 1, w - 2, h - 2, { fill: 'none', stroke: stroke ?? t.hair, 'stroke-opacity': stroke ? 0.75 : t.hairOpacity * 2.2, 'stroke-width': 2 }));
    doc.text(up(label), { ...opts, x: cx + 14, y: cy + h / 2 + size * 0.36, fill: fill ?? t.body });
    cx += w + gap;
  }
  return cy + h;
}

// ---------------------------------------------------------------------------------------------------------
// The hero: the name small, the pitch large, one number as proof. The sidebar already shows the name.
function hero(t) {
  const p = content.person;
  const left = 58;
  const w = FULL_R;
  const H = 272;
  const s = p.proof;
  const doc = new Doc({ width: FULL, height: H, title: `${p.name.join(' ')}, ${p.title}. ${p.pitch.join(' ')} ${s.value} ${s.caption.join(' ')}.` });
  panel(doc, t, w, H);
  if (!t.quiet) {
    doc.def(`<linearGradient id="progress" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${t.cyan}"/><stop offset="1" stop-color="${t.amber}"/></linearGradient>`);
    doc.add(rect(0, 0, 430, 3, { fill: 'url(#progress)' }));
  }
  doc.add(rect(left, 54, 9, 9, { fill: t.cyan }));
  doc.text(up(`${p.name.join(' ')} · ${p.title}`), { ...type('label', 16), x: left + 24, y: 64, fill: t.muted });
  const size = 56;
  p.pitch.forEach((ln, i) => doc.text(ln, { ...type('display', size), x: left - 3, y: 146 + i * 62, fill: t.text }));
  const sx = left + Math.max(...p.pitch.map((ln) => measure(ln, type('display', size)))) + 52;
  doc.add(line(sx, 44, sx, H - 44, hair(t)));
  const x = sx + 48;
  if (x + measure(s.value, type('number', 72)) > w - 40) throw new Error('hero: the number does not fit');
  doc.text(s.value, { ...type('number', 72), x: x - 2, y: 146, fill: toneOf(t, s.tone) });
  s.caption.forEach((ln, j) => doc.text(up(ln), { ...type('label', 15, { tracking: 15 * 0.2 }), x, y: 186 + j * 26, fill: t.muted }));
  return doc;
}

// Section headers sit on GitHub's own background, so they use the page tones rather than the panel ones.
function header(t, sec) {
  const H = 62 + sec.headline.length * 72 + 8;
  const doc = new Doc({ width: FULL, height: H, title: `${sec.n} ${sec.label}: ${sec.headline.join(' ')}` });
  const idx = doc.text(sec.n, { ...type('labelStrong', 19), x: 0, y: 26, fill: t.cyanText });
  doc.add(line(idx.x1 + 18, 19.5, idx.x1 + 70, 19.5, { stroke: t.cyanText, 'stroke-width': 1.5 }));
  doc.text(up(sec.label), { ...type('label', 19), x: idx.x1 + 90, y: 26, fill: t.pageMuted });
  sec.headline.forEach((ln, i) => doc.text(ln, { ...type('display', 70), x: -4, y: 112 + i * 72, fill: t.text }));
  return doc;
}

function chip(t, link) {
  const size = 20;
  const opts = type('labelStrong', size, { tracking: size * 0.2 });
  const tw = measure(up(link.label), opts);
  const arrow = measure('↗', { font: 'mono-500', size: 22 });
  const W = Math.ceil(tw + arrow + 22 * 2 + 14);
  const H = 64;
  const doc = new Doc({ width: W, height: H, title: link.label });
  if (link.primary) {
    doc.add(rect(0, 0, W, H, { fill: t.cyan }));
  } else {
    doc.add(rect(1, 1, W - 2, H - 2, { fill: 'none', stroke: t.text, 'stroke-opacity': 0.34, 'stroke-width': 2 }));
  }
  const ink = link.primary ? (t.name === 'dark' ? '#05070a' : '#ffffff') : t.text;
  const a = doc.text(up(link.label), { ...opts, x: 22, y: 39, fill: ink });
  doc.text('↗', { font: 'mono-500', size: 22, x: a.x1 + 14, y: 40, fill: ink });
  return doc;
}

function statCard(t, pair) {
  const H = 236;
  const doc = new Doc({ width: CARD, height: H, title: pair.map((s) => `${s.value} ${s.caption.join(' ')}`).join('; ') });
  panel(doc, t, CARD_R, H);
  pair.forEach((s, i) => {
    const x = i * CMID + PAD;
    doc.text(s.value, { ...type('number', 86), x: x - 3, y: 118, fill: toneOf(t, s.tone) });
    s.caption.forEach((ln, j) => doc.text(up(ln), { ...type('label', 18, { tracking: 18 * 0.22 }), x, y: 166 + j * 30, fill: t.muted }));
  });
  doc.add(line(CMID, 44, CMID, H - 44, hair(t)));
  return doc;
}

// The two-cell number block shared by work and open-source cards.
function statBlock(doc, t, stats, y) {
  doc.add(line(CL, y, CR, y, hair(t)));
  doc.add(line(CMID, y + 18, CMID, y + 138, hair(t)));
  stats.forEach((s, i) => {
    const x = i === 0 ? CL : CMID + PAD * 0.8;
    value(doc, t, s.value, { size: 56, x: x - 2, y: y + 72, fill: toneOf(t, s.tone) });
    s.caption.forEach((ln, j) => doc.text(up(ln), { ...type('label', 18, { tracking: 18 * 0.18 }), x, y: y + 108 + j * 27, fill: t.muted }));
  });
}

const CARD_H = 618;

function cardHead(doc, t, { n: idx, tag, title, body, titleSize = 44 }) {
  let cx = CL;
  if (idx) {
    const i = doc.text(idx, { ...type('labelStrong', 19), x: CL, y: 70, fill: t.cyanText });
    cx = i.x1 + 16;
  }
  chips(doc, t, [tag], { x: cx, y: 42, maxWidth: 700, size: 17, h: 40, stroke: t.amber, fill: t.amber });
  const first = 98 + titleSize;
  title.forEach((ln, i) => doc.text(ln, { ...type('heading', titleSize), x: CL - 2, y: first + i * 50, fill: t.text }));
  const top = first + (title.length - 1) * 50 + 54;
  const lines = wrapBalanced(body, CR - CL, type('body', 27));
  lines.forEach((ln, i) => doc.text(ln, { ...type('body', 27), x: CL, y: top + i * 39, fill: t.body }));
}

function workCard(t, w) {
  const doc = new Doc({ width: CARD, height: CARD_H, title: `${w.title.join(' ')} (${w.tag}). ${w.body}` });
  panel(doc, t, CARD_R, CARD_H);
  cardHead(doc, t, w);
  statBlock(doc, t, w.stats, 374);
  chips(doc, t, w.chips, { x: CL, y: 536, maxWidth: CR - CL, size: 16.5, h: 40, gap: 8 });
  return doc;
}

function sourceCard(t, s) {
  const doc = new Doc({ width: CARD, height: CARD_H, title: `${s.title.join(' ')} (${s.tag}). ${s.body}` });
  panel(doc, t, CARD_R, CARD_H);
  cardHead(doc, t, { ...s, titleSize: 60 });
  // It is a link: an arrow in the top-right corner says so.
  doc.text('↗', { font: 'mono-400', size: 34, x: CR, y: 76, anchor: 'end', fill: t.cyanText });
  const y = 374;
  if (s.stats) {
    statBlock(doc, t, s.stats, y);
  } else {
    doc.add(line(CL, y, CR, y, hair(t)));
    const cellW = (CR - CL) / s.steps.length;
    s.steps.forEach((step, i) => {
      const sx = CL + i * cellW;
      if (i) doc.add(line(sx, y + 18, sx, y + 138, hair(t)));
      const px = i ? sx + 18 : sx;
      doc.text(String(i + 1).padStart(2, '0'), { ...type('labelStrong', 16.5), x: px, y: y + 54, fill: t.cyanText });
      doc.text(step, { ...type('bodyStrong', 27), x: px, y: y + 98, fill: t.text });
      if (i < s.steps.length - 1) doc.text('→', { font: 'mono-400', size: 18, x: sx + cellW - 12, y: y + 53, anchor: 'end', fill: t.muted });
    });
  }
  const by = 536;
  const bh = 46;
  doc.add(rect(CL + 1, by + 1, CR - CL - 2, bh - 2, { fill: 'none', ...hair(t, { 'stroke-opacity': t.hairOpacity * 1.8 }) }));
  if (s.codeIsProse) {
    doc.add(rect(CL, by, 4, bh, { fill: t.cyan }));
    doc.text(s.code, { ...type('bodyStrong', 23), x: CL + 22, y: by + 31, fill: t.text });
  } else {
    const d = doc.text('$', { ...type('code', 20), x: CL + 18, y: by + 30, fill: t.cyanText });
    doc.text(s.code, { ...type('code', 20), x: d.x1 + 14, y: by + 30, fill: t.text });
  }
  return doc;
}

function stackCard(t, s) {
  const rows = Math.max(...content.stack.map((c) => c.items.length));
  const H = 118 + rows * 50 + 22;
  const doc = new Doc({ width: CARD, height: H, title: `${s.title}: ${s.items.join(', ')}` });
  panel(doc, t, CARD_R, H);
  doc.text(up(s.title), { ...type('labelStrong', 18.5, { tracking: 18.5 * 0.24 }), x: CL, y: 66, fill: t.cyanText });
  doc.add(line(CL, 92, CR, 92, hair(t)));
  s.items.forEach((item, i) => doc.text(item, { ...type('body', 29), x: CL, y: 146 + i * 50, fill: t.text }));
  return doc;
}

function recognitionCard(t, r) {
  const H = 248;
  const doc = new Doc({ width: CARD, height: H, title: `${r.title.join(' ')} (${r.when}). ${r.body.join(' ')}` });
  panel(doc, t, CARD_R, H);
  if (!t.quiet) doc.add(rect(0, 0, CARD_R, 3, { fill: t.amber }));
  doc.text(up(r.when), { ...type('labelStrong', 16.5, { tracking: 16.5 * 0.2 }), x: CR, y: 66, anchor: 'end', fill: t.amber });
  r.title.forEach((ln, i) => doc.text(ln, { ...type('heading', 33), x: CL, y: 72 + i * 40, fill: t.text }));
  r.body.forEach((ln, i) => doc.text(ln, { ...type('body', 25), x: CL, y: 168 + i * 34, fill: t.body }));
  return doc;
}

function footer(t) {
  const H = 244;
  const f = content.footer;
  const doc = new Doc({ width: FULL, height: H, title: `${f.headline} ${f.body.join(' ')}` });
  doc.add(line(0, 1, FULL_R, 1, hair(t, { 'stroke-opacity': t.hairOpacity * 1.6 })));
  doc.def(`<linearGradient id="progress" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${t.cyan}"/><stop offset="1" stop-color="${t.amber}"/></linearGradient>`);
  doc.add(rect(0, 0, 180, 3, { fill: 'url(#progress)' }));
  doc.text(f.headline, { ...type('display', 66), x: -4, y: 98, fill: t.text });
  f.body.forEach((ln, i) => doc.text(ln, { ...type('body', 34), x: 0, y: 160 + i * 46, fill: t.body }));
  doc.text(up(f.sign), { ...type('label', 15), x: FULL_R, y: 206, anchor: 'end', fill: t.pageMuted });
  return doc;
}

// ---------------------------------------------------------------------------------------------------------
const assets = [];
const emit = (name, make) => {
  for (const t of themes) assets.push([`${name}-${t.name}.svg`, make(t)]);
};

emit('hero', hero);
for (const sec of content.sections) emit(`head-${sec.id}`, (t) => header(t, sec));
for (const link of content.links) emit(`link-${link.id}`, (t) => chip(t, link));
content.stats.forEach((pair, i) => emit(`stats-${i + 1}`, (t) => statCard(t, pair)));
for (const w of content.work) emit(`work-${w.id}`, (t) => workCard(t, w));
for (const s of content.source) emit(`source-${s.id}`, (t) => sourceCard(t, s));
for (const s of content.stack) emit(`stack-${s.id}`, (t) => stackCard(t, s));
for (const r of content.recognition) emit(`recognition-${r.id}`, (t) => recognitionCard(t, r));
emit('footer', footer);

mkdirSync(OUT, { recursive: true });
let total = 0;
for (const [file, doc] of assets) {
  const svg = doc.toString();
  if (/NaN|undefined|Infinity/.test(svg)) throw new Error(`${file}: bad number in output`);
  writeFileSync(OUT + file, svg);
  total += svg.length;
}
console.log(`built ${assets.length} files into assets/ (${(total / 1024).toFixed(0)} KB total)`);
