import { tr } from '../i18n/messages';
import { vMid, vParallel, type V3 } from '../math/vec3';
import { sameDefinition } from '../model/definitions';
import { dihedralDirection, dihedralTip } from '../model/dihedral';
import { newMarkId, sceneMarks } from '../model/markDefinition';
import { NO_COORDINATES, placePoint, pointStandingAt, positionOf } from '../model/parallelPlans';
import { resolveScene } from '../model/resolveScene';
import { pointName } from '../model/sceneNames';
import { canonicalEdgeKey, updateMark, withMark } from '../model/sceneObjects';
import type { PointDef, ResolvedScene, Scene } from '../model/types';
import { planAngleMark } from './markConstructions';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';

export interface DihedralRequest {
  edge: readonly [string, string];
  /** Null asks for the exact midpoint of the edge. */
  vertex: string | null;
  witnesses: readonly [string, string];
}

export const dihedralTitle = tr('Линейный угол двугранного угла');
export const dihedralSubmit = tr('Построить линейный угол');
export const dihedralWitnessLabel = (index: number) => (index === 0 ? tr('Точка первой полуплоскости') : tr('Точка второй полуплоскости'));

type Arm = Extract<PointDef, { kind: 'dihedral-arm' }>;

function placeArm(scene: Scene, resolved: ResolvedScene, def: Omit<Arm, 'divisor'>, vertex: V3, direction: V3) {
  // Reuse the same dependent construction even if a formerly occupied point on its ray has moved.
  const existing = scene.points.find(
    ({ def: candidate }) => candidate.kind === 'dihedral-arm' && sameDefinition(candidate, { ...def, divisor: candidate.divisor }),
  );
  let divisor = 2;
  if (existing?.def.kind === 'dihedral-arm') divisor = existing.def.divisor;
  else {
    // Prefer half the witness's perpendicular distance to the edge.
    // Shorten the arm if a point already stands there (D-039).
    while (pointStandingAt(scene, resolved, dihedralTip(vertex, direction, divisor))) divisor++;
  }
  return placePoint(scene, { ...def, divisor }, dihedralTip(vertex, direction, divisor));
}

/** Two dependent arms and an ordinary angle mark, created together or refused together. */
export function planDihedral(
  scene: Scene,
  resolved: ResolvedScene,
  edges: ReadonlySet<string>,
  { edge, vertex, witnesses }: DihedralRequest,
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const [a, b] = edge;
  const key = canonicalEdgeKey(a, b);
  if (!edges.has(key) && !scene.segments.some((segment) => canonicalEdgeKey(segment.a, segment.b) === key))
    return fail(tr('Выбранное ребро двугранного угла недоступно.'));
  const first = positionOf(resolved, a);
  const last = positionOf(resolved, b);
  if (!first || !last) return fail(NO_COORDINATES);
  const at = vertex === null ? vMid(first, last) : positionOf(resolved, vertex);
  const one = positionOf(resolved, witnesses[0]);
  const other = positionOf(resolved, witnesses[1]);
  if (!at || !one || !other) return fail(NO_COORDINATES);
  const u = dihedralDirection(first, last, at, one);
  if (typeof u === 'string') return fail(u);
  const v = dihedralDirection(first, last, at, other);
  if (typeof v === 'string') return fail(v);
  if (vParallel(u, v)) return fail(tr('Обе точки задают полуплоскости в одной плоскости. Укажите точки разных плоскостей.'));
  let next = scene;
  let atId = vertex;
  if (atId === null) {
    const mid = placePoint(scene, { kind: 'midpoint', a, b }, at);
    if (typeof mid === 'string') return fail(mid);
    if (!mid.fresh && !mid.byDefinition) {
      return fail(tr('На середине ребра уже стоит точка {{0}}. Выберите её как вершину линейного угла.', [pointName(scene, mid.id)]));
    }
    next = mid.scene;
    atId = mid.id;
  }
  const arm = (source: Scene, witness: string, direction: V3) =>
    placeArm(source, resolved, { kind: 'dihedral-arm', edge: [a, b], at: atId, witness }, at, direction);
  const firstArm = arm(next, witnesses[0], u);
  if (typeof firstArm === 'string') return fail(firstArm);
  const secondArm = arm(firstArm.scene, witnesses[1], v);
  if (typeof secondArm === 'string') return fail(secondArm);
  next = withDrawnSegment(secondArm.scene, edges, atId, firstArm.id).scene;
  next = withDrawnSegment(next, edges, atId, secondArm.id).scene;
  const marking = planAngleMark(next, resolveScene(next), 'angle', { at: atId, a: firstArm.id, b: secondArm.id });
  if (!marking.ok) return fail(marking.reason);
  const id = newMarkId(marking.mark);
  if (!marking.existing) next = withMark(next, marking.mark);
  else if (sceneMarks(next).find((mark) => mark.id === id)?.hidden) next = updateMark(next, id, { hidden: undefined });
  const angle = `∠${pointName(next, firstArm.id)}${pointName(next, atId)}${pointName(next, secondArm.id)}`;
  return {
    ok: true,
    scene: next,
    label: dihedralSubmit,
    message: next === scene ? tr('Линейный угол {{0}} уже построен.', [angle]) : tr('Построен линейный угол {{0}}.', [angle]),
    select: { kind: 'mark', id },
    done: next === scene,
  };
}
