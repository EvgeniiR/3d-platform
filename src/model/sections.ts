import { tr } from '../i18n/messages';
/**
 * Sections of the scene, resolved from their definitions.
 *
 * A section is stored as the cutting plane — the construction the teacher gave it by, read
 * through `planeRef.ts` (D-097) — and what it cuts (`SceneSection`);
 * here that turns into geometry, the same way a face circle turns into a centre and a squared
 * radius (`resolveCircles`). The shape is never stored: the figure changes, the plane stays,
 * and the cut is computed again (D-092). A plane that produces no section produces a reason
 * instead, and the reasons are the ones the platform already writes about a cut — “The plane does not intersect the figure”, “The plane touches the polyhedron at vertex A” — so the object list,
 * the inspector and a solution step never explain the same refusal in two voices.
 *
 * **The geometry is a union, because a section is not always a polygon.** Cutting the
 * polyhedron gives a polygon; cutting a round solid gives a circle perpendicular to the axis
 * and through any plane of a sphere, and a polygon — a rectangle, a triangle — through an
 * axial plane. Pretending a circle is a many-sided polyline would be the approximation this
 * platform refuses (D-069), so the two shapes are two branches and every reader answers both.
 *
 * There is **one** section walk per kind of body, and this module calls them rather than
 * owning a copy: `crossSection` (`geometry/section.ts`) for the polyhedron, `solidSection`
 * (`model/solidSection.ts`) for a round solid — the very functions the solution steps use. A
 * second copy would be free to disagree with the solver about what the class is looking at.
 */

import {
  crossSection,
  planeFromPoints,
  planeSweep,
  polygonArea,
  shareAt,
  shiftPlane,
  type Plane,
  type PlaneSweep,
  type SectionSupport,
} from '../geometry/section';
import type { FigureFace } from './figure';
import { displayName, radToPlain, type RootValue } from '../math/format';
import { radAdd, radAsRat, radDiv, radFromRat, radMul, radSqrt, radSub, radToNumber, type Rad } from '../math/rad';
import { rat, ratIsZero, type Rat } from '../math/rational';
import { vDot, vEq, vLenSq, vParallel, vSub, type V3 } from '../math/vec3';
import { planeShare } from './definitions';
import { faceRefsForDisplay, planeNames, pointName } from './sceneNames';
import { sectionPlaneRef } from './sceneObjects';
import { readPlaneRef, resolvePlaneDef, type PointPlaneForm } from './planeRef';
import { bodyFrame, pointOnBody, pointOnRim, type BodySurfaceDef } from './bodySurface';
import { type ConicArea, type ConicBody, conicSection, isConicBody } from './conicSection';
import { solidSection } from './solidSection';
import { resolveBodies, type BodyGeometry, type ResolvedBody } from './bodies';
import { planeWindow } from '../geometry/planeWindow';
import type { Vec } from '../geometry/vec';
import { vApprox } from '../math/vec3';
import { SPACE_TARGET, type ResolvedScene, type Scene, type SceneSection } from './types';

/**
 * Where one corner of the section sits on the body being cut, in the scene's own names.
 *
 * “Construct vertices and sides” turns this into named points and named sides, so it has to
 * be recorded here: on a convex polyhedron a corner is a vertex or a point inside an edge
 * and nothing else (D-001); on a cylinder or a cone an axial cut puts its corners on the rim
 * of a cap, or at the apex — and the apex is already a point of the scene, so it is a
 * `vertex` like any other rather than a fourth case.
 *
 * A surface corner carries the whole definition rather than coordinates, because the
 * definition is the assertion: “point of the base circle at an angle of 0°” is what a class
 * reads, and `bodySurfacePoint` is the one place it becomes a position.
 */
type SectionVertexSupport =
  { kind: 'vertex'; pointId: string } | { kind: 'edge'; a: string; b: string } | { kind: 'surface'; def: BodySurfaceDef };

export interface SectionPolygonGeometry {
  kind: 'polygon';
  /** Corners in order round the section. */
  polygon: V3[];
  /**
   * `supports[i]` is where `polygon[i]` came from, and the two lists run together.
   *
   * `null` where the corner cannot be named by any definition the platform has — a rim point
   * at an angle whose cosine is not a radical, for instance. The type says `null` rather than
   * promising a name that would have to be invented.
   */
  supports: (SectionVertexSupport | null)[];
  /** Exact area of the polygon, the same value a face's area is written from. */
  area: RootValue;
  /** The cutting plane is the plane of a face: the section is that whole face. */
  coincidesWithFace: boolean;
  /** What this cut is, in the words its own mathematics gives it. */
  note?: string;
}

interface SectionCircleGeometry {
  kind: 'circle';
  center: V3;
  /** The plane's normal — what the drawing builds the circle and its projection from. */
  normal: V3;
  /** Squared, as everywhere: r² stays exact where r is not (`SceneCircle`, `BodyGeometry`). */
  radiusSq: Rad;
  note?: string;
}

/**
 * A plane in space: nothing is cut, so the object is the plane itself (D-103). The exact plane is
 * what constructions and readouts use; the window is its drawing convention and has no measures.
 */
interface SectionWindowGeometry {
  kind: 'window';
  plane: Plane;
  corners: Vec[];
}

/**
 * An oblique cut of a cylinder or a cone: an ellipse, a parabola or a hyperbola, whole or cut by a
 * base. The exact plane and the exact body are kept and the curve is not (D-003, D-069): the
 * drawing samples it numerically (`geometry/conicOutline.ts`), and no measure is read off the samples.
 */
interface SectionConicGeometry {
  kind: 'conic';
  curve: 'ellipse' | 'parabola' | 'hyperbola';
  plane: Plane;
  body: ConicBody;
  /** The one area the field can state: an ellipse whole inside a cylinder. Absent otherwise. */
  area: ConicArea | null;
  note?: string;
}

export type SectionGeometry = SectionPolygonGeometry | SectionCircleGeometry | SectionConicGeometry | SectionWindowGeometry;

/**
 * A plane that only touches what it cuts: at a vertex or along an edge of the polyhedron,
 * tangent to a sphere, through the apex of a cone.
 *
 * That is an answer about the plane, not a failure of the object: the class moving a plane
 * across a cube meets it at both ends of the slider. It has zero area, so no polygon is
 * drawn for it (D-069); what is drawn is the touched point or edge itself, exact.
 */
interface SectionContact {
  /** The touched point, or the two ends of the touched edge. */
  points: V3[];
  /** What the contact is, in the platform's one sentence for it: “The plane touches the polyhedron at vertex C₁”. */
  text: string;
}

export interface ResolvedSection {
  id: string;
  plane: string[];
  /** How `plane` fixes the plane, exactly as on the stored object; absent means three points. */
  form?: PointPlaneForm;
  equation?: SceneSection['equation'];
  /** What is cut; absent means the polyhedron, exactly as on the stored object. */
  target?: string;
  /** The stored share the plane is moved by (`SceneSection.shift`); absent means none. */
  shift?: string;
  color: SceneSection['color'];
  bold: boolean;
  /** The geometry of the cut, or null when this plane has none. */
  geometry: SectionGeometry | null;
  /** The plane only touches what it cuts; set only when `geometry` is null. */
  contact: SectionContact | null;
  /** Why this plane gives neither a cut nor a contact; null whenever it gives one. */
  error: string | null;
}

/**
 * Where a round solid reaches past the points it stands on, as screen numbers: its axis ends and centre moved by the
 * radius along each axis of the frame. A plane in space beside it is drawn large enough to hold the whole solid (D-103).
 */
function roundExtent(geometry: BodyGeometry | null): Vec[] {
  if (!geometry) return [];
  const radius = Math.sqrt(Math.max(0, radToNumber(geometry.radiusSq)));
  const centres = geometry.kind === 'sphere' ? [geometry.center] : [geometry.base, geometry.kind === 'cone' ? geometry.apex : geometry.top];
  return centres.flatMap((centre) => {
    const [x, y, z] = vApprox(centre);
    return [
      [x - radius, y, z],
      [x + radius, y, z],
      [x, y - radius, z],
      [x, y + radius, z],
      [x, y, z - radius],
      [x, y, z + radius],
    ] as Vec[];
  });
}

/** What a cutting plane is laid against: the polyhedron, or one round solid. */
export type SectionTarget =
  | { kind: 'polyhedron'; faces: readonly FigureFace[] }
  | { kind: 'body'; id: string; geometry: BodyGeometry }
  | { kind: 'space'; points: readonly Vec[] };

/**
 * Outcome of one cutting plane against its target, before it is named. A contact is a
 * refusal to build a section — a form asked for a new one says why and builds nothing — that
 * carries the touched points, which an existing object draws (`SectionContact`).
 */
export type SectionOutcome = { ok: true; geometry: SectionGeometry } | { ok: false; reason: string; contact?: V3[] };

function pointKey(p: V3): string {
  return `${radToPlain(p.x)}|${radToPlain(p.y)}|${radToPlain(p.z)}`;
}

/**
 * The target a stored `target` field names, or the sentence saying why there is none.
 *
 * `bodies` is the already-resolved list when the caller has one: every section of a scene
 * asks this question, and resolving all the solids once per section would be the same work
 * done over and over for an answer that cannot differ between them.
 */
export function sectionTarget(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  target: string | undefined,
  bodies?: readonly ResolvedBody[],
): SectionTarget | string {
  if (target === undefined) return { kind: 'polyhedron', faces };
  if (target === SPACE_TARGET) {
    const stood = resolved.valid.map((point) => vApprox(point.position));
    return {
      kind: 'space',
      points: [...stood, ...(bodies ?? resolveBodies(scene, resolved)).flatMap((body) => roundExtent(body.geometry))],
    };
  }
  const body = (bodies ?? resolveBodies(scene, resolved)).find((candidate) => candidate.id === target);
  if (!body) return tr('Тело, которое рассекала эта плоскость, удалено');
  if (!body.geometry) return body.error ?? tr('Тело не построено');
  return { kind: 'body', id: target, geometry: body.geometry };
}

/**
 * The angles at which a rim point can be named, in the order a class would read them.
 *
 * `rim-angle` is exact only at multiples of 15° — the ladder the whole surface chart uses —
 * so the search is this list and not a computation: an angle is proposed and then *verified*
 * against the exact corner, never derived from a floating `atan2` and trusted.
 */
const RIM_ANGLES = Array.from({ length: 24 }, (_, index) => index * 15);

/**
 * The definition that names a corner sitting on the rim of a cap.
 *
 * Two definitions can name such a point, and they are tried in the order of how much they
 * assert (D-013, D-039): an angle first, because «точка окружности основания под углом 45°»
 * is a statement a class can read and a chart coordinate is not; the chart second, for the
 * places between the ladder's rungs where rational coordinates still land exactly. `null`
 * when neither is exact — then the corner has no name, and the press that would build it
 * refuses instead of inventing one.
 */
function rimDefinition(bodyId: string, geometry: BodyGeometry, cap: 'base' | 'top', at: V3): BodySurfaceDef | null {
  for (const angle of RIM_ANGLES) {
    const candidate = pointOnRim(geometry, cap, rat(BigInt(angle)));
    if (typeof candidate !== 'string' && vEq(candidate, at)) {
      return { kind: 'rim-angle', bodyId, cap, angle: String(angle) };
    }
  }
  if (geometry.kind === 'sphere') return null;
  const radius = radSqrt(cap === 'top' && geometry.kind === 'frustum' ? geometry.topRadiusSq : geometry.radiusSq);
  if (radius === null) return null;
  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  const frame = bodyFrame(vSub(end, geometry.base));
  if (typeof frame === 'string') return null;
  const radial = vSub(at, cap === 'top' ? end : geometry.base);
  const u = radDiv(vDot(radial, frame.first), radius);
  const v = radDiv(vDot(radial, frame.second), radius);
  if (u === null || v === null) return null;
  const uRat = radAsRat(u);
  const vRat = radAsRat(v);
  if (uRat === null || vRat === null) return null;
  const candidate: Extract<BodySurfaceDef, { kind: 'on-body' }> = {
    kind: 'on-body',
    bodyId,
    surface: cap,
    u: ratText(uRat),
    v: ratText(vRat),
  };
  // Proposed, then verified against the corner itself. The projection onto the frame drops
  // the offset along the axis, so a point on the top rim yields chart coordinates that are
  // perfectly valid — for the point below it on the base. Only resolving the definition and
  // comparing exactly can tell the two apart.
  const resolvedAt = pointOnBody(geometry, candidate);
  return typeof resolvedAt !== 'string' && vEq(resolvedAt, at) ? candidate : null;
}

/** A rational as a definition writes it: `1`, `-1`, `3/4`. */
function ratText(value: Rat): string {
  return value.d === 1n ? String(value.n) : `${value.n}/${value.d}`;
}

/**
 * Where each corner of a round solid's polygon section sits.
 *
 * Only a cylinder or a cone reaches here, and only through an axial plane, so every corner
 * is either on the rim of a cap or at the cone's apex — which is a point of the scene
 * already, and is named as one rather than as a third kind of support.
 */
function solidSupports(
  body: { id: string; geometry: BodyGeometry },
  apexId: string | null,
  polygon: readonly V3[],
): (SectionVertexSupport | null)[] {
  const { geometry } = body;
  const apexAt = geometry.kind === 'cone' ? geometry.apex : null;
  return polygon.map((corner) => {
    if (apexAt && apexId && vEq(corner, apexAt)) return { kind: 'vertex', pointId: apexId };
    for (const cap of ['base', 'top'] as const) {
      const def = rimDefinition(body.id, geometry, cap, corner);
      if (def) return { kind: 'surface', def };
    }
    return null;
  });
}

/** The section a plane cuts out of the polyhedron: the walk, and the names for its answers. */
function polyhedronOutcome(scene: Scene, plane: Plane, faces: readonly FigureFace[]): SectionOutcome {
  if (faces.length === 0) {
    // This object cuts the polyhedron, and a scene made of round solids has none. The
    // sentence says that rather than «у фигуры не определены грани», which in a cylinder
    // scene reads as a defect of the cylinder; it is the parser's own wording for the
    // same fact, so the refusal has one voice wherever a teacher meets it.
    return {
      ok: false,
      reason:
        scene.bodies.length > 0
          ? tr('В сцене нет многогранника: круглое тело рассекается выбором тела в поле «Рассекаемое тело»')
          : tr('У фигуры не определены грани'),
    };
  }

  const cut = crossSection(
    faces.map((face) => face.positions),
    plane,
  );
  if (!cut.ok) return { ok: false, reason: cut.error };

  // Which vertex of the figure stands at a given exact position. The section walk is
  // given bare coordinates, so this is how its answers get their names back.
  const byPosition = new Map<string, string>();
  for (const face of faces) {
    for (const [index, position] of face.positions.entries()) {
      if (!byPosition.has(pointKey(position))) byPosition.set(pointKey(position), face.ids[index]);
    }
  }
  const vertexAt = (position: V3): string | null => byPosition.get(pointKey(position)) ?? null;

  // A contact has zero planar area, so it is not a section and nothing is drawn for it
  // (D-069). The object still exists and says which vertex or which edge the plane
  // merely touches — that sentence is the answer to «почему ничего не нарисовалось».
  if (cut.section.kind === 'point') {
    const id = vertexAt(cut.section.point);
    return {
      ok: false,
      reason: tr('Плоскость касается многогранника в вершине {{0}}', [id === null ? '?' : pointName(scene, id)]),
      contact: [cut.section.point],
    };
  }
  if (cut.section.kind === 'segment') {
    // The edge is named by the project's one display rule, so the sentence says «AB»
    // however the walk happened to collect its two ends.
    const ids = cut.section.endpoints.map(vertexAt);
    const named = ids.every((id): id is string => id !== null)
      ? faceRefsForDisplay(scene, ids)
          .map((id) => pointName(scene, id))
          .join('')
      : '?';
    return { ok: false, reason: tr('Плоскость касается многогранника по ребру {{0}}', [named]), contact: [...cut.section.endpoints] };
  }

  const supportOf = (support: SectionSupport): SectionVertexSupport | null => {
    if (support.kind === 'vertex') {
      const pointId = byPosition.get(pointKey(support.at));
      return pointId === undefined ? null : { kind: 'vertex', pointId };
    }
    const a = byPosition.get(pointKey(support.from));
    const b = byPosition.get(pointKey(support.to));
    return a === undefined || b === undefined ? null : { kind: 'edge', a, b };
  };

  return {
    ok: true,
    geometry: {
      kind: 'polygon',
      polygon: cut.section.polygon,
      supports: cut.section.supports.map(supportOf),
      area: cut.section.area,
      coincidesWithFace: cut.section.coincidesWithFace,
    },
  };
}

/**
 * The section a plane cuts out of a round solid.
 *
 * The mathematics and every refusal are `solidSection`'s — the same function the solution
 * writes its argument from, including the one refusal that matters most: an oblique cut of a
 * cylinder or a cone is an ellipse, a parabola or a hyperbola, and the platform says so
 * instead of drawing a plausible curve (D-069). What this function adds is the names: a rim
 * corner gets the definition a teacher would write beside it.
 */
function solidOutcome(scene: Scene, plane: Plane, target: { kind: 'body'; id: string; geometry: BodyGeometry }): SectionOutcome {
  const cut = solidSection(target.geometry, plane);
  // Every other plane of a cylinder or a cone is a conic: the exact plane and body are the section, the curve is drawn (D-003).
  if (!cut.ok && cut.kind === 'unsupported' && isConicBody(target.geometry)) return conicOutcome(target.geometry, plane);
  if (!cut.ok) {
    // `solidSection` writes its reasons as clause fragments, because a solution step reads
    // them mid-sentence. The object list reads them as sentences, so the first letter is
    // raised here rather than a second set of strings being kept beside them.
    const reason = cut.reason.charAt(0).toUpperCase() + cut.reason.slice(1);
    return cut.contact ? { ok: false, reason, contact: cut.contact } : { ok: false, reason };
  }
  if (cut.section.kind === 'circle') {
    return {
      ok: true,
      geometry: {
        kind: 'circle',
        center: cut.section.center,
        normal: cut.section.normal,
        radiusSq: cut.section.radiusSq,
        note: cut.note,
      },
    };
  }
  const body = scene.bodies.find((candidate) => candidate.id === target.id);
  const apexId = body && body.kind === 'cone' ? body.apex : null;
  const polygon = cut.section.polygon;
  return {
    ok: true,
    geometry: {
      kind: 'polygon',
      polygon,
      supports: solidSupports(target, apexId, polygon),
      area: polygonArea(polygon),
      coincidesWithFace: false,
      note: cut.note,
    },
  };
}

function conicOutcome(body: ConicBody, plane: Plane): SectionOutcome {
  const cut = conicSection(body, plane);
  if (cut.ok) return { ok: true, geometry: { kind: 'conic', curve: cut.curve, plane, body, area: cut.area, note: cut.note } };
  const reason = cut.reason.charAt(0).toUpperCase() + cut.reason.slice(1);
  return cut.contact ? { ok: false, reason, contact: cut.contact } : { ok: false, reason };
}

/**
 * The section a plane through three given points cuts out of a given target.
 *
 * One entry point for everything that asks the question: the resolved scene, and the
 * «Сечение» form of «+ Добавить объект», which has to refuse *before* the press rather
 * than build an object that immediately explains itself.
 */
export function sectionOutcome(scene: Scene, corners: readonly [V3, V3, V3], target: SectionTarget): SectionOutcome {
  const plane = planeFromPoints(corners[0], corners[1], corners[2]);
  if (!plane) return { ok: false, reason: COLLINEAR };
  return planeOutcome(scene, plane, target);
}

/** The window of a plane in space: sized by the whole scene, the origin of the axes included. */
function windowOf(plane: Plane, points: readonly Vec[]): SectionWindowGeometry {
  return { kind: 'window', plane, corners: planeWindow(vApprox(plane.point), vApprox(plane.normal), [[0, 0, 0], ...points]) };
}

/** The section an already fixed plane cuts out of a target — moved or not. */
export function planeOutcome(scene: Scene, plane: Plane, target: SectionTarget): SectionOutcome {
  if (target.kind === 'space') return { ok: true, geometry: windowOf(plane, target.points) };
  return target.kind === 'polyhedron' ? polyhedronOutcome(scene, plane, target.faces) : solidOutcome(scene, plane, target);
}

const COLLINEAR = tr('Три точки плоскости лежат на одной прямой');

/**
 * The vertices a moved plane is swept across: every resolved vertex of the polyhedron.
 *
 * The polyhedron is its vertices (D-030), and over a convex body the least and greatest
 * n·x are reached at vertices — a vertex inside the hull never decides either end. So this
 * is the hull's sweep, and it is the one `resolveScene` takes for a corner written against
 * a moved plane (`cross-plane.shift`), which is what keeps the letters on the drawn cut.
 */
export function polyhedronVertices(resolved: ResolvedScene): V3[] {
  return resolved.valid.filter((point) => point.role === 'vertex').map((point) => point.position);
}

/**
 * How far a plane with this normal travels across what a section cuts.
 *
 * The polyhedron: over its vertices. A round solid: only where every parallel plane is still
 * a cut the platform draws — any plane of a sphere, and a plane across the axis of a
 * cylinder or a cone. A plane parallel to an axial one cuts a cylinder in a rectangle off
 * the axis and a cone in a hyperbola, and no sweep is defined for them, so moving such a
 * plane is refused here in one sentence instead of producing a refusal at every stop.
 */
export function targetSweep(normal: V3, target: SectionTarget, vertices: readonly V3[]): PlaneSweep | string {
  if (target.kind === 'space') return tr('Плоскость в пространстве не переносится: задайте её через другую точку');
  if (target.kind === 'polyhedron') {
    return planeSweep(normal, vertices) ?? tr('В сцене нет многогранника, поперёк которого переносится плоскость');
  }
  const { geometry } = target;
  if (geometry.kind === 'sphere') {
    // n·C ± |n|·R, and |n|·R = √(n·n · R²): one root of a product, exact or refused.
    const middle = vDot(normal, geometry.center);
    const half = radSqrt(radMul(vLenSq(normal), geometry.radiusSq));
    if (half === null) return tr('Параллельный перенос недоступен: положение касательной плоскости не выражается точно');
    return { lo: radSub(middle, half), hi: radAdd(middle, half) };
  }
  const end = geometry.kind === 'cone' ? geometry.apex : geometry.top;
  if (!vParallel(normal, vSub(end, geometry.base))) {
    return tr('Параллельный перенос есть только у сечения, перпендикулярного оси: другие плоскости круглого тела площадка не переносит');
  }
  return planeSweep(normal, [geometry.base, end]) as PlaneSweep;
}

/**
 * The range a section's plane can be moved over, in the units of its stored share.
 *
 * `min` and `max` are the shares at which the moved plane last meets the body: through a
 * vertex or along an edge of the polyhedron (a contact, not a section), in the plane of a
 * face (that face), tangent to a sphere, through the apex of a cone, or on the cap of a
 * cylinder or a cone. They are exact and usually rational — a share is a ratio of affine
 * quantities — but a figure whose coordinates carry independent radicals can make them
 * irrational, and then no stored share reaches them.
 *
 * `extentSq` is (hi − lo)² / (n·n), the square of the body's width across the plane: a
 * share s moves the plane by |s| times that width. `null` when the quotient is wider than
 * the platform computes with; the distance is then shown only approximately, from
 * `extent`, the same width as a screen number.
 */
export interface SectionShiftRange {
  min: Rad;
  max: Rad;
  extentSq: Rad | null;
  extent: number;
}

export function sectionShiftRange(
  scene: Scene,
  resolved: ResolvedScene,
  faces: readonly FigureFace[],
  section: Pick<SceneSection, 'plane' | 'form' | 'equation' | 'target'>,
): SectionShiftRange | string {
  const unresolved = unresolvedPlanePoint(resolved, section);
  if (unresolved) return unresolved;
  const target = sectionTarget(scene, resolved, faces, section.target);
  if (typeof target === 'string') return target;
  const plane = sectionBasePlane(scene, resolved, section);
  if (typeof plane === 'string') return plane;
  const sweep = targetSweep(plane.normal, target, polyhedronVertices(resolved));
  if (typeof sweep === 'string') return sweep;
  const min = shareAt(plane, sweep.lo, sweep);
  const max = shareAt(plane, sweep.hi, sweep);
  if (min === null || max === null) return tr('Параллельный перенос недоступен: тело не имеет толщины поперёк плоскости');
  const width = radSub(sweep.hi, sweep.lo);
  return {
    min,
    max,
    extentSq: radDiv(radMul(width, width), vLenSq(plane.normal)),
    extent: radToNumber(width) / Math.sqrt(radToNumber(vLenSq(plane.normal))),
  };
}

/**
 * The first point of the section's plane that has no coordinates, as the sentence saying so.
 *
 * Asked before the target and the plane itself: a cause one step earlier is reported as
 * that cause, for every point of the construction, whatever form the plane is given in.
 */
function unresolvedPlanePoint(resolved: ResolvedScene, section: Pick<SceneSection, 'plane'>): string | null {
  for (const ref of section.plane) {
    const point = resolved.byId.get(ref);
    if (!point?.position) return tr('Точка {{0}} не вычислена', [displayName(point?.name ?? ref)]);
  }
  return null;
}

/**
 * The plane of a section's definition, before any move: through its three points, or
 * through its points parallel to its lines or plane (`resolvePlaneDef`). The normal is the
 * definition's own, and it is the normal a stored share is measured along — for three points
 * exactly the (P₂ − P₁) × (P₃ − P₁) every share was written against.
 */
export function sectionBasePlane(
  scene: Scene,
  resolved: ResolvedScene,
  section: Pick<SceneSection, 'plane' | 'form' | 'equation'>,
): Plane | string {
  return sectionPlaneDefinedBy(scene, section, (id) => {
    const point = resolved.byId.get(id);
    return point?.position ? point.position : tr('Точка {{0}} не вычислена', [displayName(point?.name ?? id)]);
  });
}

export function sectionPlaneDefinedBy(
  scene: Scene,
  section: Pick<SceneSection, 'plane' | 'form' | 'equation'>,
  positionOf: (id: string) => V3 | string,
): Plane | string {
  const def = readPlaneRef(sectionPlaneRef(section), { exactlyThree: section.form === undefined });
  if (typeof def === 'string') return def;
  const outcome = resolvePlaneDef(
    def,
    (id) => {
      const point = positionOf(id);
      return typeof point === 'string' ? { error: point } : { position: point };
    },
    (id) => pointName(scene, id),
    planeNames(scene),
  );
  return outcome.ok ? outcome.plane : outcome.reason;
}

/**
 * The cutting plane a section stands on right now: the plane of its definition, then moved
 * by its share when it has one. The reason instead when there is no such plane.
 */
export function cuttingPlane(plane: Plane, shift: string | undefined, target: SectionTarget, vertices: readonly V3[]): Plane | string {
  const share = planeShare(shift);
  if (share === null) return tr('Перенос плоскости записан неверно');
  if (ratIsZero(share)) return plane;
  const sweep = targetSweep(plane.normal, target, vertices);
  if (typeof sweep === 'string') return sweep;
  return shiftPlane(plane, radFromRat(share), sweep) ?? tr('Перенесённая плоскость не выражается точно');
}

/**
 * Every section of the scene against the current figure.
 *
 * Shaped like `resolveCircles`: one record per stored object, carrying either geometry or
 * the sentence that explains why there is none. A section whose plane point failed to
 * resolve reports that point rather than the cut — the cause is one step earlier, and the
 * same holds for a body that no longer resolves.
 */
export function resolveSections(scene: Scene, resolved: ResolvedScene, faces: readonly FigureFace[]): ResolvedSection[] {
  // Resolved once for the whole list: see `sectionTarget`.
  const bodies = scene.sections.some((section) => section.target !== undefined && section.target !== SPACE_TARGET)
    ? resolveBodies(scene, resolved)
    : [];
  const vertices = scene.sections.some((section) => section.shift !== undefined) ? polyhedronVertices(resolved) : [];
  return scene.sections.map((section) => {
    const base = {
      id: section.id,
      plane: section.plane,
      ...(section.form === undefined ? {} : { form: section.form }),
      ...(section.equation === undefined ? {} : { equation: section.equation }),
      ...(section.target === undefined ? {} : { target: section.target }),
      ...(section.shift === undefined ? {} : { shift: section.shift }),
      color: section.color,
      bold: section.bold === true,
      contact: null,
    };

    const unresolved = unresolvedPlanePoint(resolved, section);
    if (unresolved) return { ...base, geometry: null, error: unresolved };

    const target = sectionTarget(scene, resolved, faces, section.target, bodies);
    if (typeof target === 'string') return { ...base, geometry: null, error: target };

    const through = sectionBasePlane(scene, resolved, section);
    if (typeof through === 'string') return { ...base, geometry: null, error: through };
    // Everything drawn from a section — the polygon on the figure, the chords on the net,
    // the outline on the projection, its area, its contacts — comes from this one plane,
    // so a moved plane moves all of them at once.
    const plane = cuttingPlane(through, section.shift, target, vertices);
    if (typeof plane === 'string') return { ...base, geometry: null, error: plane };
    const outcome = planeOutcome(scene, plane, target);
    if (outcome.ok) return { ...base, geometry: outcome.geometry, error: null };
    // A contact is what the plane does, not what went wrong with the object.
    return outcome.contact
      ? { ...base, geometry: null, contact: { points: outcome.contact, text: outcome.reason }, error: null }
      : { ...base, geometry: null, error: outcome.reason };
  });
}
