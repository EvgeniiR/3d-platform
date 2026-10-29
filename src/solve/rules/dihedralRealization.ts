/** Positive directed transports preserve the requested semantic half-planes. */
import { RAD_ZERO, radSign } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, LineRef, RuleView } from '../claim/types';
import { direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { directedScaleValue } from './sectionRatios';

type Directed = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>;
type Foot = Extract<Claim, { kind: 'foot-line' }>;
const identical = (first: LineRef, second: LineRef) => first[0] === second[0] && first[1] === second[1];
const positive = (claim: Directed, first: LineRef, second: LineRef) => {
  const value = directedScaleValue(claim, first, second);
  return value !== null && radSign(value) > 0;
};
const unique = (claims: readonly Claim[]) => [...new Map(claims.map((claim) => [factKey(claim), claim])).values()];
const footClaim = (point: string, line: LineRef, foot: string): Claim => ({ kind: 'foot-line', point, line, foot });
function relation(facts: readonly Claim[], first: LineRef, second: LineRef): Directed | undefined {
  return facts.find(
    (claim): claim is Directed =>
      (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') && positive(claim, first, second),
  );
}
function* realizations(view: RuleView, feet: readonly Foot[], relations: readonly Directed[], edge: LineRef, at: string, ray: string) {
  for (const foot of feet) {
    if (!view.spend()) return;
    if (!sameLine(foot.line, edge)) continue;
    if (identical([at, ray], [foot.foot, foot.point])) {
      yield foot;
      continue;
    }
    for (const claim of relations) {
      if (!view.spend()) return;
      if (positive(claim, [at, ray], [foot.foot, foot.point])) {
        yield foot;
        break;
      }
    }
  }
}

export const angleDihedralRealization = makeRule({
  id: 'angle.dihedral-realization',
  theorem: {
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'dihedral', edge: binding.edge, first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({
      points: [
        ...binding.edge,
        binding.first,
        binding.second,
        binding.firstFoot,
        binding.secondFoot,
        binding.at,
        binding.firstRay,
        binding.secondRay,
      ],
      planes: [],
    }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const feet: Foot[] = [],
      relations: Directed[] = [],
      members: Extract<Claim, { kind: 'on-line' }>[] = [],
      angles: Extract<Claim, { kind: 'angle' }>[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'foot-line') feet.push(claim);
      if (claim.kind === 'on-line') members.push(claim);
      if (claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments') relations.push(claim);
      if (claim.kind === 'angle' && claim.target.kind === 'rays') angles.push(claim);
    }
    for (const measured of angles) {
      if (measured.target.kind !== 'rays') continue;
      const { at } = measured.target;
      for (const member of members) {
        if (!view.spend()) return;
        if (member.point !== at) continue;
        for (const [firstRay, secondRay] of [
          [measured.target.first, measured.target.second],
          [measured.target.second, measured.target.first],
        ])
          for (const first of realizations(view, feet, relations, member.line, at, firstRay))
            for (const second of realizations(view, feet, relations, member.line, at, secondRay)) {
              if (!view.spend()) return;
              yield {
                kind: 'angle.dihedral-realization',
                edge: member.line,
                first: first.point,
                second: second.point,
                firstFoot: first.foot,
                secondFoot: second.foot,
                at,
                firstRay,
                secondRay,
              };
            }
      }
    }
  },
  hypotheses(snapshot, b, facts) {
    const carriers: readonly LineRef[] = [
      b.edge,
      [b.firstFoot, b.first],
      [b.secondFoot, b.second],
      [b.at, b.firstRay],
      [b.at, b.secondRay],
    ];
    if (!carriers.every((carrier) => direction(snapshot, carrier))) return null;
    const target = { kind: 'rays' as const, at: b.at, first: b.firstRay, second: b.secondRay };
    const key = factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
    const measured = findClaim(facts, 'angle', (claim) => factKey({ ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } }) === key);
    if (!measured) return null;
    const relations: Directed[] = [];
    for (const [first, second] of [
      [
        [b.at, b.firstRay],
        [b.firstFoot, b.first],
      ],
      [
        [b.at, b.secondRay],
        [b.secondFoot, b.second],
      ],
    ] as const) {
      if (identical(first, second)) continue;
      const actual = relation(facts, first, second);
      if (!actual) return null;
      relations.push(actual);
    }
    return unique([
      footClaim(b.first, b.edge, b.firstFoot),
      footClaim(b.second, b.edge, b.secondFoot),
      { kind: 'on-line', point: b.at, line: b.edge },
      ...relations,
      measured,
    ]);
  },
  conclude(_snapshot, { edge, first, second }, premises) {
    const measured = premises.at(-1)!;
    return measured.kind === 'angle'
      ? result({ kind: 'angle', target: { kind: 'dihedral', edge, first, second }, value: measured.value })
      : null;
  },
});
