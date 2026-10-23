/** Fresh replay for the active rule-based section publisher. */
import { immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import type { ProofSnapshot, ReplayedProof, RuleRegistry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_RULES } from './registry';
import { isSectionExplanationProfile, type SectionExplanationProfile } from './sectionPublicationTypes';
import { inspectNativeSectionRules, NativeSectionPublicationError, NATIVE_SECTION_RULE_PROFILE } from './nativeSectionRuleObligations';

export function checkNativeSectionProfile(
  snapshot: ProofSnapshot,
  submitted: ReplayedProof,
  registry: RuleRegistry,
  profile: SectionExplanationProfile = NATIVE_SECTION_RULE_PROFILE,
) {
  if (!isSectionExplanationProfile(profile)) throw Error('Unknown section explanation profile');
  if (registry.length !== SECTION_RULES.length || registry.some((rule, index) => SECTION_RULES[index] !== rule))
    throw Error('Strict section profile requires the original complete section registry');
  const ownedSnapshot = immutable(snapshot);
  const candidate = immutable({ root: submitted.root, applications: submitted.applications.map((app) => app.id) });
  const store = Object.fromEntries(submitted.applications.map((app) => [app.id, app]));
  const checked = replay(
    ownedSnapshot,
    candidate,
    store,
    SECTION_RULES,
    { applications: 4096, depth: 4096, auxiliaries: 0, replayOperations: 1_000_000 },
    SECTION_AUTHORITY,
    { context: submitted.context, goalPolicy: sectionGoalPolicy(ownedSnapshot, submitted.context) },
  );
  if (!checked.ok) throw new NativeSectionPublicationError(/budget/i.test(checked.error) ? 'incomplete' : 'invalid', checked.error);
  inspectNativeSectionRules(ownedSnapshot, checked.proof);
  return { snapshot: ownedSnapshot, proof: checked.proof };
}

export { checkNativeBoxSectionTaskFrame } from './nativeBoxProgramFrame';
