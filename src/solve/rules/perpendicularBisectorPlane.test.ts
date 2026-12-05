import { expect, it } from 'vitest';
import { addPoint } from '../../model/sceneObjects';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { holds } from '../claim/truth';
import { planeId } from '../claim/identity';
import type { Claim, RuleBinding, Triple } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { perpendicularBisectorPlane } from './perpendicularBisectorPlane';

it.each(['2', '4', 'sqrt(2)'])('requires the complete perpendicular-bisector proof at octahedron edge %s', (edge) => {
  const scene = addPoint(templateScene('octahedron', { a: edge }), {
    name: 'M',
    role: 'aux',
    def: { kind: 'midpoint', a: 'B', b: 'D' },
  }).scene;
  const witnesses: Triple = ['S', 'A', 'C'];
  const plane = planeId(witnesses);
  const snapshot = createFigureSnapshot(scene, ['S', 'A', 'C', 'B', 'D', 'M'], { [plane]: { triple: witnesses } }, {})!;
  expect(snapshot.planes[plane]).toBeDefined();
  const binding: RuleBinding = { kind: 'perpendicular.bisector-plane', ends: ['B', 'D'], midpoint: 'M', plane, witnesses };
  const premises: Claim[] = [
    { kind: 'division', point: 'M', a: 'B', b: 'D', t: parseExact('1/2') },
    ...witnesses.map((point): Claim => ({ kind: 'in-plane', point, plane })),
    ...witnesses.flatMap((point) =>
      ['B', 'D'].map((end): Claim => ({
        kind: 'length-sq',
        segment: [point, end],
        value: radSquare(parseExact(edge)),
      })),
    ),
  ];
  expect(premises.every((claim) => holds(snapshot, claim))).toBe(true);
  const conclusion: Claim = { kind: 'line-perp-plane', line: ['B', 'M'], plane };
  expect(perpendicularBisectorPlane.check(snapshot, binding, premises)?.outputs).toEqual([conclusion]);
  expect(holds(snapshot, conclusion)).toBe(true);
  for (const index of premises.keys())
    expect(
      perpendicularBisectorPlane.check(
        snapshot,
        binding,
        premises.filter((_, offset) => offset !== index),
      ),
    ).toBeNull();
  expect(perpendicularBisectorPlane.check(snapshot, { ...binding, witnesses: ['S', 'S', 'C'] }, premises)).toBeNull();
});
