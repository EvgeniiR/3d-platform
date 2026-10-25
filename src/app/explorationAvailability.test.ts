import { expect, it } from 'vitest';
import { KIND_METHODS } from '../solve/methodSupport';
import type { TaskKind } from '../solve/types';
import { schoolProofExplorationHint } from './explorationAvailability';
import { schoolRequest } from './explorationSchoolProof.testSupport';

it('admits an attempt for every task kind that has a synthetic method and no named route', () => {
  for (const kind of Object.keys(KIND_METHODS) as TaskKind[]) {
    const hint = schoolProofExplorationHint({ ...schoolRequest('k', kind) });
    expect(hint.status, kind).toBe(KIND_METHODS[kind].includes('synthetic') ? 'candidate' : 'unsupported');
  }
});

it('refuses other methods and routed questions with their reason', () => {
  const request = schoolRequest();
  expect(schoolProofExplorationHint({ ...request, constraints: { method: 'coordinate' } })).toEqual({
    status: 'unsupported',
    reason: 'method',
  });
  expect(schoolProofExplorationHint({ ...request, input: { ...request.input, method: 'coordinate' } })).toEqual({
    status: 'unsupported',
    reason: 'method',
  });
  expect(
    schoolProofExplorationHint({ ...request, input: { ...request.input, route: { kind: 'plane', points: ['A', 'B', 'C'] } as never } }),
  ).toEqual({ status: 'unsupported', reason: 'route' });
});
