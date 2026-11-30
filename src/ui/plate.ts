// Drawing a 96-well plate on a canvas.

import type { LiveWell } from '../live';
import { EMPTY, STOPPED, SMALL, MEDIUM } from '../scoring';
import { T } from './theme';

export type ModelKey = 'clock' | 'lottery';

// Colors come from the theme (src/ui/theme.ts): each model has three steps of
// one hue, from small colonies to large ones.

const ROWS = 'ABCDEFGH';
export const wellName = (i: number) => `${ROWS[Math.floor(i / 12)]}${(i % 12) + 1}`;

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const x = hexToRgb(a), y = hexToRgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `rgb(${c[0]},${c[1]},${c[2]})`;
}
/** A shade along the model's ramp, 0 = light, 1 = dark. */
export function shade(model: ModelKey, f: number): string {
  const [l, m, d] = T.ramps[model];
  f = Math.max(0, Math.min(1, f));
  return f < 0.5 ? mix(l, m, f * 2) : mix(m, d, (f - 0.5) * 2);
}

export function binColor(model: ModelKey, bin: number): string | null {
  if (bin === EMPTY) return null;
  if (bin === STOPPED) return T.stopped;
  if (bin === SMALL) return T.ramps[model][0];
  if (bin === MEDIUM) return T.ramps[model][1];
  return T.ramps[model][2];
}

/** Colony size at time t: one cell plus every division so far. */
export function sizeAt(w: LiveWell, t: number): number {
  if (!w.attached) return 0;
  const a = w.times;
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= t) lo = mid + 1;
    else hi = mid;
  }
  return 1 + lo;
}

export class PlateView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  wells: LiveWell[] = []; // up to 96, this plate only
  t = 0;
  scored = false;
  selected = -1;
  hover = -1;
  largeCap = 1000;
  private w = 0; private h = 0; private pitch = 0; private x0 = 0; private y0 = 0;

  constructor(canvas: HTMLCanvasElement, readonly model: ModelKey) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize() {
    const cssW = Math.max(240, this.canvas.clientWidth || 420);
    this.pitch = (cssW - 34) / 12;
    this.x0 = 26; this.y0 = 20;
    const cssH = this.y0 + 8 * this.pitch + 10;
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(cssW * dpr);
    this.canvas.height = Math.round(cssH * dpr);
    this.canvas.style.height = `${cssH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.w = cssW; this.h = cssH;
  }

  hit(clientX: number, clientY: number): number {
    const r = this.canvas.getBoundingClientRect();
    const x = clientX - r.left - this.x0, y = clientY - r.top - this.y0;
    const col = Math.floor(x / this.pitch), row = Math.floor(y / this.pitch);
    if (col < 0 || col > 11 || row < 0 || row > 7) return -1;
    const i = row * 12 + col;
    return i < this.wells.length ? i : -1;
  }

  draw() {
    const { ctx, pitch } = this;
    ctx.clearRect(0, 0, this.w, this.h);
    // plate body
    ctx.fillStyle = T.plateBody;
    ctx.strokeStyle = T.plateEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(this.x0 - 6, this.y0 - 6, 12 * pitch + 12, 8 * pitch + 12, T.plateRadius);
    ctx.fill(); ctx.stroke();
    // labels
    ctx.fillStyle = T.label;
    ctx.font = T.labelFont;
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    for (let c = 0; c < 12; c++) ctx.fillText(String(c + 1), this.x0 + (c + 0.5) * pitch, this.y0 - 9);
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    for (let r = 0; r < 8; r++) ctx.fillText(ROWS[r], this.x0 - 10, this.y0 + (r + 0.5) * pitch);

    const R = pitch * 0.4;
    const logCap = Math.log2(this.largeCap + 1);
    for (let i = 0; i < 96; i++) {
      const cx = this.x0 + ((i % 12) + 0.5) * pitch;
      const cy = this.y0 + (Math.floor(i / 12) + 0.5) * pitch;
      const w = this.wells[i];
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = w ? T.wellFill : 'transparent';
      ctx.fill();
      ctx.setLineDash(w ? [] : [2, 2]);
      ctx.strokeStyle = w ? T.wellEdge : T.wellEdgeEmpty;
      ctx.stroke();
      ctx.setLineDash([]);
      if (!w) continue;
      const size = sizeAt(w, this.t);
      if (size > 0) {
        const f = Math.log2(size + 1) / logCap; // 1 cell is a small dot, the cap fills the well
        const r = R * (0.18 + 0.82 * Math.min(1, f));
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fillStyle = this.scored ? binColor(this.model, w.bin) ?? T.wellFill : shade(this.model, f);
        ctx.fill();
      } else if (this.scored && w.bin !== EMPTY) {
        // scoring mistake: an empty well written down as something else
        ctx.beginPath();
        ctx.arc(cx, cy, R * 0.25, 0, Math.PI * 2);
        ctx.fillStyle = binColor(this.model, w.bin)!;
        ctx.fill();
      }
      if (i === this.selected || i === this.hover) {
        ctx.beginPath();
        ctx.arc(cx, cy, R + 2.5, 0, Math.PI * 2);
        ctx.strokeStyle = i === this.selected ? T.selected : T.hover;
        ctx.lineWidth = i === this.selected ? 2 : 1;
        ctx.stroke();
        ctx.lineWidth = 1;
      }
    }
  }
}

const thumbs = new WeakMap<HTMLCanvasElement, { model: ModelKey; wells: LiveWell[] }>();
const TP = 4, TW = 12 * TP + 4, TH = 8 * TP + 4;

/** A small picture of a finished plate, colored by scored bin. */
export function plateThumb(model: ModelKey, wells: LiveWell[], label: string): HTMLCanvasElement {
  const c = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  c.width = TW * dpr; c.height = TH * dpr;
  c.style.width = `${TW}px`; c.style.height = `${TH}px`;
  c.title = label;
  thumbs.set(c, { model, wells });
  drawThumb(c);
  return c;
}

/** Draw a thumbnail again, after the colors change. */
export function drawThumb(c: HTMLCanvasElement) {
  const d = thumbs.get(c);
  if (!d) return;
  const { model, wells } = d;
  const p = TP, W = TW, H = TH;
  const ctx = c.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = T.thumbBg;
  ctx.fillRect(0, 0, W, H);
  wells.forEach((w, i) => {
    const col = binColor(model, w.bin);
    ctx.fillStyle = col ?? T.thumbEmpty;
    ctx.beginPath();
    ctx.arc(2 + (i % 12) * p + p / 2, 2 + Math.floor(i / 12) * p + p / 2, p * 0.42, 0, Math.PI * 2);
    ctx.fill();
  });
}
