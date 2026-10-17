/** Section assembly preserves every checked fragment and its ordered naming accesses. */
import { tr } from '../../i18n/messages';
import { displayName, radToTex, rootValue } from '../../math/format';
import { RAD_ZERO } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import { buildRenderPlan, renderProof } from '../claim/render';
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
import { createSectionShapesTemplate, sectionShapesProfile } from '../templates/sectionShapes';
import { createSectionAreaTemplate, sectionAreaProfile } from '../templates/sectionAreas';
import { createSectionIncidenceTemplate, sectionIncidenceProfile } from '../templates/sectionIncidence';
import { createSectionRatiosTemplate, sectionRatiosProfile } from '../templates/sectionRatios';
import { createIncidenceSeparationTemplate, incidenceSeparationProfile } from '../templates/incidenceSeparation';
import { createProjectionDivisionTemplate, projectionDivisionProfile } from '../templates/projectionDivision';
import { createPositionTemplate, positionProfile } from '../templates/positions';
import { createSolidMeasuresTemplate, solidMeasuresProfile } from '../templates/solidMeasures';
import { createSectionAreaRelationsTemplate, sectionAreaRelationsProfile } from '../templates/sectionAreaRelations';
import type { SectionPlanRecipe } from './types';
import { sectionTeachingModel } from './teachingModel';
import { createTeachingTemplate } from './teachingTemplate';

export function sectionFormulaProfile(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>): number {
  if (app.rule === 'source.admit') return app.outputs.filter((_, at) => consumed.get(app.id)?.has(at)).length;
  return (
    sectionAreaRelationsProfile(app, consumed) ??
    solidMeasuresProfile(app, consumed) ??
    incidenceSeparationProfile(app, consumed) ??
    projectionDivisionProfile(app, consumed) ??
    positionProfile(app, consumed) ??
    sectionIncidenceProfile(app, consumed) ??
    sectionRatiosProfile(app, consumed) ??
    sectionShapesProfile(app, consumed) ??
    sectionAreaProfile(app, consumed) ??
    linearAngleProfile(app, consumed) ??
    regularDiameterProfile(app) ??
    distanceFormulaProfile(app, consumed)
  );
}
export function createSectionMathTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const teaching = sectionTeachingModel(snapshot, proof);
  const compact = teaching && createTeachingTemplate(snapshot, proof, teaching);
  const math = createMathTemplate(snapshot, proof);
  const consumed = consumedSlots(proof);
  const factories = [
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
    createElementaryMetricTemplate,
    createRegularExtensionTemplate,
    createAngleProjectionTemplate,
    createAngleMetricTemplate,
    createDistanceReadingsTemplate,
    createDivisionPairTemplate,
    createBoxCornersVolumeTemplate,
  ];
  const extensions: readonly AngleFragmentRenderer[] = factories.map((factory) => factory(snapshot, proof, math));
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
            case 'division':
              sourceLines.push(
                `\\dfrac{\\overline{${names.line([claim.a, claim.point])}}}{\\overline{${names.line([claim.a, claim.b])}}}=${radToTex(claim.t)}`,
              );
              sourceSegments.push([claim.a, claim.b]);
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
              sourceLines.push(`${claim.cycle.map(names.tex).join('')}\\text{ — ${tr('квадрат')}}`);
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
      notes.push(...fragment.notes);
      fragments.push(fragment);
      fragment.uses.forEach((point) => used.add(point));
    }
    const names = createMathNames(naming, (point) => used.add(point));
    const segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    for (const fragment of fragments) {
      fragment.segments.forEach((line) => segments.set(stableKey(canonicalLine(line)), line));
      fragment.planes.forEach((plane) => planes.add(plane));
    }
    const cues: Cue[] = [];
    for (const plane of planes) {
      const cue = semanticPlaneCue(snapshot, naming, plane);
      naming.planeRef(plane).refs.forEach((point) => used.add(point));
      cues.push(cue);
    }
    for (const line of segments.values()) {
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
        [ray.at, ray.first, ray.second].forEach((point) => used.add(point));
        cues.push({
          kind: 'angle',
          at: naming.point(ray.at).position,
          toward1: naming.point(ray.first).position,
          toward2: naming.point(ray.second).position,
          label: `∠${names.plain(ray.first)}${names.plain(ray.at)}${names.plain(ray.second)}`,
          color: 'aux',
        });
      }
    const boundaries = new Map<string, readonly string[]>();
    for (const app of block.applications)
      for (const claim of app.outputs) {
        if (claim.kind === 'section-boundary' || claim.kind === 'section-area-sq')
          boundaries.set(factKey({ kind: 'section-boundary', plane: claim.plane, cycle: claim.cycle }), claim.cycle);
      }
    for (const cycle of boundaries.values()) {
      cycle.forEach((point) => used.add(point));
      cues.push({ kind: 'polygon', points: cycle.map((point) => naming.point(point).position), color: 'a', filled: true });
    }
    for (const point of used) {
      const value = naming.point(point);
      cues.push({ kind: 'point', at: value.position, label: displayName(value.name), color: 'aux' });
    }
    const physicalRows = lines.reduce((sum, line) => sum + (line.match(/\\\\/g)?.length ?? 0) + 1, 0);
    if (physicalRows > 9) throw new Error('Section mathematical block exceeds nine physical rows');
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines,
      note: [...new Set(notes)].join(' ') || tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.'),
      cues,
      uses: [...used],
    };
  };
}

/** Unscaled semantic output. No views, public question decoration or production activation here. */
export function renderSectionSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  recipe: Pick<SectionPlanRecipe, 'question' | 'cycle'>,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (
    recipe.question.kind !== 'section' ||
    root?.kind !== 'section-area-sq' ||
    root.plane !== recipe.question.plane ||
    factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }) !==
      factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle })
  )
    throw new Error('Section template root does not match its requested plane and cycle');
  const plan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const rendered = renderProof(snapshot, proof, plan, createSectionMathTemplate(snapshot, proof));
  const solution: Solution = {
    method: proof.context.method,
    question: tr('Площадь сечения'),
    steps: [...rendered.steps],
    answerTex: `S = ${rootValue(root.value).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
