/** A stated apothem belongs to a proved midpoint of a native side, never to a coordinate alias. */
import { factKey } from '../claim/identity';
import type { ProofSnapshot } from '../claim/types';
import { radEq, radFromRat, radMul } from '../../math/rad';
import { rat } from '../../math/rational';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';

const HALF = radFromRat(rat(1, 2));
function native(snapshot: ProofSnapshot, apex: string, side: readonly [string, string]) {
  const figure = validateFigureSource(snapshot);
  return figure?.kind === 'regular-pyramid' &&
    figure.mode === 'side-apothem' &&
    figure.apex === apex &&
    figure.base.some((point, at) => sameLine(side, [point, figure.base[(at + 1) % figure.base.length]]))
    ? figure
    : null;
}
export const pyramidStatedApothem = makeRule({
  id: 'pyramid.stated-apothem',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const figure = view.snapshot.figure;
    if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-apothem') return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'division' && radEq(claim.t, HALF))
        yield { kind: 'pyramid.stated-apothem', apex: figure.apex, midpoint: claim.point, side: line(claim.a, claim.b) };
    }
  },
  hypotheses(snapshot, binding, facts) {
    const figure = native(snapshot, binding.apex, binding.side);
    if (!figure) return null;
    const division = findClaim(
      facts,
      'division',
      (claim) => claim.point === binding.midpoint && radEq(claim.t, HALF) && sameLine([claim.a, claim.b], binding.side),
    );
    const base = findClaim(
      facts,
      'regular-polygon',
      (claim) => factKey(claim) === factKey({ kind: 'regular-polygon', cycle: figure.base }),
    );
    return division && base ? [base, division] : null;
  },
  conclude(snapshot, binding) {
    const figure = native(snapshot, binding.apex, binding.side);
    return figure
      ? result({ kind: 'length-sq', segment: line(binding.apex, binding.midpoint), value: radMul(figure.apothem, figure.apothem) })
      : null;
  },
});
