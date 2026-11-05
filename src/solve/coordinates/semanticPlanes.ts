/** Closed plane roles; display order and semantic operation roles remain distinct. */
import { planeRefKey, readPlaneRef, type PlaneDef, type PlaneRef } from '../../model/planeRef';
import { compare } from '../claim/identity';
import type { CoordinateEdge, CoordinatePlaneDefinition, CoordinateTarget } from './types';

export function coordinateDefinition(target: CoordinateTarget): CoordinatePlaneDefinition {
  return target.kind === 'section' ? { form: 'points', through: target.through } : target.definition;
}
export function coordinateDisplay(target: CoordinateTarget): PlaneRef {
  return target.kind === 'section' ? { refs: target.displayOrder } : target.display;
}
export function coordinatePlaneRoles(def: CoordinatePlaneDefinition): readonly string[] {
  switch (def.form) {
    case 'points':
      return def.through;
    case 'parallel-line':
      return [...new Set([...def.through, ...def.line])];
    case 'parallel-lines':
      return [...new Set([def.through, ...def.lines[0], ...def.lines[1]])];
    case 'parallel-plane':
      return [def.through, ...def.reference];
  }
}
export function coordinateDirections(def: CoordinatePlaneDefinition): readonly [CoordinateEdge, CoordinateEdge] {
  switch (def.form) {
    case 'points':
      return [
        [def.through[0], def.through[1]],
        [def.through[0], def.through[2]],
      ];
    case 'parallel-line':
      return [def.through, def.line];
    case 'parallel-lines':
      return def.lines;
    case 'parallel-plane':
      return [
        [def.reference[0], def.reference[1]],
        [def.reference[0], def.reference[2]],
      ];
  }
}
export function coordinateAnchor(def: CoordinatePlaneDefinition): string {
  return def.form === 'points' || def.form === 'parallel-line' ? def.through[0] : def.through;
}
export function coordinateModelPlane(def: CoordinatePlaneDefinition): PlaneDef {
  switch (def.form) {
    case 'points':
      return { form: 'points', points: def.through };
    case 'parallel-line':
      return { form: def.form, points: def.through, line: def.line };
    case 'parallel-lines':
      return { form: def.form, point: def.through, lines: def.lines };
    case 'parallel-plane':
      return { form: def.form, point: def.through, plane: def.reference };
  }
}
export function coordinateTarget(ref: PlaneRef): CoordinateTarget | null {
  const def = readPlaneRef(ref, { exactlyThree: true });
  if (typeof def === 'string') return null;
  if (def.form === 'points') {
    const [a, b, c] = def.points;
    const sorted = [a, b, c].sort(compare);
    return { kind: 'section', through: [sorted[0], sorted[1], sorted[2]], displayOrder: [a, b, c] };
  }
  if (def.form === 'perpendicular-line') return null;
  if (def.form === 'parallel-plane' && def.plane.length > 40) return null;
  // Semantic roles retain the first three reference points used to construct the normal.
  const definition: Exclude<CoordinatePlaneDefinition, { form: 'points' }> =
    def.form === 'parallel-line'
      ? { form: def.form, through: def.points, line: def.line }
      : def.form === 'parallel-lines'
        ? { form: def.form, through: def.point, lines: def.lines }
        : { form: def.form, through: def.point, reference: [def.plane[0], def.plane[1], def.plane[2], ...def.plane.slice(3)] };
  return { kind: 'section-defined', definition, display: ref };
}
export function coordinateCornerTarget(target: CoordinateTarget): readonly string[] | string {
  return target.kind === 'section' ? target.through : `${target.display.form}:${planeRefKey(target.display)}`;
}

/** Reuse only demanded authored identities; native endpoints are handled before this choice. */
export function coordinateAuthoredOrder(target: CoordinateTarget, ids: readonly string[]): readonly string[] {
  const preferred = coordinateDisplay(target).refs;
  return [...ids].sort((a, b) => {
    const ai = preferred.indexOf(a),
      bi = preferred.indexOf(b);
    return (ai < 0 ? Infinity : ai) - (bi < 0 ? Infinity : bi) || compare(a, b);
  });
}
