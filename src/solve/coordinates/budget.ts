/** Request-local execution accounting; this state is never certificate authority. */
import type { CoordinateApplication, CoordinateCandidate, CoordinateLimits, CoordinateUsage } from './types';

export const COORDINATE_LIMITS: CoordinateLimits = Object.freeze({
  hullVertices: 40,
  hullEdges: 114,
  sectionCorners: 114,
  points: 256,
  depth: 64,
  candidates: 2,
  applications: 4096,
  primitives: 32768,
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
      if (this.used[key] + reserved > next[key]) throw new CoordinateLimitError(key);
    }
    this.caps = Object.freeze(next);
  }
  get usage(): CoordinateUsage {
    return { ...this.used };
  }
  bound(key: keyof CoordinateLimits, value: number): void {
    if (!Number.isSafeInteger(value) || value < 0 || value > this.limits[key]) throw new CoordinateLimitError(key);
    this.used[key] = Math.max(this.used[key], value);
  }
  spend = (n: number): void => {
    const reserved = [...this.reservations.values()].reduce((a, b) => a + b, 0);
    if (!Number.isSafeInteger(n) || n < 0 || this.used.primitives + n + reserved > this.limits.primitives)
      throw new CoordinateLimitError('primitives');
    this.used.primitives += n;
  };
  /** Retained application objects count once; independent replay only charges work. */
  retain(candidate: CoordinateCandidate, verification: number): void {
    if (!Number.isSafeInteger(verification) || verification < 0) throw new CoordinateLimitError('primitives');
    const fresh = candidate.applications.filter((app) => !this.applications.has(app));
    const count = this.candidates.has(candidate) ? 0 : 1;
    if (this.used.candidates + count > this.limits.candidates) throw new CoordinateLimitError('candidates');
    if (this.used.applications + fresh.length > this.limits.applications) throw new CoordinateLimitError('applications');
    const reserved = [...this.reservations.values()].reduce((a, b) => a + b, 0);
    if (this.used.primitives + reserved + verification > this.limits.primitives) throw new CoordinateLimitError('primitives');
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
