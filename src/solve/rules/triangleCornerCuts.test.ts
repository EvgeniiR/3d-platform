/** The common-angle theorem and the corner cuts of a triangle check their premises, whatever route proposed them. */
import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq } from '../../math/rad';
import type { Claim, RuleBinding } from '../claim/types';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { rebuild, sectionBase } from '../sections/prepare.testSupport';
import { sectionAreaTriangleCuts } from './sectionAreas';
import { areaCommonAngle } from './triangleArea';
import { triangleCutsOutline } from './triangleCornerCutsInverse';

/** The right triangle ABC of the tetrahedron task, AB = 6, AC = 4: M halves AB, N and Q cut BC in thirds, H halves AC. */
function tetrahedron() {
  const loaded = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
  if (!loaded.ok) throw Error(loaded.error);
  const base = sectionBase({
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic',
  });
  return rebuild(base, {
    points: {
      ...base.points,
      H: { ...base.points.M, definition: { kind: 'midpoint', a: 'A', b: 'C' } },
      Q: { ...base.points.N, definition: { kind: 'division', a: 'B', b: 'C', t: q('2/3') } },
    },
  });
}
const snapshot = tetrahedron();
const division = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });
const area = (triangle: readonly [string, string, string], value: string): Claim => ({
  kind: 'triangle-area-sq',
  triangle,
  value: q(value),
});

describe('triangles with a common angle', () => {
  const binding: RuleBinding = { kind: 'area.common-angle', at: 'B', a: 'A', b: 'C', first: 'M', second: 'N' };
  const premises = [division('M', 'A', 'B', '1/2'), division('N', 'B', 'C', '1/3'), area(['B', 'A', 'C'], '144')];

  it('multiplies the area by the shares of both sides of the angle, read from its vertex', () => {
    const output = areaCommonAngle.check(snapshot, binding, premises)?.outputs[0];
    if (output?.kind !== 'triangle-area-sq') throw Error('Expected a triangle area');
    expect(output.triangle).toEqual(['B', 'M', 'N']);
    expect(radEq(output.value, q('4'))).toBe(true);
  });

  it('refuses without any premise and for a point beyond the vertex', () => {
    for (let at = 0; at < premises.length; at++)
      expect(
        areaCommonAngle.check(
          snapshot,
          binding,
          premises.filter((_claim, index) => index !== at),
        ),
      ).toBeNull();
    expect(areaCommonAngle.check(snapshot, binding, [division('M', 'B', 'A', '-1/2'), premises[1], premises[2]])).toBeNull();
  });
});

describe('corner cuts of a triangle', () => {
  const cuts = [
    { corner: 1, incoming: 'M', outgoing: 'N' },
    { corner: 2, incoming: 'N', outgoing: 'H' },
  ] as const;
  const binding: RuleBinding = { kind: 'section.area-triangle-cuts', triangle: ['A', 'B', 'C'], outline: ['A', 'M', 'N', 'H'], cuts };
  const premises = [
    area(['A', 'B', 'C'], '144'),
    division('M', 'A', 'B', '1/2'),
    division('N', 'B', 'C', '1/3'),
    division('N', 'B', 'C', '1/3'),
    division('H', 'C', 'A', '1/2'),
    area(['B', 'M', 'N'], '4'),
    area(['C', 'N', 'H'], '16'),
  ];

  it('lets two cuts of one side meet in a point of it', () => {
    expect(triangleCutsOutline(['A', 'B', 'C'], cuts)).toEqual(['A', 'M', 'N', 'H']);
  });

  it('subtracts the areas of the corners from the area of the triangle', () => {
    const output = sectionAreaTriangleCuts.check(snapshot, binding, premises)?.outputs[0];
    if (output?.kind !== 'polygon-area-sq') throw Error('Expected a polygon area');
    expect(radEq(output.value, q('36'))).toBe(true);
  });

  it('refuses a missing premise, a foreign outline and cuts that overlap on a side', () => {
    for (const at of [0, 1, 2, 4, 5, 6])
      expect(
        sectionAreaTriangleCuts.check(
          snapshot,
          binding,
          premises.filter((_claim, index) => index !== at),
        ),
      ).toBeNull();
    expect(sectionAreaTriangleCuts.check(snapshot, { ...binding, outline: ['A', 'M', 'H'] }, premises)).toBeNull();
    expect(
      sectionAreaTriangleCuts.check(
        snapshot,
        {
          ...binding,
          outline: ['A', 'M', 'Q', 'N', 'H'],
          cuts: [
            { corner: 1, incoming: 'M', outgoing: 'Q' },
            { corner: 2, incoming: 'N', outgoing: 'H' },
          ],
        },
        [
          premises[0],
          premises[1],
          division('Q', 'B', 'C', '2/3'),
          premises[2],
          premises[4],
          area(['B', 'M', 'Q'], '16'),
          area(['C', 'N', 'H'], '16'),
        ],
      ),
    ).toBeNull();
  });
});
