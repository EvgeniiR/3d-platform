/** Complete semantic partition: each equal-height construction stays beside its right triangle. */
import type { Application, ReplayedProof } from '../claim/types';
import { noteEstimate } from '../planning/techniques/presentations/stepFit';
import { NOTE_BUDGET } from '../types';
import { STEP_ROW_LIMIT } from '../claim/stepRows';

export function areaProjectionArgument(proof: ReplayedProof): boolean {
  return proof.applications.find((app) => app.id === proof.root.app)?.rule === 'angle.area-projection';
}
export function areaProjectionGroups(
  applications: readonly Application[],
  rowCount: (applications: readonly Application[]) => number,
): string[][] {
  const assigned = new Set<string>(),
    groups: string[][] = [];
  const metrics = applications.filter((app) => {
    const b = app.binding;
    if (b.kind !== 'metric.parallel-heights') return false;
    // An equality of existing points at the same height is ordinary side-length support.
    // A helper introduced by this proof still owns its explicit construction event.
    return b.helper !== b.second || app.introduces.length > 0 || applications.some((parent) => parent.introduces.includes(b.helper));
  });
  for (const metric of metrics) {
    const b = metric.binding;
    if (b.kind !== 'metric.parallel-heights') continue;
    const construction = applications.find((app) => app.binding.kind === 'construction.division' && app.binding.point === b.helper);
    const group = [...(construction && !assigned.has(construction.id) ? [construction.id] : []), metric.id];
    group.forEach((id) => assigned.add(id));
    groups.push(group);
  }
  const later = applications.filter((app) => app.rule.startsWith('area.') || app.rule === 'angle.area-projection');
  later.forEach((app) => assigned.add(app.id));
  const remaining = applications.filter((app) => !assigned.has(app.id));
  const support = new Set<string>();
  for (const app of remaining)
    if (
      (app.rule === 'source.admit' ||
        app.rule.startsWith('definition.') ||
        app.rule.startsWith('incidence.') ||
        app.rule === 'projection.foot-plane') &&
      app.premises.every((ref) => support.has(ref.app))
    )
      support.add(app.id);
  // Establish the projection's independent source facts together before its metric
  // calculations; extracted application order must not strand one foot in its own step.
  const ordered = [...remaining.filter((app) => support.has(app.id)), ...remaining.filter((app) => !support.has(app.id))];
  const initial: Application[][] = [];
  for (const app of ordered) {
    let group = initial.at(-1);
    if (
      !group ||
      app.rule === 'inverse.box-edge' ||
      group.some((member) => member.rule === 'inverse.box-edge') ||
      rowCount([...group, app]) > STEP_ROW_LIMIT ||
      noteEstimate([...group, app]) > NOTE_BUDGET ||
      group.flatMap((member) => member.introduces).length + app.introduces.length > 1
    ) {
      group = [];
      initial.push(group);
    }
    group.push(app);
  }
  return [...initial.map((group) => group.map((app) => app.id)), ...groups, ...later.map((app) => [app.id])];
}
