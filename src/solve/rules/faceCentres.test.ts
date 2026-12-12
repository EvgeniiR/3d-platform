import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int, vAdd, vScale, vSub } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, PointRecord, Square, Triple } from '../claim/types';
import {
  centreMediansCross,
  centreMediansNonparallel,
  faceCentreRules,
  parallelogramCentreDiagonals,
  triangleCentroidMedian,
} from './faceCentres';

/** General tilted affine figures test the theorem, without claiming public native source authority. */
function fixture(scale = '1') {
  const a = vScale(v3int(1, 2, 3), q(scale)),
    b = vScale(v3int(7, 2, 5), q(scale)),
    c = vScale(v3int(2, 8, 4), q(scale));
  const positions = { A: a, B: b, C: c, D: vSub(vAdd(b, c), a), G: vScale(vAdd(vAdd(a, b), c), q('1/3')), O: vScale(vAdd(b, c), q('1/2')) };
  const points: Record<string, PointRecord> = Object.fromEntries(
    Object.entries(positions).map(([id, position]) => [id, { origin: 'given', name: id, definition: { kind: 'fixed', position } }]),
  );
  for (const [id, a, b] of [
    ['MA', 'B', 'C'],
    ['MB', 'C', 'A'],
    ['MC', 'A', 'B'],
    ['Alias', 'B', 'C'],
  ])
    points[id] = { origin: 'given', name: id, definition: { kind: 'midpoint', a, b } };
  return freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
}
const triangles: Triple[] = [
  ['A', 'B', 'C'],
  ['A', 'C', 'B'],
  ['B', 'A', 'C'],
  ['B', 'C', 'A'],
  ['C', 'A', 'B'],
  ['C', 'B', 'A'],
];
const cycle: Square = ['A', 'B', 'D', 'C'];
const triangleClaim: Claim = { kind: 'triangle-centroid', point: 'G', triangle: ['A', 'B', 'C'] };
const centreClaim: Claim = { kind: 'parallelogram-centre', point: 'O', cycle };

describe('face centre theorem leaves', () => {
  it('derives two thirds from each median vertex at rational and radical scales', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)', '2+sqrt(3)'])
      for (const triangle of triangles) {
        const snapshot = fixture(scale),
          midpoint = `M${triangle[0]}`;
        const binding = { kind: 'centre.triangle-median' as const, centre: 'G', triangle, midpoint };
        for (const reverse of [false, true]) {
          const division: Claim = {
            kind: 'division',
            point: midpoint,
            a: triangle[reverse ? 2 : 1],
            b: triangle[reverse ? 1 : 2],
            t: q('1/2'),
          };
          const output = triangleCentroidMedian.check(snapshot, binding, [triangleClaim, division]);
          expect(output).toEqual({ outputs: [{ kind: 'division', point: 'G', a: triangle[0], b: midpoint, t: q('2/3') }], introduces: [] });
          expect(factKey(output!.outputs[0])).toBe(factKey({ kind: 'division', point: 'G', a: midpoint, b: triangle[0], t: q('1/3') }));
          expect(holds(snapshot, { kind: 'division', point: 'G', a: midpoint, b: triangle[0], t: q('2/3') })).toBe(false);
          expect(triangleCentroidMedian.check(snapshot, binding, [triangleClaim])).toBeNull();
          expect(triangleCentroidMedian.check(snapshot, binding, [division])).toBeNull();
        }
      }
  });

  it('requires the actual midpoint evidence even for a same-position point or a known definition', () => {
    const snapshot = fixture(),
      triangle = triangles[0];
    const binding = { kind: 'centre.triangle-median' as const, centre: 'G', triangle, midpoint: 'MA' };
    const division: Claim = { kind: 'division', point: 'MA', a: 'B', b: 'C', t: q('1/2') };
    expect(resolvePoint(snapshot, 'MA')).toEqual(resolvePoint(snapshot, 'Alias'));
    expect(triangleCentroidMedian.check(snapshot, { ...binding, midpoint: 'Alias' }, [triangleClaim, division])).toBeNull();
    expect(triangleCentroidMedian.check(snapshot, binding, [triangleClaim, { ...division, t: q('1/3') }])).toBeNull();
    expect(triangleCentroidMedian.check(snapshot, { ...binding, triangle: ['B', 'A', 'C'] }, [triangleClaim, division])).toBeNull();
    expect(triangleCentroidMedian.check(snapshot, { ...binding, centre: 'O' }, [triangleClaim, division])).toBeNull();
    expect(triangleCentroidMedian.check(snapshot, binding, [])).toBeNull();
  });

  it('returns both diagonal halves for every boundary orientation without strengthening the centre claim', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)', '2+sqrt(3)'])
      for (const reverse of [false, true])
        for (let offset = 0; offset < 4; offset++) {
          const snapshot = fixture(scale),
            ordered = reverse ? [...cycle].reverse() : [...cycle];
          const rotated = [...ordered.slice(offset), ...ordered.slice(0, offset)] as unknown as Square;
          const binding = { kind: 'centre.parallelogram-diagonals' as const, centre: 'O', cycle: rotated };
          const output = parallelogramCentreDiagonals.check(snapshot, binding, [centreClaim]);
          expect(output?.introduces).toEqual([]);
          expect(output?.outputs).toEqual([
            { kind: 'division', point: 'O', a: rotated[0], b: rotated[2], t: q('1/2') },
            { kind: 'division', point: 'O', a: rotated[1], b: rotated[3], t: q('1/2') },
          ]);
          expect(parallelogramCentreDiagonals.check(snapshot, binding, [])).toBeNull();
        }
  });

  it('rejects crossed boundaries, false centres, repeated vertices and degenerate geometry', () => {
    const snapshot = fixture();
    const binding = { kind: 'centre.parallelogram-diagonals' as const, centre: 'O', cycle };
    const crossed: Square = ['A', 'B', 'C', 'D'];
    expect(parallelogramCentreDiagonals.check(snapshot, { ...binding, cycle: crossed }, [centreClaim])).toBeNull();
    expect(parallelogramCentreDiagonals.check(snapshot, { ...binding, cycle: crossed }, [{ ...centreClaim, cycle: crossed }])).toBeNull();
    expect(parallelogramCentreDiagonals.check(snapshot, { ...binding, centre: 'G' }, [{ ...centreClaim, point: 'G' }])).toBeNull();
    const repeated: Square = ['A', 'B', 'D', 'B'];
    expect(parallelogramCentreDiagonals.check(snapshot, { ...binding, cycle: repeated }, [{ ...centreClaim, cycle: repeated }])).toBeNull();
    const collapsed = freezeSnapshot({
      ...snapshot,
      points: Object.fromEntries(
        Object.entries(snapshot.points).map(([id, p]) => [id, { ...p, definition: { kind: 'fixed' as const, position: v3int(0, 0, 0) } }]),
      ),
    });
    expect(parallelogramCentreDiagonals.check(collapsed, binding, [centreClaim])).toBeNull();
    expect(
      triangleCentroidMedian.check(collapsed, { kind: 'centre.triangle-median', centre: 'G', triangle: triangles[0], midpoint: 'MA' }, [
        triangleClaim,
        { kind: 'division', point: 'MA', a: 'B', b: 'C', t: q('1/2') },
      ]),
    ).toBeNull();
  });

  it('charges fact inspection and finite median roles, without coordinate-driven candidates', () => {
    const snapshot = fixture();
    const claims: Claim[] = [
      triangleClaim,
      centreClaim,
      ...triangles.filter((_, i) => i % 2 === 0).map(([a, b, c]): Claim => ({ kind: 'division', point: `M${a}`, a: b, b: c, t: q('1/2') })),
    ];
    const facts = claims.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of faceCentreRules) {
      let spent = 0;
      const proposals = [...rule.propose({ snapshot, facts, spend: () => ++spent <= 50 })];
      expect(spent).toBeLessThan(50);
      expect(proposals).toHaveLength(rule === triangleCentroidMedian ? 6 : 1);
      for (const proposal of proposals) {
        const premises = proposal.premises.map((key) => facts.find((fact) => fact.key === key)!.claim);
        expect(rule.check(snapshot, proposal.binding, premises)).not.toBeNull();
      }
      expect([...rule.propose({ snapshot, facts, spend: () => false })]).toEqual([]);
      expect([...rule.propose({ snapshot, facts: [], spend: () => true })]).toEqual([]);
      expect(rule).toMatchObject({ cost: 1, family: 'planimetry', chapter: 'planimetry', print: 'step' });
    }
    expect([...triangleCentroidMedian.propose({ snapshot, facts: facts.slice(0, 2), spend: () => true })]).toEqual([]);
  });
});

describe('the crossing of two medians', () => {
  const half = q('1/2'),
    third = q('2/3');
  const facts = (triangle: Triple): Claim[] => {
    const [a, b, c] = triangle;
    return [
      { kind: 'noncollinear', triangle },
      { kind: 'division', point: `M${a}`, a: b, b: c, t: half },
      { kind: 'division', point: `M${b}`, a, b: c, t: half },
      { kind: 'on-line', point: 'G', line: [a, `M${a}`] },
      { kind: 'on-line', point: 'G', line: [b, `M${b}`] },
    ];
  };
  const bind = (triangle: Triple) => ({
    kind: 'centre.medians-cross' as const,
    point: 'G',
    triangle,
    first: `M${triangle[0]}`,
    second: `M${triangle[1]}`,
  });

  it('proves the two medians can be intersected from their separate midpoints', () => {
    const snapshot = fixture('sqrt(2)');
    for (const triangle of triangles) {
      const [a, b] = triangle;
      const binding = { kind: 'centre.medians-nonparallel' as const, triangle, first: `M${a}`, second: `M${b}` };
      const premises = facts(triangle).slice(0, 3);
      const output = centreMediansNonparallel.check(snapshot, binding, premises);
      const claim = { kind: 'not-parallel-directions' as const, first: [a, binding.first] as const, second: [b, binding.second] as const };
      expect(output?.outputs).toEqual([claim]);
      expect(holds(snapshot, claim)).toBe(true);
      expect(centreMediansNonparallel.check(snapshot, binding, premises.slice(0, 2))).toBeNull();
      expect(centreMediansNonparallel.check(snapshot, { ...binding, second: binding.first }, premises)).toBeNull();
    }
  });

  it('divides both medians two to one from their vertices, for every vertex order and scale', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)', '2+sqrt(3)'])
      for (const triangle of triangles) {
        const snapshot = fixture(scale);
        const output = centreMediansCross.check(snapshot, bind(triangle), facts(triangle));
        expect(output?.introduces).toEqual([]);
        expect(output?.outputs).toEqual([
          { kind: 'division', point: 'G', a: triangle[0], b: `M${triangle[0]}`, t: third },
          { kind: 'division', point: 'G', a: triangle[1], b: `M${triangle[1]}`, t: third },
        ]);
        for (const claim of output!.outputs) expect(holds(snapshot, claim)).toBe(true);
      }
  });

  it('needs the triangle, both midpoints and both memberships, and no other point or line', () => {
    const snapshot = fixture(),
      triangle = triangles[0],
      given = facts(triangle);
    given.forEach((_, at) =>
      expect(
        centreMediansCross.check(
          snapshot,
          bind(triangle),
          given.filter((_claim, index) => index !== at),
        ),
        `missing ${at}`,
      ).toBeNull(),
    );
    // A third of the side is no midpoint; a point on the side's other cevian is no point of the median.
    expect(
      centreMediansCross.check(snapshot, bind(triangle), [...given.slice(0, 1), { ...given[1], t: q('1/3') } as Claim, ...given.slice(2)]),
    ).toBeNull();
    expect(
      centreMediansCross.check(snapshot, bind(triangle), [
        ...given.slice(0, 3),
        { kind: 'on-line', point: 'G', line: ['A', 'B'] },
        given[4],
      ]),
    ).toBeNull();
    expect(centreMediansCross.check(snapshot, { ...bind(triangle), second: 'MA' }, given)).toBeNull();
    expect(centreMediansCross.check(snapshot, { ...bind(triangle), point: 'O' }, given)).toBeNull();
  });

  it('is requested only', () => {
    const snapshot = fixture(),
      entries = facts(triangles[0]).map((claim) => ({ claim, key: factKey(claim) }));
    expect([...centreMediansCross.propose({ snapshot, facts: entries, spend: () => true })]).toEqual([]);
    expect([
      ...centreMediansCross.propose({ snapshot, facts: entries, requestedBindings: [bind(triangles[0])], spend: () => true }),
    ]).toHaveLength(1);
    let used = 0;
    expect([
      ...centreMediansCross.propose({ snapshot, facts: entries, requestedBindings: [bind(triangles[0])], spend: () => ++used <= 0 }),
    ]).toEqual([]);
    expect(used).toBe(1);
  });
});
