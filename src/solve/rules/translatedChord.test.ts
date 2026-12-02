/** A translated chord is checked against its three directed edges, including oblique and exterior cuts. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, LineRef, RuleBinding, TranslatedChord } from '../claim/types';
import { TRANSLATED_CHORD_RULES, translatedChordFrame } from './translatedChord';

const frame: TranslatedChord = { firstEdge: ['A', 'U'], secondEdge: ['B', 'V'], thirdEdge: ['D', 'W'], end: 'C', first: 'J', second: 'R' };
const direction: RuleBinding = { kind: 'section.translated-chord-direction', ...frame, plane: 'opposite' };
const intercept: RuleBinding = { kind: 'section.translated-chord-intercept', ...frame, through: 'T', point: 'P' };
const fixed = (x: number, y: number, z: number) => ({
  origin: 'given' as const,
  definition: { kind: 'fixed' as const, position: v3int(x, y, z) },
});
const division = ([a, b]: LineRef, t: string) => ({ origin: 'given' as const, definition: { kind: 'division' as const, a, b, t: q(t) } });

function sample(h1: string, h2: string, h3: string) {
  return freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      U: fixed(1, 2, 9),
      B: fixed(4, 0, 1),
      V: fixed(5, 2, 10),
      D: fixed(1, 4, -1),
      W: fixed(2, 6, 8),
      C: fixed(5, 4, 0),
      J: division(frame.firstEdge, h1),
      R: division(frame.secondEdge, h2),
      T: division(frame.thirdEdge, h3),
      P: { origin: 'auxiliary', definition: { kind: 'parallel-intersection', through: 'T', direction: ['J', 'R'], carrier: ['D', 'C'] } },
    },
    planes: { opposite: { triple: ['D', 'W', 'C'] } },
    sources: {},
    reservedNames: [],
  });
}

function share(point: string, [a, b]: LineRef, t: string, reversed: boolean): Claim {
  return reversed ? { kind: 'division', point, a: b, b: a, t: radSub(RAD_ONE, q(t)) } : { kind: 'division', point, a, b, t: q(t) };
}

const cuts = [
  ['3/4', '1/4', '1/3', '2/3'],
  ['3/4', '1/3', '1/4', '3/5'],
  ['1/2', '1/4', '1/4', '1'],
  ['1/4', '3/4', '1/3', '-2/3'],
  ['1/2', '1/4', '3/4', '3'],
  ['2', '-1', '3/2', '1/2'],
];

it.each(cuts)('checks translated parallel traces at shares %s, %s, %s', (h1, h2, h3, expected) => {
  const snapshot = sample(h1, h2, h3);
  const [directionRule, interceptRule] = TRANSLATED_CHORD_RULES;
  for (let mask = 0; mask < 8; mask++) {
    const common = [
      ...translatedChordFrame(frame),
      share('J', frame.firstEdge, h1, Boolean(mask & 1)),
      share('R', frame.secondEdge, h2, Boolean(mask & 2)),
    ];
    const directionSupport: Claim[] = [
      ...common,
      ...['D', 'W', 'C'].map((point) => ({ kind: 'in-plane' as const, point, plane: 'opposite' })),
    ];
    const interceptSupport: Claim[] = [
      ...common,
      share('T', frame.thirdEdge, h3, Boolean(mask & 4)),
      { kind: 'on-line', point: 'P', line: ['D', 'C'] },
      { kind: 'parallel-directions', first: ['T', 'P'], second: ['J', 'R'] },
    ];
    expect(directionRule.check(snapshot, direction, directionSupport)?.outputs).toEqual([
      { kind: 'direction-in-plane', line: ['J', 'R'], plane: 'opposite' },
      { kind: 'not-parallel-directions', first: ['J', 'R'], second: ['D', 'C'] },
    ]);
    const answer = interceptRule.check(snapshot, intercept, interceptSupport)?.outputs[0];
    expect(answer?.kind === 'division' && radEq(answer.t, q(expected))).toBe(true);
    if (mask !== 0) continue;
    for (const [rule, binding, support] of [
      [directionRule, direction, directionSupport],
      [interceptRule, intercept, interceptSupport],
    ] as const) {
      for (let at = 0; at < support.length; at++)
        expect(
          rule.check(
            snapshot,
            binding,
            support.filter((_claim, index) => index !== at),
          ),
        ).toBeNull();
      expect(rule.check(snapshot, { ...binding, thirdEdge: ['W', 'D'] }, support)).toBeNull();
    }
  }
});

it('rejects a reference chord parallel to the entire transverse edge', () => {
  const snapshot = sample('1/3', '1/3', '1/4');
  const support: Claim[] = [
    ...translatedChordFrame(frame),
    share('J', frame.firstEdge, '1/3', false),
    share('R', frame.secondEdge, '1/3', true),
    ...['D', 'W', 'C'].map((point) => ({ kind: 'in-plane' as const, point, plane: 'opposite' })),
  ];
  expect(TRANSLATED_CHORD_RULES[0].check(snapshot, direction, support)).toBeNull();
});
