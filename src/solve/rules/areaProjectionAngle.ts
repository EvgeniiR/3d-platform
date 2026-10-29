import { incrementalAngleRoots } from './incrementalAngles';
/** The inverse triangle projection theorem consumes two independently established areas. */
import { RAD_ONE, radDiv, radSign, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding, Triple } from '../claim/types';
import { boundPremises, findClaim, makeRule, planeNormal, result } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'angle.area-projection' }>;
const sameTriangle = (first: Triple, second: Triple) => first.every((point) => second.includes(point));
const valid = (triangle: Triple) => triangle.length === 3 && new Set(triangle).size === 3;
export const angleAreaProjection = makeRule({
  id: 'angle.area-projection',
  theorem: {
    inverse: incrementalAngleRoots,
    outputs: (binding) => {
      return [{ kind: 'angle', target: { kind: 'planes', first: binding.first, second: binding.second } }];
    },
    dependencies: (binding) => ({ points: [...binding.triangle, ...binding.projected], planes: [binding.first, binding.second] }),
  },
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  bound: {
    domain: ({ snapshot }, b) =>
      b.first !== b.second &&
      valid(b.triangle) &&
      valid(b.projected) &&
      !!planeNormal(snapshot, b.first) &&
      !!planeNormal(snapshot, b.second),
    *select(view, b) {
      const placements: Claim[] = [];
      b.triangle.forEach((point, at) => {
        const foot = b.projected[at];
        placements.push(
          { kind: 'in-plane', point, plane: b.first },
          { kind: 'in-plane', point: foot, plane: b.second },
          point === foot ? { kind: 'in-plane', point, plane: b.second } : { kind: 'foot-plane', point, foot, plane: b.second },
        );
      });
      const members = boundPremises(view, [...new Map(placements.map((claim) => [factKey(claim), claim])).values()]);
      if (!members) return;
      for (const source of view.matching(
        'triangle-area-sq',
        (claim) => sameTriangle(claim.triangle, b.triangle) && radSign(claim.value) > 0,
      ))
        for (const projected of view.matching(
          'triangle-area-sq',
          (claim) => sameTriangle(claim.triangle, b.projected) && radSign(claim.value) > 0,
        ))
          yield [source, projected, ...members];
    },
  },
  *bindings(view) {
    // Only retained plane triples and established vertexwise correspondences form candidates.
    for (const [first, source] of Object.entries(view.snapshot.planes)) {
      if (!view.spend()) return;
      if (!('triple' in source)) continue;
      for (const [second, target] of Object.entries(view.snapshot.planes)) {
        if (!view.spend()) return;
        if (first === second || !('triple' in target)) continue;
        const feet: string[][] = [[], [], []];
        for (const { claim } of view.facts) {
          if (!view.spend()) return;
          source.triple.forEach((point, at) => {
            if (claim.kind === 'foot-plane' && claim.point === point && claim.plane === second) feet[at].push(claim.foot);
            if (claim.kind === 'in-plane' && claim.point === point && claim.plane === second) feet[at].push(point);
          });
        }
        for (const a of feet[0])
          for (const b of feet[1])
            for (const c of feet[2]) {
              if (!view.spend()) return;
              yield { kind: 'angle.area-projection', first, second, triangle: source.triple, projected: [a, b, c] };
            }
      }
    }
  },
  hypotheses(snapshot, b: Binding, facts) {
    if (
      b.first === b.second ||
      !valid(b.triangle) ||
      !valid(b.projected) ||
      !planeNormal(snapshot, b.first) ||
      !planeNormal(snapshot, b.second)
    )
      return null;
    const source = findClaim(facts, 'triangle-area-sq', (claim) => sameTriangle(claim.triangle, b.triangle) && radSign(claim.value) > 0),
      projected = findClaim(facts, 'triangle-area-sq', (claim) => sameTriangle(claim.triangle, b.projected) && radSign(claim.value) > 0);
    if (!source || !projected) return null;
    const premises: Claim[] = [source, projected];
    b.triangle.forEach((point, at) => {
      const foot = b.projected[at];
      premises.push(
        { kind: 'in-plane', point, plane: b.first },
        { kind: 'in-plane', point: foot, plane: b.second },
        point === foot ? { kind: 'in-plane', point, plane: b.second } : { kind: 'foot-plane', point, foot, plane: b.second },
      );
    });
    return [...new Map(premises.map((claim) => [factKey(claim), claim])).values()];
  },
  conclude(_snapshot, b, premises) {
    const [source, projected] = premises;
    if (
      source.kind !== 'triangle-area-sq' ||
      projected.kind !== 'triangle-area-sq' ||
      radSign(source.value) <= 0 ||
      radSign(projected.value) <= 0
    )
      return null;
    const cosSquared = radDiv(projected.value, source.value);
    return cosSquared && radSign(radSub(RAD_ONE, cosSquared)) >= 0
      ? result({ kind: 'angle', target: { kind: 'planes', first: b.first, second: b.second }, value: { cosSquared, cosSign: 1 } })
      : null;
  },
});
