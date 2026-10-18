/** The base-altitude proof keeps regular-polygon constructions and calculations in separate school stages. */
import type { ReplayedProof } from '../claim/types';
import { teachingGroups } from './teachingGroups';

export function prismTeaching(proof: ReplayedProof): string[][] | null {
  const { archive, stage, remaining } = teachingGroups(proof),
    root = archive.get(proof.root.app);
  if (root?.binding.kind !== 'distance.lines-common-perpendicular' || !proof.applications.some((app) => app.rule === 'definition.prism'))
    return null;
  if (!proof.applications.some((app) => app.rule === 'metric.foot-line-lengths')) {
    if (proof.applications.some((app) => app.rule === 'regular.inscribed-right-angle')) {
      const groups = [stage(proof.applications.filter((app) => app.rule === 'regular.inscribed-right-angle'))];
      if (proof.applications.some((app) => app.rule === 'regular.chord')) {
        groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.centre')));
        groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.radius')));
        for (const app of proof.applications.filter((app) => app.rule === 'regular.chord')) groups.push(stage([app]));
        groups.push(remaining());
      } else groups.push(stage(proof.applications.filter((app) => app !== root)), remaining());
      return groups.filter((group) => group.length);
    }
    if (!proof.applications.some((app) => app.binding.kind === 'definition.regular-base' && app.binding.cycle.length === 4)) return null;
    return [stage(proof.applications.filter((app) => app !== root)), remaining()].filter((group) => group.length);
  }
  const groups: string[][] = [];
  groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.centre')));
  groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.radius')));
  for (const app of proof.applications.filter((app) => app.rule === 'regular.chord')) groups.push(stage([app]));
  groups.push(
    stage(
      proof.applications.filter(
        (app) =>
          app.rule === 'construction.foot-line' ||
          app.rule.startsWith('incidence.') ||
          app.rule === 'definition.prism' ||
          app.rule === 'perpendicular.plane-direction',
      ),
    ),
  );
  groups.push(stage(proof.applications.filter((app) => app.rule === 'metric.foot-line-lengths')));
  groups.push(remaining());
  return groups.filter((group) => group.length);
}
