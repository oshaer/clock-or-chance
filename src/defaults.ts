// Default parameter values. See README for why each was chosen.

import type { ModelParams, GrowthParams, ClockParams, LotteryParams } from './model';
import type { ScoringParams } from './scoring';

export const DEFAULT_GROWTH: GrowthParams = {
  T: 14 * 24, // 14-day assay, in hours
  cycleMean: 24,
  cycleSd: 4,
  cycleMin: 12, // truncate at mean +/- 3 sd
  cycleMax: 36,
  platingEfficiency: 0.8, // NOT from the brief; placeholder, see README
  simCap: 1000, // stop growing a colony once it is too large to count
};

export const DEFAULT_CLOCK: ClockParams = { R0: 12, Rsd: 1 };

export const DEFAULT_LOTTERY: LotteryParams = {
  p: 0.05, // chosen so that ~100 wells cannot tell the models apart and ~1,000 can
  // Confirmed with the author: the founder was born in a division in the stock
  // flask, so it may already be committed. Most lottery STOPPED wells come from this.
  founderMayBeCommitted: true,
  ceiling: Infinity,
};

export const DEFAULT_SCORING: ScoringParams = { nSmall: 8, largeCap: 1000, noise: 0 };

export function modelParams(kind: 'clock' | 'lottery', over: Partial<{
  growth: Partial<GrowthParams>; clock: Partial<ClockParams>; lottery: Partial<LotteryParams>;
}> = {}): ModelParams {
  return {
    kind,
    growth: { ...DEFAULT_GROWTH, ...over.growth },
    clock: { ...DEFAULT_CLOCK, ...over.clock },
    lottery: { ...DEFAULT_LOTTERY, ...over.lottery },
  };
}

export const POWER_NS = [25, 50, 100, 200, 500, 1000, 2000];
export const ALPHA = 0.05;
