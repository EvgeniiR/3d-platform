import { describe, expect, it } from 'vitest';
import { RAD_ONE } from '../../math/rad';
import { v3int } from '../../math/vec3';
import type { PointDef } from '../../model/types';
import { planeOfSlot } from '../givenPlane';
import { CoordinateBudget } from './budget';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { prepareCoordinate, validateCoordinateSource } from './sources';
import type { CoordinateSource } from './types';

function prepare(id = 'cube-section-hexagon') {
  const input = coordinateFixtureInput(coordinateFixture(id)),
    given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') throw new Error(given);
  const result = prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' });
  if (result.status !== 'ready') throw new Error(JSON.stringify(result));
  return { input, given, source: result.source };
}
describe('C2a authored source authority', () => {
  it('reconstructs every demanded share, parent, position and authored name from the original scene', () => {
    const { source } = prepare();
    expect(Object.keys(source.divisions!)).toHaveLength(3);
    const changes: Partial<CoordinateSource>[] = [
      { divisions: { ...source.divisions, M: { ...source.divisions!.M, share: RAD_ONE } } },
      { divisions: { ...source.divisions, M: { ...source.divisions!.M, from: 'B', to: 'A' } } },
      { divisions: { ...source.divisions, M: { ...source.divisions!.M, definition: 'on-line' } } },
      { divisions: { ...source.divisions, M: { ...source.divisions!.M, name: 'Other' } } },
      { points: { ...source.points, M: { ...source.points.M, position: v3int(9, 0, 0) } } },
    ];
    expect(validateCoordinateSource(source)).toBe(true);
    for (const change of changes) expect(validateCoordinateSource({ ...source, ...change })).toBe(false);
    const stale = structuredClone(source);
    stale.originalScene.template!.params.a = '5';
    expect(validateCoordinateSource(stale)).toBe(false);
  });
  it('rejects cyclic, missing, invalid-ratio and degenerate on-line definitions while leaving unsupported constructions outside admission', () => {
    const { input, given } = prepare();
    const definitions: PointDef[] = [
      { kind: 'midpoint', a: 'M', b: 'A' },
      { kind: 'midpoint', a: 'missing', b: 'A' },
      { kind: 'ratio', a: 'A', b: 'B', m: '-1', n: '2' },
      { kind: 'ratio', a: 'A', b: 'B', m: 'sqrt(2)', n: '2' },
      { kind: 'ratio', a: 'A', b: 'B', m: '0', n: '0' },
      { kind: 'on-line', a: 'A', b: 'A', t: '2' },
    ];
    for (const def of definitions) {
      const scene = structuredClone(input.scene!);
      scene.points.find((p) => p.id === 'M')!.def = def;
      expect(prepareCoordinate({ ...input, scene }, { kind: 'section', given }, { slice: 'c2a' }).status).toBe('refused');
    }
    const scene = structuredClone(input.scene!);
    scene.points.find((p) => p.id === 'M')!.def = { kind: 'coords', x: '2', y: '0', z: '0' };
    expect(prepareCoordinate({ ...input, scene }, { kind: 'section', given }, { slice: 'c2a' })).toEqual({ status: 'outside-slice' });
  });
  it('reserves unrelated authored names without using their coordinates or definitions as premises', () => {
    const { input, given } = prepare();
    const scene = structuredClone(input.scene!);
    scene.points.push({ id: 'unrelated', name: 'Reserved', role: 'aux', def: { kind: 'coords', x: '2', y: '0', z: '0' } });
    const result = prepareCoordinate({ ...input, scene }, { kind: 'section', given }, { slice: 'c2a' });
    expect(result.status).toBe('ready');
    if (result.status !== 'ready') throw new Error('Expected source');
    expect(result.source.points.unrelated).toBeUndefined();
    expect(result.source.reservedNames).toContain('Reserved');
  });
  it('rejects stale supplied coordinates and names and caps demanded closure depth before planning', () => {
    const { input, given } = prepare();
    const stale = structuredClone(given);
    stale.through[0].name = 'Forged';
    expect(prepareCoordinate(input, { kind: 'section', given: stale }, { slice: 'c2a' })).toEqual({ status: 'refused', reason: 'input' });
    const budget = new CoordinateBudget({ depth: 1 });
    expect(prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a', budget })).toEqual({ status: 'refused', reason: 'limit' });
    expect(budget.usage.primitives).toBeGreaterThan(0);
  });
});
