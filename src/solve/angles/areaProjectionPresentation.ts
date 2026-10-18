/** Complete semantic partition: each equal-height construction stays beside its right triangle. */
import type { Application, ReplayedProof } from '../claim/types';

export function areaProjectionArgument(proof: ReplayedProof): boolean {
  return proof.applications.find((app) => app.id === proof.root.app)?.rule === 'angle.area-projection';
}
export function areaProjectionGroups(
  applications: readonly Application[],
  rowCount: (applications: readonly Application[]) => number,
): string[][] {
  const assigned = new Set<string>(),
    groups: string[][] = [];
  const metrics = applications.filter((app) => app.binding.kind === 'metric.parallel-heights');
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
  const initial: Application[][] = [];
  for (const app of applications.filter((app) => !assigned.has(app.id))) {
    let group = initial.at(-1);
    if (
      !group ||
      app.rule === 'inverse.box-edge' ||
      group.some((member) => member.rule === 'inverse.box-edge') ||
      rowCount([...group, app]) > 9 ||
      group.flatMap((member) => member.introduces).length + app.introduces.length > 1
    ) {
      group = [];
      initial.push(group);
    }
    group.push(app);
  }
  return [...initial.map((group) => group.map((app) => app.id)), ...groups, ...later.map((app) => [app.id])];
}
