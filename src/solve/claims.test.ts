/**
 * The decision of a proof task lives in the configuration — which vertices and constructed points
 * the lines, planes and segments pass through — so it is checked over a spread of the whole space
 * of each figure (lines, planes of every form, segment triples) against plain float algebra written
 * in `claims.testSupport.ts`, without the solver's exact arithmetic: the gate returns null exactly
 * when the claim holds.
 */
import { describe, expect, it } from 'vitest';
import { radToNumber } from '../math/rad';
import { concurrency, claimRefusal, type ClaimKind } from './claims';
import { CLAIM_FIGURES, claimCases } from './claims.testSupport';
import { solve } from './solvers';
import { getTaskSpec, type Pt, type PerpendicularTaskKind } from './types';

const WRONG = 'Утверждение неверно';

const FLOORS = {
  'prove-lines-parallel': { holds: 40, fails: 40 },
  'prove-lines-skew': { holds: 40, fails: 40 },
  'prove-line-plane-parallel': { holds: 100, fails: 100 },
  'prove-planes-parallel': { holds: 100, fails: 100 },
  'prove-segments-concurrent': { holds: 200, fails: 200 },
} satisfies Record<Exclude<ClaimKind, PerpendicularTaskKind>, { holds: number; fails: number }>;

describe('the claim gate passes exactly the true claims, over the whole space of five figures', () => {
  for (const kind of Object.keys(FLOORS) as (keyof typeof FLOORS)[]) {
    it(kind, () => {
      const cases = claimCases(kind);
      const failures: string[] = [];
      let ratios = 0;
      for (const { where, input, holds } of cases) {
        const refusal = claimRefusal(kind, input);
        if (holds !== (refusal === null)) failures.push(`${where}: truth ${holds}, gate said «${refusal}»`);
        else if (refusal !== null && !refusal.startsWith(WRONG) && !refusal.includes('не удаётся записать точно'))
          failures.push(`${where}: unexpected sentence «${refusal}»`);
        if (kind !== 'prove-segments-concurrent') continue;
        // The solver-facing view agrees with the gate, and its parameters lie strictly inside (0, 1).
        const found = concurrency(input);
        if (holds !== (found !== null)) failures.push(`${where}: concurrency() disagrees with the gate`);
        if (found) {
          ratios += 1;
          for (const r of found.ts) if (!(radToNumber(r) > 0 && radToNumber(r) < 1)) failures.push(`${where}: a parameter outside (0, 1)`);
        }
      }
      expect(failures.slice(0, 10)).toEqual([]);
      expect(cases.filter((c) => c.holds).length).toBeGreaterThan(FLOORS[kind].holds);
      expect(cases.filter((c) => !c.holds).length).toBeGreaterThan(FLOORS[kind].fails);
      if (kind === 'prove-segments-concurrent') expect(ratios).toBe(cases.filter((c) => c.holds).length);
    });
  }
});

describe('the gate inside solve()', () => {
  const w = CLAIM_FIGURES()[0];
  const byName = new Map(w.points.map((point) => [point.name, point]));
  const two = (a: string, b: string): Pt[] => [byName.get(a)!, byName.get(b)!];

  it('refuses a false claim in the sentence that says what is true, for every method', () => {
    const cases: [Parameters<typeof solve>[0], Record<string, Pt[]>, string][] = [
      ['prove-lines-parallel', { l1: two('A', 'B'), l2: two('A', 'C') }, 'пересекаются в точке A'],
      ['prove-lines-parallel', { l1: two('A', 'B'), l2: two('C', 'C1') }, 'скрещиваются'],
      ['prove-lines-parallel', { l1: two('A', 'B'), l2: two('P1', 'A') }, 'совпадают'],
      ['prove-lines-skew', { l1: two('A', 'B'), l2: two('C', 'D') }, 'параллельны'],
      ['prove-segments-concurrent', { s1: two('A', 'C1'), s2: two('B', 'D1'), s3: two('A', 'B') }, 'не проходит через точку'],
    ];
    for (const [kind, slots, fragment] of cases) {
      for (const method of [undefined, 'coordinate'] as const) {
        const outcome = solve(kind, { ...w.input, slots, method });
        expect(outcome.ok, kind).toBe(false);
        if (!outcome.ok) {
          expect(outcome.error).toContain(WRONG);
          expect(outcome.error).toContain(fragment);
        }
      }
    }
  });

  it('names the claim slots of every proof kind as fields the panel can fill', () => {
    expect(getTaskSpec('prove-line-plane-parallel').slots.map((slot) => slot.key)).toEqual(['line', 'plane']);
    expect(getTaskSpec('prove-line-plane-parallel').slots[1].planeDefinitions).toBe(true);
    expect(getTaskSpec('prove-planes-parallel').slots.every((slot) => slot.planeDefinitions)).toBe(true);
    expect(getTaskSpec('prove-segments-concurrent').slots.map((slot) => slot.key)).toEqual(['s1', 's2', 's3']);
  });
});
