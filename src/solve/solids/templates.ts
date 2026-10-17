/** Whole-solid presentation composes existing checked fragments, without another math switch. */
import { tr } from '../../i18n/messages';
import { displayName, rootSumValue, rootValue } from '../../math/format';
import { vEq } from '../../math/vec3';
import { RAD_ZERO } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Cue, Solution } from '../types';
import { consumedSlots, createMathNames, createMathTemplate } from '../templates/math';
import { createSectionShapesTemplate } from '../templates/sectionShapes';
import { createSectionAreaTemplate } from '../templates/sectionAreas';
import { createSectionIncidenceTemplate } from '../templates/sectionIncidence';
import { createSolidTemplate } from '../templates/solids';
import { createSolidMeasuresTemplate } from '../templates/solidMeasures';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { createDistanceReadingsTemplate } from '../templates/distanceReadings';
import { createNativeSolidPropertiesTemplate } from '../templates/nativeSolidProperties';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import type { AngleMathFragment } from '../templates/angleTypes';
import { HEXAGON_RADIUS_NOTE, solidCentreUsesPrintedMidpoint, solidHexagonRadiusPairs } from './renderPolicy';
import type { SolidQuestion } from './types';

export function createSolidMathTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const math = createMathTemplate(snapshot, proof),
    consumed = consumedSlots(proof),
    extensions = [
      createSectionIncidenceTemplate,
      createSectionShapesTemplate,
      createSectionAreaTemplate,
      createSolidTemplate,
      createSolidMeasuresTemplate,
      createNativeSolidPropertiesTemplate,
      createElementaryMetricTemplate,
      createRegularExtensionTemplate,
      createAngleMetricTemplate,
      createAngleProjectionTemplate,
      createDistanceReadingsTemplate,
      createDivisionPairTemplate,
    ].map((factory) => factory(snapshot, proof, math));
  return (block, naming) => {
    const used = new Set<string>(),
      fragments: AngleMathFragment[] = [],
      lines: string[] = [],
      notes: string[] = [];
    const pairs = solidHexagonRadiusPairs(block.applications, proof);
    let sourceReason = false;
    let title = '';
    for (const app of block.applications) {
      const local = block.grouped ? naming.forApplication(app.id) : naming,
        context = { block, naming: local, title: app.rule.startsWith('solid.') ? undefined : title, onUse: (id: string) => used.add(id) };
      let fragment: AngleMathFragment | null = null;
      for (const extension of extensions) {
        fragment = extension(app, context);
        if (fragment) break;
      }
      fragment ??= math.renderApplication(app, context);
      if (!fragment) throw Error(`Missing solid mathematical fragment: ${app.rule}`);
      if (solidCentreUsesPrintedMidpoint(app, block.applications, proof)) fragment = { ...fragment, lines: [] };
      const pair = pairs.find((pair) => pair.includes(app));
      if (pair) {
        if (pair[0] === app) fragment = { ...fragment, lines: [], notes: [] };
        else {
          const names = createMathNames(local, context.onUse),
            bindings = pair.map((member) => member.binding),
            side = math.premises(app).find((claim) => claim.kind === 'length-sq');
          if (bindings[0].kind !== 'regular.radius' || bindings[1].kind !== 'regular.radius' || !side)
            throw Error('Missing paired radius evidence');
          fragment = {
            ...fragment,
            lines: [
              `${names.line([bindings[0].centre, bindings[0].vertex])}=${names.line([bindings[1].centre, bindings[1].vertex])}=${names.line(side.segment)}=${rootValue(side.value).tex}`,
            ],
            notes: [tr(HEXAGON_RADIUS_NOTE)],
            uses: [...fragment.uses, ...names.uses()],
          };
        }
      }
      if (app.rule === 'source.admit') {
        const names = createMathNames(local, context.onUse),
          sourceLines: string[] = [],
          segments: LineRef[] = [],
          sourcePlanes: string[] = [];
        for (const [at, claim] of app.outputs.entries())
          if (consumed.get(app.id)?.has(at)) {
            // Native base incidences are named by the base and height fragments. Keep their
            // ordered visits and plane cues without repeating one row per base vertex.
            if (claim.kind === 'in-plane') {
              names.plain(claim.point);
              names.plane(claim.plane);
              sourcePlanes.push(claim.plane);
              continue;
            }
            if (claim.kind === 'square') {
              sourceLines.push(`${claim.cycle.map(names.tex).join('')}\\text{ — ${tr('квадрат')}}`);
              claim.cycle.forEach((p, at) => segments.push([p, claim.cycle[(at + 1) % 4]]));
              continue;
            }
            if (claim.kind !== 'length-sq') throw Error(`Unsupported solid source literal: ${claim.kind}`);
            sourceLines.push(`${names.line(claim.segment)}=${rootValue(claim.value).tex}`);
            segments.push(claim.segment);
          }
        fragment = {
          ...fragment,
          lines: [...fragment.lines, ...sourceLines],
          notes: sourceLines.length && !sourceReason ? [...fragment.notes, tr('Указанные свойства заданы условием.')] : fragment.notes,
          segments: [...fragment.segments, ...segments],
          planes: [...fragment.planes, ...sourcePlanes],
          uses: [...fragment.uses, ...names.uses()],
        };
      }
      if (app.rule === 'source.admit' && fragment.lines.length) sourceReason = true;
      title = fragment.title || title;
      lines.push(...fragment.lines);
      notes.push(...fragment.notes);
      fragments.push(fragment);
      fragment.uses.forEach((id) => used.add(id));
    }
    const cues: Cue[] = [],
      segments = new Map<string, LineRef>(),
      planes = new Set<string>(),
      names = createMathNames(naming, (id) => used.add(id));
    for (const fragment of fragments) {
      fragment.segments.forEach((line) => segments.set(stableKey(canonicalLine(line)), line));
      fragment.planes.forEach((plane) => planes.add(plane));
    }
    for (const plane of planes) {
      cues.push(semanticPlaneCue(snapshot, naming, plane));
      naming.planeRef(plane).refs.forEach((id) => used.add(id));
    }
    for (const line of segments.values()) {
      const a = naming.point(line[0]),
        b = naming.point(line[1]);
      used.add(a.id);
      used.add(b.id);
      if (!vEq(a.position, b.position))
        cues.push({ kind: 'segment', from: a.position, to: b.position, label: names.plainLine(...line), color: 'a' });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const rays = new Set<string>();
    for (const fragment of fragments)
      for (const ray of fragment.angles ?? []) {
        const key = stableKey(ray);
        if (rays.has(key)) continue;
        rays.add(key);
        cues.push({
          kind: 'angle',
          at: naming.point(ray.at).position,
          toward1: naming.point(ray.first).position,
          toward2: naming.point(ray.second).position,
          label: `∠${names.plain(ray.first)}${names.plain(ray.at)}${names.plain(ray.second)}`,
          color: 'aux',
        });
      }
    if (lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0) > 9) throw Error('Solid block exceeds nine physical rows');
    return { title: title || tr('Свойства заданной фигуры'), lines, note: [...new Set(notes)].join(' '), cues, uses: [...used] };
  };
}
/** The future public seam applies scale and views exactly once. */
export function renderSolidSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: SolidQuestion,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (
    question.target !== 'figure' ||
    (question.kind === 'solid-volume'
      ? root?.kind !== 'solid-volume-sq' ||
        factKey({ ...root, value: RAD_ZERO }) !== factKey({ kind: 'solid-volume-sq', vertices: question.vertices, value: RAD_ZERO })
      : root?.kind !== 'solid-surface-area' ||
        factKey({ ...root, terms: [] }) !== factKey({ kind: 'solid-surface-area', vertices: question.vertices, terms: [] }))
  )
    throw Error('Solid template root does not match its whole-solid request');
  if (root?.kind !== 'solid-volume-sq' && root?.kind !== 'solid-surface-area') throw Error('Missing whole-solid measure root');
  const plan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy }),
    rendered = renderProof(snapshot, proof, plan, createSolidMathTemplate(snapshot, proof));
  const solution: Solution = {
    method: proof.context.method,
    question: question.kind === 'solid-volume' ? tr('Объём') : tr('Площадь поверхности'),
    steps: [...rendered.steps],
    answerTex: root.kind === 'solid-volume-sq' ? `V = ${rootValue(root.value).tex}` : `S = ${rootSumValue(root.terms).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
