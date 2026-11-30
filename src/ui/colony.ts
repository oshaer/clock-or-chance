// The magnified view of one colony.
//
// Cells are laid out on a sunflower spiral: the founder sits in the middle,
// and when a cell divides one daughter keeps the mother's spot while the other
// takes the next free spot on the rim and slides out to it. Spots never move,
// so the colony grows outward from the center the way a real one does. This
// layout is a drawing convenience, not a model of how cells move.

import type { CellRecord } from '../model';

const GOLDEN = Math.PI * (3 - Math.sqrt(5));
export const MAX_DRAWN = 600;
const SLIDE_HOURS = 4;
const MITOSIS_HOURS = 1;

interface Cell {
  slot: number;
  fromSlot: number; // where it slides in from
  birth: number;
  divideAt: number;
  stopped: boolean;
  hasChildren: boolean;
  jitter: number;
}

function slotXY(k: number): [number, number] {
  const r = Math.sqrt(k + 0.5);
  return [r * Math.cos(k * GOLDEN), r * Math.sin(k * GOLDEN)];
}

function hash(k: number): number {
  let x = Math.imul(k + 1, 0x9e3779b1);
  x ^= x >>> 15;
  x = Math.imul(x, 0x85ebca6b);
  x ^= x >>> 13;
  return ((x >>> 0) % 1000) / 1000 - 0.5;
}

export class ColonyView {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private cells: Cell[] = [];
  private scale = 28;
  private cssSize = 400;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.resize();
  }

  resize() {
    const css = Math.max(220, this.canvas.clientWidth || 400);
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = Math.round(css * dpr);
    this.canvas.height = Math.round(css * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.cssSize = css;
  }

  setCells(records: CellRecord[] | null) {
    this.cells = [];
    if (!records) return;
    const slotOf = new Int32Array(records.length);
    const children = new Uint8Array(records.length);
    let next = 1;
    for (let i = 0; i < records.length; i++) {
      const c = records[i];
      let slot = 0, from = 0;
      if (c.parent >= 0) {
        children[c.parent]++;
        // first daughter keeps the mother's spot, second takes a new one
        if (children[c.parent] === 1) { slot = slotOf[c.parent]; from = slot; }
        else { slot = next++; from = slotOf[c.parent]; }
      }
      slotOf[i] = slot;
      this.cells.push({ slot, fromSlot: from, birth: c.birth, divideAt: c.divideAt, stopped: c.stopped, hasChildren: false, jitter: hash(slot) });
    }
    for (let i = 0; i < records.length; i++) this.cells[i].hasChildren = children[i] > 0;
    this.scale = 28;
  }

  /** Cells alive at time t (a cell is replaced by its daughters when it divides). */
  living(t: number): Cell[] {
    return this.cells.filter((c) => c.birth <= t && (t < c.divideAt || !c.hasChildren));
  }

  draw(t: number, animate = true): { alive: number; stopped: number; drawn: number } {
    const { ctx } = this;
    const S = this.cssSize, cx = S / 2, cy = S / 2, field = S / 2 - 4;
    ctx.clearRect(0, 0, S, S);
    // eyepiece: dark surround, light round field
    ctx.fillStyle = '#26251f';
    ctx.fillRect(0, 0, S, S);
    const g = ctx.createRadialGradient(cx, cy, field * 0.2, cx, cy, field);
    g.addColorStop(0, '#efede6');
    g.addColorStop(1, '#d9d6cb');
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, field, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();

    const alive = this.living(t);
    const stoppedCount = alive.filter((c) => c.stopped).length;
    const shown = alive.filter((c) => c.slot < MAX_DRAWN);
    let maxSlot = 0;
    for (const c of shown) if (c.slot > maxSlot) maxSlot = c.slot;
    // zoom so the colony fills about 80% of the field
    const target = Math.min(30, Math.max(3, (field * 0.8) / Math.sqrt(maxSlot + 1.5)));
    this.scale = animate ? this.scale + (target - this.scale) * 0.12 : target;
    const s = this.scale;

    const pos = (c: Cell): [number, number] => {
      const [x1, y1] = slotXY(c.slot);
      if (c.fromSlot === c.slot) return [cx + s * x1, cy + s * y1];
      const [x0, y0] = slotXY(c.fromSlot);
      const f = Math.min(1, (t - c.birth) / SLIDE_HOURS);
      return [cx + s * (x0 + (x1 - x0) * f), cy + s * (y0 + (y1 - y0) * f)];
    };

    // stopped cells first, flat and wide, underneath
    for (const c of shown) {
      if (!c.stopped) continue;
      const [x, y] = pos(c);
      const spread = Math.min(1, (t - c.birth) / 48);
      const r = s * (0.7 + 0.7 * spread);
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.85 + 0.1 * c.jitter), c.jitter * 3, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(112, 122, 128, 0.22)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(70, 78, 84, 0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, s * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(46, 52, 58, 0.7)';
      ctx.fill();
    }
    // dividing cells: spindles, or round just before they split
    for (const c of shown) {
      if (c.stopped) continue;
      const [x, y] = pos(c);
      if (isFinite(c.divideAt) && c.divideAt - t < MITOSIS_HOURS && c.hasChildren) {
        ctx.beginPath();
        ctx.arc(x, y, s * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(252, 251, 246, 0.95)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(50, 58, 64, 0.8)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
        continue;
      }
      const [sx, sy] = slotXY(c.slot);
      const angle = (c.slot === 0 ? 0.6 : Math.atan2(sy, sx) + Math.PI / 2) + c.jitter * 0.9;
      const L = s * 2.5, W = s * 0.55;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(-L / 2, 0);
      ctx.quadraticCurveTo(0, -W, L / 2, 0);
      ctx.quadraticCurveTo(0, W, -L / 2, 0);
      ctx.fillStyle = 'rgba(64, 76, 88, 0.5)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(40, 48, 56, 0.55)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, L * 0.13, W * 0.32, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 36, 44, 0.8)';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
    return { alive: alive.length, stopped: stoppedCount, drawn: shown.length };
  }

  get hasColony() { return this.cells.length > 0; }
}
