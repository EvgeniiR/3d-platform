import { radSign, radSub, RAD_ONE } from '../../math/rad';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { radDiv } from '../../math/rad';
import { canonicalLine, stableKey } from './identity';
import { figureFaces } from './sectionTruth';
import { holds, resolvePoint } from './truth';
import type { ProofSnapshot, SourceAuthority } from './types';

/** Source roles classify paid introductions, never establish incidence or boundary evidence. */
export function goalCornerRoles(snapshot: ProofSnapshot, authority: SourceAuthority): ReadonlySet<string> {
  const roles = new Set<string>();
  if (!snapshot.section || !authority.goalCorner) return roles;
  if (
    !snapshot.figure ||
    !snapshot.admission?.question ||
    snapshot.admission.question.kind !== snapshot.section.kind ||
    !snapshot.planes[snapshot.section.plane]
  )
    throw new Error('Invalid section corner authority');
  const lineKey = (line: readonly [string, string]) => stableKey(canonicalLine(line));
  const edges = new Set(figureFaces(snapshot.figure).flatMap((face) => face.map((p, i) => lineKey([p, face[(i + 1) % face.length]]))));
  const slots = new Set<string>();
  for (const placement of snapshot.section.goalCorners) {
    const { point, edge } = placement,
      record = snapshot.points[point],
      role = authority.goalCorner(snapshot, point);
    if (
      !role ||
      edge.length !== 2 ||
      role.edge.length !== 2 ||
      role.plane !== snapshot.section.plane ||
      lineKey(role.edge) !== lineKey(edge) ||
      roles.has(point) ||
      slots.has(lineKey(edge)) ||
      !edges.has(lineKey(edge)) ||
      record?.origin !== 'auxiliary'
    )
      throw new Error('Invalid section corner role');
    const d = record.definition;
    const onCarrier = (line: readonly [string, string]) => lineKey(line) === lineKey(edge);
    const supported =
      d.kind === 'line-intersection'
        ? onCarrier(d.first) || onCarrier(d.second)
        : d.kind === 'parallel-intersection'
          ? onCarrier(d.carrier)
          : d.kind === 'division' || d.kind === 'midpoint'
            ? onCarrier([d.a, d.b])
            : false;
    if (!supported || !holds(snapshot, { kind: 'on-line', point, line: edge })) throw new Error('Invalid section corner construction');
    const p = resolvePoint(snapshot, point),
      a = resolvePoint(snapshot, edge[0]),
      b = resolvePoint(snapshot, edge[1]);
    const t = p && a && b ? radDiv(vDot(vSub(p, a), vSub(b, a)), vLenSq(vSub(b, a))) : null;
    if (!t || radSign(t) <= 0 || radSign(radSub(RAD_ONE, t)) <= 0) throw new Error('Section corner must be an edge interior');
    roles.add(point);
    slots.add(lineKey(edge));
  }
  // An undeclared point cannot acquire the exemption through a permissive hook.
  for (const point of Object.keys(snapshot.points))
    if (!roles.has(point) && authority.goalCorner(snapshot, point)) throw new Error('Undeclared section corner role');
  return roles;
}
