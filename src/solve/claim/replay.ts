import { validRuleRevision } from './ruleRevision';
import { observePhase } from '../observation';
import { hasGeneralBase } from '../rules/figureCapabilities';
import {
  checkApplicationHeader,
  checkApplicationIdentity,
  checkOriginalRuleBundle,
  checkSourceApplication,
  checkedConclusionKeys,
  introductionMatches,
} from './replayChecks';
import { goalCornerRoles } from './sectionRoles';
import { planeDependencies } from './planes';
import { compare, factKey, hasSnapshotIdentity, immutable, isImmutableData, stableKey } from './identity';
import { applicationCost, proofContext, ruleMetadata } from './policy';
import { checkedProofQuality } from './proofQuality';
import { claimPoints, definitionParents, holds, resolvePoint } from './truth';
import type {
  Application,
  ApplicationStore,
  Candidate,
  Claim,
  EvidenceRef,
  ProofSnapshot,
  ReplayResult,
  ReplayedProof,
  RuleBinding,
  RuleRegistry,
  SearchLimits,
  SourceAuthority,
  ReplayOptions,
  ProofContext,
} from './types';

// Keep the original local checks closed over this replay implementation, including across external checkpoints.
const originalChecks: Readonly<{
  checkApplicationHeader: typeof checkApplicationHeader;
  checkApplicationIdentity: typeof checkApplicationIdentity;
  checkOriginalRuleBundle: typeof checkOriginalRuleBundle;
  checkSourceApplication: typeof checkSourceApplication;
  checkedConclusionKeys: typeof checkedConclusionKeys;
  introductionMatches: typeof introductionMatches;
}> = Object.freeze({
  checkApplicationHeader,
  checkApplicationIdentity,
  checkOriginalRuleBundle,
  checkSourceApplication,
  checkedConclusionKeys,
  introductionMatches,
});

const DEFAULT_LIMITS: Readonly<SearchLimits> = Object.freeze({
  facts: 512,
  applications: 2048,
  // Paid agenda bookkeeping costs 1.2-1.5x the units of the rule sweep this budget was first sized for.
  proposals: 12288,
  combinations: 8192,
  expansions: 4096,
  goals: 256,
  depth: 32,
  auxiliaries: 3,
  goalCorners: 0,
  alternatives: 3,
  replayOperations: 32768,
});
export function searchLimits(overrides: Partial<SearchLimits> = {}, _snapshot?: Pick<ProofSnapshot, 'section'>): SearchLimits {
  const limits = { ...DEFAULT_LIMITS, ...overrides };
  for (const value of Object.values(limits))
    if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) throw new Error('Invalid proof budget');
  return limits;
}

/** The outputs of each application that the root or another application consumes. */
export function consumedSlots(proof: ReplayedProof): Map<string, Set<number>> {
  const consumed = new Map<string, Set<number>>();
  for (const ref of [proof.root, ...proof.applications.flatMap((app) => app.premises)]) {
    const slots = consumed.get(ref.app) ?? new Set<number>();
    slots.add(ref.output);
    consumed.set(ref.app, slots);
  }
  return consumed;
}

/** Every object in a binding, including carrier witnesses not repeated in its conclusion. */
export function bindingPoints(snapshot: ProofSnapshot, binding: RuleBinding): readonly string[] {
  const plane = (id: string) => {
    const found = snapshot.planes[id];
    if (!found) throw new Error('Unknown plane definition');
    return planeDependencies(snapshot, id);
  };
  switch (binding.kind) {
    case 'recognition.regular-tetrahedron':
      return binding.vertices;
    case 'structure.box-centre-frame':
    case 'volume.bipyramid-partition':
    case 'volume.bipyramid-sum':
    case 'volume.bipyramid-common-altitude':
      return [...binding.equator, ...binding.poles, binding.centre, ...plane(binding.plane)];
    case 'area.prism-faces':
      return [...binding.base, ...binding.top];
    case 'body.prism':
      return [...binding.base, ...binding.top, ...plane(binding.basePlane)];
    case 'body.regular-tetrahedron':
      return [...new Set([...binding.vertices, ...(binding.squareFaces?.flat() ?? [])])];
    case 'body.pyramid':
      return [...binding.base, binding.apex, binding.foot, ...plane(binding.basePlane)];
    case 'classification.cube-equator':
    case 'classification.cube-poles':
    case 'classification.bipyramid-boundary':
    case 'classification.cube-centre-edges':
    case 'classification.regular-octahedron':
      return [...binding.equator, ...binding.poles, binding.centre];
    case 'incidence.replace-carrier':
      return [binding.point, ...binding.line, ...binding.carrier];
    case 'incidence.replace-collinear':
      return [...binding.triangle, binding.point];
    case 'construction.parallel-plane-intersection':
      return [binding.point, binding.through, ...binding.direction, ...plane(binding.plane)];
    case 'projection.parallel-line':
    case 'projection.parallel-division':
      return [
        binding.point,
        binding.a,
        binding.b,
        binding.foot,
        binding.firstFoot,
        binding.secondFoot,
        ...binding.direction,
        ...plane(binding.plane),
      ];
    case 'projection.parallel-segment':
      return [...binding.first, ...binding.second, ...binding.reference, ...binding.direction, ...plane(binding.plane)];
    case 'inverse.volume-source': {
      const source = snapshot.sources[binding.source];
      if (!source) throw new Error('Unknown inverse volume source');
      return claimPoints(snapshot, source.claim);
    }
    case 'inverse.volume-length':
      return [...binding.segment];
    case 'inverse.box-edge': {
      const figure = snapshot.figure;
      if (figure?.kind !== 'box') throw new Error('Missing box source');
      return [...figure.bottom, ...figure.top];
    }
    case 'definition.general-base': {
      const figure = snapshot.figure;
      if (!hasGeneralBase(figure)) throw new Error('Missing general figure source');
      return figure.base.cycle;
    }
    case 'definition.general-extrusion': {
      const figure = snapshot.figure;
      if (figure?.kind !== 'general-prism') throw new Error('Missing general prism source');
      return [...figure.base.cycle, ...figure.top];
    }
    case 'definition.general-height':
      return [binding.apex, binding.foot, ...plane(binding.base)];
    case 'metric.perpendicular-offset-length':
      return [binding.corner, binding.firstEnd, binding.secondEnd, binding.first, binding.second, binding.point];
    case 'relation.hypotenuse-comparison':
      return [binding.at, binding.first, binding.second, ...binding.reference];
    case 'relation.isosceles-nonorthogonal':
      return [...binding.triangle, binding.vertex];
    case 'relation.pythagoras-exclusion':
      return [binding.at, binding.a, binding.b];
    case 'relation.equidistant-axis':
      return [...binding.axis, ...binding.ends];
    case 'relation.plane-nonorthogonal':
      return [...binding.normal, ...binding.reference, ...binding.target, ...binding.witness, ...plane(binding.plane)];
    case 'relation.scaled-lengths-unequal':
    case 'relation.nonorthogonal-transfer':
      return [...binding.first, ...binding.second, ...binding.reference];
    case 'relation.divided-chords-unequal':
      return [...binding.first, ...binding.second, ...binding.firstChord, ...binding.secondChord];
    case 'length.cosine':
      return [binding.at, binding.first, binding.second];
    case 'definition.native-rectangle':
      return binding.cycle;
    case 'octahedron.central-axes':
      return [...binding.equator, ...binding.poles, binding.centre, ...plane(binding.plane)];
    case 'incidence.convex-triangle':
      return binding.triangle;
    case 'area.projected-right-triangle':
      return [...binding.triangle, binding.projection, binding.foot, ...plane(binding.plane)];
    case 'area.triangle-homothety':
    case 'section.area-homothety':
      return [binding.apex, ...binding.first, ...binding.second];
    case 'section.area-interior-fan':
      return [binding.centre, ...binding.cycle, ...binding.diagonal];
    case 'section.area-parallel-bases':
      return [...binding.cycle, ...binding.bases.flat(), binding.vertex, binding.foot];
    case 'section.area-trapezoid':
      return [...binding.cycle, ...binding.bases.flat()];
    case 'section.area-trapezoid-strip':
      return [...binding.cycle, ...binding.parts.flat(), ...binding.bases.flat(), ...binding.transversal];
    case 'position.concurrent':
      return [...binding.segments.flat(), binding.point];
    case 'volume.pyramid-whole':
      return [binding.apex, ...binding.base];
    case 'volume.pyramid-cut':
    case 'volume.pyramid-partition-ratio':
      return [binding.apex, ...binding.base, ...binding.cut];
    case 'volume.selected-tetrahedron':
      return binding.tetra;
    case 'volume.tetrahedron-cut':
    case 'volume.partition-ratio':
      return [...binding.tetra, ...binding.cut];
    case 'volume.part-scale':
      return [...binding.target, ...binding.whole];
    case 'volume.ratio-identity':
      return binding.vertices;
    case 'regular.parallel-chords':
    case 'regular.opposite-sides':
      return [...binding.cycle, ...binding.first, ...binding.second];
    case 'parallel.transitive':
      return [...binding.first, ...binding.via, ...binding.second];
    case 'parallel.translation-composition':
      return [...binding.first, ...binding.second];
    case 'measure.ratio-lengths':
    case 'measure.ratio-scale':
      return [...binding.numerator, ...binding.denominator];
    case 'incidence.noncollinear-plane':
      return [...binding.triangle, ...plane(binding.plane)];
    case 'projection.division':
      return [binding.point, binding.a, binding.b, binding.foot, binding.firstFoot, binding.secondFoot, ...plane(binding.plane)];
    case 'metric.altitude-sine':
      return [binding.point, binding.foot, binding.at, binding.reference, ...binding.line];
    case 'metric.right-triangle-offset-altitude':
      return [binding.point, binding.a, binding.b, binding.right, binding.foot, ...(binding.carrier ?? []), ...(binding.legCarrier ?? [])];
    case 'section.rhombus-diagonals':
    case 'section.area-parallelogram':
    case 'section.area-perpendicular-diagonals':
      return binding.cycle;
    case 'centre.triangle-median':
      return [binding.centre, ...binding.triangle, binding.midpoint];
    case 'centre.parallelogram-diagonals':
      return [binding.centre, ...binding.cycle];
    case 'centre.medians-cross':
      return [binding.point, ...binding.triangle, binding.first, binding.second];
    case 'centre.medians-nonparallel':
      return [...binding.triangle, binding.first, binding.second];
    case 'position.native-outside':
      return [binding.point, ...plane(binding.plane), ...binding.face];
    case 'position.outside-spanned':
      return [binding.point, ...plane(binding.plane), ...plane(binding.support), ...binding.through, binding.apart];
    case 'position.endpoint-identification':
      return [binding.point, binding.endpoint, ...plane(binding.plane)];
    case 'position.parallel-plane-traces':
      return [...binding.first, ...binding.second, ...plane(binding.firstPlane), ...plane(binding.secondPlane), ...plane(binding.cutting)];
    case 'position.division-outside':
      return [binding.point, binding.a, binding.b, ...plane(binding.plane)];
    case 'position.parallel-lines':
      return [
        ...binding.first,
        ...binding.second,
        binding.witness.point,
        ...(binding.witness.kind === 'outside-plane' ? plane(binding.witness.plane) : []),
      ];
    case 'position.parallel-carrier-outside':
      return [binding.point, ...binding.line, ...plane(binding.plane)];
    case 'position.line-in-parallel-plane':
      return [...binding.line, ...plane(binding.carrier), ...plane(binding.plane)];
    case 'position.prism-base-planes':
      return [...plane(binding.first), ...plane(binding.second)];
    case 'position.parallel-line-plane':
      return [...binding.line, ...plane(binding.plane), binding.witness];
    case 'position.plane-directions':
      return [...plane(binding.first), ...plane(binding.second), ...binding.directions.flat()];
    case 'position.parallel-planes':
      return [...plane(binding.first), ...plane(binding.second), binding.witness];
    case 'position.parallel-apart':
      return [...binding.first, ...binding.second, binding.point, binding.witness, ...plane(binding.plane)];
    case 'position.intersection':
      return [...binding.first, ...binding.second, binding.point];
    case 'position.coincident':
      return [...binding.first, ...binding.second];
    case 'position.skew':
      return [...binding.first, ...binding.second, ...plane(binding.plane), binding.intersection, binding.outside];
    case 'section.plane-definition':
      return [...plane(binding.plane)];
    case 'section.native-face':
      return [...binding.cycle, ...plane(binding.plane)];
    case 'section.noncollinear':
      return [...binding.triangle, ...binding.cycle];
    case 'incidence.noncollinear':
    case 'section.noncollinear-area':
      return [...binding.triangle];
    case 'section.noncollinear-transfer':
      return [...binding.triangle, ...binding.reference];
    case 'section.nonparallel':
      return [...binding.first, ...binding.second, ...binding.triangle];
    case 'section.collinear-directions':
      return [...binding.first, ...binding.second, ...binding.carrier];
    case 'section.direction-contained':
      return [...binding.line, ...plane(binding.plane)];
    case 'section.direction-transfer':
      return [...binding.line, ...binding.reference, ...plane(binding.plane)];
    case 'section.plane-direction-transfer':
      return [...binding.line, ...plane(binding.first), ...plane(binding.second)];
    case 'section.nonparallel-transfer':
      return [...binding.first, ...binding.second, ...binding.referenceFirst, ...binding.referenceSecond];
    case 'construction.line-intersection':
      return [binding.point, ...binding.first, ...binding.second, ...plane(binding.plane)];
    case 'construction.parallel-intersection':
      return [binding.point, binding.through, ...binding.direction, ...binding.carrier, ...plane(binding.plane)];
    case 'section.parallel-membership':
      return [binding.point, binding.through, ...binding.direction, ...plane(binding.plane)];
    case 'section.triangle-scale':
      return [...binding.first, ...binding.second, ...binding.knownFirst, ...binding.knownSecond];
    case 'measure.trace-meeting':
      return [binding.point, binding.a, binding.b, ...plane(binding.plane)];
    case 'section.transversal-nonparallel':
      return [...binding.first, ...binding.second];
    case 'section.menelaus':
      return [...binding.triangle, binding.first, binding.second, binding.target];
    case 'section.thales':
      return [binding.apex, ...binding.first, ...binding.second];
    case 'section.thales-converse':
      return [binding.apex, ...binding.first, ...binding.second];
    case 'section.thales-nonparallel':
      return [binding.apex, ...binding.first, ...binding.second];
    case 'section.midline-median':
      return [binding.apex, ...binding.outer, ...binding.inner, binding.outerPoint, binding.innerPoint];
    case 'section.division-scale':
      return [binding.division.point, binding.division.a, binding.division.b];
    case 'section.scale-as-division':
      return [binding.point, binding.a, binding.b];
    case 'section.scale-compose':
      return [...binding.first, ...binding.via, ...binding.second];
    case 'section.division-solve':
      return [...[...binding.equations, binding.target].flatMap((ref) => [ref.point, ref.a, ref.b])];
    case 'section.parallelogram-trace-direction':
      return [...binding.cycle, binding.first, binding.second];
    case 'section.parallelogram-trace-division':
      return [...binding.cycle, binding.first, binding.second, binding.point];
    case 'section.translated-chord-direction':
    case 'section.translated-chord-intercept':
      return [
        ...binding.firstEdge,
        ...binding.secondEdge,
        ...binding.thirdEdge,
        binding.end,
        binding.first,
        binding.second,
        ...(binding.kind === 'section.translated-chord-direction' ? plane(binding.plane) : [binding.through, binding.point]),
      ];
    case 'section.parallel-chord-intercept':
      return [...binding.cycle, binding.reference, binding.through, binding.point];
    case 'section.parallel-intercept':
    case 'section.parallel-division-transfer':
      return [binding.a, binding.b, binding.p, binding.q, binding.h, binding.m];
    case 'section.homothetic-lateral-edges':
      return [binding.centre, ...binding.image, ...binding.reference];
    case 'section.pyramid-lateral-congruence':
      return [...binding.cycle, binding.apex, binding.centre];
    case 'section.pyramid-reflected-cut':
      return [...binding.mirror, ...binding.anchors, ...binding.pair, binding.original, binding.point, ...plane(binding.plane)];
    case 'section.congruent-cevians':
      return [...binding.firstTriangle, ...binding.secondTriangle, binding.first, binding.second];
    case 'section.scale-length':
      return [...binding.first, ...binding.second];
    case 'section.equal-length':
      return [...binding.first, ...binding.second];
    case 'angle.parallelogram-supplement':
    case 'section.parallelogram':
      return [...binding.cycle];
    case 'section.diagonal-midpoints':
      return [...binding.cycle, binding.point];
    case 'section.parallelogram-bimedian':
      return [...binding.cycle, binding.centre, binding.first, binding.second];
    case 'section.shape':
      return [...binding.cycle];
    case 'section.boundary':
      return [
        ...plane(binding.plane),
        ...binding.cycle,
        ...binding.placements.flatMap((p) => [p.point, ...p.edge]),
        ...binding.faces.flat(),
      ];
    case 'section.area-rectangle':
      return [...binding.cycle];
    case 'section.polygon-partition':
    case 'section.area-partition':
      return [...binding.cycle, ...binding.parts.flat()];
    case 'regular.transversal-direction':
      return [...binding.cycle, ...binding.first, ...binding.second];
    case 'regular.transversal-division':
      return [...binding.cycle, ...binding.first, ...binding.second, binding.point];
    case 'section.area-fan':
      return [...binding.cycle, ...binding.triangles.flat()];
    case 'section.area-corner-cuts':
      return [...binding.rectangle, ...binding.outline, ...binding.cuts.flatMap((c) => [c.incoming, c.outgoing])];
    case 'section.area-triangle-cuts':
      return [...binding.triangle, ...binding.outline, ...binding.cuts.flatMap((c) => [c.incoming, c.outgoing])];
    case 'section.parallel-edge-cuts':
    case 'section.area-three-similar-cuts':
      return [
        binding.apex,
        ...binding.reference,
        ...binding.opposite,
        ...binding.cycle,
        ...(binding.kind === 'section.parallel-edge-cuts' ? plane(binding.plane) : []),
      ];
    case 'area.square-face-diagonals':
      return [binding.apex, ...binding.reference, ...binding.opposite];
    case 'polygon.projection-convex':
    case 'section.area-projection':
      return [...binding.cycle, ...binding.projected, ...plane(binding.first), ...plane(binding.second)];
    case 'section.area-goal':
      return [...binding.cycle, ...plane(binding.plane)];
    case 'section.hexagonal-prism-midlevel':
      return [...binding.base, ...binding.upper, ...binding.midpoints, ...plane(binding.basePlane), ...plane(binding.plane)];
    case 'section.cube-midpoint-chords':
    case 'section.kind-goal':
      return [...binding.cycle, ...plane(binding.plane)];
    case 'construction.translation':
      return [binding.point, binding.origin, binding.from, binding.to];
    case 'incidence.translation':
      return [binding.point, binding.origin, binding.from, binding.to, ...plane(binding.plane)];
    case 'incidence.translation-direction':
      return [binding.point, binding.origin, binding.from, binding.to, ...binding.along, ...plane(binding.plane)];
    case 'incidence.parallel-carrier':
      return [binding.point, binding.through, ...binding.along, ...plane(binding.plane)];
    case 'metric.division-pair':
      return [binding.first, binding.second, binding.a, binding.b];
    case 'metric.division-length':
      return [binding.point, binding.a, binding.b];
    case 'metric.translation-length':
      return [binding.point, binding.origin, binding.from, binding.to, binding.vertex, binding.midpoint];
    case 'metric.congruent-corner-cuts':
      return [...binding.carriers.flat(), ...binding.chords.flat()];
    case 'metric.equilateral-cevians':
      return [binding.point, ...binding.base, ...binding.apexes];
    case 'metric.affine-length':
      return [binding.point, binding.a, binding.b, binding.vertex];
    case 'metric.isosceles-altitude':
      return [binding.vertex, binding.a, binding.b, binding.midpoint];
    case 'metric.isosceles-trapezoid-altitude':
      return [...binding.cycle, binding.vertex, binding.foot];
    case 'metric.foot-line-lengths':
      return [binding.point, binding.a, binding.b, binding.foot];
    case 'metric.pythagoras-converse':
    case 'angle.equilateral':
    case 'angle.isosceles-apex':
    case 'angle.cosine':
    case 'angle.rays-directions':
      return [binding.at, binding.a, binding.b];
    case 'metric.congruent-right-triangles':
      return [...binding.first, ...binding.second];
    case 'angle.equilateral-median':
      return [binding.at, binding.side, binding.other, binding.midpoint];
    case 'angle.scaled-rays':
      return [binding.at, binding.a, binding.b, ...binding.reference];
    case 'angle.right-ratio':
    case 'angle.right-tangent':
      return [binding.at, binding.a, binding.b, binding.right];
    case 'angle.lines':
      return [...binding.first, ...binding.second, binding.at, binding.a, binding.b];
    case 'angle.lines-directions':
      return [...binding.first, ...binding.second];
    case 'metric.parallel-heights':
      return [
        binding.first,
        binding.second,
        binding.firstFoot,
        binding.secondFoot,
        binding.firstTop,
        binding.secondTop,
        binding.helper,
        ...plane(binding.plane),
      ];
    case 'angle.area-projection':
      return [...binding.triangle, ...binding.projected, ...plane(binding.first), ...plane(binding.second)];
    case 'angle.line-plane-projection':
      return [...binding.line, ...plane(binding.plane), binding.at, binding.far, binding.foot];
    case 'angle.line-plane-section':
      return [...binding.line, binding.at, binding.far, binding.along, ...plane(binding.plane), ...plane(binding.section)];
    case 'angle.line-plane-normal':
      return [...binding.line, ...plane(binding.plane), ...binding.normal];
    case 'angle.line-plane-parallel':
      return [...binding.line, ...plane(binding.plane), ...binding.parallel];
    case 'angle.line-plane-parallel-plane':
      return [...binding.line, ...plane(binding.plane), ...plane(binding.reference)];
    case 'angle.line-plane-distance':
      return [...binding.line, ...plane(binding.plane), binding.at, binding.far, ...(binding.foot ? [binding.foot] : [])];
    case 'perpendicular.planes':
      return [...plane(binding.first), ...plane(binding.second), ...binding.line];
    case 'perpendicular.plane-section':
      return [...plane(binding.first), ...plane(binding.second), ...binding.edge, ...binding.line, binding.at];
    case 'perpendicular.three':
      return [binding.point, binding.projection, binding.foot, ...plane(binding.plane), ...binding.line];
    case 'angle.linear-dihedral':
      return [...binding.edge, binding.first, binding.second, binding.firstFoot, binding.secondFoot, binding.translated];
    case 'angle.dihedral-half-plane':
      return [...binding.edge, binding.first, binding.second, binding.firstSame, binding.secondSame];
    case 'angle.dihedral-realization':
      return [
        ...binding.edge,
        binding.first,
        binding.second,
        binding.firstFoot,
        binding.secondFoot,
        binding.at,
        binding.firstRay,
        binding.secondRay,
      ];
    case 'angle.planes':
      return [...plane(binding.first), ...plane(binding.second), ...binding.edge, binding.firstSide, binding.secondSide];
    case 'distance.lines-common-perpendicular':
      return [...binding.first, ...binding.second, binding.p, binding.q];
    case 'distance.lines-parallel':
      return [...binding.first, ...binding.second, binding.point];
    case 'distance.lines-coplanar':
      return [...binding.first, ...binding.second, ...plane(binding.plane)];
    case 'distance.lines-plane':
      return [...binding.first, ...binding.second, ...plane(binding.plane), ...binding.carrier, binding.point];
    case 'distance.lines-volume':
      return [...binding.first, ...binding.second];
    case 'projection.foot-line':
    case 'distance.to-line':
      return [binding.point, ...binding.line, binding.foot];
    case 'projection.common-foot':
      return [binding.point, binding.other, ...binding.line, binding.foot];
    case 'regular.diameter':
    case 'regular.diameter-incidence':
      return [...binding.cycle, binding.centre, ...binding.diameter];
    case 'regular.hexagon-diameter':
      return [...binding.cycle, ...binding.diameter, ...binding.side];
    case 'regular.inscribed-right-angle':
      return [...binding.cycle, ...binding.diameter, binding.vertex];
    case 'regular.hexagon-directions':
      return [...binding.cycle];
    case 'regular.hexagon-centre-directions':
      return [...binding.cycle, binding.centre];
    case 'regular.chord':
    case 'regular.central-angle':
      return [...binding.cycle, binding.centre, binding.first, binding.second];
    case 'definition.octahedron': {
      const figure = snapshot.figure;
      if (figure?.kind !== 'regular-octahedron') throw new Error('Missing octahedron source');
      return [...figure.equator, ...figure.poles, ...(binding.planes ?? []).flatMap(plane)];
    }
    case 'volume.box-corners': {
      const figure = snapshot.figure;
      if (figure?.kind !== 'box') throw new Error('Missing box source');
      return [...binding.tetra, ...figure.bottom, ...figure.top];
    }
    case 'source.admit': {
      const source = snapshot.sources[binding.source];
      if (!source) throw new Error('Unknown source');
      return claimPoints(snapshot, source.claim);
    }
    case 'construction.division':
    case 'construction.midpoint':
      return [binding.point, binding.a, binding.b];
    case 'square.centre':
      return [...binding.square, binding.centre];
    case 'square.diagonal-directions':
      return [...binding.square];
    case 'square.diagonals':
      return [...binding.square, binding.centre];
    case 'similarity.parallel-division':
      return [binding.vertex, binding.first, binding.second, binding.point, binding.image];
    case 'perpendicular.parallel-normal':
      return [...binding.line, ...binding.normal, ...plane(binding.plane)];
    case 'square.midpoint-radius':
      return [...binding.square, binding.centre, binding.midpoint];
    case 'pyramid.face-apothem':
      return [binding.apex, binding.midpoint, ...binding.side, ...(binding.centre ? [binding.centre] : [])];
    case 'pyramid.projected-median-length':
      return [binding.apex, binding.vertex, ...binding.side, binding.midpoint, binding.centre, binding.point, binding.projection];
    case 'pyramid.stated-apothem':
      return [binding.apex, binding.midpoint, ...binding.side];
    case 'pyramid.apothem-height':
    case 'pyramid.stated-height':
      return [binding.apex, binding.centre, ...plane(binding.base)];
    case 'incidence.definition':
    case 'incidence.affine':
      return [binding.point, ...(binding.carrier.kind === 'line' ? binding.carrier.line : plane(binding.carrier.plane))];
    case 'incidence.line-in-plane':
      return [...binding.line, ...plane(binding.plane)];
    case 'incidence.normal-projection':
      return [binding.point, binding.foot, ...binding.line, ...plane(binding.plane)];
    case 'incidence.point-on-contained-line':
      return [binding.point, ...binding.line, ...plane(binding.plane)];
    case 'perpendicular.plane-direction':
      return [...binding.normal, ...binding.line, ...plane(binding.plane)];
    case 'perpendicular.bisector-plane':
      return [...binding.ends, binding.midpoint, ...binding.witnesses, ...plane(binding.plane)];
    case 'perpendicular.two-directions':
      return [...binding.line, ...binding.first, ...binding.second, binding.intersection, ...plane(binding.plane)];
    case 'construction.foot-line':
      return [binding.point, ...binding.line, binding.foot];
    case 'construction.foot-plane':
      return [binding.point, binding.foot, ...plane(binding.plane)];
    case 'metric.pythagoras-leg':
    case 'metric.pythagoras':
      return [binding.at, binding.a, binding.b];
    case 'metric.right-triangle-altitude':
    case 'metric.altitude-area':
      return [binding.at, binding.a, binding.b, binding.foot];
    case 'distance.perpendicular':
      return [binding.point, binding.foot, ...plane(binding.plane)];
    case 'distance.zero':
      return [binding.point, ...plane(binding.plane)];
    case 'distance.affine-scale':
    case 'distance.share-scale':
      return [binding.point, binding.a, binding.b, ...plane(binding.plane)];
    case 'definition.box':
    case 'definition.prism': {
      const figure = snapshot.figure;
      if (!figure || (binding.kind === 'definition.box' ? figure.kind !== 'box' : figure.kind !== 'regular-prism'))
        throw new Error('Missing figure source');
      if (figure.kind !== 'box' && figure.kind !== 'regular-prism') throw new Error('Mismatched figure source');
      return [...figure.bottom, ...figure.top, ...(binding.planes ?? []).flatMap(plane)];
    }
    case 'definition.regular-base':
      return [...binding.cycle, ...(binding.planes ?? []).flatMap(plane)];
    case 'regular.centre':
      return [...binding.cycle, binding.centre, ...(binding.medianMidpoint ? [binding.medianMidpoint] : [])];
    case 'regular.radius':
      return [...binding.cycle, binding.centre, binding.vertex, ...(binding.sideMidpoint ? [binding.sideMidpoint] : [])];
    case 'regular.hexagon-short-chords':
      return [...binding.cycle, binding.start];
    case 'regular.side-altitude':
      return [...binding.cycle, binding.vertex, ...binding.side, binding.foot];
    case 'pyramid.height-direction':
      return [binding.apex, binding.centre, ...plane(binding.base)];
    case 'parallel.midpoint-transfer':
      return [binding.a, binding.b, binding.p, binding.q, binding.h, binding.m];
    case 'parallel.perpendicular-transfer':
      return [...binding.first, ...binding.second, ...binding.normal];
    case 'parallel.on-line':
    case 'metric.equal-segment':
      return [...binding.first, ...binding.second];
    case 'distance.parallel-line':
      return [binding.point, binding.other, ...binding.line, ...binding.carrier, ...plane(binding.plane)];
    case 'distance.central-symmetry':
      return [binding.first, binding.second, binding.centre, ...plane(binding.plane)];
    case 'distance.equal-transfer':
      return [binding.point, binding.other, ...plane(binding.plane)];
    case 'projection.foot-plane':
    case 'distance.from-foot':
      return [binding.point, binding.foot, ...plane(binding.plane)];
    case 'area.base-altitude':
      return [...binding.triangle, binding.vertex, binding.foot];
    case 'area.right-triangle':
      return [...binding.triangle, binding.rightVertex];
    case 'area.equilateral':
    case 'area.isosceles':
    case 'area.heron':
      return binding.triangle;
    case 'area.edge-scale':
      return [binding.fixed, binding.a, binding.b, binding.point];
    case 'area.common-angle':
      return [binding.at, binding.a, binding.b, binding.first, binding.second];
    case 'area.triangle-polygon':
      return binding.cycle;
    case 'area.regular-hexagon':
      return binding.cycle;
    case 'area.regular-fan':
      return [...binding.cycle, binding.centre];
    case 'solid.tetrahedron-volume':
      return binding.vertices;
    case 'solid.octahedron-volume':
      return [...binding.vertices, ...binding.equator, ...binding.poles, binding.centre, ...plane(binding.plane)];
    case 'area.native-congruent-faces':
      return [...binding.representative, ...binding.faces.flat()];
    case 'solid.surface-sum':
      return [...binding.vertices, ...binding.faces.flat()];
    case 'solid.prism-volume':
    case 'solid.pyramid-volume':
      return [...binding.vertices, ...binding.base, ...plane(binding.basePlane), binding.apex, binding.foot];
    case 'solid.pyramid-stated-height-volume':
      return [...binding.base, binding.apex];
    case 'volume.base-height':
      return [...binding.tetra, binding.apex, ...binding.base, ...plane(binding.basePlane), binding.foot];
    case 'volume.trirectangular':
      return [binding.vertex, ...binding.ends];
    case 'volume.affine-scale':
      return [...binding.fixed, binding.a, binding.b, binding.point, ...(binding.plane ? plane(binding.plane) : [])];
    case 'distance.from-volume':
      return [binding.point, ...binding.base, ...plane(binding.plane)];
  }
}

interface ReplayCache {
  authorized: boolean;
  readonly checked: WeakMap<Application, readonly Application[]>;
}
type ReplayLanguage = 'full-cooutput-ancestor-v1' | 'acyclic-program-v1';
type CoreReplayResult =
  | { readonly ok: true; readonly proof: ReplayedProof }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive' };
class ReplayLimit extends Error {}
const legacyResult = (result: CoreReplayResult): ReplayResult => (result.ok ? result : { ok: false, error: result.error });

export interface AcyclicProgramReplayStats {
  readonly operations: number;
  /** Visited application records, ordered input roles and output claims, including a refused final record. */
  readonly applications: number;
  readonly orderedRoles: number;
  readonly fullOutputs: number;
}
type MutableReplayStats = { -readonly [K in keyof AcyclicProgramReplayStats]: number };
export type AcyclicProgramReplayResult = (
  | { readonly ok: true; readonly language: 'acyclic-program-v1'; readonly proof: ReplayedProof }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive' }
) & { readonly stats: AcyclicProgramReplayStats };
export type AncestorProgramReplayResult = (
  | { readonly ok: true; readonly language: 'full-cooutput-ancestor-v1'; readonly proof: ReplayedProof }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive' }
) & { readonly stats: AcyclicProgramReplayStats };
/** Search-local reuse only. Public replay always independently rechecks rule hypotheses and truth. */
export function createReplaySession(
  snapshot: ProofSnapshot,
  rules: RuleRegistry,
  limits: Partial<SearchLimits>,
  authority: SourceAuthority,
  context: ProofContext,
  auditArithmetic = true,
  // Availability witnesses need the same provenance checks without a partial-proof preference.
  evaluateQuality = true,
  // A discovery owner may explicitly retain the narrower normalized search language.
  language: ReplayLanguage = 'acyclic-program-v1',
) {
  const ownedSnapshot = immutable(snapshot);
  const options = { context: proofContext(context) };
  const registry = Object.freeze(rules.map((rule) => Object.freeze({ ...rule })));
  const cache: ReplayCache = { authorized: false, checked: new WeakMap() };
  return (candidate: Candidate, store: ApplicationStore): ReplayResult =>
    legacyResult(
      replayInternal(
        ownedSnapshot,
        candidate,
        store,
        registry,
        limits,
        authority,
        cache,
        options,
        auditArithmetic,
        evaluateQuality,
        language,
      ),
    );
}

/** Validate a concrete acyclic mathematical proof, independently of its discovery language. */
export function replay(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority | undefined,
  options: ReplayOptions,
): ReplayResult {
  return observePhase('independent-replay', () => {
    return legacyResult(replayInternal(snapshot, candidate, store, rules, overrides, authority, undefined, options));
  });
}

/** Ordinary publication of a concrete acyclic program, including the ordinary quality audit.
 * This deliberately does not issue membership in the finite ancestor extraction language.
 */
export function replayOrdinaryAcyclicProgram(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority | undefined,
  options: ReplayOptions,
): CoreReplayResult {
  return observePhase('independent-replay', () =>
    replayInternal(snapshot, candidate, store, rules, overrides, authority, undefined, options),
  );
}

/**
 * Independently validate an acyclic theorem program with the same source, ownership and goal checks.
 * This result grants neither old-language membership nor finite-domain or publication authority.
 * Arithmetic preference is not evaluated: the caller declares its own checked objective separately.
 */
export function replayAcyclicProgram(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority | undefined,
  options: ReplayOptions,
  checkpoint?: (stats: AcyclicProgramReplayStats) => void,
): AcyclicProgramReplayResult {
  return replayObservedProgram(snapshot, candidate, store, rules, overrides, authority, options, 'acyclic-program-v1', checkpoint);
}

/** Explicit membership in the finite ancestor/cooutput language; preference and current C are not evaluated. */
export function replayAncestorProgram(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority | undefined,
  options: ReplayOptions,
  checkpoint?: (stats: AcyclicProgramReplayStats) => void,
): AncestorProgramReplayResult {
  return replayObservedProgram(snapshot, candidate, store, rules, overrides, authority, options, 'full-cooutput-ancestor-v1', checkpoint);
}

export type FragmentProgramReplayResult = (
  | {
      readonly ok: true;
      readonly program: Pick<ReplayedProof, 'snapshot' | 'context' | 'applications' | 'points'> & {
        readonly outputs: readonly EvidenceRef[];
      };
    }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive' }
) & { readonly stats: AcyclicProgramReplayStats };

/**
 * A forest of concrete acyclic programs, checked together for construction ownership and full cooutputs.
 * This checks theorem fragments, not a completed task: no family goal or publication authority is issued.
 */
export function replayFragmentProgram(
  snapshot: ProofSnapshot,
  outputs: readonly EvidenceRef[],
  applications: readonly string[],
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority,
  context: ProofContext,
  language: ReplayLanguage = 'acyclic-program-v1',
): FragmentProgramReplayResult {
  const stats: MutableReplayStats = { operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 };
  const result = replayInternal(
    snapshot,
    { root: outputs[0], applications },
    store,
    rules,
    overrides,
    authority,
    undefined,
    { context },
    false,
    false,
    language,
    undefined,
    stats,
    outputs,
  );
  if (!result.ok) return { ...result, stats: Object.freeze(stats) };
  const { snapshot: id, context: checkedContext, applications: checked, points } = result.proof;
  return {
    ok: true,
    program: immutable({ snapshot: id, context: checkedContext, applications: checked, points, outputs }),
    stats: Object.freeze(stats),
  };
}

function replayObservedProgram<L extends ReplayLanguage>(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides: Partial<SearchLimits> | undefined,
  authority: SourceAuthority | undefined,
  options: ReplayOptions,
  language: L,
  checkpoint?: (stats: AcyclicProgramReplayStats) => void,
): (
  | { readonly ok: true; readonly language: L; readonly proof: ReplayedProof }
  | { readonly ok: false; readonly error: string; readonly kind: 'invalid' | 'inconclusive' }
) & { readonly stats: AcyclicProgramReplayStats } {
  return observePhase('independent-replay', () => {
    const stats: MutableReplayStats = { operations: 0, applications: 0, orderedRoles: 0, fullOutputs: 0 };
    const result = replayInternal(
      snapshot,
      candidate,
      store,
      rules,
      overrides,
      authority,
      undefined,
      options,
      false,
      false,
      language,
      checkpoint ? () => checkpoint(Object.freeze({ ...stats })) : undefined,
      stats,
    );
    const observed = Object.freeze({ ...stats });
    return result.ok ? { ...result, language, stats: observed } : { ...result, stats: observed };
  });
}
function replayInternal(
  snapshot: ProofSnapshot,
  candidate: Candidate,
  store: ApplicationStore,
  rules: RuleRegistry,
  overrides?: Partial<SearchLimits>,
  authority?: SourceAuthority,
  cache?: ReplayCache,
  options?: ReplayOptions,
  auditArithmetic = true,
  evaluateQuality = true,
  language: ReplayLanguage = 'acyclic-program-v1',
  checkpoint?: () => void,
  accounting?: MutableReplayStats,
  fragmentRoots?: readonly EvidenceRef[],
): CoreReplayResult {
  try {
    const limits = searchLimits(overrides, snapshot);
    if (!options?.context) throw new Error('Missing proof context');
    const context = proofContext(options.context);
    if (!fragmentRoots && !cache && (context.method === 'volume' || snapshot.section) && !options?.goalPolicy)
      throw new Error(snapshot.section ? 'Section proof requires a goal policy' : 'Volume proof requires a goal policy');
    let operations = 0;
    const tick = () => {
      operations++;
      if (accounting) accounting.operations = operations;
      if (operations > limits.replayOperations) throw new ReplayLimit('Replay operation budget');
      if (checkpoint && (operations === 1 || operations % 256 === 0)) {
        try {
          checkpoint();
        } catch (error) {
          throw new ReplayLimit(error instanceof Error ? error.message : 'Replay checkpoint interrupted');
        }
      }
    };
    if (!hasSnapshotIdentity(snapshot)) throw new Error('Stale snapshot identity');
    if (!cache?.authorized) {
      if (!authority?.validate(snapshot)) throw new Error('Unverified given authority');
      if (cache) cache.authorized = true;
    }
    if (candidate.applications.length > limits.applications || Object.keys(snapshot.points).length > DEFAULT_LIMITS.facts)
      throw new ReplayLimit('Replay input budget');
    const registry = new Map(rules.map((rule) => [rule.id, rule]));
    if (registry.size !== rules.length) throw new Error('Duplicate rule registration');
    for (const rule of rules) {
      ruleMetadata(rule);
      if (!Number.isSafeInteger(rule.cost) || rule.cost < 0 || !validRuleRevision(rule.revision)) throw new Error('Invalid rule metadata');
    }
    const supplied = new Set(candidate.applications);
    if (supplied.size !== candidate.applications.length) throw new Error('Duplicate candidate application');
    const ordered: Application[] = [],
      active = new Set<string>(),
      done = new Set<string>();
    const parents = new Map<string, readonly string[]>();
    const evidence = (ref: EvidenceRef): Claim => {
      tick();
      const app = store[ref.app];
      if (!app || app.id !== ref.app || !Number.isSafeInteger(ref.output) || ref.output < 0 || ref.output >= app.outputs.length)
        throw new Error('Missing evidence output');
      const claim = app.outputs[ref.output];
      if (factKey(claim) !== ref.fact) throw new Error('Substituted evidence fact');
      return claim;
    };
    const visit = (appId: string, depth: number): void => {
      tick();
      if (depth > limits.depth) throw new ReplayLimit('Replay depth budget');
      if (active.has(appId)) throw new Error('Circular application evidence');
      if (done.has(appId)) return;
      const app = store[appId];
      if (!app || !supplied.has(appId)) throw new Error('Missing candidate dependency');
      if (app.premises.length > limits.facts || app.outputs.length > limits.facts) throw new ReplayLimit('Application arity budget');
      active.add(appId);
      const producers = new Set<string>();
      for (const premise of [...app.premises].sort((a, b) => compare(stableKey(a), stableKey(b)))) {
        evidence(premise);
        visit(premise.app, depth + 1);
        producers.add(premise.app);
      }
      parents.set(appId, [...producers]);
      active.delete(appId);
      done.add(appId);
      ordered.push(app);
    };
    const roots = fragmentRoots ?? [candidate.root];
    if (!roots.length || roots.length > limits.facts) throw new ReplayLimit('Fragment output budget');
    for (const root of roots) {
      evidence(root);
      visit(root.app, 1);
    }
    if (done.size !== supplied.size) throw new Error('Unreachable candidate applications');
    const given = new Set<string>();
    const givenActive = new Set<string>();
    const establishGiven = (point: string, depth = 0): void => {
      tick();
      if (depth > limits.depth) throw new ReplayLimit('Circular point definition');
      if (givenActive.has(point)) throw new Error('Circular point definition');
      if (given.has(point)) return;
      const record = snapshot.points[point];
      if (!record || record.origin !== 'given') throw new Error('Given depends on an unintroduced point');
      givenActive.add(point);
      for (const parent of definitionParents(record.definition)) establishGiven(parent, depth + 1);
      if (!resolvePoint(snapshot, point)) throw new Error('Invalid given point');
      givenActive.delete(point);
      given.add(point);
    };
    for (const [point, record] of Object.entries(snapshot.points)) {
      if (record.definition.kind === 'face-center' && record.origin !== 'given') throw new Error('Face centres are given-only definitions');
      if (record.origin === 'given') establishGiven(point);
    }
    // Query only ancestry needed for ownership and repeated conclusions. The memo is
    // local to this validated DAG; every public replay still rechecks all evidence.
    const order = new Map(ordered.map((app, index) => [app.id, index]));
    const ancestry = new Map<string, Map<string, boolean>>();
    const hasAncestor = (appId: string, ancestor: string): boolean => {
      tick(); // Query/cache lookup, including a cached answer.
      if (order.get(ancestor)! >= order.get(appId)!) return false;
      const memo = ancestry.get(appId) ?? new Map<string, boolean>();
      const known = memo.get(ancestor);
      if (known !== undefined) return known;
      ancestry.set(appId, memo);
      let found = false;
      for (const parent of parents.get(appId)!) {
        tick(); // Each genuinely inspected producer edge.
        if (parent === ancestor || hasAncestor(parent, ancestor)) {
          found = true;
          break;
        }
      }
      memo.set(ancestor, found);
      return found;
    };
    const factProducers = new Map<string, Set<string>>();
    const owners = new Map<string, string>();
    const cornerRoles = goalCornerRoles(snapshot, authority!);
    let corners = 0;
    const heights = new Map<string, number>();
    let cost = 0;
    for (const app of ordered) {
      tick();
      if (accounting) {
        accounting.applications++;
        accounting.orderedRoles += app.premises.length;
      }
      const height = 1 + Math.max(0, ...app.premises.map((ref) => heights.get(ref.app)!));
      if (height > limits.depth) throw new ReplayLimit('Replay depth budget');
      heights.set(app.id, height);
      const rule = registry.get(app.rule);
      originalChecks.checkApplicationHeader(snapshot, app, rule);
      const cached = cache?.checked.get(app);
      const producers = app.premises.map((ref) => store[ref.app]);
      const reused = cached !== undefined && cached.length === producers.length && cached.every((producer, i) => producer === producers[i]);
      if (!reused) originalChecks.checkApplicationIdentity(app);
      const introduced = new Set<string>();
      const available = (point: string): boolean => {
        if (given.has(point) || introduced.has(point)) return true;
        const owner = owners.get(point);
        return owner !== undefined && hasAncestor(app.id, owner);
      };
      if (app.introduces.length > 1) throw new Error('One introduction per application');
      if (new Set(app.introduces).size !== app.introduces.length) throw new Error('Duplicate introduction');
      for (const point of app.introduces) {
        tick();
        if (available(point) || owners.has(point) || !originalChecks.introductionMatches(snapshot, app, point))
          throw new Error('Conflicting construction ownership');
        if (!definitionParents(snapshot.points[point].definition).every((parent) => available(parent)))
          throw new Error('Construction before its parents');
        if (!resolvePoint(snapshot, point)) throw new Error('Invalid construction');
        owners.set(point, app.id);
        if (cornerRoles.has(point)) corners++;
        introduced.add(point);
      }
      if (corners > limits.goalCorners) throw new ReplayLimit('Goal corner budget');
      if (owners.size - corners > limits.auxiliaries) throw new ReplayLimit('Auxiliary point budget');
      const used = [...bindingPoints(snapshot, app.binding), ...app.outputs.flatMap((claim) => claimPoints(snapshot, claim))];
      for (const point of used) {
        tick();
        if (!available(point)) throw new Error('Point absent from premise ancestry');
      }
      const premises = app.premises.map(evidence);
      if (!reused) originalChecks.checkOriginalRuleBundle(snapshot, app, rule, premises);
      originalChecks.checkSourceApplication(snapshot, app);
      const ownKeys = originalChecks.checkedConclusionKeys(app);
      if (language === 'full-cooutput-ancestor-v1')
        for (const key of ownKeys) {
          tick();
          for (const producer of factProducers.get(key) ?? [])
            if (hasAncestor(app.id, producer)) throw new Error('Conclusion depends on itself');
        }
      for (const output of app.outputs) {
        tick();
        if (accounting) accounting.fullOutputs++;
        if (!reused && !holds(snapshot, output)) throw new Error('False or undefined conclusion');
      }
      if (cache && isImmutableData(app) && producers.every(isImmutableData)) cache.checked.set(app, producers);
      for (const key of ownKeys) {
        tick();
        const producers = factProducers.get(key) ?? new Set<string>();
        producers.add(app.id);
        factProducers.set(key, producers);
      }
      cost += applicationCost(rule, app, context);
    }
    const points = Object.fromEntries(
      [...new Set([...given, ...owners.keys()])].sort(compare).map((point) => [point, resolvePoint(snapshot, point)!]),
    );
    const quality = evaluateQuality
      ? checkedProofQuality(snapshot, { context, root: candidate.root, applications: ordered }, rules, auditArithmetic)
      : undefined;
    const proof = immutable({ context, snapshot: snapshot.id, root: candidate.root, applications: ordered, points, quality, cost });
    if (!fragmentRoots && !cache && options?.goalPolicy && !options.goalPolicy.accept(snapshot, proof))
      throw new Error('Goal proof policy rejected candidate');
    return { ok: true, proof };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Invalid proof',
      kind: error instanceof ReplayLimit ? 'inconclusive' : 'invalid',
    };
  }
}
