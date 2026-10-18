import { describe, expect, it } from 'vitest';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radSquare } from '../../math/rad';
import {
  ANGLE_PROJECTION_RULES,
  angleLinePlaneDistance,
  angleLinePlaneNormal,
  angleLinePlaneProjection,
  perpendicularPlanes,
  perpendicularPlaneSection,
  perpendicularThree,
} from './angleProjection';

const n = parseExact;
function fixture(x = '3', height = '4') {
  const fixed = (a: string, b: string, c: string): PointRecord => ({
    origin: 'given',
    definition: { kind: 'fixed', position: { x: n(a), y: n(b), z: n(c) } },
  });
  return freezeSnapshot({
    points: {
      A: fixed('0', '0', '0'),
      B: fixed(x, '0', '0'),
      C: fixed('0', '4', '0'),
      P: fixed(x, '0', height),
      Q: fixed(x, '2', '0'),
      Z: fixed(x, '2', height),
      N: fixed('0', '0', height),
      X: fixed('0', '0', '0'),
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, section: { triple: ['A', 'B', 'P'] } },
    sources: {},
    reservedNames: [],
  });
}
const inPlane = (point: string, plane = 'base'): Claim => ({ kind: 'in-plane', point, plane });
const on = (point: string, line: readonly [string, string]): Claim => ({ kind: 'on-line', point, line });
const right: Claim = { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'P'] };
const normal: Claim = { kind: 'line-perp-plane', line: ['B', 'P'], plane: 'base' };
const foot: Claim = { kind: 'foot-plane', point: 'P', foot: 'B', plane: 'base' };
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  result!.outputs.forEach((claim) => expect(holds(snapshot, claim)).toBe(true));
  premises.forEach((_claim, index) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_entry, at) => at !== index),
      ),
      `missing ${index}`,
    ).toBeNull(),
  );
  expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  return result!.outputs;
}

describe('elementary line-plane angle and projection rules', () => {
  it('proves perpendicular planes from a contained normal and their section property', () => {
    const snapshot = fixture();
    const [planes] = checked(
      perpendicularPlanes,
      snapshot,
      { kind: 'perpendicular.planes', first: 'section', second: 'base', line: ['B', 'P'] },
      [{ kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' }, normal],
    );
    checked(
      perpendicularPlaneSection,
      snapshot,
      { kind: 'perpendicular.plane-section', first: 'section', second: 'base', edge: ['A', 'B'], line: ['B', 'P'], at: 'B' },
      [
        planes,
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' },
        right,
        on('B', ['A', 'B']),
        on('B', ['B', 'P']),
      ],
    );
  });
  it('proves the three perpendiculars theorem with an external in-plane foot', () => {
    for (const x of ['-7', '-1/3', '3', 'sqrt(2)', '9']) {
      const snapshot = fixture(x);
      const premises: Claim[] = [
        { kind: 'foot-plane', point: 'Z', plane: 'base', foot: 'Q' },
        inPlane('Q'),
        { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
        { kind: 'foot-line', point: 'Q', line: ['A', 'B'], foot: 'B' },
      ];
      const outputs = checked(
        perpendicularThree,
        snapshot,
        { kind: 'perpendicular.three', point: 'Z', projection: 'Q', foot: 'B', plane: 'base', line: ['A', 'B'] },
        premises,
      );
      expect(outputs[0]).toEqual({ kind: 'foot-line', point: 'Z', line: ['A', 'B'], foot: 'B' });
      expect(outputs).toHaveLength(2);
      expect(outputs[1]).toEqual({ kind: 'orthogonal-directions', first: ['Z', 'B'], second: ['A', 'B'] });
      expect(outputs.some((claim) => claim.kind === 'on-line')).toBe(false);
    }
  });
  it('derives projection and normal-complement angles across signed rational and radical dimensions', () => {
    for (const x of ['1/7', '3', '-3', 'sqrt(2)'])
      for (const h of ['2/9', '4', '-4', 'sqrt(3)']) {
        const snapshot = fixture(x, h),
          total = radAdd(radSquare(n(x)), radSquare(n(h)));
        const cosine = radDiv(radSquare(n(x)), total)!;
        const [projected] = checked(
          angleLinePlaneProjection,
          snapshot,
          { kind: 'angle.line-plane-projection', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P', foot: 'B' },
          [
            inPlane('A'),
            on('A', ['A', 'P']),
            on('P', ['A', 'P']),
            foot,
            { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: 'B' }, value: { cosSquared: cosine, cosSign: 1 } },
          ],
        );
        const [complement] = checked(
          angleLinePlaneNormal,
          snapshot,
          { kind: 'angle.line-plane-normal', line: ['A', 'P'], plane: 'base', normal: ['B', 'P'] },
          [
            normal,
            {
              kind: 'angle',
              target: { kind: 'lines', first: ['P', 'B'], second: ['P', 'A'] },
              value: { cosSquared: radDiv(radSquare(n(h)), total)!, cosSign: 1 },
            },
          ],
        );
        expect(projected.kind).toBe('angle');
        if (projected.kind === 'angle' && complement.kind === 'angle')
          expect(radEq(projected.value.cosSquared, complement.value.cosSquared)).toBe(true);
        checked(
          angleLinePlaneDistance,
          snapshot,
          { kind: 'angle.line-plane-distance', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P' },
          [
            inPlane('A'),
            on('A', ['A', 'P']),
            on('P', ['A', 'P']),
            { kind: 'distance-sq', point: 'P', plane: 'base', value: radSquare(n(h)) },
            { kind: 'length-sq', segment: ['A', 'P'], value: total },
          ],
        );
      }
  });
  it('constructs its named perpendicular by definition and certifies the actual acute rays over positive metric ranges', () => {
    for (const x of ['1/7', '1', '3', 'sqrt(2)'])
      for (const h of ['1/5', '1', '4', 'sqrt(3)']) {
        const base = fixture(x, h);
        const definition = { kind: 'foot-plane' as const, point: 'P', plane: ['A', 'B', 'C'] as const };
        const foot = auxiliaryId(definition);
        const snapshot = freezeSnapshot({ ...base, points: { ...base.points, [foot]: { origin: 'auxiliary', definition } } });
        const total = radAdd(radSquare(n(x)), radSquare(n(h)));
        const binding: RuleBinding = { kind: 'angle.line-plane-distance', line: ['A', 'P'], plane: 'base', at: 'A', far: 'P', foot };
        const premises: Claim[] = [
          inPlane('A'),
          on('A', ['A', 'P']),
          on('P', ['A', 'P']),
          { kind: 'distance-sq', point: 'P', plane: 'base', value: radSquare(n(h)) },
          { kind: 'length-sq', segment: ['A', 'P'], value: total },
        ];
        const outputs = checked(angleLinePlaneDistance, snapshot, binding, premises);
        expect(outputs[1]).toEqual({ kind: 'foot-plane', point: 'P', plane: 'base', foot });
        expect(outputs[2]).toMatchObject({ kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: foot } });
        expect(angleLinePlaneDistance.check(snapshot, binding, premises)?.introduces).toEqual([foot]);
      }
  });
  it('does not construct a fictitious triangle for a zero or right line-plane angle', () => {
    for (const [at, far, squared] of [
      ['A', 'B', '0'],
      ['B', 'P', '16'],
    ] as const) {
      const base = fixture();
      const definition = { kind: 'foot-plane' as const, point: far, plane: ['A', 'B', 'C'] as const };
      const foot = auxiliaryId(definition);
      const snapshot = freezeSnapshot({ ...base, points: { ...base.points, [foot]: { origin: 'auxiliary', definition } } });
      expect(
        angleLinePlaneDistance.check(snapshot, { kind: 'angle.line-plane-distance', line: [at, far], at, far, plane: 'base', foot }, [
          inPlane(at),
          on(at, [at, far]),
          on(far, [at, far]),
          { kind: 'distance-sq', point: far, plane: 'base', value: n(squared) },
          { kind: 'length-sq', segment: [at, far], value: n(at === 'A' ? '9' : '16') },
        ]),
      ).toBeNull();
    }
  });
  it('reads a collapsed projection as ninety degrees without a zero-ray premise', () => {
    const snapshot = fixture();
    const [answer] = checked(
      angleLinePlaneProjection,
      snapshot,
      { kind: 'angle.line-plane-projection', line: ['A', 'N'], plane: 'base', at: 'A', far: 'N', foot: 'A' },
      [inPlane('A'), on('A', ['A', 'N']), on('N', ['A', 'N']), { kind: 'foot-plane', point: 'N', plane: 'base', foot: 'A' }],
    );
    expect(answer).toMatchObject({ kind: 'angle', value: { cosSign: 0 } });
  });
  it('reads zero from an established zero distance and includes the same measurement premise', () => {
    const snapshot = fixture();
    const [answer] = checked(
      angleLinePlaneDistance,
      snapshot,
      { kind: 'angle.line-plane-distance', line: ['A', 'B'], plane: 'base', at: 'A', far: 'B' },
      [
        inPlane('A'),
        on('A', ['A', 'B']),
        on('B', ['A', 'B']),
        { kind: 'distance-sq', point: 'B', plane: 'base', value: n('0') },
        { kind: 'length-sq', segment: ['A', 'B'], value: n('9') },
      ],
    );
    expect(answer).toMatchObject({ kind: 'angle', value: { cosSign: 1 } });
  });
  it('requires explicit transport to a carried line and a proved normal even for true conclusions', () => {
    const snapshot = fixture();
    const carried: RuleBinding = { kind: 'angle.line-plane-distance', line: ['A', 'N'], plane: 'base', at: 'B', far: 'P' };
    const metric: Claim[] = [
      inPlane('B'),
      { kind: 'distance-sq', point: 'P', plane: 'base', value: n('16') },
      { kind: 'length-sq', segment: ['B', 'P'], value: n('16') },
    ];
    expect(
      holds(snapshot, {
        kind: 'angle',
        target: { kind: 'line-plane', line: ['A', 'N'], plane: 'base' },
        value: { cosSquared: n('0'), cosSign: 0 },
      }),
    ).toBe(true);
    expect(angleLinePlaneDistance.check(snapshot, carried, metric)).toBeNull();
    checked(angleLinePlaneDistance, snapshot, carried, [
      metric[0],
      { kind: 'equal-directed-segments', first: ['A', 'N'], second: ['B', 'P'] },
      ...metric.slice(1),
    ]);
    expect(
      angleLinePlaneNormal.check(snapshot, { kind: 'angle.line-plane-normal', line: ['A', 'P'], plane: 'base', normal: ['B', 'P'] }, [
        { kind: 'angle', target: { kind: 'lines', first: ['A', 'P'], second: ['B', 'P'] }, value: { cosSquared: n('16/25'), cosSign: 1 } },
      ]),
    ).toBeNull();
  });
  it('rejects coincident-name substitutions, malformed planes and zero carriers', () => {
    const snapshot = fixture();
    expect(
      angleLinePlaneDistance.check(snapshot, { kind: 'angle.line-plane-distance', line: ['A', 'X'], plane: 'base', at: 'A', far: 'X' }, []),
    ).toBeNull();
    expect(
      perpendicularPlanes.check(snapshot, { kind: 'perpendicular.planes', first: 'base', second: 'base', line: ['B', 'P'] }, [normal]),
    ).toBeNull();
    expect(
      perpendicularThree.check(
        snapshot,
        { kind: 'perpendicular.three', point: 'Z', projection: 'Q', foot: 'B', plane: 'missing', line: ['A', 'B'] },
        [],
      ),
    ).toBeNull();
    expect(
      angleLinePlaneProjection.check(
        snapshot,
        { kind: 'angle.line-plane-projection', line: ['X', 'P'], plane: 'base', at: 'X', far: 'P', foot: 'B' },
        [inPlane('A'), on('A', ['A', 'P']), on('P', ['A', 'P']), foot],
      ),
    ).toBeNull();
  });
  it('charges all indexed proposals and stops immediately at a refused spend', () => {
    const snapshot = fixture();
    const facts: Claim[] = [
      inPlane('A'),
      inPlane('B', 'section'),
      inPlane('Q'),
      on('A', ['A', 'P']),
      on('P', ['A', 'P']),
      on('B', ['A', 'B']),
      on('B', ['B', 'P']),
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
      { kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' },
      normal,
      right,
      foot,
      { kind: 'planes-perpendicular', first: 'section', second: 'base' },
      { kind: 'foot-plane', point: 'Z', plane: 'base', foot: 'Q' },
      { kind: 'foot-line', point: 'Q', line: ['A', 'B'], foot: 'B' },
      { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: 'B' }, value: { cosSquared: n('9/25'), cosSign: 1 } },
      { kind: 'angle', target: { kind: 'lines', first: ['A', 'P'], second: ['B', 'P'] }, value: { cosSquared: n('16/25'), cosSign: 1 } },
      { kind: 'distance-sq', point: 'P', plane: 'base', value: n('16') },
      { kind: 'length-sq', segment: ['A', 'P'], value: n('25') },
    ];
    const entries = facts.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of ANGLE_PROJECTION_RULES) {
      let spent = 0;
      const proposals = [
        ...rule.propose({
          snapshot,
          facts: entries,
          spend: () => {
            spent++;
            return true;
          },
        }),
      ];
      expect(proposals.length, rule.id).toBeGreaterThan(0);
      expect(spent).toBeGreaterThan(facts.length);
      for (const proposal of proposals)
        expect(
          rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => facts.find((claim) => factKey(claim) === key)!),
          ),
        ).not.toBeNull();
      for (const cap of [0, 1, facts.length]) {
        let used = 0;
        expect([...rule.propose({ snapshot, facts: entries, spend: () => ++used <= cap })]).toEqual([]);
        expect(used).toBe(cap + 1);
      }
    }
  });
});
