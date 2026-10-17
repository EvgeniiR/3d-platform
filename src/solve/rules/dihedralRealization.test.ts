import { describe, expect, it } from 'vitest';
import { parseExact as n } from '../../math/parse';
import { radAdd, radDiv, radMul, radNeg, radSign, radSquare } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, LineRef, RuleBinding } from '../claim/types';
import { angleDihedralRealization } from './dihedralRealization';

function fixture(x = '-1', y = '2', k = '1/2', l = '3') {
  const scale = n(k),
    other = n(l);
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      Object.entries({
        E: v3(n('0'), n('0'), n('-4')),
        F: v3(n('0'), n('0'), n('5')),
        P: v3(n('0'), n('0'), n('0')),
        Q: v3(n('0'), n('0'), n('2')),
        T: v3(n('0'), n('0'), n('1')),
        A: v3(n('2'), n('0'), n('0')),
        B: v3(n(x), n(y), n('2')),
        R: v3(radMul(n('2'), scale), n('0'), n('1')),
        U: v3(radMul(n(x), other), radMul(n(y), other), n('1')),
        Alias: v3(n('2'), n('0'), n('0')),
      }).map(([id, position]) => [id, { origin: 'given' as const, definition: { kind: 'fixed' as const, position } }]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const value = { cosSquared: radDiv(radSquare(n(x)), radAdd(radSquare(n(x)), radSquare(n(y))))!, cosSign: radSign(n(x)) };
  const binding: Extract<RuleBinding, { kind: 'angle.dihedral-realization' }> = {
    kind: 'angle.dihedral-realization',
    edge: ['E', 'F'],
    first: 'A',
    second: 'B',
    firstFoot: 'P',
    secondFoot: 'Q',
    at: 'T',
    firstRay: 'R',
    secondRay: 'U',
  };
  const facts: Claim[] = [
    { kind: 'foot-line', point: 'A', line: binding.edge, foot: 'P' },
    { kind: 'foot-line', point: 'B', line: binding.edge, foot: 'Q' },
    { kind: 'on-line', point: 'T', line: binding.edge },
    { kind: 'directed-scale', first: ['T', 'R'], second: ['P', 'A'], scale },
    { kind: 'directed-scale', first: ['T', 'U'], second: ['Q', 'B'], scale: other },
    { kind: 'angle', target: { kind: 'rays', at: 'T', first: 'R', second: 'U' }, value },
  ];
  return { snapshot, binding, facts, value };
}
function checked(f: ReturnType<typeof fixture>, facts = f.facts, binding = f.binding) {
  const result = angleDihedralRealization.check(f.snapshot, binding, facts);
  expect(result).not.toBeNull();
  expect(result!.introduces).toEqual([]);
  expect(result!.outputs).toEqual([
    { kind: 'angle', target: { kind: 'dihedral', edge: binding.edge, first: binding.first, second: binding.second }, value: f.value },
  ]);
  for (const output of result!.outputs) expect(holds(f.snapshot, output)).toBe(true);
  for (let at = 0; at < facts.length; at++)
    expect(
      angleDihedralRealization.check(
        f.snapshot,
        binding,
        facts.filter((_, i) => i !== at),
      ),
      `deleted premise ${at}`,
    ).toBeNull();
}

describe('positive directed dihedral realization', () => {
  it('preserves acute, obtuse, right, zero and straight angles over positive scales and either edge direction', () => {
    for (const x of ['-3', '0', '2/7'])
      for (const y of ['0', 'sqrt(3)']) {
        if (x === '0' && y === '0') continue;
        for (const [k, l] of [
          ['1/2', '3'],
          ['7', '1/11'],
        ]) {
          const f = fixture(x, y, k, l);
          checked(f);
          checked(f, f.facts, { ...f.binding, edge: ['F', 'E'] });
          checked(f, [f.facts[1], f.facts[0], f.facts[2], f.facts[4], f.facts[3], f.facts[5]], {
            ...f.binding,
            first: 'B',
            second: 'A',
            firstFoot: 'Q',
            secondFoot: 'P',
            firstRay: 'U',
            secondRay: 'R',
          });
        }
      }
  });
  it('normalizes endpoint reversals and inverse relations before testing positivity', () => {
    const f = fixture();
    const base = f.facts[3];
    if (base.kind !== 'directed-scale') throw Error('Expected scale');
    const reverse = (line: LineRef): LineRef => [line[1], line[0]];
    for (const swap of [false, true])
      for (const flipFirst of [false, true])
        for (const flipSecond of [false, true]) {
          let first = swap ? base.second : base.first,
            second = swap ? base.first : base.second;
          let scale = swap ? radDiv(n('1'), base.scale)! : base.scale;
          if (flipFirst) first = reverse(first);
          if (flipSecond) second = reverse(second);
          if (flipFirst !== flipSecond) scale = radNeg(scale);
          const facts = [...f.facts];
          facts[3] = { kind: 'directed-scale', first, second, scale };
          checked(f, facts);
        }
  });
  it('rejects opposite half-planes, zero scales and unproved coincident names', () => {
    const f = fixture();
    for (const scale of ['0', '-1/2']) {
      const changed = [...f.facts];
      changed[3] = { kind: 'directed-scale', first: ['T', 'R'], second: ['P', 'A'], scale: n(scale) };
      expect(angleDihedralRealization.check(f.snapshot, f.binding, changed)).toBeNull();
    }
    // The opposite directed relation is true, but it does not transport the requested half-plane.
    const negative = fixture('-1', '2', '-1/2');
    const ray = negative.facts[5];
    if (ray.kind !== 'angle') throw Error('Expected angle');
    const negativeFacts = [...negative.facts.slice(0, 5), { ...ray, value: { ...ray.value, cosSign: 1 as const } }];
    expect(negativeFacts.every((c) => holds(negative.snapshot, c))).toBe(true);
    expect(angleDihedralRealization.check(negative.snapshot, negative.binding, negativeFacts)).toBeNull();
    const aliasFacts = [...f.facts];
    aliasFacts[0] = { kind: 'foot-line', point: 'Alias', line: ['E', 'F'], foot: 'P' };
    expect(angleDihedralRealization.check(f.snapshot, { ...f.binding, first: 'Alias' }, aliasFacts)).toBeNull();
    const unit = fixture('-1', '2', '1');
    for (const weak of [
      { kind: 'equal-length', first: ['T', 'R'], second: ['P', 'A'] },
      { kind: 'parallel-directions', first: ['T', 'R'], second: ['P', 'A'] },
    ] as const) {
      const facts = [...unit.facts];
      facts[3] = weak;
      expect(facts.every((c) => holds(unit.snapshot, c))).toBe(true);
      expect(angleDihedralRealization.check(unit.snapshot, unit.binding, facts)).toBeNull();
    }
  });
  it('uses identity only for identical semantic endpoints and accepts checked unit transports', () => {
    const f = fixture('-1', '2', '1');
    const unitFacts = [...f.facts];
    unitFacts[3] = { kind: 'equal-directed-segments', first: ['T', 'R'], second: ['P', 'A'] };
    checked(f, unitFacts);
    const binding = { ...f.binding, first: 'R', second: 'U', firstFoot: 'T', secondFoot: 'T' };
    const facts: Claim[] = [
      { kind: 'foot-line', point: 'R', line: binding.edge, foot: 'T' },
      { kind: 'foot-line', point: 'U', line: binding.edge, foot: 'T' },
      f.facts[2],
      f.facts[5],
    ];
    checked(f, facts, binding);
    for (const replacement of [
      { ...binding, edge: ['T', 'T'] as LineRef },
      { ...binding, firstRay: 'T' },
      { ...binding, first: 'T' },
    ])
      expect(angleDihedralRealization.check(f.snapshot, replacement, facts)).toBeNull();
  });
  it('enumerates only proved feet, incidence, rays and positive relations under charged work', () => {
    const f = fixture();
    const view = { snapshot: f.snapshot, facts: f.facts.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true };
    expect([...angleDihedralRealization.propose(view)].some((p) => JSON.stringify(p.binding) === JSON.stringify(f.binding))).toBe(true);
    expect([...angleDihedralRealization.propose({ ...view, spend: () => false })]).toEqual([]);
    for (let at = 0; at < f.facts.length; at++)
      expect([...angleDihedralRealization.propose({ ...view, facts: view.facts.filter((_, i) => i !== at) })]).toEqual([]);
  });
});
