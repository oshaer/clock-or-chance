import { describe, it, expect } from 'vitest';
import { simulateColony } from '../src/model';
import { mulberry32, lcg16, lcg32, makeRng, truncatedNormal } from '../src/rng';
import { modelParams, DEFAULT_SCORING } from '../src/defaults';
import { runPlate } from '../src/experiment';
import { countModes } from '../src/shape';

describe('random numbers', () => {
  it('the same seed gives the same sequence', () => {
    for (const kind of ['mulberry32', 'lcg16', 'lcg32'] as const) {
      const a = makeRng(kind, 42), b = makeRng(kind, 42);
      for (let i = 0; i < 1000; i++) expect(a.next()).toBe(b.next());
    }
  });

  it('the 16-bit LCG repeats after exactly 65,536 draws', () => {
    const r = lcg16(7);
    const first = r.next();
    let k = 1;
    while (r.next() !== first) k++;
    expect(k).toBe(65536);
    expect(r.period).toBe(65536);
  });

  it('generators stay in [0, 1)', () => {
    for (const r of [mulberry32(1), lcg16(1), lcg32(1)])
      for (let i = 0; i < 70000; i++) {
        const x = r.next();
        expect(x >= 0 && x < 1).toBe(true);
      }
  });

  it('cell cycle times stay inside their bounds', () => {
    const r = mulberry32(3);
    for (let i = 0; i < 10000; i++) {
      const x = truncatedNormal(r, 24, 4, 12, 36);
      expect(x).toBeGreaterThanOrEqual(12);
      expect(x).toBeLessThanOrEqual(36);
    }
  });
});

describe('reproducibility', () => {
  it('a plate is identical when run twice from the same seed', () => {
    for (const kind of ['clock', 'lottery'] as const) {
      const a = runPlate(modelParams(kind), DEFAULT_SCORING, 300, 1234, 'mulberry32', true);
      const b = runPlate(modelParams(kind), DEFAULT_SCORING, 300, 1234, 'mulberry32', true);
      expect(a.colonies).toEqual(b.colonies);
      expect(a.bins).toEqual(b.bins);
    }
  });

  it('a different seed gives a different plate', () => {
    const a = runPlate(modelParams('lottery'), DEFAULT_SCORING, 300, 1, 'mulberry32', true);
    const b = runPlate(modelParams('lottery'), DEFAULT_SCORING, 300, 2, 'mulberry32', true);
    expect(a.colonies.map((c) => c.size)).not.toEqual(b.colonies.map((c) => c.size));
  });

  it('a recorded colony matches an unrecorded one', () => {
    const p = modelParams('lottery');
    const a = simulateColony(p, mulberry32(9), false);
    const b = simulateColony(p, mulberry32(9), true);
    expect(b.size).toBe(a.size);
    // Every division adds two cell records; a cut-off colony skips the last pair.
    expect(b.cells!.length).toBe(a.capped ? 2 * a.size - 3 : 2 * a.size - 1);
  });
});

describe('clock model', () => {
  it('no line of descent ever divides more than the founder\'s R', () => {
    const p = modelParams('clock', { growth: { simCap: 1 << 16, T: 10000 } });
    const rng = mulberry32(5);
    for (let i = 0; i < 300; i++) {
      const c = simulateColony(p, rng);
      if (!c.attached) continue;
      expect(c.maxGeneration).toBeLessThanOrEqual(c.founderR);
      expect(c.size).toBeLessThanOrEqual(2 ** c.founderR);
    }
  });

  it('given unlimited time, a clock colony is exactly 2^R cells and all stopped', () => {
    const p = modelParams('clock', { growth: { simCap: 1 << 16, T: 100000 } });
    const rng = mulberry32(6);
    for (let i = 0; i < 100; i++) {
      const c = simulateColony(p, rng);
      if (!c.attached) continue;
      expect(c.size).toBe(2 ** c.founderR);
      expect(c.allStopped).toBe(true);
      expect(c.maxGeneration).toBe(c.founderR);
    }
  });
});

describe('lottery model', () => {
  it('the share of daughters that commit matches p', () => {
    for (const pr of [0.1, 0.2, 0.3]) {
      const p = modelParams('lottery', { lottery: { p: pr } });
      const rng = mulberry32(11);
      let born = 0, committed = 0;
      for (let i = 0; i < 2000; i++) {
        const c = simulateColony(p, rng);
        born += c.daughtersBorn;
        committed += c.daughtersCommitted;
      }
      expect(born).toBeGreaterThan(100000);
      const se = Math.sqrt((pr * (1 - pr)) / born);
      expect(Math.abs(committed / born - pr)).toBeLessThan(4 * se);
    }
  });

  it('a hard ceiling is respected', () => {
    const p = modelParams('lottery', { lottery: { p: 0.05, ceiling: 6 }, growth: { T: 100000 } });
    const rng = mulberry32(12);
    for (let i = 0; i < 500; i++) {
      const c = simulateColony(p, rng);
      expect(c.maxGeneration).toBeLessThanOrEqual(6);
      expect(c.size).toBeLessThanOrEqual(64);
    }
  });
});

describe('the cap', () => {
  it('no colony is simulated past the cap', () => {
    for (const kind of ['clock', 'lottery'] as const) {
      for (const cap of [50, 1000]) {
        const p = modelParams(kind, { growth: { simCap: cap }, lottery: { p: 0.05 } });
        const rng = mulberry32(13);
        let cappedSeen = 0;
        for (let i = 0; i < 500; i++) {
          const c = simulateColony(p, rng, true);
          expect(c.size).toBeLessThanOrEqual(cap + 1);
          expect(c.cells!.length).toBeLessThanOrEqual(2 * (cap + 1));
          if (c.capped) {
            cappedSeen++;
            expect(c.size).toBe(cap + 1);
            expect(c.allStopped).toBe(false);
          }
        }
        expect(cappedSeen).toBeGreaterThan(0);
      }
    }
  });
});

describe('plating efficiency', () => {
  it('the share of empty wells matches 1 - e', () => {
    const p = modelParams('clock');
    const rng = mulberry32(14);
    let empty = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) if (!simulateColony(p, rng).attached) empty++;
    const q = 1 - p.growth.platingEfficiency;
    expect(Math.abs(empty / n - q)).toBeLessThan(4 * Math.sqrt((q * (1 - q)) / n));
  });
});

describe('shape of the distributions at the defaults', () => {
  // Uncensored doublings, so the true shape is visible.
  function hist(kind: 'clock' | 'lottery') {
    const p = modelParams(kind, { growth: { simCap: 1 << 15 } });
    const { colonies } = runPlate(p, DEFAULT_SCORING, 3000, 1988, 'mulberry32', true);
    const h = new Array(17).fill(0);
    let sum = 0, sum2 = 0, n = 0;
    for (const c of colonies) {
      if (!c.attached) continue;
      h[Math.min(16, Math.floor(c.doublings))]++;
      sum += c.doublings; sum2 += c.doublings ** 2; n++;
    }
    return { h, sd: Math.sqrt(sum2 / n - (sum / n) ** 2) };
  }

  it('clock: one narrow hump', () => {
    const { h, sd } = hist('clock');
    expect(countModes(h)).toBe(1);
    expect(sd).toBeLessThan(1.5);
  });

  it('lottery: two humps, early stoppers and large colonies', () => {
    const { h, sd } = hist('lottery');
    expect(countModes(h)).toBe(2);
    expect(sd).toBeGreaterThan(2); // the clock's is under 1.5
    const early = h.slice(0, 3).reduce((a, b) => a + b, 0);
    const late = h.slice(8).reduce((a, b) => a + b, 0);
    const total = h.reduce((a, b) => a + b, 0);
    expect(early / total).toBeGreaterThan(0.03); // about 5% at p = 0.05
    expect(late / total).toBeGreaterThan(0.9);
  });
});
