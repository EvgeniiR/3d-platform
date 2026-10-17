import { describe, expect, it } from 'vitest';
import { radFromRat, radMul, radFromInt } from '../../math/rad';
import { rat } from '../../math/rational';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointDefinition, ProofSnapshot, RuleSpec } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { line } from './pilotIncidence';
import { perpendicularParallelNormal } from './parallelTransport';
import { similarityParallelDivision } from './similarityDivision';

const centre = { kind: 'midpoint' as const, a: 'A', b: 'C' };
const O = auxiliaryId(centre);
const share = (n: number, d: number) => radFromRat(rat(n, d));
/** A square pyramid with M on AS and H on AO at one directed share from A: MH is the parallel to the height SO through M. */
function figure(t: ReturnType<typeof share>) {
  const apexSide: PointDefinition = { kind: 'division', a: 'A', b: 'S', t };
  const centreSide: PointDefinition = { kind: 'division', a: 'A', b: O, t };
  const M = auxiliaryId(apexSide),
    H = auxiliaryId(centreSide);
  const snapshot = createFigureSnapshot(
    templateScene('pyramid', { n: '4', a: '6', h: '4' }),
    [],
    { base: { triple: ['A', 'B', 'C'] } },
    {
      [O]: { origin: 'auxiliary', definition: centre },
      [M]: { origin: 'auxiliary', definition: apexSide },
      [H]: { origin: 'auxiliary', definition: centreSide },
    },
  )!;
  const premises: Claim[] = [
    { kind: 'division', point: M, a: 'A', b: 'S', t },
    { kind: 'division', point: H, a: 'A', b: O, t },
    { kind: 'length-sq', segment: line(O, 'S'), value: radFromInt(16) },
  ];
  const binding = { kind: 'similarity.parallel-division', vertex: 'A', first: 'S', second: O, point: M, image: H } as const;
  return { snapshot, premises, binding, M, H };
}
function checked(snapshot: ProofSnapshot, rule: RuleSpec, binding: Parameters<RuleSpec['check']>[1], premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, rule.id).not.toBeNull();
  for (const claim of result!.outputs) expect(holds(snapshot, claim), factKey(claim)).toBe(true);
  premises.forEach((_claim, index) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_other, at) => at !== index),
      ),
      `${rule.id} without premise ${index}`,
    ).toBeNull(),
  );
  return result!;
}

describe('similar triangles cut by a parallel through a division point', () => {
  it.each([
    ['the common angle', share(2, 3)],
    ['the vertical angles', share(-1, 2)],
  ])('give the parallel and the proportional length by %s', (_name, t) => {
    const { snapshot, premises, binding, M, H } = figure(t);
    const result = checked(snapshot, similarityParallelDivision, binding, premises);
    expect(result.outputs).toEqual([
      { kind: 'parallel-directions', first: line(M, H), second: line(O, 'S') },
      { kind: 'length-sq', segment: line(M, H), value: radMul(radMul(t, t), radFromInt(16)) },
    ]);
  });

  it('reads either orientation of a division claim from the vertex', () => {
    const { snapshot, premises, binding } = figure(share(1, 3));
    const flipped = premises.map((claim) =>
      claim.kind === 'division' ? { ...claim, a: claim.b, b: claim.a, t: radFromRat(rat(2, 3)) } : claim,
    );
    expect(similarityParallelDivision.check(snapshot, binding, flipped)).not.toBeNull();
  });

  it('rejects collinear vertices, unequal shares, a null share and a repeated point', () => {
    const { snapshot, premises, binding, M } = figure(share(2, 3));
    expect(similarityParallelDivision.check(snapshot, { ...binding, second: 'C' }, premises)).toBeNull();
    expect(
      similarityParallelDivision.check(snapshot, binding, [premises[0], { ...premises[1], t: share(1, 3) } as Claim, premises[2]]),
    ).toBeNull();
    expect(similarityParallelDivision.check(snapshot, { ...binding, image: M }, premises)).toBeNull();
    const none = figure(radFromInt(0));
    expect(similarityParallelDivision.check(none.snapshot, none.binding, none.premises)).toBeNull();
  });

  it('proposes the binding of two divisions of one share from a common vertex, in both orders of the sides', () => {
    const { snapshot, premises, binding, M, H } = figure(share(2, 3));
    const facts = premises.map((claim) => ({ key: factKey(claim), claim }));
    const found = [...similarityParallelDivision.propose({ snapshot, facts, spend: () => true })].map((proposal) => proposal.binding);
    expect(found).toContainEqual(binding);
    expect(found).toContainEqual({ ...binding, first: O, second: 'S', point: H, image: M });
  });
});

describe('a parallel to the perpendicular of a plane', () => {
  const { snapshot, M, H } = figure(share(2, 3));
  const plane = Object.keys(snapshot.planes)[0];
  const binding = { kind: 'perpendicular.parallel-normal', line: line(M, H), normal: line(O, 'S'), plane } as const;
  const premises: Claim[] = [
    { kind: 'parallel-directions', first: line(M, H), second: line(O, 'S') },
    { kind: 'line-perp-plane', line: line(O, 'S'), plane },
  ];

  it('is perpendicular to it as well', () => {
    const result = checked(snapshot, perpendicularParallelNormal, binding, premises);
    expect(result.outputs).toEqual([{ kind: 'line-perp-plane', line: line(M, H), plane }]);
  });

  it('needs the plane of the given perpendicular and the parallel of this very pair', () => {
    expect(perpendicularParallelNormal.check(snapshot, { ...binding, normal: line('A', 'B') }, premises)).toBeNull();
    expect(perpendicularParallelNormal.check(snapshot, binding, [premises[0], { ...premises[1], plane: 'other' } as Claim])).toBeNull();
  });

  it('proposes the binding from a parallel and a perpendicular to one plane', () => {
    const facts = premises.map((claim) => ({ key: factKey(claim), claim }));
    const found = [...perpendicularParallelNormal.propose({ snapshot, facts, spend: () => true })].map((proposal) => proposal.binding);
    expect(found).toContainEqual(binding);
  });
});
