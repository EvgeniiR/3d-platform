import { equalTraceSideReading, rectangularTraceGuards, sectionRightTriangleReading } from './sectionRightTriangleReading';
import { similarSidesReading } from './similarSidesReading';
import { pairedAltitudes } from './equalIsoscelesAltitudes';
import { congruentPrismDiagonals } from './congruentPrismDiagonals';
import { hexagonSideExtensions } from '../rules/regularTransversal';
import { traceConstructionReading } from './traceConstructionReading';
import { homotheticSectionReading } from './homotheticSectionReading';
import { translatedChordReading } from './translatedChordReading';
import { traceSimilarityReading } from './traceSimilarityReading';
import { midpointSectionReading } from './midpointSectionReading';
import { menelausReading } from './menelausReading';
import { parallelHeightsReading } from './parallelHeightsReading';
import { boxCentreVolumeReading } from './boxCentreVolumeReading';
import { sameShareParallelReading } from './sameShareParallelReading';
import { obliquePlaneReading } from './obliquePlaneReading';
import { diagonalIntersectionReading, positionJustification, positionPremiseInNote } from './positionReading';
import {
  equalAreaVolumeHeight,
  equalTriangularSurface,
  inverseParallelogramPremises,
  lateralFaceAreas,
  longitudinalVolumeChain,
  sharedVolumeBase,
  volumeJustification,
} from './solidMeasureReading';
import { trihedralCutEdges } from './trihedralCorner';
import { volumePartReading } from './volumePartReading';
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
  radNeg,
  radSign,
  radSqrt,
  radSub,
  type Rad,
} from '../../math/rad';
import { directedScaleValue } from '../rules/sectionRatios';
import { adjacentMidlineTrace, midpointOfParallelTrace } from '../rules/sectionParallelogramTrace';
import { rat } from '../../math/rational';
import { vEq } from '../../math/vec3';
import { formatPlane, readPlaneRef } from '../../model/planeRef';
import { tr } from '../../i18n/messages';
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
import { legTangentForGoal, projectionFoot } from './rightTriangleReading';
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
import type { AngleTarget, Claim, EvidenceRef, LineRef, PointDefinition, RuleBinding, RuleId } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';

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
      ? { shared, side: canonicalLine([shared === midpoint.a ? midpoint.b : midpoint.a, shared === diagonal.a ? diagonal.b : diagonal.a]) }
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

export interface SemanticExplanationFragment {
  readonly lines: readonly string[];
  /** Mathematical predicates that school notation expresses in words. */
  readonly notes: readonly string[];
  readonly lateralArea?: true;
  readonly paragraphReading?: { readonly title: string; readonly note: string };
  /** Intermediate quantities read through one later formula instead of as standalone rows. */
  readonly foldedMeasures?: readonly EvidenceRef[];
  /** Checked geometric reductions read before their arithmetic, retained by note budgeting. */
  readonly reductions?: readonly string[];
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
  return { ...b, producer: proof.owner, t, fullHeight };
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
const halfScale = (claim: Claim): boolean => claim.kind === 'directed-scale' && radEq(radAbs(claim.scale), HALF);
const sameHalfComposition = (inference: SemanticInference): boolean =>
  inference.binding.kind === 'section.scale-compose' &&
  inference.premises.length === 2 &&
  inference.premises.every(({ claim }) => halfScale(claim));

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
    return !isBookkeepingAssertion(assertion, inference, root) && !inscribedFootLine(inference, rules);
  });
}

/** The perpendicular of an inscribed right angle meets the carrier at its stated vertex. */
function inscribedFootLine(inference: SemanticInference | undefined, inferences: ReadonlyMap<string, SemanticInference>): boolean {
  if (inference?.binding.kind !== 'projection.foot-line') return false;
  const b = inference.binding;
  return (
    b.line.includes(b.foot) &&
    inference.premises.some(({ evidence }) => {
      const source = inferences.get(evidence.app)?.binding;
      return source?.kind === 'regular.inscribed-right-angle' && source.vertex === b.foot;
    })
  );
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
  readonly prismDiagonals: ReturnType<typeof congruentPrismDiagonals>;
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
    if (kind !== 'angle.linear-dihedral' && kind !== 'angle.dihedral-half-plane' && kind !== 'angle.planes') continue;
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
  const prismDiagonals = congruentPrismDiagonals(checked.nodes, inferences);
  return {
    inferences,
    supporting,
    angles,
    angleTargets,
    sameAngle,
    legTangent,
    prismDiagonals,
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
  const { inferences, angles, angleTargets, sameAngle, legTangent, prismDiagonals, expressions, knownMagnitude, byEvidence, quantities } =
    whole;
  const localInferences = new Map(node.inferences.map((inference) => [inference.owner, inference]));
  const supporting = whole.supporting.get(node.id) ?? new Set<string>();
  const isRoot = (evidence: EvidenceRef) => !!rootEvidence && evidenceKey(evidence) === evidenceKey(rootEvidence);
  const rootInference = rootEvidence && inferences.get(rootEvidence.app);
  const outlinedRightTriangle =
    rootInference?.binding.kind === 'section.area-goal' ? sectionRightTriangleReading(node.inferences, inferences) : undefined;
  const routineTraceGuards = rootInference?.binding.kind === 'section.area-goal' ? rectangularTraceGuards(inferences) : undefined;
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
  const projectionShownBefore =
    directProjection &&
    !checked.nodes.some((entry) => entry.owners.includes(directProjection.foot) && entry.owners.includes(rootEvidence!.app));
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
    if (
      rootInference?.binding.kind === 'distance.to-line' &&
      placement?.kind === 'projection.foot-line' &&
      rootInference.premises.some(({ claim, evidence }) => claim.kind === 'foot-line' && evidence.app === owner) &&
      node.owners.includes(rootInference.owner)
    )
      return true;
    if (rootInference?.binding.kind === 'angle.dihedral-half-plane' && commonOrigin && placement?.kind === 'projection.foot-line') {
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
      (!!sameRay || (!!commonOrigin && placement?.kind === 'projection.foot-plane')) &&
      node.inferences.some(
        ({ binding, premises }) =>
          binding.kind === 'perpendicular.three' &&
          premises.some(({ claim, evidence }) => evidence.app === owner && (claim.kind === 'foot-line' || claim.kind === 'foot-plane')),
      )
    );
  };
  const comparison = rootInference && sharedVolumeBase(rootInference, inferences);
  const sharedComparison =
    comparison &&
    ![...inferences.values()].some(
      (entry) => entry !== rootInference && entry.premises.some(({ evidence }) => evidenceKey(evidence) === evidenceKey(comparison.volume)),
    )
      ? comparison
      : undefined;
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
  const foldedMeasures = [
    ...(sharedComparison ? [sharedComparison.volume] : (volumeChain?.held ?? [])),
    ...(axialSection ? [axialSection.diameter] : []),
    ...(triangularSurface ? inferences.get(triangularSurface.transfer)!.conclusions : []),
  ];
  const projectionTangent =
    rootInference?.binding.kind === 'angle.line-plane-projection' &&
    legTangent &&
    rootInference.premises.some(({ claim, evidence }) => claim.kind === 'angle' && evidence.app === legTangent.producer)
      ? rootInference.binding
      : undefined;
  const projectionTangentTogether =
    projectionTangent && node.owners.includes(rootEvidence!.app) && node.owners.includes(legTangent!.producer);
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
  const squareCentreHere =
    axial &&
    node.inferences.some(
      ({ binding }) =>
        binding.kind === 'square.centre' &&
        binding.centre === axial.centre &&
        axial.diagonal.segment.every((id) => binding.square.includes(id)),
    );
  const collinearDihedral = (inference: SemanticInference) => {
    if (rootInference?.binding.kind !== 'angle.dihedral-half-plane' || inference.binding.kind !== 'section.division-solve')
      return undefined;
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
  const incidenceRows = new Map<
    string,
    { readonly index: number; readonly members: string[]; readonly carrier: string; readonly relation: string }
  >();
  /** The rows a chain wider than a row continues on, keyed by the chain in one row. */
  const splittable = new Map<string, readonly string[]>();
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
      const definition = readPlaneRef(context.planeRef(id));
      if (typeof definition === 'string') throw new UnsupportedDisplay('The plane has no supported mathematical name');
      const label = formatPlane(
        definition,
        { point: tex, line: (a, b) => line([a, b]), plane: (ids) => ids.map(tex).join('') },
        withBrackets ? 'bare' : 'field',
      );
      return withBrackets ? `(${label})` : label;
    };
    const plainPlane = (id: string) => {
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
    return { tex, plain, line, plane, plainPlane, polygon, vector, angle };
  };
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
  const applicability = (inference: SemanticInference, names: ReturnType<typeof pointNames>): string | undefined => {
    const b = inference.binding;
    const line = (value: LineRef) => names.plain(value);
    if (b.kind === 'perpendicular.two-directions')
      return perpendicularPlaneReason(
        line(b.line),
        line(b.first),
        line(b.second),
        names.plain([b.intersection]),
        names.plainPlane(b.plane),
      );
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
    if (b.kind === 'square.diagonals')
      return tr('Диагонали {{0}} и {{1}} квадрата {{2}} перпендикулярны и пересекаются в центре {{3}}.', [
        line([b.square[0], b.square[2]]),
        line([b.square[1], b.square[3]]),
        names.plain(b.square),
        names.plain([b.centre]),
      ]);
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
      if (diagonal?.kind === 'division')
        return tr('Вершины {{0}} и {{1}} диаметрально противоположны, поэтому середина {{2}} — центр описанной окружности основания.', [
          names.plain([diagonal.a]),
          names.plain([diagonal.b]),
          line([diagonal.a, diagonal.b]),
        ]);
    }
    if (b.kind === 'regular.central-angle' && [8, 12].includes(b.cycle.length)) {
      const gap = Math.abs(b.cycle.indexOf(b.first) - b.cycle.indexOf(b.second));
      if (Math.min(gap, b.cycle.length - gap) === 1)
        return tr('Радиусы к соседним вершинам делят полный угол на {{0}} равных частей.', [b.cycle.length]);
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
    if (b.kind === 'regular.radius' && b.cycle.length === 6 && !b.sideMidpoint && rootInference?.binding.kind === 'section.area-goal')
      return tr('У соседних радиусов правильного шестиугольника угол 60°, поэтому они образуют со стороной равносторонний треугольник.');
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
      return tr('В равностороннем треугольнике {{0}} центр {{1}} — точка пересечения медиан.', [
        names.plain(b.cycle),
        names.plain([b.centre]),
      ]);
    const radius = regularRadiusReading(inference, inferences);
    if (radius && axial?.radii.includes(inference.owner))
      return tr('Оба радиуса равны половине диагонали {{0}}.', [line(axial.diagonal.segment)]);
    if (radius?.midline && radius.binding.sideMidpoint)
      return tr(
        'Расстояние от центра квадрата {{0}} до вершины равно половине диагонали. Отрезок {{1}} соединяет середины двух сторон треугольника {{2}}, поэтому равен половине его третьей стороны {{3}}.',
        [
          names.plain(radius.binding.cycle),
          line([radius.binding.centre, radius.binding.sideMidpoint]),
          names.plain([radius.midline.shared, ...radius.midline.side]),
          line(radius.midline.side),
        ],
      );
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
    if (b.kind === 'regular.diameter-incidence' && b.cycle.length === 4)
      return tr('Диагональ {{0}} проходит через центр {{1}}.', [line(b.diameter), names.plain([b.centre])]);
    if (b.kind === 'regular.hexagon-diameter')
      return tr(
        'Противоположные вершины {{0}} и {{1}} задают диаметр. Шесть центральных треугольников правильного шестиугольника равносторонние, поэтому радиус равен стороне {{2}}.',
        [names.plain([b.diameter[0]]), names.plain([b.diameter[1]]), line(b.side)],
      );
    if (b.kind === 'regular.inscribed-right-angle')
      return tr(
        'Вершины {{0}} и {{1}} противоположны, поэтому {{2}} — диаметр описанной окружности. Вписанный угол {{3}}, опирающийся на этот диаметр, прямой.',
        [
          names.plain([b.diameter[0]]),
          names.plain([b.diameter[1]]),
          line(b.diameter),
          names.plain([b.diameter[0], b.vertex, b.diameter[1]]),
        ],
      );
    if (
      b.kind === 'pyramid.height-direction' &&
      !sameRay &&
      inference.premises.some(
        ({ claim, evidence }) =>
          claim.kind === 'polygon-centre' && claim.cycle.length === 3 && inferences.get(evidence.app)?.binding.kind === 'regular.centre',
      )
    )
      return tr(
        'Вершина {{0}} равноудалена от вершин треугольника {{1}}. Её проекция — центр описанной окружности {{2}}, поэтому {{3}} ⟂ ({{1}}).',
        [names.plain([b.apex]), names.plainPlane(b.base), names.plain([b.centre]), line([b.apex, b.centre])],
      );
    if (b.kind === 'pyramid.height-direction')
      return tr('Высота {{0}} правильной пирамиды перпендикулярна основанию ({{1}}).', [
        line([b.apex, b.centre]),
        names.plainPlane(b.base),
      ]);
    const position = positionJustification(inference, inferences, names, node.inferences);
    if (position) return position;
    if (b.kind === 'inverse.volume-length' && inverseParallelogramPremises(inference))
      return tr(
        'Площадь параллелограмма равна произведению двух соседних сторон на синус угла между ними. Объём равен произведению этой площади на высоту h.',
      );
    if (b.kind === 'area.right-triangle' && inference.rightAngleSquare) {
      const [left, right] = b.triangle.filter((point) => point !== b.rightVertex);
      return tr('Угол {{0}} — прямой угол квадрата {{1}}. Площадь треугольника равна половине произведения катетов.', [
        names.plain([left, b.rightVertex, right]),
        names.plain(inference.rightAngleSquare),
      ]);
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
        return tr(
          'Отрезки {{0}} и {{1}} соединяют пары противоположных вершин правильного октаэдра и равны по симметрии. {{1}} — диагональ квадрата {{2}} со стороной {{3}}.',
          [line([b.a, b.b]), line(central.diagonal), names.plain(central.base), line(central.edge)],
        );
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
      inference.premises.some(({ claim }) => claim.kind === 'angle' && claim.value.cosSign < 0)
    )
      return tr(
        'Из точки {{0}} на ребре {{1}} лучи {{2}} и {{3}} идут в заданные грани перпендикулярно ребру. Поэтому ∠{{4}} — линейный угол искомого двугранного угла.',
        [
          names.plain([b.firstFoot]),
          line(b.edge),
          line([b.firstFoot, b.first]),
          line([b.firstFoot, b.second]),
          names.plain([b.first, b.firstFoot, b.second]),
        ],
      );
    if (b.kind === 'square.midpoint-radius') {
      const [a, c] = b.square;
      return tr(
        '{{0}} = {{1}}, поэтому медиана {{2}} равнобедренного треугольника {{3}} перпендикулярна стороне {{4}}. Расстояние от центра квадрата до стороны равно половине стороны.',
        [line([b.centre, a]), line([b.centre, c]), line([b.centre, b.midpoint]), names.plain([a, b.centre, c]), line([a, c])],
      );
    }
    if (b.kind === 'incidence.parallel-carrier') {
      const point = inference.definitions.find((record) => record.point === b.point)?.definition;
      const plane = activeNaming.planeRef(b.plane);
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
        return tr('{{0}} ∈ {{1}} и {{2}} ⟂ {{1}}, поэтому расстояние равно {{2}}.', [names.plain([b.foot]), carrier, line(segment)]);
      }
      if (segment && b.kind === 'distance.lines-common-perpendicular')
        return tr(
          '{{0}} соединяет точки на заданных прямых и перпендикулярен обеим. Поэтому это общий перпендикуляр, а его длина равна расстоянию между прямыми.',
          [line(segment)],
        );
    }
    if (b.kind === 'angle.lines') {
      const substitutions: string[] = [];
      for (const [carrier, endpoint] of [
        [b.first, b.a],
        [b.second, b.b],
      ] as const) {
        if (carrier.includes(b.at) && carrier.includes(endpoint)) continue;
        const replacement: LineRef = [b.at, endpoint];
        substitutions.push(
          carrier.some((end) => replacement.includes(end))
            ? tr('Прямые {{0}} и {{1}} совпадают.', [line(carrier), line(replacement)])
            : tr('Параллельно перенесём прямую {{0}} на {{1}}.', [line(carrier), line(replacement)]),
        );
      }
      const rays = inference.premises.find(({ claim }) => claim.kind === 'angle')?.claim;
      if (rays?.kind === 'angle' && (substitutions.length || rays.value.cosSign < 0)) {
        const angle = names.plain([b.a, b.at, b.b]);
        substitutions.push(
          rays.value.cosSign < 0
            ? tr('Угол {{0}} тупой, поскольку его косинус отрицателен. Угол между прямыми равен 180° − ∠{{0}}.', [angle])
            : tr('Угол между прямыми равен ∠{{0}}.', [angle]),
        );
        return substitutions.join(' ');
      }
    }
    if (b.kind === 'angle.equilateral-median')
      return tr('В равностороннем треугольнике {{0}} точка {{1}} — середина стороны {{2}}. Медиана {{3}} делит угол при {{4}} пополам.', [
        names.plain([b.at, b.side, b.other]),
        names.plain([b.midpoint]),
        line([b.side, b.other]),
        line([b.at, b.midpoint]),
        names.plain([b.at]),
      ]);
    const collinear = collinearDihedral(inference);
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
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 3)
      return tr(
        'В равностороннем треугольнике {{0}} медиана {{1}} — высота. По теореме Пифагора из квадрата стороны вычитаем квадрат её половины.',
        [names.plain(b.cycle), line([b.vertex, b.foot])],
      );
    if (b.kind === 'metric.isosceles-altitude')
      return tr('{{0}} = {{1}}, поэтому в треугольнике {{2}} медиана {{3}} служит высотой к {{4}}.', [
        line([b.a, b.vertex]),
        line([b.b, b.vertex]),
        names.plain([b.a, b.vertex, b.b]),
        line([b.midpoint, b.vertex]),
        line([b.a, b.b]),
      ]);
    const diagonal = prismDiagonals.get(inference.owner);
    if (diagonal) {
      const [first, second] = diagonal.triangles;
      const [[a, c], [d, e]] = diagonal.legs;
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
      if (
        pairs.length === 2 &&
        pairs.every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'position.parallel-plane-traces')
      )
        return tr(
          'Противоположные стороны {{0}} параллельны как следы секущей плоскости на параллельных гранях. Поэтому {{0}} — параллелограмм.',
          [names.plain(b.cycle)],
        );
      if (pairs.length === 2 && pairs.every(({ evidence }) => inferences.get(evidence.app)?.binding.kind === 'definition.prism')) {
        const relations = pairs.flatMap(({ claim }) =>
          claim.kind === 'parallel-directions' ? [line(claim.first), line(claim.second)] : [],
        );
        return tr('В призме {{1}} ∥ {{2}} и {{3}} ∥ {{4}}, значит, {{0}} — параллелограмм.', [names.plain(b.cycle), ...relations]);
      }
    }
    if (b.kind === 'distance.central-symmetry') {
      const membership = inference.premises.find(({ claim }) => claim.kind === 'in-plane');
      const carrier = membership && inferences.get(membership.evidence.app)?.binding;
      const centre = names.plain([b.centre]);
      const plane = names.plainPlane(b.plane);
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
    if (b.kind === 'metric.right-triangle-altitude')
      return tr('Удвоенная площадь треугольника {{0}} равна произведению катетов, а также произведению гипотенузы {{1}} на высоту {{2}}.', [
        names.plain([b.a, b.at, b.b]),
        line([b.a, b.b]),
        line([b.at, b.foot]),
      ]);
    if (b.kind === 'distance.share-scale') {
      const distance = inference.premises.find(({ claim }) => claim.kind === 'distance-sq');
      const normal = distance && inferences.get(distance.evidence.app)?.binding;
      const isMidpoint = inference.premises.some(({ claim }) => claim.kind === 'division' && radEq(claim.t, HALF));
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
      return tr(
        'Точка {{0}} лежит в плоскости ({{1}}). Перпендикуляры к ней параллельны, поэтому расстояния до плоскости пропорциональны длинам отрезков, отсчитанных от {{0}} по прямой {{2}}.',
        [names.plain([b.a]), names.plainPlane(b.plane), line([b.a, b.b])],
      );
    }
    if (b.kind === 'volume.trirectangular' && rootInference?.binding.kind === 'distance.from-volume') {
      const [a, c, d] = b.ends;
      return tr('Для объёма берём прямоугольное основание {{0}} и перпендикулярную ему высоту {{1}}.', [
        names.plain([b.vertex, a, c]),
        line([b.vertex, d]),
      ]);
    }
    if (b.kind === 'area.heron' && rootInference?.binding.kind === 'distance.from-volume')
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
          'Возьмём грань {{0}} того же тетраэдра за основание. Расстояние от {{1}} до неё — новая высота. При сравнении двух формул объёма сокращается общий множитель {{2}}/6.',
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
    if (b.kind === 'angle.line-plane-projection' || b.kind === 'angle.line-plane-distance') {
      const foot = projectionFoot(inference, inferences);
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
        return tr('{{0}} ⟂ ({{1}}), поэтому {{2}} — проекция {{3}} на эту плоскость. Угол между прямой и плоскостью равен ∠{{4}}.', [
          line([b.far, foot]),
          names.plainPlane(b.plane),
          line([b.at, foot]),
          line([b.at, b.far]),
          names.plain([b.far, b.at, foot]),
        ]);
      }
    }
    if (
      projectionTangentTogether &&
      inference.owner === legTangent?.producer &&
      (b.kind === 'angle.right-tangent' || b.kind === 'angle.right-ratio')
    )
      return tr('Найдём тангенс этого угла в прямоугольном треугольнике {{0}}.', [
        names.plain([b.a === b.right ? b.b : b.a, b.right, b.at]),
      ]);
    if (dividedHeight?.producer === inference.owner && b.kind === 'similarity.parallel-division')
      return tr('По обратной теореме Фалеса {{0}} ∥ {{1}}. Поэтому треугольники {{2}} и {{3}} подобны.', [
        line([b.point, b.image]),
        line([b.first, b.second]),
        names.plain([b.vertex, b.point, b.image]),
        names.plain([b.vertex, b.first, b.second]),
      ]);
    if (dividedHeight && b.kind === 'pyramid.stated-height') return tr('{{0}} — высота из условия.', [line([b.apex, b.centre])]);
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
    if (b.kind === 'perpendicular.parallel-normal')
      return tr('{{0}} ∥ {{1}} и {{1}} ⟂ ({{2}}), значит, {{0}} ⟂ ({{2}}).', [line(b.line), line(b.normal), names.plainPlane(b.plane)]);
    if (b.kind === 'projection.foot-plane' && projectionShownBefore && inference.owner === directProjection.foot)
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
    if (b.kind === 'metric.right-triangle-offset-altitude')
      return tr(
        'В прямоугольных треугольниках {{0}} и {{1}} острые углы при {{2}} равны, поскольку их стороны лежат на тех же прямых. Из подобия получаем {{3}}/{{4}} = {{5}}/{{6}}.',
        [
          names.plain([b.point, b.foot, b.a]),
          names.plain([b.b, b.right, b.a]),
          names.plain([b.a]),
          line([b.point, b.foot]),
          line([b.right, b.b]),
          line([b.point, b.a]),
          line([b.a, b.b]),
        ],
      );
    if (b.kind === 'perpendicular.three' && !vEq(activeNaming.point(b.projection).position, activeNaming.point(b.foot).position)) {
      const explanation =
        commonOrigin?.firstFoot === b.foot && rootInference?.binding.kind === 'angle.dihedral-half-plane' && !sameRay
          ? 'Проекция {{0}} на ({{1}}) — {{2}}. По теореме о трёх перпендикулярах {{0}} также перпендикулярна {{3}}.'
          : 'Проекция {{0}} на плоскость ({{1}}) — {{2}}. Так как {{2}} ⟂ {{3}}, по теореме о трёх перпендикулярах {{0}} ⟂ {{3}}.';
      return tr(explanation, [line([b.point, b.foot]), names.plainPlane(b.plane), line([b.projection, b.foot]), line(b.line)]);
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
    if (b.kind === 'pyramid.face-apothem') {
      const radius = inference.arithmetic.namedIntermediates?.[0];
      if (radius?.role === 'base-inradius-squared') {
        const altitude = line([b.apex, b.midpoint]);
        const triangle = tr(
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
    if (b.kind === 'area.square-face-diagonals')
      return tr(
        'Стороны треугольника {{0}} — диагонали трёх квадратов с общей длиной стороны {{1}}. По теореме Пифагора квадрат каждой диагонали равен удвоенному квадрату стороны. Значит, {{0}} равносторонний.',
        [names.plain(b.reference), line([b.apex, b.reference[0]])],
      );
    if (b.kind === 'section.area-homothety' || b.kind === 'area.triangle-homothety') {
      const division = inference.premises
        .map(({ claim }) => claim)
        .find((claim) => claim.kind === 'division' && claim.point === b.first[0]);
      if (division?.kind === 'division') {
        const scale = division.a === b.apex ? division.t : radSub(RAD_ONE, division.t);
        if (b.first.length > 3) {
          if (radEq(scale, radFromRat(rat(1, 2))))
            return tr(
              'Вершины {{0}} — середины отрезков от {{1}} до соответствующих вершин {{2}}. Гомотетия с центром {{1}} и коэффициентом 1/2 переводит {{2}} в {{0}}, поэтому площадь уменьшается в четыре раза.',
              [names.plain(b.first), names.plain([b.apex]), names.plain(b.second)],
            );
          return tr(
            'На прямых из {{0}} к вершинам {{1}} направленные доли равны {{2}}. Гомотетия с центром {{0}} и этим коэффициентом переводит {{1}} в {{3}}, поэтому площадь умножается на квадрат коэффициента.',
            [names.plain([b.apex]), names.plain(b.second), radToPlain(scale), names.plain(b.first)],
          );
        }
        const ratios = b.first.map((point, at) => `${line([b.apex, point])}/${line([b.apex, b.second[at]])}`).join(' = ');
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
          [centre, names.plain(b.second), names.plain(b.first)],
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
      // The legs the board does not print (a given edge) are what makes the triangles equal: the paragraph states that.
      const [[o, a, c], [p, u, v]] = [b.first, b.second];
      const hidden = (leg: LineRef): boolean => {
        const premise = inference.premises.find(
          ({ claim }) => claim.kind === 'length-sq' && stableKey(canonicalLine(claim.segment)) === stableKey(canonicalLine(leg)),
        );
        const producer = premise && inferences.get(premise.evidence.app);
        return !!producer && statedRule(producer.rule);
      };
      const equalLegs = (
        [
          [
            [o, a],
            [p, u],
          ],
          [
            [o, c],
            [p, v],
          ],
        ] as const
      )
        .filter(([x, y]) => stableKey(canonicalLine(x)) !== stableKey(canonicalLine(y)) && (hidden(x) || hidden(y)))
        .map(([x, y]) => `${line(x)} = ${line(y)}`);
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
        tr('Лучи {{0}} и {{1}} в заданных полуплоскостях перпендикулярны {{2}}. Их угол — линейный угол двугранного угла.', [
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
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      for (let at = 0; at < sides.length; at++)
        for (const other of sides.slice(at + 1))
          if (!radEq(sides[at].value, other.value))
            return `${line(sides[at].segment)} ≠ ${line(other.segment)}. ${tr('Неравные стороны исключают правильный многоугольник.')}`;
    }
    // The foot of a perpendicular is placed by the cosine rule, and only then does Pythagoras give the height.
    if (
      b.kind === 'metric.foot-line-lengths' &&
      inference.conclusions.some((ref) => byEvidence.get(evidenceKey(ref))?.claim.kind === 'length-sq')
    )
      return tr('По теореме косинусов {{0}}/{{1}} = |{{2}}² + {{1}}² − {{3}}²|/(2·{{1}}²). По теореме Пифагора {{4}}² = {{2}}² − {{0}}².', [
        line([b.a, b.foot]),
        line([b.a, b.b]),
        line([b.point, b.a]),
        line([b.point, b.b]),
        line([b.point, b.foot]),
      ]);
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
    const midpointTrace = midpointOfParallelTrace(
      b,
      inference.premises.map(({ claim }) => claim),
    );
    if (midpointTrace) {
      const { at, a, e, first, second } = midpointTrace;
      return tr(
        '{{0}} и {{1}} равны и параллельны. У треугольников {{2}} и {{3}} равны по два угла и соответствующие стороны {{0}} и {{1}}. Поэтому треугольники равны, а {{4}} — середина {{5}}.',
        [line([a, first]), line([e, second]), names.plain([at, a, first]), names.plain([at, e, second]), names.plain([at]), line([a, e])],
      );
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
      return tr('{{0}} ⟂ {{1}} и {{1}} ∥ {{2}}, поэтому {{0}} ⟂ {{2}}.', [line(b.normal), line(b.first), line(b.second)]);
    }
    if (b.kind === 'regular.transversal-direction' || b.kind === 'regular.transversal-division') {
      const sideExtensions = hexagonSideExtensions(b.cycle, b.first, b.second);
      if (sideExtensions) {
        const { near, other } = sideExtensions;
        if (b.kind === 'regular.transversal-direction')
          return tr('Стороны {{0}} и {{1}} пересекаются на продолжениях под углом 60°.', [line(b.first), line(b.second)]);
        return tr(
          'Продолжения сторон образуют треугольник {{0}} с углами 60° при {{1}} и {{2}}. Он равносторонний, поэтому {{3}} = {{4}} = {{5}}.',
          [
            names.plain([near, other, b.point]),
            names.plain([near]),
            names.plain([other]),
            line([near, b.point]),
            line([near, other]),
            line(b.second),
          ],
        );
      }
    }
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
    if (b.kind === 'section.parallel-edge-cuts' || b.kind === 'section.area-three-similar-cuts') {
      const share = inference.premises.map(({ claim }) => claim).find((c) => c.kind === 'division' && c.point === b.cycle[0]);
      if (share?.kind === 'division') {
        const t = share.a === b.reference[0] ? share.t : radSub(RAD_ONE, share.t);
        const reference = names.plain(b.reference);
        if (b.kind === 'section.parallel-edge-cuts')
          return tr(
            'Каждая хорда параллельна диагонали грани по обратной теореме Фалеса. Соответствующие диагонали противоположных граней параллельны. Поэтому хорды имеют направления сторон {{0}}, две из которых задают секущую плоскость через {{1}}.',
            [reference, names.plain([b.cycle[0]])],
          );
        return tr(
          'Продлим рёбра из {{0}} через вершины треугольника {{1}} до секущей плоскости. По теореме Фалеса каждое продолжение равно {{2}} длины ребра. Большой треугольник подобен {{1}} с коэффициентом {{3}}, три отсечённых — с коэффициентом {{2}}. Вычитаем их площади, учитывая квадрат каждого коэффициента.',
          [names.plain([b.apex]), reference, radToPlain(t), radToPlain(radAdd(RAD_ONE, t))],
        );
      }
    }
    if (b.kind === 'section.cube-midpoint-chords')
      return tr(
        'Стороны сечения — половины диагоналей равных квадратов. Малая диагональ соединяет середины крайних звеньев ломаной из трёх взаимно перпендикулярных рёбер. Совместим первые два звена двух таких ломаных. Третьи либо совпадут, либо совместятся отражением в плоскости первых двух. Значит, малые диагонали равны.',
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
        'Правильный шестиугольник {{0}} разбивается на шесть равносторонних треугольников со стороной {{1}}. Складываем их площади.',
        [names.plain(b.cycle), line([b.cycle[0], b.cycle[1]])],
      );
    if (b.kind === 'section.parallel-chord-intercept') {
      const [a, z, c, d] = b.cycle;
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
      if (equalSide)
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
    if (b.kind === 'section.parallel-membership') {
      const support = inference.premises.find(({ claim }) => claim.kind === 'direction-in-plane');
      const transfer = support && inferences.get(support.evidence.app)?.binding;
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
      const cycle = names.plain(b.cycle);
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
      const baseCuts = b.faces.flatMap((face, i) => {
        const a = b.cycle[i],
          c = b.cycle[(i + 1) % b.cycle.length];
        const at = face.indexOf(a),
          end = face.indexOf(c);
        return face.length > 4 && at >= 0 && end >= 0 && Math.min(Math.abs(at - end), face.length - Math.abs(at - end)) > 1
          ? [line([a, c])]
          : [];
      });
      if (prism && b.cycle.length === 4 && baseCuts.length === 2)
        return tr(
          'В основаниях плоскость высекает диагонали {{0}} и {{1}}. Параллели боковому ребру, проведённые через все точки {{0}} до другого основания, заполняют сечение {{2}}.',
          [...baseCuts, cycle],
        );
      if (inference.premises.some((p) => inferences.get(p.evidence.app)?.rule === 'section.parallel-edge-cuts'))
        return tr('Замкнутая ломаная {{0}} на гранях выпуклого многогранника ограничивает всё сечение.', [cycle]);
      return b.cycle.length <= 6
        ? tr(
            'Отрезки {{0}} лежат в гранях и в секущей плоскости. Они образуют замкнутый контур {{1}}, поэтому многоугольник {{1}} — всё сечение выпуклого многогранника.',
            [b.cycle.map((point, at) => line([point, b.cycle[(at + 1) % b.cycle.length]])).join(', '), cycle],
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
      const sides = inference.premises.map((premise) => premise.claim).filter((claim) => claim.kind === 'length-sq');
      const centralSquare = inference.premises.find(
        ({ claim, evidence }) => claim.kind === 'square' && inferences.get(evidence.app)?.binding.kind === 'definition.octahedron',
      )?.claim;
      if (centralSquare?.kind === 'square')
        return tr('Стороны квадрата {{0}} — рёбра октаэдра. Возводим длину ребра в квадрат.', [names.plain(b.cycle)]);
      if (sides.length === 2 && radEq(sides[0].value, sides[1].value))
        return tr('У прямоугольника {{0}} соседние стороны равны. Это квадрат, и его площадь равна квадрату стороны.', [
          names.plain(b.cycle),
        ]);
      if (sides.length === 2)
        return tr('Площадь прямоугольника {{0}} равна произведению соседних сторон {{1}} и {{2}}.', [
          names.plain(b.cycle),
          line(sides[0].segment),
          line(sides[1].segment),
        ]);
    }
    if (b.kind === 'section.area-parallel-bases')
      return tr('Противоположные стороны {{0}} и {{1}} параллельны. Умножаем полусумму их длин на высоту {{2}}.', [
        line(b.bases[0]),
        line(b.bases[1]),
        line([b.vertex, b.foot]),
      ]);
    if (b.kind === 'metric.affine-length' && rootInference?.binding.kind === 'section.area-goal') {
      const division = inference.premises.find(({ claim }) => claim.kind === 'division')?.claim;
      if (division?.kind === 'division' && radEq(division.t, HALF))
        return tr('Точка {{0}} — середина {{1}}, поэтому {{2}} — медиана треугольника {{3}}. Применяем формулу длины медианы.', [
          names.plain([b.point]),
          line([b.a, b.b]),
          line([b.vertex, b.point]),
          names.plain([b.vertex, b.a, b.b]),
        ]);
      if (division?.kind === 'division' && radSign(division.t) > 0 && radSign(radSub(RAD_ONE, division.t)) > 0)
        return tr(
          'Складываем уравнения теоремы косинусов для {{0}} и {{1}} с весами по противоположным долям. Косинусы смежных углов при {{2}} сокращаются.',
          [names.plain([b.vertex, b.point, b.a]), names.plain([b.vertex, b.point, b.b]), names.plain([b.point])],
        );
    }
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
      const normal = inference.premises.find(({ claim }) => claim.kind === 'line-perp-plane');
      const plane = activeNaming.planeRef(b.plane);
      if (
        rootInference?.binding.kind === 'distance.to-line' &&
        normal &&
        inferences.get(normal.evidence.app)?.binding.kind === 'definition.box' &&
        !plane.form &&
        plane.refs.length === 3 &&
        plane.refs.includes(rootInference.binding.foot)
      ) {
        const foot = rootInference.binding.foot;
        const [a, c] = plane.refs.filter((id) => id !== foot);
        return tr(
          'В прямоугольном параллелепипеде {{0}} перпендикулярна прямым {{1}} и {{2}}, пересекающимся в {{3}}. Поэтому {{0}} ⟂ ({{4}}) и {{0}} ⟂ {{5}}.',
          [line(b.normal), line([foot, a]), line([foot, c]), names.plain([foot]), names.plainPlane(b.plane), line(b.line)],
        );
      }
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
      if (equal && (equal.kind === 'equal-directed-segments' || equal.kind === 'directed-scale'))
        return tr('{{0}} и {{1}} равны и параллельны, поэтому {{2}} — параллелограмм.', [
          line(equal.first),
          line(equal.second),
          names.plain(b.cycle),
        ]);
    }
    if (b.kind === 'section.shape' && b.property === 'rectangle') {
      const premises = inference.premises.map((premise) => premise.claim);
      const right = premises.find((claim) => claim.kind === 'orthogonal-directions');
      if (right?.kind === 'orthogonal-directions' && premises.some((claim) => claim.kind === 'shape' && claim.property === 'parallelogram'))
        return tr('В параллелограмме {{0}} стороны {{1}} и {{2}} перпендикулярны, поэтому {{0}} — прямоугольник.', [
          names.plain(b.cycle),
          line(right.first),
          line(right.second),
        ]);
    }
    if (b.kind === 'regular.side-altitude' && b.cycle.length === 6 && b.side.includes(b.foot)) {
      const other = b.side.find((point) => point !== b.foot);
      if (other && (b.cycle.indexOf(b.vertex) - b.cycle.indexOf(other) + 6) % 6 === 3)
        return tr(
          'В правильном шестиугольнике {{0}} диаметр {{1}} вдвое длиннее стороны {{4}}. Вписанный угол {{2}}, опирающийся на диаметр, прямой. Малая диагональ {{3}} равна √3·{{4}} по теореме Пифагора.',
          [names.plain(b.cycle), line([b.vertex, other]), names.plain([b.vertex, b.foot, other]), line([b.vertex, b.foot]), line(b.side)],
        );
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
        return `→${line(claim.first)} ∥ →${line(claim.second)}`;
      case 'orthogonal-directions':
        return `${line(claim.first)} ⟂ ${line(claim.second)}`;
      case 'line-plane-parallel':
        return `${line(claim.line)} ∥ ${plane(claim.plane)}`;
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
        symbol = `S_{${polygon(c.triangle)}}`;
        break;
      case 'polygon-area-sq':
      case 'section-area-sq':
        symbol = `S_{${polygon(c.cycle)}}`;
        break;
      case 'tetra-volume-sq':
        symbol = `V_{${polygon(c.tetra)}}`;
        break;
      case 'solid-volume-sq':
      case 'polyhedron-volume-sq':
        symbol = isRoot(assertion.evidence) ? 'V' : `V_{${polygon(c.vertices)}}`;
        break;
      case 'distance-sq':
        symbol = `d(${names.tex(c.point)},${plane(c.plane)})`;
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
        symbol = `\\dfrac{\\overline{${line([c.a, c.point])}}}{\\overline{${line([c.a, c.b])}}}`;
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
      { tex, line, plane, polygon, vector } = names;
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
          if (!node.owners.includes(dividedHeight.producer))
            add(`${line([dividedHeight.point, dividedHeight.image])}\\parallel ${line([dividedHeight.first, dividedHeight.second])}`);
          return;
        }
        if (
          node.inferences.some(
            (inference) =>
              inference.owner === assertion.evidence.app &&
              (inference.binding.kind === 'parallel.on-line' || inference.binding.kind === 'section.collinear-directions'),
          )
        ) {
          // The original rule proves a direction by two checked points on one carrier, including coincident lines.
          const binding = node.inferences.find((inference) => inference.owner === assertion.evidence.app)!.binding;
          const carrier = binding.kind === 'section.collinear-directions' ? binding.carrier : c.second;
          for (const point of [...c.first, ...c.second])
            incidence(stableKey(['on-line', [...carrier].sort()]), tex(point), '\\in', line(carrier));
          return;
        }
        add(`${vector(c.first)}\\parallel ${vector(c.second)}`);
        return;
      case 'orthogonal-directions':
        add(`${line(c.first)}\\perp ${line(c.second)}`);
        return;
      case 'not-parallel-directions':
        add(`${vector(c.first)}\\nparallel ${vector(c.second)}`);
        return;
      case 'not-orthogonal-directions':
        add(`${line(c.first)}\\not\\perp ${line(c.second)}`);
        return;
      case 'line-perp-plane':
        add(`${line(c.line)}\\perp ${plane(c.plane, directProjection?.binding.plane === c.plane || !!dividedHeight)}`);
        return;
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
      case 'foot-line':
        add(`${tex(c.foot)}\\in ${line(c.line)},\\quad ${line([c.point, c.foot])}\\perp ${line(c.line)}`);
        return;
      case 'foot-plane':
        {
          if (projectionShownBefore && assertion.evidence.app === directProjection.foot) {
            const { at, far, foot, plane: base, line: original } = directProjection.binding;
            add(`\\varphi=\\angle(${line(original)},${plane(base, true)})=\\angle ${polygon([far, at, foot])}`);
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
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel(c.property, c.cycle.length)}}`);
        return;
      case 'square':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel('square', c.cycle.length)}}`);
        return;
      case 'regular-polygon':
        add(`${polygon(c.cycle)}\\text{ — ${regularPolygonLabel(c.cycle.length)}}`);
        return;
      case 'polygon-centre':
      case 'parallelogram-centre':
        add(`${tex(c.point)}\\text{ — ${tr('центр')} }${polygon(c.cycle)}`);
        return;
      case 'centre':
        add(`${line([c.square[0], c.square[2]])}\\cap ${line([c.square[1], c.square[3]])}=${tex(c.point)}`);
        return;
      case 'section-boundary': {
        const section = c.cycle.length === 3 ? `\\triangle ${polygon(c.cycle)}` : polygon(c.cycle);
        add(`\\text{${tr('многогранник')}}\\cap ${plane(c.plane, true)}=${section}`);
        return;
      }
      case 'section-kind':
        add(`${polygon(c.cycle)}\\text{ — ${sectionKindLabel(c.value, c.cycle.length)}}`);
        return;
      case 'polyhedron-kind':
        add(
          `\\{${c.vertices.map(tex).join(',')}\\}\\text{ — ${polyhedronKindLabel({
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
      case 'polygon-partition':
        add(`${polygon(c.cycle)}=${c.parts.map((part) => polygon(part)).join('\\cup ')}`);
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
  // The position of a foot on its line is abbreviated by the ratio it is: the division of the line at the foot, not a letter.
  const footRatioName = (id: number): string | undefined => {
    const entry = expressions.get(id);
    if (entry?.kind !== 'operation' || entry.operation !== 'divide') return undefined;
    for (const inference of node.inferences) {
      const binding = inference.binding;
      if (binding.kind !== 'metric.foot-line-lengths') continue;
      const reachable = new Set<number>();
      const visit = (at: number) => {
        const next = expressions.get(at);
        if (!next || reachable.has(at)) return;
        reachable.add(at);
        if (next.kind === 'operation') next.operands.forEach(visit);
      };
      inference.arithmetic.results.forEach((result) => visit(result.expression));
      if (!reachable.has(id)) continue;
      const { line } = pointNames(activeNaming);
      return `\\dfrac{\\overline{${line([binding.a, binding.foot])}}}{\\overline{${line([binding.a, binding.b])}}}`;
    }
    return undefined;
  };
  const aliasName = (id: number): string => {
    const known = aliasNames.get(id);
    if (known) return known;
    const stated = footRatioName(id);
    if (stated) {
      aliasNames.set(id, stated);
      return stated;
    }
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
      if (intermediate.role === 'diagonal-squared') continue;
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
      const fromMeeting = inferences.get(assertion.evidence.app)?.binding.kind === 'measure.trace-meeting';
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
  for (const owner of node.owners) {
    activeNaming = grouped ? naming.forApplication(owner) : naming;
    // Visiting the introduction is required even when a compressed conclusion does not name it again.
    for (const introduction of node.introductions.filter((entry) => entry.owner === owner)) {
      uses.add(introduction.point);
      activeNaming.point(introduction.point);
    }
    const metric = inferences.get(owner)?.binding;
    if (projectionTangentTogether && !projectionShownBefore && owner === legTangent?.producer) {
      const reason = applicability(rootInference!, pointNames(activeNaming));
      if (reason) reductions.push(reason);
    }
    if (!dihedralTangentTogether && (metric?.kind === 'angle.right-ratio' || metric?.kind === 'angle.right-tangent')) {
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
    const midpointTrace =
      ownerInference &&
      midpointOfParallelTrace(
        ownerInference.binding,
        ownerInference.premises.map(({ claim }) => claim),
      );
    for (const intermediate of midpointTrace ? [] : (ownerInference?.arithmetic.namedIntermediates ?? [])) {
      const value = expressions.get(intermediate.expression)?.value;
      if (!value) throw new UnsupportedDisplay('The named intermediate has no exact value');
      if (intermediate.role === 'diagonal-squared')
        aliasNames.set(intermediate.expression, `\\left(${pointNames(activeNaming).line(intermediate.segment)}\\right)^2`);
      lowerExpression(intermediate.expression);
      const symbol = aliasNames.get(intermediate.expression)!;
      const parts = [
        symbol,
        ...(intermediate.role === 'edge-share'
          ? [
              `\\dfrac{\\overline{${pointNames(activeNaming).line([intermediate.edge[0], intermediate.point])}}}{\\overline{${pointNames(activeNaming).line(intermediate.edge)}}}`,
            ]
          : []),
        expressionView(intermediate.expression, 'symbol', intermediate.expression).tex,
        expressionView(intermediate.expression, 'substitution', intermediate.expression).tex,
        radToTex(value),
      ];
      add([...new Set(parts)].join('='));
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
        ? menelausReading(
            ownerInference.binding,
            ownerInference.premises.map(({ claim }) => claim),
            menelausDivision,
            pointNames(activeNaming),
          )
        : undefined;
    const median = similarSides?.medianOwners.includes(owner);
    const similar =
      similarSides && (owner === similarSides.owner || owner === rootEvidence?.app || median)
        ? similarSides.rows(pointNames(activeNaming))
        : undefined;
    const similarityNote = median ? similar?.medianNote : owner === similarSides?.owner ? similar?.note : undefined;
    const heightReading = ownerInference && parallelHeightsReading(ownerInference, pointNames(activeNaming), inferences);
    const partReading = ownerInference && volumePartReading(ownerInference, pointNames(activeNaming), inferences);
    const homothety =
      equalVolumeShares && owner === rootInference?.owner && volumeChain && ownerInference?.binding.kind === 'volume.affine-scale'
        ? tr(
            'Доли на рёбрах из точки {{0}} равны. Гомотетия с центром {{0}} переводит {{1}} в {{2}}, поэтому объём умножается на куб этой доли.',
            [
              pointNames(activeNaming).plain([volumeChain.stages[0].short[0]]),
              pointNames(activeNaming).plain(volumeChain.original.tetra),
              pointNames(activeNaming).plain([...ownerInference.binding.fixed, ownerInference.binding.point]),
            ],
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
        justifications.push({
          owner,
          premises: inference.premises.map((premise) => premise.evidence),
          conclusions: inference.conclusions,
          basis,
          explanation:
            congruent && inference.binding.kind === 'metric.isosceles-altitude'
              ? tr('Равнобедренные треугольники {{0}} и {{1}} равны по трём сторонам. Их медианы к {{2}} — равные высоты.', [
                  names.plain([congruent.a, congruent.vertex, congruent.b]),
                  names.plain([congruent.a, inference.binding.vertex, congruent.b]),
                  names.plain([congruent.a, congruent.b]),
                ])
              : (homothety ??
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
            !!routineTraceGuards?.has(owner) ||
            altitudes.explainedTogether.has(owner) ||
            owner === triangularSurface?.transfer ||
            (!!equalVolumeShares && !!volumeChain?.held.some(({ app }) => app === owner)) ||
            !!squareDiagonalCertificate(inference) ||
            explainedProjection(owner) ||
            inscribedFootLine(inference, localInferences) ||
            duplicateHeightCentre(inference) ||
            (!!firstAxialDirection && owner !== firstAxialDirection && axialDirection(inference)) ||
            (!!firstAxialDirection &&
              node.owners.includes(firstAxialDirection) &&
              (inference.binding.kind === 'pyramid.height-direction' || inference.binding.kind === 'pyramid.stated-height')) ||
            (!!pairedRadiiHere && owner !== firstAxialRadius && !!axial?.radii.includes(owner)) ||
            (!!squareCentreHere && inference.binding.kind === 'regular.centre' && inference.binding.centre === axial?.centre) ||
            (!!dihedralTangentTogether && dihedralReduction?.owner === owner) ||
            (!!dihedralTangentTogether && owner === rootInference?.owner) ||
            (!!projectionTangentTogether && owner === rootInference?.owner) ||
            (!!sameRay && !!collinearDihedral(inference)) ||
            positionPremiseInNote(inference, node.inferences, inferences) ||
            (!!similar && (owner === rootEvidence?.app || owner === similarSides?.medianOwners[0])) ||
            !!namedContainment ||
            !!sameCarrierArea ||
            projectionSummary ||
            traceMemberships.includes(inference) ||
            directionExplainedByPlacement ||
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
    for (const stated of ownerAssertions) {
      if (routineTraceGuards?.has(owner)) {
        omitted = true;
        continue;
      }
      if (axialSection && evidenceKey(stated.evidence) === evidenceKey(axialSection.diameter)) {
        const { line } = pointNames(activeNaming);
        add(`${line(axialSection.chord)}=2\\cdot ${line(axialSection.radius.segment)}`);
        continue;
      }
      if (axialSection && evidenceKey(stated.evidence) === evidenceKey(axialSection.triangle) && stated.claim.kind === 'triangle-area-sq') {
        const { line, polygon } = pointNames(activeNaming);
        const area = `S_{${polygon(stated.claim.triangle)}}`;
        const base = line(axialSection.chord),
          radius = line(axialSection.radius.segment),
          height = line(axialSection.altitude.segment);
        const radiusValue = valueInContextTex(rootValue(axialSection.radius.value), 'factor');
        const heightValue = valueInContextTex(rootValue(axialSection.altitude.value), 'factor');
        add(`${area}=\\dfrac{${base}\\cdot ${height}}{2}=${radius}\\cdot ${height}`);
        add(`${area}=${heightValue}\\cdot ${radiusValue}=${rootValue(stated.claim.value).tex}`);
        continue;
      }
      if (foldedMeasures.some((ref) => evidenceKey(stated.evidence) === evidenceKey(ref))) {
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
        (explainedProjection(owner) || inscribedFootLine(ownerInference, localInferences))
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
      const diagonal = prismDiagonals.get(owner);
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
      if (assertion.claim.kind === 'angle' && sameAngle.has(evidenceKey(assertion.evidence)) && !isRoot(assertion.evidence) && !aliasOnly)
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
          const { vertex, point, image, first, second, t, fullHeight } = dividedHeight;
          const original = line([first, second]),
            shorter = line([point, image]);
          const share = `\\dfrac{${line([vertex, point])}}{${line([vertex, first])}}`;
          const secondShare = `\\dfrac{${line([vertex, image])}}{${line([vertex, second])}}`;
          add(`${secondShare}=${share}=${radToTex(t)}`);
          add(`${shorter}\\parallel ${original}`);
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
        const premise = ownerInference.premises.find(({ claim }) => claim.kind === 'directed-scale');
        const scale = premise?.claim;
        const previous = ownerInference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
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
      if (menelaus && assertion.claim.kind === 'division') {
        for (const row of menelaus.rows) add(row);
        continue;
      }
      if (isRootSquare(assertion)) {
        const root = rootDisplay(assertion);
        const perpendicular = distancePerpendicular(inferences.get(owner)!);
        if (root && perpendicular) {
          add(`${root.symbol}=${pointNames(activeNaming).line(perpendicular)}=${root.value}`);
          continue;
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
          if (ownerInference && assertion.claim.kind === 'division' && collinearDihedral(ownerInference)) {
            const names = pointNames(activeNaming);
            add(`${names.tex(assertion.claim.point)}\\in \\overleftrightarrow{${names.line([assertion.claim.a, assertion.claim.b])}}`);
            continue;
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
            [8, 12].includes(ownerInference.binding.cycle.length) &&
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
              const value = valueInContextTex(rootValue(side.value), 'factor');
              add(altitude + '^2=' + base + '^2-\\left(\\dfrac{' + base + '}{2}\\right)^2');
              add(
                altitude + '=\\dfrac{' + base + '\\sqrt{3}}{2}=\\dfrac{' + value + '\\sqrt{3}}{2}=' + rootValue(assertion.claim.value).tex,
              );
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
          if (metric?.kind === 'metric.division-length' && assertion.reading === 'positive-root' && assertion.claim.kind === 'length-sq') {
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
              if (ray?.claim.kind === 'angle' && (source === 'angle.equilateral' || source === 'angle.equilateral-median')) {
                const degrees = quantity(assertion, 'degrees');
                add(`${definition ?? degrees.symbol}=${names.angle(ray.claim.target)}=${degrees.value}`);
                continue;
              }
              if (definition && ray?.claim.kind === 'angle' && ray.claim.value.cosSign < 0 && source === 'angle.cosine') {
                const theta = names.angle(ray.claim.target);
                const cosine = quantity(assertion, 'cosine');
                add(`${definition}=180^\\circ-${theta}`);
                add(`${cosine.symbol}=-\\cos${theta}=${cosine.value}`);
                add(`\\varphi=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
                continue;
              }
            }
            if (definition && !projectionTangentTogether && !dihedralTangentTogether) add(definition);
            if (assertion.claim.value.cosSign < 0 && binding.kind === 'angle.cosine') {
              // The numerator of the cosine rule determines the sign before any squaring.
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
              if (projectionTangent && isRoot(assertion.evidence)) {
                add(`\\varphi=${angleFromValue('arccos', rootValue(assertion.claim.value.cosSquared)).tex}`);
                continue;
              }
              if (dihedralTangentTogether && owner !== legTangent.producer) {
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
              if (projectionTangentTogether && !projectionShownBefore && owner === legTangent.producer)
                add(
                  `\\varphi=${names.angle({ kind: 'line-plane', line: projectionTangent.line, plane: projectionTangent.plane })}=\\angle ${names.polygon([projectionTangent.far, projectionTangent.at, projectionTangent.foot])}`,
                );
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
                (projectionTangentTogether && owner === legTangent.producer) || dihedralTangentTogether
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
            const product = volumeChain.stages.map(({ short, full }) => `\\dfrac{${line(short)}}{${line(full)}}`).join('\\cdot ');
            add(`${measure.symbol}=${product}\\cdot V_{${polygon(volumeChain.original.tetra)}}`);
            for (const [at, { share, previous }] of volumeChain.stages.entries()) {
              const next = volumeChain.stages[at + 1]?.previous;
              const symbol = next ? `V_{${polygon(next.tetra)}}` : measure.symbol;
              const value = next ? rootValue(next.value).tex : measure.value;
              add(
                `${symbol}=${valueInContextTex(share, 'factor')}\\cdot ${valueInContextTex(rootValue(previous.value), 'factor')}=${value}`,
              );
            }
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
            add(`${factor}\\cdot ${numerator}=V_{${polygon(volume.tetra)}}=${factor}\\cdot ${denominator}\\cdot ${measure.symbol}`);
            const numeric = (length: typeof leg) => valueInContextTex(rootValue(length.value), 'factor');
            add(
              `${measure.symbol}=\\dfrac{${numerator}}{${denominator}}=\\dfrac{${numeric(leg)}\\cdot ${numeric(height)}}{${numeric(slant)}}=${measure.value}`,
            );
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
          // Products and quotients of geometric measures are read in the original units.
          if (
            assertion.expression !== undefined &&
            (/^(triangle-area|polygon-area|section-area|tetra-volume|solid-volume|polyhedron-volume)-sq$/.test(assertion.claim.kind) ||
              (assertion.claim.kind === 'length-sq' && ownerInference?.binding.kind === 'metric.right-triangle-altitude') ||
              (assertion.claim.kind === 'distance-sq' &&
                (ownerInference?.binding.kind === 'distance.from-volume' || ownerInference?.binding.kind === 'distance.equal-transfer')))
          ) {
            const measure = rootDisplay(assertion),
              symbolic = measureView(assertion.expression, 'symbol'),
              substituted = measureView(assertion.expression, 'substitution');
            if (measure && symbolic && substituted && !wide(symbolic) && !wide(substituted, true)) {
              const binding = ownerInference?.binding;
              if (binding?.kind === 'metric.right-triangle-altitude') {
                const { line } = pointNames(activeNaming);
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
            const lengthRoot =
              !rootStated &&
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
              const vectorEquality =
                assertion.claim.kind === 'directed-scale'
                  ? `${pointNames(activeNaming).vector(assertion.claim.first)}=${formatted.value}\\cdot ${pointNames(activeNaming).vector(assertion.claim.second)},\\quad `
                  : '';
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
          angleConclusion(assertion);
        }
      } catch (error) {
        if (!(error instanceof UnsupportedDisplay)) throw error;
        obligations.push({ kind: 'unsupported', node: nodeId, evidence: assertion.evidence, detail: error.message });
      }
    }
  }
  // A packed paragraph may not own its hidden premise producer. Its checked relational witness still
  // belongs on the board where the theorem first consumes it, rather than disappearing at that boundary.
  activeNaming = naming;
  const externalStart = lines.length;
  for (const assertion of byEvidence.values()) {
    if (!supporting.has(evidenceKey(assertion.evidence)) || node.owners.includes(assertion.evidence.app)) continue;
    try {
      predicate(assertion);
      const goal = conciseGoal(assertion.claim, pointNames(activeNaming));
      if (goal) notes.push(goal);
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
  for (let index = lines.length - 1; index >= 0; index--) if (!lines[index]) lines.splice(index, 1);
  let printed = physicalRows(lines);
  for (let index = 0; index < lines.length; index++) {
    const parts = splittable.get(lines[index]);
    if (!parts || printed + parts.length - 1 > STEP_ROW_LIMIT) continue;
    printed += parts.length - 1;
    lines.splice(index, 1, ...parts);
    index += parts.length - 1;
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
      const reference = meet?.kind === 'construction.parallel-intersection' && containedTraceDirection(meet);
      announcements.push(
        reference && meet?.kind === 'construction.parallel-intersection'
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
  const traceReading =
    chord ??
    traceConstructionReading(node, inferences, rootEvidence, pointNames(naming)) ??
    homotheticSectionReading(node, inferences, rootEvidence, pointNames(naming), naming) ??
    traceSimilarityReading(node, inferences, rootEvidence, pointNames(naming));
  const midpointNames = pointNames(naming);
  const midpointSection = midpointSectionReading(node, inferences, rootEvidence, {
    ...midpointNames,
    plane: (id) => midpointNames.plane(id, true),
  });
  const paragraphReading =
    midpointSection ??
    diagonalIntersectionReading(node, inferences, rootEvidence, pointNames(naming)) ??
    obliquePlaneReading(node, inferences, rootEvidence, pointNames(naming)) ??
    sameShareParallelReading(node, inferences, rootEvidence, pointNames(naming)) ??
    traceReading ??
    boxCentreVolumeReading(node, inferences, rootEvidence, pointNames(naming));
  if (paragraphReading) lines.splice(0, lines.length, ...paragraphReading.lines);
  return {
    fragment: {
      lines,
      ...(paragraphReading ? { paragraphReading } : {}),
      ...(foldedMeasures.length ? { foldedMeasures } : {}),
      notes: [...new Set(notes)],
      ...(lateral && node.owners.includes(lateral.transfer) ? { lateralArea: true as const } : {}),
      uses: [...uses],
      obligations,
      justifications,
      aliases,
      introductions: chord ? [chord.introduction] : traceReading || midpointSection?.introduces ? [] : announcements,
      reductions: [...new Set(reductions)],
      introducedClaims,
      introducedPoints,
      introducedDefinitions,
    },
    lines,
    omitted,
  };
}
