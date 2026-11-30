// Background worker: grows the plates, the large prediction runs, and the
// power analysis, so the page never freezes.

import { runLive, katiesTally, type Settings } from './live';
import { predict, powerAnalysis } from './experiment';
import { POWER_NS } from './defaults';
import { deriveSeed } from './rng';

export type WorkerRequest =
  | { type: 'tally' }
  | { type: 'live'; id: number; settings: Settings }
  | { type: 'predict'; id: number; settings: Settings; referenceWells: number }
  | { type: 'power'; id: number; settings: Settings; M: number };

const post = (msg: unknown, transfer: Transferable[] = []) =>
  (self as unknown as Worker).postMessage(msg, transfer);

self.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const m = ev.data;
  if (m.type === 'tally') {
    post({ type: 'tally', tally: katiesTally() });
  } else if (m.type === 'live') {
    const s = m.settings;
    const clock = runLive(s.clock, s.scoring, s.wells, s.seed, s.rngKind);
    const lottery = runLive(s.lottery, s.scoring, s.wells, s.seed, s.rngKind);
    const transfer = [...clock, ...lottery].map((w) => w.times.buffer);
    post({ type: 'live', id: m.id, clock, lottery }, transfer);
  } else if (m.type === 'predict') {
    const s = m.settings;
    const clock = predict(s.clock, s.scoring, m.referenceWells, deriveSeed(s.seed, 901), s.rngKind);
    const lottery = predict(s.lottery, s.scoring, m.referenceWells, deriveSeed(s.seed, 902), s.rngKind);
    post({ type: 'predict', id: m.id, clock, lottery });
  } else if (m.type === 'power') {
    const s = m.settings;
    let last = 0;
    const r = powerAnalysis({
      truth: s.lottery, alternative: s.clock, scoring: s.scoring, Ns: POWER_NS, M: m.M,
      referenceWells: 20000, ksNullReps: 1000, seed: s.seed, rngKind: s.rngKind, poolWells: 50000,
      onProgress: (d, t) => {
        const f = d / t;
        if (f - last > 0.02) { last = f; post({ type: 'powerProgress', id: m.id, frac: f }); }
      },
    });
    post({ type: 'power', id: m.id, points: r.points });
  }
};
