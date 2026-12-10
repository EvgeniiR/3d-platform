import { tr } from '../i18n/messages';
/**
 * The letters and the lines a section needs to be talked about.
 *
 * The object itself draws the cut (D-092); this module turns that drawing into named
 * points and ordinary segments, so that «let us find MN» has something to point at. Every
 * corner already knows where it sits — `resolveSections` records, per corner, the vertex
 * it *is* or the edge it lies inside — and that record is exactly what a point definition
 * needs: a corner inside an edge is `cross-plane` (the line AB against the section's own
 * plane), and a corner standing on a vertex is that vertex and never a second point on top
 * of it (D-039).
 *
 * Nothing here is a second command model (D-072): existing points are reused, new ones are
 * named by `suggestAuxName` and carry `origin: 'segment'` so the ordinary cleanup takes them
 * back, sides are ordinary drawn segments, and the whole press is one history step. A side
 * that
 * runs along an edge of the figure is not doubled by a segment — the hull owns that line
 * (D-030) and `withSegment` refuses the twin anyway — so the plan names those sides
 * instead of quietly building less.
 *
 * The panel and the reducer both ask this module, so the availability, the wording and the
 * refusals cannot drift apart.
 */

import { planeFromPoints } from '../geometry/section';
import { capitalize, radToPlain } from '../math/format';
import { radIsZero } from '../math/rad';
import { vCross, vDot, vEq, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { transverseSectionPoints } from '../model/transverseSection';
import { planeOutcome, resolveSections, sectionBasePlane, sectionTarget, type SectionPolygonGeometry } from '../model/sections';
import {
  NOT_SKEW_PAIR,
  planeParallelThrough,
  readPlaneRef,
  samePlaneRef,
  isCoordinatePlaneForm,
  type PointPlaneForm,
  type PointPlaneRef,
} from '../model/planeRef';
import { planeShare, sameShare, definitionPlaneRef } from '../model/definitions';
import { placeDependentPoint } from '../model/parallelPlans';
import { findPointAt } from '../model/resolveScene';
import { faceRefsForDisplay, pointName, edgeName } from '../model/sceneNames';
import {
  addPoint,
  canonicalEdgeKey,
  findPointByDefinition,
  sectionId,
  sectionOnPlane,
  sectionPlaneRef,
  segmentId,
  suggestAuxName,
  withSegment,
} from '../model/sceneObjects';
import { describePlane, describeSection, sectionPlaneName, spacePlaneName } from '../model/sceneWording';
import { SPACE_TARGET, type PointDef, type ResolvedScene, type Scene, type SceneSection } from '../model/types';
import {
  FIGURE_TARGET,
  getTaskSpec,
  isSectionTask,
  taskTarget,
  slotPlaneRef,
  type SlotSpec,
  type SlotValue,
  type TaskKind,
} from '../solve/types';
import { isLineSelection, type LineSelection, type SceneObjectSelection } from './selection';

/**
 * The object's own spelling of a task target.
 *
 * The task writes the polyhedron as `FIGURE_TARGET`, because an empty field has to mean
 * something; the object writes it as an absent `target`, because an absent field means
 * the same thing (D-092). One converter, so that no surface invents a third spelling of
 * one choice.
 */
function sectionTargetOfTask(target: string | null): string | undefined {
  return target === null || target === FIGURE_TARGET ? undefined : target;
}

/**
 * The section standing on the plane this task field names, if the scene holds one.
 *
 * One answer to «which section stands in this field», asked by the task panel, by the
 * highlight a statement reference draws, and by the section's own inspector. A task field
 * holds the plane and nothing else — three points, or the construction of a plane given by
 * parallelism (D-061, D-097) — and the object is recognised from it, never stored a second
 * time, so every surface has to ask the same question, and asking it in three places is how
 * the three answers would start to differ.
 *
 * Only a field that fixes a plane can hold one: three vertices of a triangle are three
 * points, and whoever filled that field did not name a plane (`slotTakes`). What is cut
 * comes from the task's own target field, so a task about a cylinder does not recognise a
 * section of the polyhedron in its plane; a task that has no target field asks about the
 * polyhedron, exactly as an empty one does.
 */
export function sectionOfTaskField(
  scene: Scene,
  kind: TaskKind,
  slots: Readonly<Record<string, SlotValue>>,
  key: string,
): SceneSection | null {
  const spec = getTaskSpec(kind).slots.find((slot) => slot.key === key);
  if (!spec?.plane) return null;
  const plane = slotPlaneRef(slots[key]);
  if (!plane) return null;
  const cut = sectionOnPlane(scene, plane, sectionTargetOfTask(taskTarget(kind, slots)));
  if (cut && !sectionShifted(cut)) return cut;
  const section = spec.perpendicularPlane && plane.form === 'perpendicular-line' ? sectionOnPlane(scene, plane, SPACE_TARGET) : null;
  // The field names the plane by its construction. A section moved off it keeps its
  // identity (D-039) but is another plane, so the task no longer speaks about its cut: the
  // statement lights the field's points instead, and the inspector names no field.
  return section && !sectionShifted(section) ? section : null;
}

/**
 * Is this section's plane moved off its three points (`SceneSection.shift`)?
 *
 * A malformed share counts as moved: whatever it is, it is not the plane the letters name.
 */
export function sectionShifted(section: Pick<SceneSection, 'shift'>): boolean {
  const share = planeShare(section.shift);
  return share === null || share.n !== 0n;
}

/** The task field, if any, that names this section — «the task asks about this section». */
export function taskFieldOfSection(scene: Scene, kind: TaskKind, slots: Readonly<Record<string, SlotValue>>, id: string): SlotSpec | null {
  return getTaskSpec(kind).slots.find((slot) => slot.plane && sectionOfTaskField(scene, kind, slots, slot.key)?.id === id) ?? null;
}

/**
 * The definition a corner lying inside an edge is built from.
 *
 * Written against the plane the section draws right now: its construction as the teacher
 * gave it — three points, or points with the lines or plane it is parallel to (D-097) — and
 * the share the plane is moved by when it is. So a corner of a moved section lies on the
 * moved cut, and after the next move it is recognised as a leftover by that share
 * (`staleSectionParts`).
 */
function cornerDefinition(section: SceneSection, a: string, b: string): PointDef {
  return {
    kind: 'cross-plane',
    a,
    b,
    refs: [...section.plane],
    ...(section.form === undefined ? {} : { form: section.form }),
    ...(section.equation === undefined ? {} : { equation: section.equation }),
    ...(sectionShifted(section) && section.shift !== undefined ? { shift: section.shift } : {}),
  };
}

/**
 * Is this point one of *this* section's corners — by its definition, not by its place.
 *
 * A `cross-plane` point written against the same plane belongs to this section whichever
 * edge it sits on and whatever share it was moved by, and that is what lets the rebuild
 * recognise a corner left over from an earlier shape of the figure or an earlier position of
 * the plane. «The same plane» is the plane's identity (`samePlaneRef`): the order of three
 * points does not matter, and a plane given by parallelism is never one given by points.
 */
export function ownedCorner(section: SceneSection, def: PointDef): def is Extract<PointDef, { kind: 'cross-plane'; b: string }> {
  // A projection along a direction (`along`) is not a corner of the cut: its line is no edge.
  if (def.kind !== 'cross-plane' || def.b === undefined) return false;
  return samePlaneRef(sectionPlaneRef(section), definitionPlaneRef(def));
}

/**
 * The points on the axis of a cylinder or a cone that sit on this section's plane (the centre of its
 * circle), written against the share the section is moved to. They are the section's own, like the
 * corners of a polygon, but a round section has nothing to rebuild: its centre is one point on one line,
 * so it goes with the plane and so does whatever stands on it, the liquid level among them.
 */
export function withAxisPointsAt(scene: Scene, section: SceneSection, shift: string | undefined): Scene {
  const body = scene.bodies.find((candidate) => candidate.id === section.target);
  if (!body || (body.kind !== 'cylinder' && body.kind !== 'cone')) return scene;
  const end = body.kind === 'cone' ? body.apex : body.top;
  const was = currentShift(section);
  let changed = false;
  const points = scene.points.map((point) => {
    const def = point.def;
    if (def.kind !== 'cross-plane' || def.b === undefined || def.a !== body.base || def.b !== end) return point;
    if (!samePlaneRef(sectionPlaneRef(section), definitionPlaneRef(def)) || !sameShare(def.shift, was)) return point;
    changed = true;
    const { shift: _old, ...rest } = def;
    return { ...point, def: shift === undefined ? rest : { ...rest, shift } };
  });
  return changed ? { ...scene, points } : scene;
}

/**
 * The given corners of this section (points on the edges of the figure, written against its plane and the
 * share it stands at now), rewritten against the share it is moved to. The points keep their identity, so
 * whatever stands on them — the sides drawn between them, the water poured on them — goes with the plane.
 * Valid only while the moved plane crosses the same edges (`levelFollows`).
 */
export function withCornersAt(scene: Scene, section: SceneSection, shift: string | undefined, corners: ReadonlySet<string>): Scene {
  const was = currentShift(section);
  const points = scene.points.map((point) => {
    const def = point.def;
    if (!corners.has(point.id) || def.kind !== 'cross-plane' || def.b === undefined || !ownedCorner(section, def)) return point;
    if (!sameShare(def.shift, was)) return point;
    const { shift: _old, ...rest } = def;
    return { ...point, def: shift === undefined ? rest : { ...rest, shift } };
  });
  return { ...scene, points };
}

/** Whether this point is a corner of the section standing at the share the section stands at now. */
export function isCornerNow(section: SceneSection, def: PointDef): boolean {
  return def.kind === 'cross-plane' && def.b !== undefined && ownedCorner(section, def) && sameShare(def.shift, currentShift(section));
}

/** What realises each corner of the current polygon right now, in polygon order. */
export interface CornerPlace {
  /** The point already standing at this corner, or null while it is unbuilt. */
  pointId: string | null;
  /** A corner that is a vertex of the figure is that vertex; it is never rebuilt. */
  vertexId: string | null;
  /** The definition a new point here would carry; null for a corner on a vertex. */
  def: PointDef | null;
}

export function sectionCorners(
  scene: Scene,
  section: SceneSection,
  geometry: SectionPolygonGeometry,
  resolved: ResolvedScene,
): CornerPlace[] {
  // Whatever already stands exactly at a corner realises it — the same two-step lookup
  // the press itself makes: this very definition first, and then a point that is simply
  // there. Built from the one resolved scene rather than by resolving per corner, because
  // the drawing asks this question on every frame.
  const standing = new Map<string, string>();
  for (const point of resolved.valid) {
    const key = pointKey(point.position);
    if (!standing.has(key)) standing.set(key, point.id);
  }
  return geometry.supports.map((support, index) => {
    if (support === null) return { pointId: null, vertexId: null, def: null };
    if (support.kind === 'vertex') {
      return { pointId: support.pointId, vertexId: support.pointId, def: null };
    }
    // A corner on a round solid's surface carries its own definition; a corner inside an
    // edge of the polyhedron is written against this section's plane.
    const def: PointDef = support.kind === 'surface' ? support.def : cornerDefinition(section, support.a, support.b);
    const at = geometry.polygon[index];
    const pointId = findPointByDefinition(scene, def)?.id ?? (at ? (standing.get(pointKey(at)) ?? null) : null);
    return { pointId, vertexId: null, def };
  });
}

function pointKey(at: V3): string {
  return `${radToPlain(at.x)}|${radToPlain(at.y)}|${radToPlain(at.z)}`;
}

/**
 * The sides the section must draw itself.
 *
 * A side whose two corners are already joined — by a segment a teacher has drawn, or by an
 * edge of the figure — is left to that line. Two coincident strokes read as one thicker,
 * unexplained line, and the teacher's own object owns its own presentation. A line taken
 * off the drawing does not count: then there is nothing there, and the section draws its
 * own side again.
 */
export function sectionOwnSides(
  scene: Scene,
  section: SceneSection,
  geometry: SectionPolygonGeometry,
  resolved: ResolvedScene,
  edges: ReadonlySet<string>,
  hiddenSegments: ReadonlySet<string>,
): number[] {
  const places = sectionCorners(scene, section, geometry, resolved);
  const own: number[] = [];
  for (let index = 0; index < geometry.polygon.length; index += 1) {
    const from = places[index]?.pointId ?? null;
    const to = places[(index + 1) % geometry.polygon.length]?.pointId ?? null;
    if (from !== null && to !== null && from !== to) {
      const key = canonicalEdgeKey(from, to);
      if (edges.has(key)) continue;
      const drawn = scene.segments.find((segment) => segment.id === segmentId(from, to));
      if (drawn && !hiddenSegments.has(drawn.id)) continue;
    }
    own.push(index);
  }
  return own;
}

export type SectionPartsPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** The whole scene the press leaves behind: one history step, points included. */
      scene: Scene;
      /** Corner points in polygon order — what the class will read round the section. */
      corners: string[];
      /** Sides running along an edge of the figure: named here, never doubled (D-030). */
      alongEdges: string[];
      /** The button's own words. */
      label: string;
      /** The sentence the status line shows once the press is done. */
      message: string;
      /** Nothing is left to build. */
      done: boolean;
    };

/**
 * Whether the section's plane only touches what it cuts (`SectionContact`). There is nothing
 * to build on a contact — the vertex or edge it touches is the figure's own — so the presses
 * that build a section's corners are not offered on one.
 */
export function sectionIsContact(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): boolean {
  return resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id)?.contact != null;
}

/**
 * Whether the section is an oblique conic of a round solid. It has no corners, no area the
 * platform states as a task and no net, so the presses that build corners or ask for the area
 * are not offered on one (D-069).
 */
export function sectionIsConic(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): boolean {
  return resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id)?.geometry?.kind === 'conic';
}

/**
 * The section's polygon, when it has one.
 *
 * A circular section has corners nowhere, so «Построить вершины и стороны» is not the
 * question to ask about it — «Построить центр» is, and it lives in `planSectionCenter`
 * next door. This is where that fork is stated once, rather than at each of the four
 * presses that walk a polygon.
 */
function resolvedSection(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): { section: SceneSection; geometry: SectionPolygonGeometry } | string {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return tr('Сечение удалено');
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (!found) return tr('Сечение удалено');
  if (!found.geometry) return found.error ?? found.contact?.text ?? tr('Сечение не построено');
  if (found.geometry.kind === 'circle') return tr('Сечение — круг: у него нет вершин и сторон');
  if (found.geometry.kind === 'window') return tr('У плоскости нет вершин и сторон');
  if (found.geometry.kind === 'conic') return tr('Сечение ограничено кривой: у него нет вершин и сторон');
  if (found.geometry.polygon.length < 3) return tr('Это сечение — не многоугольник');
  return { section, geometry: found.geometry };
}

/** A point that defines the cut and is also tied to one of its supporting edges. */
function liesOnDefiningEdge(section: SceneSection, point: Scene['points'][number], a: string, b: string): boolean {
  if (sectionShifted(section)) return false;
  const plane = readPlaneRef(sectionPlaneRef(section));
  if (typeof plane === 'string') return false;
  const through = plane.form === 'points' || plane.form === 'parallel-line' ? plane.points : 'point' in plane ? [plane.point] : [];
  if (!through.includes(point.id)) return false;
  const def = point.def;
  return (
    (def.kind === 'ratio' || def.kind === 'midpoint' || (def.kind === 'on-line' && def.axis === undefined)) &&
    canonicalEdgeKey(def.a, def.b) === canonicalEdgeKey(a, b)
  );
}

/** Named exact corners in contour order, shared by the section outline and solids built on it. */
export function planSectionCorners(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
  options?: { found?: { section: SceneSection; geometry: SectionPolygonGeometry }; preserveDependency?: true },
): { ok: true; scene: Scene; corners: string[] } | { ok: false; reason: string } {
  const found = options?.found ?? resolvedSection(scene, resolved, faces, id);
  if (typeof found === 'string') return { ok: false, reason: found };
  const { section, geometry } = found;

  let next = scene;
  const corners: string[] = [];
  for (const [index, support] of geometry.supports.entries()) {
    if (support === null) {
      return {
        ok: false,
        reason:
          geometry.polygon.length > 0 && section.target !== undefined
            ? tr('Вершины этого сечения не выражаются точно: их нельзя назвать')
            : tr('Вершину сечения не удалось связать с фигурой'),
      };
    }
    if (support.kind === 'vertex') {
      corners.push(support.pointId);
      continue;
    }
    const def: PointDef = support.kind === 'surface' ? support.def : cornerDefinition(section, support.a, support.b);
    const at = geometry.polygon[index];
    if (!at) return { ok: false, reason: tr('Вершину сечения не удалось вычислить') };
    const structural =
      options?.preserveDependency && support.kind === 'edge'
        ? scene.points.find((point) => {
            if (!liesOnDefiningEdge(section, point, support.a, support.b)) return false;
            const position = resolved.byId.get(point.id)?.position;
            return position !== undefined && position !== null && vEq(position, at);
          })
        : undefined;
    const existing = findPointByDefinition(next, def) ?? structural ?? (options?.preserveDependency ? null : findPointAt(next, def));
    if (existing) {
      corners.push(existing.id);
      if (existing.hidden) {
        next = { ...next, points: next.points.map((point) => (point.id === existing.id ? { ...point, hidden: undefined } : point)) };
      }
      continue;
    }
    if (options?.preserveDependency) {
      const placed = placeDependentPoint(next, def, at, 'segment');
      if (typeof placed === 'string') return { ok: false, reason: placed };
      corners.push(placed.id);
      next = placed.scene;
      continue;
    }
    const added = addPoint(next, {
      name: suggestAuxName(next),
      role: 'aux',
      def,
      // The corner belongs to the construction that drew the side, so the ordinary
      // cleanup takes it away once nothing else needs it.
      origin: 'segment',
    });
    next = added.scene;
    corners.push(added.id);
  }

  return { ok: true, scene: next, corners };
}

/**
 * What «Построить вершины и стороны» would leave behind.
 *
 * The corners are added in polygon order, so their names run round the section the way a
 * teacher reads them off the board — and `labelPolygon` prefers an existing point's name
 * to its own `P₁, P₂`, so a presented solution will call them the same.
 */
export function planSectionParts(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): SectionPartsPlan {
  const found = resolvedSection(scene, resolved, faces, id);
  if (typeof found === 'string') return { ok: false, reason: found };
  const { section } = found;
  const named = planSectionCorners(scene, resolved, faces, id, { found });
  if (!named.ok) return named;
  const { corners } = named;
  let next = named.scene;

  const edges = new Set(
    faces.flatMap((face) => face.ids.map((point, index) => canonicalEdgeKey(point, face.ids[(index + 1) % face.ids.length]))),
  );

  const alongEdges: string[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    if (from === to) continue;
    if (edges.has(canonicalEdgeKey(from, to))) {
      // Named by the project's one display rule, so the sentence says «AB» whichever way
      // round the polygon walk happened to reach that side.
      alongEdges.push(
        faceRefsForDisplay(next, [from, to])
          .map((id) => pointName(next, id))
          .join(''),
      );
      continue;
    }
    // Born in the section's own colour: the side a teacher is looking at belongs to the
    // cut, and one object must not read as two (D-092). Recolouring the section afterwards
    // carries them along — `withSectionStyle`.
    next = withSegment(next, edges, from, to, 'drawn', { color: section.color, bold: section.bold });
  }

  // Named by the object's own name, not by the polygon walk: the walk may start at any
  // corner, and «сечение NMPQRK» in the strip beside «Сечение MNK» in the heading would be
  // two names for one thing.
  const names = describeSection(next, section);
  const along =
    alongEdges.length === 0
      ? ''
      : tr('; {{0}} {{1}} {{2}} по ребру многогранника — отдельная линия не нужна', [
          alongEdges.length === 1 ? tr('сторона') : tr('стороны'),
          alongEdges.join(', '),
          alongEdges.length === 1 ? tr('идёт') : tr('идут'),
        ]);
  return {
    ok: true,
    scene: next,
    corners,
    alongEdges,
    // The press is worth offering while anything at all is missing — a corner, or only a
    // side somebody deleted — so the label follows what the press would change, not the
    // number of points it would create.
    label: next === scene ? tr('Вершины и стороны уже построены') : tr('Построить вершины и стороны'),
    message:
      next === scene
        ? tr('{{0}}: вершины и стороны уже построены', [capitalize(names)])
        : tr('{{0}}: вершины и стороны построены{{1}}', [capitalize(names), along]),
    done: next === scene,
  };
}

/**
 * The axial section of a cylinder or a cone, as an object of the scene.
 *
 * An axial plane is the one section a round solid has of its own accord, and its plane is
 * written the way a teacher names it: the axis, and one point of the base circle. The rim
 * point is `rim-angle` at 0° — the same point «точка на окружности основания» puts there,
 * so pressing this twice, or pressing it after that button, reuses one point rather than
 * stacking two (D-039).
 *
 * A sphere has no such plane: it has a distinguished vertical direction and no
 * distinguished meridian (D-083), so it is refused here rather than given an arbitrary one.
 *
 * This replaces the old `add-axial-section`, which materialised the cut as loose points and
 * segments. That was a stored snapshot of an answer — exactly what D-092 rejects — and it
 * meant the platform had two ways to say «section». Now there is one: the object, and its
 * own «Построить вершины и стороны» gives the letters the old command used to give.
 */
export type AxialSectionPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** The scene with the rim point the plane is named by, added if it was missing. */
      scene: Scene;
      plane: [string, string, string];
      target: string;
      /** This axial section is already in the scene. */
      existing: boolean;
      message: string;
    };

export function planAxialSection(scene: Scene, resolved: ResolvedScene, bodyId: string): AxialSectionPlan {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return { ok: false, reason: tr('Круглое тело удалено') };
  if (body.kind === 'sphere') {
    return { ok: false, reason: tr('У шара нет единственной оси; задайте плоскость сечения тремя точками') };
  }
  const geometry = resolveBodies(scene, resolved).find((candidate) => candidate.id === bodyId)?.geometry;
  if (!geometry) return { ok: false, reason: tr('Тело не построено') };

  const def: PointDef = { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' };
  const standing = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
  let next = scene;
  let rim: string;
  if (standing) {
    rim = standing.id;
  } else {
    // `origin: 'segment'` for the same reason a section's corner carries it: the point
    // exists because this cut was asked for, and the ordinary cleanup takes it back once
    // nothing else needs it.
    const added = addPoint(scene, { name: suggestAuxName(scene), role: 'aux', def, origin: 'segment' });
    next = added.scene;
    rim = added.id;
  }

  const far = body.kind === 'cone' ? body.apex : body.top;
  const plane: [string, string, string] = [body.base, far, rim];
  const existing = scene.sections.some((section) => section.id === sectionId(plane, bodyId));
  return {
    ok: true,
    scene: next,
    plane,
    target: bodyId,
    existing,
    message: tr('Осевое сечение построено: {{0}}', [describeSection(next, { plane, target: bodyId })]),
  };
}

/** The axial section object of this body, when it stands in the scene. */
export function axialSectionOf(scene: Scene, bodyId: string): SceneSection | null {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body || body.kind === 'sphere') return null;
  const far = body.kind === 'cone' ? body.apex : body.top;
  const def: PointDef = { kind: 'rim-angle', bodyId, cap: 'base', angle: '0' };
  const rim = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
  if (!rim) return null;
  return sectionOnPlane(scene, [body.base, far, rim.id], bodyId);
}

/**
 * The section perpendicular to a round solid's axis, as an object of the scene.
 *
 * Its plane is named by three exact points of the lateral surface, half-way up — the same
 * three `transverseSectionPoints` has always produced. Until now they went straight into
 * the task's fields and no object was made, so the drawing showed the cut only while a
 * solution was open. Now the object is built, and the task is filled from it by the very
 * «Найти площадь этого сечения» a section of the polyhedron offers: one route in, one
 * route back, whatever is being cut.
 */
export function planTransverseSection(scene: Scene, bodyId: string): AxialSectionPlan {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return { ok: false, reason: tr('Круглое тело удалено') };
  const definitions = transverseSectionPoints(body);
  if (!definitions) {
    return { ok: false, reason: tr('У шара нет выделенной оси; задайте плоскость сечения тремя точками') };
  }
  let next = scene;
  const plane: string[] = [];
  for (const def of definitions) {
    const standing = findPointByDefinition(next, def) ?? findPointAt(next, def);
    if (standing) {
      plane.push(standing.id);
      continue;
    }
    const added = addPoint(next, { name: suggestAuxName(next), role: 'aux', def, origin: 'segment' });
    next = added.scene;
    plane.push(added.id);
  }
  const named = plane as [string, string, string];
  return {
    ok: true,
    scene: next,
    plane: named,
    target: bodyId,
    existing: scene.sections.some((section) => section.id === sectionId(named, bodyId)),
    message: tr('Поперечное сечение построено: {{0}}', [describeSection(next, { plane: named, target: bodyId })]),
  };
}

/** The transverse section object of this body, when it stands in the scene. */
export function transverseSectionOf(scene: Scene, bodyId: string): SceneSection | null {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  const definitions = body ? transverseSectionPoints(body) : null;
  if (!definitions) return null;
  const plane: string[] = [];
  for (const def of definitions) {
    const standing = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
    if (!standing) return null;
    plane.push(standing.id);
  }
  return sectionOnPlane(scene, plane, bodyId);
}

/**
 * What «Построить центр» would leave behind.
 *
 * A circular section has no corners, so the press a polygon gets would be a lie about it:
 * «построить вершины» of a circle names nothing. What a class does draw is the centre — the
 * foot of the perpendicular from the sphere's centre, or the point where the axis meets the
 * plane — and both are definitions the platform already has, so nothing new is invented for
 * this object (D-039).
 *
 * `null` for a section that is not a circle; the polygon's own press answers there.
 */
export function planSectionCenter(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): SectionCenterPlan | null {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return null;
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (found?.geometry?.kind !== 'circle') return null;
  const body = scene.bodies.find((candidate) => candidate.id === section.target);
  if (!body) return { ok: false, reason: tr('Тело этого сечения удалено') };
  // The centre of a sphere's circle is the foot of a perpendicular onto the plane, and no foot
  // definition carries a share, so the press waits for the plane to come back rather than naming
  // the centre of a different circle. A point on the axis of a cylinder or a cone does carry it.
  if (sectionShifted(section) && body.kind === 'sphere') {
    return {
      ok: false,
      reason: tr('Центр строится только у сечения плоскостью {{0}}: верните её на место кнопкой «Вернуть»', [
        sectionPlaneName(scene, section),
      ]),
    };
  }

  const plane = { refs: [...section.plane], ...(section.form === undefined ? {} : { form: section.form }) };
  const def: PointDef =
    body.kind === 'sphere'
      ? // The centre of the circle of a sphere section is the foot of the perpendicular from the
        // sphere's centre onto the plane.
        { kind: 'foot-plane', point: body.center, ...plane }
      : // For a cylinder and a cone the plane is perpendicular to the axis, and the centre is the
        // point where it meets the axis: the very line the body is built on.
        {
          kind: 'cross-plane',
          a: body.base,
          b: body.kind === 'cone' ? body.apex : body.top,
          ...plane,
          ...(sectionShifted(section) && section.shift !== undefined ? { shift: section.shift } : {}),
        };

  const existing = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
  if (existing) {
    return {
      ok: true,
      scene,
      pointId: existing.id,
      label: tr('Центр построен ({{0}})', [pointName(scene, existing.id)]),
      message: tr('{{0}}: центр уже построен', [capitalize(describeSection(scene, section))]),
      done: true,
    };
  }
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def,
    // As with the section's vertices: the point appeared together with the construction and goes
    // away with it, when nothing else needs it.
    origin: 'segment',
  });
  return {
    ok: true,
    scene: added.scene,
    pointId: added.id,
    label: tr('Построить центр'),
    message: tr('{{0}}: центр построен — {{1}}', [capitalize(describeSection(added.scene, section)), pointName(added.scene, added.id)]),
    done: false,
  };
}

export type SectionCenterPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /** The whole scene the press leaves behind: one history step. */
      scene: Scene;
      pointId: string;
      /** The button's own words. */
      label: string;
      /** The sentence the status line shows once the press is done. */
      message: string;
      /** The centre already stands there. */
      done: boolean;
    };

/**
 * Constructions this section left behind after the figure changed.
 *
 * A corner is recognised by its definition, so a `cross-plane` point written against this
 * plane on an edge the polygon no longer crosses is this section's own leftover and
 * nobody else's. Only such a point is called stale, and only a segment between two of them
 * joins it: a line with a vertex of the figure at one end may be somebody else's work, and
 * a rebuild that guessed would take away what nobody asked it to.
 */
export function staleSectionParts(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): { points: string[]; segments: string[] } {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { points: [], segments: [] };
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);

  /** Edges the polygon crosses right now: a corner on any other edge is out of date. */
  const wanted = new Set<string>();
  const corners: string[] = [];
  // A circular section has nothing that can go stale: its centre is written against the
  // plane, and the plane is the object. Only a polygon's corners are asked about.
  const polygon = found?.geometry?.kind === 'polygon' ? found.geometry : null;
  const places = polygon ? sectionCorners(scene, section, polygon, resolved) : [];
  if (polygon) {
    for (const [index, support] of polygon.supports.entries()) {
      if (!support) continue;
      if (support.kind === 'vertex') {
        corners.push(support.pointId);
        continue;
      }
      if (support.kind === 'surface') {
        // A surface point belongs to the body, not to this cut: it survives the figure
        // changing shape, so it is never a leftover of the section.
        corners.push(places[index]?.pointId ?? `#unbuilt-${index}`);
        continue;
      }
      wanted.add(canonicalEdgeKey(support.a, support.b));
      corners.push(places[index]?.pointId ?? `#unbuilt-${index}`);
    }
  }

  // A corner written against another position of the plane is past as well: after a move
  // the same edge is crossed elsewhere, and the old point stands where the cut was.
  const points = scene.points
    .filter(
      (point) =>
        point.def.kind === 'cross-plane' &&
        ownedCorner(section, point.def) &&
        (!wanted.has(canonicalEdgeKey(point.def.a, point.def.b)) || !sameShare(point.def.shift, currentShift(section))),
    )
    .map((point) => point.id);
  const gone = new Set(points);
  /** The sides the current polygon asks for; anything else between own corners is past. */
  const sides = new Set<string>();
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    if (from !== to) sides.add(segmentId(from, to));
  }
  const ownCorner = new Set(scene.points.filter((point) => ownedCorner(section, point.def)).map((point) => point.id));
  const segments = scene.segments
    .filter(
      (segment) =>
        segment.kind === 'drawn' &&
        (gone.has(segment.a) || gone.has(segment.b) || (ownCorner.has(segment.a) && ownCorner.has(segment.b) && !sides.has(segment.id))),
    )
    .map((segment) => segment.id);
  return { points, segments };
}

/** The share a corner of this section is written with right now; absent while unmoved. */
function currentShift(section: SceneSection): string | undefined {
  return sectionShifted(section) ? section.shift : undefined;
}

/** The segments a «Убрать вершины и стороны» press takes away, with their owned points. */
export function sectionPartSegments(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): string[] {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return [];
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  const corners: string[] = [];
  if (found?.geometry?.kind === 'polygon') {
    for (const place of sectionCorners(scene, section, found.geometry, resolved)) {
      if (place.pointId) corners.push(place.pointId);
    }
  }
  const owned = new Set([...corners, ...scene.points.filter((point) => ownedCorner(section, point.def)).map((point) => point.id)]);
  return scene.segments
    .filter((segment) => segment.kind === 'drawn' && owned.has(segment.a) && owned.has(segment.b))
    .map((segment) => segment.id);
}

/**
 * What this section put on the drawing, and what a deletion of the object leaves standing.
 *
 * Deleting a section removes only the object: its corners are ordinary points written
 * against the three points of the plane, and its sides ordinary segments, so no cascade
 * touches them (D-047 asks only when an operation takes more than it was given). The status
 * line has to say so, and it says it about the same things «Убрать вершины и стороны» would
 * take — one notion of «the section's own construction», not a second one written for a
 * message.
 *
 * A corner that is a vertex of the figure is nobody's construction and never counts here;
 * that is why a cut whose every corner is a vertex, and whose sides nobody has drawn,
 * leaves nothing behind and says nothing.
 */
export function sectionOwnConstructions(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): { points: string[]; segments: string[] } {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return { points: [], segments: [] };
  return {
    points: scene.points.filter((point) => ownedCorner(section, point.def)).map((point) => point.id),
    segments: sectionPartSegments(scene, resolved, faces, id),
  };
}

/**
 * The section whose side this drawn line is, if it is one.
 *
 * Once «Построить вершины и стороны» has run, the outline a class is looking at is drawn
 * by ordinary segments, and a press on it names the segment — rightly, because its
 * midpoint is a construction a teacher asks for. But the whole the line belongs to then
 * has no route from the part: the object's own actions live one click away on a fill that
 * a teacher has no reason to aim at. This answers «what is this a side of» so that the inspector
 * can offer the way up (D-092).
 */
export function sectionOfSide(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], segment: string): SceneSection | null {
  for (const section of scene.sections) {
    if (sectionPartSegments(scene, resolved, faces, section.id).includes(segment)) return section;
  }
  return null;
}

/**
 * The section's look, carried onto the sides its own press drew.
 *
 * «Построить вершины и стороны» turns the sides into ordinary segments, and from that
 * moment the section stops drawing its own line over them. Without this the object splits
 * in two: the swatch says «синий», the fill obeys it, and the outline the class is looking
 * at keeps the colour it was born with. One object is one colour, so a change to the
 * section reaches the lines that stand for it (D-092).
 *
 * Only the sides this section drew are touched — `sectionOwnConstructions`, the same
 * notion «Убрать вершины и стороны» removes. A side the teacher recoloured by hand is
 * therefore overwritten too, and deliberately: it is part of the cut, not a line of its
 * own, and the alternative is a section nobody can paint.
 */
export function withSectionStyle(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[], id: string): Scene {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return scene;
  const sides = new Set(sectionPartSegments(scene, resolved, faces, id));
  if (sides.size === 0) return scene;
  let changed = false;
  const segments = scene.segments.map((segment) => {
    if (!sides.has(segment.id)) return segment;
    const color = section.color;
    const bold = section.bold === true;
    if (segment.color === color && (segment.bold === true) === bold) return segment;
    changed = true;
    const next = { ...segment };
    if (color === undefined) delete next.color;
    else next.color = color;
    if (bold) next.bold = true;
    else delete next.bold;
    return next;
  });
  return changed ? { ...scene, segments } : scene;
}

/** How much of this section's own drawing already stands, and whether it still fits. */
export interface SectionPartsState {
  /** Corners of the current polygon that already have their point. */
  built: number;
  /** Corners of the current polygon in all. */
  total: number;
  /** Constructions left over from an earlier shape of the figure or position of the plane. */
  stale: number;
  /**
   * Some of those leftovers were built on another position of the plane: the section was
   * moved (`SceneSection.shift`) after its letters were given. The rebuild then says so,
   * rather than blaming a figure nobody changed.
   */
  moved: boolean;
  /**
   * How much of what stands is *this section's own* — the count «Убрать вершины и стороны»
   * would take away.
   *
   * It is not `built`. A corner that fell on a vertex of the figure is named by that vertex
   * and belongs to nobody, so a cut like `ACB₁` of a cube reads `built: 3` the moment it is
   * created, before a single press. Offering a red «Убрать» there is a promise the press
   * cannot keep: it would find nothing to remove. `sectionOwnConstructions` is the one
   * notion of «the section's own construction», and this is its size.
   */
  own: number;
}

export function sectionPartsState(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): SectionPartsState | null {
  const section = scene.sections.find((candidate) => candidate.id === id);
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (!section || found?.geometry?.kind !== 'polygon') return null;
  const places = sectionCorners(scene, section, found.geometry, resolved);
  const leftovers = staleSectionParts(scene, resolved, faces, id);
  const own = sectionOwnConstructions(scene, resolved, faces, id);
  const shift = currentShift(section);
  return {
    built: places.filter((place) => place.pointId !== null).length,
    total: places.length,
    stale: leftovers.points.length + leftovers.segments.length,
    own: own.points.length + own.segments.length,
    moved: scene.points.some(
      (point) => leftovers.points.includes(point.id) && point.def.kind === 'cross-plane' && !sameShare(point.def.shift, shift),
    ),
  };
}

/**
 * Three points of a plane taken from a pair of selected objects.
 *
 * «Через ребро AB и точку M» is the commonest school phrasing there is, and two parallel
 * lines are a standard one too. The pair is already named on the drawing, so the plane it
 * fixes can be built outright — the same thought as `planLineIntersection` next door.
 *
 * **Which three points get stored**, since they decide the identity and the spoken name:
 * the first line's two ends in their display traversal, then the outside point — for a
 * pair of lines, the first end of the second line that does not lie on the first. So
 * «ребро AB и точка M» is stored, and named, ABM.
 */
export type SectionPlanePlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      /**
       * The plane that will be stored, as the teacher gave it (D-097) and in the section's
       * own flat shape: three points in the order they will be read, or the ids of a
       * parallel construction with its `form`.
       */
      plane: string[];
      form?: PointPlaneForm;
      equation?: SceneSection['equation'];
      /** What is cut; absent means the polyhedron, as on the object itself. */
      target?: string;
      /** The button's own words, naming the plane it will build. */
      label: string;
      /** This section is already in the scene: the same plane is the same object (D-039). */
      existing: boolean;
    };

/** Does this point lie on the line through a and b — exactly, in the radical field? */
function onLine(point: V3, a: V3, b: V3): boolean {
  return planeFromPoints(a, b, point) === null;
}

/** Do these two lines lie in one plane? The scalar triple product decides, exactly. */
function coplanar(a: V3, b: V3, c: V3, d: V3): boolean {
  return radIsZero(vDot(vCross(vSub(b, a), vSub(d, c)), vSub(c, a)));
}

/**
 * A plane, given the way the teacher gave it, against the thing it cuts.
 *
 * The «Сечение» form of «+ Добавить объект», the actions that collect the plane on the
 * drawing and the reducer ask this one function, so the refusal a teacher reads before the
 * press is the same sentence in every place, and none of them owns a second copy of the
 * rule. It checks, in order: the construction is well formed (`readPlaneRef`), its points
 * have coordinates, the target exists, the construction fixes a plane (`resolvePlaneDef` —
 * «прямая лежит в плоскости», «прямые параллельны»), the plane really cuts the chosen body
 * (a contact is refused, D-069), and the same plane over that same body is not already an
 * object of the scene (D-039).
 *
 * `target` is the object's own spelling — absent means the polyhedron.
 */
export function planSectionByDefinition(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  ref: PointPlaneRef,
  target?: string,
): SectionPlanePlan {
  const structure = readPlaneRef(ref, { exactlyThree: ref.form === undefined });
  if (typeof structure === 'string') {
    return { ok: false, reason: ref.form === undefined ? tr('Выберите три разные точки.') : `${structure}.` };
  }
  // A plane of the coordinate frame is a plane in space; a polyhedron or a solid is not cut by it (D-102, D-103).
  if (isCoordinatePlaneForm(ref.form) && target !== SPACE_TARGET) {
    return { ok: false, reason: tr('Плоскость системы координат — плоскость в пространстве, а не секущая плоскость тела.') };
  }
  if (ref.form === 'equation' && target !== SPACE_TARGET) {
    return { ok: false, reason: tr('Уравнение задаёт вспомогательную плоскость в пространстве.') };
  }
  if (ref.form === 'tangent-generator' && target !== SPACE_TARGET) {
    return { ok: false, reason: tr('Касательная плоскость — плоскость в пространстве, а не секущая плоскость тела.') };
  }
  const missing = ref.refs.find((id) => !resolved.byId.get(id)?.position);
  if (missing !== undefined) {
    return { ok: false, reason: tr('Точка {{0}} не вычислена.', [pointName(scene, missing)]) };
  }
  const against = sectionTarget(scene, resolved, faces, target);
  if (typeof against === 'string') return { ok: false, reason: `${against}.` };
  const stored = {
    plane: [...ref.refs],
    ...(ref.form === undefined ? {} : { form: ref.form }),
    ...(structure.form === 'equation' ? { equation: structure.equation } : {}),
  };
  const plane = sectionBasePlane(scene, resolved, stored);
  if (typeof plane === 'string') return { ok: false, reason: `${plane}.` };
  const outcome = planeOutcome(scene, plane, against);
  if (!outcome.ok) return { ok: false, reason: `${outcome.reason}.` };
  return {
    ok: true,
    ...stored,
    ...(target === undefined ? {} : { target }),
    label:
      target === SPACE_TARGET
        ? tr('Построить плоскость {{0}}', [describePlane(scene, ref, 'phrase')])
        : tr('Построить сечение плоскостью {{0}}', [sectionPlaneName(scene, stored)]),
    existing: scene.sections.some((section) => section.id === sectionId(sectionPlaneRef(stored), target)),
  };
}

/** Three points of a plane, named one by one: `planSectionByDefinition` for that form. */
export function planSectionByPoints(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  plane: readonly [string, string, string],
  target?: string,
): SectionPlanePlan {
  return planSectionByDefinition(scene, resolved, faces, { refs: [...plane] }, target);
}

/**
 * What «Построить сечение на чертеже» in «Данные задачи» would do.
 *
 * `null` when the task has no such press at all — another kind, or a plane the teacher has
 * not finished naming. Otherwise the press is offered, and when it is unavailable it says
 * why: a disabled entry that explains itself is how every other action in this project
 * refuses (D-069).
 *
 * **The task's target decides what is cut**, and the object is built against that same
 * target: a «Сечение плоскостью» task over a cylinder puts the cut of the *cylinder* on the
 * drawing. Building the polyhedron's cross-section there instead would be an exact polygon
 * of the wrong body — not an approximation, but an answer to a question nobody asked.
 *
 * Everything else is `planSectionByPoints`, the very question the «Сечение» form asks
 * before its own press, so one plane is refused in one sentence wherever it is named.
 */
export function planSectionFromTask(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  kind: TaskKind,
  slots: Readonly<Record<string, SlotValue>>,
): SectionPlanePlan | null {
  if (!isSectionTask(kind)) return null;
  const plane = slotPlaneRef(slots.plane);
  if (!plane || typeof readPlaneRef(plane, { exactlyThree: plane.form === undefined }) === 'string') return null;
  return planSectionByDefinition(scene, resolved, faces, plane, sectionTargetOfTask(taskTarget(kind, slots)));
}

export function planSectionPlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  selections: readonly [SceneObjectSelection, SceneObjectSelection],
  target?: string,
): SectionPlanePlan {
  const at = (id: string): V3 | null => resolved.byId.get(id)?.position ?? null;
  const lines = selections.filter(isLineSelection);
  const points = selections.filter((selection) => selection.kind === 'point');
  if (lines.length === 0)
    return { ok: false, reason: tr('Плоскость задают прямая и точка вне её или две различные прямые в одной плоскости.') };

  /** The line's own two ends, in the traversal that names it — «ребро AB», not «BA». */
  const endsOf = (selection: LineSelection): [string, string] => {
    const [first, second] = faceRefsForDisplay(scene, selection.pointIds);
    return [first, second];
  };

  let plane: [string, string, string] | null = null;
  if (lines.length === 1 && points.length === 1) {
    const [first, second] = endsOf(lines[0]);
    const outside = points[0].kind === 'point' ? points[0].id : '';
    const positions = [at(first), at(second), at(outside)];
    if (positions.some((position) => position === null)) {
      return { ok: false, reason: tr('У одной из точек, задающих прямую, или у выбранной точки нет координат.') };
    }
    const [one, two, three] = positions as [V3, V3, V3];
    if (onLine(three, one, two)) {
      return { ok: false, reason: tr('Точка {{0}} лежит на этой прямой: плоскость ими не задана.', [pointName(scene, outside)]) };
    }
    plane = [first, second, outside];
  } else if (lines.length === 2) {
    const [firstLine, secondLine] = lines;
    const [a, b] = endsOf(firstLine);
    const [c, d] = endsOf(secondLine);
    if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) {
      return { ok: false, reason: tr('Выберите две разные прямые.') };
    }
    const positions = [at(a), at(b), at(c), at(d)];
    if (positions.some((position) => position === null)) {
      return { ok: false, reason: tr('У одной из точек, задающих прямую, нет координат.') };
    }
    const [one, two, three, four] = positions as [V3, V3, V3, V3];
    if (!coplanar(one, two, three, four)) {
      return { ok: false, reason: tr('Прямые скрещиваются: через них не проходит одна плоскость.') };
    }
    // The first end of the second line that is not on the first: intersecting lines give
    // the far end, parallel lines give the nearest. Either way one rule, and the stored
    // triple is «both ends of the first line, then this point».
    const outside = [c, d].find((_, index) => !onLine([three, four][index], one, two));
    if (outside === undefined) {
      return { ok: false, reason: tr('Прямые совпадают: плоскость ими не задана.') };
    }
    plane = [a, b, outside];
  } else {
    return { ok: false, reason: tr('Плоскость задают прямая и точка вне её или две различные прямые в одной плоскости.') };
  }

  // The same question the «Сечение» form asks before its own press, asked by the same
  // function: a plane that touches the figure at one vertex is refused here too, and in
  // the same words (D-069). A pair of named lines always cuts the polyhedron — a round
  // solid carries no lines to name — so the target here is the polyhedron or, in a scene
  // without one, the plane in space.
  return planSectionByDefinition(scene, resolved, faces, { refs: plane }, target);
}

/** The sentence a parallel plane through a moved section is refused with. */
const MOVED_SECTION_PARALLEL = tr('Сечение перенесено: сначала верните плоскость кнопкой «Вернуть»');

/** One section of the polyhedron the actions of this module would build, and the plane it stands on. */
interface PlannedSection {
  ref: PointPlaneRef;
  plan: Extract<SectionPlanePlan, { ok: true }>;
}

/**
 * A plane read off the objects the teacher named on the drawing, then planned like any
 * other (`planSectionByDefinition`). The actions «через точку параллельно прямой», «через
 * прямую параллельно другой прямой» and «параллельно грани или сечению» all end here, so a
 * plane is refused in one sentence whichever button asked.
 *
 * The operand sets, in the order the teacher named them:
 * - two points and a line → `parallel-line`: through the points, parallel to the line;
 * - a point and two lines → `parallel-lines`: through the point, parallel to both;
 * - two lines → `parallel-line`: through the first, parallel to the second — skew lines
 *   only; intersecting lines fix a plane of their own and are sent to the other button;
 * - a point and a face or a section → `parallel-plane` (`planeParallelThrough` for a section,
 *   which never nests one plane inside another).
 *
 * `ref` is the construction as far as it could be read, so that a refused action can still
 * carry the definition it would have built; it is null when the operands name none. What is
 * cut is always the polyhedron, like every action that collects its plane on the drawing.
 */
export function planSectionThrough(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  selections: readonly SceneObjectSelection[],
  target?: string,
): { ref: PointPlaneRef | null; plan: SectionPlanePlan } {
  const refuse = (reason: string) => ({ ref: null, plan: { ok: false, reason } as SectionPlanePlan });
  const through = (ref: PointPlaneRef) => ({ ref, plan: planSectionByDefinition(scene, resolved, faces, ref, target) });
  const endsOf = (selection: LineSelection): [string, string] => {
    const [first, second] = faceRefsForDisplay(scene, selection.pointIds);
    return [first, second];
  };
  const points = selections.flatMap((selection) => (selection.kind === 'point' ? [selection.id] : []));
  const lines = selections.filter(isLineSelection).map(endsOf);
  const face = selections.find((selection) => selection.kind === 'face');
  const section = selections.find((selection) => selection.kind === 'section');

  if (selections.length === 3 && points.length + lines.length === 3 && points.length >= 1 && lines.length >= 1) {
    return points.length === 2
      ? through({ refs: [...points, ...lines[0]], form: 'parallel-line' })
      : through({ refs: [points[0], ...lines[0], ...lines[1]], form: 'parallel-lines' });
  }

  if (selections.length === 2 && lines.length === 2) {
    const [a, b] = lines[0];
    const [c, d] = lines[1];
    if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) return refuse(tr('Выберите две разные прямые.'));
    const at = [a, b, c, d].map((id) => resolved.byId.get(id)?.position ?? null);
    if (at.every((position) => position !== null)) {
      const [one, two, three, four] = at as [V3, V3, V3, V3];
      const direction = vCross(vSub(two, one), vSub(four, three));
      const parallel = radIsZero(direction.x) && radIsZero(direction.y) && radIsZero(direction.z);
      // Lines in one plane that are not parallel meet: the plane through them is fixed, and
      // «параллельно» would be a false word for it (D-013). Parallel lines are refused by
      // the plane's own resolution, in its own sentence.
      if (!parallel && coplanar(one, two, three, four)) {
        return refuse(
          target === SPACE_TARGET
            ? tr('Прямые пересекаются: плоскость через них строится кнопкой «Построить плоскость через эту прямую и точку…».')
            : tr('Прямые пересекаются: сечение через них строится кнопкой «Построить сечение через эту прямую и точку…».'),
        );
      }
    }
    return through({ refs: [a, b, c, d], form: 'parallel-line' });
  }

  if (selections.length === 2 && points.length === 1 && (face || section)) {
    if (face?.kind === 'face') {
      return through({ refs: [points[0], ...faceRefsForDisplay(scene, face.ids)], form: 'parallel-plane' });
    }
    const cut = scene.sections.find((candidate) => section?.kind === 'section' && candidate.id === section.id);
    if (!cut) return refuse(tr('Такого сечения нет.'));
    if (sectionShifted(cut)) return refuse(`${MOVED_SECTION_PARALLEL}.`);
    const ref = planeParallelThrough(sectionPlaneRef(cut), points[0]);
    if (typeof ref === 'string') return refuse(`${ref}.`);
    // A plane read as perpendicular to an axis fixes a plane for any point, so a point already in the plane is refused here:
    // the parallel plane through it would be the plane itself.
    if (isCoordinatePlaneForm(cut.form)) {
      const base = sectionBasePlane(scene, resolved, cut);
      const at = resolved.byId.get(points[0])?.position;
      if (typeof base !== 'string' && at && radIsZero(vDot(base.normal, vSub(at, base.point)))) {
        return refuse(
          tr('Точка {{0}} лежит в плоскости {{1}}: параллельная ей плоскость через эту точку — сама эта плоскость.', [
            pointName(scene, points[0]),
            spacePlaneName(scene, sectionPlaneRef(cut)),
          ]),
        );
      }
    }
    return through(ref);
  }

  return refuse(tr('Выберите точки, прямые, грань или сечение, которыми задаётся плоскость.'));
}

/**
 * The two parallel sections through a pair of skew lines: the plane through `a` parallel to
 * `b`, and the plane through `b` parallel to `a`. Through skew lines there is exactly one
 * such pair of planes, which is what makes it worth a button of its own (D-072).
 *
 * The pair is refused whole when the lines are not skew, or when either plane does not cut
 * the polyhedron — building one of two without a word would be an answer to a smaller
 * question than the one asked. A section that is already in the scene is not an obstacle:
 * the press builds the other, and `done` says when nothing is left to build.
 */
export type ParallelSectionPairPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      label: string;
      /** The two sections, the plane through the first line first. */
      sections: readonly [PlannedSection, PlannedSection];
      /** Both are already objects of the scene. */
      done: boolean;
    };

export function planParallelSectionPair(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  lines: readonly [readonly [string, string], readonly [string, string]],
): ParallelSectionPairPlan {
  const [[a, b], [c, d]] = lines;
  if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) return { ok: false, reason: tr('Выберите две разные прямые.') };
  const at = [a, b, c, d].map((id) => resolved.byId.get(id)?.position ?? null);
  if (at.some((position) => position === null)) return { ok: false, reason: tr('У одной из точек, задающих прямую, нет координат.') };
  const [one, two, three, four] = at as [V3, V3, V3, V3];
  if (coplanar(one, two, three, four)) {
    return { ok: false, reason: NOT_SKEW_PAIR };
  }
  const first = edgeName(scene, a, b);
  const second = edgeName(scene, c, d);
  const planned: PlannedSection[] = [];
  for (const [refs, of, to] of [
    [[a, b, c, d], first, second],
    [[c, d, a, b], second, first],
  ] as const) {
    const ref: PointPlaneRef = { refs: [...refs], form: 'parallel-line' };
    const plan = planSectionByDefinition(scene, resolved, faces, ref);
    if (!plan.ok) return { ok: false, reason: tr('Сечение через {{0}} ∥ {{1}} не строится. {{2}}', [of, to, plan.reason]) };
    planned.push({ ref, plan });
  }
  const [x, y] = planned;
  return {
    ok: true,
    label: tr('Построить сечения через {{0}} ∥ {{1}} и через {{2}} ∥ {{3}}', [first, second, second, first]),
    sections: [x, y],
    done: x.plan.existing && y.plan.existing,
  };
}
