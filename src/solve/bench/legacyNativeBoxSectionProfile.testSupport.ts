/** Historical V1 replay; detached observations do not become admitted sources. */
import { immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import type { ProofSnapshot, ReplayedProof, RuleRegistry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_RULES } from '../sections/registry';
import {
  inspectNativeBoxSection,
  NATIVE_BOX_SECTION_PROFILE,
  type SectionExplanationProfile,
} from './legacyNativeBoxSectionExplanation.testSupport';

export function checkNativeBoxSectionProfile(
  snapshot: ProofSnapshot,
  submitted: ReplayedProof,
  registry: RuleRegistry,
  profile: SectionExplanationProfile = NATIVE_BOX_SECTION_PROFILE,
) {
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
    { applications: 32, depth: 32, auxiliaries: 0, replayOperations: 32768 },
    SECTION_AUTHORITY,
    { context: submitted.context, goalPolicy: sectionGoalPolicy(ownedSnapshot, submitted.context) },
  );
  if (!checked.ok) throw Error(`Strict section profile is not admitted: ${checked.error}`);
  inspectNativeBoxSection(ownedSnapshot, checked.proof, profile);
  return { snapshot: ownedSnapshot, proof: checked.proof };
}
