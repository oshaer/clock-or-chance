// Reading the reader's own tally counts, and writing CSV files.
//
// Format, one row per bin, header optional:
//   bin,count
//   EMPTY,19
//   STOPPED,4
//   SMALL,0
//   MEDIUM,0
//   LARGE,73
// Optional rows for the doublings record of attached colonies:
//   D0,3   D1,1   ...   D9,0   DLARGE,73

import { BINS, type ScoredSample, type ScoringParams, doublingBinCount } from '../scoring';

export interface ParsedTally {
  sample: ScoredSample;
  hasDoublings: boolean;
  warnings: string[];
}

export function parseTally(text: string, scoring: ScoringParams): ParsedTally {
  const nD = doublingBinCount(scoring);
  const binCounts = new Array(BINS.length).fill(0);
  const doublingCounts = new Array(nD).fill(0);
  const seenBins = new Set<number>();
  let hasDoublings = false;
  const warnings: string[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
  for (const line of lines) {
    const [rawName, rawCount] = line.split(/[,;\t]/).map((x) => x.trim());
    const name = (rawName ?? '').toUpperCase();
    if (name === 'BIN' || name === 'CATEGORY') continue;
    const count = Number(rawCount);
    if (!Number.isFinite(count) || count < 0 || Math.floor(count) !== count)
      throw new Error(`"${line}": the count must be a whole number.`);
    // GROWING was the old name for MEDIUM; older files still load.
    const b = BINS.indexOf((name === 'GROWING' ? 'MEDIUM' : name) as (typeof BINS)[number]);
    if (b >= 0) { binCounts[b] = count; seenBins.add(b); continue; }
    if (name === 'DLARGE') { doublingCounts[nD - 1] = count; hasDoublings = true; continue; }
    const m = /^D(\d+)$/.exec(name);
    if (m) {
      const k = Number(m[1]);
      if (k >= nD - 1) throw new Error(`"${line}": with LARGE above ${scoring.largeCap} cells, doublings go from D0 to D${nD - 2}, then DLARGE.`);
      doublingCounts[k] = count;
      hasDoublings = true;
      continue;
    }
    throw new Error(`"${line}": unknown bin. Use EMPTY, STOPPED, SMALL, MEDIUM, LARGE, D0 to D${nD - 2}, or DLARGE.`);
  }
  if (seenBins.size === 0) throw new Error('No bin counts found.');
  const wells = binCounts.reduce((a, b) => a + b, 0);
  if (wells === 0) throw new Error('All counts are zero.');
  if (hasDoublings) {
    const attached = doublingCounts.reduce((a, b) => a + b, 0);
    if (attached !== wells - binCounts[0])
      warnings.push(`The doublings rows add up to ${attached}, but the bins give ${wells - binCounts[0]} wells that are not empty.`);
    if (attached > wells) throw new Error('The doublings rows add up to more wells than the bins.');
  }
  return { sample: { wells, binCounts, doublingCounts }, hasDoublings, warnings };
}

export function tallyToCsv(sample: ScoredSample): string {
  const rows = ['bin,count'];
  BINS.forEach((b, i) => rows.push(`${b},${sample.binCounts[i]}`));
  const n = sample.doublingCounts.length;
  sample.doublingCounts.forEach((c, k) => rows.push(`${k === n - 1 ? 'DLARGE' : 'D' + k},${c}`));
  return rows.join('\n') + '\n';
}
