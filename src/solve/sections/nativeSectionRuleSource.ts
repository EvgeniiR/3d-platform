/** Source context for the named constructed school language. This pure view grants no proof authority. */
import { immutable, stableKey } from '../claim/identity';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { checkNativeMidpointSectionTaskSource, NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE } from './nativeMidpointSectionFrame';
import type { PreparedSectionTask } from './prepare';

export interface NativeSectionRuleSourceContext {
  readonly sourceProfile: typeof NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE;
  readonly task: PreparedSectionTask;
}
export interface NativeSectionRuleSourceView {
  readonly context: NativeSectionRuleSourceContext;
  readonly native: readonly string[];
  readonly original: readonly string[];
  readonly introduced: readonly string[];
  readonly available: readonly string[];
}
const requireSource: (condition: unknown, message: string) => asserts condition = (condition, message) => {
  if (!condition) throw Error('Native section school source: ' + message);
};

/** Rebuild the complete declared source; neither a copied task nor this data view is an authenticated program. */
export function checkNativeSectionRuleSourceContext(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  offered: NativeSectionRuleSourceContext,
): NativeSectionRuleSourceView {
  requireSource(offered.sourceProfile === NATIVE_MIDPOINT_SECTION_SOURCE_PROFILE, 'unknown constructed source profile');
  const context = immutable(offered);
  const frame = checkNativeMidpointSectionTaskSource(context.task);
  requireSource(
    stableKey(frame.snapshot) === stableKey(snapshot) &&
      proof.snapshot === snapshot.id &&
      stableKey(frame.context) === stableKey(proof.context),
    'the source, selected snapshot or proof context changed',
  );
  requireSource(snapshot.figure?.kind === 'box', 'missing original box');
  const native = [...snapshot.figure.bottom, ...snapshot.figure.top],
    original = Object.keys(snapshot.points).filter((id) => snapshot.points[id].origin === 'given'),
    declared = new Set(Object.keys(snapshot.points).filter((id) => snapshot.points[id].origin === 'auxiliary')),
    introduced = proof.applications.flatMap((app) => app.introduces);
  requireSource(native.length === 8 && original.length === 11 && declared.size === 4, 'changed native, authored or constructor inventory');
  requireSource(
    new Set(introduced).size === introduced.length &&
      introduced.every((id) => declared.has(id)) &&
      snapshot.section?.goalCorners.every((corner) => introduced.includes(corner.point)),
    'a midpoint introduction is missing, repeated or foreign',
  );
  const available = [...original, ...introduced];
  requireSource(
    Object.keys(proof.points).length === available.length && available.every((id) => Object.hasOwn(proof.points, id)),
    'the replayed point inventory differs from the actual originals and introduction owners',
  );
  return immutable({ context, native, original, introduced, available });
}
