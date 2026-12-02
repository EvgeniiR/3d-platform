import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot, planeId } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, LineRef, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { radAdd, radDiv, radSign, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { angleDihedralHalfPlane, angleLinearDihedral, anglePlanes } from './linearAngle';

function fixture(x = '-1', y = '2', z = '3') {
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({
        E: ['0', '0', '-4'],
        F: ['0', '0', '5'],
        P: ['0', '0', '0'],
        Q: ['0', '0', z],
        A: ['1', '0', '0'],
        B: [x, y, z],
        T: [x, y, '0'],
        U: ['1', '0', z],
        X: ['1', '0', '0'],
        Wrong: ['-1', '0', '0'],
      }).map(([id, p]) => [
        id,
        { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3(n(p[0]), n(p[1]), n(p[2])) } },
      ]),
    ),
    planes: { first: { triple: ['E', 'F', 'A'] }, second: { triple: ['E', 'F', 'B'] } },
    sources: {},
    reservedNames: [],
  });
  const value = { cosSquared: radDiv(radSquare(n(x)), radAdd(radSquare(n(x)), radSquare(n(y))))!, cosSign: radSign(n(x)) };
  return { snapshot, value };
}
function premises(edge: LineRef, value: ReturnType<typeof fixture>['value'], sameFoot = false): Claim[] {
  return [
    { kind: 'on-line', point: 'P', line: edge },
    { kind: 'orthogonal-directions', first: ['P', 'A'], second: edge },
    { kind: 'on-line', point: sameFoot ? 'P' : 'Q', line: edge },
    { kind: 'orthogonal-directions', first: [sameFoot ? 'P' : 'Q', 'B'], second: edge },
    ...(sameFoot ? [] : [{ kind: 'equal-directed-segments' as const, first: ['P', 'T'] as LineRef, second: ['Q', 'B'] as LineRef }]),
    { kind: 'angle', target: { kind: 'rays', at: 'P', first: 'A', second: sameFoot ? 'B' : 'T' }, value },
  ];
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, facts: readonly Claim[]) {
  const found = rule.check(snapshot, binding, facts);
  expect(found).not.toBeNull();
  for (const claim of found!.outputs) expect(holds(snapshot, claim)).toBe(true);
  for (let i = 0; i < facts.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        facts.filter((_, j) => i !== j),
      ),
      `missing ${i}`,
    ).toBeNull();
  return found!.outputs;
}

describe('signed linear dihedral rules', () => {
  it('preserves the specified half-planes under edge reversal, translation and signed slopes', () => {
    for (const x of ['-7', '-1/13', '0', '1/17', '3'])
      for (const y of ['-2', '1/19', 'sqrt(3)'])
        for (const z of ['-5', '0', '2/7']) {
          const { snapshot, value } = fixture(x, y, z);
          for (const edge of [
            ['E', 'F'],
            ['F', 'E'],
          ] as const) {
            const binding: RuleBinding = {
              kind: 'angle.linear-dihedral',
              edge,
              first: 'A',
              second: 'B',
              firstFoot: 'P',
              secondFoot: 'Q',
              translated: 'T',
            };
            const facts = premises(edge, value);
            expect(checked(angleLinearDihedral, snapshot, binding, facts)).toEqual([
              { kind: 'angle', target: { kind: 'dihedral', edge, first: 'A', second: 'B' }, value },
            ]);
            const proposals = [
              ...angleLinearDihedral.propose({
                snapshot,
                facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
                spend: () => true,
              }),
            ];
            expect(
              proposals.some((p) => p.binding.kind === 'angle.linear-dihedral' && p.binding.first === 'A' && p.binding.second === 'B'),
            ).toBe(true);
          }
        }
  });
  it('preserves half-plane exchange and includes zero and straight dihedrals without zero rays', () => {
    for (const x of ['-3', '2'])
      for (const y of ['0', '2']) {
        const { snapshot, value } = fixture(x, y, '3');
        const edge: LineRef = ['F', 'E'];
        checked(
          angleLinearDihedral,
          snapshot,
          { kind: 'angle.linear-dihedral', edge, first: 'B', second: 'A', firstFoot: 'Q', secondFoot: 'P', translated: 'U' },
          [
            { kind: 'on-line', point: 'Q', line: edge },
            { kind: 'orthogonal-directions', first: ['Q', 'B'], second: edge },
            { kind: 'on-line', point: 'P', line: edge },
            { kind: 'orthogonal-directions', first: ['P', 'A'], second: edge },
            { kind: 'equal-directed-segments', first: ['Q', 'U'], second: ['P', 'A'] },
            { kind: 'angle', target: { kind: 'rays', at: 'Q', first: 'B', second: 'U' }, value },
          ],
        );
        expect(
          angleLinearDihedral.check(
            snapshot,
            { kind: 'angle.linear-dihedral', edge, first: 'P', second: 'B', firstFoot: 'P', secondFoot: 'Q', translated: 'T' },
            premises(edge, value),
          ),
        ).toBeNull();
      }
  });

  it('reuses the same semantic foot without fabricating a translation', () => {
    const { snapshot, value } = fixture('-1', '2', '0');
    checked(
      angleLinearDihedral,
      snapshot,
      { kind: 'angle.linear-dihedral', edge: ['E', 'F'], first: 'A', second: 'B', firstFoot: 'P', secondFoot: 'P', translated: 'B' },
      premises(['E', 'F'], value, true),
    );
  });
  it('rejects an opposite side, coincident-name substitution, reversed translation and a numeric angle alone', () => {
    const { snapshot, value } = fixture(),
      facts = premises(['E', 'F'], value);
    const binding: RuleBinding = {
      kind: 'angle.linear-dihedral',
      edge: ['E', 'F'],
      first: 'A',
      second: 'B',
      firstFoot: 'P',
      secondFoot: 'Q',
      translated: 'T',
    };
    for (const first of ['Wrong', 'X']) expect(angleLinearDihedral.check(snapshot, { ...binding, first }, facts)).toBeNull();
    const reversed = [...facts];
    reversed[4] = { kind: 'equal-directed-segments', first: ['P', 'T'], second: ['B', 'Q'] };
    expect(angleLinearDihedral.check(snapshot, binding, reversed)).toBeNull();
    expect(angleLinearDihedral.check(snapshot, binding, [facts.at(-1)!])).toBeNull();
    expect([
      ...angleLinearDihedral.propose({ snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => false }),
    ]).toEqual([]);
  });
  it('takes the non-obtuse plane angle only with both common-edge and side memberships', () => {
    for (const x of ['-2', '0', '3']) {
      const { snapshot, value } = fixture(x);
      const measured: Claim = { kind: 'angle', target: { kind: 'dihedral', edge: ['E', 'F'], first: 'A', second: 'B' }, value };
      const facts: Claim[] = [
        ...['first', 'second'].flatMap((plane) => ['E', 'F'].map((point) => ({ kind: 'in-plane' as const, point, plane }))),
        { kind: 'in-plane', point: 'A', plane: 'first' },
        { kind: 'in-plane', point: 'B', plane: 'second' },
        measured,
      ];
      const binding: RuleBinding = {
        kind: 'angle.planes',
        first: 'first',
        second: 'second',
        edge: ['E', 'F'],
        firstSide: 'A',
        secondSide: 'B',
      };
      const outputs = checked(anglePlanes, snapshot, binding, facts);
      expect(outputs).toEqual([
        { kind: 'angle', target: { kind: 'planes', first: 'first', second: 'second' }, value: { ...value, cosSign: x === '0' ? 0 : 1 } },
      ]);
      expect(anglePlanes.check(snapshot, { ...binding, firstSide: 'X' }, facts)).toBeNull();
    }
  });
});

describe('a dihedral angle through another point of its half-plane', () => {
  const firstPlane = planeId(['A', 'B', 'D']),
    secondPlane = planeId(['A', 'B', 'C1']);
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '3' }),
    [],
    {
      [firstPlane]: { triple: ['A', 'B', 'D'] },
      [secondPlane]: { triple: ['A', 'B', 'C1'] },
    },
    {},
  )!;
  // The base ABCD and the plane ABC₁D₁ meet along AB at 45 degrees.
  const value = { cosSquared: n('1/2'), cosSign: 1 as const };
  const measured = (first: string, second: string): Claim => ({
    kind: 'angle',
    target: { kind: 'dihedral', edge: ['A', 'B'], first, second },
    value,
  });
  const binding = {
    kind: 'angle.dihedral-half-plane' as const,
    edge: ['A', 'B'] as LineRef,
    first: 'C',
    second: 'C1',
    firstSame: 'D',
    secondSame: 'C1',
  };
  it('transfers the value between points of one half-plane of the edge', () => {
    const found = angleDihedralHalfPlane.check(snapshot, binding, [
      measured('D', 'C1'),
      { kind: 'in-plane', point: 'C', plane: firstPlane },
    ]);
    expect(found?.outputs).toEqual([measured('C', 'C1')]);
    const second = angleDihedralHalfPlane.check(snapshot, { ...binding, first: 'D', second: 'D1', firstSame: 'D', secondSame: 'C1' }, [
      measured('D', 'C1'),
      { kind: 'in-plane', point: 'D1', plane: secondPlane },
    ]);
    expect(second?.outputs).toEqual([measured('D', 'D1')]);
  });
  it('needs the measured angle of the replacing points and a replacement in the same half-plane', () => {
    expect(angleDihedralHalfPlane.check(snapshot, binding, [])).toBeNull();
    expect(angleDihedralHalfPlane.check(snapshot, binding, [measured('C', 'D1')])).toBeNull();
    // C₁ is not in the half-plane of C, and a point of the edge is in none.
    expect(angleDihedralHalfPlane.check(snapshot, { ...binding, firstSame: 'C1' }, [measured('C1', 'C1')])).toBeNull();
    expect(angleDihedralHalfPlane.check(snapshot, { ...binding, firstSame: 'A' }, [measured('A', 'C1')])).toBeNull();
  });
});

it('requires proved carrier membership for admitted midpoint half-plane replacements', () => {
  const scene = templateScene('cube', { a: '1' });
  scene.points.push(
    { id: 'N', name: 'N', role: 'aux', def: { kind: 'midpoint', a: 'B', b: 'C' } },
    { id: 'M', name: 'M', role: 'aux', def: { kind: 'midpoint', a: 'B1', b: 'C1' } },
  );
  const carrier = planeId(['A', 'A1', 'N']);
  const snapshot = createFigureSnapshot(
    scene,
    ['M', 'N'],
    {
      [carrier]: { triple: ['A', 'A1', 'N'] },
    },
    {},
  )!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const binding = {
    kind: 'angle.dihedral-half-plane' as const,
    edge: ['A', 'A1'] as LineRef,
    first: 'M',
    second: 'D',
    firstSame: 'N',
    secondSame: 'D',
  };
  const measured: Claim = {
    kind: 'angle',
    target: { kind: 'dihedral', edge: binding.edge, first: 'N', second: 'D' },
    value: { cosSquared: n('1/5'), cosSign: 1 },
  };
  const membership: Claim = { kind: 'in-plane', point: 'M', plane: carrier };
  expect(angleDihedralHalfPlane.revision).toBe(2);
  expect(angleDihedralHalfPlane.check(snapshot, binding, [measured])).toBeNull();
  expect(angleDihedralHalfPlane.check(snapshot, binding, [measured, membership])?.outputs[0]).toMatchObject({
    target: { kind: 'dihedral', first: 'M', second: 'D' },
    value: measured.value,
  });
  expect(angleDihedralHalfPlane.check(snapshot, binding, [membership, measured])).toBeNull();
  expect(angleDihedralHalfPlane.check(snapshot, binding, [measured, { ...membership, point: 'N' }])).toBeNull();
  expect(angleDihedralHalfPlane.check(snapshot, binding, [measured, { ...membership, plane: 'unproved-carrier' }])).toBeNull();
  expect(angleDihedralHalfPlane.check({ ...snapshot, planes: {} }, binding, [measured, membership])).toBeNull();
});

it('rejects the opposite half-plane even when its exact carrier membership is supplied', () => {
  const carrier = planeId(['A', 'C', 'B']);
  const snapshot = createFigureSnapshot(
    templateScene('cube', { a: '3' }),
    [],
    {
      [carrier]: { triple: ['A', 'C', 'B'] },
    },
    {},
  )!;
  const binding = {
    kind: 'angle.dihedral-half-plane' as const,
    edge: ['A', 'C'] as LineRef,
    first: 'D',
    second: 'A1',
    firstSame: 'B',
    secondSame: 'A1',
  };
  const measured: Claim = {
    kind: 'angle',
    target: { kind: 'dihedral', edge: binding.edge, first: 'B', second: 'A1' },
    value: { cosSquared: n('1/2'), cosSign: 1 },
  };
  expect(angleDihedralHalfPlane.check(snapshot, binding, [measured, { kind: 'in-plane', point: 'D', plane: carrier }])).toBeNull();
});
