import { readPlaneRef, type PlaneRef } from '../../model/planeRef';
import type { LineRef, PlaneId, PlaneRecord, PointId, ProofSnapshot, Triple } from './types';

type PlaneRegistry = Pick<ProofSnapshot, 'planes'>;
/** The retained semantic reference; direction witnesses are not asserted plane members. */
export function planeReference(record: PlaneRecord): Readonly<PlaneRef> {
  if ('triple' in record) return { refs: record.displayOrder ?? record.triple };
  const def = record.definition;
  switch (def.form) {
    case 'parallel-line':
      return { form: def.form, refs: [...def.points, ...def.line] };
    case 'parallel-lines':
      return { form: def.form, refs: [def.point, ...def.lines[0], ...def.lines[1]] };
    case 'parallel-plane':
      return { form: def.form, refs: [def.point, ...def.reference] };
  }
}
export function planeDependencies(snapshot: PlaneRegistry, id: PlaneId): readonly PointId[] {
  const record = snapshot.planes[id];
  return record ? planeReference(record).refs : [];
}
export function planeAnchors(snapshot: PlaneRegistry, id: PlaneId): readonly PointId[] {
  const record = snapshot.planes[id];
  if (!record) return [];
  if ('triple' in record) return record.triple;
  return record.definition.form === 'parallel-line' ? record.definition.points : [record.definition.point];
}
export function planeTriple(snapshot: PlaneRegistry, id: PlaneId): Triple | null {
  const record = snapshot.planes[id];
  return record && 'triple' in record ? record.triple : null;
}
/** Two sides of the defining triangle of a through-points plane meet at its common vertex. */
export function usesDefiningTriangle(snapshot: PlaneRegistry, id: PlaneId, lines: readonly [LineRef, LineRef]): boolean {
  const triple = planeTriple(snapshot, id);
  const points = new Set(lines.flat());
  return !!triple && points.size === 3 && triple.every((point) => points.has(point));
}
/** Existing consumers explicitly require the through-points capability. Never invent a basis. */
export function requirePlaneTriple(snapshot: PlaneRegistry, id: PlaneId): Triple {
  const triple = planeTriple(snapshot, id);
  if (!triple) throw new Error('A through-points plane is required');
  return triple;
}
/** Reject mixed forms and undeclared payloads before any relative-plane admission. */
export function validPlaneRecord(record: PlaneRecord): boolean {
  const keys = (value: object, allowed: readonly string[]) => Object.keys(value).every((key) => allowed.includes(key));
  const tuple = (value: readonly string[], size: number) =>
    Array.isArray(value) && value.length === size && value.every((id) => typeof id === 'string') && new Set(value).size === size;
  if ('triple' in record)
    return (
      keys(record, ['triple', 'displayOrder']) &&
      tuple(record.triple, 3) &&
      (record.displayOrder === undefined ||
        (tuple(record.displayOrder, 3) && record.displayOrder.every((id) => record.triple.includes(id))))
    );
  if (!keys(record, ['definition']) || !record.definition) return false;
  const d = record.definition;
  switch (d.form) {
    case 'parallel-line':
      return keys(d, ['form', 'points', 'line']) && tuple(d.points, 2) && tuple(d.line, 2);
    case 'parallel-lines':
      return (
        keys(d, ['form', 'point', 'lines']) &&
        typeof d.point === 'string' &&
        Array.isArray(d.lines) &&
        d.lines.length === 2 &&
        d.lines.every((line) => tuple(line, 2))
      );
    case 'parallel-plane':
      return keys(d, ['form', 'point', 'reference']) && typeof d.point === 'string' && tuple(d.reference, 3);
    default:
      return false;
  }
}

/**
 * The points of `base` in the order the plane through them is named in the solution (the order the
 * statement writes it), so that a base is spelled as its plane is, whichever way a rule listed it.
 * `base` itself when the plane has no written order or is not made of exactly these points.
 */
export function planeWritingOrder(snapshot: PlaneRegistry, id: PlaneId, base: Triple): Triple {
  const record = snapshot.planes[id];
  if (!record || !('triple' in record)) return base;
  const written = record.displayOrder ?? record.triple;
  return written.length === base.length && base.every((point) => written.includes(point)) ? written : base;
}

/** The order in which the solution names the plane through exactly these points, or `ids` when no plane of the proof is written through them. */
export function writtenOrderOf<T extends readonly PointId[]>(snapshot: PlaneRegistry, ids: T): T | Triple {
  for (const record of Object.values(snapshot.planes)) {
    if (!('triple' in record)) continue;
    const written = record.displayOrder ?? record.triple;
    if (written.length === ids.length && ids.every((point) => written.includes(point))) return written;
  }
  return ids;
}

/** Preserve original anchors and direction roles; no coordinate-derived basis is admitted. */
export function authoredPlaneRecord(ref: Readonly<PlaneRef>): PlaneRecord | null {
  const def = readPlaneRef(ref, { exactlyThree: true });
  if (typeof def === 'string') return null;
  switch (def.form) {
    case 'points':
      return { triple: def.points as Triple };
    case 'parallel-line':
      return { definition: def };
    case 'parallel-lines':
      return { definition: def };
    case 'parallel-plane':
      return def.plane.length === 3 ? { definition: { form: def.form, point: def.point, reference: def.plane as Triple } } : null;
    case 'perpendicular-line':
      return null;
  }
}
