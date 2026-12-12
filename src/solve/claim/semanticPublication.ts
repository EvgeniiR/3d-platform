import { pyramidSymbol } from '../templates/symbolFigures';
import { footOnLine, footOnPlane, planeFromPoints } from '../../geometry/section';
import { regularShortChordFrame, regularShortChordRightFrame } from '../rules/regularShortChords';
import { regularPrismSurfaceGroups } from './nativeSolidReading';
import { octahedralTetrahedronStages } from './octahedralTetrahedron';
import { pyramidCentreSection, pyramidMedianSection } from './pyramidMedianSection';
import { hexagonalPrismMidlevelFrame } from '../rules/hexagonalPrismMidlevel';
import { traceConstructionGroups } from './traceConstructionReading';
import { homotheticBaseAreaOrder } from './homotheticSectionReading';
import { pyramidTrapezoidAreaSubstitution } from './pyramidTrapezoidReading';
import { interiorCevians } from './interiorCevians';
import { scaledBaseAltitudeCues } from './scaledBaseTraceReading';
import { translatedBaseTrace } from './translatedBaseTrace';
import { translatedRectangleArea } from './translatedBaseTraceReading';
import { centralHexagonGroups, midpointSectionGroups } from './midpointSectionReading';
import { boxCentreAreaOwner } from './boxCentreVolumeReading';
import { longitudinalVolumeChain } from './solidMeasureReading';
import { sharedVolumeComparisonStages } from './sharedVolumeComparison';
import { equalIsoscelesAltitudes } from './equalIsoscelesAltitudes';
import { isDisplayedClassificationEdge } from './cubeCentreClassificationReading';
import { axialTriangleRoles } from '../planning/techniques/presentations/angleLinesCarrier';
import { presentationView } from '../planning/techniques/presentationView';
import { prismTrapezoidReading, prismTrapezoidStageOptions } from './prismTrapezoidReading';
import { hexagonalPrismStripReading } from './hexagonalPrismMidlevelReading';
import { cornerCutAltitudeReading, cornerCutAltitudeStages } from './cornerCutAltitudeReading';
import {
  checkedTeachingApplications,
  completeTeachingWitnesses,
  rootAngleWitness,
  rootDistanceShareWitness,
  rootSkewProjectionWitness,
  sameWitnessRays,
  witnessCues,
  witnessPointIds,
} from '../templates/witnesses';
/** Localized presentation consumes checked mathematical assertions, never the old formula strings. */
import { radCmp, radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import { appLocale, setAppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { capitalize, displayName, plainName } from '../../math/format';
import { beyondEdge, vAdd, vCentroid, vCross, vDot, vEq, vIsZero, vLenSq, vMid, vSub, type V3 } from '../../math/vec3';
import { schoolGoalTitle, schoolIntroducedClause, schoolIntroducedTitle } from './schoolProofNames';
import { NOTE_BUDGET, type CueColor, type Cue } from '../types';
import { inTaskPlaneOrder } from '../planeNameOrder';
import { stepDefinedLabels } from '../solutionLabels';
import { planeReference } from './planes';
import { claimPoints, resolvePlane } from './truth';
import { factKey, semanticPlaneId, stableKey } from './identity';
import { semanticPlaneCue } from './planeCue';
import { extendedCutTriangle, trihedralClipBases, trihedralFaces } from './trihedralCorner';
import { trihedralClipNames } from './trihedralCutReading';
import { figureFaces, tetrahedronEdges } from './sectionTruth';
import { midpointOfParallelTrace } from '../rules/sectionParallelogramTrace';
import { proofRenderSource, renderProof } from './render';
import {
  allocateRenderNames,
  buildGraphRenderPlan,
  renderFingerprint,
  renderTopologicalOrder,
  validateGraphRenderPlan,
} from './renderGraph';
import { assertionReading, checkSemanticExplanation, proposeForBudgeting, proposeSemanticExplanation } from './semanticExplanation';
import {
  budgetSemanticNode,
  mainAssertions,
  regularHexagonRadiusTriangle,
  renderSemanticExplanationNode,
  type SemanticExplanationFragment,
} from './semanticExplanationRender';
import type { SemanticExplanationGap, SemanticExplanationNode, SemanticInference } from './semanticExplanationTypes';
import type { GraphNamingContext } from './renderGraphTypes';
import type { Application, Claim, Cycle, LineRef, ProofSnapshot, RenderedProof, RenderPlan, ReplayedProof, RuleBinding } from './types';
import { STEP_ROW_LIMIT, physicalRows } from './stepRows';
import { planarAreaCompatibility } from './planarAreaParagraph';
import { commonCutIntroductions } from './commonCutIntroductions';
import {
  equilateralPrismFaceDistance,
  oppositeEquilateralEdgeAngle,
  oppositeEquilateralEdgeHeight,
  pointLineRightTriangle,
  regularPyramidAltitudeReading,
  sharedEdgeRightDihedral,
} from './rightTriangleReading';
import { checkedPerpendicularCarrier } from './perpendicularCarrierReading';
import { hexagonalPrismChordReading } from './hexagonalPrismChordReading';

/**
 * The note of a paragraph says what follows and why, as a teacher would: one sentence per theorem, with the reason
 * attached to the fact it proves. Definitions, incidence and the given values are not narrated; where no theorem is
 * left, the note falls back to the definitions the paragraph stands on.
 */
export function mathematicalNoteParts(fragment: SemanticExplanationFragment): readonly string[] | null {
  if (fragment.paragraphReading) {
    const parts = [...new Set([...fragment.introductions, fragment.paragraphReading.note])];
    return parts.join(' ').length <= NOTE_BUDGET ? parts : null;
  }
  const covered = new Set(fragment.justifications.flatMap((reason) => reason.goals));
  const sentences = (reasons: SemanticExplanationFragment['justifications'], most: number): string[] => {
    const result: string[] = [];
    // Keep the proof order: a sentence using a perpendicular belongs after the theorem that establishes it.
    for (let start = 0; start < reasons.length;) {
      const reason = reasons[start++];
      if (reason.explanation) {
        result.push(reason.explanation);
        continue;
      }
      const facts = new Set(reason.facts),
        quantities = new Set(reason.quantities);
      while (start < reasons.length && !reasons[start].explanation && reasons[start].basis === reason.basis) {
        for (const fact of reasons[start].facts) facts.add(fact);
        for (const quantity of reasons[start].quantities) quantities.add(quantity);
        start++;
      }
      if (facts.size) result.push(tr('Получаем: {{0}} {{1}}.', [[...facts].slice(0, most).join('; '), reason.basis]));
      if (quantities.size) result.push(tr('Найдём {{0}} {{1}}.', [[...quantities].slice(0, most).join(', '), reason.basis]));
    }
    return result;
  };
  const reasons = fragment.justifications.filter((reason) => !reason.foundational && !reason.bookkeeping);
  // A predicate without a theorem of its own is still a statement of the paragraph.
  const stated = [...new Set(fragment.notes)]
    .filter((note) => !covered.has(note))
    .map((note) => capitalize(/[.!?]$/.test(note) ? note : `${note}.`));
  const wordings = (most: number, withStated: boolean): string[] => {
    const reasoned = sentences(reasons, most),
      said = withStated ? stated : [];
    const definitions =
      reasoned.length || said.length
        ? []
        : sentences(
            fragment.justifications.filter((reason) => reason.goals.length <= 3 && !reason.bookkeeping),
            most,
          );
    return [...new Set([...fragment.introductions, ...(fragment.reductions ?? []), ...reasoned, ...said, ...definitions])];
  };
  // Choose the fullest wording that fits. Mandatory introductions and geometric reductions stay; an overflow refines the paragraph.
  for (const [most, withStated] of [
    [99, true],
    [3, true],
    [2, false],
    [1, false],
  ] as const) {
    const parts = wordings(most, withStated);
    if (parts.length && parts.join(' ').length <= NOTE_BUDGET) return parts;
  }
  // A list of theorem names cannot replace their conclusions and applicability.
  // The checked paragraph refinement must separate the mathematical ideas.
  if (reasons.length) return null;
  const mandatory = [...new Set([...fragment.introductions, ...(fragment.reductions ?? [])])];
  if (mandatory.length) return mandatory.join(' ').length <= NOTE_BUDGET ? mandatory : null;
  return [tr('Используем данные условия и определения построений.')];
}
const mathematicalNote = (fragment: SemanticExplanationFragment) => {
  const parts = mathematicalNoteParts(fragment);
  if (!parts) throw Error('Semantic paragraph has over-budget mandatory mathematical wording');
  return parts.join(' ');
};

/** Claims that restate an incidence, a position or a definition: a step is never titled by one while it proves something else. */
const TRIVIAL_TITLES: ReadonlySet<string> = new Set([
  'in-plane',
  'not-in-plane',
  'on-line',
  'line-in-plane',
  'direction-in-plane',
  'division',
  'convex-polygon',
  'noncollinear',
  'not-parallel-directions',
  'not-orthogonal-directions',
  'unequal-length',
  'length-less',
  'parallel-plane-directions',
]);

const GEOMETRIC_ANGLE_REDUCTIONS: ReadonlySet<RuleBinding['kind']> = new Set([
  'angle.linear-dihedral',
  'angle.dihedral-realization',
  'angle.dihedral-half-plane',
  'angle.lines',
  'angle.planes',
  'angle.line-plane-projection',
  'angle.line-plane-section',
]);

/**
 * How many candidate orders the packing of paragraphs tries; each is derived from the structure of the proof alone. One
 * order is exact but can leave a paragraph that another order merges: four never gave more steps than the earlier packing
 * over the library corpus, and fewer orders did.
 */
const PACKING_ORDERS = 4;

/** What one step of the board holds: its formula lines and the rows they wrap into. */
const BOARD_ITEMS = 6;

/** A paragraph with at most this many rows does not stand alone while another paragraph can take it. */
const SHORT_PARAGRAPH_ROWS = 2;

/** Omitting whole checked statements is a gap; changing or adding a statement is a contradiction. */
function onlyOmittedStatements(actual: string, expected: readonly string[]): boolean {
  let remainder = actual;
  for (const statement of expected)
    if (remainder === statement) remainder = '';
    else if (remainder.startsWith(`${statement} `)) remainder = remainder.slice(statement.length + 1);
  return remainder === '';
}

function fixedNaming(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  names: RenderedProof['names'],
  sectionOrder?: RenderedProof['sectionOrder'],
  perpendicularCarrier = checkedPerpendicularCarrier(snapshot, proof),
  prismChordComparison = hexagonalPrismChordReading(snapshot, proof),
): GraphNamingContext {
  if (sectionOrder) {
    const root = proof.applications.find((app) => app.id === proof.root.app);
    const claim = root?.outputs[proof.root.output];
    const boundary =
      claim?.kind === 'section-boundary'
        ? claim
        : claim?.kind === 'section-kind' || claim?.kind === 'section-area-sq'
          ? root?.premises
              .map(({ app, output }) => proof.applications.find((candidate) => candidate.id === app)?.outputs[output])
              .find((premise) => premise?.kind === 'section-boundary' && premise.plane === claim.plane)
          : undefined;
    if (boundary?.kind !== 'section-boundary' || factKey(boundary) !== factKey({ ...boundary, cycle: sectionOrder }))
      throw Error('Displayed section order differs from the checked boundary');
  }
  const naming: GraphNamingContext = {
    names,
    sectionOrder,
    perpendicularCarrier,
    prismChordComparison,
    point(id) {
      const name = names[id],
        position = proof.points[id];
      if (name === undefined || !position) throw Error('Semantic publication lacks a displayed point');
      return { id, name, position };
    },
    planeRef(id) {
      if (!snapshot.planes[id]) throw Error('Semantic publication lacks a plane definition');
      return planeReference(snapshot.planes[id]);
    },
    plane(id) {
      const record = snapshot.planes[id];
      if (!record || !('triple' in record)) throw Error('Semantic publication requires a plane through points');
      return (record.displayOrder ?? record.triple).map((point) => naming.point(point));
    },
    forApplication() {
      return naming;
    },
  };
  return naming;
}

/**
 * A segment is lettered once in a step, whichever cues reach it: the stage's own, a witness written from the other end, or a measurement.
 * The measurement carries the length, so it stands over a bare name; between equals the later one carries the checked styling.
 * A cue without a letter marks a comparison role only and is judged against its own kind.
 */
function supersededSegment(cue: Extract<Cue, { kind: 'segment' }>, at: number, cues: readonly Cue[]): boolean {
  const ends = (segment: Extract<Cue, { kind: 'segment' }>) => [stableKey(segment.from), stableKey(segment.to)].sort().join('\0');
  const rank = (segment: Extract<Cue, { kind: 'segment' }>) => (segment.labelKind === 'measurement' ? 2 : segment.label ? 1 : 0);
  return cues.some(
    (other, position) =>
      position !== at &&
      other.kind === 'segment' &&
      ends(other) === ends(cue) &&
      (rank(cue) === 0 ? rank(other) === 0 && position > at : rank(other) > rank(cue) || (rank(other) === rank(cue) && position > at)),
  );
}

function retainedCues(cues: readonly Cue[], available: ReadonlySet<string>, names: RenderedProof['names'], proof: ReplayedProof): Cue[] {
  const positions = [...available].map((id) => proof.points[id]).filter((point): point is V3 => !!point);
  const known = (point: V3) => positions.some((value) => vEq(value, point));
  return cues.filter((cue) => {
    switch (cue.kind) {
      case 'coordinate-frame':
        return false;
      case 'point':
        return (
          known(cue.at) && (cue.label === undefined || [...available].some((id) => displayName(names[id]) === displayName(cue.label!)))
        );
      case 'segment':
      case 'vector':
        return known(cue.from) && known(cue.to);
      case 'angle':
        return known(cue.at) && known(cue.toward1) && known(cue.toward2);
      case 'plane':
        return !cue.outline || cue.outline.every(known);
      case 'polygon':
        return cue.points.every(known);
      case 'line':
        return known(cue.through);
      case 'circle':
        return known(cue.center);
      case 'body':
        return true;
    }
  });
}

/** Ordering metadata only: this relation never supplies proof ancestry, points or evidence. */
export function addPresentationPrecedence(parents: Map<string, Set<string>>, before: string, after: string): boolean {
  if (!parents.has(before) || !parents.has(after)) throw Error('Unknown presentation application');
  const pending = [before],
    seen = new Set<string>();
  // A path from before back to after would close a cycle. Original and accepted presentation dependencies both count.
  while (pending.length) {
    const id = pending.pop()!;
    if (id === after) return false;
    if (seen.has(id)) continue;
    seen.add(id);
    pending.push(...parents.get(id)!);
  }
  parents.get(after)!.add(before);
  return true;
}

/** Refine presentation paragraphs for readability without changing a mathematical application or its price. */
export function renderSemanticProof(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  originalPlan: RenderPlan,
  fixedNames: Readonly<Record<string, string>> = {},
  keepParagraphs = false,
  cueColors?: { readonly line: (line: LineRef) => CueColor; readonly plane: (id: string) => CueColor },
  sectionOrder?: RenderedProof['sectionOrder'],
  compactCentreSection = true,
): { readonly rendered: RenderedProof; readonly plan: RenderPlan } {
  const renderSource = proofRenderSource(snapshot, proof);
  const graph = renderSource.graph;
  const translatedTrace = translatedBaseTrace(proof);
  const translatedRectangle = translatedTrace && translatedRectangleArea(proof, translatedTrace);
  const { cuts, contains } = commonCutIntroductions(snapshot, graph.applications);
  const sameCut = (points: readonly string[]) =>
    contains(points) || (!!translatedTrace && points.every((point) => translatedTrace.upper.includes(point)));
  // Teaching order never authorizes a point, fact or name: the original graph remains the authority below.
  const presentationParents = new Map(graph.order.map((id) => [id, new Set(graph.dependencies.get(id)!)]));
  const anglePremises = (app: (typeof proof.applications)[number]) =>
    app.premises.filter((ref) => graph.applications.get(ref.app)!.outputs[ref.output].kind === 'angle');
  for (const reductionId of graph.order) {
    const reduction = graph.applications.get(reductionId)!;
    if (!GEOMETRIC_ANGLE_REDUCTIONS.has(reduction.binding.kind)) continue;
    if (!anglePremises(reduction).length) continue;
    const ancestors = graph.ancestry.get(reduction.id)!;
    const rayMetrics = graph.order.filter((id) => {
      const app = graph.applications.get(id)!;
      return ancestors.has(id) && app.outputs.some((claim) => claim.kind === 'angle') && !anglePremises(app).length;
    });
    const metrics = new Set(rayMetrics);
    if (reduction.binding.kind === 'angle.lines' || reduction.binding.kind === 'angle.line-plane-section') {
      for (const metric of rayMetrics) {
        const angle = graph.applications.get(metric)!;
        if (angle.binding.kind !== 'angle.right-ratio' && angle.binding.kind !== 'angle.right-tangent') continue;
        for (const side of graph.ancestry.get(metric)!) {
          const app = graph.applications.get(side)!;
          if (app.outputs.some((claim) => claim.kind === 'length-sq' || claim.kind === 'distance-sq')) metrics.add(side);
        }
      }
    }
    for (const metric of metrics) {
      for (const geometry of graph.order) {
        const app = graph.applications.get(geometry)!;
        if (!ancestors.has(geometry) || !app.outputs.length || !app.outputs.every((claim) => assertionReading(claim) === 'predicate'))
          continue;
        // Metric-dependent geometry keeps its original dependency order; shared source ancestors already precede arithmetic.
        if (graph.ancestry.get(geometry)!.has(metric) || graph.ancestry.get(metric)!.has(geometry)) continue;
        addPresentationPrecedence(presentationParents, geometry, metric);
      }
    }
  }

  const fitsPlanarArea = planarAreaCompatibility(snapshot, proof);
  const consumedOutputs = new Map<string, Set<number>>();
  for (const ref of [proof.root, ...proof.applications.flatMap((application) => application.premises)]) {
    const outputs = consumedOutputs.get(ref.app) ?? new Set<number>();
    outputs.add(ref.output);
    consumedOutputs.set(ref.app, outputs);
  }
  const rootApp = graph.applications.get(proof.root.app)!;
  const view = presentationView(proof);
  const prismStrip = hexagonalPrismStripReading(view);
  if (prismStrip) addPresentationPrecedence(presentationParents, prismStrip.boundary.id, prismStrip.perpendicular.id);
  const prismTrapezoid = prismTrapezoidReading(view);
  const prismAltitude = prismTrapezoid?.altitude;
  const prismAltitudeFoot =
    prismAltitude?.binding.kind === 'metric.isosceles-trapezoid-altitude' ? graph.introductions.get(prismAltitude.binding.foot) : undefined;
  const rootClaim = rootApp.outputs[proof.root.output];
  const triangleInference = (owner: string) => {
    const application = graph.applications.get(owner);
    if (!application) return;
    return {
      binding: application.binding,
      premises: application.premises.map((evidence) => ({
        evidence,
        claim: graph.applications.get(evidence.app)!.outputs[evidence.output],
      })),
    };
  };
  const pyramidAltitude =
    rootApp.binding.kind === 'angle.line-plane-projection'
      ? regularPyramidAltitudeReading(triangleInference(rootApp.id), triangleInference)
      : undefined;
  const projectedDihedral =
    rootApp.binding.kind === 'angle.planes' ? sharedEdgeRightDihedral(triangleInference(rootApp.id), triangleInference) : undefined;
  const distanceTriangle =
    rootApp.binding.kind === 'distance.to-line' ? pointLineRightTriangle(triangleInference(rootApp.id), triangleInference) : undefined;
  const prismFaceDistance = equilateralPrismFaceDistance(triangleInference(rootApp.id), triangleInference);
  const distanceFoot = distanceTriangle && graph.introductions.get(distanceTriangle.foot);
  const distanceTriangleOpening = distanceTriangle ? [distanceTriangle.right, ...distanceTriangle.sides] : [];
  const separateDistanceFoot =
    distanceTriangle &&
    !distanceTriangleOpening.some((id) => distanceFoot && (id === distanceFoot || graph.ancestry.get(id)!.has(distanceFoot)));
  const perpendicularCarrier = checkedPerpendicularCarrier(snapshot, proof);
  const prismChordComparison = hexagonalPrismChordReading(snapshot, proof);
  if (prismChordComparison) {
    const {
      reference,
      compared,
      feet: [first, second],
    } = prismChordComparison;
    for (const owner of compared) {
      addPresentationPrecedence(presentationParents, reference.app, owner);
      for (const { right } of [first, second]) addPresentationPrecedence(presentationParents, owner, right.app);
    }
    if (compared.length === 2) addPresentationPrecedence(presentationParents, compared[0], compared[1]);
    if (!graph.ancestry.get(first.stage)!.has(second.right.app))
      addPresentationPrecedence(presentationParents, first.stage, second.right.app);
  }
  if (projectedDihedral) {
    const lengths = new Set(
      projectedDihedral.sidesMeasured.flatMap((id) =>
        [id, ...graph.ancestry.get(id)!].filter((owner) => graph.applications.get(owner)!.outputs.some(({ kind }) => kind === 'length-sq')),
      ),
    );
    for (const id of lengths)
      for (const before of projectedDihedral.geometry)
        if (before !== id && !graph.ancestry.get(before)!.has(id)) addPresentationPrecedence(presentationParents, before, id);
  }
  const skewCarrierOwners = new Set<string>();
  const skewMetricOwners = new Set<string>();
  if (rootApp.binding.kind === 'distance.lines-plane') {
    const premises = rootApp.premises.map(({ app, output }) => ({
      app,
      claim: graph.applications.get(app)!.outputs[output],
    }));
    const height = premises.find(({ claim }) => claim.kind === 'distance-sq');
    if (height) {
      const carriers = premises.filter(
        ({ claim }) => claim.kind !== 'distance-sq' && claim.kind !== 'angle' && claim.kind !== 'not-parallel-directions',
      );
      const carrierProof = new Set(carriers.flatMap(({ app }) => [app, ...graph.ancestry.get(app)!]));
      for (const { app } of carriers) skewCarrierOwners.add(app);
      for (const id of [height.app, ...graph.ancestry.get(height.app)!]) {
        const app = graph.applications.get(id)!;
        if (
          carrierProof.has(id) ||
          app.binding.kind === 'source.admit' ||
          app.outputs.every((claim) => assertionReading(claim) === 'predicate')
        )
          continue;
        skewMetricOwners.add(id);
        for (const carrier of skewCarrierOwners) addPresentationPrecedence(presentationParents, carrier, id);
      }
    }
  }
  const directShortChordFrame = (application: Application) => {
    if (
      application.binding.kind !== 'regular.hexagon-short-chords' &&
      (application.binding.kind !== 'regular.side-altitude' || !distanceTriangle?.sides.includes(application.id))
    )
      return;
    const used = application.outputs.filter((_, index) => consumedOutputs.get(application.id)?.has(index));
    const angles =
      rootApp.binding.kind === 'section.area-goal'
        ? proof.applications.map(({ binding }) => binding)
        : distanceTriangle?.sides.includes(application.id) && distanceTriangle.projectedRight
          ? [distanceTriangle.projectedRight.binding]
          : [];
    return regularShortChordRightFrame(application.binding, used, angles);
  };
  const shortChordFrame = (application: Application) =>
    directShortChordFrame(application) ??
    (application.binding.kind === 'regular.hexagon-short-chords' ? regularShortChordFrame(application.binding) : undefined);
  const baseChord = distanceTriangle?.sides.find((id) => directShortChordFrame(graph.applications.get(id)!));
  if (separateDistanceFoot) {
    if (distanceFoot) for (const id of distanceTriangleOpening) addPresentationPrecedence(presentationParents, id, distanceFoot);
    for (const id of distanceTriangle.sides) {
      if (id !== baseChord && graph.applications.get(id)!.binding.kind !== 'source.admit')
        addPresentationPrecedence(presentationParents, distanceTriangle.right, id);
    }
    if (baseChord && distanceTriangle.projectedRight) {
      addPresentationPrecedence(presentationParents, distanceTriangle.projectedRight.owner, baseChord);
      addPresentationPrecedence(presentationParents, baseChord, distanceTriangle.right);
    }
  }
  if (rootApp.binding.kind === 'angle.line-plane-projection') {
    const foot = rootApp.premises.find((ref) => graph.applications.get(ref.app)!.outputs[ref.output].kind === 'foot-plane');
    const placement = snapshot.points[rootApp.binding.far]?.definition;
    const directDivision =
      (placement?.kind === 'division' || placement?.kind === 'midpoint') &&
      (placement.a === rootApp.binding.foot || placement.b === rootApp.binding.foot);
    const beforeMeasures = pyramidAltitude?.foot ?? (directDivision ? foot?.app : undefined);
    if (beforeMeasures)
      for (const ref of anglePremises(rootApp))
        for (const id of graph.ancestry.get(ref.app)!)
          if (
            graph.applications.get(id)!.outputs.some((claim) => claim.kind === 'length-sq') &&
            !graph.ancestry.get(beforeMeasures)!.has(id)
          )
            addPresentationPrecedence(presentationParents, beforeMeasures, id);
  }
  const axial = rootApp.binding.kind === 'angle.lines' ? axialTriangleRoles(presentationView(proof)) : null;
  if (axial) for (const radius of axial.radii) addPresentationPrecedence(presentationParents, axial.diagonal.id, radius.id);
  const dihedralCosine =
    rootApp.binding.kind === 'angle.linear-dihedral' || rootApp.binding.kind === 'angle.dihedral-realization'
      ? anglePremises(rootApp)
          .map((ref) => graph.applications.get(ref.app)!)
          .find((app) => app.binding.kind === 'angle.cosine')
      : undefined;
  const resolveClaim = ({ app, output }: Application['premises'][number]) => graph.applications.get(app)!.outputs[output];
  const pairedDihedralHeights = (() => {
    if (!dihedralCosine) return undefined;
    const [first, second] = dihedralCosine.premises.slice(0, 2).map(({ app }) => {
      const { binding, premises } = graph.applications.get(app)!;
      return { binding, premises: premises.map((ref) => ({ claim: resolveClaim(ref) })) };
    });
    return equalIsoscelesAltitudes(first, second) ? dihedralCosine.premises.map(({ app }) => graph.applications.get(app)!) : undefined;
  })();
  const sectionArea = rootClaim.kind === 'section-area-sq';
  const trapezoidAreaSubstitution = sectionArea ? pyramidTrapezoidAreaSubstitution(proof) : undefined;
  const sectionHeron = sectionArea
    ? graph.order.map((id) => graph.applications.get(id)!).find((app) => app.binding.kind === 'area.heron')
    : undefined;
  // A parallel cut already measures its short base when similarity uses a given side.
  const traceBaseMeasurements = new Map<string, string>();
  if (
    sectionArea &&
    proof.applications.some(({ binding }) => binding.kind === 'section.congruent-cevians' && binding.source === 'regular-pyramid')
  ) {
    for (const area of proof.applications) {
      if (area.binding.kind !== 'section.area-parallel-bases') continue;
      for (const ref of area.premises) {
        if (resolveClaim(ref).kind !== 'length-sq') continue;
        const measurement = graph.applications.get(ref.app)!;
        const binding = measurement.binding;
        if (
          binding.kind !== 'section.scale-length' ||
          !area.binding.bases.some((side) => side.every((point) => binding.first.includes(point)))
        )
          continue;
        const similarity = measurement.premises.find(
          (premise) =>
            resolveClaim(premise).kind === 'directed-scale' && graph.applications.get(premise.app)!.binding.kind === 'section.thales',
        );
        const statedSide = measurement.premises.find(
          (premise) => resolveClaim(premise).kind === 'length-sq' && graph.applications.get(premise.app)!.binding.kind === 'source.admit',
        );
        if (similarity && statedSide) traceBaseMeasurements.set(measurement.id, similarity.app);
      }
    }
  }
  // Grouping hints over existing checked claims, never a second proof language.
  const phase = (id: string): string | undefined => {
    if (!sectionArea || traceBaseMeasurements.has(id)) return undefined;
    if (id === trapezoidAreaSubstitution) return 'area';
    const app = graph.applications.get(id)!;
    if (app.rule === 'source.admit' || app.rule.startsWith('definition.')) return undefined;
    const claims = app.outputs.filter((_, output) => consumedOutputs.get(id)?.has(output));
    if (claims.some((claim) => claim.kind === 'section-boundary')) return 'boundary';
    if (claims.some((claim) => claim.kind === 'shape' || claim.kind === 'square' || claim.kind === 'regular-polygon')) return 'shape';
    if (claims.some((claim) => claim.kind === 'length-sq')) return 'metric';
    if (claims.some((claim) => claim.kind === 'polygon-area-sq' || claim.kind === 'triangle-area-sq')) return 'area';
    return undefined;
  };
  const boundary = graph.order.find((id) => phase(id) === 'boundary');
  if (boundary) {
    for (const measurement of traceBaseMeasurements.keys()) addPresentationPrecedence(presentationParents, measurement, boundary);
    for (const id of graph.order) {
      const role = phase(id);
      if (role && role !== 'boundary') addPresentationPrecedence(presentationParents, boundary, id);
    }
    const section = graph.applications.get(boundary)!.binding;
    if (section.kind === 'section.boundary') {
      const sectionAncestors = graph.ancestry.get(boundary)!;
      for (const id of sectionAncestors) {
        const membership = graph.applications.get(id)!.binding;
        if (membership.kind !== 'section.parallel-membership' || membership.plane !== section.plane) continue;
        for (const constructionId of sectionAncestors) {
          const construction = graph.applications.get(constructionId)!.binding;
          if (
            construction.kind === 'construction.line-intersection' &&
            [construction.first, construction.second].some((line) => line.includes(membership.through) && line.includes(membership.point))
          )
            addPresentationPrecedence(presentationParents, id, constructionId);
        }
      }
    }
  }
  if (rootApp.binding.kind === 'section.kind-goal' && rootApp.binding.value === 'parallelogram') {
    const { plane } = rootApp.binding;
    const memberships = proof.applications.filter(
      ({ binding }) => binding.kind === 'section.parallel-membership' && binding.plane === plane,
    );
    for (const chord of proof.applications) {
      if (chord.binding.kind !== 'section.parallel-chord-intercept') continue;
      const { point } = chord.binding;
      const membership = memberships.find(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === point);
      if (!membership) continue;
      for (const construction of proof.applications) {
        const meet = construction.binding;
        if (
          meet.kind === 'construction.parallel-intersection' &&
          meet.through === point &&
          memberships.some(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === meet.point)
        )
          addPresentationPrecedence(presentationParents, membership.id, construction.id);
      }
    }
  }
  for (const shape of graph.order.filter((id) => phase(id) === 'shape'))
    for (const metric of graph.order.filter((id) => phase(id) === 'metric')) addPresentationPrecedence(presentationParents, shape, metric);
  // A rectangle drawn by translating a trace can establish the closed contour and its right angle together.
  const oneIdea = (owners: readonly string[]) => {
    if (owners.some((id) => skewCarrierOwners.has(id)) && owners.some((id) => skewMetricOwners.has(id))) return false;
    if (prismAltitudeFoot && prismTrapezoid?.legs.some(({ id }) => owners.includes(id)) && owners.includes(prismAltitudeFoot)) return false;
    if (prismStrip && owners.includes(prismStrip.boundary.id) && owners.includes(prismStrip.trace.id)) return false;
    if (
      separateDistanceFoot &&
      (owners.includes(distanceTriangle.altitude) || (distanceFoot && owners.includes(distanceFoot))) &&
      distanceTriangleOpening.some((id) => owners.includes(id) && graph.applications.get(id)!.binding.kind !== 'source.admit')
    )
      return false;
    const phases = new Set(owners.map(phase).filter(Boolean));
    if (
      translatedRectangle &&
      [translatedRectangle.boundary, translatedRectangle.rectangle, ...translatedRectangle.transfers].every((id) => owners.includes(id)) &&
      !phases.has('metric') &&
      !phases.has('area')
    )
      return true;
    // Lengths and shape can share a step. Other boundaries and areas stand alone.
    return new Set([...phases].map((role) => (role === 'shape' || role === 'metric' ? 'figure' : role))).size <= 1;
  };
  const drawParagraph = (
    applications: readonly Application[],
    inferences: readonly SemanticInference[],
    active: GraphNamingContext,
    available: ReadonlySet<string>,
    skewOpening = false,
  ) => {
    const pyramid = rootApp.binding.kind === 'body.pyramid' ? rootApp.binding : undefined;
    const named = new Map<string, ReturnType<GraphNamingContext['point']>>();
    const cues: Cue[] = [];
    const comparedPlanes = new Set(
      applications.flatMap((app) =>
        app.binding.kind === 'section.area-projection' || app.binding.kind === 'angle.area-projection'
          ? [app.binding.first, app.binding.second]
          : [],
      ),
    );
    const diagonalFaces = new Set(
      applications.flatMap(({ binding }) =>
        binding.kind === 'area.square-face-diagonals' ? trihedralFaces(binding).map((cycle) => factKey({ kind: 'square', cycle })) : [],
      ),
    );
    const drawnSegments = new Set<string>(),
      drawnPlanes = new Set<string>(),
      clearMarkers = new Set<string>();
    const point = (id: string) => {
      const value = active.point(id);
      named.set(id, value);
      return value;
    };
    const segment = (line: LineRef, extensionOf?: LineRef, color?: CueColor) => {
      const first = point(line[0]),
        second = point(line[1]);
      const key = JSON.stringify([...line].sort());
      if (drawnSegments.has(key)) return;
      drawnSegments.add(key);
      const height = pyramid && line.includes(pyramid.foot) && line.includes(pyramid.apex);
      if (!vEq(first.position, second.position))
        cues.push({
          kind: 'segment',
          from: first.position,
          to: second.position,
          label: `${displayName(first.name)}${displayName(second.name)}`,
          color: color ?? (height ? 'a' : (cueColors?.line(extensionOf ?? line) ?? 'aux')),
          ...(extensionOf && { dashed: true }),
        });
    };
    const drawCommonDiagonalMidpoint = ({
      cycle: [a, b, c, d],
      point: centre,
    }: Extract<Application['binding'], { kind: 'section.diagonal-midpoints' }>) => {
      segment([a, c], undefined, 'a');
      segment([b, d], undefined, 'b');
      point(centre);
      clearMarkers.add(centre);
    };
    const extendCarrier = (carrier: LineRef, id: string) => {
      const end = beyondEdge({ from: point(carrier[0]).position, to: point(carrier[1]).position }, point(id).position);
      if (end) segment([carrier[end === 'from' ? 0 : 1], id], carrier);
    };
    const plane = (id: string, label?: string) => {
      if (comparedPlanes.has(id)) return;
      const key = semanticPlaneId(snapshot.planes[id]);
      if (drawnPlanes.has(key)) return;
      drawnPlanes.add(key);
      const cue = semanticPlaneCue(snapshot, active, id, cueColors?.plane(id) ?? 'aux');
      if (id === perpendicularCarrier?.plane) {
        const points = perpendicularCarrier.triple.map(point);
        cues.push({ ...cue, outline: points.map(({ position }) => position), label: points.map(({ name }) => displayName(name)).join('') });
        return;
      }
      const outline = pyramid?.basePlane === id ? pyramid.base.map((vertex) => point(vertex).position) : cue.outline;
      cues.push({ ...cue, ...(label ? { label } : {}), ...(outline ? { outline } : {}) });
    };
    const traceWitnesses = (trace: Extract<Application['binding'], { kind: 'position.parallel-plane-traces' }>) => {
      plane(trace.firstPlane);
      plane(trace.secondPlane);
      plane(trace.cutting);
      segment(trace.first);
      segment(trace.second);
    };
    if (rootApp.binding.kind === 'section.kind-goal' || rootApp.binding.kind === 'section.area-goal') {
      for (const { binding } of applications) {
        if (binding.kind !== 'construction.midpoint') continue;
        const midpoint = binding.point;
        const midline = applications.find(
          ({ binding: candidate }) =>
            candidate.kind === 'section.thales-converse' &&
            candidate.second.includes(midpoint) &&
            applications.some(({ binding }) => binding.kind === 'section.parallel-membership' && binding.point === midpoint),
        )?.binding;
        if (midline?.kind !== 'section.thales-converse') continue;
        clearMarkers.add(midpoint);
        segment([binding.a, binding.b]);
        segment(midline.second);
      }
    }
    for (const application of applications) {
      // The projection theorem supplies both compared contours; source ports certify
      // correspondence and do not add separate perpendicular construction drawings.
      if (comparedPlanes.size && application.rule === 'source.admit') continue;
      const outputs = application.outputs.filter(
        (claim, index) => consumedOutputs.get(application.id)?.has(index) && isDisplayedClassificationEdge(application.binding, claim),
      );
      for (const id of [...application.introduces, ...outputs.flatMap((claim) => claimPoints(snapshot, claim))]) point(id);
      if (application.binding.kind === 'measure.trace-meeting' && application.binding.measure === 'ratio') {
        const target = application.binding;
        const ref = snapshot.planes[target.plane];
        const draw = applications.find(
          ({ binding }) => binding.kind === 'construction.parallel-intersection' && binding.point === target.point,
        )?.binding;
        const thales = applications.some(({ binding }) => binding.kind === 'section.thales' && binding.second.includes(target.point));
        if (
          ref &&
          'definition' in ref &&
          ref.definition.form === 'parallel-line' &&
          thales &&
          draw?.kind === 'construction.parallel-intersection' &&
          ref.definition.line.every((point) => draw.direction.includes(point))
        ) {
          plane(target.plane, 'α');
          segment(ref.definition.points);
        }
      }
      const binding = application.binding;
      if (
        rootApp.binding.kind === 'section.kind-goal' &&
        rootApp.binding.value === 'trapezoid' &&
        binding.kind === 'relation.scaled-lengths-unequal' &&
        outputs.some((claim) => claim.kind === 'unequal-length')
      ) {
        segment(binding.first, undefined, 'a');
        segment(binding.second, undefined, 'b');
        segment(binding.reference);
      }
      if (
        rootApp.binding.kind === 'section.kind-goal' &&
        rootApp.binding.value === 'parallelogram' &&
        binding.kind === 'section.parallel-chord-intercept'
      ) {
        const corner = binding.cycle[2];
        segment([binding.reference, binding.point]);
        segment([corner, binding.through]);
        segment([binding.through, binding.point]);
        segment([binding.reference, corner]);
      }
      if (
        translatedTrace &&
        application.id === translatedTrace.second.id &&
        applications.some(({ id }) => id === translatedTrace.first.id)
      ) {
        const { lower, upper, shift } = translatedTrace;
        segment(lower);
        segment(upper);
        segment([lower[0], upper[0]]);
        segment([lower[1], upper[1]]);
        segment(shift);
      } else if (binding.kind === 'section.thales' && application.id === translatedTrace?.trace.app.id) {
        segment(binding.second);
        segment(binding.first);
      }
      if (application.binding.kind === 'construction.line-intersection') {
        const meet = application.binding;
        for (const carrier of [meet.first, meet.second]) {
          segment(carrier);
          extendCarrier(carrier, meet.point);
        }
      }
      if (binding.kind === 'section.menelaus') {
        const division = outputs.find((claim) => claim.kind === 'division');
        const crossing = division && interiorCevians(binding, application.premises.map(resolveClaim), division);
        if (crossing) extendCarrier([crossing.vertex, crossing.middle], crossing.outer);
      }
      if (rootApp.binding.kind === 'position.concurrent') {
        const binding = application.binding;
        if (binding.kind === 'section.thales-converse') {
          segment(binding.second);
        } else if (binding.kind === 'section.diagonal-midpoints') {
          const [a, b, c, d] = binding.cycle;
          segment([a, c]);
          segment([b, d]);
        }
      }
      if (rootApp.binding.kind === 'section.area-goal') {
        if (binding.kind === 'section.diagonal-midpoints') drawCommonDiagonalMidpoint(binding);
        if (binding.kind === 'construction.midpoint') {
          // The construction card can show both diagonals of the parallelogram reused by the next step.
          const diagonals = proof.applications.find(
            (app) =>
              app.binding.kind === 'section.diagonal-midpoints' &&
              app.premises.some(({ app }) => app === application.id) &&
              app.binding.cycle.every((id) => available.has(id)),
          )?.binding;
          if (diagonals?.kind === 'section.diagonal-midpoints') drawCommonDiagonalMidpoint(diagonals);
        }
      }
      if (
        rootApp.binding.kind === 'position.parallel-lines' &&
        application.binding.kind === 'section.parallelogram' &&
        outputs.some((claim) => claim.kind === 'parallel-directions') &&
        inferences.some((inference) => inference.owner === application.id && inference.boxFaceDiagonals)
      ) {
        const [a, b, c, d] = application.binding.cycle;
        segment([a, b]);
        segment([b, c]);
        segment([c, d]);
        segment([d, a]);
      }
      if (rootApp.binding.kind === 'position.parallel-planes' && application.binding.kind === 'position.outside-spanned') {
        segment(application.binding.through);
        plane(application.binding.support);
      }
      // The opposite-edge volume theorem reads the tetrahedron of both lines: its six edges include the ones across them.
      if (application.binding.kind === 'distance.lines-volume') {
        const vertices = [...application.binding.first, ...application.binding.second];
        for (let at = 0; at < vertices.length; at++)
          for (let next = at + 1; next < vertices.length; next++) segment([vertices[at], vertices[next]]);
      }
      if (
        rootApp.binding.kind === 'distance.from-volume' &&
        application.binding.kind === 'incidence.parallel-carrier' &&
        rootApp.premises.some((ref) => ref.app === application.id)
      )
        plane(application.binding.plane);
      if (application.binding.kind === 'distance.from-volume') {
        // The height comparison reads the same tetrahedron over its checked triangular base.
        const [a, b, c] = application.binding.base;
        segment([a, b]);
        segment([b, c]);
        segment([c, a]);
        if (application.id === rootApp.id) plane(application.binding.plane);
      }
      if (application.binding.kind === 'area.base-altitude') {
        const { triangle, vertex, foot } = application.binding;
        const [first, second] = triangle.filter((id) => id !== vertex);
        segment([first, second]);
        segment([vertex, foot]);
      }
      if (application.binding.kind === 'area.right-triangle') {
        const { triangle, rightVertex } = application.binding;
        for (const vertex of triangle) if (vertex !== rightVertex) segment([rightVertex, vertex]);
      }
      if (application.binding.kind === 'area.isosceles') {
        const { vertex, triangle } = application.binding;
        const [first, second] = triangle.filter((id) => id !== vertex);
        segment([first, second]);
      }
      if (application.binding.kind === 'area.edge-scale') {
        const { a, b, point: divided, fixed } = application.binding;
        segment([a, b]);
        for (const claim of outputs) {
          if (claim.kind !== 'triangle-area-sq') continue;
          const end = claim.triangle.find((vertex) => vertex !== divided && vertex !== fixed);
          if (end) segment([end, divided]);
        }
      }
      // The inverse projection theorem compares a triangle with its projection; each stands for its plane.
      if (application.binding.kind === 'angle.area-projection') {
        const { triangle, projected } = application.binding;
        for (const [contour, color] of [
          [triangle, 'a'],
          [projected, 'b'],
        ] as const)
          cues.push({
            kind: 'polygon',
            points: contour.map((id) => point(id).position),
            color,
            label: contour.map((id) => displayName(point(id).name)).join(''),
          });
      }
      if (pyramid && application.id === rootApp.id) {
        const apex = point(pyramid.apex).position;
        const base = pyramid.base.map((id) => point(id).position);
        base.forEach((vertex, at) =>
          cues.push({ kind: 'polygon', points: [vertex, base[(at + 1) % base.length], apex], color: 'b', filled: true }),
        );
      }
      if (application.binding.kind === 'body.prism' && application.binding.base.length === 3) {
        const { base, top } = application.binding;
        base.forEach((vertex, at) => segment([vertex, top[at]]));
      }
      if (application.binding.kind === 'section.boundary' && application.binding.cycle.length === 3) {
        const [a, b, c] = application.binding.cycle;
        segment([a, b]);
        segment([b, c]);
        segment([c, a]);
      }
      if (rootApp.binding.kind === 'section.kind-goal' && binding.kind === 'section.parallelogram-trace-division') {
        const midpoint = midpointOfParallelTrace(binding, application.premises.map(resolveClaim));
        if (midpoint) {
          const { at, a, e, first, second } = midpoint;
          for (const triangle of [
            [at, a, first],
            [at, e, second],
          ])
            for (let i = 0; i < triangle.length; i++) segment([triangle[i], triangle[(i + 1) % triangle.length]]);
        }
      }
      if (
        binding.kind === 'position.parallel-plane-traces' &&
        (rootApp.binding.kind === 'section.kind-goal' || rootApp.binding.kind === 'section.area-goal')
      ) {
        traceWitnesses(binding);
      }
      if (
        binding.kind === 'section.shape' &&
        (rootApp.binding.kind === 'section.kind-goal' || rootApp.binding.kind === 'section.area-goal') &&
        (binding.property === 'parallelogram' || binding.property === 'rectangle')
      ) {
        const parent =
          binding.property === 'parallelogram'
            ? application
            : application.premises
                .map(({ app }) => graph.applications.get(app))
                .find((app) => app?.binding.kind === 'section.shape' && app.binding.property === 'parallelogram');
        for (const { app } of parent?.premises ?? []) {
          const traces = graph.applications.get(app)?.binding;
          if (traces?.kind === 'position.parallel-plane-traces') traceWitnesses(traces);
        }
      }
      if (
        binding.kind === 'metric.congruent-right-triangles' &&
        (rootApp.binding.kind === 'section.kind-goal' || rootApp.binding.kind === 'section.area-goal')
      ) {
        for (const [at, first, second] of [binding.first, binding.second]) {
          segment([at, first]);
          segment([at, second]);
          segment([first, second]);
        }
      }
      if (binding.kind === 'section.parallelogram-bimedian') {
        const { first, second, centre } = binding;
        point(centre);
        segment([first, second]);
        if (rootApp.binding.kind === 'section.area-goal') {
          const diagonals = application.premises
            .map(({ app }) => graph.applications.get(app)?.binding)
            .find((premise) => premise?.kind === 'section.diagonal-midpoints' && premise.point === centre);
          if (diagonals?.kind === 'section.diagonal-midpoints') drawCommonDiagonalMidpoint(diagonals);
        }
      }
      if (binding.kind === 'section.parallel-edge-cuts') {
        segment([binding.cycle[0], binding.cycle[1]]);
        segment([binding.reference[0], binding.reference[1]]);
      }
      if (application.binding.kind === 'section.hexagonal-prism-midlevel') {
        const { midpoint, diagonal, mirrored, axis, level, laterals } = hexagonalPrismMidlevelFrame(application.binding);
        const [a, b] = application.binding.base;
        for (const line of [diagonal, mirrored, axis, level, laterals[1], laterals[2], [a, b] as const]) segment(line);
        point(midpoint);
        const reference = application.premises
          .map(({ app }) => graph.applications.get(app)?.binding)
          .find((binding) => binding?.kind === 'section.direction-transfer');
        if (reference?.kind === 'section.direction-transfer') segment(reference.reference);
      }
      if (application.binding.kind === 'section.cube-midpoint-chords') {
        const points = application.binding.cycle.slice(0, 4);
        for (const { app, output } of application.premises) {
          const claim = graph.applications.get(app)?.outputs[output];
          if (claim?.kind === 'division' && points.includes(claim.point)) segment([claim.a, claim.b]);
        }
      }
      for (const claim of outputs) {
        if (claim.kind === 'length-sq') segment(claim.segment);
        else if (claim.kind === 'length-ratio-sq') {
          segment(claim.numerator);
          segment(claim.denominator);
        } else if (claim.kind === 'angle') {
          const target = claim.target;
          if (target.kind === 'lines') {
            segment(target.first);
            segment(target.second);
          } else if (target.kind === 'rays') {
            segment([target.at, target.first]);
            segment([target.at, target.second]);
          } else if (target.kind === 'line-plane') {
            segment(target.line);
            plane(target.plane);
          } else if (target.kind === 'planes') {
            plane(target.first);
            plane(target.second);
          } else segment(target.edge);
        } else if (claim.kind === 'planes-perpendicular' || claim.kind === 'planes-parallel') {
          plane(claim.first);
          plane(claim.second);
        } else if (claim.kind === 'line-position' || claim.kind === 'distance-between-lines-sq') {
          segment(claim.first);
          segment(claim.second);
        } else if (claim.kind === 'segments-concurrent') {
          claim.segments.forEach((line) => segment(line));
        } else if (claim.kind === 'distance-to-line-sq') segment(claim.line);
        else if (claim.kind === 'distance-sq') plane(claim.plane);
        else if (claim.kind === 'square-bipyramid-boundary') {
          cues.push(...claim.faces.map((face): Cue => ({ kind: 'polygon', points: face.map((id) => point(id).position), color: 'aux' })));
        } else if (claim.kind === 'bipyramid-poles' || claim.kind === 'bipyramid-partition') {
          segment(claim.poles);
          if (claim.kind === 'bipyramid-partition') {
            const [a, b, c, d] = claim.equator;
            segment([a, c]);
            segment([b, d]);
          }
          cues.push({ kind: 'polygon', points: claim.equator.map((id) => point(id).position), color: 'aux' });
        } else if (claim.kind === 'on-line') segment(claim.line);
        else if (claim.kind === 'foot-line') {
          segment(claim.line);
          segment([claim.point, claim.foot]);
          extendCarrier(claim.line, claim.foot);
        } else if (
          claim.kind === 'orthogonal-directions' ||
          claim.kind === 'parallel-directions' ||
          (claim.kind === 'not-parallel-directions' &&
            (binding.kind === 'section.parallelogram-trace-direction' ||
              (binding.kind === 'section.nonparallel' &&
                applications.some(
                  (app) =>
                    app.binding.kind === 'construction.parallel-intersection' && app.premises.some(({ app }) => app === application.id),
                )))) ||
          claim.kind === 'equal-directed-segments' ||
          claim.kind === 'equal-length'
        ) {
          segment(claim.first);
          segment(claim.second);
          if (claim.kind === 'orthogonal-directions') {
            const at = claim.first.find((id) => claim.second.includes(id));
            if (at) {
              const first = claim.first.find((id) => id !== at)!,
                second = claim.second.find((id) => id !== at)!;
              cues.push({
                kind: 'angle',
                at: point(at).position,
                toward1: point(first).position,
                toward2: point(second).position,
                color: 'aux',
              });
            }
          }
        } else if (claim.kind === 'line-perp-plane' || claim.kind === 'line-in-plane' || claim.kind === 'line-plane-parallel') {
          segment(claim.line);
          plane(claim.plane);
        } else if (claim.kind === 'foot-plane') {
          segment([claim.point, claim.foot]);
          plane(claim.plane);
        } else if (claim.kind === 'centre') {
          const [a, b, c, d] = claim.square;
          segment([a, c]);
          segment([b, d]);
        } else if (claim.kind === 'triangle-area-sq')
          cues.push({ kind: 'polygon', points: claim.triangle.map((id) => point(id).position), color: cueColors ? 'aux' : 'a' });
        else if ('cycle' in claim)
          cues.push({
            kind: 'polygon',
            points: claim.cycle.map((id) => point(id).position),
            color: cueColors ? 'aux' : 'a',
            ...(((rootApp.binding.kind === 'position.concurrent' && claim.kind === 'shape') ||
              (claim.kind === 'square' && diagonalFaces.has(factKey(claim)))) && {
              label: claim.cycle.map((id) => displayName(point(id).name)).join(''),
            }),
          });
      }
      if (binding.kind === 'metric.right-triangle-altitude' && application.id === distanceTriangle?.altitude) {
        segment([binding.at, binding.a]);
        segment([binding.at, binding.b]);
        segment([binding.a, binding.b]);
        segment([binding.at, binding.foot]);
      }
      if (application.binding.kind === 'metric.foot-line-lengths') {
        const { a, foot } = application.binding;
        if (a !== foot) segment([a, foot]);
      }
      if (binding.kind === 'area.square-face-diagonals')
        for (const [, first, , second] of trihedralFaces(binding)) segment([first, second]);
      // Show the base as well as the two rays when a triangle supplies the angle.
      if (binding.kind === 'angle.cosine' || binding.kind === 'angle.equilateral' || binding.kind === 'angle.isosceles-apex')
        segment([binding.a, binding.b]);
      if (rootApp.binding.kind === 'section.area-goal' && binding.kind === 'section.nonparallel') {
        segment(binding.first);
        segment(binding.second);
      }
      if (rootApp.binding.kind === 'section.area-goal' && binding.kind === 'metric.affine-length') {
        const { a, b, point: cut, vertex } = binding;
        segment([a, cut]);
        segment([cut, b]);
        segment([vertex, cut]);
      }
      // The angle between lines is read on the rays of its definition, which may stand away from both lines.
      if (application.binding.kind === 'angle.lines') {
        segment([application.binding.at, application.binding.a]);
        segment([application.binding.at, application.binding.b]);
      }
      if (application.binding.kind === 'angle.dihedral-half-plane') {
        const { edge } = application.binding;
        for (const witness of inferences.find(({ owner }) => owner === application.id)?.nativeDihedralSides ?? []) {
          if (!witness.side) continue;
          segment(witness.side);
          const pointOnEdge = witness.side.find((id) => edge.includes(id));
          if (pointOnEdge) segment([pointOnEdge, witness.point]);
        }
      }
      // The three perpendiculars theorem reads the perpendicular and the projection of the inclined line.
      if (application.binding.kind === 'perpendicular.three') {
        segment([application.binding.point, application.binding.projection]);
        segment([application.binding.projection, application.binding.foot]);
      }
      if (application.binding.kind === 'area.projected-right-triangle') {
        const { triangle, vertex, projection, foot } = application.binding;
        segment([vertex, projection]);
        segment([projection, foot]);
        segment([vertex, foot]);
        for (const end of triangle) if (end !== vertex) segment([projection, end]);
        cues.push({
          kind: 'angle',
          at: point(projection).position,
          toward1: point(vertex).position,
          toward2: point(foot).position,
          color: 'aux',
        });
      }
      if (application.binding.kind === 'pyramid.face-apothem') {
        const { apex, centre, midpoint, side } = application.binding;
        segment(side);
        segment([apex, midpoint]);
        clearMarkers.add(midpoint);
        cues.push({
          kind: 'angle',
          at: point(midpoint).position,
          toward1: point(apex).position,
          toward2: point(side[0]).position,
          color: 'aux',
        });
        if (centre) {
          segment([apex, centre]);
          segment([centre, midpoint]);
          cues.push({
            kind: 'angle',
            at: point(centre).position,
            toward1: point(apex).position,
            toward2: point(midpoint).position,
            color: 'aux',
          });
        }
      }
      if (application.binding.kind === 'pyramid.projected-median-length') {
        const { apex, centre, midpoint, point: cut, projection, vertex } = application.binding;
        segment([apex, centre]);
        segment([vertex, midpoint]);
        segment([cut, projection]);
        segment([cut, midpoint]);
        cues.push({
          kind: 'angle',
          at: point(projection).position,
          toward1: point(cut).position,
          toward2: point(midpoint).position,
          color: 'aux',
        });
      }
      if (application.binding.kind === 'perpendicular.bisector-plane') {
        const { ends, midpoint, plane: carrier, witnesses } = application.binding;
        segment(ends);
        segment([ends[0], midpoint]);
        plane(carrier);
        witnesses.forEach(point);
        segment([midpoint, witnesses[0]]);
        cues.push({
          kind: 'angle',
          at: point(midpoint).position,
          toward1: point(ends[0]).position,
          toward2: point(witnesses[0]).position,
          color: 'aux',
        });
        clearMarkers.add(midpoint);
      }
      if (application.binding.kind === 'regular.centre') {
        const { centre } = application.binding;
        const division = application.premises
          .map(({ app, output }) => graph.applications.get(app)?.outputs[output])
          .find((claim) => claim?.kind === 'division' && claim.point === centre);
        if (division?.kind === 'division') segment([division.a, division.b]);
      }
      if (application.binding.kind === 'square.midpoint-radius') {
        const {
          square: [first, second],
          centre,
          midpoint,
        } = application.binding;
        segment([centre, first]);
        segment([centre, second]);
        cues.push({
          kind: 'angle',
          at: point(midpoint).position,
          toward1: point(centre).position,
          toward2: point(first).position,
          color: 'aux',
        });
      }
      if (rootApp.binding.kind === 'solid.surface-sum') {
        const b = application.binding;
        if (b.kind === 'regular.radius' && b.sideMidpoint) {
          segment([b.centre, b.sideMidpoint]);
          const division = application.premises
            .map(({ app, output }) => graph.applications.get(app)?.outputs[output])
            .find((claim) => claim?.kind === 'division' && claim.point === b.sideMidpoint);
          if (division?.kind === 'division') segment([b.centre, division.a]);
        } else if (b.kind === 'section.area-rectangle') {
          for (const { app, output } of application.premises) {
            const dimension = graph.applications.get(app)?.outputs[output];
            if (dimension?.kind === 'length-sq') segment(dimension.segment);
          }
        }
      }
      if (application.binding.kind === 'volume.affine-scale') {
        const { a, b, point: cut } = application.binding;
        segment([a, b]);
        segment([a, cut]);
      }
      if (application.binding.kind === 'octahedron.central-axes') {
        const { equator, poles } = application.binding;
        segment(poles);
        segment([equator[0], equator[2]]);
      }
      if (rootApp.binding.kind === 'solid.octahedron-volume' && application.binding.kind === 'regular.radius') {
        const { cycle, vertex } = application.binding;
        if (cycle.length === 4 && rootApp.binding.poles.includes(vertex) && rootApp.binding.poles.every((pole) => cycle.includes(pole))) {
          segment([cycle[0], cycle[2]]);
          segment([cycle[1], cycle[3]]);
          cues.push({
            kind: 'polygon',
            points: cycle.map((id) => point(id).position),
            label: cycle.map((id) => displayName(point(id).name)).join(''),
            color: 'aux',
          });
        }
      }
      const compared = prismChordComparison?.compared.includes(application.id) ? prismChordComparison : undefined;
      if (application.binding.kind === 'regular.hexagon-short-chords' || application.id === baseChord || compared) {
        if (compared) {
          const reference = graph.applications.get(compared.reference.app)!.outputs[compared.reference.output];
          const onVertexLevel = compared.feet.some(({ chord, onVertexLevel }) => chord.app === application.id && onVertexLevel);
          if (reference.kind === 'length-sq' && (!onVertexLevel || application.id === compared.translationOwner))
            segment(reference.segment, undefined, 'a');
          if (onVertexLevel) segment(compared.translated, undefined, 'b');
          for (const { chord } of compared.feet) {
            if (chord.app !== application.id) continue;
            const length = application.outputs[chord.output];
            if (length.kind === 'length-sq') segment(length.segment, undefined, 'b');
          }
        }
        const frame = compared ? undefined : shortChordFrame(application);
        if (frame) {
          segment(frame.diameter);
          segment(frame.side);
          segment(frame.chords[0]);
          const [a, right, b] = frame.right;
          const first = point(a).position,
            corner = point(right).position,
            second = point(b).position;
          cues.push({ kind: 'angle', at: corner, toward1: first, toward2: second, color: 'aux' });
        }
      }
      if (application.binding.kind === 'regular.side-altitude' && application.id !== baseChord && !compared) {
        const { cycle, vertex, side, foot } = application.binding;
        const opposite = side.find((end) => end !== foot);
        const measuresAltitude = application.outputs.some(
          (claim, output) => claim.kind === 'length-sq' && consumedOutputs.get(application.id)?.has(output),
        );
        if (
          measuresAltitude &&
          cycle.length === 6 &&
          side.includes(foot) &&
          opposite &&
          (cycle.indexOf(vertex) - cycle.indexOf(opposite) + 6) % 6 === 3
        )
          segment([vertex, opposite]);
      }
      if (application.binding.kind === 'regular.inscribed-right-angle' || application.binding.kind === 'regular.hexagon-diameter')
        segment(application.binding.diameter);
      if (application.binding.kind === 'regular.hexagon-diameter') segment(application.binding.side);
    }
    for (const inference of inferences) {
      const { binding, octahedronDiagonal, octahedronSquareAxis, rightAngleSquare, boxNormalEdges } = inference;
      const triangle = rootApp.binding.kind === 'section.area-goal' && regularHexagonRadiusTriangle(inference);
      if (triangle) {
        const [first, centre, second] = triangle;
        segment([first, second]);
        segment([centre, first]);
        segment([centre, second]);
        cues.push({
          kind: 'angle',
          at: point(centre).position,
          toward1: point(first).position,
          toward2: point(second).position,
          label: '∠' + triangle.map((id) => displayName(point(id).name)).join(''),
          color: 'aux',
        });
      }
      const centralSquare =
        binding.kind === 'square.diagonals'
          ? binding.square
          : binding.kind === 'area.right-triangle' || binding.kind === 'area.base-altitude'
            ? rightAngleSquare
            : undefined;
      if (centralSquare && octahedronSquareAxis) {
        if (binding.kind === 'square.diagonals') {
          segment([centralSquare[0], centralSquare[2]]);
          segment([centralSquare[1], centralSquare[3]]);
        }
        if (binding.kind === 'area.right-triangle') {
          const { rightVertex, triangle } = binding;
          const [first, second] = triangle.filter((vertex) => vertex !== rightVertex);
          segment([rightVertex, first]);
          segment([rightVertex, second]);
          const at = point(rightVertex).position,
            toward1 = point(first).position,
            toward2 = point(second).position;
          const existing = cues.findIndex(
            (cue) =>
              cue.kind === 'angle' &&
              vEq(cue.at, at) &&
              ((vEq(cue.toward1, toward1) && vEq(cue.toward2, toward2)) || (vEq(cue.toward2, toward1) && vEq(cue.toward1, toward2))),
          );
          const angle: Cue = {
            kind: 'angle',
            at,
            toward1,
            toward2,
            color: 'aux',
            label: `∠${[first, rightVertex, second].map((id) => displayName(point(id).name)).join('')}`,
          };
          if (existing < 0) cues.push(angle);
          else cues[existing] = angle;
        }
        const vertices = centralSquare.map(point);
        cues.push({
          kind: 'polygon',
          points: vertices.map((vertex) => vertex.position),
          label: vertices.map((vertex) => displayName(vertex.name)).join(''),
          color: 'aux',
          filled: false,
        });
      }
      if (octahedronDiagonal && binding.kind === 'metric.pythagoras') {
        segment(octahedronDiagonal.diagonal);
        if (rightAngleSquare && !octahedronDiagonal.diagonal.every((point) => point === binding.a || point === binding.b)) {
          segment(octahedronDiagonal.axis);
          const vertices = rightAngleSquare.map(point);
          cues.push({
            kind: 'polygon',
            points: vertices.map((vertex) => vertex.position),
            label: vertices.map((vertex) => displayName(vertex.name)).join(''),
            color: 'aux',
            filled: false,
          });
        }
      }
      boxNormalEdges?.forEach((edge) => segment(edge));
    }
    if (skewOpening && rootApp.binding.kind === 'distance.lines-plane') {
      const { first, second, carrier, plane: id } = rootApp.binding;
      segment(first);
      segment(second);
      segment(carrier);
      plane(id);
    }
    // A standalone division is read on its carrier, even if the next paragraph supplies the first metric.
    if (!drawnSegments.size)
      for (const application of applications)
        for (const claim of application.outputs)
          if (claim.kind === 'division' && application.introduces.includes(claim.point)) segment([claim.a, claim.b]);
    const points = [...named.keys()];
    cues.push(
      ...[...named].map(([id, point]): Cue => ({
        kind: 'point',
        at: point.position,
        label: displayName(point.name),
        color: 'aux',
        ...(clearMarkers.has(id) && { keepMarkerClear: true }),
      })),
    );
    return {
      title: tr('Свойства заданной фигуры'),
      cues,
      uses: points,
    };
  };
  // Drawings depend on checked claims and theorem witnesses; no discarded
  // mathematical template is evaluated just to obtain layout hints.
  validateGraphRenderPlan(graph, originalPlan);
  const namingScene = (() => {
    if (!pyramidAltitude?.median) return renderSource.scene;
    const points = { ...renderSource.scene.points };
    for (const [id, preferredName] of [
      [pyramidAltitude.median, 'M'],
      [pyramidAltitude.binding.foot, 'O'],
    ] as const) {
      const record = points[id];
      if (record?.origin === 'auxiliary') points[id] = { ...record, preferredName };
    }
    return { ...renderSource.scene, points };
  })();
  const allocatedNames = allocateRenderNames(graph, namingScene, fixedNames);
  const naming = fixedNaming(snapshot, proof, allocatedNames, sectionOrder, perpendicularCarrier, prismChordComparison),
    reserved = [...snapshot.reservedNames, ...Object.values(allocatedNames)];
  const hexagonKey = (cycle: Cycle) => factKey({ kind: 'regular-polygon', cycle });
  const checkedCentres = proof.applications.flatMap((app) => app.outputs.filter((claim) => claim.kind === 'polygon-centre'));
  const illustratedCentres = new Map<string, string>();
  const usedPointNames = new Set(reserved.map(plainName));
  const illustratedCentreName = (cycle: Cycle) => {
    const key = hexagonKey(cycle);
    const previous = illustratedCentres.get(key);
    if (previous) return previous;
    let serial = 0;
    while (usedPointNames.has(serial ? `O${serial}` : 'O')) serial++;
    const name = serial ? `O${serial}` : 'O';
    usedPointNames.add(name);
    illustratedCentres.set(key, name);
    return name;
  };
  const angleCorrespondence = rootAngleWitness(proof);
  const projection = rootApp.binding;
  const pyramidProjection =
    projection.kind === 'angle.line-plane-projection' &&
    projection.at !== projection.foot &&
    proof.applications.some(
      ({ binding }) =>
        binding.kind === 'pyramid.height-direction' &&
        binding.apex === projection.far &&
        binding.centre === projection.foot &&
        binding.base === projection.plane,
    )
      ? projection
      : undefined;
  const projectionBase = pyramidProjection && resolvePlane(snapshot, pyramidProjection.plane);
  const skewProjection =
    rootApp.binding.kind === 'distance.lines-plane'
      ? rootSkewProjectionWitness(proof, (line) => tr('Проекция {{0}}', [line.map((id) => displayName(allocatedNames[id])).join('')]))
      : undefined;
  const sharedDistance = rootApp.binding.kind === 'distance.share-scale' ? rootDistanceShareWitness(proof) : undefined;
  const resultAngle = angleCorrespondence?.kind === 'rays' ? angleCorrespondence : null;
  const lineSupplement = (() => {
    if (angleCorrespondence?.kind !== 'supplement' || rootApp.binding.kind !== 'angle.lines') return null;
    const obtuse = rootApp.premises
      .map(({ app, output }) => graph.applications.get(app)?.outputs[output])
      .find((claim) => claim?.kind === 'angle' && claim.target.kind === 'rays' && claim.value.cosSign < 0);
    if (obtuse?.kind !== 'angle' || obtuse.target.kind !== 'rays') return null;
    const { at, first, second } = obtuse.target;
    const vertex = proof.points[at],
      source = proof.points[first],
      other = proof.points[second];
    // The exact reversed ray belongs to the same line. Its endpoint is a drawing aid, not a constructed point.
    const reverse = vAdd(vertex, vSub(vertex, source));
    const cues: Cue[] = [
      { kind: 'segment', from: vertex, to: reverse, color: 'result', dashed: true },
      { kind: 'angle', at: vertex, toward1: reverse, toward2: other, color: 'result', label: 'φ' },
    ];
    return { points: [at, first, second], cues };
  })();
  const resultRays = resultAngle && {
    at: proof.points[resultAngle.at],
    first: proof.points[resultAngle.first],
    second: proof.points[resultAngle.second],
  };
  const angleNormal =
    (rootApp.binding.kind === 'angle.line-plane-distance' || rootApp.binding.kind === 'angle.line-plane-section' || projectedDihedral) &&
    resultRays
      ? vCross(vSub(resultRays.first, resultRays.at), vSub(resultRays.second, resultRays.at))
      : null;
  // The angle and an earlier measuring figure may lie in different planes. Keep the result's triangle
  // in true shape while preserving the earlier figure's own drawing.
  const foreignAngleWitnesses = new Set(
    angleNormal
      ? checkedTeachingApplications(proof, proof.applications)
          .filter((app) => {
            const across = (from: string, to: string) => radIsZero(vDot(vSub(proof.points[to], proof.points[from]), angleNormal));
            const witnesses = completeTeachingWitnesses([app]);
            return (
              witnesses.angles?.some(({ at, first, second }) => !across(at, first) || !across(at, second)) ||
              witnesses.polygons?.some(({ cycle }) => cycle.some((point) => !across(cycle[0], point)))
            );
          })
          .map(({ id }) => id)
      : [],
  );
  // A prior polygon can be drawn directly from a consumed shape claim without a separate teaching witness.
  if (projectedDihedral && angleNormal) {
    for (const app of proof.applications) {
      const foreign = app.outputs.some((claim, index) => {
        if (!('cycle' in claim) || !consumedOutputs.get(app.id)?.has(index) || !isDisplayedClassificationEdge(app.binding, claim))
          return false;
        const origin = proof.points[claim.cycle[0]];
        return claim.cycle.some((point) => !radIsZero(vDot(vSub(proof.points[point], origin), angleNormal)));
      });
      if (foreign) foreignAngleWitnesses.add(app.id);
    }
  }
  const fitsPlanarReading = (owners: readonly string[]) =>
    fitsPlanarArea(owners) && (!owners.includes(rootApp.id) || !owners.some((id) => foreignAngleWitnesses.has(id)));
  const teachingDrawing = (applications: readonly import('./types').Application[]) => {
    const teaching = checkedTeachingApplications(proof, applications);
    const rootBlock = applications.some((app) => app.id === proof.root.app);
    if (!teaching.length && !(rootBlock && (resultAngle || lineSupplement))) return null;
    const projection = rootBlock ? skewProjection : undefined;
    const witnesses = completeTeachingWitnesses(
      teaching,
      projection?.height
        ? { segments: [{ line: projection.height, color: 'result' }] }
        : rootBlock && resultAngle && angleNormal
          ? {
              segments: [
                { line: [resultAngle.at, resultAngle.first], color: 'a' },
                { line: [resultAngle.at, resultAngle.second], color: 'b' },
                { line: [resultAngle.first, resultAngle.second], color: 'aux' },
              ],
            }
          : undefined,
    );
    const angles = [
      ...(witnesses.angles ?? []).map((angle) => ({
        ...angle,
        color:
          rootBlock &&
          angle.color === 'result' &&
          !(
            resultRays &&
            sameWitnessRays(
              { at: proof.points[angle.at], first: proof.points[angle.first], second: proof.points[angle.second] },
              resultRays,
            )
          )
            ? ('aux' as const)
            : angle.color,
      })),
      ...(resultAngle && rootBlock ? [resultAngle] : []),
      ...teaching.flatMap((app) => {
        const b = app.binding;
        if (b.kind !== 'metric.isosceles-trapezoid-altitude' && b.kind !== 'section.area-parallel-bases') return [];
        const along = b.bases[0].find((id) => !vEq(proof.points[id], proof.points[b.foot]))!;
        return [{ at: b.foot, first: b.vertex, second: along, color: 'aux' as const }];
      }),
    ];
    const complete = {
      ...witnesses,
      points: [...(witnesses.points ?? []), ...(rootBlock ? (lineSupplement?.points ?? []) : [])],
      angles: [
        ...new Map(angles.map((angle) => [JSON.stringify([angle.at, [angle.first, angle.second].sort(), angle.color]), angle])).values(),
      ],
    };
    const required = witnessPointIds(snapshot, complete);
    const ancestry = new Set(applications.flatMap((app) => [app.id, ...graph.ancestry.get(app.id)!]));
    for (const id of required) {
      const owner = graph.introductions.get(id);
      if (!proof.points[id] || (owner ? !ancestry.has(owner) : snapshot.points[id]?.origin !== 'given'))
        throw Error('Required teaching witness lacks checked introduction ancestry');
    }
    const altitudeCues: Cue[] = teaching.flatMap(({ binding }): Cue[] => {
      if (binding.kind !== 'area.isosceles') return [];
      const [a, b] = binding.triangle.filter((point) => point !== binding.vertex);
      const apex = proof.points[binding.vertex];
      const midpoint = vMid(proof.points[a], proof.points[b]);
      return [
        { kind: 'segment', from: apex, to: midpoint, color: 'result', label: 'h' },
        { kind: 'angle', at: midpoint, toward1: apex, toward2: proof.points[a], color: 'aux' },
      ];
    });
    return {
      teaching,
      witnesses: complete,
      required,
      additionalCues: [...(projection?.cues ?? []), ...altitudeCues, ...(rootBlock ? (lineSupplement?.cues ?? []) : [])],
    };
  };
  // Contiguous topological groups preserve the checked quotient and make grouping independent of discovery and locale.
  const traceGroups = traceConstructionGroups(proof, graph.ancestry);
  const traceOrder = new Map(traceGroups?.flatMap((group, at) => group.map((id) => [id, at] as const)));
  const projectedTrace = !!traceGroups && rootApp.binding.kind === 'section.area-goal';
  if (traceGroups && projectedTrace) {
    const cuts = traceGroups.flatMap((group) => {
      const introduction = group.find((id) => graph.applications.get(id)!.introduces.length);
      const placement = group.find((id) => {
        const kind = graph.applications.get(id)!.binding.kind;
        return kind === 'regular.transversal-division' || kind === 'section.parallelogram-trace-division';
      });
      return introduction && placement ? [{ introduction, placement }] : [];
    });
    for (let at = 1; at < cuts.length; at++) addPresentationPrecedence(presentationParents, cuts[at - 1].placement, cuts[at].introduction);
    if (boundary)
      for (const id of graph.order) {
        const angle = graph.applications.get(id)!;
        if (angle.binding.kind !== 'angle.right-ratio') continue;
        for (const premise of angle.premises)
          if (graph.applications.get(premise.app)!.binding.kind === 'perpendicular.plane-direction')
            addPresentationPrecedence(presentationParents, boundary, premise.app);
      }
  }
  const planFor = (groups: readonly (readonly string[])[]) => {
    const initial = buildGraphRenderPlan(graph, {
      anchors: new Set(graph.order),
      policy: {
        id: 'semantic-explanation-paragraphs-v1',
        partition: () => groups,
        split: (block) => [block.applications.map((app) => app.id)],
      },
    });
    const plan = {
      ...initial,
      blocks: (() => {
        const owner = new Map(initial.blocks.flatMap((block, at) => block.applications.map((app) => [app.id, at] as const)));
        const parents = new Map(initial.blocks.map((_, at) => [at, new Set<number>()]));
        for (const [id, dependencies] of presentationParents)
          for (const dependency of dependencies)
            if (owner.get(id) !== owner.get(dependency)) parents.get(owner.get(id)!)!.add(owner.get(dependency)!);
        const ordered = renderTopologicalOrder(
          initial.blocks.map((_, at) => at),
          parents,
          (at) => {
            const position = traceGroups ? Math.min(...initial.blocks[at].applications.map((app) => traceOrder.get(app.id)!)) : at;
            return String(position).padStart(12, '0') + String(at).padStart(12, '0');
          },
        );
        if (!ordered) throw Error('Semantic paragraphs cross checked witness teaching order');
        return ordered.map((at) => initial.blocks[at]);
      })().map((block) => {
        const geometricReduction = block.applications.some((app) => GEOMETRIC_ANGLE_REDUCTIONS.has(app.binding.kind));
        const pending = new Set(block.applications.map((app) => app.id));
        const applications: (typeof block.applications)[number][] = [];
        while (pending.size) {
          const ready = block.applications.filter(
            (app) => pending.has(app.id) && [...presentationParents.get(app.id)!].every((parent) => !pending.has(parent)),
          );
          if (!ready.length) throw Error('Semantic paragraph has cyclic application dependencies');
          // Geometry precedes independent arithmetic; premise and point-introduction ancestry remain authoritative.
          const chosen =
            (geometricReduction ? ready.find((app) => app.outputs.every((claim) => assertionReading(claim) === 'predicate')) : undefined) ??
            ready[0];
          applications.push(chosen);
          pending.delete(chosen.id);
        }
        const { defines: _defines, definedPoints: _definedPoints, ...unchanged } = block;
        const introduced = applications.flatMap((app) => app.introduces);
        return {
          ...unchanged,
          applications,
          ...(introduced.length === 1 ? { defines: introduced[0] } : introduced.length > 1 ? { definedPoints: introduced } : {}),
        };
      }),
    };
    validateGraphRenderPlan(graph, plan);
    for (const block of plan.blocks) teachingDrawing(block.applications);
    return plan;
  };
  const make = (groups: readonly (readonly string[])[]) => {
    const plan = planFor(groups);
    return { plan, checked: checkSemanticExplanation(snapshot, proof, proposeSemanticExplanation(snapshot, proof, plan.blocks)) };
  };
  /** An unchecked proposal of a candidate partition, for budgeting only: the packed partition is checked once at the end. */
  const budgeted = (groups: readonly (readonly string[])[]) => proposeForBudgeting(snapshot, proof, planFor(groups).blocks);
  const fits = (checked: Pick<ReturnType<typeof checkSemanticExplanation>, 'nodes' | 'expressions'>, owners: readonly string[]) => {
    if (!fitsPlanarReading(owners) || !oneIdea(owners)) return false;
    const node = checked.nodes.find(
      (item) => item.owners.length === owners.length && item.owners.every((owner) => owners.includes(owner)),
    )!;
    const previousLocale = appLocale();
    try {
      for (const locale of ['ru', 'en'] as const) {
        setAppLocale(locale);
        const fragment = budgetSemanticNode(checked, node.id, naming, false, proof.root, reserved);
        if (fragment.lines.length > BOARD_ITEMS || physicalRows(fragment.lines) > STEP_ROW_LIMIT || !mathematicalNoteParts(fragment))
          return false;
      }
      return true;
    } finally {
      setAppLocale(previousLocale);
    }
  };
  /**
   * One idea per step. Walking the proof from its answer back, each application joins the paragraph of the application
   * that first uses it, while the board still holds that paragraph (`fits`): a helper computation, a side fact and a
   * construction are written where they are used, and an application used by several paragraphs is written in the
   * first. A paragraph that would overflow keeps the application as a paragraph of its own. Bookkeeping that prints
   * no row (`mainAssertions`) always folds into its consumer. Every merge stays a checked acyclic quotient.
   */
  /** Whether contracting the partition keeps the dependency quotient acyclic (a cheap Kahn pass over the graph). */
  const acyclic = (groups: readonly (readonly string[])[]): boolean => {
    const owner = new Map(groups.flatMap((group, at) => group.map((id) => [id, at] as const)));
    const parents = groups.map(() => new Set<number>());
    const children = groups.map(() => [] as number[]);
    for (const [id, ids] of presentationParents)
      for (const parent of ids) {
        const from = owner.get(parent)!,
          to = owner.get(id)!;
        if (from !== to && !parents[to].has(from)) {
          parents[to].add(from);
          children[from].push(to);
        }
      }
    const pending = parents.map((set) => set.size);
    const ready = pending.flatMap((count, at) => (count === 0 ? [at] : []));
    for (let at = 0; at < ready.length; at++) for (const child of children[ready[at]]) if (--pending[child] === 0) ready.push(child);
    return ready.length === groups.length;
  };
  /**
   * Whether a paragraph made of these applications may be written as one step. A merge that makes the quotient cyclic or a
   * paragraph unsupported is not made. The same paragraph is asked for again by every candidate order of the packing, so the
   * answer is kept by its applications.
   */
  const fitted = new Map<string, boolean>();
  const mergeFits = (candidate: readonly (readonly string[])[], merged: readonly string[]): boolean => {
    try {
      if (!acyclic(candidate)) return false;
      // The cheap refusals come before the proposal of a whole partition for budgeting.
      if (!fitsPlanarReading(merged) || !oneIdea(merged)) return false;
      const key = [...merged].sort().join('\0');
      let known = fitted.get(key);
      if (known === undefined) fitted.set(key, (known = fits(budgeted(candidate), merged)));
      return known;
    } catch {
      return false;
    }
  };
  const inlineIntoConsumers = (order: readonly string[]): string[][] => {
    const position = new Map(order.map((id, at) => [id, at]));
    const consumers = new Map<string, string[]>(order.map((id) => [id, []]));
    for (const id of order) for (const parent of graph.dependencies.get(id)!) consumers.get(parent)!.push(id);
    const oneConstruction = (owners: readonly string[]) => {
      const points = owners.flatMap((id) => graph.applications.get(id)!.introduces);
      return points.length <= 1 || sameCut(points);
    };
    let groups: string[][] = order.map((id) => [id]);
    // Treat repeated marks as one construction before its other consumers can split it over different paragraphs.
    for (const cut of cuts) {
      const marks = order.filter((id) => graph.applications.get(id)!.introduces.some((point) => cut.has(point)));
      const candidate = [...groups.filter((group) => !group.some((id) => marks.includes(id))), marks];
      if (marks.length > 1 && mergeFits(candidate, marks)) groups = candidate;
    }
    const groupOf = (id: string) => groups.find((group) => group.includes(id))!;
    for (const [measurement, similarity] of traceBaseMeasurements) {
      const first = groupOf(similarity);
      const second = groupOf(measurement);
      if (first === second) continue;
      const merged = [...first, ...second];
      const candidate = [...groups.filter((group) => group !== first && group !== second), merged];
      if (oneConstruction(merged) && mergeFits(candidate, merged)) groups = candidate;
    }
    for (let at = order.length - 1; at >= 0; at--) {
      const id = order[at];
      const users = [...consumers.get(id)!].sort((x, y) => position.get(x)! - position.get(y)!);
      if (!users.length) continue;
      const source = groupOf(id);
      // The first user's paragraph, else the next one that keeps the quotient acyclic and the board within its budget.
      for (const target of [...new Set(users.map(groupOf))]) {
        if (target === source) break;
        const merged = [...target, ...source];
        if (!oneConstruction(merged)) continue;
        const candidate = [...groups.filter((group) => group !== target && group !== source), merged];
        if (!mergeFits(candidate, merged)) continue;
        groups = candidate;
        break;
      }
    }
    // Paragraphs left over because their user's board is full are siblings: those that feed the same paragraph and are
    // small together share one step instead of leaving a one-line step each.
    const firstUser = (group: readonly string[]): string[] | undefined => {
      const users = group
        .flatMap((id) => consumers.get(id)!)
        .filter((user) => !group.includes(user))
        .sort((x, y) => position.get(x)! - position.get(y)!);
      return users.length ? groupOf(users[0]) : undefined;
    };
    for (const user of [...new Set(groups.map(firstUser))]) {
      if (!user) continue;
      // Any two siblings that fit together share a step, not only neighbours in the visiting order: a merge that fails for one
      // pair must not hide another pair that fits.
      for (let merging = true; merging;) {
        merging = false;
        const siblings = groups.filter((group) => firstUser(group) === user).sort((x, y) => position.get(x[0])! - position.get(y[0])!);
        search: for (let i = 0; i < siblings.length; i++)
          for (let j = i + 1; j < siblings.length; j++) {
            const merged = [...siblings[i], ...siblings[j]];
            if (!oneConstruction(merged)) continue;
            const candidate = [...groups.filter((group) => group !== siblings[i] && group !== siblings[j]), merged];
            if (mergeFits(candidate, merged)) {
              groups = candidate;
              merging = true;
              break search;
            }
          }
      }
    }
    // The figure's kind and its lengths read as one idea: paragraphs of one uninterrupted run of the proof that carry them share a
    // step when they fit. The acyclic check keeps every dependency in order; a boundary or an area ends the run.
    const figure = (group: readonly string[]) => group.some((id) => phase(id) === 'shape' || phase(id) === 'metric');
    for (let merging = true; merging;) {
      merging = false;
      const ordered = [...groups].sort(
        (x, y) => Math.min(...x.map((id) => position.get(id)!)) - Math.min(...y.map((id) => position.get(id)!)),
      );
      search: for (let at = 0; at < ordered.length; at++) {
        if (!figure(ordered[at])) continue;
        for (let next = at + 1; next < ordered.length && figure(ordered[next]); next++) {
          const [first, second] = [ordered[at], ordered[next]];
          const merged = [...first, ...second];
          if (!oneConstruction(merged)) continue;
          const candidate = [...groups.filter((group) => group !== first && group !== second), merged];
          if (!mergeFits(candidate, merged)) continue;
          groups = candidate;
          merging = true;
          break search;
        }
      }
    }
    // A paragraph of one or two rows is no step of its own while a paragraph near it in the proof can hold it. A neighbour joins it
    // only within the same limits as every other merge: one construction, one idea, an acyclic quotient and the board's budget.
    const shortParagraph = (checked: ReturnType<typeof budgeted>, group: readonly string[]) => {
      const node = checked.nodes.find(
        (item) => item.owners.length === group.length && item.owners.every((owner) => group.includes(owner)),
      )!;
      const previousLocale = appLocale();
      try {
        setAppLocale('ru');
        return physicalRows(budgetSemanticNode(checked, node.id, naming, false, proof.root, reserved).lines) <= SHORT_PARAGRAPH_ROWS;
      } finally {
        setAppLocale(previousLocale);
      }
    };
    for (let merging = true; merging;) {
      merging = false;
      const ordered = [...groups].sort(
        (x, y) => Math.min(...x.map((id) => position.get(id)!)) - Math.min(...y.map((id) => position.get(id)!)),
      );
      const checked = budgeted(groups);
      search: for (let at = 0; at < ordered.length; at++) {
        if (!shortParagraph(checked, ordered[at])) continue;
        const nearest = ordered
          .flatMap((_, other) => (other === at ? [] : [other]))
          .sort((x, y) => Math.abs(x - at) - Math.abs(y - at) || y - x);
        for (const other of nearest) {
          const merged = [...ordered[at], ...ordered[other]];
          if (!oneConstruction(merged)) continue;
          const candidate = [...groups.filter((group) => group !== ordered[at] && group !== ordered[other]), merged];
          if (!mergeFits(candidate, merged)) continue;
          groups = candidate;
          merging = true;
          break search;
        }
      }
    }
    return groups;
  };
  let suggested = traceGroups ?? originalPlan.blocks.map((block) => block.applications.map((application) => application.id));
  const symmetricSection = (() => {
    if (rootApp.binding.kind !== 'distance.equal-transfer') return;
    const reflection = view.parentsOf(rootApp, 'equal-plane-distances').find(({ binding }) => binding.kind === 'distance.central-symmetry');
    const measured = view.parentsOf(rootApp, 'distance-sq')[0];
    if (!reflection || !measured || (measured.binding.kind !== 'distance.perpendicular' && measured.binding.kind !== 'distance.from-foot'))
      return;
    const { point, plane, foot } = measured.binding;
    const support = graph.ancestry.get(measured.id)!;
    const normal = view
      .bound('perpendicular.plane-section')
      .find(
        ({ app, binding }) =>
          support.has(app.id) && binding.second === plane && binding.line.includes(point) && binding.line.includes(foot),
      );
    const section = normal && view.parentsOf(normal.app, 'planes-perpendicular')[0];
    const altitude = view.parentsOf(measured, 'length-sq').find(({ binding }) => binding.kind === 'metric.right-triangle-altitude');
    if (section && altitude) return { reflection, section, altitude, support };
  })();
  const symmetryStages = (() => {
    if (!symmetricSection) return;
    const { reflection, section, altitude, support } = symmetricSection;
    const opening = graph.ancestry.get(reflection.id)!;
    for (const id of support)
      if (!opening.has(id) && graph.applications.get(id)!.binding.kind !== 'source.admit')
        addPresentationPrecedence(presentationParents, reflection.id, id);
    addPresentationPrecedence(presentationParents, section.id, altitude.id);
    if (altitude.binding.kind === 'metric.right-triangle-altitude') {
      const foot = graph.introductions.get(altitude.binding.foot);
      if (foot) addPresentationPrecedence(presentationParents, section.id, foot);
    }
    for (const last of [[rootApp], [altitude, rootApp]]) {
      const candidate = view.stages([reflection], [section], ...last.map((owner) => [owner]));
      try {
        const checked = budgeted(candidate);
        if (candidate.every((owners) => fits(checked, owners))) return candidate;
      } catch {
        // The general packing is available when a checked section cannot be grouped this way.
      }
    }
  })();
  if (symmetryStages) suggested = symmetryStages;
  if (prismTrapezoid) {
    for (const leg of prismTrapezoid.legs) {
      for (const normal of view.parentsOf(leg, 'orthogonal-directions'))
        addPresentationPrecedence(presentationParents, prismTrapezoid.boundary.id, normal.id);
      if (prismAltitudeFoot) addPresentationPrecedence(presentationParents, leg.id, prismAltitudeFoot);
    }
    for (const normal of prismTrapezoid.perpendicular ?? [])
      for (const id of [normal.id, ...graph.ancestry.get(normal.id)!])
        if (graph.applications.get(id)!.rule.startsWith('perpendicular.'))
          addPresentationPrecedence(presentationParents, prismTrapezoid.boundary.id, id);
  }
  const prismTrapezoidStages =
    prismTrapezoid &&
    prismTrapezoidStageOptions(view, prismTrapezoid).find((candidate) => {
      try {
        const checked = budgeted(candidate);
        return candidate.every((owners) => fits(checked, owners));
      } catch {
        return false;
      }
    });
  if (prismTrapezoidStages) suggested = prismTrapezoidStages;
  const cornerCutAltitude = cornerCutAltitudeReading(view);
  if (cornerCutAltitude) {
    const { boundary, draw, base, three, height } = cornerCutAltitude;
    addPresentationPrecedence(presentationParents, boundary.id, draw.id);
    addPresentationPrecedence(presentationParents, boundary.id, base.id);
    addPresentationPrecedence(presentationParents, three.id, height.id);
  }
  const cornerAltitudeStages =
    cornerCutAltitude &&
    cornerCutAltitudeStages(view, cornerCutAltitude).find((candidate) => {
      try {
        const checked = budgeted(candidate);
        return candidate.every((owners) => fits(checked, owners));
      } catch {
        return false;
      }
    });
  if (cornerAltitudeStages) suggested = cornerAltitudeStages;
  const pointLineStages = (() => {
    const application = (id: string) => graph.applications.get(id)!;
    if (rootApp.binding.kind === 'distance.to-line') {
      const { point, foot } = rootApp.binding;
      const apothem = view
        .parentsOf(rootApp, 'length-sq')
        .find(({ binding }) => binding.kind === 'pyramid.face-apothem' && binding.apex === point && binding.midpoint === foot);
      const midpoint = graph.introductions.get(foot);
      if (apothem?.binding.kind === 'pyramid.face-apothem' && apothem.binding.centre && midpoint) {
        const centre = view.parentsOf(apothem, 'polygon-centre')[0];
        if (centre?.binding.kind === 'regular.centre' && centre.binding.cycle.length === 6) {
          // Establish the centre first, then take the side midpoint in the apothem calculation.
          return view.stages([centre], [rootApp]);
        }
      }
    }
    if (!separateDistanceFoot) return;
    const { right, sides, projectedRight } = distanceTriangle;
    const base = baseChord && projectedRight ? [...new Set([projectedRight.owner, baseChord])].map(application) : [];
    const corner = [application(right)];
    const lengths = sides.map(application);
    for (const stages of [[[...corner, ...lengths]], [corner, lengths]]) {
      const candidate = view.stages(base, ...stages, [rootApp]);
      try {
        const checked = budgeted(candidate);
        if (candidate.every((owners) => fits(checked, owners))) return candidate;
      } catch {
        // The proof's general packing handles teaching groups that cannot be contracted.
      }
    }
  })();
  if (pointLineStages) suggested = pointLineStages;
  const dividedProjection =
    rootApp.binding.kind === 'angle.line-plane-projection' && view.apps('regular.hexagon-diameter').length > 0
      ? view.parentsOf(rootApp, 'foot-plane')[0]
      : undefined;
  if (dividedProjection && rootApp.binding.kind === 'angle.line-plane-projection') {
    const { far, foot } = rootApp.binding;
    const ray = view.parentsOf(rootApp, 'angle')[0];
    const leg = ray?.premises.find(({ app, output }) => {
      const claim = graph.applications.get(app)!.outputs[output];
      return claim.kind === 'length-sq' && claim.segment.includes(far) && claim.segment.includes(foot);
    });
    if (leg) suggested = view.stages([dividedProjection, graph.applications.get(leg.app)!], [rootApp]);
  }
  const dividedHeight =
    rootApp.binding.kind === 'distance.perpendicular' || rootApp.binding.kind === 'distance.from-foot'
      ? view.parentsOf(rootApp, 'length-sq').find((parent) => parent.binding.kind === 'similarity.parallel-division')
      : undefined;
  const fullHeight =
    dividedHeight && view.parentsOf(dividedHeight, 'length-sq').find((app) => app.binding.kind === 'pyramid.stated-height');
  if (fullHeight) suggested = view.stages([fullHeight, ...view.apps('pyramid.height-direction', 'square.centre')], [rootApp]);
  const volumeHeight =
    rootApp.binding.kind === 'distance.from-volume' &&
    view.parentsOf(rootApp, 'tetra-volume-sq').find((app) => app.binding.kind === 'volume.trirectangular');
  const heronBase = volumeHeight && view.parentsOf(rootApp, 'triangle-area-sq').find((app) => app.binding.kind === 'area.heron');
  if (volumeHeight && heronBase) suggested = view.stages([volumeHeight], [heronBase], [rootApp]);
  const sharedVolumeStages = rootApp.binding.kind === 'distance.from-volume' ? sharedVolumeComparisonStages(proof) : undefined;
  if (sharedVolumeStages) suggested = sharedVolumeStages;
  const triangularVolumeStages = (() => {
    if (rootApp.binding.kind !== 'distance.from-volume') return;
    const volume = view.parentsOf(rootApp, 'tetra-volume-sq').find(({ binding }) => binding.kind === 'volume.base-height');
    const area = view.parentsOf(rootApp, 'triangle-area-sq').find(({ binding }) => binding.kind === 'area.base-altitude');
    if (volume?.binding.kind !== 'volume.base-height' || !area) return;
    const centre = volume.binding.foot;
    const apothem = view
      .parentsOf(area, 'length-sq')
      .find(({ binding }) => binding.kind === 'pyramid.face-apothem' && binding.centre === centre);
    const height = view.parentsOf(volume, 'length-sq').find(({ binding }) => binding.kind === 'pyramid.stated-height');
    if (!apothem || !height) return;
    const centreRule = view
      .parentsOf(height, 'polygon-centre')
      .find(({ binding }) => binding.kind === 'regular.centre' && binding.cycle.length === 3);
    if (centreRule) return view.stages([centreRule], [volume], [area], [rootApp]);
  })();
  if (triangularVolumeStages) suggested = triangularVolumeStages;
  const octahedralTetrahedron =
    snapshot.figure?.kind === 'regular-octahedron' && rootApp.binding.kind === 'volume.base-height'
      ? octahedralTetrahedronStages(proof)
      : undefined;
  if (octahedralTetrahedron) suggested = octahedralTetrahedron;
  const medianSection =
    snapshot.figure?.kind === 'regular-pyramid' && rootApp.binding.kind === 'distance.perpendicular'
      ? pyramidMedianSection(proof)
      : undefined;
  if (medianSection) suggested = medianSection.stages;
  const centreSection =
    compactCentreSection && snapshot.figure?.kind === 'regular-pyramid' && rootApp.binding.kind === 'distance.affine-scale'
      ? pyramidCentreSection(proof)
      : undefined;
  if (centreSection) suggested = centreSection.stages;
  if (prismFaceDistance) suggested = [[...graph.order]];
  const oppositeEdgeAngle = oppositeEquilateralEdgeAngle(triangleInference(rootApp.id), triangleInference);
  const oppositeEdgeHeight = oppositeEdgeAngle && oppositeEquilateralEdgeHeight(triangleInference(rootApp.id), triangleInference);
  if (oppositeEdgeAngle && oppositeEdgeHeight) {
    const application = (id: string) => graph.applications.get(id)!;
    suggested = view.stages(
      [application(oppositeEdgeAngle.altitudes[0]), application(oppositeEdgeHeight.areaId)],
      [application(oppositeEdgeAngle.angleId)],
      [application(oppositeEdgeHeight.centreId), application(oppositeEdgeHeight.heightId)],
      [rootApp],
    );
  }
  if (axial) {
    const view = presentationView(proof);
    suggested = view.stages(
      [axial.diagonal, ...axial.radii, ...view.apps('square.centre')],
      [...view.apps('pyramid.height-direction', 'pyramid.stated-height', 'perpendicular.plane-direction'), ...axial.triangles],
      [view.root],
    );
  }
  const triangularApothem =
    rootApp.binding.kind === 'angle.dihedral-half-plane'
      ? proof.applications.find(
          (app) => app.binding.kind === 'regular.radius' && app.binding.cycle.length === 3 && app.binding.sideMidpoint,
        )
      : undefined;
  if (triangularApothem?.binding.kind === 'regular.radius' && triangularApothem.binding.sideMidpoint) {
    const view = presentationView(proof);
    const midpoint = triangularApothem.binding.sideMidpoint;
    suggested = view.stages(
      proof.applications.filter((app) => app.introduces.includes(midpoint)),
      [triangularApothem],
      view.apps('pyramid.stated-height', 'perpendicular.three', 'perpendicular.plane-direction'),
      [rootApp],
    );
  }
  if (pairedDihedralHeights) suggested = view.stages(pairedDihedralHeights, [rootApp]);
  const regularPrismSurface = regularPrismSurfaceGroups(snapshot, proof);
  if (regularPrismSurface) suggested = regularPrismSurface.map((group) => [...group]);
  const midpointSection = centralHexagonGroups(proof) ?? midpointSectionGroups(proof);
  if (midpointSection) suggested = midpointSection;
  const baseArea = boxCentreAreaOwner(proof);
  if (baseArea) {
    const base = new Set([baseArea, ...graph.ancestry.get(baseArea)!]);
    suggested = [graph.order.filter((id) => base.has(id)), graph.order.filter((id) => !base.has(id))];
  }
  let suggestedFits = false;
  try {
    const suggestedExplanation = make(suggested);
    suggestedFits =
      (keepParagraphs ||
        !!baseArea ||
        !!traceGroups ||
        !!axial ||
        !!regularPrismSurface ||
        !!triangularApothem ||
        !!pairedDihedralHeights ||
        !!midpointSection ||
        !!dividedProjection ||
        !!fullHeight ||
        !!heronBase ||
        !!pointLineStages ||
        !!symmetryStages ||
        !!prismTrapezoidStages ||
        !!cornerAltitudeStages ||
        !!sharedVolumeStages ||
        !!triangularVolumeStages ||
        !!octahedralTetrahedron ||
        !!medianSection ||
        !!centreSection ||
        !!oppositeEdgeHeight ||
        !!prismFaceDistance) &&
      suggested.length < graph.order.length &&
      suggested.every((owners) => fits(suggestedExplanation.checked, owners));
  } catch {
    suggested = graph.order.map((owner) => [owner]);
  }
  const groups: string[][] = suggestedFits ? suggested : [];
  if (!suggestedFits) {
    const original = suggested.flat();
    // The order of the packing follows the structure of the proof, not how a line was written: two spellings of one
    // question pack the same paragraphs. The other candidate orders are derived from the same keys, so the fewest
    // paragraphs over all of them is spelling-independent too.
    const keys = graph.orderKeys ?? graph.signatures;
    const packings = ['', ...Array.from({ length: PACKING_ORDERS - 1 }, (_, at) => `order-${at}`)].map((seed) => {
      const order = renderTopologicalOrder(original, presentationParents, (id) =>
        seed ? renderFingerprint(seed + keys.get(id)!) : keys.get(id)!,
      );
      // Reverse packing must use the same precedence DAG as contraction checks. Otherwise a new
      // geometry-before-metric edge can make a source visit precede its still-unpacked consumer.
      if (!order) throw Error('Semantic presentation precedence is cyclic');
      return inlineIntoConsumers(order);
    });
    // Equally short packings are ordered by their candidate order, the unseeded one first: it is the packing the proof's own
    // structure gives, and numeric variants of one problem then share it unless a width flips a fit.
    const fewest = Math.min(...packings.map((partition) => partition.length));
    const best = packings.find((partition) => partition.length === fewest)!;
    groups.push(...best);
  }
  // Optional teaching paragraphs may keep a separate conclusion or construction stage after compact packing.
  // Every refinement remains a checked graph quotient and must fit the same exact semantic budgets.
  if (keepParagraphs && groups.length < suggested.length) {
    const boundaries: number[] = [];
    let offset = 0;
    for (const group of suggested.slice(0, -1)) {
      offset += group.length;
      boundaries.push(offset);
    }
    for (const boundary of boundaries.reverse()) {
      if (groups.length >= suggested.length) break;
      let start = 0;
      for (let index = 0; index < groups.length; index++) {
        const group = groups[index],
          split = boundary - start;
        if (split > 0 && split < group.length) {
          const first = group.slice(0, split),
            second = group.slice(split);
          try {
            const candidate = [...groups.slice(0, index), first, second, ...groups.slice(index + 1)],
              tested = make(candidate);
            if (fits(tested.checked, first) && fits(tested.checked, second)) groups.splice(index, 1, first, second);
          } catch {
            /* A drawing hint never authorizes an invalid quotient. */
          }
          break;
        }
        start += group.length;
      }
    }
  }
  const { plan, checked } = make(groups);
  if (plan.blocks.some((block) => !fitsPlanarReading(block.applications.map((app) => app.id))))
    throw Error('A planar paragraph includes a foreign helper drawing');
  const allInferences = new Map(
    checked.nodes.flatMap(({ inferences }) => inferences.map((inference) => [inference.owner, inference] as const)),
  );
  const publishedRoot = allInferences.get(rootApp.id);
  const baseAreaOrder = homotheticBaseAreaOrder(publishedRoot, allInferences, sectionOrder);
  const volumeChain =
    publishedRoot?.binding.kind === 'volume.affine-scale' ? longitudinalVolumeChain(publishedRoot, allInferences) : undefined;
  const heightExample =
    volumeChain && volumeChain.stages.some(({ share }) => !radEq(share, volumeChain.stages[0].share)) ? volumeChain.stages[0] : undefined;
  const illustratedCentreCues = new Map<string, Extract<Cue, { kind: 'point' }>[]>();
  const seenTitles = new Map<string, number>();
  const blockAncestry = new Map<string, Set<string>>();
  const definer = new Map<string, string>();
  const established = new Set(
    Object.entries(snapshot.points)
      .filter(([, record]) => record.origin === 'given')
      .map(([id]) => id),
  );
  const graphRendering = renderProof(
    snapshot,
    proof,
    plan,
    (block, context) => {
      const fragment = renderSemanticExplanationNode(
        checked,
        block.id,
        { ...context, sectionOrder, perpendicularCarrier, prismChordComparison },
        !!block.grouped,
        proof.root,
        reserved,
      );
      for (const point of fragment.uses) established.add(point);
      // A point is available to a step that depends on the step that introduced it, not to every earlier step.
      const ancestors = new Set(block.dependsOn);
      for (const parent of block.dependsOn) for (const earlier of blockAncestry.get(parent) ?? []) ancestors.add(earlier);
      blockAncestry.set(block.id, ancestors);
      const available = new Set(
        [...established].filter((point) => !definer.has(point) || definer.get(point) === block.id || ancestors.has(definer.get(point)!)),
      );
      for (const application of block.applications) for (const point of application.introduces) definer.set(point, block.id);
      const goalNames = {
        points: (ids: readonly string[]) => ids.map((id) => displayName(allocatedNames[id])).join(''),
        plane: (id: string) => {
          const record = snapshot.planes[id];
          if (!record || !('triple' in record)) return undefined;
          const triple = id === perpendicularCarrier?.plane ? perpendicularCarrier.triple : (record.displayOrder ?? record.triple);
          return `(${triple.map((point) => displayName(allocatedNames[point])).join('')})`;
        },
      };
      const titleOf = (claim: Claim) => {
        if (claim.kind === 'polyhedron-kind')
          return claim.value === 'regular-tetrahedron' ? tr('Тело — правильный тетраэдр') : tr('Тело — правильный октаэдр');
        if (claim.kind === 'polygon-area-sq' && baseAreaOrder && factKey(claim) === baseAreaOrder.fact)
          return schoolGoalTitle({ ...claim, cycle: baseAreaOrder.cycle }, goalNames);
        return schoolGoalTitle(
          (claim.kind === 'section-boundary' ||
            claim.kind === 'section-kind' ||
            claim.kind === 'section-area-sq' ||
            claim.kind === 'polygon-area-sq' ||
            claim.kind === 'polygon-partition') &&
            sectionOrder &&
            factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: sectionOrder })
            ? { ...claim, cycle: sectionOrder }
            : claim,
          goalNames,
        );
      };
      const introducedAt = (at: number) =>
        fragment.introducedPoints[at] === undefined
          ? undefined
          : { point: fragment.introducedPoints[at], definition: fragment.introducedDefinitions[at] };
      // The title states the idea of the step: its last result that is more than an incidence or a restated definition.
      const node = checked.nodes.find((entry) => entry.id === block.id)!;
      const visible = mainAssertions(node, proof.root).filter(
        ({ evidence }) => !fragment.foldedAssertions?.some(({ app, output }) => evidence.app === app && evidence.output === output),
      );
      const results = visible.map((assertion) => assertion.claim);
      const headline = [...visible].reverse().find((assertion) => !TRIVIAL_TITLES.has(assertion.claim.kind) && titleOf(assertion.claim));
      // Several polygon areas in one step (the equal faces of a prism) are titled as a set, not by the last of them.
      const areas = visible.filter((assertion) => assertion.claim.kind === 'polygon-area-sq').length;
      const chordGroup = block.applications.find((app) => app.binding.kind === 'section.cube-midpoint-chords');
      const triangle = dihedralCosine?.binding;
      const statesDihedralSides =
        dihedralCosine &&
        !node.owners.includes(dihedralCosine.id) &&
        dihedralCosine.premises.every((side) =>
          node.assertions.some(({ evidence }) => evidence.app === side.app && evidence.output === side.output),
        );
      const heron = sectionHeron?.binding;
      const statesHeronSides =
        heron?.kind === 'area.heron' &&
        sectionHeron &&
        !node.owners.includes(sectionHeron.id) &&
        sectionHeron.premises.every((side) => visible.some(({ evidence }) => evidence.app === side.app && evidence.output === side.output));
      const introducedAngleCentre =
        (rootApp.binding.kind === 'angle.line-plane-distance' || rootApp.binding.kind === 'angle.line-plane-projection') &&
        !node.owners.includes(rootApp.id)
          ? node.assertions.find(({ claim }) => claim.kind === 'centre' && fragment.introducedPoints.includes(claim.point))
          : undefined;
      const groupTitle =
        dividedProjection &&
        node.owners.includes(dividedProjection.id) &&
        !node.owners.includes(rootApp.id) &&
        rootApp.binding.kind === 'angle.line-plane-projection'
          ? tr('Проекция {{0}} и искомый угол', [goalNames.points(rootApp.binding.line)])
          : statesDihedralSides && triangle?.kind === 'angle.cosine'
            ? tr('Стороны треугольника {{0}}', [goalNames.points([triangle.a, triangle.at, triangle.b])])
            : statesHeronSides && heron.kind === 'area.heron'
              ? tr('Стороны треугольника {{0}}', [goalNames.points(heron.triangle)])
              : fragment.introducedPoints.length > 1 && sameCut(fragment.introducedPoints)
                ? tr('Вершины сечения на рёбрах')
                : chordGroup?.binding.kind === 'section.cube-midpoint-chords'
                  ? tr('Равенство сторон и малых диагоналей {{0}}', [goalNames.points(chordGroup.binding.cycle)])
                  : undefined;
      const tracePoint = projectedTrace ? fragment.introducedPoints[0] : undefined;
      const traceMidpoint =
        tracePoint &&
        node.assertions.find(
          ({ claim }) => claim.kind === 'division' && claim.point === tracePoint && radEq(claim.t, radFromRat(rat(1, 2))),
        );
      const projectionTopic =
        projectedTrace &&
        !node.owners.includes(proof.root.app) &&
        results.find((claim) => claim.kind === 'section-boundary' || claim.kind === 'polygon-area-sq');
      const contourTopic =
        rootApp.binding.kind === 'section.area-goal' &&
        !node.owners.includes(proof.root.app) &&
        results.find((claim) => claim.kind === 'section-boundary');
      const areaHeightTitle = (() => {
        if (rootApp.binding.kind !== 'section.area-goal') return;
        const foot = block.applications.find(
          ({ binding }) =>
            binding.kind === 'construction.foot-line' &&
            fragment.introducedPoints.includes(binding.foot) &&
            proof.applications.some(({ binding: area }) => area.kind === 'section.area-parallel-bases' && area.foot === binding.foot),
        )?.binding;
        if (foot?.kind !== 'construction.foot-line') return;
        const height = goalNames.points([foot.point, foot.foot]);
        const contour = results.find((claim) => claim.kind === 'section-boundary');
        return contour
          ? tr('Граница сечения {{0}} и построение высоты {{1}}', [goalNames.points(sectionOrder ?? contour.cycle), height])
          : tr('Построение высоты {{0}}', [height]);
      })();
      const measuredBase = visible.find(({ claim, evidence }) => claim.kind === 'length-sq' && traceBaseMeasurements.has(evidence.app));
      const distanceTriangleTitle = (() => {
        if (!separateDistanceFoot || node.owners.includes(distanceTriangle.altitude) || node.owners.includes(rootApp.id)) return;
        if (node.owners.includes(distanceTriangle.right))
          return tr('Прямоугольный треугольник {{0}}', [goalNames.points(distanceTriangle.triangle)]);
        const baseAngle = distanceTriangle.projectedRight;
        if (baseChord && baseAngle && node.owners.includes(baseAngle.owner)) {
          const frame = shortChordFrame(graph.applications.get(baseChord)!);
          if (frame) return tr('Прямоугольный треугольник {{0}}', [goalNames.points(frame.right)]);
        }
        if (distanceTriangle.sides.some((id) => node.owners.includes(id) && graph.applications.get(id)!.binding.kind !== 'source.admit'))
          return tr('Стороны треугольника {{0}}', [goalNames.points(distanceTriangle.triangle)]);
      })();
      const equalLegs =
        traceBaseMeasurements.size > 0 &&
        node.inferences.some(({ binding }) => binding.kind === 'section.congruent-cevians' && binding.source === 'regular-pyramid');
      const placedTitle = fragment.introducedClaims[0] && schoolIntroducedTitle(fragment.introducedClaims[0], goalNames, introducedAt(0));
      const constructionTitle = placedTitle ?? (fragment.introducedClaims[0] && titleOf(fragment.introducedClaims[0]));
      const headlineTitle = headline && titleOf(headline.claim);
      const specializedGoal =
        fragment.paragraphReading?.title ??
        (fragment.skewPlaneOpening ? tr('Переход к расстоянию до плоскости') : undefined) ??
        (symmetricSection && node.owners.includes(symmetricSection.reflection.id) && !node.owners.includes(rootApp.id)
          ? tr('Центральная симметрия')
          : undefined) ??
        distanceTriangleTitle ??
        groupTitle ??
        (translatedRectangle?.dimensions.length === 2 &&
        !node.owners.includes(rootApp.id) &&
        translatedRectangle.dimensions.every(({ id }) => node.owners.includes(id))
          ? tr('Стороны прямоугольника')
          : undefined) ??
        (measuredBase ? titleOf(measuredBase.claim) : undefined) ??
        (equalLegs && !node.owners.includes(rootApp.id) ? tr('Равенство боковых сторон сечения') : undefined) ??
        (introducedAngleCentre ? titleOf(introducedAngleCentre.claim) : undefined) ??
        areaHeightTitle ??
        (traceMidpoint ? titleOf(traceMidpoint.claim) : undefined) ??
        (tracePoint ? placedTitle : undefined) ??
        (projectionTopic ? titleOf(projectionTopic) : undefined) ??
        (contourTopic ? titleOf(contourTopic) : undefined) ??
        (headline?.claim.kind === 'polygon-area-sq' && fragment.lateralArea ? tr('Площадь боковой поверхности') : undefined) ??
        (regularPrismSurface && areas === 2 && block.applications.some((app) => app.binding.kind === 'area.regular-fan')
          ? tr('Площадь оснований призмы')
          : undefined) ??
        (headline?.claim.kind === 'polygon-area-sq' && areas >= 3 ? tr('площади {{0}} многоугольников', [areas]) : undefined);
      const [introduction] = node.introductions;
      // Packing can share a board with a construction whose first use is later. In that case the last calculation
      // alone is a misleading title for the introduction. Preserve deliberate headings and the answer's conclusion.
      const unmatchedIntroduction =
        node.introductions.length === 1 &&
        !node.owners.includes(proof.root.app) &&
        headline &&
        headline.evidence.app !== introduction.owner &&
        !graph.ancestry.get(headline.evidence.app)!.has(introduction.owner);
      const goal =
        specializedGoal ??
        (unmatchedIntroduction ? constructionTitle : undefined) ??
        headlineTitle ??
        constructionTitle ??
        (results.length || node.assertions.length ? titleOf((results.at(-1) ?? node.assertions.at(-1)!.claim) as Claim) : undefined);
      // Draw this checked paragraph, not the wider provisional block used to allocate names.
      const stage = drawParagraph(block.applications, node.inferences, context, available, fragment.skewPlaneOpening);
      // A title is read before the note that introduces a point: a title that names a point of this step defines it.
      const namedIn = (text: string, id: string) =>
        [...text.matchAll(/(?<!\p{L})((?:[A-Z][₀-₉]*)+)(?!\p{L})/gu)].some((run) =>
          (run[1].match(/[A-Z][₀-₉]*/g) ?? ([] as string[])).includes(displayName(allocatedNames[id])),
        ) && !text.includes(`${displayName(allocatedNames[id])} —`);
      const titleClaim = headline?.claim ?? fragment.introducedClaims[0] ?? results.at(-1) ?? node.assertions.at(-1)?.claim;
      const defined = fragment.introducedPoints.flatMap((id, at) => {
        if (!goal || (at === 0 && goal === constructionTitle) || !namedIn(goal, id)) return [];
        const introduced = fragment.introducedClaims[at];
        if (titleClaim && introduced && factKey(titleClaim) === factKey(introduced) && goal === titleOf(introduced)) return [];
        const clause = schoolIntroducedClause(fragment.introducedClaims[at], id, goalNames, fragment.introducedDefinitions[at]);
        return clause ? [clause] : [];
      });
      const title = (goal && defined.length ? tr('{{0}}, где {{1}}', [goal, defined.join('; ')]) : goal) ?? stage.title,
        ordinal = (seenTitles.get(title) ?? 0) + 1;
      seenTitles.set(title, ordinal);
      const diagonalNormal = fragment.boxDiagonalNormal;
      const boxCues = diagonalNormal
        ? ((): Cue[] | undefined => {
            const { face, normal, diagonal } = diagonalNormal;
            const [corner, middle, far] = face.map((id) => proof.points[id]);
            const plane = planeFromPoints(corner, middle, far);
            if (!plane) return;
            const farNormal = proof.points[normal.find((id) => id !== face[0])!];
            const nativeFace = snapshot.figure && figureFaces(snapshot.figure).find((cycle) => face.every((id) => cycle.includes(id)));
            return [
              {
                kind: 'plane',
                plane,
                outline: nativeFace ? nativeFace.map((id) => proof.points[id]) : [corner, middle, far],
                label: goalNames.points(face),
                color: 'aux',
              },
              { kind: 'segment', from: corner, to: farNormal, label: goalNames.points(normal), color: 'a' },
              { kind: 'segment', from: corner, to: far, label: goalNames.points(diagonal), color: 'b' },
              { kind: 'angle', at: corner, toward1: farNormal, toward2: far, color: 'aux' },
            ];
          })()
        : undefined;
      const cues = (boxCues ?? retainedCues(stage.cues, available, allocatedNames, proof)).map((cue): Cue => {
        if (
          !block.applications.some((app) => app.id === proof.root.app) ||
          !angleCorrespondence ||
          cue.kind !== 'angle' ||
          cue.color !== 'result'
        )
          return cue;
        const matches = resultRays && sameWitnessRays({ at: cue.at, first: cue.toward1, second: cue.toward2 }, resultRays);
        if (matches) return cue;
        const { label: _label, ...geometry } = cue;
        return { ...geometry, color: 'aux' };
      });
      fragment.traceTriangles?.forEach(([a, b, c], at) => {
        if (![a, b, c].every((id) => available.has(id) || fragment.introducedPoints.includes(id))) return;
        for (const [first, second] of [
          [a, b],
          [b, c],
          [c, a],
        ]) {
          const from = proof.points[first];
          const to = proof.points[second];
          const edge = cues.findIndex(
            (cue) => cue.kind === 'segment' && ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.to, from) && vEq(cue.from, to))),
          );
          const cue: Cue = { kind: 'segment', from, to, label: goalNames.points([first, second]), color: at === 0 ? 'a' : 'b' };
          if (edge < 0) cues.push(cue);
          else cues[edge] = cue;
        }
      });
      for (const { binding } of block.applications) {
        if (binding.kind !== 'body.regular-tetrahedron' || !binding.squareFaces) continue;
        for (const [a, b] of tetrahedronEdges(binding.vertices))
          cues.push({
            kind: 'segment',
            from: proof.points[a],
            to: proof.points[b],
            color: 'a',
            label: displayName(allocatedNames[a]) + displayName(allocatedNames[b]),
          });
      }
      if (snapshot.figure?.kind === 'regular-pyramid') {
        const volume = block.applications.find(({ binding }) => binding.kind === 'solid.pyramid-stated-height-volume')?.binding;
        if (volume?.kind === 'solid.pyramid-stated-height-volume') {
          const base = volume.base.map((id) => proof.points[id]);
          const foot = vCentroid(base);
          cues.push({ kind: 'segment', from: proof.points[volume.apex], to: foot, color: 'result', label: 'h', dashed: true });
        }
      }
      const drawing = teachingDrawing(block.applications);
      if (drawing) {
        for (const id of drawing.required) available.add(id);
        cues.push(...witnessCues(snapshot, context, drawing.witnesses), ...drawing.additionalCues);
        const { teaching } = drawing;
        const archive = new Map(proof.applications.map((app) => [app.id, app]));
        const measured = new Set<string>();
        for (const app of teaching) {
          if (app.binding.kind === 'classification.regular-octahedron') continue;
          for (const claim of [
            ...app.premises.map((ref) => archive.get(ref.app)!.outputs[ref.output]),
            ...app.outputs.filter((claim) => isDisplayedClassificationEdge(app.binding, claim)),
          ]) {
            if (claim.kind !== 'length-sq' || !claim.segment.every((id) => available.has(id))) continue;
            const key = [...claim.segment].sort().join('\0');
            if (measured.has(key)) continue;
            measured.add(key);
            cues.push({
              kind: 'segment',
              from: proof.points[claim.segment[0]],
              to: proof.points[claim.segment[1]],
              color: 'a',
              labelKind: 'measurement',
              measurementName: claim.segment.map((id) => displayName(allocatedNames[id])).join(''),
              label: claim.segment.map((id) => displayName(allocatedNames[id])).join(''),
            });
          }
        }
      }

      if (sharedDistance && block.applications.some((app) => app.id === proof.root.app)) {
        const foot = sharedDistance.farFootId;
        const trace = block.applications.find(
          ({ binding }) => binding.kind === 'perpendicular.plane-section' && binding.line.includes(foot),
        )?.binding;
        if (trace?.kind === 'perpendicular.plane-section' && !block.applications.some((app) => app.introduces.includes(foot))) {
          const [a, b] = trace.edge;
          const from = proof.points[a],
            to = proof.points[b],
            at = proof.points[foot];
          if (!vEq(at, from) && !vEq(at, to) && vIsZero(vCross(vSub(at, from), vSub(to, from))) && !beyondEdge({ from, to }, at)) {
            // Keep a named part of the intersection through the foot. The complete trace belongs to the preceding construction.
            const end = radCmp(vLenSq(vSub(from, at)), vLenSq(vSub(to, at))) >= 0 ? a : b;
            for (let index = 0; index < cues.length; index++) {
              const cue = cues[index];
              if (cue.kind !== 'segment' || cue.labelKind === 'measurement') continue;
              if ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from)))
                cues[index] = {
                  ...cue,
                  from: proof.points[end],
                  to: at,
                  label: displayName(allocatedNames[end]) + displayName(allocatedNames[foot]),
                };
            }
          }
        }
        cues.push(...sharedDistance.cues);
      }

      // These exact drawing witnesses can use an unnamed altitude foot or circle centre.
      // The step retains its named proof objects before adding these geometric witnesses.
      const drawHeight = (from: V3, foot: V3, toward: V3, label?: string) => {
        if (vEq(from, foot) || vEq(foot, toward)) return;
        cues.push(
          { kind: 'segment', from, to: foot, color: 'result', dashed: true, label },
          { kind: 'angle', at: foot, toward1: from, toward2: toward, color: 'result' },
        );
      };
      if (heightExample && block.applications.some(({ id }) => id === rootApp.id)) {
        const { short, full, previous } = heightExample;
        const base = previous.tetra.filter((point) => point !== full[1]).map((point) => proof.points[point]);
        const [a, b, c] = base;
        const carrier = { point: a, normal: vCross(vSub(b, a), vSub(c, a)) };
        for (const source of [short[1], full[1]]) {
          const apex = proof.points[source];
          const foot = footOnPlane(apex, carrier);
          const toward = foot && base.find((position) => !vEq(position, foot));
          if (foot && toward) drawHeight(apex, foot, toward, 'h' + displayName(allocatedNames[source]));
        }
        cues.push({ kind: 'polygon', points: base, color: 'aux' });
      }
      for (const application of block.applications) {
        const binding = application.binding;
        if (
          application.id === baseChord ||
          (rootApp.binding.kind === 'section.area-goal' && binding.kind === 'regular.hexagon-short-chords')
        ) {
          const used = consumedOutputs.get(application.id);
          const frame = used?.size ? shortChordFrame(application) : undefined;
          if (!frame || !frame.right.every((id) => available.has(id))) continue;
          const [first, middle, second] = frame.right.map((id) => proof.points[id]);
          const center = vMid(first, second);
          cues.push({
            kind: 'circle',
            center,
            normal: vCross(vSub(first, middle), vSub(second, middle)),
            radiusSq: vLenSq(vSub(first, center)),
            color: 'aux',
          });
        } else if (application.id === rootApp.id && binding.kind === 'distance.from-volume') {
          const carrier = resolvePlane(snapshot, binding.plane);
          const from = proof.points[binding.point];
          const foot = carrier && footOnPlane(from, carrier);
          if (!foot) continue;
          const toward = binding.base
            .map((id) => proof.points[id])
            .filter((position) => !vEq(position, foot))
            .sort((first, second) => radCmp(vLenSq(vSub(first, foot)), vLenSq(vSub(second, foot))))[0];
          if (toward) {
            drawHeight(from, foot, toward, 'd');
            cues.push({ kind: 'segment', from: foot, to: toward, color: 'aux', dashed: true });
          }
        } else if (binding.kind === 'section.area-trapezoid-strip') {
          const [from, to] = binding.transversal.map((point) => proof.points[point]);
          const chord = binding.bases[1].map((point) => proof.points[point]);
          const crossing = footOnLine(chord[0], from, to);
          const toward = crossing && chord.find((end) => !vEq(end, crossing));
          if (crossing && toward) {
            cues.push({ kind: 'point', at: crossing, color: 'result', keepMarkerClear: true });
            drawHeight(from, crossing, toward, 'h₁');
            cues.push({ kind: 'segment', from: crossing, to, color: 'result', dashed: true, label: 'h₂' });
          }
        } else if (binding.kind === 'section.area-projection') {
          for (const [index, source] of binding.cycle.entries()) {
            const foot = binding.projected[index];
            if (source === foot || !available.has(source) || !available.has(foot)) continue;
            const from = proof.points[source],
              to = proof.points[foot];
            if (
              vEq(from, to) ||
              cues.some(
                (cue) =>
                  cue.kind === 'segment' &&
                  cue.label &&
                  ((vEq(cue.from, from) && vEq(cue.to, to)) || (vEq(cue.from, to) && vEq(cue.to, from))),
              )
            )
              continue;
            cues.push({ kind: 'segment', from, to, color: 'aux', dashed: true, label: goalNames.points([source, foot]) });
          }
        } else if (binding.kind === 'area.isosceles') {
          const [first, second] = binding.triangle.filter((id) => id !== binding.vertex).map((id) => proof.points[id]);
          drawHeight(proof.points[binding.vertex], vMid(first, second), first, 'h');
        } else if (binding.kind === 'area.edge-scale') {
          const { a, b, fixed } = binding;
          const from = proof.points[fixed],
            first = proof.points[a],
            second = proof.points[b];
          const foot = footOnLine(from, first, second);
          if (!foot) continue;
          drawHeight(from, foot, vEq(foot, first) ? second : first);
          const side = beyondEdge({ from: first, to: second }, foot);
          if (side) cues.push({ kind: 'segment', from: side === 'from' ? first : second, to: foot, color: 'aux', dashed: true });
        }
      }

      const comparisonPoints = new Set(
        block.applications.flatMap((app) =>
          app.binding.kind === 'section.area-projection' ? [...app.binding.cycle, ...app.binding.projected] : [],
        ),
      );
      // The area theorem's exterior tip triangles use the same named vertices as its displayed ratios.
      for (const app of block.applications) {
        const cut = app.binding;
        if (cut.kind === 'section.area-three-similar-cuts') {
          const outer = extendedCutTriangle(cut, (point) => proof.points[point]);
          cues.push({ kind: 'polygon', points: outer, color: 'aux', filled: false });
          const names = trihedralClipNames(reserved).map(displayName);
          for (const [at, base] of trihedralClipBases(cut).entries()) {
            const triangle = names[at] + goalNames.points(base);
            cues.push({
              kind: 'polygon',
              color: 'b',
              filled: true,
              points: [outer[at], ...base.map((point) => proof.points[point])],
              label: triangle,
            });
          }
        }
        if (cut.kind !== 'area.regular-hexagon' && cut.kind !== 'regular.hexagon-diameter') continue;
        const { cycle } = cut;
        const vertices = cycle.map(context.point);
        const key = hexagonKey(cycle);
        const proved = checkedCentres.find((claim) => available.has(claim.point) && hexagonKey(claim.cycle) === key);
        // Regularity proves the radii and central angles used in this illustration.
        const centre = proved
          ? context.point(proved.point)
          : {
              position: vCentroid(vertices.map(({ position }) => position)),
              name: illustratedCentreName(cycle),
            };
        const label = displayName(centre.name);
        const centreCue = { kind: 'point', at: centre.position, color: 'aux', label } as const;
        if (proved) cues.push(centreCue);
        else {
          const stageCentres = illustratedCentreCues.get(block.id) ?? [];
          if (!stageCentres.some((cue) => cue.label === label)) stageCentres.push(centreCue);
          illustratedCentreCues.set(block.id, stageCentres);
        }
        const side = cut.kind === 'regular.hexagon-diameter' ? cut.side : [cycle[0], cycle[1]];
        const radii = cut.kind === 'regular.hexagon-diameter' ? side.map(context.point) : vertices;
        for (const end of radii)
          cues.push({
            kind: 'segment',
            from: centre.position,
            to: end.position,
            color: 'aux',
            label: label + displayName(end.name),
          });
        const [first, second] = side.map(context.point);
        cues.push({ kind: 'angle', at: centre.position, toward1: first.position, toward2: second.position, color: 'aux', label: '60°' });
        if (cut.kind === 'area.regular-hexagon')
          for (const [at, vertex] of vertices.entries())
            cues.push({
              kind: 'polygon',
              points: [centre.position, vertex.position, vertices[(at + 1) % vertices.length].position],
              color: at % 2 ? 'b' : 'a',
              filled: true,
            });
      }
      for (const id of fragment.uses) {
        if (comparisonPoints.size && !comparisonPoints.has(id)) continue;
        if (cues.some((cue) => cue.kind === 'point' && cue.label === displayName(allocatedNames[id]))) continue;
        cues.push({ kind: 'point', at: proof.points[id], label: displayName(allocatedNames[id]), color: 'aux' });
      }
      if (fragment.linearDihedralOpening && projectedDihedral) {
        const {
          at,
          base,
          raised,
          target: { edge, firstSide, secondSide },
        } = projectedDihedral;
        for (const [line, color] of [
          [edge, 'aux'],
          [[at, firstSide], 'a'],
          [[at, secondSide], 'b'],
        ] as const) {
          cues.push({ kind: 'segment', from: proof.points[line[0]], to: proof.points[line[1]], label: goalNames.points(line), color });
        }
        cues.push(
          { kind: 'angle', at: proof.points[at], toward1: proof.points[firstSide], toward2: proof.points[secondSide], color: 'result' },
          { kind: 'angle', at: proof.points[base], toward1: proof.points[at], toward2: proof.points[raised], color: 'aux' },
        );
      }
      const isFootStage =
        pyramidProjection &&
        block.applications.some(
          ({ binding }) =>
            binding.kind === 'projection.foot-plane' &&
            binding.point === pyramidProjection.far &&
            binding.foot === pyramidProjection.foot &&
            binding.plane === pyramidProjection.plane,
        );
      if (isFootStage && pyramidProjection && !node.owners.includes(proof.root.app)) {
        cues.push({
          kind: 'angle',
          at: proof.points[pyramidProjection.foot],
          toward1: proof.points[pyramidProjection.far],
          toward2: proof.points[pyramidProjection.at],
          color: 'a',
        });
      }
      if (rootApp.binding.kind === 'angle.dihedral-half-plane' && node.owners.includes(rootApp.id)) {
        const { edge, first, second } = rootApp.binding;
        const nativeFaces = snapshot.figure ? figureFaces(snapshot.figure) : [];
        for (const [side, color] of [
          [first, 'a'],
          [second, 'b'],
        ] as const) {
          const through = [edge[0], edge[1], side] as const;
          const carrier = planeFromPoints(proof.points[through[0]], proof.points[through[1]], proof.points[through[2]]);
          if (!carrier) continue;
          const face = nativeFaces.find((cycle) => through.every((id) => cycle.includes(id)));
          for (let at = cues.length - 1; at >= 0; at--) {
            const cue = cues[at];
            if (
              cue.kind === 'plane' &&
              vIsZero(vCross(cue.plane.normal, carrier.normal)) &&
              radIsZero(vDot(vSub(cue.plane.point, carrier.point), carrier.normal))
            )
              cues.splice(at, 1);
          }
          cues.push({
            kind: 'plane',
            plane: carrier,
            color,
            label: goalNames.points(face?.length === 3 ? face : through),
            outline: (face ?? through).map((id) => proof.points[id]),
          });
        }
      }
      const polygons = new Map<string, Cue>();
      const distinct = cues.filter((cue, at) => {
        if (cue.kind === 'angle') {
          const result = cue.color === 'result';
          return !cues.some((other, index) => {
            if (other.kind !== 'angle') return false;
            const otherResult = other.color === 'result';
            // An auxiliary witness can coincide with the answer's arc. Keep the checked result's name and colour.
            if (result === otherResult ? index <= at : result) return false;
            return sameWitnessRays(
              { at: cue.at, first: cue.toward1, second: cue.toward2 },
              { at: other.at, first: other.toward1, second: other.toward2 },
            );
          });
        }
        if (cue.kind === 'point') {
          // The same mark drawn twice (the stage's own cue and a witness of the same figure) would letter the drawing twice.
          const key = (other: Cue): string | undefined =>
            other.kind === 'point' ? `${stableKey(other.at)}\0${other.label ?? ''}` : undefined;
          return !cues.slice(at + 1).some((other) => key(other) === key(cue));
        }
        if (cue.kind === 'segment') return !supersededSegment(cue, at, cues);
        if (cue.kind !== 'polygon') return true;
        const vertices = cue.points.map((point) => stableKey(point));
        const rotations = vertices.flatMap((_, at) => {
          const cycle = [...vertices.slice(at), ...vertices.slice(0, at)];
          return [JSON.stringify(cycle), JSON.stringify([...cycle].reverse())];
        });
        const key = rotations.sort()[0];
        polygons.set(key, cue); // Checked witness styling takes precedence over the generic outline.
        return false;
      });
      distinct.push(...polygons.values());
      const planeAngle = sectionArea ? block.applications.find(({ binding }) => binding.kind === 'angle.planes') : undefined;
      const linearAngle =
        planeAngle &&
        anglePremises(planeAngle)
          .map(({ app }) => graph.applications.get(app)!.binding)
          .find((binding) => binding.kind === 'angle.linear-dihedral');
      if (
        linearAngle?.kind === 'angle.linear-dihedral' &&
        linearAngle.firstFoot === linearAngle.secondFoot &&
        linearAngle.second === linearAngle.translated
      ) {
        const at = proof.points[linearAngle.firstFoot];
        const rays = { at, first: proof.points[linearAngle.first], second: proof.points[linearAngle.second] };
        const illustrated = distinct.some(
          (cue) => cue.kind === 'angle' && sameWitnessRays({ at: cue.at, first: cue.toward1, second: cue.toward2 }, rays),
        );
        if (illustrated) {
          const label = displayName(allocatedNames[linearAngle.firstFoot]);
          const marker = distinct.findIndex((cue) => cue.kind === 'point' && cue.label === label && vEq(cue.at, at));
          const existing = distinct[marker];
          if (existing?.kind === 'point') distinct[marker] = { ...existing, keepMarkerClear: true };
        }
      }
      if (pyramidProjection) {
        const conclusion = node.owners.includes(proof.root.app);
        const foot = proof.points[pyramidProjection.foot];
        for (const [at, cue] of distinct.entries()) {
          if (cue.kind === 'point' && vEq(cue.at, foot)) {
            distinct[at] = { ...cue, keepMarkerClear: true };
          } else if (
            conclusion &&
            projectionBase &&
            cue.kind === 'plane' &&
            vIsZero(vCross(cue.plane.normal, projectionBase.normal)) &&
            radIsZero(vDot(vSub(cue.plane.point, projectionBase.point), projectionBase.normal))
          ) {
            // The base becomes an edge in the dedicated view. Keep it drawn without a badge over the right angle.
            const { label: _label, ...geometry } = cue;
            distinct[at] = geometry;
          } else if (
            isFootStage &&
            !conclusion &&
            cue.kind === 'segment' &&
            cue.labelKind !== 'measurement' &&
            vEq(vMid(cue.from, cue.to), foot)
          ) {
            // The midpoint was named earlier. Its carrier can stay visible without a badge over the point.
            const { label: _label, ...geometry } = cue;
            distinct[at] = geometry;
          }
        }
      }
      const traceAltitude = fragment.traceAltitude;
      const focusedAltitude =
        traceAltitude && Object.values(traceAltitude).every((point) => available.has(point))
          ? scaledBaseAltitudeCues(traceAltitude, (point) => proof.points[point], goalNames.points)
          : undefined;
      return {
        title: ordinal === 1 ? title : `${title} (${ordinal})`,
        // An unsupported display is retained as an explicit gap by the independent regeneration below.
        lines: fragment.lines,
        note: mathematicalNote(fragment),
        cues: focusedAltitude ?? (distinct.length ? distinct : stage.cues),
        uses: [...available],
      };
    },
    allocatedNames,
  );
  const rendered = {
    ...graphRendering,
    steps: graphRendering.steps.map((step) => {
      // Diagram-only centres are local to their illustration and do not name graph points.
      const centres = illustratedCentreCues.get(step.id);
      return centres ? { ...step, cues: [...step.cues, ...centres] } : step;
    }),
  };
  return {
    plan,
    rendered: {
      ...rendered,
      steps: rendered.steps.map((raw) => {
        const node = checked.nodes.find(({ id }) => id === raw.id)!;
        let step = raw;
        const frame = rootApp.binding;
        if (frame.kind === 'volume.bipyramid-common-altitude' && node.owners.includes(rootApp.id)) {
          const base = frame.equator.map((id) => proof.points[id]);
          step = {
            ...raw,
            symbolFigures: frame.poles.map((pole, i) => pyramidSymbol(i + 1, base, proof.points[pole])),
          };
        }
        const exterior = trihedralExteriorPoints(node, proof, reserved);
        const rhombus = node.inferences.find(({ binding }) => binding.kind === 'section.rhombus-diagonals')?.binding;
        const centre =
          rhombus?.kind === 'section.rhombus-diagonals' ? vMid(proof.points[rhombus.cycle[0]], proof.points[rhombus.cycle[2]]) : undefined;
        // The diagonal measurements share an anchor. Keep the named crossing clear of their labels.
        const cues = centre
          ? step.cues.map((cue): Cue => (cue.kind === 'point' && vEq(cue.at, centre) ? { ...cue, keepMarkerClear: true } : cue))
          : step.cues;
        if (!exterior.length) return centre ? { ...step, cues } : step;
        // The graph names replayed points. The audited, theorem-local intersections are lettered here.
        const { defines: _defines, ...display } = step;
        return {
          ...display,
          definedPoints: [...stepDefinedLabels(step), ...exterior.map(({ label }) => label)],
          cues: [...cues, ...exterior],
        };
      }),
      semanticExplanation: checked.proposal,
      semanticLocale: appLocale(),
      ...(sectionOrder ? { sectionOrder } : {}),
    },
  };
}

/** These intersections belong to one theorem's explanation and never become premises of later inferences. */
function trihedralExteriorPoints(
  node: SemanticExplanationNode,
  proof: ReplayedProof,
  reserved: readonly string[],
): (Extract<Cue, { kind: 'point' }> & { label: string })[] {
  const application = node.inferences.find(({ binding }) => binding.kind === 'section.area-three-similar-cuts');
  const cut = application?.binding;
  if (cut?.kind !== 'section.area-three-similar-cuts') return [];
  const names = trihedralClipNames(reserved);
  return extendedCutTriangle(cut, (point) => proof.points[point]).map((at, i) => ({
    kind: 'point',
    at,
    label: displayName(names[i]),
    color: 'aux',
  }));
}

/** Regeneration is independent of the emitter and also runs on retained/transported proposed semantics. */
export function auditSemanticPublication(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rendered: Pick<RenderedProof, 'names' | 'diagnostics' | 'semanticExplanation' | 'semanticLocale' | 'sectionOrder'>,
  steps: RenderedProof['steps'],
): { readonly checked: ReturnType<typeof checkSemanticExplanation>; readonly gaps: readonly SemanticExplanationGap[] } | undefined {
  if (!rendered.semanticExplanation) return undefined;
  const checked = checkSemanticExplanation(snapshot, proof, rendered.semanticExplanation);
  const naming = fixedNaming(snapshot, proof, rendered.names, rendered.sectionOrder),
    reserved = [...snapshot.reservedNames, ...Object.values(rendered.names)];
  const nativeFaces = snapshot.figure ? figureFaces(snapshot.figure) : [];
  const planeNames = [
    ...nativeFaces
      .filter((cycle) => cycle.every((id) => rendered.names[id] !== undefined && proof.points[id]))
      .map((cycle) => cycle.map((id) => naming.point(id))),
    ...Object.values(snapshot.planes).flatMap((record) =>
      'triple' in record && record.triple.every((id) => rendered.names[id] !== undefined && proof.points[id])
        ? [record.triple.map((id) => naming.point(id))]
        : [],
    ),
  ];
  const normalize = (lines: readonly string[], note = '') =>
    inTaskPlaneOrder(
      {
        question: '',
        answerTex: '',
        cues: [],
        warnings: [],
        steps: [{ id: 'semantic-check', title: '', lines: [...lines], note, cues: [] }],
      },
      { planeNames, faces: nativeFaces.map((cycle) => cycle.map((id) => proof.points[id])).filter((face) => face.every(Boolean)) },
    ).steps[0];
  const gaps: SemanticExplanationGap[] = [...checked.gaps];
  const previousLocale = appLocale();
  if (rendered.semanticLocale) setAppLocale(rendered.semanticLocale);
  try {
    for (const node of checked.nodes) {
      const fragment = renderSemanticExplanationNode(checked, node.id, naming, false, proof.root, reserved);
      gaps.push(...fragment.obligations);
      const suppliedStage = steps.find((step) => step.id === node.id);
      const stage = suppliedStage ? normalize(suppliedStage.lines, suppliedStage.note) : undefined;
      const expected = normalize(fragment.lines, mathematicalNote(fragment));
      if (stage?.lines.some((line) => !expected.lines.includes(line)))
        throw Error('Semantic publication contains an unexpected mathematical assertion');
      if (!stage || JSON.stringify(stage.lines) !== JSON.stringify(expected.lines))
        gaps.push({ kind: 'assertion', node: node.id, detail: 'Displayed mathematical rows differ from the checked semantic assertions' });
      const noteParts = mathematicalNoteParts(fragment);
      if (!noteParts) throw Error('Semantic publication exceeds the mandatory-note budget');
      const expectedNotes = noteParts.map((part) => normalize([], part).note!);
      if (stage && !onlyOmittedStatements(stage.note ?? '', expectedNotes))
        throw Error(
          `Semantic publication contains an altered or additional mathematical statement in ${node.id}: ${JSON.stringify({ actual: stage.note, expected: expected.note })}`,
        );
      if (!stage || stage.note !== expected.note)
        gaps.push({
          kind: 'assertion',
          node: node.id,
          detail: 'Displayed mathematical wording differs from the checked semantic assertions',
        });
      if (JSON.stringify(rendered.diagnostics[node.id]) !== JSON.stringify(node.owners))
        throw Error('Semantic publication stage ownership differs from its mathematical paragraph');
      // The drawing and the point labels read a stage's declared constructions, not its prose.
      const declared = new Set(suppliedStage ? stepDefinedLabels(suppliedStage) : []);
      const introduced = node.owners.flatMap((owner) => proof.applications.find((app) => app.id === owner)?.introduces ?? []);
      if (suppliedStage && introduced.some((id) => !declared.has(displayName(rendered.names[id]))))
        throw Error('Semantic publication omits a construction its stage introduces');
      for (const { label, at } of trihedralExteriorPoints(node, proof, reserved)) {
        if (!suppliedStage) continue;
        const cues = suppliedStage.cues.filter((cue) => cue.kind === 'point' && cue.label === label);
        if (cues.some((cue) => cue.kind === 'point' && !vEq(cue.at, at)))
          throw Error('Semantic publication relocates a triangle cut witness');
        if (!declared.has(label) || !cues.length)
          gaps.push({ kind: 'assertion', node: node.id, detail: 'Displayed clipping triangle omits a named exterior vertex' });
      }
    }
  } finally {
    setAppLocale(previousLocale);
  }
  return { checked, gaps };
}
