// The scoring step: turn an exact simulated colony into what a person at the
// microscope would have written down.
//
// The simulation knows every cell. The person at the microscope does not.
// They see an empty well, a few cells, a patch too crowded to count, or a
// colony of flat cells that have all stopped. To compare a model with the lab's
// tally sheets fairly, the simulated wells must be sorted with the same rules
// and the same cutoffs.

import type { Colony } from './model';
import type { Rng } from './rng';

/** Coarse bins, in the order used for "adjacent bin" scoring mistakes. */
export const BINS = ['EMPTY', 'STOPPED', 'SMALL', 'MEDIUM', 'LARGE'] as const;
/** Names for charts and tooltips, where there is room to say what MEDIUM means. */
export const BIN_LABELS = ['EMPTY', 'STOPPED', 'SMALL', 'MEDIUM (still growing)', 'LARGE'] as const;
export type BinName = (typeof BINS)[number];
export const EMPTY = 0, STOPPED = 1, SMALL = 2, MEDIUM = 3, LARGE = 4;

export interface ScoringParams {
  /** A colony with fewer cells than this is SMALL (default 8). */
  nSmall: number;
  /** A colony with more cells than this cannot be counted: LARGE (default 1000). */
  largeCap: number;
  /** Chance that a well is written down in a neighboring bin (0 = no mistakes). */
  noise: number;
}

/**
 * The rules, checked in this order:
 *   EMPTY    no cell attached
 *   LARGE    more than largeCap cells (too many to count)
 *   STOPPED  every cell has stopped, and the colony is countable
 *   SMALL    fewer than nSmall cells, some still dividing
 *   MEDIUM   countable, at least nSmall cells, some still dividing
 */
export function scoreColony(c: Pick<Colony, 'attached' | 'size' | 'allStopped'>, s: ScoringParams): number {
  if (!c.attached) return EMPTY;
  if (c.size > s.largeCap) return LARGE;
  if (c.allStopped) return STOPPED;
  if (c.size < s.nSmall) return SMALL;
  return MEDIUM;
}

/** With probability `noise`, move the bin one step left or right. */
export function addScoringNoise(bin: number, s: ScoringParams, rng: Rng): number {
  if (s.noise <= 0) return bin;
  if (rng.next() >= s.noise) return bin;
  if (bin === 0) return 1;
  if (bin === BINS.length - 1) return bin - 1;
  return rng.next() < 0.5 ? bin - 1 : bin + 1;
}

/**
 * The finer record: doublings achieved, in whole-doubling bins.
 * Bin k holds colonies of 2^k to 2^(k+1) - 1 cells. The last bin holds every
 * colony too large to count (censored). Empty wells return -1.
 */
export function doublingBinCount(s: ScoringParams): number {
  return Math.floor(Math.log2(s.largeCap)) + 2; // bins 0..floor(log2 cap), plus censored
}

export function doublingBin(c: Pick<Colony, 'attached' | 'size'>, s: ScoringParams): number {
  if (!c.attached) return -1;
  if (c.size > s.largeCap) return doublingBinCount(s) - 1;
  return Math.floor(Math.log2(c.size));
}

export function doublingBinLabels(s: ScoringParams): string[] {
  const n = doublingBinCount(s);
  const labels: string[] = [];
  for (let k = 0; k < n - 1; k++) labels.push(String(k));
  labels.push(`>${s.largeCap} cells`);
  return labels;
}

/**
 * Everything we keep from a scored plate: the coarse bins, and the finer
 * record of doublings for every attached colony.
 */
export interface ScoredSample {
  wells: number;
  binCounts: number[];
  doublingCounts: number[];
}

/**
 * The finer record as one ordered list for the KS test: empty wells first,
 * then doubling bins 0, 1, 2, ... and last the colonies too large to count.
 */
export function doublingRecord(sample: ScoredSample): number[] {
  const attached = sample.doublingCounts.reduce((a, b) => a + b, 0);
  return [sample.wells - attached, ...sample.doublingCounts];
}

export function emptySample(s: ScoringParams): ScoredSample {
  return {
    wells: 0,
    binCounts: new Array(BINS.length).fill(0),
    doublingCounts: new Array(doublingBinCount(s)).fill(0),
  };
}

export function censoredSize(c: Pick<Colony, 'attached' | 'size'>, s: ScoringParams): number {
  if (!c.attached) return 0;
  return Math.min(c.size, s.largeCap + 1);
}

/** Score one colony into a running sample. Returns the recorded bin. */
export function addToSample(sample: ScoredSample, c: Colony, s: ScoringParams, noiseRng: Rng): number {
  return addRecord(sample, scoreColony(c, s), censoredSize(c, s), s, noiseRng);
}

/**
 * Add one well, given its true bin and its censored size, to a sample.
 * Scoring mistakes (if switched on) are applied here, each time a well is
 * recorded. They affect the coarse bin only, not the doublings record.
 */
export function addRecord(sample: ScoredSample, trueBin: number, cSize: number, s: ScoringParams, noiseRng: Rng): number {
  const bin = addScoringNoise(trueBin, s, noiseRng);
  sample.wells++;
  sample.binCounts[bin]++;
  const db = doublingBin({ attached: cSize > 0, size: cSize }, s);
  if (db >= 0) sample.doublingCounts[db]++;
  return bin;
}
