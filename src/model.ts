// The two models of why cells stop dividing, simulated one division at a time.
//
// A single cell is put in a well. If it attaches, it starts a colony. Each cell
// waits one cell cycle (a random time, about a day), then splits into two
// daughters. The colony grows until the assay ends (time T) or until it has
// more cells than anyone could count, at which point we stop simulating it:
// we already know it will be scored as LARGE, and there is no reason to grow
// 2^50 cells.
//
// CLOCK model. Every cell carries a number R: the divisions it has left.
// The founder's R is drawn from Normal(R0, sd), rounded. When a cell divides,
// both daughters get R - 1. A cell with R = 0 never divides again. Because all
// founders come from one culture, their R values are nearly the same, so their
// colonies end up nearly the same size.
//
// LOTTERY model (the commitment model of Kirkwood and Holliday, 1975, as used by
// Smith and Whitney, 1980). At every division, each daughter, on its own,
// commits to stopping for good with probability p. A committed cell stays
// alive but never divides. A colony whose cells all commit early stays small;
// a colony that escapes early commitment grows large. An optional hard ceiling
// adds a clock on top of the lottery.

import { type Rng, normal, truncatedNormal } from './rng';

export type ModelKind = 'clock' | 'lottery';

export interface GrowthParams {
  /** Length of the assay, in hours (14 days = 336). */
  T: number;
  /** Cell cycle time in hours: Normal(mean, sd) truncated to [min, max]. */
  cycleMean: number;
  cycleSd: number;
  cycleMin: number;
  cycleMax: number;
  /** Chance that a plated cell attaches and starts a colony. */
  platingEfficiency: number;
  /** Stop simulating a colony once it has more than this many cells. */
  simCap: number;
}

export interface ClockParams {
  /** Mean number of divisions left in the founder cells. */
  R0: number;
  /** Spread of the founders' remaining divisions. */
  Rsd: number;
}

export interface LotteryParams {
  /** Chance that each new daughter cell commits to stopping. */
  p: number;
  /**
   * The founder was itself born in a division in the stock flask, so under the
   * lottery rule it may already be committed (probability p).
   */
  founderMayBeCommitted: boolean;
  /** Optional hard ceiling on divisions left in the founder (Infinity = none). */
  ceiling: number;
}

export interface ModelParams {
  kind: ModelKind;
  growth: GrowthParams;
  clock: ClockParams;
  lottery: LotteryParams;
}

/** One cell's life, recorded only when the animation asks for it. */
export interface CellRecord {
  parent: number; // index of the mother cell, -1 for the founder
  birth: number; // hours after plating (founder: 0)
  divideAt: number; // time it divided, or Infinity if it had not by the end
  stopped: boolean; // committed (lottery) or out of divisions (clock)
}

export interface Colony {
  attached: boolean;
  /** Cells in the well at time T, or simCap + 1 if the simulation was cut off. */
  size: number;
  /** True if the colony passed simCap and was not simulated further. */
  capped: boolean;
  /** True if every cell in the colony has stopped dividing for good. */
  allStopped: boolean;
  /** log2(size); NaN for an empty well. */
  doublings: number;
  stoppedCells: number;
  /** Founder's divisions left (clock, or lottery ceiling). */
  founderR: number;
  /** Most divisions along any line of descent. */
  maxGeneration: number;
  /** Counters used to check the lottery rule. */
  daughtersBorn: number;
  daughtersCommitted: number;
  cells?: CellRecord[];
  /** Time of every division, in order (for drawing a plate filling in). */
  divisionTimes?: number[];
}

export interface RecordOptions {
  cells?: boolean;
  times?: boolean;
}

// ---------------------------------------------------------------------------
// A small binary min-heap of pending divisions, ordered by time. Each entry
// carries the cell's divisions left, its generation, and (optionally) its
// record index. Reused between colonies to avoid garbage.

class DivisionQueue {
  time = new Float64Array(1024);
  r = new Float64Array(1024);
  gen = new Int32Array(1024);
  idx = new Int32Array(1024);
  n = 0;

  clear() {
    this.n = 0;
  }

  private grow() {
    const cap = this.time.length * 2;
    const t = new Float64Array(cap); t.set(this.time); this.time = t;
    const r = new Float64Array(cap); r.set(this.r); this.r = r;
    const g = new Int32Array(cap); g.set(this.gen); this.gen = g;
    const i = new Int32Array(cap); i.set(this.idx); this.idx = i;
  }

  push(time: number, r: number, gen: number, idx: number) {
    if (this.n === this.time.length) this.grow();
    let k = this.n++;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (this.time[parent] <= time) break;
      this.time[k] = this.time[parent];
      this.r[k] = this.r[parent];
      this.gen[k] = this.gen[parent];
      this.idx[k] = this.idx[parent];
      k = parent;
    }
    this.time[k] = time; this.r[k] = r; this.gen[k] = gen; this.idx[k] = idx;
  }

  /** Remove the earliest entry; its fields are left in out*. */
  outTime = 0; outR = 0; outGen = 0; outIdx = 0;
  pop() {
    this.outTime = this.time[0]; this.outR = this.r[0];
    this.outGen = this.gen[0]; this.outIdx = this.idx[0];
    const n = --this.n;
    if (n === 0) return;
    const t = this.time[n], r = this.r[n], g = this.gen[n], i = this.idx[n];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= n) break;
      if (c + 1 < n && this.time[c + 1] < this.time[c]) c++;
      if (this.time[c] >= t) break;
      this.time[k] = this.time[c]; this.r[k] = this.r[c];
      this.gen[k] = this.gen[c]; this.idx[k] = this.idx[c];
      k = c;
    }
    this.time[k] = t; this.r[k] = r; this.gen[k] = g; this.idx[k] = i;
  }
}

const queue = new DivisionQueue();

function drawCycle(rng: Rng, g: GrowthParams): number {
  return truncatedNormal(rng, g.cycleMean, g.cycleSd, g.cycleMin, g.cycleMax);
}

/**
 * Grow one well. The order of random draws is fixed, so the same generator
 * state always gives the same colony.
 */
export function simulateColony(params: ModelParams, rng: Rng, record: boolean | RecordOptions = false): Colony {
  const recordCells = record === true || (typeof record === 'object' && !!record.cells);
  const times: number[] | undefined = typeof record === 'object' && record.times ? [] : undefined;
  const g = params.growth;
  const isLottery = params.kind === 'lottery';
  const p = params.lottery.p;

  const colony: Colony = {
    attached: false, size: 0, capped: false, allStopped: false, doublings: NaN,
    stoppedCells: 0, founderR: 0, maxGeneration: 0, daughtersBorn: 0, daughtersCommitted: 0,
  };
  const cells: CellRecord[] | undefined = recordCells ? [] : undefined;
  if (cells) colony.cells = cells;
  if (times) colony.divisionTimes = times;

  // 1. Does the cell attach?
  if (rng.next() >= g.platingEfficiency) return colony;
  colony.attached = true;

  // 2. The founder's state.
  let founderR: number;
  let founderStopped: boolean;
  if (isLottery) {
    founderR = params.lottery.ceiling;
    founderStopped = params.lottery.founderMayBeCommitted && rng.next() < p;
  } else {
    founderR = Math.max(0, Math.round(normal(rng, params.clock.R0, params.clock.Rsd)));
    founderStopped = false;
  }
  if (founderR <= 0) founderStopped = true;
  colony.founderR = founderR;

  queue.clear();
  let size = 1;
  let stopped = 0;
  let waiting = 0; // cells that would divide, but not before time T

  // The founder was taken from a growing culture, so it is somewhere in the
  // middle of its cycle: its first division comes after a uniform fraction of
  // a full cycle.
  if (cells) cells.push({ parent: -1, birth: 0, divideAt: Infinity, stopped: founderStopped });
  if (founderStopped) {
    stopped = 1;
  } else {
    const first = rng.next() * drawCycle(rng, g);
    if (first > g.T) waiting = 1;
    else queue.push(first, founderR, 0, 0);
  }

  // 3. Divisions, in time order.
  while (queue.n > 0) {
    queue.pop();
    const t = queue.outTime;
    const rLeft = queue.outR - 1;
    const gen = queue.outGen + 1;
    const motherIdx = queue.outIdx;
    if (cells) cells[motherIdx].divideAt = t;
    if (times) times.push(t);

    size += 1; // one cell became two
    if (gen > colony.maxGeneration) colony.maxGeneration = gen;
    if (size > g.simCap) {
      colony.capped = true;
      break;
    }

    for (let d = 0; d < 2; d++) {
      colony.daughtersBorn++;
      let isStopped = rLeft <= 0;
      if (isLottery && rng.next() < p) {
        colony.daughtersCommitted++;
        isStopped = true;
      }
      let idx = 0;
      if (cells) {
        idx = cells.length;
        cells.push({ parent: motherIdx, birth: t, divideAt: Infinity, stopped: isStopped });
      }
      if (isStopped) {
        stopped++;
        continue;
      }
      const next = t + drawCycle(rng, g);
      if (next > g.T) waiting++;
      else queue.push(next, rLeft, gen, idx);
    }
  }

  colony.size = size;
  colony.stoppedCells = stopped;
  colony.allStopped = !colony.capped && queue.n === 0 && waiting === 0;
  colony.doublings = Math.log2(size);
  return colony;
}
