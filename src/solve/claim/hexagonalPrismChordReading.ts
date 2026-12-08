import { radEq } from '../../math/rad';
import { regularShortChordRole } from '../rules/regularShortChords';
import { sameLine } from '../rules/pilotIncidence';
import { factKey } from './identity';
import { planeTriple } from './planes';
import type { AppId, Claim, EvidenceRef, LineRef, ProofSnapshot, ReplayedProof, Triple } from './types';

const regularRing = (cycle: readonly string[]) => factKey({ kind: 'regular-polygon', cycle });

interface PrismChordFoot {
  readonly stage: AppId;
  readonly right: EvidenceRef;
  readonly chord: EvidenceRef;
  readonly onVertexLevel: boolean;
}

export interface HexagonalPrismChordReading {
  readonly reference: EvidenceRef;
  readonly compared: readonly AppId[];
  readonly translated: LineRef;
  readonly translationOwner?: AppId;
  readonly feet: readonly [PrismChordFoot, PrismChordFoot];
}

/** The short diagonals actually used by the isosceles-triangle proof across two bases of a hexagonal prism. */
export function hexagonalPrismChordReading(snapshot: ProofSnapshot, proof: ReplayedProof): HexagonalPrismChordReading | undefined {
  const source = snapshot.figure;
  if (source?.kind !== 'regular-prism' || source.bottom.length !== 6) return;
  const apps = new Map(proof.applications.map((application) => [application.id, application]));
  const root = apps.get(proof.root.app);
  if (root?.binding.kind !== 'area.isosceles') return;
  const { vertex, triangle } = root.binding;
  const base = triangle.filter((point) => point !== vertex) as [string, string];
  const level = source.top.includes(vertex) ? source.top : source.bottom;
  const opposite = level === source.top ? source.bottom : source.top;
  if (!level.includes(vertex) || !base.every((point) => opposite.includes(point))) return;
  const corresponding = base.map((point) => level[opposite.indexOf(point)]) as [string, string];
  const projectedVertex = opposite[level.indexOf(vertex)];
  const forEvidence = (evidence: EvidenceRef) => apps.get(evidence.app)!.outputs[evidence.output];
  const premise = (evidence: readonly EvidenceRef[], match: (claim: Claim) => boolean) => evidence.find((ref) => match(forEvidence(ref)));
  const lineLength = (refs: readonly EvidenceRef[], line: LineRef) =>
    premise(refs, (claim) => claim.kind === 'length-sq' && sameLine(claim.segment, line));
  const orthogonal = (refs: readonly EvidenceRef[], first: LineRef, second: LineRef) =>
    premise(
      refs,
      (claim) =>
        claim.kind === 'orthogonal-directions' &&
        ((sameLine(claim.first, first) && sameLine(claim.second, second)) ||
          (sameLine(claim.first, second) && sameLine(claim.second, first))),
    );
  const shortChord = (ref: EvidenceRef, ring: readonly string[]) => {
    const binding = apps.get(ref.app)!.binding;
    const length = forEvidence(ref);
    if (length.kind !== 'length-sq' || !regularShortChordRole(ring, length.segment)) return;
    if (
      (binding.kind === 'regular.hexagon-short-chords' ||
        (binding.kind === 'regular.side-altitude' &&
          binding.side.includes(binding.foot) &&
          sameLine([binding.vertex, binding.foot], length.segment))) &&
      regularRing(binding.cycle) === regularRing(ring)
    )
      return length;
  };
  const reference = lineLength(root.premises, base);
  const referenceLength = reference && shortChord(reference, opposite);
  if (!reference || !referenceLength) return;

  // Each cross-base side may be proved using the perpendicular from either of its ends.
  const triangles = base.map((end, index): readonly Triple[] => [
    [corresponding[index], end, vertex],
    [projectedVertex, end, vertex],
  ]);
  const sameTriangle = ([at, first, second]: Triple, [right, a, b]: Triple) => at === right && sameLine([first, second], [a, b]);
  const legs = base.map((end, index) => {
    const choices = triangles[index];
    const length = lineLength(root.premises, [end, vertex]);
    const evidence = length && apps.get(length.app);
    if (!evidence) return;
    const b = evidence.binding;
    if (b.kind === 'metric.pythagoras') {
      const triangle = choices.find((candidate) => sameTriangle([b.at, b.a, b.b], candidate));
      return triangle && { triangle, stage: evidence.id, support: evidence.premises };
    }
    if (b.kind !== 'metric.equal-segment') return;
    const equality = premise(
      evidence.premises,
      (claim) =>
        claim.kind === 'equal-length' &&
        ((sameLine(claim.first, b.first) && sameLine(claim.second, b.second)) ||
          (sameLine(claim.first, b.second) && sameLine(claim.second, b.first))),
    );
    const congruence = equality && apps.get(equality.app);
    if (congruence?.binding.kind !== 'metric.congruent-right-triangles') return;
    const { first, second } = congruence.binding;
    const usesCheckedTriangle = (candidate: Triple) => sameTriangle(candidate, first) || sameTriangle(candidate, second);
    if (!triangles.every((options) => options.some(usesCheckedTriangle))) return;
    const triangle = choices.find(usesCheckedTriangle);
    return triangle && { triangle, stage: congruence.id, support: congruence.premises };
  });
  const [first, second] = legs;
  if (!first || !second) return;
  const feet = [first, second].map(({ triangle: [at, end, apex], stage, support }) => {
    const onVertexLevel = level.includes(at);
    const [lateralEnd, chordEnd] = onVertexLevel ? [end, apex] : [apex, end];
    const ring = onVertexLevel ? level : opposite;
    const right = orthogonal(support, [at, lateralEnd], [at, chordEnd]);
    const chord = lineLength(support, [at, chordEnd]);
    const normal = right && apps.get(right.app);
    const plane = normal?.binding.kind === 'perpendicular.plane-direction' ? normal.binding.plane : undefined;
    const vertices = plane && planeTriple(snapshot, plane);
    const given = normal?.premises.some((ref) => {
      const claim = forEvidence(ref);
      return (
        apps.get(ref.app)?.binding.kind === 'definition.prism' &&
        claim.kind === 'line-perp-plane' &&
        claim.plane === plane &&
        sameLine(claim.line, [at, lateralEnd])
      );
    });
    if (!right || !chord || !vertices || !vertices.every((point) => ring.includes(point)) || !given) return;
    const length = shortChord(chord, ring);
    if (!length || !radEq(length.value, referenceLength.value)) return;
    return { stage, right, chord, onVertexLevel };
  });
  const [firstFoot, secondFoot] = feet;
  if (!firstFoot || !secondFoot) return;
  const translated = corresponding;
  if (!regularShortChordRole(level, translated)) return;
  const order = proof.applications.find(({ id }) => id === firstFoot.stage || id === secondFoot.stage)?.id;
  const orderedFeet = order === firstFoot.stage ? ([firstFoot, secondFoot] as const) : ([secondFoot, firstFoot] as const);
  const comparisonOwners = [...new Set(orderedFeet.map(({ chord }) => chord.app).filter((owner) => owner !== reference.app))];
  if (!comparisonOwners.length) return;
  if (
    proof.applications.some(({ premises }) =>
      premises.some((ref) => comparisonOwners.includes(ref.app) && forEvidence(ref).kind !== 'length-sq'),
    )
  )
    return;
  const translationOwner = orderedFeet.find(({ onVertexLevel }) => onVertexLevel)?.chord.app;
  return { reference, compared: comparisonOwners, translated, translationOwner, feet: orderedFeet };
}
