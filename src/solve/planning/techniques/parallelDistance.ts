import { normalSectionRoles, appendNormalSection, type NormalSectionRole } from './normalSectionDistance';
/** Equal distances along a parallel to the plane, composed with a proved foot or perpendicular section. */
import { compare, stableKey } from '../../claim/identity';
import { vParallel, vSub } from '../../../math/vec3';
import type { LineRef, PointId, Triple } from '../../claim/types';
import { canonicalLine } from '../../claim/identity';
const metricLine = (...ends: [string, string]) => canonicalLine(ends);
import { distanceScheme, on, member, contained, length } from './distanceSchemes';

import type { StructuralIndex } from '../structure/types';
import { byNaturalOrder, naturalRank, spanning } from './distanceSupport';
import { sectionRoles, type SectionRole } from './pointPlaneSection';
import { defineGoalTechnique, techniqueRoleKey, type TechniqueRole } from './types';

interface TransferRole extends TechniqueRole {
  readonly point: PointId;
  readonly other: PointId;
  readonly carrier: LineRef;
  readonly section?: SectionRole;
  readonly normalSection?: NormalSectionRole;
  readonly direct?: true;
  readonly foot?: PointId;
  readonly at?: PointId;
  readonly skew?: { readonly first: LineRef; readonly second: LineRef; readonly plane: Triple; readonly parallel: LineRef };
}

const rolePoints = (role: TransferRole): readonly string[] => [
  role.point,
  role.other,
  ...role.carrier,
  ...(role.section ? [...role.section.section, ...role.section.trace] : [role.foot!]),
];
const constructionCount = (role: TransferRole, index: StructuralIndex, extra: readonly string[] = []) =>
  new Set([...rolePoints(role), ...extra].filter((id) => index.virtual.has(index.canonical(id)))).size + (role.section ? 1 : 0);

/** Roles are proposed by exact geometry; parallelism and every distance premise remain theorem demands. */
function* transfers(point: PointId, plane: string | Triple, index: StructuralIndex): Generator<TransferRole> {
  const members = new Set(index.pointsIn(plane));
  if (members.has(point)) return;
  const ordered = [...members].sort(byNaturalOrder(index)),
    carriers = ordered.flatMap((a, i) => ordered.slice(i + 1).map((b) => metricLine(a, b))),
    origin = index.position(point);
  if (!origin) return;
  const found: (TransferRole & { readonly rank: readonly number[] })[] = [];
  for (const other of [...index.all].sort(byNaturalOrder(index))) {
    if (other === point || members.has(other) || !index.inside(other)) continue;
    const position = index.position(other);
    if (!position) continue;
    const direction = vSub(position, origin),
      carrier = carriers.find(([a, b]) => vParallel(direction, vSub(index.position(b)!, index.position(a)!)));
    if (!carrier) continue;
    const foot = index.foot(other, plane);
    const sections = [...sectionRoles(other, plane, index)];
    for (const section of [...(foot && foot !== other ? [undefined] : []), ...sections]) {
      const points = [point, other, ...carrier, ...(section ? [...section.section, ...section.trace] : foot ? [foot] : [])];
      const constructions = new Set(points.filter((id) => index.virtual.has(index.canonical(id)))).size + (section ? 1 : 0);
      found.push({
        key: techniqueRoleKey(point, other, ...carrier, ...(section ? [...section.section, ...section.trace] : ['foot'])),
        constructions,
        point,
        other,
        carrier,
        ...(section ? { section } : { foot: foot! }),
        rank: [constructions, naturalRank(index, other)],
      });
    }
  }
  found.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1] || compare(a.key, b.key));
  for (const role of found) {
    if (role.section)
      for (const normalSection of normalSectionRoles(index, plane, role.section))
        yield { ...role, key: techniqueRoleKey(role.key, normalSection.centre, normalSection.anchor), normalSection };
    yield role;
  }
}

export const parallelDistance = defineGoalTechnique<TransferRole>({
  language: 'goal-graph',
  id: 'distance.parallel-transfer',
  goals: ['distance-point-plane', 'angle', 'distance-lines'],
  argument: 'geometry',
  auxiliaryAllowance: 4,
  *roles(goal, index) {
    if (goal.kind === 'distance-point-plane') yield* transfers(goal.point, goal.plane, index);
    else if (goal.kind === 'angle' && goal.target.kind === 'line-plane') {
      const { line, plane } = goal.target,
        members = new Set(index.pointsIn(plane)),
        points = index.onLine(line);
      for (const at of points.filter((id) => members.has(id)))
        for (const point of points.filter((id) => !members.has(id)))
          for (const role of transfers(point, plane, index)) {
            if (role.normalSection)
              yield {
                ...role,
                key: techniqueRoleKey('direct', at, ...rolePoints(role)),
                at,
                direct: true,
                constructions: constructionCount(role, index, [at]),
              };
            yield { ...role, key: techniqueRoleKey(at, ...rolePoints(role)), at, constructions: constructionCount(role, index, [at]) };
          }
    } else if (goal.kind === 'distance-lines') {
      // A plane through one line and a parallel to the other reduces their distance to a point-plane distance.
      const seen = new Set<string>();
      for (const [first, second] of [
        [goal.first, goal.second],
        [goal.second, goal.first],
      ] as const)
        for (const parallel of index.parallels(second)) {
          const at = parallel.find((point) => first.includes(point));
          if (!at) continue;
          const third = parallel.find((point) => point !== at)!;
          if (!spanning(index, first[0], first[1], third)) continue;
          const plane: Triple = [first[0], first[1], third],
            signature = stableKey([first, second, index.pointsIn(plane)]);
          if (seen.has(signature)) continue;
          seen.add(signature);
          for (const point of second)
            for (const role of transfers(point, plane, index))
              yield {
                ...role,
                key: techniqueRoleKey(...plane, ...second, ...rolePoints(role)),
                constructions: constructionCount(role, index, [...plane, ...parallel]),
                skew: { first, second, plane, parallel },
              };
        }
    }
  },
  propose(goal, role, index, work) {
    const s = distanceScheme(index, work),
      point = s.objects.point(role.point),
      other = role.other;
    const plane = role.skew
      ? s.objects.plane(role.skew.plane)
      : goal.kind === 'distance-point-plane'
        ? goal.plane
        : goal.kind === 'angle' && goal.target.kind === 'line-plane'
          ? goal.target.plane
          : null;
    if (!plane) return null;
    role.carrier.forEach((p) => s.objects.point(p));
    const carrier = role.carrier,
      connector = metricLine(point, other);
    if (!role.direct) {
      s.objects.point(other);
      s.parallel(connector, carrier);
    }
    const direct =
      role.direct && role.section && role.normalSection
        ? appendNormalSection(s, index, point, plane, role.section, role.normalSection)
        : null;
    if (role.direct && !direct) return null;
    const measured =
      direct ??
      (role.section
        ? role.normalSection
          ? appendNormalSection(s, index, other, plane, role.section, role.normalSection)
          : s.sectionDistance(other, plane, role.section)
        : s.footDistance(other, plane, role.foot));
    if (!measured) return null;
    const distance = { kind: 'distance-sq' as const, point, plane };
    s.nativeDistance(point, plane);
    if (!direct) {
      const equality = { kind: 'equal-plane-distances' as const, first: point, second: other, plane };
      for (const relation of s.parallelEvidence(connector, carrier))
        s.add(equality, { kind: 'distance.parallel-line', point, other, line: connector, carrier, plane }, [
          ...connector.map((p) => on(p, connector)),
          relation,
          contained(carrier, plane),
        ]);
      s.add(distance, { kind: 'distance.equal-transfer', point, other, plane }, [equality, measured.target]);
    }
    if (goal.kind === 'distance-point-plane') return s.finish(distance);
    if (goal.kind === 'angle' && goal.target.kind === 'line-plane' && role.at) {
      const at = s.objects.point(role.at),
        line = metricLine(...goal.target.line),
        root = { kind: 'angle' as const, target: goal.target };
      s.segments.push(metricLine(at, point));
      s.add(root, { kind: 'angle.line-plane-distance', line, plane, at, far: point }, [
        member(at, plane),
        on(at, line),
        on(point, line),
        distance,
        length(at, point),
      ]);
      return s.finish(root);
    }
    if (goal.kind !== 'distance-lines' || !role.skew) return null;
    const { first, second, parallel } = role.skew,
      triangle = role.skew.plane;
    s.parallel(second, parallel);
    const notParallel = { kind: 'not-parallel-directions' as const, first, second: parallel };
    s.add(notParallel, { kind: 'section.nonparallel', first, second: parallel, triangle }, [{ kind: 'noncollinear', triangle }]);
    const root = { kind: 'distance-between-lines-sq' as const, first: goal.first, second: goal.second };
    for (const relation of s.parallelEvidence(second, parallel))
      s.add(root, { kind: 'distance.lines-plane', first, second, plane, carrier: parallel, point }, [
        contained(first, plane),
        contained(parallel, plane),
        relation,
        on(point, second),
        notParallel,
        distance,
      ]);
    return s.finish(root);
  },
});
