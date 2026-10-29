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
 * the consumer says why a foot holds, then why a perpendicular to a plane is perpendicular to its lines, then that a
 * hypotenuse proved equal to another is already known (the congruence that proved it says so).
 */
export const FOLDED_NOTE_TIERS: readonly ReadonlySet<string>[] = [
  new Set(['projection.foot-line', 'projection.foot-plane']),
  new Set(['perpendicular.plane-direction']),
  new Set(['metric.equal-segment']),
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

/** Whether joining groups leaves the dependencies between the remaining groups acyclic. */
function acyclicGroups(groups: readonly (readonly AppId[])[], apps: ReadonlyMap<AppId, Application>): boolean {
  const owners = new Map(groups.flatMap((group, index) => group.map((id) => [id, index] as const)));
  const state = new Map<number, 'active' | 'done'>();
  const visit = (index: number): boolean => {
    if (state.get(index) === 'done') return true;
    if (state.get(index) === 'active') return false;
    state.set(index, 'active');
    for (const id of groups[index])
      for (const ref of apps.get(id)!.premises) {
        const owner = owners.get(ref.app)!;
        if (owner !== index && !visit(owner)) return false;
      }
    state.set(index, 'done');
    return true;
  };
  return groups.every((_, index) => visit(index));
}

/** What a step that equates right triangles may also hold: the lengths it takes, calculates and transfers. */
const CONGRUENCE_COMPANIONS = new Set(['metric.congruent-right-triangles', 'metric.equal-segment', 'metric.pythagoras']);

/**
 * The steps that equate right triangles join into one while the joined step fits: "A₁B = BD = A₁D" is one remark of a
 * teacher, however many pairs of triangles it rests on. A group joins only when all its arguments are congruences, the
 * lengths they transfer and the Pythagorean calculations beside them, and only if the joined step has one introduction at most.
 */
export function foldCongruenceGroups(
  groups: readonly (readonly AppId[])[],
  proof: ReplayedProof,
  fits: (applications: readonly Application[]) => boolean,
): AppId[][] {
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  const equates = (group: readonly AppId[]) =>
    group.some((id) => apps.get(id)!.rule === 'metric.congruent-right-triangles') &&
    group.every((id) => restates(apps.get(id)!) || CONGRUENCE_COMPANIONS.has(apps.get(id)!.rule));
  let result = groups.map((group) => [...group]);
  const introductions = (group: readonly AppId[]) => group.reduce((sum, id) => sum + apps.get(id)!.introduces.length, 0);
  const members = result.filter(equates);
  let target = members[0];
  for (const source of members.slice(1)) {
    const joined = [...target, ...source];
    const next = result.filter((group) => group !== target && group !== source);
    next.splice(result.indexOf(target), 0, joined);
    if (introductions(joined) <= 1 && fits(joined.map((id) => apps.get(id)!)) && acyclicGroups(next, apps)) {
      result = next;
      target = joined;
    } else target = source;
  }
  return result;
}

/** Fold a technical nondegeneracy argument into the theorem consuming it, without dropping its evidence. */
export function foldGuardGroups(
  groups: readonly (readonly AppId[])[],
  proof: ReplayedProof,
  fits: (applications: readonly Application[]) => boolean,
): AppId[][] {
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  const order = new Map(proof.applications.map((app, at) => [app.id, at]));
  const guard = (app: Application) =>
    [
      'section.noncollinear',
      'section.nonparallel',
      'incidence.noncollinear-plane',
      'position.native-outside',
      'position.division-outside',
    ].includes(app.rule);
  const preparatory = (app: Application) => restates(app) || guard(app) || app.rule === 'section.native-face';
  let result = groups.map((group) => [...group]);
  for (let at = result.length - 1; at >= 0; at--) {
    const group = result[at];
    if (!group || !group.some((id) => guard(apps.get(id)!)) || !group.every((id) => preparatory(apps.get(id)!))) continue;
    const guards = new Set(group.filter((id) => guard(apps.get(id)!)));
    const consumers = result.filter(
      (other) => other !== group && other.some((id) => apps.get(id)!.premises.some((ref) => guards.has(ref.app))),
    );
    for (const consumer of consumers) {
      const joined = [...group, ...consumer].sort((a, b) => order.get(a)! - order.get(b)!);
      if (joined.flatMap((id) => apps.get(id)!.introduces).length > 1 || !fits(joined.map((id) => apps.get(id)!))) continue;
      const next = result.filter((other) => other !== group && other !== consumer);
      next.splice(Math.min(result.indexOf(group), result.indexOf(consumer)), 0, joined);
      if (!acyclicGroups(next, apps)) continue;
      result = next;
      break;
    }
  }
  return result;
}
