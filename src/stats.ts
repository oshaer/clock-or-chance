// Tests that compare a tally of scored wells with a model's prediction.

// ---------------------------------------------------------------------------
// Chi-square goodness of fit with pooling of sparse bins.
//
// Pooling rule (Cochran's usual advice, applied mechanically): walk the bins
// in order (EMPTY, STOPPED, SMALL, MEDIUM, LARGE) and merge each bin into the
// next one until the merged group's expected count is at least 5. If the last
// group is still short, merge it into the group before it. If fewer than two
// groups remain, there is nothing to test and the result is "no test".
//
// The model's expected proportions come from a large simulated reference run
// and are treated as known, so the degrees of freedom are (groups - 1).

export interface ChiSquareResult {
  stat: number;
  df: number;
  p: number; // NaN when no test is possible
  groups: number[][]; // which original bins went into each group
  observed: number[];
  expected: number[];
}

export function poolBins(expected: number[], minExpected = 5): number[][] {
  const groups: number[][] = [];
  let current: number[] = [];
  let sum = 0;
  for (let i = 0; i < expected.length; i++) {
    current.push(i);
    sum += expected[i];
    if (sum >= minExpected) {
      groups.push(current);
      current = [];
      sum = 0;
    }
  }
  if (current.length > 0) {
    if (groups.length > 0) groups[groups.length - 1].push(...current);
    else groups.push(current);
  }
  return groups;
}

export function chiSquareTest(observedCounts: number[], expectedProbs: number[], minExpected = 5): ChiSquareResult {
  const n = observedCounts.reduce((a, b) => a + b, 0);
  const expectedCounts = expectedProbs.map((q) => q * n);
  const groups = poolBins(expectedCounts, minExpected);
  const observed = groups.map((g) => g.reduce((a, i) => a + observedCounts[i], 0));
  const expected = groups.map((g) => g.reduce((a, i) => a + expectedCounts[i], 0));
  const df = groups.length - 1;
  if (df < 1) return { stat: 0, df: 0, p: NaN, groups, observed, expected };
  let stat = 0;
  for (let k = 0; k < groups.length; k++) {
    if (expected[k] > 0) stat += (observed[k] - expected[k]) ** 2 / expected[k];
    else if (observed[k] > 0) stat = Infinity;
  }
  return { stat, df, p: chiSquareSurvival(stat, df), groups, observed, expected };
}

/** P(X >= x) for a chi-square variable with df degrees of freedom. */
export function chiSquareSurvival(x: number, df: number): number {
  if (!(x > 0)) return 1;
  if (!isFinite(x)) return 0;
  return regularizedGammaQ(df / 2, x / 2);
}

function logGamma(z: number): number {
  // Lanczos approximation.
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091,
    -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let x = z, y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const cj of c) ser += cj / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

function regularizedGammaQ(a: number, x: number): number {
  if (x < a + 1) {
    // Series for P, then Q = 1 - P.
    let sum = 1 / a, del = sum, ap = a;
    for (let n = 0; n < 1000; n++) {
      ap += 1;
      del *= x / ap;
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-15) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - logGamma(a));
  }
  // Continued fraction for Q.
  let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
  for (let i = 1; i < 1000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-15) break;
  }
  return Math.exp(-x + a * Math.log(x) - logGamma(a)) * h;
}

// ---------------------------------------------------------------------------
// Kolmogorov-Smirnov statistic on the doublings record, exactly as the scorer
// writes it down: empty wells, then whole-doubling bins, then "too many to
// count". D is the largest gap between the two cumulative distributions.

export function cdfFromCounts(counts: ArrayLike<number>): Float64Array {
  let total = 0;
  for (let i = 0; i < counts.length; i++) total += counts[i];
  const cdf = new Float64Array(counts.length);
  let run = 0;
  for (let i = 0; i < counts.length; i++) {
    run += counts[i];
    cdf[i] = total > 0 ? run / total : 0;
  }
  return cdf;
}

export function ksStatistic(counts: ArrayLike<number>, refCdf: Float64Array): number {
  const cdf = cdfFromCounts(counts);
  let d = 0;
  for (let i = 0; i < cdf.length; i++) {
    const gap = Math.abs(cdf[i] - refCdf[i]);
    if (gap > d) d = gap;
  }
  return d;
}

/**
 * Because the record is coarse and censored, the textbook KS critical values
 * do not apply. Instead we find the null distribution of D by simulation:
 * draw n wells from the model's own predicted distribution many times and
 * record D each time. The p-value is the share of those draws with D at least
 * as large as the observed one (with the usual +1 correction).
 */
export function ksNullDistribution(refCdf: Float64Array, n: number, reps: number, uniform: () => number): Float64Array {
  const out = new Float64Array(reps);
  const counts = new Int32Array(refCdf.length);
  for (let r = 0; r < reps; r++) {
    counts.fill(0);
    for (let i = 0; i < n; i++) counts[sampleIndex(refCdf, uniform())]++;
    out[r] = ksStatistic(counts, refCdf);
  }
  out.sort();
  return out;
}

export function ksPValue(d: number, nullSorted: Float64Array): number {
  // count of null values >= d (with a small tolerance for float ties)
  let lo = 0, hi = nullSorted.length;
  const target = d - 1e-12;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (nullSorted[mid] < target) lo = mid + 1;
    else hi = mid;
  }
  const atLeast = nullSorted.length - lo;
  return (1 + atLeast) / (1 + nullSorted.length);
}

/** Index i with cdf[i-1] <= u < cdf[i]. */
export function sampleIndex(cdf: Float64Array, u: number): number {
  let lo = 0, hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid] > u) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}
