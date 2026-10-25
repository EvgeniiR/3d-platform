import { createFaceCentreTemplate } from '../templates/faceCentreBodies';
import { bipyramidWitnesses, regularSurfaceWitnesses } from '../templates/focusedWitnesses';
import { witnessCues } from '../templates/witnesses';
import { renderGeneralDefinitions } from '../templates/generalDefinitions';
import { renderGeneralSourceCosine } from '../templates/generalSourceMetric';
/** Whole-solid presentation composes checked fragments and bounded native theorem paragraphs. */
import { tr } from '../../i18n/messages';
import { withDistinctTitles, withoutRestatedLines } from '../restatedLines';
import { angleAnswer, displayName, rootSumValue, rootValue } from '../../math/format';
import { vEq } from '../../math/vec3';
import { RAD_ZERO, radFromInt, radMul, radSqrt } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { semanticPlaneCue } from '../claim/planeCue';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Cue, Solution } from '../types';
import { consumedSlots, createMathNames, createMathTemplate, type MathApplicationContext } from '../templates/math';
import { createSectionRatiosTemplate } from '../templates/sectionRatios';
import { createSelectedBodyTemplate } from '../templates/selectedBodies';
import { createSectionMetricDirectionTemplate } from '../templates/sectionMetricDirections';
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
import { createPyramidAltitudeTemplate } from '../templates/pyramidAltitude';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import type { AngleMathFragment } from '../templates/angleTypes';
import { HEXAGON_RADIUS_NOTE, solidCentreUsesPrintedMidpoint, solidHexagonRadiusPairs } from './renderPolicy';
import type { SolidQuestion } from './types';
import { compactNativeFragment, nativeMathPresentation } from './nativePresentation';
import { compactTriangularPyramid, triangularPyramidPresentation } from './triangularPyramidTeaching';
import { segmentLengthsTitle } from '../helpers';

/** Whole-body perpendicular rows keep their elementary wording; only a sub-segment of a normal needs its own row. */
const parallelNormalTemplate: typeof createSectionMetricDirectionTemplate = (snapshot, proof, math) => {
  const render = createSectionMetricDirectionTemplate(snapshot, proof, math);
  return (app, context) => (app.binding.kind === 'perpendicular.parallel-normal' ? render(app, context) : null);
};

export function createSolidMathTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const math = createMathTemplate(snapshot, proof),
    consumed = consumedSlots(proof),
    extensions = [
      renderGeneralDefinitions,
      renderGeneralSourceCosine,
      createSectionIncidenceTemplate,
      createSectionShapesTemplate,
      parallelNormalTemplate,
      createSelectedBodyTemplate,
      createSectionRatiosTemplate,
      createSectionAreaTemplate,
      createFaceCentreTemplate,
      createSolidTemplate,
      createSolidMeasuresTemplate,
      createNativeSolidPropertiesTemplate,
      createElementaryMetricTemplate,
      createRegularExtensionTemplate,
      createAngleMetricTemplate,
      createAngleProjectionTemplate,
      createDistanceReadingsTemplate,
      createDivisionPairTemplate,
      createPyramidAltitudeTemplate,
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
        baseContext: MathApplicationContext = {
          block,
          naming: local,
          title: app.rule.startsWith('solid.') ? undefined : title,
          onUse: (id: string) => used.add(id),
        },
        context: MathApplicationContext = {
          ...baseContext,
          presentation: triangularPyramidPresentation(app, snapshot, proof) ?? nativeMathPresentation(snapshot, proof, app, baseContext),
        };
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
          sourcePlanes: string[] = [],
          sourceAngles: NonNullable<AngleMathFragment['angles']>[number][] = [];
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
              sourceLines.push(
                `${claim.cycle.map((p, i) => names.line([p, claim.cycle[(i + 1) % 4]])).join('=')},\\quad ${names.line([claim.cycle[0], claim.cycle[1]])}\\perp ${names.line([claim.cycle[1], claim.cycle[2]])}`,
              );
              claim.cycle.forEach((p, at) => segments.push([p, claim.cycle[(at + 1) % 4]]));
              continue;
            }
            if (claim.kind === 'orthogonal-directions') {
              sourceLines.push(`${names.line(claim.first)}\\perp ${names.line(claim.second)}`);
              segments.push(claim.first, claim.second);
              continue;
            }
            if (claim.kind === 'angle' && claim.target.kind === 'rays') {
              const target = claim.target,
                magnitude = radSqrt(claim.value.cosSquared);
              if (!magnitude) throw Error('A stated source angle needs an exact cosine');
              const angle = angleAnswer('arccos', radMul(radFromInt(claim.value.cosSign), magnitude));
              if (!angle.exactDegrees) throw Error('A stated source angle needs exact degrees');
              sourceLines.push(`\\angle ${names.tex(target.first)}${names.tex(target.at)}${names.tex(target.second)}=${angle.tex}`);
              segments.push([target.at, target.first], [target.at, target.second]);
              sourceAngles.push(target);
              continue;
            }
            if (claim.kind === 'division') {
              sourceLines.push(
                `${names.line([claim.a, claim.point])}=${rootValue(radMul(claim.t, claim.t)).tex}\\cdot ${names.line([claim.a, claim.b])}`,
              );
              segments.push([claim.a, claim.b]);
              continue;
            }
            if (claim.kind === 'parallelogram-centre') {
              sourceLines.push(
                `${names.tex(claim.point)}=${names.line([claim.cycle[0], claim.cycle[2]])}\\cap ${names.line([claim.cycle[1], claim.cycle[3]])}`,
              );
              segments.push([claim.cycle[0], claim.cycle[2]], [claim.cycle[1], claim.cycle[3]]);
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
          angles: [...(fragment.angles ?? []), ...sourceAngles],
          uses: [...fragment.uses, ...names.uses()],
        };
      }
      fragment = compactNativeFragment(snapshot, proof, app, context, fragment);
      fragment = compactTriangularPyramid(snapshot, proof, app, context, fragment);
      if (app.binding.kind === 'area.base-altitude')
        fragment = { ...fragment, segments: [...fragment.segments, [app.binding.vertex, app.binding.foot]] };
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
    if (!title && block.applications.length && block.applications.every((app) => app.binding.kind === 'metric.equal-segment')) {
      const lengths = block.applications.map((app) => {
        if (app.binding.kind !== 'metric.equal-segment') throw Error('Missing equal-length transfer');
        return names.plainLine(...app.binding.second);
      });
      title = segmentLengthsTitle(lengths);
    }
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
    const focused = bipyramidWitnesses(block.applications) ?? regularSurfaceWitnesses(block.applications, proof);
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
    // Two applications of one block may state the same formula (the midpoint of a diagonal, a height perpendicular to the base): it is printed once.
    const printed = [...new Set(lines)];
    if (printed.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0) > 9)
      throw Error('Solid block exceeds nine physical rows');
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: printed,
      note: [...new Set(notes)].join(' '),
      cues: drawing,
      uses: [...used],
    };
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
    // The printed argument the contract reads is the one published: restated rows are already removed.
    steps: withDistinctTitles(withoutRestatedLines(rendered.steps)),
    answerTex: root.kind === 'solid-volume-sq' ? `V = ${rootValue(root.value).tex}` : `S = ${rootSumValue(root.terms).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
