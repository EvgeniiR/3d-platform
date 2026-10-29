import { renderSemanticProof } from '../claim/semanticPublication';
import { groupPointPlaneBlocks, pointPlaneParagraph, independentFaceVolumeStages } from './pointPlaneTeaching';
import { generalDefinitionsProfile, renderGeneralDefinitions } from './generalDefinitions';
import { cosineLengthProfile, renderCosineLength } from './cosineLength';
import { createSectionIncidenceTemplate, sectionIncidenceProfile } from './sectionIncidence';
import { techniquePartition } from '../planning/techniques/presentation';
import { noteEstimate } from '../planning/techniques/presentations/stepFit';
import { createSectionShapesTemplate, sectionShapesProfile } from './sectionShapes';
import { createSectionRatiosTemplate, sectionRatiosProfile } from './sectionRatios';
import { createSimilarityDivisionTemplate } from './similarityDivision';
import { rightTriangleAltitudeWitnesses } from './focusedWitnesses';
import { witnessCues } from './witnesses';
import { createSectionMetricDirectionTemplate, sectionMetricDirectionProfile } from './sectionMetricDirections';
import { createParallelPropertiesTemplate, parallelPropertiesProfile } from './parallelProperties';
import { planeReference } from '../claim/planes';
/** Distance presentation composes checked mathematical fragments for both distance families. */
import { tr } from '../../i18n/messages';
import { planeFromPoints } from '../../geometry/section';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { vEq } from '../../math/vec3';
import { canonicalLine, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type {
  Application,
  BlockTemplate,
  LineRef,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  ReplayedProof,
  RuleRegistry,
} from '../claim/types';
import type { DistanceQuestion } from '../planning/distanceTypes';
import { NOTE_BUDGET, type Cue, type Solution } from '../types';
import { createMathNames, createMathTemplate, consumedSlots, formulaProfile } from './math';
import { compactCalculations, fittedRows, givenLengthLines, givenLengthRows, givenLengths, unstatedLengths } from './givenLengths';
import { mergeCubeEdges } from './pointPlaneTeaching';
import { medianPlaneDistance, medianPlaneDistanceSavings } from '../planning/techniques/medianPlaneDistance';
import { medianPlaneDistanceLines, medianPlaneDistanceText } from './medianPlaneDistance';
import { cubeEdgesTitle } from './inverseDimensions';
import { createElementaryMetricTemplate, elementaryMetricFormulaProfile, rightTriangleFootReduction } from './elementaryMetric';
import { createRegularExtensionTemplate, regularExtensionProfile } from './regularExtension';
import { createAngleMetricTemplate, angleMetricProfile } from './angleMetric';
import { createAngleProjectionTemplate, angleProjectionProfile } from './angleProjection';
import { createDistanceReadingsTemplate, distanceReadingsFormulaProfile } from './distanceReadings';
import { createDivisionPairTemplate, divisionPairFormulaProfile } from './divisionPair';
import { createBoxCornersVolumeTemplate, boxCornersVolumeFormulaProfile } from './boxCornersVolume';
import { FOLDED_NOTE_TIERS, foldCongruenceGroups, foldPremiseGroups, restates } from './premiseFolds';
import { isCongruence, sharedRowSavings } from './sectionCongruence';
import {
  TEXTBOOK_UNPRINTED,
  createTextbookPerpendicularTemplate,
  groupTextbookBlocks,
  splitTextbookBlock,
  textbookPerpendicularProfile,
  textbookPerpendiculars,
} from './textbookPerpendicular';
import type { AngleFragmentRenderer } from './angleTypes';
import { segmentLengthsTitle } from '../helpers';

/** Only these existing explanatory fragments deliberately have no formula rows of their own. */
const EXPLANATORY_RULES = new Set([
  'source.admit',
  'definition.box',
  'definition.prism',
  'definition.regular-base',
  'recognition.regular-tetrahedron',
  'square.centre',
  'incidence.definition',
  'incidence.affine',
  'incidence.line-in-plane',
  'incidence.point-on-contained-line',
  'perpendicular.plane-direction',
]);

/** Face incidence and its noncollinearity conclusion form one qualitative argument. */
const QUALITATIVE_INCIDENCE = new Set(['section.native-face', 'section.noncollinear', 'section.noncollinear-area']);

/** Independent spatial criteria and regular-polygon measurements carry their own explanations. */
const SEMANTIC_CRITERIA = new Set([
  ...QUALITATIVE_INCIDENCE,
  'incidence.normal-projection',
  'section.thales-converse',
  'distance.share-scale',
  'square.diagonals',
  'metric.congruent-right-triangles',
  'parallel.perpendicular-transfer',
  'perpendicular.two-directions',
  'perpendicular.planes',
  'perpendicular.plane-section',
  'perpendicular.three',
  'projection.foot-line',
  'projection.foot-plane',
  'regular.central-angle',
  'regular.chord',
]);

/** Literal dimensions and the box definition form a separate premise block for the dissection. */
const standaloneBoxGivens = (applications: readonly Application[]) =>
  applications.every((app) => app.rule === 'source.admit' || app.rule === 'definition.box');

/** Shared row envelopes; the given lengths a block states are counted by the block (`givenLengthRows`). */
export function distanceFormulaProfile(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>): number {
  const extension =
    generalDefinitionsProfile(app, consumed) ??
    cosineLengthProfile(app, consumed) ??
    sectionIncidenceProfile(app, consumed) ??
    sectionShapesProfile(app, consumed) ??
    sectionRatiosProfile(app, consumed) ??
    sectionMetricDirectionProfile(app) ??
    parallelPropertiesProfile(app, consumed) ??
    distanceReadingsFormulaProfile(app, consumed) ??
    divisionPairFormulaProfile(app, consumed) ??
    boxCornersVolumeFormulaProfile(app, consumed) ??
    textbookPerpendicularProfile(app, consumed) ??
    elementaryMetricFormulaProfile(app, consumed) ??
    regularExtensionProfile(app, consumed) ??
    angleProjectionProfile(app, consumed) ??
    angleMetricProfile(app, consumed);
  if (extension !== null) return extension;
  // These shared construction fragments precede the original point-plane row-profile table.
  if (app.binding.kind === 'regular.centre' || app.binding.kind === 'perpendicular.plane-direction') return 1;
  if (app.binding.kind === 'square.midpoint-radius') return 3;
  const rows = formulaProfile(app, consumed);
  if (!rows && !EXPLANATORY_RULES.has(app.rule)) throw new Error(`Distance presentation has no formula profile for ${app.rule}`);
  return rows;
}

/** These folds follow consumed evidence on a point-line root, never a figure or task label. */
function pointLinePresentation(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const reading = archive.get(proof.root.app);
  if (reading?.binding.kind !== 'distance.to-line' || reading.outputs[proof.root.output]?.kind !== 'distance-to-line-sq') return null;
  const foot = archive.get(reading.premises[0]?.app);
  const sameLine = (a: LineRef, b: LineRef) => stableKey(canonicalLine(a)) === stableKey(canonicalLine(b));
  if (foot?.binding.kind === 'projection.foot-line') {
    const altitude = archive.get(reading.premises[1]?.app);
    if (altitude?.binding.kind !== 'metric.isosceles-altitude') return null;
    const midpoint = archive.get(altitude.premises[0]?.app),
      b = altitude.binding;
    const allowed = new Set([
      'source.admit',
      'definition.box',
      'construction.midpoint',
      'metric.pythagoras',
      'metric.isosceles-altitude',
      'projection.foot-line',
      'distance.to-line',
      'incidence.definition',
      'incidence.affine',
    ]);
    if (
      midpoint?.binding.kind !== 'construction.midpoint' ||
      midpoint.binding.point !== b.midpoint ||
      !sameLine([midpoint.binding.a, midpoint.binding.b], [b.a, b.b]) ||
      reading.binding.point !== b.vertex ||
      reading.binding.foot !== b.midpoint ||
      !sameLine(reading.binding.line, [b.a, b.b]) ||
      foot.binding.point !== b.vertex ||
      foot.binding.foot !== b.midpoint ||
      !sameLine(foot.binding.line, reading.binding.line) ||
      !foot.premises.some((ref) => ref.app === altitude.id) ||
      proof.applications.some((app) => !allowed.has(app.rule)) ||
      proof.applications.filter((app) => app.rule === 'metric.pythagoras').length !== 3 ||
      proof.applications.filter((app) => app.rule === 'metric.isosceles-altitude').length !== 1 ||
      proof.applications.filter((app) => app.introduces.length).length !== 1
    )
      return null;
    return { kind: 'median-distance' as const, reading, foot, altitude, midpoint, altitudeBinding: b, footBinding: foot.binding };
  }
  if (foot?.binding.kind !== 'perpendicular.three') return null;
  const three = foot,
    b = foot.binding;
  const baseFoot = three.premises.map((ref) => archive.get(ref.app)).find((app) => app?.binding.kind === 'projection.foot-line');
  const planeFoot = three.premises.map((ref) => archive.get(ref.app)).find((app) => app?.binding.kind === 'projection.foot-plane');
  const altitude = baseFoot?.premises.map((ref) => archive.get(ref.app)).find((app) => app?.binding.kind === 'metric.isosceles-altitude');
  if (
    altitude?.binding.kind !== 'metric.isosceles-altitude' ||
    baseFoot?.binding.kind !== 'projection.foot-line' ||
    planeFoot?.binding.kind !== 'projection.foot-plane' ||
    b.point !== reading.binding.point ||
    b.foot !== reading.binding.foot ||
    !sameLine(b.line, reading.binding.line) ||
    baseFoot.binding.point !== b.projection ||
    baseFoot.binding.foot !== b.foot ||
    !sameLine(baseFoot.binding.line, b.line) ||
    planeFoot.binding.point !== b.point ||
    planeFoot.binding.foot !== b.projection ||
    planeFoot.binding.plane !== b.plane ||
    altitude.binding.vertex !== b.projection ||
    altitude.binding.midpoint !== b.foot ||
    !sameLine([altitude.binding.a, altitude.binding.b], b.line) ||
    !proof.applications.some((app) => app.rule === 'definition.prism') ||
    proof.applications.filter((app) => app.introduces.length).length !== 1
  )
    return null;
  return { kind: 'three-perpendiculars' as const, altitude, baseFoot, planeFoot, three };
}

/** A measured median in one of two checked perpendicular planes supplies the final normal. */
function medianPerpendicularPlanes(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const reading = archive.get(proof.root.app);
  if (reading?.binding.kind !== 'distance.from-foot') return null;
  const b = reading.binding;
  const foot = reading.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'projection.foot-plane');
  if (foot?.binding.kind !== 'projection.foot-plane') return null;
  const criterion = foot.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'perpendicular.plane-section');
  if (criterion?.binding.kind !== 'perpendicular.plane-section') return null;
  const planes = criterion.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'perpendicular.planes');
  const altitude = proof.applications.find(
    (app) => app.binding.kind === 'metric.isosceles-altitude' && app.binding.vertex === b.point && app.binding.midpoint === b.foot,
  );
  if (planes?.binding.kind !== 'perpendicular.planes' || altitude?.binding.kind !== 'metric.isosceles-altitude') return null;
  if (planes.binding.first !== criterion.binding.second || planes.binding.second !== criterion.binding.first) return null;
  const midpoint = proof.applications.find((app) => app.binding.kind === 'construction.midpoint' && app.binding.point === b.foot);
  if (!midpoint) return null;
  const allowed = new Set([
    'source.admit',
    'definition.prism',
    'construction.midpoint',
    'metric.isosceles-altitude',
    'perpendicular.planes',
    'perpendicular.plane-section',
    'projection.foot-plane',
    'distance.from-foot',
  ]);
  if (!proof.applications.every((app) => allowed.has(app.rule) || app.rule.startsWith('incidence.'))) return null;
  return { reading, foot, criterion, planes, altitude, midpoint };
}

/** The checked foot membership and its distance reading share one row; the criterion already prints the same normal. */
function regularAltitudePlaneDistance(proof: ReplayedProof) {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  const reading = archive.get(proof.root.app);
  if (reading?.binding.kind !== 'distance.from-foot') return null;
  const b = reading.binding;
  const foot = reading.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'projection.foot-plane');
  if (
    foot?.binding.kind !== 'projection.foot-plane' ||
    foot.binding.point !== b.point ||
    foot.binding.foot !== b.foot ||
    foot.binding.plane !== b.plane
  )
    return null;
  const criterion = foot.premises.map((ref) => archive.get(ref.app)!).find((app) => app.binding.kind === 'perpendicular.two-directions');
  if (
    !criterion ||
    !proof.applications.some(
      (app) =>
        (app.binding.kind === 'regular.side-altitude' && app.binding.vertex === b.point && app.binding.foot === b.foot) ||
        (app.binding.kind === 'metric.isosceles-altitude' && app.binding.vertex === b.point && app.binding.midpoint === b.foot),
    )
  )
    return null;
  const allowed = new Set([
    'source.admit',
    'definition.prism',
    'definition.regular-base',
    'construction.midpoint',
    'construction.division',
    'regular.side-altitude',
    'metric.isosceles-altitude',
    'perpendicular.plane-direction',
    'perpendicular.two-directions',
    'projection.foot-plane',
    'distance.from-foot',
  ]);
  if (!proof.applications.every((app) => allowed.has(app.rule) || app.rule.startsWith('incidence.'))) return null;
  return { reading, foot, criterion };
}

/** A step's rows with every calculation in its full form: the profile of its applications and the given lengths it states. */
function blockRows(applications: readonly Application[], proof: ReplayedProof): number {
  const presentation = pointLinePresentation(proof);
  const consumed = consumedSlots(proof);
  const rows =
    applications.reduce((total, app) => total + distanceFormulaProfile(app, consumed), 0) + givenLengthRows(applications, consumed);
  const reducedFeet = applications.filter((app) => rightTriangleFootReduction(app, proof, consumed)).length * 5;
  const sharesMedian =
    presentation?.kind === 'median-distance' &&
    [presentation.midpoint, presentation.altitude, presentation.foot, presentation.reading].every((app) => applications.includes(app));
  // The textbook perpendicular prints its two rows on the transfer; the similarity, the division and the foot are said by them.
  const folded = textbookPerpendiculars(proof)
    .filter((fold) => applications.includes(fold.normal))
    .flatMap((fold) => [fold.similarity, fold.division, fold.foot])
    .filter((app) => applications.includes(app))
    .reduce((total, app) => total + TEXTBOOK_UNPRINTED[app.rule as keyof typeof TEXTBOOK_UNPRINTED], 0);
  const planeAltitude = regularAltitudePlaneDistance(proof);
  const planeSavings =
    planeAltitude && [planeAltitude.reading, planeAltitude.foot, planeAltitude.criterion].every((app) => applications.includes(app))
      ? 2
      : 0;
  return (
    rows -
    reducedFeet -
    (sharesMedian ? 2 : 0) -
    planeSavings -
    folded -
    sharedRowSavings(applications) -
    medianPlaneDistanceSavings(proof, applications)
  );
}

/** Final physical envelopes include only the two identical claims shared by the median reading. */
export function distanceBlockProfile(applications: readonly Application[], proof: ReplayedProof): number {
  return fittedRows(applications, blockRows(applications, proof), consumedSlots(proof));
}

export const DISTANCE_RENDER_POLICY: RenderPolicy = Object.freeze<RenderPolicy>({
  id: 'distance-school-fragments-v2',
  partition: (proof) =>
    medianPerpendicularPlanes(proof)
      ? [proof.applications.map((app) => app.id)]
      : regularAltitudePlaneDistance(proof) && distanceBlockProfile(proof.applications, proof) <= 9
        ? [proof.applications.map((app) => app.id)]
        : (independentFaceVolumeStages(proof) ?? techniquePartition(proof, { rows: (apps) => distanceBlockProfile(apps, proof) })),
  group(blocks, proof) {
    if (pointLinePresentation(proof)?.kind === 'median-distance')
      return [blocks.flatMap((block) => block.applications.map((app) => app.id))];
    const pointPlaneVolume =
      proof.applications.find((app) => app.id === proof.root.app)?.binding.kind === 'distance.from-volume' &&
      !proof.applications.some((app) => app.binding.kind === 'volume.affine-scale');
    const folded = foldPremiseGroups(pointPlaneVolume ? groupPointPlaneBlocks(blocks, proof) : groupTextbookBlocks(blocks, proof), proof);
    return mergeCubeEdges(
      foldCongruenceGroups(folded, proof, (apps) => fittedRows(apps, blockRows(apps, proof), consumedSlots(proof)) <= 9),
      proof,
    );
  },
  split(block, proof) {
    if (
      regularAltitudePlaneDistance(proof) &&
      proof.applications.every((app) => block.applications.includes(app)) &&
      distanceBlockProfile(block.applications, proof) <= 9
    )
      return [block.applications.map((app) => app.id)];
    if (
      medianPlaneDistance(proof) &&
      proof.applications.every((app) => block.applications.includes(app)) &&
      distanceBlockProfile(block.applications, proof) <= 9
    )
      return [block.applications.map((app) => app.id)];
    if (block.grouped && pointPlaneParagraph(block.applications) && distanceBlockProfile(block.applications, proof) <= 9)
      return [block.applications.map((app) => app.id)];
    const presentation = pointLinePresentation(proof);
    if (presentation?.kind === 'median-distance' && block.grouped) {
      const measurements = block.applications.filter((app) => ['source.admit', 'definition.box', 'metric.pythagoras'].includes(app.rule));
      const reading = block.applications.filter((app) => !measurements.includes(app));
      return [measurements, reading].filter((apps) => apps.length).map((apps) => apps.map((app) => app.id));
    }
    const textbook = splitTextbookBlock(block, proof);
    if (textbook) return textbook;
    const pointLine =
      proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output]?.kind === 'distance-to-line-sq';
    const consumed = consumedSlots(proof);
    const groups: string[][] = [];
    let current: string[] = [],
      rows = 0,
      // The rows the step's calculations take, without the given lengths it states: premises alone are not a reason to start a new step.
      worked = 0,
      members: Application[] = [];
    const given = (apps: readonly Application[]) => givenLengthRows(apps, consumed);
    for (const app of block.applications) {
      // The congruences and equal-segment transfers of one step share their rows (`sharedRowSavings`).
      const shared = sharedRowSavings([...members, app]) - sharedRowSavings(members);
      const count =
        distanceFormulaProfile(app, consumed) -
        (rightTriangleFootReduction(app, proof, consumed) ? 5 : 0) -
        shared +
        given([...members, app]) -
        given(members);
      if (count > 9) throw new Error('A distance mathematical fragment exceeds its physical row budget');
      // Equal right triangles of one step are told by the first of them.
      const sharesCongruence = (next: Application) => isCongruence(next) && members.some(isCongruence);
      const sharedQualitative = QUALITATIVE_INCIDENCE.has(app.rule) && members.some((prior) => QUALITATIVE_INCIDENCE.has(prior.rule));
      const sharedCriterion =
        presentation?.kind === 'three-perpendiculars' &&
        ((app === presentation.baseFoot && current.includes(presentation.altitude.id)) ||
          (app === presentation.three && current.includes(presentation.planeFoot.id)));
      // The spatial projection argument precedes the independent right-triangle calculation.
      const projectionMeasurement =
        pointLine &&
        app.rule === 'metric.pythagoras' &&
        block.applications.some((prior) => current.includes(prior.id) && prior.rule === 'projection.foot-plane');
      // A radius is measured after the criterion it serves, in a step of its own.
      const measuredAfterCriterion =
        app.rule === 'regular.radius' &&
        block.applications.some((prior) => current.includes(prior.id) && SEMANTIC_CRITERIA.has(prior.rule));
      if (
        current.length &&
        (projectionMeasurement ||
          measuredAfterCriterion ||
          fittedRows([...members, app], rows + count, consumed) > 9 ||
          (rightTriangleFootReduction(app, proof, consumed) && noteEstimate([...members, app]) > NOTE_BUDGET) ||
          (worked > 0 &&
            SEMANTIC_CRITERIA.has(app.rule) &&
            !sharedQualitative &&
            !sharedCriterion &&
            !sharesCongruence(app) &&
            !members.every(restates)) ||
          app.rule === 'volume.box-corners')
      ) {
        groups.push(current);
        current = [];
        rows = 0;
        worked = 0;
        members = [];
      }
      current.push(app.id);
      members.push(app);
      const saved = sharedRowSavings(members) - sharedRowSavings(members.slice(0, -1));
      const profile = distanceFormulaProfile(app, consumed) - (rightTriangleFootReduction(app, proof, consumed) ? 5 : 0);
      rows += profile - saved + given(members) - given(members.slice(0, -1));
      worked += profile - saved;
    }
    if (current.length) groups.push(current);
    return groups;
  },
});

/** Compose checked fragments and shared-claim reasons, retaining every application and cue. */
function createDistanceMathTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, question: DistanceQuestion): BlockTemplate {
  const math = createMathTemplate(snapshot, proof, {
    distanceLabel: (point, plane, names) =>
      question.kind === 'distance-point-plane' && point === question.point && plane === question.plane
        ? 'd'
        : `d(${names.tex(point)},(${names.plane(plane)}))`,
  });
  const extensions: readonly AngleFragmentRenderer[] = [
    renderGeneralDefinitions(snapshot, proof, math),
    renderCosineLength(snapshot, proof, math),
    createSectionIncidenceTemplate(snapshot, proof, math),
    createSectionShapesTemplate(snapshot, proof, math),
    createSectionRatiosTemplate(snapshot, proof, math),
    createParallelPropertiesTemplate(snapshot, proof, math),
    createDistanceReadingsTemplate(snapshot, proof, math),
    createDivisionPairTemplate(snapshot, proof, math),
    createBoxCornersVolumeTemplate(snapshot, proof, math),
    createTextbookPerpendicularTemplate(snapshot, proof, math),
    createSimilarityDivisionTemplate(snapshot, proof, math),
    createSectionMetricDirectionTemplate(snapshot, proof, math),
    createElementaryMetricTemplate(snapshot, proof, math),
    createRegularExtensionTemplate(snapshot, proof, math),
    createAngleProjectionTemplate(snapshot, proof, math),
    createAngleMetricTemplate(snapshot, proof, math),
  ];
  const presentation = pointLinePresentation(proof);
  const planeMedian = medianPlaneDistance(proof);
  const consumed = consumedSlots(proof);
  return (block, naming) => {
    const planeAltitude = regularAltitudePlaneDistance(proof);
    const foldedPlaneFoot =
      planeAltitude && [planeAltitude.reading, planeAltitude.foot, planeAltitude.criterion].every((app) => block.applications.includes(app))
        ? planeAltitude
        : null;
    const wholeMedianSection = medianPerpendicularPlanes(proof);
    const medianSection =
      wholeMedianSection && proof.applications.every((app) => block.applications.includes(app)) ? wholeMedianSection : null;
    const fragments = new Map<string, readonly string[]>();
    const wholePlaneMedian = planeMedian && proof.applications.every((app) => block.applications.includes(app)) ? planeMedian : null;
    const median =
      presentation?.kind === 'median-distance' &&
      block.applications.includes(presentation.reading) &&
      block.applications.includes(presentation.midpoint)
        ? presentation
        : null;
    const pointLine =
      proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output]?.kind === 'distance-to-line-sq';
    const squareCentre = pointLine
      ? block.applications.find((app) => {
          const b = app.binding;
          return (
            b.kind === 'square.centre' &&
            block.applications.some(
              (height) =>
                height.binding.kind === 'pyramid.height-direction' &&
                height.binding.centre === b.centre &&
                height.premises.some((ref) => ref.app === app.id),
            ) &&
            app.premises.some((ref) =>
              block.applications.some(
                (prior) => prior.id === ref.app && prior.binding.kind === 'construction.midpoint' && prior.binding.point === b.centre,
              ),
            )
          );
        })
      : undefined;
    const centreMidpoint =
      squareCentre &&
      block.applications.find(
        (app) => app.binding.kind === 'construction.midpoint' && squareCentre.premises.some((ref) => ref.app === app.id),
      );
    const compact = compactCalculations(block.applications, blockRows(block.applications, proof), consumed);
    // The midpoint of a long diagonal and the centre it names are one sentence.
    const regularCentre = block.applications.find((app) => app.binding.kind === 'regular.centre' && app.binding.cycle.length > 3);
    const polygonMidpoint = regularCentre
      ? block.applications.find(
          (app) => app.binding.kind === 'construction.midpoint' && regularCentre.premises.some((ref) => ref.app === app.id),
        )
      : undefined;
    const polygonCentre = polygonMidpoint ? regularCentre : undefined;
    const used = new Set<string>(),
      lines: string[] = [],
      notes: string[] = [],
      // Notes of the premises the step restates, with the tier in which they give way.
      restated = new Map<string, number>();
    const segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    let title = '';
    for (const app of block.applications) {
      const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
      const context = {
        block,
        naming: applicationNaming,
        title,
        onUse: (point: string) => used.add(point),
        presentation: {
          compactCalculations: compact || !!medianSection,
          establishedEqualSides: Boolean(wholePlaneMedian || medianSection),
        },
      };
      let fragment = null;
      for (const render of extensions) {
        fragment = render(app, context);
        if (fragment) break;
      }
      fragment ??= math.renderApplication(app, context);
      if (!fragment) throw new Error(`Distance presentation has no mathematical fragment for ${app.rule}`);
      fragments.set(app.id, fragment.lines);
      title = fragment.title || title;
      if (foldedPlaneFoot && app === foldedPlaneFoot.foot) {
        // Its normal is already printed by the consumed criterion; membership accompanies the reading below.
      } else if (foldedPlaneFoot && app === foldedPlaneFoot.reading && foldedPlaneFoot.foot.binding.kind === 'projection.foot-plane') {
        const names = createMathNames(applicationNaming, (point) => used.add(point));
        lines.push(
          `${names.tex(foldedPlaneFoot.foot.binding.foot)}\\in (${names.plainPlane(foldedPlaneFoot.foot.binding.plane)}),\\quad ${fragment.lines[0]}`,
          ...fragment.lines.slice(1),
        );
      } else if (median && app === median.midpoint) {
        // The altitude fragment states the same midpoint equality with its half-base value.
      } else if (median && app === median.foot) {
        // The altitude fragment already states this exact consumed perpendicular claim.
        const names = createMathNames(applicationNaming, (point) => used.add(point));
        lines.push(`${names.tex(median.footBinding.foot)}\\in ${names.line(median.footBinding.line)}`);
      } else
        lines.push(
          ...(wholePlaneMedian
            ? medianPlaneDistanceLines(
                wholePlaneMedian,
                app,
                fragment.lines,
                createMathNames(applicationNaming, (point) => used.add(point)),
              )
            : fragment.lines),
        );
      if (!median) {
        if (app === centreMidpoint && app.binding.kind === 'construction.midpoint') {
          const names = createMathNames(applicationNaming, (point) => used.add(point));
          notes.push(
            tr('Обозначим {{0}} середину диагонали {{1}}. Диагонали квадрата делятся пополам, значит, это центр основания.', [
              names.plain(app.binding.point),
              names.plainLine(app.binding.a, app.binding.b),
            ]),
          );
        } else if (app === polygonMidpoint && app.binding.kind === 'construction.midpoint') {
          const names = createMathNames(applicationNaming, (point) => used.add(point));
          notes.push(
            tr('Середина {{0}} диагонали {{1}} между противоположными вершинами — центр правильного многоугольника.', [
              names.plain(app.binding.point),
              names.plainLine(app.binding.a, app.binding.b),
            ]),
          );
        } else if (app !== squareCentre && app !== polygonCentre) {
          notes.push(...fragment.notes);
          const tier = FOLDED_NOTE_TIERS.findIndex((rules) => rules.has(app.rule));
          if (tier >= 0) for (const note of fragment.notes) restated.set(note, tier);
        }
      }
      fragment.uses.forEach((point) => used.add(point));
      fragment.segments.forEach((segment) => segments.set(stableKey(canonicalLine(segment)), segment));
      fragment.planes.forEach((plane) => planes.add(plane));
    }
    const names = createMathNames(naming, (point) => used.add(point));
    title = cubeEdgesTitle(block.applications) ?? title;
    // The notes of the restated premises give way one tier at a time until the joined note fits.
    for (let tier = 0; tier < FOLDED_NOTE_TIERS.length && [...new Set(notes)].join(' ').length > NOTE_BUDGET; tier++) {
      const kept = notes.filter((note) => restated.get(note) !== tier);
      if (kept.length) notes.splice(0, notes.length, ...kept);
    }
    if (median) {
      const b = median.altitudeBinding;
      title = tr('Расстояние от {{0}} до прямой {{1}}', [names.plain(b.vertex), names.plainLine(b.a, b.b)]);
      notes.push(
        tr(
          'Пусть {{0}} — середина {{1}}. Треугольник {{2}} равнобедренный, поэтому медиана является высотой. По теореме Пифагора находим её длину. Основание высоты лежит на заданной прямой, значит, эта длина — искомое расстояние.',
          [names.plain(b.midpoint), names.plainLine(b.a, b.b), [b.a, b.vertex, b.b].map(names.plain).join('')],
        ),
      );
    }
    if (wholePlaneMedian) {
      const text = medianPlaneDistanceText(wholePlaneMedian, names);
      title = text.title;
      notes.splice(0, notes.length, text.note);
    }
    const given = unstatedLengths(givenLengths(block.applications, consumed), lines, names.line);
    if (given.length) {
      lines.unshift(...givenLengthLines(given, names.line));
      for (const segment of given.flatMap((group) => group.segments)) segments.set(stableKey(canonicalLine(segment)), segment);
      if (standaloneBoxGivens(block.applications))
        title = segmentLengthsTitle(given.flatMap((group) => group.segments.map((segment) => names.plainLine(...segment))));
    }
    if (!title) {
      // A step that only closes a criterion or reads the distance says so, whatever the figure.
      const criterion = block.applications.find((app) => app.binding.kind === 'perpendicular.two-directions');
      if (block.applications.some((app) => app.binding.kind === 'distance.from-foot')) title = tr('Расстояние до плоскости');
      else if (criterion?.binding.kind === 'perpendicular.two-directions')
        title = tr('{{0}} ⊥ плоскости {{1}}', [names.plainLine(...criterion.binding.line), names.plainPlane(criterion.binding.plane)]);
    }
    if (
      medianSection &&
      medianSection.altitude.binding.kind === 'metric.isosceles-altitude' &&
      medianSection.criterion.binding.kind === 'perpendicular.plane-section' &&
      medianSection.planes.binding.kind === 'perpendicular.planes'
    ) {
      const names = createMathNames(naming, (point) => used.add(point));
      const b = medianSection.altitude.binding,
        section = medianSection.criterion.binding,
        normal = medianSection.planes.binding;
      const measured = fragments.get(medianSection.altitude.id)!;
      const source = givenLengthLines(givenLengths(block.applications, consumed), names.line);
      const spatial = fragments.get(medianSection.planes.id)!;
      const criterion = fragments.get(medianSection.criterion.id)!;
      const reading = fragments.get(medianSection.reading.id)!;
      lines.splice(
        0,
        lines.length,
        ...source,
        ...measured,
        `${spatial[0]},\\quad ${spatial[1]}`,
        criterion[1],
        `${criterion.at(-1)},\\quad ${names.tex(b.midpoint)}\\in (${names.plainPlane(section.second)}),\\quad ${reading[0]}`,
      );
      title = tr('Расстояние до плоскости');
      notes.splice(
        0,
        notes.length,
        tr(
          '{{0}} — середина {{1}}. В равнобедренном {{2}} медиана {{3}} — высота; длину даёт Пифагор. Прямая {{4}} лежит в ({{5}}) и перпендикулярна ({{6}}), значит, плоскости перпендикулярны. В ({{6}}) прямая {{3}} через {{0}} перпендикулярна общей прямой {{1}}, поэтому {{3}} ⟂ ({{5}}). Основание лежит в плоскости; d = {{3}}.',
          [
            names.plain(b.midpoint),
            names.plainLine(b.a, b.b),
            [b.vertex, b.a, b.b].map(names.plain).join(''),
            names.plainLine(b.vertex, b.midpoint),
            names.plainLine(...normal.line),
            names.plainPlane(normal.first),
            names.plainPlane(normal.second),
          ],
        ),
      );
    }
    const cues: Cue[] = [];
    const altitude = rightTriangleAltitudeWitnesses(block.applications);
    const altitudeCues = altitude ? witnessCues(snapshot, naming, altitude) : [];
    for (const id of planes) {
      const points = naming.plane(id);
      points.forEach((point) => used.add(point.id));
      const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
      if (!plane) throw new Error('A checked distance cue has a degenerate plane');
      cues.push({ kind: 'plane', plane, outline: points.map((point) => point.position), label: names.plainPlane(id), color: 'aux' });
    }
    for (const segment of segments.values()) {
      const from = naming.point(segment[0]),
        to = naming.point(segment[1]);
      used.add(from.id);
      used.add(to.id);
      if (
        !vEq(from.position, to.position) &&
        !altitudeCues.some(
          (cue) =>
            cue.kind === 'segment' &&
            ((vEq(cue.from, from.position) && vEq(cue.to, to.position)) || (vEq(cue.from, to.position) && vEq(cue.to, from.position))),
        )
      )
        cues.push({ kind: 'segment', from: from.position, to: to.position, label: names.plainLine(...segment), color: 'a' });
    }
    cues.push(...altitudeCues.filter((cue) => cue.kind !== 'point'));
    for (const point of used) {
      const value = naming.point(point);
      cues.push({ kind: 'point', at: value.position, label: displayName(value.name), color: point === question.point ? 'a' : 'aux' });
    }
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: [...new Set(lines)],
      note: [...new Set(notes)].join(' ') || tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.'),
      cues,
      uses: [...used],
    };
  };
}

/** Raw semantic output; callers at the production boundary apply question, views and scale once. */
export function renderDistanceSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: DistanceQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const matching =
    question.kind === 'distance-point-line'
      ? root?.kind === 'distance-to-line-sq' &&
        root.point === question.point &&
        stableKey(canonicalLine(root.line)) === stableKey(canonicalLine(question.line))
      : root?.kind === 'distance-sq' && root.point === question.point && root.plane === question.plane;
  if (!matching || (root?.kind !== 'distance-sq' && root?.kind !== 'distance-to-line-sq'))
    throw new Error('Distance template root does not match its semantic question');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: DISTANCE_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, createDistanceMathTemplate(snapshot, proof, question));
  const point = displayName(rendered.names[question.point]);
  const carrier = question.kind === 'distance-point-line' ? question.line : planeReference(snapshot.planes[question.plane]).refs;
  const label = carrier.map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question:
      question.kind === 'distance-point-line'
        ? tr('Расстояние от точки {{0}} до прямой {{1}}', [point, label])
        : tr('Расстояние от {{0}} до плоскости ({{1}})', [point, label]),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
