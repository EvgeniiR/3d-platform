import { tr } from '../i18n/messages';
/**
 * The constructions of a triangle and of vectors: the centres of any three points, the foot of an
 * angle bisector, the common perpendicular of two skew lines, the sum and the difference of two
 * vectors.
 *
 * Like every planner here this one is asked twice — by the entry that words the button and by the
 * reducer that builds — and both get one answer (D-072). The points carry the model's own
 * definitions (`triangle-point`, `bisector-foot`, `common-perpendicular`, `translate`), so a
 * resize carries them along, and a plan holds the whole scene the press leaves behind: one
 * history step. A point is named for what it is only while it is that (D-013): a definition the
 * exact numbers cannot hold is refused in the words the arithmetic gives.
 */

import { vEq, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { NO_COORDINATES, edgeKeys, placePoint, positionOf } from '../model/parallelPlans';
import { findPointAt } from '../model/resolveScene';
import { edgeName, pointName } from '../model/sceneNames';
import { canonicalEdgeKey, findPointByDefinition, segmentId, withSegment } from '../model/sceneObjects';
import { bisectorFoot, commonPerpendicular, commonPerpendicularFailureText, triangleCentre } from '../model/triangleCentres';
import type { PointDef, ResolvedScene, Scene, ScenePoint, TriangleCentre } from '../model/types';
import { withVector } from './coordinateConstructions';
import { withDrawnSegment, type ConstructionPlan } from './parallelConstructions';
import type { SceneObjectSelection } from './selection';

const segmentSelection = (a: string, b: string): SceneObjectSelection => ({ kind: 'segment', id: segmentId(a, b), pointIds: [a, b] });

/* ─────────────────────────── a centre of three points ─────────────────────────── */

export type TriangleCentrePlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      def: PointDef;
      label: string;
      /** The point already built by this definition. */
      built: ScenePoint | null;
      /** Another point that stands where the centre would, such as the orthocentre of a right triangle at its right angle. */
      twin: ScenePoint | null;
    };

/** The words a centre is built in, for the triangle `letters`. */
export function triangleCentreLabel(centre: TriangleCentre, letters: string): string {
  switch (centre) {
    case 'centroid':
      return tr('Построить центр тяжести треугольника {{0}}', [letters]);
    case 'incentre':
      return tr('Построить центр вписанной окружности треугольника {{0}}', [letters]);
    case 'circumcentre':
      return tr('Построить центр описанной окружности треугольника {{0}}', [letters]);
    case 'orthocentre':
      return tr('Построить ортоцентр треугольника {{0}}', [letters]);
  }
}

/**
 * The centre of the triangle on three named points, or why there is none: the points are not
 * three, they lie on one line, or the centre is not a number the model holds.
 */
export function planTriangleCentre(
  scene: Scene,
  resolved: ResolvedScene,
  centre: TriangleCentre,
  refs: readonly string[],
): TriangleCentrePlan {
  if (refs.length !== 3 || new Set(refs).size !== 3) return { ok: false, reason: tr('Нужны три разные точки') };
  const corners = refs.map((id) => positionOf(resolved, id));
  if (corners.some((position) => position === null)) return { ok: false, reason: NO_COORDINATES };
  const outcome = triangleCentre(centre, [corners[0]!, corners[1]!, corners[2]!]);
  if (!outcome.ok) return { ok: false, reason: outcome.reason };
  const def: PointDef = { kind: 'triangle-point', centre, refs: [refs[0], refs[1], refs[2]] };
  const letters = refs.map((id) => pointName(scene, id)).join('');
  const built = findPointByDefinition(scene, def);
  return { ok: true, def, label: triangleCentreLabel(centre, letters), built, twin: built ? null : findPointAt(scene, def) };
}

/* ───────────────────────────── the foot of a bisector ───────────────────────────── */

/** The bisector of the angle `a at b`: its foot on the line `ab`, and the segment from the vertex to it. */
export function planBisectorFoot(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  at: string,
  a: string,
  b: string,
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  if (new Set([at, a, b]).size !== 3) return fail(tr('Нужны три разные точки: вершина угла и по точке на его сторонах'));
  const positions = [at, a, b].map((id) => positionOf(resolved, id));
  if (positions.some((position) => position === null)) return fail(NO_COORDINATES);
  const [vertex, onFirst, onSecond] = positions as V3[];
  const outcome = bisectorFoot(vertex, onFirst, onSecond);
  if (!outcome.ok) return fail(outcome.reason);
  const foot = placePoint(scene, { kind: 'bisector-foot', at, a, b }, outcome.at);
  if (typeof foot === 'string') return fail(foot);
  const drawn = withDrawnSegment(foot.scene, edgeKeys(faces), at, foot.id);
  const angle = `${pointName(scene, a)}${pointName(scene, at)}${pointName(scene, b)}`;
  const next = drawn.scene;
  return {
    ok: true,
    scene: next,
    label: tr('Построить биссектрису угла {{0}} и её основание', [angle]),
    message: tr('Биссектриса {{0}} угла {{1}}: её основание {{2}} делит {{3}} в отношении прилежащих сторон треугольника', [
      edgeName(next, at, foot.id),
      angle,
      pointName(next, foot.id),
      edgeName(next, a, b),
    ]),
    select: foot.fresh ? { kind: 'point', id: foot.id } : segmentSelection(at, foot.id),
    done: next === scene,
  };
}

/* ────────────────────────── the common perpendicular ────────────────────────── */

/** The common perpendicular of two skew lines: its two feet, each on its own line, and the segment between them. */
export function planCommonPerpendicular(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  first: readonly [string, string],
  second: readonly [string, string],
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const ends = [...first, ...second].map((id) => positionOf(resolved, id));
  if (ends.some((position) => position === null)) return fail(NO_COORDINATES);
  if (canonicalEdgeKey(first[0], first[1]) === canonicalEdgeKey(second[0], second[1])) return fail(tr('Выберите две разные прямые'));
  const [p, pEnd, q, qEnd] = ends as V3[];
  const outcome = commonPerpendicular(p, vSub(pEnd, p), q, vSub(qEnd, q));
  if (!outcome.ok) return fail(commonPerpendicularFailureText(outcome.why));
  const onFirst = placePoint(
    scene,
    { kind: 'common-perpendicular', on: [first[0], first[1]], other: [second[0], second[1]] },
    outcome.first,
  );
  if (typeof onFirst === 'string') return fail(onFirst);
  const onSecond = placePoint(
    onFirst.scene,
    { kind: 'common-perpendicular', on: [second[0], second[1]], other: [first[0], first[1]] },
    outcome.second,
  );
  if (typeof onSecond === 'string') return fail(onSecond);
  const drawn = withDrawnSegment(onSecond.scene, edgeKeys(faces), onFirst.id, onSecond.id);
  const next = drawn.scene;
  return {
    ok: true,
    scene: next,
    label: tr('Построить общий перпендикуляр прямых {{0}} и {{1}}', [
      edgeName(scene, first[0], first[1]),
      edgeName(scene, second[0], second[1]),
    ]),
    message: tr('Общий перпендикуляр {{0}} прямых {{1}} и {{2}}', [
      edgeName(next, onFirst.id, onSecond.id),
      edgeName(next, first[0], first[1]),
      edgeName(next, second[0], second[1]),
    ]),
    select: drawn.state === 'edge' ? { kind: 'point', id: onFirst.id } : segmentSelection(onFirst.id, onSecond.id),
    done: next === scene,
  };
}

/* ────────────────────────── the sum and the difference of vectors ────────────────────────── */

/** A vector of the scene as the ends it points between, start first. */
export type VectorEnds = readonly [from: string, to: string];

/**
 * The direction of the line `a`–`b` when it is a vector: a drawn segment with its arrowhead at one end, or an
 * edge of the figure dressed with one (`EdgeStyleOverride.arrowTo`). Anything else is not a vector.
 */
export function vectorEnds(scene: Scene, a: string, b: string): VectorEnds | null {
  const segment = scene.segments.find((candidate) => (candidate.a === a && candidate.b === b) || (candidate.a === b && candidate.b === a));
  if (segment) return segment.arrow === true ? [segment.a, segment.b] : null;
  const to = scene.edgeStyles.find((style) => style.key === canonicalEdgeKey(a, b))?.arrowTo;
  return to === a ? [b, a] : to === b ? [a, b] : null;
}

/**
 * The sum `u + w` (or the difference `u − w`) of two vectors: the end of `u` shifted by `w` (`translate`), the
 * shifted copy of `w` dashed from the end of `u`, and the arrow of the result from the start of `u`.
 */
export function planVectorSum(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  first: VectorEnds,
  second: VectorEnds,
  difference: boolean,
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const [u0, u1] = first;
  const [w0, w1] = second;
  const at = [u0, u1, w0, w1].map((id) => positionOf(resolved, id));
  if (at.some((position) => position === null)) return fail(NO_COORDINATES);
  const [pu0, pu1, pw0, pw1] = at as V3[];
  if (vEq(pu0, pu1) || vEq(pw0, pw1))
    return fail(tr('Один из векторов нулевой: его начало совпадает с концом. Выберите ненулевые векторы'));
  const firstName = edgeName(scene, u0, u1);
  const secondName = edgeName(scene, w0, w1);
  // u − w is u + (−w): the same shift with the ends of w taken the other way round.
  const [from, to] = difference ? [w1, w0] : [w0, w1];
  const expected = difference ? vSub(pu1, vSub(pw1, pw0)) : vSub(pu1, vSub(pw0, pw1));
  const tip = placePoint(scene, { kind: 'translate', point: u1, a: from, b: to }, expected);
  if (typeof tip === 'string') return fail(tip);
  if (tip.id === u0) return fail(tr('Сумма равна нулевому вектору: её конец совпадает с началом'));
  const edges = edgeKeys(faces);
  // The copy of `w` is laid off from the end of `u`: dashed where it is new, a vector where a line already stands there.
  const laid = edges.has(canonicalEdgeKey(u1, tip.id)) || tip.scene.segments.some((segment) => segment.id === segmentId(u1, tip.id));
  const copy = laid
    ? withVector(tip.scene, edges, u1, tip.id).scene
    : withSegment(tip.scene, edges, u1, tip.id, 'drawn', { arrow: true, dashed: true });
  const next = withVector(copy, edges, u0, tip.id).scene;
  const result = edgeName(next, u0, tip.id);
  return {
    ok: true,
    scene: next,
    label: difference
      ? tr('Построить разность векторов {{0}} и {{1}}', [firstName, secondName])
      : tr('Построить сумму векторов {{0}} и {{1}}', [firstName, secondName]),
    message: difference
      ? tr('Разность векторов {{0}} − {{1}}: вектор {{2}}', [firstName, secondName, result])
      : tr('Сумма векторов {{0}} + {{1}}: вектор {{2}}', [firstName, secondName, result]),
    select: { kind: 'point', id: tip.id },
    done: next === scene,
  };
}

/** The refusal of a vector construction over a line that carries no arrowhead. */
export const NOT_A_VECTOR = tr('Нужны два вектора: у прямой нет стрелки. Включите «Вектор» в свойствах прямой.');
