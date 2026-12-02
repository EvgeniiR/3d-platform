/** Signed equal-intercept checks retain both authored divisions and the constructed parallel's incidence. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radAdd, radEq, radSub } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { parallelChordIntercept } from './parallelChordIntercept';

const shares = [
  ['1/4', '3/4'],
  ['1/2', '1/2'],
  ['0', '1'],
  ['1', '1'],
  ['-1/2', '3/2'],
  ['3/4', '2'],
  ['2', '-1/2'],
];
it.each(shares)('checks the original equal-intercepts theorem at directed shares %s/%s and reversed carriers', (p, r) => {
  const snapshot = freezeSnapshot({
    points: {
      A: { origin: 'given', definition: { kind: 'fixed', position: v3int(0, 0, 0) } },
      B: { origin: 'given', definition: { kind: 'fixed', position: v3int(4, 0, 0) } },
      C: { origin: 'given', definition: { kind: 'fixed', position: v3int(5, 3, 0) } },
      D: { origin: 'given', definition: { kind: 'fixed', position: v3int(1, 3, 0) } },
      E: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t: q(p) } },
      X: { origin: 'given', definition: { kind: 'division', a: 'D', b: 'C', t: q(r) } },
      Y: { origin: 'auxiliary', definition: { kind: 'parallel-intersection', through: 'X', direction: ['E', 'C'], carrier: ['A', 'B'] } },
    },
    planes: { base: { triple: ['A', 'B', 'C'] } },
    sources: {},
    reservedNames: [],
  });
  const binding: RuleBinding = {
    kind: 'section.parallel-chord-intercept',
    cycle: ['A', 'B', 'C', 'D'],
    reference: 'E',
    through: 'X',
    point: 'Y',
  };
  for (const reversed of [false, true]) {
    const premises: Claim[] = [
      { kind: 'shape', cycle: ['A', 'B', 'C', 'D'], property: 'parallelogram' },
      { kind: 'division', point: 'E', a: reversed ? 'B' : 'A', b: reversed ? 'A' : 'B', t: reversed ? radSub(RAD_ONE, q(p)) : q(p) },
      { kind: 'division', point: 'X', a: reversed ? 'C' : 'D', b: reversed ? 'D' : 'C', t: reversed ? radSub(RAD_ONE, q(r)) : q(r) },
      { kind: 'on-line', point: 'Y', line: ['A', 'B'] },
      { kind: 'parallel-directions', first: ['X', 'Y'], second: ['E', 'C'] },
    ];
    expect(premises.every((claim) => holds(snapshot, claim))).toBe(true);
    const checked = parallelChordIntercept.check(snapshot, binding, premises);
    expect(checked?.outputs).toHaveLength(radEq(q(r), RAD_ONE) ? 1 : 2);
    expect(checked?.outputs.every((claim) => holds(snapshot, claim))).toBe(true);
    const output = checked!.outputs[0];
    expect(output.kind === 'division' && radEq(output.t, radSub(radAdd(q(p), q(r)), RAD_ONE))).toBe(true);
    expect(checked!.introduces).toEqual([]);
    for (let at = 0; at < premises.length; at++)
      expect(
        parallelChordIntercept.check(
          snapshot,
          binding,
          premises.filter((_claim, index) => index !== at),
        ),
      ).toBeNull();
    expect(parallelChordIntercept.check(snapshot, { ...binding, reference: 'X', through: 'E' }, premises)).toBeNull();
    expect(
      parallelChordIntercept.check(snapshot, binding, [
        ...premises.slice(0, 3),
        { kind: 'on-line', point: 'Y', line: ['D', 'C'] },
        premises[4],
      ]),
    ).toBeNull();
    expect(
      parallelChordIntercept.check(snapshot, binding, [
        ...premises.slice(0, 4),
        { kind: 'parallel-directions', first: ['X', 'Y'], second: ['A', 'D'] },
      ]),
    ).toBeNull();
  }
});
