/** Open tetrahedron base/height scheme with its complete triangle-area ancestry. */
import { compare, canonicalLine } from '../../claim/identity';
import type { ClaimPattern, PointId, Triple } from '../../claim/types';
import type { StructuralIndex } from '../structure/types';
import { techniqueObjects } from './objects';
import { tetrahedronBasePlanes } from '../tetrahedronVolumeGoalGraph';
import { TRIANGLE_AREA_TECHNIQUES, triangleAreaConstructionContext, type TriangleRole } from './triangleArea';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole, type TechniqueProposal, type GoalTechnique } from './types';
export interface VolumeRole extends TechniqueRole {
  readonly apex: PointId;
  readonly base: Triple;
  readonly foot: PointId;
  readonly area?: { readonly technique: GoalTechnique; readonly role: TechniqueRole };
}
export function* tetrahedronBaseHeightRoles(tetra: readonly PointId[], index: StructuralIndex): Iterable<VolumeRole> {
  const found: VolumeRole[] = [];
  for (const apex of tetra) {
    const base = tetra.filter((point) => point !== apex) as unknown as Triple;
    const foot = index.foot(apex, base);
    if (!foot || foot === apex) continue;
    // The base lies in a face or a base of the solid: a height onto a plane across the solid is another argument.
    const cycles = [...index.structure.faces, ...index.structure.rings.map((ring) => ring.cycle)];
    if (!cycles.some((cycle) => base.every((point) => cycle.includes(point)))) continue;
    found.push({ key: techniqueRoleKey(apex, foot), constructions: index.virtual.has(foot) ? 1 : 0, apex, base, foot });
  }
  // A foot that is given before a built one, then the order of the question.
  yield* found.sort((x, y) => x.constructions - y.constructions || compare(x.key, y.key));
}

export const tetrahedronVolumeBaseHeight = defineGoalTechnique<VolumeRole>({
  language: 'goal-graph',
  id: 'volume.tetra.base-height',
  goals: ['tetra-volume'],
  argument: 'geometry',
  *roles(goal, index) {
    if (goal.kind !== 'tetra-volume') return;
    const volumes = [...tetrahedronBaseHeightRoles(goal.tetra, index)];
    const areaRoles = function* (constructing: boolean): Iterable<VolumeRole> {
      for (const volume of volumes) {
        const height = techniqueObjects(index);
        height.point(volume.foot);
        const areaGoal = { kind: 'triangle-area' as const, triangle: volume.base };
        for (const technique of TRIANGLE_AREA_TECHNIQUES) {
          let read = 0;
          for (const role of technique.roles(areaGoal, index)) {
            if (read++ >= 8) break;
            const area = triangleAreaConstructionContext(index, role as TriangleRole).objects.auxiliaries;
            const addsConstruction = Object.keys(area).some((point) => !height.auxiliaries[point]);
            if (addsConstruction !== constructing) continue;
            yield {
              ...volume,
              key: techniqueRoleKey(volume.key, technique.id, role.key),
              constructions: Object.keys({ ...height.auxiliaries, ...area }).length,
              area: { technique, role },
            };
          }
        }
      }
    };
    // Allocate source-height and constructed-area families before formula siblings; limits still count every emitted role/world.
    const families = [volumes[Symbol.iterator](), areaRoles(true)[Symbol.iterator](), areaRoles(false)[Symbol.iterator]()];
    while (families.length)
      for (let at = 0; at < families.length;) {
        const next = families[at].next();
        if (next.done) families.splice(at, 1);
        else {
          yield next.value;
          at++;
        }
      }
  },
  propose(goal, role, index, work) {
    if (goal.kind !== 'tetra-volume') return null;
    const objects = techniqueObjects(index);
    Object.assign(objects.planes, tetrahedronBasePlanes(goal.tetra));
    const base = role.base.map((p) => objects.point(p)) as unknown as Triple;
    const foot = objects.point(role.foot),
      apex = objects.point(role.apex);
    const plane = objects.plane(base);
    const root: ClaimPattern = { kind: 'tetra-volume-sq', tetra: goal.tetra };
    const normal = { kind: 'line-perp-plane' as const, line: canonicalLine([apex, foot]), plane };
    const rows: TechniqueProposal['rows'][number][] = [
      {
        target: root,
        obligation: {
          binding: { kind: 'volume.base-height', tetra: [apex, ...base], apex, base, basePlane: plane, foot },
          premises: [
            { kind: 'triangle-area-sq', triangle: base },
            ...base.map((point) => ({ kind: 'in-plane' as const, point, plane })),
            { kind: 'in-plane', point: foot, plane },
            normal,
            { kind: 'length-sq', segment: canonicalLine([apex, foot]) },
          ],
          conditions: [],
        },
      },
    ];
    const normalGoals = [normal];
    const metricFrame = new Set([...base, apex, foot]);
    if (role.area) {
      const proposal = role.area.technique.propose({ kind: 'triangle-area', triangle: base }, role.area.role, index, work);
      if (!proposal) return null;
      Object.assign(objects.auxiliaries, proposal.auxiliaries);
      Object.assign(objects.planes, proposal.planes);
      rows.push(...proposal.rows);
      normalGoals.push(...(proposal.normalGoals ?? []));
      for (const point of proposal.metricFrame ?? []) metricFrame.add(point);
    }
    return { root, auxiliaries: objects.auxiliaries, planes: objects.planes, rows, normalGoals, metricFrame: [...metricFrame] };
  },
});
