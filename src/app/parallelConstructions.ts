/**
 * Lines and projections along a direction: the X1–X3 constructions of a plane's parallels.
 *
 * - **X1** «прямая через K параллельно SC» — the chord the line cuts from the body, drawn as an
 *   ordinary segment between its two ends. The ends are points that already exist where they
 *   can (a vertex, K itself) and otherwise the intersections the model already has: a point
 *   inside an edge is `cross-lines`, a point inside a face is `cross-plane`, both with the line
 *   given by a point and a direction (`along`). Nothing new is stored (D-039).
 * - **X2** the projection of a point, a segment or a section onto a plane along a direction:
 *   `cross-plane` with `along`, the plane a face's or a section's own (a moved section of the
 *   polyhedron carries its `shift`). A segment is projected by its ends and a section by its
 *   corners, the images joined by ordinary segments.
 * - **X3** the segment between two lines parallel to a third: `P = cross-plane` of the first
 *   line with the plane through the second parallel to the third, and `Q = cross-lines` of the
 *   line through P parallel to the third with the second line.
 *
 * The drawn lines are ordinary segments and not dashes: a dash means «hidden from here»
 * (D-070), and a projecting ray in front of the body would lie about that.
 *
 * Like every planner of the platform this module is asked twice — by the entry that words the
 * button and by the reducer that builds — and both get one answer (D-072). A plan carries the
 * whole scene the press leaves behind, so the press is one history step.
 */

import { crossLines, crossPlane, crossFailureText } from '../geometry/cross';
import { planeFromPoints } from '../geometry/section';
import { capitalize } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { topologyEdgeKeys, type FigureFace } from '../model/figure';
import { lineThroughBody, type ChordEnd } from '../model/parallelLine';
import { formatPlane, resolvePlaneDef, type PlaneDef } from '../model/planeRef';
import { sectionBasePlane } from '../model/sections';
import {
  addPoint,
  canonicalEdgeKey,
  faceName,
  faceRefsForDisplay,
  findPointByDefinition,
  lineNameForDisplay,
  planeNames,
  pointName,
  resolveScene,
  sectionPlaneName,
  segmentId,
  suggestAuxName,
  withSegment,
} from '../model/scene';
import type { PointDef, ResolvedScene, Scene, ScenePoint } from '../model/types';
import { planSectionParts, sectionShifted } from './sectionConstructions';
import type { SceneObjectSelection } from './selection';

/** The words a refusal about a missing coordinate is made of, kept in one place. */
const NO_COORDINATES = 'У одного из концов прямой или у точки нет координат';

export type ConstructionPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** The whole scene the press leaves behind; the input scene itself when there is nothing to build. */
      scene: Scene;
      /** The button's own words. */
      label: string;
      /** The sentence the status line shows once the press is done (or why nothing was built). */
      message: string;
      /** What the workspace is handed once the press is done. */
      select: SceneObjectSelection | null;
      /** Nothing is left to build: the answer is already on the drawing. */
      done: boolean;
    };

/* ─────────────────────────────── shared helpers ─────────────────────────────── */

function positionOf(resolved: ResolvedScene, id: string): V3 | null {
  return resolved.byId.get(id)?.position ?? null;
}

const edgeKeys = (faces: readonly FigureFace[]): Set<string> => new Set(
  [...topologyEdgeKeys(faces)].map((key) => {
    const [a, b] = key.split('|');
    return canonicalEdgeKey(a, b);
  }),
);

/** A point the construction stands on: reused where it can be, added where it cannot. */
interface Placed {
  scene: Scene;
  id: string;
  at: V3;
  /** A new point had to be added. */
  fresh: boolean;
  /** The point stood there already, built by this very definition (not merely at that place). */
  byDefinition: boolean;
}

/**
 * The point a definition asks for: the one already built by this very definition, else one
 * that simply stands there (a twin would hide the conflict, D-039; a hidden one is brought
 * back), else a new one. `expected` is the place the planner worked out for the point, and a
 * definition that resolves elsewhere — a division the two formulas do not share the radicals
 * of — is refused rather than trusted.
 */
function place(
  scene: Scene,
  def: PointDef,
  expected: V3 | null,
  origin?: ScenePoint['origin'],
): Placed | string {
  const probeId = '#probe';
  const probed = resolveScene({
    ...scene,
    points: [...scene.points, { id: probeId, name: '?', role: 'aux', def }],
  });
  const target = probed.byId.get(probeId);
  if (!target?.position) return capitalize(target?.error ?? 'Точка не вычислена');
  const at = target.position;
  if (expected && !vEq(at, expected)) return 'Точное положение точки не удалось выразить';
  const built = findPointByDefinition(scene, def);
  const existing = built
    ?? scene.points.find((point) => {
      const position = positionOf(probed, point.id);
      return position !== null && vEq(position, at);
    });
  if (existing) {
    const shown = existing.hidden
      ? { ...scene, points: scene.points.map((point) => (point.id === existing.id ? { ...point, hidden: undefined } : point)) }
      : scene;
    return { scene: shown, id: existing.id, at, fresh: false, byDefinition: built !== null };
  }
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def,
    ...(origin === undefined ? {} : { origin }),
  });
  return { scene: added.scene, id: added.id, at, fresh: true, byDefinition: false };
}

/** The point standing at this place, if any — to name it in a sentence. */
function pointStandingAt(scene: Scene, resolved: ResolvedScene, at: V3): ScenePoint | null {
  return scene.points.find((point) => {
    const position = positionOf(resolved, point.id);
    return position !== null && vEq(position, at);
  }) ?? null;
}

/** A segment between two points: new, brought back from hidden, or already drawn. */
function withDrawnSegment(
  scene: Scene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
): { scene: Scene; state: 'drawn' | 'restored' | 'standing' | 'edge' } {
  if (a === b) return { scene, state: 'standing' };
  if (edges.has(canonicalEdgeKey(a, b))) return { scene, state: 'edge' };
  const existing = scene.segments.find((segment) => segment.id === segmentId(a, b));
  if (existing) {
    if (!existing.hidden) return { scene, state: 'standing' };
    return {
      scene: { ...scene, segments: scene.segments.map((segment) => (segment.id === existing.id ? { ...segment, hidden: undefined } : segment)) },
      state: 'restored',
    };
  }
  return { scene: withSegment(scene, edges, a, b, 'drawn'), state: 'drawn' };
}

const segmentSelection = (a: string, b: string): SceneObjectSelection => (
  { kind: 'segment', id: segmentId(a, b), pointIds: [a, b] }
);

/** The line's name, in the order the figure names it — «SC», never the order of the clicks. */
const lineName = (scene: Scene, [a, b]: readonly [string, string]): string => lineNameForDisplay(scene, a, b);

/* ──────────────────────────── X1: a line through a point ──────────────────────────── */

/** Where on the drawing a place on the body's surface is, in words: «в точке B», «на ребре AB». */
function surfacePlace(scene: Scene, resolved: ResolvedScene, end: ChordEnd): string {
  const standing = pointStandingAt(scene, resolved, end.at);
  if (standing) return `в точке ${pointName(scene, standing.id)}`;
  switch (end.kind) {
    case 'vertex':
      return `в точке ${pointName(scene, end.pointId)}`;
    case 'edge':
      return `в точке ребра ${pointName(scene, end.a)}${pointName(scene, end.b)}`;
    case 'face':
      return `в точке грани ${faceName(scene, end.refs)}`;
  }
}

/**
 * The line through `point` parallel to `line`, drawn as the segment its chord of the body makes.
 *
 * A point outside the body draws the line from itself to the far end of the chord, so what is
 * drawn is what was asked: a line *through this point*. A point inside or on the surface draws
 * the whole chord. The refusals are exactly the ones a teacher would give aloud: the point is
 * on the line itself, the line misses the figure or only touches it, it is an edge already,
 * or it is already drawn.
 */
export function planParallelLine(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  line: readonly [string, string],
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const k = positionOf(resolved, point);
  const from = positionOf(resolved, line[0]);
  const to = positionOf(resolved, line[1]);
  if (!k || !from || !to) return fail(NO_COORDINATES);
  const kName = pointName(scene, point);
  const lineText = lineName(scene, line);
  const direction = vSub(to, from);
  if (vIsZero(direction)) {
    return fail(`Точки ${pointName(scene, line[0])} и ${pointName(scene, line[1])} совпадают: направление не задано`);
  }
  if (vIsZero(vCross(direction, vSub(k, from)))) {
    return fail(`${kName} лежит на прямой ${lineText}: прямая через ${kName} параллельно ${lineText} — сама ${lineText}`);
  }
  const chord = lineThroughBody(faces, k, direction);
  if (!chord.ok) {
    switch (chord.reason) {
      case 'misses':
        return fail(`Прямая через ${kName} параллельно ${lineText} не проходит через фигуру`);
      case 'touches':
        return fail(`Прямая через ${kName} параллельно ${lineText} касается фигуры только ${surfacePlace(scene, resolved, chord.end)}`);
      case 'inexpressible':
        return fail('Точки пересечения прямой с фигурой не удалось выразить точно');
    }
  }
  const [near, far] = chord.ends;
  // The line is what is asked, whatever is drawn of it: an edge is refused as a line.
  const edges = edgeKeys(faces);
  if (near.kind === 'vertex' && far.kind === 'vertex' && edges.has(canonicalEdgeKey(near.pointId, far.pointId))) {
    return fail(`Эта прямая — ребро ${lineNameForDisplay(scene, near.pointId, far.pointId)}`);
  }
  // Along the direction the ends run near → far; the point splits the line into three parts.
  const along = (at: V3) => vDot(direction, vSub(at, k));
  // A point before the first end: the segment runs from it to the far end; behind the last
  // end: from the near end to it. Otherwise it is inside the chord and the chord is drawn.
  const ends: [ChordEnd | 'point', ChordEnd | 'point'] = radSign(along(near.at)) > 0
    ? ['point', far]
    : radSign(along(far.at)) < 0
      ? [near, 'point']
      : [near, far];

  let next = scene;
  const ids: string[] = [];
  for (const end of ends) {
    if (end === 'point') {
      ids.push(point);
      continue;
    }
    // K itself where it is an end; then a vertex; otherwise the intersection the end is.
    if (vEq(end.at, k)) {
      ids.push(point);
      continue;
    }
    if (end.kind === 'vertex') {
      ids.push(end.pointId);
      continue;
    }
    const def: PointDef = end.kind === 'edge'
      ? { kind: 'cross-lines', a: point, along: [line[0], line[1]], c: end.a, d: end.b }
      : { kind: 'cross-plane', a: point, along: [line[0], line[1]], refs: faceRefsForDisplay(scene, end.refs) };
    const placed = place(next, def, end.at, 'segment');
    if (typeof placed === 'string') return fail(placed);
    next = placed.scene;
    ids.push(placed.id);
  }
  const [first, second] = ids;
  const drawnSegment = withDrawnSegment(next, edges, first, second);
  if (drawnSegment.state === 'standing') return fail('Эта прямая уже проведена');
  if (drawnSegment.state === 'edge') return fail(`Эта прямая — ребро ${lineNameForDisplay(next, first, second)}`);
  next = drawnSegment.scene;
  return {
    ok: true,
    scene: next,
    label: `Провести через ${kName} прямую, параллельную ${lineText}`,
    message: `Прямая через ${kName} параллельно ${lineText}: отрезок ${lineNameForDisplay(next, first, second)}`,
    select: segmentSelection(first, second),
    done: false,
  };
}

/* ─────────────────────────── X2: a projection along a direction ─────────────────────────── */

/** What is projected. */
export type ProjectionSubject =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; ends: readonly [string, string] }
  | { kind: 'section'; id: string };

/** The plane projected onto: a face of the figure, or the plane of a section. */
export type ProjectionTarget =
  | { kind: 'face'; refs: readonly string[] }
  | { kind: 'section'; id: string };

/** Refused for a moved section of a round solid: the resolver moves a point-defined plane over the polyhedron. */
export const MOVED_ROUND_SECTION_TARGET = 'Верните плоскость сечения на место кнопкой «Вернуть»: перенос сечения круглого тела точкой не задаётся';

interface TargetPlane {
  /** How a `cross-plane` point is written against this plane. */
  def: { refs: string[]; form?: Extract<PointDef, { kind: 'cross-plane' }>['form']; shift?: string };
  /** The plane's normal, for parallel tests; the plane's place is asked of the point resolved against it. */
  normal: V3;
  /** «BCC₁B₁», «MNK», «(K, L ∥ BB₁)» — as the class names the plane. */
  name: string;
}

function targetPlane(
  scene: Scene,
  resolved: ResolvedScene,
  target: ProjectionTarget,
): TargetPlane | string {
  if (target.kind === 'face') {
    const refs = faceRefsForDisplay(scene, target.refs);
    const positions = refs.map((id) => positionOf(resolved, id));
    if (positions.some((position) => position === null)) return NO_COORDINATES;
    const corners = positions as V3[];
    for (let index = 2; index < corners.length; index += 1) {
      const plane = planeFromPoints(corners[0], corners[1], corners[index]);
      if (plane) return { def: { refs }, normal: plane.normal, name: faceName(scene, refs) };
    }
    return 'Грань вырождена: все её вершины лежат на одной прямой';
  }
  const section = scene.sections.find((candidate) => candidate.id === target.id);
  if (!section) return 'Такого сечения нет';
  const shifted = sectionShifted(section);
  if (shifted && section.target !== undefined) return MOVED_ROUND_SECTION_TARGET;
  const base = sectionBasePlane(scene, resolved, section);
  if (typeof base === 'string') return base;
  return {
    def: {
      refs: [...section.plane],
      ...(section.form === undefined ? {} : { form: section.form }),
      ...(shifted && section.shift !== undefined ? { shift: section.shift } : {}),
    },
    normal: base.normal,
    name: sectionPlaneName(scene, section),
  };
}

/** The image of one point, computed in a scene that may already carry earlier images. */
type Image =
  | { ok: false; reason: string }
  | { ok: true; scene: Scene; id: string; at: V3; fresh: boolean; inPlane: boolean; byDefinition: boolean };

function imageOf(
  scene: Scene,
  id: string,
  along: readonly [string, string],
  plane: TargetPlane,
): Image {
  const resolved = resolveScene(scene);
  const at = positionOf(resolved, id);
  if (!at) return { ok: false, reason: NO_COORDINATES };
  const def: PointDef = {
    kind: 'cross-plane',
    a: id,
    along: [along[0], along[1]],
    refs: plane.def.refs,
    ...(plane.def.form === undefined ? {} : { form: plane.def.form }),
    ...(plane.def.shift === undefined ? {} : { shift: plane.def.shift }),
  };
  const placed = place(scene, def, null);
  if (typeof placed === 'string') return { ok: false, reason: placed };
  // A point already in the plane is its own image — no second point on top of it.
  if (vEq(placed.at, at)) return { ok: true, scene, id, at, fresh: false, inPlane: true, byDefinition: false };
  return { ok: true, scene: placed.scene, id: placed.id, at: placed.at, fresh: placed.fresh, inPlane: false, byDefinition: placed.byDefinition };
}

/**
 * The projection of a point, a segment or a section onto a plane along a direction.
 *
 * A point is refused when the direction is parallel to the plane («проекции вдоль неё нет»)
 * and when it already lies in it. A segment is projected by its ends, and refused when both
 * land on one place; a section by its corners — the ones it has no letters for are built in
 * the same step — with the images joined in the section's own order.
 */
export function planProjection(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  subject: ProjectionSubject,
  along: readonly [string, string],
  onto: ProjectionTarget,
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const start = positionOf(resolved, along[0]);
  const end = positionOf(resolved, along[1]);
  if (!start || !end) return fail(NO_COORDINATES);
  const direction = vSub(end, start);
  const alongText = lineName(scene, along);
  if (vIsZero(direction)) {
    return fail(`Точки ${pointName(scene, along[0])} и ${pointName(scene, along[1])} совпадают: направление не задано`);
  }
  const plane = targetPlane(scene, resolved, onto);
  if (typeof plane === 'string') return fail(plane);
  if (radIsZero(vDot(plane.normal, direction))) {
    return fail(`Прямая ${alongText} параллельна плоскости ${plane.name}: проекции вдоль неё нет`);
  }
  const edges = edgeKeys(faces);
  const phrase = `на плоскость ${plane.name} вдоль ${alongText}`;

  if (subject.kind === 'point') {
    const name = pointName(scene, subject.id);
    const image = imageOf(scene, subject.id, along, plane);
    if (!image.ok) return fail(image.reason);
    if (image.inPlane) return fail(`Точка ${name} лежит в плоскости ${plane.name}: её проекция — она сама`);
    const label = `Спроектировать точку ${name} ${phrase}`;
    const imageName = pointName(image.scene, image.id);
    if (!image.fresh) {
      // The image is a point that already stands there: nothing is built, and the answer is
      // that point — by this construction, or just by the place (D-039).
      return {
        ok: true,
        scene: image.scene,
        label,
        message: image.byDefinition
          ? `Эта точка уже построена: ${imageName}`
          : `Проекция точки ${name} ${phrase} — точка ${imageName}`,
        select: { kind: 'point', id: image.id },
        done: image.scene === scene,
      };
    }
    return {
      ok: true,
      scene: image.scene,
      label,
      message: `Проекция точки ${name} ${phrase}: точка ${imageName}`,
      select: { kind: 'point', id: image.id },
      done: false,
    };
  }

  if (subject.kind === 'segment') {
    const [a, b] = subject.ends;
    const segmentName = lineNameForDisplay(scene, a, b);
    const label = `Спроектировать отрезок ${segmentName} ${phrase}`;
    const first = imageOf(scene, a, along, plane);
    if (!first.ok) return fail(first.reason);
    const second = imageOf(first.scene, b, along, plane);
    if (!second.ok) return fail(second.reason);
    if (vEq(first.at, second.at)) {
      const standing = pointStandingAt(scene, resolved, first.at);
      return fail(standing
        ? `Отрезок ${segmentName} проектируется в точку ${pointName(scene, standing.id)}`
        : `Отрезок ${segmentName} проектируется в точку: он параллелен прямой ${alongText}`);
    }
    const drawn = withDrawnSegment(second.scene, edges, first.id, second.id);
    const next = drawn.scene;
    return {
      ok: true,
      scene: next,
      label,
      message: `Проекция отрезка ${segmentName} ${phrase}: отрезок ${lineNameForDisplay(next, first.id, second.id)}`,
      select: drawn.state === 'edge' ? { kind: 'point', id: first.id } : segmentSelection(first.id, second.id),
      done: next === scene,
    };
  }

  // A section: its corners, lettered first when they are not yet.
  const section = scene.sections.find((candidate) => candidate.id === subject.id);
  if (!section) return fail('Такого сечения нет');
  const sectionPlane = sectionBasePlane(scene, resolved, section);
  if (typeof sectionPlane === 'string') return fail(sectionPlane);
  const sectionName = sectionPlaneName(scene, section);
  if (radIsZero(vDot(sectionPlane.normal, direction))) {
    return fail(`Прямая ${alongText} параллельна плоскости сечения ${sectionName}: оно проектируется в отрезок`);
  }
  const parts = planSectionParts(scene, resolved, faces, subject.id);
  if (!parts.ok) return fail(parts.reason);
  let next = parts.scene;
  const images: { id: string; inPlane: boolean }[] = [];
  for (const corner of parts.corners) {
    const image = imageOf(next, corner, along, plane);
    if (!image.ok) return fail(image.reason);
    next = image.scene;
    images.push({ id: image.id, inPlane: image.inPlane });
  }
  if (images.every((image) => image.inPlane)) {
    return fail(`Сечение ${sectionName} лежит в плоскости ${plane.name}: его проекция — оно само`);
  }
  for (let index = 0; index < images.length; index += 1) {
    const drawn = withDrawnSegment(next, edges, images[index].id, images[(index + 1) % images.length].id);
    next = drawn.scene;
  }
  return {
    ok: true,
    scene: next,
    label: `Спроектировать сечение ${sectionName} ${phrase}`,
    message: `Проекция сечения ${sectionName} ${phrase} построена`,
    select: { kind: 'point', id: images[0].id },
    done: next === scene,
  };
}

/* ───────────────────────── X3: a segment between two lines ───────────────────────── */

/**
 * The segment between the lines `first` and `second` that is parallel to `along`.
 *
 * Through the second line one plane is parallel to `along`; the first line meets it at P. The
 * line through P parallel to `along` lies in that plane, so it meets the second line at Q. PQ is
 * the segment. The definitions are the model's own (`cross-plane` with the plane's form
 * `parallel-line`, and `cross-lines` with `along`), so nothing is stored beyond two points and
 * a segment.
 */
export function planSegmentAlong(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  first: readonly [string, string],
  second: readonly [string, string],
  along: readonly [string, string],
): ConstructionPlan {
  const fail = (reason: string): ConstructionPlan => ({ ok: false, reason });
  const [a, b] = first;
  const [c, d] = second;
  const [e, f] = along;
  const at = [a, b, c, d, e, f].map((id) => positionOf(resolved, id));
  if (at.some((position) => position === null)) return fail(NO_COORDINATES);
  const [pa, pb, pc, pd, pe, pf] = at as V3[];
  const firstName = lineName(scene, first);
  const secondName = lineName(scene, second);
  const alongName = lineName(scene, along);
  if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) return fail('Выберите две разные прямые');
  for (const [x, y, from, to] of [[a, b, pa, pb], [c, d, pc, pd]] as const) {
    if (vEq(from, to)) return fail(`Точки ${pointName(scene, x)} и ${pointName(scene, y)} совпадают: прямая не задана`);
  }
  const planeDef: PlaneDef = { form: 'parallel-line', points: [c, d], line: [e, f] };
  const names = planeNames(scene);
  const through = resolvePlaneDef(
    planeDef,
    (id) => {
      const position = positionOf(resolved, id);
      return position ? { position } : { error: NO_COORDINATES };
    },
    (id) => pointName(scene, id),
    names,
  );
  if (!through.ok) return fail(through.reason);
  const planeText = formatPlane(planeDef, names, 'field');
  const meeting = crossPlane(pa, vSub(pb, pa), through.plane);
  if (!meeting.ok) {
    if (meeting.why === 'inexpressible') return fail('Точку пересечения не удалось выразить точно');
    return radIsZero(vDot(through.plane.normal, vSub(pa, through.plane.point)))
      ? fail(`Прямая ${firstName} лежит в плоскости ${planeText}: отрезков между этими прямыми, параллельных ${alongName}, бесконечно много`)
      : fail(`Прямая ${firstName} параллельна плоскости ${planeText}: такого отрезка нет`);
  }
  const p = meeting.at;
  const across = crossLines(p, vSub(pf, pe), pc, vSub(pd, pc));
  if (!across.ok) return fail(`Пересечения нет: ${crossFailureText(across.why)}`);
  const q = across.at;
  if (vEq(p, q)) {
    const standing = pointStandingAt(scene, resolved, p);
    return fail(standing
      ? `Прямые ${firstName} и ${secondName} пересекаются в точке ${pointName(scene, standing.id)}: отрезок вырождается в точку`
      : `Прямые ${firstName} и ${secondName} пересекаются: отрезок вырождается в точку`);
  }
  const foot = place(scene, { kind: 'cross-plane', a, b, refs: [c, d, e, f], form: 'parallel-line' }, p);
  if (typeof foot === 'string') return fail(foot);
  const head = place(foot.scene, { kind: 'cross-lines', a: foot.id, along: [e, f], c, d }, q);
  if (typeof head === 'string') return fail(head);
  const drawn = withDrawnSegment(head.scene, edgeKeys(faces), foot.id, head.id);
  const next = drawn.scene;
  const segmentName = lineNameForDisplay(next, foot.id, head.id);
  return {
    ok: true,
    scene: next,
    label: `Построить отрезок между ${firstName} и ${secondName} параллельно ${alongName}`,
    message: `Отрезок ${segmentName} между ${firstName} и ${secondName}, параллельный ${alongName}`,
    select: drawn.state === 'edge' ? { kind: 'point', id: foot.id } : segmentSelection(foot.id, head.id),
    done: next === scene,
  };
}
