import { tr } from '../../i18n/messages';
import { displayName, escapeName } from '../../math/format';
import { canonicalLine, factKey, semanticPlaneId, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { CueColor, Solution } from '../types';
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
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan, {}, false, perpendicularCueColors(snapshot, question));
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
