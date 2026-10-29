import { renderSemanticProof } from '../claim/semanticPublication';
import { planeFromPoints } from '../../geometry/section';
import { tr } from '../../i18n/messages';
import { displayName, escapeName } from '../../math/format';
import { canonicalLine, factKey, semanticPlaneId, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Cue, CueColor, Solution } from '../types';
import { createPerpendicularFragments } from './fragments';
import { PERPENDICULAR_RENDER_POLICY } from './renderPolicy';
import { requestedPerpendicular, type PerpendicularQuestion } from './types';

/** Field accents follow semantic carriers, never coincident coordinates or matching labels. */
export function perpendicularCueColors(snapshot: ProofSnapshot, question: PerpendicularQuestion) {
  const lines = new Map<string, CueColor>(),
    planes = new Map<string, CueColor>();
  const lineKey = (line: LineRef) => stableKey(canonicalLine(line));
  const planeKey = (id: string) => semanticPlaneId(snapshot.planes[id]);
  if (question.kind === 'prove-lines-perpendicular') {
    lines.set(lineKey(question.first), 'a');
    lines.set(lineKey(question.second), 'b');
  } else if (question.kind === 'prove-line-plane-perpendicular') {
    planes.set(planeKey(question.plane), 'a');
    lines.set(lineKey(question.line), 'b');
  } else {
    planes.set(planeKey(question.first), 'a');
    planes.set(planeKey(question.second), 'b');
  }
  return {
    line: (line: LineRef): CueColor => lines.get(lineKey(line)) ?? 'aux',
    plane: (id: string): CueColor => planes.get(planeKey(id)) ?? 'aux',
  };
}

function template(snapshot: ProofSnapshot, proof: ReplayedProof, question: PerpendicularQuestion): BlockTemplate {
  const fragment = createPerpendicularFragments(snapshot, proof);
  const colors = perpendicularCueColors(snapshot, question);
  return (block, naming) => {
    const lines: string[] = [],
      notes: string[] = [],
      used = new Set<string>();
    const segments = new Map<string, LineRef>(),
      planes = new Set<string>();
    let title = '';
    for (const app of block.applications) {
      const context = { block, naming: block.grouped ? naming.forApplication(app.id) : naming, onUse: (id: string) => used.add(id) };
      const text = fragment(app, context);
      if (!text) throw new Error(`Missing perpendicular fragment: ${app.rule}`);
      if (!title || text.title !== tr('Свойства заданной фигуры')) title = text.title;
      lines.push(...text.lines);
      notes.push(...text.notes);
      text.segments.forEach((line) => segments.set(stableKey(canonicalLine(line)), line));
      text.planes.forEach((plane) => planes.add(plane));
      text.uses.forEach((point) => used.add(point));
    }
    const cues: Cue[] = [];
    for (const id of planes) {
      const points = naming.plane(id),
        plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
      if (!plane) throw new Error('Invalid checked perpendicular plane');
      points.forEach((point) => used.add(point.id));
      cues.push({
        kind: 'plane',
        plane,
        outline: points.map((p) => p.position),
        label: points.map((p) => displayName(p.name)).join(''),
        color: colors.plane(id),
      });
    }
    for (const line of segments.values()) {
      line.forEach((id) => used.add(id));
      cues.push({
        kind: 'segment',
        from: naming.point(line[0]).position,
        to: naming.point(line[1]).position,
        label: line.map((id) => displayName(naming.point(id).name)).join(''),
        color: colors.line(line),
      });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    const rows = [...new Set(lines)],
      note = [...new Set(notes)].join(' ');
    if (!rows.length || rows.reduce((n, row) => n + row.split('\\\\').length, 0) > 9 || !note || note.length > 340 || !cues.length)
      throw new Error(
        `Perpendicular block exceeds its physical envelope: rows=${rows.length}; note=${note.length}; apps=${block.applications.map((app) => app.rule).join(',')}`,
      );
    return { title, lines: rows, note, cues, uses: [...used] };
  };
}

export function renderPerpendicularSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: PerpendicularQuestion,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || factKey(root) !== proof.root.fact || !requestedPerpendicular(question, root))
    throw new Error('Perpendicular root differs from the requested conclusion');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: PERPENDICULAR_RENDER_POLICY });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, template(snapshot, proof, question));
  const name = (id: string) => rendered.names[id] ?? snapshot.points[id].name ?? id;
  const plain = (ids: readonly string[]) => ids.map((id) => displayName(name(id))).join('');
  const tex = (ids: readonly string[]) => ids.map((id) => escapeName(name(id))).join('');
  const plane = (id: string) => {
    const record = snapshot.planes[id];
    if (!record || !('triple' in record)) throw new Error('Native perpendicular proof needs a three-point plane');
    return record.displayOrder ?? record.triple;
  };
  let questionText: string, answerText: string, answerTex: string;
  if (question.kind === 'prove-lines-perpendicular') {
    const labels = [plain(question.first), plain(question.second)];
    questionText = tr('Доказательство: прямые {{0}} и {{1}} перпендикулярны', labels);
    answerText = tr('Прямые {{0}} и {{1}} перпендикулярны', labels);
    answerTex = `${tex(question.first)}\\perp ${tex(question.second)}`;
  } else if (question.kind === 'prove-line-plane-perpendicular') {
    const labels = [plain(question.line), plain(plane(question.plane))];
    questionText = tr('Доказательство: прямая {{0}} перпендикулярна плоскости {{1}}', labels);
    answerText = tr('Прямая {{0}} перпендикулярна плоскости {{1}}', labels);
    answerTex = `${tex(question.line)}\\perp (${tex(plane(question.plane))})`;
  } else {
    const labels = [plain(plane(question.first)), plain(plane(question.second))];
    questionText = tr('Доказательство: плоскости {{0}} и {{1}} перпендикулярны', labels);
    answerText = tr('Плоскости {{0}} и {{1}} перпендикулярны', labels);
    answerTex = `(${tex(plane(question.first))})\\perp (${tex(plane(question.second))})`;
  }
  const solution: Solution = {
    method: proof.context.method,
    question: questionText,
    answerText,
    answerTex,
    steps: [...rendered.steps],
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
