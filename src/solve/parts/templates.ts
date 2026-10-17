/** Shared checked fragments pass through the common proof renderer exactly once. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, radToTex, rootValue } from '../../math/format';
import { canonicalLine, factKey, stableKey } from '../claim/identity';
import { buildRenderPlan, renderProof } from '../claim/render';
import type { BlockTemplate, LineRef, ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import { abbreviatedName } from '../helpers';
import type { Cue, Solution } from '../types';
import { createPartFragments } from './fragments';
import { requestedPartValue } from './value';
import type { PartBody, PartQuestion } from './types';

export function createPartBlockTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): BlockTemplate {
  const renderFragments = createPartFragments(snapshot, proof);
  return (block, naming) => {
    const fragments = renderFragments(block, naming),
      lines = fragments.flatMap((fragment) => fragment.lines),
      notes = [...new Set(fragments.flatMap((fragment) => fragment.notes))];
    const used = new Set(fragments.flatMap((fragment) => fragment.uses)),
      segments = new Map<string, LineRef>(),
      cues: Cue[] = [];
    for (const fragment of fragments) {
      if (fragment.planes.length) throw Error('Unexpected part plane carrier');
      for (const line of fragment.segments) segments.set(stableKey(canonicalLine(line)), line);
    }
    for (const line of segments.values()) {
      const a = naming.point(line[0]),
        b = naming.point(line[1]);
      used.add(a.id);
      used.add(b.id);
      cues.push({ kind: 'segment', from: a.position, to: b.position, label: displayName(a.name) + displayName(b.name), color: 'a' });
    }
    for (const id of used) {
      const point = naming.point(id);
      cues.push({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' });
    }
    if (lines.reduce((n, line) => n + line.split('\\\\').length, 0) > 9 || notes.join(' ').length > 340)
      throw Error('Part block exceeds its physical envelope');
    return {
      title:
        fragments
          .map((fragment) => fragment.title)
          .filter(Boolean)
          .at(-1) ?? tr('Свойства заданной фигуры'),
      lines,
      note: notes.join(' '),
      cues,
      uses: [...used],
    };
  };
}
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
  const plan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy }),
    rendered = renderProof(snapshot, proof, plan, createPartBlockTemplate(snapshot, proof));
  const volume = (body: PartBody) =>
    `V_{${abbreviatedName(body.displayOrder.map((id) => escapeName(rendered.names[id] ?? snapshot.points[id].name ?? id)))}}`;
  const value = requestedPartValue(question, root)!;
  const solution: Solution = {
    method: proof.context.method,
    question: question.kind === 'solid-volume' ? tr('Объём') : tr('Отношение объёмов частей'),
    steps: [...rendered.steps],
    answerTex:
      question.kind === 'solid-volume' && 'squared' in value
        ? `${volume(question.body)}=${rootValue(value.squared).tex}`
        : question.kind === 'solid-volume-ratio' && 'ratio' in value
          ? `\\dfrac{${volume(question.numerator)}}{${volume(question.denominator)}}=${radToTex(value.ratio)}`
          : '',
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
