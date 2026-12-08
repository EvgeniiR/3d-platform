/** Compose shared checked fragments; naming, cues and the final qualitative answer have one authority. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, radToTex } from '../../math/format';
import { RAD_ONE, radDiv, radSub } from '../../math/rad';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import { renderSemanticProof } from '../claim/semanticPublication';
import type { ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import { concurrencyAnswer } from '../claims';
import { diagonalMeetingAnswer, positionAnswer } from '../lineMeeting';
import { withDistinctTitles } from '../restatedLines';
import type { Solution } from '../types';
import { positionRenderPolicy } from './renderPolicy';
import type { PositionQuestion } from './types';
import { requestedPosition } from './types';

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
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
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
    if (root.value === 'intersecting') {
      questionText = tr('Взаимное расположение прямых {{0}} и {{1}}', [label(question.first), label(question.second)]);
      const [a, b] = question.first;
      const [c, d] = question.second;
      const common = point(root.point);
      const center = diagonalMeetingAnswer([point(a), point(b)], [point(c), point(d)], common.position, common.name, () => snapshot.figure);
      if (center) {
        answerText = center.text;
        answerTex = center.tex;
      } else if (snapshot.points[root.point]?.origin !== 'auxiliary') {
        answerText = tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}', [
          label(question.first),
          label(question.second),
          label([root.point]),
        ]);
        answerTex = `${tex(question.first)}\\cap ${tex(question.second)}=${tex([root.point])}`;
      } else {
        const division = proof.applications
          .flatMap((app) => app.outputs)
          .find(
            (claim) =>
              claim.kind === 'division' &&
              claim.point === root.point &&
              stableKey(canonicalLine([claim.a, claim.b])) === stableKey(canonicalLine(question.first)),
          );
        if (!division || division.kind !== 'division') throw new Error('Intersection lacks its retained diagonal division');
        const share = division.a === a ? division.t : radSub(RAD_ONE, division.t);
        answerText = tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}} — {{3}}', [
          label(question.first),
          label(question.second),
          label([root.point]),
          tr('на отрезке {{0}}', [label(question.first)]),
        ]);
        answerTex = `${tex(question.first)}\\cap ${tex(question.second)}=${tex([root.point])},\\quad \\overrightarrow{${tex([a, root.point])}}=${radToTex(share)}\\,\\overrightarrow{${tex(question.first)}}`;
      }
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
