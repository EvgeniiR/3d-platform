import { renderSemanticProof } from '../claim/semanticPublication';
/** Skew presentation composes checked mathematical fragments for both distance families. */
import { tr } from '../../i18n/messages';
import { footOnPlane, planeFromPoints } from '../../geometry/section';
import { displayName, lengthAnswer, rootValue } from '../../math/format';
import { RAD_ZERO, radEq } from '../../math/rad';
import { vEq, vLenSq, vSub } from '../../math/vec3';
import { canonicalLine, stableKey, factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type {
  Application,
  AngleTarget,
  BlockTemplate,
  LineRef,
  ProofSnapshot,
  RenderPlan,
  ReplayedProof,
  RuleRegistry,
} from '../claim/types';
import type { SkewQuestion } from './types';
import type { Cue, Solution } from '../types';
import { consumedSlots, createMathNames, createMathTemplate } from '../templates/math';
import { givenLengthLines, givenLengths, unstatedLengths } from '../templates/givenLengths';
import { createElementaryMetricTemplate } from '../templates/elementaryMetric';
import { createRegularExtensionTemplate } from '../templates/regularExtension';
import { createEqualIsoscelesCalculation } from '../templates/equalIsosceles';
import { createEqualSideCosineTemplate } from '../templates/equalSideCosine';
import { createAngleMetricTemplate } from '../templates/angleMetric';
import { createAngleProjectionTemplate } from '../templates/angleProjection';
import { createDistanceReadingsTemplate } from '../templates/distanceReadings';
import { createDivisionPairTemplate } from '../templates/divisionPair';
import { createBoxCornersVolumeTemplate } from '../templates/boxCornersVolume';
import type { AngleFragmentRenderer, AngleMathFragment } from '../templates/angleTypes';

import { createSkewDistanceTemplate } from '../templates/skewDistance';
import { createSectionShapesTemplate } from '../templates/sectionShapes';
import { createRightTriangleOffsetAltitudeTemplate } from '../templates/rightTriangleOffsetAltitude';
import { createLinearAngleTemplate } from '../templates/linearAngle';
import { createParallelPropertiesTemplate } from '../templates/parallelProperties';
import { createPointPlaneTemplate } from '../pointPlane/templates';
import { squarePyramidTeaching } from './squarePyramidTeaching';
import { isFaceDiagonalBlock } from './faceDiagonalTeaching';
import { createTetrahedronTeachingTemplate, tetrahedronBlock } from './tetrahedronTeaching';
import { createSectionIncidenceTemplate } from '../templates/sectionIncidence';
import { createSectionRatiosTemplate } from '../templates/sectionRatios';
import { equalPythagoreanCalculations } from '../angles/renderPolicy';
import {
  SKEW_RENDER_POLICY,
  standaloneSkewGivens,
  sharedPythagoreanResult,
  skewIsoscelesCalculations,
  sharedMidpointRow,
} from './renderPolicy';
import { segmentLengthsTitle } from '../helpers';

/** Assembly supplies labels and cues; every theorem sentence and formula comes from its shared owner. */
export function createSkewTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, question: SkewQuestion): BlockTemplate {
  const square = squarePyramidTeaching(proof);
  const pointPlane = square && createPointPlaneTemplate(snapshot, square.pointPlaneProof, square.goal, '');
  const math = createMathTemplate(snapshot, proof);
  const extensions: readonly AngleFragmentRenderer[] = [
    createSectionIncidenceTemplate(snapshot, proof, math),
    createSectionRatiosTemplate(snapshot, proof, math),
    createParallelPropertiesTemplate(snapshot, proof, math),
    createEqualSideCosineTemplate(snapshot, proof),
    createSkewDistanceTemplate(snapshot, proof, math),
    createSectionShapesTemplate(snapshot, proof, math),
    createRightTriangleOffsetAltitudeTemplate(snapshot, proof, math),
    createLinearAngleTemplate(snapshot, proof, math),
    createDistanceReadingsTemplate(snapshot, proof, math),
    createDivisionPairTemplate(snapshot, proof, math),
    createBoxCornersVolumeTemplate(snapshot, proof, math),
    createElementaryMetricTemplate(snapshot, proof, math),
    createRegularExtensionTemplate(snapshot, proof, math),
    createAngleProjectionTemplate(snapshot, proof, math),
    createAngleMetricTemplate(snapshot, proof, math),
  ];
  return (block, naming) => {
    if (square && pointPlane && block.applications.every((app) => square.pointPlaneIds.has(app.id))) return pointPlane(block, naming);
    if (tetrahedronBlock(block.applications, proof)) return createTetrahedronTeachingTemplate(snapshot, proof)(block, naming);
    const face = isFaceDiagonalBlock(block.applications, proof);
    const used = new Set<string>(),
      lines: string[] = [],
      notes: string[] = [];
    const segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    const calculations = face ? [face.calculations] : equalPythagoreanCalculations(block.applications, proof);
    const medianGroups = skewIsoscelesCalculations(block.applications, proof);
    const medians = medianGroups.map((group) => ({
      group,
      collector: createEqualIsoscelesCalculation(snapshot, proof, group),
      index: -1,
      note: -1,
    }));
    const displayed = new Map<readonly Application[], { index: number; note: number; triangles: string[]; names: Map<string, string> }>();
    const rays: NonNullable<AngleMathFragment['angles']>[number][] = [];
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
      if (!fragment) throw new Error(`Skew presentation has no mathematical fragment for ${app.rule}`);
      if (
        snapshot.figure?.kind === 'regular-prism' &&
        app.binding.kind === 'definition.regular-base' &&
        app.binding.cycle.length === 4 &&
        math.neededOutputs(app).some((claim) => claim.kind === 'orthogonal-directions')
      )
        fragment = {
          ...fragment,
          notes: [...fragment.notes, tr('Соседние стороны квадрата перпендикулярны и равны.')],
        };
      if (face && (app === face.cosine || app === face.angle)) {
        const names = createMathNames(applicationNaming, (point) => used.add(point));
        const b = app.binding;
        fragment = {
          ...fragment,
          lines:
            b.kind === 'angle.cosine'
              ? [`\\theta=\\angle ${names.tex(b.a)}${names.tex(b.at)}${names.tex(b.b)}=60^\\circ`]
              : b.kind === 'angle.lines'
                ? [`\\varphi=\\angle(${names.line(b.first)},${names.line(b.second)})=\\theta`]
                : [],
        };
      }
      title = fragment.title || title;
      const calculation = calculations.find((group) => group.includes(app));
      const median = medians.find((entry) => entry.group.includes(app));
      if (median) {
        if (median.index < 0) {
          median.index = lines.length;
          median.note = notes.length;
          lines.push('');
          notes.push('');
        }
        median.collector.record(app, context, fragment);
      } else if (!calculation) {
        if (!sharedMidpointRow(app, medianGroups)) lines.push(...fragment.lines);
        notes.push(...fragment.notes);
      } else {
        const names = createMathNames(applicationNaming, (point) => used.add(point));
        if (app.binding.kind !== 'metric.pythagoras' && !(face && app.binding.kind === 'metric.equal-segment'))
          throw new Error('Invalid shared diagonal calculation');
        const output = app.outputs.find((claim) => claim.kind === 'length-sq')!;
        let collected = displayed.get(calculation);
        if (!collected) {
          lines.push(...fragment.lines.slice(0, -1));
          collected = { index: lines.length, note: notes.length, triangles: [], names: new Map() };
          displayed.set(calculation, collected);
          lines.push('');
          notes.push('');
        }
        if (app.binding.kind === 'metric.pythagoras')
          collected.triangles.push([app.binding.a, app.binding.at, app.binding.b].map(names.plain).join(''));
        collected.names.set(stableKey(output.segment), names.line(output.segment));
      }
      fragment.uses.forEach((point) => used.add(point));
      fragment.segments.forEach((segment) => segments.set(stableKey(canonicalLine(segment)), segment));
      fragment.planes.forEach((plane) => planes.add(plane));
      rays.push(...(fragment.angles ?? []));
    }
    for (const [calculation, collected] of displayed) {
      lines[collected.index] = sharedPythagoreanResult(calculation, (segment) => collected.names.get(stableKey(segment))!);
      notes[collected.note] = tr(
        'В прямоугольных треугольниках {{0}} катеты имеют одинаковые длины. По Пифагору подстановка одинакова, поэтому указанные гипотенузы имеют найденную длину.',
        [collected.triangles.join(', ')],
      );
    }
    // Every application has been visited; collectors now use captured text, never a future naming context.
    for (const entry of [...medians].sort((a, b) => b.index - a.index)) {
      const fragment = entry.collector.finish();
      lines.splice(entry.index, 1, ...fragment.lines);
      notes.splice(entry.note, 1, ...fragment.notes);
      fragment.uses.forEach((point) => used.add(point));
    }
    const names = createMathNames(naming, (point) => used.add(point));
    if (face) {
      const b = face.parallelogram.binding;
      if (b.kind !== 'section.parallelogram') throw Error('Missing checked parallelogram');
      notes.splice(
        0,
        notes.length,
        tr(
          'В прямоугольных треугольниках {{0}} катеты попарно равны, поэтому подстановка по Пифагору одна. Равные сонаправленные стороны задают параллелограмм {{1}} и перенос направления. Треугольник {{2}} равносторонний, его угол равен 60°.',
          [
            face.pythagorean
              .map((app) =>
                app.binding.kind === 'metric.pythagoras' ? [app.binding.a, app.binding.at, app.binding.b].map(names.plain).join('') : '',
              )
              .join(', '),
            b.cycle.map(names.plain).join(''),
            face.cosine.binding.kind === 'angle.cosine'
              ? [face.cosine.binding.at, face.cosine.binding.a, face.cosine.binding.b].map(names.plain).join('')
              : '',
          ],
        ),
      );
    }
    const given = unstatedLengths(givenLengths(block.applications, consumedSlots(proof)), lines, names.line);
    if (given.length) {
      lines.unshift(...givenLengthLines(given, names.line));
      for (const segment of given.flatMap((group) => group.segments)) segments.set(stableKey(canonicalLine(segment)), segment);
      if (standaloneSkewGivens(block.applications))
        title = segmentLengthsTitle(given.flatMap((group) => group.segments.map((segment) => names.plainLine(...segment))));
    }
    // Name the actual measurements and criteria in this block, including repeated theorems.
    const isMeasurement =
      !block.defines &&
      block.applications.some((app) => app.rule.startsWith('metric.') || app.rule === 'regular.radius') &&
      !block.applications.some(
        (app) =>
          app.rule.startsWith('angle.') ||
          app.rule.startsWith('distance.') ||
          app.rule.startsWith('area.') ||
          app.rule.startsWith('volume.'),
      );
    if (isMeasurement) {
      const lengths = block.applications.flatMap((app) => math.neededOutputs(app)).filter((claim) => claim.kind === 'length-sq');
      if (lengths.length) title = segmentLengthsTitle(lengths.map((claim) => names.plainLine(...claim.segment)));
    }
    if (!title) {
      const criterion = block.applications.find((app) => app.binding.kind === 'perpendicular.two-directions')?.binding;
      const transfer = block.applications.find((app) => app.binding.kind === 'parallel.perpendicular-transfer')?.binding;
      if (criterion?.kind === 'perpendicular.two-directions')
        title = `${names.plainLine(...criterion.line)} ⟂ (${names.plainPlane(criterion.plane)})`;
      else if (transfer?.kind === 'parallel.perpendicular-transfer') {
        const relation = math
          .neededOutputs(block.applications.find((app) => app.binding === transfer)!)
          .find((claim) => claim.kind === 'orthogonal-directions');
        if (relation?.kind === 'orthogonal-directions')
          title = `${names.plainLine(...relation.first)} ⟂ ${names.plainLine(...relation.second)}`;
      }
    }
    const cues: Cue[] = [];
    for (const id of planes) {
      const points = naming.plane(id);
      points.forEach((point) => used.add(point.id));
      const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
      if (!plane) throw new Error('A checked skew cue has a degenerate plane');
      cues.push({ kind: 'plane', plane, outline: points.map((point) => point.position), label: names.plainPlane(id), color: 'aux' });
    }
    for (const segment of segments.values()) {
      const from = naming.point(segment[0]),
        to = naming.point(segment[1]);
      used.add(from.id);
      used.add(to.id);
      if (!vEq(from.position, to.position))
        cues.push({ kind: 'segment', from: from.position, to: to.position, label: names.plainLine(...segment), color: 'a' });
    }
    for (const app of block.applications) {
      const b = app.binding;
      if (b.kind !== 'distance.lines-plane') continue;
      const points = naming.plane(b.plane),
        plane = planeFromPoints(points[0].position, points[1].position, points[2].position),
        from = naming.point(b.point).position,
        to = plane && footOnPlane(from, plane),
        distance = app.outputs.find((claim) => claim.kind === 'distance-between-lines-sq');
      // This exact projection places the already proved distance on the drawing; it is not a premise.
      if (to && distance?.kind === 'distance-between-lines-sq' && radEq(vLenSq(vSub(to, from)), distance.value) && !vEq(from, to))
        cues.push({ kind: 'segment', from, to, color: 'result' });
    }
    const angleKey = (target: AngleTarget) => factKey({ kind: 'angle', target, value: { cosSquared: RAD_ZERO, cosSign: 0 } });
    const shown = new Set<string>();
    for (const ray of rays) {
      const key = angleKey({ kind: 'rays', ...ray });
      if (
        shown.has(key) ||
        !proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'angle' && angleKey(claim.target) === key))
      )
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
    for (const point of used) {
      const value = naming.point(point);
      cues.push({ kind: 'point', at: value.position, label: displayName(value.name), color: question.first.includes(point) ? 'a' : 'aux' });
    }
    const shownLines = [...new Set(lines)];
    if (shownLines.reduce((sum, line) => sum + line.split('\\\\').length, 0) > 9) throw new Error('Skew block exceeds nine physical rows');
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: shownLines,
      note: [...new Set(notes)].join(' ') || tr('Принадлежность точек и прямых следует из определений плоскостей и построенных точек.'),
      cues,
      uses: [...used],
    };
  };
}

/** Raw semantic output; callers at the production boundary apply question, views and scale once. */
export function renderSkewSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: SkewQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (root?.kind !== 'distance-between-lines-sq' || factKey(root) !== factKey({ ...root, first: question.first, second: question.second }))
    throw new Error('Skew template root does not match its original semantic question');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: SKEW_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, createSkewTemplate(snapshot, proof, question));
  const label = (line: LineRef) => line.map((id) => displayName(rendered.names[id])).join('');
  const solution: Solution = {
    method: proof.context.method,
    question: tr('Расстояние между прямыми {{0}} и {{1}}', [label(question.first), label(question.second)]),
    steps: [...rendered.steps],
    answerTex: `d = ${lengthAnswer(rootValue(root.value))}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
