/** A native mirror and an invariant section carry a reached lateral point to the opposite side. */
import { RAD_ONE, radEq, radSign, radSub } from '../../math/rad';
import type { Claim, LineRef, Triple } from '../claim/types';
import { pyramidDiameterMirrors } from './figureReflections';
import { validateFigureSource } from './figureSources';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Division = Extract<Claim, { kind: 'division' }>;
type Reflection = ReadonlyMap<string, string>;

function reflectedDivision(first: Division, second: Division, reflection: Reflection): boolean {
  const a = reflection.get(first.a),
    b = reflection.get(first.b);
  if (!a || !b || !sameLine([a, b], [second.a, second.b])) return false;
  return radEq(first.t, a === second.a ? second.t : radSub(RAD_ONE, second.t));
}

/** Noncollinearity of these anchors then makes their plane invariant. */
export function reflectedAnchorShares(
  [fixed, first, second]: Triple,
  reflection: Reflection,
  share: (point: string) => Division | undefined,
): readonly Division[] | null {
  const fixedShare = share(fixed),
    firstShare = share(first),
    secondShare = share(second);
  if (reflection.get(fixed) !== fixed && (!fixedShare || !reflectedDivision(fixedShare, fixedShare, reflection))) return null;
  if (!firstShare || !secondShare || !reflectedDivision(firstShare, secondShare, reflection)) return null;
  return reflection.get(fixed) === fixed ? [firstShare, secondShare] : [fixedShare!, firstShare, secondShare];
}

function sectionPoint(point: string, plane: string): Claim {
  return { kind: 'in-plane', point, plane };
}

function lateralShare(facts: readonly Claim[], point: string, edge: LineRef) {
  return findClaim(facts, 'division', (claim) => claim.point === point && sameLine([claim.a, claim.b], edge));
}

export const pyramidReflectedCut = makeRule({
  id: 'section.pyramid-reflected-cut',
  family: 'stereometry',
  chapter: 'perpendicularity',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'section.pyramid-reflected-cut') yield binding;
    }
  },
  hypotheses(snapshot, { mirror, plane, anchors, pair, original, point }, facts) {
    const [apex, first, second] = mirror;
    const reflection = pyramidDiameterMirrors(validateFigureSource(snapshot)).find(
      ({ plane: [vertex, a, b] }) => vertex === apex && sameLine([a, b], [first, second]),
    );
    if (!reflection || reflection.lateralImages.get(pair[0])?.vertex !== pair[1] || new Set([...anchors, original, point]).size !== 5)
      return null;
    const shares = reflectedAnchorShares(anchors, reflection.images, (id) => findClaim(facts, 'division', (claim) => claim.point === id));
    const cut = lateralShare(facts, original, [apex, pair[0]]);
    if (!shares || !cut || radSign(cut.t) <= 0 || radSign(radSub(RAD_ONE, cut.t)) <= 0) return null;
    return [
      { kind: 'regular-polygon', cycle: reflection.base },
      { kind: 'noncollinear', triangle: anchors },
      ...anchors.map((id) => sectionPoint(id, plane)),
      ...shares,
      sectionPoint(original, plane),
      cut,
      { kind: 'on-line', point, line: [mirror[0], pair[1]] },
      { kind: 'parallel-directions', first: [original, point], second: pair },
    ];
  },
  conclude(_snapshot, { mirror, plane, pair, original, point }, facts) {
    const [apex] = mirror;
    const cut = lateralShare(facts, original, [apex, pair[0]])!;
    const t = cut.a === apex ? cut.t : radSub(RAD_ONE, cut.t);
    // The normal through the original point meets its reflected lateral edge only at the reflected point.
    return result({ kind: 'division', point, a: apex, b: pair[1], t }, sectionPoint(point, plane));
  },
});
