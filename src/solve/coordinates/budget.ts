/** Request-local execution accounting; this state is never certificate authority. */
import type { CoordinateApplication, CoordinateCandidate, CoordinateLimits, CoordinateUsage } from './types';

export const COORDINATE_LIMITS: CoordinateLimits = Object.freeze({
  hullVertices: 40,
  hullEdges: 114,
  sectionCorners: 114,
  points: 256,
  depth: 64,
  candidates: 32,
  applications: 4096,
  primitives: 262144,
});
export class CoordinateLimitError extends Error {
  constructor(readonly cap: keyof CoordinateLimits) {
    super(cap);
  }
}
export function coordinateLimits(input: Partial<CoordinateLimits> = {}): CoordinateLimits {
  const result = { ...COORDINATE_LIMITS };
  for (const key of Object.keys(result) as (keyof CoordinateLimits)[]) {
    const value = input[key] ?? result[key];
    if (!Number.isSafeInteger(value) || value < 0 || value > COORDINATE_LIMITS[key]) throw new CoordinateLimitError(key);
    result[key] = value;
  }
  return result;
}
export function coordinateUsage(): CoordinateUsage {
  return { hullVertices: 0, hullEdges: 0, sectionCorners: 0, points: 0, depth: 0, candidates: 0, applications: 0, primitives: 0 };
}
export class CoordinateBudget {
  private caps: CoordinateLimits;
  private readonly hit = new Set<keyof CoordinateLimits>();
  /** Only a thrown request-local limit check records a cap; equality alone is not a hit. */
  get capHits(): readonly (keyof CoordinateLimits)[] {
    return [...this.hit].sort();
  }
  /** Retain a cap thrown by a phase's own local check without charging or changing its accounting. */
  recordCap(cap: keyof CoordinateLimits): void {
    this.hit.add(cap);
  }
  private limit(cap: keyof CoordinateLimits): never {
    this.recordCap(cap);
    throw new CoordinateLimitError(cap);
  }
  get limits(): CoordinateLimits {
    return this.caps;
  }
  private readonly used = { ...coordinateUsage() };
  private readonly applications = new WeakSet<CoordinateApplication>();
  private readonly candidates = new WeakSet<CoordinateCandidate>();
  private readonly reservations = new Map<CoordinateCandidate, number>();
  constructor(limits: Partial<CoordinateLimits> = {}) {
    this.caps = Object.freeze(coordinateLimits(limits));
  }
  /** Later phases may tighten a request ceiling, but cannot reset or enlarge it. */
  constrain(requested: Partial<CoordinateLimits>): void {
    const next = { ...coordinateLimits(requested) };
    for (const key of Object.keys(next) as (keyof CoordinateLimits)[]) {
      next[key] = Math.min(next[key], this.limits[key]);
      const reserved = key === 'primitives' ? [...this.reservations.values()].reduce((a, b) => a + b, 0) : 0;
      if (this.used[key] + reserved > next[key]) this.limit(key);
    }
    this.caps = Object.freeze(next);
  }
  get usage(): CoordinateUsage {
    return { ...this.used };
  }
  bound(key: keyof CoordinateLimits, value: number): void {
    if (!Number.isSafeInteger(value) || value < 0 || value > this.limits[key]) this.limit(key);
    this.used[key] = Math.max(this.used[key], value);
  }
  spend = (n: number): void => {
    const reserved = [...this.reservations.values()].reduce((a, b) => a + b, 0);
    if (!Number.isSafeInteger(n) || n < 0 || this.used.primitives + n + reserved > this.limits.primitives) this.limit('primitives');
    this.used.primitives += n;
  };
  /** Retained application objects count once; independent replay only charges work. */
  retain(candidate: CoordinateCandidate, verification: number): void {
    if (!Number.isSafeInteger(verification) || verification < 0) this.limit('primitives');
    const fresh = candidate.applications.filter((app) => !this.applications.has(app));
    const count = this.candidates.has(candidate) ? 0 : 1;
    if (this.used.candidates + count > this.limits.candidates) this.limit('candidates');
    if (this.used.applications + fresh.length > this.limits.applications) this.limit('applications');
    const reserved = [...this.reservations.values()].reduce((a, b) => a + b, 0);
    if (this.used.primitives + reserved + verification > this.limits.primitives) this.limit('primitives');
    this.used.candidates += count;
    this.used.applications += fresh.length;
    fresh.forEach((app) => this.applications.add(app));
    this.candidates.add(candidate);
    this.reservations.set(candidate, verification);
  }
  /** A reservation belongs to precisely this immutable candidate, never to caller usage data. */
  beginReplay(candidate: CoordinateCandidate): void {
    if (!this.candidates.has(candidate)) this.retain(candidate, 0);
    this.reservations.delete(candidate);
  }
}
