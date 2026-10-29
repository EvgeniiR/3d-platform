import { renderSemanticProof } from '../claim/semanticPublication';
/** Ordinary measure publication over the shared, checked fragment assembler. */
import { tr } from '../../i18n/messages';
import { displayName, escapeName, lengthAnswer, rootValue } from '../../math/format';
import { RAD_ZERO } from '../../math/rad';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { LineRef, ProofSnapshot, RenderPlan, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Solution } from '../types';
import { ratioAnswerTex } from '../helpers';
import { createMeasureTemplate } from './fragments';
import { createMeasureRenderPolicy } from './renderPolicy';
import type { MeasureQuestion } from './types';

/** Production callers apply views and scale exactly once at their existing boundary. */
export function renderMeasureSolution(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  rules: RuleRegistry,
  question: MeasureQuestion,
  suppliedPlan?: RenderPlan,
  fixedNames: Readonly<Record<string, string>> = {},
  keepParagraphs = false,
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
  const originalPlan =
    suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy: createMeasureRenderPolicy(snapshot, rules, fixedNames) });
  const { plan, rendered } = renderSemanticProof(
    snapshot,
    proof,
    originalPlan,
    createMeasureTemplate(snapshot, proof),
    fixedNames,
    keepParagraphs,
  );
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
