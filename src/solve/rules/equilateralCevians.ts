/** Corresponding cevians of equilateral triangles on a common side have the same length. */
import { RAD_ONE, radAdd, radEq, radFromRat, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { definitionWitnesses } from '../definitions/declarations';
import { structuralIndex } from '../planning/structure';
import { equilateralTriangle } from '../planning/structure/shapes';
import { canonicalLine } from '../claim/identity';
import type { ProofSnapshot, PointId } from '../claim/types';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { theoremLength } from './theoremDeclaration';

const HALF = radFromRat(rat(1, 2));

export function noncentralDivision(snapshot: ProofSnapshot, point: PointId) {
  const record = snapshot.points[point];
  if (record?.origin !== 'given') return;
  const cut = definitionWitnesses(point, record.definition).find((claim) => claim.kind === 'division');
  return cut && radSign(cut.t) > 0 && radSign(radSub(RAD_ONE, cut.t)) > 0 && !radEq(cut.t, HALF) ? cut : undefined;
}

export const metricEquilateralCevians = makeRule({
  id: 'metric.equilateral-cevians',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 2,
  print: 'step',
  backwardKinds: ['length-sq'],
  theorem: {
    backwardEarly: true,
    outputKinds: ['length-sq'],
    outputs: ({ point, apexes }) => apexes.map((apex) => theoremLength(point, apex)),
    dependencies: ({ point, base, apexes }) => ({ points: [point, ...base, ...apexes], planes: [] }),
  },
  *backward(view) {
    if (view.goal.kind !== 'length-sq') return;
    const segment = view.goal.segment;
    for (const point of segment) {
      if (!view.spend()) return;
      const cut = noncentralDivision(view.snapshot, point);
      if (!cut) continue;
      const vertex = segment.find((end) => end !== point)!;
      const index = structuralIndex(view.snapshot);
      const { a, b } = cut;
      if (!equilateralTriangle(index, [a, b, vertex])) continue;
      for (const other of index.domain) {
        if (!view.spend()) return;
        if (other === point || other === vertex || !equilateralTriangle(index, [a, b, other])) continue;
        const apexes = canonicalLine([vertex, other]);
        yield {
          binding: { kind: 'metric.equilateral-cevians', point, base: [a, b], apexes },
          premises: [cut, theoremLength(a, b), ...apexes.flatMap((apex) => [theoremLength(a, apex), theoremLength(b, apex)])],
          conditions: [],
        };
      }
    }
  },
  *bindings() {},
  hypotheses(_snapshot, { point, base: [a, b], apexes }, facts) {
    if (new Set([point, a, b, ...apexes]).size !== 5) return null;
    const cut = findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], [a, b]));
    if (!cut || radSign(cut.t) <= 0 || radSign(radSub(RAD_ONE, cut.t)) <= 0) return null;
    const measured = (first: string, second: string) =>
      findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, [first, second]) && radSign(claim.value) > 0);
    const base = measured(a, b);
    if (!base) return null;
    const sides = apexes.flatMap((apex) => [measured(a, apex), measured(b, apex)]);
    if (sides.some((side) => !side || !radEq(side.value, base.value))) return null;
    return [cut, base, ...sides.map((side) => side!)];
  },
  conclude(_snapshot, { point, base: [a], apexes }, [cut, base]) {
    if (cut.kind !== 'division' || base.kind !== 'length-sq') return null;
    const t = a === cut.a ? cut.t : radSub(RAD_ONE, cut.t);
    // The included angle is 60 degrees, so the cosine term is t times the square of the side.
    const squared = radMul(base.value, radSub(radAdd(RAD_ONE, radSquare(t)), t));
    return result(...apexes.map((apex) => theoremLength(point, apex, squared)));
  },
});
