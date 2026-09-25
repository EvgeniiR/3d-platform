/**
 * The letters and the lines a section needs to be talked about.
 *
 * The object itself draws the cut (D-092); this module turns that drawing into named
 * points and ordinary segments, so that «найдём MN» has something to point at. Every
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
import { vCross, vDot, vSub, type V3 } from '../math/vec3';
import type { FigureFace } from '../model/figure';
import { resolveBodies } from '../model/bodies';
import { transverseSectionPoints } from '../model/transverseSection';
import {
  resolveSections,
  sectionOutcome,
  sectionTarget,
  type SectionPolygonGeometry,
} from '../model/sections';
import {
  addPoint,
  canonicalEdgeKey,
  describeSection,
  faceRefsForDisplay,
  findPointAt,
  findPointByDefinition,
  planeShare,
  pointName,
  sameShare,
  sectionId,
  sectionOnPlane,
  segmentId,
  suggestAuxName,
  withSegment,
} from '../model/scene';
import type { PointDef, ResolvedScene, Scene, SceneSection } from '../model/types';
import { FIGURE_TARGET, getTaskSpec, taskTarget, type SlotSpec, type TaskKind } from '../solve/types';
import { isLineSelection, type LineSelection, type SceneObjectSelection } from './selection';

/**
 * The object's own spelling of a task target.
 *
 * The task writes the polyhedron as `FIGURE_TARGET`, because an empty field has to mean
 * something; the object writes it as an absent `target`, because an absent field means
 * the same thing (D-092). One converter, so that no surface invents a third spelling of
 * one choice.
 */
export function sectionTargetOfTask(target: string | null): string | undefined {
  return target === null || target === FIGURE_TARGET ? undefined : target;
}

/**
 * The section standing on the plane this task field names, if the scene holds one.
 *
 * One answer to «какое сечение стоит в этом поле», asked by the task panel, by the
 * highlight a statement reference draws, and by the section's own inspector. A task field
 * holds three points and nothing else (D-061, D-039) — the object is recognised from them,
 * never stored a second time — so every surface has to ask the same question, and asking
 * it in three places is how the three answers would start to differ.
 *
 * Only a field that fixes a plane can hold one: three vertices of a triangle are three
 * points, and whoever filled that field did not name a plane (`slotTakes`). What is cut
 * comes from the task's own target field, so a task about a cylinder does not recognise a
 * section of the polyhedron in its three points; a task that has no target field asks
 * about the polyhedron, exactly as an empty one does.
 */
export function sectionOfTaskField(
  scene: Scene,
  kind: TaskKind,
  slots: Record<string, readonly string[]>,
  key: string,
): SceneSection | null {
  const spec = getTaskSpec(kind).slots.find((slot) => slot.key === key);
  if (!spec?.plane) return null;
  const section = sectionOnPlane(scene, slots[key] ?? [], sectionTargetOfTask(taskTarget(kind, slots)));
  // The field names the plane through its three points. A section moved off them keeps its
  // identity (D-039) but is another plane, so the task no longer speaks about its cut: the
  // statement lights the three points instead, and the inspector names no field.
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

/** The task field, if any, that names this section — «задача спрашивает про это сечение». */
export function taskFieldOfSection(
  scene: Scene,
  kind: TaskKind,
  slots: Record<string, readonly string[]>,
  id: string,
): SlotSpec | null {
  return getTaskSpec(kind).slots.find(
    (slot) => slot.plane && sectionOfTaskField(scene, kind, slots, slot.key)?.id === id,
  ) ?? null;
}

/**
 * The definition a corner lying inside an edge is built from.
 *
 * Written against the plane the section draws right now: the three points, and the share
 * the plane is moved by when it is. So a corner of a moved section lies on the moved cut,
 * and after the next move it is recognised as a leftover by that share (`staleSectionParts`).
 */
export function cornerDefinition(section: SceneSection, a: string, b: string): PointDef {
  return {
    kind: 'cross-plane',
    a,
    b,
    refs: [...section.plane],
    ...(sectionShifted(section) && section.shift !== undefined ? { shift: section.shift } : {}),
  };
}

/**
 * Is this point one of *this* section's corners — by its definition, not by its place.
 *
 * A `cross-plane` point written against the same three plane points belongs to this
 * section whichever edge it sits on and whatever share it was moved by, and that is what
 * lets the rebuild recognise a corner left over from an earlier shape of the figure or an
 * earlier position of the plane. The order of the three does not matter: they name one
 * plane.
 */
export function ownedCorner(section: SceneSection, def: PointDef): boolean {
  if (def.kind !== 'cross-plane') return false;
  const plane = [...section.plane].sort().join('|');
  return [...def.refs].sort().join('|') === plane;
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
    const def: PointDef = support.kind === 'surface'
      ? support.def
      : cornerDefinition(section, support.a, support.b);
    const at = geometry.polygon[index];
    const pointId = findPointByDefinition(scene, def)?.id
      ?? (at ? standing.get(pointKey(at)) ?? null : null);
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
export function sectionIsContact(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): boolean {
  return resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id)?.contact != null;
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
  if (!section) return 'Сечение удалено';
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  if (!found) return 'Сечение удалено';
  if (!found.geometry) return found.error ?? found.contact?.text ?? 'Сечение не построено';
  if (found.geometry.kind === 'circle') return 'Сечение — круг: у него нет вершин и сторон';
  if (found.geometry.polygon.length < 3) return 'У этого сечения нет многоугольника';
  return { section, geometry: found.geometry };
}

/**
 * What «Построить вершины и стороны» would leave behind.
 *
 * The corners are added in polygon order, so their names run round the section the way a
 * teacher reads them off the board — and `labelPolygon` prefers an existing point's name
 * to its own `P₁, P₂`, so a presented solution will call them the same.
 */
export function planSectionParts(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): SectionPartsPlan {
  const found = resolvedSection(scene, resolved, faces, id);
  if (typeof found === 'string') return { ok: false, reason: found };
  const { section, geometry } = found;

  const edges = new Set(faces.flatMap((face) => face.ids.map((point, index) => (
    canonicalEdgeKey(point, face.ids[(index + 1) % face.ids.length])
  ))));

  let next = scene;
  const corners: string[] = [];
  for (const [index, support] of geometry.supports.entries()) {
    if (support === null) {
      return {
        ok: false,
        reason: geometry.polygon.length > 0 && section.target !== undefined
          ? 'Вершины этого сечения не выражаются точно: их нельзя назвать'
          : 'Вершину сечения не удалось связать с фигурой',
      };
    }
    if (support.kind === 'vertex') {
      corners.push(support.pointId);
      continue;
    }
    const def: PointDef = support.kind === 'surface'
      ? support.def
      : cornerDefinition(section, support.a, support.b);
    // This very definition first, and only then a point that already stands in the place —
    // a twin would hide the conflict (D-039).
    const existing = findPointByDefinition(next, def) ?? findPointAt(next, def);
    if (existing) {
      corners.push(existing.id);
      if (existing.hidden) {
        next = { ...next, points: next.points.map((point) => (
          point.id === existing.id ? { ...point, hidden: undefined } : point
        )) };
      }
      continue;
    }
    const at = geometry.polygon[index];
    if (!at) return { ok: false, reason: 'Вершину сечения не удалось вычислить' };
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

  const alongEdges: string[] = [];
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    if (from === to) continue;
    if (edges.has(canonicalEdgeKey(from, to))) {
      // Named by the project's one display rule, so the sentence says «AB» whichever way
      // round the polygon walk happened to reach that side.
      alongEdges.push(faceRefsForDisplay(next, [from, to]).map((id) => pointName(next, id)).join(''));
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
  const along = alongEdges.length === 0
    ? ''
    : `; ${alongEdges.length === 1 ? 'сторона' : 'стороны'} ${alongEdges.join(', ')} ${alongEdges.length === 1 ? 'идёт' : 'идут'} по ребру многогранника и отдельной линией не проводится`;
  return {
    ok: true,
    scene: next,
    corners,
    alongEdges,
    // The press is worth offering while anything at all is missing — a corner, or only a
    // side somebody deleted — so the label follows what the press would change, not the
    // number of points it would create.
    label: next === scene ? 'Вершины и стороны уже построены' : 'Построить вершины и стороны',
    message: next === scene
      ? `${capitalize(names)}: вершины и стороны уже построены`
      : `${capitalize(names)}: вершины и стороны построены${along}`,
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
 * meant the platform had two ways to say «сечение». Now there is one: the object, and its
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

export function planAxialSection(
  scene: Scene,
  resolved: ResolvedScene,
  bodyId: string,
): AxialSectionPlan {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return { ok: false, reason: 'Круглое тело удалено' };
  if (body.kind === 'sphere') {
    return { ok: false, reason: 'У шара нет единственной оси; задайте плоскость сечения тремя точками' };
  }
  const geometry = resolveBodies(scene, resolved).find((candidate) => candidate.id === bodyId)?.geometry;
  if (!geometry) return { ok: false, reason: 'Тело не построено' };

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

  const far = body.kind === 'cylinder' ? body.top : body.apex;
  const plane: [string, string, string] = [body.base, far, rim];
  const existing = scene.sections.some((section) => section.id === sectionId(plane, bodyId));
  return {
    ok: true,
    scene: next,
    plane,
    target: bodyId,
    existing,
    message: `Осевое сечение построено: ${describeSection(next, { plane, target: bodyId })}`,
  };
}

/** The axial section object of this body, when it stands in the scene. */
export function axialSectionOf(scene: Scene, bodyId: string): SceneSection | null {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body || body.kind === 'sphere') return null;
  const far = body.kind === 'cylinder' ? body.top : body.apex;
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
export function planTransverseSection(
  scene: Scene,
  bodyId: string,
): AxialSectionPlan {
  const body = scene.bodies.find((candidate) => candidate.id === bodyId);
  if (!body) return { ok: false, reason: 'Круглое тело удалено' };
  const definitions = transverseSectionPoints(body);
  if (!definitions) {
    return { ok: false, reason: 'У шара нет выделенной оси; задайте плоскость сечения тремя точками' };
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
    message: `Поперечное сечение построено: ${describeSection(next, { plane: named, target: bodyId })}`,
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
  if (!body) return { ok: false, reason: 'Тело этого сечения удалено' };
  // Both definitions below name the plane by its three points. A corner of a moved polygon
  // carries its share (`cross-plane.shift`), a share of the *polyhedron*; a circle's share
  // is a share of the round solid, and no point definition carries that. The press waits
  // for the plane to come back rather than naming the centre of a different circle.
  if (sectionShifted(section)) {
    return {
      ok: false,
      reason: `Центр строится у сечения плоскостью ${section.plane.map((ref) => pointName(scene, ref)).join('')}: верните её на место кнопкой «Вернуть»`,
    };
  }

  const refs = [...section.plane];
  const def: PointDef = body.kind === 'sphere'
    // Центр круга сечения шара — основание перпендикуляра из центра шара на плоскость.
    ? { kind: 'foot-plane', point: body.center, refs }
    // У цилиндра и конуса плоскость перпендикулярна оси, и центр — точка её пересечения
    // с осью: та же прямая, по которой тело и построено.
    : { kind: 'cross-plane', a: body.base, b: body.kind === 'cylinder' ? body.top : body.apex, refs };

  const existing = findPointByDefinition(scene, def) ?? findPointAt(scene, def);
  if (existing) {
    return {
      ok: true,
      scene,
      pointId: existing.id,
      label: `Центр построен (${pointName(scene, existing.id)})`,
      message: `${capitalize(describeSection(scene, section))}: центр уже построен`,
      done: true,
    };
  }
  const added = addPoint(scene, {
    name: suggestAuxName(scene),
    role: 'aux',
    def,
    // Как и у вершин сечения: точка появилась вместе с построением и уходит с ним,
    // когда больше ничему не нужна.
    origin: 'segment',
  });
  return {
    ok: true,
    scene: added.scene,
    pointId: added.id,
    label: 'Построить центр',
    message: `${capitalize(describeSection(added.scene, section))}: центр построен — ${pointName(added.scene, added.id)}`,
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
    .filter((point) => point.def.kind === 'cross-plane'
      && ownedCorner(section, point.def)
      && (!wanted.has(canonicalEdgeKey(point.def.a, point.def.b)) || !sameShare(point.def.shift, currentShift(section))))
    .map((point) => point.id);
  const gone = new Set(points);
  /** The sides the current polygon asks for; anything else between own corners is past. */
  const sides = new Set<string>();
  for (let index = 0; index < corners.length; index += 1) {
    const from = corners[index];
    const to = corners[(index + 1) % corners.length];
    if (from !== to) sides.add(segmentId(from, to));
  }
  const ownCorner = new Set(scene.points
    .filter((point) => ownedCorner(section, point.def))
    .map((point) => point.id));
  const segments = scene.segments
    .filter((segment) => segment.kind === 'drawn'
      && (gone.has(segment.a) || gone.has(segment.b)
        || (ownCorner.has(segment.a) && ownCorner.has(segment.b) && !sides.has(segment.id))))
    .map((segment) => segment.id);
  return { points, segments };
}

/** The share a corner of this section is written with right now; absent while unmoved. */
function currentShift(section: SceneSection): string | undefined {
  return sectionShifted(section) ? section.shift : undefined;
}

/** The segments a «Убрать вершины и стороны» press takes away, with their owned points. */
export function sectionPartSegments(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): string[] {
  const section = scene.sections.find((candidate) => candidate.id === id);
  if (!section) return [];
  const found = resolveSections(scene, resolved, faces).find((candidate) => candidate.id === id);
  const corners: string[] = [];
  if (found?.geometry?.kind === 'polygon') {
    for (const place of sectionCorners(scene, section, found.geometry, resolved)) {
      if (place.pointId) corners.push(place.pointId);
    }
  }
  const owned = new Set([
    ...corners,
    ...scene.points.filter((point) => ownedCorner(section, point.def)).map((point) => point.id),
  ]);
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
 * take — one notion of «собственное построение сечения», not a second one written for a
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
 * a teacher has no reason to aim at. This answers «чего это сторона» so that the inspector
 * can offer the way up (D-092).
 */
export function sectionOfSide(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  segment: string,
): SceneSection | null {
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
export function withSectionStyle(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  id: string,
): Scene {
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
    if (color === undefined) delete next.color; else next.color = color;
    if (bold) next.bold = true; else delete next.bold;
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
   * notion of «собственное построение сечения», and this is its size.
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
    moved: scene.points.some((point) => leftovers.points.includes(point.id)
      && point.def.kind === 'cross-plane' && !sameShare(point.def.shift, shift)),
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
      /** The three points that will be stored, in the order they will be read. */
      plane: [string, string, string];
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
 * Three points of a plane, named one by one, against the thing they cut.
 *
 * The «Сечение» form of «+ Добавить объект» and the action that collects three points on
 * the drawing ask this one function, so the refusal a teacher reads before the press is
 * the same sentence in both places, and neither of them owns a second copy of the rule.
 * What it checks is what `planSectionPlane` checks once it has its own three points: the
 * coordinates exist, the plane really cuts the chosen body, and the same plane over that
 * same body is not already an object of the scene (D-039).
 *
 * `target` is the object's own spelling — absent means the polyhedron.
 */
export function planSectionByPoints(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  plane: readonly [string, string, string],
  target?: string,
): SectionPlanePlan {
  if (new Set(plane).size !== 3) return { ok: false, reason: 'Выберите три разные точки.' };
  const corners = plane.map((id) => resolved.byId.get(id)?.position ?? null);
  const missing = plane.find((_, index) => corners[index] === null);
  if (missing !== undefined) {
    return { ok: false, reason: `Точка ${pointName(scene, missing)} не вычислена.` };
  }
  const against = sectionTarget(scene, resolved, faces, target);
  if (typeof against === 'string') return { ok: false, reason: `${against}.` };
  const outcome = sectionOutcome(scene, corners as [V3, V3, V3], against);
  if (!outcome.ok) return { ok: false, reason: `${outcome.reason}.` };
  const stored: [string, string, string] = [plane[0], plane[1], plane[2]];
  return {
    ok: true,
    plane: stored,
    ...(target === undefined ? {} : { target }),
    label: `Построить сечение плоскостью ${stored.map((id) => pointName(scene, id)).join('')}`,
    existing: scene.sections.some((section) => section.id === sectionId(stored, target)),
  };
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
  slots: Record<string, readonly string[]>,
): SectionPlanePlan | null {
  if (kind !== 'section') return null;
  const plane = slots.plane ?? [];
  if (plane.length !== 3) return null;
  return planSectionByPoints(
    scene,
    resolved,
    faces,
    plane as [string, string, string],
    sectionTargetOfTask(taskTarget(kind, slots)),
  );
}

export function planSectionPlane(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  selections: readonly [SceneObjectSelection, SceneObjectSelection],
): SectionPlanePlan {
  const at = (id: string): V3 | null => resolved.byId.get(id)?.position ?? null;
  const lines = selections.filter(isLineSelection);
  const points = selections.filter((selection) => selection.kind === 'point');
  if (lines.length === 0) return { ok: false, reason: 'Плоскость задают прямая и точка вне её или две непересекающиеся в пространстве прямые.' };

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
      return { ok: false, reason: 'У одного из концов прямой или у точки нет координат.' };
    }
    const [one, two, three] = positions as [V3, V3, V3];
    if (onLine(three, one, two)) {
      return { ok: false, reason: `${pointName(scene, outside)} лежит на этой прямой: плоскость ими не задана.` };
    }
    plane = [first, second, outside];
  } else if (lines.length === 2) {
    const [firstLine, secondLine] = lines;
    const [a, b] = endsOf(firstLine);
    const [c, d] = endsOf(secondLine);
    if (canonicalEdgeKey(a, b) === canonicalEdgeKey(c, d)) {
      return { ok: false, reason: 'Выберите две разные прямые.' };
    }
    const positions = [at(a), at(b), at(c), at(d)];
    if (positions.some((position) => position === null)) {
      return { ok: false, reason: 'У одного из концов прямой нет координат.' };
    }
    const [one, two, three, four] = positions as [V3, V3, V3, V3];
    if (!coplanar(one, two, three, four)) {
      return { ok: false, reason: 'Прямые скрещиваются: через них не проходит одна плоскость.' };
    }
    // The first end of the second line that is not on the first: intersecting lines give
    // the far end, parallel lines give the nearest. Either way one rule, and the stored
    // triple is «оба конца первой прямой, затем эта точка».
    const outside = [c, d].find((_, index) => !onLine([three, four][index], one, two));
    if (outside === undefined) {
      return { ok: false, reason: 'Прямые лежат на одной прямой: плоскость ими не задана.' };
    }
    plane = [a, b, outside];
  } else {
    return { ok: false, reason: 'Плоскость задают прямая и точка вне её или две непересекающиеся в пространстве прямые.' };
  }

  const corners = plane.map(at);
  if (corners.some((corner) => corner === null)) {
    return { ok: false, reason: 'У одной из точек плоскости нет координат.' };
  }
  // The same question the «Сечение» form asks before its own press, asked by the same
  // function: a plane that touches the figure at one vertex is refused here too, and in
  // the same words (D-069). A pair of named lines always cuts the polyhedron — a round
  // solid carries no lines to name — so the target here is never anything else.
  const outcome = sectionOutcome(scene, corners as [V3, V3, V3], { kind: 'polyhedron', faces });
  if (!outcome.ok) return { ok: false, reason: `${outcome.reason}.` };

  const names = plane.map((id) => pointName(scene, id)).join('');
  return {
    ok: true,
    plane,
    label: `Построить сечение плоскостью ${names}`,
    existing: scene.sections.some((section) => section.id === sectionId(plane as [string, string, string])),
  };
}
