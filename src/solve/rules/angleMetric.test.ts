import { describe, expect, it } from 'vitest';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, LineRef, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact as n } from '../../math/parse';
import { angleAnswer } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radMul, radSign, radSqrt, radSquare, radSub, type Rad } from '../../math/rad';
import {
  ANGLE_METRIC_RULES,
  angleCosine,
  angleLines,
  angleLinesDirections,
  angleRaysDirections,
  angleRightRatio,
  angleRightTangent,
  parallelOnLine,
  requestedIsoscelesApex,
  tangentAnswer,
} from './angleMetric';

const fixed = (x: Rad, y = RAD_ZERO, z = RAD_ZERO): PointRecord => ({
  origin: 'given',
  definition: { kind: 'fixed', position: { x, y, z } },
});
const metric = (segment: LineRef, value: Rad): Claim => ({ kind: 'length-sq', segment, value });
const ray = (at: string, first: string, second: string, cosSquared: Rad, cosSign: -1 | 0 | 1): Claim => ({
  kind: 'angle',
  target: { kind: 'rays', at, first, second },
  value: { cosSquared, cosSign },
});
function triangle(x = '1', y = '2', scale = '1') {
  const s = n(scale),
    bx = radMul(n(x), s),
    by = radMul(n(y), s),
    ax = radMul(n('2'), s);
  const snapshot = freezeSnapshot({
    points: { O: fixed(RAD_ZERO), A: fixed(ax), B: fixed(bx, by), X: fixed(RAD_ZERO) },
    planes: {},
    sources: {},
    reservedNames: [],
  });
  return {
    snapshot,
    sides: [
      metric(['O', 'A'], radSquare(ax)),
      metric(['O', 'B'], radAdd(radSquare(bx), radSquare(by))),
      metric(['A', 'B'], radAdd(radSquare(radSub(bx, ax)), radSquare(by))),
    ],
  };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const answer = rule.check(snapshot, binding, premises);
  expect(answer).not.toBeNull();
  for (const claim of answer!.outputs) expect(holds(snapshot, claim)).toBe(true);
  for (let i = 0; i < premises.length; i++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, at) => at !== i),
      ),
      `missing premise ${i}`,
    ).toBeNull();
  if (premises.length) expect(rule.check(snapshot, binding, [...premises, premises[0]])).toBeNull();
  return answer!.outputs;
}
function proposals(
  rule: RuleSpec,
  snapshot: ProofSnapshot,
  facts: readonly Claim[],
  spend = () => true,
  requestedBindings?: readonly RuleBinding[],
) {
  return [...rule.propose({ snapshot, facts: facts.map((claim) => ({ claim, key: factKey(claim) })), spend, requestedBindings })];
}

describe('elementary angle rules', () => {
  it.each([
    { halfBase: '2', height: '3', cosSquared: '25/169', sign: 1 as const },
    { halfBase: '2', height: '2', cosSquared: '0', sign: 0 as const },
    { halfBase: '3', height: '2', cosSquared: '25/169', sign: -1 as const },
  ])('derives the signed apex angle of an isosceles triangle ($halfBase, $height)', ({ halfBase, height, cosSquared, sign }) => {
    const base = n(halfBase),
      altitude = n(height),
      legSquared = radAdd(radSquare(base), radSquare(altitude));
    const snapshot = freezeSnapshot({
      points: { O: fixed(RAD_ZERO, altitude), A: fixed(radSub(RAD_ZERO, base)), B: fixed(base) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const rule = requestedIsoscelesApex;
    const binding = { kind: 'angle.isosceles-apex', at: 'O', a: 'A', b: 'B' } as const;
    const premises = [metric(['O', 'A'], legSquared), metric(['O', 'B'], legSquared), metric(['A', 'B'], radSquare(radAdd(base, base)))];
    expect(checked(rule, snapshot, binding, premises)).toEqual([ray('O', 'A', 'B', n(cosSquared), sign)]);
    const scalene = triangle('1', '2');
    expect(rule.check(scalene.snapshot, binding, scalene.sides)).toBeNull();
  });
  it('derives signed cosines from three sides across ray positions and common radical scales', () => {
    for (const x of ['-5', '-1/13', '0', '1/19', '1', '3', '9'])
      for (const y of ['-3', '-1/101', '1/103', '2', 'sqrt(3)'])
        for (const scale of ['1/7', '2', 'sqrt(2)']) {
          const { snapshot, sides } = triangle(x, y, scale);
          const value = radDiv(radSquare(n(x)), radAdd(radSquare(n(x)), radSquare(n(y))))!;
          const expected = ray('O', 'A', 'B', value, radSign(n(x)));
          expect(checked(angleCosine, snapshot, { kind: 'angle.cosine', at: 'O', a: 'A', b: 'B' }, sides)).toEqual([expected]);
          expect(
            checked(angleCosine, snapshot, { kind: 'angle.cosine', at: 'O', a: 'B', b: 'A' }, [sides[1], sides[0], sides[2]]).map(factKey),
          ).toEqual([factKey(expected)]);
        }
  });
  it('refuses triangle theorems for collinear, zero-ray and false metric data', () => {
    for (const x of ['-4', '-1/7', '0', '1/2', '2', '5']) {
      const { snapshot, sides } = triangle(x, '0');
      expect(angleCosine.check(snapshot, { kind: 'angle.cosine', at: 'O', a: 'A', b: 'B' }, sides)).toBeNull();
      expect(
        angleRightRatio.check(snapshot, { kind: 'angle.right-ratio', at: 'O', a: 'A', b: 'B', right: 'A' }, [
          { kind: 'orthogonal-directions', first: ['A', 'O'], second: ['A', 'B'] },
          sides[0],
          sides[2],
        ]),
      ).toBeNull();
    }
    const { snapshot, sides } = triangle();
    expect(
      angleCosine.check(snapshot, { kind: 'angle.cosine', at: 'O', a: 'A', b: 'B' }, [sides[0], sides[1], metric(['A', 'B'], n('123'))]),
    ).toBeNull();
    expect(angleCosine.check(snapshot, { kind: 'angle.cosine', at: 'O', a: 'A', b: 'X' }, sides)).toBeNull();
    // Numerically correct angle is not a substitute for any missing side.
    expect(holds(snapshot, ray('O', 'A', 'B', n('1/5'), 1))).toBe(true);
    expect(angleCosine.check(snapshot, { kind: 'angle.cosine', at: 'O', a: 'A', b: 'B' }, [])).toBeNull();
  });
  it('uses every sufficient pair of sides with a proved right angle', () => {
    for (const u of ['1/13', '2', 'sqrt(2)'])
      for (const v of ['1/17', '3', 'sqrt(3)']) {
        const first = radSquare(n(u)),
          second = radSquare(n(v)),
          hypotenuse = radAdd(first, second);
        const snapshot = freezeSnapshot({
          points: { O: fixed(RAD_ZERO), A: fixed(n(u)), B: fixed(RAD_ZERO, n(v)) },
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const right: Claim = { kind: 'orthogonal-directions', first: ['A', 'O'], second: ['B', 'O'] };
        const lengths = [metric(['O', 'A'], first), metric(['O', 'B'], second), metric(['A', 'B'], hypotenuse)];
        for (const pair of [
          [0, 1],
          [0, 2],
          [1, 2],
        ]) {
          const facts = [right, ...pair.map((i) => lengths[i])];
          for (const at of ['O', 'A', 'B']) {
            const [a, b] = ['O', 'A', 'B'].filter((point) => point !== at).sort();
            const sides = facts.slice(1).sort((left, right) => {
              const rank = (claim: Claim) =>
                claim.kind === 'length-sq' && claim.segment.includes('O') ? (claim.segment.includes('A') ? 0 : 1) : 2;
              return rank(left) - rank(right);
            });
            const value = at === 'O' ? RAD_ZERO : radDiv(at === 'A' ? first : second, hypotenuse)!;
            expect(checked(angleRightRatio, snapshot, { kind: 'angle.right-ratio', at, a, b, right: 'O' }, [right, ...sides])).toEqual([
              ray(at, a, b, value, at === 'O' ? 0 : 1),
            ]);
          }
        }
        expect(
          angleRightRatio.check(snapshot, { kind: 'angle.right-ratio', at: 'A', a: 'O', b: 'B', right: 'O' }, lengths.slice(0, 2)),
        ).toBeNull();
      }
  });
  it('folds a signed ray only after semantic carrier membership or parallel transport', () => {
    const snapshot = freezeSnapshot({
      points: {
        O: fixed(RAD_ZERO),
        A: fixed(n('2')),
        B: fixed(n('-1'), n('2')),
        C: fixed(n('-2')),
        D: fixed(n('4')),
        P: fixed(RAD_ZERO, RAD_ZERO, RAD_ONE),
        Q: fixed(n('2'), RAD_ZERO, RAD_ONE),
        U: fixed(RAD_ZERO, RAD_ZERO, n('2')),
        V: fixed(n('-1'), n('2'), n('2')),
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    const angle = ray('O', 'A', 'B', n('1/5'), -1);
    const binding: RuleBinding = { kind: 'angle.lines', first: ['C', 'D'], second: ['U', 'V'], at: 'O', a: 'A', b: 'B' };
    const memberships: Claim[] = [
      { kind: 'on-line', point: 'O', line: ['C', 'D'] },
      { kind: 'on-line', point: 'A', line: ['C', 'D'] },
    ];
    const parallel: Claim = { kind: 'parallel-directions', first: ['V', 'U'], second: ['B', 'O'] };
    const output = checked(angleLines, snapshot, binding, [...memberships, parallel, angle]);
    expect(output).toEqual([
      {
        kind: 'angle',
        target: { kind: 'lines', first: binding.first, second: binding.second },
        value: { cosSquared: n('1/5'), cosSign: 1 },
      },
    ]);
    expect(holds(snapshot, output[0])).toBe(true);
    expect(angleLines.check(snapshot, binding, [angle])).toBeNull();
    checked(angleLines, snapshot, { ...binding, first: ['P', 'Q'], second: ['U', 'V'] }, [
      { kind: 'equal-directed-segments', first: ['P', 'Q'], second: ['O', 'A'] },
      parallel,
      angle,
    ]);
    checked(angleLines, snapshot, { ...binding, first: ['A', 'O'], second: ['B', 'O'] }, [angle]);
    const carried: Claim = { kind: 'parallel-directions', first: ['P', 'Q'], second: ['C', 'D'] };
    const equality: Claim = { kind: 'equal-directed-segments', first: ['P', 'Q'], second: ['O', 'A'] };
    const alternatives = [equality, carried, ...memberships, parallel, angle];
    const boundBinding: RuleBinding = { ...binding, first: ['P', 'Q'] };
    const bound = [
      ...angleLines.boundDiscovery!.propose(
        { snapshot, facts: alternatives.map((claim) => ({ claim, key: factKey(claim) })), spend: () => true },
        boundBinding,
      ),
    ];
    expect(bound).toHaveLength(2);
    expect(bound.map((proposal) => proposal.premises.length).sort()).toEqual([3, 5]);
    for (const proposal of bound)
      expect(
        angleLines.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((key) => alternatives.find((claim) => factKey(claim) === key)!),
        ),
      ).not.toBeNull();

    checked(angleLines, snapshot, { ...binding, first: ['P', 'Q'] }, [carried, ...memberships, parallel, angle]);
    expect(
      proposals(angleLines, snapshot, [carried, ...memberships, parallel, angle]).some(
        ({ binding: candidate }) => candidate.kind === 'angle.lines' && candidate.first.includes('P') && candidate.second.includes('U'),
      ),
    ).toBe(true);
    for (const proposal of proposals(angleLines, snapshot, [...memberships, parallel, angle]))
      expect(
        angleLines.check(
          snapshot,
          proposal.binding,
          proposal.premises.map((id) => [...memberships, parallel, angle].find((claim) => factKey(claim) === id)!),
        ),
      ).not.toBeNull();
  });
  it('reads parallel/coincident and perpendicular lines without manufacturing ray triangles', () => {
    const snapshot = freezeSnapshot({
      points: {
        O: fixed(RAD_ZERO),
        A: fixed(RAD_ONE),
        B: fixed(n('2')),
        P: fixed(RAD_ZERO, RAD_ONE),
        Q: fixed(RAD_ONE, RAD_ONE),
        R: fixed(RAD_ZERO, RAD_ZERO, RAD_ONE),
        S: fixed(RAD_ZERO, RAD_ONE, RAD_ONE),
      },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    for (const second of [
      ['O', 'B'],
      ['Q', 'P'],
      ['A', 'O'],
    ] as const)
      checked(angleLinesDirections, snapshot, { kind: 'angle.lines-directions', first: ['O', 'A'], second }, [
        { kind: 'parallel-directions', first: second, second: ['A', 'O'] },
      ]);
    const binding: RuleBinding = { kind: 'angle.lines-directions', first: ['O', 'A'], second: ['R', 'S'] };
    expect(
      checked(angleLinesDirections, snapshot, binding, [{ kind: 'orthogonal-directions', first: ['S', 'R'], second: ['A', 'O'] }])[0],
    ).toEqual({
      kind: 'angle',
      target: { kind: 'lines', first: binding.first, second: binding.second },
      value: { cosSquared: RAD_ZERO, cosSign: 0 },
    });
    expect(angleLinesDirections.check(snapshot, binding, [])).toBeNull();
    expect(
      angleLinesDirections.check(snapshot, { ...binding, first: ['O', 'O'] }, [
        { kind: 'orthogonal-directions', first: ['O', 'O'], second: ['R', 'S'] },
      ]),
    ).toBeNull();
  });
  it('derives zero and straight rays from signed shares including external and endpoint positions', () => {
    for (const scale of ['1/7', 'sqrt(2)', '-3'])
      for (const share of ['-4', '-1/17', '0', '1/19', '1/2', '1', '18/17', '4']) {
        const t = n(share);
        const snapshot = freezeSnapshot({
          points: { A: fixed(RAD_ZERO), B: fixed(n(scale)), P: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'B', t } } },
          planes: {},
          sources: {},
          reservedNames: [],
        });
        const division: Claim = { kind: 'division', point: 'P', a: 'A', b: 'B', t };
        const positions = { A: RAD_ZERO, B: RAD_ONE, P: t };
        for (const at of ['A', 'B', 'P'] as const) {
          const [a, b] = (['A', 'B', 'P'] as const).filter((point) => point !== at);
          const sign = radSign(radMul(radSub(positions[a], positions[at]), radSub(positions[b], positions[at])));
          const binding: RuleBinding = { kind: 'angle.rays-directions', at, a, b };
          if (sign) expect(checked(angleRaysDirections, snapshot, binding, [division])).toEqual([ray(at, a, b, RAD_ONE, sign)]);
          else expect(angleRaysDirections.check(snapshot, binding, [division])).toBeNull();
        }
        const enumerated = proposals(angleRaysDirections, snapshot, [division]);
        expect(enumerated).toHaveLength(share === '0' || share === '1' ? 1 : 3);
        for (const proposal of enumerated) expect(angleRaysDirections.check(snapshot, proposal.binding, [division])).not.toBeNull();
      }
  });
  it('requires directed evidence for ray signs, and supports equal/opposite semantic endpoints', () => {
    const snapshot = freezeSnapshot({
      points: { O: fixed(RAD_ZERO), A: fixed(RAD_ONE), B: fixed(RAD_ONE), C: fixed(n('-1')), D: fixed(RAD_ZERO, RAD_ONE) },
      planes: {},
      sources: {},
      reservedNames: [],
    });
    for (const [b, sign, second] of [
      ['B', 1, ['O', 'B']],
      ['C', -1, ['C', 'O']],
    ] as const) {
      const equality: Claim = { kind: 'equal-directed-segments', first: ['O', 'A'], second };
      const binding: RuleBinding = { kind: 'angle.rays-directions', at: 'O', a: 'A', b };
      expect(checked(angleRaysDirections, snapshot, binding, [equality])).toEqual([ray('O', 'A', b, RAD_ONE, sign)]);
      expect(
        angleRaysDirections.check(snapshot, binding, [{ kind: 'parallel-directions', first: ['O', 'A'], second: ['O', b] }]),
      ).toBeNull();
      expect(angleRaysDirections.check(snapshot, binding, [])).toBeNull();
      for (const proposal of proposals(angleRaysDirections, snapshot, [equality]))
        expect(angleRaysDirections.check(snapshot, proposal.binding, [equality])).not.toBeNull();
    }
    checked(angleRaysDirections, snapshot, { kind: 'angle.rays-directions', at: 'O', a: 'A', b: 'A' }, [
      { kind: 'equal-directed-segments', first: ['O', 'A'], second: ['O', 'A'] },
    ]);
    checked(angleRaysDirections, snapshot, { kind: 'angle.rays-directions', at: 'O', a: 'A', b: 'D' }, [
      { kind: 'orthogonal-directions', first: ['A', 'O'], second: ['O', 'D'] },
    ]);
  });
  it('charges indexed enumeration and stops at the first refused charge', () => {
    for (const rule of ANGLE_METRIC_RULES.filter((rule) => rule.id !== 'parallel.on-line')) {
      // The tangent rule reads only angles written with arctg: legs 2 and 3 (tan = 3/2) rather than the half-right angle.
      const { snapshot, sides } =
        rule.id === 'angle.equilateral'
          ? triangle('1', 'sqrt(3)')
          : rule.id === 'angle.right-tangent'
            ? triangle('0', '3')
            : triangle('0', '2');
      const facts: Claim[] = [
        ...sides,
        ray('O', 'A', 'B', RAD_ZERO, 0),
        { kind: 'orthogonal-directions', first: ['O', 'A'], second: ['O', 'B'] },
      ];
      const bindings: readonly RuleBinding[] | undefined =
        rule.id === 'angle.scaled-rays' ? [{ kind: 'angle.scaled-rays', at: 'O', a: 'A', b: 'B', reference: ['O', 'A', 'B'] }] : undefined;
      if (bindings)
        for (const end of ['A', 'B']) facts.push({ kind: 'directed-scale', first: ['O', end], second: ['O', end], scale: RAD_ONE });
      let charged = 0;
      const found = proposals(
        rule,
        snapshot,
        facts,
        () => {
          charged++;
          return true;
        },
        bindings,
      );
      expect(found.length, rule.id).toBeGreaterThan(0);
      expect(charged).toBeGreaterThan(bindings ? 1 : facts.length);
      for (const proposal of found) {
        const premises = proposal.premises.map((id) => facts.find((claim) => factKey(claim) === id)!);
        expect(rule.check(snapshot, proposal.binding, premises)).not.toBeNull();
      }
      for (const cap of [0, 1]) {
        let spent = 0;
        expect(proposals(rule, snapshot, facts, () => ++spent <= cap, bindings)).toEqual([]);
        expect(spent).toBe(cap + 1);
      }
    }
  });
  it('requires both carrier memberships and nonzero directions for affine subcarriers', () => {
    const { snapshot } = triangle();
    const facts: Claim[] = [
      { kind: 'on-line', point: 'X', line: ['O', 'A'] },
      { kind: 'on-line', point: 'A', line: ['O', 'A'] },
    ];
    const binding: RuleBinding = { kind: 'parallel.on-line', first: ['A', 'X'], second: ['O', 'A'] };
    checked(parallelOnLine, snapshot, binding, facts.slice().reverse());
    expect(parallelOnLine.check(snapshot, { ...binding, first: ['X', 'O'] }, facts)).toBeNull();
    expect(parallelOnLine.check(snapshot, binding, [])).toBeNull();
    const found = proposals(parallelOnLine, snapshot, facts);
    expect(found).toHaveLength(1);
    for (const cap of [0, 1, 2]) {
      let spent = 0;
      expect(proposals(parallelOnLine, snapshot, facts, () => ++spent <= cap)).toEqual([]);
      expect(spent).toBe(cap + 1);
    }
  });

  it('preserves all sufficient side-pair alternatives for pedagogical-cost competition', () => {
    const { snapshot, sides } = triangle('0', '3');
    const right: Claim = { kind: 'orthogonal-directions', first: ['O', 'A'], second: ['O', 'B'] };
    const facts = [right, ...sides];
    // The angle at A is written with arctg (tan = 3/2, cos = 2/√13): its two legs are read by `angle.right-tangent`,
    // the two pairs with the hypotenuse stay with `angle.right-ratio`.
    const hypotenuse = proposals(angleRightRatio, snapshot, facts).filter(
      ({ binding }) => binding.kind === 'angle.right-ratio' && binding.at === 'A',
    );
    const legs = proposals(angleRightTangent, snapshot, facts).filter(
      ({ binding }) => binding.kind === 'angle.right-tangent' && binding.at === 'A',
    );
    expect(hypotenuse).toHaveLength(2);
    expect(legs).toHaveLength(1);
    const found = [...hypotenuse, ...legs];
    expect(new Set(found.map(({ premises }) => [...premises].sort().join('\0'))).size).toBe(3);
    for (const proposal of found)
      expect(
        (proposal.binding.kind === 'angle.right-tangent' ? angleRightTangent : angleRightRatio).check(
          snapshot,
          proposal.binding,
          proposal.premises.map((id) => facts.find((claim) => factKey(claim) === id)!),
        )?.outputs,
      ).toEqual([ray('A', 'B', 'O', n('4/13'), 1)]);
    // A previously expensive leg may be omitted even while its fact is in the frontier.
    expect(found.some(({ premises }) => !premises.includes(factKey(sides[0])))).toBe(true);
    for (const order of [facts.slice().reverse(), [facts[2], facts[0], facts[3], facts[1]]])
      expect(
        proposals(angleRightRatio, snapshot, order)
          .map(({ binding, premises }) => JSON.stringify([binding, premises]))
          .sort(),
      ).toEqual(
        proposals(angleRightRatio, snapshot, facts)
          .map(({ binding, premises }) => JSON.stringify([binding, premises]))
          .sort(),
      );
    for (const cap of [0, 1, facts.length]) {
      let spent = 0;
      expect(proposals(angleRightRatio, snapshot, facts, () => ++spent <= cap)).toEqual([]);
      expect(spent).toBe(cap + 1);
    }
  });

  /** Legs `p` and `q` of a right triangle O, A, B with the right angle at O, over integer legs and radical scales. */
  describe('the tangent of an acute angle of a right triangle from its legs', () => {
    const grid = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
    const printedWithArctg = (cosSquared: Rad) => {
      const cosine = radSqrt(cosSquared);
      return !!cosine && angleAnswer('arccos', cosine).tex.includes('operatorname{arctg}');
    };
    it('fires exactly where the answer is written with arctg, with the value the figure has', () => {
      let tangents = 0,
        ratios = 0;
      for (const scale of ['1', 'sqrt(2)', '1/3'])
        for (const p of grid)
          for (const q of grid) {
            const s = n(scale);
            const snapshot = freezeSnapshot({
              points: { O: fixed(RAD_ZERO), A: fixed(radMul(n(p), s)), B: fixed(RAD_ZERO, radMul(n(q), s)) },
              planes: {},
              sources: {},
              reservedNames: [],
            });
            const legs = [metric(['O', 'A'], radSquare(radMul(n(p), s))), metric(['O', 'B'], radSquare(radMul(n(q), s)))];
            const right: Claim = { kind: 'orthogonal-directions', first: ['O', 'A'], second: ['O', 'B'] };
            const facts = [right, ...legs];
            for (const [at, a, b, adjacent, opposite] of [
              ['A', 'B', 'O', p, q],
              ['B', 'A', 'O', q, p],
            ] as const) {
              const expected = radDiv(radSquare(n(adjacent)), radAdd(radSquare(n(adjacent)), radSquare(n(opposite))))!;
              const binding = { kind: 'angle.right-tangent', at, a, b, right: 'O' } as const;
              const answer = angleRightTangent.check(snapshot, binding, [right, ...legs]);
              expect(answer !== null, `${p}:${q} scale ${scale} at ${at}`).toBe(printedWithArctg(expected));
              if (answer) {
                tangents += 1;
                expect(answer.outputs).toEqual([ray(at, a, b, expected, 1)]);
                for (const claim of answer.outputs) expect(holds(snapshot, claim)).toBe(true);
              }
              // Exactly one rule proposes the two legs of this angle.
              const premisesOf = (proposal: { premises: readonly string[] }) => [...proposal.premises].sort().join('\0');
              const legKey = [right, ...legs].map(factKey).sort().join('\0');
              const proposed = [
                ...proposals(angleRightRatio, snapshot, facts).filter(
                  ({ binding }) => binding.kind === 'angle.right-ratio' && binding.at === at,
                ),
                ...proposals(angleRightTangent, snapshot, facts).filter(
                  ({ binding }) => binding.kind === 'angle.right-tangent' && binding.at === at,
                ),
              ].filter((proposal) => premisesOf(proposal) === legKey);
              expect(
                proposed.map(({ binding }) => binding.kind),
                `${p}:${q} scale ${scale} at ${at}`,
              ).toEqual([printedWithArctg(expected) ? 'angle.right-tangent' : 'angle.right-ratio']);
              if (!printedWithArctg(expected)) ratios += 1;
            }
          }
      expect(tangents).toBeGreaterThan(60);
      expect(ratios).toBeGreaterThan(60);
    });
    it('is not a rule for the right angle itself or a table angle', () => {
      const { snapshot, sides } = triangle('0', '2');
      const right: Claim = { kind: 'orthogonal-directions', first: ['O', 'A'], second: ['O', 'B'] };
      expect(
        angleRightTangent.check(snapshot, { kind: 'angle.right-tangent', at: 'A', a: 'B', b: 'O', right: 'O' }, [
          right,
          sides[0],
          sides[1],
        ]),
      ).toBeNull();
      expect(
        angleRightTangent.check(snapshot, { kind: 'angle.right-tangent', at: 'O', a: 'A', b: 'B', right: 'O' }, [
          right,
          sides[0],
          sides[1],
        ]),
      ).toBeNull();
      expect(tangentAnswer(n('1/2'))).toBe(false);
      expect(tangentAnswer(n('4/13'))).toBe(true);
    });
  });
});
