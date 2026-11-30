import { describe, it, expect } from 'vitest';
import { printoutLines, COLS } from '../src/ui/printout';
import { cloneLine } from '../src/ui/terminal';
import { katiesTally, runLive } from '../src/live';
import { DEFAULT_SCORING, modelParams } from '../src/defaults';
import { doublingBinLabels } from '../src/scoring';

const PRINTABLE = /^[A-Z0-9 .,:\-+><=#*|()/%'_?]*$/;

describe('1988 printout', () => {
  it('fits 80 columns and uses only characters the dot font has', () => {
    const t = katiesTally();
    const lines = printoutLines(['Header'], [
      { name: 'Clock model (divisions left 12, sd 1)', sample: t[0].sample },
      { name: 'Lottery model (p 0.05)', sample: t[1].sample },
      { name: 'Ledger', sample: null },
    ], doublingBinLabels(DEFAULT_SCORING));
    for (const l of lines) {
      expect(l.length).toBeLessThanOrEqual(COLS);
      expect(l).toMatch(PRINTABLE);
    }
  });
});

describe('program log', () => {
  it('prints one line per clone in the Turbo Pascal style', () => {
    const wells = runLive(modelParams('lottery'), DEFAULT_SCORING, 200, 1, 'mulberry32');
    const lines = wells.map((w, i) => cloneLine(412, i + 1, w, 1000));
    expect(lines[36]).toMatch(/^RUN 0412  CLONE   37  DOUBLINGS (>9| -|[ \d]\d)  (EMPTY|STOPPED|SMALL|MEDIUM|LARGE)$/);
    expect(lines.some((l) => l.endsWith('STOPPED'))).toBe(true);
  });
});

describe('16-bit generator', () => {
  it('comes back to a well it already grew within a few hundred wells', () => {
    const wells = runLive(modelParams('lottery'), DEFAULT_SCORING, 600, 1988, 'lcg16');
    expect(new Set(wells.map((w) => w.state)).size).toBeLessThan(400);
    const modern = runLive(modelParams('lottery'), DEFAULT_SCORING, 600, 1988, 'mulberry32');
    expect(new Set(modern.map((w) => w.state)).size).toBe(600);
  });
});
