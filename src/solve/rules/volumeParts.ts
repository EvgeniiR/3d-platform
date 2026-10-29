/** Closed common-apex partition theorems over actual premises, never hull-derived metrics. */
import { RAD_ONE, radDiv, radMul, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { factKey, stableKey } from '../claim/identity';
import type { Claim, RuleBinding, RuleId, RuleRegistry, RuleView, Tetra, Triple } from '../claim/types';
import { existence, findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { volumePartVertices } from './partVertices';
export { volumePartVertices } from './partVertices';
export { volumePartOutputs, volumeCutDefinitionPremises, volumePartObligations } from './partSchemas';
import { volumePartOutputs, partBindingDependencies } from './partSchemas';
import { definitionEvidenceKinds } from '../definitions/declarations';
import { incrementalParts } from './incrementalParts';

const validVertices = (vertices: readonly string[]) =>
  vertices.length >= 4 &&
  vertices.length <= 40 &&
  vertices.every((id) => typeof id === 'string' && id.length > 0) &&
  new Set(vertices).size === vertices.length;
const sameSet = (a: readonly string[], b: readonly string[]) =>
  validVertices(a) && validVertices(b) && a.length === b.length && a.every((id) => b.includes(id));
const validCut = (tetra: Tetra, cut: Triple) => tetra.length === 4 && cut.length === 3 && validVertices([...tetra, ...cut]);
const partition = (tetra: Tetra, cut: Triple): Claim => ({ kind: 'tetrahedron-partition', tetra, cut });
const ratio = (numerator: readonly string[], denominator: readonly string[], value: Rad): Claim => ({
  kind: 'volume-ratio',
  numerator,
  denominator,
  value,
});
const selectedVolume = (vertices: readonly string[], value: Rad): Claim => ({ kind: 'polyhedron-volume-sq', vertices, value });
function* requested<K extends RuleId>(view: RuleView, kind: K): Iterable<Extract<RuleBinding, { kind: K }>> {
  const seen = new Set<string>();
  for (const binding of view.requestedBindings ?? []) {
    if (!view.spend()) return;
    if (binding.kind !== kind) continue;
    const key = stableKey(binding);
    if (seen.has(key)) continue;
    seen.add(key);
    yield binding as Extract<RuleBinding, { kind: K }>;
  }
}
export function volumeCutDivisions(tetra: Tetra, cut: Triple, facts: readonly Claim[]) {
  if (!validCut(tetra, cut)) return null;
  const divisions: Extract<Claim, { kind: 'division' }>[] = [];
  const shares: Rad[] = [];
  for (let i = 0; i < 3; i++) {
    const claim = findClaim(facts, 'division', (claim) => claim.point === cut[i] && sameLine([claim.a, claim.b], [tetra[0], tetra[i + 1]]));
    if (!claim) return null;
    const t = claim.a === tetra[0] ? claim.t : radSub(RAD_ONE, claim.t);
    if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) return null;
    divisions.push(claim);
    shares.push(t);
  }
  return { divisions, shares };
}

export const volumeSelectedTetrahedron = makeRule({
  id: 'volume.selected-tetrahedron',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: volumePartOutputs,
    outputKinds: ['polyhedron-volume-sq'],
    reads: ['tetra-volume-sq'],
  },
  family: 'strategy',
  chapter: 'volumes',
  cost: 0,
  *bindings(view) {
    yield* requested(view, 'volume.selected-tetrahedron');
  },
  hypotheses(_snapshot, { tetra }, facts) {
    if (tetra.length !== 4 || !validVertices(tetra)) return null;
    const measured = findClaim(facts, 'tetra-volume-sq', (claim) => sameSet(tetra, claim.tetra) && radSign(claim.value) > 0);
    return measured ? [measured] : null;
  },
  conclude(_snapshot, { tetra }, [measured]) {
    return measured.kind === 'tetra-volume-sq' ? result(selectedVolume(tetra, measured.value)) : null;
  },
});
export const volumeTetrahedronCut = makeRule({
  id: 'volume.tetrahedron-cut',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: volumePartOutputs,
    outputKinds: ['tetrahedron-partition', 'volume-ratio'],
    reads: ['division'],
  },
  family: 'stereometry',
  chapter: 'volumes',
  cost: 3,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.tetrahedron-cut');
  },
  hypotheses(_snapshot, { tetra, cut }, facts) {
    return volumeCutDivisions(tetra, cut, facts)?.divisions ?? null;
  },
  conclude(_snapshot, { tetra, cut }, premises) {
    const divisions = volumeCutDivisions(tetra, cut, premises);
    if (!divisions) return null;
    const vertices = volumePartVertices(tetra, cut),
      value = divisions.shares.reduce(radMul, RAD_ONE);
    return result(partition(tetra, cut), ratio(vertices.small, vertices.whole, value));
  },
});
export const volumePartitionRatio = makeRule({
  id: 'volume.partition-ratio',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: volumePartOutputs,
    outputKinds: ['volume-ratio'],
    reads: ['tetrahedron-partition', 'volume-ratio'],
  },
  family: 'formula',
  chapter: 'volumes',
  cost: 1,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.partition-ratio');
  },
  hypotheses(_snapshot, { tetra, cut, numerator, denominator }, facts) {
    if (
      !validCut(tetra, cut) ||
      !['whole', 'small', 'remainder'].includes(numerator) ||
      !['whole', 'small', 'remainder'].includes(denominator) ||
      numerator === denominator ||
      (numerator === 'small' && denominator === 'whole')
    )
      return null;
    const vertices = volumePartVertices(tetra, cut);
    const proved = findClaim(
      facts,
      'volume-ratio',
      (claim) =>
        sameSet(claim.numerator, vertices.small) &&
        sameSet(claim.denominator, vertices.whole) &&
        radSign(claim.value) > 0 &&
        radSign(radSub(RAD_ONE, claim.value)) > 0,
    );
    return proved ? [partition(tetra, cut), proved] : null;
  },
  conclude(_snapshot, { tetra, cut, numerator, denominator }, premises) {
    const proved = premises[1];
    if (proved.kind !== 'volume-ratio') return null;
    const weights = { whole: RAD_ONE, small: proved.value, remainder: radSub(RAD_ONE, proved.value) };
    const value = radDiv(weights[numerator], weights[denominator]),
      vertices = volumePartVertices(tetra, cut);
    return value && radSign(value) > 0 ? result(ratio(vertices[numerator], vertices[denominator], value)) : null;
  },
});
export const volumePartScale = makeRule({
  id: 'volume.part-scale',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: volumePartOutputs,
    outputKinds: ['polyhedron-volume-sq'],
    reads: ['volume-ratio', 'tetra-volume-sq', 'solid-volume-sq', 'polyhedron-volume-sq'],
  },
  family: 'strategy',
  chapter: 'volumes',
  cost: 0,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.part-scale');
  },
  hypotheses(_snapshot, { target, whole }, facts) {
    if (!validVertices(target) || !validVertices(whole)) return null;
    const proved = findClaim(
      facts,
      'volume-ratio',
      (claim) => sameSet(claim.numerator, target) && sameSet(claim.denominator, whole) && radSign(claim.value) > 0,
    );
    const measured = facts.find(
      (claim) =>
        ((claim.kind === 'tetra-volume-sq' && sameSet(claim.tetra, whole)) ||
          ((claim.kind === 'solid-volume-sq' || claim.kind === 'polyhedron-volume-sq') && sameSet(claim.vertices, whole))) &&
        radSign(claim.value) > 0,
    );
    return proved && measured ? [proved, measured] : null;
  },
  conclude(_snapshot, { target }, [proved, measured]) {
    if (
      proved.kind !== 'volume-ratio' ||
      (measured.kind !== 'tetra-volume-sq' && measured.kind !== 'solid-volume-sq' && measured.kind !== 'polyhedron-volume-sq')
    )
      return null;
    const output = selectedVolume(target, radMul(radSquare(proved.value), measured.value));
    return factKey(output) === factKey(measured) ? null : result(output);
  },
});
export const volumeRatioIdentity = makeRule({
  id: 'volume.ratio-identity',
  theorem: {
    inverse: incrementalParts,
    dependencies: partBindingDependencies,
    outputs: volumePartOutputs,
    outputKinds: ['volume-ratio'],
    reads: definitionEvidenceKinds,
  },
  family: 'definition',
  chapter: 'volumes',
  cost: 0,
  print: 'step',
  *bindings(view) {
    yield* requested(view, 'volume.ratio-identity');
  },
  hypotheses(snapshot, { vertices }, facts) {
    return validVertices(vertices) ? existence(snapshot, vertices, facts) : null;
  },
  conclude(_snapshot, { vertices }) {
    return result(ratio(vertices, vertices, RAD_ONE));
  },
});

export const VOLUME_PART_RULES: RuleRegistry = [
  volumeSelectedTetrahedron,
  volumeTetrahedronCut,
  volumePartitionRatio,
  volumePartScale,
  volumeRatioIdentity,
];
