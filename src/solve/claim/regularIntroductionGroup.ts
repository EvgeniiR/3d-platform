/** A regular polygon's centre and side midpoint form one retained radius construction. */
import { factKey } from './identity';
import type { Application, AppId, ProofSnapshot } from './types';

export function regularRadiusIntroductionGroup(
  snapshot: ProofSnapshot,
  applications: readonly Application[],
  ancestry: ReadonlyMap<AppId, ReadonlySet<AppId>>,
): boolean {
  const introduced = applications.flatMap((app) => app.introduces);
  if (introduced.length !== 2 || new Set(introduced).size !== 2) return false;
  for (const radius of applications) {
    const binding = radius.binding;
    if (
      radius.rule !== 'regular.radius' ||
      binding.kind !== 'regular.radius' ||
      ![3, 4].includes(binding.cycle.length) ||
      !binding.sideMidpoint ||
      binding.centre === binding.sideMidpoint ||
      !introduced.includes(binding.centre) ||
      !introduced.includes(binding.sideMidpoint)
    )
      continue;
    const parents = ancestry.get(radius.id);
    const owners = applications.filter((app) => app.introduces.length);
    if (
      !owners.every(
        (app) =>
          parents?.has(app.id) &&
          (app.binding.kind === 'construction.midpoint' || app.binding.kind === 'construction.division') &&
          ['midpoint', 'division'].includes(snapshot.points[app.introduces[0]]?.definition.kind ?? ''),
      )
    )
      continue;
    const centreClaim = factKey({ kind: 'polygon-centre', point: binding.centre, cycle: binding.cycle });
    const centre = applications.find(
      (app) =>
        app.rule === 'regular.centre' &&
        app.binding.kind === 'regular.centre' &&
        app.binding.centre === binding.centre &&
        factKey({ kind: 'polygon-centre', point: app.binding.centre, cycle: app.binding.cycle }) === centreClaim &&
        app.outputs.some((claim) => factKey(claim) === centreClaim) &&
        parents?.has(app.id),
    );
    if (centre) return true;
  }
  return false;
}
