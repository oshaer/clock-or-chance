// Random number generators.
//
// Every random draw in the simulation goes through one of these objects, so a
// run can be repeated exactly from its seed. The modern default is mulberry32.
// The two "1988" generators are linear congruential generators (LCGs) of the
// kind that came with compilers of the time. The 16-bit one repeats itself
// after only 65,536 draws, which a single large colony can use up.

export type RngKind = 'mulberry32' | 'lcg16' | 'lcg32';

export interface Rng {
  /** Uniform number in [0, 1). */
  next(): number;
  readonly kind: RngKind;
  /** How many draws before the sequence repeats, as text for the UI. */
  readonly periodLabel: string;
  /** Number of draws before the sequence repeats, if small enough to matter. */
  readonly period: number;
  /** The whole internal state is one integer, so a well can be replayed later. */
  getState(): number;
  setState(s: number): void;
}

/** mulberry32: a small, fast 32-bit generator with a period of 2^32. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return {
    kind: 'mulberry32',
    periodLabel: '2^32 (about 4.3 billion)',
    period: 2 ** 32,
    getState: () => a,
    setState: (s: number) => { a = s >>> 0; },
    next() {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}

/**
 * A 16-bit LCG: x <- (25173 x + 13849) mod 65536.
 * Full period, but the period is only 65,536 draws.
 */
export function lcg16(seed: number): Rng {
  let x = seed & 0xffff;
  return {
    kind: 'lcg16',
    periodLabel: '65,536',
    period: 65536,
    getState: () => x,
    setState: (s: number) => { x = s & 0xffff; },
    next() {
      x = (Math.imul(25173, x) + 13849) & 0xffff;
      return x / 65536;
    },
  };
}

/**
 * A 32-bit LCG: x <- (134775813 x + 1) mod 2^32, the form used by
 * Borland's Pascal compilers. Period 2^32.
 */
export function lcg32(seed: number): Rng {
  let x = seed >>> 0;
  return {
    kind: 'lcg32',
    periodLabel: '2^32 (about 4.3 billion)',
    period: 2 ** 32,
    getState: () => x,
    setState: (s: number) => { x = s >>> 0; },
    next() {
      x = (Math.imul(134775813, x) + 1) >>> 0;
      return x / 4294967296;
    },
  };
}

export function makeRng(kind: RngKind, seed: number): Rng {
  switch (kind) {
    case 'lcg16':
      return lcg16(seed);
    case 'lcg32':
      return lcg32(seed);
    default:
      return mulberry32(seed);
  }
}

/**
 * Derive an independent-looking seed for a sub-stream, so that, for example,
 * the clock reference run and the lottery runs never share draws.
 */
export function deriveSeed(seed: number, stream: number): number {
  let z = (seed ^ Math.imul(stream + 1, 0x9e3779b9)) >>> 0;
  z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
  z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
  return (z ^ (z >>> 16)) >>> 0;
}

/** Standard normal draw (Box-Muller, one value per two uniforms). */
export function normal(rng: Rng, mean = 0, sd = 1): number {
  const u1 = 1 - rng.next(); // in (0, 1], so log is finite
  const u2 = rng.next();
  return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/** Normal draw redrawn until it falls inside [lo, hi]. */
export function truncatedNormal(rng: Rng, mean: number, sd: number, lo: number, hi: number): number {
  for (let i = 0; i < 1000; i++) {
    const x = normal(rng, mean, sd);
    if (x >= lo && x <= hi) return x;
  }
  // Only reachable with absurd bounds; fall back to clamping.
  return Math.min(hi, Math.max(lo, mean));
}
