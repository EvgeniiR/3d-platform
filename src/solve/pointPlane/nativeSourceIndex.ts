/** Role aliases over an already admitted native construction world never become asserted incidences. */
import { vEq } from '../../math/vec3';
import { planeId } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { LineRef, ProofSnapshot } from '../claim/types';
import { structuralIndex } from '../planning/structure';
import type { StructuralIndex } from '../planning/structure/types';
export function nativeSourceIndex(snapshot: ProofSnapshot): StructuralIndex {
  const index = structuralIndex(snapshot);
  const aliases = new Map<string, string>();
  for (const id of index.all) {
    if (snapshot.points[id]) continue;
    const position = index.position(id);
    if (!position) continue;
    const existing = Object.keys(snapshot.points).find((point) => {
      const at = resolvePoint(snapshot, point);
      return at && vEq(at, position);
    });
    if (existing) aliases.set(id, existing);
  }
  const point = (id: string) => aliases.get(index.canonical(id)) ?? index.canonical(id);
  const pair = (ends: LineRef) => ends.map(point) as unknown as LineRef;
  return {
    ...index,
    all: [...new Set(index.all.map(point))],
    virtual: new Map([...index.virtual].filter(([id]) => !snapshot.points[point(id)])),
    canonical: point,
    locate: (position) => {
      const found = index.locate(position);
      return found ? point(found) : null;
    },
    midpoint: (a, b) => {
      const found = index.midpoint(a, b);
      return found ? point(found) : null;
    },
    centre: (cycle) => {
      const found = index.centre(cycle);
      return found ? point(found) : null;
    },
    pointsIn: (plane) => [...new Set(index.pointsIn(plane).map(point))],
    onLine: (line) => [...new Set(index.onLine(line).map(point))],
    parallels: (line) => index.parallels(line).map(pair),
    equalSegments: (line) => index.equalSegments(line).map(pair),
    normals: (plane) => index.normals(plane).map((normal) => ({ line: pair(normal.line), foot: normal.foot ? point(normal.foot) : null })),
    foot(apex, plane) {
      const found = index.foot(apex, plane);
      if (found && snapshot.points[point(found)]) return point(found);
      const id = typeof plane === 'string' ? plane : planeId(plane);
      const existing =
        snapshot.planes[id] &&
        Object.keys(snapshot.points).find((foot) => holds(snapshot, { kind: 'foot-plane', point: apex, foot, plane: id }));
      return existing || (found ? point(found) : null);
    },
    footOnLine(apex, line) {
      const found = index.footOnLine(apex, line);
      if (found && snapshot.points[point(found)]) return point(found);
      return (
        Object.keys(snapshot.points).find((foot) => holds(snapshot, { kind: 'foot-line', point: apex, foot, line })) ??
        (found ? point(found) : null)
      );
    },
    rightAngles: (at) => index.rightAngles(at).map(([first, second]) => [pair(first), pair(second)]),
  };
}
