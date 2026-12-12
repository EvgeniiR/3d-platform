import { hexagonalPrismMidlevelFrame } from '../rules/hexagonalPrismMidlevel';
import type { ScaledBaseAltitude } from './scaledBaseTraceReading';
import { equalTraceSideReading, rectangularTraceGuards, sectionRightTriangleReading } from './sectionRightTriangleReading';
import { similarSidesReading } from './similarSidesReading';
import { pairedAltitudes, previousEquilateralMedians } from './equalIsoscelesAltitudes';
import { congruentSolidDiagonals } from './congruentPrismDiagonals';
import { regularShortChordFrame, regularShortChordRightFrame } from '../rules/regularShortChords';
import { hexagonSideExtensions } from '../rules/regularTransversal';
import { parallelRelation } from '../rules/parallelTransport';
import { traceConstructionReading, trapezoidLengthComparisonReading } from './traceConstructionReading';
import { adjacentCosineReading, namedIsoscelesHeight } from './prismTrapezoidReading';
import {
  homotheticAreaCycles,
  homotheticBaseAreaOrder,
  homotheticBaseMidpointReading,
  homotheticSectionReading,
} from './homotheticSectionReading';
import { translatedChordReading } from './translatedChordReading';
import { translatedBaseTraceReading } from './translatedBaseTraceReading';
import { traceSimilarityReading } from './traceSimilarityReading';
import { centralHexagonReading, midpointSectionReading } from './midpointSectionReading';
import { exteriorMenelausReading, menelausReading } from './menelausReading';
import { exteriorTraceLeg, exteriorTraceSpan } from './exteriorTraceLengthReading';
import { parallelHeightsReading } from './parallelHeightsReading';
import { boxCentreVolumeReading } from './boxCentreVolumeReading';
import { cubeCentreClassificationReading } from './cubeCentreClassificationReading';
import { sameShareParallelReading } from './sameShareParallelReading';
import { obliquePlaneReading } from './obliquePlaneReading';
import { namedCarrierMembership } from './perpendicularCarrierReading';
import {
  concurrencyDiagonalReading,
  diagonalIntersectionReading,
  positionBoxDiagonals,
  positionJustification,
  positionPremiseInNote,
} from './positionReading';
import {
  equalAreaVolumeHeight,
  equalTriangularSurface,
  inverseParallelogramPremises,
  lateralFaceAreas,
  longitudinalVolumeChain,
  sharedVolumeAltitudeParagraph,
  sharedVolumeComparisonParagraph,
  volumeJustification,
} from './solidMeasureReading';
import { exclusiveVolumeComparison, sharedVolumeAltitude, sharedVolumeBase } from './sharedVolumeComparison';
import { trihedralClipBases, trihedralCutEdges, trihedralFaces } from './trihedralCorner';
import { trihedralClipNames } from './trihedralCutReading';
import { volumePartReading } from './volumePartReading';
import { octahedralTetrahedronParagraph } from './octahedralTetrahedronReading';
import { cornerCutAltitudeParagraph, equalProjectedAltitude } from './cornerCutAltitudeReading';
import { pyramidMedianSectionParagraph } from './pyramidMedianSectionReading';
/** Mathematical rows are a projection of checked semantic assertions and exact expression operands. */
import {
  displayName,
  escapeName,
  exactValue,
  plainName,
  radToPlain,
  radToTex,
  rootSumValue,
  rootValue,
  valueInContextTex,
} from '../../math/format';
import {
  RAD_ONE,
  radAbs,
  radAdd,
  radAsRat,
  radDiv,
  radEq,
  radFromRat,
  radIsZero,
  radMul,
  radMulRat,
  radNeg,
  radSign,
  radSquare,
  radSqrt,
  radSub,
  type Rad,
} from '../../math/rad';
import { directedScaleValue } from '../rules/sectionRatios';
import { sameLine } from '../rules/pilotIncidence';
import {
  adjacentMidlineTrace,
  midpointOfParallelTrace,
  oppositeEndpointTrace,
  parallelogramTraceCarriers,
} from '../rules/sectionParallelogramTrace';
import { rat } from '../../math/rational';
import { vEq } from '../../math/vec3';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { tr } from '../../i18n/messages';
import { fitNote } from '../types';
import {
  sectionKindLabel,
  regularPolygonLabel,
  perpendicularPlaneReason,
  schoolGoalTitle,
  schoolIntroduction,
  schoolRuleWeight,
  schoolTheoremLabel,
} from './schoolProofNames';
import { angleFromValue, conversionLines, dividedSubstitutionTex, quotientSubstitutionTex, substitutedTerm } from '../helpers';
import {
  distanceShareTriangles,
  equilateralPrismFaceDistance,
  oppositeEquilateralEdgeAngle,
  oppositeEquilateralEdgeHeight,
  legTangentForGoal,
  pointLineRightTriangle,
  projectedRightTriangleMeasures,
  projectionFoot,
  regularPyramidAltitudeReading,
  sharedDihedralOpeningOwner,
  sharedEdgeRightDihedral,
} from './rightTriangleReading';
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { schoolArithmeticQuantityKey, scalarValue, type SchoolArithmeticSource } from './arithmeticWork';
import { canonicalLine, factKey, planeId, stableKey } from './identity';
import { requireCheckedSemanticExplanation } from './semanticExplanation';
import type { GraphNamingContext } from './renderGraphTypes';
import type {
  CheckedSemanticExplanation,
  SemanticAssertion,
  SemanticExplanationGap,
  SemanticExplanationNode,
  SemanticInference,
  SemanticReading,
} from './semanticExplanationTypes';
import type { AngleTarget, Claim, EvidenceRef, LineRef, PointDefinition, RuleBinding, RuleId, Square, Triple } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';
import { tetrahedronEdges } from './sectionTruth';

function checkedCoincidentCarriers(inference: SemanticInference, original: LineRef, carrier: LineRef): boolean {
  const originalKey = stableKey(canonicalLine(original));
  return (
    !carrier.every((point) => original.includes(point)) &&
    carrier.every(
      (point) =>
        original.includes(point) ||
        inference.premises.some(
          ({ claim }) => claim.kind === 'on-line' && claim.point === point && stableKey(canonicalLine(claim.line)) === originalKey,
        ),
    )
  );
}

/** The side consumed by the radius theorem identifies its equilateral central triangle. */
export function regularHexagonRadiusTriangle(inference: SemanticInference): Triple | undefined {
  const { binding, premises } = inference;
  if (binding.kind !== 'regular.radius' || binding.cycle.length !== 6 || binding.sideMidpoint) return;
  const side = premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  if (side?.kind === 'length-sq') return [side.segment[0], binding.centre, side.segment[1]];
}

/** An obtained division on the extension reads as the unique perpendicular foot. */
function exteriorHexagonAltitude(inference: SemanticInference) {
  const binding = inference.binding;
  if (binding.kind !== 'regular.side-altitude' || binding.cycle.length !== 6 || binding.side.includes(binding.foot)) return undefined;
  const at = binding.cycle.indexOf(binding.vertex);
  if (at < 0) return undefined;
  const neighbours = [binding.cycle[(at + 5) % 6], binding.cycle[(at + 1) % 6]];
  const near = binding.side.find((point) => neighbours.includes(point));
  const far = binding.side.find((point) => point !== near);
  if (!near || !far) return undefined;
  const division = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === binding.foot);
  if (
    division?.claim.kind !== 'division' ||
    ![division.claim.a, division.claim.b].includes(near) ||
    ![division.claim.a, division.claim.b].includes(far)
  )
    return undefined;
  const share = division.claim.a === near ? division.claim.t : radSub(RAD_ONE, division.claim.t);
  if (radSign(share) >= 0) return undefined;
  const length = inference.premises.find(
    ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(binding.side)),
  )?.claim;
  if (length?.kind !== 'length-sq') return undefined;
  return { vertex: binding.vertex, foot: binding.foot, near, far, division: division.evidence.app, length };
}

/** The same checked side, midpoint and central angle determine the apothem in a right triangle. */
function regularApothemReading(inference: SemanticInference) {
  const binding = inference.binding;
  if (binding.kind !== 'regular.radius' || !binding.sideMidpoint || ![8, 12].includes(binding.cycle.length)) return;
  const side = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const midpoint = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === binding.sideMidpoint)?.claim;
  const angle = inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
  if (
    side?.kind !== 'length-sq' ||
    midpoint?.kind !== 'division' ||
    angle?.kind !== 'angle' ||
    angle.target.kind !== 'rays' ||
    angle.value.cosSign !== 1
  )
    return;
  const cosine = radSqrt(angle.value.cosSquared),
    sine = radSqrt(radSub(RAD_ONE, angle.value.cosSquared));
  const sideLength = radSqrt(side.value);
  if (!cosine || !sine || !sideLength) return;
  const cotangent = radDiv(radAdd(RAD_ONE, cosine), sine);
  if (!cotangent) return;
  return { binding, side, midpoint, cosine, sine, cotangent, sideLength };
}

/** In an apex section, substitute twice the checked radius for the diameter used as the triangle base. */
function axialSectionAreaReading(root: SemanticInference | undefined, inferences: ReadonlyMap<string, SemanticInference>) {
  if (root?.binding.kind !== 'section.area-goal') return;
  const boundary = root.premises.find(({ claim }) => claim.kind === 'section-boundary');
  const chord = boundary && inferences.get(boundary.evidence.app)?.pyramidSectionChord;
  const polygon = root.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
  const transfer = polygon && inferences.get(polygon.evidence.app);
  if (!chord || transfer?.binding.kind !== 'area.triangle-polygon') return;
  const triangle = transfer.premises.find(({ claim }) => claim.kind === 'triangle-area-sq');
  const area = triangle && inferences.get(triangle.evidence.app);
  if (!triangle || area?.binding.kind !== 'area.base-altitude' || area.binding.vertex !== chord.apex) return;
  const sameSegment = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  const diameter = area.premises.find(({ claim }) => claim.kind === 'length-sq' && sameSegment(claim.segment, chord.chord));
  const producer = diameter && inferences.get(diameter.evidence.app);
  if (!diameter || producer?.binding.kind !== 'regular.diameter' || area.binding.foot !== producer.binding.centre) return;
  const radius = producer.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  const height: LineRef = [chord.apex, producer.binding.centre];
  const altitude = area.premises.find(({ claim }) => claim.kind === 'length-sq' && sameSegment(claim.segment, height))?.claim;
  if (
    radius?.kind !== 'length-sq' ||
    altitude?.kind !== 'length-sq' ||
    ![...inferences.values()].every(
      (entry) =>
        entry === area ||
        !entry.premises.some(({ evidence }) => evidence.app === diameter.evidence.app && evidence.output === diameter.evidence.output),
    )
  )
    return;
  return { diameter: diameter.evidence, chord: chord.chord, radius, altitude, triangle: triangle.evidence };
}

function regularRadiusReading(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  const binding = inference.binding;
  if (binding.kind !== 'regular.radius' || ![3, 4].includes(binding.cycle.length)) return undefined;
  const side = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  if (side?.kind !== 'length-sq') return undefined;
  const midpoint = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === binding.sideMidpoint)?.claim;
  const opposite = binding.cycle[(binding.cycle.indexOf(binding.vertex) + 2) % 4];
  const median =
    binding.cycle.length === 3 && midpoint?.kind === 'division'
      ? binding.cycle.find((point) => point !== midpoint.a && point !== midpoint.b)
      : undefined;
  const centre = inference.premises.find(({ claim }) => claim.kind === 'polygon-centre');
  const centreProof = centre && inferences.get(centre.evidence.app);
  const diagonal = centreProof?.premises.find(({ claim }) => claim.kind === 'division' && claim.point === binding.centre)?.claim;
  const midpointId = centreProof?.binding.kind === 'regular.centre' ? centreProof.binding.medianMidpoint : undefined;
  const medianEnd =
    midpointId &&
    binding.cycle.length === 3 &&
    diagonal?.kind === 'division' &&
    [diagonal.a, diagonal.b].includes(midpointId) &&
    [diagonal.a, diagonal.b].includes(binding.vertex)
      ? midpointId
      : undefined;
  const shared =
    midpoint?.kind === 'division' && diagonal?.kind === 'division'
      ? [midpoint.a, midpoint.b].find((point) => point === diagonal.a || point === diagonal.b)
      : undefined;
  const midline =
    binding.cycle.length === 4 && shared && midpoint?.kind === 'division' && diagonal?.kind === 'division'
      ? {
          shared,
          midpointSide: canonicalLine([midpoint.a, midpoint.b]),
          side: canonicalLine([shared === midpoint.a ? midpoint.b : midpoint.a, shared === diagonal.a ? diagonal.b : diagonal.a]),
        }
      : undefined;
  return { binding, side, opposite, median, medianEnd, midline };
}

/** The two right triangles under the sides of a cosine-rule angle share their altitude. */
function axialSymmetry(root: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  for (const { evidence } of root.premises) {
    const inference = inferences.get(evidence.app);
    if (!inference) continue;
    if (inference.binding.kind !== 'angle.cosine') continue;
    const [first, second] = inference.premises.map(({ evidence }) => inferences.get(evidence.app));
    if (!first || !second || first.binding.kind !== 'metric.pythagoras' || second.binding.kind !== 'metric.pythagoras') continue;
    const centre = first.binding.at;
    const apex = inference.binding.at;
    if (
      second.binding.at !== centre ||
      ![first.binding.a, first.binding.b].includes(apex) ||
      ![second.binding.a, second.binding.b].includes(apex)
    )
      continue;
    const ends = [
      first.binding.a === apex ? first.binding.b : first.binding.a,
      second.binding.a === apex ? second.binding.b : second.binding.a,
    ];
    const radiusPremise = (triangle: SemanticInference) =>
      triangle.premises.find(({ claim }) => claim.kind === 'length-sq' && !claim.segment.includes(apex) && claim.segment.includes(centre));
    const radii = [radiusPremise(first), radiusPremise(second)];
    const [left, right] = radii.map((radius) => radius && inferences.get(radius.evidence.app)?.binding);
    if (
      left?.kind !== 'regular.radius' ||
      right?.kind !== 'regular.radius' ||
      left.cycle.length !== 4 ||
      right.cycle.length !== 4 ||
      left.centre !== centre ||
      right.centre !== centre ||
      factKey({ kind: 'regular-polygon', cycle: left.cycle }) !== factKey({ kind: 'regular-polygon', cycle: right.cycle }) ||
      Math.abs(left.cycle.indexOf(ends[0]) - left.cycle.indexOf(ends[1])) !== 2
    )
      continue;
    const owners = [...inferences.keys()];
    const order = (id: string) => owners.indexOf(id);
    const [earlier, later] = order(first.owner) < order(second.owner) ? [first, second] : [second, first];
    const firstEnd =
      earlier.binding.kind === 'metric.pythagoras' && earlier.binding.a === apex
        ? earlier.binding.b
        : earlier.binding.kind === 'metric.pythagoras'
          ? earlier.binding.a
          : ends[0];
    const lastEnd = ends.find((point) => point !== firstEnd)!;
    const diagonal = inference.premises[2]?.claim;
    if (diagonal?.kind !== 'length-sq' || !ends.every((point) => diagonal.segment.includes(point))) continue;
    return {
      later: later.owner,
      apex,
      centre,
      firstEnd,
      lastEnd,
      diagonal,
      diagonalOwner: inference.premises[2].evidence.app,
      radii: radii.map((radius) => radius!.evidence.app),
    };
  }
}

/** Read the second lateral edge through the first when the checked triangles share a pyramid height and equal radii. */
function sectionPyramidLateralReading(inferences: ReadonlyMap<string, SemanticInference>) {
  const readTriangle = (ref: SemanticInference['premises'][number]) => {
    if (ref.claim.kind !== 'length-sq') return;
    const triangle = inferences.get(ref.evidence.app);
    const b = triangle?.binding;
    if (!triangle || b?.kind !== 'metric.pythagoras') return;
    const height = triangle.premises.find(({ evidence }) => {
      const binding = inferences.get(evidence.app)?.binding;
      return binding?.kind === 'pyramid.stated-height' && binding.centre === b.at;
    });
    const radius = triangle.premises.find(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'regular.radius');
    if (!height || !radius) return;
    const radiusBinding = inferences.get(radius.evidence.app)?.binding;
    if (radiusBinding?.kind !== 'regular.radius' || radiusBinding.sideMidpoint || radiusBinding.centre !== b.at) return;
    return { edge: ref, height, radius, cycle: radiusBinding.cycle };
  };
  for (const inference of inferences.values()) {
    if (inference.binding.kind !== 'metric.affine-length') continue;
    const sides = inference.premises.flatMap((premise) => {
      const pair = readTriangle(premise);
      return pair ? [pair] : [];
    });
    if (sides.length !== 2) continue;
    const [first, second] = sides;
    if (
      first.height.evidence.app !== second.height.evidence.app ||
      first.height.evidence.output !== second.height.evidence.output ||
      factKey({ kind: 'regular-polygon', cycle: first.cycle }) !== factKey({ kind: 'regular-polygon', cycle: second.cycle })
    )
      continue;
    const order = new Map([...inferences.keys()].map((id, at) => [id, at]));
    const precedes = (first: string, second: string) => order.get(first)! < order.get(second)!;
    const [earlier, later] = precedes(first.edge.evidence.app, second.edge.evidence.app) ? [first, second] : [second, first];
    return { earlier, later, reuseRadius: precedes(earlier.radius.evidence.app, later.radius.evidence.app) };
  }
}

export interface SemanticExplanationFragment {
  readonly lines: readonly string[];
  /** Mathematical predicates that school notation expresses in words. */
  readonly notes: readonly string[];
  readonly lateralArea?: true;
  readonly paragraphReading?: { readonly title: string; readonly note: string };
  /** Triangles used in a local trace placement or metric comparison. */
  readonly traceTriangles?: readonly Triple[];
  readonly traceAltitude?: ScaledBaseAltitude;
  readonly boxDiagonalNormal?: SemanticInference['boxDiagonalNormal'];
  /** Assertions read through a later formula or an already established geometric result. */
  readonly foldedAssertions?: readonly EvidenceRef[];
  /** Checked geometric reductions read before their arithmetic, retained by note budgeting. */
  readonly reductions?: readonly string[];
  readonly skewPlaneOpening?: true;
  readonly linearDihedralOpening?: true;
  readonly uses: readonly string[];
  readonly aliases: readonly { readonly symbol: string; readonly expression: number }[];
  readonly justifications: readonly {
    readonly owner: string;
    readonly premises: readonly EvidenceRef[];
    readonly conclusions: readonly EvidenceRef[];
    readonly text: string;
    readonly basis: string;
    /** Applicability of this checked theorem instance in the named figure. */
    readonly explanation?: string;
    readonly foundational?: true;
    readonly goals: readonly string[];
    /** The goals that are statements of a relation, and those that name a quantity; the note words them differently. */
    readonly facts: readonly string[];
    readonly quantities: readonly string[];
    /** Every conclusion is bookkeeping the board does not print as a row, so the note does not narrate it either. */
    readonly bookkeeping: boolean;
  }[];
  /** Sentences that announce each auxiliary point the paragraph introduces. */
  readonly introductions: readonly string[];
  /** The construction claims behind `introductions`, for a title when the step proves nothing else. */
  readonly introducedClaims: readonly Claim[];
  /** The points the introductions announce, in the order of `introducedClaims`. */
  readonly introducedPoints: readonly string[];
  /** The definitions of those points: what each one is, in the order of `introducedPoints`. */
  readonly introducedDefinitions: readonly PointDefinition[];
  /** An unsupported display never obtains completeness from its inference owner. */
  readonly obligations: readonly SemanticExplanationGap[];
}

interface DisplayQuantity {
  readonly symbol: string;
  readonly value: string;
}
class UnsupportedDisplay extends Error {}

/** The distance definition reads the length of its certified perpendicular directly. */
function distancePerpendicular(inference: SemanticInference): LineRef | undefined {
  switch (inference.binding.kind) {
    case 'distance.perpendicular':
    case 'distance.from-foot':
    case 'distance.to-line':
    case 'distance.lines-common-perpendicular': {
      const length = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
      return length?.kind === 'length-sq' ? length.segment : undefined;
    }
    default:
      return undefined;
  }
}

/** A perpendicular at a point on an oblique side is read from the two checked, equal interior shares. */
/** Select the exact premise ports that already precede a measurement in the checked proof.
 * The presentation packs these dependencies before their reader, including within one card. */
function measurementPremises(inference: SemanticInference, inferences: ReadonlyMap<string, SemanticInference>) {
  const premises = new Map<string, SemanticAssertion>();
  const visited = new Set<string>();
  const pending = [inference];
  for (const owner of pending) {
    if (visited.has(owner.owner)) continue;
    visited.add(owner.owner);
    for (const premise of owner.premises) {
      const { app, output } = premise.evidence;
      premises.set(stableKey([app, output]), premise);
      const producer = inferences.get(app);
      if (producer && !visited.has(app)) pending.push(producer);
    }
  }
  return [...premises.values()];
}

/** A proved midpoint of the first two thirds of a median has one third of the median on each side. */
function midpointSpanReading(
  inference: SemanticInference,
  inferences: ReadonlyMap<string, SemanticInference>,
  assertions: ReadonlyMap<string, SemanticAssertion>,
) {
  const b = inference.binding;
  if (b.kind !== 'metric.division-pair' && b.kind !== 'metric.division-length') return;
  const measured = inference.conclusions
    .map((ref) => assertions.get(stableKey([ref.app, ref.output]))?.claim)
    .find((claim) => claim?.kind === 'length-sq');
  if (!measured) return;
  const source = measurementPremises(inference, inferences);
  const exclusive = (ref: EvidenceRef, consumer: string) =>
    [...inferences.values()].every(
      ({ owner, premises }) =>
        owner === consumer || !premises.some(({ evidence }) => evidence.app === ref.app && evidence.output === ref.output),
    );
  const otherEnd = (ends: LineRef, end: string) => (ends.includes(end) ? ends.find((point) => point !== end) : undefined);
  for (const inner of measured.segment) {
    const outer = otherEnd(measured.segment, inner)!;
    for (const { claim } of source) {
      if (claim.kind !== 'division' || claim.point !== inner || !radEq(claim.t, HALF)) continue;
      for (const [start, centre] of [
        [claim.a, claim.b],
        [claim.b, claim.a],
      ]) {
        const median = source.find(
          ({ claim: d }) =>
            d.kind === 'division' &&
            d.point === centre &&
            ((d.a === start && d.b === outer && radEq(d.t, radFromRat(rat(2, 3)))) ||
              (d.b === start && d.a === outer && radEq(d.t, radFromRat(rat(1, 3))))),
        );
        const base = source.find(
          ({ claim: length }) => length.kind === 'length-sq' && length.segment.includes(start) && length.segment.includes(centre),
        )?.claim;
        const whole = inference.premises.find(
          ({ claim: length }) => length.kind === 'length-sq' && length.segment.includes(start) && length.segment.includes(outer),
        );
        const direct = base?.kind === 'length-sq' && radEq(base.value, measured.value);
        const fromWhole =
          !direct && whole?.claim.kind === 'length-sq' && radEq(radMul(whole.claim.value, radFromRat(rat(4, 9))), measured.value)
            ? whole.claim
            : undefined;
        if (!median || (!direct && !fromWhole)) continue;
        const composed = inference.premises.find(
          ({ claim: d }) => d.kind === 'division' && d.point === inner && [d.a, d.b].includes(outer),
        );
        const exterior = inference.premises.find(
          ({ claim: d }) => d.kind === 'division' && d.point === outer && [d.a, d.b].includes(start) && [d.a, d.b].includes(centre),
        );
        const folded = [fromWhole ? undefined : whole, composed].flatMap((entry) =>
          entry && exclusive(entry.evidence, inference.owner) ? [entry.evidence] : [],
        );
        const wholeProof = whole && inferences.get(whole.evidence.app);
        const inverse = wholeProof?.premises.find(
          ({ claim: d }) => d.kind === 'division' && d.point === outer && [d.a, d.b].includes(start) && [d.a, d.b].includes(centre),
        );
        const extension = (exterior ?? inverse)?.evidence.app;
        return { start, centre, inner, outer, fromWhole, folded, extension };
      }
    }
  }
  return undefined;
}

/** The same triangle has a checked foot on the sloping base and a checked altitude on its median.
 * Read its area with the two bases once the three operands are available. */
function axialDistanceAreaReading(root: SemanticInference | undefined, inferences: ReadonlyMap<string, SemanticInference>) {
  const goal = root?.binding;
  if (goal?.kind !== 'distance.from-foot' && goal?.kind !== 'distance.perpendicular') return;
  const sameLine = (first: LineRef, second: LineRef) => first.every((point) => second.includes(point));
  const measured = root?.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [goal.point, goal.foot]));
  const inference = measured && inferences.get(measured.evidence.app);
  const b = inference?.binding;
  if (!inference || b?.kind !== 'metric.foot-line-lengths' || measured?.claim.kind !== 'length-sq') return;
  const slant = inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [b.a, b.b]));
  if (slant?.claim.kind !== 'length-sq') return;
  const exclusive = (ref: EvidenceRef, consumer: string) =>
    [...inferences.values()].every(
      ({ owner, premises }) =>
        owner === consumer || !premises.some(({ evidence }) => evidence.app === ref.app && evidence.output === ref.output),
    );
  if (inference.conclusions.some((ref) => ref.output !== measured.evidence.output && !exclusive(ref, inference.owner))) return;
  for (const [apex, baseEnd] of [
    [b.a, b.b],
    [b.b, b.a],
  ]) {
    const diagonal = inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [b.point, apex]));
    const base = inference.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [b.point, baseEnd]));
    const right = diagonal && inferences.get(diagonal.evidence.app);
    if (
      !diagonal ||
      base?.claim.kind !== 'length-sq' ||
      right?.binding.kind !== 'metric.pythagoras' ||
      !exclusive(diagonal.evidence, inference.owner)
    )
      continue;
    const centre = right.binding.at;
    const perpendicular = right.premises.some(
      ({ claim }) =>
        claim.kind === 'orthogonal-directions' &&
        ((sameLine(claim.first, [apex, centre]) && sameLine(claim.second, [b.point, centre])) ||
          (sameLine(claim.second, [apex, centre]) && sameLine(claim.first, [b.point, centre]))),
    );
    const onMedian = measurementPremises(inference, inferences).some(
      ({ claim }) =>
        claim.kind === 'division' &&
        claim.point === centre &&
        sameLine([claim.a, claim.b], [b.point, baseEnd]) &&
        radSign(claim.t) > 0 &&
        radSign(radSub(RAD_ONE, claim.t)) > 0,
    );
    const height = right.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [apex, centre]))?.claim;
    if (
      !perpendicular ||
      !onMedian ||
      height?.kind !== 'length-sq' ||
      !radEq(radMul(base.claim.value, height.value), radMul(slant.claim.value, measured.claim.value))
    )
      continue;
    const halfBase = right.premises.find(({ claim }) => claim.kind === 'length-sq' && sameLine(claim.segment, [b.point, centre]));
    return {
      owner: inference.owner,
      centre,
      triangle: [b.point, apex, baseEnd],
      base: base.claim,
      height,
      slant: slant.claim,
      result: measured.evidence,
      folded: [
        diagonal.evidence,
        ...(halfBase && exclusive(halfBase.evidence, right.owner) ? [halfBase.evidence] : []),
        ...inference.conclusions.filter((ref) => ref.output !== measured.evidence.output && exclusive(ref, inference.owner)),
      ],
    };
  }
  return undefined;
}

/** A foot on the line of a regular hexagon's adjacent side can be measured in its 60° right triangle. */
function hexagonDistanceReading(
  inference: SemanticInference,
  inferences: ReadonlyMap<string, SemanticInference>,
  assertions: ReadonlyMap<string, SemanticAssertion>,
) {
  const b = inference.binding;
  if (b.kind !== 'metric.foot-line-lengths') return;
  const result = inference.conclusions.find((ref) => assertions.get(stableKey([ref.app, ref.output]))?.claim.kind === 'length-sq');
  const distance = result && assertions.get(stableKey([result.app, result.output]))?.claim;
  if (distance?.kind !== 'length-sq') return;
  for (const [near, far] of [
    [b.a, b.b],
    [b.b, b.a],
  ]) {
    const diagonal = inference.premises.find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(b.point) && claim.segment.includes(far),
    );
    const hypotenuse = inference.premises.find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(b.point) && claim.segment.includes(near),
    )?.claim;
    const origin = diagonal && inferences.get(diagonal.evidence.app)?.binding;
    if (
      !diagonal ||
      hypotenuse?.kind !== 'length-sq' ||
      origin?.kind !== 'regular.hexagon-short-chords' ||
      !radEq(distance.value, radMul(hypotenuse.value, radFromRat(rat(3, 4))))
    )
      continue;
    const { cycle } = origin;
    const at = cycle.indexOf(near);
    const adjacent = [cycle[(at + 5) % 6], cycle[(at + 1) % 6]];
    if (at < 0 || !adjacent.includes(b.point) || !adjacent.includes(far)) continue;
    const exclusive = (ref: EvidenceRef) =>
      [...inferences.values()].every(
        ({ owner, premises }) =>
          owner === inference.owner || !premises.some(({ evidence }) => evidence.app === ref.app && evidence.output === ref.output),
      );
    if (inference.conclusions.some((ref) => ref !== result && !exclusive(ref))) continue;
    const folded = [diagonal.evidence, ...inference.conclusions.filter((ref) => ref !== result)].filter(exclusive);
    return { owner: inference.owner, near, far, point: b.point, foot: b.foot, hypotenuse, result, folded };
  }
  return undefined;
}

function dividedHeightReading(root: SemanticInference | undefined, inferences: ReadonlyMap<string, SemanticInference>) {
  if (root?.binding.kind !== 'distance.perpendicular' && root?.binding.kind !== 'distance.from-foot') return;
  const height = root.premises.find(({ claim }) => claim.kind === 'length-sq');
  const proof = height && inferences.get(height.evidence.app);
  if (proof?.binding.kind !== 'similarity.parallel-division') return;
  const b = proof.binding;
  const share = proof.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.point)?.claim;
  if (share?.kind !== 'division' || (share.a !== b.vertex && share.b !== b.vertex)) return;
  const t = share.a === b.vertex ? share.t : radSub(RAD_ONE, share.t);
  const fullHeight = proof.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
  if (radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0 || radEq(t, HALF) || fullHeight?.kind !== 'length-sq') return;
  const normal = root.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
  const transfer = normal && inferences.get(normal.evidence.app);
  const parallel = transfer?.premises.find(({ claim }) => claim.kind === 'parallel-directions');
  const converse = parallel && inferences.get(parallel.evidence.app);
  const comparison = converse?.binding;
  const sameConverse =
    transfer?.binding.kind === 'perpendicular.parallel-normal' &&
    comparison?.kind === 'section.thales-converse' &&
    comparison.apex === b.vertex &&
    sameLine(comparison.first, [b.first, b.second]) &&
    sameLine(comparison.second, [b.point, b.image]);
  return { ...b, producer: proof.owner, converse: sameConverse ? converse?.owner : undefined, t, fullHeight };
}
/** Both unsigned half-lengths may share one row only when their own theorem has a checked midpoint premise. */
function midpointBase(inference: SemanticInference) {
  if (inference.binding.kind !== 'metric.division-length') return undefined;
  const midpoint = inference.premises.some(({ claim }) => claim.kind === 'division' && radEq(claim.t, radFromRat(rat(1, 2))));
  return midpoint ? inference.premises.map(({ claim }) => claim).find((claim) => claim.kind === 'length-sq') : undefined;
}
const HALF = radFromRat(rat(1, 2));
const isMidlineInference = (inference: SemanticInference): boolean =>
  (inference.binding.kind === 'section.thales-converse' || inference.binding.kind === 'section.thales') &&
  inference.premises.filter((premise) => premise.claim.kind === 'division' && radEq(premise.claim.t, HALF)).length ===
    (inference.binding.kind === 'section.thales' ? 1 : 2);
function sameHalfComposition(inference: SemanticInference): boolean {
  const { binding, premises } = inference;
  if (binding.kind !== 'section.scale-compose' || premises.length !== 2) return false;
  return [binding.first, binding.second].every((segment) =>
    premises.some(({ claim }) => {
      if (claim.kind !== 'directed-scale') return false;
      const share = directedScaleValue(claim, segment, binding.via);
      return share !== null && radEq(radAbs(share), HALF);
    }),
  );
}

/** These elementary definitions and incidence axioms share one explicit paragraph justification. */
const foundational = new Set([
  'incidence.definition',
  'incidence.noncollinear',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'incidence.replace-carrier',
  'incidence.replace-collinear',
  'section.collinear-directions',
  'parallel.on-line',
  'section.direction-contained',
  'section.native-face',
  'section.plane-definition',
  'section.noncollinear',
  'definition.box',
  'definition.regular-base',
  'section.division-scale',
  'construction.midpoint',
  'construction.division',
  'construction.line-intersection',
  'construction.parallel-line-intersection',
]);

/** The point a construction claim puts on the board, for the kinds a construction title can announce. */
function introducedPoint(claim: Claim): string | undefined {
  switch (claim.kind) {
    case 'foot-line':
    case 'foot-plane':
      return claim.foot;
    case 'line-position':
      return claim.value === 'intersecting' ? claim.point : undefined;
    case 'division':
    case 'on-line':
    case 'in-plane':
    case 'polygon-centre':
    case 'parallelogram-centre':
    case 'triangle-centroid':
      return claim.point;
    default:
      return undefined;
  }
}

/** Rules whose conclusions are the statement itself or a definition: a given, a construction, a body's definition. */
const statedRule = (rule: string) =>
  rule === 'source.admit' || rule === 'inverse.volume-source' || rule.startsWith('definition.') || rule.startsWith('construction.');

/**
 * Whether the board leaves this conclusion out of the rows of its paragraph. A given, a definition and a construction
 * state their scalar values in the problem or the construction; incidence, definition and construction facts are not
 * lines a teacher writes (a side fact is a phrase of the step that uses it). A derived scalar and the root are always
 * printed. The assertion stays in the checked paragraph: only its row is omitted.
 */
function isBookkeepingAssertion(
  assertion: SemanticAssertion,
  inference: Pick<SemanticInference, 'rule' | 'binding'> | undefined,
  root?: EvidenceRef,
): boolean {
  if (!inference) return false;
  if (root && stableKey([assertion.evidence.app, assertion.evidence.output]) === stableKey([root.app, root.output])) return false;
  if (statedRule(inference.rule)) return true;
  // Reading the area of one triangle as a polygon preserves both its vertices and its displayed value.
  if (
    assertion.claim.kind === 'polygon-area-sq' &&
    (inference.binding.kind === 'area.triangle-polygon' ||
      (inference.binding.kind === 'section.area-fan' && inference.binding.triangles.length === 1))
  )
    return true;
  // A point put on a plane by a parallel line is a theorem's conclusion, not a routine incidence: a linear angle rests on it.
  if (inference.rule === 'incidence.parallel-carrier') return false;
  return assertion.reading === 'predicate' && (foundational.has(inference.rule) || schoolRuleWeight(inference.rule as RuleId) === 0);
}

/** The assertions of a paragraph a reader sees as rows, before the fallback for a paragraph made only of bookkeeping. */
export function mainAssertions(node: SemanticExplanationNode, root?: EvidenceRef): readonly SemanticAssertion[] {
  const rules = new Map(node.inferences.map((inference) => [inference.owner, inference]));
  return node.assertions.filter((assertion) => {
    const inference = rules.get(assertion.evidence.app);
    return !isBookkeepingAssertion(assertion, inference, root) && !alreadyEstablishedFoot(inference, rules);
  });
}

/** An already established altitude also gives its perpendicular foot. */
function alreadyEstablishedFoot(inference: SemanticInference | undefined, inferences: ReadonlyMap<string, SemanticInference>): boolean {
  if (inference?.binding.kind !== 'projection.foot-line') return false;
  const b = inference.binding;
  return inference.premises.some(({ claim, evidence }) => {
    if (claim.kind !== 'orthogonal-directions') return false;
    const source = inferences.get(evidence.app)?.binding;
    return (
      (source?.kind === 'regular.inscribed-right-angle' && source.vertex === b.foot && b.line.includes(b.foot)) ||
      (source?.kind === 'square.diagonals' && source.centre === b.foot && b.line.includes(b.foot)) ||
      (source?.kind === 'metric.isosceles-altitude' &&
        source.midpoint === b.foot &&
        source.vertex === b.point &&
        stableKey(canonicalLine([source.a, source.b])) === stableKey(canonicalLine(b.line)))
    );
  });
}

/** A qualitative conclusion exposes its relational witnesses, including the parallel direction that gives a zero angle. */
function supportingAssertionPlan(
  checked: Pick<CheckedSemanticExplanation, 'nodes'>,
  root?: EvidenceRef,
): ReadonlyMap<string, ReadonlySet<string>> {
  const key = (ref: EvidenceRef) => stableKey([ref.app, ref.output]);
  const rootKey = root ? key(root) : '';
  const plan = new Map<string, ReadonlySet<string>>();
  const rootAssertion = root && checked.nodes.flatMap((entry) => entry.assertions).find((entry) => key(entry.evidence) === rootKey);
  const rootInference =
    rootAssertion?.claim.kind === 'angle' && rootAssertion.claim.target.kind === 'line-plane'
      ? checked.nodes.flatMap((node) => node.inferences).find((inference) => inference.owner === rootAssertion.evidence.app)
      : undefined;
  if (rootInference?.rule === 'angle.line-plane-parallel') {
    const direction = rootInference.premises.find(
      ({ claim }) => claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments',
    );
    if (direction) {
      const source = checked.nodes.find((node) =>
        node.inferences.some(({ owner, rule }) => owner === direction.evidence.app && rule === 'parallel.midpoint-transfer'),
      );
      if (source) plan.set(source.id, new Set([key(direction.evidence)]));
    }
  }
  if (rootAssertion?.claim.kind === 'section-area-sq')
    for (const node of checked.nodes) {
      const translations = node.inferences.filter(
        ({ binding }) => binding.kind === 'parallel.midpoint-transfer' || binding.kind === 'section.parallel-division-transfer',
      );
      const witnesses = translations.flatMap(({ owner }) => {
        const outputs = node.assertions.filter(({ evidence }) => evidence.app === owner);
        const witness = outputs.find(({ claim }) => claim.kind === 'equal-directed-segments') ?? outputs[0];
        return witness ? [key(witness.evidence)] : [];
      });
      if (witnesses.length) plan.set(node.id, new Set(witnesses));
    }
  if (rootAssertion?.reading === 'predicate') {
    const inferences = new Map(checked.nodes.flatMap((entry) => entry.inferences).map((entry) => [entry.owner, entry]));
    const meaningful = new Set<Claim['kind']>([
      'parallel-directions',
      'orthogonal-directions',
      'line-in-plane',
      'line-perp-plane',
      'line-plane-parallel',
      'equal-length',
      'equal-directed-segments',
    ]);
    // Nodes are checked in presentation order; one traversal assigns each hidden relationship to its first consumer.
    const visited = new Set<string>();
    for (const node of checked.nodes) {
      const selected = new Set<string>();
      const visit = (assertion: SemanticAssertion) => {
        const id = key(assertion.evidence);
        if (visited.has(id)) return;
        visited.add(id);
        const producer = inferences.get(assertion.evidence.app);
        if (!isBookkeepingAssertion(assertion, producer, root)) return;
        if (meaningful.has(assertion.claim.kind)) selected.add(id);
        for (const premise of producer?.premises ?? []) visit(premise);
      };
      const visibleOwners = new Set(
        node.assertions
          .filter((entry) => !isBookkeepingAssertion(entry, inferences.get(entry.evidence.app), root))
          .map((entry) => entry.evidence.app),
      );
      for (const inference of node.inferences)
        if (visibleOwners.has(inference.owner)) for (const premise of inference.premises) visit(premise);
      plan.set(node.id, selected);
    }
  }
  return plan;
}

/** Render one checked mathematical paragraph; locale and allocated names do not alter its semantics. */
export function renderSemanticExplanationNode(
  checked: CheckedSemanticExplanation,
  nodeId: string,
  naming: GraphNamingContext,
  grouped = false,
  rootEvidence?: EvidenceRef,
  reservedSymbols: readonly string[] = [],
): SemanticExplanationFragment {
  requireCheckedSemanticExplanation(checked);
  return budgetSemanticNode(checked, nodeId, naming, grouped, rootEvidence, reservedSymbols);
}

/**
 * The same rows for a paragraph of a proposal that has not been checked yet. Packing asks only how much a candidate
 * paragraph writes; nothing it returns is published, and the packed partition is then checked and rendered by
 * `renderSemanticExplanationNode`.
 */
export function budgetSemanticNode(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  nodeId: string,
  naming: GraphNamingContext,
  grouped = false,
  rootEvidence?: EvidenceRef,
  reservedSymbols: readonly string[] = [],
): SemanticExplanationFragment {
  const node = checked.nodes.find((entry) => entry.id === nodeId);
  // A paragraph made only of bookkeeping prints it: a step is never an empty board.
  const showBookkeeping = !!node && mainAssertions(node, rootEvidence).length === 0;
  return renderNodeRows(checked, nodeId, naming, grouped, rootEvidence, reservedSymbols, showBookkeeping).fragment;
}

/** What every paragraph of one checked explanation shares: read from the whole, not from the paragraph being rendered. */
interface WholeExplanation {
  readonly inferences: ReadonlyMap<string, SemanticInference>;
  readonly supporting: ReadonlyMap<string, ReadonlySet<string>>;
  readonly angles: ReadonlyMap<string, string>;
  readonly angleTargets: ReadonlyMap<string, AngleTarget>;
  readonly sameAngle: ReadonlyMap<string, string>;
  readonly legTangent: ReturnType<typeof legTangentForGoal>;
  readonly solidDiagonals: ReturnType<typeof congruentSolidDiagonals>;
  readonly lateralReading: ReturnType<typeof sectionPyramidLateralReading>;
  readonly expressions: ReadonlyMap<number, CheckedSemanticExplanation['expressions'][number]>;
  readonly knownMagnitude: (id: number) => boolean;
  readonly byEvidence: ReadonlyMap<string, SemanticAssertion>;
  readonly quantities: ReadonlyMap<string, ReadonlyMap<string, { assertion: SemanticAssertion; reading: SemanticReading }>>;
}
const wholes = new WeakMap<object, Map<string, WholeExplanation>>();
/** The packing renders many paragraphs of one proposal, in both locales: the whole is read once per proposal and root. */
function wholeOf(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  rootEvidence: EvidenceRef | undefined,
): WholeExplanation {
  const byRoot = wholes.get(checked) ?? new Map<string, WholeExplanation>();
  wholes.set(checked, byRoot);
  const rootKey = rootEvidence ? stableKey([rootEvidence.app, rootEvidence.output]) : '';
  const known = byRoot.get(rootKey) ?? readWhole(checked, rootEvidence);
  byRoot.set(rootKey, known);
  return known;
}
function readWhole(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  rootEvidence: EvidenceRef | undefined,
): WholeExplanation {
  const evidenceKey = (evidence: EvidenceRef) => stableKey([evidence.app, evidence.output]);
  const supporting = supportingAssertionPlan(checked, rootEvidence);
  /** The angles the paragraphs speak of: the root one is φ, any other is named by its own points (cos ∠AMC), never by a letter. */
  const angles = new Map<string, string>();
  const angleTargets = new Map<string, AngleTarget>();
  // A dihedral angle read off its linear angle, or off another point of its half-plane, is that angle: it has no symbol or rows
  // of its own, and the angle it equals stands for it.
  const sameAngle = new Map<string, string>();
  const inferences = new Map(checked.nodes.flatMap((entry) => entry.inferences).map((inference) => [inference.owner, inference]));
  for (const inference of inferences.values()) {
    const kind = inference.binding.kind;
    if (
      kind !== 'angle.linear-dihedral' &&
      kind !== 'angle.dihedral-half-plane' &&
      kind !== 'angle.planes' &&
      kind !== 'angle.line-plane-section'
    )
      continue;
    const premise = inference.premises.find((entry) => entry.claim.kind === 'angle');
    // The angle between planes is the acute one: it is the dihedral angle only where that is not obtuse.
    if (kind === 'angle.planes' && !(premise?.claim.kind === 'angle' && premise.claim.value.cosSign >= 0)) continue;
    if (premise && inference.conclusions.length === 1) sameAngle.set(evidenceKey(inference.conclusions[0]), evidenceKey(premise.evidence));
  }
  const baseAngle = (key: string): string => (sameAngle.has(key) ? baseAngle(sameAngle.get(key)!) : key);
  const isRoot = (evidence: EvidenceRef) => !!rootEvidence && evidenceKey(evidence) === evidenceKey(rootEvidence);
  const angleAssertions = checked.nodes.flatMap((entry) => entry.assertions).filter((assertion) => assertion.claim.kind === 'angle');
  for (const assertion of angleAssertions)
    if (!sameAngle.has(evidenceKey(assertion.evidence)) || isRoot(assertion.evidence)) {
      angles.set(evidenceKey(assertion.evidence), isRoot(assertion.evidence) ? '\\varphi' : '');
      if (assertion.claim.kind === 'angle' && !isRoot(assertion.evidence))
        angleTargets.set(evidenceKey(assertion.evidence), assertion.claim.target);
    }
  for (const assertion of angleAssertions) {
    const key = evidenceKey(assertion.evidence);
    if (!angles.has(key) && angles.has(baseAngle(key))) {
      angles.set(key, angles.get(baseAngle(key))!);
      const target = angleTargets.get(baseAngle(key));
      if (target) angleTargets.set(key, target);
    }
  }
  const expressions = new Map(checked.expressions.map((expression) => [expression.id, expression]));
  const knownMagnitude = (id: number): boolean => {
    const expression = expressions.get(id);
    return expression?.kind === 'operation' && expression.operation === 'absolute' && expression.value !== undefined;
  };
  const claims = checked.nodes.flatMap((entry) => [...entry.assertions, ...entry.inferences.flatMap((inference) => inference.premises)]);
  const byEvidence = new Map(claims.map((assertion) => [evidenceKey(assertion.evidence), assertion]));
  const quantities = new Map<string, Map<string, { assertion: SemanticAssertion; reading: SemanticReading }>>();
  const remember = (key: string, assertion: SemanticAssertion, reading: SemanticReading) => {
    const entries = quantities.get(key) ?? new Map();
    entries.set(evidenceKey(assertion.evidence), { assertion, reading });
    quantities.set(key, entries);
  };
  for (const assertion of claims) {
    if (!scalarValue(assertion.claim)) continue;
    remember(
      schoolArithmeticQuantityKey(assertion.claim),
      assertion,
      assertion.claim.kind === 'angle' ? 'cos-squared' : assertion.claim.kind.endsWith('-sq') ? 'squared' : 'scalar',
    );
    if (assertion.claim.kind.endsWith('-sq'))
      remember(stableKey(['given-value', schoolArithmeticQuantityKey(assertion.claim)]), assertion, 'positive-root');
  }
  const legTangent = rootEvidence && legTangentForGoal(byEvidence.get(evidenceKey(rootEvidence)), inferences);
  const solidDiagonals = congruentSolidDiagonals(checked.nodes, inferences, rootEvidence && inferences.get(rootEvidence.app));
  return {
    inferences,
    supporting,
    angles,
    angleTargets,
    sameAngle,
    legTangent,
    solidDiagonals,
    lateralReading:
      rootEvidence && inferences.get(rootEvidence.app)?.binding.kind === 'section.area-goal'
        ? sectionPyramidLateralReading(inferences)
        : undefined,
    expressions,
    knownMagnitude,
    byEvidence,
    quantities,
  };
}

function renderNodeRows(
  checked: Pick<CheckedSemanticExplanation, 'nodes' | 'expressions'>,
  nodeId: string,
  naming: GraphNamingContext,
  grouped: boolean,
  rootEvidence: EvidenceRef | undefined,
  reservedSymbols: readonly string[],
  showBookkeeping: boolean,
): { readonly fragment: SemanticExplanationFragment; readonly lines: readonly string[]; readonly omitted: boolean } {
  const node = checked.nodes.find((entry) => entry.id === nodeId);
  if (!node) throw Error('Semantic explanation renderer: unknown checked paragraph');
  const evidenceKey = (evidence: EvidenceRef) => stableKey([evidence.app, evidence.output]);
  const whole = wholeOf(checked, rootEvidence);
  const { inferences, angles, angleTargets, sameAngle, legTangent, solidDiagonals, expressions, knownMagnitude, byEvidence, quantities } =
    whole;
  const { lateralReading } = whole;
  const localInferences = new Map(node.inferences.map((inference) => [inference.owner, inference]));
  const exteriorAltitudes = new Map(
    node.inferences.flatMap((inference) => {
      const altitude = exteriorHexagonAltitude(inference);
      return altitude && node.introductions.some(({ point, owner }) => point === altitude.foot && owner === altitude.division)
        ? [[inference.owner, altitude] as const]
        : [];
    }),
  );
  const supporting = whole.supporting.get(node.id) ?? new Set<string>();
  const isRoot = (evidence: EvidenceRef) => !!rootEvidence && evidenceKey(evidence) === evidenceKey(rootEvidence);
  const rootInference = rootEvidence && inferences.get(rootEvidence.app);
  const distanceTriangle = pointLineRightTriangle(rootInference, (owner) => inferences.get(owner));
  const distanceReflection =
    rootInference?.binding.kind === 'distance.equal-transfer'
      ? node.inferences.find(
          ({ owner, binding }) =>
            binding.kind === 'distance.central-symmetry' && rootInference.premises.some(({ evidence }) => evidence.app === owner),
        )
      : undefined;
  const squarePyramidApothem = (inference: SemanticInference, result: SemanticAssertion) => {
    const binding = inference.binding;
    if (binding.kind !== 'pyramid.face-apothem' || !binding.centre || result.claim.kind !== 'length-sq') return undefined;
    const radius = inference.arithmetic.namedIntermediates?.find((entry) => entry.role === 'base-inradius-squared');
    if (!radius || radius.cycle.length !== 4) return undefined;
    const centre = inference.premises.find(({ claim }) => claim.kind === 'polygon-centre' && claim.point === binding.centre)?.claim;
    const side = inference.premises.find(
      ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(binding.side)),
    )?.claim;
    if (
      centre?.kind !== 'polygon-centre' ||
      side?.kind !== 'length-sq' ||
      factKey({ kind: 'convex-polygon', cycle: centre.cycle }) !== factKey({ kind: 'convex-polygon', cycle: radius.cycle })
    )
      return undefined;
    const sum = result.expression === undefined ? undefined : expressions.get(result.expression);
    if (sum?.kind !== 'operation' || sum.operation !== 'add' || !sum.operands.includes(radius.expression)) return undefined;
    const [first, second] = sum.operands;
    const height = expressions.get(first === radius.expression ? second : first);
    const radiusValue = expressions.get(radius.expression)?.value;
    if (
      height?.kind !== 'quantity' ||
      height.source?.kind !== 'pyramid-height-squared' ||
      height.source.apex !== binding.apex ||
      factKey({ kind: 'convex-polygon', cycle: height.source.cycle }) !== factKey({ kind: 'convex-polygon', cycle: radius.cycle }) ||
      !height.value ||
      !radiusValue ||
      !radEq(radiusValue, radMulRat(side.value, rat(1, 4)))
    )
      return undefined;
    return { binding, centre: binding.centre, side, radius, radiusValue, heightValue: height.value };
  };
  const { perpendicularCarrier, prismChordComparison } = naming;
  const chordReference = prismChordComparison && byEvidence.get(evidenceKey(prismChordComparison.reference))?.claim;
  const paragraphKnowsPoints = (paragraph: SemanticExplanationNode, points: readonly string[]) => {
    const refs = new Set(points);
    const ancestry = new Set([paragraph.id]);
    for (let at = checked.nodes.indexOf(paragraph); at >= 0; at--) {
      const earlier = checked.nodes[at];
      if (ancestry.has(earlier.id)) for (const dependency of earlier.dependencies) ancestry.add(dependency);
    }
    return checked.nodes.every((entry) => ancestry.has(entry.id) || entry.introductions.every(({ point }) => !refs.has(point)));
  };
  const projectedDihedral = sharedEdgeRightDihedral(rootInference, (owner) => inferences.get(owner));
  const dihedralOpening = (() => {
    if (!rootInference || !projectedDihedral) return;
    const owner = sharedDihedralOpeningOwner(
      projectedDihedral,
      checked.nodes.flatMap(({ owners }) => owners),
    );
    const opening = owner && checked.nodes.find(({ owners }) => owners.includes(owner));
    // An earlier sibling can establish the foot without making its name available to this paragraph.
    if (opening && paragraphKnowsPoints(opening, [...rootInference.definitions.map(({ point }) => point), projectedDihedral.at]))
      return owner;
  })();
  const sectionCycle = (cycle: readonly string[]) =>
    naming.sectionOrder && factKey({ kind: 'convex-polygon', cycle: naming.sectionOrder }) === factKey({ kind: 'convex-polygon', cycle })
      ? naming.sectionOrder
      : cycle;
  const contourCycle = rootInference?.binding.kind === 'section.area-goal' ? sectionCycle(rootInference.binding.cycle) : undefined;
  const printedContour = (cycle: readonly string[]) =>
    contourCycle && factKey({ kind: 'convex-polygon', cycle }) === factKey({ kind: 'convex-polygon', cycle: contourCycle })
      ? contourCycle
      : cycle;
  const baseAreaOrder = homotheticBaseAreaOrder(rootInference, inferences, naming.sectionOrder);
  const printedAreaContour = (claim: Extract<Claim, { kind: 'polygon-area-sq' }>) =>
    baseAreaOrder && factKey(claim) === baseAreaOrder.fact ? baseAreaOrder.cycle : printedContour(claim.cycle);
  const isoscelesSectionFoot = node.inferences
    .flatMap(({ binding, premises }) =>
      binding.kind === 'metric.isosceles-trapezoid-altitude'
        ? premises.filter(({ claim }) => claim.kind === 'foot-line' && claim.foot === binding.foot)
        : [],
    )
    .find(({ evidence }) => localInferences.get(evidence.app)?.binding.kind === 'construction.foot-line');
  const skewOpening = (() => {
    if (!rootInference || rootInference.binding.kind !== 'distance.lines-plane') return;
    const { binding, premises } = rootInference;
    const metric = premises.find(({ claim }) => claim.kind === 'distance-sq');
    const direction = premises.find(({ claim }) => claim.kind === 'not-parallel-directions' || claim.kind === 'angle');
    if (!metric || !direction) return;
    const carriers = new Set(premises.filter((premise) => premise !== metric && premise !== direction).map(({ evidence }) => evidence.app));
    const opening = [...checked.nodes].reverse().find((paragraph) => paragraph.owners.some((owner) => carriers.has(owner)));
    if (!opening || opening.id !== nodeId || opening.owners.includes(rootInference.owner)) return;
    const earlier = checked.nodes.slice(0, checked.nodes.indexOf(opening) + 1);
    if (earlier.some((paragraph) => paragraph.owners.includes(metric.evidence.app))) return;
    if (
      !paragraphKnowsPoints(
        opening,
        rootInference.definitions.map(({ point }) => point),
      )
    )
      return;
    return {
      node: opening.id,
      binding,
      verified: earlier.some((paragraph) => paragraph.owners.includes(direction.evidence.app)),
    };
  })();
  const dihedralSquares =
    rootInference?.binding.kind === 'angle.dihedral-half-plane'
      ? [...inferences.values()].flatMap(({ binding }) => (binding.kind === 'square.centre' ? [binding] : []))
      : [];
  const previousNodes = checked.nodes.slice(
    0,
    checked.nodes.findIndex((entry) => entry.id === node.id),
  );
  const equilateralMedians = previousEquilateralMedians(node, previousNodes);
  const squareKey = (cycle: readonly string[]) => factKey({ kind: 'convex-polygon', cycle });
  // The crossing and perpendicularity of the square's diagonals already locate the common foot.
  // A second midpoint proof can leave the board if nobody uses its division as a measure.
  const foldedDihedralSquare = (() => {
    if (!dihedralOpening || !projectedDihedral?.squareCycle) return new Set<string>();
    const consumers = (owner: string) =>
      [...inferences.values()].filter(({ premises }) => premises.some(({ evidence }) => evidence.app === owner));
    const square = squareKey(projectedDihedral.squareCycle);
    const midpoints = [...inferences.values()].filter(
      ({ owner, binding }) =>
        binding.kind === 'section.diagonal-midpoints' &&
        binding.point === projectedDihedral.at &&
        squareKey(binding.cycle) === square &&
        consumers(owner).every(({ binding: use }) => use.kind === 'incidence.affine' || use.kind === 'incidence.definition'),
    );
    const folded = new Set(midpoints.map(({ owner }) => owner));
    for (const midpoint of midpoints)
      for (const { evidence } of midpoint.premises) {
        const binding = inferences.get(evidence.app)?.binding;
        if (
          binding?.kind === 'section.parallelogram' &&
          squareKey(binding.cycle) === square &&
          consumers(evidence.app).every(({ owner }) => folded.has(owner))
        )
          folded.add(evidence.app);
      }
    return folded;
  })();
  const priorSquareDiagonals =
    rootInference?.binding.kind === 'angle.line-plane-distance'
      ? previousNodes.flatMap(({ inferences }) =>
          inferences.flatMap(({ binding }) => (binding.kind === 'square.diagonals' ? [binding] : [])),
        )
      : [];
  const coveredSquareInferences = new Set(
    node.inferences.flatMap(({ owner, binding: b }) => {
      if (b.kind === 'section.parallelogram' && priorSquareDiagonals.some(({ square }) => squareKey(square) === squareKey(b.cycle)))
        return [owner];
      if (b.kind !== 'square.centre' || !dihedralSquares.includes(b)) return [];
      const centreEstablished = previousNodes.some(({ assertions }) =>
        assertions.some(
          ({ claim }) => claim.kind === 'polygon-centre' && claim.point === b.centre && squareKey(claim.cycle) === squareKey(b.square),
        ),
      );
      return centreEstablished ? [owner] : [];
    }),
  );
  // Two adjacent vertices lie on different diagonals of the same checked square.
  const equalHalfDiagonal = (inference: SemanticInference) => {
    const b = inference.binding;
    if (b.kind !== 'metric.pythagoras-leg') return;
    const frame = priorSquareDiagonals.find(({ square, centre }) => {
      const at = square.indexOf(b.a);
      return centre === b.at && at >= 0 && (square[(at + 1) % 4] === b.b || square[(at + 3) % 4] === b.b);
    });
    const length = inference.premises.find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.includes(b.at) && claim.segment.includes(b.a),
    )?.claim;
    if (frame && length?.kind === 'length-sq') return { frame, length, segment: [b.b, b.at] as const };
  };
  const commonCarrier = (inference: SemanticInference | undefined) => {
    const binding = inference?.binding;
    if (rootInference?.binding.kind !== 'angle.lines-directions' || binding?.kind !== 'parallel.transitive' || !inference) return undefined;
    const key = stableKey(canonicalLine(binding.via));
    return inference.premises.every(({ evidence }) => {
      const placement = inferences.get(evidence.app)?.binding;
      return placement?.kind === 'parallel.on-line' && stableKey(canonicalLine(placement.second)) === key;
    })
      ? binding.via
      : undefined;
  };
  const coincidentNormal = (() => {
    for (const transfer of node.inferences) {
      if (transfer.binding.kind !== 'perpendicular.parallel-normal') continue;
      const relation = transfer.premises.find(({ claim }) => claim.kind === 'parallel-directions');
      const carrier = relation && commonCarrier(inferences.get(relation.evidence.app));
      if (!carrier) continue;
      const source = transfer.premises.find(
        ({ claim, evidence }) =>
          claim.kind === 'line-perp-plane' && localInferences.get(evidence.app)?.binding.kind === 'perpendicular.two-directions',
      );
      const consumer = node.inferences.find(
        ({ binding, premises }) =>
          binding.kind === 'perpendicular.plane-direction' && premises.some(({ evidence }) => evidence.app === transfer.owner),
      );
      if (source && consumer) return { carrier, transfer: transfer.owner, criterion: source.evidence.app, application: consumer.owner };
    }
  })();
  const sectionGoal = rootInference?.binding.kind;
  const exteriorSectionShare = (t: Rad) =>
    (sectionGoal === 'section.area-goal' ||
      sectionGoal === 'section.boundary' ||
      sectionGoal === 'section.kind-goal' ||
      sectionGoal === 'measure.trace-meeting') &&
    radSign(t) < 0;
  const outlinedRightTriangle =
    rootInference?.binding.kind === 'section.area-goal' ? sectionRightTriangleReading(node.inferences, inferences) : undefined;
  const routineTraceGuards = rootInference?.binding.kind === 'section.area-goal' ? rectangularTraceGuards(inferences) : undefined;
  const medianTrace =
    sectionGoal === 'measure.trace-meeting' && [...inferences.values()].some(({ binding }) => binding.kind === 'centre.medians-cross');
  const medianBookkeeping = new Set<string>();
  const medianCompositions = new Map<string, readonly [Rad, Rad]>();
  if (medianTrace) {
    const all = [...inferences.values()];
    const usesInference = (consumer: SemanticInference, owner: string) => consumer.premises.some(({ evidence }) => evidence.app === owner);
    const explainedMeetings = new Set(
      all.flatMap(({ binding }) =>
        binding.kind === 'centre.medians-cross' || binding.kind === 'section.diagonal-midpoints' ? [binding.point] : [],
      ),
    );
    for (const inference of all)
      if (
        (inference.binding.kind === 'section.transversal-nonparallel' || inference.binding.kind === 'centre.medians-nonparallel') &&
        all
          .filter((consumer) => usesInference(consumer, inference.owner))
          .every(({ binding }) => binding.kind === 'construction.line-intersection' && explainedMeetings.has(binding.point))
      )
        medianBookkeeping.add(inference.owner);
    for (const inference of all) {
      const { binding, premises, owner } = inference;
      if (
        binding.kind === 'section.thales-converse' &&
        all.filter((consumer) => usesInference(consumer, owner)).every((consumer) => medianBookkeeping.has(consumer.owner))
      )
        medianBookkeeping.add(owner);
      if (
        binding.kind !== 'section.scale-compose' ||
        binding.first[0] !== binding.via[0] ||
        binding.via[0] !== binding.second[0] ||
        premises.length !== 2 ||
        !premises.every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'section.division-scale')
      )
        continue;
      const scales = premises.flatMap(({ claim }) => (claim.kind === 'directed-scale' ? [claim] : []));
      const first = scales.map((claim) => directedScaleValue(claim, binding.first, binding.via)).find((value) => value !== null);
      const second = scales.map((claim) => directedScaleValue(claim, binding.via, binding.second)).find((value) => value !== null);
      if (!first || !second || radSign(first) <= 0 || radSign(second) <= 0) continue;
      medianCompositions.set(owner, [first, second]);
      for (const { evidence } of premises)
        if (all.filter((consumer) => usesInference(consumer, evidence.app)).every((consumer) => consumer.owner === owner))
          medianBookkeeping.add(evidence.app);
      for (const consumer of all)
        if (consumer.binding.kind === 'section.scale-as-division' && usesInference(consumer, owner)) medianBookkeeping.add(consumer.owner);
    }
  }
  const directProjection = (() => {
    if (rootInference?.binding.kind !== 'angle.line-plane-projection') return;
    const b = rootInference.binding;
    if (b.foot === b.at || b.foot === b.far) return;
    const placement = rootInference.definitions.find(({ point }) => point === b.far)?.definition;
    if ((placement?.kind !== 'midpoint' && placement?.kind !== 'division') || (placement.a !== b.foot && placement.b !== b.foot)) return;
    const foot = rootInference.premises.find(({ claim }) => claim.kind === 'foot-plane')?.evidence.app;
    const share = placement.kind === 'midpoint' ? HALF : placement.a === b.foot ? placement.t : radSub(RAD_ONE, placement.t);
    const carrier = [placement.a, placement.b] as const;
    return foot ? { binding: b, foot, share, carrier } : undefined;
  })();
  const pyramidAltitude = regularPyramidAltitudeReading(rootInference, (id) => inferences.get(id));
  const projectionShownBefore =
    !!pyramidAltitude ||
    (directProjection &&
      !checked.nodes.some((entry) => entry.owners.includes(directProjection.foot) && entry.owners.includes(rootEvidence!.app)));
  const pyramidFootWithNormal =
    pyramidAltitude && node.owners.includes(pyramidAltitude.foot) && node.owners.includes(pyramidAltitude.normal);
  const pyramidNormalAlreadyShown =
    pyramidAltitude &&
    previousNodes.some((paragraph) =>
      mainAssertions(paragraph, rootEvidence).some(
        ({ claim, evidence }) => claim.kind === 'line-perp-plane' && evidence.app === pyramidAltitude.normal,
      ),
    );
  // The circumcentre can be named directly when the midpoint fact serves only to locate it in the replay.
  const prismCircumcentre = (() => {
    if (rootInference?.binding.kind !== 'solid.prism-volume') return;
    const apothem = [...inferences.values()].map(regularApothemReading).find((entry) => entry !== undefined);
    if (!apothem) return;
    const introduction = node.introductions.find(
      ({ point, definition }) => point === apothem.binding.centre && definition.kind === 'midpoint',
    );
    if (!introduction) return;
    const consumers = [...inferences.values()].filter(({ premises }) =>
      premises.some(({ evidence }) => evidence.app === introduction.owner),
    );
    const [inference] = consumers;
    if (
      consumers.length !== 1 ||
      inference?.binding.kind !== 'regular.centre' ||
      inference.binding.centre !== introduction.point ||
      !node.owners.includes(inference.owner)
    )
      return;
    const assertion = inference.conclusions
      .map((ref) => byEvidence.get(evidenceKey(ref)))
      .find((entry) => entry?.claim.kind === 'polygon-centre' && entry.claim.point === introduction.point);
    if (assertion?.claim.kind !== 'polygon-centre') return;
    return { introduction, inference, claim: assertion.claim };
  })();
  const dividedHeight = dividedHeightReading(rootInference, inferences);
  const dividedHeightConverseFirst =
    !!dividedHeight?.converse &&
    checked.nodes.flatMap(({ owners }) => owners).find((owner) => owner === dividedHeight.converse || owner === dividedHeight.producer) ===
      dividedHeight.converse;
  const duplicateHeightCentre = (inference: SemanticInference) => {
    const b = inference.binding;
    return (
      !!dividedHeight &&
      b.kind === 'regular.centre' &&
      b.cycle.length === 4 &&
      node.inferences.some(
        ({ binding }) =>
          binding.kind === 'square.centre' &&
          binding.centre === b.centre &&
          factKey({ kind: 'square', cycle: binding.square }) === factKey({ kind: 'square', cycle: b.cycle as import('./types').Square }),
      )
    );
  };
  const directLegLength = (inference: SemanticInference | undefined) => {
    if (!inference || !directProjection || radSign(directProjection.share) <= 0 || radSign(radSub(RAD_ONE, directProjection.share)) <= 0)
      return;
    const b = inference.binding;
    if (b.kind !== 'section.scale-length' && b.kind !== 'metric.division-length') return;
    const length = inference.premises.find(
      ({ claim }) => claim.kind === 'length-sq' && claim.segment.every((point) => directProjection.carrier.includes(point)),
    )?.claim;
    return length?.kind === 'length-sq' ? length : undefined;
  };
  const dihedralReduction =
    rootInference?.binding.kind === 'angle.dihedral-half-plane' || rootInference?.binding.kind === 'angle.planes'
      ? inferences.get(rootInference.premises.find(({ claim }) => claim.kind === 'angle')?.evidence.app ?? '')
      : undefined;
  const linearBinding = dihedralReduction?.binding;
  const commonOrigin =
    linearBinding?.kind === 'angle.linear-dihedral' &&
    linearBinding.firstFoot === linearBinding.secondFoot &&
    linearBinding.second === linearBinding.translated
      ? linearBinding
      : undefined;
  const sameRay = (() => {
    const goal = rootInference?.binding;
    const linear = dihedralReduction?.binding;
    if (
      goal?.kind !== 'angle.dihedral-half-plane' ||
      linear?.kind !== 'angle.linear-dihedral' ||
      linear.firstFoot !== linear.secondFoot ||
      linear.second !== linear.translated
    )
      return undefined;
    const at = linear.firstFoot;
    const same = (far: string, near: string) =>
      far === near ||
      [...inferences.values()].some(({ premises }) =>
        premises.some(
          ({ claim }) =>
            claim.kind === 'division' &&
            claim.point === near &&
            stableKey(canonicalLine([claim.a, claim.b])) === stableKey(canonicalLine([far, at])) &&
            radSign(claim.t) > 0 &&
            radSign(radSub(RAD_ONE, claim.t)) > 0,
        ),
      );
    if (!same(goal.first, goal.firstSame) || !same(goal.second, goal.secondSame)) return undefined;
    return { goal, at };
  })();
  const dihedralTangentTogether =
    !dihedralOpening &&
    commonOrigin &&
    legTangent &&
    dihedralReduction &&
    node.owners.includes(rootInference!.owner) &&
    node.owners.includes(legTangent.producer) &&
    legTangent.path.has(rootInference!.owner) &&
    legTangent.path.has(dihedralReduction.owner);
  const explainedProjection = (owner: string): boolean => {
    const projection = localInferences.get(owner);
    const placement = projection?.binding;
    const triangleRight = distanceTriangle && localInferences.get(distanceTriangle.right);
    if (
      triangleRight?.binding.kind === 'perpendicular.three' &&
      (placement?.kind === 'projection.foot-line' || placement?.kind === 'projection.foot-plane') &&
      triangleRight.premises.some(
        ({ claim, evidence }) => evidence.app === owner && (claim.kind === 'foot-line' || claim.kind === 'foot-plane'),
      )
    )
      return true;
    if (
      rootInference?.binding.kind === 'distance.to-line' &&
      placement?.kind === 'projection.foot-line' &&
      rootInference.premises.some(({ claim, evidence }) => claim.kind === 'foot-line' && evidence.app === owner) &&
      node.owners.includes(rootInference.owner)
    )
      return true;
    if (rootInference?.binding.kind === 'angle.dihedral-half-plane' && commonOrigin && placement?.kind === 'projection.foot-line') {
      if (
        placement.line.includes(placement.foot) &&
        projection?.premises.some(
          ({ claim, evidence }) =>
            claim.kind === 'orthogonal-directions' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
        ) &&
        node.inferences.some(
          ({ binding, premises }) => binding.kind === 'perpendicular.three' && premises.some(({ evidence }) => evidence.app === owner),
        )
      )
        return true;
      const midpoint = [...inferences.values()].some(
        ({ binding }) =>
          binding.kind === 'construction.midpoint' &&
          binding.point === placement.foot &&
          placement.line.includes(binding.a) &&
          placement.line.includes(binding.b),
      );
      if (
        midpoint &&
        projection?.premises.some(
          ({ claim, evidence }) =>
            claim.kind === 'orthogonal-directions' && inferences.get(evidence.app)?.binding.kind === 'square.midpoint-radius',
        )
      )
        return true;
    }
    return (
      (!!sameRay ||
        (placement?.kind === 'projection.foot-plane' && (!!commonOrigin || rootInference?.binding.kind === 'distance.share-scale'))) &&
      node.inferences.some(
        ({ binding, premises }) =>
          binding.kind === 'perpendicular.three' &&
          premises.some(({ claim, evidence }) => evidence.app === owner && (claim.kind === 'foot-line' || claim.kind === 'foot-plane')),
      )
    );
  };
  const measureHere =
    rootInference?.binding.kind === 'metric.pythagoras' &&
    [...inferences.values()].some(({ binding }) => binding.kind === 'similarity.parallel-division');
  const midpointSpans = new Map(
    (measureHere ? [...inferences.values()] : []).flatMap((inference) => {
      const span = midpointSpanReading(inference, inferences, byEvidence);
      return span ? [[inference.owner, span] as const] : [];
    }),
  );
  const midpointExtensions = new Map(
    [...midpointSpans.values()].flatMap((span) => (span.extension ? [[span.extension, span] as const] : [])),
  );
  const comparison = rootInference && sharedVolumeBase(rootInference, inferences);
  const sharedComparison =
    comparison &&
    ![...inferences.values()].some(
      (entry) => entry !== rootInference && entry.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(comparison.volume)),
    )
      ? comparison
      : undefined;
  const sharedVolumeOutputs =
    sharedComparison && rootInference && exclusiveVolumeComparison(sharedComparison, rootInference.owner, inferences);
  const faceAltitude = sharedComparison && sharedVolumeOutputs && sharedVolumeAltitude(sharedComparison, inferences);
  const altitudeHere =
    sharedComparison &&
    faceAltitude &&
    rootInference &&
    !node.owners.includes(rootInference.owner) &&
    [sharedComparison.slantRef.app, faceAltitude.perpendicular, faceAltitude.placement].every((owner) => node.owners.includes(owner)) &&
    node.introductions.every(({ point }) => point === sharedComparison.original.foot || point === sharedComparison.face.foot);
  const compareHere =
    sharedComparison &&
    sharedVolumeOutputs &&
    rootInference &&
    node.owners.includes(rootInference.owner) &&
    !node.owners.includes(sharedComparison.slantRef.app) &&
    !node.introductions.length &&
    sharedVolumeOutputs.every(({ app }) => node.owners.includes(app));
  let sharedVolumeLines: string[] | undefined;
  const candidateChain = rootInference && longitudinalVolumeChain(rootInference, inferences);
  const volumeChain =
    candidateChain &&
    checked.nodes.every(
      ({ owners }) =>
        !candidateChain.held.some(({ app }) => owners.includes(app)) ||
        owners.includes(candidateChain.producer) ||
        owners.includes(rootInference!.owner),
    )
      ? candidateChain
      : undefined;
  const axialSection = axialSectionAreaReading(rootInference, inferences);
  const triangularSurface = rootInference?.binding.kind === 'solid.surface-sum' ? equalTriangularSurface(inferences) : undefined;
  const equalVolumeShares =
    volumeChain &&
    volumeChain.stages.length === 3 &&
    new Set(volumeChain.stages.map(({ full }) => full[1])).size === 3 &&
    new Set(volumeChain.stages.map(({ short }) => short[1])).size === 3 &&
    volumeChain.stages.every(
      ({ short, full, share }) =>
        short[0] === volumeChain.stages[0].short[0] && full[0] === short[0] && radEq(share, volumeChain.stages[0].share),
    )
      ? volumeChain.stages[0].share
      : undefined;
  const axialDistance = axialDistanceAreaReading(rootInference, inferences);
  const sideDistance =
    rootInference?.binding.kind === 'distance.share-scale'
      ? [...inferences.values()]
          .map((inference) => hexagonDistanceReading(inference, inferences, byEvidence))
          .find((entry) => entry !== undefined)
      : undefined;
  const sectionTraceSpans = new Map(
    (rootInference?.binding.kind === 'section.area-goal' ? [...inferences.values()] : []).flatMap((inference) => {
      const span = exteriorTraceSpan(inference, inferences, [...byEvidence.values()]);
      return span ? [[inference.owner, span] as const] : [];
    }),
  );
  const foldedDistanceMeasures = [
    ...(sideDistance?.folded ?? []),
    ...(axialDistance?.folded ?? []),
    ...[...midpointSpans.values()].flatMap((span) => span.folded),
    ...[...sectionTraceSpans.values()].flatMap(({ oldDivision }) => (oldDivision ? [oldDivision] : [])),
  ];
  const foldedAssertions = [
    ...foldedDistanceMeasures,
    ...node.assertions.filter(({ claim }) => namedCarrierMembership(claim, perpendicularCarrier)).map(({ evidence }) => evidence),
    ...node.inferences.flatMap(({ owner, conclusions }) =>
      coveredSquareInferences.has(owner) || foldedDihedralSquare.has(owner) ? conclusions : [],
    ),
    ...(compareHere && sharedVolumeOutputs
      ? sharedVolumeOutputs
      : sharedComparison
        ? [sharedComparison.volume]
        : (volumeChain?.held ?? [])),
    ...(axialSection ? [axialSection.diameter] : []),
    ...(triangularSurface ? inferences.get(triangularSurface.transfer)!.conclusions : []),
  ];
  const rightTriangleReduction = (() => {
    if (!rootInference) return;
    const { binding } = rootInference;
    const target = rootEvidence && byEvidence.get(evidenceKey(rootEvidence))?.claim;
    if (target?.kind !== 'angle') return;
    const angle = rootInference.premises.find(({ claim }) => claim.kind === 'angle');
    const measure = angle && inferences.get(angle.evidence.app);
    if (
      !measure ||
      angle?.claim.kind !== 'angle' ||
      angle.claim.value.cosSign <= 0 ||
      (measure.owner !== legTangent?.producer &&
        measure.binding.kind !== 'angle.right-ratio' &&
        measure.binding.kind !== 'angle.right-tangent')
    )
      return;
    const producer = measure.owner;
    if (binding.kind === 'angle.line-plane-projection')
      return { binding, producer, target: target.target, rays: [binding.far, binding.at, binding.foot] as const };
    if (binding.kind === 'angle.line-plane-section')
      return { binding, producer, target: target.target, rays: [binding.far, binding.at, binding.along] as const };
    if (binding.kind === 'angle.lines')
      return { binding, producer, target: target.target, rays: [binding.a, binding.at, binding.b] as const };
  })();
  const rightTriangleReductionTogether =
    rightTriangleReduction && node.owners.includes(rootEvidence!.app) && node.owners.includes(rightTriangleReduction.producer);
  const axial = rootInference?.binding.kind === 'angle.lines' ? axialSymmetry(rootInference, inferences) : undefined;
  const axialDirection = (inference: SemanticInference) => {
    const b = inference.binding;
    return (
      !!axial &&
      b.kind === 'perpendicular.plane-direction' &&
      b.normal.includes(axial.apex) &&
      b.normal.includes(axial.centre) &&
      b.line.includes(axial.centre) &&
      (b.line.includes(axial.firstEnd) || b.line.includes(axial.lastEnd))
    );
  };
  const firstAxialDirection = [...inferences.values()].find(axialDirection)?.owner;
  const pairedRadiiHere = axial?.radii.every((owner) => node.owners.includes(owner));
  const firstAxialRadius = node.owners.find((owner) => axial?.radii.includes(owner));
  const octahedron = rootInference?.binding.kind === 'solid.octahedron-volume' ? rootInference.binding : undefined;
  const octahedronRadii = octahedron
    ? [...inferences.values()].filter(({ binding }) => {
        return (
          binding.kind === 'regular.radius' &&
          binding.cycle.length === 4 &&
          binding.centre === octahedron.centre &&
          octahedron.poles.includes(binding.vertex) &&
          octahedron.poles.every((pole) => binding.cycle.includes(pole))
        );
      })
    : [];
  const pairedOctahedronRadii =
    octahedronRadii.length === 2 &&
    octahedronRadii.every(({ owner }) => node.owners.includes(owner)) &&
    octahedronRadii.every(({ binding }, at) => {
      const other = octahedronRadii[1 - at].binding;
      return (
        binding.kind === 'regular.radius' &&
        other.kind === 'regular.radius' &&
        binding.vertex !== other.vertex &&
        factKey({ kind: 'regular-polygon', cycle: binding.cycle }) === factKey({ kind: 'regular-polygon', cycle: other.cycle })
      );
    });
  const squareCentreHere =
    axial &&
    node.inferences.some(
      ({ binding }) =>
        binding.kind === 'square.centre' &&
        binding.centre === axial.centre &&
        axial.diagonal.segment.every((id) => binding.square.includes(id)),
    );
  const collinearPlacement = (inference: SemanticInference) => {
    if (inference.binding.kind !== 'section.division-solve') return undefined;
    const target = inference.binding.target;
    const division = inference.premises.length === 1 && inference.premises[0].claim;
    const uses = [...inferences.values()].filter((entry) => entry.premises.some(({ evidence }) => evidence.app === inference.owner));
    return division &&
      division.kind === 'division' &&
      uses.length > 0 &&
      uses.every((entry) => entry.binding.kind === 'incidence.affine' || entry.binding.kind === 'incidence.parallel-carrier') &&
      [target.a, target.b].includes(division.point) &&
      [division.a, division.b].includes(target.point) &&
      [division.a, division.b].includes(target.a === division.point ? target.b : target.a) &&
      radSign(division.t) > 0 &&
      radSign(radSub(RAD_ONE, division.t)) > 0
      ? division
      : undefined;
  };
  const baseAngle = (key: string): string => (sameAngle.has(key) ? baseAngle(sameAngle.get(key)!) : key);
  const positiveLengthFactors = new Set(
    node.inferences.flatMap((inference) =>
      inference.binding.kind === 'section.scale-length' ? inference.arithmetic.expressions.filter(knownMagnitude) : [],
    ),
  );
  /** Whether a paragraph this one depends on already states an assertion over the same expression: its derivation is printed there. */
  const derivedEarlier = (expression: number): boolean => {
    const byId = new Map(checked.nodes.map((entry) => [entry.id, entry]));
    const seen = new Set<string>();
    const walk = (id: string): boolean => {
      for (const dependency of byId.get(id)?.dependencies ?? []) {
        if (seen.has(dependency)) continue;
        seen.add(dependency);
        if (byId.get(dependency)?.assertions.some((entry) => entry.expression === expression) || walk(dependency)) return true;
      }
      return false;
    };
    return walk(nodeId);
  };
  const lines: string[] = [],
    angleReductionRows: string[] = [],
    notes: string[] = [],
    reductions: string[] = [],
    uses = new Set<string>(),
    obligations: SemanticExplanationGap[] = [],
    justifications: SemanticExplanationFragment['justifications'][number][] = [],
    aliases: SemanticExplanationFragment['aliases'][number][] = [];
  // A paragraph that only reads one angle off another has no row but the angle: it states it, since a step is never an empty board.
  const aliasOnly =
    node.assertions.length > 0 &&
    node.assertions.every((entry) => entry.claim.kind === 'angle' && sameAngle.has(evidenceKey(entry.evidence)) && !isRoot(entry.evidence));
  // In a construction-only paragraph the nonparallel guard alone does not tell the reader which line to draw.
  const showParallelConstruction =
    node.introductions.length === 1 &&
    node.introductions[0].definition.kind === 'parallel-intersection' &&
    mainAssertions(node, rootEvidence).every((assertion) => assertion.claim.kind === 'not-parallel-directions');
  let omitted = false;
  const add = (row: string) => {
    if (!lines.includes(row)) lines.push(row);
  };
  const addDividedHeightParallel = (height: NonNullable<typeof dividedHeight>) => {
    const { line } = pointNames(activeNaming);
    const { vertex, point, image, first, second, t } = height;
    const share = `\\dfrac{${line([vertex, point])}}{${line([vertex, first])}}`;
    const secondShare = `\\dfrac{${line([vertex, image])}}{${line([vertex, second])}}`;
    add(`${secondShare}=${share}=${radToTex(t)}`);
    add(`${line([point, image])}\\parallel ${line([first, second])}`);
  };
  const incidenceRows = new Map<
    string,
    { readonly index: number; readonly members: string[]; readonly carrier: string; readonly relation: string }
  >();
  /** The rows a chain wider than a row continues on, keyed by the chain in one row. */
  const splittable = new Map<string, readonly string[]>();
  const footLineRows = new Map<string, readonly [string, string]>();
  const equalAreas = new Map<string, { readonly index: number; readonly symbols: string[] }>();
  const equalLengths: { readonly index: number; readonly symbols: string[] }[] = [];
  const commonComputations = new Map<
    string,
    { readonly index: number; readonly symbols: string[]; readonly tail: string; readonly roots: string[]; readonly rootValue?: string }
  >();
  const incidence = (key: string, member: string, relation: string, carrier: string) => {
    let row = incidenceRows.get(key);
    if (!row) {
      row = { index: lines.length, members: [], carrier, relation };
      incidenceRows.set(key, row);
      lines.push('');
    }
    if (!row.members.includes(member)) row.members.push(member);
    lines[row.index] = `${row.members.join(',')}${row.relation} ${row.carrier}`;
  };
  const pointNames = (context: GraphNamingContext) => {
    const tex = (id: string) => {
      uses.add(id);
      return escapeName(context.point(id).name);
    };
    const plain = (ids: readonly string[]) =>
      ids
        .map((id) => {
          uses.add(id);
          return displayName(context.point(id).name);
        })
        .join('');
    const line = (ids: LineRef) => ids.map(tex).join('');
    const plane = (id: string, withBrackets = false) => {
      if (perpendicularCarrier?.plane === id) {
        const label = perpendicularCarrier.triple.map(tex).join('');
        return withBrackets ? `(${label})` : label;
      }
      const definition = readPlaneRef(context.planeRef(id));
      if (typeof definition === 'string') throw new UnsupportedDisplay('The plane has no supported mathematical name');
      const label = formatPlane(
        definition,
        { point: tex, line: (a, b) => line([a, b]), plane: (ids) => ids.map(tex).join('') },
        'field',
        '\\parallel',
      );
      return withBrackets && definition.form === 'points' ? `(${label})` : label;
    };
    const plainPlane = (id: string) => {
      if (perpendicularCarrier?.plane === id) return plain(perpendicularCarrier.triple);
      const definition = readPlaneRef(context.planeRef(id));
      if (typeof definition === 'string') throw new UnsupportedDisplay('The plane has no supported mathematical name');
      return formatPlane(definition, { point: (id) => plain([id]), line: (a, b) => plain([a, b]), plane: plain }, 'bare');
    };
    const polygon = (ids: readonly string[]) => ids.map(tex).join('');
    const vector = (ids: LineRef) => `\\overrightarrow{${line(ids)}}`;
    const angle = (target: AngleTarget): string => {
      switch (target.kind) {
        case 'rays':
          return `\\angle ${tex(target.first)}${tex(target.at)}${tex(target.second)}`;
        case 'lines':
          return `\\angle(${line(target.first)},${line(target.second)})`;
        case 'line-plane':
          return `\\angle(${line(target.line)},${plane(target.plane)})`;
        case 'planes':
          return `\\angle(${plane(target.first)},${plane(target.second)})`;
        case 'dihedral':
          return `\\angle(${tex(target.first)}\\!-\\!${line(target.edge)}\\!-\\!${tex(target.second)})`;
      }
    };
    const planeTriple = (id: string) => {
      const ref = context.planeRef(id);
      return !ref.form && ref.refs.length === 3 ? ref.refs : undefined;
    };
    const parallelLine = (id: string) => {
      const definition = readPlaneRef(context.planeRef(id));
      return typeof definition !== 'string' && definition.form === 'parallel-line' ? definition.line : undefined;
    };
    return { tex, plain, line, plane, plainPlane, planeTriple, parallelLine, polygon, vector, angle };
  };
  const lengthScalePremise = (inference: SemanticInference) =>
    inference.premises.find(({ claim }) => claim.kind === 'directed-scale' || claim.kind === 'equal-directed-segments');
  /** The theorem's name; the length of a median is its own formula, not the general cevian one. */
  const theoremBasis = (inference: SemanticInference): string | undefined => {
    if (midpointBase(inference)) return tr('по определению середины');
    if (
      inference.binding.kind === 'metric.affine-length' &&
      inference.premises.some((premise) => premise.claim.kind === 'division' && radEq(premise.claim.t, radFromRat(rat(1, 2))))
    )
      return tr('по формуле длины медианы');
    // A section that is one triangle is not a partition: its area is the area of that triangle.
    if (inference.binding.kind === 'section.area-fan' && inference.binding.triangles.length === 1)
      return schoolTheoremLabel('area.triangle-polygon');
    if (inference.binding.kind === 'section.scale-length') {
      const premise = lengthScalePremise(inference);
      const source = premise && inferences.get(premise.evidence.app)?.binding.kind;
      if (source === 'section.thales' || source === 'section.thales-converse' || source === 'section.triangle-scale')
        return tr('через отношение длин при подобии');
    }
    return schoolTheoremLabel(inference.binding.kind);
  };
  const squareDiagonalCertificate = (inference: SemanticInference) => {
    const binding = inference.binding;
    if (binding.kind !== 'regular.centre' && binding.kind !== 'regular.diameter-incidence' && binding.kind !== 'square.centre')
      return undefined;
    const cycle = binding.kind === 'square.centre' ? binding.square : binding.cycle;
    return node.inferences.find(
      ({ binding: candidate }) =>
        candidate.kind === 'square.diagonals' &&
        candidate.centre === binding.centre &&
        factKey({ kind: 'convex-polygon', cycle: candidate.square }) === factKey({ kind: 'convex-polygon', cycle }),
    );
  };
  const sectionPlane = rootInference?.binding.kind === 'section.area-goal' ? rootInference.binding.plane : undefined;
  const containedTraceDirection = (meet: Extract<RuleBinding, { kind: 'construction.parallel-intersection' }>) => {
    if (!sectionPlane) return;
    const membership = [...inferences.values()].find(
      ({ binding }) =>
        binding.kind === 'section.parallel-membership' &&
        binding.point === meet.point &&
        binding.through === meet.through &&
        binding.plane === sectionPlane,
    );
    const direction = membership?.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
    if (
      direction?.claim.kind !== 'direction-in-plane' ||
      stableKey(canonicalLine(direction.claim.line)) !== stableKey(canonicalLine(meet.direction))
    )
      return;
    const transfer = inferences.get(direction.evidence.app);
    if (
      transfer?.binding.kind === 'section.direction-transfer' &&
      transfer.premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'direction-in-plane' && inferences.get(evidence.app)?.binding.kind === 'section.direction-contained',
      ) &&
      transfer.premises.some(
        ({ claim, evidence }) => claim.kind === 'parallel-directions' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
      )
    )
      return transfer.binding.reference;
  };
  const centralSquareReason = (square: Square, axis: LineRef, names: ReturnType<typeof pointNames>) =>
    tr(
      'Вершины {{0}} лежат на общей окружности сфер с центрами {{1}} и {{2}} и радиусом в ребро. Четыре равных ребра образуют вписанный ромб, то есть квадрат.',
      [names.plain(square), names.plain([axis[0]]), names.plain([axis[1]])],
    );
  const shortChordRightTriangle = (inference: SemanticInference) => {
    if (
      inference.binding.kind !== 'regular.hexagon-short-chords' &&
      (inference.binding.kind !== 'regular.side-altitude' || !distanceTriangle?.sides.includes(inference.owner))
    )
      return;
    const angles =
      rootInference?.binding.kind === 'section.area-goal'
        ? [...inferences.values()].map(({ binding }) => binding)
        : distanceTriangle?.sides.includes(inference.owner) && distanceTriangle.projectedRight
          ? [distanceTriangle.projectedRight.binding]
          : [];
    const used = inference.conclusions.flatMap((ref) => {
      const claim = byEvidence.get(evidenceKey(ref))?.claim;
      return claim ? [claim] : [];
    });
    return regularShortChordRightFrame(inference.binding, used, angles);
  };
  const applicability = (inference: SemanticInference, names: ReturnType<typeof pointNames>): string | undefined => {
    const b = inference.binding;
    const line = (value: LineRef) => names.plain(value);
    if (b.kind === 'regular.opposite-sides')
      return tr('Противоположные стороны {{0}} и {{1}} правильного многоугольника {{2}} равны и параллельны.', [
        line(b.first),
        line(b.second),
        names.plain(b.cycle),
      ]);
    if (b.kind === 'parallel.translation-composition') {
      const [start, corner, end] = b.first,
        [otherStart, otherCorner, otherEnd] = b.second;
      return tr('Перенос из {{0}} в {{1}} переводит {{2}} в {{3}}, а {{4}} в {{5}}. Поэтому отрезки {{6}} и {{7}} одинаково направлены.', [
        ...[start, otherStart, corner, otherCorner, end, otherEnd].map((id) => names.plain([id])),
        line([start, end]),
        line([otherStart, otherEnd]),
      ]);
    }
    if (b.kind === 'section.scale-length') {
      const premise = lengthScalePremise(inference);
      if (premise?.claim.kind === 'equal-directed-segments') {
        const source = inferences.get(premise.evidence.app)?.binding.kind;
        const segments = [line(b.first), line(b.second)];
        return source === 'definition.prism' || source === 'definition.general-extrusion'
          ? tr('Перенос между основаниями даёт {{0}} = {{1}}.', segments)
          : tr('Длины {{0}} и {{1}} равны, поскольку равные векторы имеют равные длины.', segments);
      }
    }
    if (b.kind === 'body.pyramid' && inference.owner === rootInference?.owner)
      return tr(
        'Перпендикуляр {{0}} встречает плоскость основания в {{1}}, поэтому {{2}} лежит вне неё. Выпуклое основание {{3}} и вершина {{2}} задают пирамиду.',
        [line([b.foot, b.apex]), names.plain([b.foot]), names.plain([b.apex]), names.plain(b.base)],
      );
    if (b.kind === 'body.regular-tetrahedron' && b.squareFaces)
      return tr(
        'Рёбра в указанном порядке — диагонали граней {{0}}. Соседние квадраты имеют общую сторону, поэтому все шесть квадратов равны и их диагонали равны. Все грани тетраэдра равносторонние.',
        [b.squareFaces.map(names.plain).join(', ')],
      );
    if (b.kind === 'parallel.transitive' && commonCarrier(inference)) {
      const carrier = b.via;
      const points = [...new Set([...b.first, ...b.second])].filter((point) => !carrier.includes(point));
      if (points.length === 2)
        return tr('Точки {{0}} и {{1}} лежат на прямой {{2}}.', [names.plain([points[0]]), names.plain([points[1]]), line(carrier)]);
    }
    if (b.kind === 'parallel.transitive' && b.first.some((point) => b.second.includes(point)))
      return tr('Точки {{0}} лежат на одной прямой {{1}}.', [
        [...new Set([...b.first, ...b.second])].map((point) => names.plain([point])).join(', '),
        line(b.second),
      ]);
    if (b.kind === 'parallel.on-line' || b.kind === 'section.collinear-directions') {
      const carrier = b.kind === 'section.collinear-directions' ? b.carrier : b.second;
      return tr('Точки {{0}} лежат на одной прямой {{1}}.', [
        [...new Set([...b.first, ...b.second])].map((point) => names.plain([point])).join(', '),
        line(carrier),
      ]);
    }
    if (b.kind === 'perpendicular.bisector-plane') {
      const equalities = b.witnesses.map((point) => `${line([point, b.ends[0]])} = ${line([point, b.ends[1]])}`).join(', ');
      return tr(
        '{{0}}. Три точки {{1}} определяют серединную плоскость отрезка {{2}}. Перпендикуляр {{3}} проходит через середину {{4}} этого отрезка.',
        [
          equalities,
          b.witnesses.map((point) => names.plain([point])).join(', '),
          line(b.ends),
          line([b.ends[0], b.midpoint]),
          names.plain([b.midpoint]),
        ],
      );
    }
    if (b.kind === 'perpendicular.two-directions')
      return perpendicularPlaneReason(
        line(coincidentNormal?.criterion === inference.owner ? coincidentNormal.carrier : b.line),
        line(b.first),
        line(b.second),
        names.plain([b.intersection]),
        names.plainPlane(b.plane),
      );
    if (b.kind === 'centre.medians-cross')
      return tr(
        '{{0}} и {{1}} — медианы треугольника {{2}}. Их точка пересечения {{3}} делит каждую медиану в отношении 2 : 1 от вершины.',
        [line([b.triangle[0], b.first]), line([b.triangle[1], b.second]), names.plain(b.triangle), names.plain([b.point])],
      );
    if (medianTrace && b.kind === 'measure.trace-meeting' && b.measure === 'ratio') {
      const membership = inference.premises.find(({ claim }) => claim.kind === 'in-plane');
      const source = membership && inferences.get(membership.evidence.app)?.binding;
      if (source?.kind === 'incidence.point-on-contained-line')
        return tr('Точки {{0}} и {{1}} лежат в секущей плоскости, поэтому {{2}} — точка её пересечения с прямой {{3}}.', [
          names.plain([source.line[0]]),
          names.plain([source.line[1]]),
          names.plain([b.point]),
          line([b.a, b.b]),
        ]);
    }
    if (medianCompositions.has(inference.owner)) return tr('Перемножаем доли на отрезках с общим началом.');
    if (b.kind === 'square.diagonal-directions') {
      const source = inference.premises.find(
        ({ claim, evidence }) => claim.kind === 'square' && inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
      )?.evidence.app;
      const otherSquare =
        source &&
        [...inferences.values()].find(
          (entry) =>
            entry.binding.kind === 'area.right-triangle' &&
            entry.rightAngleSquare &&
            factKey({ kind: 'square', cycle: entry.rightAngleSquare }) !== factKey({ kind: 'square', cycle: b.square }) &&
            entry.premises.some(({ claim, evidence }) => claim.kind === 'orthogonal-directions' && evidence.app === source),
        )?.rightAngleSquare;
      if (otherSquare)
        return tr(
          'Главные диагонали правильного октаэдра равны, взаимно перпендикулярны и делятся пополам в центре. Поэтому {{0}} и {{1}} — квадраты, и {{2}} ⟂ {{3}}.',
          [names.plain(otherSquare), names.plain(b.square), line([b.square[0], b.square[2]]), line([b.square[1], b.square[3]])],
        );
      return tr('Диагонали {{0}} и {{1}} квадрата {{2}} перпендикулярны.', [
        line([b.square[0], b.square[2]]),
        line([b.square[1], b.square[3]]),
        names.plain(b.square),
      ]);
    }
    if (octahedron && b.kind === 'octahedron.central-axes') {
      const [firstBase, secondBase, thirdBase, fourthBase] = b.equator;
      const [first, second] = b.poles;
      return tr(
        'Диагонали квадратов {{0}} и {{1}} пересекаются в {{5}} под прямым углом. Поэтому {{2}} перпендикулярна обеим диагоналям {{3}} и {{4}} основания, а {{5}} — основание обеих высот.',
        [
          names.plain([first, firstBase, second, thirdBase]),
          names.plain([first, secondBase, second, fourthBase]),
          line(b.poles),
          line([firstBase, thirdBase]),
          line([secondBase, fourthBase]),
          names.plain([b.centre]),
        ],
      );
    }
    if (b.kind === 'square.diagonals') {
      const diagonals = tr('Диагонали {{0}} и {{1}} квадрата {{2}} перпендикулярны и пересекаются в центре {{3}}.', [
        line([b.square[0], b.square[2]]),
        line([b.square[1], b.square[3]]),
        names.plain(b.square),
        names.plain([b.centre]),
      ]);
      const axis = inference.octahedronSquareAxis;
      return axis ? `${centralSquareReason(b.square, axis, names)} ${diagonals}` : diagonals;
    }
    if (b.kind === 'regular.centre' && b.cycle.length === 4) {
      const source = inference.premises.find(
        ({ claim, evidence }) => claim.kind === 'regular-polygon' && inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
      )?.evidence.app;
      const division = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      if (source && division?.kind === 'division') {
        const centres = [...inferences.values()].flatMap(({ binding, premises }) => {
          if (
            binding.kind !== 'regular.centre' ||
            binding.cycle.length !== 4 ||
            binding.centre !== b.centre ||
            !premises.some(({ claim, evidence }) => claim.kind === 'regular-polygon' && evidence.app === source)
          )
            return [];
          const first = binding.cycle.indexOf(division.a);
          const second = binding.cycle.indexOf(division.b);
          return first >= 0 && second >= 0 && Math.abs(first - second) === 2 ? [binding.cycle] : [];
        });
        const isAreaSquare = [...inferences.values()].some(
          ({ binding, rightAngleSquare }) =>
            binding.kind === 'area.right-triangle' &&
            rightAngleSquare &&
            factKey({ kind: 'square', cycle: rightAngleSquare }) ===
              factKey({ kind: 'square', cycle: [b.cycle[0], b.cycle[1], b.cycle[2], b.cycle[3]] }),
        );
        if (centres.length === 2 && isAreaSquare)
          return tr('Середина общей диагонали {{0}} — центр обоих квадратов, {{1}} и {{2}}.', [
            line([division.a, division.b]),
            ...centres.map(names.plain),
          ]);
      }
      return tr('Диагонали квадрата {{0}} делятся пополам, поэтому их середина {{1}} — центр квадрата.', [
        names.plain(b.cycle),
        names.plain([b.centre]),
      ]);
    }
    if (inference.owner === prismCircumcentre?.inference.owner) return tr('Все вершины правильного основания лежат на одной окружности.');
    if (b.kind === 'regular.centre' && b.cycle.length > 4) {
      const diagonal = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.centre)?.claim;
      if (diagonal?.kind === 'division' && b.cycle.length === 6)
        return tr(
          'Между радиусами к {{0}} и {{1}} три угла по 60°, то есть 180°. Поэтому {{2}} — диаметр, а его середина {{3}} — центр основания.',
          [names.plain([diagonal.a]), names.plain([diagonal.b]), line([diagonal.a, diagonal.b]), names.plain([b.centre])],
        );
      if (diagonal?.kind === 'division')
        return tr('Вершины {{0}} и {{1}} диаметрально противоположны, поэтому середина {{2}} — центр описанной окружности основания.', [
          names.plain([diagonal.a]),
          names.plain([diagonal.b]),
          line([diagonal.a, diagonal.b]),
        ]);
    }
    if (b.kind === 'regular.central-angle' && ([8, 12].includes(b.cycle.length) || rootInference?.binding.kind === 'angle.lines')) {
      const gap = Math.abs(b.cycle.indexOf(b.first) - b.cycle.indexOf(b.second));
      if (Math.min(gap, b.cycle.length - gap) === 1)
        return tr('Радиусы ко всем вершинам делят полный угол на {{0}} равных частей.', [b.cycle.length]);
    }
    const apothem = regularApothemReading(inference);
    if (apothem)
      return tr(
        'В равнобедренном треугольнике {{0}} медиана {{1}} — высота и биссектриса. В прямоугольном треугольнике {{2}} используем котангенс половины центрального угла и вычисляем его по формулам двойного угла.',
        [
          names.plain([apothem.midpoint.a, apothem.binding.centre, apothem.midpoint.b]),
          line([apothem.binding.centre, apothem.midpoint.point]),
          names.plain([apothem.midpoint.a, apothem.binding.centre, apothem.midpoint.point]),
        ],
      );
    const hexagonRadiusTriangle = rootInference?.binding.kind === 'section.area-goal' && regularHexagonRadiusTriangle(inference);
    if (hexagonRadiusTriangle)
      return tr('Угол {{0}} между соседними радиусами равен 60°. Треугольник {{0}} равносторонний, поэтому любой радиус равен стороне.', [
        names.plain(hexagonRadiusTriangle),
      ]);
    if (b.kind === 'regular.radius' && b.cycle.length >= 8 && !b.sideMidpoint) {
      const angle = inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
      if (angle?.kind === 'angle' && angle.target.kind === 'rays')
        return tr('В треугольнике {{0}} две стороны — радиусы. Применяем теорему косинусов.', [
          names.plain([angle.target.first, angle.target.at, angle.target.second]),
        ]);
    }
    if (b.kind === 'regular.radius' && b.cycle.length === 6 && b.sideMidpoint) {
      const side = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
      if (side?.kind === 'length-sq')
        return tr(
          'Центральный угол при {{0}} равен 60°, а радиусы равны. Поэтому треугольник {{1}} равносторонний и его медиана {{2}} — высота. По теореме Пифагора находим {{2}}.',
          [names.plain([b.centre]), names.plain([b.centre, ...side.segment]), line([b.centre, b.sideMidpoint])],
        );
    }
    if (b.kind === 'regular.diameter') return tr('Диаметр {{0}} равен двум радиусам.', [line(b.diameter)]);
    if (b.kind === 'area.regular-fan' && [8, 12].includes(b.cycle.length))
      return tr('Радиусы к вершинам делят основание на {{0}} равных треугольников, поэтому умножаем площадь одного из них на {{0}}.', [
        b.cycle.length,
      ]);
    if (b.kind === 'regular.centre' && b.cycle.length === 3 && sameRay)
      return tr('В равностороннем треугольнике {{0}} центр {{1}} делит медиану в отношении 2 : 1 от вершины.', [
        names.plain(b.cycle),
        names.plain([b.centre]),
      ]);
    if (b.kind === 'regular.centre' && b.cycle.length === 3)
      return tr(
        'В равностороннем треугольнике {{0}} центр {{1}} — точка пересечения медиан и серединных перпендикуляров. Он делит каждую медиану в отношении 2 : 1 от вершины.',
        [names.plain(b.cycle), names.plain([b.centre])],
      );
    if (lateralReading?.reuseRadius && inference.owner === lateralReading.later.radius.evidence.app)
      return tr('Вершины правильного основания равноудалены от его центра.');
    const radius = regularRadiusReading(inference, inferences);
    if (radius && pairedOctahedronRadii && octahedronRadii.some(({ owner }) => owner === inference.owner))
      return tr(
        'Диагональ {{2}} квадрата {{0}} равна стороне, умноженной на √2, и делится пополам в точке {{1}}. Её половины — высоты пирамид.',
        [names.plain(radius.binding.cycle), names.plain([radius.binding.centre]), line(octahedron!.poles)],
      );
    if (radius && axial?.radii.includes(inference.owner))
      return tr('Оба радиуса равны половине диагонали {{0}}.', [line(axial.diagonal.segment)]);
    if (
      radius?.binding.cycle.length === 3 &&
      pyramidAltitude?.binding.foot === radius.binding.centre &&
      pyramidAltitude.binding.at === radius.binding.vertex
    )
      return tr(
        'В равностороннем треугольнике центр отстоит от вершины на две трети медианы. Длина медианы равна стороне, умноженной на √3/2.',
      );
    if (radius?.midline && radius.binding.sideMidpoint) {
      const readsRadius = (evidence: EvidenceRef | undefined) => evidence?.app === inference.owner && evidence.output === 0;
      const vertexRadius =
        readsRadius(rootEvidence) ||
        [...inferences.values()].some(({ premises }) => premises.some(({ evidence }) => readsRadius(evidence)));
      const median = line([radius.binding.centre, radius.binding.sideMidpoint]),
        opposite = line(radius.midline.side),
        base = line(radius.midline.midpointSide);
      const reason = tr(
        '{{0}} — средняя линия треугольника {{1}}. Поэтому {{0}} ∥ {{2}} и {{0}} = {{2}}/2. Стороны квадрата {{2}} и {{3}} перпендикулярны, значит, {{0}} ⟂ {{3}}.',
        [median, names.plain([radius.midline.shared, ...radius.midline.side]), opposite, base],
      );
      return vertexRadius
        ? tr('Расстояние от центра квадрата {{0}} до его вершины равно половине диагонали {{1}}.', [
            names.plain(radius.binding.cycle),
            line(canonicalLine([radius.binding.vertex, radius.opposite])),
          ]) +
            ' ' +
            reason
        : reason;
    }
    if (radius?.binding.cycle.length === 4 && !radius.binding.sideMidpoint)
      return tr('Расстояние от центра квадрата {{0}} до его вершины равно половине диагонали {{1}}.', [
        names.plain(radius.binding.cycle),
        line(canonicalLine([radius.binding.vertex, radius.opposite])),
      ]);
    if (radius?.medianEnd && rootInference?.binding.kind === 'distance.share-scale')
      return tr('Медиана {{0}} = √3·{{1}}/2, радиус {{2}} = 2·{{0}}/3.', [
        line([radius.binding.vertex, radius.medianEnd]),
        line(radius.side.segment),
        line([radius.binding.vertex, radius.binding.centre]),
      ]);
    if (radius?.median && radius.binding.sideMidpoint && sameRay)
      return tr('В равностороннем треугольнике {{0}} медиана {{1}} служит высотой к {{2}}.', [
        names.plain(radius.binding.cycle),
        line([radius.median, radius.binding.sideMidpoint]),
        line(radius.side.segment),
      ]);
    if (radius?.median && radius.binding.sideMidpoint)
      return tr(
        'В равностороннем треугольнике {{0}} медиана {{1}} перпендикулярна стороне {{2}}. Центр {{3}} делит медиану в отношении 2 : 1 от вершины.',
        [
          names.plain(radius.binding.cycle),
          line([radius.median, radius.binding.sideMidpoint]),
          line(radius.side.segment),
          names.plain([radius.binding.centre]),
        ],
      );
    if (b.kind === 'regular.diameter-incidence' && (b.cycle.length === 4 || rootInference?.binding.kind === 'angle.lines'))
      return tr('Диагональ {{0}} проходит через центр {{1}}.', [line(b.diameter), names.plain([b.centre])]);
    if (b.kind === 'regular.hexagon-diameter')
      return tr(
        'Соседние радиусы образуют угол 360°/6 = 60°. Треугольник с двумя равными радиусами и таким углом равносторонний, значит, радиус равен {{0}}. Три таких угла дают 180°, поэтому {{1}} — диаметр.',
        [line(b.side), line(b.diameter)],
      );
    if (b.kind === 'regular.inscribed-right-angle')
      return tr('Вписанный угол {{0}} опирается на диаметр {{1}} между противоположными вершинами и поэтому прямой.', [
        names.plain([b.diameter[0], b.vertex, b.diameter[1]]),
        line(b.diameter),
      ]);
    if (b.kind === 'pyramid.height-direction')
      return tr('В правильной пирамиде прямая {{0}} через вершину и центр основания перпендикулярна плоскости ({{1}}).', [
        line([b.apex, b.centre]),
        names.plainPlane(b.base),
      ]);
    const position = positionJustification(inference, inferences, names, node.inferences);
    if (position) return position;
    if (b.kind === 'inverse.volume-length' && inverseParallelogramPremises(inference))
      return tr(
        'Площадь параллелограмма равна произведению двух соседних сторон на синус угла между ними. Объём равен произведению этой площади на высоту h.',
      );
    if ((b.kind === 'area.right-triangle' || b.kind === 'area.base-altitude') && inference.rightAngleSquare) {
      const rightVertex = b.kind === 'area.right-triangle' ? b.rightVertex : b.foot;
      const [left, right] = b.triangle.filter((point) => point !== rightVertex);
      const square = inference.rightAngleSquare;
      const axis = inference.octahedronSquareAxis;
      const at = square.indexOf(rightVertex);
      if (axis && (!square.includes(left) || !square.includes(right))) {
        const rightAngle = tr('Соседние стороны {{0}} и {{1}} перпендикулярны, поэтому ∠{{2}} прямой. Умножаем катеты и делим пополам.', [
          line([rightVertex, square[(at + 1) % 4]]),
          line([rightVertex, square[(at + 3) % 4]]),
          names.plain([left, rightVertex, right]),
        ]);
        return `${centralSquareReason(square, axis, names)} ${rightAngle}`;
      }
      const area = tr('Угол {{0}} — прямой угол квадрата {{1}}. Площадь треугольника равна половине произведения катетов.', [
        names.plain([left, rightVertex, right]),
        names.plain(square),
      ]);
      return axis ? `${centralSquareReason(square, axis, names)} ${area}` : area;
    }
    if (
      b.kind === 'metric.pythagoras' &&
      rootInference?.binding.kind === 'distance.to-line' &&
      inference.premises.some(
        ({ claim, evidence }) => claim.kind === 'orthogonal-directions' && inferences.get(evidence.app)?.binding.kind === 'definition.box',
      )
    )
      return tr('В {{0}} катеты {{1}} и {{2}} — соседние рёбра прямоугольного параллелепипеда. Применяем теорему Пифагора.', [
        names.plain([b.a, b.at, b.b]),
        line([b.at, b.a]),
        line([b.at, b.b]),
      ]);
    if (b.kind === 'metric.pythagoras' && inference.rightAngleSquare) {
      const square = inference.rightAngleSquare;
      const central = inference.octahedronDiagonal;
      if (central) {
        if (central.diagonal.every((id) => id === b.a || id === b.b))
          return tr('Диагональ {{0}} квадрата {{1}} равна его стороне {{2}}, умноженной на √2.', [
            line(central.diagonal),
            names.plain(central.base),
            line(central.edge),
          ]);
        return tr('Вершины {{0}} лежат на общей окружности сфер радиуса {{2}} с центрами в концах {{1}}. Вписанный ромб — квадрат.', [
          names.plain(square),
          line(central.axis),
          line(central.edge),
        ]);
      }
      const squareAxis = inference.octahedronSquareAxis;
      if (squareAxis && (!square.includes(b.a) || !square.includes(b.b))) {
        const corner = square.indexOf(b.at);
        return `${centralSquareReason(square, squareAxis, names)} ${tr(
          'Стороны {{0}} и {{1}} квадрата перпендикулярны, поэтому угол {{2}} прямой. Применяем теорему Пифагора.',
          [line([b.at, square[(corner + 1) % 4]]), line([b.at, square[(corner + 3) % 4]]), names.plain([b.a, b.at, b.b])],
        )}`;
      }
      const octahedron = inference.premises.some(
        ({ claim, evidence }) => claim.kind === 'orthogonal-directions' && inferences.get(evidence.app)?.rule === 'definition.octahedron',
      );
      if (octahedron)
        return tr(
          'По симметрии правильного октаэдра его диагонали {{0}} и {{1}} равны, перпендикулярны и делятся пополам в центре. Поэтому {{2}} — квадрат и {{3}} ⟂ {{4}}.',
          [line([square[0], square[2]]), line([square[1], square[3]]), names.plain(square), line([b.at, b.a]), line([b.at, b.b])],
        );
      return tr('В квадрате {{0}} стороны {{1}} и {{2}} перпендикулярны. Его диагональ {{3}} находим по теореме Пифагора.', [
        names.plain(square),
        line([b.at, b.a]),
        line([b.at, b.b]),
        line([b.a, b.b]),
      ]);
    }
    if (axial?.later === inference.owner)
      return tr('Прямоугольные треугольники {{0}} и {{1}} равны по двум катетам, поэтому {{2}} = {{3}}.', [
        names.plain([axial.apex, axial.centre, axial.firstEnd]),
        names.plain([axial.apex, axial.centre, axial.lastEnd]),
        line([axial.apex, axial.firstEnd]),
        line([axial.apex, axial.lastEnd]),
      ]);
    if (axial && b.kind === 'perpendicular.plane-direction' && axialDirection(inference))
      return tr('Высота {{0}} перпендикулярна основанию, поэтому она перпендикулярна диагонали {{1}}.', [
        line(b.normal),
        line(axial.diagonal.segment),
      ]);
    if (
      b.kind === 'angle.linear-dihedral' &&
      b.firstFoot === b.secondFoot &&
      b.translated === b.second &&
      inference.premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'angle' && (claim.value.cosSign < 0 || inferences.get(evidence.app)?.binding.kind === 'angle.cosine'),
      )
    ) {
      const footPlacement = inference.premises.find(({ claim }) => claim.kind === 'on-line' && claim.point === b.firstFoot);
      const placement = footPlacement && inferences.get(footPlacement.evidence.app)?.binding;
      const rays = tr(
        'Из точки {{0}} на прямой {{1}} лучи {{2}} и {{3}} идут в заданные грани перпендикулярно ребру. Поэтому ∠{{4}} — линейный угол искомого двугранного угла.',
        [
          names.plain([b.firstFoot]),
          line(b.edge),
          line([b.firstFoot, b.first]),
          line([b.firstFoot, b.second]),
          names.plain([b.first, b.firstFoot, b.second]),
        ],
      );
      return placement?.kind === 'incidence.replace-carrier'
        ? tr('Прямые {{0}} и {{1}} совпадают.', [line(b.edge), line(placement.carrier)]) + ' ' + rays
        : rays;
    }
    if (b.kind === 'square.midpoint-radius') {
      const [a, c, , d] = b.square;
      return tr(
        '{{0}} и {{1}} — середины {{2}} и {{3}}. Средняя линия {{4}} треугольника {{5}} параллельна {{6}} и равна половине этой стороны. В квадрате {{6}} ⟂ {{2}} и {{6}} = {{2}}.',
        [
          names.plain([b.midpoint]),
          names.plain([b.centre]),
          line([a, c]),
          line([c, d]),
          line([b.centre, b.midpoint]),
          names.plain([a, c, d]),
          line([a, d]),
        ],
      );
    }
    const halfDiagonal = equalHalfDiagonal(inference);
    if (halfDiagonal)
      return tr('Отрезки {{0}} и {{1}} — половины равных диагоналей квадрата {{2}}.', [
        line(halfDiagonal.segment),
        line(halfDiagonal.length.segment),
        names.plain(halfDiagonal.frame.square),
      ]);
    if (b.kind === 'incidence.parallel-carrier') {
      const direction = inference.premises.find(({ claim }) => claim.kind === 'parallel-directions');
      const relation = direction && inferences.get(direction.evidence.app)?.binding;
      const point = inference.definitions.find((record) => record.point === b.point)?.definition;
      const plane = activeNaming.planeRef(b.plane);
      if (point?.kind === 'midpoint' && !plane.form && [point.a, point.b].every((id) => plane.refs.includes(id)))
        return tr('{{0}} — середина отрезка {{1}}, лежащего в плоскости ({{2}}).', [
          names.plain([b.point]),
          line([point.a, point.b]),
          names.plainPlane(b.plane),
        ]);
      if (relation?.kind === 'parallel.on-line' || relation?.kind === 'section.collinear-directions')
        return tr('Прямые {{0}} и {{1}} совпадают, а {{0}} лежит в плоскости ({{2}}). Значит, {{3}} принадлежит этой плоскости.', [
          line(b.along),
          line([b.through, b.point]),
          names.plainPlane(b.plane),
          names.plain([b.point]),
        ]);
      if (
        (point?.kind === 'midpoint' || point?.kind === 'division') &&
        !plane.form &&
        [point.a, point.b].every((id) => plane.refs.includes(id))
      ) {
        const explanation =
          commonOrigin?.firstFoot === b.point && rootInference?.binding.kind === 'angle.dihedral-half-plane'
            ? 'Точка {{0}} лежит на прямой {{1}} в плоскости ({{2}}).'
            : 'Точка {{0}} лежит на прямой {{1}}, а эта прямая лежит в плоскости ({{2}}).';
        return tr(explanation, [names.plain([b.point]), line([point.a, point.b]), names.plainPlane(b.plane)]);
      }
    }
    if (inference.owner === rootEvidence?.app || b.kind === 'distance.perpendicular' || b.kind === 'distance.from-foot') {
      const segment = distancePerpendicular(inference);
      if (segment && (b.kind === 'distance.to-line' || b.kind === 'distance.perpendicular' || b.kind === 'distance.from-foot')) {
        const carrier = b.kind === 'distance.to-line' ? line(b.line) : `(${names.plainPlane(b.plane)})`;
        const perpendicular = inference.premises.find(({ claim }) => claim.kind === 'foot-line')?.claim;
        if (
          b.kind === 'distance.to-line' &&
          perpendicular?.kind === 'foot-line' &&
          stableKey(canonicalLine(perpendicular.line)) !== stableKey(canonicalLine(b.line))
        ) {
          return tr(
            'Точки {{0}} и {{1}} лежат на прямой {{2}}, поэтому {{3}} — та же прямая. Расстояние равно длине перпендикуляра {{4}}.',
            [names.plain([b.line[0]]), names.plain([b.line[1]]), line(perpendicular.line), carrier, line(segment)],
          );
        }
        if (b.kind !== 'distance.to-line' && rootInference?.binding.kind === 'distance.share-scale')
          return tr('Расстояние от точки {{0}} до плоскости ({{1}}) равно длине перпендикуляра {{2}}.', [
            names.plain([b.point]),
            names.plainPlane(b.plane),
            line(segment),
          ]);
        if (
          b.kind === 'distance.perpendicular' &&
          rootInference?.binding.kind === 'angle.line-plane-distance' &&
          localInferences.has(rootInference.owner) &&
          rootInference.premises.some(({ evidence }) => evidence.app === inference.owner)
        )
          return tr('Точка {{0}} лежит в {{1}}, поэтому расстояние равно {{2}}.', [names.plain([b.foot]), carrier, line(segment)]);
        return tr('{{0}} ∈ {{1}} и {{2}} ⟂ {{1}}, поэтому расстояние равно {{2}}.', [names.plain([b.foot]), carrier, line(segment)]);
      }
      if (b.kind === 'distance.lines-plane')
        return tr(
          'Ортогональная проекция {{0}} на ({{1}}) имеет направление {{2}} и пересекает {{3}}. Поэтому расстояние между заданными прямыми равно расстоянию от {{4}} до ({{1}}).',
          [line(b.second), names.plainPlane(b.plane), line(b.carrier), line(b.first), names.plain([b.point])],
        );
      if (segment && b.kind === 'distance.lines-common-perpendicular')
        return tr(
          '{{0}} соединяет точки на заданных прямых и перпендикулярен обеим. Поэтому это общий перпендикуляр, а его длина равна расстоянию между прямыми.',
          [line(segment)],
        );
    }
    if (b.kind === 'angle.lines') {
      const measured = inference.premises.find(({ claim }) => claim.kind === 'angle');
      const angleSource = measured && inferences.get(measured.evidence.app)?.binding;
      const rays = measured?.claim;
      const substitutions: string[] = [];
      if (angleSource?.kind === 'regular.central-angle' && rays?.kind === 'angle' && rays.value.cosSign >= 0) {
        const { cycle } = angleSource;
        for (const carrier of [b.first, b.second]) {
          const placement = inference.definitions.find(({ point, origin, definition }) => {
            if (origin !== 'given' || !carrier.includes(point) || (definition.kind !== 'division' && definition.kind !== 'midpoint'))
              return false;
            const start = cycle.indexOf(definition.a);
            const end = cycle.indexOf(definition.b);
            return (
              start >= 0 &&
              end >= 0 &&
              2 * Math.abs(start - end) === cycle.length &&
              (carrier.includes(definition.a) || carrier.includes(definition.b))
            );
          });
          if (placement?.definition.kind !== 'division' && placement?.definition.kind !== 'midpoint') continue;
          const diameter: LineRef = [placement.definition.a, placement.definition.b];
          substitutions.push(tr('Точка {{0}} лежит на прямой {{1}}.', [names.plain([placement.point]), line(diameter)]));
          substitutions.push(tr('Прямые {{0}} и {{1}} совпадают.', [line(carrier), line(diameter)]));
        }
        return [...substitutions, tr('Угол между прямыми равен ∠{{0}}.', [names.plain([b.a, b.at, b.b])])].join(' ');
      }
      for (const [carrier, endpoint] of [
        [b.first, b.a],
        [b.second, b.b],
      ] as const) {
        if (carrier.includes(b.at) && carrier.includes(endpoint)) continue;
        const replacement: LineRef = [b.at, endpoint];
        const placement = inference.definitions.find(
          ({ point, origin, definition }) =>
            origin === 'given' &&
            carrier.includes(point) &&
            (definition.kind === 'division' || definition.kind === 'midpoint') &&
            replacement.includes(definition.a) &&
            replacement.includes(definition.b),
        );
        if (placement) substitutions.push(tr('Точка {{0}} лежит на прямой {{1}}.', [names.plain([placement.point]), line(replacement)]));
        substitutions.push(
          carrier.some((end) => replacement.includes(end))
            ? tr('Прямые {{0}} и {{1}} совпадают.', [line(carrier), line(replacement)])
            : tr('Параллельно перенесём прямую {{0}} на {{1}}.', [line(carrier), line(replacement)]),
        );
      }
      if (rays?.kind === 'angle' && (substitutions.length || rays.value.cosSign < 0)) {
        const angle = names.plain([b.a, b.at, b.b]);
        if (angleSource?.kind === 'angle.cosine' && rays.value.cosSign > 0) substitutions.push(tr('Косинус положительный — угол острый.'));
        substitutions.push(
          rays.value.cosSign < 0
            ? tr('Угол {{0}} тупой, поскольку его косинус отрицателен. Угол между прямыми равен 180° − ∠{{0}}.', [angle])
            : tr('Угол между прямыми равен ∠{{0}}.', [angle]),
        );
        return substitutions.join(' ');
      }
    }
    if (b.kind === 'angle.isosceles-apex')
      return tr(
        'Высота равнобедренного треугольника {{0}} делит основание {{1}} и угол при {{2}} пополам. Синус половины угла равен половине основания, делённой на боковую сторону. Применяем формулу cos(2α) = 1 − 2sin²α.',
        [names.plain([b.a, b.at, b.b]), line([b.a, b.b]), names.plain([b.at])],
      );
    if (b.kind === 'angle.equilateral-median')
      return tr('В равностороннем треугольнике {{0}} точка {{1}} — середина стороны {{2}}. Медиана {{3}} делит угол при {{4}} пополам.', [
        names.plain([b.at, b.side, b.other]),
        names.plain([b.midpoint]),
        line([b.side, b.other]),
        line([b.at, b.midpoint]),
        names.plain([b.at]),
      ]);
    const collinear = collinearPlacement(inference);
    if (collinear && !sameRay)
      return tr('Точка {{0}} лежит между {{1}} и {{2}} на одной прямой.', [
        names.plain([collinear.point]),
        names.plain([collinear.a]),
        names.plain([collinear.b]),
      ]);
    if (b.kind === 'regular.side-altitude' && inference.premises[0]?.claim.kind === 'square')
      return tr('Стороны треугольника {{0}} — диагонали равных квадратов. В равностороннем треугольнике медиана {{1}} служит высотой.', [
        names.plain(b.cycle),
        line([b.vertex, b.foot]),
      ]);
    const priorMedian = equilateralMedians.get(inference.owner);
    if (b.kind === 'regular.side-altitude' && priorMedian)
      return tr('Треугольники {{0}} и {{1}} равносторонние с общей стороной {{2}}. Их медианы к этой стороне равны.', [
        names.plain(priorMedian.cycle),
        names.plain(b.cycle),
        line(b.side),
      ]);
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 3)
      return tr(
        'В равностороннем треугольнике {{0}} медиана {{1}} — высота. По теореме Пифагора из квадрата стороны вычитаем квадрат её половины.',
        [names.plain(b.cycle), line([b.vertex, b.foot])],
      );
    if (b.kind === 'metric.congruent-corner-cuts')
      return tr(
        'Треугольники {{0}} и {{1}} равносторонние, поэтому углы между отрезками на их сторонах равны 60°. Соответствующие отрезки равны по вычисленным длинам. Значит, треугольники {{2}} и {{3}} равны по двум сторонам и углу между ними. Применяем теорему косинусов к одному из них.',
        [...b.carriers.map(([at, a, c]) => names.plain([a, at, c])), ...b.chords.map(([a, c], i) => names.plain([a, b.carriers[i][0], c]))],
      );
    if (b.kind === 'metric.isosceles-trapezoid-altitude') {
      const legs = b.cycle
        .map((point, i) => [point, b.cycle[(i + 1) % 4]] as const)
        .filter((side) => !b.bases.some((base) => side.every((point) => base.includes(point))));
      if (inference.premises.some(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'metric.pythagoras'))
        return tr(
          'Боковые стороны {{0}} и {{1}} равны. Находим высоту равнобедренной трапеции по теореме Пифагора: второй катет равен полуразности оснований.',
          legs.map(line),
        );
      return tr(
        'Стороны {{0}} и {{1}} параллельны и имеют разные длины, а боковые стороны {{2}} и {{3}} равны. Трапеция равнобедренная. Отступ от конца большего основания до основания высоты равен полуразности оснований. Высоту находим по теореме Пифагора.',
        [...b.bases, ...legs].map(line),
      );
    }
    if (b.kind === 'metric.equilateral-cevians') {
      const [a, bEnd] = b.base;
      const [c, d] = b.apexes;
      return tr(
        'Треугольники {{0}} и {{1}} равносторонние. Треугольники {{2}} и {{3}} равны по двум сторонам и углу между ними. Их стороны {{4}} и {{5}} равны, поэтому достаточно одного применения теоремы косинусов.',
        [
          names.plain([a, bEnd, c]),
          names.plain([a, bEnd, d]),
          names.plain([c, a, b.point]),
          names.plain([d, a, b.point]),
          line([c, b.point]),
          line([d, b.point]),
        ],
      );
    }
    if (b.kind === 'metric.isosceles-altitude')
      return tr('{{0}} = {{1}}, поэтому в треугольнике {{2}} медиана {{3}} служит высотой к {{4}}.', [
        line([b.a, b.vertex]),
        line([b.b, b.vertex]),
        names.plain([b.a, b.vertex, b.b]),
        line([b.midpoint, b.vertex]),
        line([b.a, b.b]),
      ]);
    const diagonal = solidDiagonals.get(inference.owner);
    if (diagonal) {
      const [first, second] = diagonal.triangles;
      const [[a, c], [d, e]] = diagonal.legs;
      const sameLeg = (x: LineRef, y: LineRef) => stableKey(canonicalLine(x)) === stableKey(canonicalLine(y));
      if (sameLeg(a, c) || sameLeg(d, e)) {
        const [common, different, other] = sameLeg(a, c) ? [a, d, e] : [d, a, c];
        return tr('У прямоугольных треугольников {{0}} и {{1}} общий катет {{2}}, а {{3}} = {{4}}. Поэтому их гипотенузы равны.', [
          names.plain(first),
          names.plain(second),
          line(common),
          line(different),
          line(other),
        ]);
      }
      return tr('Прямоугольные треугольники {{0}} и {{1}} равны по двум катетам: {{2}} = {{3}} и {{4}} = {{5}}. Их гипотенузы равны.', [
        names.plain(first),
        names.plain(second),
        line(a),
        line(c),
        line(d),
        line(e),
      ]);
    }
    if (
      b.kind === 'metric.pythagoras' &&
      rootInference?.binding.kind === 'distance.to-line' &&
      inference.premises.every(({ claim, evidence }) => {
        const source = inferences.get(evidence.app)?.binding.kind;
        return claim.kind === 'orthogonal-directions' ? source === 'perpendicular.plane-direction' : source === 'source.admit';
      })
    )
      return tr('По теореме Пифагора в прямоугольном треугольнике {{0}} находим {{1}}.', [names.plain([b.a, b.at, b.b]), line([b.a, b.b])]);
    const midpointSpan = midpointSpans.get(inference.owner) ?? midpointExtensions.get(inference.owner);
    if (midpointSpan) {
      const { start, centre, inner, outer } = midpointSpan;
      return b.kind === 'section.division-solve'
        ? tr('{{0}} делит {{1}} в отношении 2 : 1, поэтому {{2}} — половина {{3}}.', [
            names.plain([centre]),
            line([start, outer]),
            line([centre, outer]),
            line([start, centre]),
          ])
        : tr('{{0}} — середина {{1}}. Отрезки {{2}} и {{3}} равны половине {{1}}, поэтому их сумма равна {{1}}.', [
            names.plain([inner]),
            line([start, centre]),
            line([inner, centre]),
            line([centre, outer]),
          ]);
    }
    if (b.kind === 'metric.altitude-area') {
      const area = inference.premises.find(({ claim }) => claim.kind === 'triangle-area-sq');
      const first = area && inferences.get(area.evidence.app)?.binding;
      if (first?.kind === 'area.base-altitude' && first.vertex !== b.at) {
        return tr('Та же площадь треугольника {{0}} равна половине произведения стороны {{1}} на высоту {{2}}.', [
          names.plain(first.triangle),
          line([b.a, b.b]),
          line([b.at, b.foot]),
        ]);
      }
    }
    if (b.kind === 'section.shape' && b.property === 'parallelogram') {
      const pairs = inference.premises.filter(({ claim }) => claim.kind === 'parallel-directions');
      const shape = names.plain(sectionCycle(b.cycle));
      if (
        pairs.length === 2 &&
        pairs.every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'position.parallel-plane-traces')
      )
        return tr(
          'Противоположные стороны {{0}} параллельны как следы секущей плоскости на параллельных гранях. Поэтому {{0}} — параллелограмм.',
          [shape],
        );
      if (pairs.length === 2 && pairs.every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'definition.prism')) {
        const relations = pairs.flatMap(({ claim }) =>
          claim.kind === 'parallel-directions' ? [line(claim.first), line(claim.second)] : [],
        );
        return tr('В призме {{1}} ∥ {{2}} и {{3}} ∥ {{4}}, значит, {{0}} — параллелограмм.', [shape, ...relations]);
      }
    }
    if (
      b.kind === 'section.shape' &&
      b.property === 'rhombus' &&
      inference.premises.some(({ claim }) => claim.kind === 'shape' && claim.property === 'parallelogram')
    )
      return tr('Параллелограмм с равными соседними сторонами — ромб.');
    if (b.kind === 'distance.central-symmetry') {
      const membership = inference.premises.find(({ claim }) => claim.kind === 'in-plane');
      const carrier = membership && inferences.get(membership.evidence.app)?.binding;
      const centre = names.plain([b.centre]);
      const plane = names.plainPlane(b.plane);
      if (distanceReflection?.owner === inference.owner && carrier?.kind === 'incidence.point-on-contained-line')
        return tr(
          'Точка {{0}} лежит на {{1}} ⊂ ({{2}}). Точки {{3}} и {{4}} симметричны относительно {{0}}, поэтому равноудалены от этой плоскости.',
          [centre, line(carrier.line), plane, names.plain([b.first]), names.plain([b.second])],
        );
      const location =
        carrier?.kind === 'incidence.point-on-contained-line'
          ? tr('Точка {{0}} лежит на {{1}}, а {{1}} лежит в плоскости ({{2}}).', [centre, line(carrier.line), plane])
          : tr('Точка {{0}} лежит в плоскости ({{1}}).', [centre, plane]);
      const symmetry = tr(
        'Точки {{0}} и {{1}} симметричны относительно {{2}}. Эта симметрия сохраняет плоскость ({{3}}), поэтому расстояния до неё равны.',
        [names.plain([b.first]), names.plain([b.second]), centre, plane],
      );
      return `${location} ${symmetry}`;
    }
    if (b.kind === 'angle.line-plane-section') {
      const carrier: LineRef = [b.at, b.far];
      const projection = tr(
        'Проекция прямой {{0}} на ({{1}}) — общая прямая {{2}} перпендикулярных плоскостей. Искомый угол равен ∠{{3}}.',
        [line(carrier), names.plainPlane(b.plane), line([b.at, b.along]), names.plain([b.far, b.at, b.along])],
      );
      if (checkedCoincidentCarriers(inference, b.line, carrier))
        return `${tr('Прямые {{0}} и {{1}} совпадают.', [line(b.line), line(carrier)])} ${projection}`;
      return parallelRelation(
        inference.premises.map(({ claim }) => claim),
        b.line,
        carrier,
      )
        ? `${tr('Прямые {{0}} и {{1}} имеют общее направление.', [line(b.line), line(carrier)])} ${projection}`
        : projection;
    }
    if (b.kind === 'perpendicular.planes')
      return tr('Прямая {{0}} лежит в ({{1}}) и перпендикулярна ({{2}}), поэтому эти плоскости перпендикулярны.', [
        line(b.line),
        names.plainPlane(b.first),
        names.plainPlane(b.second),
      ]);
    if (b.kind === 'perpendicular.plane-section')
      return tr(
        'Перпендикулярные плоскости ({{0}}) и ({{1}}) пересекаются по {{2}}. В плоскости ({{0}}) прямая {{3}} перпендикулярна линии пересечения, поэтому {{3}} ⟂ ({{1}}).',
        [names.plainPlane(b.first), names.plainPlane(b.second), line(b.edge), line(b.line)],
      );
    if (b.kind === 'area.projected-right-triangle') {
      const [a, c] = b.triangle.filter((point) => point !== b.vertex);
      return tr(
        'Высоту {{0}} находим из двух выражений площади прямоугольного треугольника {{1}}. По теореме Пифагора в треугольнике {{2}} получаем высоту {{3}} к стороне {{4}}. Площадь треугольника {{5}} равна половине произведения {{4}} и {{3}}.',
        [
          line([b.projection, b.foot]),
          names.plain([a, b.projection, c]),
          names.plain([b.vertex, b.projection, b.foot]),
          line([b.vertex, b.foot]),
          line([a, c]),
          names.plain(b.triangle),
        ],
      );
    }
    if (b.kind === 'metric.right-triangle-altitude') {
      if (equalProjectedAltitude(inference, rootInference, inferences.values()))
        return tr(
          'В прямоугольном треугольнике {{0}} катеты равны. Высота {{1}} к гипотенузе одновременно является медианой и равна половине гипотенузы.',
          [names.plain([b.a, b.at, b.b]), line([b.at, b.foot])],
        );
      return tr('Удвоенная площадь треугольника {{0}} равна произведению катетов, а также произведению гипотенузы {{1}} на высоту {{2}}.', [
        names.plain([b.a, b.at, b.b]),
        line([b.a, b.b]),
        line([b.at, b.foot]),
      ]);
    }
    if (b.kind === 'distance.share-scale') {
      const distance = inference.premises.find(({ claim }) => claim.kind === 'distance-sq');
      const normal = distance && inferences.get(distance.evidence.app)?.binding;
      const division = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      const isMidpoint = division?.kind === 'division' && radEq(division.t, HALF);
      if (
        isMidpoint &&
        (normal?.kind === 'distance.perpendicular' || normal?.kind === 'distance.from-foot') &&
        normal.point === b.b &&
        normal.foot !== b.a
      )
        return tr(
          'В треугольнике {{0}} перпендикуляр из точки {{1}}, середины {{2}}, параллелен {{3}}. Он служит средней линией и равен половине {{3}}.',
          [names.plain([b.a, b.b, normal.foot]), names.plain([b.point]), line([b.a, b.b]), line([b.b, normal.foot])],
        );
      const triangles = distanceShareTriangles(b, division, normal, (id) => naming.point(id).position);
      if (triangles && inference.owner === rootInference?.owner) {
        const foot = triangles.farFootId;
        return tr(
          'Отмеченный катет d из {{0}} идёт параллельно {{1}} до луча {{2}} в ({{3}}). Треугольник с гипотенузой {{4}} подобен {{5}} по общему углу при {{6}}.',
          [
            names.plain([b.point]),
            line([b.b, foot]),
            line([b.a, foot]),
            names.plainPlane(b.plane),
            line([b.a, b.point]),
            names.plain([b.a, b.b, foot]),
            names.plain([b.a]),
          ],
        );
      }
      return tr(
        'Точка {{0}} лежит в плоскости ({{1}}). Перпендикуляры к ней параллельны, поэтому расстояния до плоскости пропорциональны длинам отрезков, отсчитанных от {{0}} по прямой {{2}}.',
        [names.plain([b.a]), names.plainPlane(b.plane), line([b.a, b.b])],
      );
    }
    if (b.kind === 'volume.trirectangular' && inference.owner === rootInference?.owner) {
      const [apex, firstLegEnd, secondLegEnd] = b.ends;
      const height = tr(
        'Ребро {{0}} перпендикулярно рёбрам {{1}} и {{2}}. Эти рёбра пересекаются в плоскости основания {{3}}, поэтому {{0}} — высота тетраэдра.',
        [
          line([b.vertex, apex]),
          line([b.vertex, firstLegEnd]),
          line([b.vertex, secondLegEnd]),
          names.plain([b.vertex, firstLegEnd, secondLegEnd]),
        ],
      );
      const volume = tr(
        'Площадь прямоугольного треугольника в основании равна половине произведения катетов. Объём равен трети произведения этой площади на высоту.',
      );
      return fitNote(`${height} ${volume}`, height);
    }
    if (b.kind === 'volume.trirectangular' && rootInference?.binding.kind === 'distance.from-volume') {
      const [a, c, d] = b.ends;
      return tr('Для объёма берём прямоугольный треугольник {{0}} за основание и {{1}} за перпендикулярную высоту.', [
        names.plain([b.vertex, a, c]),
        line([b.vertex, d]),
      ]);
    }
    if (b.kind === 'area.isosceles')
      return tr(
        'В равнобедренном треугольнике {{0}} медиана к основанию {{1}} — высота длины h. По теореме Пифагора находим h, затем умножаем на половину основания.',
        [names.plain(b.triangle), line(b.triangle.filter((point) => point !== b.vertex) as unknown as LineRef)],
      );
    if (b.kind === 'area.edge-scale') {
      const result = inference.conclusions
        .map((ref) => byEvidence.get(evidenceKey(ref))?.claim)
        .find((claim) => claim?.kind === 'triangle-area-sq');
      const end = result?.triangle.find((vertex) => vertex !== b.point && vertex !== b.fixed);
      if (end)
        return tr('Высота из {{0}} к прямой {{1}} общая, поэтому площади относятся как длины оснований {{2}} и {{1}}.', [
          names.plain([b.fixed]),
          line([b.a, b.b]),
          line([end, b.point]),
        ]);
    }
    if (b.kind === 'area.heron')
      return tr('В формуле Герона для площади {{0}} попарно группируем множители, чтобы считать в квадратах сторон.', [
        names.plain(b.triangle),
      ]);
    if (b.kind === 'distance.from-volume') {
      const equalBases = equalAreaVolumeHeight(inference, inferences);
      if (equalBases)
        return tr(
          'В тетраэдре {{0}} возьмём основание {{1}}. Треугольники {{1}} и {{2}} равносторонние с равными сторонами, поэтому их площади равны. При равных площадях оснований высоты относятся как объёмы.',
          [names.plain([b.point, ...b.base]), names.plain(b.base), names.plain(equalBases.originalBase)],
        );
      const shared = inference === rootInference && sharedComparison;
      if (shared)
        return tr(
          'Возьмём грань {{0}} того же тетраэдра за основание. Высота — перпендикуляр из {{1}} к плоскости этой грани. При сравнении формул объёма сокращается общий множитель {{2}}/6.',
          [names.plain(b.base), names.plain([b.point]), line(shared.edge)],
        );
      return tr('Найдём высоту из {{0}} к ({{1}}), разделив утроенный объём на площадь основания {{2}}.', [
        names.plain([b.point]),
        names.plainPlane(b.plane),
        names.plain(b.base),
      ]);
    }
    if (b.kind === 'angle.equilateral' && inference.premises[0]?.claim.kind === 'square')
      return tr('Стороны треугольника {{0}} — диагонали равных квадратов. Поэтому {{0}} равносторонний и каждый его угол равен 60°.', [
        names.plain([b.a, b.at, b.b]),
      ]);
    if (b.kind === 'centre.parallelogram-diagonals')
      return tr('{{0}} — центр параллелограмма {{1}}, поэтому делит обе его диагонали пополам.', [
        names.plain([b.centre]),
        names.plain(b.cycle),
      ]);
    if (b.kind === 'parallel.midpoint-transfer') {
      const equality = inference.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
      if (equality?.claim.kind === 'equal-directed-segments') {
        const source = inferences.get(equality.evidence.app)?.rule;
        const pair = [line(equality.claim.first), line(equality.claim.second)];
        const basis =
          source === 'definition.box' || source === 'definition.prism'
            ? tr('Рёбра {{0}} и {{1}} равны и направлены в одну сторону.', pair)
            : tr('Векторы {{0}} и {{1}} равны.', pair);
        const image = tr('Перенос из {{0}} в {{1}} переводит отрезок {{2}} в {{3}}, а его середину {{4}} — в {{5}}.', [
          names.plain([b.a]),
          names.plain([b.p]),
          line([b.a, b.b]),
          line([b.p, b.q]),
          names.plain([b.h]),
          names.plain([b.m]),
        ]);
        return `${basis} ${image}`;
      }
    }
    if (b.kind === 'section.parallel-division-transfer' && rootInference?.binding.kind === 'section.area-goal')
      return tr(
        'Перенос из {{0}} в {{1}} переводит отрезок {{2}} в {{3}}. Точки {{4}} и {{5}} делят эти отрезки в одной доле, поэтому перенос переводит {{4}} в {{5}}.',
        [names.plain([b.a]), names.plain([b.p]), line([b.a, b.b]), line([b.p, b.q]), names.plain([b.h]), names.plain([b.m])],
      );
    if (b.kind === 'angle.line-plane-projection' || b.kind === 'angle.line-plane-distance') {
      const foot = projectionFoot(inference, inferences);
      const actual: LineRef = [b.at, b.far];
      const carried = parallelRelation(
        inference.premises.map(({ claim }) => claim),
        b.line,
        actual,
      );
      if (carried) {
        const direction = tr('Прямые {{0}} и {{1}} имеют общее направление.', [line(b.line), line(actual)]);
        const perpendicular = inference.conclusions.some((evidence) => {
          const angle = byEvidence.get(evidenceKey(evidence))?.claim;
          return angle?.kind === 'angle' && angle.value.cosSign === 0;
        });
        if (perpendicular) {
          const reason =
            b.kind === 'angle.line-plane-projection'
              ? tr('Проекция прямой выродилась в точку: прямая перпендикулярна плоскости, угол равен 90°.')
              : tr(
                  'Расстояние равно длине отрезка от точки в плоскости: его проекция выродилась в точку. Заданная прямая перпендикулярна плоскости, угол равен 90°.',
                );
          return `${direction} ${reason}`;
        }
        const reading =
          foot && foot !== b.at && foot !== b.far
            ? tr('{{0}} — ортогональная проекция {{1}}, поэтому искомый угол равен ∠{{2}}.', [
                line([b.at, foot]),
                line(actual),
                names.plain([b.far, b.at, foot]),
              ])
            : tr('Используем синус угла с плоскостью.');
        return `${direction} ${reading}`;
      }
      if (foot && foot !== b.at && foot !== b.far) {
        const projection = inference.premises.find(({ claim }) => claim.kind === 'foot-plane');
        if (
          projection &&
          !localInferences.has(projection.evidence.app) &&
          inferences
            .get(projection.evidence.app)
            ?.premises.some(
              ({ claim, evidence }) =>
                claim.kind === 'line-perp-plane' && inferences.get(evidence.app)?.binding.kind === 'definition.prism',
            )
        )
          return tr('Точка {{0}} уже лежит в основании, поэтому {{1}} — проекция {{2}}. Искомый угол равен ∠{{3}}.', [
            names.plain([b.at]),
            line([b.at, foot]),
            line([b.at, b.far]),
            names.plain([b.far, b.at, foot]),
          ]);
        if (
          inference.premises.some(
            ({ claim, evidence }) =>
              claim.kind === 'in-plane' && claim.point === b.at && inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
          )
        ) {
          const axis = [...inferences.values()].find(
            ({ binding }) =>
              binding.kind === 'square.diagonals' &&
              [binding.square[0], binding.square[2]].includes(b.at) &&
              [...inferences.values()].some(
                (entry) =>
                  entry.binding.kind === 'incidence.line-in-plane' &&
                  entry.binding.plane === b.plane &&
                  entry.binding.line.includes(binding.centre) &&
                  entry.binding.line.includes(binding.square[binding.square.indexOf(b.at) === 0 ? 2 : 0]),
              ),
          )?.binding;
          if (axis?.kind === 'square.diagonals') {
            const other = axis.square[axis.square.indexOf(b.at) === 0 ? 2 : 0];
            return tr(
              '{{0}} лежит на прямой {{1}} плоскости ({{2}}), а {{3}} перпендикулярна этой плоскости. Значит, {{4}} — проекция {{5}} и искомый угол равен ∠{{6}}.',
              [
                names.plain([b.at]),
                line([other, axis.centre]),
                names.plainPlane(b.plane),
                line([b.far, foot]),
                line([b.at, foot]),
                line([b.at, b.far]),
                names.plain([b.far, b.at, foot]),
              ],
            );
          }
        }
        const originalLine = checkedCoincidentCarriers(inference, b.line, actual)
          ? tr('Прямые {{0}} и {{1}} совпадают.', [line(b.line), line(actual)]) + ' '
          : '';
        return (
          originalLine +
          tr('{{0}} ⟂ ({{1}}), поэтому {{2}} — проекция {{3}} на эту плоскость. Угол между прямой и плоскостью равен ∠{{4}}.', [
            line([b.far, foot]),
            names.plainPlane(b.plane),
            line([b.at, foot]),
            line(actual),
            names.plain([b.far, b.at, foot]),
          ])
        );
      }
    }
    if (
      rightTriangleReductionTogether &&
      inference.owner === legTangent?.producer &&
      (b.kind === 'angle.right-tangent' || b.kind === 'angle.right-ratio')
    )
      return tr('Найдём тангенс этого угла в прямоугольном треугольнике {{0}}.', [
        names.plain([b.a === b.right ? b.b : b.a, b.right, b.at]),
      ]);
    if (dividedHeight?.producer === inference.owner && b.kind === 'similarity.parallel-division') {
      const inner = names.plain([b.vertex, b.point, b.image]);
      const outer = names.plain([b.vertex, b.first, b.second]);
      return dividedHeightConverseFirst
        ? tr('Треугольники {{0}} и {{1}} подобны по двум углам.', [inner, outer])
        : tr('По обратной теореме Фалеса {{0}} ∥ {{1}}. Поэтому треугольники {{2}} и {{3}} подобны.', [
            line([b.point, b.image]),
            line([b.first, b.second]),
            inner,
            outer,
          ]);
    }
    if (
      b.kind === 'pyramid.stated-height' &&
      (dividedHeight ||
        (pyramidAltitude?.binding.far === b.apex &&
          pyramidAltitude.binding.foot === b.centre &&
          pyramidAltitude.binding.plane === b.base) ||
        node.inferences.some(
          ({ binding }) => binding.kind === 'pyramid.height-direction' && binding.apex === b.apex && binding.centre === b.centre,
        ))
    )
      return tr('{{0}} — высота из условия.', [line([b.apex, b.centre])]);
    const directLength = directLegLength(inference);
    const directShare = directProjection && radAsRat(directProjection.share);
    if (directLength && directProjection && directShare && directShare.d > 2n)
      return tr('{{0}} делит {{1}} в отношении {{2}} : {{3}}, поэтому {{4}} составляет {{5}} от {{1}}.', [
        names.plain([directProjection.binding.far]),
        line(directProjection.carrier),
        directShare.n.toString(),
        (directShare.d - directShare.n).toString(),
        line([directProjection.binding.foot, directProjection.binding.far]),
        radToPlain(directProjection.share),
      ]);
    if (b.kind === 'angle.line-plane-parallel') {
      const plane = names.plainPlane(b.plane);
      return inference.premises.length === 1
        ? tr('Прямая {{0}} лежит в плоскости ({{1}}), поэтому угол между ними равен 0°.', [line(b.line), plane])
        : tr('Прямая {{0}} лежит в плоскости ({{1}}), а {{2}} имеет то же направление. Поэтому угол равен 0°.', [
            line(b.parallel),
            plane,
            line(b.line),
          ]);
    }
    if (b.kind === 'perpendicular.parallel-normal' && b.line.some((end) => b.normal.includes(end)))
      return directProjection &&
        b.line.includes(directProjection.binding.far) &&
        b.line.includes(directProjection.binding.foot) &&
        b.normal.every((point) => directProjection.carrier.includes(point))
        ? tr('Точка {{0}} лежит на отрезке {{1}}, который перпендикулярен ({{2}}). Поэтому {{3}} ⟂ ({{2}}).', [
            names.plain([directProjection.binding.far]),
            line(b.normal),
            names.plainPlane(b.plane),
            line(b.line),
          ])
        : tr('Прямые {{0}} и {{1}} совпадают, поэтому {{0}} ⟂ ({{2}}).', [line(b.line), line(b.normal), names.plainPlane(b.plane)]);
    if (b.kind === 'perpendicular.parallel-normal') {
      const relation = inference.premises.find(
        ({ claim }) => claim.kind === 'parallel-directions' || claim.kind === 'equal-directed-segments',
      );
      const source = relation && inferences.get(relation.evidence.app)?.binding;
      if (
        rootInference?.binding.kind === 'distance.to-line' &&
        (source?.kind === 'section.parallel-division-transfer' || source?.kind === 'parallel.midpoint-transfer')
      )
        return tr(
          'Точки {{0}} и {{1}} имеют одинаковую направленную долю на прямых {{2}} и {{3}}. Перенос переводит {{0}} в {{1}}, поэтому {{4}} ∥ {{5}} ⟂ ({{6}}).',
          [
            names.plain([source.h]),
            names.plain([source.m]),
            line([source.a, source.b]),
            line([source.p, source.q]),
            line(b.line),
            line(b.normal),
            names.plainPlane(b.plane),
          ],
        );
      return tr('{{0}} ∥ {{1}} и {{1}} ⟂ ({{2}}), значит, {{0}} ⟂ ({{2}}).', [line(b.line), line(b.normal), names.plainPlane(b.plane)]);
    }
    if (b.kind === 'projection.foot-plane' && pyramidAltitude?.foot === inference.owner) {
      const { at, far, foot } = pyramidAltitude.binding;
      if (pyramidFootWithNormal)
        return tr(
          'В правильной пирамиде высота {{0}} проходит через центр основания. Точка {{1}} лежит в основании, поэтому {{2}} — ортогональная проекция {{3}}, а искомый угол равен ∠{{4}}.',
          [line([far, foot]), names.plain([at]), line([at, foot]), line([at, far]), names.plain([far, at, foot])],
        );
      return tr('Точка {{0}} уже лежит в основании, поэтому {{1}} — проекция {{2}}. Искомый угол равен ∠{{3}}.', [
        names.plain([at]),
        line([at, foot]),
        line([at, far]),
        names.plain([far, at, foot]),
      ]);
    }
    if (b.kind === 'projection.foot-plane' && projectionShownBefore && inference.owner === directProjection?.foot)
      return applicability(rootInference!, names);
    if (b.kind === 'projection.foot-plane' && rootInference?.binding.kind === 'angle.line-plane-projection') {
      const normal = inference.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
      if (normal && inferences.get(normal.evidence.app)?.binding.kind === 'definition.prism')
        return tr('Боковое ребро {{0}} правильной призмы перпендикулярно основанию ({{1}}), поэтому {{2}} — проекция {{3}}.', [
          line([b.point, b.foot]),
          names.plainPlane(b.plane),
          names.plain([b.foot]),
          names.plain([b.point]),
        ]);
    }
    if (b.kind === 'projection.foot-plane' && rootInference?.binding.kind !== 'angle.line-plane-projection')
      return tr('{{0}} ⟂ ({{1}}), поэтому {{2}} — проекция {{3}}.', [
        line([b.point, b.foot]),
        names.plainPlane(b.plane),
        names.plain([b.foot]),
        names.plain([b.point]),
      ]);
    if (b.kind === 'metric.altitude-sine')
      return tr(
        'Синусы углов между лучами прямых {{0}} и {{1}} равны. В прямоугольном треугольнике {{2}} находим катет {{3}}, умножая гипотенузу на этот синус.',
        [line([b.at, b.reference]), line(b.line), names.plain([b.at, b.foot, b.point]), line([b.point, b.foot])],
      );
    const exteriorSpan = sectionTraceSpans.get(inference.owner);
    if (exteriorSpan) {
      const { near, outside, point } = exteriorSpan;
      return tr('{{0}} лежит между {{1}} и {{2}}, поэтому складываем длины отрезков {{3}} и {{4}}.', [
        names.plain([near]),
        names.plain([outside]),
        names.plain([point]),
        line([outside, near]),
        line([near, point]),
      ]);
    }
    if (b.kind === 'metric.right-triangle-offset-altitude')
      return tr(
        'В треугольнике {{0}} высота к стороне {{1}} равна {{2}}, а высота к стороне {{3}} равна {{4}}. Приравниваем два выражения для площади.',
        [names.plain([b.point, b.a, b.b]), line([b.point, b.a]), line([b.right, b.b]), line([b.a, b.b]), line([b.point, b.foot])],
      );
    if (b.kind === 'perpendicular.three' && !vEq(activeNaming.point(b.projection).position, activeNaming.point(b.foot).position)) {
      // Reuse the separately stated projection and right angle when they are both in this paragraph.
      const projectionHere = inference.premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'foot-plane' &&
          localInferences.get(evidence.app)?.binding.kind === 'projection.foot-plane' &&
          !explainedProjection(evidence.app),
      );
      const rightAngleHere = inference.premises.some(
        ({ claim, evidence }) => claim.kind === 'foot-line' && alreadyEstablishedFoot(localInferences.get(evidence.app), localInferences),
      );
      if (projectionHere && rightAngleHere)
        return tr('{{0}} — проекция {{1}}. По теореме о трёх перпендикулярах {{1}} ⟂ {{2}}.', [
          line([b.projection, b.foot]),
          line([b.point, b.foot]),
          line(b.line),
        ]);
      const projection = inference.premises.find(({ claim, evidence }) => claim.kind === 'foot-plane' && explainedProjection(evidence.app));
      if (
        (projection && (rootInference?.binding.kind === 'distance.share-scale' || inference.owner === distanceTriangle?.right)) ||
        (rootInference?.binding.kind === 'angle.dihedral-half-plane' &&
          inference.premises.some(({ claim, evidence }) => claim.kind === 'foot-line' && explainedProjection(evidence.app)) &&
          inference.premises.some(({ claim }) => claim.kind === 'foot-plane'))
      )
        return tr(
          '{{0}} ⟂ ({{1}}), поэтому проекция {{2}} на эту плоскость — {{3}}. Из {{3}} ⟂ {{4}} следует {{2}} ⟂ {{4}} по теореме о трёх перпендикулярах.',
          [line([b.point, b.projection]), names.plainPlane(b.plane), line([b.point, b.foot]), line([b.projection, b.foot]), line(b.line)],
        );
      const explanation =
        commonOrigin?.firstFoot === b.foot && rootInference?.binding.kind === 'angle.dihedral-half-plane' && !sameRay
          ? 'Проекция {{0}} на ({{1}}) — {{2}}. По теореме о трёх перпендикулярах {{0}} также перпендикулярна {{3}}.'
          : 'Проекция {{0}} на плоскость ({{1}}) — {{2}}. Так как {{2}} ⟂ {{3}}, по теореме о трёх перпендикулярах {{0}} ⟂ {{3}}.';
      return tr(explanation, [line([b.point, b.foot]), names.plainPlane(b.plane), line([b.projection, b.foot]), line(b.line)]);
    }
    if (b.kind === 'section.congruent-cevians' && b.source === 'regular-pyramid') {
      const [s, sideEnd, a] = b.firstTriangle,
        [t, otherSideEnd, c] = b.secondTriangle;
      const squareSides = [...inferences.values()].some(({ binding }) => {
        if (binding.kind !== 'definition.regular-base' || binding.cycle.length !== 4) return false;
        const adjacent = (first: string, second: string) =>
          binding.cycle.some((point, at) => point === first && [binding.cycle[(at + 1) % 4], binding.cycle[(at + 3) % 4]].includes(second));
        return adjacent(sideEnd, a) && adjacent(otherSideEnd, c);
      });
      if (squareSides)
        return tr(
          '{{0}} = {{1}} и {{2}} = {{3}} как боковые рёбра, {{4}} = {{5}} как стороны квадрата. Треугольники {{6}} и {{7}} равны по трём сторонам, поэтому их углы при {{12}} равны. По равным долям {{8}} = {{9}}. Значит, треугольники {{10}} и {{11}} равны по двум сторонам и углу между ними.',
          [
            line([s, sideEnd]),
            line([t, otherSideEnd]),
            line([s, a]),
            line([t, c]),
            line([sideEnd, a]),
            line([otherSideEnd, c]),
            names.plain(b.firstTriangle),
            names.plain(b.secondTriangle),
            line([s, b.first]),
            line([t, b.second]),
            names.plain([s, b.first, a]),
            names.plain([t, b.second, c]),
            names.plain([s]),
          ],
        );
      return tr(
        'Треугольники {{0}} и {{1}} равны по трём сторонам (боковые рёбра и хорды основания). Значит, углы при {{2}} равны. Равные доли дают {{3}} = {{4}}, поэтому треугольники {{5}} и {{6}} равны по двум сторонам и углу между ними.',
        [
          names.plain(b.firstTriangle),
          names.plain(b.secondTriangle),
          names.plain([s]),
          line([s, b.first]),
          line([t, b.second]),
          names.plain([s, b.first, a]),
          names.plain([t, b.second, c]),
        ],
      );
    }
    if (b.kind === 'section.homothetic-lateral-edges') {
      const d = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.image[0])?.claim;
      if (d?.kind === 'division') {
        const [s, a, c] = b.reference,
          [k, p, q] = b.image;
        const scale = d.a === b.centre ? d.t : radSub(RAD_ONE, d.t);
        return tr(
          'Гомотетия с центром {{0}} и коэффициентом {{1}} переводит треугольник {{2}} в {{3}}. Боковые рёбра {{4}} и {{5}} правильной пирамиды равны, поэтому их образы {{6}} и {{7}} равны.',
          [
            names.plain([b.centre]),
            radToPlain(scale),
            names.plain(b.reference),
            names.plain(b.image),
            line([s, a]),
            line([s, c]),
            line([k, p]),
            line([k, q]),
          ],
        );
      }
    }
    if (b.kind === 'pyramid.projected-median-length') {
      const { apex, point, projection, centre, vertex, midpoint } = b;
      return tr(
        'Точки {{0}} и {{1}} отсекают равные доли на сторонах треугольника {{2}}. Поэтому {{3}} параллелен высоте {{4}} и перпендикулярен медиане. Точка {{1}} — проекция {{0}} на основание. Находим {{5}} по теореме Пифагора.',
        [
          names.plain([point]),
          names.plain([projection]),
          names.plain([vertex, apex, centre]),
          line([point, projection]),
          line([apex, centre]),
          line([point, midpoint]),
        ],
      );
    }
    if (b.kind === 'pyramid.face-apothem') {
      const centre = b.centre;
      if (
        centre &&
        node.assertions.some((assertion) => assertion.evidence.app === inference.owner && squarePyramidApothem(inference, assertion))
      ) {
        return tr(
          'В равнобедренной грани медиана {{0}} перпендикулярна {{1}}. Высота пирамиды {{2}} перпендикулярна основанию, поэтому треугольник {{3}} прямоугольный. Его катет {{4}} — радиус вписанной в квадрат окружности, равный половине стороны.',
          [
            line([b.apex, b.midpoint]),
            line(b.side),
            line([b.apex, centre]),
            names.plain([b.apex, centre, b.midpoint]),
            line([centre, b.midpoint]),
          ],
        );
      }
      const radius = inference.arithmetic.namedIntermediates?.[0];
      if (radius?.role === 'base-inradius-squared') {
        const altitude = line([b.apex, b.midpoint]);
        const goal = rootInference?.binding;
        if (centre && radius.cycle.length === 6 && goal?.kind === 'distance.to-line' && goal.point === b.apex && goal.foot === b.midpoint)
          return tr(
            'Медиана {{0}} равнобедренной грани перпендикулярна {{1}}. Так как {{2}} перпендикулярна основанию, применяем теорему Пифагора в треугольнике {{3}}. Катет {{4}} = {{5}} — высота равностороннего треугольника {{6}}.',
            [
              altitude,
              line(b.side),
              line([b.apex, centre]),
              names.plain([b.apex, centre, b.midpoint]),
              line([centre, b.midpoint]),
              radiusNames.get(radius.expression)!,
              names.plain([b.side[0], centre, b.side[1]]),
            ],
          );
        const triangle = b.centre
          ? tr(
              'В равнобедренной грани медиана {{0}} перпендикулярна {{1}}. Высота {{2}} правильной пирамиды падает в центр основания, поэтому проекция {{0}} — радиус {{3}} = {{4}}. Находим {{0}} по теореме Пифагора.',
              [altitude, line(b.side), line([b.apex, b.centre]), line([b.centre, b.midpoint]), radiusNames.get(radius.expression)!],
            )
          : tr(
              'Медиана {{0}} к {{1}} в равнобедренной грани — её высота (апофема пирамиды). Проекция {{0}} на основание — радиус {{2}} вписанной окружности. Он и высота пирамиды — катеты, а {{0}} — гипотенуза.',
              [altitude, line(b.side), radiusNames.get(radius.expression)!],
            );
        const inradius =
          radius.cycle.length === 3
            ? tr('В равностороннем основании этот радиус равен трети высоты.')
            : radius.cycle.length === 4
              ? tr('В квадрате этот радиус равен половине стороны.')
              : tr('В правильном шестиугольнике это высота одного из шести равносторонних треугольников.');
        return `${triangle} ${inradius}`;
      }
    }
    if (b.kind === 'area.square-face-diagonals') {
      const faces = trihedralFaces(b);
      const diagonals = faces.map(([, first, , second]) => line([first, second]));
      return tr(
        '{{0}} — диагонали квадратов {{1}} соответственно. По теореме Пифагора квадрат каждой диагонали равен удвоенному квадрату {{2}}. Треугольник равносторонний. Применяем формулу его площади.',
        [diagonals.join(', '), faces.map((face) => names.plain(face)).join(', '), line([b.apex, b.reference[0]])],
      );
    }
    if (b.kind === 'section.area-homothety' || b.kind === 'area.triangle-homothety') {
      const division = inference.premises
        .map(({ claim }) => claim)
        .find((claim) => claim.kind === 'division' && claim.point === b.first[0]);
      if (division?.kind === 'division') {
        const scale = division.a === b.apex ? division.t : radSub(RAD_ONE, division.t);
        const { target, reference } = homotheticAreaCycles(b, printedContour(b.first));
        if (b.first.length > 3) {
          const referenceArea = inference.premises.find(({ claim }) => claim.kind === 'polygon-area-sq');
          const rectangle = referenceArea && inferences.get(referenceArea.evidence.app);
          const contour = rootInference?.premises.find(({ claim }) => claim.kind === 'section-boundary');
          const boundary = contour && inferences.get(contour.evidence.app)?.binding;
          if (
            rootInference?.binding.kind === 'section.area-goal' &&
            factKey({ kind: 'convex-polygon', cycle: rootInference.binding.cycle }) ===
              factKey({ kind: 'convex-polygon', cycle: b.first }) &&
            boundary?.kind === 'section.boundary' &&
            boundary.faces.every((face) => face.includes(b.apex)) &&
            rectangle?.binding.kind === 'section.area-rectangle'
          ) {
            const premises = rectangle.premises.map(({ claim }) => claim);
            const sides = premises.filter((claim) => claim.kind === 'length-sq');
            if (premises.some((claim) => claim.kind === 'square') || (sides.length === 2 && radEq(sides[0].value, sides[1].value)))
              return tr(
                'Гомотетия с центром {{0}} и коэффициентом {{1}} переводит квадрат {{2}} в квадрат {{3}}. Образ лежит в секущей плоскости, а его стороны — в боковых гранях. Поэтому он совпадает с сечением. Площадь умножается на квадрат коэффициента.',
                [names.plain([b.apex]), radToPlain(scale), names.plain(reference), names.plain(target)],
              );
          }
          if (radEq(scale, radFromRat(rat(1, 2))))
            return tr(
              'Вершины {{0}} — середины отрезков от {{1}} до соответствующих вершин {{2}}. Гомотетия с центром {{1}} и коэффициентом 1/2 переводит {{2}} в {{0}}, поэтому площадь уменьшается в четыре раза.',
              [names.plain(target), names.plain([b.apex]), names.plain(reference)],
            );
          return tr(
            'На прямых из {{0}} к вершинам {{1}} направленные доли равны {{2}}. Гомотетия с центром {{0}} и этим коэффициентом переводит {{1}} в {{3}}, поэтому площадь умножается на квадрат коэффициента.',
            [names.plain([b.apex]), names.plain(reference), radToPlain(scale), names.plain(target)],
          );
        }
        const ratios = target.map((point, at) => `${line([b.apex, point])}/${line([b.apex, reference[at]])}`).join(' = ');
        const centre = names.plain([b.apex]);
        const equality =
          radSign(scale) > 0
            ? tr('На лучах из {{0}} выполнено {{1}} = {{2}}.', [centre, ratios, radToPlain(scale)])
            : tr('Соответствующие вершины лежат на противоположных лучах из {{0}}, а {{1}} = {{2}}.', [
                centre,
                ratios,
                radToPlain(radNeg(scale)),
              ]);
        return `${equality} ${tr(
          'Гомотетия с центром {{0}} переводит треугольник {{1}} в {{2}}, поэтому площадь {{2}} равна площади {{1}}, умноженной на квадрат этого отношения.',
          [centre, names.plain(reference), names.plain(target)],
        )}`;
      }
    }
    if (b.kind === 'position.endpoint-identification') {
      const share = inference.premises.map(({ claim }) => claim).find((claim) => claim.kind === 'division');
      if (share?.kind === 'division')
        return tr('Точка {{0}} совпадает с {{1}}, так как {{2}} : {{3}} = {{4}}.', [
          names.plain([b.point]),
          names.plain([b.endpoint]),
          line([share.a, share.point]),
          line([share.a, share.b]),
          radIsZero(share.t) ? '0' : '1',
        ]);
    }
    if (b.kind === 'metric.congruent-right-triangles') {
      const [[o, a, c], [p, u, v]] = [b.first, b.second];
      const legs = [
        [
          [o, a],
          [p, u],
        ],
        [
          [o, c],
          [p, v],
        ],
      ] as const;
      const common = legs.findIndex(([x, y]) => x.every((point) => y.includes(point)));
      if (common >= 0) {
        const [first, second] = legs[1 - common];
        return tr(
          'Прямоугольные треугольники {{0}} и {{1}} имеют общий катет {{2}} и равные катеты {{3}} и {{4}}. По двум катетам треугольники равны, поэтому {{5}} = {{6}}.',
          [names.plain([a, o, c]), names.plain([u, p, v]), line(legs[common][0]), line(first), line(second), line([a, c]), line([u, v])],
        );
      }
      // Given leg lengths may be absent from the formula rows, so state their equality in the paragraph.
      const hidden = (leg: LineRef): boolean => {
        const premise = inference.premises.find(
          ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(leg)),
        );
        const producer = premise && inferences.get(premise.evidence.app);
        return !!producer && statedRule(producer.rule);
      };
      const equalLegs = legs.filter(([x, y]) => hidden(x) || hidden(y)).map(([x, y]) => `${line(x)} = ${line(y)}`);
      if (equalLegs.length && (rootInference?.binding.kind === 'section.kind-goal' || rootInference?.binding.kind === 'section.area-goal'))
        return tr('У прямоугольных треугольников {{0}} и {{1}} равны катеты {{2}}. Поэтому треугольники равны и {{3}} = {{4}}.', [
          names.plain([a, o, c]),
          names.plain([u, p, v]),
          equalLegs.join(', '),
          line([a, c]),
          line([u, v]),
        ]);
      if (equalLegs.length)
        return `${tr('Катеты {{0}} равны по условию.', [equalLegs.join(', ')])} ${tr(
          'Прямоугольные треугольники равны по двум катетам, поэтому {{0}} = {{1}}.',
          [line([a, c]), line([u, v])],
        )}`;
    }
    if (b.kind === 'section.parallelogram-bimedian')
      return tr(
        'Диагонали параллелограмма {{0}} делятся пополам в точке {{1}}. Центральная симметрия с центром {{1}} переводит сторону {{2}} в {{3}}, а её середину {{4}} — в {{5}}. Поэтому точки {{4}}, {{1}}, {{5}} лежат на одной прямой и {{1}} — середина {{4}}{{5}}.',
        [
          names.plain(b.cycle),
          names.plain([b.centre]),
          line([b.cycle[0], b.cycle[1]]),
          line([b.cycle[2], b.cycle[3]]),
          names.plain([b.first]),
          names.plain([b.second]),
        ],
      );
    if (
      dihedralTangentTogether &&
      inference.owner === legTangent?.producer &&
      (b.kind === 'angle.right-tangent' || b.kind === 'angle.right-ratio')
    )
      return (
        applicability(rootInference!, names) +
        ' ' +
        tr('Найдём тангенс этого угла в прямоугольном треугольнике {{0}}.', [names.plain([b.a === b.right ? b.b : b.a, b.right, b.at])])
      );
    if (b.kind === 'angle.dihedral-half-plane' && sameRay)
      return tr(
        'Лучи {{0}} и {{1}} лежат в соответствующих гранях и перпендикулярны ребру {{2}}. Их угол — линейный угол искомого двугранного угла.',
        [line([sameRay.at, b.first]), line([sameRay.at, b.second]), line(b.edge)],
      );
    if (b.kind === 'angle.dihedral-half-plane' && commonOrigin) {
      const halfPlanes = [
        [b.first, b.firstSame],
        [b.second, b.secondSame],
      ].flatMap(([point, ray]) => {
        if (point === ray) return [];
        const native = inference.nativeDihedralSides?.find((entry) => entry.point === point && entry.ray === ray);
        if (native?.side)
          return [
            tr('Точка {{0}} лежит на стороне {{1}} грани {{2}}, поэтому находится с {{3}} по одну сторону от ребра {{4}}.', [
              names.plain([point]),
              line(native.side),
              names.plain(native.face),
              names.plain([ray]),
              line(b.edge),
            ]),
          ];
        if (native)
          return [
            tr('Поскольку {{0}} — сторона выпуклой грани {{1}}, точки {{2}} и {{3}} лежат по одну сторону от прямой {{0}}.', [
              line(b.edge),
              names.plain(native.face),
              names.plain([point]),
              names.plain([ray]),
            ]),
          ];
        const diagonalEnd = b.edge.find((end) =>
          dihedralSquares.some(({ square, centre }) => {
            const at = square.indexOf(end);
            return (
              centre === ray &&
              at >= 0 &&
              square[(at + 2) % 4] === point &&
              b.edge.some((other) => other === square[(at + 1) % 4] || other === square[(at + 3) % 4])
            );
          }),
        );
        if (diagonalEnd)
          return [
            tr('{{0}} между {{1}} и {{2}}, причём {{1}} ∈ {{3}}. Значит, {{0}} и {{2}} по одну сторону от {{3}}.', [
              names.plain([ray]),
              names.plain([diagonalEnd]),
              names.plain([point]),
              line(b.edge),
            ]),
          ];
        const side = b.edge.find((edgePoint) =>
          [...inferences.values()].some(
            ({ binding }) =>
              binding.kind === 'construction.midpoint' &&
              binding.point === ray &&
              [binding.a, binding.b].includes(point) &&
              [binding.a, binding.b].includes(edgePoint),
          ),
        );
        return side
          ? [
              tr('{{0}} — середина {{1}}, поэтому {{0}} и {{2}} по одну сторону от ребра.', [
                names.plain([ray]),
                line([side, point]),
                names.plain([point]),
              ]),
            ]
          : [tr('{{0}} и {{1}} лежат в одной из заданных полуплоскостей.', [names.plain([point]), names.plain([ray])])];
      });
      return [
        ...halfPlanes,
        tr('Лучи {{0}} и {{1}} перпендикулярны ребру {{2}} и образуют линейный угол.', [
          line([commonOrigin.firstFoot, b.firstSame]),
          line([commonOrigin.firstFoot, b.secondSame]),
          line(b.edge),
        ]),
      ].join(' ');
    }
    if (b.kind === 'angle.dihedral-half-plane')
      return inference.premises
        .flatMap(({ claim }) =>
          claim.kind === 'in-plane'
            ? [
                tr('Точка {{0}} принадлежит плоскости ({{1}}) и лежит по ту же сторону от {{2}}, что и {{3}}.', [
                  names.plain([claim.point]),
                  names.plainPlane(claim.plane),
                  line(b.edge),
                  names.plain([claim.plane === planeId([b.edge[0], b.edge[1], b.firstSame]) ? b.firstSame : b.secondSame]),
                ]),
              ]
            : [],
        )
        .join(' ');
    if (
      b.kind === 'section.kind-goal' &&
      b.value === 'regular-polygon' &&
      inference.premises.some((premise) => premise.claim.kind === 'regular-polygon')
    )
      return tr('Все стороны равны и все углы равны: многоугольник правильный.');
    if (b.kind === 'section.kind-goal' && b.value === 'polygon') {
      const boundary = inference.premises.find(({ claim }) => claim.kind === 'section-boundary');
      const contour = boundary && inferences.get(boundary.evidence.app)?.binding;
      const box = [...inferences.values()].some(({ binding }) => binding.kind === 'definition.box');
      const opposite =
        box && contour?.kind === 'section.boundary'
          ? contour.faces.flatMap((face, i) =>
              contour.faces.slice(i + 1).flatMap((other, offset) => {
                if (face.some((id) => other.includes(id))) return [];
                const j = i + offset + 1;
                const side = (at: number) => line([contour.cycle[at], contour.cycle[(at + 1) % contour.cycle.length]]);
                return [`${side(i)} ∥ ${side(j)}`];
              }),
            )
          : [];
      const traces = opposite.length
        ? tr('Следы секущей плоскости в противоположных гранях параллелепипеда параллельны. Поэтому {{0}}.', [opposite.join(', ')])
        : '';
      const parallel = inference.premises.map(({ claim }) => claim).find((claim) => claim.kind === 'parallel-directions');
      if (parallel) {
        return [
          traces || tr('Стороны {{0}} и {{1}} параллельны.', [line(parallel.first), line(parallel.second)]),
          tr(
            'Внешний угол правильного многоугольника равен 360°/{{0}}. Для поворота на 180° между параллельными сторонами нужно {{0}}/2 шага. Число {{0}} нечётное, поэтому сечение неправильное.',
            [b.cycle.length],
          ),
        ]
          .filter(Boolean)
          .join(' ');
      }
      const scale = inference.premises.map(({ claim }) => claim).find((claim) => claim.kind === 'directed-scale');
      if (scale) {
        const factor = radAbs(scale.scale);
        return [
          tr('Из полученного отношения {{0}} = {{1}}·{{2}} следует, что эти стороны не равны. Поэтому многоугольник неправильный.', [
            line(scale.first),
            radToPlain(factor),
            line(scale.second),
          ]),
          traces,
        ]
          .filter(Boolean)
          .join(' ');
      }
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      for (let at = 0; at < sides.length; at++)
        for (const other of sides.slice(at + 1))
          if (!radEq(sides[at].value, other.value))
            return [
              `${line(sides[at].segment)} ≠ ${line(other.segment)}. ${tr('Неравные стороны исключают правильный многоугольник.')}`,
              traces,
            ]
              .filter(Boolean)
              .join(' ');
    }
    if (sideDistance?.owner === inference.owner)
      return tr(
        'В правильном шестиугольнике угол {{0}} равен 120°. Основание перпендикуляра {{1}} лежит за {{2}}, поэтому угол {{3}} равен 60°.',
        [
          names.plain([sideDistance.point, sideDistance.near, sideDistance.far]),
          names.plain([sideDistance.foot]),
          names.plain([sideDistance.near]),
          names.plain([sideDistance.point, sideDistance.near, sideDistance.foot]),
        ],
      );
    if (axialDistance?.owner === inference.owner && b.kind === 'metric.foot-line-lengths')
      return tr(
        '{{0}} лежит на {{1}}, поэтому {{2}} и {{3}} — высоты треугольника {{4}} к сторонам {{1}} и {{5}}. Приравниваем два выражения для его площади.',
        [
          names.plain([axialDistance.centre]),
          line(axialDistance.base.segment),
          line(axialDistance.height.segment),
          line([b.point, b.foot]),
          names.plain(axialDistance.triangle),
          line(axialDistance.slant.segment),
        ],
      );
    if (
      b.kind === 'metric.foot-line-lengths' &&
      inference.arithmetic.namedIntermediates?.some((part) => part.role === 'projection-squared')
    )
      return tr(
        'По теореме косинусов в треугольнике {{0}} находим {{1}}², квадрат длины проекции {{2}} на {{3}}. По теореме Пифагора вычитаем {{1}}² из {{2}}².',
        [names.plain([b.point, b.a, b.b]), line([b.a, b.foot]), line([b.a, b.point]), line([b.a, b.b])],
      );
    if (
      b.kind === 'metric.foot-line-lengths' &&
      inference.conclusions.some((ref) => byEvidence.get(evidenceKey(ref))?.claim.kind === 'length-sq')
    )
      return tr(
        'В треугольнике {{0}} по теореме косинусов находим направленную проекцию {{1}} на {{2}}. Её квадрат вычитаем из {{1}}² по теореме Пифагора.',
        [names.plain([b.point, b.a, b.b]), line([b.a, b.point]), line([b.a, b.b])],
      );
    const endpointTrace =
      (rootInference?.binding.kind === 'section.area-goal' ||
        (b.kind === 'section.parallelogram-trace-direction' &&
          rootInference?.binding.kind === 'section.kind-goal' &&
          rootInference.binding.value === 'parallelogram')) &&
      oppositeEndpointTrace(
        b,
        inference.premises.map(({ claim }) => claim),
      );
    if (endpointTrace && b.kind === 'section.parallelogram-trace-direction') {
      const {
        short: [a, c],
        full: [e],
        first,
        second,
      } = endpointTrace;
      return tr(
        'В параллелограмме {{0}} прямая через {{1}}, параллельная {{2}}, — это {{3}}. Точка {{4}} лежит на {{5}} вне {{3}}, поэтому {{6}} пересекает {{2}}.',
        [
          names.plain(b.cycle),
          names.plain([second]),
          line([a, e]),
          line([second, c]),
          names.plain([first]),
          line([a, c]),
          line([first, second]),
        ],
      );
    }
    const midpointTrace = midpointOfParallelTrace(
      b,
      inference.premises.map(({ claim }) => claim),
    );
    if (midpointTrace) {
      const { at, a, e, first, second } = midpointTrace;
      return tr(
        'Вертикальные углы и параллельные равные стороны {{0}} и {{1}} дают равенство треугольников {{2}} и {{3}} по стороне и двум углам. Значит, {{4}} — середина {{5}}.',
        [line([a, first]), line([e, second]), names.plain([at, a, first]), names.plain([at, e, second]), names.plain([at]), line([a, e])],
      );
    }
    if (endpointTrace && b.kind === 'section.parallelogram-trace-division') {
      const {
        short: [a],
        full: [e],
        first,
        second,
        p,
      } = endpointTrace;
      const labels = [line([a, first]), line([e, second]), line([a, e]), names.plain([b.point])];
      return radSign(p) > 0
        ? tr(
            'Отрезки {{0}} и {{1}} сонаправлены, поэтому {{3}} вне {{2}}. По подобию стороне {{0}}, меньшей из двух, соответствует меньший отрезок до {{3}}. Значит, {{3}} лежит за {{4}}.',
            [...labels, names.plain([a])],
          )
        : tr(
            'Параллельные отрезки {{0}} и {{1}} лежат по разные стороны от {{2}}. Значит, {{3}} внутри {{2}}. Накрест лежащие углы и вертикальные углы при {{3}} дают подобие.',
            labels,
          );
    }
    if (b.kind === 'section.parallelogram-trace-division' || b.kind === 'section.scale-as-division') {
      const share = inference.conclusions
        .map((ref) => byEvidence.get(evidenceKey(ref))?.claim)
        .find((claim) => claim?.kind === 'division' && exteriorSectionShare(claim.t));
      if (share?.kind === 'division') {
        const point = names.plain([share.point]);
        const ray = line([share.a, share.b]);
        return b.kind === 'section.parallelogram-trace-division'
          ? tr('По подобию {{0}} лежит на луче, противоположном {{1}}.', [point, ray])
          : tr('Коэффициент отрицателен. Точка {{0}} на луче, противоположном {{1}}.', [point, ray]);
      }
    }
    if (b.kind === 'section.thales-converse' && isMidlineInference(inference))
      return tr('В треугольнике {{0}} отрезок {{1}} соединяет середины двух сторон, поэтому {{1}} ∥ {{2}} и {{1}} = {{2}}/2.', [
        names.plain([b.first[0], b.apex, b.first[1]]),
        line(b.second),
        line(b.first),
      ]);
    if (b.kind === 'section.thales' && isMidlineInference(inference))
      return tr(
        'В треугольнике {{0}} прямая через середину {{1}}, параллельная {{2}}, делит {{3}} пополам. Поэтому {{4}} — средняя линия.',
        [names.plain([b.apex, ...b.first]), names.plain([b.second[0]]), line(b.first), line([b.apex, b.first[1]]), line(b.second)],
      );
    if (
      b.kind === 'section.thales' &&
      rootInference?.binding.kind === 'section.kind-goal' &&
      rootInference.binding.value === 'parallelogram' &&
      inference.premises.some(
        ({ claim }) =>
          claim.kind === 'division' &&
          claim.point === b.second[0] &&
          claim.a === b.apex &&
          claim.b === b.first[0] &&
          radEq(claim.t, radFromRat(rat(2))),
      )
    )
      return tr(
        'Гомотетия с центром {{0}} и коэффициентом 2 переводит {{1}} в {{2}}, а {{3}} — в {{4}}. Поэтому {{4}} лежит за {{3}} на луче {{5}}.',
        [
          names.plain([b.apex]),
          names.plain([b.first[0]]),
          names.plain([b.second[0]]),
          names.plain([b.first[1]]),
          names.plain([b.second[1]]),
          line([b.apex, b.first[1]]),
        ],
      );
    if (b.kind === 'section.thales' && rootInference?.binding.kind === 'section.area-goal')
      return tr('{{0}} ∥ {{1}}, поэтому треугольники {{2}} и {{3}} подобны по двум углам.', [
        line(b.second),
        line(b.first),
        names.plain([b.apex, ...b.second]),
        names.plain([b.apex, ...b.first]),
      ]);
    if (b.kind === 'section.parallelogram-trace-direction' && b.mode === 'adjacent') {
      const [, side, target] = parallelogramTraceCarriers(b);
      const extension = inference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === b.first);
      const producer = extension && inferences.get(extension.evidence.app)?.binding;
      if (
        b.second === side[1] &&
        producer?.kind === 'regular.transversal-division' &&
        hexagonSideExtensions(producer.cycle, producer.first, producer.second)
      ) {
        const trace: LineRef = [b.first, b.second];
        return tr(
          'В невырожденном треугольнике {{0}} стороны {{1}} и {{2}} пересекаются. Прямая {{3}} лежит в той же плоскости и параллельна {{2}}, поэтому пересекает {{1}}.',
          [names.plain([b.first, ...side]), line(trace), line(side), line(target)],
        );
      }
    }
    const midlineTrace = adjacentMidlineTrace(
      b,
      inference.premises.map(({ claim }) => claim),
    );
    if (midlineTrace) {
      const {
        outer: [apex, corner, far],
        inner: [, middle, point],
        edge,
      } = midlineTrace;
      return tr('{{0}} — середина {{1}}, а {{2}} ∥ {{3}}. Значит, {{2}} — средняя линия треугольника {{4}}, и {{5}} — середина {{6}}.', [
        names.plain([middle]),
        line([apex, corner]),
        line([middle, point]),
        line([corner, far]),
        names.plain([apex, corner, far]),
        names.plain([point]),
        line(edge),
      ]);
    }
    if (
      b.kind === 'similarity.parallel-division' &&
      inference.premises.some(({ claim }) => claim.kind === 'division' && radEq(claim.t, HALF))
    )
      return tr('Средняя линия {{0}} равна половине стороны {{1}}.', [line([b.point, b.image]), line([b.first, b.second])]);
    if (b.kind === 'similarity.parallel-division' && rootInference?.binding.kind === 'section.area-goal') {
      const fromVertex = (point: string, end: string) => {
        const division = inference.premises.find(
          ({ claim }) => claim.kind === 'division' && claim.point === point && sameLine([claim.a, claim.b], [b.vertex, end]),
        )?.claim;
        if (division?.kind === 'division') return division.a === b.vertex ? division.t : radSub(RAD_ONE, division.t);
      };
      const firstShare = fromVertex(b.point, b.first);
      const secondShare = fromVertex(b.image, b.second);
      if (firstShare && secondShare && radEq(firstShare, secondShare) && radSign(firstShare) > 0)
        return tr('{{0}} ∼ {{1}} по пропорциональным сторонам и общему углу при {{2}}.', [
          names.plain([b.vertex, b.point, b.image]),
          names.plain([b.vertex, b.first, b.second]),
          names.plain([b.vertex]),
        ]);
    }
    if (b.kind === 'section.scale-compose' && sameHalfComposition(inference))
      return tr('{{0}} и {{1}} параллельны {{2}} и равны его половине.', [line(b.first), line(b.second), line(b.via)]);
    if (b.kind === 'relation.equidistant-axis') {
      const [a, d] = b.axis,
        [c, e] = b.ends;
      return tr(
        '{{0}} = {{1}} и {{2}} = {{3}}, поэтому {{4}} и {{5}} лежат в плоскости, перпендикулярной {{6}} и проходящей через его середину. Значит, {{7}} ⟂ {{6}}.',
        [line([a, c]), line([a, e]), line([d, c]), line([d, e]), names.plain([a]), names.plain([d]), line(b.ends), line(b.axis)],
      );
    }
    if (b.kind === 'parallel.perpendicular-transfer') {
      if (inference.premises.every(({ evidence }) => inferences.get(evidence.app)?.rule === 'definition.box'))
        return tr('Если прямая перпендикулярна одной из двух параллельных прямых, то она перпендикулярна и другой.');
      const direction = inference.premises.find(({ claim }) => claim.kind === 'parallel-directions');
      const producer = direction && inferences.get(direction.evidence.app)?.binding;
      if (producer?.kind === 'parallel.on-line' || producer?.kind === 'section.collinear-directions')
        return tr('{{1}} и {{2}} задают одну прямую. Так как {{0}} ⟂ {{1}}, то {{0}} ⟂ {{2}}.', [
          line(b.normal),
          line(b.first),
          line(b.second),
        ]);
      return tr('Направления {{1}} и {{2}} коллинеарны. Так как {{0}} ⟂ {{1}}, то {{0}} ⟂ {{2}}.', [
        line(b.normal),
        line(b.first),
        line(b.second),
      ]);
    }
    if (b.kind === 'regular.transversal-direction' || b.kind === 'regular.transversal-division') {
      const sideExtensions = hexagonSideExtensions(b.cycle, b.first, b.second);
      if (sideExtensions) {
        const { near, other } = sideExtensions;
        if (b.kind === 'regular.transversal-direction')
          return tr('Стороны {{0}} и {{1}} пересекаются на продолжениях под углом 60°.', [line(b.first), line(b.second)]);
        return tr(
          'Строим внешний равносторонний треугольник на {{0}}. Его углы 60° смежны с углами шестиугольника 120°, поэтому вершина {{1}} лежит на продолжениях {{2}} и {{3}}.',
          [line([near, other]), names.plain([b.point]), line(b.first), line(b.second)],
        );
      }
    }
    if (b.kind === 'section.triangle-scale')
      return tr('Треугольники {{0}} и {{1}} подобны, поскольку их соответствующие стороны параллельны.', [
        names.plain(b.first),
        names.plain(b.second),
      ]);
    if (b.kind === 'section.rhombus-diagonals')
      return tr(
        'Диагонали ромба делятся пополам. В равнобедренном треугольнике медиана к основанию является высотой, поэтому диагонали ромба перпендикулярны.',
      );
    if (b.kind === 'section.area-parallelogram')
      return tr(
        'Теорема косинусов в треугольнике из двух сторон и диагонали даёт косинус угла. Площадь параллелограмма равна произведению сторон на синус угла; используем sin²θ=1−cos²θ.',
      );
    if (b.kind === 'section.diagonal-midpoints') {
      const first: LineRef = [b.cycle[0], b.cycle[2]],
        second: LineRef = [b.cycle[1], b.cycle[3]];
      const midpoint = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      if (
        midpoint?.kind === 'division' &&
        distanceReflection?.binding.kind === 'distance.central-symmetry' &&
        distanceReflection.binding.centre === b.point &&
        node.introductions.some(({ point }) => point === b.point)
      )
        return tr('Диагонали параллелограмма делятся пополам, поэтому {{0}} делит пополам и {{1}}.', [
          names.plain([b.point]),
          line(first.includes(midpoint.a) ? second : first),
        ]);
      if (
        midpoint?.kind === 'division' &&
        priorSquareDiagonals.some(({ square, centre }) => centre === b.point && squareKey(square) === squareKey(b.cycle))
      ) {
        const diagonal = first.includes(midpoint.a) ? second : first;
        return tr('Точка {{0}} — середина второй диагонали {{1}}.', [names.plain([b.point]), line(diagonal)]);
      }
      if (midpoint?.kind === 'division')
        return tr(
          'Диагонали параллелограмма {{0}} делят друг друга пополам. Точка {{1}} — середина {{2}}, значит, она же середина {{3}}.',
          [names.plain(b.cycle), names.plain([b.point]), line([midpoint.a, midpoint.b]), line(first.includes(midpoint.a) ? second : first)],
        );
      return tr('Диагонали {{0}} и {{1}} параллелограмма {{2}} пересекаются в точке {{3}} и делят друг друга пополам.', [
        line(first),
        line(second),
        names.plain(b.cycle),
        names.plain([b.point]),
      ]);
    }
    if (b.kind === 'section.parallel-edge-cuts') {
      const [first, second, third] = b.reference;
      const [corner] = b.opposite;
      const [anchor, next] = b.cycle;
      return tr(
        '{{0}}/{{1}} = {{2}}/{{3}}, поэтому {{4}} ∥ {{5}} по обратной теореме Фалеса. Та же теорема и параллельные диагонали противоположных граней дают по кругу направления {{5}}, {{6}}, {{7}}, затем снова эти три. От {{8}} все эти хорды лежат в секущей плоскости.',
        [
          names.plain([corner, anchor]),
          names.plain([corner, first]),
          names.plain([corner, next]),
          names.plain([corner, second]),
          names.plain([anchor, next]),
          names.plain([first, second]),
          names.plain([first, third]),
          names.plain([second, third]),
          names.plain([anchor]),
        ],
      );
    }
    if (b.kind === 'section.area-three-similar-cuts') {
      const [a, c] = b.reference;
      const outer = trihedralClipNames(reservedSymbols).map(displayName);
      return tr(
        'Пусть {{0}} — пересечения секущей плоскости с лучами {{1}} соответственно. Треугольники {{2}} и {{3}} подобны по параллельности сторон. Противоположные рёбра равны, поэтому каждый срез имеет масштаб t. Гомотетия с центром {{4}} и коэффициентом 1 + t даёт большой треугольник. Срезы раздельны, так как 2t < 1 + t.',
        [
          outer.join(', '),
          b.reference.map((vertex) => names.plain([b.apex, vertex])).join(', '),
          outer[0] + names.plain([a, b.cycle[0]]),
          names.plain([a, b.apex, c]),
          names.plain([b.apex]),
        ],
      );
    }
    if (b.kind === 'section.cube-midpoint-chords')
      return tr(
        'Стороны — половины диагоналей равных квадратов. Малые диагонали соединяют середины непараллельных рёбер противоположных граней. Поворотом куба совмещаем грань и её ребро. Два возможных ребра другой грани меняются отражением в плоскости через середину первого ребра, перпендикулярной ему.',
      );
    if (
      b.kind === 'section.kind-goal' &&
      b.value === 'regular-polygon' &&
      inference.premises.filter((premise) => premise.claim.kind === 'equal-length').length >= 2 * (b.cycle.length - 1)
    )
      return b.cycle.length === 6
        ? tr(
            'Стороны {{0}} равны между собой, и его малые диагонали равны между собой. Треугольники из двух соседних сторон и малой диагонали равны по трём сторонам, поэтому все углы равны: (6 − 2)·180°/6 = 120°. Значит, {{0}} — правильный шестиугольник.',
            [names.plain(b.cycle)],
          )
        : tr(
            'Стороны {{0}} равны между собой, и его малые диагонали равны между собой. Треугольники из двух соседних сторон и малой диагонали равны по трём сторонам, поэтому все углы равны. Следовательно, многоугольник {{0}} правильный.',
            [names.plain(b.cycle)],
          );
    if (b.kind === 'solid.pyramid-stated-height-volume') {
      const height = inference.arithmetic.expressions
        .map((id) => expressions.get(id))
        .find((entry) => entry?.kind === 'quantity' && entry.source?.kind === 'pyramid-height-squared');
      if (height?.kind === 'quantity' && height.source) {
        const symbol = dimensionSymbols.get(stableKey(height.source))!;
        return tr('Высота {{0}} дана в условии. Объём равен трети произведения площади основания {{1}} на {{0}}.', [
          symbol.plain,
          names.plain(b.base),
        ]);
      }
    }
    if (b.kind === 'body.prism' && b.base.length === 3)
      return tr(
        'Из равенств векторов следует, что перенос на вектор {{0}} переводит {{1}} в {{2}}. Вектор перпендикулярен основанию, значит, призма прямая.',
        [line([b.base[0], b.top[0]]), names.plain(b.base), names.plain(b.top)],
      );
    const volume = volumeJustification(inference, inferences, names.plain);
    if (volume) return volume;
    if (b.kind === 'area.native-congruent-faces' && lateral) {
      if (inference.owner === lateral.transfer)
        return tr('Боковые грани — равные прямоугольники. Чтобы найти площадь боковой поверхности, умножим площадь грани {{0}} на {{1}}.', [
          names.plain(b.representative),
          lateral.count,
        ]);
      if (b.faces.length === 2 && b.faces.every((face) => lateral.bases.includes(factKey({ kind: 'convex-polygon', cycle: face }))))
        return tr('Основания призмы равны, поэтому их площади одинаковы.');
    }
    if (b.kind === 'solid.surface-sum' && inference.owner === lateral?.sum)
      return tr('Площадь полной поверхности призмы равна удвоенной площади основания плюс площадь боковой поверхности.');
    if (b.kind === 'solid.surface-sum' && inference.owner === triangularSurface?.sum)
      return tr('Все {{0}} внешних граней — равные равносторонние треугольники. Умножим площадь грани {{1}} на {{0}}.', [
        triangularSurface.count,
        names.plain(triangularSurface.representative),
      ]);
    if (b.kind === 'area.regular-hexagon')
      return tr(
        'Соединяем центр со всеми вершинами шестиугольника. Угол между соседними равными радиусами равен 360°/6 = 60°, поэтому получаем шесть равносторонних треугольников со стороной {{0}}.',
        [line([b.cycle[0], b.cycle[1]])],
      );
    if (b.kind === 'section.parallel-chord-intercept') {
      const [a, z, c, d] = b.cycle;
      const target = inference.conclusions
        .map((ref) => byEvidence.get(evidenceKey(ref))?.claim)
        .find((claim) => claim?.kind === 'division' && claim.point === b.point && claim.a === a && claim.b === z);
      if (rootInference?.binding.kind === 'section.kind-goal' && target?.kind === 'division' && radSign(radSub(target.t, RAD_ONE)) > 0)
        return tr(
          'По параллельности {{0}} и {{1}}, {{2}} и {{3}} получаем {{4}} = {{5}}. Указанное отношение больше 1, поэтому {{6}} лежит за {{7}} на луче {{0}}.',
          [
            line([a, z]),
            line([d, c]),
            line([b.through, b.point]),
            line([b.reference, c]),
            line([b.reference, b.point]),
            line([c, b.through]),
            names.plain([b.point]),
            names.plain([z]),
          ],
        );
      return tr(
        'Так как {{0}} ∥ {{1}} и {{2}} ∥ {{3}}, направленные отрезки {{4}} и {{5}} равны. Складываем направленные отрезки вдоль {{0}} и получаем указанную долю.',
        [
          line([a, z]),
          line([d, c]),
          line([b.through, b.point]),
          line([b.reference, c]),
          line([b.reference, b.point]),
          line([c, b.through]),
        ],
      );
    }
    if (outlinedRightTriangle?.proof.owner === inference.owner && b.kind === 'metric.pythagoras') {
      const { interceptProof, base } = outlinedRightTriangle;
      return tr('{{0}} ∥ {{1}}, а {{1}} ⟂ {{2}}, поэтому {{0}} ⟂ {{3}}. Применяем теорему Пифагора в треугольнике {{4}}.', [
        line([interceptProof.h, interceptProof.m]),
        line([interceptProof.a, interceptProof.b]),
        line(base),
        line([b.at, b.a === interceptProof.h ? b.b : b.a]),
        names.plain([b.a, b.at, b.b]),
      ]);
    }
    if (outlinedRightTriangle?.difference.owner === inference.owner && b.kind === 'metric.division-pair')
      return tr('Вычитаем расстояния от {{0}} до двух точек на ребре {{1}}.', [names.plain([b.a]), line(outlinedRightTriangle.base)]);
    if (rootInference?.binding.kind === 'section.area-goal') {
      const equalSide = equalTraceSideReading(inference, inferences);
      if (equalSide?.kind === 'translation')
        return tr('Вектор переноса из {{0}} в {{1}} равен вектору {{2}}, поэтому {{3}} = {{2}}.', [
          names.plain([equalSide.side[0]]),
          names.plain([equalSide.side[1]]),
          line(equalSide.opposite),
          line(equalSide.side),
        ]);
      if (equalSide?.kind === 'intercept')
        return tr('Отрезки {{0}} и {{1}} — противоположные стороны параллелограмма {{2}}, поэтому они равны.', [
          line(equalSide.side),
          line(equalSide.opposite),
          names.plain(equalSide.parallelogram),
        ]);
    }
    if (b.kind === 'section.parallel-intercept' && rootInference?.binding.kind === 'section.area-goal')
      return tr('В параллелограмме {{0}} отрезок {{1}}, параллельный {{2}}, делит стороны {{3}} и {{4}} в одной доле от {{5}} и {{6}}.', [
        names.plain([b.a, b.b, b.q, b.p]),
        line([b.h, b.m]),
        line([b.a, b.b]),
        line([b.a, b.p]),
        line([b.b, b.q]),
        names.plain([b.a]),
        names.plain([b.b]),
      ]);
    if (
      b.kind === 'position.parallel-plane-traces' &&
      (rootInference?.binding.kind === 'section.kind-goal' || rootInference?.binding.kind === 'section.area-goal')
    ) {
      return tr('{{0}} и {{1}} — следы секущей плоскости на параллельных гранях ({{2}}) и ({{3}}), поэтому {{0}} ∥ {{1}}.', [
        line(b.first),
        line(b.second),
        names.plainPlane(b.firstPlane),
        names.plainPlane(b.secondPlane),
      ]);
    }
    if (b.kind === 'section.parallel-membership') {
      const support = inference.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
      const transfer = support && inferences.get(support.evidence.app)?.binding;
      if (b.direction.includes(b.through))
        return tr(
          'Прямая {{0}} проходит через {{1}} и лежит в плоскости ({{2}}). Точка {{3}} лежит на той же прямой, поскольку обе прямые через {{1}} имеют одно направление.',
          [line(b.direction), names.plain([b.through]), names.plainPlane(b.plane), names.plain([b.point])],
        );
      const given = activeNaming.planeRef(b.plane);
      if (
        transfer?.kind === 'section.direction-transfer' &&
        given.form === 'parallel-line' &&
        stableKey(canonicalLine(transfer.reference)) === stableKey(canonicalLine([given.refs[2], given.refs[3]]))
      )
        return tr(
          'Секущая плоскость проходит через {{0}} и параллельна {{1}}. Так как {{2}} ∥ {{1}}, прямая {{3}} через {{0}}, параллельная {{2}}, лежит в секущей плоскости.',
          [names.plain([b.through]), line(transfer.reference), line(transfer.line), line([b.through, b.point])],
        );
      return tr('Через {{0}} в плоскости ({{1}}) проходит прямая, параллельная {{3}}. Это прямая {{2}}, поэтому {{2}} ⊂ ({{1}}).', [
        names.plain([b.through]),
        names.plainPlane(b.plane),
        line([b.through, b.point]),
        line(b.direction),
      ]);
    }
    if (b.kind === 'section.boundary') {
      const throughApex = inference.pyramidSectionChord;
      if (throughApex) {
        const { apex, chord } = throughApex;
        return tr(
          'Плоскость ({{0}}) пересекает основание по отрезку {{1}}. Каждая точка пирамиды лежит на отрезке от вершины {{2}} до основания. Если у такого отрезка есть ещё одна точка в секущей плоскости, он целиком лежит в ней и оканчивается на {{1}}. Отрезки от {{2}} до точек отрезка {{1}} заполняют треугольник {{3}}.',
          [names.plainPlane(b.plane), line(chord), names.plain([apex]), names.plain([apex, ...chord])],
        );
      }
      const order = sectionCycle(b.cycle);
      const cycle = names.plain(order);
      const octahedronSquare = [...inferences.values()].some(
        ({ binding, premises }) =>
          binding.kind === 'section.area-rectangle' &&
          premises.some(
            ({ claim, evidence }) =>
              claim.kind === 'square' &&
              factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: b.cycle }) &&
              inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
          ),
      );
      if (octahedronSquare)
        return tr(
          'Плоскость ({{0}}) содержит общий квадрат {{1}} двух пирамид правильного октаэдра. Каждая пирамида пересекает эту плоскость только по своему основанию. Поэтому сечение — весь квадрат {{1}}.',
          [names.plainPlane(b.plane), cycle],
        );
      const prism = inference.premises.some(({ evidence }) => {
        const membership = inferences.get(evidence.app);
        return (
          membership?.binding.kind === 'section.parallel-membership' &&
          membership.premises.some(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'definition.prism')
        );
      });
      const baseCuts = b.faces.flatMap((face, i): LineRef[] => {
        const a = b.cycle[i],
          c = b.cycle[(i + 1) % b.cycle.length];
        const at = face.indexOf(a),
          end = face.indexOf(c);
        return face.length > 4 && at >= 0 && end >= 0 && Math.min(Math.abs(at - end), face.length - Math.abs(at - end)) > 1 ? [[a, c]] : [];
      });
      const prismLaterals =
        b.cycle.length === 4 &&
        baseCuts.length === 2 &&
        [...inferences.values()].some(({ premises }) =>
          premises.some(
            ({ claim, evidence }) =>
              claim.kind === 'equal-directed-segments' &&
              inferences.get(evidence.app)?.binding.kind === 'definition.prism' &&
              [claim.first, claim.second].every((edge) =>
                baseCuts.every((cut) => cut.filter((vertex) => edge.includes(vertex)).length === 1),
              ),
          ),
        );
      if ((prism || prismLaterals) && b.cycle.length === 4 && baseCuts.length === 2)
        return tr(
          'Вершины {{0}} и {{1}} крайние, поэтому прямая {{2}} пересекает основание ровно по этой диагонали. Переносы {{2}} вдоль бокового ребра заполняют сечение. Его граница — четыре стороны {{3}}.',
          [names.plain([baseCuts[0][0]]), names.plain([baseCuts[0][1]]), line(baseCuts[0]), cycle],
        );
      const edgeCorners = b.placements.filter(({ point, edge }) => !edge.includes(point));
      const traceCorners = edgeCorners.flatMap(({ point }) => {
        const member = inference.premises.find(({ claim }) => claim.kind === 'in-plane' && claim.point === point);
        const membership = member && inferences.get(member.evidence.app);
        if (membership?.binding.kind !== 'incidence.point-on-contained-line') return [];
        const containment = membership.premises.find(({ claim }) => claim.kind === 'line-in-plane');
        const endpoints = containment && inferences.get(containment.evidence.app);
        if (endpoints?.binding.kind !== 'incidence.line-in-plane') return [];
        return [{ point, trace: endpoints.binding.line }];
      });
      if (traceCorners.length === 2 && traceCorners.length === edgeCorners.length) {
        const [first, second] = traceCorners;
        return tr(
          'Точки, задающие прямые {{0}} и {{1}}, лежат в секущей плоскости. Значит, точки {{2}} на {{0}} и {{3}} на {{1}} тоже в ней. Соседние вершины соединены отрезками в гранях многогранника, поэтому замкнутый контур {{4}} ограничивает всё сечение.',
          [line(first.trace), line(second.trace), names.plain([first.point]), names.plain([second.point]), cycle],
        );
      }
      if (inference.premises.some((p) => inferences.get(p.evidence.app)?.rule === 'section.parallel-edge-cuts'))
        return tr('Замкнутая ломаная {{0}} на гранях выпуклого многогранника ограничивает всё сечение.', [cycle]);
      if (b.cycle.length === 3) {
        const labels = [...b.faces.flatMap((face, i) => [line([b.cycle[i], b.cycle[(i + 1) % b.cycle.length]]), names.plain(face)]), cycle];
        return fitNote(
          tr(
            'Отрезки {{0}}, {{2}} и {{4}} — полные следы секущей плоскости на гранях {{1}}, {{3}} и {{5}} соответственно. Каждая грань опорная, поэтому её след — сторона сечения. Эти стороны замыкают контур {{6}} и исчерпывают границу выпуклого сечения.',
            labels,
          ),
          tr(
            '{{0}}, {{2}} и {{4}} — полные следы в опорных гранях {{1}}, {{3}} и {{5}} соответственно. Они замыкают контур {{6}} и исчерпывают границу выпуклого сечения.',
            labels,
          ),
          tr(
            'Три стороны — полные следы секущей плоскости на опорных гранях. Они замыкают контур и исчерпывают границу выпуклого сечения.',
          ),
        );
      }
      return b.cycle.length <= 6
        ? tr(
            'Отрезки {{0}} лежат в гранях и в секущей плоскости. Они образуют замкнутый контур {{1}}, поэтому многоугольник {{1}} — всё сечение выпуклого многогранника.',
            [order.map((point, at) => line([point, order[(at + 1) % order.length]])).join(', '), cycle],
          )
        : tr(
            'Все стороны контура {{0}} лежат на гранях и в секущей плоскости; замкнутость контура и выпуклость многогранника подтверждают, что найдено всё сечение.',
            [cycle],
          );
    }
    if (b.kind === 'angle.planes' && b.edge) {
      const dihedral = inference.premises.find(({ claim }) => claim.kind === 'angle');
      const linear = dihedral && inferences.get(dihedral.evidence.app)?.binding;
      if (dihedralTangentTogether && commonOrigin && dihedral?.claim.kind === 'angle' && dihedral.claim.value.cosSign > 0) {
        const [firstPlane, secondPlane] = commonOrigin.first === b.firstSide ? [b.first, b.second] : [b.second, b.first];
        return tr(
          'Плоскости пересекаются по {{0}}. Лучи {{1}} в ({{2}}) и {{3}} в ({{4}}) перпендикулярны {{0}}, поэтому их острый угол — угол между плоскостями.',
          [
            line(b.edge),
            line([commonOrigin.firstFoot, commonOrigin.first]),
            names.plainPlane(firstPlane),
            line([commonOrigin.firstFoot, commonOrigin.second]),
            names.plainPlane(secondPlane),
          ],
        );
      }
      if (
        linear?.kind === 'angle.linear-dihedral' &&
        linear.firstFoot === linear.secondFoot &&
        dihedral?.claim.kind === 'angle' &&
        dihedral.claim.value.cosSign > 0
      )
        return tr(
          'Прямые {{0}} и {{1}} лежат в двух плоскостях и перпендикулярны их общей прямой {{2}}. Их острый угол {{3}} — угол между плоскостями.',
          [
            line([linear.firstFoot, linear.first]),
            line([linear.secondFoot, linear.second]),
            line(b.edge),
            names.plain([linear.first, linear.firstFoot, linear.second]),
          ],
        );
    }
    if (b.kind === 'section.area-projection') {
      const pairs = b.cycle.flatMap((point, at) =>
        point === b.projected[at] ? [] : [`${names.plain([point])} → ${names.plain([b.projected[at]])}`],
      );
      const fixed = b.cycle.filter((point, at) => point === b.projected[at]).map((point) => names.plain([point]));
      const outline = tr('Ортогональная проекция вершин: {{0}}.', [pairs.join(', ')]);
      const unmoved = fixed.length ? tr('Точки {{0}} остаются на месте.', [fixed.join(', ')]) : '';
      return [
        pairs.length ? outline : '',
        unmoved,
        tr('Получаем контур {{0}}. Делим его площадь на косинус угла между плоскостями.', [names.plain(b.projected)]),
      ]
        .filter(Boolean)
        .join(' ');
    }
    if (b.kind === 'section.area-rectangle') {
      const rectangle = names.plain(printedContour(b.cycle));
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      const centralSquare = inference.premises.find(
        ({ claim, evidence }) => claim.kind === 'square' && inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
      )?.claim;
      if (centralSquare?.kind === 'square')
        return tr('Стороны квадрата {{0}} — рёбра октаэдра. Возводим длину ребра в квадрат.', [rectangle]);
      if (sides.length === 2 && radEq(sides[0].value, sides[1].value))
        return tr('У прямоугольника {{0}} соседние стороны равны. Это квадрат, и его площадь равна квадрату стороны.', [rectangle]);
      if (sides.length === 2)
        return tr('Площадь прямоугольника {{0}} равна произведению соседних сторон {{1}} и {{2}}.', [
          rectangle,
          line(sides[0].segment),
          line(sides[1].segment),
        ]);
    }
    if (b.kind === 'section.area-trapezoid-strip') {
      const note = tr(
        '{{0}} и {{1}} — трапеции с общим основанием {{2}} и равными внешними основаниями {{3}} и {{4}}. Отрезок {{5}} перпендикулярен всем трём основаниям. Общее основание делит его на высоты h₁ и h₂.',
        [names.plain(b.parts[0]), names.plain(b.parts[1]), line(b.bases[1]), line(b.bases[0]), line(b.bases[2]), line(b.transversal)],
      );
      const contour = rootInference?.premises.find(
        ({ claim }) =>
          claim.kind === 'section-boundary' &&
          factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: b.cycle }),
      );
      const boundary = contour && inferences.get(contour.evidence.app);
      const trace = boundary?.premises
        .map(({ evidence }) => inferences.get(evidence.app))
        .find((premise) => premise?.binding.kind === 'section.hexagonal-prism-midlevel');
      if (trace?.binding.kind !== 'section.hexagonal-prism-midlevel') return note;
      const closed = tr(
        'Соединяем соседние вершины на их общих гранях. Замкнутый контур ограничивает всё сечение выпуклого многогранника.',
      );
      const [first, middle, last] = b.bases;
      const { level } = hexagonalPrismMidlevelFrame(trace.binding);
      const lower: LineRef = [trace.binding.base[3], trace.binding.base[4]];
      const upper = sameLine(first, lower) ? last : sameLine(last, lower) ? first : null;
      if (
        upper?.includes(trace.binding.upper[0]) &&
        sameLine(middle, level) &&
        first.includes(b.transversal[0]) &&
        last.includes(b.transversal[1])
      )
        return [
          boundary && node.owners.includes(boundary.owner) ? closed : '',
          tr(
            'Внешние основания {{0}} и {{1}} равны. Перпендикуляр {{2}} соединяет уровни оснований призмы. След {{3}} на полувысоте пересекает его в середине, деля на высоты h₁ и h₂.',
            [line(first), line(last), line(b.transversal), line(middle)],
          ),
        ]
          .filter(Boolean)
          .join(' ');
      return closed + ' ' + note;
    }
    if (b.kind === 'section.area-parallel-bases')
      return tr('Противоположные стороны {{0}} и {{1}} параллельны. Умножаем полусумму их длин на высоту {{2}}.', [
        line(b.bases[0]),
        line(b.bases[1]),
        line([b.vertex, b.foot]),
      ]);
    if (b.kind === 'metric.affine-length') {
      const division = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      if (division?.kind === 'division' && radEq(division.t, HALF))
        return tr('Точка {{0}} — середина {{1}}, поэтому {{2}} — медиана треугольника {{3}}. Применяем формулу длины медианы.', [
          names.plain([b.point]),
          line([b.a, b.b]),
          line([b.vertex, b.point]),
          names.plain([b.vertex, b.a, b.b]),
        ]);
      if (division?.kind === 'division' && radSign(division.t) > 0 && radSign(radSub(RAD_ONE, division.t)) > 0) {
        const previous = [...inferences.values()].find(
          ({ binding, premises }) =>
            binding.kind === 'metric.affine-length' &&
            premises.some(
              ({ claim }) =>
                claim.kind === 'division' && radSign(claim.t) > 0 && radSign(radSub(RAD_ONE, claim.t)) > 0 && !radEq(claim.t, HALF),
            ),
        );
        if (previous && previous.owner !== inference.owner)
          return tr('Применяем ту же формулу к треугольнику {{0}}.', [names.plain([b.vertex, b.a, b.b])]);
        return tr(
          'Находим {{0}} по теореме Стюарта. При сложении формул косинусов для {{1}}² и {{2}}² с весами {{3}}/{{5}} и {{4}}/{{5}} слагаемые с косинусами смежных углов ∠{{6}} и ∠{{7}} сокращаются.',
          [
            line([b.vertex, b.point]),
            line([b.vertex, b.a]),
            line([b.vertex, b.b]),
            line([b.point, b.b]),
            line([b.a, b.point]),
            line([b.a, b.b]),
            names.plain([b.a, b.point, b.vertex]),
            names.plain([b.vertex, b.point, b.b]),
          ],
        );
      }
    }
    if (inference.owner === lateralReading?.later.edge.evidence.app) return tr('Боковые рёбра правильной пирамиды равны.');
    if (
      b.kind === 'metric.pythagoras' &&
      rootInference?.binding.kind === 'section.area-goal' &&
      (node.inferences.some(({ binding }) => binding.kind === 'metric.affine-length') ||
        inference.premises.some(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'parallel.perpendicular-transfer'))
    )
      return tr('По теореме Пифагора в треугольнике {{0}} с прямым углом при {{1}} находим {{2}}.', [
        names.plain([b.a, b.at, b.b]),
        names.plain([b.at]),
        line([b.a, b.b]),
      ]);
    if (b.kind === 'perpendicular.plane-direction') {
      if (coincidentNormal?.application === inference.owner)
        return [
          tr('Прямые {{0}} и {{1}} совпадают.', [line(b.normal), line(coincidentNormal.carrier)]),
          tr('{{0}} лежит в ({{1}}), поэтому {{2}} ⟂ {{0}}.', [line(b.line), names.plainPlane(b.plane), line(b.normal)]),
        ].join(' ');
      if (inference.boxNormalEdges)
        return tr('Ребро {{0}} перпендикулярно смежным рёбрам {{1}} и {{2}} грани ({{3}}), поэтому {{0}} ⟂ ({{3}}) и {{0}} ⟂ {{4}}.', [
          line(b.normal),
          ...inference.boxNormalEdges.map(line),
          names.plainPlane(b.plane),
          line(b.line),
        ]);
      return tr('{{0}} ⟂ ({{1}}), а {{2}} лежит в ({{1}}), поэтому {{0}} ⟂ {{2}}.', [
        line(b.normal),
        names.plainPlane(b.plane),
        line(b.line),
      ]);
    }
    if (b.kind === 'section.parallelogram') {
      const equal = inference.premises
        .map((premise) => premise.claim)
        .find((claim) => claim.kind === 'equal-directed-segments' || (claim.kind === 'directed-scale' && radEq(claim.scale, RAD_ONE)));
      const diagonals = positionBoxDiagonals(inference, rootInference, inferences);
      if (equal?.kind === 'equal-directed-segments' && diagonals)
        return tr(
          '{{0}} и {{1}} — равные и одинаково направленные рёбра прямоугольного параллелепипеда. Поэтому {{2}} — параллелограмм, а его противоположные стороны {{3}} и {{4}} параллельны.',
          [line(equal.first), line(equal.second), names.plain(b.cycle), ...diagonals.map(line)],
        );
      if (equal && (equal.kind === 'equal-directed-segments' || equal.kind === 'directed-scale'))
        return tr('{{0}} и {{1}} равны и параллельны, поэтому {{2}} — параллелограмм.', [
          line(equal.first),
          line(equal.second),
          names.plain(b.cycle),
        ]);
    }
    if (
      b.kind === 'section.shape' &&
      b.property === 'parallelogram' &&
      rootInference?.binding.kind === 'section.area-goal' &&
      inference.premises.filter(({ claim }) => claim.kind === 'parallel-directions').length === 2
    )
      return tr('Обе пары противоположных сторон многоугольника {{0}} параллельны, поэтому он является параллелограммом.', [
        names.plain(b.cycle),
      ]);
    if (b.kind === 'section.shape' && b.property === 'trapezoid') {
      const premises = inference.premises.map(({ claim }) => claim);
      const bases = premises.find((claim) => claim.kind === 'parallel-directions');
      if (bases?.kind === 'parallel-directions' && !premises.some((claim) => claim.kind === 'not-parallel-directions'))
        return tr(
          'Стороны {{0}} и {{1}} параллельны и имеют разные длины. Если бы боковые стороны тоже были параллельны, получился бы параллелограмм, а его противоположные стороны равны. Поэтому {{2}} — трапеция.',
          [line(bases.first), line(bases.second), names.plain(sectionCycle(b.cycle))],
        );
    }
    if (b.kind === 'section.shape' && b.property === 'rectangle') {
      const premises = inference.premises.map((premise) => premise.claim);
      const right = premises.find((claim) => claim.kind === 'orthogonal-directions');
      if (right?.kind === 'orthogonal-directions' && premises.some((claim) => claim.kind === 'shape' && claim.property === 'parallelogram'))
        return tr('В параллелограмме {{0}} стороны {{1}} и {{2}} перпендикулярны, поэтому {{0}} — прямоугольник.', [
          names.plain(sectionCycle(b.cycle)),
          line(right.first),
          line(right.second),
        ]);
    }
    if (b.kind === 'regular.hexagon-short-chords' || b.kind === 'regular.side-altitude') {
      if (prismChordComparison?.compared.includes(inference.owner) && chordReference?.kind === 'length-sq') {
        const reference = line(chordReference.segment);
        const onVertexLevel = prismChordComparison.feet.some(({ chord, onVertexLevel }) => chord.app === inference.owner && onVertexLevel);
        const mapped = onVertexLevel ? line(prismChordComparison.translated) : reference;
        const others = prismChordComparison.feet.flatMap(({ chord }) => {
          if (chord.app !== inference.owner) return [];
          const claim = byEvidence.get(evidenceKey(chord))?.claim;
          return claim?.kind === 'length-sq' ? [line(claim.segment)] : [];
        });
        const rotation = tr('Повороты на 120° совмещают {{0}} с {{1}}.', [mapped, others.join(', ')]);
        return inference.owner === prismChordComparison.translationOwner
          ? `${tr('Перенос между равными основаниями призмы переводит {{0}} в {{1}}.', [reference, mapped])} ${rotation}`
          : rotation;
      }
      const direct = shortChordRightTriangle(inference);
      if (direct && distanceTriangle?.projectedRight?.owner !== inference.owner)
        return tr(
          'Шесть центральных треугольников правильного шестиугольника равносторонние, поэтому диаметр {{1}} равен удвоенной стороне {{0}}. Находим {{2}} по теореме Пифагора в прямоугольном треугольнике {{3}}.',
          [line(direct.side), line(direct.diameter), line(direct.chords[0]), names.plain(direct.right)],
        );
      const frame = b.kind === 'regular.hexagon-short-chords' && regularShortChordFrame(b);
      if (frame) {
        const reference = frame.chords[0];
        const others = inference.conclusions.flatMap((ref) => {
          const claim = byEvidence.get(evidenceKey(ref))?.claim;
          return claim?.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) !== stableKey(canonicalLine(reference))
            ? [line(claim.segment)]
            : [];
        });
        const reason = tr(
          'Два радиуса с углом 60° образуют со стороной {{1}} равносторонний треугольник. Диаметр {{0}} вдвое длиннее стороны, а опирающийся на него угол {{2}} прямой. По теореме Пифагора малая диагональ {{3}} равна стороне, умноженной на √3.',
          [line(frame.diameter), line(frame.side), names.plain(frame.right), line(reference)],
        );
        return others.length
          ? `${reason} ${tr('Повороты на 120° совмещают {{0}} с {{1}}.', [line(reference), others.join(', ')])}`
          : reason;
      }
    }
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 6 && !b.side.includes(b.foot)) {
      const exterior = exteriorAltitudes.get(inference.owner);
      if (exterior)
        return tr(
          'В правильном шестиугольнике угол {{0}} равен 120°. Он тупой, поэтому основание перпендикуляра {{1}} лежит на продолжении {{2}} за {{3}}, а угол {{4}} равен 60°. В прямоугольном треугольнике {{5}} находим катет {{6}} через синус этого угла.',
          [
            names.plain([exterior.vertex, exterior.near, exterior.far]),
            names.plain([exterior.foot]),
            line([exterior.far, exterior.near]),
            names.plain([exterior.near]),
            names.plain([exterior.vertex, exterior.near, exterior.foot]),
            names.plain([exterior.vertex, exterior.foot, exterior.near]),
            line([exterior.vertex, exterior.foot]),
          ],
        );
      const at = b.cycle.indexOf(b.vertex);
      const neighbours = [b.cycle[(at + 5) % 6], b.cycle[(at + 1) % 6]];
      const near = b.side.find((point) => neighbours.includes(point));
      const far = b.side.find((point) => point !== near);
      if (near && far)
        return tr(
          'В правильном шестиугольнике угол {{0}} равен 120°. На продолжении {{2}} за {{3}} угол {{4}} равен 60°. По построению {{7}} = {{2}}/2 = {{6}}·cos 60°, поэтому {{1}} — основание перпендикуляра. Тогда {{5}} = {{6}}·sin 60°.',
          [
            names.plain([b.vertex, near, far]),
            names.plain([b.foot]),
            line([far, near]),
            names.plain([near]),
            names.plain([b.vertex, near, b.foot]),
            line([b.vertex, b.foot]),
            line([b.vertex, near]),
            line([near, b.foot]),
          ],
        );
    }
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 6 && b.side.includes(b.foot)) {
      const other = b.side.find((point) => point !== b.foot);
      if (other && (b.cycle.indexOf(b.vertex) - b.cycle.indexOf(other) + 6) % 6 === 3) {
        const measuresAltitude = inference.conclusions.some((ref) => byEvidence.get(evidenceKey(ref))?.claim.kind === 'length-sq');
        if (!measuresAltitude) {
          const at = b.cycle.indexOf(b.foot);
          const next = b.cycle[(at + 1) % 6];
          const middle = next === other ? b.cycle[(at + 5) % 6] : next;
          return tr(
            'Углы {{0}} и {{1}} правильного шестиугольника равны 120°. Треугольник {{1}} равнобедренный, поэтому ∠{{2}} = 30° и ∠{{3}} = 120° − 30° = 90°.',
            [
              names.plain([other, b.foot, middle]),
              names.plain([b.foot, middle, b.vertex]),
              names.plain([middle, b.foot, b.vertex]),
              names.plain([b.vertex, b.foot, other]),
            ],
          );
        }
        return tr(
          'В правильном шестиугольнике {{0}} диаметр {{1}} вдвое длиннее стороны {{4}}. Вписанный угол {{2}}, опирающийся на диаметр, прямой. Малая диагональ {{3}} равна √3·{{4}} по теореме Пифагора.',
          [names.plain(b.cycle), line([b.vertex, other]), names.plain([b.vertex, b.foot, other]), line([b.vertex, b.foot]), line(b.side)],
        );
      }
    }
    return undefined;
  };
  const conciseGoal = (claim: Claim, names: ReturnType<typeof pointNames>): string | undefined => {
    const line = (value: LineRef) => names.plain(value),
      plane = (id: string) => `(${names.plainPlane(id)})`;
    switch (claim.kind) {
      case 'length-sq':
        return line(claim.segment);
      case 'in-plane':
        return `${names.plain([claim.point])} ∈ ${plane(claim.plane)}`;
      case 'not-in-plane':
        return `${names.plain([claim.point])} ∉ ${plane(claim.plane)}`;
      case 'on-line':
        return `${names.plain([claim.point])} ∈ ${line(claim.line)}`;
      case 'line-in-plane':
        return `${line(claim.line)} ⊂ ${plane(claim.plane)}`;
      case 'line-perp-plane':
        return `${line(claim.line)} ⟂ ${plane(claim.plane)}`;
      case 'direction-in-plane':
        return `→${line(claim.line)} ∥ ${plane(claim.plane)}`;
      case 'parallel-directions':
        return claim.first.some((point) => claim.second.includes(point))
          ? schoolGoalTitle(claim, { points: names.plain, plane: names.plainPlane })
          : `→${line(claim.first)} ∥ →${line(claim.second)}`;
      case 'orthogonal-directions':
        return `${line(claim.first)} ⟂ ${line(claim.second)}`;
      case 'line-plane-parallel':
        return `${line(claim.line)} ∥ ${plane(claim.plane)}`;
      case 'shape':
      case 'section-kind':
        return schoolGoalTitle({ ...claim, cycle: sectionCycle(claim.cycle) }, { points: names.plain, plane: names.plainPlane });
      case 'polygon-area-sq':
        return schoolGoalTitle({ ...claim, cycle: printedAreaContour(claim) }, { points: names.plain, plane: names.plainPlane });
      case 'polygon-partition':
        return schoolGoalTitle({ ...claim, cycle: printedContour(claim.cycle) }, { points: names.plain, plane: names.plainPlane });
      default:
        return schoolGoalTitle(claim, { points: names.plain, plane: names.plainPlane });
    }
  };
  let activeNaming = naming;
  const angleSymbol = (key: string): string | undefined => {
    const target = angleTargets.get(key);
    return target ? pointNames(activeNaming).angle(target) : angles.get(key);
  };
  const reserved = new Set(reservedSymbols.flatMap((name) => [plainName(name), displayName(name), escapeName(name)]));
  const lateral = node.inferences.some(
    ({ binding }) => binding.kind === 'area.native-congruent-faces' || binding.kind === 'solid.surface-sum',
  )
    ? lateralFaceAreas(inferences)
    : undefined;
  const lateralSymbol = () => `S_{\\text{${tr('бок.')}}}`;
  // The vector statement defines the midline; keep k whenever another scalar formula still reads it.
  const unusedMidlineAlias = (assertion: SemanticAssertion): boolean => {
    if (rootEvidence && evidenceKey(assertion.evidence) === evidenceKey(rootEvidence)) return false;
    const producer = inferences.get(assertion.evidence.app);
    if (!producer || !isMidlineInference(producer)) return false;
    let consumed = false;
    for (const inference of inferences.values())
      if (inference.premises.some((premise) => evidenceKey(premise.evidence) === evidenceKey(assertion.evidence))) {
        consumed = true;
        if (sameHalfComposition(inference) || inference.binding.kind === 'section.parallelogram') continue;
        if (inference.binding.kind !== 'section.scale-length' || !inference.arithmetic.expressions.some(knownMagnitude)) return false;
      }
    return consumed;
  };
  let radiusSerial = 0;
  const allocateRadius = () => {
    let symbol: string;
    do symbol = radiusSerial++ === 0 ? '\\rho' : `\\rho_{${radiusSerial - 1}}`;
    while (
      reserved.has(symbol) ||
      reserved.has(symbol === '\\rho' ? 'ρ' : `ρ${radiusSerial - 1}`) ||
      reserved.has(symbol === '\\rho' ? 'rho' : `rho${radiusSerial - 1}`)
    );
    return { tex: symbol, plain: displayName(radiusSerial === 1 ? 'ρ' : `ρ${radiusSerial - 1}`) };
  };
  const quantity = (assertion: SemanticAssertion, reading = assertion.reading): DisplayQuantity => {
    const c = assertion.claim,
      names = pointNames(activeNaming),
      { line, plane, polygon } = names;
    if (c.kind === 'solid-surface-area' && reading === 'surface-sum')
      return { symbol: isRoot(assertion.evidence) ? 'S' : `S_{${polygon(c.vertices)}}`, value: rootSumValue(c.terms).tex };
    const raw = scalarValue(c);
    if (!raw) throw new UnsupportedDisplay('The assertion has no supported scalar quantity');
    let symbol: string;
    switch (c.kind) {
      case 'length-sq':
        symbol = line(c.segment);
        break;
      case 'triangle-area-sq':
        symbol = `S_{${polygon(printedContour(c.triangle))}}`;
        break;
      case 'polygon-area-sq':
        symbol = `S_{${polygon(printedAreaContour(c))}}`;
        break;
      case 'section-area-sq':
        symbol = `S_{${polygon(printedContour(c.cycle))}}`;
        break;
      case 'tetra-volume-sq':
        symbol = `V_{${polygon(c.tetra)}}`;
        break;
      case 'solid-volume-sq':
      case 'polyhedron-volume-sq':
        symbol = isRoot(assertion.evidence) ? 'V' : `V_{${polygon(c.vertices)}}`;
        break;
      case 'distance-sq':
        symbol = `d(${names.tex(c.point)},${plane(c.plane, true)})`;
        break;
      case 'distance-to-line-sq':
        symbol = `d(${names.tex(c.point)},${line(c.line)})`;
        break;
      case 'distance-between-lines-sq':
        symbol = `d(${line(c.first)},${line(c.second)})`;
        break;
      case 'length-ratio-sq':
        symbol = `\\dfrac{${line(c.numerator)}}{${line(c.denominator)}}`;
        break;
      case 'volume-ratio':
        symbol = `\\dfrac{V_{${polygon(c.numerator)}}}{V_{${polygon(c.denominator)}}}`;
        break;
      case 'division':
        symbol = exteriorSectionShare(c.t)
          ? `k_{${line([c.a, c.point])},${line([c.a, c.b])}}`
          : `\\dfrac{\\overline{${line([c.a, c.point])}}}{\\overline{${line([c.a, c.b])}}}`;
        break;
      case 'directed-scale':
        symbol = `k_{${line(c.first)},${line(c.second)}}`;
        break;
      case 'parallel-triangles':
        symbol = `k_{${polygon(c.first)},${polygon(c.second)}}`;
        break;
      case 'angle': {
        const theta = angleSymbol(evidenceKey(assertion.evidence));
        if (!theta) throw new UnsupportedDisplay('The angle has no checked display identity');
        if (reading === 'cos-squared' || reading === 'angle') return { symbol: `\\cos^2${theta}`, value: radToTex(c.value.cosSquared) };
        if (reading === 'cosine') {
          const value = rootValue(c.value.cosSquared);
          return { symbol: `\\cos${theta}`, value: c.value.cosSign < 0 ? `-${value.tex}` : value.tex };
        }
        if (reading === 'sine') return { symbol: `\\sin${theta}`, value: rootValue(radSub(RAD_ONE, c.value.cosSquared)).tex };
        if (reading === 'degrees') {
          const cosine = radSqrt(c.value.cosSquared),
            signed = cosine && (c.value.cosSign < 0 ? radNeg(cosine) : cosine);
          const expected = new Map([
            ['0:1', 90],
            ['0:0', 90],
            ['1:1', 0],
            ['1:-1', 180],
            ['\\dfrac{1}{4}:1', 60],
            ['\\dfrac{1}{4}:-1', 120],
            ['\\dfrac{1}{2}:1', 45],
            ['\\dfrac{1}{2}:-1', 135],
            ['\\dfrac{3}{4}:1', 30],
            ['\\dfrac{3}{4}:-1', 150],
          ]).get(`${radToTex(c.value.cosSquared)}:${c.value.cosSign}`);
          if (expected === undefined || !signed) throw new UnsupportedDisplay('The angle has no exact degree reading');
          return { symbol: theta, value: `${expected}^\\circ` };
        }
        throw new UnsupportedDisplay('The angle reading is not supported');
      }
      default:
        throw new UnsupportedDisplay('The scalar quantity has no supported mathematical notation');
    }
    if (reading === 'positive-root') return { symbol, value: rootValue(raw).tex };
    if (reading === 'squared') return { symbol: `\\left(${symbol}\\right)^2`, value: radToTex(raw) };
    if (reading === 'scalar') return { symbol, value: radToTex(raw) };
    throw new UnsupportedDisplay('The quantity reading is not supported');
  };
  const predicate = (assertion: SemanticAssertion): void => {
    const c = assertion.claim,
      names = pointNames(activeNaming),
      { tex, line, polygon, vector } = names;
    const plane = (id: string) => names.plane(id, true);
    switch (c.kind) {
      case 'in-plane':
        incidence(stableKey(['in-plane', c.plane]), tex(c.point), '\\in', plane(c.plane));
        return;
      case 'not-in-plane':
        incidence(stableKey(['not-in-plane', c.plane]), tex(c.point), '\\notin', plane(c.plane));
        return;
      case 'on-line':
        incidence(stableKey(['on-line', [...c.line].sort()]), tex(c.point), '\\in', line(c.line));
        return;
      case 'line-in-plane':
        incidence(stableKey(['line-in-plane', c.plane]), line(c.line), '\\subset', plane(c.plane));
        return;
      case 'direction-in-plane':
        if (
          inferences
            .get(assertion.evidence.app)
            ?.premises.some(
              (premise) =>
                premise.claim.kind === 'line-in-plane' &&
                premise.claim.plane === c.plane &&
                stableKey([...premise.claim.line].sort()) === stableKey([...c.line].sort()),
            )
        ) {
          incidence(stableKey(['line-in-plane', c.plane]), line(c.line), '\\subset', plane(c.plane));
          return;
        }
        add(`${vector(c.line)}\\parallel ${plane(c.plane)}`);
        return;
      case 'parallel-directions':
        if (
          dividedHeight &&
          stableKey([canonicalLine(c.first), canonicalLine(c.second)].sort()) ===
            stableKey(
              [
                canonicalLine([dividedHeight.point, dividedHeight.image]),
                canonicalLine([dividedHeight.first, dividedHeight.second]),
              ].sort(),
            )
        ) {
          if (!dividedHeightConverseFirst && !node.owners.includes(dividedHeight.producer))
            add(`${line([dividedHeight.point, dividedHeight.image])}\\parallel ${line([dividedHeight.first, dividedHeight.second])}`);
          return;
        }
        const direction = inferences.get(assertion.evidence.app);
        const binding = direction?.binding;
        let carrier = commonCarrier(direction);
        if (binding?.kind === 'section.collinear-directions') carrier ??= binding.carrier;
        if (binding?.kind === 'parallel.on-line' || c.first.some((point) => c.second.includes(point))) carrier ??= c.second;
        if (carrier) {
          for (const point of new Set([...c.first, ...c.second]))
            incidence(stableKey(['on-line', [...carrier].sort()]), tex(point), '\\in', line(carrier));
          return;
        }
        add(`${vector(c.first)}\\parallel ${vector(c.second)}`);
        return;
      case 'orthogonal-directions': {
        const perpendicular = `${line(c.first)}\\perp ${line(c.second)}`;
        const inference = inferences.get(assertion.evidence.app);
        if (inference?.binding.kind === 'metric.pythagoras-converse') {
          const [first, second, opposite] = inference.premises.map(({ claim }) => claim);
          if (first?.kind === 'length-sq' && second?.kind === 'length-sq' && opposite?.kind === 'length-sq') {
            const sum = `${line(first.segment)}^2+${line(second.segment)}^2`;
            const right = `${line(opposite.segment)}^2`;
            const conclusion = `\\quad\\Rightarrow\\quad ${perpendicular}`;
            const full = `${sum}=${radToTex(first.value)}+${radToTex(second.value)}=${radToTex(opposite.value)}=${right}${conclusion}`;
            add(visibleLength(full) <= ROW_WIDTH ? full : `${sum}=${right}${conclusion}`);
            return;
          }
        }
        add(perpendicular);
        return;
      }
      case 'not-parallel-directions':
        add(`${vector(c.first)}\\nparallel ${vector(c.second)}`);
        return;
      case 'not-orthogonal-directions':
        add(`${line(c.first)}\\not\\perp ${line(c.second)}`);
        return;
      case 'line-perp-plane': {
        if (coincidentNormal?.transfer === assertion.evidence.app) return;
        add(`${line(coincidentNormal?.criterion === assertion.evidence.app ? coincidentNormal.carrier : c.line)}\\perp ${plane(c.plane)}`);
        return;
      }
      case 'line-plane-parallel':
        add(`${line(c.line)}\\parallel ${plane(c.plane)}`);
        return;
      case 'planes-perpendicular':
        add(`${plane(c.first)}\\perp ${plane(c.second)}`);
        return;
      case 'parallel-plane-directions':
        // A direction proof allows coincident planes. A strict relation belongs to its separate witness.
        if (
          !node.inferences.some(
            (consumer) =>
              consumer.binding.kind === 'position.parallel-planes' &&
              consumer.premises.some((p) => evidenceKey(p.evidence) === evidenceKey(assertion.evidence)),
          )
        )
          add(`${plane(c.first)}\\parallel ${plane(c.second)}\\quad\\text{${tr('или')}}\\quad ${plane(c.first)}=${plane(c.second)}`);
        return;
      case 'planes-parallel':
        add(`${plane(c.first)}\\parallel ${plane(c.second)}`);
        return;
      case 'equal-directed-segments':
        add(`${vector(c.first)}=${vector(c.second)}`);
        return;
      case 'directed-scale':
        add(`${vector(c.first)}=${radToTex(c.scale)}\\cdot ${vector(c.second)}`);
        return;
      case 'equal-length': {
        const first = line(canonicalLine(c.first)),
          second = line(canonicalLine(c.second));
        if (first === second) {
          add(`${first}=${second}`);
          return;
        }
        const group = equalLengths.find((group) => group.symbols.includes(first) || group.symbols.includes(second));
        const symbols = [...new Set([...(group?.symbols ?? []), first, second])];
        const row = symbols.join('=');
        if (group && visibleLength(row) <= ROW_WIDTH) {
          group.symbols.splice(0, group.symbols.length, ...symbols);
          lines[group.index] = row;
        } else {
          const row = `${first}=${second}`,
            index = lines.indexOf(row);
          equalLengths.push({ index: index < 0 ? lines.length : index, symbols: [first, second] });
          add(row);
        }
        return;
      }
      case 'unequal-length':
        add(`${line(c.first)}\\ne ${line(c.second)}`);
        return;
      case 'length-less':
        add(`${line(c.first)}<${line(c.second)}`);
        return;
      case 'noncollinear':
        add(`${tex(c.triangle[2])}\\notin ${line([c.triangle[0], c.triangle[1]])}`);
        return;
      // The foot of a perpendicular lies on the line or the plane and the segment to it is perpendicular to it; the perpendicular
      // alone was already stated by the step that proved it.
      case 'foot-line': {
        const membership = `${tex(c.foot)}\\in ${line(c.line)}`;
        const perpendicular = `${line([c.point, c.foot])}\\perp ${line(c.line)}`;
        const pair = `${membership},\\quad ${perpendicular}`;
        footLineRows.set(pair, [membership, perpendicular]);
        add(pair);
        return;
      }
      case 'foot-plane':
        {
          if (projectionShownBefore && assertion.evidence.app === directProjection?.foot) {
            const { at, far, foot, plane: base, line: original } = directProjection.binding;
            add(`\\varphi=\\angle(${line(original)},${plane(base)})=\\angle ${polygon([far, at, foot])}`);
            return;
          }
          const perpendicular = `${line([c.point, c.foot])}\\perp ${plane(c.plane)}`;
          const membership = `${tex(c.foot)}\\in ${plane(c.plane)}`;
          if (rootInference?.binding.kind === 'angle.line-plane-projection' && lines.includes(perpendicular)) add(membership);
          else add(`${membership},\\quad ${perpendicular}`);
        }
        return;
      case 'equal-plane-distances':
        add(`d(${tex(c.first)},${plane(c.plane)})=d(${tex(c.second)},${plane(c.plane)})`);
        return;
      case 'line-position':
        if (c.value === 'parallel') add(`${line(c.first)}\\parallel ${line(c.second)}`);
        else if (c.value === 'coincident') add(`${line(c.first)}=${line(c.second)}`);
        else if (c.value === 'intersecting') add(`${line(c.first)}\\cap ${line(c.second)}=${tex(c.point)}`);
        else add(`${line(c.first)}\\cap ${line(c.second)}=\\varnothing,\\quad ${line(c.first)}\\nparallel ${line(c.second)}`);
        return;
      case 'segments-concurrent':
        add(`${c.segments.map(line).join('\\cap ')}=${tex(c.point)}`);
        return;
      case 'shape':
        add(`${polygon(sectionCycle(c.cycle))}\\text{ — ${sectionKindLabel(c.property, c.cycle.length)}}`);
        return;
      case 'square':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel('square', c.cycle.length)}}`);
        return;
      case 'regular-polygon':
        add(`${polygon(c.cycle)}\\text{ — ${regularPolygonLabel(c.cycle.length)}}`);
        return;
      case 'polygon-centre':
      case 'parallelogram-centre':
        if (
          inferences.get(assertion.evidence.app)?.binding.kind === 'octahedron.central-axes' &&
          octahedron &&
          c.cycle.some((point) => octahedron.poles.includes(point))
        )
          return;
        add(`${tex(c.point)}\\text{ — ${tr('центр')} }${polygon(c.cycle)}`);
        return;
      case 'centre':
        add(`${line([c.square[0], c.square[2]])}\\cap ${line([c.square[1], c.square[3]])}=${tex(c.point)}`);
        return;
      case 'section-boundary': {
        const cycle = sectionCycle(c.cycle);
        const section = cycle.length === 3 ? `\\triangle ${polygon(cycle)}` : polygon(cycle);
        add(`\\text{${tr('многогранник')}}\\cap ${plane(c.plane)}=${section}`);
        return;
      }
      case 'section-kind':
        add(`${polygon(sectionCycle(c.cycle))}\\text{ — ${sectionKindLabel(c.value, c.cycle.length)}}`);
        return;
      case 'polyhedron-kind': {
        const tetrahedron =
          rootInference?.binding.kind === 'body.regular-tetrahedron' && rootInference.binding.squareFaces && isRoot(assertion.evidence)
            ? rootInference.binding
            : undefined;
        if (tetrahedron) add(tetrahedronEdges(tetrahedron.vertices).map(line).join('='));
        const body = tetrahedron ? polygon(c.vertices) : `\\{${c.vertices.map(tex).join(',')}\\}`;
        add(
          `${body}\\text{ — ${polyhedronKindLabel({
            code: c.value,
            vertices: c.vertices.length,
            faces: 0,
            n: 0,
            base: [],
            top: [],
            apex: null,
          })}}`,
        );
        return;
      }
      case 'polygon-partition':
        add(`${polygon(printedContour(c.cycle))}=${c.parts.map((part) => polygon(part)).join('\\cup ')}`);
        break;
    }
    const text = schoolGoalTitle(c, { points: names.plain, plane: names.plainPlane });
    if (!text) throw new UnsupportedDisplay('The predicate has no supported mathematical wording');
    notes.push(text);
  };
  interface ExpressionView {
    readonly tex: string;
    readonly precedence: number;
    readonly summands: number;
    /** The signed terms of a sum or difference, so that a long one wraps between its terms instead of being abbreviated. */
    readonly terms?: readonly { readonly tex: string; readonly summands: number }[];
    /** The constant 0 or 1 that the expression is made of: it writes nothing in a product, a quotient or a sum. */
    readonly neutral?: '0' | '1';
    /** A number with a coefficient such as 2\sqrt{3}: a product, so a power of it needs brackets. */
    readonly coefficient?: true;
    /** The letter whose square this is (a² for the squared length AB): its square is a⁴, not (a²)². */
    readonly letterSquare?: string;
    /** Written with the colon: a product that follows it needs it bracketed, or a:b·c reads as a:(b·c). */
    readonly colon?: true;
  }
  const termsOf = (view: ExpressionView) => view.terms ?? [{ tex: view.tex, summands: view.summands }];
  const atom = (tex: string): ExpressionView => ({ tex, precedence: 4, summands: 1 });
  /** A printed value substituted for a quantity keeps the shape it was written in: 12+8\sqrt{2} is a sum, whatever it is the value of. */
  const valueView = (tex: string): ExpressionView => {
    let depth = 0,
      signs = 0,
      coefficient = false;
    for (const [at, char] of [...tex].entries()) {
      if ('{('.includes(char)) depth++;
      else if ('})'.includes(char)) depth--;
      else if (depth === 0 && at > 0 && '+-'.includes(char)) signs++;
      else if (depth === 0 && at > 0 && char === '\\' && /[0-9}]/.test(tex[at - 1]) && !tex.startsWith('\\left', at)) coefficient = true;
    }
    if (signs > 0) return { tex, precedence: 1, summands: signs + 1 };
    return coefficient ? { ...atom(tex), coefficient: true } : atom(tex);
  };
  /** The value as an operand of an operation of this precedence: bracketed when it binds more loosely. */
  const group = (value: ExpressionView, precedence: number, equal = false) =>
    value.precedence < precedence ||
    (equal && value.precedence === precedence) ||
    value.tex.startsWith('-') ||
    (precedence === 3 && (value.coefficient || value.tex.includes('^') || value.tex.startsWith('\\dfrac')))
      ? `\\left(${value.tex}\\right)`
      : value.tex;
  /** The divisor of a quotient: a number with a coefficient (2\sqrt{3}) is bracketed, or a:2\sqrt{3} reads as (a:2)\sqrt{3}. */
  const divisor = (value: ExpressionView) => (value.coefficient ? `\\left(${value.tex}\\right)` : group(value, 2, true));
  const aliasNames = new Map<number, string>();
  // An abbreviation is a letter of the lesson, not a serial number: u, v, w, z, then u₁, v₁, … (t and q stay the parameter of a point on a line).
  const ALIAS_LETTERS = ['u', 'v', 'w', 'z'];
  let aliasSerial = 0;
  const aliasName = (id: number): string => {
    const known = aliasNames.get(id);
    if (known) return known;
    let name: string;
    do {
      const letter = ALIAS_LETTERS[aliasSerial % ALIAS_LETTERS.length],
        round = Math.floor(aliasSerial++ / ALIAS_LETTERS.length);
      name = round === 0 ? letter : `${letter}${round}`;
    } while (reserved.has(name) || reserved.has(displayName(name)) || reserved.has(escapeName(name)));
    aliasNames.set(id, escapeName(name));
    return aliasNames.get(id)!;
  };
  const radiusNames = new Map<number, string>();
  for (const inference of inferences.values())
    for (const intermediate of inference.arithmetic.namedIntermediates ?? []) {
      if (aliasNames.has(intermediate.expression)) continue;
      if (intermediate.role === 'diagonal-squared' || intermediate.role === 'projection-squared') continue;
      if (intermediate.role === 'edge-share') {
        let at = 0;
        while (reserved.has(at ? `t${at}` : 't')) at++;
        reserved.add(at ? `t${at}` : 't');
        aliasNames.set(intermediate.expression, at ? `t_{${at}}` : 't');
        continue;
      }
      const radius = allocateRadius();
      aliasNames.set(intermediate.expression, `${radius.tex}^{2}`);
      radiusNames.set(intermediate.expression, radius.plain);
    }
  const dimensionSymbols = new Map<string, { tex: string; plain: string }>();
  for (const entry of checked.expressions)
    if (entry.kind === 'quantity' && entry.source) {
      const key = stableKey(entry.source);
      if (dimensionSymbols.has(key)) continue;
      const height = entry.source.kind === 'pyramid-height-squared',
        letter = height ? 'h' : 'ℓ',
        texLetter = height ? 'h' : '\\ell';
      let serial = 0,
        plain: string,
        tex: string;
      do {
        plain = serial ? `${letter}${serial}` : letter;
        tex = serial ? `${texLetter}_{${serial}}` : texLetter;
        serial++;
      } while (reserved.has(plain) || reserved.has(displayName(plain)) || reserved.has(tex));
      dimensionSymbols.set(key, { tex, plain: displayName(plain) });
    }
  /**
   * The letters of the lengths and ratios a long formula is written in: the sides a, b, c of the Heron and median formulas, the
   * ratios m, n of the Menelaus one. They are defined in a row before the formula and apply to it alone.
   */
  const usedLetters = new Set<string>();
  let activeLetters: ReadonlyMap<string, { readonly letter: string; readonly square: boolean }> | undefined;
  const leafView = (formatted: DisplayQuantity, mode: 'symbol' | 'substitution'): ExpressionView => {
    if (mode !== 'symbol') return valueView(formatted.value);
    const named = activeLetters?.get(formatted.symbol);
    if (!named) return atom(formatted.symbol);
    return named.square ? { ...atom(`${named.letter}^{2}`), letterSquare: named.letter } : atom(named.letter);
  };
  const retainedAliases = new Set<number>();
  const statedCosines = new Set<string>();
  const sourceDimension = (source: SchoolArithmeticSource, square: Rad | undefined, mode: 'symbol' | 'substitution', asLength: boolean) => {
    if (!square) throw new UnsupportedDisplay('The original dimension has no exact squared value');
    const symbol = dimensionSymbols.get(stableKey(source))!;
    const names = pointNames(activeNaming);
    for (const point of [source.apex, ...source.cycle]) names.tex(point);
    const height = source.kind === 'pyramid-height-squared';
    if (!height || !asLength)
      notes.push(
        height ? tr('Высоту пирамиды обозначим {{0}}.', [symbol.plain]) : tr('{{0}} — апофема исходной пирамиды.', [symbol.plain]),
      );
    add(height || asLength ? `${symbol.tex}=${rootValue(square).tex}` : `${symbol.tex}^{2}=${radToTex(square)}`);
    if (asLength) return mode === 'symbol' ? atom(symbol.tex) : valueView(rootValue(square).tex);
    return mode === 'symbol' ? atom(`${symbol.tex}^{2}`) : valueView(radToTex(square));
  };
  const expressionView = (id: number, mode: 'symbol' | 'substitution', expanding?: number, active = new Set<number>()): ExpressionView => {
    const node = expressions.get(id);
    if (!node || active.has(id)) throw new UnsupportedDisplay('The scalar expression is unavailable or cyclic');
    if (retainedAliases.has(id) && expanding !== id) {
      if (mode === 'symbol') return atom(aliasName(id));
      if (!node.value) throw new UnsupportedDisplay('The scalar abbreviation has no supported exact value');
      return valueView(radToTex(node.value));
    }
    if (node.kind === 'quantity') {
      if (node.source) return sourceDimension(node.source, node.value, mode, false);
      if (node.evidence) {
        const assertion = byEvidence.get(evidenceKey(node.evidence));
        if (!assertion || stableKey(assertion.evidence) !== stableKey(node.evidence))
          throw new UnsupportedDisplay('The scalar operand has no displayed concrete producer');
        const reading =
          node.reading === 'positive-root'
            ? 'positive-root'
            : assertion.claim.kind === 'angle'
              ? 'cos-squared'
              : assertion.claim.kind.endsWith('-sq')
                ? 'squared'
                : 'scalar';
        return leafView(quantity(assertion, reading), mode);
      }
      const candidates = quantities.get(node.quantity);
      if (candidates?.size === 1) {
        const claim = candidates.values().next().value!;
        return leafView(quantity(claim.assertion, claim.reading), mode);
      }
      if (candidates && candidates.size > 1) throw new UnsupportedDisplay('The scalar operand requires its concrete producer');
      if (node.quantity.startsWith('constant:') && node.value) {
        const tex = radToTex(node.value);
        return tex === '0' || tex === '1' ? { ...atom(tex), neutral: tex } : valueView(tex);
      }
      // A tabulated sine of an inscribed angle (the sine rule of a regular polygon's transversal) is written sin 60° (sin(−30°) when directed), its value √3/2.
      const sine = /^\["sine",(-?)(\d+)\]$/.exec(node.quantity);
      if (sine && node.value)
        return mode === 'symbol'
          ? atom(sine[1] ? `\\sin\\left(-${sine[2]}^\\circ\\right)` : `\\sin ${sine[2]}^\\circ`)
          : valueView(radToTex(node.value));
      throw new UnsupportedDisplay('The scalar operand has no displayed semantic quantity');
    }
    // The positive root of a measured square is that measure itself, written as AB or S, not as the root of its square.
    if (node.operation === 'root' && !retainedAliases.has(node.operands[0])) {
      const operand = expressions.get(node.operands[0]);
      if (operand?.kind === 'quantity' && operand.source) return sourceDimension(operand.source, operand.value, mode, true);
      const assertion = operand?.kind === 'quantity' && operand.evidence ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      if (
        assertion &&
        stableKey(assertion.evidence) === stableKey(operand!.kind === 'quantity' ? operand!.evidence : null) &&
        assertion.claim.kind.endsWith('-sq')
      ) {
        return leafView(quantity(assertion, 'positive-root'), mode);
      }
    }
    // The positive root of the squared cosine of an acute angle is its cosine, written cos θ.
    const cosineOfRoot = (rootId: number, positive: boolean): { symbol: string; value: string } | undefined => {
      const root = expressions.get(rootId);
      if (root?.kind !== 'operation' || root.operation !== 'root' || retainedAliases.has(root.operands[0])) return undefined;
      const operand = expressions.get(root.operands[0]);
      const stated =
        operand?.kind === 'quantity' && operand.evidence && !operand.source ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      return stated?.claim.kind === 'angle' &&
        (positive ? stated.claim.value.cosSign > 0 : stated.claim.value.cosSign < 0) &&
        angles.has(evidenceKey(stated.evidence))
        ? quantity(stated, 'cosine')
        : undefined;
    };
    if (node.operation === 'root') {
      const cosine = cosineOfRoot(id, true);
      if (cosine) return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
    }
    // The root of the squared cosine of an obtuse angle, taken with the sign −1, is the signed cosine itself: cos θ = −√2/2.
    if (node.operation === 'multiply') {
      const isMinusOne = (operandId: number): boolean => {
        const constant = expressions.get(operandId);
        return (
          constant?.kind === 'quantity' &&
          constant.quantity.startsWith('constant:') &&
          !!constant.value &&
          radToTex(constant.value) === '-1'
        );
      };
      const [first, second] = node.operands;
      const rootId = isMinusOne(second) ? first : isMinusOne(first) ? second : undefined;
      const cosine = rootId === undefined ? undefined : cosineOfRoot(rootId, false);
      if (cosine) {
        // The signed value is stated once, before the first formula that reads it.
        if (!statedCosines.has(cosine.symbol)) {
          statedCosines.add(cosine.symbol);
          add(`${cosine.symbol}=${cosine.value}`);
        }
        return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
      }
    }
    active.add(id);
    const operands = node.operands.map((operand) => expressionView(operand, mode, expanding, active));
    active.delete(id);
    const [a, b] = operands;
    // A neutral constant writes nothing: 1·x, x:1, x + 0 and x − 0 are x, and 0 − x is −x.
    const neutral = (operation: string): ExpressionView | undefined => {
      if (operation === 'multiply') return a.neutral === '1' ? b : b.neutral === '1' ? a : undefined;
      if (operation === 'divide') return b.neutral === '1' ? a : undefined;
      if (operation === 'add') return a.neutral === '0' ? b : b.neutral === '0' ? a : undefined;
      if (operation === 'subtract') return b.neutral === '0' ? a : undefined;
      return undefined;
    };
    const unchanged = neutral(node.operation);
    if (unchanged) return unchanged;
    if (node.operation === 'subtract' && a.neutral === '0') {
      if (b.summands === 1 && b.tex.startsWith('-')) return { ...atom(b.tex.slice(1)), precedence: b.precedence };
      return { tex: `-${b.precedence < 2 ? `\\left(${b.tex}\\right)` : b.tex}`, precedence: 1, summands: b.summands };
    }
    const binary = (tex: string, precedence: number): ExpressionView => ({ tex, precedence, summands: a.summands + b.summands - 1 });
    switch (node.operation) {
      case 'add':
        return {
          tex: `${a.tex}+${b.tex}`,
          precedence: 1,
          summands: a.summands + b.summands,
          terms: [...termsOf(a), ...termsOf(b).map((term, at) => (at === 0 ? { ...term, tex: `+${term.tex}` } : term))],
        };
      case 'subtract': {
        const subtrahend = group(b, 1, true);
        return {
          tex: `${a.tex}-${subtrahend}`,
          precedence: 1,
          summands: a.summands + b.summands,
          terms: [...termsOf(a), { tex: `-${subtrahend}`, summands: b.summands }],
        };
      }
      case 'multiply':
        return binary(`${a.colon ? `\\left(${a.tex}\\right)` : group(a, 2)}\\cdot ${group(b, 2)}`, 2);
      case 'divide':
        // A sum over a product is a stacked fraction: it reads as one term, not as the sum it contains. A fraction never stands inside
        // another: a numerator or a divisor that has one is written with the colon.
        if (
          a.summands >= 2 &&
          a.summands <= (activeLetters ? 6 : 4) &&
          b.summands <= 2 &&
          (a.precedence === 1 || a.precedence === 3) &&
          !a.tex.includes('\\dfrac') &&
          !b.tex.includes('\\dfrac')
        )
          return { tex: `\\dfrac{${a.tex}}{${b.tex}}`, precedence: 2, summands: 2 };
        return { ...binary(`${group(a, 2, true)}:${divisor(b)}`, 2), colon: true };
      case 'square':
        if (a.letterSquare) return { tex: `${a.letterSquare}^{4}`, precedence: 3, summands: 1 };
        return { tex: `${group(a, 3, true)}^2`, precedence: 3, summands: a.summands };
      case 'root':
        return { tex: `\\sqrt{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'cube-root':
        return { tex: `\\sqrt[3]{${a.tex}}`, precedence: 3, summands: a.summands };
      case 'absolute':
        // The original signed operand is still checked and priced; a length uses its known positive magnitude.
        if (positiveLengthFactors.has(id) && node.value) return valueView(radToTex(node.value));
        return { tex: `\\left|${a.tex}\\right|`, precedence: 3, summands: a.summands };
    }
  };
  const visibleLength = (tex: string) => tex.replace(/\\(?:left|right|dfrac|frac|overline|overrightarrow|sqrt|cdot)/g, '').length;
  const descendants = (root: number): number[] => {
    const found = new Set<number>();
    const visit = (id: number) => {
      const node = expressions.get(id);
      if (!node || node.kind !== 'operation') return;
      for (const child of node.operands) {
        if (found.has(child)) continue;
        found.add(child);
        if (!retainedAliases.has(child)) visit(child);
      }
    };
    visit(root);
    return [...found];
  };
  /** The terms of a long sum laid out in rows of at most two summands, or undefined when a term alone is too long. */
  const wrapRows = (view: ExpressionView): string[] | undefined => {
    const terms = view.terms;
    if (!terms || terms.length < 2) return undefined;
    const rows: { text: string; summands: number }[] = [];
    for (const term of terms) {
      if (term.summands > 3 || visibleLength(term.tex) > 72) return undefined;
      const row = rows.at(-1);
      if (row && row.summands + term.summands <= 2 && visibleLength(row.text + term.tex) <= 48) {
        row.text += term.tex;
        row.summands += term.summands;
      } else rows.push({ text: term.tex, summands: term.summands });
    }
    return rows.map((row) => row.text);
  };
  /** The widest row of the board in characters; a longer chain of equalities continues on the next row. */
  const ROW_WIDTH = 72;
  // In letters the formula must fit a row; its substitution of numbers may run longer, since its fractions are read as one piece each.
  // A short sum of up to four terms stays on one row; a longer one is wrapped between its terms.
  const wide = (view: ExpressionView, substituted = false) =>
    activeLetters
      ? view.summands > 6 || visibleLength(view.tex) > (substituted ? 100 : 60)
      : view.summands > 4 || (view.summands > 2 && visibleLength(view.tex) > 40) || visibleLength(view.tex) > 65;
  const wrappable = (root: number): boolean => {
    for (const mode of ['symbol', 'substitution'] as const) if (!wrapRows(expressionView(root, mode, root))) return false;
    return true;
  };
  /** A long sum divided by a whole number is written as the equality of the multiplied side (Heron: 16·S² = …). */
  const lifted = (root: number): { readonly numerator: number; readonly divisor: string; readonly total: string } | undefined => {
    const entry = expressions.get(root);
    if (!entry || entry.kind !== 'operation' || entry.operation !== 'divide' || retainedAliases.has(root)) return undefined;
    const numerator = expressions.get(entry.operands[0]),
      divisor = expressions.get(entry.operands[1]);
    if (!numerator?.value || numerator.kind !== 'operation' || retainedAliases.has(numerator.id)) return undefined;
    if (divisor?.kind !== 'quantity' || !divisor.quantity.startsWith('constant:') || !divisor.value) return undefined;
    const factor = radToTex(divisor.value);
    return /^\d+$/.test(factor) ? { numerator: numerator.id, divisor: factor, total: radToTex(numerator.value) } : undefined;
  };
  const liftable = (root: number): boolean => {
    const lift = lifted(root);
    return !!lift && wrappable(lift.numerator);
  };
  /** Whether the expression, written in the active letters, is a row of its own (or Heron's 16·S² over a divisor, its numerator is). */
  const fitsInLetters = (root: number): boolean => {
    if (!wide(expressionView(root, 'symbol')) && !wide(expressionView(root, 'substitution'), true)) return true;
    const lift = lifted(root);
    if (!lift) return false;
    const numerals = expressionView(lift.numerator, 'substitution');
    return !wide(expressionView(lift.numerator, 'symbol')) && (!wide(numerals, true) || !!wrapRows(numerals));
  };
  const aligned = (lhs: string, rows: readonly string[], tail = '') =>
    `\\begin{aligned}${lhs}&=${rows.join('\\\\&\\quad')}${tail}\\end{aligned}`;
  /** The measured quantity an expression leaf stands for, with the reading its operand is printed in. */
  const leafAssertion = (leaf: Extract<CheckedSemanticExplanation['expressions'][number], { kind: 'quantity' }>) => {
    if (leaf.source) return undefined;
    if (leaf.evidence) {
      const assertion = byEvidence.get(evidenceKey(leaf.evidence));
      if (!assertion || stableKey(assertion.evidence) !== stableKey(leaf.evidence)) return undefined;
      const reading: SemanticReading =
        leaf.reading === 'positive-root'
          ? 'positive-root'
          : assertion.claim.kind === 'angle'
            ? 'cos-squared'
            : assertion.claim.kind.endsWith('-sq')
              ? 'squared'
              : 'scalar';
      return { assertion, reading };
    }
    const candidates = quantities.get(leaf.quantity);
    return candidates?.size === 1 ? candidates.values().next().value : undefined;
  };
  /**
   * A formula too long for a row is written in letters: the squared lengths it is made of are a², b², c² and the ratios m, n.
   * Returns the letters and the row that defines them, or undefined when a leaf has no letter or the formula has too many.
   */
  const letterize = (root: number): { readonly letters: NonNullable<typeof activeLetters>; readonly definition: string } | undefined => {
    // A length is one letter whether the formula squares it or takes its root: a² and a stand for the same segment.
    const lengths = new Map<string, { assertion: SemanticAssertion; variants: Map<string, boolean> }>(),
      ratios = new Map<string, { assertion: SemanticAssertion; formatted: DisplayQuantity }>();
    try {
      for (const id of [root, ...descendants(root)]) {
        const leaf = expressions.get(id);
        if (leaf?.kind !== 'quantity' || leaf.quantity.startsWith('constant:')) continue;
        const found = leafAssertion(leaf);
        if (!found) return undefined;
        const formatted = quantity(found.assertion, found.reading);
        if (found.assertion.claim.kind === 'length-sq' && (found.reading === 'squared' || found.reading === 'positive-root')) {
          const base = quantity(found.assertion, 'positive-root').symbol,
            entry = lengths.get(base) ?? { assertion: found.assertion, variants: new Map<string, boolean>() };
          entry.variants.set(formatted.symbol, found.reading === 'squared');
          lengths.set(base, entry);
        } else if (found.assertion.claim.kind === 'division' && found.reading === 'scalar')
          ratios.set(formatted.symbol, { assertion: found.assertion, formatted });
        else return undefined;
      }
    } catch (error) {
      if (error instanceof UnsupportedDisplay) return undefined;
      throw error;
    }
    if (lengths.size + ratios.size < 2 || lengths.size > 4 || ratios.size > 3) return undefined;
    const taken = (letter: string) => reserved.has(letter) || reserved.has(displayName(letter)) || reserved.has(escapeName(letter));
    // The sides are a, b, c, … unless a dimension of the figure already carries them; then x, y, z, w. A letter is not
    // reused within one paragraph, so each definition row stays true for the rows after it.
    const pick = (pools: readonly (readonly string[])[], count: number): string[] | undefined => {
      for (const fresh of [true, false])
        for (const pool of pools) {
          const free = pool.filter((letter) => !taken(letter) && (!fresh || !usedLetters.has(letter)));
          if (free.length >= count) return free.slice(0, count);
        }
      return undefined;
    };
    const lengthLetters = pick(
        [
          ['a', 'b', 'c', 'd', 'e', 'f'],
          ['x', 'y', 'z', 'w'],
        ],
        lengths.size,
      ),
      ratioLetters = pick(
        [
          ['m', 'n', 'k'],
          ['p', 'r', 's'],
        ],
        ratios.size,
      );
    if (!lengthLetters || !ratioLetters) return undefined;
    for (const letter of [...lengthLetters, ...ratioLetters]) usedLetters.add(letter);
    const letters = new Map<string, { readonly letter: string; readonly square: boolean }>(),
      definitions: string[] = [];
    [...lengths].forEach(([base, { variants }], at) => {
      for (const [symbol, square] of variants) letters.set(symbol, { letter: lengthLetters[at], square });
      definitions.push(`${lengthLetters[at]}=${base}`);
    });
    [...ratios].forEach(([symbol, { formatted }], at) => {
      letters.set(symbol, { letter: ratioLetters[at], square: false });
      definitions.push(`${ratioLetters[at]}=${formatted.symbol}=${formatted.value}`);
    });
    return { letters, definition: definitions.join(',\\ ') };
  };
  const lowerExpression = (root: number): void => {
    for (;;) {
      const view = expressionView(root, 'symbol', root);
      if (!wide(view)) return;
      if (activeLetters && fitsInLetters(root)) return;
      // A sum of products reads as one formula wrapped between its terms; an abbreviation is the last resort.
      if (liftable(root) || wrappable(root)) return;
      const candidates = descendants(root)
        .flatMap((id) => {
          const entry = expressions.get(id)!;
          if (entry.kind !== 'operation' || retainedAliases.has(id)) return [];
          const body = expressionView(id, 'symbol', id);
          if (body.summands < 2 && visibleLength(body.tex) < 20) return [];
          const priority = entry.operation === 'divide' ? 0 : entry.operation === 'root' ? 1 : 2;
          return [{ id, priority, size: visibleLength(body.tex) }];
        })
        .sort((a, b) => a.priority - b.priority || b.size - a.size || a.id - b.id);
      const selected = candidates[0];
      if (!selected) {
        if (view.summands > 2) throw new UnsupportedDisplay('The expression needs an unsupported additive abbreviation');
        return;
      }
      const entry = expressions.get(selected.id)!;
      if (!entry.value) throw new UnsupportedDisplay('The scalar abbreviation has no supported exact value');
      lowerExpression(selected.id);
      const symbol = aliasName(selected.id);
      const body = expressionView(selected.id, 'symbol', selected.id),
        substitution = expressionView(selected.id, 'substitution', selected.id),
        // A sum that fits a row is written on one; only a longer one is laid out in rows.
        fits =
          visibleLength(`${symbol}=${body.tex}`) <= ROW_WIDTH &&
          visibleLength(`${symbol}=${substitution.tex}=${radToTex(entry.value)}`) <= ROW_WIDTH,
        rows = !fits && (wide(body) || wide(substitution)) ? [wrapRows(body), wrapRows(substitution)] : [];
      if (rows[0] && rows[1]) {
        add(aligned(symbol, rows[0]));
        add(aligned(symbol, rows[1], `=${radToTex(entry.value)}`));
      } else {
        add(`${symbol}=${body.tex}`);
        add(`${symbol}=${substitution.tex}=${radToTex(entry.value)}`);
      }
      retainedAliases.add(selected.id);
      aliases.push({ symbol, expression: selected.id });
    }
  };
  const expression = (id: number, mode: 'symbol' | 'substitution'): string => expressionView(id, mode).tex;
  /**
   * The expression of a measured square read as the measure itself, where it only multiplies and divides: the square of an
   * area that is a product of squares is the product of the measures, S = S₁ · AO : AE, not S² = S₁² · (AO : AE)².
   * A sum or a difference stays squared (Pythagoras), so it has no such reading.
   */
  const measureView = (id: number, mode: 'symbol' | 'substitution'): ExpressionView | undefined => {
    const entry = expressions.get(id);
    if (!entry || retainedAliases.has(id)) return undefined;
    if (entry.kind === 'quantity') {
      if (entry.source || !entry.value) return undefined;
      if (entry.evidence) {
        const stated = byEvidence.get(evidenceKey(entry.evidence));
        if (!stated || stableKey(stated.evidence) !== stableKey(entry.evidence) || !stated.claim.kind.endsWith('-sq')) return undefined;
        const measure = quantity(stated, 'positive-root');
        return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
      }
      const candidates = quantities.get(entry.quantity);
      if (candidates?.size === 1) {
        const claim = candidates.values().next().value!;
        if (!claim.assertion.claim.kind.endsWith('-sq')) return undefined;
        const measure = quantity(claim.assertion, 'positive-root');
        return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
      }
      if (!entry.quantity.startsWith('constant:')) return undefined;
      const root = radSqrt(entry.value);
      return root ? valueView(radToTex(root)) : undefined;
    }
    if (entry.operation === 'square') {
      const base = expressions.get(entry.operands[0]);
      return base?.value && radSign(base.value) >= 0 ? expressionView(entry.operands[0], mode) : undefined;
    }
    if (entry.operation !== 'multiply' && entry.operation !== 'divide') return undefined;
    const [a, b] = entry.operands.map((operand) => measureView(operand, mode));
    if (!a || !b) return undefined;
    return entry.operation === 'multiply'
      ? { tex: `${group(a, 2)}\\cdot ${group(b, 2)}`, precedence: 2, summands: a.summands + b.summands - 1 }
      : { tex: `${group(a, 2, true)}:${divisor(b)}`, precedence: 2, summands: a.summands + b.summands - 1 };
  };
  /**
   * The non-negative root of an expression, read as the measure it is: cos² of an acute angle is the square of the cosine, so
   * its row is cos ∠OHS = HO : √(SO² + HO²), the ratio a teacher writes, not cos² ∠OHS = HO² : (SO² + HO²). A product and a
   * quotient of non-negative parts are the product and the quotient of their roots; a sum or a difference stays under the root.
   */
  const rootView = (id: number, mode: 'symbol' | 'substitution'): ExpressionView | undefined => {
    const entry = expressions.get(id);
    if (!entry || retainedAliases.has(id) || !entry.value || radSign(entry.value) < 0) return undefined;
    if (entry.kind === 'quantity') {
      if (entry.source) return undefined;
      const stated = entry.evidence
        ? byEvidence.get(evidenceKey(entry.evidence))
        : (() => {
            const candidates = quantities.get(entry.quantity);
            return candidates?.size === 1 ? candidates.values().next().value!.assertion : undefined;
          })();
      if (stated) {
        if (entry.evidence && stableKey(stated.evidence) !== stableKey(entry.evidence)) return undefined;
        const claim = stated.claim;
        if (claim.kind.endsWith('-sq')) {
          const measure = quantity(stated, 'positive-root');
          return mode === 'symbol' ? atom(measure.symbol) : valueView(measure.value);
        }
        if (claim.kind === 'angle' && claim.value.cosSign > 0) {
          const cosine = quantity(stated, 'cosine');
          return mode === 'symbol' ? atom(cosine.symbol) : valueView(cosine.value);
        }
        return undefined;
      }
      if (!entry.quantity.startsWith('constant:')) return undefined;
      const root = radSqrt(entry.value);
      return root ? valueView(radToTex(root)) : undefined;
    }
    const operands = entry.operands.map((operand) => expressions.get(operand));
    if (entry.operation === 'square') {
      const base = operands[0];
      return base?.value && radSign(base.value) >= 0 ? expressionView(entry.operands[0], mode) : undefined;
    }
    if (
      (entry.operation === 'multiply' || entry.operation === 'divide') &&
      operands.every((operand) => operand?.value && radSign(operand.value) >= 0)
    ) {
      const [a, b] = entry.operands.map((operand) => rootView(operand, mode));
      if (a && b)
        return entry.operation === 'multiply'
          ? { tex: `${group(a, 2)}\\cdot ${group(b, 2)}`, precedence: 2, summands: a.summands + b.summands - 1 }
          : { tex: `${group(a, 2, true)}:${divisor(b)}`, precedence: 2, summands: a.summands + b.summands - 1 };
    }
    // The positive root of 1 − cos² of a checked angle is its sine.
    const [one, angle] = operands;
    if (
      entry.operation === 'subtract' &&
      one?.kind === 'quantity' &&
      one.quantity === 'constant:1' &&
      angle?.kind === 'quantity' &&
      angle.evidence
    ) {
      const stated = byEvidence.get(evidenceKey(angle.evidence));
      if (stated?.claim.kind === 'angle' && stableKey(stated.evidence) === stableKey(angle.evidence)) {
        const sine = quantity(stated, 'sine');
        return mode === 'symbol' ? atom(sine.symbol) : valueView(sine.value);
      }
    }
    const whole = expressionView(id, mode);
    return { tex: `\\sqrt{${whole.tex}}`, precedence: 3, summands: 1 };
  };
  /** The angle itself, after its cosine: φ = arccos(…), preceded by the signed cosine where the sign decides the angle. */
  const angleConclusion = (assertion: SemanticAssertion): void => {
    if (assertion.reading === 'angle' && assertion.claim.kind === 'angle') {
      const magnitude = rootValue(assertion.claim.value.cosSquared);
      const cosine =
        assertion.claim.value.cosSign < 0
          ? { exact: magnitude.exact && radNeg(magnitude.exact), tex: `-${magnitude.tex}`, approx: -magnitude.approx }
          : magnitude;
      const symbol = angleSymbol(evidenceKey(assertion.evidence))!;
      // The sign is written only where it decides the angle (an obtuse one); an acute angle follows from its cosine directly.
      if (assertion.claim.value.cosSign < 0) add(`\\cos${symbol}=${cosine.tex}`);
      // The answer is written with the function that is simplest for its value; an angle found by its cosine reaches it here.
      else if (isRoot(assertion.evidence)) {
        const conversions = conversionLines('arccos', cosine);
        for (const line of conversions) add(line);
        // An answer written with the cosine states it, also after a square that an obtuse linear angle left unsigned.
        const squared = lines.findIndex((row) => row.startsWith(`\\cos^2${symbol}=`));
        if (!conversions.length && squared >= 0) lines[squared] += `,\\ \\cos${symbol}=${cosine.tex}`;
      }
      add(`${symbol}=${angleFromValue('arccos', cosine).tex}`);
    }
  };
  // The answer rows of a measured square: the quantity is stated once, as a teacher writes it, not as a square and its root.
  const isRootSquare = (assertion: SemanticAssertion) =>
    !!rootEvidence &&
    evidenceKey(assertion.evidence) === evidenceKey(rootEvidence) &&
    assertion.reading === 'squared' &&
    assertion.claim.kind.endsWith('-sq');
  const rootDisplay = (assertion: SemanticAssertion): DisplayQuantity | undefined => {
    try {
      return quantity(assertion, 'positive-root');
    } catch (error) {
      if (error instanceof UnsupportedDisplay) return undefined;
      throw error;
    }
  };
  /** Unsigned lengths read either the magnitude of a directed scale or the quotient of two measured lengths. */
  const lengthRatioRow = (assertion: SemanticAssertion): string | undefined => {
    const entry = assertion.expression === undefined ? undefined : expressions.get(assertion.expression);
    if (assertion.claim.kind !== 'length-ratio-sq' || entry?.kind !== 'operation') return undefined;
    const root = rootDisplay(assertion);
    if (!root) return undefined;
    if (entry.operation === 'square') {
      const coefficient = entry.operands[0];
      const value = expressions.get(coefficient)?.value;
      if (!value) return undefined;
      const magnitude = (tex: string) => `\\left|${tex}\\right|`;
      // A plane meeting supplies one directed share. Substitute it into the quotient of the two parts.
      const producer = inferences.get(assertion.evidence.app);
      const fromMeeting = producer?.binding.kind === 'measure.trace-meeting';
      if (fromMeeting && medianTrace) {
        const share = producer.premises.find(({ claim }) => claim.kind === 'division')?.claim;
        if (share?.kind === 'division') {
          const t = share.a === producer.binding.a ? share.t : radSub(RAD_ONE, share.t);
          return `${root.symbol}=${radToTex(t)}:${radToTex(radSub(RAD_ONE, t))}=${root.value}`;
        }
      }
      const numeric = fromMeeting ? expression(coefficient, 'substitution') : radToTex(value);
      const substitution = radSign(value) < 0 ? magnitude(numeric) : numeric;
      return [...new Set([root.symbol, magnitude(expression(coefficient, 'symbol')), substitution, root.value])].join('=');
    }
    if (entry.operation !== 'divide') return undefined;
    const lengths = entry.operands.map((id) => {
      const operand = expressions.get(id);
      const stated =
        operand?.kind === 'quantity' && operand.evidence && !operand.source ? byEvidence.get(evidenceKey(operand.evidence)) : undefined;
      return stated?.claim.kind === 'length-sq' ? rootDisplay(stated) : undefined;
    });
    if (lengths.length !== 2 || !lengths[0] || !lengths[1]) return undefined;
    return [...new Set([root.symbol, `\\dfrac{${lengths[0].value}}{${lengths[1].value}}`, root.value])].join('=');
  };
  const similarSides = similarSidesReading(node, rootEvidence);
  const displayedOwners = new Set<string>();
  const altitudes = pairedAltitudes(node);
  const traceMemberships = node.inferences.filter(
    ({ binding }) =>
      binding.kind === 'section.parallel-membership' &&
      node.inferences.some(
        ({ binding: meet }) =>
          meet.kind === 'construction.line-intersection' &&
          [meet.first, meet.second].some((line) => line.includes(binding.through) && line.includes(binding.point)),
      ),
  );
  let dihedralOpeningAt: number | undefined;
  for (const owner of node.owners) {
    activeNaming = grouped ? naming.forApplication(owner) : naming;
    // Visiting the introduction is required even when a compressed conclusion does not name it again.
    for (const introduction of node.introductions.filter((entry) => entry.owner === owner)) {
      uses.add(introduction.point);
      activeNaming.point(introduction.point);
    }
    const metric = inferences.get(owner)?.binding;
    if (dividedHeight && dividedHeightConverseFirst && dividedHeight.converse === owner) addDividedHeightParallel(dividedHeight);
    if (pyramidAltitude?.foot === owner) {
      const { line, plane, polygon } = pointNames(activeNaming);
      const { at, far, foot, plane: base, line: original } = pyramidAltitude.binding;
      if (!pyramidNormalAlreadyShown) add(`${line([far, foot])}\\perp ${plane(base, true)}`);
      add(`\\varphi=\\angle(${line(original)},${plane(base, true)})=\\angle ${polygon([far, at, foot])}`);
    }
    if (rightTriangleReductionTogether && !projectionShownBefore && owner === rightTriangleReduction.producer) {
      const names = pointNames(activeNaming);
      const reason = applicability(rootInference!, names);
      if (reason) reductions.push(reason);
      const { binding, target, rays } = rightTriangleReduction;
      const geometricPremisesAlreadyShown =
        !node.introductions.length &&
        rootInference!.premises.every(({ claim, evidence }) => claim.kind === 'angle' || !node.owners.includes(evidence.app));
      const addReductionRow = geometricPremisesAlreadyShown ? (row: string) => angleReductionRows.push(row) : add;
      if (binding.kind === 'angle.line-plane-section')
        addReductionRow(`${names.line([binding.at, binding.along])}=(${names.plane(binding.section)})\\cap(${names.plane(binding.plane)})`);
      addReductionRow(`\\varphi=${names.angle(target)}=\\angle ${names.polygon(rays)}`);
    }
    if (
      !dihedralTangentTogether &&
      !(dihedralOpening && projectedDihedral?.metric === owner) &&
      (metric?.kind === 'angle.right-ratio' || metric?.kind === 'angle.right-tangent')
    ) {
      const reduction = node.inferences.find((entry) => {
        const b = entry.binding;
        if (b.kind !== 'angle.linear-dihedral' && b.kind !== 'angle.dihedral-realization') return false;
        const at = b.kind === 'angle.linear-dihedral' ? b.firstFoot : b.at;
        const first = b.kind === 'angle.linear-dihedral' ? b.first : b.firstRay;
        const second = b.kind === 'angle.linear-dihedral' ? b.second : b.secondRay;
        return (
          at === metric.at &&
          b.firstFoot === at &&
          b.secondFoot === at &&
          ((first === metric.a && second === metric.b) || (first === metric.b && second === metric.a)) &&
          entry.premises
            .filter((premise) => premise.claim.kind !== 'angle')
            .every((premise) => !node.owners.includes(premise.evidence.app) || displayedOwners.has(premise.evidence.app))
        );
      });
      if (reduction) {
        const names = pointNames(activeNaming);
        add(`\\theta=\\angle ${names.tex(metric.a)}${names.tex(metric.at)}${names.tex(metric.b)}`);
        reductions.push(
          tr(
            'Оба луча лежат в соответствующих гранях и перпендикулярны общему ребру. Поэтому угол между ними — линейный угол искомого двугранного угла.',
          ),
        );
      }
    }
    displayedOwners.add(owner);
    const ownerInference = inferences.get(owner);
    const namedApothem =
      ownerInference &&
      node.assertions
        .filter((assertion) => assertion.evidence.app === owner)
        .map((assertion) => squarePyramidApothem(ownerInference, assertion))
        .find((reading) => reading !== undefined);
    const endpointTrace =
      ownerInference &&
      rootInference?.binding.kind === 'section.area-goal' &&
      oppositeEndpointTrace(
        ownerInference.binding,
        ownerInference.premises.map(({ claim }) => claim),
      );
    const midpointTrace =
      ownerInference &&
      midpointOfParallelTrace(
        ownerInference.binding,
        ownerInference.premises.map(({ claim }) => claim),
      );
    for (const intermediate of midpointTrace ? [] : (ownerInference?.arithmetic.namedIntermediates ?? [])) {
      if (intermediate.role === 'projection-squared' && (owner === axialDistance?.owner || owner === sideDistance?.owner)) continue;
      if (intermediate === namedApothem?.radius) continue;
      const value = expressions.get(intermediate.expression)?.value;
      if (!value) throw new UnsupportedDisplay('The named intermediate has no exact value');
      if (intermediate.role === 'diagonal-squared' || intermediate.role === 'projection-squared')
        aliasNames.set(intermediate.expression, `\\left(${pointNames(activeNaming).line(intermediate.segment)}\\right)^2`);
      lowerExpression(intermediate.expression);
      const symbol = aliasNames.get(intermediate.expression)!;
      const exterior = intermediate.role === 'edge-share' && exteriorSectionShare(value);
      const intermediateNames = pointNames(activeNaming);
      const clip = ownerInference?.binding;
      if (clip?.kind === 'section.area-three-similar-cuts' && intermediate.role === 'edge-share') {
        const { line, polygon, tex } = intermediateNames;
        const [a, b] = clip.reference;
        const [x, y, z] = trihedralClipNames(reservedSymbols).map(escapeName);
        const point = clip.cycle[0],
          outer = [x, y, z];
        const fraction = (numerator: string, denominator: string) => `\\dfrac{${numerator}}{${denominator}}`;
        // The matched native face triangles give both the ray extension and the first tip side at this share.
        add(
          [
            symbol,
            fraction(line([a, point]), line(intermediate.edge)),
            fraction(x + tex(a), line([clip.apex, a])),
            fraction(x + tex(point), line([a, b])),
            radToTex(value),
          ].join('='),
        );
        const reference = `S_{${polygon(clip.reference)}}`;
        add(`${fraction(tex(clip.apex) + x, line([clip.apex, a]))}=1+${symbol},\\quad S_{${outer.join('')}}=(1+${symbol})^2${reference}`);
        const tips = trihedralClipBases(clip).map((base, at) => `S_{${outer[at]}${line(base)}}`);
        add([...tips, `${symbol}^2${reference}`].join('='));
        retainedAliases.add(intermediate.expression);
        aliases.push({ symbol, expression: intermediate.expression });
        continue;
      }
      const parts = [
        symbol,
        ...(intermediate.role === 'edge-share' && !exterior
          ? [
              `\\dfrac{\\overline{${intermediateNames.line([intermediate.edge[0], intermediate.point])}}}{\\overline{${intermediateNames.line(intermediate.edge)}}}`,
            ]
          : []),
        expressionView(intermediate.expression, 'symbol', intermediate.expression).tex,
        expressionView(intermediate.expression, 'substitution', intermediate.expression).tex,
        radToTex(value),
      ];
      const equation =
        exterior && intermediate.role === 'edge-share'
          ? `${intermediateNames.vector([intermediate.edge[0], intermediate.point])}=${symbol}\\cdot ${intermediateNames.vector(intermediate.edge)},\\quad `
          : '';
      add(equation + [...new Set(parts)].join('='));
      retainedAliases.add(intermediate.expression);
      aliases.push({ symbol, expression: intermediate.expression });
    }
    const congruent = altitudes.representative.get(owner);
    const menelausDivision =
      ownerInference?.binding.kind === 'section.menelaus'
        ? node.assertions.find(({ evidence, claim }) => evidence.app === owner && claim.kind === 'division')?.claim
        : undefined;
    const menelaus =
      ownerInference && menelausDivision?.kind === 'division'
        ? ((rootInference?.binding.kind === 'section.area-goal'
            ? exteriorMenelausReading(
                ownerInference.binding,
                ownerInference.premises.map(({ claim }) => claim),
                menelausDivision,
                pointNames(activeNaming),
              )
            : undefined) ??
          menelausReading(
            ownerInference.binding,
            ownerInference.premises.map(({ claim }) => claim),
            menelausDivision,
            pointNames(activeNaming),
          ))
        : undefined;
    const median = similarSides?.medianOwners.includes(owner);
    const similar =
      similarSides && (owner === similarSides.owner || owner === rootEvidence?.app || median)
        ? similarSides.rows(pointNames(activeNaming))
        : undefined;
    const similarityNote = median ? similar?.medianNote : owner === similarSides?.owner ? similar?.note : undefined;
    const heightReading = ownerInference && parallelHeightsReading(ownerInference, pointNames(activeNaming), inferences);
    const partReading = ownerInference && volumePartReading(ownerInference, pointNames(activeNaming), inferences);
    const chainNames = pointNames(activeNaming);
    const volumeRatioReading =
      volumeChain && owner === rootInference?.owner && ownerInference?.binding.kind === 'volume.affine-scale'
        ? equalVolumeShares
          ? tr(
              'Гомотетия оставляет {{0}} на месте и переводит остальные вершины так: {{1}}. Доли на рёбрах равны, поэтому объём умножается на куб этой доли.',
              [
                chainNames.plain([volumeChain.stages[0].short[0]]),
                volumeChain.stages.map(({ short, full }) => chainNames.plain([full[1]]) + ' → ' + chainNames.plain([short[1]])).join(', '),
              ],
            )
          : tr(
              'При каждой замене сравниваем тетраэдры с общей гранью. Проекция отрезков одной прямой на нормаль к грани умножает их длины на один коэффициент. Поэтому отношения высот и объёмов равны {{0}}.',
              [volumeChain.stages.map(({ short, full }) => `${chainNames.plain(short)} : ${chainNames.plain(full)}`).join(', ')],
            )
        : undefined;
    for (const inference of node.inferences.filter((entry) => entry.owner === owner)) {
      const names = pointNames(activeNaming);
      const conclusions = inference.conclusions
        .map((ref) => byEvidence.get(evidenceKey(ref)))
        .filter((assertion): assertion is SemanticAssertion => !!assertion)
        .filter(
          (assertion, _, all) =>
            !all.some((entry) => supporting.has(evidenceKey(entry.evidence))) ||
            !isBookkeepingAssertion(assertion, inference, rootEvidence) ||
            supporting.has(evidenceKey(assertion.evidence)),
        );
      const goals = conclusions.map((assertion) => conciseGoal(assertion.claim, names));
      const basis = theoremBasis(inference) ?? (inference.source ? tr('по условию') : undefined);
      if (basis && goals.length && goals.every((goal): goal is string => !!goal)) {
        const ofKind = (quantity: boolean) => [
          ...new Set(
            goals.filter(
              (_, at) =>
                !foldedDistanceMeasures.some((ref) => evidenceKey(ref) === evidenceKey(conclusions[at].evidence)) &&
                (!!scalarValue(conclusions[at].claim) && !(conclusions[at].claim.kind === 'division' && goals[at]?.includes('—'))) ===
                  quantity,
            ) as string[],
          ),
        ];
        // The perpendicularity criterion explicitly states that its two witnesses are in the plane.
        // An auxiliary endpoint needs its incidence shown; two of the plane's own vertices do not.
        const containment = inference.binding.kind === 'incidence.line-in-plane' ? inference.binding : undefined;
        const statedPlane = containment && activeNaming.planeRef(containment.plane);
        const namedContainment =
          containment &&
          statedPlane &&
          !statedPlane.form &&
          containment.line.every((end) => statedPlane.refs.includes(end)) &&
          node.inferences.some(
            (consumer) =>
              (consumer.rule === 'perpendicular.two-directions' || consumer.rule === 'perpendicular.plane-direction') &&
              consumer.premises.some(({ evidence }) => evidence.app === owner),
          );
        const transferCycle = inference.binding.kind === 'section.area-goal' ? inference.binding.cycle : undefined;
        const sameCarrierArea =
          transferCycle &&
          node.assertions.some(
            (assertion) =>
              assertion.claim.kind === 'polygon-area-sq' &&
              assertion.evidence.app !== owner &&
              factKey({ kind: 'convex-polygon', cycle: assertion.claim.cycle }) ===
                factKey({ kind: 'convex-polygon', cycle: transferCycle }),
          );
        const b = inference.binding;
        const projectionSummary = node.inferences.some(
          (consumer) =>
            consumer.binding.kind === 'section.area-projection' &&
            ((b.kind === 'projection.foot-plane' && consumer.premises.some(({ evidence }) => evidence.app === owner)) ||
              (b.kind === 'angle.linear-dihedral' &&
                node.inferences.some(
                  (angle) =>
                    angle.binding.kind === 'angle.planes' &&
                    angle.premises.some(
                      ({ evidence, claim }) => evidence.app === owner && claim.kind === 'angle' && claim.value.cosSign > 0,
                    ) &&
                    consumer.premises.some(({ evidence }) => evidence.app === angle.owner),
                ) &&
                b.firstFoot === b.secondFoot)),
        );
        const directionExplainedByPlacement = node.inferences.some(({ binding }) => {
          if (b.kind === 'regular.transversal-direction' && binding.kind === 'regular.transversal-division')
            return (
              !!hexagonSideExtensions(b.cycle, b.first, b.second) &&
              stableKey([b.cycle, b.first, b.second]) === stableKey([binding.cycle, binding.first, binding.second])
            );
          return (
            b.kind === 'section.parallelogram-trace-direction' &&
            binding.kind === 'section.parallelogram-trace-division' &&
            b.mode === binding.mode &&
            b.first === binding.first &&
            b.second === binding.second &&
            stableKey(b.cycle) === stableKey(binding.cycle)
          );
        });
        const namedStripPartition =
          b.kind === 'section.polygon-partition' &&
          node.inferences.some(
            (consumer) =>
              consumer.binding.kind === 'section.area-trapezoid-strip' &&
              consumer.premises.some(({ evidence, claim }) => evidence.app === owner && claim.kind === 'polygon-partition'),
          );
        justifications.push({
          owner,
          premises: inference.premises.map((premise) => premise.evidence),
          conclusions: inference.conclusions,
          basis,
          explanation:
            congruent && inference.binding.kind === 'metric.isosceles-altitude'
              ? tr(
                  'Равнобедренные треугольники {{0}} и {{1}} равны по трём сторонам. Их медианы к {{2}} — равные высоты. Длину находим по теореме Пифагора.',
                  [
                    names.plain([congruent.a, congruent.vertex, congruent.b]),
                    names.plain([congruent.a, inference.binding.vertex, congruent.b]),
                    names.plain([congruent.a, congruent.b]),
                  ],
                )
              : (volumeRatioReading ??
                similarityNote ??
                menelaus?.note ??
                heightReading?.note ??
                partReading?.note ??
                applicability(inference, names)),
          ...(foundational.has(inference.binding.kind) && !conclusions.some((assertion) => supporting.has(evidenceKey(assertion.evidence)))
            ? { foundational: true as const }
            : {}),
          goals: [...new Set(goals)],
          facts: ofKind(false),
          quantities: ofKind(true),
          bookkeeping:
            (foldedDistanceMeasures.length > 0 &&
              conclusions.length > 0 &&
              conclusions.every(({ evidence }) => foldedDistanceMeasures.some((ref) => evidenceKey(ref) === evidenceKey(evidence)))) ||
            (conclusions.length > 0 && conclusions.every(({ claim }) => namedCarrierMembership(claim, perpendicularCarrier))) ||
            !!routineTraceGuards?.has(owner) ||
            medianBookkeeping.has(owner) ||
            altitudes.explainedTogether.has(owner) ||
            owner === triangularSurface?.transfer ||
            !!volumeChain?.held.some(({ app }) => app === owner) ||
            !!squareDiagonalCertificate(inference) ||
            coveredSquareInferences.has(owner) ||
            foldedDihedralSquare.has(owner) ||
            coincidentNormal?.transfer === owner ||
            (b.kind === 'regular.diameter-incidence' &&
              rootInference?.binding.kind === 'angle.lines' &&
              inference.premises.some(({ claim, evidence }) => {
                if (claim.kind !== 'polygon-centre') return false;
                const centre = inferences.get(evidence.app);
                return (
                  centre?.binding.kind === 'regular.centre' &&
                  centre.premises.some(
                    ({ claim }) =>
                      claim.kind === 'division' &&
                      claim.point === b.centre &&
                      radEq(claim.t, HALF) &&
                      stableKey(canonicalLine([claim.a, claim.b])) === stableKey(canonicalLine(b.diameter)),
                  )
                );
              })) ||
            explainedProjection(owner) ||
            alreadyEstablishedFoot(inference, localInferences) ||
            duplicateHeightCentre(inference) ||
            (!!firstAxialDirection && owner !== firstAxialDirection && axialDirection(inference)) ||
            (!!firstAxialDirection &&
              node.owners.includes(firstAxialDirection) &&
              (inference.binding.kind === 'pyramid.height-direction' || inference.binding.kind === 'pyramid.stated-height')) ||
            (!!pairedRadiiHere && owner !== firstAxialRadius && !!axial?.radii.includes(owner)) ||
            (pairedOctahedronRadii && owner === octahedronRadii[1].owner) ||
            (!!squareCentreHere && inference.binding.kind === 'regular.centre' && inference.binding.centre === axial?.centre) ||
            (!!dihedralTangentTogether && dihedralReduction?.owner === owner) ||
            (!!dihedralTangentTogether && owner === rootInference?.owner) ||
            (!!rightTriangleReductionTogether && owner === rootInference?.owner) ||
            (!!pyramidAltitude && owner === rootInference?.owner) ||
            (!!dihedralOpening && (owner === rootInference?.owner || owner === dihedralReduction?.owner)) ||
            (!!pyramidFootWithNormal && owner === pyramidAltitude?.normal) ||
            (!!sameRay && !!collinearPlacement(inference)) ||
            positionPremiseInNote(inference, node.inferences, inferences, rootInference) ||
            (!!similar && (owner === rootEvidence?.app || owner === similarSides?.medianOwners[0])) ||
            !!namedContainment ||
            !!sameCarrierArea ||
            projectionSummary ||
            traceMemberships.includes(inference) ||
            directionExplainedByPlacement ||
            namedStripPartition ||
            (b.kind === 'section.parallel-membership' &&
              node.inferences.some(
                ({ binding }) =>
                  binding.kind === 'construction.parallel-intersection' && b.point === binding.point && !!containedTraceDirection(binding),
              )) ||
            (b.kind === 'position.parallel-plane-traces' &&
              node.inferences.some(
                ({ binding, premises }) =>
                  binding.kind === 'section.shape' &&
                  binding.property === 'parallelogram' &&
                  premises.filter(({ claim }) => claim.kind === 'parallel-directions').length === 2 &&
                  premises
                    .filter(({ claim }) => claim.kind === 'parallel-directions')
                    .every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'position.parallel-plane-traces') &&
                  premises.some(({ evidence }) => evidence.app === owner),
              )) ||
            (b.kind === 'section.nonparallel' &&
              node.inferences.some(
                ({ binding, premises }) =>
                  binding.kind === 'construction.parallel-intersection' &&
                  !!containedTraceDirection(binding) &&
                  premises.some(({ evidence }) => evidence.app === owner),
              )) ||
            (inference.rule === 'pyramid.stated-height' &&
              node.inferences.some(
                (consumer) =>
                  (consumer.rule === 'solid.pyramid-volume' || consumer.rule === 'volume.base-height') &&
                  consumer.premises.some((premise) => premise.evidence.app === owner),
              )) ||
            conclusions.every(
              (assertion) => !supporting.has(evidenceKey(assertion.evidence)) && isBookkeepingAssertion(assertion, inference, rootEvidence),
            ),
          text: `${basis}: ${[...new Set(goals)].join('; ')}.`,
        });
      } else if (conclusions.length)
        obligations.push({
          kind: 'unsupported',
          node: nodeId,
          owner,
          detail: 'The theorem justification has no supported mathematical wording',
        });
    }
    if (lateral && owner === lateral.transfer) {
      const representative = inferences.get(owner)?.premises.find(({ claim }) => claim.kind === 'polygon-area-sq')?.claim;
      if (representative?.kind === 'polygon-area-sq') {
        const single = rootValue(representative.value);
        const total = rootSumValue([{ coefficient: rat(lateral.count), radicand: representative.value }]);
        const symbol = pointNames(activeNaming).polygon(lateral.representative);
        add(
          `${lateralSymbol()}=${lateral.count}\\cdot S_{${symbol}}=${lateral.count}\\cdot ${group(valueView(single.tex), 2)}=${total.tex}`,
        );
        continue;
      }
    }
    const ruleOf = localInferences;
    const ownerAssertions = node.assertions.filter((entry) => entry.evidence.app === owner);
    const comparedChords = prismChordComparison?.compared.includes(owner) ? prismChordComparison : undefined;
    const displayedChords = comparedChords
      ? ownerAssertions.filter((assertion) =>
          comparedChords.feet.some(({ chord }) => evidenceKey(chord) === evidenceKey(assertion.evidence)),
        )
      : [];
    for (const stated of ownerAssertions) {
      if (
        owner === isoscelesSectionFoot?.evidence.app &&
        (stated.claim.kind === 'on-line' || stated.claim.kind === 'orthogonal-directions')
      )
        continue;
      if (pyramidAltitude?.foot === owner && stated.claim.kind === 'foot-plane') continue;
      if (
        distanceReflection?.binding.kind === 'distance.central-symmetry' &&
        metric?.kind === 'section.diagonal-midpoints' &&
        stated.claim.kind === 'division' &&
        stated.claim.point === distanceReflection.binding.centre &&
        radEq(stated.claim.t, HALF)
      ) {
        const { a, b, point } = stated.claim;
        const { line } = pointNames(activeNaming);
        add(`${line([a, point])}=${line([point, b])}`);
        continue;
      }
      if (comparedChords && chordReference?.kind === 'length-sq' && displayedChords.includes(stated)) {
        if (stated !== displayedChords[0]) continue;
        const { line } = pointNames(activeNaming);
        const onVertexLevel = comparedChords.feet.some(({ chord, onVertexLevel }) => chord.app === owner && onVertexLevel);
        const equivalent = [line(onVertexLevel ? comparedChords.translated : chordReference.segment)];
        if (owner === comparedChords.translationOwner) equivalent.unshift(line(chordReference.segment));
        for (const assertion of displayedChords) if (assertion.claim.kind === 'length-sq') equivalent.push(line(assertion.claim.segment));
        add([...new Set(equivalent), rootValue(chordReference.value).tex].join('='));
        continue;
      }
      if (routineTraceGuards?.has(owner) || medianBookkeeping.has(owner)) {
        omitted = true;
        continue;
      }
      if (medianTrace && metric?.kind === 'centre.medians-cross' && stated.claim.kind === 'division') {
        const { point, a, b, t } = stated.claim;
        const { line } = pointNames(activeNaming);
        add(`\\dfrac{${line([a, point])}}{${line([a, b])}}=${radToTex(t)}`);
        continue;
      }
      const medianParts = medianCompositions.get(owner);
      if (medianParts && stated.claim.kind === 'directed-scale' && metric?.kind === 'section.scale-compose') {
        const { line } = pointNames(activeNaming);
        const fraction = (first: LineRef, second: LineRef) => `\\dfrac{${line(first)}}{${line(second)}}`;
        const [first, second] = medianParts;
        add(
          `${fraction(metric.first, metric.second)}=${fraction(metric.first, metric.via)}\\cdot ${fraction(metric.via, metric.second)}=${radToTex(first)}\\cdot ${radToTex(second)}=${radToTex(radMul(first, second))}`,
        );
        continue;
      }
      if (axialSection && evidenceKey(stated.evidence) === evidenceKey(axialSection.diameter)) {
        const { line } = pointNames(activeNaming);
        add(`${line(axialSection.chord)}=2\\cdot ${line(axialSection.radius.segment)}`);
        continue;
      }
      if (axialSection && evidenceKey(stated.evidence) === evidenceKey(axialSection.triangle) && stated.claim.kind === 'triangle-area-sq') {
        const { line, polygon } = pointNames(activeNaming);
        const area = `S_{${polygon(printedContour(stated.claim.triangle))}}`;
        const base = line(axialSection.chord),
          radius = line(axialSection.radius.segment),
          height = line(axialSection.altitude.segment);
        const radiusValue = valueInContextTex(rootValue(axialSection.radius.value), 'factor');
        const heightValue = valueInContextTex(rootValue(axialSection.altitude.value), 'factor');
        add(`${area}=\\dfrac{${base}\\cdot ${height}}{2}=${radius}\\cdot ${height}`);
        add(`${area}=${heightValue}\\cdot ${radiusValue}=${rootValue(stated.claim.value).tex}`);
        continue;
      }
      if (sideDistance?.result && evidenceKey(stated.evidence) === evidenceKey(sideDistance.result) && stated.claim.kind === 'length-sq') {
        const { line } = pointNames(activeNaming);
        const side = sideDistance.hypotenuse;
        add(
          `${line(stated.claim.segment)}=${line(side.segment)}\\sin 60^\\circ=${valueInContextTex(rootValue(side.value), 'factor')}\\cdot\\dfrac{\\sqrt{3}}{2}=${rootValue(stated.claim.value).tex}`,
        );
        continue;
      }
      if (axialDistance && evidenceKey(stated.evidence) === evidenceKey(axialDistance.result) && stated.claim.kind === 'length-sq') {
        const { line } = pointNames(activeNaming);
        const { base, height, slant } = axialDistance;
        const measured = line(stated.claim.segment);
        const number = (operand: typeof base) => valueInContextTex(rootValue(operand.value), 'factor');
        add(`${measured}\\cdot ${line(slant.segment)}=${line(base.segment)}\\cdot ${line(height.segment)}`);
        add(
          `${measured}=\\dfrac{${line(base.segment)}\\cdot ${line(height.segment)}}{${line(slant.segment)}}=\\dfrac{${number(base)}\\cdot ${number(height)}}{${number(slant)}}=${rootValue(stated.claim.value).tex}`,
        );
        continue;
      }
      const chordFrame = ownerInference && stated.claim.kind === 'length-sq' ? shortChordRightTriangle(ownerInference) : undefined;
      if (chordFrame && stated.claim.kind === 'length-sq') {
        const { line } = pointNames(activeNaming);
        const square = (segment: LineRef) => `\\left(${line(segment)}\\right)^2`;
        const lhs = square(stated.claim.segment);
        const pythagoras = `${lhs}=${square(chordFrame.diameter)}-${square(chordFrame.side)}`;
        const side = ownerInference?.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
        if (distanceTriangle && side?.kind === 'length-sq') {
          const edge = rootValue(side.value);
          const diameter = rootValue(radMulRat(side.value, rat(4)));
          const substituted = `${lhs}=${group(valueView(diameter.tex), 3)}^2-${group(valueView(edge.tex), 3)}^2=${radToTex(stated.claim.value)}`;
          const diameterRow = `${line(chordFrame.diameter)}=2\\cdot ${line(chordFrame.side)}=${diameter.tex}`;
          if (visibleLength(substituted) <= ROW_WIDTH && visibleLength(diameterRow) <= ROW_WIDTH) {
            // The source side and the side of the retained triangle have equal length in the regular base.
            add(diameterRow);
            add(pythagoras);
            add(substituted);
            add(`${line(stated.claim.segment)}=${rootValue(stated.claim.value).tex}`);
            continue;
          }
        }
        add(pythagoras);
      }
      if (foldedAssertions.some((ref) => evidenceKey(stated.evidence) === evidenceKey(ref))) {
        omitted = true;
        continue;
      }
      // An area derived in an earlier paragraph is not derived again where a later claim (the section equal to its triangle) carries it.
      const assertion =
        stated.expression !== undefined &&
        /^(triangle-area|polygon-area|section-area)-sq$/.test(stated.claim.kind) &&
        derivedEarlier(stated.expression)
          ? { ...stated, expression: undefined }
          : stated;
      // Draw both defining relations in the step that constructs the intersection. Its headline already names the new point.
      const constructedParallel =
        showParallelConstruction &&
        ruleOf.get(owner)?.rule === 'construction.parallel-intersection' &&
        (assertion.claim.kind === 'on-line' || assertion.claim.kind === 'parallel-directions');
      if (
        !showBookkeeping &&
        !constructedParallel &&
        !supporting.has(evidenceKey(assertion.evidence)) &&
        isBookkeepingAssertion(assertion, ruleOf.get(owner), rootEvidence)
      ) {
        omitted = true;
        continue;
      }
      if (
        (assertion.claim.kind === 'foot-line' || assertion.claim.kind === 'foot-plane') &&
        (explainedProjection(owner) || alreadyEstablishedFoot(ownerInference, localInferences))
      )
        continue;
      if (assertion.claim.kind === 'polygon-centre' && ownerInference && duplicateHeightCentre(ownerInference)) continue;
      if (
        squareCentreHere &&
        assertion.claim.kind === 'polygon-centre' &&
        assertion.claim.point === axial?.centre &&
        ownerInference?.binding.kind === 'regular.centre'
      )
        continue;
      if (
        axial &&
        assertion.claim.kind === 'orthogonal-directions' &&
        ownerInference &&
        axialDirection(ownerInference) &&
        ownerInference.binding.kind === 'perpendicular.plane-direction'
      ) {
        if (owner === firstAxialDirection) {
          const names = pointNames(activeNaming);
          add(`${names.line(ownerInference.binding.normal)}\\perp ${names.line(axial.diagonal.segment)}`);
        }
        continue;
      }
      activeLetters = undefined;
      if (assertion.claim.kind === 'length-sq' && outlinedRightTriangle && owner === outlinedRightTriangle.difference.owner) {
        const triangle = outlinedRightTriangle.rows(pointNames(activeNaming).line);
        add(triangle.heights);
        add(triangle.rise);
        continue;
      }
      if (assertion.claim.kind === 'length-sq' && ownerInference && rootInference?.binding.kind === 'section.area-goal') {
        const equalSide = equalTraceSideReading(ownerInference, inferences);
        if (equalSide) {
          const { line } = pointNames(activeNaming);
          add(`${line(equalSide.side)}=${line(equalSide.opposite)}=${rootValue(equalSide.value).tex}`);
          continue;
        }
      }
      const inverseBase = ownerInference && inverseParallelogramPremises(ownerInference);
      if (inverseBase && assertion.claim.kind === 'length-sq' && assertion.expression !== undefined) {
        const { line, polygon, tex } = pointNames(activeNaming);
        const { angle, target, knownSide, height, volume } = inverseBase;
        const theta = `\\angle ${tex(target.first)}${tex(target.at)}${tex(target.second)}`;
        const unknown = line(assertion.claim.segment);
        const known = line(knownSide.segment);
        const sine = rootValue(radSub(RAD_ONE, angle.value.cosSquared));
        const cosine = radSqrt(angle.value.cosSquared);
        const degrees = cosine && angleFromValue('arccos', exactValue(angle.value.cosSign < 0 ? radNeg(cosine) : cosine)).tex;
        const sineAngle = degrees?.endsWith('^\\circ') ? `\\sin ${degrees}` : '';
        add(`V_{${polygon(volume.vertices)}}=h\\cdot ${known}\\cdot ${unknown}\\cdot \\sin${theta}`);
        add([`\\sin${theta}`, sineAngle, sine.tex].filter(Boolean).join('='));
        const numerator = group(valueView(rootValue(volume.value).tex), 2);
        const denominator = [height, knownSide].map(({ value }) => group(valueView(rootValue(value).tex), 2));
        denominator.push(group(valueView(sine.tex), 2));
        add(`${unknown}=\\dfrac{${numerator}}{${denominator.join('\\cdot ')}}=${rootValue(assertion.claim.value).tex}`);
        continue;
      }
      if (ownerInference?.binding.kind === 'area.isosceles' && assertion.claim.kind === 'triangle-area-sq') {
        const { triangle } = ownerInference.binding;
        const names = pointNames(activeNaming);
        const [base, leg] = ownerInference.premises.map(({ claim }) => claim);
        if (base?.kind !== 'length-sq' || leg?.kind !== 'length-sq') throw new UnsupportedDisplay('Missing isosceles area operands');
        const halfSquared = radMul(base.value, radFromRat(rat(1, 4)));
        const heightSquared = radSub(leg.value, halfSquared);
        const baseName = names.line(base.segment);
        const legName = names.line(leg.segment);
        add(
          `h^2=${legName}^2-\\left(\\dfrac{${baseName}}{2}\\right)^2=${radToTex(leg.value)}-${valueInContextTex(halfSquared, 'subtrahend')}=${radToTex(heightSquared)}`,
        );
        const halfBase = valueInContextTex(rootValue(halfSquared), 'factor');
        const height = valueInContextTex(rootValue(heightSquared), 'factor');
        add(
          `S_{${names.polygon(triangle)}}=\\dfrac{${baseName}}{2}\\cdot h=${halfBase}\\cdot ${height}=${rootValue(assertion.claim.value).tex}`,
        );
        continue;
      }
      if (ownerInference?.binding.kind === 'metric.congruent-corner-cuts' && assertion.claim.kind === 'length-sq') {
        if (assertion !== ownerAssertions.find(({ claim }) => claim.kind === 'length-sq')) continue;
        const { carriers, chords } = ownerInference.binding;
        const names = pointNames(activeNaming);
        const checked = ownerInference.premises.map(({ claim }) => claim);
        const triangles = carriers.map(([at], i) => [chords[i][0], at, chords[i][1]] as const);
        const sides = carriers.map(([at, a, b], i) =>
          [a, b].map((end, j) => {
            const point = chords[i][j];
            const division = checked.find(
              (claim) =>
                claim.kind === 'division' && claim.point === point && [claim.a, claim.b].includes(at) && [claim.a, claim.b].includes(end),
            );
            const base = checked.find((claim) => claim.kind === 'length-sq' && claim.segment.includes(at) && claim.segment.includes(end));
            if (division?.kind !== 'division' || base?.kind !== 'length-sq')
              throw new UnsupportedDisplay('Missing congruent corner cut operands');
            const share = division.a === at ? division.t : radSub(RAD_ONE, division.t);
            const length = rootValue(base.value);
            const value = rootValue(radMul(radMul(share, share), base.value));
            const label = names.line([at, point]);
            const row = `${label}=${valueInContextTex(share, 'factor')}\\cdot ${names.line([at, end])}=${valueInContextTex(share, 'factor')}\\cdot ${valueInContextTex(length, 'factor')}=${value.tex}`;
            return { label, row, value };
          }),
        );
        sides.flat().forEach(({ row }) => add(row));
        const angles = triangles.map((triangle) => `\\angle ${names.polygon(triangle)}`);
        add(`${angles.join('=')}=60^\\circ`);
        const [first, second] = sides[0];
        const [leg, otherLeg] = chords.map(names.line);
        add(`${leg}^2=${first.label}^2+${second.label}^2-2\\cdot ${first.label}\\cdot ${second.label}\\cdot\\cos 60^\\circ`);
        add(
          `${leg}^2=${valueInContextTex(first.value, 'power-base')}^2+${valueInContextTex(second.value, 'power-base')}^2-${valueInContextTex(first.value, 'factor')}\\cdot ${valueInContextTex(second.value, 'factor')}=${radToTex(assertion.claim.value)}`,
        );
        add(`${leg}=${otherLeg}=${rootValue(assertion.claim.value).tex}`);
        continue;
      }
      if (ownerInference?.binding.kind === 'metric.equilateral-cevians' && assertion.claim.kind === 'length-sq') {
        const lengths = ownerAssertions.filter(({ claim }) => claim.kind === 'length-sq');
        if (assertion !== lengths[0]) continue;
        const {
          point,
          base: [a, end],
          apexes,
        } = ownerInference.binding;
        const names = pointNames(activeNaming);
        const [cut, base] = ownerInference.premises.map(({ claim }) => claim);
        if (cut?.kind !== 'division' || base?.kind !== 'length-sq') throw new UnsupportedDisplay('Missing equilateral cevian operands');
        const t = cut.a === a ? cut.t : radSub(RAD_ONE, cut.t);
        const edge = rootValue(base.value);
        const partValue = rootValue(radMul(radMul(t, t), base.value));
        const representative = apexes.find((apex) => assertion.claim.kind === 'length-sq' && assertion.claim.segment.includes(apex))!;
        const side = names.line([a, representative]),
          part = names.line([a, point]),
          carrier = names.line([a, end]);
        const targets = lengths.flatMap(({ claim }) => (claim.kind === 'length-sq' ? [names.line(claim.segment)] : []));
        add(
          `${part}=\\dfrac{\\overline{${part}}}{\\overline{${carrier}}}\\cdot ${carrier}=${valueInContextTex(t, 'factor')}\\cdot ${valueInContextTex(edge, 'factor')}=${partValue.tex}`,
        );
        const squared = targets.map((length) => length + '^2').join('=');
        add(`${squared}=${side}^2+${part}^2-2\\cdot ${side}\\cdot ${part}\\cdot\\cos 60^\\circ`);
        const u = valueInContextTex(edge, 'power-base'),
          v = valueInContextTex(partValue, 'power-base');
        const product = `${valueInContextTex(edge, 'factor')}\\cdot ${valueInContextTex(partValue, 'factor')}`;
        add(`${targets[0]}^2=${u}^2+${v}^2-${product}=${radToTex(assertion.claim.value)}`);
        add(`${targets.join('=')}=${rootValue(assertion.claim.value).tex}`);
        continue;
      }
      const diagonal = solidDiagonals.get(owner);
      if (diagonal && assertion.claim.kind === 'length-sq') {
        const names = pointNames(activeNaming);
        add(`${names.line(assertion.claim.segment)}=${names.line(diagonal.representative)}=${rootValue(assertion.claim.value).tex}`);
        continue;
      }
      if (ownerInference?.octahedronDiagonal && assertion.claim.kind === 'length-sq') {
        const names = pointNames(activeNaming);
        const central = ownerInference.octahedronDiagonal;
        const parts = [
          names.line(assertion.claim.segment),
          names.line(central.diagonal),
          `${names.line(central.edge)}\\sqrt{2}`,
          `${valueInContextTex(rootValue(central.squaredEdge), 'factor')}\\sqrt{2}`,
          rootValue(assertion.claim.value).tex,
        ];
        add([...new Set(parts)].join('='));
        continue;
      }
      if (congruent && assertion.claim.kind === 'length-sq') {
        const names = pointNames(activeNaming);
        add(
          `${names.line(assertion.claim.segment)}=${names.line([congruent.vertex, congruent.midpoint])}=${rootValue(assertion.claim.value).tex}`,
        );
        continue;
      }
      if (namedApothem && assertion.claim.kind === 'length-sq') {
        const { line } = pointNames(activeNaming);
        const { binding, centre, side, radiusValue, heightValue } = namedApothem;
        const rise = line([binding.apex, centre]),
          inradius = line([centre, binding.midpoint]);
        const height = rootValue(heightValue),
          radius = rootValue(radiusValue);
        const slant = line([binding.apex, binding.midpoint]);
        add(
          `${rise}=${height.tex},\\quad ${inradius}=\\dfrac{${line(binding.side)}}{2}=${dividedSubstitutionTex(rootValue(side.value).tex, '2')}=${radius.tex}`,
        );
        const squared = (value: typeof height) => `${valueInContextTex(value, 'power-base')}^2`;
        add(
          `${slant}=\\sqrt{${rise}^2+${inradius}^2}=\\sqrt{${squared(height)}+${squared(radius)}}=${rootValue(assertion.claim.value).tex}`,
        );
        continue;
      }
      if (ownerInference?.binding.kind === 'pyramid.projected-median-length' && assertion.claim.kind === 'length-sq') {
        const { apex, point, projection, centre, vertex, midpoint, side } = ownerInference.binding;
        const division = ownerInference.premises.find(({ claim }) => claim.kind === 'division' && claim.point === point)?.claim;
        const sideLength = ownerInference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
        const height = checked.expressions.find(
          (entry) => entry.kind === 'quantity' && entry.source?.kind === 'pyramid-height-squared' && entry.source.apex === apex,
        );
        if (division?.kind !== 'division' || sideLength?.kind !== 'length-sq' || !height?.value)
          throw new UnsupportedDisplay('The projected median is missing its checked lengths');
        const medianSquare = radMulRat(sideLength.value, rat(3, 4));
        const medianLength = rootValue(medianSquare);
        const { line } = pointNames(activeNaming);
        const t = division.a === vertex ? division.t : radSub(RAD_ONE, division.t);
        const rise = rootValue(radMul(radSquare(t), height.value));
        const runShare = radSub(RAD_ONE, radMulRat(t, rat(2, 3)));
        const run = rootValue(radMul(radSquare(runShare), medianSquare));
        const full = line([vertex, midpoint]),
          vertical = line([point, projection]),
          horizontal = line([projection, midpoint]);
        const slant = line([point, midpoint]);
        add(`${line([apex, centre])}=${rootValue(height.value).tex},\\quad ${full}=\\dfrac{${line(side)}\\sqrt{3}}{2}=${medianLength.tex}`);
        add(`${vertical}=${valueInContextTex(t, 'factor')}\\cdot ${line([apex, centre])}=${rise.tex}`);
        add(
          `${horizontal}=\\left(1-\\tfrac23\\cdot ${valueInContextTex(t, 'factor')}\\right)${full}=${valueInContextTex(runShare, 'factor')}\\cdot ${valueInContextTex(medianLength, 'factor')}=${run.tex}`,
        );
        add(
          `${slant}=\\sqrt{${vertical}^2+${horizontal}^2}=\\sqrt{${valueInContextTex(rise, 'power-base')}^2+${valueInContextTex(run, 'power-base')}^2}=${rootValue(assertion.claim.value).tex}`,
        );
        continue;
      }
      const exterior = exteriorAltitudes.get(owner);
      if (
        exterior &&
        assertion.claim.kind === 'length-sq' &&
        stableKey(canonicalLine(assertion.claim.segment)) === stableKey(canonicalLine([exterior.vertex, exterior.foot])) &&
        radEq(assertion.claim.value, radMulRat(exterior.length.value, rat(3, 4)))
      ) {
        const { line } = pointNames(activeNaming);
        const side = rootValue(exterior.length.value);
        add(
          `${line([exterior.vertex, exterior.foot])}=${line([exterior.vertex, exterior.near])}\\sin 60^\\circ=${valueInContextTex(side, 'factor')}\\cdot\\dfrac{\\sqrt{3}}{2}=${rootValue(assertion.claim.value).tex}`,
        );
        continue;
      }
      if (assertion.claim.kind === 'angle' && sameAngle.has(evidenceKey(assertion.evidence)) && !isRoot(assertion.evidence) && !aliasOnly)
        continue;
      if (
        assertion.claim.kind === 'directed-scale' &&
        radSign(assertion.claim.scale) > 0 &&
        rootInference?.binding.kind === 'section.area-goal' &&
        ownerInference?.binding.kind === 'section.thales' &&
        node.inferences.some(
          (consumer) =>
            consumer.binding.kind === 'section.scale-length' &&
            consumer.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)),
        ) &&
        [...inferences.values()].every(
          (consumer) =>
            consumer.binding.kind === 'section.scale-length' ||
            !consumer.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)),
        )
      )
        continue;
      if (assertion.claim.kind === 'directed-scale' && unusedMidlineAlias(assertion)) {
        predicate(assertion);
        continue;
      }
      if (
        ownerInference &&
        assertion.claim.kind === 'directed-scale' &&
        sameHalfComposition(ownerInference) &&
        [...inferences.values()].every(
          (consumer) =>
            !consumer.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)) ||
            !consumer.arithmetic.expressions.length,
        )
      ) {
        predicate(assertion);
        continue;
      }
      const completeEdge = assertion.claim.kind === 'length-sq' && directLegLength(ownerInference);
      if (
        assertion.claim.kind === 'length-sq' &&
        completeEdge &&
        directProjection &&
        assertion.claim.segment.includes(directProjection.binding.far) &&
        assertion.claim.segment.includes(directProjection.binding.foot)
      ) {
        const share = radAsRat(directProjection.share);
        if (share && share.n === 1n && share.d > 2n) {
          const { line } = pointNames(activeNaming);
          add(
            `${line(assertion.claim.segment)}=\\dfrac{${line(completeEdge.segment)}}{${share.d}}=\\dfrac{${rootValue(completeEdge.value).tex}}{${share.d}}=${rootValue(assertion.claim.value).tex}`,
          );
          continue;
        }
      }
      if (ownerInference && assertion.claim.kind === 'length-sq' && ownerInference.binding.kind === 'similarity.parallel-division') {
        if (dividedHeight?.producer === owner) {
          const { line } = pointNames(activeNaming);
          const { point, image, t, fullHeight } = dividedHeight;
          const shorter = line([point, image]);
          if (!dividedHeightConverseFirst) addDividedHeightParallel(dividedHeight);
          add(`${shorter}=${radToTex(t)}\\cdot ${rootValue(fullHeight.value).tex}=${rootValue(assertion.claim.value).tex}`);
          continue;
        }
        const midpoint = ownerInference.premises.some(({ claim }) => claim.kind === 'division' && radEq(claim.t, HALF));
        const base = ownerInference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
        if (midpoint && base?.kind === 'length-sq') {
          const { line } = pointNames(activeNaming);
          add(
            `${line(assertion.claim.segment)}=\\dfrac{${line(base.segment)}}{2}=\\dfrac{${rootValue(base.value).tex}}{2}=${rootValue(assertion.claim.value).tex}`,
          );
          continue;
        }
      }
      if (ownerInference && assertion.claim.kind === 'length-sq' && ownerInference.binding.kind === 'section.scale-length') {
        const { first, second } = ownerInference.binding;
        const premise = lengthScalePremise(ownerInference);
        const scale = premise?.claim;
        const previous = ownerInference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
        if (scale?.kind === 'equal-directed-segments' && previous?.kind === 'length-sq') {
          const { line } = pointNames(activeNaming);
          add(`${line(first)}=${line(second)}=${rootValue(previous.value).tex}`);
          continue;
        }
        const producer = premise && inferences.get(premise.evidence.app);
        if (producer && isMidlineInference(producer) && scale?.kind === 'directed-scale' && previous?.kind === 'length-sq') {
          const value = directedScaleValue(scale, first, second);
          if (value && radEq(radAbs(value), HALF)) {
            const { line } = pointNames(activeNaming);
            add(
              `${line(first)}=\\dfrac{${line(second)}}{2}=\\dfrac{${rootValue(previous.value).tex}}{2}=${rootValue(assertion.claim.value).tex}`,
            );
            continue;
          }
        }
      }
      if (similar && median && assertion.claim.kind === 'division') {
        if (owner === similarSides?.medianOwners[1]) add(similar.medians);
        continue;
      }
      if (similar && (assertion.claim.kind === 'length-sq' || assertion.claim.kind === 'length-ratio-sq')) {
        add(assertion.claim.kind === 'length-sq' ? similar.shares : similar.result);
        continue;
      }
      if (heightReading && assertion.claim.kind === 'length-sq') {
        for (const row of heightReading.rows(assertion.claim.segment, assertion.claim.value)) add(row);
        continue;
      }
      if (
        midpointTrace &&
        assertion.claim.kind === 'division' &&
        assertion.claim.point === midpointTrace.at &&
        radEq(assertion.claim.t, HALF)
      ) {
        const { a, e, at, first, second } = midpointTrace;
        const { line, polygon } = pointNames(activeNaming);
        add(`\\triangle ${polygon([at, a, first])}\\sim\\triangle ${polygon([at, e, second])}`);
        add(`${line([a, at])}=${line([at, e])},\\quad \\dfrac{\\overline{${line([a, at])}}}{\\overline{${line([a, e])}}}=\\dfrac{1}{2}`);
        continue;
      }
      if (endpointTrace && assertion.claim.kind === 'division' && ownerInference?.binding.kind === 'section.parallelogram-trace-division') {
        const {
          short: [a, c],
          full: [e],
          first,
          second,
          p,
        } = endpointTrace;
        const { point, t } = assertion.claim;
        const { line, polygon, tex, vector } = pointNames(activeNaming);
        const frac = (part: string, whole: string) => `\\dfrac{${part}}{${whole}}`;
        const numerator = radToTex(radAbs(p));
        const denominator = radToTex(radSub(RAD_ONE, p));
        const ratio = frac(numerator, denominator);
        const { symbol, value } = quantity(assertion);
        add(`${line([a, first])}\\parallel ${line([e, second])},\\quad ${line([a, c])}=${line([e, second])}`);
        add(`\\triangle ${polygon([point, a, first])}\\sim\\triangle ${polygon([point, e, second])}`);
        if (radSign(p) > 0) {
          add(`${tex(a)}\\in [${line([e, point])}],\\quad ${line([e, point])}=${line([a, point])}+${line([a, e])}`);
          add(`${frac(line([a, point]), line([e, point]))}=${frac(line([a, first]), line([e, second]))}=${numerator}`);
          add(`${frac(line([a, point]), line([a, e]))}=${frac(line([a, first]), line([first, c]))}=${ratio}=${radToTex(radAbs(t))}`);
          add(`${vector([a, point])}=${symbol}\\cdot ${vector([a, e])},\\quad ${symbol}=-${frac(line([a, point]), line([a, e]))}=${value}`);
        } else {
          add(`${symbol}=${frac(line([a, first]), `${line([a, first])}+${line([e, second])}`)}=${ratio}=${value}`);
        }
        continue;
      }
      if (menelaus && assertion.claim.kind === 'division') {
        for (const row of menelaus.rows) add(row);
        continue;
      }
      const sectionAreaConclusion =
        assertion.claim.kind === 'section-area-sq' && assertion.reading === 'positive-root' && isRoot(assertion.evidence);
      if (isRootSquare(assertion) || sectionAreaConclusion) {
        const root = rootDisplay(assertion);
        const perpendicular = distancePerpendicular(inferences.get(owner)!);
        if (root && perpendicular) {
          add(`${root.symbol}=${pointNames(activeNaming).line(perpendicular)}=${root.value}`);
          continue;
        }
        if (root && ownerInference?.binding.kind === 'distance.lines-plane') {
          const height = ownerInference.premises.find(({ claim }) => claim.kind === 'distance-sq');
          if (height) {
            add(`${root.symbol}=${quantity(height, 'positive-root').symbol}=${root.value}`);
            continue;
          }
        }
        const stated = root && lines.some((row) => row.startsWith(`${root.symbol}=`) && row.endsWith(`=${root.value}`));
        const ratio = stated ? undefined : lengthRatioRow(assertion);
        if (stated || ratio) {
          if (ratio) add(ratio);
          continue;
        }
      }
      if (assertion.claim.kind === 'distance-sq' && ownerInference) {
        const perpendicular = distancePerpendicular(ownerInference);
        const measure = perpendicular && rootDisplay(assertion);
        if (measure && perpendicular) {
          add(`${measure.symbol}=${pointNames(activeNaming).line(perpendicular)}=${measure.value}`);
          continue;
        }
      }
      try {
        if (assertion.reading === 'predicate') predicate(assertion);
        else {
          const span = midpointSpans.get(owner);
          const extension = midpointExtensions.get(owner);
          if (span && assertion.claim.kind === 'length-sq') {
            const { line } = pointNames(activeNaming);
            const known = span.fromWhole
              ? `=\\dfrac{2}{3}\\cdot ${line(span.fromWhole.segment)}=\\dfrac{2}{3}\\cdot ${valueInContextTex(rootValue(span.fromWhole.value), 'factor')}`
              : '';
            add(
              `${line(assertion.claim.segment)}=${line([span.inner, span.centre])}+${line([span.centre, span.outer])}=${line([span.start, span.centre])}${known}=${rootValue(assertion.claim.value).tex}`,
            );
            continue;
          }
          if (extension && assertion.claim.kind === 'division') {
            const { line } = pointNames(activeNaming);
            add(`${line([extension.centre, extension.outer])}=\\dfrac{${line([extension.start, extension.centre])}}{2}`);
            continue;
          }
          if (ownerInference && assertion.claim.kind === 'division' && collinearPlacement(ownerInference)) {
            const names = pointNames(activeNaming);
            add(`${names.tex(assertion.claim.point)}\\in \\overleftrightarrow{${names.line([assertion.claim.a, assertion.claim.b])}}`);
            continue;
          }
          if (lateralReading && assertion.claim.kind === 'length-sq') {
            const { earlier, later, reuseRadius } = lateralReading;
            const reuse =
              owner === later.edge.evidence.app
                ? earlier.edge
                : reuseRadius && owner === later.radius.evidence.app
                  ? earlier.radius
                  : undefined;
            if (reuse?.claim.kind === 'length-sq' && radEq(reuse.claim.value, assertion.claim.value)) {
              const { line } = pointNames(activeNaming);
              add(`${line(assertion.claim.segment)}=${line(reuse.claim.segment)}=${rootValue(assertion.claim.value).tex}`);
              continue;
            }
          }
          if (axial?.later === owner && assertion.claim.kind === 'length-sq') {
            const names = pointNames(activeNaming);
            add(
              `${names.line(assertion.claim.segment)}=${names.line([axial.apex, axial.firstEnd])}=${rootValue(assertion.claim.value).tex}`,
            );
            continue;
          }
          if (
            ownerInference?.binding.kind === 'regular.central-angle' &&
            ([8, 12].includes(ownerInference.binding.cycle.length) || rootInference?.binding.kind === 'angle.lines') &&
            assertion.claim.kind === 'angle' &&
            assertion.claim.target.kind === 'rays'
          ) {
            const { cycle, centre, first, second } = ownerInference.binding;
            const gap = Math.abs(cycle.indexOf(first) - cycle.indexOf(second));
            const parts = Math.min(gap, cycle.length - gap);
            const names = pointNames(activeNaming);
            if (parts === 1) {
              add(`\\angle ${names.polygon([first, centre, second])}=\\dfrac{360^\\circ}{${cycle.length}}=${360 / cycle.length}^\\circ`);
              continue;
            }
          }
          const apothem = ownerInference && regularApothemReading(ownerInference);
          if (
            apothem &&
            assertion.claim.kind === 'length-sq' &&
            stableKey(canonicalLine(assertion.claim.segment)) === stableKey(canonicalLine([apothem.binding.centre, apothem.midpoint.point]))
          ) {
            const names = pointNames(activeNaming);
            const { binding, side, midpoint, cosine, sine, cotangent, sideLength } = apothem;
            const centralDegrees = 360 / binding.cycle.length;
            const halfAngle = `\\angle ${names.polygon([midpoint.a, binding.centre, midpoint.point])}`;
            const measured = names.line(assertion.claim.segment);
            const base = names.line(side.segment);
            const half = radMul(sideLength, HALF);
            const value = rootValue(assertion.claim.value).tex;
            add(`${halfAngle}=\\dfrac{${centralDegrees}^\\circ}{2}`);
            add('\\operatorname{ctg}\\dfrac{\\theta}{2}=\\dfrac{1+\\cos\\theta}{\\sin\\theta}');
            add(
              `\\operatorname{ctg}\\left(\\dfrac{${centralDegrees}^\\circ}{2}\\right)=\\dfrac{1+${radToTex(cosine)}}{${radToTex(sine)}}=${radToTex(cotangent)}`,
            );
            add(
              `${measured}=\\dfrac{${base}}{2}\\cdot\\operatorname{ctg}${halfAngle}=${radEq(half, RAD_ONE) ? value : `${radToTex(half)}\\cdot${valueInContextTex(cotangent, 'factor')}=${value}`}`,
            );
            continue;
          }
          const binding = ownerInference?.binding;
          if (assertion.claim.kind === 'length-sq' && binding?.kind === 'regular.side-altitude' && binding.cycle.length === 3) {
            const side = ownerInference?.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
            if (side?.kind === 'length-sq') {
              const names = pointNames(activeNaming);
              const altitude = names.line(assertion.claim.segment);
              const base = names.line(side.segment);
              const length = rootValue(assertion.claim.value).tex;
              const prior = equilateralMedians.get(owner);
              if (prior) {
                add(`${altitude}=${names.line([prior.vertex, prior.foot])}=${length}`);
                continue;
              }
              const value = valueInContextTex(rootValue(side.value), 'factor');
              add(altitude + '^2=' + base + '^2-\\left(\\dfrac{' + base + '}{2}\\right)^2');
              add([...new Set([altitude, `\\dfrac{${base}\\sqrt{3}}{2}`, `\\dfrac{${value}\\sqrt{3}}{2}`, length])].join('='));
              continue;
            }
          }
          if (
            assertion.claim.kind === 'length-sq' &&
            binding?.kind === 'regular.radius' &&
            binding.cycle.length === 6 &&
            !binding.sideMidpoint &&
            rootInference?.binding.kind === 'section.area-goal'
          ) {
            const side = ownerInference?.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
            if (side?.kind === 'length-sq' && radEq(assertion.claim.value, side.value)) {
              const { line } = pointNames(activeNaming);
              add(`${line(assertion.claim.segment)}=${line(side.segment)}=${rootValue(side.value).tex}`);
              continue;
            }
          }
          if (
            assertion.claim.kind === 'length-sq' &&
            binding?.kind === 'regular.radius' &&
            binding.cycle.length === 6 &&
            binding.sideMidpoint
          ) {
            const side = ownerInference?.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
            if (side?.kind === 'length-sq' && assertion.claim.segment.includes(binding.sideMidpoint)) {
              const names = pointNames(activeNaming);
              const [a, b] = side.segment;
              const apothem = names.line(assertion.claim.segment);
              const base = names.line(side.segment);
              const value = valueInContextTex(rootValue(side.value), 'factor');
              add(names.line([binding.centre, a]) + '=' + names.line([binding.centre, b]) + '=' + base);
              add(apothem + '^2=' + base + '^2-\\left(\\dfrac{' + base + '}{2}\\right)^2');
              add(apothem + '=\\dfrac{' + value + '\\sqrt{3}}{2}=' + rootValue(assertion.claim.value).tex);
              continue;
            }
          }
          const radius = ownerInference && regularRadiusReading(ownerInference, inferences);
          if (radius && assertion.claim.kind === 'length-sq') {
            const names = pointNames(activeNaming);
            const { binding, median, midline, side } = radius;
            const measured = names.line(assertion.claim.segment);
            const sideName = names.line(side.segment);
            const sideValue = valueInContextTex(rootValue(side.value), 'factor');
            const value = rootValue(assertion.claim.value).tex;
            if (
              binding.cycle.length === 3 &&
              pyramidAltitude?.binding.foot === binding.centre &&
              pyramidAltitude.binding.at === binding.vertex
            ) {
              if (radius.medianEnd) {
                const median = names.line([binding.vertex, radius.medianEnd]);
                add(`${measured}=\\tfrac23 ${median}=\\tfrac23\\cdot\\dfrac{${sideValue}\\sqrt{3}}{2}=${value}`);
              } else {
                add(`${measured}=\\dfrac{${sideName}\\sqrt{3}}{3}=\\dfrac{${sideValue}\\sqrt{3}}{3}=${value}`);
              }
              continue;
            }
            if (pairedOctahedronRadii && octahedronRadii.some((reading) => reading.owner === owner)) {
              if (owner === octahedronRadii[0].owner) {
                const other = octahedron!.poles.find((pole) => pole !== binding.vertex)!;
                const both = names.line([other, binding.centre]);
                add(`${measured}=${both}=\\dfrac{${sideName}\\sqrt{2}}{2}=${value}`);
              }
              continue;
            }
            const ordered = axial && [...inferences.keys()];
            if (axial?.radii.includes(owner) && ordered && ordered.indexOf(axial.diagonalOwner) < ordered.indexOf(owner)) {
              const diagonal = names.line(canonicalLine(axial.diagonal.segment));
              const substitution = dividedSubstitutionTex(rootValue(axial.diagonal.value).tex, '2');
              const [first, second] = [...axial.radii].sort((x, y) => ordered.indexOf(x) - ordered.indexOf(y));
              const other = inferences.get(owner === first ? second : first)?.binding;
              if (other?.kind !== 'regular.radius') throw new UnsupportedDisplay('The paired radius has no checked vertex');
              const companion = names.line(canonicalLine([other.vertex, axial.centre]));
              if (node.owners.includes(first) && node.owners.includes(second)) {
                if (owner === first) add(`${measured}=${companion}=\\dfrac{${diagonal}}{2}=${substitution}=${value}`);
              } else if (owner === first) add(`${measured}=\\dfrac{${diagonal}}{2}=${substitution}=${value}`);
              else add(`${measured}=${companion}=\\dfrac{${diagonal}}{2}=${value}`);
              continue;
            }
            if (
              binding.cycle.length === 4 &&
              (!binding.sideMidpoint || midline) &&
              !assertion.claim.segment.includes(binding.sideMidpoint ?? '')
            ) {
              const substitution = dividedSubstitutionTex(`${sideValue}\\sqrt{2}`, '2');
              add(`${sideName}=${rootValue(side.value).tex}`);
              add(`${measured}=\\dfrac{${sideName}\\sqrt{2}}{2}=${substitution}=${value}`);
              continue;
            }
            if (midline && binding.sideMidpoint && assertion.claim.segment.includes(binding.sideMidpoint)) {
              const base = names.line(midline.side);
              const equalSides = base === sideName ? '' : `=\\dfrac{${sideName}}{2}`;
              add(`${measured}=\\dfrac{${base}}{2}${equalSides}=${dividedSubstitutionTex(rootValue(side.value).tex, '2')}=${value}`);
              continue;
            }
            if (median && binding.sideMidpoint && assertion.claim.segment.includes(binding.sideMidpoint)) {
              const substitution = dividedSubstitutionTex(`${sideValue}\\sqrt{3}`, '6');
              add(
                `${measured}=\\dfrac{${names.line([median, binding.sideMidpoint])}}{3}=\\dfrac{${sideName}\\sqrt{3}}{6}=${substitution}=${value}`,
              );
              continue;
            }
          }
          const exterior = sectionTraceSpans.get(owner);
          if (
            exterior &&
            assertion.claim.kind === 'length-sq' &&
            stableKey(canonicalLine(assertion.claim.segment)) === stableKey(canonicalLine(exterior.measured.segment))
          ) {
            const { line } = pointNames(activeNaming);
            add(
              `${line([exterior.outside, exterior.point])}=${line([exterior.outside, exterior.near])}+${line([exterior.near, exterior.point])}=${rootValue(exterior.firstSquared).tex}+${rootValue(exterior.secondSquared).tex}=${rootValue(assertion.claim.value).tex}`,
            );
            continue;
          }
          if (metric?.kind === 'metric.division-length' && assertion.reading === 'positive-root' && assertion.claim.kind === 'length-sq') {
            if (rootInference?.binding.kind === 'section.area-goal' && ownerInference) {
              const { line } = pointNames(activeNaming);
              const leg = exteriorTraceLeg(ownerInference, inferences, assertion.claim);
              if (leg && radEq(leg.factor, RAD_ONE)) {
                add(`${line(assertion.claim.segment)}=${line(leg.reference.segment)}=${rootValue(assertion.claim.value).tex}`);
                continue;
              }
            }
            const base = midpointBase(inferences.get(owner)!);
            if (base) {
              const names = pointNames(activeNaming);
              const halves = ownerAssertions.flatMap(({ claim }) => (claim.kind === 'length-sq' ? [names.line(claim.segment)] : []));
              const substituted = dividedSubstitutionTex(rootValue(base.value).tex, '2');
              const tail = `=\\dfrac{${names.line(base.segment)}}{2}=${substituted}=${rootValue(assertion.claim.value).tex}`;
              const together = halves.join('=') + tail;
              add(visibleLength(together) <= ROW_WIDTH ? together : names.line(assertion.claim.segment) + tail);
              continue;
            }
          }
          if (assertion.claim.kind === 'angle') {
            const names = pointNames(activeNaming);
            const base = baseAngle(evidenceKey(assertion.evidence)),
              linear = base === evidenceKey(assertion.evidence) ? undefined : byEvidence.get(base);
            // The dihedral angle is its linear angle: φ = ∠(CAB, ABS) = ∠OHS.
            const inference = inferences.get(owner)!;
            const binding = inference.binding;
            const foot = projectionFoot(inference, inferences);
            const projected =
              (binding.kind === 'angle.line-plane-distance' || binding.kind === 'angle.line-plane-projection') &&
              foot &&
              foot !== binding.at &&
              foot !== binding.far
                ? names.polygon([binding.far, binding.at, foot])
                : undefined;
            if (binding.kind === 'angle.line-plane-section' && !rightTriangleReductionTogether)
              add(`${names.line([binding.at, binding.along])}=(${names.plane(binding.section)})\\cap(${names.plane(binding.plane)})`);
            const normalAngle =
              binding.kind === 'angle.line-plane-normal' && inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
            const complement = normalAngle && normalAngle.kind === 'angle' ? `=90^\\circ-${names.angle(normalAngle.target)}` : '';
            const equal = projected
              ? `=\\angle ${projected}`
              : linear?.claim.kind === 'angle'
                ? `=${names.angle(linear.claim.target)}`
                : complement;
            // Only the angle of the question is given a letter; any other is written by its points where it is used.
            const definition = isRoot(assertion.evidence) ? `\\varphi=${names.angle(assertion.claim.target)}${equal}` : undefined;
            if (
              ruleOf.get(owner)?.rule === 'angle.line-plane-parallel' &&
              (assertion.expression === undefined || expressions.get(assertion.expression)?.kind === 'quantity')
            ) {
              const degrees = quantity(assertion, 'degrees');
              add(`${definition ?? degrees.symbol}=${degrees.value}`);
              continue;
            }
            if (binding.kind === 'angle.equilateral' || binding.kind === 'angle.equilateral-median') {
              const degrees = quantity(assertion, 'degrees');
              const half = binding.kind === 'angle.equilateral-median' ? '\\dfrac{60^\\circ}{2}=' : '';
              add(`${definition ?? degrees.symbol}=${half}${degrees.value}`);
              continue;
            }
            if (binding.kind === 'angle.lines') {
              const ray = inference.premises.find(({ claim }) => claim.kind === 'angle');
              const source = ray && inferences.get(ray.evidence.app)?.rule;
              if (
                ray?.claim.kind === 'angle' &&
                ray.claim.value.cosSign >= 0 &&
                (source === 'angle.equilateral' || source === 'angle.equilateral-median' || source === 'regular.central-angle')
              ) {
                const degrees = quantity(assertion, 'degrees');
                add(`${definition ?? degrees.symbol}=${names.angle(ray.claim.target)}=${degrees.value}`);
                continue;
              }
              if (
                definition &&
                ray?.claim.kind === 'angle' &&
                ray.claim.value.cosSign < 0 &&
                (source === 'angle.cosine' || source === 'angle.isosceles-apex')
              ) {
                const theta = names.angle(ray.claim.target);
                const cosine = quantity(assertion, 'cosine');
                add(`${definition}=180^\\circ-${theta}`);
                add(`${cosine.symbol}=-\\cos${theta}=${cosine.value}`);
                add(`\\varphi=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
                continue;
              }
            }
            if (definition && !rightTriangleReductionTogether && !dihedralTangentTogether && !pyramidAltitude && !dihedralOpening)
              add(definition);
            if (
              binding.kind === 'angle.line-plane-distance' &&
              definition &&
              assertion.reading === 'angle' &&
              assertion.claim.value.cosSign > 0 &&
              parallelRelation(
                inference.premises.map(({ claim }) => claim),
                binding.line,
                [binding.at, binding.far],
              )
            ) {
              const height = inference.premises.at(-2)?.claim;
              const slant = inference.premises.at(-1)?.claim;
              if (height?.kind !== 'distance-sq' || slant?.kind !== 'length-sq')
                throw new UnsupportedDisplay('The line–plane sine needs its checked distance and slant');
              const sine = rootValue(radSub(RAD_ONE, assertion.claim.value.cosSquared));
              const numerator =
                projected && foot ? names.line([binding.far, foot]) : `d(${names.tex(height.point)},${names.plane(height.plane, true)})`;
              const substitution = dividedSubstitutionTex(rootValue(height.value).tex, rootValue(slant.value).tex);
              add(`\\sin\\varphi=\\dfrac{${numerator}}{${names.line(slant.segment)}}=${substitution}=${sine.tex}`);
              for (const line of conversionLines('arcsin', sine)) add(line);
              add(`\\varphi=${angleFromValue('arcsin', sine).tex}`);
              continue;
            }
            if (
              binding.kind === 'angle.cosine' &&
              (assertion.claim.value.cosSign < 0 ||
                rootInference?.binding.kind === 'angle.linear-dihedral' ||
                rootInference?.binding.kind === 'angle.dihedral-realization')
            ) {
              // State the signed cosine and keep the symbolic formula separate from its substitution.
              const [u, v, w] = inference.premises.map(({ claim }) => claim);
              if (u?.kind !== 'length-sq' || v?.kind !== 'length-sq' || w?.kind !== 'length-sq')
                throw new UnsupportedDisplay('The cosine rule needs its three measured sides');
              const [x, y, z] = [u, v, w].map(({ segment }) => names.line(segment));
              const cosine = quantity(assertion, 'cosine');
              const formula = `\\dfrac{${x}^2+${y}^2-${z}^2}{2\\cdot ${x}\\cdot ${y}}`;
              if (!axial) add(`${cosine.symbol}=${formula}`);
              const factors = radEq(u.value, v.value)
                ? [valueInContextTex(u.value, 'factor')]
                : [u, v].map(({ value }) => valueInContextTex(rootValue(value), 'factor'));
              const substitution = quotientSubstitutionTex(
                [substitutedTerm(u.value), substitutedTerm(v.value), substitutedTerm(w.value, radNeg(RAD_ONE))],
                ['2', ...factors],
              );
              add(`${cosine.symbol}=${axial ? `${formula}=` : ''}${substitution}=${cosine.value}`);
              angleConclusion(assertion);
              continue;
            }
            if (
              definition &&
              linear?.claim.kind === 'angle' &&
              assertion.claim.value.cosSign < 0 &&
              inferences.get(linear.evidence.app)?.rule === 'angle.cosine'
            ) {
              angleConclusion(assertion);
              continue;
            }
            // Use the legs in the checked triangle before transferring its acute angle to the target.
            const reading = legTangent?.path.get(owner);
            if (legTangent && reading && reading.output === assertion.evidence.output) {
              if (
                (rightTriangleReductionTogether || rightTriangleReduction?.binding.kind === 'angle.line-plane-projection') &&
                isRoot(assertion.evidence)
              ) {
                add(`\\varphi=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
                continue;
              }
              if ((dihedralTangentTogether || dihedralOpening) && owner !== legTangent.producer) {
                if (isRoot(assertion.evidence))
                  add(`\\varphi=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
                continue;
              }
              const { opposite, adjacent, hypotenuse } = legTangent;
              const { reciprocal, tangent } = reading;
              const leg = names.line(adjacent.segment);
              const height = names.line(opposite.segment);
              if (hypotenuse && owner === legTangent.producer) {
                add(
                  `${leg}=\\sqrt{${names.line(hypotenuse.segment)}^2-${height}^2}=\\sqrt{${radToTex(hypotenuse.squared)}-${valueInContextTex(opposite.squared, 'subtrahend')}}=${rootValue(adjacent.squared).tex}`,
                );
              }
              if (dihedralTangentTogether) {
                const target = byEvidence.get(evidenceKey(rootEvidence!))?.claim;
                if (target?.kind === 'angle') {
                  const ray = sameRay
                    ? [sameRay.goal.second, sameRay.at, sameRay.goal.first]
                    : [commonOrigin.first, commonOrigin.firstFoot, commonOrigin.second];
                  add(`\\varphi=${names.angle(target.target)}=\\angle ${names.polygon(ray)}`);
                }
              }
              const symbol =
                ((rightTriangleReductionTogether || pyramidAltitude || dihedralOpening) && owner === legTangent.producer) ||
                dihedralTangentTogether
                  ? '\\varphi'
                  : angleSymbol(evidenceKey(assertion.evidence))!;
              const ratio = [`\\operatorname{tg}${symbol}`, reciprocal ? `\\dfrac{${leg}}{${height}}` : `\\dfrac{${height}}{${leg}}`];
              if (owner === legTangent.producer)
                ratio.push(dividedSubstitutionTex(rootValue(opposite.squared).tex, rootValue(adjacent.squared).tex));
              ratio.push(radToTex(tangent));
              add([...new Set(ratio)].join('='));
              if (assertion.reading === 'angle')
                add(`${symbol}=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
              continue;
            }
          }
          if (assertion.claim.kind === 'length-sq' && ownerInference?.binding.kind === 'square.midpoint-radius') {
            const side = ownerInference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
            if (side?.kind === 'length-sq') {
              const names = pointNames(activeNaming);
              const radius = names.line([ownerInference.binding.centre, ownerInference.binding.midpoint]);
              const numerical = dividedSubstitutionTex(rootValue(side.value).tex, '2');
              add(`${radius}=\\dfrac{${names.line(side.segment)}}{2}=${numerical}=${rootValue(assertion.claim.value).tex}`);
              continue;
            }
          }
          if (assertion.claim.kind === 'length-sq' && ownerInference) {
            const diagonal = equalHalfDiagonal(ownerInference);
            if (diagonal && radEq(diagonal.length.value, assertion.claim.value)) {
              const { line } = pointNames(activeNaming);
              add(`${line(diagonal.segment)}=${line(diagonal.length.segment)}=${rootValue(assertion.claim.value).tex}`);
              continue;
            }
          }
          // Perpendicular lines give their right angle directly.
          if (
            assertion.claim.kind === 'angle' &&
            radIsZero(assertion.claim.value.cosSquared) &&
            (assertion.expression === undefined || expressions.get(assertion.expression)?.kind === 'quantity')
          ) {
            const degrees = quantity(assertion, 'degrees');
            add(`${degrees.symbol}=${degrees.value}`);
            continue;
          }
          // An acute angle is stated by its cosine, not by the square of it: cos ∠OHS = HO : √(SO² + HO²) = √2/2.
          if (
            assertion.claim.kind === 'angle' &&
            assertion.claim.value.cosSign > 0 &&
            assertion.expression !== undefined &&
            (assertion.reading === 'cos-squared' || assertion.reading === 'angle')
          ) {
            const cosine = quantity(assertion, 'cosine'),
              symbolic = rootView(assertion.expression, 'symbol'),
              substituted = rootView(assertion.expression, 'substitution');
            if (symbolic && substituted) {
              const equality = [cosine.symbol, symbolic.tex, substituted.tex, cosine.value];
              for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
              add(equality.join('='));
              angleConclusion(assertion);
              continue;
            }
          }
          const formatted = quantity(assertion);
          const claim = assertion.claim;
          if (claim.kind === 'division' && exteriorSectionShare(claim.t)) {
            const { vector } = pointNames(activeNaming);
            add(`${vector([claim.a, claim.point])}=${formatted.symbol}\\cdot ${vector([claim.a, claim.b])}`);
          }
          if (isRoot(assertion.evidence) && assertion.claim.kind === 'tetra-volume-sq' && volumeChain) {
            const measure = rootDisplay(assertion);
            if (!measure) throw new UnsupportedDisplay('The volume chain needs a volume reading');
            const { polygon, line } = pointNames(activeNaming);
            if (equalVolumeShares) {
              const ratios = volumeChain.stages.map(({ short, full }) => `\\dfrac{${line(short)}}{${line(full)}}`);
              const whole = `V_{${polygon(volumeChain.original.tetra)}}`;
              add(`${ratios.join('=')}=${radToTex(equalVolumeShares)}`);
              add(`${measure.symbol}=${valueInContextTex(equalVolumeShares, 'power-base')}^3\\cdot ${whole}`);
              add(
                `${measure.symbol}=${valueInContextTex(equalVolumeShares, 'power-base')}^3\\cdot ${valueInContextTex(rootValue(volumeChain.original.value), 'factor')}=${measure.value}`,
              );
              continue;
            }
            volumeChain.stages.forEach(({ short, full, previous }, index) => {
              const next = volumeChain.stages[index + 1]?.previous;
              const nextVolume = next ? `V_{${polygon(next.tetra)}}` : measure.symbol;
              const previousVolume = `V_{${polygon(previous.tetra)}}`;
              const fixed = previous.tetra.filter((point) => point !== full[1]);
              add(
                `\\dfrac{${nextVolume}}{${previousVolume}}=\\dfrac{${line(short)}}{${line(full)}},\\quad \\text{${tr('основание {{0}}', [chainNames.plain(fixed)])}}`,
              );
            });
            const factors = volumeChain.stages.map(({ share }) => valueInContextTex(share, 'factor'));
            const whole = valueInContextTex(rootValue(volumeChain.original.value), 'factor');
            add(`${measure.symbol}=${factors.join('\\cdot ')}\\cdot ${whole}=${measure.value}`);
            continue;
          }
          if (isRoot(assertion.evidence) && assertion.claim.kind === 'distance-sq' && sharedComparison) {
            const measure = rootDisplay(assertion);
            if (!measure) throw new UnsupportedDisplay('The volume comparison needs a distance reading');
            const { line, polygon } = pointNames(activeNaming);
            const volume = byEvidence.get(evidenceKey(sharedComparison.volume))?.claim;
            if (volume?.kind !== 'tetra-volume-sq') throw new UnsupportedDisplay('The volume comparison needs the same tetrahedron');
            const { edge, leg, height, slant } = sharedComparison;
            const numerator = `${line(leg.segment)}\\cdot ${line(height.segment)}`;
            const denominator = line(slant.segment);
            const factor = `\\dfrac{${line(edge)}}{6}`;
            const numeric = (length: typeof leg) => valueInContextTex(rootValue(length.value), 'factor');
            sharedVolumeLines = [
              `${factor}\\cdot ${numerator}=V_{${polygon(volume.tetra)}}=${factor}\\cdot ${denominator}\\cdot ${measure.symbol}`,
              `${measure.symbol}=\\dfrac{${numerator}}{${denominator}}=\\dfrac{${numeric(leg)}\\cdot ${numeric(height)}}{${numeric(slant)}}=${measure.value}`,
            ];
            sharedVolumeLines.forEach(add);
            continue;
          }
          if (assertion.claim.kind === 'volume-ratio' && partReading?.rows) {
            for (const row of partReading.rows(formatted.symbol, formatted.value)) add(row);
            continue;
          }
          if (assertion.reading === 'surface-sum') {
            const sum = node.inferences.find((inference) => inference.owner === owner)?.surfaceSum;
            if (!sum || evidenceKey(sum.conclusion) !== evidenceKey(assertion.evidence))
              throw new UnsupportedDisplay('The surface sum has no original exterior-face operands');
            const groups = new Map<string, { symbol: string; value: string; count: number }>();
            for (const operand of sum.operands) {
              if (owner === lateral?.sum && lateral.sides.has(factKey({ kind: 'convex-polygon', cycle: operand.claim.cycle }))) {
                if (!groups.has('lateral')) {
                  const total = rootSumValue([{ coefficient: rat(lateral.count), radicand: operand.claim.value }]);
                  groups.set('lateral', { symbol: lateralSymbol(), value: total.tex, count: 1 });
                }
                continue;
              }
              const key = stableKey(operand.claim.value),
                previous = groups.get(key);
              if (previous) previous.count++;
              else
                groups.set(key, {
                  symbol: `S_{${pointNames(activeNaming).polygon(operand.claim.cycle)}}`,
                  value: rootValue(operand.claim.value).tex,
                  count: 1,
                });
            }
            let serial = 0;
            let terms = [...groups.values()].map((term) => ({
              symbol: term.count === 1 ? term.symbol : `${term.count}\\cdot ${term.symbol}`,
              value: term.count === 1 ? term.value : `${term.count}\\cdot ${group(valueView(term.value), 2)}`,
            }));
            while (terms.length > 2) {
              const [first, second, ...rest] = terms;
              let alias: string;
              do alias = `s_{${++serial}}`;
              while (reserved.has(alias));
              add(`${alias}=${first.symbol}+${second.symbol}=${first.value}+${second.value}`);
              terms = [{ symbol: alias, value: alias }, ...rest];
            }
            add(`${formatted.symbol}=${terms.map((term) => term.symbol).join('+')}`);
            add(`${formatted.symbol}=${terms.map((term) => term.value).join('+')}`);
          }
          if (ownerInference?.binding.kind === 'area.projected-right-triangle' && assertion.claim.kind === 'triangle-area-sq') {
            const { line } = pointNames(activeNaming);
            const b = ownerInference.binding;
            const [a, c] = b.triangle.filter((point) => point !== b.vertex);
            const base = line([a, c]),
              height = line([b.vertex, b.foot]),
              projected = line([b.projection, b.foot]),
              rise = line([b.vertex, b.projection]);
            const measures = projectedRightTriangleMeasures(ownerInference, assertion.claim.value);
            const area = rootDisplay(assertion);
            if (assertion.expression !== undefined && measures && area) {
              const factor = (value: Rad) => valueInContextTex(value, 'factor');
              const squared = (value: Rad) => valueInContextTex(value, 'power-base') + '^2';
              const calculations = [
                [
                  projected,
                  dividedSubstitutionTex(line([b.projection, a]) + '\\cdot ' + line([b.projection, c]), base),
                  dividedSubstitutionTex(factor(measures.firstLeg) + '\\cdot ' + factor(measures.secondLeg), radToTex(measures.base)),
                  radToTex(measures.projected),
                ],
                [
                  height,
                  '\\sqrt{' + rise + '^2+' + projected + '^2}',
                  '\\sqrt{' + squared(measures.rise) + '+' + squared(measures.projected) + '}',
                  radToTex(measures.height),
                ],
                [
                  area.symbol,
                  dividedSubstitutionTex(base + '\\cdot ' + height, '2'),
                  dividedSubstitutionTex(factor(measures.base) + '\\cdot ' + factor(measures.height), '2'),
                  radToTex(measures.area),
                ],
              ];
              const rows = calculations.flatMap(([label, formula, substitution, result]) => {
                const chain = [...new Set([label, formula, substitution, result])].join('=');
                return visibleLength(chain) <= ROW_WIDTH
                  ? [chain]
                  : [label + '=' + formula, [...new Set([label, substitution, result])].join('=')];
              });
              if (rows.every((row) => visibleLength(row) <= ROW_WIDTH)) {
                rows.forEach(add);
                continue;
              }
            }
            add(`${height}^2=${rise}^2+${projected}^2`);
            add(`${base}\\cdot ${projected}=${line([b.projection, a])}\\cdot ${line([b.projection, c])}`);
            add(`4${formatted.symbol}=(${base}\\cdot ${height})^2`);
          }
          if (ownerInference?.binding.kind === 'section.area-trapezoid-strip' && assertion.claim.kind === 'polygon-area-sq') {
            const { bases, parts, transversal } = ownerInference.binding;
            const { line, polygon } = pointNames(activeNaming);
            const area = (cycle: readonly string[]) => `S_{${polygon(printedContour(cycle))}}`;
            const height = (at: number) => `h_{${at + 1}}`;
            parts.forEach((part, at) => add(`${area(part)}=\\dfrac{${line(bases[2 * at])}+${line(bases[1])}}{2}${height(at)}`));
            add(`${height(0)}+${height(1)}=${line(transversal)}`);
            add(`${area(assertion.claim.cycle)}=${parts.map(area).join('+')}`);
          }
          // Products and quotients of geometric measures are read in the original units.
          if (
            assertion.expression !== undefined &&
            (/^(triangle-area|polygon-area|section-area|tetra-volume|solid-volume|polyhedron-volume)-sq$/.test(assertion.claim.kind) ||
              (assertion.claim.kind === 'length-sq' &&
                (ownerInference?.binding.kind === 'metric.right-triangle-altitude' ||
                  ownerInference?.binding.kind === 'metric.right-triangle-offset-altitude' ||
                  ownerInference?.binding.kind === 'metric.altitude-sine')) ||
              (assertion.claim.kind === 'distance-sq' &&
                (ownerInference?.binding.kind === 'distance.from-volume' || ownerInference?.binding.kind === 'distance.equal-transfer')))
          ) {
            const measure = rootDisplay(assertion),
              measureExpression = ownerInference?.binding.kind === 'metric.altitude-sine' ? rootView : measureView,
              symbolic = measureExpression(assertion.expression, 'symbol'),
              substituted = measureExpression(assertion.expression, 'substitution');
            if (measure && symbolic && substituted && !wide(symbolic) && !wide(substituted, true)) {
              const binding = ownerInference?.binding;
              if (ownerInference && binding?.kind === 'metric.right-triangle-altitude') {
                const { line } = pointNames(activeNaming);
                const projected = equalProjectedAltitude(ownerInference, rootInference, inferences.values());
                if (projected?.derives(assertion.claim)) {
                  const hypotenuse = rootValue(projected.hypotenuse.value).tex;
                  add(
                    [...new Set([measure.symbol, `\\dfrac{${line(projected.base)}}{2}`, `\\dfrac{${hypotenuse}}{2}`, measure.value])].join(
                      '=',
                    ),
                  );
                  continue;
                }
                add(
                  line([binding.at, binding.a]) +
                    '\\cdot ' +
                    line([binding.at, binding.b]) +
                    '=' +
                    line([binding.a, binding.b]) +
                    '\\cdot ' +
                    line([binding.at, binding.foot]),
                );
              }
              const proportional = ownerInference && equalAreaVolumeHeight(ownerInference, inferences);
              if (proportional) {
                const { line } = pointNames(activeNaming);
                const { scale, height } = proportional;
                const ratio = `\\dfrac{${line(scale.short)}}{${line(scale.full)}}`;
                add(`${measure.symbol}=${symbolic.tex}=${ratio}\\cdot ${line(height.segment)}`);
                add(
                  `${measure.symbol}=${valueInContextTex(scale.share, 'factor')}\\cdot ${valueInContextTex(rootValue(height.value), 'factor')}=${measure.value}`,
                );
                continue;
              }
              const tail = [...new Set([symbolic.tex, substituted.tex, measure.value])].filter((term) => term !== measure.symbol).join('=');
              const row = `${measure.symbol}=${tail}`;
              if (visibleLength(row) <= 100) {
                // Equal areas (the faces of a prism) share a row as long as it fits: S₁ = S₂ = S₃ = S = 6.
                const same = equalAreas.get(tail);
                if (same && visibleLength(`${[...same.symbols, measure.symbol].join('=')}=${tail}`) <= ROW_WIDTH) {
                  if (!same.symbols.includes(measure.symbol)) same.symbols.push(measure.symbol);
                  lines[same.index] = `${same.symbols.join('=')}=${tail}`;
                } else {
                  equalAreas.set(tail, { index: lines.includes(row) ? lines.indexOf(row) : lines.length, symbols: [measure.symbol] });
                  add(row);
                }
                continue;
              }
            }
          }
          const namedHeight =
            ownerInference && assertion.claim.kind === 'length-sq'
              ? namedIsoscelesHeight(ownerInference, assertion.claim, pointNames(activeNaming).line)
              : undefined;
          if (namedHeight && namedHeight.every((row) => visibleLength(row) <= ROW_WIDTH)) {
            namedHeight.forEach(add);
            continue;
          }
          if (
            ownerInference?.binding.kind === 'length.cosine' &&
            assertion.claim.kind === 'length-sq' &&
            rootInference?.binding.kind === 'section.area-goal'
          ) {
            const corner = [...inferences.values()].find(
              (inference) =>
                inference.binding.kind === 'metric.pythagoras-converse' &&
                inference.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)),
            );
            const cosine = corner && adjacentCosineReading(ownerInference, corner, assertion.claim, pointNames(activeNaming));
            if (cosine?.every((row) => visibleLength(row) <= ROW_WIDTH)) {
              cosine.forEach(add);
              continue;
            }
          }
          // A long sum is wrapped between its terms and a long sum over a whole number is multiplied out; neither is abbreviated.
          let written = false,
            rootStated = false;
          if (assertion.expression !== undefined) {
            // A formula too long for a row is written in letters (a, b, c; m, n) defined in a row before it.
            if (wide(expressionView(assertion.expression, 'symbol')) || wide(expressionView(assertion.expression, 'substitution'), true)) {
              const offered = letterize(assertion.expression);
              if (offered) {
                activeLetters = offered.letters;
                if (fitsInLetters(assertion.expression)) add(offered.definition);
                else activeLetters = undefined;
              }
            }
            lowerExpression(assertion.expression);
            const symbolic = expressionView(assertion.expression, 'symbol'),
              substituted = expressionView(assertion.expression, 'substitution');
            const lift = lifted(assertion.expression);
            // Write the multiplied form, its numeric substitution and the squared result in separate rows.
            const liftedViews =
              activeLetters && lift && wide(symbolic)
                ? ([expressionView(lift.numerator, 'symbol'), expressionView(lift.numerator, 'substitution')] as const)
                : undefined;
            if (liftedViews && lift) {
              const lhs = `${lift.divisor}\\cdot ${formatted.symbol}`;
              add(`${lhs}=${liftedViews[0].tex}`);
              const rows = wide(liftedViews[1], true) ? wrapRows(liftedViews[1]) : undefined;
              add(rows ? aligned(lhs, rows, `=${lift.total}`) : `${lhs}=${liftedViews[1].tex}=${lift.total}`);
              add(`${formatted.symbol}=${group(valueView(lift.total), 2, true)}:${lift.divisor}=${formatted.value}`);
              written = true;
            } else if (wide(symbolic) || wide(substituted, true)) {
              if (lift && wrappable(lift.numerator)) {
                const lhs = `${lift.divisor}\\cdot ${formatted.symbol}`;
                add(aligned(lhs, wrapRows(expressionView(lift.numerator, 'symbol'))!));
                add(aligned(lhs, wrapRows(expressionView(lift.numerator, 'substitution'))!, `=${lift.total}`));
                add(`${formatted.symbol}=${group(valueView(lift.total), 2, true)}:${lift.divisor}=${formatted.value}`);
                written = true;
              } else if (wrapRows(symbolic) && wrapRows(substituted)) {
                add(aligned(formatted.symbol, wrapRows(symbolic)!));
                add(aligned(formatted.symbol, wrapRows(substituted)!, `=${formatted.value}`));
                written = true;
              }
            }
          }
          if (!written) {
            const equality = [formatted.symbol];
            if (assertion.expression !== undefined) {
              const symbolic = expression(assertion.expression, 'symbol');
              if (symbolic !== formatted.symbol) equality.push(symbolic);
              const substituted = expression(assertion.expression, 'substitution');
              if (substituted !== formatted.value && substituted !== symbolic) equality.push(substituted);
            }
            equality.push(formatted.value);
            for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
            // A chain of squares that ends in a rational square is the chain of the measures: d = OH = 12/5, not d² = OH² = 144/25.
            const root = isRootSquare(assertion) ? rootDisplay(assertion) : undefined;
            const measures = equality.slice(1, -1).map((term) => /^\\left\((.*)\\right\)\^2$/.exec(term)?.[1]);
            if (root && !root.value.includes('\\sqrt') && equality.length > 2 && measures.every(Boolean)) {
              equality.splice(0, equality.length, root.symbol, ...(measures as string[]), root.value);
              for (let at = equality.length - 1; at > 0; at--) if (equality[at] === equality[at - 1]) equality.splice(at, 1);
              rootStated = true;
            }
            const commonKey =
              assertion.expression !== undefined && assertion.claim.kind === 'length-sq'
                ? stableKey([assertion.expression, assertion.reading, assertion.claim.kind])
                : undefined;
            const common = commonKey && commonComputations.get(commonKey);
            // A length found as a square is stated as a length in the same row: AC² = 16 + 16 = 32, AC = 4√2.
            const areaForHeight =
              assertion.claim.kind === 'triangle-area-sq' &&
              ownerInference?.binding.kind === 'area.heron' &&
              rootInference?.binding.kind === 'distance.from-volume' &&
              rootInference.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence));
            const squaredForCosine =
              assertion.claim.kind === 'length-sq' &&
              ownerInference?.binding.kind === 'metric.pythagoras' &&
              rootInference?.binding.kind === 'angle.lines' &&
              (() => {
                const side = assertion.claim.segment;
                const consumers = [...inferences.values()].filter(({ premises }) =>
                  premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)),
                );
                return (
                  consumers.length > 0 &&
                  consumers.every(
                    ({ binding, owner }) =>
                      binding.kind === 'angle.right-ratio' &&
                      owner !== legTangent?.producer &&
                      side.includes(binding.right) &&
                      !side.includes(binding.at),
                  )
                );
              })();
            const lengthRoot =
              !rootStated &&
              !squaredForCosine &&
              (assertion.claim.kind === 'length-sq' || areaForHeight) &&
              assertion.reading === 'squared' &&
              !isRootSquare(assertion)
                ? rootDisplay(assertion)
                : undefined;
            const commonRow = (symbols: readonly string[], tail: string, roots: readonly string[], rootValue?: string) =>
              `${symbols.join('=')}=${tail}${rootValue ? `,\\quad ${roots.join('=')}=${rootValue}` : ''}`;
            if (common && common.symbols.length < 3) {
              if (!common.symbols.includes(formatted.symbol)) common.symbols.push(formatted.symbol);
              if (lengthRoot && !common.roots.includes(lengthRoot.symbol)) common.roots.push(lengthRoot.symbol);
              lines[common.index] = commonRow(common.symbols, common.tail, common.roots, common.rootValue);
            } else {
              const { vector } = pointNames(activeNaming);
              const vectorEquality =
                claim.kind === 'directed-scale' ? `${vector(claim.first)}=${formatted.value}\\cdot ${vector(claim.second)},\\quad ` : '';
              const suffix = lengthRoot ? `,\\quad ${lengthRoot.symbol}=${lengthRoot.value}` : '';
              const row = vectorEquality + equality.join('=') + suffix,
                existing = lines.indexOf(row),
                index = existing < 0 ? lines.length : existing;
              // A chain wider than a row continues on the next: the formula on its own, then the computation of its value.
              // It stays one row when the step would otherwise pass the rows a step may print.
              const split = !vectorEquality && equality.length >= 3 && visibleLength(row) > ROW_WIDTH;
              if (split) {
                const rest = [equality[0], ...equality.slice(2)];
                const tail =
                  visibleLength(rest.join('=') + suffix) > ROW_WIDTH && rest.length >= 3
                    ? [`${rest[0]}=${rest[1]}`, `${rest[0]}=${rest.slice(2).join('=')}${suffix}`]
                    : [rest.join('=') + suffix];
                splittable.set(row, [`${equality[0]}=${equality[1]}`, ...tail]);
              }
              add(row);
              if (commonKey)
                commonComputations.set(commonKey, {
                  index,
                  symbols: [formatted.symbol],
                  tail: equality.slice(1).join('='),
                  roots: lengthRoot ? [lengthRoot.symbol] : [],
                  ...(lengthRoot ? { rootValue: lengthRoot.value } : {}),
                });
            }
          }
          if (isRootSquare(assertion) && !rootStated) {
            // The answer is the quantity, not its square.
            // A root that is a whole or fractional number is stated as that number; a radical keeps its square-root step.
            const root = rootDisplay(assertion);
            if (root)
              add(
                root.value.includes('\\sqrt')
                  ? [...new Set([root.symbol, `\\sqrt{${formatted.value}}`, root.value])].join('=')
                  : `${root.symbol}=${root.value}`,
              );
          }
          if (
            ownerInference?.binding.kind === 'metric.foot-line-lengths' &&
            assertion.claim.kind === 'division' &&
            assertion.expression !== undefined
          ) {
            // Use the already derived signed projection share as an operand of the height.
            aliasNames.set(assertion.expression, formatted.symbol);
            retainedAliases.add(assertion.expression);
          }
          angleConclusion(assertion);
        }
      } catch (error) {
        if (!(error instanceof UnsupportedDisplay)) throw error;
        obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
      }
    }
    if (projectedDihedral && owner === dihedralOpening) {
      dihedralOpeningAt = lines.length;
      lines.push('', '');
    }
  }
  if (projectedDihedral && dihedralOpeningAt !== undefined) {
    // The opening reads several applications' facts. Its rows belong at the checked anchor,
    // but the shared paragraph context becomes available after all its applications have been visited.
    const names = pointNames(naming);
    const { edge, first, second, firstSide, secondSide } = projectedDihedral.target;
    const rays = [firstSide, projectedDihedral.at, secondSide] as const;
    lines[dihedralOpeningAt] = `${names.line(edge)}=${names.plane(first, true)}\\cap${names.plane(second, true)}`;
    lines[dihedralOpeningAt + 1] = `\\varphi=${names.angle({ kind: 'planes', first, second })}=\\angle ${names.polygon(rays)}`;
    reductions.push(tr('Острый угол между этими лучами равен углу между плоскостями.'));
  }
  // A packed paragraph may not own its hidden premise producer. Its checked relational witness still
  // belongs on the board where the theorem first consumes it, rather than disappearing at that boundary.
  activeNaming = naming;
  const externalStart = lines.length;
  for (const assertion of byEvidence.values()) {
    if (
      !supporting.has(evidenceKey(assertion.evidence)) ||
      node.owners.includes(assertion.evidence.app) ||
      namedCarrierMembership(assertion.claim, perpendicularCarrier)
    )
      continue;
    try {
      predicate(assertion);
      const goal = conciseGoal(assertion.claim, pointNames(activeNaming));
      const explainedNormal =
        assertion.claim.kind === 'line-perp-plane' &&
        rootInference?.binding.kind === 'section.kind-goal' &&
        rootInference.binding.value === 'rectangle' &&
        node.inferences.some(
          ({ binding, premises }) =>
            binding.kind === 'perpendicular.plane-direction' &&
            premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(assertion.evidence)),
        );
      if (goal && !explainedNormal) notes.push(goal);
    } catch (error) {
      if (!(error instanceof UnsupportedDisplay)) throw error;
      obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
    }
  }
  const singleMemberships = new Map<string, { readonly index: number; readonly carriers: string[] }>();
  for (const row of incidenceRows.values()) {
    if (row.relation !== '\\in' || row.members.length !== 1) continue;
    const member = row.members[0],
      previous = singleMemberships.get(member);
    if (!previous) singleMemberships.set(member, { index: row.index, carriers: [row.carrier] });
    else {
      if (!previous.carriers.includes(row.carrier)) previous.carriers.push(row.carrier);
      lines[previous.index] = `${member}\\in ${previous.carriers.join('\\cap ')}`;
      lines[row.index] = '';
    }
  }
  if (lines.length > externalStart) lines.unshift(...lines.splice(externalStart));
  for (const [row, parts] of footLineRows) {
    const position = lines.indexOf(row);
    if (position < 0) continue;
    // The combined declaration already states both checked properties of the foot.
    for (const part of parts) {
      const repeated = lines.indexOf(part, position + 1);
      if (repeated >= 0) lines[repeated] = '';
    }
  }
  for (let index = lines.length - 1; index >= 0; index--) if (!lines[index]) lines.splice(index, 1);
  if (skewOpening) {
    // A paragraph may introduce a carrier itself. Read its display names only
    // after the individual application contexts have registered their points.
    const names = pointNames(naming);
    const { binding } = skewOpening;
    reductions.push(
      tr(
        skewOpening.verified
          ? 'Проекция {{0}} на ({{1}}) имеет направление {{2}}. Перпендикуляр к плоскости в точке пересечения проекции с {{3}} — общий. Найдём его длину как расстояние от {{4}} до ({{1}}).'
          : 'Проекция {{0}} на ({{1}}) имеет направление {{2}}. Проверим, что она пересекает {{3}}, и найдём длину общего перпендикуляра как расстояние от {{4}} до ({{1}}).',
        [
          names.plain(binding.second),
          names.plainPlane(binding.plane),
          names.plain(binding.carrier),
          names.plain(binding.first),
          names.plain([binding.point]),
        ],
      ),
    );
  }
  let printed = physicalRows(lines);
  for (let index = 0; index < lines.length; index++) {
    const parts = splittable.get(lines[index]);
    if (!parts || printed + parts.length - 1 > STEP_ROW_LIMIT) continue;
    printed += parts.length - 1;
    lines.splice(index, 1, ...parts);
    index += parts.length - 1;
  }
  if (!lines.length) {
    const names = pointNames(naming);
    for (const inference of node.inferences) {
      if (inference.binding.kind !== 'angle.planes' || !inference.binding.edge) continue;
      const linear = inference.premises.find(({ claim }) => claim.kind === 'angle');
      const binding = linear && inferences.get(linear.evidence.app)?.binding;
      if (
        linear?.claim.kind !== 'angle' ||
        linear.claim.value.cosSign <= 0 ||
        binding?.kind !== 'angle.linear-dihedral' ||
        binding.firstFoot !== binding.secondFoot
      )
        continue;
      const planes = inference.conclusions.map((ref) => byEvidence.get(evidenceKey(ref))?.claim).find((claim) => claim?.kind === 'angle');
      if (planes?.kind !== 'angle') continue;
      if (dihedralOpening && inference.owner === rootEvidence?.app)
        add(`\\varphi=${angleFromValue('arccos', rootValue(planes.value.cosSquared)).tex}`);
      else add(`${names.angle(planes.target)}=\\angle ${names.polygon([binding.first, binding.firstFoot, binding.second])}`);
    }
  }
  if (!lines.length && notes.length && uses.size) add(`\\{${[...uses].map((id) => escapeName(naming.point(id).name)).join(',')}\\}`);
  // Each auxiliary point is announced in words where the paragraph defines it.
  const announcements: string[] = [],
    introducedClaims: Claim[] = [],
    introducedPoints: string[] = [],
    introducedDefinitions: PointDefinition[] = [];
  const goalNames = {
    points: (ids: readonly string[]) => pointNames(naming).plain(ids),
    plane: (id: string) => {
      try {
        return `(${pointNames(naming).plainPlane(id)})`;
      } catch (error) {
        if (error instanceof UnsupportedDisplay) return undefined;
        throw error;
      }
    },
  };
  // A segment from a vertex to the midpoint of the opposite side is a median where the figure proves the triangle.
  const triangles = new Set<string>();
  for (const claim of checked.nodes.flatMap((entry) => [
    ...entry.assertions.map((assertion) => assertion.claim),
    ...entry.inferences.flatMap((inference) => inference.premises.map((premise) => premise.claim)),
  ])) {
    const corners =
      claim.kind === 'noncollinear' && 'triangle' in claim
        ? claim.triangle
        : (claim.kind === 'regular-polygon' || claim.kind === 'convex-polygon') && claim.cycle.length === 3
          ? claim.cycle
          : claim.kind === 'triangle-centroid'
            ? claim.triangle
            : undefined;
    if (corners) triangles.add([...corners].sort().join('\0'));
  }
  const medianOf = (claim: Claim, owner: string): readonly [string, string, string] | undefined => {
    if (claim.kind !== 'division') return undefined;
    const end = inferences.get(owner)?.definitions.find((entry) => entry.point === claim.b)?.definition;
    if (end?.kind !== 'midpoint' || claim.a === end.a || claim.a === end.b) return undefined;
    return triangles.has([claim.a, end.a, end.b].sort().join('\0')) ? [claim.a, end.a, end.b] : undefined;
  };
  for (const introduction of node.introductions) {
    const projectedMedian = rootInference?.binding;
    if (introduction === prismCircumcentre?.introduction) {
      announcements.push(
        tr('Обозначим через {{0}} центр окружности, описанной около основания {{1}}.', [
          goalNames.points([introduction.point]),
          goalNames.points(prismCircumcentre.claim.cycle),
        ]),
      );
      introducedClaims.push(prismCircumcentre.claim);
      introducedPoints.push(introduction.point);
      introducedDefinitions.push(introduction.definition);
      continue;
    }
    const meet = inferences.get(introduction.owner)?.binding;
    if (meet?.kind === 'construction.line-intersection') {
      const membership = traceMemberships.find(
        ({ binding }) =>
          binding.kind === 'section.parallel-membership' &&
          [meet.first, meet.second].some((line) => line.includes(binding.through) && line.includes(binding.point)),
      );
      const lead = membership && applicability(membership, pointNames(naming));
      if (lead) announcements.push(lead);
    }
    const conclusions = (inferences.get(introduction.owner)?.conclusions ?? []).map((ref) => byEvidence.get(evidenceKey(ref))?.claim);
    // The point's definition says what it is; a translated point has no claim of its own kind, and the translation is its meaning.
    const claim =
      conclusions.find((candidate) => !!candidate && introducedPoint(candidate) === introduction.point) ??
      (introduction.definition.kind === 'translation' ? conclusions.find((candidate) => !!candidate) : undefined);
    if (claim) {
      const exterior =
        claim.kind === 'division' &&
        [...exteriorAltitudes.values()].find((reading) => reading.foot === introduction.point && reading.division === introduction.owner);
      const reference = meet?.kind === 'construction.parallel-intersection' && containedTraceDirection(meet);
      const oppositeFace =
        meet?.kind === 'construction.parallel-intersection' &&
        rootInference?.binding.kind === 'section.kind-goal' &&
        rootInference.binding.value === 'parallelogram' &&
        inferences
          .get(introduction.owner)
          ?.premises.map(({ evidence }) => inferences.get(evidence.app)?.binding)
          .find((binding) => binding?.kind === 'section.plane-direction-transfer');
      const nativeFace = (plane: string) =>
        [...inferences.values()].find(({ binding }) => binding.kind === 'section.native-face' && binding.plane === plane)?.binding;
      const sourceFace = oppositeFace && nativeFace(oppositeFace.first);
      const targetFace = oppositeFace && nativeFace(oppositeFace.second);
      const distinctFaces =
        sourceFace &&
        sourceFace.kind === 'section.native-face' &&
        targetFace &&
        targetFace.kind === 'section.native-face' &&
        sourceFace.cycle.every((point) => !targetFace.cycle.includes(point));
      announcements.push(
        projectedMedian?.kind === 'pyramid.projected-median-length' &&
          introduction.point === projectedMedian.centre &&
          claim.kind === 'division'
          ? tr('Пусть {{0}} — центр равностороннего основания. Он делит медиану {{1}} в отношении 2 : 1 от вершины {{2}}.', [
              goalNames.points([projectedMedian.centre]),
              goalNames.points([projectedMedian.vertex, projectedMedian.midpoint]),
              goalNames.points([projectedMedian.vertex]),
            ])
          : exterior
            ? tr('Опустим из {{0}} перпендикуляр {{1}} на прямую {{2}}.', [
                goalNames.points([exterior.vertex]),
                goalNames.points([exterior.vertex, exterior.foot]),
                goalNames.points([exterior.near, exterior.far]),
              ])
            : meet?.kind === 'construction.parallel-intersection' && oppositeFace && distinctFaces
              ? tr(
                  'В ({{0}}), параллельной ({{1}}), проводим через {{2}} параллель к {{3}}. Её направление отлично от направления {{4}}, поэтому они пересекаются в {{5}}.',
                  [
                    pointNames(naming).plainPlane(oppositeFace.second),
                    pointNames(naming).plainPlane(oppositeFace.first),
                    goalNames.points([meet.through]),
                    goalNames.points(meet.direction),
                    goalNames.points(meet.carrier),
                    goalNames.points([meet.point]),
                  ],
                )
              : reference && meet?.kind === 'construction.parallel-intersection'
                ? tr(
                    'Так как {{0}} ∥ {{1}}, а {{1}} лежит в секущей плоскости, проводим в ней через {{2}} параллель к {{0}}. Она пересекает {{3}} в точке {{4}}.',
                    [
                      goalNames.points(meet.direction),
                      goalNames.points(reference),
                      goalNames.points([meet.through]),
                      goalNames.points(meet.carrier),
                      goalNames.points([meet.point]),
                    ],
                  )
                : schoolIntroduction(claim, introduction.point, goalNames, introduction.definition, medianOf(claim, introduction.owner)),
      );
      const skew = rootInference?.binding;
      if (
        claim.kind === 'division' &&
        skew?.kind === 'distance.lines-common-perpendicular' &&
        [skew.p, skew.q].includes(introduction.point)
      )
        announcements.push(tr('Проверим, даёт ли это деление общий перпендикуляр.'));
      introducedClaims.push(claim);
      introducedPoints.push(introduction.point);
      introducedDefinitions.push(introduction.definition);
    }
  }
  if (introducedClaims.length > 1 && introducedClaims.every((c) => c.kind === 'division')) {
    const construction = [...inferences.values()].find(
      ({ binding }) => binding.kind === 'section.parallel-edge-cuts' && introducedPoints.every((point) => binding.cycle.includes(point)),
    );
    const cut = construction?.binding;
    if (construction && cut?.kind === 'section.parallel-edge-cuts') {
      const names = pointNames(naming);
      const edges = trihedralCutEdges(cut);
      const ratio = (a: string, point: string, b: string) =>
        `\\dfrac{\\overline{${names.line([a, point])}}}{\\overline{${names.line([a, b])}}}`;
      const marks = introducedClaims
        .map((division) => {
          const at = cut.cycle.indexOf(division.point);
          const edge = edges[at];
          const share = division.a === edge[0] ? division.t : radSub(RAD_ONE, division.t);
          const written = `${ratio(division.a, division.point, division.b)}=${radToTex(division.t)}`;
          return { point: division.point, at, edge, share, written };
        })
        .sort((a, b) => a.at - b.at);
      if (marks.every((mark) => radEq(mark.share, marks[0].share))) {
        const anchor = construction.premises
          .map(({ claim }) => claim)
          .find((claim) => claim.kind === 'division' && claim.point === cut.cycle[0]);
        const ratioFromReference = [
          names.plain([cut.reference[0], cut.cycle[0]]),
          names.plain([cut.reference[0], cut.opposite[0]]),
          radToPlain(marks[0].share),
        ];
        const share =
          anchor?.kind === 'division' && anchor.b === cut.reference[0]
            ? tr('Поскольку {{3}}/{{4}} = {{5}}, доля от другого конца {{0}}/{{1}} = {{2}}.', [
                ...ratioFromReference,
                names.plain([anchor.a, anchor.point]),
                names.plain([anchor.a, anchor.b]),
                radToPlain(anchor.t),
              ])
            : tr('Берём долю {{0}}/{{1}} = {{2}}.', ratioFromReference);
        announcements.splice(
          0,
          announcements.length,
          share,
          tr('На рёбрах {{0}} отметим соответственно {{1}}, откладывая эту долю от первого конца каждого ребра.', [
            marks.map((mark) => names.plain(mark.edge)).join(', '),
            marks.map((mark) => names.plain([mark.point])).join(', '),
          ]),
        );
        // Pair the two certified ratios measured from the same vertex, in contour order.
        // Other assertions, including midpoint and reversed-share calculations, keep their own rows.
        const originals = marks.map((mark) => lines.indexOf(mark.written));
        if (originals.every((at) => at >= 0)) {
          const paired = new Map<string, string[]>();
          for (const mark of marks) {
            const [a, b] = mark.edge;
            const ratios = paired.get(a) ?? [];
            ratios.push(ratio(a, mark.point, b));
            paired.set(a, ratios);
          }
          for (const at of [...originals].sort((a, b) => b - a)) lines.splice(at, 1);
          lines.splice(Math.min(...originals), 0, ...[...paired.values()].map((terms) => [...terms, radToTex(marks[0].share)].join('=')));
        }
      }
    }
  }
  const chord = translatedChordReading(node, checked.nodes, inferences, rootEvidence, pointNames(naming));
  const traceConstruction = traceConstructionReading(node, inferences, rootEvidence, { ...pointNames(naming), sectionCycle });
  const traceReading =
    chord ??
    translatedBaseTraceReading(node, inferences, rootEvidence, pointNames(naming)) ??
    homotheticBaseMidpointReading(node, inferences, rootInference, pointNames(naming)) ??
    traceConstruction ??
    homotheticSectionReading(node, inferences, rootEvidence, pointNames(naming), naming) ??
    traceSimilarityReading(node, inferences, rootEvidence, pointNames(naming));
  const midpointNames = pointNames(naming);
  const sectionNames = { ...midpointNames, plane: (id: string) => midpointNames.plane(id, true) };
  const midpointSection =
    centralHexagonReading(node, inferences, rootEvidence, sectionNames, naming.sectionOrder) ??
    midpointSectionReading(node, inferences, rootEvidence, sectionNames);
  const midlineRatio = (() => {
    if (rootInference?.binding.kind !== 'measure.ratio-scale' || !node.owners.includes(rootInference.owner) || node.introductions.length)
      return;
    const basis = rootInference.premises.find(({ claim }) => claim.kind === 'directed-scale');
    const producer = basis && inferences.get(basis.evidence.app);
    if (producer?.binding.kind !== 'section.thales-converse' || !node.owners.includes(producer.owner) || !isMidlineInference(producer))
      return;
    const { numerator, denominator } = rootInference.binding;
    const { apex, first, second } = producer.binding;
    const names = pointNames(naming);
    const midline = names.plain(second);
    const parent = names.plain([apex, ...first]);
    const result = node.assertions.find(({ evidence }) => evidence.app === rootInference.owner)?.claim;
    if (result?.kind !== 'length-ratio-sq' || basis?.claim.kind !== 'directed-scale') return;
    const factor = directedScaleValue(basis.claim, numerator, denominator);
    if (!factor) return;
    const oppositeDirections = radSign(factor) < 0;
    const magnitude = oppositeDirections ? `\\left|${radToTex(factor)}\\right|=` : '';
    const reasoning = tr('В треугольнике {{0}} отрезок {{1}} соединяет середины двух сторон, поэтому {{1}} ∥ {{2}} и {{1}} = {{2}}/2.', [
      parent,
      midline,
      names.plain(first),
    ]);
    return {
      title: tr('Средняя линия {{0}} треугольника {{1}}', [midline, parent]),
      note: oppositeDirections
        ? `${reasoning} ${tr('При переходе от направленных векторов к длинам берём модуль коэффициента пропорциональности.')}`
        : reasoning,
      lines: [`\\dfrac{${names.line(numerator)}}{${names.line(denominator)}}=${magnitude}${rootValue(result.value).tex}`],
    };
  })();
  const boxNormal =
    !node.introductions.length &&
    node.assertions.every(({ reading, evidence }) => reading === 'predicate' || inferences.get(evidence.app)?.rule === 'source.admit') &&
    node.inferences.find(({ boxDiagonalNormal }) => !!boxDiagonalNormal);
  const solelyPerpendicular =
    boxNormal &&
    !checked.nodes.some(
      (other) =>
        other !== node &&
        other.inferences.some(({ premises }) =>
          premises.some(
            ({ evidence }) =>
              node.owners.includes(evidence.app) &&
              evidence.app !== boxNormal.owner &&
              !['source.admit', 'definition.box'].includes(inferences.get(evidence.app)?.rule ?? ''),
          ),
        ),
    );
  const diagonalNormal = boxNormal && solelyPerpendicular ? boxNormal.boxDiagonalNormal : undefined;
  const boxNormalReading = diagonalNormal
    ? (() => {
        const names = pointNames(naming);
        const { face, normal, diagonal } = diagonalNormal;
        const plane = `(${names.polygon(face)})`;
        return {
          title: tr('прямые {{0}} и {{1}} перпендикулярны', [names.plain(normal), names.plain(diagonal)]),
          note: tr(
            'Ребро {{0}} перпендикулярно грани {{1}} прямоугольного параллелепипеда. Диагональ {{2}} лежит в этой грани, поэтому эти прямые перпендикулярны.',
            [names.plain(normal), names.plain(face), names.plain(diagonal)],
          ),
          lines: [
            `${names.line(normal)}\\perp ${plane},\\quad ${names.line(diagonal)}\\subset ${plane}`,
            `${names.line(normal)}\\perp ${names.line(diagonal)}`,
          ],
        };
      })()
    : undefined;
  const oddParallelSection = (() => {
    if (!rootInference || node.introductions.length || !node.owners.includes(rootInference.owner)) return;
    const root = rootInference.binding;
    if (root.kind !== 'section.kind-goal' || root.value !== 'polygon') return;
    const parallel = rootInference.premises.find(({ claim }) => claim.kind === 'parallel-directions');
    if (parallel?.claim.kind !== 'parallel-directions' || !node.owners.includes(parallel.evidence.app)) return;
    const producer = inferences.get(parallel.evidence.app);
    if (
      producer?.binding.kind !== 'position.parallel-plane-traces' ||
      producer.premises.some(({ claim }) => claim.kind === 'planes-parallel') ||
      ![...inferences.values()].some(({ binding }) => binding.kind === 'definition.box')
    )
      return;
    const names = pointNames(naming);
    const note = applicability(rootInference, names);
    if (!note) return;
    const cycle = sectionCycle(root.cycle);
    return {
      title: tr('вид сечения {{0}}', [names.plain(cycle)]),
      note,
      lines: [
        `${names.line(parallel.claim.first)}\\parallel ${names.line(parallel.claim.second)}`,
        `${names.polygon(cycle)}\\text{ — ${sectionKindLabel(root.value, cycle.length)}}`,
      ],
    };
  })();
  const volumeReading =
    sharedComparison && faceAltitude && altitudeHere
      ? sharedVolumeAltitudeParagraph(sharedComparison, faceAltitude, pointNames(naming))
      : sharedComparison && compareHere && sharedVolumeLines
        ? sharedVolumeComparisonParagraph(sharedComparison, pointNames(naming), sharedVolumeLines)
        : undefined;
  const octahedralTetrahedron = rootInference?.octahedralTetrahedron;
  const octahedralReading =
    octahedralTetrahedron &&
    node.introductions.every(({ point }) => point === octahedralTetrahedron.foot && node.owners.includes(octahedralTetrahedron.owner))
      ? octahedralTetrahedronParagraph(octahedralTetrahedron, node.owners, pointNames(naming))
      : undefined;
  const medianSectionReading =
    rootInference?.medianSection &&
    pyramidMedianSectionParagraph(
      rootInference.medianSection,
      node.owners,
      node.introductions.map(({ point }) => point),
      pointNames(naming),
    );
  const centreSectionReading = (() => {
    const frame = rootInference?.centreSection;
    if (!frame) return;
    const stage = frame.stages.findIndex(
      (owners) => owners.length === node.owners.length && node.owners.every((owner) => owners.includes(owner)),
    );
    if (stage !== 0 && stage !== 2) return;
    const names = pointNames(naming);
    const point = (id: string) => names.plain([id]);
    const height = names.plain([frame.apex, frame.centre]);
    if (stage === 0) {
      return {
        title: tr('Центр и высота пирамиды'),
        note: tr(
          'В равностороннем треугольнике {{0}} точка {{1}} делит медиану в отношении 2 : 1 от вершины и потому является центром основания. Радиус {{2}} равен трети медианы. Высота {{3}} перпендикулярна основанию, её длина дана в условии.',
          [names.plain(frame.cycle), point(frame.centre), names.plain([frame.centre, frame.midpoint]), height],
        ),
        lines: [...lines],
      };
    }
    if (stage === 2) {
      return {
        title: tr('Перпендикуляр к боковой грани'),
        note: tr(
          '{{0}} перпендикулярна пересекающимся прямым {{1}} и {{2}}, а значит, и плоскости ({{3}}). Плоскости ({{3}}) и ({{4}}) перпендикулярны и пересекаются по {{5}}. Перпендикуляр {{6}} к их линии пересечения лежит в ({{3}}), значит, он перпендикулярен ({{4}}).',
          [
            names.plain(frame.side),
            height,
            names.plain([frame.centre, frame.midpoint]),
            names.plain([frame.apex, frame.centre, frame.midpoint]),
            names.plain([frame.apex, ...frame.side]),
            names.plain([frame.apex, frame.midpoint]),
            names.plain([frame.centre, frame.foot]),
          ],
        ),
        lines: [...lines],
      };
    }
  })();
  const cornerAltitudeParagraph = cornerCutAltitudeParagraph(node, rootInference, inferences, pointNames(naming));
  const prismFaceDistance = (() => {
    if (!rootInference || !node.owners.includes(rootInference.owner)) return;
    const roles = equilateralPrismFaceDistance(rootInference, (id) => inferences.get(id));
    if (!roles || !node.owners.includes(roles.altitudeOwner)) return;
    const names = pointNames(naming);
    return {
      title: tr('расстояние от точки {{0}} до плоскости {{1}}', [names.plain([roles.point]), `(${names.plainPlane(roles.plane)})`]),
      note: tr(
        'В равностороннем треугольнике {{0}} медиана {{1}} перпендикулярна стороне {{2}}. Ребро {{3}} перпендикулярно основанию, поэтому {{3}} перпендикулярно {{1}}. Прямые {{2}} и {{3}} пересекаются в ({{4}}), поэтому {{1}} перпендикулярна этой плоскости. По теореме Пифагора находим длину {{1}} — искомое расстояние.',
        [
          names.plain(roles.cycle),
          names.plain(roles.distance),
          names.plain(roles.side),
          names.plain(roles.lateral),
          names.plainPlane(roles.plane),
        ],
      ),
      lines: [...lines],
    };
  })();
  const oppositeEdgeAngle = (() => {
    const roles = oppositeEquilateralEdgeAngle(rootInference, (id) => inferences.get(id));
    if (!roles || !node.owners.includes(roles.angleId) || node.owners.includes(rootInference!.owner)) return;
    const names = pointNames(naming);
    return {
      title: tr('угол между прямыми {{0}} и {{1}}', [names.plain(roles.line), names.plain(roles.normal)]),
      note: tr(
        'В равносторонних треугольниках {{0}} и {{1}} медианы {{2}} и {{3}} перпендикулярны {{4}}. Эти медианы пересекаются в плоскости ({{5}}), поэтому {{4}} перпендикулярна этой плоскости и лежащей в ней прямой {{6}}.',
        [
          ...roles.cycles.map((cycle) => names.plain(cycle)),
          names.plain(roles.first),
          names.plain(roles.second),
          names.plain(roles.normal),
          names.plainPlane(roles.plane),
          names.plain(roles.line),
        ],
      ),
      lines: [...lines],
    };
  })();
  const oppositeEdgeHeight = (() => {
    if (!rootInference) return;
    const roles = oppositeEquilateralEdgeHeight(rootInference, (id) => inferences.get(id));
    if (!roles || !node.owners.includes(roles.centreId) || !node.owners.includes(roles.heightId)) return;
    const names = pointNames(naming);
    const height = names.plain([roles.apex, roles.foot]);
    return {
      title: tr('длина {{0}}', [height]),
      note: tr(
        'Центр {{0}} равностороннего треугольника {{1}} делит медиану {{2}} в отношении 2 : 1 от вершины. В треугольнике {{3}} по теореме Стюарта находим длину {{4}}.',
        [names.plain([roles.foot]), names.plain(roles.base), names.plain(roles.median), names.plain([roles.apex, ...roles.median]), height],
      ),
      lines: [...lines],
    };
  })();
  const paragraphReading =
    prismFaceDistance ??
    oppositeEdgeAngle ??
    oppositeEdgeHeight ??
    boxNormalReading ??
    volumeReading ??
    octahedralReading ??
    medianSectionReading ??
    centreSectionReading ??
    cornerAltitudeParagraph ??
    oddParallelSection ??
    midlineRatio ??
    midpointSection ??
    diagonalIntersectionReading(node, inferences, rootEvidence, pointNames(naming)) ??
    concurrencyDiagonalReading(node, inferences, rootInference, pointNames(naming)) ??
    obliquePlaneReading(node, inferences, rootEvidence, pointNames(naming)) ??
    sameShareParallelReading(node, inferences, rootEvidence, pointNames(naming)) ??
    traceReading ??
    trapezoidLengthComparisonReading(node, inferences, rootInference, pointNames(naming)) ??
    boxCentreVolumeReading(node, inferences, rootEvidence, pointNames(naming)) ??
    cubeCentreClassificationReading(node, rootEvidence, pointNames(naming));
  if (paragraphReading) lines.splice(0, lines.length, ...paragraphReading.lines);
  else if (angleReductionRows.length) lines.splice(0, lines.length, ...new Set([...angleReductionRows, ...lines]));
  const traceTriangles = paragraphReading === traceConstruction ? traceConstruction?.triangles : undefined;
  const traceAltitude = paragraphReading === traceConstruction ? traceConstruction?.traceAltitude : undefined;
  return {
    fragment: {
      lines,
      ...(paragraphReading ? { paragraphReading } : {}),
      ...(traceTriangles?.length ? { traceTriangles } : {}),
      ...(traceAltitude ? { traceAltitude } : {}),
      ...(diagonalNormal ? { boxDiagonalNormal: diagonalNormal } : {}),
      ...(foldedAssertions.length ? { foldedAssertions } : {}),
      notes: [...new Set(notes)],
      ...(lateral && node.owners.includes(lateral.transfer) ? { lateralArea: true as const } : {}),
      uses: diagonalNormal ? [...new Set([...diagonalNormal.face, ...diagonalNormal.normal])] : [...uses],
      obligations,
      justifications,
      aliases,
      introductions: chord
        ? [chord.introduction]
        : traceReading ||
            midpointSection?.introduces ||
            volumeReading ||
            octahedralReading ||
            medianSectionReading ||
            cornerAltitudeParagraph
          ? []
          : announcements,
      reductions: [...new Set(reductions)],
      ...(skewOpening && !paragraphReading ? { skewPlaneOpening: true } : {}),
      ...(dihedralOpening && node.owners.includes(dihedralOpening) && !paragraphReading ? { linearDihedralOpening: true } : {}),
      introducedClaims,
      introducedPoints,
      introducedDefinitions,
    },
    lines,
    omitted,
  };
}
