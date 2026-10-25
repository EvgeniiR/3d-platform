/**
 * `volume.tetra.base-height`: V = ⅓·S·h for a tetrahedron one of whose vertices has a known foot on the plane of the opposite
 * face. The foot is a point of the structural index (the apex over the centre, a vertex over a vertex), the base area is the
 * area of the triangle by the cheapest school argument, and the height is the segment from the apex to the foot.
 */
import { compare } from '../../claim/identity';
import type { PointId, Triple } from '../../claim/types';
import { lengthDemand, metricLine, type MetricSpine } from '../metricDemands';
import { registeredTriangle } from '../../measures/recipes';
import { ensureMember } from '../schoolConstructions';
import type { StructuralIndex } from '../structure/types';
import { appendTriangleArea } from './triangleArea';
import { defineTechnique, techniqueRoleKey, type TechniqueRole } from './types';

interface VolumeRole extends TechniqueRole {
  readonly apex: PointId;
  readonly base: Triple;
  readonly foot: PointId;
}

function* volumeRoles(tetra: readonly PointId[], index: StructuralIndex): Iterable<VolumeRole> {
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

export const tetrahedronVolumeBaseHeight = defineTechnique<VolumeRole>({
  id: 'volume.tetra.base-height',
  goals: ['tetra-volume'],
  argument: 'geometry',
  roles: (goal, index) => (goal.kind === 'tetra-volume' ? volumeRoles(goal.tetra, index) : []),
  build(goal, role, s) {
    if (goal.kind !== 'tetra-volume') return false;
    const base = registeredTriangle(s, role.base);
    // The plane of the base is named by the base itself; where the figure's own face holds the base, that face names it instead.
    const face = [...s.structure.faces, ...s.structure.rings.map((entry) => entry.cycle)].find((cycle) => base.every((point) => cycle.includes(point)));
    const names = [base, ...(face ? [[face[0], face[1], face[2]] as Triple] : [])];
    // The base names its own plane, as the board does, unless the face saves more than a theorem.
    const costs = names.map((name) => s.probe((t) => appendVolume(t, role, base, t.carrier(name))));
    const order = costs
      .flatMap((found, at) => (found.value ? [{ at, cost: found.cost + (at === 0 ? 0 : 1) }] : []))
      .sort((x, y) => x.cost - y.cost || x.at - y.at);
    return order.some(({ at }) => s.commit((t) => appendVolume(t, role, base, t.carrier(names[at]))));
  },
});

function appendVolume(s: MetricSpine, role: VolumeRole, base: Triple, plane: ReturnType<MetricSpine['carrier']>): boolean {
  const foot = s.foot(role.apex, plane);
  if (!foot || foot === role.apex || foot !== role.foot && foot !== s.indexPoint(role.foot)) return false;
  if (![...base, foot].every((point) => ensureMember(s, point, plane))) return false;
  if (!appendTriangleArea(s, base) || !s.ensureLength(role.apex, foot)) return false;
  s.add({ kind: 'volume.base-height', tetra: [role.apex, ...base], apex: role.apex, base, basePlane: plane, foot }, [
    { kind: 'triangle-area-sq', triangle: base },
    ...base.map((point) => ({ kind: 'in-plane' as const, point, plane })),
    { kind: 'in-plane', point: foot, plane },
    { kind: 'line-perp-plane', line: metricLine(role.apex, foot), plane },
    lengthDemand(role.apex, foot),
  ]);
  return true;
}
