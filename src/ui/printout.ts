// A dot-matrix printout of the histograms, on fanfold paper with tractor-feed
// holes and green bars, drawn on a canvas with a 5 x 7 dot font.

import { BINS, type ScoredSample } from '../scoring';

// 5 x 7 glyphs, top row first; '1' is a dot.
const FONT: Record<string, string> = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11100 10010 10001 10001 10001 10010 11100',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 10001 11001 10101 10011 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 10001 01010 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  '0': '01110 10001 10011 10101 11001 10001 01110', '1': '00100 01100 00100 00100 00100 00100 01110',
  '2': '01110 10001 00001 00010 00100 01000 11111', '3': '11111 00010 00100 00010 00001 10001 01110',
  '4': '00010 00110 01010 10010 11111 00010 00010', '5': '11111 10000 11110 00001 00001 10001 01110',
  '6': '00110 01000 10000 11110 10001 10001 01110', '7': '11111 00001 00010 00100 01000 01000 01000',
  '8': '01110 10001 10001 01110 10001 10001 01110', '9': '01110 10001 10001 01111 00001 00010 01100',
  ' ': '00000 00000 00000 00000 00000 00000 00000', '.': '00000 00000 00000 00000 00000 01100 01100',
  ',': '00000 00000 00000 00000 01100 00100 01000', ':': '00000 01100 01100 00000 01100 01100 00000',
  '-': '00000 00000 00000 11111 00000 00000 00000', '+': '00000 00100 00100 11111 00100 00100 00000',
  '>': '01000 00100 00010 00001 00010 00100 01000', '<': '00010 00100 01000 10000 01000 00100 00010',
  '=': '00000 00000 11111 00000 11111 00000 00000', '#': '01010 01010 11111 01010 11111 01010 01010',
  '*': '00000 00100 10101 01110 10101 00100 00000', '|': '00100 00100 00100 00100 00100 00100 00100',
  '(': '00010 00100 01000 01000 01000 00100 00010', ')': '01000 00100 00010 00010 00010 00100 01000',
  '/': '00000 00001 00010 00100 01000 10000 00000', '%': '11000 11001 00010 00100 01000 10011 00011',
  "'": '01100 00100 01000 00000 00000 00000 00000', '_': '00000 00000 00000 00000 00000 00000 11111',
  '?': '01110 10001 00001 00010 00100 00000 00100',
};
const GLYPHS: Record<string, number[][]> = {};
for (const [ch, rows] of Object.entries(FONT)) {
  GLYPHS[ch] = rows.split(' ').map((r) => [...r].map((b, i) => (b === '1' ? i : -1)).filter((i) => i >= 0));
}

export const COLS = 80;

// ---------------------------------------------------------------------------
// The text of the printout.

export interface PrintSeries { name: string; sample: ScoredSample | null }

const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const lpad = (s: string, n: number) => (s.length >= n ? s : ' '.repeat(n - s.length) + s);

/** A bar of `width` characters for a share from 0 to 1. Tiny nonzero shares print a dot. */
function bar(share: number, width: number, full = 1): string {
  const n = Math.round((share / full) * width);
  if (n === 0 && share > 0) return '.';
  return '#'.repeat(Math.min(width, n));
}

export function printoutLines(header: string[], series: PrintSeries[], doublingLabels: string[]): string[] {
  const out: string[] = [...header.map((h) => h.toUpperCase()), ''];
  for (const s of series) {
    out.push(s.name.toUpperCase());
    if (!s.sample || s.sample.wells === 0) { out.push('  NO DATA', ''); continue; }
    const n = s.sample.wells;
    out.push(`  BIN        WELLS    PCT   0%       25%       50%       75%      100%`);
    BINS.forEach((b, i) => {
      const c = s.sample!.binCounts[i];
      out.push(`  ${pad(b, 9)}${lpad(String(c), 6)}${lpad((100 * c / n).toFixed(1), 7)}   |${bar(c / n, 40)}`);
    });
    out.push(`  TOTAL    ${lpad(String(n), 6)}`, '');
  }
  // Doublings, three models side by side, each scaled to its own largest bin.
  out.push('DOUBLINGS REACHED, SHARE OF WELLS (EACH COLUMN SCALED TO ITS LARGEST BAR)');
  out.push('  ' + pad('BIN', 8) + series.map((s) => pad(s.name.toUpperCase().split(' (')[0].slice(0, 20), 23)).join(''));
  const rec = series.map((s) => s.sample ? [s.sample.wells - s.sample.doublingCounts.reduce((a, b) => a + b, 0), ...s.sample.doublingCounts] : null);
  const maxShare = rec.map((r, i) => (r ? Math.max(...r) / series[i].sample!.wells : 1));
  const labels = ['EMPTY', ...doublingLabels.map((l) => l.toUpperCase().replace(' CELLS', ''))];
  labels.forEach((lab, k) => {
    let line = '  ' + pad(lab, 8);
    rec.forEach((r, i) => {
      if (!r || r.length !== labels.length) { line += pad('  -', 23); return; }
      const sh = r[k] / series[i].sample!.wells;
      line += lpad((100 * sh).toFixed(1), 5) + ' ' + pad(bar(sh, 15, maxShare[i]), 17);
    });
    out.push(line);
  });
  out.push('', '*** END OF REPORT ***');
  return out.map((l) => l.slice(0, COLS));
}

// ---------------------------------------------------------------------------
// Drawing.

const DOT = 1.55; // pixels between dot centers
const CHAR_W = 6 * DOT; // 5 dots and a gap
const LINE_H = 10 * DOT;
const MARGIN = 46; // the strip with the holes
const TOP = 30;

export function drawPrintout(canvas: HTMLCanvasElement, lines: string[]) {
  const W = Math.round(MARGIN * 2 + 16 + COLS * CHAR_W);
  const H = Math.round(TOP + lines.length * LINE_H + 40);
  const dpr = Math.max(2, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  canvas.style.aspectRatio = `${W} / ${H}`;
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // paper
  ctx.fillStyle = '#fbfaf4';
  ctx.fillRect(0, 0, W, H);
  // green bars, three lines tall, every other band
  ctx.fillStyle = 'rgba(160, 205, 165, 0.35)';
  const band = 3 * LINE_H;
  for (let y = TOP - LINE_H * 0.6, k = 0; y < H; y += band, k++) if (k % 2 === 0) ctx.fillRect(MARGIN, y, W - 2 * MARGIN, band);
  // perforations between the hole strips and the page
  ctx.strokeStyle = 'rgba(120, 118, 105, 0.45)';
  ctx.setLineDash([2, 3]);
  ctx.lineWidth = 1;
  for (const x of [MARGIN, W - MARGIN]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
  ctx.setLineDash([]);
  // tractor-feed holes every half inch (about 24 px)
  for (let y = 12; y < H; y += 24) {
    for (const x of [MARGIN / 2, W - MARGIN / 2]) {
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = '#e8e6dc';
      ctx.fill();
      ctx.strokeStyle = 'rgba(120, 118, 105, 0.5)';
      ctx.stroke();
    }
  }
  // the text, dot by dot, with a little uneven ink
  let seed = 7;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296);
  const x0 = MARGIN + 8;
  lines.forEach((line, row) => {
    const y0 = TOP + row * LINE_H;
    const ink = 0.72 + 0.2 * rnd(); // the ribbon is not even
    for (let c = 0; c < line.length; c++) {
      const g = GLYPHS[line[c]] ?? GLYPHS['?'];
      const gx = x0 + c * CHAR_W;
      for (let r = 0; r < 7; r++) {
        for (const d of g[r]) {
          ctx.beginPath();
          ctx.arc(gx + d * DOT + (rnd() - 0.5) * 0.25, y0 + r * DOT + (rnd() - 0.5) * 0.25, DOT * 0.48, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(36, 36, 52, ${ink - 0.12 * rnd()})`;
          ctx.fill();
        }
      }
    }
  });
}
