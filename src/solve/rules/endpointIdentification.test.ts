import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { divisionEnd, positionEndpointIdentification } from './endpointIdentification';

const fixed = (x: string, y: string, z = '0'): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x: n(x), y: n(y), z: n(z) } },
});
// K divides AB in the ratio 0, so it is at A; M divides AB in the ratio 1/2; the plane z = 0 holds A, D, C and K.
const snapshot = freezeSnapshot({
  points: {
    A: fixed('0', '0'),
    B: fixed('0', '0', '5'),
    C: fixed('3', '4'),
    D: fixed('0', '4'),
    K: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: n('0') } },
    M: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: n('1/2') } },
  },
  planes: { base: { triple: ['K', 'D', 'C'] } },
  sources: {},
  reservedNames: [],
});
const inPlane = (point: string): Claim => ({ kind: 'in-plane', point, plane: 'base' });
const share: Claim = { kind: 'division', point: 'K', a: 'A', b: 'B', t: n('0') };
const binding: RuleBinding = { kind: 'position.endpoint-identification', point: 'K', endpoint: 'A', plane: 'base' };
const facts: Claim[] = [share, inPlane('K')];
const view = (claims: readonly Claim[], demandedOutputs?: readonly Claim[]) => ({
  snapshot,
  facts: claims.map((claim) => ({ claim, key: factKey(claim) })),
  spend: () => true,
  ...(demandedOutputs ? { demandedOutputs } : {}),
});

describe('a point that divides a segment in the ratio 0 or 1 is an end of the segment', () => {
  it('names the end the ratio selects, whichever way the segment is written', () => {
    expect(divisionEnd({ kind: 'division', point: 'K', a: 'A', b: 'B', t: n('0') })).toBe('A');
    expect(divisionEnd({ kind: 'division', point: 'K', a: 'B', b: 'A', t: n('1') })).toBe('A');
    expect(divisionEnd({ kind: 'division', point: 'M', a: 'A', b: 'B', t: n('1/2') })).toBeNull();
  });
  it('puts the end in the plane of the point from the ratio and the membership of the point', () => {
    const answer = positionEndpointIdentification.check(snapshot, binding, facts);
    expect(answer).toEqual({ outputs: [inPlane('A')], introduces: [] });
    expect(holds(snapshot, answer!.outputs[0])).toBe(true);
    // The ratio 1 of the reversed segment states the same identification.
    const reversed: Claim = { kind: 'division', point: 'K', a: 'B', b: 'A', t: n('1') };
    expect(positionEndpointIdentification.check(snapshot, binding, [reversed, inPlane('K')])).not.toBeNull();
  });
  it('does not apply once a premise is missing or the data differ', () => {
    for (let i = 0; i < facts.length; i++)
      expect(
        positionEndpointIdentification.check(
          snapshot,
          binding,
          facts.filter((_, at) => at !== i),
        ),
      ).toBeNull();
    // An interior ratio identifies nothing.
    const interior: Claim = { kind: 'division', point: 'M', a: 'A', b: 'B', t: n('1/2') };
    for (const endpoint of ['A', 'B'])
      expect(positionEndpointIdentification.check(snapshot, { ...binding, point: 'M', endpoint }, [interior, inPlane('M')])).toBeNull();
    // The other end of the segment is not the point.
    expect(positionEndpointIdentification.check(snapshot, { ...binding, endpoint: 'B' }, facts)).toBeNull();
    expect(positionEndpointIdentification.check(snapshot, { ...binding, endpoint: 'K' }, facts)).toBeNull();
    // The ratio of another point is no premise for this one.
    expect(positionEndpointIdentification.check(snapshot, { ...binding, point: 'M' }, facts)).toBeNull();
  });
  it('proposes the requested binding only', () => {
    const found = (requested?: readonly RuleBinding[]) =>
      [...positionEndpointIdentification.propose({ ...view(facts), ...(requested ? { requestedBindings: requested } : {}) })].map(
        (proposal) => proposal.binding,
      );
    expect(found([binding])).toEqual([binding]);
    expect(found([{ ...binding, endpoint: 'B' }])).toEqual([]);
    expect(found()).toEqual([]);
  });
  it('opens the row of a demanded vertex membership to the point that divides a segment at that vertex', () => {
    const rows = (goal: Claim) => {
      const found: unknown[] = [],
        cursor = positionEndpointIdentification.theorem!.inverse!({
          goal,
          snapshot: () => snapshot,
          points: () => Object.keys(snapshot.points),
          spend: () => true,
        });
      for (let next = cursor.next(null); !next.done; next = cursor.next(null)) found.push(next.value);
      return found;
    };
    expect(rows(inPlane('A'))).toEqual([{ kind: 'row', obligation: { binding, premises: [share, inPlane('K')], conditions: [] } }]);
    // The interior point M, a vertex that no point divides at, and another kind of goal open nothing.
    expect(rows(inPlane('B'))).toEqual([]);
    expect(rows(inPlane('D'))).toEqual([]);
    expect(rows({ kind: 'on-line', point: 'A', line: ['A', 'B'] })).toEqual([]);
  });
});
