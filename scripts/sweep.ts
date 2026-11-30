// Parameter sweep and power check, run from the command line:  npm run sweep
// Prints the doublings histogram of each model (with a high simulation cap, so
// the true shape is visible), the scored tally, and a power curve.

import { modelParams, DEFAULT_SCORING, DEFAULT_LOTTERY, POWER_NS } from '../src/defaults';
import { runPlate, powerAnalysis } from '../src/experiment';
import { countModes } from '../src/shape';
import { BINS } from '../src/scoring';

const args = process.argv.slice(2);
const has = (f: string) => args.includes(f);
const WELLS = 5000;
const bar = (x: number, max: number) => '#'.repeat(Math.round((40 * x) / Math.max(1, max)));

function showModel(label: string, params: ReturnType<typeof modelParams>) {
  const deep = { ...params, growth: { ...params.growth, simCap: 1 << 15 } };
  const t0 = performance.now();
  const { colonies } = runPlate(deep, DEFAULT_SCORING, WELLS, 1988, 'mulberry32', true);
  const ms = performance.now() - t0;
  const hist = new Array(17).fill(0);
  for (const c of colonies) if (c.attached) hist[Math.min(16, Math.floor(c.doublings))]++;
  const max = Math.max(...hist);
  console.log(`\n${label}  (${WELLS} wells, uncensored to 2^15 cells, ${ms.toFixed(0)} ms)`);
  hist.forEach((h, k) => console.log(`  ${String(k).padStart(2)} ${String(h).padStart(5)} ${bar(h, max)}`));
  console.log(`  modes: ${countModes(hist)}`);
  const scored = runPlate(params, DEFAULT_SCORING, WELLS, 1988);
  console.log('  scored: ' + BINS.map((b, i) => `${b} ${(scored.sample.binCounts[i] / WELLS * 100).toFixed(1)}%`).join('  '));
  console.log('  scored doublings: ' + scored.sample.doublingCounts.join(' '));
}

const ps = has('--sweep') ? [0.05, 0.1, 0.15, 0.2, 0.25, 0.3] : [DEFAULT_LOTTERY.p];
showModel('CLOCK R0=12 sd=1', modelParams('clock'));
for (const p of ps) showModel(`LOTTERY p=${p}`, modelParams('lottery', { lottery: { p } }));

if (has('--power')) {
  const p = Number(args[args.indexOf('--power') + 1]) || DEFAULT_LOTTERY.p;
  const ceiling = has('--ceiling') ? 12 : Infinity;
  const noise = has('--noise') ? 0.05 : 0;
  const M = 200;
  const t0 = performance.now();
  const res = powerAnalysis({
    truth: modelParams('lottery', { lottery: { p, ceiling } }),
    alternative: modelParams('clock'),
    scoring: { ...DEFAULT_SCORING, noise },
    Ns: POWER_NS, M, referenceWells: 20000, ksNullReps: 1000, seed: 1988, rngKind: 'mulberry32',
    poolWells: has('--full') ? 0 : 50000,
  });
  console.log(`\nPOWER lottery p=${p} vs clock, noise=${noise}, M=${M}  (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
  console.log('  clock predicted bins: ' + BINS.map((b, i) => `${b} ${(res.prediction.binProbs[i] * 100).toFixed(2)}%`).join('  '));
  for (const pt of res.points)
    console.log(`  N=${String(pt.N).padStart(4)}  chi2 ${pt.chiPower.toFixed(2)} (no test ${pt.chiNoTest.toFixed(2)})  KS ${pt.ksPower.toFixed(2)}  either ${pt.eitherPower.toFixed(2)}`);
}
