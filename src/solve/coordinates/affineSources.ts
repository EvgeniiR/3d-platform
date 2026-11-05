/** Only demanded authored affine definitions enter the coordinate premise closure. */
import { parseExact } from '../../math/parse';
import { radFromRat } from '../../math/rad';
import { rat, ratAdd, ratDiv } from '../../math/rational';
import { vAdd, vEq, vScale, vSub } from '../../math/vec3';
import { parseRatioParts } from '../../model/definitions';
import type { resolveScene } from '../../model/resolveScene';
import type { Scene } from '../../model/types';
import type { CoordinateBudget } from './budget';
import { CoordinateLimitError } from './budget';
import { coordinateDefinition, coordinatePlaneRoles } from './semanticPlanes';
import type { CoordinateDivision, CoordinateSource } from './types';

export class OutsideCoordinateSlice extends Error {}
export function coordinateAffineClosure(
  scene: Scene,
  native: CoordinateSource['points'],
  demanded: readonly string[],
  resolved: ReturnType<typeof resolveScene>,
  budget?: CoordinateBudget,
): { points: CoordinateSource['points']; divisions: Readonly<Record<string, CoordinateDivision>> } {
  const points = { ...native },
    divisions: Record<string, CoordinateDivision> = {};
  const visiting = new Set<string>(),
    records = new Map(scene.points.map((p) => [p.id, p]));
  const visit = (id: string, depth: number): void => {
    budget?.spend(1);
    if (depth > 64) throw new CoordinateLimitError('depth');
    budget?.bound('depth', depth);
    if (points[id]) return;
    if (visiting.has(id)) throw new Error('Cyclic authored definition');
    const record = records.get(id);
    if (!record) throw new Error('Missing authored definition');
    const def = record.def;
    if (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line') throw new OutsideCoordinateSlice();
    // Frame references never reach the solver: solverFrameView (D-069).
    if (def.kind === 'on-line' && def.axis !== undefined) throw new OutsideCoordinateSlice();
    visiting.add(id);
    visit(def.a, depth + 1);
    visit(def.b, depth + 1);
    let share;
    let ratio: CoordinateDivision['ratio'];
    if (def.kind === 'midpoint') share = radFromRat(rat(1n, 2n));
    else if (def.kind === 'on-line') share = parseExact(def.t);
    else {
      const parts = parseRatioParts(def.m, def.n);
      if (!parts.m.ok || !parts.n.ok || parts.bothZero) throw new Error('Invalid ratio');
      ratio = { m: radFromRat(parts.m.value), n: radFromRat(parts.n.value) };
      budget?.spend(2);
      share = radFromRat(ratDiv(parts.m.value, ratAdd(parts.m.value, parts.n.value)));
    }
    budget?.spend(9);
    const position = vAdd(points[def.a].position, vScale(vSub(points[def.b].position, points[def.a].position), share));
    const actual = resolved.byId.get(id)?.position;
    if (!actual || !vEq(actual, position)) throw new Error('Unresolved authored position');
    points[id] = { name: record.name, position };
    divisions[id] = { point: id, name: record.name, from: def.a, to: def.b, definition: def.kind, share, ...(ratio ? { ratio } : {}) };
    visiting.delete(id);
  };
  demanded.forEach((id) => visit(id, 1));
  return { points, divisions };
}

/** The exact charge of the closure walk, reserved before an independent replay rebuild. */
export function coordinateSourceValidationWork(source: CoordinateSource): number {
  const roles = coordinatePlaneRoles(coordinateDefinition(source.target));
  return roles.length + Object.values(source.divisions ?? {}).reduce((sum, d) => sum + 11 + (d.definition === 'ratio' ? 2 : 0), 0);
}
