// Running whole experiments: plates of wells, a model's predicted tally, the
// comparison of a tally with a prediction, and the power analysis.

import { type Colony, type ModelParams, simulateColony } from './model';
import { type RngKind, makeRng, deriveSeed, type Rng } from './rng';
import {
  type ScoredSample, type ScoringParams, addToSample, addRecord, emptySample, scoreColony, censoredSize, doublingRecord, BINS,
} from './scoring';
import {
  chiSquareTest, type ChiSquareResult, cdfFromCounts, ksStatistic, ksNullDistribution, ksPValue,
} from './stats';
import { ALPHA } from './defaults';

// Sub-stream numbers, so different parts of a run never share random draws.
const STREAM_COLONIES = 1, STREAM_NOISE = 2, STREAM_KSNULL = 3;

export interface PlateResult {
  sample: ScoredSample;
  colonies: Colony[];
  bins: number[];
}

/** Plate `wells` single cells, grow each, score each. */
export function runPlate(
  params: ModelParams, scoring: ScoringParams, wells: number, seed: number, rngKind: RngKind = 'mulberry32',
  keepColonies = false,
): PlateResult {
  const rng = makeRng(rngKind, deriveSeed(seed, STREAM_COLONIES));
  const noiseRng = makeRng(rngKind, deriveSeed(seed, STREAM_NOISE));
  return runPlateWith(params, scoring, wells, rng, noiseRng, keepColonies);
}

export function runPlateWith(
  params: ModelParams, scoring: ScoringParams, wells: number, rng: Rng, noiseRng: Rng, keepColonies = false,
): PlateResult {
  const sample = emptySample(scoring);
  const colonies: Colony[] = [];
  const bins: number[] = [];
  for (let i = 0; i < wells; i++) {
    const c = simulateColony(params, rng);
    const b = addToSample(sample, c, scoring, noiseRng);
    if (keepColonies) { colonies.push(c); bins.push(b); }
  }
  return { sample, colonies, bins };
}

/** A model's predicted tally, estimated from a large simulated run. */
export interface Prediction {
  wells: number;
  binProbs: number[];
  /** Cumulative shares over the doublings record (empty, 0, 1, ..., too many). */
  recordCdf: Float64Array;
  sample: ScoredSample;
}

export function predict(params: ModelParams, scoring: ScoringParams, wells: number, seed: number, rngKind: RngKind = 'mulberry32'): Prediction {
  const { sample } = runPlate(params, scoring, wells, seed, rngKind);
  return {
    wells,
    binProbs: sample.binCounts.map((c) => c / wells),
    recordCdf: cdfFromCounts(doublingRecord(sample)),
    sample,
  };
}

export interface Comparison {
  chi: ChiSquareResult;
  ksD: number;
  ksP: number;
  rejectChi: boolean;
  rejectKs: boolean;
}

/** Compare an observed tally with a prediction. */
export function compare(observed: ScoredSample, pred: Prediction, ksNull: Float64Array): Comparison {
  const chi = chiSquareTest(observed.binCounts, pred.binProbs);
  const ksD = ksStatistic(doublingRecord(observed), pred.recordCdf);
  const ksP = ksPValue(ksD, ksNull);
  return {
    chi, ksD, ksP,
    rejectChi: !Number.isNaN(chi.p) && chi.p < ALPHA,
    rejectKs: ksP < ALPHA,
  };
}

export function ksNullFor(pred: Prediction, n: number, reps: number, seed: number): Float64Array {
  const u = makeRng('mulberry32', deriveSeed(seed, STREAM_KSNULL * 1000 + n));
  return ksNullDistribution(pred.recordCdf, n, reps, () => u.next());
}

// ---------------------------------------------------------------------------
// Power analysis.
//
// For each plate size N: M times over, grow N wells under the TRUE model (by
// default the lottery), score them, and test the tally against the OTHER
// model's prediction (by default the clock). Power is the share of the M
// repeats in which the other model is rejected at alpha = 0.05.

export interface PowerOptions {
  truth: ModelParams;
  alternative: ModelParams;
  scoring: ScoringParams;
  Ns: number[];
  M: number;
  referenceWells: number;
  ksNullReps: number;
  seed: number;
  rngKind: RngKind;
  /**
   * 0: grow every well of every repeat from scratch (exact, slow).
   * > 0: grow this many wells once, then build each repeat by drawing N wells
   * at random from that pool. Much faster; with a pool far larger than N the
   * results match the exact method (checked in the tests).
   */
  poolWells: number;
  onProgress?: (done: number, total: number) => void;
}

export interface PowerPoint {
  N: number;
  chiPower: number;
  ksPower: number;
  eitherPower: number;
  chiNoTest: number; // share of repeats where pooling left nothing to test
}

export interface PowerResult {
  points: PowerPoint[];
  prediction: Prediction;
}

export function powerAnalysis(o: PowerOptions): PowerResult {
  const prediction = predict(o.alternative, o.scoring, o.referenceWells, deriveSeed(o.seed, 77), o.rngKind);
  const rng = makeRng(o.rngKind, deriveSeed(o.seed, 101));
  const noiseRng = makeRng(o.rngKind, deriveSeed(o.seed, 102));
  const total = o.Ns.reduce((a, n) => a + n * o.M, 0) + o.poolWells;
  let done = 0;

  // Optional pool of pre-grown wells: each well's true bin and censored size.
  const poolBin = new Int8Array(o.poolWells);
  const poolSize = new Int32Array(o.poolWells);
  for (let i = 0; i < o.poolWells; i++) {
    const c = simulateColony(o.truth, rng);
    poolBin[i] = scoreColony(c, o.scoring);
    poolSize[i] = censoredSize(c, o.scoring);
    if (i % 1000 === 999) { done += 1000; o.onProgress?.(done, total); }
  }
  done = o.poolWells;
  const pick = makeRng('mulberry32', deriveSeed(o.seed, 103));

  const points: PowerPoint[] = [];
  for (const N of o.Ns) {
    const ksNull = ksNullFor(prediction, N, o.ksNullReps, o.seed);
    let chiRej = 0, ksRej = 0, either = 0, noTest = 0;
    for (let m = 0; m < o.M; m++) {
      let sample: ScoredSample;
      if (o.poolWells > 0) {
        sample = emptySample(o.scoring);
        for (let i = 0; i < N; i++) {
          const j = Math.floor(pick.next() * o.poolWells);
          addRecord(sample, poolBin[j], poolSize[j], o.scoring, noiseRng);
        }
      } else {
        sample = runPlateWith(o.truth, o.scoring, N, rng, noiseRng).sample;
      }
      const c = compare(sample, prediction, ksNull);
      if (c.rejectChi) chiRej++;
      if (c.rejectKs) ksRej++;
      if (c.rejectChi || c.rejectKs) either++;
      if (Number.isNaN(c.chi.p)) noTest++;
      done += N;
      o.onProgress?.(done, total);
    }
    points.push({ N, chiPower: chiRej / o.M, ksPower: ksRej / o.M, eitherPower: either / o.M, chiNoTest: noTest / o.M });
  }
  return { points, prediction };
}

export { BINS };
