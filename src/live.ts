// Data for the live plate view.
//
// The worker grows every well once and sends back, for each well, the time of
// each division (so the plate can be replayed at any speed), the final result,
// and the random generator's state just before the well was grown. With that
// state, the page can grow the same well again, cell by cell, for the
// magnified view.

import { type ModelParams, simulateColony } from './model';
import { type RngKind, makeRng, deriveSeed } from './rng';
import {
  type ScoringParams, type ScoredSample, scoreColony, addScoringNoise, doublingBin, emptySample, addRecord,
  censoredSize,
} from './scoring';
import { DEFAULT_SCORING, modelParams } from './defaults';

export interface LiveWell {
  state: number; // generator state just before this well
  attached: boolean;
  size: number;
  allStopped: boolean;
  capped: boolean;
  bin: number; // as written down (after scoring mistakes, if on)
  dbin: number; // doublings bin, -1 if empty
  times: Float32Array; // division times, in order
}

export interface Settings {
  clock: ModelParams;
  lottery: ModelParams;
  scoring: ScoringParams;
  wells: number;
  seed: number;
  rngKind: RngKind;
}

export const MODEL_STREAM = { clock: 11, lottery: 12 } as const;

export function runLive(params: ModelParams, scoring: ScoringParams, wells: number, seed: number, rngKind: RngKind): LiveWell[] {
  const stream = MODEL_STREAM[params.kind];
  const rng = makeRng(rngKind, deriveSeed(seed, stream));
  const noiseRng = makeRng(rngKind, deriveSeed(seed, stream + 100));
  const out: LiveWell[] = [];
  for (let i = 0; i < wells; i++) {
    const state = rng.getState();
    const c = simulateColony(params, rng, { times: true });
    out.push({
      state,
      attached: c.attached,
      size: c.size,
      allStopped: c.allStopped,
      capped: c.capped,
      bin: addScoringNoise(scoreColony(c, scoring), scoring, noiseRng),
      dbin: doublingBin(c, scoring),
      times: Float32Array.from(c.divisionTimes ?? []),
    });
  }
  return out;
}

/** Grow one well again, keeping every cell, from its saved generator state. */
export function replayWell(params: ModelParams, rngKind: RngKind, state: number) {
  const rng = makeRng(rngKind, 0);
  rng.setState(state);
  return simulateColony(params, rng, { cells: true });
}

export function sampleFromWells(wells: LiveWell[], scoring: ScoringParams): ScoredSample {
  const s = emptySample(scoring);
  for (const w of wells) {
    s.wells++;
    s.binCounts[w.bin]++;
    if (w.dbin >= 0) s.doublingCounts[w.dbin]++;
  }
  return s;
}

// ---------------------------------------------------------------------------
// Katie's tally sheets: SYNTHETIC. Grown from the lottery model at its default
// settings with a fixed seed, and scored with the lab's cutoffs (8 cells and
// 1,000 cells), without scoring mistakes. Ten plates of 96 wells.

export const TALLY_SEED = 1988;
export const TALLY_WELLS = 960;

export function katiesTally(): { plates: number; sample: ScoredSample }[] {
  const params = modelParams('lottery');
  const rng = makeRng('mulberry32', deriveSeed(TALLY_SEED, 500));
  const noise = makeRng('mulberry32', 1);
  const full = emptySample(DEFAULT_SCORING);
  const out: { plates: number; sample: ScoredSample }[] = [];
  for (let i = 0; i < TALLY_WELLS; i++) {
    const c = simulateColony(params, rng);
    addRecord(full, scoreColony(c, DEFAULT_SCORING), censoredSize(c, DEFAULT_SCORING), DEFAULT_SCORING, noise);
    const plates = (i + 1) / 96;
    if (plates === 1 || plates === 5 || plates === 10) out.push({ plates, sample: structuredClone(full) });
  }
  return out;
}
