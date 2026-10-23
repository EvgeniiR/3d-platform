import { describe, expect, it } from 'vitest';
import { BoundedCnf, SymbolicLimit, SYMBOLIC_LIMITS } from './boundedCnf';
import { fixedCnfAssignment } from './resourceClosureFixture.testSupport';

describe('shared bounded CNF compiler', () => {
  it('preserves the valid circuit API', () => {
    const cnf = new BoundedCnf(),
      a = cnf.variable(),
      b = cnf.variable(),
      gate = cnf.and([a, b]);
    cnf.clause([gate]);
    expect(cnf.snapshot()).toEqual({ variables: 4, clauses: [[1], [-4, 2], [-4, 3], [4, -2, -3], [4]] });
    expect(cnf.and([])).toBe(cnf.truth);
    expect(cnf.or([])).toBe(-cnf.truth);
    const snapshot = cnf.snapshot();
    expect(Object.isFrozen(snapshot.clauses)).toBe(true);
    expect(snapshot.clauses.every(Object.isFrozen)).toBe(true);
  });

  it('validates literals even behind constant-folded or nonbinding branches', () => {
    const cnf = new BoundedCnf(),
      foreign = cnf.statistics().variables + 1;
    expect(() => cnf.and([-cnf.truth, foreign])).toThrow('Foreign CNF literal');
    expect(() => cnf.or([cnf.truth, foreign])).toThrow('Foreign CNF literal');
    expect(() => cnf.and([foreign])).toThrow('Foreign CNF literal');
    expect(() => cnf.atMost([{ literal: foreign, weight: 0 }], 0)).toThrow('Foreign CNF literal');
    expect(() => cnf.atMost([{ literal: 0, weight: 1 }], -1)).toThrow('Foreign CNF literal');
    expect(() => new BoundedCnf({ toString: 0 } as never)).toThrow('Invalid symbolic capacity');
    expect(() => new BoundedCnf({ variables: SYMBOLIC_LIMITS.variables + 1 })).toThrow('Invalid symbolic capacity');
    expect(() => new BoundedCnf({ variables: 0 })).toThrow(SymbolicLimit);
  });

  it('retains exact integer PB semantics across all small weights, thresholds and assignments', () => {
    for (let a = 0; a <= 2; a++)
      for (let b = 0; b <= 2; b++)
        for (let c = 0; c <= 2; c++) {
          const weights = [a, b, c];
          for (let maximum = -1; maximum <= a + b + c + 1; maximum++) {
            const cnf = new BoundedCnf(),
              literals = weights.map(() => cnf.variable());
            cnf.atMost(
              literals.map((literal, index) => ({ literal, weight: weights[index] })),
              maximum,
            );
            const snapshot = cnf.snapshot();
            for (let mask = 0; mask < 8; mask++) {
              const fixed = literals.map((literal, index) => (mask & (1 << index) ? literal : -literal));
              const actual = fixedCnfAssignment(snapshot, fixed);
              const sum = weights.reduce((total, weight, index) => total + (mask & (1 << index) ? weight : 0), 0);
              expect(actual !== null).toBe(sum <= maximum);
            }
          }
        }
  });
});
