// Counting humps in a histogram, used by the tests and the parameter sweep.
//
// A bin is a hump if it is a local high point, holds at least `minShare` of
// all colonies, and is separated from every taller hump by a dip that falls
// below half of its own height. Small wiggles do not count.

export function countModes(hist: number[], minShare = 0.03): number {
  const total = hist.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  const peaks: number[] = [];
  for (let i = 0; i < hist.length; i++) {
    const left = i > 0 ? hist[i - 1] : -1;
    const right = i < hist.length - 1 ? hist[i + 1] : -1;
    if (hist[i] >= left && hist[i] > right && hist[i] >= minShare * total) peaks.push(i);
  }
  // Keep peaks in order of height; drop any that are not separated by a deep dip.
  peaks.sort((a, b) => hist[b] - hist[a]);
  const kept: number[] = [];
  for (const p of peaks) {
    const separated = kept.every((q) => {
      const [lo, hi] = p < q ? [p, q] : [q, p];
      let dip = Infinity;
      for (let k = lo + 1; k < hi; k++) dip = Math.min(dip, hist[k]);
      return dip < 0.5 * hist[p];
    });
    if (separated) kept.push(p);
  }
  return kept.length;
}
