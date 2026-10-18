import { describe, expect, it } from 'vitest';
import { planeOfSlot } from '../givenPlane';
import { CoordinateBudget } from './budget';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { prepareCoordinate } from './sources';

describe('source admission retains locally detected execution caps', () => {
  it.each(['points', 'depth'] as const)('records the actual %s cap without changing the refusal or spending', (cap) => {
    const input = coordinateFixtureInput(coordinateFixture('c2-cube-horizontal-0'));
    const scene = input.scene!;
    if (cap === 'points')
      while (scene.points.length <= 256)
        scene.points.push({
          id: `spare-${scene.points.length}`,
          name: `Spare${scene.points.length}`,
          role: 'aux',
          def: { kind: 'midpoint', a: 'A', b: 'A1' },
        });
    else {
      for (let i = 0; i < 65; i++)
        scene.points.push({
          id: `depth-${i}`,
          name: `Depth${i}`,
          role: 'aux',
          def: { kind: 'midpoint', a: i ? `depth-${i - 1}` : 'A', b: 'A' },
        });
      scene.points.find((p) => p.id === 'M')!.def = { kind: 'midpoint', a: 'depth-64', b: 'A1' };
    }
    const given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw Error(given);
    const budget = new CoordinateBudget();
    expect(prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a', budget })).toEqual({ status: 'refused', reason: 'limit' });
    expect(budget.capHits).toEqual([cap]);
    expect(budget.usage.primitives).toBe(cap === 'points' ? 0 : 65);
  });
});
