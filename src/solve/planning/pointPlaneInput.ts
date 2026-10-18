/** Plane-field admission preserves the authored roles required by each checked consumer. */
import { planeFromPoints } from '../../geometry/section';
import { radIsZero } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { givenPlane, planeOfSlot, planeRecordOf } from '../givenPlane';
import { authoredPlaneRecord } from '../claim/planes';
import { semanticPlaneId } from '../claim/identity';
import type { SolveInput } from '../types';

export function ordinaryPointPlaneInput(
  input: SolveInput,
  fields: readonly string[],
): SolveInput | 'plane-form' | 'point-mismatch' | 'geometry' {
  if (!fields.some((field) => input.planes?.[field] !== undefined)) return input;
  const planes = { ...input.planes };
  for (const field of fields) {
    if (planes[field] === undefined) continue;
    const given = planeOfSlot(input, field),
      points = input.slots[field] ?? [];
    if (typeof given === 'string' || given.form !== 'points' || given.through.length !== 3 || given.lines.length || given.parallelTo)
      return 'plane-form';
    if (
      points.length !== 3 ||
      new Set(points.map((point) => point.id)).size !== 3 ||
      !given.through.every((point) =>
        points.some((slot) => slot.id === point.id && slot.name === point.name && vEq(slot.position, point.position)),
      )
    )
      return 'point-mismatch';
    const plane = planeFromPoints(points[0].position, points[1].position, points[2].position);
    if (!plane) return 'geometry';
    if (
      vIsZero(given.plane.normal) ||
      !vIsZero(vCross(plane.normal, given.plane.normal)) ||
      !radIsZero(vDot(vSub(given.plane.point, plane.point), plane.normal))
    )
      return 'point-mismatch';
    delete planes[field];
  }
  return { ...input, planes };
}

/** Retain a relative plane's authored anchors and directions for a checked consumer. */
export function retainedPointPlane(input: SolveInput, field: string) {
  const given = planeOfSlot(input, field);
  if (typeof given === 'string') return null;
  // Reject mixed payloads before reconstructing the semantic reference. In particular,
  // a direction endpoint must never become another anchor through a malformed field.
  const validRoles =
    given.form === 'points'
      ? given.through.length === 3 && given.lines.length === 0 && given.parallelTo === null
      : given.form === 'parallel-line'
        ? given.through.length === 2 && given.lines.length === 1 && given.parallelTo === null
        : given.form === 'parallel-lines'
          ? given.through.length === 1 && given.lines.length === 2 && given.parallelTo === null
          : given.form === 'parallel-plane' && given.through.length === 1 && given.lines.length === 0 && given.parallelTo?.length === 3;
  if (!validRoles || given.lines.some((line) => line.length !== 2)) return null;
  const roles = [...given.through, ...given.lines.flat(), ...(given.parallelTo ?? [])];
  const ref = planeRecordOf(given),
    record = authoredPlaneRecord(ref);
  if (
    !record ||
    (input.slots[field] ?? []).length !== given.through.length ||
    !given.through.every((point, i) => {
      const slot = input.slots[field][i];
      return slot && point.id === slot.id && point.name === slot.name && vEq(point.position, slot.position);
    })
  )
    return null;
  const byId = new Map(roles.map((point) => [point.id, point]));
  if (roles.some((point) => point.name !== byId.get(point.id)!.name || !vEq(point.position, byId.get(point.id)!.position))) return null;
  const resolved = givenPlane(ref, byId);
  if (
    typeof resolved === 'string' ||
    vIsZero(given.plane.normal) ||
    !vIsZero(vCross(resolved.plane.normal, given.plane.normal)) ||
    !radIsZero(vDot(vSub(given.plane.point, resolved.plane.point), resolved.plane.normal))
  )
    return null;
  return { id: semanticPlaneId(record), record, points: roles };
}
