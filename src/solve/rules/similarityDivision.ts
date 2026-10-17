import type { Claim, LineRef } from '../claim/types';
import { RAD_ONE, radEq, radIsZero, radMul, radSub, type Rad } from '../../math/rad';
import { vCross, vIsZero } from '../../math/vec3';
import { direction, findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

type Division = Extract<Claim, { kind: 'division' }>;
const onSide = (claim: Division, point: string, a: string, b: string): boolean =>
  claim.point === point && ((claim.a === a && claim.b === b) || (claim.a === b && claim.b === a));
/** The directed share a division takes from `a`, whichever way its claim is written. */
const shareFrom = (claim: Division, a: string): Rad => (claim.a === a ? claim.t : radSub(RAD_ONE, claim.t));

/**
 * Similar triangles AMH and ABF: M on AB and H on AF at the same directed share t from A give
 * MH parallel to BF and MH = |t| BF. For t > 0 the triangles share the angle at A, for t < 0 the angles at
 * A are vertical; either way the proportional sides meet at the same angle.
 */
export const similarityParallelDivision = makeRule({
  id: 'similarity.parallel-division',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const divisions: Division[] = [];
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'division') divisions.push(claim);
    }
    for (const first of divisions)
      for (const second of divisions) {
        if (first.point >= second.point) continue;
        for (const vertex of [first.a, first.b]) {
          if (!view.spend()) return;
          if (vertex !== second.a && vertex !== second.b) continue;
          const b = first.a === vertex ? first.b : first.a,
            f = second.a === vertex ? second.b : second.a;
          if (b === f || !radEq(shareFrom(first, vertex), shareFrom(second, vertex))) continue;
          yield { kind: 'similarity.parallel-division', vertex, first: b, second: f, point: first.point, image: second.point };
          yield { kind: 'similarity.parallel-division', vertex, first: f, second: b, point: second.point, image: first.point };
        }
      }
  },
  bound: {
    domain: (_view, binding) => new Set([binding.vertex, binding.first, binding.second, binding.point, binding.image]).size === 5,
    *select(view, binding) {
      for (const point of view.matching('division', (claim) => onSide(claim, binding.point, binding.vertex, binding.first))) {
        const t = shareFrom(point, binding.vertex);
        for (const image of view.matching(
          'division',
          (claim) => onSide(claim, binding.image, binding.vertex, binding.second) && radEq(shareFrom(claim, binding.vertex), t),
        ))
          for (const length of view.matching('length-sq', (claim) => sameLine(claim.segment, line(binding.first, binding.second)))) {
            if (!view.spend()) return;
            yield [point, image, length];
          }
      }
    },
  },
  hypotheses(snapshot, binding, facts) {
    const { vertex, first, second, point, image } = binding;
    if (new Set([vertex, first, second, point, image]).size !== 5) return null;
    const along = direction(snapshot, [vertex, first]),
      across = direction(snapshot, [vertex, second]);
    if (!along || !across || vIsZero(vCross(along, across))) return null;
    const m = findClaim(facts, 'division', (claim) => onSide(claim, point, vertex, first));
    const h = findClaim(facts, 'division', (claim) => onSide(claim, image, vertex, second));
    const base = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, line(first, second)));
    if (!m || !h || !base || !radEq(shareFrom(m, vertex), shareFrom(h, vertex)) || radIsZero(shareFrom(m, vertex))) return null;
    return [m, h, base];
  },
  conclude(_snapshot, binding, premises) {
    const [m, , base] = premises;
    if (m.kind !== 'division' || base.kind !== 'length-sq') return null;
    const t = shareFrom(m, binding.vertex);
    const segment: LineRef = line(binding.point, binding.image);
    return result(
      { kind: 'parallel-directions', first: segment, second: line(binding.first, binding.second) },
      { kind: 'length-sq', segment, value: radMul(radMul(t, t), base.value) },
    );
  },
});
