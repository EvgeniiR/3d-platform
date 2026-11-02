import { describe, expect, it } from 'vitest';
import { application, candidate } from '../claim/core.testSupport';
import { createOrdinaryFamilySession } from '../claim/ordinaryFamilySession';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { ordinaryConstructorFrame } from '../planning/ordinaryConstructorFrame';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { ANGLE_RULES } from '../angles/registry';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radSquare } from '../../math/rad';
import {
  ANGLE_PROJECTION_RULES,
  angleLinePlaneDistance,
  angleLinePlaneNormal,
  angleLinePlaneParallel,
  angleLinePlaneParallelPlane,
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
      R: fixed('0', '4', height),
    },
    planes: { base: { triple: ['A', 'B', 'C'] }, section: { triple: ['A', 'B', 'P'] }, raised: { triple: ['N', 'P', 'R'] } },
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
  it('discovers a bound perpendicular section from exactly its checked seven premise ports', () => {
    const snapshot = fixture();
    const binding: RuleBinding = {
      kind: 'perpendicular.plane-section',
      first: 'section',
      second: 'base',
      edge: ['A', 'B'],
      line: ['B', 'P'],
      at: 'B',
    };
    const premises: Claim[] = [
      { kind: 'planes-perpendicular', first: 'section', second: 'base' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
      { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
      { kind: 'line-in-plane', line: ['B', 'P'], plane: 'section' },
      right,
      on('B', ['A', 'B']),
      on('B', ['B', 'P']),
    ];
    const proposals = [
      ...perpendicularPlaneSection.boundDiscovery!.propose(
        { snapshot, facts: premises.map((claim) => ({ key: factKey(claim), claim })), spend: () => true },
        binding,
      ),
    ];
    expect(proposals).toHaveLength(1);
    expect(proposals[0].premises).toEqual(premises.map(factKey));
    checked(perpendicularPlaneSection, snapshot, binding, premises);
  });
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
    const relations: Claim[] = [
      { kind: 'parallel-directions', first: ['A', 'N'], second: ['B', 'P'] },
      { kind: 'equal-directed-segments', first: ['A', 'N'], second: ['B', 'P'] },
    ];
    const claims = [metric[0], ...relations, ...metric.slice(1)];
    const proposals = [
      ...angleLinePlaneDistance.boundDiscovery!.propose(
        { snapshot, facts: claims.map((claim) => ({ key: factKey(claim), claim })), spend: () => true },
        carried,
      ),
    ];
    expect(proposals).toHaveLength(2);
    expect(proposals.map((proposal) => proposal.premises)).toEqual(
      expect.arrayContaining(relations.map((relation) => [metric[0], relation, ...metric.slice(1)].map(factKey))),
    );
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
  it('charges native discovery and checks explicit theorem ports without an audited binding wrapper', () => {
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
      { kind: 'line-in-plane', line: ['A', 'P'], plane: 'section' },
      { kind: 'parallel-directions', first: ['N', 'P'], second: ['A', 'B'] },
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
      { kind: 'parallel-plane-directions', first: 'raised', second: 'base' },
      { kind: 'angle', target: { kind: 'line-plane', line: ['A', 'P'], plane: 'base' }, value: { cosSquared: n('9/25'), cosSign: 1 } },
    ];
    const entries = facts.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of ANGLE_PROJECTION_RULES) {
      if (['angle.line-plane-section', 'angle.line-plane-parallel', 'angle.line-plane-parallel-plane'].includes(rule.id)) {
        const binding: RuleBinding =
          rule.id === 'angle.line-plane-section'
            ? { kind: 'angle.line-plane-section', line: ['A', 'P'], plane: 'base', section: 'section', at: 'A', far: 'P', along: 'B' }
            : rule.id === 'angle.line-plane-parallel'
              ? { kind: 'angle.line-plane-parallel', line: ['N', 'P'], plane: 'base', parallel: ['A', 'B'] }
              : { kind: 'angle.line-plane-parallel-plane', line: ['A', 'P'], plane: 'raised', reference: 'base' };
        const selected: Claim[] =
          binding.kind === 'angle.line-plane-section'
            ? [
                { kind: 'planes-perpendicular', first: 'section', second: 'base' },
                { kind: 'line-in-plane', line: ['A', 'P'], plane: 'section' },
                { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' },
                { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
                on('A', ['A', 'P']),
                on('P', ['A', 'P']),
                { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: 'B' }, value: { cosSquared: n('9/25'), cosSign: 1 } },
              ]
            : binding.kind === 'angle.line-plane-parallel'
              ? [
                  { kind: 'parallel-directions', first: ['N', 'P'], second: ['A', 'B'] },
                  { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' },
                ]
              : [
                  { kind: 'parallel-plane-directions', first: 'raised', second: 'base' },
                  {
                    kind: 'angle',
                    target: { kind: 'line-plane', line: ['A', 'P'], plane: 'base' },
                    value: { cosSquared: n('9/25'), cosSign: 1 },
                  },
                ];
        checked(rule, snapshot, binding, selected);
        expect([...rule.propose({ snapshot, facts: entries, spend: () => true })]).toEqual([]);
        continue;
      }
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
  it('carries the angle with a plane to a plane of the same directions, and only with both premises', () => {
    const snapshot = fixture();
    const same: Claim = { kind: 'parallel-plane-directions', first: 'raised', second: 'base' };
    const measured: Claim = {
      kind: 'angle',
      target: { kind: 'line-plane', line: ['A', 'P'], plane: 'base' },
      value: { cosSquared: n('9/25'), cosSign: 1 },
    };
    const binding = { kind: 'angle.line-plane-parallel-plane', line: ['A', 'P'], plane: 'raised', reference: 'base' } as const;
    const [answer] = checked(angleLinePlaneParallelPlane, snapshot, binding, [same, measured]);
    expect(answer).toMatchObject({ kind: 'angle', target: { kind: 'line-plane', plane: 'raised' }, value: { cosSign: 1 } });
    if (answer.kind === 'angle') expect(radEq(answer.value.cosSquared, n('9/25'))).toBe(true);
    // A plane that is not parallel to the reference, a measure of another line, or the same plane carry nothing.
    const crossing: Claim = { kind: 'parallel-plane-directions', first: 'section', second: 'base' };
    expect(angleLinePlaneParallelPlane.check(snapshot, { ...binding, plane: 'section' }, [crossing, measured])).toBeNull();
    const other: Claim = { ...measured, target: { kind: 'line-plane', line: ['A', 'B'], plane: 'base' } } as Claim;
    expect(angleLinePlaneParallelPlane.check(snapshot, binding, [same, other])).toBeNull();
    expect(angleLinePlaneParallelPlane.check(snapshot, { ...binding, plane: 'base' }, [same, measured])).toBeNull();
  });
  it('reads zero for a line parallel to a line of the plane, or equal to it, and for nothing else', () => {
    const snapshot = fixture();
    const inBase: Claim = { kind: 'line-in-plane', line: ['A', 'B'], plane: 'base' };
    const parallel: Claim = { kind: 'parallel-directions', first: ['N', 'P'], second: ['A', 'B'] };
    const [answer] = checked(
      angleLinePlaneParallel,
      snapshot,
      { kind: 'angle.line-plane-parallel', line: ['N', 'P'], plane: 'base', parallel: ['A', 'B'] },
      [parallel, inBase],
    );
    expect(answer).toMatchObject({ kind: 'angle', target: { kind: 'line-plane' }, value: { cosSign: 1 } });
    if (answer.kind === 'angle') expect(radEq(answer.value.cosSquared, n('1'))).toBe(true);
    checked(
      angleLinePlaneParallel,
      snapshot,
      { kind: 'angle.line-plane-parallel', line: ['A', 'B'], plane: 'base', parallel: ['A', 'B'] },
      [inBase],
    );
    // A line of another direction, a line outside the plane and a stated relation of other lines are not enough.
    const section: Claim = { kind: 'line-in-plane', line: ['A', 'B'], plane: 'section' };
    expect(
      angleLinePlaneParallel.check(snapshot, { kind: 'angle.line-plane-parallel', line: ['N', 'P'], plane: 'base', parallel: ['A', 'C'] }, [
        parallel,
        inBase,
      ]),
    ).toBeNull();
    expect(
      angleLinePlaneParallel.check(snapshot, { kind: 'angle.line-plane-parallel', line: ['N', 'P'], plane: 'base', parallel: ['A', 'B'] }, [
        parallel,
        section,
      ]),
    ).toBeNull();
    expect(
      angleLinePlaneParallel.check(
        snapshot,
        { kind: 'angle.line-plane-parallel', line: ['N', 'P'], plane: 'missing', parallel: ['A', 'B'] },
        [parallel, inBase],
      ),
    ).toBeNull();
  });
});

it('discovers only held plane-angle transports and preserves original operand ports across pauses', () => {
  const snapshot = fixture();
  const same: Claim = { kind: 'parallel-plane-directions', first: 'base', second: 'raised' };
  const measured: Claim = {
    kind: 'angle',
    target: { kind: 'line-plane', line: ['A', 'P'], plane: 'base' },
    value: { cosSquared: n('9/25'), cosSign: 1 },
  };
  const irrelevant: Claim = {
    kind: 'angle',
    target: { kind: 'line-plane', line: ['A', 'B'], plane: 'base' },
    value: { cosSquared: n('1'), cosSign: 1 },
  };
  const held = [irrelevant, same, measured];
  const collect = (claims: readonly Claim[], cap = Infinity, paused = false) => {
    let spent = 0;
    const cursor = angleLinePlaneParallelPlane.theorem!.inverse!({
      goal: { kind: 'angle', target: { kind: 'line-plane', line: ['P', 'A'], plane: 'raised' } },
      snapshot: () => snapshot,
      points: () => Object.keys(snapshot.points),
      facts: () => claims,
      factsOfKinds: () => claims,
      spend: () => ++spent <= cap && (!paused || spent % 3 !== 0),
    });
    const rows: import('../claim/types').BackwardObligation[] = [];
    for (let next = cursor.next(); !next.done; next = cursor.next(null)) {
      if (next.value.kind === 'row') rows.push(next.value.obligation);
      if (next.value.kind === 'checkpoint' && !paused) break;
    }
    return { rows, spent };
  };
  const found = collect(held);
  expect(found.rows).toHaveLength(1);
  expect(found.rows[0].premises).toEqual([same, measured]);
  checked(angleLinePlaneParallelPlane, snapshot, found.rows[0].binding, [same, measured]);
  expect(collect(held, Infinity, true).rows).toEqual(found.rows);
  expect(collect([same]).rows).toEqual([]);
  expect(collect([measured]).rows).toEqual([]);
  for (let cap = 0; cap < found.spent; cap++) {
    const bounded = collect(held, cap);
    expect(bounded.spent).toBe(cap + 1);
    expect(bounded.rows).toEqual([]);
  }
});

it('replays a plane-angle transport whose two premises come from the actual ordinary cube kernel', () => {
  const source = ordinaryConstructorFrame(
    createFigureSnapshot(
      templateScene('cube', { a: '2' }),
      [],
      {
        base: { triple: ['A', 'B', 'D'] },
        raised: { triple: ['A1', 'B1', 'D1'] },
      },
      {},
    )!,
  )!;
  const same: Claim = { kind: 'parallel-plane-directions', first: 'raised', second: 'base' };
  const measured: Claim = {
    kind: 'angle',
    target: { kind: 'line-plane', line: ['A', 'B'], plane: 'base' },
    value: { cosSquared: n('1'), cosSign: 1 },
  };
  const rules = ANGLE_RULES.filter((rule) =>
    [
      'source.admit',
      'definition.box',
      'incidence.definition',
      'incidence.line-in-plane',
      'section.direction-contained',
      'section.direction-transfer',
      'section.nonparallel',
      'incidence.noncollinear',
      'section.noncollinear',
      'parallel.transitive',
      'position.plane-directions',
      'angle.line-plane-parallel',
      'angle.line-plane-parallel-plane',
    ].includes(rule.id),
  );
  const context = PILOT_PROOF_CONTEXT;
  const limits = { proposals: 8192, facts: 256, applications: 512 };
  const session = createOrdinaryFamilySession({
    task: { owner: 'original-plane-angle-transport', source, context, goals: [same, measured] },
    rules,
    authority: FIGURE_AUTHORITY,
    limits,
  });
  const witnessed = (claim: Claim) =>
    session.supports.find((root) => factKey(session.workspace.edges[root.node.inference].conclusions[root.output]) === factKey(claim));
  for (let turn = 0; turn < 512 && (!witnessed(same) || !witnessed(measured)) && session.diagnostics().state === 'running'; turn++)
    session.advance(16);
  expect(witnessed(same), 'Missing original plane-direction support').toBeDefined();
  expect(witnessed(measured), 'Missing original native angle proof').toBeDefined();
  const given = [same, measured].map((claim) => session.workspace.materialize(witnessed(claim)!));
  for (const graph of given)
    expect(replay(session.workspace.snapshot, graph.candidate, graph.store, rules, limits, FIGURE_AUTHORITY, { context }).ok).toBe(true);
  const actual = given.map((graph) => graph.store[graph.candidate.root.app].outputs[graph.candidate.root.output]);
  const cursor = angleLinePlaneParallelPlane.theorem!.inverse!({
    goal: { kind: 'angle', target: { kind: 'line-plane', line: ['A', 'B'], plane: 'raised' } },
    snapshot: () => session.workspace.snapshot,
    points: () => Object.keys(session.workspace.snapshot.points),
    facts: () => session.workspace.facts,
    factsOfKinds: (...kinds) => session.workspace.facts.filter((claim) => kinds.includes(claim.kind)),
    spend: () => true,
  });
  const offered: import('../claim/types').BackwardObligation[] = [];
  for (let next = cursor.next(); !next.done; next = cursor.next(null)) if (next.value.kind === 'row') offered.push(next.value.obligation);
  const selected = offered.find(({ binding }) => binding.kind === 'angle.line-plane-parallel-plane' && binding.reference === 'base')!;
  expect(selected).toBeDefined();
  expect(selected.premises.map((premise) => factKey(premise as Claim))).toEqual(actual.map(factKey));
  const binding = selected.binding;
  const checked = angleLinePlaneParallelPlane.check(session.workspace.snapshot, binding, actual)!;
  expect(checked).not.toBeNull();
  const final = application(
    session.workspace.snapshot,
    binding,
    given.map((graph) => graph.candidate.root),
    checked.outputs,
  );
  const apps = [...new Map(given.flatMap((graph) => Object.values(graph.store)).map((app) => [app.id, app])).values(), final];
  const graph = candidate(apps);
  const result = replay(session.workspace.snapshot, graph.candidate, graph.store, rules, limits, FIGURE_AUTHORITY, { context });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  expect(final.premises).toEqual(given.map((proof) => proof.candidate.root));
  for (const premise of final.premises) {
    const missing = { ...graph.store };
    delete missing[premise.app];
    expect(replay(session.workspace.snapshot, graph.candidate, missing, rules, limits, FIGURE_AUTHORITY, { context }).ok).toBe(false);
  }
});
