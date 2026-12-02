/** The regular-pyramid altitude triangle uses intrinsic measures, without constructing its side foot. */
import { radEq, radMul, radMulRat, radSign, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import { planeTriple } from '../claim/planes';
import type { Claim, ProofSnapshot } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

/** Squared inradius / squared side, from the equilateral median, square and equilateral hexagon fan. */
export function pyramidInradiusFactor(n: number) {
  return n === 3 ? rat(1, 12) : n === 4 ? rat(1, 4) : n === 6 ? rat(3, 4) : null;
}
function native(snapshot: ProofSnapshot, apex: string, base: string) {
  const figure = validateFigureSource(snapshot),
    triple = planeTriple(snapshot, base);
  return figure?.kind === 'regular-pyramid' &&
    figure.mode === 'side-apothem' &&
    figure.apex === apex &&
    pyramidInradiusFactor(figure.base.length) &&
    triple?.every((point) => figure.base.includes(point))
    ? figure
    : null;
}
export const pyramidApothemHeight = makeRule({
  id: 'pyramid.apothem-height',
  theorem: {
    outputKinds: ['length-sq'],
    backwardEarly: true,
    forwardFacts: true,
    outputs: (binding) => [{ kind: 'length-sq', segment: line(binding.apex, binding.centre) }],
    dependencies: (binding) => ({ points: [binding.apex, binding.centre], planes: [binding.base] }),
    reads: ['regular-polygon', 'polygon-centre', 'line-perp-plane', 'length-sq'],
    *inverse(view) {
      const snapshot = view.snapshot(),
        f = snapshot.figure,
        goal = view.goal;
      if (
        goal.kind !== 'length-sq' ||
        f?.kind !== 'regular-pyramid' ||
        f.mode !== 'side-apothem' ||
        !goal.segment.includes(f.apex) ||
        !pyramidInradiusFactor(f.base.length)
      )
        return;
      const centre = goal.segment.find((point) => point !== f.apex);
      if (!centre || !holds(snapshot, { kind: 'polygon-centre', point: centre, cycle: f.base })) return;
      while (!view.spend()) yield { kind: 'checkpoint' };
      yield {
        kind: 'row',
        obligation: {
          binding: { kind: 'pyramid.apothem-height', apex: f.apex, centre, base: f.basePlane },
          premises: [
            { kind: 'regular-polygon', cycle: f.base },
            { kind: 'polygon-centre', point: centre, cycle: f.base },
            { kind: 'line-perp-plane', line: line(f.apex, centre), plane: f.basePlane },
            { kind: 'length-sq', segment: line(f.base[0], f.base[1]) },
          ],
          conditions: [],
        },
      };
    },
  },
  family: 'planimetry',
  chapter: 'perpendicularity',
  // Preserve the price of the inradius + Pythagoras chain and its textbook side-foot construction.
  cost: 4,
  print: 'step',
  *bindings(view) {
    const f = view.snapshot.figure;
    if (f?.kind !== 'regular-pyramid' || f.mode !== 'side-apothem' || !pyramidInradiusFactor(f.base.length)) return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (
        claim.kind === 'polygon-centre' &&
        factKey({ kind: 'regular-polygon', cycle: claim.cycle }) === factKey({ kind: 'regular-polygon', cycle: f.base })
      )
        for (const base of Object.keys(view.snapshot.planes)) {
          if (!view.spend()) return;
          yield { kind: 'pyramid.apothem-height', apex: f.apex, centre: claim.point, base };
        }
    }
  },
  hypotheses(snapshot, binding, facts) {
    const f = native(snapshot, binding.apex, binding.base);
    if (!f) return null;
    const regular = findClaim(facts, 'regular-polygon', (c) => factKey(c) === factKey({ kind: 'regular-polygon', cycle: f.base })),
      centre = findClaim(
        facts,
        'polygon-centre',
        (c) =>
          c.point === binding.centre &&
          factKey({ kind: 'regular-polygon', cycle: c.cycle }) === factKey({ kind: 'regular-polygon', cycle: f.base }),
      ),
      perpendicular = findClaim(facts, 'line-perp-plane', (c) => c.plane === binding.base && sameLine(c.line, [f.apex, binding.centre])),
      side = findClaim(
        facts,
        'length-sq',
        (c) => sameLine(c.segment, [f.base[0], f.base[1]]) && radSign(c.value) > 0 && radEq(c.value, radMul(f.side, f.side)),
      );
    return regular && centre && perpendicular && side ? [regular, centre, perpendicular, side] : null;
  },
  conclude(snapshot, binding, premises) {
    const f = native(snapshot, binding.apex, binding.base),
      side = premises[3];
    if (!f || side?.kind !== 'length-sq') return null;
    const value = radSub(radMul(f.apothem, f.apothem), radMulRat(side.value, pyramidInradiusFactor(f.base.length)!));
    return radSign(value) > 0 ? result({ kind: 'length-sq', segment: line(binding.apex, binding.centre), value } satisfies Claim) : null;
  },
});
