import { renderSemanticProof } from '../claim/semanticPublication';
/** Shared checked fragments pass through the common proof renderer exactly once. */
import { polyhedronKindLabel } from '../../geometry/polyhedronKind';
import { tr } from '../../i18n/messages';
import { displayName, escapeName, radToTex, rootSumValue, rootValue } from '../../math/format';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { abbreviatedName, relationChain } from '../helpers';
import type { Solution } from '../types';
import type { PartBody, PartQuestion } from './types';
import { requestedPartValue } from './value';
export function renderPartSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: PartQuestion,
  policy: RenderPolicy,
  suppliedPlan?: RenderPlan,
) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (!root || proof.root.fact !== factKey(root) || !requestedPartValue(question, root))
    throw Error('Part root differs from its ordered request');
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
  const volume = (body: PartBody) =>
    `V_{${abbreviatedName(body.displayOrder.map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)))}}`;
  const value = requestedPartValue(question, root)!;
  if (question.kind === 'polyhedron-kind') {
    if (!('family' in value)) throw Error('Missing checked body class');
    const text = (id: string) => rendered.names[id] ?? snapshot.points[id].name ?? id;
    const name = question.body.displayOrder.map((id) => displayName(text(id))).join('');
    const label = polyhedronKindLabel({
      code:
        value.family === 'prism'
          ? 'right-prism'
          : value.family === 'regular-tetrahedron'
            ? 'regular-tetrahedron'
            : value.n === 3
              ? 'tetrahedron'
              : 'pyramid',
      vertices: question.body.vertices.length,
      faces: 0,
      n: value.n,
      base: [],
      top: [],
      apex: null,
    });
    const tex = (ids: readonly string[]) => ids.map((id) => escapeName(text(id))).join('');
    const arrow = (a: string, c: string) => `\\overrightarrow{${tex([a, c])}}`;
    const answerTex =
      root.kind === 'prism-body'
        ? `${relationChain(
            root.base.map((id, at) => arrow(id, root.top[at])),
            '=',
          )},\\ ${arrow(root.base[0], root.top[0])}\\perp(${tex(root.base)})`
        : root.kind === 'polyhedron-kind'
          ? relationChain(
              root.vertices.flatMap((id, at) => root.vertices.slice(at + 1).map((other) => tex([id, other]))),
              '=',
            )
          : tex(question.body.displayOrder);
    return {
      solution: {
        method: proof.context.method,
        question: tr('Вид многогранника'),
        steps: [...rendered.steps],
        answerTex,
        answerText: tr('Многогранник {{0}} — {{1}}', [name, label]),
        cues: [...rendered.steps.at(-1)!.cues],
        warnings: [],
      } satisfies Solution,
      plan,
      rendered,
    };
  }
  const solution: Solution = {
    method: proof.context.method,
    question:
      question.kind === 'solid-volume'
        ? tr('Объём')
        : question.kind === 'solid-surface-area'
          ? tr('Площадь поверхности')
          : tr('Отношение объёмов частей'),
    steps: [...rendered.steps],
    answerTex:
      question.kind === 'solid-volume' && 'squared' in value
        ? `${volume(question.body)}=${rootValue(value.squared).tex}`
        : question.kind === 'solid-surface-area' && 'terms' in value
          ? `S_{${abbreviatedName(question.body.displayOrder.map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)))}}=${rootSumValue(value.terms).tex}`
          : question.kind === 'solid-volume-ratio' && 'ratio' in value
            ? `\\dfrac{${volume(question.numerator)}}{${volume(question.denominator)}}=${radToTex(value.ratio)}`
            : '',
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
