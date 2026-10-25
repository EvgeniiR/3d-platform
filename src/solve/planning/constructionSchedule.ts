/** Competition scheduling reflects requested mathematics and finite enumeration work, never recipe names. */
import type { RuleDemand } from './demandTypes';

export function constructionSchedule(recipe: { readonly demands: readonly RuleDemand[] }) {
  const kinds = new Set(recipe.demands.map((demand) => demand.binding.kind));
  const techniques: readonly RuleDemand['binding']['kind'][] = [
    'distance.lines-volume',
    'distance.lines-common-perpendicular',
    'distance.lines-plane',
    'distance.lines-parallel',
    'angle.area-projection',
    'angle.linear-dihedral',
    'angle.line-plane-distance',
    'angle.line-plane-projection',
    'volume.trirectangular',
    'volume.base-height',
    'area.base-altitude',
    'area.right-triangle',
    'area.heron',
    'distance.from-volume',
    'distance.to-line',
    'distance.perpendicular',
  ];
  const technique = techniques.find((kind) => kinds.has(kind));
  return {
    searchClass:
      technique === 'distance.lines-common-perpendicular'
        ? `${technique}/${
            kinds.has('metric.foot-line-lengths')
              ? 'foot-line-metric'
              : kinds.has('perpendicular.two-directions') || kinds.has('perpendicular.plane-direction')
                ? 'two-directions'
                : 'native-normal'
          }`
        : technique === 'angle.linear-dihedral' && kinds.has('perpendicular.three')
          ? `${technique}/three-perpendiculars`
          : (technique ?? 'school-inference'),
    // Role-witness variants of one construction share the requested theorems, so they form one approach
    // and cannot crowd out a recipe that argues through different theorems.
    ...(kinds.size ? { searchApproach: [...kinds].sort().join('+') } : {}),
    searchPriority: recipe.demands.reduce((work, demand) => work + 1 + demand.facts.length, 0),
  };
}
