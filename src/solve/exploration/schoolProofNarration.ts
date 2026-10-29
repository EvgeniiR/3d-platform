/** Presentation belongs to the exact consumed witness, independently of semantic action identity. */
import type { Claim, ReplayedProof, RuleId } from '../claim/types';
import { schoolChoiceKey, type SchoolProofMacro } from './schoolProofProjection';
import type { SchoolProofAction } from './schoolProofLanguage';
import type { SchoolChoiceInfo } from './schoolProofText';

export interface SchoolProofNarration extends SchoolChoiceInfo {
  readonly introduces: readonly string[];
  readonly ideas: readonly RuleId[];
}

/** An action-only fallback describes the earliest witness; an explicit macro never falls back to another witness. */
export function createSchoolProofNarrationIndex() {
  const macros = new WeakMap<object, SchoolProofNarration>();
  const actions = new Map<string, SchoolProofNarration>();
  return {
    remember(macro: SchoolProofMacro, proof: Pick<ReplayedProof, 'applications'>, stepTitle: string, construction?: Claim): void {
      const applications = new Map(proof.applications.map((app) => [app.id, app]));
      const seen = new Set<string>(),
        ideas: RuleId[] = [];
      for (const queue = [macro.selectedOutput.app]; queue.length;) {
        const id = queue.shift()!;
        if (seen.has(id)) continue;
        seen.add(id);
        const app = applications.get(id);
        if (!app) continue;
        ideas.push(app.rule);
        queue.push(...app.premises.map((ref) => ref.app));
      }
      const owner = applications.get(macro.selectedOutput.app)?.binding;
      const projection =
        owner?.kind === 'distance.perpendicular'
          ? [...seen]
              .map((id) => applications.get(id)?.binding)
              .find(
                (binding) =>
                  binding?.kind === 'incidence.normal-projection' && binding.foot === owner.foot && binding.plane === owner.plane,
              )
          : undefined;
      const info: SchoolProofNarration = {
        action: macro.action,
        stepTitle,
        premises: [...macro.requires.map((port) => port.claim), ...(macro.sourceRequires ?? []).map((port) => port.claim)],
        theorems: (macro.basis ?? []) as readonly RuleId[],
        introduces: macro.introduces ?? [],
        ideas,
        ...(projection?.kind === 'incidence.normal-projection' ? { normalProjection: projection.line } : {}),
        ...(construction ? { construction } : {}),
      };
      macros.set(macro, info);
      const key = schoolChoiceKey(macro.action);
      if (!actions.has(key)) actions.set(key, info);
    },
    get(action: SchoolProofAction, macro?: object): SchoolProofNarration | undefined {
      const info = macro ? macros.get(macro) : actions.get(schoolChoiceKey(action));
      return info && schoolChoiceKey(info.action) === schoolChoiceKey(action) ? info : undefined;
    },
  };
}
