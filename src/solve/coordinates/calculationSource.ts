/** Original model definitions authenticate coordinate operands; display names and unused helpers do not identify the mathematics. */
import { computeFigure, toSolvePoints } from '../../model/figure';
import { resolveScene } from '../../model/resolveScene';
import { definitionRefs } from '../../model/definitions';
import { vEq } from '../../math/vec3';
import { immutable, stableKey } from '../claim/identity';
import { renderFingerprint } from '../claim/renderGraph';
import { givenPlane, planeOfSlot, planeRecordOf } from '../givenPlane';
import type { GivenPlane, Pt, SolveInput, TaskKind } from '../types';
import type { CalculationSource } from './calculationTypes';

export function prepareCalculationSource(kind: TaskKind, input: SolveInput): CalculationSource {
  if (Object.keys(input.unresolved ?? {}).length) throw Error('Invalid coordinate source');
  if (input.curriculum || (input.method !== undefined && input.method !== 'coordinate'))
    throw Error('Unsupported coordinate method context');
  const scene = input.scene ? structuredClone(input.scene) : undefined;
  if (
    scene &&
    (new Set(scene.points.map((point) => point.id)).size !== scene.points.length ||
      scene.points.filter((point) => point.role === 'vertex').length > 40)
  )
    throw Error('Invalid coordinate definition arena');
  const resolved = scene && resolveScene(scene),
    figure = scene && resolved && computeFigure(scene, resolved);
  const available = figure ? toSolvePoints(figure) : [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  const points: Record<string, Pt> = Object.create(null);
  for (const point of available) {
    if (points[point.id] && (!vEq(points[point.id].position, point.position) || points[point.id].name !== point.name))
      throw Error('Conflicting coordinate object');
    points[point.id] = structuredClone(point);
  }
  const check = (point: Pt) => {
    const actual = points[point.id];
    if (!actual || actual.name !== point.name || !vEq(actual.position, point.position))
      throw Error('Coordinate operand does not match its original definition');
  };
  [...(input.allPoints ?? []), ...Object.values(input.slots).flat()].forEach(check);
  const slots = Object.fromEntries(Object.entries(input.slots).map(([slot, entries]) => [slot, entries.map((point) => point.id)]));
  const planes: Record<string, GivenPlane> = Object.create(null);
  for (const key of new Set([...Object.keys(input.planes ?? {}), ...Object.keys(input.slots).filter((slot) => slot.startsWith('plane'))])) {
    const proposed = planeOfSlot(input, key);
    if (typeof proposed === 'string') continue;
    [...proposed.through, ...proposed.lines.flat(), ...(proposed.parallelTo ?? [])].forEach(check);
    const checked = givenPlane(planeRecordOf(proposed), new Map(Object.entries(points)));
    if (typeof checked === 'string' || stableKey(checked.plane) !== stableKey(proposed.plane)) throw Error('Invalid coordinate plane');
    planes[key] = structuredClone(checked);
  }
  const faces =
    figure?.faces.map((face) => face.ids) ??
    (input.faces ?? []).map((face) =>
      face.map((position) => {
        const point = available.find((point) => vEq(point.position, position));
        if (!point) throw Error('A coordinate surface vertex has no original source object');
        return point.id;
      }),
    );
  if (
    input.faces &&
    figure &&
    stableKey(input.faces.map((face) => face.map((position) => stableKey(position)).sort()).sort()) !==
      stableKey(figure.faces.map((face) => face.positions.map((position) => stableKey(position)).sort()).sort())
  )
    throw Error('Coordinate surface changed');
  const used = new Set([
    ...Object.values(slots).flat(),
    ...Object.values(planes).flatMap((plane) =>
      [...plane.through, ...plane.lines.flat(), ...(plane.parallelTo ?? [])].map((point) => point.id),
    ),
    ...faces.flat(),
  ]);
  const records = new Map(scene?.points.map((point) => [point.id, point]));
  const visit = (id: string) => {
    const record = records.get(id);
    if (!record) return;
    for (const parent of definitionRefs(record.def))
      if (!used.has(parent)) {
        used.add(parent);
        visit(parent);
      }
  };
  [...used].forEach(visit);
  const identity = {
    kind,
    slots,
    planes: Object.fromEntries(
      Object.entries(planes).map(([key, plane]) => [
        key,
        {
          form: plane.form,
          through: plane.through.map((point) => point.id),
          lines: plane.lines.map((line) => line.map((point) => point.id)),
          parallelTo: plane.parallelTo?.map((point) => point.id) ?? null,
        },
      ]),
    ),
    faces,
    targets: input.targets ?? {},
    targetSlots: input.targetSlots ?? {},
    template: scene?.template ?? null,
    points: Object.fromEntries([...used].sort().map((id) => [id, records.get(id)?.def ?? points[id]?.position])),
  };
  return immutable({
    profile: 'exact-coordinate-source-v1',
    kind,
    ...(scene ? { scene } : {}),
    points,
    slots,
    planes,
    faces,
    targets: input.targets ?? {},
    targetSlots: input.targetSlots ?? {},
    fingerprint: `cc1:${renderFingerprint(stableKey(identity))}`,
  });
}
