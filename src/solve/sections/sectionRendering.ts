/** Pure common section result construction, without admission or publication capability. */
import { tr } from '../../i18n/messages';
import { displayName, rootValue } from '../../math/format';
import { factKey } from '../claim/identity';
import {
  checkPrintedProof,
  inspectPrintedProof,
  type PresentationRecord,
  type PresentationObservation,
} from '../claim/presentationFinalize';
import type { ProofSnapshot, RenderedProof, RenderPlan, ReplayedProof } from '../claim/types';
import { sectionKindLabel } from '../templates/sectionShapes';
import type { Solution } from '../types';
import type { NativeSectionRulePlan } from './nativeSectionRuleRender';
import { SECTION_EXTENSIONS } from './presentationContract';
import type { SectionPlanRecipe } from './types';

type Recipe = Pick<SectionPlanRecipe, 'question' | 'cycle'>;
export function sectionRenderRoot(proof: ReplayedProof, recipe: Recipe) {
  const root = proof.applications.find((app) => app.id === proof.root.app)?.outputs[proof.root.output];
  if (
    !root ||
    (recipe.question.kind === 'section' ? root.kind !== 'section-area-sq' : root.kind !== 'section-kind') ||
    (root.kind !== 'section-area-sq' && root.kind !== 'section-kind') ||
    root.plane !== recipe.question.plane ||
    factKey({ kind: 'section-boundary', plane: root.plane, cycle: root.cycle }) !==
      factKey({ kind: 'section-boundary', plane: recipe.question.plane, cycle: recipe.cycle })
  )
    throw new Error('Section template root does not match its requested plane and cycle');
  return root;
}
interface SectionRenderingResult<Plan extends RenderPlan | NativeSectionRulePlan> {
  readonly solution: Solution;
  readonly plan: Plan;
  readonly rendered: RenderedProof;
  readonly gaps: readonly string[];
  readonly derivation: Plan extends NativeSectionRulePlan ? PresentationObservation : PresentationRecord;
}
export function sectionRenderingFromProof<Plan extends RenderPlan | NativeSectionRulePlan>(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  recipe: Recipe,
  plan: Plan,
  rendered: RenderedProof,
): SectionRenderingResult<Plan> {
  const root = sectionRenderRoot(proof, recipe);
  const solution: Solution = {
    method: proof.context.method,
    question: root.kind === 'section-area-sq' ? tr('Площадь сечения') : tr('Вид сечения'),
    steps: [...rendered.steps],
    ...(root.kind === 'section-area-sq'
      ? { answerTex: `S = ${rootValue(root.value).tex}` }
      : {
          answerTex: rendered.steps.at(-1)!.lines.join(',\\quad '),
          answerText: tr('{{0}} — {{1}}.', [
            root.cycle.map((p) => displayName(rendered.names[p])).join(''),
            sectionKindLabel(root.value, root.cycle.length),
          ]),
        }),
    cues: [...rendered.steps.at(-1)!.cues],
    warnings: [],
  };
  const presentation =
    'kind' in plan && plan.kind === 'native-section-rule-plan'
      ? inspectPrintedProof(proof, { solution, rendered }, snapshot, SECTION_EXTENSIONS)
      : checkPrintedProof(proof, { solution, rendered }, snapshot, SECTION_EXTENSIONS);
  return { solution, plan, rendered, gaps: presentation.gaps, derivation: presentation } as SectionRenderingResult<Plan>;
}
