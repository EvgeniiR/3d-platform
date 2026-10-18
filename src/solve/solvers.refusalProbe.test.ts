import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import * as coordinate from './coordinate';
import * as measurePreparation from './measures/prepare';
import * as skewPreparation from './skew/prepare';
import { getMethodOptions } from './methods';
import { callsForMethod } from './refusalProbe.testSupport';
import { solve, solveAmong } from './solvers';
import type { SolveInput, TaskKind } from './types';

afterEach(() => vi.restoreAllMocks());

function fixture(kind: TaskKind): SolveInput {
  const task = LIBRARY.find((entry) => entry.kind === kind)!;
  const input = libraryInput(task).input;
  return { ...input, slots: { ...input.slots } };
}

const outside = { status: 'outside-framework' as const, reason: 'configuration' as const };

// A configuration these activated families do not admit makes the geometric method refuse while the coordinate one answers.
describe('refusal-time probing of the other methods', () => {
  it.each(['segment-length', 'triangle-area', 'distance-skew-lines'] as const)(
    'names the answering method for a refused %s without rescuing the refusal with it',
    (kind) => {
      vi.spyOn(measurePreparation, 'prepareMeasure').mockReturnValue(outside);
      vi.spyOn(skewPreparation, 'prepareSkew').mockReturnValue(outside);
      const coordinateSolver = vi.spyOn(coordinate, 'solveCoordinate');
      const input = fixture(kind);
      expect(solve(kind, { ...input, method: 'coordinate' }).ok).toBe(true);
      const answered = callsForMethod(coordinateSolver, 'coordinate').length;
      const refused = solve(kind, { ...input, method: 'synthetic' });
      expect(refused.ok).toBe(false);
      if (refused.ok) throw Error('An unadmitted configuration must refuse');
      expect(refused).not.toHaveProperty('solution');
      // The probe only decides the wording: the same refusal with the answering set given.
      expect(refused).toEqual(solveAmong(kind, { ...input, method: 'synthetic' }, ['coordinate']));
      expect(refused.error).toMatch(/координатно-векторный/);
      expect(callsForMethod(coordinateSolver, 'synthetic')).toHaveLength(0);
      // The probe asks for the same memoized answer as the ordinary coordinate solve and the method list.
      expect(callsForMethod(coordinateSolver, 'coordinate')).toHaveLength(answered);
      getMethodOptions(kind, input);
      expect(callsForMethod(coordinateSolver, 'coordinate')).toHaveLength(answered);
    },
  );
});
