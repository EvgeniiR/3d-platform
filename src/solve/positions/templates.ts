import { renderGeneralDefinitions } from '../templates/generalDefinitions';
/** Compose shared checked fragments; naming, cues and the final qualitative answer have one authority. */
import { planeFromPoints } from '../../geometry/section';
import { tr } from '../../i18n/messages';
import { withDistinctTitles } from '../restatedLines';
import { displayName, escapeName, radToTex } from '../../math/format';
import { RAD_ONE, radDiv, radSub } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { concurrencyAnswer } from '../claims';
import { createConcurrencyTemplate } from '../templates/concurrency';
import { positionAnswer } from '../lineMeeting';
import { consumedSlots, createMathTemplate } from '../templates/math';
import { createIncidenceSeparationTemplate } from '../templates/incidenceSeparation';
import { createPositionTemplate } from '../templates/positions';
import { createSectionGeometry, createSectionIncidenceTemplate } from '../templates/sectionIncidence';
import { createSectionShapesTemplate } from '../templates/sectionShapes';
import { createSectionRatiosTemplate } from '../templates/sectionRatios';
import { createParallelPropertiesTemplate } from '../templates/parallelProperties';
import type { Cue, Solution } from '../types';
import { diagonalPositionProof, nativeDirectionOutputs, positionVisible, positionRenderPolicy } from './renderPolicy';
import { divisionParallelNote, divisionParallelProof } from './divisionParallelPresentation';
import { concurrencyPresentation, concurrencyStageFragment, concurrencyStageNote } from './concurrencyPresentation';
import { requestedPosition } from './types';
import type { PositionQuestion } from './types';

function createPositionBlockTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const math = createMathTemplate(snapshot, proof),
    general = renderGeneralDefinitions(snapshot, proof, math),
    position = createPositionTemplate(snapshot, proof, math),
    separation = createIncidenceSeparationTemplate(snapshot, proof, math),
    concurrency = createConcurrencyTemplate(snapshot, proof, math),
    incidence = createSectionIncidenceTemplate(snapshot, proof, math),
    shapes = createSectionShapesTemplate(snapshot, proof, math),
    ratios = createSectionRatiosTemplate(snapshot, proof, math),
    parallels = createParallelPropertiesTemplate(snapshot, proof, math),
    bimedianStages = concurrencyPresentation(proof),
    needed = consumedSlots(proof);
  return (block, naming) => {
    const lines: string[] = [],
      notes: string[] = [],
      held: string[] = [],
      used = new Set<string>(),
      segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    let title = '';
    for (const app of block.applications) {
      const applicationNaming = block.grouped ? naming.forApplication(app.id) : naming;
      if (!bimedianStages && !positionVisible(app, proof)) continue;
      const context = { block, naming: applicationNaming, onUse: (id: string) => used.add(id) };
      const fragment = bimedianStages
        ? concurrencyStageFragment(app, bimedianStages, context)
        : (general(app, context) ??
          position(app, context) ??
          separation(app, context) ??
          concurrency(app, context) ??
          parallels(app, context) ??
          ratios(app, context) ??
          shapes(app, context) ??
          incidence(app, context) ??
          math.renderApplication(app, context));
      if (!fragment) throw new Error(`Missing checked position fragment: ${app.rule}`);
      if (bimedianStages || app.rule.startsWith('position.') || !title) title = fragment.title || title;
      if (bimedianStages) lines.push(...fragment.lines);
      else if (app.rule === 'parallel.transitive' && divisionParallelProof(proof)) {
        // The earlier Thales and chord fragments already print both retained direction premises.
        const compact = createSectionGeometry(context);
        for (const claim of app.outputs)
          if (claim.kind === 'parallel-directions')
            compact.add(`\\overrightarrow{${compact.segment(claim.first)}}\\parallel\\overrightarrow{${compact.segment(claim.second)}}`);
        lines.push(...compact.lines);
      } else if (app.rule === 'section.noncollinear-transfer') {
        // The prior triangle is already printed. Reflexive directions need no second formula.
        const compact = createSectionGeometry(context);
        for (const claim of math.premises(app))
          if (claim.kind === 'parallel-directions' && stableKey(canonicalLine(claim.first)) !== stableKey(canonicalLine(claim.second)))
            compact.claim(claim);
        app.outputs.forEach(compact.claim);
        lines.push(...compact.lines);
      } else lines.push(...fragment.lines);
      // Its noncollinearity formula is shown; the native convex-face and triangle-direction notes explain it together.
      // A block that holds nothing else still explains itself with that note.
      if (app.rule !== 'section.noncollinear' && !(app.rule === 'construction.midpoint' && diagonalPositionProof(proof)))
        notes.push(...fragment.notes);
      else held.push(...fragment.notes);
      const g = createSectionGeometry(context);
      if (!bimedianStages && app.rule === 'source.admit' && !fragment.lines.length)
        for (const [index, claim] of app.outputs.entries()) if (needed.get(app.id)?.has(index)) g.claim(claim);
      for (const claim of nativeDirectionOutputs(app, block.applications, proof)) {
        if (claim.kind === 'parallel-directions')
          g.add(`\\overrightarrow{${g.segment(claim.first)}}\\parallel\\overrightarrow{${g.segment(claim.second)}}`);
        else g.claim(claim);
      }
      lines.push(...g.lines);
      for (const edge of [...fragment.segments, ...g.segments]) segments.set(stableKey(canonicalLine(edge)), edge);
      fragment.planes.forEach((plane) => planes.add(plane));
      fragment.uses.forEach((point) => used.add(point));
    }
    const cues: Cue[] = [];
    for (const id of planes) {
      const points = naming.plane(id),
        plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
      if (!plane) throw new Error('Invalid checked position cue plane');
      points.forEach((point) => used.add(point.id));
      cues.push({
        kind: 'plane',
        plane,
        outline: points.map((point) => point.position),
        label: points.map((p) => displayName(p.name)).join(''),
        color: 'aux',
      });
    }
    for (const edge of segments.values()) {
      edge.forEach((point) => used.add(point));
      cues.push({
        kind: 'segment',
        from: naming.point(edge[0]).position,
        to: naming.point(edge[1]).position,
        label: edge.map((p) => displayName(naming.point(p).name)).join(''),
        color: 'a',
      });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const rows = [...new Set(lines)];
    if (!rows.length)
      throw new Error(`Position block contains no mathematical rows: ${block.applications.map((app) => app.rule).join(', ')}`);
    if (rows.reduce((sum, line) => sum + line.split('\\\\').length, 0) > 9)
      throw new Error(`Position block exceeds nine rows (${title}): ${rows.join('; ')}`);
    const divisionStage = divisionParallelProof(proof)
      ? block.applications.some((app) => app.rule.startsWith('position.'))
        ? 'separation'
        : 'directions'
      : null;
    if (divisionStage === 'directions') title = tr('Параллельность через общее направление');
    const note = bimedianStages
      ? concurrencyStageNote(bimedianStages.stages.get(block.applications[0].id)!)
      : divisionStage
        ? divisionParallelNote(divisionStage)
        : [...new Set(notes.length ? notes : held)].join(' ');
    if (note.length > 340) throw new Error('Position block exceeds its note budget');
    return {
      title: title || tr('Свойства заданной фигуры'),
      lines: rows,
      note,
      cues,
      uses: [...used],
    };
  };
}

export function renderPositionSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: PositionQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || factKey(root) !== proof.root.fact || !requestedPosition(question, root))
    throw new Error('Position root differs from the requested conclusion');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: positionRenderPolicy(snapshot) });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, createPositionBlockTemplate(snapshot, proof));
  const point = (id: string) => ({ id, name: rendered.names[id] ?? snapshot.points[id].name ?? id, position: proof.points[id] });
  const label = (ids: readonly string[]) => ids.map((id) => displayName(point(id).name)).join('');
  const tex = (ids: readonly string[]) => ids.map((id) => escapeName(point(id).name)).join('');
  const planePoints = (id: string) => {
    const record = snapshot.planes[id];
    if (!('triple' in record)) throw new Error('P0 requires a native plane triple');
    return record.displayOrder ?? record.triple;
  };
  let questionText: string, answerText: string, answerTex: string;
  if (question.kind === 'prove-line-plane-parallel') {
    const line = label(question.line),
      plane = label(planePoints(question.plane));
    questionText = tr('Доказательство: прямая {{0}} параллельна плоскости {{1}}', [line, plane]);
    answerText = tr('Прямая {{0}} параллельна плоскости {{1}}', [line, plane]);
    answerTex = `${tex(question.line)}\\parallel (${tex(planePoints(question.plane))})`;
  } else if (question.kind === 'prove-planes-parallel') {
    const first = label(planePoints(question.first)),
      second = label(planePoints(question.second));
    questionText = tr('Доказательство: плоскости {{0}} и {{1}} параллельны', [first, second]);
    answerText = tr('Плоскости {{0}} и {{1}} параллельны', [first, second]);
    answerTex = `(${tex(planePoints(question.first))})\\parallel (${tex(planePoints(question.second))})`;
  } else if (question.kind === 'prove-segments-concurrent') {
    if (root.kind !== 'segments-concurrent') throw new Error('Missing checked concurrency root');
    const rootApp = proof.applications.find((app) => app.id === proof.root.app)!;
    const values = question.segments.map((segment, index) => {
      const ref = rootApp.premises[index],
        division = proof.applications.find((app) => app.id === ref.app)?.outputs[ref.output];
      if (
        !division ||
        division.kind !== 'division' ||
        division.point !== root.point ||
        factKey(division) !== ref.fact ||
        stableKey(canonicalLine([division.a, division.b])) !== stableKey(canonicalLine(segment))
      )
        throw new Error('Concurrency lacks its ordered retained division');
      const share = division.a === segment[0] ? division.t : radSub(RAD_ONE, division.t);
      const ratio = radDiv(share, radSub(RAD_ONE, share));
      if (!ratio) throw new Error('Invalid checked concurrency division ratio');
      return ratio;
    });
    questionText = tr('Доказательство: отрезки {{0}} пересекаются в одной точке', [question.segments.map(label).join(', ')]);
    ({ answerText, answerTex } = concurrencyAnswer(
      question.segments.map(([a, b]) => [point(a), point(b)]),
      point(root.point).name,
      values,
    ));
  } else {
    if (root.kind !== 'line-position') throw new Error('Uncovered position verdict');
    if (root.value === 'intersecting' && snapshot.points[root.point]?.origin !== 'auxiliary') {
      // The scene names the common point, so the verdict is the same sentence the coordinate argument prints.
      questionText = tr('Взаимное расположение прямых {{0}} и {{1}}', [label(question.first), label(question.second)]);
      answerText = tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}', [
        label(question.first),
        label(question.second),
        label([root.point]),
      ]);
      answerTex = `${tex(question.first)}\\cap ${tex(question.second)}=${tex([root.point])}`;
    } else if (root.value === 'intersecting') {
      const division = proof.applications
        .flatMap((app) => app.outputs)
        .find(
          (claim) =>
            claim.kind === 'division' &&
            claim.point === root.point &&
            stableKey(canonicalLine([claim.a, claim.b])) === stableKey(canonicalLine(question.first)),
        );
      if (!division || division.kind !== 'division') throw new Error('Intersection lacks its retained diagonal division');
      const share = division.a === question.first[0] ? division.t : radSub(RAD_ONE, division.t);
      questionText = tr('Взаимное расположение прямых {{0}} и {{1}}', [label(question.first), label(question.second)]);
      answerText = tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}} — {{3}}', [
        label(question.first),
        label(question.second),
        label([root.point]),
        tr('на отрезке {{0}}', [label(question.first)]),
      ]);
      answerTex = `${tex(question.first)}\\cap ${tex(question.second)}=${tex([root.point])},\\quad \\overrightarrow{${tex([question.first[0], root.point])}}=${radToTex(share)}\\,\\overrightarrow{${tex(question.first)}}`;
    } else {
      const answer =
        root.value === 'skew'
          ? {
              text: tr('Прямые {{0}} и {{1}} скрещиваются', [label(question.first), label(question.second)]),
              tex: `${tex(question.first)}\\cap ${tex(question.second)}=\\varnothing,\\quad ${tex(question.first)}\\nparallel ${tex(question.second)}`,
            }
          : positionAnswer(
              point(question.first[0]),
              point(question.first[1]),
              point(question.second[0]),
              point(question.second[1]),
              { kind: root.value },
              [],
            );
      questionText =
        question.kind === 'lines-position'
          ? tr('Взаимное расположение прямых {{0}} и {{1}}', [label(question.first), label(question.second)])
          : question.kind === 'prove-lines-skew'
            ? tr('Доказательство: прямые {{0}} и {{1}} скрещиваются', [label(question.first), label(question.second)])
            : tr('Доказательство: прямые {{0}} и {{1}} параллельны', [label(question.first), label(question.second)]);
      answerText = answer.text;
      answerTex = answer.tex;
    }
  }
  const solution: Solution = {
    method: proof.context.method,
    question: questionText,
    answerText,
    answerTex,
    steps: withDistinctTitles(rendered.steps),
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
