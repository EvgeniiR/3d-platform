import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { incidenceParallelCarrier } from './incidenceParallelCarrier';

const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
});
// The plane z = 0 through A, D, C; B lies on the parallel to AD through C, E does not.
const snapshot = freezeSnapshot({
  points: { A: fixed('0', '0'), D: fixed('0', '4'), C: fixed('3', '4'), B: fixed('3', '0'), E: fixed('5', '1') },
  planes: { base: { triple: ['A', 'D', 'C'] } },
  sources: {},
  reservedNames: [],
});
const inPlane = (point: string): Claim => ({ kind: 'in-plane', point, plane: 'base' });
const parallel: Claim = { kind: 'parallel-directions', first: ['B', 'C'], second: ['A', 'D'] };
const binding: RuleBinding = { kind: 'incidence.parallel-carrier', point: 'B', through: 'C', along: ['A', 'D'], plane: 'base' };
const facts: Claim[] = [parallel, inPlane('C'), inPlane('A'), inPlane('D')];
const view = (claims: readonly Claim[], demandedOutputs?: readonly Claim[]) => ({
  snapshot,
  facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
  spend: () => true,
  ...(demandedOutputs ? { demandedOutputs } : {}),
});

describe('a line parallel to a line of a plane through a point of the plane', () => {
  it('puts its point in the plane from the parallelism and the memberships of the point and of the line', () => {
    const answer = incidenceParallelCarrier.check(snapshot, binding, facts);
    expect(answer).toEqual({ outputs: [inPlane('B')], introduces: [] });
    expect(holds(snapshot, answer!.outputs[0])).toBe(true);
    // The directed equality of the two segments states the same parallelism.
    const directed: Claim = { kind: 'equal-directed-segments', first: ['C', 'B'], second: ['D', 'A'] };
    expect(incidenceParallelCarrier.check(snapshot, binding, [directed, ...facts.slice(1)])).not.toBeNull();
  });
  it('does not apply once any premise is missing or the data differ', () => {
    for (let i = 0; i < facts.length; i++)
      expect(
        incidenceParallelCarrier.check(
          snapshot,
          binding,
          facts.filter((_, at) => at !== i),
        ),
      ).toBeNull();
    expect(incidenceParallelCarrier.check(snapshot, { ...binding, point: 'E' }, facts)).toBeNull();
    expect(incidenceParallelCarrier.check(snapshot, { ...binding, through: 'B' }, facts)).toBeNull();
    expect(incidenceParallelCarrier.check(snapshot, { ...binding, along: ['A', 'A'] }, facts)).toBeNull();
    expect(incidenceParallelCarrier.check(snapshot, { ...binding, along: ['B', 'C'] }, facts)).toBeNull();
  });
  it('proposes the binding for a demanded membership only, whenever each premise kind arrives', () => {
    const goal = inPlane('B');
    const found = (claims: readonly Claim[], demanded?: readonly Claim[]) => [...incidenceParallelCarrier.propose(view(claims, demanded))];
    expect(found(facts, [goal]).map((proposal) => proposal.binding)).toEqual([binding]);
    expect(found(facts, [inPlane('E')])).toEqual([]);
    expect(found(facts, [])).toEqual([]);
    // Every ordering of the premise facts gives the same proposal.
    for (const order of [[...facts].reverse(), [facts[1], facts[0], facts[3], facts[2]]])
      expect(found(order, [goal]).map((proposal) => proposal.binding)).toEqual([binding]);
    for (let i = 0; i < facts.length; i++)
      expect(
        found(
          facts.filter((_, at) => at !== i),
          [goal],
        ),
      ).toEqual([]);
  });
});
