// Compare the generators: does a short-period generator change the results?
import { modelParams, DEFAULT_SCORING } from '../src/defaults';
import { runLive } from '../src/live';
import { BINS } from '../src/scoring';
import type { RngKind } from '../src/rng';

const WELLS = 3000;
for (const kind of ['clock', 'lottery'] as const) {
  for (const rk of ['mulberry32', 'lcg32', 'lcg16'] as RngKind[]) {
    const p = modelParams(kind, { growth: { simCap: 1 << 14 } });
    const wells = runLive(p, { ...DEFAULT_SCORING, largeCap: 1 << 14 }, WELLS, 1988, rk);
    const att = wells.filter((w) => w.attached);
    const d = att.map((w) => Math.log2(w.size));
    const mean = d.reduce((a, b) => a + b, 0) / d.length;
    const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
    const distinct = new Set(att.map((w) => w.size + ':' + w.times.slice(0, 20).join(','))).size;
    const states = new Set(wells.map((w) => w.state)).size;
    const h = new Array(16).fill(0); for (const x of d) h[Math.min(15, Math.floor(x))]++;
    const scored = runLive(modelParams(kind), DEFAULT_SCORING, WELLS, 1988, rk);
    const bins = new Array(5).fill(0); for (const w of scored) bins[w.bin]++;
    console.log(`${kind.padEnd(8)} ${rk.padEnd(10)} attached ${(att.length / WELLS * 100).toFixed(1)}%  mean ${mean.toFixed(2)} sd ${sd.toFixed(2)}  distinct colonies ${distinct}/${att.length}  distinct start states ${states}`);
    console.log(`    doublings ${h.join(' ')}`);
    console.log('    scored ' + BINS.map((b, i) => `${b} ${(bins[i] / WELLS * 100).toFixed(1)}`).join(' '));
  }
}
