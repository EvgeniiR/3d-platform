/** The normal projection of a divided lateral edge meets the median of an equilateral base. */
import { RAD_ONE, radAdd, radEq, radFromRat, radMul, radMulRat, radSign, radSquare, radSub } from '../../math/rad';
import { rat } from '../../math/rational';
import { factKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding } from '../claim/types';
import { validateFigureSource } from './figureSources';
import { findClaim, line, makeRule, result, sameLine } from './pilotIncidence';
import { theoremLength } from './theoremDeclaration';

type Binding = Extract<RuleBinding, { kind: 'pyramid.projected-median-length' }>;
type Division = Extract<Claim, { kind: 'division' }>;
const half = radFromRat(rat(1, 2));
const twoThirds = radFromRat(rat(2, 3));
const from = (division: Division, start: string) => (division.a === start ? division.t : radSub(RAD_ONE, division.t));

function source(snapshot: ProofSnapshot, binding: Binding) {
  const figure = validateFigureSource(snapshot);
  if (figure?.kind !== 'regular-pyramid' || figure.mode !== 'side-height' || figure.apex !== binding.apex || figure.base.length !== 3)
    return null;
  const vertices = [binding.vertex, ...binding.side];
  if (new Set(vertices).size !== 3 || !vertices.every((vertex) => figure.base.includes(vertex))) return null;
  return figure;
}

export const pyramidProjectedMedianLength = makeRule({
  id: 'pyramid.projected-median-length',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 3,
  print: 'step',
  theorem: { outputKinds: ['length-sq'], outputs: (b: Binding) => [theoremLength(b.point, b.midpoint)] },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'pyramid.projected-median-length') yield binding;
    }
  },
  hypotheses(snapshot, b: Binding, facts) {
    const figure = source(snapshot, b);
    if (!figure || new Set([b.apex, b.vertex, ...b.side, b.point, b.centre, b.midpoint, b.projection]).size !== 8) return null;
    const division = (point: string, a: string, b: string) =>
      findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], [a, b]));
    const middle = division(b.midpoint, ...b.side);
    const centre = division(b.centre, b.vertex, b.midpoint);
    const cut = division(b.point, b.vertex, b.apex);
    const projected = division(b.projection, b.vertex, b.centre);
    const side = findClaim(facts, 'length-sq', (claim) => sameLine(claim.segment, b.side) && radEq(claim.value, radSquare(figure.side)));
    const base = findClaim(
      facts,
      'regular-polygon',
      (claim) => factKey(claim) === factKey({ kind: 'regular-polygon', cycle: figure.base }),
    );
    if (!base || !middle || !centre || !cut || !projected || !side || !radEq(middle.t, half) || !radEq(from(centre, b.vertex), twoThirds))
      return null;
    const t = from(cut, b.vertex);
    return radSign(t) > 0 && radSign(radSub(RAD_ONE, t)) > 0 && radEq(t, from(projected, b.vertex))
      ? [base, middle, centre, cut, projected, side]
      : null;
  },
  conclude(snapshot, b, premises) {
    const figure = source(snapshot, b);
    const [, , , cut, , side] = premises;
    if (!figure || cut.kind !== 'division' || side.kind !== 'length-sq') return null;
    const t = from(cut, b.vertex);
    const rise = radMul(t, figure.height);
    const runShare = radSub(RAD_ONE, radMul(twoThirds, t));
    const medianSquare = radMulRat(side.value, rat(3, 4));
    const runSquare = radMul(radSquare(runShare), medianSquare);
    return result({ kind: 'length-sq', segment: line(b.point, b.midpoint), value: radAdd(radSquare(rise), runSquare) });
  },
});
