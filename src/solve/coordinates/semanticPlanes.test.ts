import { describe, expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import type { PlaneRef } from '../../model/planeRef';
import { planeOfSlot } from '../givenPlane';
import { coordinateFixture, coordinateFixtureInput } from './coordinateFixtures.testSupport';
import { prepareCoordinate } from './sources';
import { coordinateCornerTarget, coordinateTarget } from './semanticPlanes';

describe('C2a semantic plane admission', () => {
  it.each([
    { form: 'parallel-line', refs: ['A', 'B', 'D', 'C'] },
    { form: 'parallel-lines', refs: ['A', 'A', 'B', 'A', 'D'] },
    { form: 'parallel-lines', refs: ['M', 'A', 'B', 'D', 'C'] },
    { form: 'parallel-plane', refs: ['A', 'A', 'B', 'C', 'D'] },
    { form: 'parallel-plane', refs: ['M', 'A', 'B', 'C', 'D1'] },
  ] satisfies PlaneRef[])('rejects strict-parallel degeneracy in $form without accepting a supplied normal', (plane) => {
    const fixture = coordinateFixture('c2-cube-horizontal-0'),
      input = coordinateFixtureInput(fixture);
    const valid = planeOfSlot(input, 'plane');
    if (typeof valid === 'string') throw new Error(valid);
    const byId = new Map(input.allPoints!.map((p) => [p.id, p]));
    const at = (id: string) => byId.get(id)!;
    const pair = (a: string, b: string): [ReturnType<typeof at>, ReturnType<typeof at>] => [at(a), at(b)];
    const [a, b, c, d, e] = plane.refs;
    const given = {
      ...valid,
      form: plane.form,
      through: plane.form === 'parallel-line' ? [at(a), at(b)] : [at(a)],
      lines: plane.form === 'parallel-line' ? [pair(c, d)] : plane.form === 'parallel-lines' ? [pair(b, c), pair(d, e)] : [],
      parallelTo: plane.form === 'parallel-plane' ? plane.refs.slice(1).map(at) : null,
    };
    expect(prepareCoordinate({ ...input, planes: { plane: given } }, { kind: 'section', given }, { slice: 'c2a' }).status).toBe('refused');
  });
  it('checks malformed roles, actual input-field identity and both supplied plane geometries', () => {
    const input = coordinateFixtureInput(coordinateFixture('c2-box-horizontal-3')),
      given = planeOfSlot(input, 'plane');
    if (typeof given === 'string') throw new Error(given);
    expect(given.parallelTo).toHaveLength(4);
    const bad = { ...given, through: [...given.through, given.parallelTo![0]] };
    expect(prepareCoordinate(input, { kind: 'section', given: bad }, { slice: 'c2a' })).toMatchObject({ status: 'refused' });
    const other = { ...given, parallelTo: [...given.parallelTo!].reverse() };
    expect(prepareCoordinate(input, { kind: 'section', given: other }, { slice: 'c2a' })).toEqual({ status: 'refused', reason: 'input' });
    const stale = { ...given, plane: { ...given.plane, normal: v3int(1, 0, 0) } };
    expect(prepareCoordinate({ ...input, planes: { plane: stale } }, { kind: 'section', given }, { slice: 'c2a' })).toEqual({
      status: 'refused',
      reason: 'plane',
    });
  });
  it('identifies semantic corners by all carrier roles, retaining endpoint-order invariance', () => {
    const first = coordinateTarget({ form: 'parallel-lines', refs: ['M', 'A', 'B', 'A', 'D'] })!;
    const reverse = coordinateTarget({ form: 'parallel-lines', refs: ['M', 'D', 'A', 'B', 'A'] })!;
    const other = coordinateTarget({ form: 'parallel-lines', refs: ['M', 'A', 'B', 'A', 'A1'] })!;
    expect(coordinateCornerTarget(first)).toEqual(coordinateCornerTarget(reverse));
    expect(coordinateCornerTarget(first)).not.toEqual(coordinateCornerTarget(other));
  });
  it('leaves misses, point contacts and segment contacts on the pre-admission path', () => {
    const fixture = coordinateFixture('c2-cube-horizontal-3');
    const inputs = [
      coordinateFixtureInput({ ...fixture, extras: [{ name: 'M', def: { kind: 'on-line', a: 'A', b: 'A1', t: '-1' } }] }),
      coordinateFixtureInput({ ...fixture, extras: [], plane: { form: 'parallel-plane', refs: ['A', 'B', 'D', 'A1'] } }),
      coordinateFixtureInput({
        ...fixture,
        extras: [{ name: 'P', def: { kind: 'on-line', a: 'D1', b: 'D', t: '2' } }],
        plane: { refs: ['A', 'B', 'P'] },
      }),
    ];
    for (const input of inputs) {
      const given = planeOfSlot(input, 'plane');
      if (typeof given === 'string') throw new Error(given);
      expect(prepareCoordinate(input, { kind: 'section', given }, { slice: 'c2a' })).toEqual({ status: 'outside-slice' });
    }
  });
});
