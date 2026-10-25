import { createSectionGeometry } from '../templates/sectionIncidence';
import { renderAffineVolumeStage } from './affineVolumePresentation';
import { renderCongruentTriangleStage } from './congruentTriangleTeaching';
import { renderTraceMeasureStage } from '../traceMeasurementTeaching';
import { renderIntersectionRatioStage } from './intersectionRatioPresentation';
import { renderParallelProjection } from '../templates/parallelProjection';
import { createParallelPropertiesTemplate } from '../templates/parallelProperties';
import { compactResidualMeasureFragment, residualMeasureAssembly } from './residualPresentation';
import { compactCentroidFragment, centroidStages } from './centroidPresentation';
import { renderGeneralDefinitions } from '../templates/generalDefinitions';
import { renderGeneralSourceCosine } from '../templates/generalSourceMetric';
/** Raw measure assembly; all theorem prose and formulas come from shared checked fragments. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, lengthAnswer, rootValue, radToTex } from '../../math/format';
import { RAD_ZERO, radEq } from '../../math/rad';
import { vEq } from '../../math/vec3';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { planeDependencies } from '../claim/planes';
import { semanticPlaneCue } from '../claim/planeCue';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { Application, BlockTemplate, Claim, LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { equalPythagoreanCalculations } from '../angles/renderPolicy';
import { fitsNote, type Cue, type Solution } from '../types';
import { createMathNames, createMathTemplate } from '../templates/math';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { createRegularDiameterTemplate } from '../templates/regularDiameter';
import { createDistanceReadingsTemplate } from '../templates/distanceReadings';
import { createBoxCornersVolumeTemplate } from '../templates/boxCornersVolume';
import type { AngleFragmentRenderer, AngleMathFragment } from '../templates/angleTypes';
import { createSectionRatiosTemplate } from '../templates/sectionRatios';
import { createNativeSolidPropertiesTemplate } from '../templates/nativeSolidProperties';
import { createSectionShapesTemplate } from '../templates/sectionShapes';
import { createSectionIncidenceTemplate } from '../templates/sectionIncidence';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import { createMeasureReadingTemplate } from '../templates/measureReadings';
import { renderFaceCentres } from '../templates/faceCentres';
import { createIncidenceSeparationTemplate } from '../templates/incidenceSeparation';
import { createPositionTemplate } from '../templates/positions';
import { ratioAnswerTex, segmentLengthsTitle } from '../helpers';
import { MEASURE_RENDER_POLICY } from './renderPolicy';
import { equalHexagonAltitudes } from './renderFolds';
import { compactMeasureStage } from './qualityAssemblies';
import { createCompactMeasureStage } from './qualityFragments';
import { createEqualIsoscelesCalculation, equalIsoscelesCalculations, equalIsoscelesProfile } from '../templates/equalIsosceles';
import type { MeasureQuestion } from './types';

/** A perpendicular to a plane whose note is the shared standard reason, which several such steps state once. */
function isStandardDirection(app: Application, notes: readonly string[], naming: Parameters<typeof createMathNames>[0]): boolean {
  if (app.binding.kind !== 'perpendicular.plane-direction' || notes.length !== 1) return false;
  const names = createMathNames(naming);
  return (
    notes[0] ===
    tr('{{0}} ⟂ {{1}}: перпендикуляр к плоскости перпендикулярен её прямым.', [
      names.plainLine(...app.binding.normal),
      names.plainLine(...app.binding.line),
    ])
  );
}

function createMeasureTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const math = createMathTemplate(snapshot, proof);
  const extensions: readonly AngleFragmentRenderer[] = [
    renderParallelProjection(snapshot, proof, math),
    renderGeneralDefinitions(snapshot, proof, math),
    renderGeneralSourceCosine(snapshot, proof, math),
    createParallelPropertiesTemplate(snapshot, proof, math),
    createRegularExtensionTemplate(snapshot, proof, math),
    createElementaryMetricTemplate(snapshot, proof, math),
    createAngleMetricTemplate(snapshot, proof, math),
    createAngleProjectionTemplate(snapshot, proof, math),
    createRegularDiameterTemplate(snapshot, proof, math),
    createDistanceReadingsTemplate(snapshot, proof, math),
    createBoxCornersVolumeTemplate(snapshot, proof, math),
    createSectionRatiosTemplate(snapshot, proof, math),
    createNativeSolidPropertiesTemplate(snapshot, proof, math),
    createSectionShapesTemplate(snapshot, proof, math),
    createSectionIncidenceTemplate(snapshot, proof, math),
    createDivisionPairTemplate(snapshot, proof, math),
    createMeasureReadingTemplate(snapshot, proof, math),
    renderFaceCentres(snapshot, proof, math),
    createIncidenceSeparationTemplate(snapshot, proof, math),
    createPositionTemplate(snapshot, proof, math),
  ];
  const rayClaims = proof.applications
    .flatMap((app) => app.outputs)
    .filter((claim): claim is Extract<Claim, { kind: 'angle' }> => claim.kind === 'angle' && claim.target.kind === 'rays');
  return (block, naming) => {
    if (
      block.applications.every((a) => a.rule === 'source.admit') &&
      block.applications.some((a) => a.outputs.some((c) => c.kind === 'division')) &&
      proof.applications.find((a) => a.id === proof.root.app)?.rule === 'measure.trace-meeting'
    ) {
      if (block.grouped) for (const app of block.applications) naming.forApplication(app.id);
      const g = createSectionGeometry({ block, naming });
      block.applications.flatMap((a) => a.outputs).forEach(g.claim);
      g.notes.push(tr('Доли точек на указанных отрезках заданы их построениями.'));
      const fragment = g.finish(tr('Заданные доли'));
      const cues: Cue[] = fragment.segments.map((segment) => ({
        kind: 'segment',
        from: naming.point(segment[0]).position,
        to: naming.point(segment[1]).position,
        label: segment.map((id) => displayName(naming.point(id).name)).join(''),
        color: 'a',
      }));
      return { title: fragment.title, lines: fragment.lines, note: fragment.notes.join(' '), cues, uses: fragment.uses };
    }
    const projection =
      renderAffineVolumeStage(proof, block, { block, naming }, math) ??
      renderCongruentTriangleStage(snapshot, proof, block, { block, naming }) ??
      renderTraceMeasureStage(snapshot, proof, { block, naming }) ??
      renderIntersectionRatioStage(proof, block, { block, naming });
    if (projection) {
      const cues: Cue[] = projection.planes.map((plane) => semanticPlaneCue(snapshot, naming, plane));
      for (const segment of projection.segments)
        cues.push({
          kind: 'segment',
          from: naming.point(segment[0]).position,
          to: naming.point(segment[1]).position,
          label: segment.map((id) => displayName(naming.point(id).name)).join(''),
          color: 'a',
        });
      for (const id of projection.uses)
        cues.push({ kind: 'point', at: naming.point(id).position, label: displayName(naming.point(id).name), color: 'aux' });
      return { title: projection.title, lines: projection.lines, note: projection.notes.join(' '), cues, uses: projection.uses };
    }
    const compact = createCompactMeasureStage(compactMeasureStage(block.applications, proof), proof);
    const used = new Set<string>(),
      lines: string[] = [],
      notes: string[] = [],
      // Notes that only restate a given share, which the step's formulas show as well.
      givenShares = new Set<string>(),
      segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    let title = '';
    const rays: NonNullable<AngleMathFragment['angles']>[number][] = [];
    type Length = Extract<Claim, { kind: 'length-sq' }>;
    const folds = equalPythagoreanCalculations(block.applications, proof),
      hexagons = equalHexagonAltitudes(block.applications, proof),
      isosceles = (
        residualMeasureAssembly(proof)?.kind === 'tetrahedron-medians' ? [] : equalIsoscelesCalculations(block.applications, proof)
      )
        .filter((group) => (equalIsoscelesProfile(group, proof) ?? 10) <= 9)
        .map((group) => ({ group, collector: createEqualIsoscelesCalculation(snapshot, proof, group) })),
      midpointFacts = new Set(isosceles.flatMap(({ collector }) => collector.midpointFacts)),
      hexagonRows = new Map<readonly Application[], { index: number; rows: string[]; labels: string[]; value: Length['value'] }>(),
      measured: Length[] = [],
      calculations = new Map<readonly Application[], { index: number; noteIndex: number; triangles: string[]; lengths: Length[] }>(),
      directions: { pairs: string[]; at?: number } = { pairs: [] };
    for (const app of block.applications) {
      const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
      const context = { block, naming: applicationNaming, title: title || undefined, onUse: (point: string) => used.add(point) };
      let fragment = null;
      for (const render of extensions) {
        fragment = render(app, context);
        if (fragment) break;
      }
      fragment ??= math.renderApplication(app, context);
      if (!fragment) throw Error(`No measure mathematical fragment for ${app.rule}`);
      // A stated square names its equal sides and the right angle, which later steps rely on.
      const stated =
        app.rule === 'source.admit' && !fragment.lines.length ? app.outputs.find((claim) => claim.kind === 'square') : undefined;
      if (stated?.kind === 'square') {
        const sides = createMathNames(applicationNaming, context.onUse);
        const [a, b, c] = stated.cycle;
        fragment = {
          ...fragment,
          lines: [
            `${stated.cycle.map((p, i) => sides.line([p, stated.cycle[(i + 1) % 4]])).join('=')},\\quad ${sides.line([a, b])}\\perp ${sides.line([b, c])}`,
          ],
          notes: [tr('Дан квадрат {{0}}: его стороны равны, а угол прямой.', [stated.cycle.map(sides.plain).join('')])],
          segments: [...fragment.segments, ...stated.cycle.map((p, i): LineRef => [p, stated.cycle[(i + 1) % 4]])],
          uses: [...fragment.uses, ...sides.uses()],
        };
      }
      fragment = compactResidualMeasureFragment(
        app,
        context,
        compactCentroidFragment(app, context, compact.render(app, context, fragment), proof),
        proof,
      );
      title =
        app.binding.kind === 'measure.ratio-lengths' || app.binding.kind === 'measure.ratio-scale'
          ? tr('Отношение длин')
          : fragment.title || title;
      const fold = folds.find((group) => group.includes(app));
      const hexagon = hexagons.find((group) => group.includes(app));
      const equal = isosceles.find(({ group }) => group.includes(app));
      if (equal) {
        equal.collector.record(app, context, fragment);
      } else if (hexagon && app.binding.kind === 'regular.side-altitude') {
        const names = createMathNames(applicationNaming, (point) => used.add(point)),
          b = app.binding,
          output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq')!,
          label = names.line([b.vertex, b.foot]);
        let collected = hexagonRows.get(hexagon);
        if (!collected) {
          collected = { index: lines.length, rows: [], labels: [], value: output.value };
          hexagonRows.set(hexagon, collected);
          lines.push(...Array.from({ length: hexagon.length + 2 }, () => ''));
          notes.push(
            tr('Каждая короткая диагональ равна двум высотам равностороннего треугольника со стороной основания; её квадрат равен 3a².'),
          );
        }
        collected.rows.push(`${label}^{2}=3${names.line(b.side)}^{2}`);
        collected.labels.push(label);
        title = tr('Короткие диагонали основания');
      } else if (fold && app.binding.kind === 'metric.pythagoras') {
        const names = createMathNames(applicationNaming, (point) => used.add(point)),
          triangle = [app.binding.a, app.binding.at, app.binding.b].map(names.plain).join(''),
          output = app.outputs.find((claim): claim is Length => claim.kind === 'length-sq')!;
        const previous = calculations.get(fold);
        if (previous) {
          previous.triangles.push(triangle);
          previous.lengths.push(output);
        } else {
          lines.push(...fragment.lines.slice(0, -1));
          calculations.set(fold, { index: lines.length, noteIndex: notes.length, triangles: [triangle], lengths: [output] });
          lines.push('');
          notes.push('');
        }
      } else {
        if (!(app.binding.kind === 'construction.midpoint' && app.outputs.some((claim) => midpointFacts.has(factKey(claim)))))
          lines.push(...fragment.lines);
        notes.push(
          ...(app.rule === 'definition.prism'
            ? [tr('В прямой призме перенос совмещает основания; боковые рёбра перпендикулярны основаниям.')]
            : app.binding.kind === 'regular.central-angle'
              ? [tr('Равные центральные углы делят 360° на {{0}} частей; берём угол не более 180°.', [String(app.binding.cycle.length)])]
              : app.rule === 'metric.equal-segment' &&
                  app.premises.some((ref) =>
                    block.applications.some((parent) => parent.id === ref.app && parent.rule === 'metric.congruent-right-triangles'),
                  )
                ? []
                : isStandardDirection(app, fragment.notes, applicationNaming)
                  ? []
                  : fragment.notes),
        );
        if (isStandardDirection(app, fragment.notes, applicationNaming)) {
          // Several perpendiculars to a plane share one stated reason.
          const names = createMathNames(applicationNaming, (point) => used.add(point)),
            b = app.binding as Extract<typeof app.binding, { kind: 'perpendicular.plane-direction' }>;
          directions.pairs.push(`${names.plainLine(...b.normal)} ⟂ ${names.plainLine(...b.line)}`);
          if (directions.at === undefined) {
            directions.at = notes.length;
            notes.push('');
          }
        }
      }
      if (app.rule === 'source.admit' && app.outputs.some((claim) => claim.kind === 'division'))
        for (const note of fragment.notes) givenShares.add(note);
      if (app.binding.kind === 'perpendicular.plane-direction' && !centroidStages(proof)) {
        const names = createMathNames(applicationNaming, (point) => used.add(point)),
          b = app.binding;
        lines.push(
          `${names.line(b.normal)}\\perp (${names.plane(b.plane)}),\\quad ${names.line(b.line)}\\subset (${names.plane(b.plane)})\\Rightarrow ${names.line(b.normal)}\\perp ${names.line(b.line)}`,
        );
      }
      fragment.uses.forEach((point) => used.add(point));
      rays.push(...((fragment as AngleMathFragment).angles ?? []));
      fragment.segments.forEach((segment) => segments.set(stableKey(canonicalLine(segment)), segment));
      fragment.planes.forEach((plane) => planes.add(plane));
      if (app.rule === 'source.admit') {
        for (const metric of math.neededOutputs(app))
          if (metric.kind === 'length-sq') {
            measured.push(metric);
            segments.set(stableKey(canonicalLine(metric.segment)), metric.segment);
          }
      }
    }
    const names = createMathNames(naming, (point) => used.add(point)),
      cues: Cue[] = [];
    if (directions.at !== undefined)
      notes[directions.at] = tr('{{0}}: перпендикуляр к плоскости перпендикулярен её прямым.', [directions.pairs.join(', ')]);
    const compactResult = compact.finish();
    lines.push(...compactResult.lines);
    notes.push(...compactResult.notes);
    title = compactResult.title ?? title;
    for (const { collector } of isosceles) {
      const fragment = collector.finish();
      lines.push(...fragment.lines);
      notes.push(...fragment.notes);
      title = fragment.title;
      fragment.uses.forEach((point) => used.add(point));
    }
    for (const collected of hexagonRows.values()) {
      const rows = [
        ...collected.rows,
        `${collected.labels.map((label) => `${label}^{2}`).join('=')}=${radToTex(collected.value)}`,
        `${collected.labels.join('=')}=${rootValue(collected.value).tex}`,
      ];
      rows.forEach((row, index) => {
        lines[collected.index + index] = row;
      });
    }
    for (const calculation of calculations.values()) {
      lines[calculation.index] =
        `${calculation.lengths.map((claim) => names.line(claim.segment)).join('=')}=${rootValue(calculation.lengths[0].value).tex}`;
      notes[calculation.noteIndex] = tr(
        'В прямоугольных треугольниках {{0}} катеты попарно равны, поэтому по Пифагору гипотенузы равны и вычисление общее.',
        [calculation.triangles.join(', ')],
      );
    }
    if (title === tr('Теорема Пифагора')) {
      const calculated = block.applications
        .filter((app) => app.rule === 'metric.pythagoras')
        .flatMap((app) => math.neededOutputs(app))
        .filter((claim): claim is Length => claim.kind === 'length-sq');
      if (calculated.length) title = segmentLengthsTitle(calculated.map((claim) => names.plainLine(...claim.segment)));
    }
    const givenGroups: Length[][] = [];
    for (const metric of measured) {
      const group = givenGroups.find(([first]) => radEq(first.value, metric.value));
      if (group) group.push(metric);
      else givenGroups.push([metric]);
    }
    lines.unshift(
      ...givenGroups.map((group) => `${group.map((claim) => names.line(claim.segment)).join('=')}=${rootValue(group[0].value).tex}`),
    );
    for (const plane of planes) {
      cues.push(semanticPlaneCue(snapshot, naming, plane));
      planeDependencies(snapshot, plane).forEach((point) => used.add(point));
    }
    for (const segment of segments.values()) {
      const from = naming.point(segment[0]),
        to = naming.point(segment[1]);
      used.add(from.id);
      used.add(to.id);
      if (!vEq(from.position, to.position))
        cues.push({ kind: 'segment', from: from.position, to: to.position, label: names.plainLine(...segment), color: 'a' });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const shown = new Set<string>();
    for (const ray of rays) {
      const key = factKey({ kind: 'angle', target: { kind: 'rays', ...ray }, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
      if (shown.has(key) || !rayClaims.some((claim) => factKey({ ...claim, value: { cosSquared: RAD_ZERO, cosSign: 0 } }) === key))
        continue;
      shown.add(key);
      cues.push({
        kind: 'angle',
        at: naming.point(ray.at).position,
        toward1: naming.point(ray.first).position,
        toward2: naming.point(ray.second).position,
        label: `∠${names.plain(ray.first)}${names.plain(ray.at)}${names.plain(ray.second)}`,
        color: 'aux',
      });
    }
    // A joined note over the budget first drops the given shares that its formulas state anyway.
    let joined = [...new Set(notes)];
    if (!fitsNote(joined.join(' '))) {
      const kept = joined.filter((note) => !givenShares.has(note));
      if (kept.length) joined = kept;
    }
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: [...new Set(lines)],
      note:
        joined.join(' ') ||
        (measured.length
          ? tr('Используем заданные длины.')
          : tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.')),
      cues,
      uses: [...used],
    };
  };
}

/** Production callers apply views and scale exactly once at their existing boundary. */
export function renderMeasureSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: MeasureQuestion,
  suppliedPlan?: RenderPlan,
  fixedNames: Readonly<Record<string, string>> = {},
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  const target =
    question.kind === 'segment-ratio'
      ? { kind: 'length-ratio-sq' as const, numerator: question.numerator, denominator: question.denominator, value: RAD_ZERO }
      : question.kind === 'segment-length'
        ? { kind: 'length-sq' as const, segment: question.segment, value: RAD_ZERO }
        : question.kind === 'triangle-area'
          ? { kind: 'triangle-area-sq' as const, triangle: question.triangle, value: RAD_ZERO }
          : { kind: 'tetra-volume-sq' as const, tetra: question.tetra, value: RAD_ZERO };
  if (
    !root ||
    (root.kind !== 'length-ratio-sq' && root.kind !== 'length-sq' && root.kind !== 'triangle-area-sq' && root.kind !== 'tetra-volume-sq') ||
    factKey({ ...root, value: RAD_ZERO }) !== factKey(target)
  )
    throw Error('Measure template root does not match its semantic question');
  const plan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: MEASURE_RENDER_POLICY });
  const rendered = renderProof(snapshot, proof, plan, createMeasureTemplate(snapshot, proof), fixedNames);
  const points =
      question.kind === 'segment-ratio'
        ? [...question.numerator, ...question.denominator]
        : question.kind === 'segment-length'
          ? question.segment
          : question.kind === 'triangle-area'
            ? question.triangle
            : question.tetra,
    label = points.map((id) => displayName(rendered.names[id])).join(''),
    segmentName = (segment: LineRef) => segment.map((id) => displayName(rendered.names[id])).join(''),
    segmentTex = (segment: LineRef) => segment.map((id) => escapeName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question:
      question.kind === 'segment-ratio'
        ? tr('Отношение длин отрезков {{0}} и {{1}}', [segmentName(question.numerator), segmentName(question.denominator)])
        : question.kind === 'segment-length'
          ? tr('Длина отрезка {{0}}', [label])
          : question.kind === 'triangle-area'
            ? tr('Площадь треугольника {{0}}', [label])
            : tr('Объём тетраэдра {{0}}', [label]),
    steps: [...rendered.steps],
    answerTex:
      question.kind === 'segment-ratio'
        ? ratioAnswerTex(segmentTex(question.numerator), segmentTex(question.denominator), rootValue(root.value))
        : `${question.kind === 'segment-length' ? segmentTex(question.segment) : question.kind === 'triangle-area' ? 'S' : 'V'} = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
