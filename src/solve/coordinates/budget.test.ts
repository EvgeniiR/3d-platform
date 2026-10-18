import { describe, expect, it } from 'vitest';
import { CoordinateBudget, COORDINATE_LIMITS } from './budget';
import type { CoordinateLimits } from './types';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { solveCoordinateSection } from './sections';
import { prepareCoordinate } from './sources';
import { planeOfSlot } from '../givenPlane';
import { planCoordinate } from './plan';
import { replayCoordinate } from './replay';

describe('request-local coordinate cap evidence', () => {
  it('records actual thrown caps across every budget dimension and retains exact usage at the ceiling', () => {
    for (const key of Object.keys(COORDINATE_LIMITS) as (keyof CoordinateLimits)[]) {
      for (const ceiling of [0, 1, COORDINATE_LIMITS[key]]) {
        const budget = new CoordinateBudget({ [key]: ceiling });
        budget.bound(key, ceiling);
        expect(budget.capHits).toEqual([]);
        expect(budget.usage[key]).toBe(ceiling);
        expect(() => budget.bound(key, ceiling + 1)).toThrow(key);
        expect(budget.capHits).toEqual([key]);
        expect(budget.usage[key]).toBe(ceiling);
        expect(() => budget.bound(key, ceiling + 2)).toThrow(key);
        expect(budget.capHits).toEqual([key]);
      }
    }
  });

  it('retains the actual local planning cap when a second parallelogram recipe exceeds one candidate', () => {
    const input = coordinateFixtureInput(coordinateFixture('school-box-diagonal-section'));
    const outcome = solveCoordinateSection(input, { candidates: 1 }, true);
    expect(outcome).toMatchObject({
      status: 'bounded',
      cap: 'candidates',
      execution: { caps: ['candidates'], limits: { candidates: 1 }, usage: { candidates: 1 } },
    });
  });

  it('retains a local replay cap against candidate limits before the aggregate request ceiling is reached', () => {
    const input = coordinateFixtureInput(coordinateFixture('school-box-diagonal-section'));
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw Error(given);
    const prepared = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' });
    if (prepared.status !== 'ready') throw Error(prepared.status);
    const planned = planCoordinate(prepared.source, undefined, { slice: 'c2a' });
    if (planned.status !== 'complete') throw Error(planned.status);
    const candidate = { ...planned.candidates[0], limits: { ...planned.candidates[0].limits, applications: 0 } };
    const budget = new CoordinateBudget();
    expect(replayCoordinate(prepared.source, candidate, { budget })).toMatchObject({ status: 'invalid', reason: 'limit' });
    expect(budget.capHits).toEqual(['applications']);
    expect(budget.usage.applications).toBeGreaterThan(0);
    expect(budget.usage.applications).toBeLessThan(budget.limits.applications);
  });

  it('keeps independent requests and returned snapshots separate and records replay-work refusal', () => {
    const first = new CoordinateBudget({ primitives: 2 });
    first.spend(2);
    expect(() => first.spend(1)).toThrow('primitives');
    const detached = [...first.capHits];
    detached.length = 0;
    expect(first.capHits).toEqual(['primitives']);
    expect(first.usage.primitives).toBe(2);
    expect(new CoordinateBudget().capHits).toEqual([]);
    first.bound('points', 2);
    expect(() => first.constrain({ points: 1 })).toThrow('points');
    expect(first.capHits).toEqual(['points', 'primitives']);
  });
});
