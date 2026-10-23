/** The base-altitude proof keeps regular-polygon constructions and calculations in separate school stages. */
import type { Application, ReplayedProof } from '../claim/types';
import { skewBlockProfile } from './renderPolicy';
import { teachingGroups } from './teachingGroups';

export function prismTeaching(proof: ReplayedProof): string[][] | null {
  const { archive, peek, stage, remaining } = teachingGroups(proof),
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
    // A square diagonal needs the foot of a perpendicular: its construction and the altitude computation are two stages,
    // so that the lengths of the triangle and its altitude each keep a note within the budget.
    const construction = proof.applications.filter((app) => app.rule === 'construction.foot-line');
    return [
      ...(construction.length ? [stage(construction), stage(proof.applications.filter((app) => app.rule === 'metric.pythagoras'))] : []),
      stage(proof.applications.filter((app) => app !== root)),
      remaining(),
    ].filter((group) => group.length);
  }
  const groups: string[][] = [];
  groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.centre')));
  groups.push(stage(proof.applications.filter((app) => app.rule === 'regular.radius')));
  for (const app of proof.applications.filter((app) => app.rule === 'regular.chord')) groups.push(stage([app]));
  const constructionApps = proof.applications.filter(
    (app) =>
      app.rule === 'construction.foot-line' ||
      app.rule.startsWith('incidence.') ||
      app.rule === 'definition.prism' ||
      app.rule === 'perpendicular.plane-direction',
  );
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const rows = (apps: readonly Application[]) =>
    skewBlockProfile(
      peek(apps).map((id) => byId.get(id)!),
      proof,
    );
  const lengthApps = proof.applications.filter((app) => app.rule === 'metric.foot-line-lengths');
  if (rows(constructionApps) <= 9) {
    groups.push(stage(constructionApps));
    // The measurements of the foot follow the length of the chord when both together exceed one block.
    if (rows(lengthApps) > 9) {
      const altitudes = proof.applications.filter((app) => app.rule === 'regular.side-altitude');
      if (rows(altitudes) <= 9) groups.push(stage(altitudes));
      else for (const altitude of altitudes) groups.push(stage([altitude]));
    }
    groups.push(stage(lengthApps));
  } else {
    // The foot's position is measured before the incidence facts that use it, and the lengths of the base come
    // first: a chord of the base, the foot construction and the two measurements are separate stages.
    for (const rules of [['regular.side-altitude'], ['construction.foot-line'], ['metric.foot-line-lengths']])
      groups.push(stage(proof.applications.filter((app) => rules.includes(app.rule))));
    groups.push(stage(constructionApps));
  }
  groups.push(remaining());
  return groups.filter((group) => group.length);
}
