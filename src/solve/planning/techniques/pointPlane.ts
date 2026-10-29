import { normalSectionRoles, appendNormalSection, type NormalSectionRole } from './normalSectionDistance';
/** Feet and perpendicular sections are alternative open distance schemes. */
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';
import { distanceScheme } from './distanceSchemes';
import { sectionRoles, type SectionRole } from './pointPlaneSection';
interface Role extends TechniqueRole {
  readonly foot?: string;
  readonly section?: SectionRole;
  readonly normalSection?: NormalSectionRole;
}
export const pointPlane = defineGoalTechnique<Role>({
  language: 'goal-graph',
  id: 'distance.point-plane',
  goals: ['distance-point-plane'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'distance-point-plane') return;
    const foot = index.foot(goal.point, goal.plane);
    if (foot && foot !== goal.point)
      yield { key: techniqueRoleKey(goal.point, foot), constructions: index.virtual.has(foot) ? 1 : 0, foot };
    for (const section of sectionRoles(goal.point, goal.plane, index)) {
      for (const normalSection of normalSectionRoles(index, goal.plane, section))
        yield { key: techniqueRoleKey(goal.point, normalSection.centre, ...section.trace), constructions: 2, section, normalSection };
      yield { key: techniqueRoleKey(goal.point, ...section.section, ...section.trace), constructions: 1, section };
    }
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'distance-point-plane') return null;
    const s = distanceScheme(index, work);
    const result = role.section
      ? role.normalSection
        ? appendNormalSection(s, index, goal.point, goal.plane, role.section, role.normalSection)
        : s.sectionDistance(goal.point, goal.plane, role.section)
      : s.footDistance(goal.point, goal.plane, role.foot);
    return result ? s.finish(result.target) : null;
  },
});
