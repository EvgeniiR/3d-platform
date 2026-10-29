/** Native square-pyramid volume and common-homothety partition theorems. */
import { RAD_ONE, radDiv, radEq, radMul, radSign, radSquare, radSub } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, ProofSnapshot, RuleBinding, RuleId, RuleView, Square } from '../claim/types';
import { FIGURE_AUTHORITY } from './figureSources';
import { findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { pyramidPartVertices } from './partVertices';
export { pyramidPartVertices } from './partVertices';
export { pyramidPartOutputs, pyramidPartObligations } from './partSchemas';
import { pyramidPartOutputs, partBindingDependencies } from './partSchemas';
import { incrementalParts } from './incrementalParts';

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && new Set(a).size === a.length && a.every((id) => b.includes(id));
function nativeSquarePyramid(snapshot: ProofSnapshot, apex: string, base: Square) {
  const figure = snapshot.figure;
  return FIGURE_AUTHORITY.validate(snapshot) &&
    figure?.kind === 'regular-pyramid' &&
    figure.base.length === 4 &&
    figure.apex === apex &&
    factKey({ kind: 'convex-polygon', cycle: base }) === factKey({ kind: 'convex-polygon', cycle: figure.base })
    ? figure
    : null;
}
function* requested<K extends RuleId>(view: RuleView, kind: K): Iterable<Extract<RuleBinding, { kind: K }>> {
  const seen = new Set<string>();
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== kind || seen.has(stableKey(binding))) continue;
    seen.add(stableKey(binding));
    yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
export function pyramidCutDivisions(apex: string, base: Square, cut: Square, facts: readonly Claim[]) {
  if (base.length !== 4 || cut.length !== 4 || new Set([apex, ...base, ...cut]).size !== 9) return null;
  const divisions: Extract<Claim, { kind: 'division' }>[] = [];
  const shares = [];
  for (let i = 0; i < 4; i++) {
    const claim = findClaim(facts, 'division', (c) => c.point === cut[i] && sameLine([c.a, c.b], [apex, base[i]]));
    if (!claim) return null;
    const t = claim.a === apex ? claim.t : radSub(RAD_ONE, claim.t);
    if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || (shares[0] && !radEq(shares[0], t))) return null;
    shares.push(t);
    divisions.push(claim);
  }
  return { divisions, share: shares[0] };
}
export const pyramidWholeVolume = makeRule({
  id: 'volume.pyramid-whole',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: pyramidPartOutputs,
    outputKinds: ['polyhedron-volume-sq'],
    reads: ['solid-volume-sq'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 0,
  print: 'inline',
  *bindings(view) {
    yield* requested(view, 'volume.pyramid-whole');
  },
  hypotheses(snapshot, { apex, base }, facts) {
    if (!nativeSquarePyramid(snapshot, apex, base)) return null;
    const measured = findClaim(facts, 'solid-volume-sq', (c) => sameSet(c.vertices, [apex, ...base]) && radSign(c.value) > 0);
    return measured ? [measured] : null;
  },
  conclude(_snapshot, { apex, base }, [measured]) {
    return measured.kind === 'solid-volume-sq'
      ? result({ kind: 'polyhedron-volume-sq', vertices: [apex, ...base], value: measured.value })
      : null;
  },
});
export const pyramidCut = makeRule({
  id: 'volume.pyramid-cut',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: pyramidPartOutputs,
    outputKinds: ['pyramid-partition', 'volume-ratio'],
    reads: ['division'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.pyramid-cut');
  },
  hypotheses(snapshot, { apex, base, cut }, facts) {
    if (!nativeSquarePyramid(snapshot, apex, base)) return null;
    return pyramidCutDivisions(apex, base, cut, facts)?.divisions ?? null;
  },
  conclude(_snapshot, { apex, base, cut }, premises) {
    const evidence = pyramidCutDivisions(apex, base, cut, premises);
    if (!evidence) return null;
    const parts = pyramidPartVertices(apex, base, cut);
    return result(
      { kind: 'pyramid-partition', apex, base, cut },
      { kind: 'volume-ratio', numerator: parts.small, denominator: parts.whole, value: radMul(radSquare(evidence.share), evidence.share) },
    );
  },
});
export const pyramidPartitionRatio = makeRule({
  id: 'volume.pyramid-partition-ratio',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: pyramidPartOutputs,
    outputKinds: ['volume-ratio'],
    reads: ['pyramid-partition', 'volume-ratio'],
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.pyramid-partition-ratio');
  },
  hypotheses(_snapshot, { apex, base, cut, numerator, denominator }, facts) {
    if (
      !['whole', 'small', 'remainder'].includes(numerator) ||
      !['whole', 'small', 'remainder'].includes(denominator) ||
      numerator === denominator ||
      (numerator === 'small' && denominator === 'whole')
    )
      return null;
    const parts = pyramidPartVertices(apex, base, cut);
    const partition: Claim = { kind: 'pyramid-partition', apex, base, cut };
    const proved = findClaim(
      facts,
      'volume-ratio',
      (c) =>
        sameSet(c.numerator, parts.small) &&
        sameSet(c.denominator, parts.whole) &&
        radSign(c.value) > 0 &&
        radSign(radSub(RAD_ONE, c.value)) > 0,
    );
    return proved && facts.some((c) => factKey(c) === factKey(partition)) ? [partition, proved] : null;
  },
  conclude(_snapshot, { apex, base, cut, numerator, denominator }, [, proved]) {
    if (proved.kind !== 'volume-ratio') return null;
    const weights = { whole: RAD_ONE, small: proved.value, remainder: radSub(RAD_ONE, proved.value) },
      parts = pyramidPartVertices(apex, base, cut),
      value = radDiv(weights[numerator], weights[denominator]);
    return value && radSign(value) > 0
      ? result({ kind: 'volume-ratio', numerator: parts[numerator], denominator: parts[denominator], value })
      : null;
  },
});
export const PYRAMID_PART_RULES = [pyramidWholeVolume, pyramidCut, pyramidPartitionRatio];
