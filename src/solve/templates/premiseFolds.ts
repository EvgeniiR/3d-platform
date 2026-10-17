/**
 * Steps that only restate premises. A midpoint, the foot of a perpendicular or the membership of a point
 * in a plane says what the figure and the steps before it already say; it is a step of its own only when it
 * has something to prove. Such a block joins the first block that uses it, and the joined step defines the
 * point it introduces.
 */
import type { AppId, Application, ReplayedProof } from '../claim/types';

/** Applications that carry no calculation: they name a premise, a definition or a membership. */
const trivial = (app: Application): boolean =>
  app.rule === 'source.admit' || app.rule.startsWith('incidence.') || app.rule.startsWith('definition.');

/** Applications that restate a construction or a membership the consumer relies on. */
const RESTATING = new Set([
  'construction.midpoint',
  'construction.foot-line',
  'projection.foot-line',
  'projection.foot-plane',
  'perpendicular.plane-direction',
]);

/** Whether the application only restates: a premise, a definition or one of the restating constructions. */
export const restates = (app: Application): boolean => trivial(app) || RESTATING.has(app.rule);

/** Whether a step made of these applications has nothing to prove. */
export const premiseOnly = (applications: readonly Application[]): boolean =>
  applications.every(restates) && applications.some((app) => RESTATING.has(app.rule));

/**
 * The notes of the restated premises, in the order they give way when the joined note of a step does not fit:
 * the consumer says why a foot holds, then why a perpendicular to a plane is perpendicular to its lines.
 */
export const FOLDED_NOTE_TIERS: readonly ReadonlySet<string>[] = [
  new Set(['projection.foot-line', 'projection.foot-plane']),
  new Set(['perpendicular.plane-direction']),
];

/** Join each premise-only group to the first group that consumes it, wherever the joined step stays within one introduction. */
export function foldPremiseGroups(groups: readonly (readonly AppId[])[], proof: ReplayedProof): AppId[][] {
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  const result = groups.map((group) => [...group]);
  const introductions = (group: readonly AppId[]) => group.reduce((sum, id) => sum + apps.get(id)!.introduces.length, 0);
  for (let at = 0; at < result.length;) {
    const group = result[at];
    const members = group.map((id) => apps.get(id)!);
    const consumer = members.some((app) => app.id === proof.root.app)
      ? -1
      : result.findIndex((other, index) => index > at && other.some((id) => apps.get(id)!.premises.some((ref) => group.includes(ref.app))));
    if (consumer < 0 || !premiseOnly(members) || introductions(group) + introductions(result[consumer]) > 1) {
      at += 1;
      continue;
    }
    result[consumer] = [...group, ...result[consumer]];
    result.splice(at, 1);
  }
  return result;
}
