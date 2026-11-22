import { tr } from '../i18n/messages';
/**
 * Lines and projections along a direction: the X1–X3 constructions of a plane's parallels.
 *
 * - **X1** “line through K parallel to SC” — the chord the line cuts from the body, drawn as an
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
import { radIsZero } from '../math/rad';
import { vDot, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { NO_COORDINATES, edgeKeys, planChord, planImage, placePoint, pointStandingAt, positionOf } from '../model/parallelPlans';
import { copyPlaneRef, formatPlane, readPlaneRef, resolvePlaneDef, type PlaneDef, type PlaneForm } from '../model/planeRef';
import { sectionBasePlane } from '../model/sections';
import { faceName, faceRefsForDisplay, lineNameForDisplay, planeNames, pointName } from '../model/sceneNames';
import { canonicalEdgeKey, sectionPlaneRef, segmentId, withSegment } from '../model/sceneObjects';
import { describePlane, sectionPlaneName } from '../model/sceneWording';
import type { PointDef, ResolvedScene, Scene, SceneSection } from '../model/types';
import { planSectionParts, sectionShifted } from './sectionConstructions';
import type { SceneObjectSelection } from './selection';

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

/** A segment between two points: new, brought back from hidden, or already drawn. */
export function withDrawnSegment(
  scene: Scene,
  edges: ReadonlySet<string>,
  a: string,
  b: string,
  /** The look a new segment is born with; a segment that stands keeps the teacher's. */
  style?: Parameters<typeof withSegment>[5],
): { scene: Scene; state: 'drawn' | 'restored' | 'standing' | 'edge' } {
  if (a === b) return { scene, state: 'standing' };
  if (edges.has(canonicalEdgeKey(a, b))) return { scene, state: 'edge' };
  const existing = scene.segments.find((segment) => segment.id === segmentId(a, b));
  if (existing) {
    if (!existing.hidden) return { scene, state: 'standing' };
    return {
      scene: {
        ...scene,
        segments: scene.segments.map((segment) => (segment.id === existing.id ? { ...segment, hidden: undefined } : segment)),
      },
      state: 'restored',
    };
  }
  return { scene: withSegment(scene, edges, a, b, 'drawn', style), state: 'drawn' };
}

const segmentSelection = (a: string, b: string): SceneObjectSelection => ({ kind: 'segment', id: segmentId(a, b), pointIds: [a, b] });

/** The line's name, in the order the figure names it — «SC», never the order of the clicks. */
const lineName = (scene: Scene, [a, b]: readonly [string, string]): string => lineNameForDisplay(scene, a, b);

/* ──────────────────────────── X1: a line through a point ──────────────────────────── */

/**
 * The line through `point` parallel to `line`, drawn as the segment its chord of the body makes.
 *
 * The chord is `planChord`'s (the model core the construction task shares); what the press adds
 * are its own refusals — an edge is not drawn as a line, and a line already drawn is not drawn
 * twice — and the words of the button.
 */
export function planParallelLine(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  point: string,
  line: readonly [string, string],
): ConstructionPlan {
  const chord = planChord(scene, resolved, faces, point, line);
  if (!chord.ok) return { ok: false, reason: chord.reason };
  const [first, second] = chord.ends.map((end) => end.id);
  if (chord.edge) return { ok: false, reason: tr('Эта прямая — ребро {{0}}', [lineNameForDisplay(chord.scene, first, second)]) };
  const drawnSegment = withDrawnSegment(chord.scene, edgeKeys(faces), first, second);
  if (drawnSegment.state === 'standing') return { ok: false, reason: tr('Эта прямая уже проведена') };
  if (drawnSegment.state === 'edge')
    return { ok: false, reason: tr('Эта прямая — ребро {{0}}', [lineNameForDisplay(chord.scene, first, second)]) };
  const next = drawnSegment.scene;
  const kName = pointName(scene, point);
  const lineText = lineName(scene, line);
  return {
    ok: true,
    scene: next,
    label: tr('Провести через {{0}} прямую, параллельную {{1}}', [kName, lineText]),
    message: tr('Прямая через {{0}} параллельно {{1}}: отрезок {{2}}', [kName, lineText, lineNameForDisplay(next, first, second)]),
    select: segmentSelection(first, second),
    done: false,
  };
}

/* ─────────────────────────── X2: a projection along a direction ─────────────────────────── */

/** What is projected. */
export type ProjectionSubject =
  { kind: 'point'; id: string } | { kind: 'segment'; ends: readonly [string, string] } | { kind: 'section'; id: string };

/** The plane projected onto: a face of the figure, a plane a task field holds, or the plane of a section. */
export type ProjectionTarget =
  | { kind: 'face'; refs: readonly string[] }
  | { kind: 'plane'; refs: readonly string[]; form?: PlaneForm }
  | { kind: 'section'; id: string };

/** Refused for a moved section of a round solid: the resolver moves a point-defined plane over the polyhedron. */
export const MOVED_ROUND_SECTION_TARGET = tr(
  'Верните плоскость сечения на место кнопкой «Вернуть»: перенос сечения круглого тела точкой не задаётся',
);

interface TargetPlane {
  /** How a `cross-plane` point is written against this plane. */
  def: { refs: string[]; form?: Extract<PointDef, { kind: 'cross-plane' }>['form']; equation?: SceneSection['equation']; shift?: string };
  /** The plane's normal, for parallel tests; the plane's place is asked of the point resolved against it. */
  normal: V3;
  /** «BCC₁B₁», «MNK», «(K, L ∥ BB₁)» — as the class names the plane. */
  name: string;
}

function targetPlane(scene: Scene, resolved: ResolvedScene, target: ProjectionTarget): TargetPlane | string {
  if (target.kind === 'face') {
    const refs = faceRefsForDisplay(scene, target.refs);
    const positions = refs.map((id) => positionOf(resolved, id));
    if (positions.some((position) => position === null)) return NO_COORDINATES;
    const corners = positions as V3[];
    for (let index = 2; index < corners.length; index += 1) {
      const plane = planeFromPoints(corners[0], corners[1], corners[index]);
      if (plane) return { def: { refs }, normal: plane.normal, name: faceName(scene, refs) };
    }
    return tr('Грань вырождена: все её вершины лежат на одной прямой');
  }
  if (target.kind === 'plane') {
    const ref = target.form === undefined ? { refs: target.refs } : { refs: target.refs, form: target.form };
    const read = readPlaneRef(ref);
    if (typeof read === 'string') return read;
    const of = resolvePlaneDef(
      read,
      (id) => {
        const position = positionOf(resolved, id);
        return position ? { position } : { error: NO_COORDINATES };
      },
      (id) => pointName(scene, id),
      planeNames(scene),
    );
    if (!of.ok) return of.reason;
    return {
      def: { refs: [...target.refs], ...(target.form === undefined ? {} : { form: target.form }) },
      normal: of.plane.normal,
      name: target.form === undefined ? faceName(scene, target.refs) : describePlane(scene, ref, 'field'),
    };
  }
  const section = scene.sections.find((candidate) => candidate.id === target.id);
  if (!section) return tr('Такого сечения нет');
  const shifted = sectionShifted(section);
  if (shifted && section.target !== undefined) return MOVED_ROUND_SECTION_TARGET;
  const base = sectionBasePlane(scene, resolved, section);
  if (typeof base === 'string') return base;
  return {
    def: {
      ...copyPlaneRef(sectionPlaneRef(section)),
      ...(shifted && section.shift !== undefined ? { shift: section.shift } : {}),
    },
    normal: base.normal,
    name: sectionPlaneName(scene, section),
  };
}

/** The image of one point, computed in a scene that may already carry earlier images. */
const imageOf = (scene: Scene, id: string, along: readonly [string, string], plane: TargetPlane) => planImage(scene, id, along, plane.def);

/**
 * The projection of a point, a segment or a section onto a plane along a direction.
 *
 * A point is refused when the direction is parallel to the plane (“projection along it is undefined”)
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
    return fail(tr('Точки {{0}} и {{1}} совпадают: направление не задано', [pointName(scene, along[0]), pointName(scene, along[1])]));
  }
  const plane = targetPlane(scene, resolved, onto);
  if (typeof plane === 'string') return fail(plane);
  if (radIsZero(vDot(plane.normal, direction))) {
    return fail(tr('Прямая {{0}} параллельна плоскости {{1}}: проекции вдоль неё нет', [alongText, plane.name]));
  }
  const edges = edgeKeys(faces);
  const phrase = tr('на плоскость {{0}} вдоль {{1}}', [plane.name, alongText]);

  if (subject.kind === 'point') {
    const name = pointName(scene, subject.id);
    const image = imageOf(scene, subject.id, along, plane);
    if (!image.ok) return fail(image.reason);
    if (image.inPlane) return fail(tr('Точка {{0}} лежит в плоскости {{1}}: её проекция — она сама', [name, plane.name]));
    const label = tr('Спроектировать точку {{0}} {{1}}', [name, phrase]);
    const imageName = pointName(image.scene, image.id);
    if (!image.fresh) {
      // The image is a point that already stands there: nothing is built, and the answer is
      // that point — by this construction, or just by the place (D-039).
      return {
        ok: true,
        scene: image.scene,
        label,
        message: image.byDefinition
          ? tr('Эта точка уже построена: {{0}}', [imageName])
          : tr('Проекция точки {{0}} {{1}} — точка {{2}}', [name, phrase, imageName]),
        select: { kind: 'point', id: image.id },
        done: image.scene === scene,
      };
    }
    return {
      ok: true,
      scene: image.scene,
      label,
      message: tr('Проекция точки {{0}} {{1}}: точка {{2}}', [name, phrase, imageName]),
      select: { kind: 'point', id: image.id },
      done: false,
    };
  }

  if (subject.kind === 'segment') {
    const [a, b] = subject.ends;
    const segmentName = lineNameForDisplay(scene, a, b);
    const label = tr('Спроектировать отрезок {{0}} {{1}}', [segmentName, phrase]);
    const first = imageOf(scene, a, along, plane);
    if (!first.ok) return fail(first.reason);
    const second = imageOf(first.scene, b, along, plane);
    if (!second.ok) return fail(second.reason);
    if (vEq(first.at, second.at)) {
      const standing = pointStandingAt(scene, resolved, first.at);
      return fail(
        standing
          ? tr('Отрезок {{0}} проектируется в точку {{1}}', [segmentName, pointName(scene, standing.id)])
          : tr('Отрезок {{0}} проектируется в точку: он параллелен прямой {{1}}', [segmentName, alongText]),
      );
    }
    const drawn = withDrawnSegment(second.scene, edges, first.id, second.id);
    const next = drawn.scene;
    return {
      ok: true,
      scene: next,
      label,
      message: tr('Проекция отрезка {{0}} {{1}}: отрезок {{2}}', [segmentName, phrase, lineNameForDisplay(next, first.id, second.id)]),
      select: drawn.state === 'edge' ? { kind: 'point', id: first.id } : segmentSelection(first.id, second.id),
      done: next === scene,
    };
  }

  // A section: its corners, lettered first when they are not yet.
  const section = scene.sections.find((candidate) => candidate.id === subject.id);
  if (!section) return fail(tr('Такого сечения нет'));
  const sectionPlane = sectionBasePlane(scene, resolved, section);
  if (typeof sectionPlane === 'string') return fail(sectionPlane);
  const sectionName = sectionPlaneName(scene, section);
  if (radIsZero(vDot(sectionPlane.normal, direction))) {
    return fail(tr('Прямая {{0}} параллельна плоскости сечения {{1}}: оно проектируется в отрезок', [alongText, sectionName]));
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
    return fail(tr('Сечение {{0}} лежит в плоскости {{1}}: его проекция — оно само', [sectionName, plane.name]));
  }
  for (let index = 0; index < images.length; index += 1) {
    const drawn = withDrawnSegment(next, edges, images[index].id, images[(index + 1) % images.length].id);
    next = drawn.scene;
  }
  return {
    ok: true,
    scene: next,
    label: tr('Спроектировать сечение {{0}} {{1}}', [sectionName, phrase]),
    message: tr('Проекция сечения {{0}} {{1}} построена', [sectionName, phrase]),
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
  if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) return fail(tr('Выберите две разные прямые'));
  for (const [x, y, from, to] of [
    [a, b, pa, pb],
    [c, d, pc, pd],
  ] as const) {
    if (vEq(from, to)) return fail(tr('Точки {{0}} и {{1}} совпадают: прямая не задана', [pointName(scene, x), pointName(scene, y)]));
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
    if (meeting.why === 'inexpressible') return fail(tr('Точку пересечения не удалось выразить точно'));
    return radIsZero(vDot(through.plane.normal, vSub(pa, through.plane.point)))
      ? fail(
          tr('Прямая {{0}} лежит в плоскости {{1}}: отрезков между этими прямыми, параллельных {{2}}, бесконечно много', [
            firstName,
            planeText,
            alongName,
          ]),
        )
      : fail(tr('Прямая {{0}} параллельна плоскости {{1}}: такого отрезка нет', [firstName, planeText]));
  }
  const p = meeting.at;
  const across = crossLines(p, vSub(pf, pe), pc, vSub(pd, pc));
  if (!across.ok) return fail(tr('Пересечения нет: {{0}}', [crossFailureText(across.why)]));
  const q = across.at;
  if (vEq(p, q)) {
    const standing = pointStandingAt(scene, resolved, p);
    return fail(
      standing
        ? tr('Прямые {{0}} и {{1}} пересекаются в точке {{2}}: отрезок вырождается в точку', [
            firstName,
            secondName,
            pointName(scene, standing.id),
          ])
        : tr('Прямые {{0}} и {{1}} пересекаются: отрезок вырождается в точку', [firstName, secondName]),
    );
  }
  const foot = placePoint(scene, { kind: 'cross-plane', a, b, refs: [c, d, e, f], form: 'parallel-line' }, p);
  if (typeof foot === 'string') return fail(foot);
  const head = placePoint(foot.scene, { kind: 'cross-lines', a: foot.id, along: [e, f], c, d }, q);
  if (typeof head === 'string') return fail(head);
  const drawn = withDrawnSegment(head.scene, edgeKeys(faces), foot.id, head.id);
  const next = drawn.scene;
  const segmentName = lineNameForDisplay(next, foot.id, head.id);
  return {
    ok: true,
    scene: next,
    label: tr('Построить отрезок между {{0}} и {{1}} параллельно {{2}}', [firstName, secondName, alongName]),
    message: tr('Отрезок {{0}} между {{1}} и {{2}}, параллельный {{3}}', [segmentName, firstName, secondName, alongName]),
    select: drawn.state === 'edge' ? { kind: 'point', id: foot.id } : segmentSelection(foot.id, head.id),
    done: next === scene,
  };
}
