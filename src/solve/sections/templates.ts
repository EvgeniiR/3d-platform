import { renderSemanticProof } from '../claim/semanticPublication';
import { isSectionExplanationProfile, type SectionExplanationProfile } from './sectionPublicationTypes';
import { sectionRenderRoot, sectionRenderingFromProof } from './sectionRendering';
import { NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';
import type { NativeSectionPublicationMeter } from './nativeSectionPublicationBudget';
import type { NativeSectionRuleSourceContext } from './nativeSectionRuleSource';
import { renderNativeSectionRules, type NativeSectionRulePlan } from './nativeSectionRuleRender';
import type { PresentationRecord, PresentationObservation } from '../claim/presentationFinalize';
import { regularityWitnesses } from '../templates/focusedWitnesses';
import { witnessCues } from '../templates/witnesses';
import { createTrapezoidStripTemplate, trapezoidStripProfile } from '../templates/trapezoidStrip';
import {
  createSectionSemanticTemplate,
  sectionSemanticBlockNotes,
  sectionSemanticProfile,
  sectionIsMidline,
} from '../templates/sectionSemantic';
import { createParallelogramTraceTemplate, parallelogramTraceProfile } from '../templates/parallelogramTrace';
import { createPolygonPartitionTemplate, polygonPartitionProfile } from '../templates/polygonPartitions';
import { createRegularTransversalTemplate, regularTransversalProfile } from '../templates/regularTransversal';
import { createPolygonProjectionTemplate, polygonProjectionProfile } from '../templates/polygonProjection';
import { createRegularHexagonTemplate, regularHexagonProfile } from '../templates/regularHexagon';
import { createPerpendicularOffsetLengthTemplate, perpendicularOffsetLengthProfile } from '../templates/perpendicularOffsetLength';
import { createRightTriangleOffsetAltitudeTemplate, rightTriangleOffsetAltitudeProfile } from '../templates/rightTriangleOffsetAltitude';
import { createSectionMetricDirectionTemplate, sectionMetricDirectionProfile } from '../templates/sectionMetricDirections';
/** Section assembly preserves every checked fragment and its ordered naming accesses. */
import { tr } from '../../i18n/messages';
import { displayName, radToTex, rootValue } from '../../math/format';
import { RAD_ZERO } from '../../math/rad';
import { vCross, vEq, vIsZero, vSub } from '../../math/vec3';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import { buildRenderPlan } from '../claim/render';
import type {
  Application,
  BlockTemplate,
  LineRef,
  ProofSnapshot,
  RenderPlan,
  RenderPolicy,
  RenderedProof,
  ReplayedProof,
  RuleRegistry,
} from '../claim/types';
import type { Cue, Solution } from '../types';
import type { AngleFragmentRenderer, AngleMathFragment } from '../templates/angleTypes';
import { consumedSlots, createMathNames, createMathTemplate } from '../templates/math';
import { distanceFormulaProfile } from '../templates/distanceMath';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { createDistanceReadingsTemplate } from '../templates/distanceReadings';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import { createBoxCornersVolumeTemplate } from '../templates/boxCornersVolume';
import { createLinearAngleTemplate, linearAngleProfile } from '../templates/linearAngle';
import { createRegularDiameterTemplate, regularDiameterProfile } from '../templates/regularDiameter';
import { createSectionCongruenceTemplate, sectionCongruenceProfile } from '../templates/sectionCongruence';
import { createSectionShapesTemplate, sectionShapesProfile } from '../templates/sectionShapes';
import { createSectionAreaTemplate, sectionAreaProfile } from '../templates/sectionAreas';
import { createSectionIncidenceTemplate, sectionIncidenceProfile } from '../templates/sectionIncidence';
import { createSectionRatiosTemplate, sectionRatiosProfile } from '../templates/sectionRatios';
import { createIncidenceSeparationTemplate, incidenceSeparationProfile } from '../templates/incidenceSeparation';
import { createProjectionDivisionTemplate, projectionDivisionProfile } from '../templates/projectionDivision';
import { createPositionTemplate, positionProfile } from '../templates/positions';
import { createSolidMeasuresTemplate, solidMeasuresProfile } from '../templates/solidMeasures';
import { createSectionAreaRelationsTemplate, sectionAreaRelationsProfile } from '../templates/sectionAreaRelations';
import { createAreaCarrierTemplate, areaCarrierProfile } from '../templates/areaCarrier';
import { renderGeneralDefinitions, generalDefinitionsProfile } from '../templates/generalDefinitions';
import { createSectionParallelogramAreaTemplate, sectionParallelogramAreaProfile } from '../templates/sectionParallelogramArea';
import { createParallelPropertiesTemplate, parallelPropertiesProfile } from '../templates/parallelProperties';
import { renderGeneralSourceCosine } from '../templates/generalSourceMetric';
import { cosineLengthProfile } from '../templates/cosineLength';
import type { SectionPlanRecipe } from './types';
import { selectedSectionPresentation, sectionPolicyForNames } from './renderPolicy';
import { createTeachingTemplate } from './teachingTemplate';
import { sectionProjectionDiagram } from './projectionDiagram';

export function sectionFormulaProfile(
  app: Application,
  consumed: ReadonlyMap<string, ReadonlySet<number>>,
  proof?: ReplayedProof,
  snapshot?: ProofSnapshot,
): number {
  if (app.rule === 'source.admit') return app.outputs.filter((_, at) => consumed.get(app.id)?.has(at)).length;
  const root = proof && proof.applications.find((parent) => parent.id === proof.root.app)?.outputs[proof.root.output];
  const classification = root?.kind === 'section-kind' ? proof : undefined;
  return (
    areaCarrierProfile(app, consumed) ??
    (proof ? sectionSemanticProfile(app, proof) : null) ??
    trapezoidStripProfile(app, consumed) ??
    polygonPartitionProfile(app, consumed) ??
    polygonProjectionProfile(app, consumed) ??
    regularTransversalProfile(app) ??
    perpendicularOffsetLengthProfile(app) ??
    rightTriangleOffsetAltitudeProfile(app) ??
    sectionMetricDirectionProfile(app) ??
    parallelPropertiesProfile(
      app,
      consumed,
      proof && app.premises.map((ref) => proof.applications.find((a) => a.id === ref.app)!.outputs[ref.output]),
    ) ??
    sectionParallelogramAreaProfile(app) ??
    sectionCongruenceProfile(app) ??
    generalDefinitionsProfile(app, consumed) ??
    cosineLengthProfile(app, consumed) ??
    sectionAreaRelationsProfile(app, consumed) ??
    solidMeasuresProfile(app, consumed) ??
    incidenceSeparationProfile(app, consumed) ??
    projectionDivisionProfile(app, consumed) ??
    positionProfile(app, consumed) ??
    sectionIncidenceProfile(app, consumed) ??
    sectionRatiosProfile(app, consumed, snapshot, proof) ??
    sectionShapesProfile(app, consumed, classification) ??
    sectionAreaProfile(app, consumed) ??
    linearAngleProfile(app, consumed) ??
    regularHexagonProfile(app, consumed) ??
    parallelogramTraceProfile(app) ??
    regularDiameterProfile(app) ??
    distanceFormulaProfile(app, consumed)
  );
}
const SECTION_RULE_TEMPLATE_FACTORIES = [
  createTrapezoidStripTemplate,
  createPolygonPartitionTemplate,
  createPolygonProjectionTemplate,
  createRegularTransversalTemplate,
  createPerpendicularOffsetLengthTemplate,
  createRightTriangleOffsetAltitudeTemplate,
  createSectionMetricDirectionTemplate,
  createParallelPropertiesTemplate,
  createSectionParallelogramAreaTemplate,
  createSectionCongruenceTemplate,
  renderGeneralDefinitions,
  renderGeneralSourceCosine,
  createAreaCarrierTemplate,
  createSectionAreaRelationsTemplate,
  createSolidMeasuresTemplate,
  createIncidenceSeparationTemplate,
  createProjectionDivisionTemplate,
  createPositionTemplate,
  createSectionIncidenceTemplate,
  createSectionRatiosTemplate,
  createSectionShapesTemplate,
  createSectionAreaTemplate,
  createLinearAngleTemplate,
  createRegularDiameterTemplate,
  createRegularHexagonTemplate,
  createParallelogramTraceTemplate,
  createElementaryMetricTemplate,
  createRegularExtensionTemplate,
  createAngleProjectionTemplate,
  createAngleMetricTemplate,
  createDistanceReadingsTemplate,
  createDivisionPairTemplate,
  createBoxCornersVolumeTemplate,
];

/** Pure registered per-application fragments; whole-proof teaching contractions stay with their callers. */
export function createSectionRuleFragment(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  options: { readonly linearScale?: true } = {},
): AngleFragmentRenderer {
  const math = createMathTemplate(snapshot, proof);
  // Native clause readback requires the squared law, even when the ordinary length explanation admits a shorter linear transfer.
  const fragments = SECTION_RULE_TEMPLATE_FACTORIES.map((factory) =>
    factory === createSectionRatiosTemplate
      ? createSectionRatiosTemplate(snapshot, proof, math, options.linearScale ? {} : { squaredScale: true })
      : factory(snapshot, proof, math),
  );
  const semantic = createSectionSemanticTemplate(snapshot, proof, math);
  return (app, context) => {
    if (app.rule === 'parallel.on-line') {
      const fragment = semantic(app, context);
      if (fragment) return fragment;
    }
    for (const render of fragments) {
      const fragment = render(app, context);
      if (fragment) return fragment;
    }
    return math.renderApplication(app, context);
  };
}

export function createSectionMathTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  fixedNames: Readonly<Record<string, string>> = {},
): BlockTemplate {
  const presentation = selectedSectionPresentation(snapshot, proof, fixedNames).presentation();
  const teaching = presentation.kind === 'semantic' ? presentation.model : undefined;
  const compact = teaching && createTeachingTemplate(snapshot, proof, teaching);
  const ordinary = !teaching || (presentation.kind === 'semantic' && !!presentation.phases);
  const math = createMathTemplate(snapshot, proof);
  const consumed = consumedSlots(proof);
  const extensions: readonly AngleFragmentRenderer[] = [
    ...(ordinary ? [createSectionSemanticTemplate(snapshot, proof, math)] : []),
    ...SECTION_RULE_TEMPLATE_FACTORIES.map((factory) => factory(snapshot, proof, math)),
  ];
  return (block, naming) => {
    if (
      compact &&
      teaching!.stages.some(
        (stage) =>
          stage.applications.length === block.applications.length && block.applications.every((app) => stage.applications.includes(app.id)),
      )
    )
      return compact(block, naming);
    const used = new Set<string>(),
      lines: string[] = [],
      notes: string[] = [],
      fragments: AngleMathFragment[] = [];
    const semanticNotes = ordinary ? sectionSemanticBlockNotes(block.applications) : [];
    let title = '';
    for (const app of block.applications) {
      const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
      const context = { block, naming: applicationNaming, title, onUse: (point: string) => used.add(point) };
      let fragment: AngleMathFragment | null = null;
      for (const render of extensions) {
        fragment = render(app, context);
        if (fragment) break;
      }
      fragment ??= math.renderApplication(app, context);
      if (!fragment) throw new Error(`Section presentation has no mathematical fragment for ${app.rule}`);
      // Sources are literal checked data, not a new theorem fragment or a metric oracle.
      if (app.rule === 'source.admit') {
        const names = createMathNames(applicationNaming, context.onUse);
        const sourceLines: string[] = [],
          sourceSegments: LineRef[] = [],
          sourcePlanes: string[] = [];
        for (const [at, claim] of app.outputs.entries()) {
          if (!consumed.get(app.id)?.has(at)) continue;
          switch (claim.kind) {
            case 'length-sq':
              sourceLines.push(`${names.line(claim.segment)}=${rootValue(claim.value).tex}`);
              sourceSegments.push(claim.segment);
              break;
            case 'angle': {
              const target = claim.target;
              if (target.kind !== 'rays') throw Error('Section source angle requires named rays');
              const cosine =
                claim.value.cosSign === 0 ? '0' : `${claim.value.cosSign < 0 ? '-' : ''}${rootValue(claim.value.cosSquared).tex}`;
              sourceLines.push(`\\cos\\angle ${[target.first, target.at, target.second].map(names.tex).join('')}=${cosine}`);
              sourceSegments.push([target.at, target.first], [target.at, target.second]);
              break;
            }
            case 'division':
              sourceLines.push(
                `\\dfrac{\\overline{${names.line([claim.a, claim.point])}}}{\\overline{${names.line([claim.a, claim.b])}}}=${radToTex(claim.t)}`,
              );
              sourceSegments.push([claim.a, claim.b]);
              break;
            case 'orthogonal-directions':
              sourceLines.push(`${names.line(claim.first)}\\perp ${names.line(claim.second)}`);
              sourceSegments.push(claim.first, claim.second);
              break;
            case 'on-line':
              sourceLines.push(`${names.tex(claim.point)}\\in ${names.line(claim.line)}`);
              sourceSegments.push(claim.line);
              break;
            case 'in-plane':
              sourceLines.push(`${names.tex(claim.point)}\\in (${names.plane(claim.plane)})`);
              sourcePlanes.push(claim.plane);
              break;
            case 'square':
              sourceLines.push(
                `${claim.cycle.map((p, i) => names.line([p, claim.cycle[(i + 1) % 4]])).join('=')},\\quad ${names.line([claim.cycle[0], claim.cycle[1]])}\\perp ${names.line([claim.cycle[1], claim.cycle[2]])}`,
              );
              for (let i = 0; i < 4; i++) sourceSegments.push([claim.cycle[i], claim.cycle[(i + 1) % 4]]);
              break;
            default:
              throw new Error(`Section source presentation has no literal form for ${claim.kind}`);
          }
        }
        fragment = {
          ...fragment,
          lines: [...fragment.lines, ...sourceLines],
          notes: fragment.notes.length || !sourceLines.length ? fragment.notes : [tr('Указанные свойства заданы условием.')],
          segments: [...fragment.segments, ...sourceSegments],
          planes: [...fragment.planes, ...sourcePlanes],
          uses: [...fragment.uses, ...names.uses()],
        };
      }
      title = fragment.title || title;
      lines.push(...fragment.lines);
      if (!semanticNotes.some((override) => override.rules.has(app.rule))) notes.push(...fragment.notes);
      fragments.push(fragment);
      fragment.uses.forEach((point) => used.add(point));
    }
    notes.push(...semanticNotes.map((override) => tr(override.note)));
    const names = createMathNames(naming, (point) => used.add(point));
    if (!teaching) {
      const midline = block.applications.find(sectionIsMidline);
      const feet = block.applications.flatMap((app) => (app.binding.kind === 'projection.foot-plane' ? [app.binding] : []));
      const relations = block.applications.filter(
        (app) => app.binding.kind === 'section.scale-compose' || app.binding.kind === 'section.division-scale',
      );
      const members = block.applications.flatMap((app) => (app.binding.kind === 'section.parallel-membership' ? [app.binding.point] : []));
      const parallelograms = block.applications.flatMap((app) => (app.binding.kind === 'section.parallelogram' ? [app.binding.cycle] : []));
      const directions = block.applications.flatMap((app) => (app.binding.kind === 'section.direction-transfer' ? [app.binding.line] : []));
      const introduced = block.applications.flatMap((app) => app.introduces);
      const trace = block.applications.find(
        (app) =>
          app.binding.kind === 'section.parallelogram-trace-direction' || app.binding.kind === 'section.parallelogram-trace-division',
      );
      const transversal = block.applications.find(
        (app) => app.binding.kind === 'regular.transversal-direction' || app.binding.kind === 'regular.transversal-division',
      );
      if (introduced.length && block.applications.some((app) => app.rule === 'construction.line-intersection'))
        title = tr('Точка пересечения: {{0}}', [introduced.map(names.plain).join(', ')]);
      else if (trace?.binding.kind === 'section.parallelogram-trace-direction')
        title = `${tr('Направление секущей на грани')}: ${trace.binding.cycle.map(names.plain).join('')}`;
      else if (trace?.binding.kind === 'section.parallelogram-trace-division')
        title = `${tr('Доля точки пересечения на грани')}: ${names.plain(trace.binding.point)}`;
      else if (transversal?.binding.kind === 'regular.transversal-division')
        title = `${tr('Направленные отношения')}: ${names.plain(transversal.binding.point)}`;
      else if (midline?.binding.kind === 'section.thales-converse')
        title = `${tr('Средняя линия треугольника')}: ${names.plainLine(...midline.binding.second)}`;
      else if (feet.length)
        title = tr('Ортогональные проекции {{0}}', [[...new Set(feet.map((foot) => names.plain(foot.point)))].join(', ')]);
      else if (parallelograms.length)
        title = `${tr('Признак параллелограмма')}: ${parallelograms.map((cycle) => cycle.map(names.plain).join('')).join(', ')}`;
      else if (members.length) title = `${tr('Принадлежность плоскости')}: ${[...new Set(members)].map(names.plain).join(', ')}`;
      else if (relations.length) {
        const last = relations.at(-1)!.binding;
        const edge: LineRef | null =
          last.kind === 'section.scale-compose'
            ? last.first
            : last.kind === 'section.division-scale'
              ? [last.division.a, last.division.point]
              : null;
        if (edge) title = `${tr('Направленные отношения')}: ${names.plainLine(...edge)}`;
      } else if (directions.length)
        title = `${tr('Принадлежность плоскости')}: ${directions.map((line) => names.plainLine(...line)).join(', ')}`;
    }
    if (title === tr('Теорема Пифагора')) {
      const measured = block.applications
        .filter((app) => app.rule === 'metric.pythagoras')
        .flatMap((app) => app.outputs.flatMap((claim) => (claim.kind === 'length-sq' ? [names.plainLine(...claim.segment)] : [])));
      if (measured.length) title += `: ${[...new Set(measured)].join(', ')}`;
    }
    const segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    for (const fragment of fragments) {
      fragment.segments.forEach((line) => segments.set(stableKey(canonicalLine(line)), line));
      fragment.planes.forEach((plane) => planes.add(plane));
    }
    const cues: Cue[] = [];
    const projectionDiagram = sectionProjectionDiagram(block.applications, proof);
    const diagramPoints = projectionDiagram ? new Set([...projectionDiagram.source, ...projectionDiagram.projected]) : null;
    if (projectionDiagram) {
      diagramPoints!.forEach((point) => used.add(point));
      for (const [cycle, color] of [
        [projectionDiagram.source, 'a'],
        [projectionDiagram.projected, 'b'],
      ] as const)
        cues.push({ kind: 'polygon', points: cycle.map((point) => naming.point(point).position), color, filled: true });
    }
    for (const plane of projectionDiagram ? [] : planes) {
      const cue = semanticPlaneCue(snapshot, naming, plane);
      naming.planeRef(plane).refs.forEach((point) => used.add(point));
      cues.push(cue);
    }
    for (const line of projectionDiagram ? [] : segments.values()) {
      const a = naming.point(line[0]),
        b = naming.point(line[1]);
      used.add(a.id);
      used.add(b.id);
      if (!vEq(a.position, b.position))
        cues.push({ kind: 'segment', from: a.position, to: b.position, label: names.plainLine(...line), color: 'a' });
    }
    for (const fragment of fragments)
      for (const ray of fragment.angles ?? []) {
        const key = factKey({ kind: 'angle', target: { kind: 'rays', ...ray }, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
        if (
          !proof.applications.some((app) =>
            app.outputs.some(
              (claim) => claim.kind === 'angle' && factKey({ ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } }) === key,
            ),
          )
        )
          continue;
        const vertex = naming.point(ray.at).position,
          toward1 = naming.point(ray.first).position,
          toward2 = naming.point(ray.second).position;
        // Opposite rays (the angle at the midpoint of a segment) bound no angle to draw.
        if (vIsZero(vCross(vSub(toward1, vertex), vSub(toward2, vertex)))) continue;
        [ray.at, ray.first, ray.second].forEach((point) => used.add(point));
        cues.push({
          kind: 'angle',
          at: vertex,
          toward1,
          toward2,
          label: `∠${names.plain(ray.first)}${names.plain(ray.at)}${names.plain(ray.second)}`,
          color: 'aux',
        });
      }
    const boundaries = new Map<string, readonly string[]>();
    for (const app of block.applications)
      for (const claim of app.outputs) {
        if (claim.kind === 'section-boundary' || claim.kind === 'section-area-sq' || claim.kind === 'section-kind')
          boundaries.set(factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }), claim.cycle);
      }
    for (const cycle of projectionDiagram ? [] : boundaries.values()) {
      cycle.forEach((point) => used.add(point));
      cues.push({ kind: 'polygon', points: cycle.map((point) => naming.point(point).position), color: 'a', filled: true });
    }
    for (const point of used) {
      if (diagramPoints && !diagramPoints.has(point)) continue;
      const value = naming.point(point);
      cues.push({ kind: 'point', at: value.position, label: displayName(value.name), color: 'aux' });
    }
    const focused = regularityWitnesses(block.applications, proof);
    const drawing = focused
      ? witnessCues(
          snapshot,
          {
            ...naming,
            point(id) {
              used.add(id);
              return naming.point(id);
            },
          },
          focused,
        )
      : cues;
    // Two applications of one block may state the same formula: it is printed once.
    const printed = [...new Set(lines)];
    const physicalRows = printed.reduce((sum, line) => sum + (line.match(/\\\\/g)?.length ?? 0) + 1, 0);
    if (physicalRows > 9) throw new Error('Section mathematical block exceeds nine physical rows');
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: printed,
      note: [...new Set(notes)].join(' ') || tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.'),
      cues: drawing,
      uses: [...used],
    };
  };
}

export interface SectionRendering<P extends SectionExplanationProfile | undefined = undefined> {
  readonly solution: Solution;
  readonly plan: P extends typeof NATIVE_SECTION_RULE_PROFILE ? NativeSectionRulePlan : RenderPlan;
  readonly rendered: RenderedProof;
  readonly gaps: readonly string[];
  readonly derivation: P extends undefined ? PresentationRecord : PresentationObservation;
}

/** Unscaled semantic output. No views, public question decoration or production activation here. */
export function renderSectionSolution<P extends SectionExplanationProfile | undefined = undefined>(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan | NativeSectionRulePlan,
  fixedNames: Readonly<Record<string, string>> = {},
  explanationProfile?: P,
  meter?: NativeSectionPublicationMeter,
  sourceContext?: NativeSectionRuleSourceContext,
): SectionRendering<P> {
  sectionRenderRoot(proof, recipe);
  if (explanationProfile !== undefined && !isSectionExplanationProfile(explanationProfile))
    throw Error('Unknown section explanation profile');
  const structural = isSectionExplanationProfile(explanationProfile);
  let plan: RenderPlan | NativeSectionRulePlan;
  let complete: RenderedProof;
  if (structural) {
    const active = renderNativeSectionRules(
      snapshot,
      proof,
      createSectionRuleFragment(snapshot, proof),
      fixedNames,
      meter,
      [],
      sourceContext,
    );
    plan = active.plan;
    complete = active.rendered;
  } else {
    if (suppliedPlan && 'kind' in suppliedPlan && suppliedPlan.kind === 'native-section-rule-plan')
      throw Error('A native rule display plan cannot be used as an ordinary application plan');
    plan =
      (suppliedPlan as RenderPlan | undefined) ??
      buildRenderPlan(snapshot, proof, rules, { policy: sectionPolicyForNames(policy, fixedNames) });
    const semantic = renderSemanticProof(snapshot, proof, plan, createSectionMathTemplate(snapshot, proof, fixedNames), fixedNames);
    plan = semantic.plan;
    complete = semantic.rendered;
  }
  const rendered = complete;
  return sectionRenderingFromProof(snapshot, proof, recipe, plan, rendered) as SectionRendering<P>;
}
