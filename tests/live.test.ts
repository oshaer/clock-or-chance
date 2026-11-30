import { describe, it, expect } from 'vitest';
import { runLive, replayWell, katiesTally } from '../src/live';
import { modelParams, DEFAULT_SCORING } from '../src/defaults';
import { parseTally, tallyToCsv } from '../src/ui/csv';

describe('live plates', () => {
  it('replaying a well from its saved state grows the same colony', () => {
    for (const kind of ['clock', 'lottery'] as const) {
      const p = modelParams(kind);
      const wells = runLive(p, DEFAULT_SCORING, 120, 7, 'mulberry32');
      for (const w of wells) {
        const c = replayWell(p, 'mulberry32', w.state);
        expect(c.size).toBe(w.size);
        expect(c.allStopped).toBe(w.allStopped);
        if (c.attached) {
          const divided = c.cells!.filter((x) => isFinite(x.divideAt)).map((x) => x.divideAt).sort((a, b) => a - b);
          expect(divided.length).toBe(w.times.length);
        }
      }
    }
  });

  it('the division times give the final size', () => {
    const wells = runLive(modelParams('lottery'), DEFAULT_SCORING, 200, 8, 'mulberry32');
    for (const w of wells) if (w.attached) expect(1 + w.times.length).toBe(w.size);
  });

});

describe('tally sheets', () => {
  it('are fixed: the same every time', () => {
    expect(katiesTally()).toEqual(katiesTally());
  });
  it('round-trip through CSV', () => {
    const t = katiesTally().find((x) => x.plates === 10)!;
    const back = parseTally(tallyToCsv(t.sample), DEFAULT_SCORING);
    expect(back.sample).toEqual(t.sample);
    expect(back.hasDoublings).toBe(true);
    expect(back.warnings).toEqual([]);
  });
  it('reject bad rows', () => {
    expect(() => parseTally('EMPTY,3\nFOO,1', DEFAULT_SCORING)).toThrow();
    expect(() => parseTally('EMPTY,-1', DEFAULT_SCORING)).toThrow();
  });
});
