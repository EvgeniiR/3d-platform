import { renderSemanticProof } from '../claim/semanticPublication';
/** Whole-solid answers use the shared checked semantic publication. */
import { tr } from '../../i18n/messages';
import { rootSumValue, rootValue } from '../../math/format';
import { RAD_ZERO } from '../../math/rad';
import { factKey } from '../claim/identity';
import { buildRenderPlan } from '../claim/render';
import type { ProofSnapshot, RenderPlan, RenderPolicy, ReplayedProof, RuleRegistry } from '../claim/types';
import type { Solution } from '../types';
import type { SolidQuestion } from './types';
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
  const originalPlan = suppliedPlan ?? buildRenderPlan(snapshot, proof, rules, { policy });
  const { plan, rendered } = renderSemanticProof(snapshot, proof, originalPlan);
  const solution: Solution = {
    method: proof.context.method,
    question: question.kind === 'solid-volume' ? tr('Объём') : tr('Площадь поверхности'),
    // The printed argument the contract reads is the one published: restated rows are already removed.
    steps: [...rendered.steps],
    answerTex: root.kind === 'solid-volume-sq' ? `V = ${rootValue(root.value).tex}` : `S = ${rootSumValue(root.terms).tex}`,
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  return { solution, plan, rendered };
}
