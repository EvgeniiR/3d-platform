import { describe, expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { RAD_ONE, radAdd, radSub, type Rad } from '../../math/rad';
import { solve } from '../solvers';
import { factKey } from './identity';
import type { Claim } from './types';
import { valueFreeClaim, valueFreeKey } from './valueFree';

/** One task of each family the synthetic method answers, so every claim kind that proofs carry is met. */
const TASKS = [
  'cube-diagonals-perpendicular',
  'cube-line-plane',
  'cube-planes-angle',
  'cube-dihedral-abc1',
  'cube-distance-point-plane',
  'cube-distance-point-line',
  'cube-distance-skew',
  'cube-tetra-volume',
  'cube-section-triangle',
  'triangle-area-section',
  'pyramid4-volume',
  'prism6-surface-area',
  'school-pyramid4-diagonals-perpendicular',
  'school-cube-corner-volume-ratio',
  'supplement1-tetrahedron-midline',
  'supplement1-cube-ab-cc1',
  'supplement1-cube-kind-a1bc1',
  'supplement1-pyramid-proof-mn-cd',
  'supplement1-box-plane-cm-b1d',
];
function claimsOf(taskId: string): Claim[] {
  const task = LIBRARY.find((entry) => entry.id === taskId)!;
  const outcome = solve(task.kind, { ...libraryInput(task).input, method: 'synthetic' });
  if (!outcome.ok || outcome.diagnostics?.kind !== 'semantic-proof') throw Error(`${taskId} has no checked proof`);
  return outcome.diagnostics.proof.applications.flatMap((app) => [...app.outputs]);
}
const isRad = (value: unknown): value is Rad => !!value && typeof value === 'object' && Array.isArray((value as Rad).terms);
/** Every exact value reachable in the claim. */
function rads(value: unknown, found: Rad[] = []): Rad[] {
  if (isRad(value)) found.push(value);
  else if (value && typeof value === 'object') Object.values(value).forEach((child) => rads(child, found));
  return found;
}

describe('value-free claims', () => {
  const claims = TASKS.flatMap(claimsOf);

  it('meets a broad set of claim kinds in the checked proofs it sweeps', () => {
    expect(new Set(claims.map((claim) => claim.kind)).size).toBeGreaterThanOrEqual(30);
  });

  it('removes every exact value from every claim and keeps its kind', () => {
    for (const claim of claims) {
      const free = valueFreeClaim(claim);
      expect(free.kind).toBe(claim.kind);
      for (const value of rads(free)) expect(value.terms, `${claim.kind} keeps a value`).toEqual([]);
      expect(valueFreeKey(free)).toBe(valueFreeKey(claim));
    }
  });

  it('names one goal for claims that differ only in their value', () => {
    for (const claim of claims) {
      const value = (claim as { value?: unknown }).value;
      if (!isRad(value)) continue;
      const other = { ...claim, value: radAdd(value, RAD_ONE) } as Claim;
      expect(valueFreeKey(other), claim.kind).toBe(valueFreeKey(claim));
      // The convention of the discovery keys: a zero value is the value-free claim.
      expect(valueFreeKey(claim)).toBe(factKey({ ...claim, value: { terms: [] } } as Claim));
    }
  });

  it('treats a division, a classification and a position as the same goal whatever their answer', () => {
    const half: Rad = radSub(RAD_ONE, { terms: [] });
    const third = radAdd(half, half);
    expect(
      valueFreeKey({ kind: 'division', point: 'M', a: 'A', b: 'B', t: half }) ===
        valueFreeKey({ kind: 'division', point: 'M', a: 'B', b: 'A', t: radSub(RAD_ONE, half) }),
    ).toBe(true);
    expect(valueFreeKey({ kind: 'division', point: 'M', a: 'A', b: 'B', t: half })).toBe(
      valueFreeKey({ kind: 'division', point: 'M', a: 'A', b: 'B', t: third }),
    );
    const lines = { first: ['A', 'B'], second: ['C', 'D'] } as const;
    expect(valueFreeKey({ kind: 'line-position', ...lines, value: 'parallel' })).toBe(
      valueFreeKey({ kind: 'line-position', ...lines, value: 'intersecting', point: 'K' }),
    );
    const section = { plane: 'plane:x', cycle: ['A', 'B', 'C'] };
    expect(valueFreeKey({ kind: 'section-kind', ...section, value: 'square' })).toBe(
      valueFreeKey({ kind: 'section-kind', ...section, value: 'rhombus' }),
    );
  });
});
