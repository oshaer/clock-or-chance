// The amber terminal: prints what Katie's programs would have printed, a line
// per clone, a few lines at a time so it reads like a slow screen.

import { BINS } from '../scoring';
import type { LiveWell } from '../live';

const MAX_LINES = 600;

export class Terminal {
  private queue: string[] = [];
  private lines: string[] = [];
  private dirty = false;
  private carry = 0;

  constructor(private el: HTMLElement) {}

  clear() {
    this.queue = [];
    this.lines = [];
    this.dirty = true;
  }

  print(...lines: string[]) {
    this.queue.push(...lines);
  }

  /** Move queued lines to the screen; faster when a lot is waiting. */
  tick(dt: number, linesPerSecond: number) {
    if (this.queue.length) {
      const rate = Math.max(linesPerSecond, this.queue.length * 2);
      this.carry += dt * rate;
      const n = Math.min(this.queue.length, Math.floor(this.carry));
      if (n > 0) {
        this.carry -= n;
        this.lines.push(...this.queue.splice(0, n));
        if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
        this.dirty = true;
      }
    } else this.carry = 0;
    if (this.dirty) {
      const atBottom = this.el.scrollHeight - this.el.scrollTop - this.el.clientHeight < 40;
      this.el.textContent = this.lines.join('\n') + '\n';
      const cursor = document.createElement('span');
      cursor.className = 'cursor';
      this.el.append(cursor);
      if (atBottom) this.el.scrollTop = this.el.scrollHeight;
      this.dirty = false;
    }
  }
}

const lp = (s: string | number, n: number) => String(s).padStart(n, ' ');

/** One line per clone, e.g.  RUN 0412  CLONE  37  DOUBLINGS  9  STOPPED */
export function cloneLine(run: number, clone: number, w: LiveWell, largeCap: number): string {
  let d: string;
  if (!w.attached) d = ' -';
  else if (w.size > largeCap) d = `>${Math.floor(Math.log2(largeCap))}`;
  else d = lp(Math.floor(Math.log2(w.size)), 2);
  return `RUN ${String(run).padStart(4, '0')}  CLONE ${lp(clone, 4)}  DOUBLINGS ${d}  ${BINS[w.bin]}`;
}
