/** Fresh section authority for the optional strict publisher; detached records carry no admission identity. */
import { immutable } from '../claim/identity';
import { replay } from '../claim/replay';
import type { ProofSnapshot, ReplayedProof, RuleRegistry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { inspectNativeBoxSection } from './nativeBoxSectionExplanation';
import { SECTION_RULES } from './registry';

export function checkNativeBoxSectionProfile(snapshot: ProofSnapshot, submitted: ReplayedProof, registry: RuleRegistry) {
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
  inspectNativeBoxSection(ownedSnapshot, checked.proof);
  return { snapshot: ownedSnapshot, proof: checked.proof };
}
