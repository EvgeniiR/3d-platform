/** Read the checked intercept and two divisions as the legs of a section-side right triangle. */
import { exactValue, radToTex, valueInContextTex } from '../../math/format';
import { RAD_ONE, radMul, radSign, radSqrt, radSub } from '../../math/rad';
import { canonicalLine, stableKey } from './identity';
import type { SemanticInference } from './semanticExplanationTypes';
import { presentationView } from '../planning/techniques/presentationView';
import type { LineRef, ReplayedProof } from './types';

const sameSegment = (first: LineRef, second: LineRef) => stableKey(canonicalLine(first)) === stableKey(canonicalLine(second));

export function sectionRightTriangleReading(node: readonly SemanticInference[], all: ReadonlyMap<string, SemanticInference>) {
  for (const proof of node) {
    const triangle = proof.binding;
    if (triangle.kind !== 'metric.pythagoras') continue;
    const lengthApplications = proof.premises.flatMap(({ claim, evidence }) => (claim.kind === 'length-sq' ? [all.get(evidence.app)] : []));
    const across = lengthApplications.find((application) => application?.binding.kind === 'metric.equal-segment');
    const difference = lengthApplications.find((application) => application?.binding.kind === 'metric.division-pair');
    if (across?.binding.kind !== 'metric.equal-segment' || difference?.binding.kind !== 'metric.division-pair') continue;
    const { first, second, a, b } = difference.binding;
    if (!sameSegment([first, second], [triangle.at, triangle.b]) && !sameSegment([first, second], [triangle.at, triangle.a])) continue;
    const intercept = across.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
    const interceptProof = intercept && all.get(intercept.evidence.app)?.binding;
    if (interceptProof?.kind !== 'section.parallel-intercept' || interceptProof.m !== triangle.at) continue;
    const rise = difference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
    const right = proof.premises.find(({ claim }) => claim.kind === 'orthogonal-directions')?.claim;
    if (rise?.kind !== 'length-sq' || right?.kind !== 'orthogonal-directions') continue;
    const baseLength = radSqrt(rise.value);
    if (!baseLength) continue;
    const share = (point: string) => {
      const claim = difference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === point)?.claim;
      return claim?.kind === 'division' ? (claim.a === a ? claim.t : radSub(RAD_ONE, claim.t)) : undefined;
    };
    const lower = share(triangle.at);
    const higherPoint = first === triangle.at ? second : first;
    const higher = share(higherPoint);
    if (!lower || !higher || radSign(lower) <= 0 || radSign(radSub(higher, lower)) <= 0 || radSign(radSub(RAD_ONE, higher)) <= 0) continue;
    const from = radMul(lower, baseLength),
      to = radMul(higher, baseLength);
    return {
      proof,
      difference,
      interceptProof,
      base: [a, b] as LineRef,
      rows(line: (ids: LineRef) => string) {
        const delta = radSub(to, from);
        return {
          heights: `${line([a, triangle.at])}=${radToTex(lower)}\\cdot ${line([a, b])}=${radToTex(lower)}\\cdot ${exactValue(baseLength).tex}=${exactValue(from).tex},\\quad ${line([a, higherPoint])}=${radToTex(higher)}\\cdot ${line([a, b])}=${radToTex(higher)}\\cdot ${exactValue(baseLength).tex}=${exactValue(to).tex}`,
          rise: `${line([triangle.at, higherPoint])}=${line([a, higherPoint])}-${line([a, triangle.at])}=${exactValue(to).tex}-${valueInContextTex(exactValue(from), 'subtrahend')}=${exactValue(delta).tex}`,
        };
      },
    };
  }
}

/** The intercept or translation of equal shares proves equal directed segments. */
export function equalTraceSideReading(inference: SemanticInference, all: ReadonlyMap<string, SemanticInference>) {
  const { binding } = inference;
  if (binding.kind !== 'section.scale-length' && binding.kind !== 'metric.equal-segment') return;
  const relation = inference.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
  const source = relation && all.get(relation.evidence.app)?.binding;
  const measure = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  if (
    measure?.kind !== 'length-sq' ||
    (source?.kind !== 'section.parallel-intercept' &&
      source?.kind !== 'parallel.midpoint-transfer' &&
      source?.kind !== 'section.parallel-division-transfer')
  )
    return;
  const side: LineRef = [source.h, source.m],
    opposite: LineRef = source.kind === 'section.parallel-intercept' ? [source.a, source.b] : [source.a, source.p];
  if (binding.kind === 'section.scale-length' ? !sameSegment(binding.first, side) : !sameSegment(binding.second, side)) return;
  if (!sameSegment(measure.segment, opposite)) return;
  return source.kind === 'section.parallel-intercept'
    ? { kind: 'intercept' as const, side, opposite, value: measure.value, parallelogram: [source.a, source.b, source.m, source.h] }
    : { kind: 'translation' as const, side, opposite, value: measure.value };
}

/** Finish the traced contour and its shape before introducing the auxiliary in the measuring triangle. */
export function rightTriangleSectionGroups(proof: ReplayedProof) {
  const view = presentationView(proof);
  if (view.root.binding.kind !== 'section.area-goal') return;
  const [boundary] = view.parentsOf(view.root, 'section-boundary');
  const [area] = view.parentsOf(view.root, 'polygon-area-sq');
  if (boundary?.binding.kind !== 'section.boundary' || area?.binding.kind !== 'section.area-rectangle') return;
  const sides = view.parentsOf(area, 'length-sq');
  const slant = sides.find(({ binding }) => binding.kind === 'metric.pythagoras');
  if (slant?.binding.kind !== 'metric.pythagoras') return;
  const foot = slant.binding.at;
  const legs = view.parentsOf(slant, 'length-sq');
  if (!legs.some(({ binding }) => binding.kind === 'metric.division-pair' && [binding.first, binding.second].includes(foot))) return;
  const across = legs.find(({ binding }) => binding.kind === 'metric.equal-segment');
  const crossFace =
    across &&
    view
      .parentsOf(across, 'equal-directed-segments')
      .find(({ binding }) => binding.kind === 'section.parallel-intercept' && binding.m === foot);
  if (!crossFace) return;
  const cuts = view.parentsOf(boundary, 'division').filter(({ binding }) => binding.kind === 'section.parallel-intercept');
  if (cuts.length !== 2) return;
  return view.stages(...cuts.map((cut) => [cut]), [boundary], view.parentsOf(area, 'shape'), [slant], [view.root]);
}

/** Distinct directions of adjacent box edges are part of the rectangular-face data. */
export function rectangularTraceGuards(all: ReadonlyMap<string, SemanticInference>): ReadonlySet<string> {
  const inferences = [...all.values()];
  if (!sectionRightTriangleReading(inferences, all) || !inferences.some(({ binding }) => binding.kind === 'definition.box'))
    return new Set();
  const faces = inferences.flatMap(({ binding }) => (binding.kind === 'section.native-face' ? [binding.cycle] : []));
  return new Set(
    inferences.flatMap(({ owner, binding }) => {
      if (binding.kind !== 'section.nonparallel') return [];
      const { first, second } = binding;
      if (new Set([...first, ...second]).size !== 3) return [];
      const sameFace = faces.some((face) => {
        const edges = face.map((point, at): LineRef => [point, face[(at + 1) % face.length]]);
        return [first, second].every((side) => edges.some((edge) => sameSegment(side, edge)));
      });
      return sameFace ? [owner] : [];
    }),
  );
}
