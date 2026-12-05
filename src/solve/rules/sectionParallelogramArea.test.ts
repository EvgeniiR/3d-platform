import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radEq, radMul, radSquare } from '../../math/rad';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding, RuleSpec } from '../claim/types';
import { sectionAreaParallelogram, sectionRhombusDiagonals } from './sectionParallelogramArea';
import { sectionAreaPerpendicularDiagonals } from './sectionAreas';

const point = (x: string, y: string): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: q(x), y: q(y), z: q('0') } },
});
const cycle = ['A', 'B', 'C', 'D'] as const;
function checked(rule: RuleSpec, binding: RuleBinding, width: string, shear: string, height: string, rhombus = false) {
  const snapshot = freezeSnapshot({
    points: { A: point('0', '0'), B: point(width, '0'), C: point(`(${width})+(${shear})`, height), D: point(shear, height) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const premises: Claim[] = [
    { kind: 'convex-polygon', cycle },
    { kind: 'shape', cycle, property: rhombus ? 'rhombus' : 'parallelogram' },
    ...(!rhombus
      ? [
          { kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: q(`(${width})^2`) },
          { kind: 'length-sq' as const, segment: ['B', 'C'] as const, value: q(`(${shear})^2+(${height})^2`) },
          { kind: 'length-sq' as const, segment: ['A', 'C'] as const, value: q(`((${width})+(${shear}))^2+(${height})^2`) },
        ]
      : []),
  ];
  const result = rule.check(snapshot, binding, premises);
  expect(result).not.toBeNull();
  result!.outputs.forEach((output) => expect(holds(snapshot, output)).toBe(true));
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
    ).toBeNull();
  expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  return result!.outputs[0];
}
describe('checked parallelogram metric area', () => {
  it('uses signed cosine elimination across oblique directions and exact scales', () => {
    for (const width of ['1/3', '5', 'sqrt(2)'])
      for (const height of ['2/5', '4', 'sqrt(3)'])
        for (const shear of ['-7', '-1/2', '0', '2/3', '6']) {
          const answer = checked(sectionAreaParallelogram, { kind: 'section.area-parallelogram', cycle }, width, shear, height);
          expect(answer.kind).toBe('polygon-area-sq');
          if (answer.kind === 'polygon-area-sq') expect(radEq(answer.value, radMul(radSquare(q(width)), radSquare(q(height))))).toBe(true);
        }
  });
  it('opens a checked rhombus argument for the half-product of its diagonals', () => {
    const snapshot = freezeSnapshot({
      points: { A: point('0', '0'), B: point('5', '0'), C: point('8', '4'), D: point('3', '4') },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const convex = { kind: 'convex-polygon', cycle } as const;
    const view = {
      snapshot,
      points: [...cycle],
      factsOfKind: (kind: Claim['kind']) => (kind === 'convex-polygon' ? [convex] : []),
      spend: () => true,
    };
    const [area] = [...sectionAreaPerpendicularDiagonals.backward!({ ...view, goal: { kind: 'polygon-area-sq', cycle } })];
    expect(area.binding.kind).toBe('section.area-perpendicular-diagonals');
    const perpendicular = area.premises.find((claim) => claim.kind === 'orthogonal-directions')!;
    const [diagonals] = [...sectionRhombusDiagonals.backward!({ ...view, goal: perpendicular })];
    expect(diagonals.premises).toEqual([convex, { kind: 'shape', cycle, property: 'rhombus' }]);
    expect(sectionRhombusDiagonals.check(snapshot, diagonals.binding, [convex])).toBeNull();
    const proof = sectionRhombusDiagonals.check(snapshot, diagonals.binding, [convex, { kind: 'shape', cycle, property: 'rhombus' }]);
    const result = sectionAreaPerpendicularDiagonals.check(snapshot, area.binding, [
      convex,
      proof!.outputs[0],
      { kind: 'length-sq', segment: ['A', 'C'], value: q('80') },
      { kind: 'length-sq', segment: ['B', 'D'], value: q('20') },
    ]);
    expect(result?.outputs).toEqual([{ kind: 'polygon-area-sq', cycle, value: q('400') }]);
  });
  it('derives diagonal perpendicularity only from the retained rhombus premise', () => {
    for (const [width, shear, height] of [
      ['5', '3', '4'],
      ['1', '0', '1'],
      ['sqrt(2)', '1', '1'],
    ])
      checked(sectionRhombusDiagonals, { kind: 'section.rhombus-diagonals', cycle }, width, shear, height, true);
  });
});
