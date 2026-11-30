import { describe, it, expect } from 'vitest';
import {
  scoreColony, doublingBin, doublingBinCount, addScoringNoise,
  EMPTY, STOPPED, SMALL, MEDIUM, LARGE, BINS,
} from '../src/scoring';
import { DEFAULT_SCORING } from '../src/defaults';
import { mulberry32 } from '../src/rng';
import {
  chiSquareSurvival, chiSquareTest, poolBins, ksStatistic, cdfFromCounts, ksNullDistribution, ksPValue,
} from '../src/stats';
import { modelParams, POWER_NS } from '../src/defaults';
import { powerAnalysis } from '../src/experiment';

const s = DEFAULT_SCORING; // nSmall 8, largeCap 1000
const well = (size: number, allStopped = false, attached = true) => ({ attached, size, allStopped });

describe('scoring bins at their edges', () => {
  it('empty', () => expect(scoreColony(well(0, false, false), s)).toBe(EMPTY));
  it('7 growing cells is SMALL, 8 is MEDIUM', () => {
    expect(scoreColony(well(s.nSmall - 1), s)).toBe(SMALL);
    expect(scoreColony(well(s.nSmall), s)).toBe(MEDIUM);
  });
  it('1000 cells can be counted, 1001 cannot', () => {
    expect(scoreColony(well(s.largeCap), s)).toBe(MEDIUM);
    expect(scoreColony(well(s.largeCap + 1), s)).toBe(LARGE);
  });
  it('a stopped colony is STOPPED at any countable size', () => {
    expect(scoreColony(well(1, true), s)).toBe(STOPPED);
    expect(scoreColony(well(7, true), s)).toBe(STOPPED);
    expect(scoreColony(well(1000, true), s)).toBe(STOPPED);
  });
  it('a stopped colony too large to count is LARGE', () => {
    expect(scoreColony(well(1001, true), s)).toBe(LARGE);
  });
  it('doubling bins: 2^k to 2^(k+1)-1 cells, censored above the cap', () => {
    expect(doublingBin(well(1), s)).toBe(0);
    expect(doublingBin(well(2), s)).toBe(1);
    expect(doublingBin(well(3), s)).toBe(1);
    expect(doublingBin(well(4), s)).toBe(2);
    expect(doublingBin(well(512), s)).toBe(9);
    expect(doublingBin(well(1000), s)).toBe(9);
    expect(doublingBin(well(1001), s)).toBe(doublingBinCount(s) - 1);
    expect(doublingBin(well(0, false, false), s)).toBe(-1);
  });
  it('scoring noise only moves a well one bin', () => {
    const rng = mulberry32(1);
    const noisy = { ...s, noise: 0.5 };
    for (let b = 0; b < BINS.length; b++)
      for (let i = 0; i < 1000; i++) expect(Math.abs(addScoringNoise(b, noisy, rng) - b)).toBeLessThanOrEqual(1);
  });
});

describe('chi-square', () => {
  it('matches known critical values', () => {
    expect(chiSquareSurvival(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquareSurvival(5.991, 2)).toBeCloseTo(0.05, 3);
    expect(chiSquareSurvival(9.488, 4)).toBeCloseTo(0.05, 3);
    expect(chiSquareSurvival(20.09, 8)).toBeCloseTo(0.01, 3);
  });
  it('pools sparse bins left to right until each has expected >= 5', () => {
    expect(poolBins([10, 1, 1, 4, 20])).toEqual([[0], [1, 2, 3], [4]]);
    expect(poolBins([10, 0, 0, 0, 20])).toEqual([[0], [1, 2, 3, 4]]);
    expect(poolBins([10, 2, 3, 20, 1])).toEqual([[0], [1, 2], [3, 4]]);
    expect(poolBins([1, 1])).toEqual([[0, 1]]);
  });
  it('reports no test when pooling leaves one group', () => {
    expect(Number.isNaN(chiSquareTest([1, 1], [0.5, 0.5]).p)).toBe(true);
  });
});

describe('KS', () => {
  it('is zero for identical distributions', () => {
    const c = [5, 10, 20];
    expect(ksStatistic(c, cdfFromCounts(c))).toBe(0);
  });
  it('null p-values are roughly uniform: about 5% below 0.05', () => {
    const ref = cdfFromCounts([20, 5, 10, 15, 50]);
    const rng = mulberry32(2);
    const nul = ksNullDistribution(ref, 100, 2000, () => rng.next());
    const test = ksNullDistribution(ref, 100, 2000, () => rng.next());
    let rej = 0;
    for (const d of test) if (ksPValue(d, nul) < 0.05) rej++;
    expect(rej / test.length).toBeLessThan(0.08);
  });
});

describe('power analysis', () => {
  it('testing the clock against itself rejects about 5% of the time or less', () => {
    const clock = modelParams('clock');
    const r = powerAnalysis({
      truth: clock, alternative: clock, scoring: s, Ns: [100, 1000], M: 200,
      referenceWells: 20000, ksNullReps: 500, seed: 3, rngKind: 'mulberry32', poolWells: 20000,
    });
    for (const pt of r.points) {
      expect(pt.chiPower).toBeLessThan(0.1);
      expect(pt.ksPower).toBeLessThan(0.1);
    }
  });

  it('the fast pool method agrees with growing every well from scratch', () => {
    const base = {
      truth: modelParams('lottery', { lottery: { p: 0.05 } }), alternative: modelParams('clock'), scoring: s,
      Ns: [100, 500], M: 150, referenceWells: 20000, ksNullReps: 500, seed: 4, rngKind: 'mulberry32' as const,
    };
    const full = powerAnalysis({ ...base, poolWells: 0 });
    const pool = powerAnalysis({ ...base, poolWells: 50000 });
    for (let i = 0; i < full.points.length; i++) {
      // Two independent estimates of the same rate, 150 repeats each.
      expect(Math.abs(full.points[i].ksPower - pool.points[i].ksPower)).toBeLessThan(0.15);
    }
  });

  it('runs over the standard plate sizes', () => {
    expect(POWER_NS).toEqual([25, 50, 100, 200, 500, 1000, 2000]);
  });
});
