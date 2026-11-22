import { tr } from '../i18n/messages';
/**
 * Detached drawing: the orthogonal projection of a figure onto a chosen plane.
 *
 * The net answers the question "what lies on the surface", while the detached drawing
 * answers the other one, the one that half of all problems are solved by: "how does the
 * figure look if we look along the needed direction". The basis is chosen in three ways:
 *
 * - **face** — looking perpendicular to it, from outside. The face is seen in true size,
 *   and the rest of the figure falls onto its plane. This is the "view onto a face", "let us
 *   project onto the base plane";
 * - **vertex** — looking from the vertex toward the centre of the figure. For a cube, looking
 *   from A along the diagonal AC₁ gives a regular hexagon, and a hexagonal section stops
 *   being a mystery;
 * - **round solid** — it has neither faces nor vertices, so it has a basis of its own: across
 *   the axis (a cylinder stands up as a rectangle, a cone as a triangle — this is how they
 *   are drawn) and along the axis;
 * - **direction** — looking along a direction named by a solution step (“Draw in true shape”): the plane of its figure stands across the line of sight, and the figure is
 *   seen in true size. Such a basis is not stored in the document — the running lesson holds it.
 *
 * A projection is not a motion: it preserves lengths and angles only of what is parallel to
 * the drawing plane. So the module is responsible only for the layout, and what may be
 * labelled is decided by the exact side — `src/model/projection.ts`.
 *
 * It is computed in ordinary numbers: the unit vectors of the plane are a normal divided by
 * its own length, and such a root is in general not expressible in the set Σcᵢ√rᵢ. What
 * stays exact is what is written on the drawing and what gets from it into the model: a
 * click is carried back into space (`hitAt`) and handled by the same `faceClickToPlacement`
 * as a click on the 3D scene.
 *
 * The module deliberately knows nothing about three.js or React — only numbers.
 */

import { vApprox, type V3 } from '../math/vec3';
import { circlePath, projectedCircle, type Ellipse } from './circle';
import { NO_CONTAINMENT, type Containment } from './containment';
import { standingReach } from './continuation';
import { figureBox, figureUnit, isFigureless } from './extent';
import { solidSpan, type Solid } from './quadric';
import { insideConvex } from './polygon2';
import {
  edgeSpans,
  lineSpans,
  runsOf,
  sceneVisibility,
  shellSideSpans,
  solidOutline,
  faceCirclePieces,
  surfaceCirclePieces,
  surfaceSpanPieces,
  CIRCLE_STEPS,
  type PolyhedronShell,
  type SceneVisibility,
  type Span,
} from './sceneVisibility';
import { outwardNormal, frontFaces } from './visible';
import { add, centroid, cross, dot, EPS, reject, scale, sub, unit, type Frame, type Pt2, type Vec } from './vec';

/**
 * What the drawing is built relative to.
 *
 * For a polyhedron the basis is a face (looking perpendicular to it from outside) or a vertex
 * (looking from it toward the centre). A round solid has neither, and the two views it is
 * drawn by are along the axis and across it: a cylinder across gives a rectangle, along —
 * a circle, a cone across — a triangle. For a sphere both views are the same, and one is offered.
 */
export type FigureBase =
  | { kind: 'face'; ids: readonly string[] }
  | { kind: 'vertex'; id: string }
  | { kind: 'body-axis'; id: string }
  | { kind: 'body-side'; id: string };

/**
 * What a document saves: a base of the figure, or a plane of space the drawing stands on.
 *
 * A plane of space needs the scene to say where it is, so the layout here never sees these two:
 * the workspace resolves each into a `DirectionBase` first (`projectionView.ts`), exactly as it
 * does for a solution step's plane. A coordinate plane is named by its code, a plane of space by
 * the id of its section; the plane is gone when that section is.
 */
export type ProjectionBase = FigureBase | { kind: 'coordinate-plane'; plane: 'xy' | 'yz' | 'zx' } | { kind: 'plane'; id: string };

/**
 * A look along an arbitrary direction: the plane of a solution step (`StepView`).
 *
 * The direction and the point are exact, like the step that named them: the layout here
 * normalises them, and the exact side (`src/model/projection.ts`) decides from the very
 * same values which lengths the drawing keeps and how far each point stands from the plane
 * through `through`. It is workspace state and never a saved base — a document holds only
 * a `ProjectionBase`, so its format does not know this kind exists.
 */
export interface DirectionBase {
  kind: 'direction';
  /** The viewing direction, from the viewer into the figure; non-zero. */
  direction: V3;
  /** Where the drawing's vertical goes when the direction is itself vertical. */
  up?: V3;
  /** A point of the plane of the drawing. */
  through: V3;
}

/** Everything the layout can be built relative to: a base of the figure or an exact plane and direction. */
export type DrawingBase = FigureBase | DirectionBase;

/** The figure as the drawing sees it. It has the same shape as `RenderFigure` — no extra assembly. */
export interface ProjectionInput {
  points: readonly { id: string; name: string; role: 'vertex' | 'aux'; xyz: Vec }[];
  segments: readonly {
    id: string;
    aId: string;
    bId: string;
    kind: 'edge' | 'drawn';
    a: Vec;
    b: Vec;
    /** Whether the line is continued past its ends — see `ProjectedContinuation`. */
    extend?: boolean;
    /** A side of this polyhedron on points: an edge of that body, dashed by its own faces. */
    polyhedron?: string;
    routePoint?: string;
  }[];
  faces: readonly { ids: readonly string[]; corners: readonly Vec[]; color?: number }[];
  circles: readonly {
    id: string;
    faceIds: readonly string[];
    center: Vec;
    normal: Vec;
    radius: number;
  }[];
  sections: readonly {
    id: string;
    /** The letter of a plane of space (`RenderSection.label`). */
    label?: string;
    corners: readonly Vec[];
    sides: readonly { a: Vec; b: Vec }[];
    /** A circular section: a circle on the surface of its solid (`RenderSection.circle`). */
    circle?: { bodyId?: string; solid: Solid; center: Vec; normal: Vec; radius: number };
    /** An oblique section: the sampled conic on the surface of its solid (`RenderSection.curve`); `sides` are its chords. */
    curve?: { bodyId?: string; solid: Solid; spans: readonly { from: Vec; to: Vec; mid: Vec }[] };
  }[];
  polygons?: readonly (Pick<ProjectionInput['sections'][number], 'id' | 'corners' | 'sides'> & { kind: 'polygon' })[];
  bodies: readonly { id: string; solid: Solid }[];
  /** The teacher's marks as strokes in space (`RenderFigure.marks`); each link is cut by the visibility rule like a drawn segment. */
  marks?: readonly { id: string; color?: number; strokes: readonly (readonly Vec[])[] }[];
  /** The polyhedra on points: bodies of their own, drawn through what contains them (D-070). */
  polyhedra?: readonly ProjectionPolyhedron[];
  /** Which body lies in which (`RenderFigure.containment`); without it every body hides every other. */
  containment?: Containment;
}

/** A polyhedron on points for the drawing: the visibility shell, and the colour of its fill. */
type ProjectionPolyhedron = PolyhedronShell & { fill?: number };

export interface ProjectedPoint {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  at: Pt2;
  /** How far the point went from the drawing plane along the line of sight; 0 — it lies in it. */
  depth: number;
}

interface ProjectedEdge {
  /** The unique identifier of exactly this visible or hidden piece. */
  id: string;
  /** The source segment of the model: colour, thickness and arrow are taken from it. */
  sourceId: string;
  aId: string;
  bId: string;
  kind: 'edge' | 'drawn';
  /** A side of this polyhedron on points: drawn as an edge of that body, never as a construction. */
  polyhedron?: string;
  routePoint?: string;
  a: Pt2;
  b: Pt2;
  /** The edge is hidden by the solid — drawn dashed, as in a technical drawing. */
  hidden: boolean;
  /** This piece ends at the end of the source segment and carries the arrowhead. */
  terminal: boolean;
  /** The only position of the dimension label for all pieces of the source segment. */
  labelAt: Pt2 | null;
}

/**
 * The dashed continuation of a continued line, past both of its ends.
 *
 * A parallel projection of the continued line *is* the continuation of the projected
 * line — the picture stays exact, and the drawing that a teacher calls “line AC” shows
 * a line rather than a segment. Without it a point built on the continuation — the first
 * move of the school trace method — stood on this drawing alone, with nothing reaching it.
 *
 * The record is one per line and carries both ends of the *whole* continued line, in the
 * drawing and in space, because the press that lands on the dashes is located along that
 * whole line: rendering and picking take the same ends, exactly as the sketch page's
 * `lineDisplayEnds` already does, so a visible dash never becomes a dead zone.
 *
 * The middle of the line is not here: the line itself is already among `edges`, cut by
 * visibility, and drawing over it would double the ink.
 */
interface ProjectedContinuation {
  /** The line it grows from: colour and thickness are taken from it. It has no other key
   *  and needs none — a line has one continuation. */
  sourceId: string;
  aId: string;
  bId: string;
  kind: 'edge' | 'drawn';
  /** The dash before the first end: from the far edge of the continuation to the line. */
  before: readonly [Pt2, Pt2];
  /** The dash past the second end. */
  after: readonly [Pt2, Pt2];
  /** The ends of the whole continued line in space — `before[0]` and `after[1]` on the drawing. */
  spaceA: Vec;
  spaceB: Vec;
}

interface ProjectedFace {
  ids: readonly string[];
  /** The vertices of the face on the drawing. */
  at: Pt2[];
  /** The same in space — a click returns to the model by them. */
  corners: readonly Vec[];
  /** The unit outward normal; null for a degenerate face. */
  normal: Vec | null;
  /** The face is turned toward the viewer. */
  front: boolean;
  /** The face is parallel to the drawing plane, so it is seen in true size. */
  trueShape: boolean;
  /** The fill colour, if the teacher set one; otherwise the face's ordinary fill. */
  color?: number;
}

/**
 * A circle on the drawing is an ellipse: the parallel projection of a circle is an ellipse
 * exactly, not approximately. It gets its visibility from the face as a whole, as in the 3D scene.
 */
interface ProjectedCircle {
  id: string;
  ellipse: Ellipse;
  /** The whole circle is hidden (the face is turned away, or a round solid covers all of it). */
  hidden: boolean;
  /** Pieces of the circle when a round solid covers only a part of it; `null` when it is of one visibility. */
  arcs: { at: Pt2[]; hidden: boolean }[] | null;
}

/**
 * A section on the drawing: a closed polygon projected like everything else.
 *
 * The contour comes in pieces for the same reason as an arbitrary segment: the section lies
 * inside the solid, and its far half is hidden — the general visibility rule cuts it by the
 * same boundaries as in the 3D scene (D-005).
 */
/** A teacher's mark on the drawing: its strokes in pieces, the far ones hidden by the figure (D-005). */
interface ProjectedMark {
  id: string;
  color?: number;
  pieces: { a: Pt2; b: Pt2; hidden: boolean }[];
}

interface ProjectedSection {
  id: string;
  kind?: 'polygon';
  /** The letter of a plane of space, set at its first corner. */
  label?: string;
  /** The vertices in traversal order — the translucent fill is drawn from them. */
  at: Pt2[];
  /** Pieces of the sides: visible ones solid, hidden ones dashed. */
  sides: { a: Pt2; b: Pt2; hidden: boolean }[];
  /**
   * Pieces of the circle of a circular section — as for the solid's outline, and for the same reason.
   *
   * The whole ellipse is not needed here: half of the circle is hidden by the solid, and it can
   * be divided only into pieces. The fill is taken from `at` — the same polyline.
   */
  arcs: { at: Pt2[]; hidden: boolean }[];
}

/**
 * A round solid on the drawing: an outline that depends on the view, and pieces of the base
 * circles. The far half of a base is hidden by the solid itself, so a circle comes in pieces,
 * not as a whole figure.
 */
interface ProjectedBody {
  id: string;
  /** The silhouette generatrices in pieces: visible, or hidden by a body in front that does not contain this one. */
  segments: { a: Pt2; b: Pt2; hidden: boolean }[];
  /** Pieces of circles: of the bases and, for a sphere, of the silhouette itself. */
  arcs: { at: Pt2[]; hidden: boolean }[];
  /** Semantic dimensions that survive this view as visible construction lines. */
  measures: { kind: 'radius' | 'topRadius' | 'height'; a: Pt2; b: Pt2 }[];
}

export interface Projection {
  base: DrawingBase;
  /** An interior point of the convex solid, shared by the normals and the occlusion. */
  centre: Vec;
  /** The origin and unit vectors of the drawing plane. */
  frame: Frame;
  /** The unit viewing direction — "from the viewer into the figure". */
  view: Vec;
  points: ProjectedPoint[];
  edges: ProjectedEdge[];
  /** The dashed continuations of continued lines — one record per line. */
  continuations: ProjectedContinuation[];
  faces: ProjectedFace[];
  circles: ProjectedCircle[];
  sections: ProjectedSection[];
  marks: ProjectedMark[];
  bodies: ProjectedBody[];
  /** The solids as the visibility rule sees them: they are asked about occlusion as well. */
  solids: Solid[];
  /** The polyhedra on points and the ids of the round bodies, for the same occlusion questions. */
  shells: readonly PolyhedronShell[];
  bodyIds: readonly string[];
  containment: Containment;
  /** The polyhedra on points as flat regions: every face, in the drawing's frame, with its fill. */
  polyhedra: { id: string; faces: { ids: string[]; at: Pt2[]; front: boolean; depth: number }[]; fill: number | undefined }[];
  /** The index of the base face in `faces`, if the drawing is built relative to a face. */
  baseFace: number | null;
  /** The radius of the sphere around the figure in space — the scene's own measure of size, from which cue marks are capped. */
  radius: number;
  bounds: { min: Pt2; max: Pt2 };
  warning: string | null;
}

/**
 * How far the view must deviate from the vertical for the top of the drawing to be taken
 * from the world Z. Exactly zero is too little: for an almost horizontal view the projection
 * of the vertical degenerates, and the drawing would tip over on a tiny error.
 */
const UPRIGHT_MIN = 1e-6;

/** A vector deliberately not collinear with the axis: with it a view across the axis is always defined. */
function pickAside(axis: Vec): Vec {
  return Math.abs(axis[2]) < 0.9 ? WORLD_Z : WORLD_X;
}

const WORLD_Z: Vec = [0, 0, 1];
const WORLD_X: Vec = [1, 0, 0];
const WORLD_Y: Vec = [0, 1, 0];

/** The key of a segment by its place on the drawing — it catches edges that lie on one another. */
function placeKey(a: Pt2, b: Pt2): string {
  const one = `${Math.round(a[0] * 1e6)}|${Math.round(a[1] * 1e6)}`;
  const two = `${Math.round(b[0] * 1e6)}|${Math.round(b[1] * 1e6)}`;
  return one < two ? `${one}#${two}` : `${two}#${one}`;
}

/** The centre of the figure: by the vertices, and if there are none, by all points or by the faces. */
function figureCenter(input: ProjectionInput): Vec {
  const vertices = input.points.filter((point) => point.role === 'vertex');
  if (vertices.length > 0) return centroid(vertices.map((point) => point.xyz));
  if (input.points.length > 0) return centroid(input.points.map((point) => point.xyz));
  const corners = input.faces.flatMap((face) => [...face.corners]);
  return corners.length > 0 ? centroid(corners) : [0, 0, 0];
}

/**
 * The unit vectors of the drawing plane.
 *
 * The top of the drawing is the world vertical: then a lateral face stands the way it is drawn
 * in a textbook, and the vertical edges run vertically. When looking from above or below
 * there is no vertical on the drawing at all — then the horizontal is set by a hint (the first
 * edge of the base face), so the drawing does not jump because of a random choice.
 *
 * The main thing here is not being mirrored. The triple (ex, ey, −view) is right-handed, that
 * is, when looking along `view`, ex points right and ey up. A mirrored drawing would simply be wrong.
 */
function frameOf(origin: Vec, view: Vec, hint: Vec | null): Frame {
  return { origin, ...drawingAxes(view, hint) };
}

/**
 * The right and the up of a look along `view` — the rule of `frameOf`, without an origin.
 *
 * Exported for the camera: a flight to a step's viewpoint (`src/scene/flight.ts`) has to
 * end with the same up the flat drawing of that step is drawn with, and where the world
 * vertical has no image — a look straight up or down — only this rule decides it.
 */
export function drawingAxes(view: Vec, hint: Vec | null): { ex: Vec; ey: Vec } {
  const upright = reject(WORLD_Z, view);
  if (Math.hypot(upright[0], upright[1], upright[2]) > UPRIGHT_MIN) {
    const ey = unit(upright) as Vec;
    return { ex: cross(view, ey), ey };
  }

  const ex = (hint ? unit(reject(hint, view)) : null) ?? unit(reject(WORLD_X, view)) ?? (unit(reject(WORLD_Y, view)) as Vec);
  return { ex, ey: cross(ex, view) };
}

/**
 * The hint `drawingAxes` takes — the drawing's right — for a wanted up: right is the view
 * crossed with up, so that the drawing's up comes out as `up` itself.
 */
export function rightFor(view: Vec, up: Vec | null): Vec | null {
  return up ? unit(cross(view, up)) : null;
}

type Setup = { ok: true; view: Vec; origin: Vec; hint: Vec | null; baseFace: number | null } | { ok: false; warning: string };

/** The body's axis and its origin; a sphere has no axis, and the view onto it is chosen arbitrarily. */
function bodyAxisOf(solid: Solid): { origin: Vec; direction: Vec } | null {
  if (solid.kind === 'sphere') return { origin: solid.center, direction: [0, 0, 1] };
  const far = solid.kind === 'cone' ? solid.apex : solid.top;
  const direction = unit(sub(far, solid.base));
  return direction ? { origin: solid.base, direction } : null;
}

/** The viewing direction and the origin of reckoning by the chosen basis. */
function setupOf(input: ProjectionInput, base: DrawingBase, center: Vec): Setup {
  if (base.kind === 'direction') {
    const view = unit(vApprox(base.direction));
    if (!view) return { ok: false, warning: tr('Направление взгляда не определено') };
    const up = base.up ? unit(vApprox(base.up)) : null;
    return { ok: true, view, origin: vApprox(base.through), hint: rightFor(view, up), baseFace: null };
  }
  if (base.kind === 'body-axis' || base.kind === 'body-side') {
    const body = input.bodies.find((item) => item.id === base.id);
    if (!body) return { ok: false, warning: tr('Тело для чертежа не найдено') };
    const axis = bodyAxisOf(body.solid);
    if (!axis) return { ok: false, warning: tr('У тела нет высоты — смотреть не на что') };
    if (base.kind === 'body-axis') {
      // Looking along the axis: the solid is seen by its base, like a "top view".
      return { ok: true, view: scale(axis.direction, -1), origin: axis.origin, hint: null, baseFace: null };
    }
    // Across the axis: the viewing direction is any one perpendicular to it, and the drawing's
    // vertical becomes the axis itself — so a cylinder stands up as a rectangle, as in a textbook.
    const across = unit(reject(pickAside(axis.direction), axis.direction));
    if (!across) return { ok: false, warning: tr('Направление взгляда на тело не определено') };
    return { ok: true, view: across, origin: axis.origin, hint: null, baseFace: null };
  }

  if (base.kind === 'vertex') {
    const vertex = input.points.find((point) => point.id === base.id);
    if (!vertex) return { ok: false, warning: tr('Вершина для чертежа не найдена') };
    const view = unit(sub(center, vertex.xyz));
    if (!view) {
      return { ok: false, warning: tr('Вершина стоит в центре фигуры — смотреть из неё некуда') };
    }
    return { ok: true, view, origin: vertex.xyz, hint: null, baseFace: null };
  }

  const wanted = [...base.ids].sort().join('|');
  const index = input.faces.findIndex((face) => [...face.ids].sort().join('|') === wanted);
  if (index < 0) return { ok: false, warning: tr('Грань для чертежа не найдена') };

  const face = input.faces[index];
  const normal = outwardNormal(face.corners, center);
  if (!normal) return { ok: false, warning: tr('Грань вырождена: у неё нет плоскости') };

  // We look at the face from outside, so the line of sight goes against its outward normal.
  return {
    ok: true,
    view: scale(normal, -1),
    origin: face.corners[0],
    hint: sub(face.corners[1], face.corners[0]),
    baseFace: index,
  };
}

/**
 * The drawing relative to a chosen basis.
 *
 * Degeneracies are not thrown as an exception but returned in `warning`: the figure is edited
 * on the fly, and the panel must say what is wrong rather than vanish.
 */
export function project(input: ProjectionInput, base: DrawingBase): Projection {
  const blank: Projection = {
    base,
    centre: [0, 0, 0],
    frame: { origin: [0, 0, 0], ex: WORLD_X, ey: WORLD_Y },
    view: [0, 0, -1],
    points: [],
    edges: [],
    continuations: [],
    faces: [],
    circles: [],
    sections: [],
    marks: [],
    bodies: [],
    solids: [],
    shells: [],
    bodyIds: [],
    containment: NO_CONTAINMENT,
    polyhedra: [],
    baseFace: null,
    radius: 1,
    bounds: { min: [0, 0], max: [0, 0] },
    warning: null,
  };
  // There may be no faces at all: a scene with one cylinder is not an empty figure, and its
  // drawing is built from the solid. An exact direction also supports a detached planar witness.
  if (input.faces.length === 0 && input.bodies.length === 0 && base.kind !== 'direction') {
    return { ...blank, warning: tr('Чертёж появится, когда у фигуры будут грани') };
  }

  const center = figureCenter(input);
  const setup = setupOf(input, base, center);
  if (!setup.ok) return { ...blank, warning: setup.warning };

  const { view } = setup;
  const frame = frameOf(setup.origin, view, setup.hint);
  const flat = (at: Vec): Pt2 => {
    const leg = sub(at, frame.origin);
    return [dot(leg, frame.ex), dot(leg, frame.ey)];
  };

  const points: ProjectedPoint[] = input.points.map((point) => ({
    id: point.id,
    name: point.name,
    role: point.role,
    at: flat(point.xyz),
    depth: dot(sub(point.xyz, frame.origin), view),
  }));

  // Facing the viewer is computed by the shared rule: the edges in the 3D scene are dashed
  // by it too, so the two drawings cannot diverge.
  const solids = input.bodies.map((body) => body.solid);
  const figureless = isFigureless(input.points, solids.length);
  const bodyIds = input.bodies.map((body) => body.id);
  const shells: readonly ProjectionPolyhedron[] = input.polyhedra ?? [];
  const containment = input.containment ?? NO_CONTAINMENT;
  const visibility = sceneVisibility(
    { faces: input.faces, centre: center, solids },
    { kind: 'parallel', direction: view },
    { bodyIds, shells, containment },
  );
  const faces: ProjectedFace[] = input.faces.map((face, index) => {
    const normal = outwardNormal(face.corners, center);
    return {
      ids: face.ids,
      at: face.corners.map(flat),
      corners: face.corners,
      normal,
      front: visibility.front[index],
      trueShape: normal ? Math.abs(dot(normal, view)) > 1 - 1e-9 : false,
      ...(face.color === undefined ? {} : { color: face.color }),
    };
  });

  const bodies = projectBodies(input, visibility, flat);
  const circles = projectCircles(input, visibility, flat);
  const sections = projectSections(input, visibility, flat);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const bodyPoints = bodies.flatMap((body) => [
    ...body.segments.flatMap((segment) => [segment.a, segment.b]),
    ...body.arcs.flatMap((arc) => arc.at),
  ]);
  // A plane of space is drawn as its window, which can reach past every point of the scene.
  const sectionPoints = sections.flatMap((section) => section.at);
  for (const at of [...points.map((point) => point.at), ...faces.flatMap((face) => face.at), ...bodyPoints, ...sectionPoints]) {
    minX = Math.min(minX, at[0]);
    minY = Math.min(minY, at[1]);
    maxX = Math.max(maxX, at[0]);
    maxY = Math.max(maxY, at[1]);
  }
  for (const { ellipse } of circles) {
    const cos = Math.cos(ellipse.angle);
    const sin = Math.sin(ellipse.angle);
    const dx = Math.hypot(ellipse.rx * cos, ellipse.ry * sin);
    const dy = Math.hypot(ellipse.rx * sin, ellipse.ry * cos);
    minX = Math.min(minX, ellipse.center[0] - dx);
    maxX = Math.max(maxX, ellipse.center[0] + dx);
    minY = Math.min(minY, ellipse.center[1] - dy);
    maxY = Math.max(maxY, ellipse.center[1] + dy);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 0;
    minY = 0;
    maxY = 0;
  }
  const span = Math.max(maxX - minX, maxY - minY, EPS);

  return {
    base,
    centre: center,
    frame,
    view,
    points,
    edges: projectEdges(input, visibility, flat, span),
    continuations: projectContinuations(input, flat, span),
    faces,
    circles,
    sections,
    marks: projectMarks(input, visibility, flat),
    bodies,
    solids,
    shells,
    bodyIds,
    containment,
    polyhedra: shells.map((shell) => {
      const front = frontFaces(shell.faces, shell.centre, { kind: 'parallel', direction: view });
      return {
        id: shell.id,
        faces: shell.faces.map((face, index) => ({
          ids: [...face.ids],
          at: face.corners.map(flat),
          front: front[index],
          depth: dot(sub(centroid(face.corners), frame.origin), view),
        })),
        fill: shell.fill,
      };
    }),
    baseFace: setup.baseFace,
    radius: figureUnit(
      figureBox(
        input.points.map((point) => point.xyz),
        solids,
        figureless,
      ),
      figureless,
    ),
    bounds: { min: [minX, minY], max: [maxX, maxY] },
    warning: null,
  };
}

/**
 * Whether a scene with no figure has something to draw: points, lines, circles or planes. A scene
 * with a polyhedron or a round body is drawn from that body instead.
 */
export function drawsSpaceObjects(projection: Projection): boolean {
  return (
    isFigureless(projection.points, projection.bodies.length) &&
    (projection.points.length > 0 || projection.edges.length > 0 || projection.sections.length > 0 || projection.circles.length > 0)
  );
}

/** Frontmost point where a drawing-space ray meets a round solid. */
export function bodyHitAt(projection: Projection, spot: Pt2): { id: string; at: Vec } | null {
  const onPlane = add(projection.frame.origin, add(scale(projection.frame.ex, spot[0]), scale(projection.frame.ey, spot[1])));
  let best: { id: string; at: Vec; depth: number } | null = null;
  for (let index = 0; index < projection.bodies.length; index += 1) {
    const span = solidSpan(projection.solids[index], onPlane, projection.view);
    if (!span) continue;
    const depth = span[0];
    if (!best || depth < best.depth) {
      best = {
        id: projection.bodies[index].id,
        at: add(onPlane, scale(projection.view, depth)),
        depth,
      };
    }
  }
  return best ? { id: best.id, at: best.at } : null;
}

/**
 * Circles of faces on the drawing. A face turned toward the viewer shows its circle, a face
 * turned away hides it, and a round solid in front covers the pieces behind it.
 */
function projectCircles(input: ProjectionInput, visibility: SceneVisibility, flat: (at: Vec) => Pt2): ProjectedCircle[] {
  const projected: ProjectedCircle[] = [];
  for (const circle of input.circles) {
    const ellipse = projectedCircle(circle.center, circle.normal, circle.radius, flat);
    if (!ellipse) continue;
    const pieces = faceCirclePieces(visibility, circle);
    const hiddenCount = pieces.filter((piece) => piece.hidden).length;
    projected.push({
      id: circle.id,
      ellipse,
      hidden: pieces.length > 0 && hiddenCount === pieces.length,
      arcs: hiddenCount === 0 || hiddenCount === pieces.length ? null : flatRuns(pieces, flat),
    });
  }
  return projected;
}

/** Pieces of a circle joined into polylines on the drawing. */
function flatRuns(pieces: readonly Span[], flat: (at: Vec) => Pt2): { at: Pt2[]; hidden: boolean }[] {
  return runsOf(pieces).map((run) => ({ at: run.points.map(flat), hidden: run.hidden }));
}

/**
 * Sections on the drawing.
 *
 * The polygon is projected like everything else, and each of its sides asks the shared
 * visibility rule — the very one that cuts a drawn segment. No second rule is introduced
 * for a section.
 */
function projectSections(input: ProjectionInput, visibility: SceneVisibility, flat: (at: Vec) => Pt2): ProjectedSection[] {
  const drawings: (ProjectionInput['sections'][number] & { kind?: 'polygon' })[] = [...input.sections, ...(input.polygons ?? [])];
  return drawings.map((section) => {
    if (section.circle) {
      // The circle lies exactly on the surface of its solid, so "inside the solid" is false for
      // its points and the general rule would leave all of it solid: it is asked as a surface circle.
      const own = section.circle;
      const path = circlePath(own.center, own.normal, own.radius, CIRCLE_STEPS);
      return {
        id: section.id,
        at: path.map(flat),
        sides: [],
        arcs: flatRuns(surfaceCirclePieces(visibility, own.solid, own, own.bodyId), flat),
      };
    }
    const sides: { a: Pt2; b: Pt2; hidden: boolean }[] = [];
    // The curve of an oblique section lies on the surface of its solid and is asked as such, span by span;
    // its chords across a base are ordinary sides below.
    const arcs = section.curve
      ? flatRuns(surfaceSpanPieces(visibility, section.curve.solid, section.curve.spans, section.curve.bodyId), flat)
      : [];
    // Only the sides the section draws itself: a side left to a drawn segment is drawn by
    // that segment here too, from the very same record (`RenderSection.sides`).
    for (const side of section.sides) {
      for (const piece of lineSpans(visibility, side.a, side.b)) {
        sides.push({ a: flat(piece.from), b: flat(piece.to), hidden: piece.hidden });
      }
    }
    return {
      id: section.id,
      ...(section.kind === undefined ? {} : { kind: section.kind }),
      ...(section.label === undefined ? {} : { label: section.label }),
      at: section.corners.map(flat),
      sides,
      arcs,
    };
  });
}

/**
 * The teacher's marks on the drawing. A stroke is a polyline in space; each of its links asks the shared visibility
 * rule — the very one that cuts a drawn segment — so a mark beside a hidden line is hidden with it.
 */
function projectMarks(input: ProjectionInput, visibility: SceneVisibility, flat: (at: Vec) => Pt2): ProjectedMark[] {
  return (input.marks ?? []).map((mark) => ({
    id: mark.id,
    ...(mark.color === undefined ? {} : { color: mark.color }),
    pieces: mark.strokes.flatMap((stroke) =>
      stroke
        .slice(1)
        .flatMap((to, index) =>
          lineSpans(visibility, stroke[index], to).map((piece) => ({ a: flat(piece.from), b: flat(piece.to), hidden: piece.hidden })),
        ),
    ),
  }));
}

/**
 * Round solids on the drawing.
 *
 * The outline of a solid is its edge, so the silhouette generatrices are always visible. The
 * circles, however, are half hidden by the solid itself: the far half of a cylinder's base goes
 * behind it. There is nothing to divide them analytically — the boundary passes where the circle
 * touches the silhouette — so the circle goes as a polyline, and each piece of it asks the
 * shared visibility rule (`sceneVisibility.ts`).
 */
function projectBodies(input: ProjectionInput, visibility: SceneVisibility, flat: (at: Vec) => Pt2): ProjectedBody[] {
  return input.bodies.map((body) => {
    const outline = solidOutline(visibility, body.solid, body.id);
    const arcs = outline.rings.flatMap((ring) => flatRuns(ring, flat));

    const measures: ProjectedBody['measures'] = [];
    // The lower base carries the radius; a frustum's upper base carries its own.
    for (const [index, kind] of (['radius', 'topRadius'] as const).entries()) {
      const radiusCircle = outline.circles[index];
      if (!radiusCircle || (kind === 'topRadius' && body.solid.kind !== 'frustum')) continue;
      const a = flat(radiusCircle.center);
      const edge = circlePath(radiusCircle.center, radiusCircle.normal, radiusCircle.radius, 8)
        .map((point) => ({ point, at: flat(point) }))
        .sort(
          (first, second) => Math.hypot(second.at[0] - a[0], second.at[1] - a[1]) - Math.hypot(first.at[0] - a[0], first.at[1] - a[1]),
        )[0];
      if (edge && Math.hypot(edge.at[0] - a[0], edge.at[1] - a[1]) > EPS) {
        measures.push({ kind, a, b: edge.at });
      }
    }
    if (body.solid.kind !== 'sphere') {
      const far = body.solid.kind === 'cone' ? body.solid.apex : body.solid.top;
      const a = flat(body.solid.base);
      const b = flat(far);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > EPS) measures.push({ kind: 'height', a, b });
    }

    return {
      id: body.id,
      segments: outline.segments.map((piece) => ({ a: flat(piece.from), b: flat(piece.to), hidden: piece.hidden })),
      arcs,
      measures,
    };
  });
}

/** A projected piece of an arbitrary spatial line. */
export interface ProjectedVisibilitySpan {
  a: Pt2;
  b: Pt2;
  hidden: boolean;
}

/**
 * A general transformation for constructions that are not in the figure's list of segments:
 * for example, the sides of a found section. It uses exactly the same camera and the same
 * half-spaces that the detached projection itself already used.
 */
export function projectVisibilitySpans(projection: Projection, from: Vec, to: Vec): ProjectedVisibilitySpan[] {
  return lineSpans(
    sceneVisibility(
      { faces: projection.faces, centre: projection.centre, solids: projection.solids },
      { kind: 'parallel', direction: projection.view },
      { bodyIds: projection.bodyIds, shells: projection.shells, containment: projection.containment },
    ),
    from,
    to,
  ).map((span) => ({
    a: spaceToFlat(projection, span.from),
    b: spaceToFlat(projection, span.to),
    hidden: span.hidden,
  }));
}

/**
 * Edges on the drawing.
 *
 * For the solid's edges the facing of the adjacent faces is enough. An arbitrary drawn
 * segment, as in the 3D scene, is cut at the exact places where visibility changes, and each
 * piece of it is checked by the shared rule from `visible.ts`.
 */
function projectEdges(input: ProjectionInput, visibility: SceneVisibility, flat: (at: Vec) => Pt2, span: number): ProjectedEdge[] {
  // An edge along the line of sight converges to a point: for a view onto a face of a cube these are the four lateral ones.
  const tiny = span * 1e-9;
  const drawn: ProjectedEdge[] = [];
  for (const segment of input.segments) {
    const spans =
      segment.kind === 'edge'
        ? edgeSpans(visibility, segment.aId, segment.bId, segment.a, segment.b)
        : segment.polyhedron !== undefined
          ? shellSideSpans(visibility, segment.polyhedron, segment.aId, segment.bId, segment.a, segment.b)
          : lineSpans(visibility, segment.a, segment.b);
    const labelAt = flat([(segment.a[0] + segment.b[0]) / 2, (segment.a[1] + segment.b[1]) / 2, (segment.a[2] + segment.b[2]) / 2]);

    for (const [index, piece] of spans.entries()) {
      const a = flat(piece.from);
      const b = flat(piece.to);
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) <= tiny) continue;
      drawn.push({
        id: spans.length === 1 ? segment.id : `${segment.id}@visibility-${index}`,
        sourceId: segment.id,
        aId: segment.aId,
        bId: segment.bId,
        kind: segment.kind,
        ...(segment.polyhedron === undefined ? {} : { polyhedron: segment.polyhedron }),
        ...(segment.routePoint === undefined ? {} : { routePoint: segment.routePoint }),
        a,
        b,
        hidden: piece.hidden,
        terminal: index === spans.length - 1,
        labelAt: index === 0 ? labelAt : null,
      });
    }
  }

  // The back edge of a cube lies exactly on the front one. The visible one wins: a dash from under
  // a solid line would not be seen, and the drawing would become shaggy from it.
  //
  // Whose line stays there is a second question, and it has a different answer: a line
  // the teacher drew is never the one that goes. Looking at a cube along its base, the
  // diagonal AB₁ lands exactly on the edge AB, and the edge-on face it lies in makes it
  // «closed by the body» — so the red bold line a teacher had drawn simply disappeared
  // from this drawing while the catalogue went on listing it. The place keeps the
  // visibility the winner gives it, because that is a statement about the figure; the
  // line drawn there keeps its own colour, thickness and arrow, because those are a
  // statement of the teacher's. Hiding an object is decided in one place for all three
  // drawings (`visibility.ts`), and coincidence may not become a second such place.
  const places = new Map<string, ProjectedEdge[]>();
  for (const edge of drawn) {
    const key = placeKey(edge.a, edge.b);
    const known = places.get(key);
    if (known) known.push(edge);
    else places.set(key, [edge]);
  }
  const survivors = new Map<string, { edge: ProjectedEdge; hidden: boolean }>();
  for (const [key, group] of places) {
    let place = group[0];
    let own: ProjectedEdge | undefined;
    for (const edge of group) {
      if (rank(edge) < rank(place)) place = edge;
      if (edge.kind === 'drawn' && (!own || rank(edge) < rank(own))) own = edge;
    }
    survivors.set(key, { edge: own ?? place, hidden: place.hidden });
  }
  return drawn.flatMap((edge) => {
    const survivor = survivors.get(placeKey(edge.a, edge.b));
    if (!survivor || survivor.edge !== edge) return [];
    return [edge.hidden === survivor.hidden ? edge : { ...edge, hidden: survivor.hidden }];
  });
}

/** Which of the coinciding lines remain: visible ones first, among equals — the drawn ones. */
function rank(edge: ProjectedEdge): number {
  return (edge.hidden ? 2 : 0) + (edge.kind === 'drawn' ? 0 : 1);
}

/**
 * How far past its ends a continued line runs.
 *
 * The scene's own rule, in the drawing's own scale: far enough to leave the figure, and
 * never shorter than half the line, so a short line is continued visibly too. The reach
 * stays finite on purpose — a drawing shows where the line goes, and an endless one would
 * only push the figure into a corner of the frame. Whatever stands on the line is reached
 * in any case (`standingReach`), and by the same share as on the spatial drawing.
 */
function continuationReach(length: number, span: number, standing: number): number {
  return Math.max(span * 0.6 - length / 2, length * 0.5, standing * length);
}

/**
 * The continuations of the drawing's lines.
 *
 * Computed on the plane and carried back into space by the very same share: a parallel
 * projection is affine, so a place that lies a share `k` past the end on the drawing lies
 * the same share `k` past the end in space. A line looked at end-on collapses to a point,
 * and a point has nothing to continue.
 */
function projectContinuations(input: ProjectionInput, flat: (at: Vec) => Pt2, span: number): ProjectedContinuation[] {
  const result: ProjectedContinuation[] = [];
  for (const segment of input.segments) {
    if (!segment.extend) continue;
    const a = flat(segment.a);
    const b = flat(segment.b);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const length = Math.hypot(dx, dy);
    if (length <= span * 1e-9) continue;
    const standing = standingReach(
      segment.a,
      segment.b,
      input.points.map((point) => point.xyz),
    );
    const share = continuationReach(length, span, standing) / length;
    const direction = sub(segment.b, segment.a);
    const tail: Pt2 = [a[0] - dx * share, a[1] - dy * share];
    const beyond: Pt2 = [b[0] + dx * share, b[1] + dy * share];
    result.push({
      sourceId: segment.id,
      aId: segment.aId,
      bId: segment.bId,
      kind: segment.kind,
      before: [tail, a],
      after: [b, beyond],
      spaceA: add(segment.a, scale(direction, -share)),
      spaceB: add(segment.a, scale(direction, 1 + share)),
    });
  }
  return result;
}

/** A point of space → a point of the drawing. */
export function spaceToFlat(projection: Projection, at: Vec): Pt2 {
  const leg = sub(at, projection.frame.origin);
  return [dot(leg, projection.frame.ex), dot(leg, projection.frame.ey)];
}

/** A point of the drawing → a point of the drawing plane in space. */
export function flatToSpace(projection: Projection, at: Pt2): Vec {
  const { origin, ex, ey } = projection.frame;
  return add(origin, add(scale(ex, at[0]), scale(ey, at[1])));
}

/** Whether a point lies inside a face — computed in the face's own plane. */
function insideFace(face: Pick<ProjectedFace, 'normal' | 'corners'>, at: Vec): boolean {
  const normal = face.normal;
  if (!normal || face.corners.length < 3) return false;
  const ex = unit(reject(sub(face.corners[1], face.corners[0]), normal));
  if (!ex) return false;
  const ey = cross(normal, ex);
  const local = (v: Vec): Pt2 => {
    const leg = sub(v, face.corners[0]);
    return [dot(leg, ex), dot(leg, ey)];
  };
  return insideConvex(face.corners.map(local), local(at));
}

/**
 * Where a click on the drawing lands.
 *
 * A point of the drawing is a whole ray in space, so "where exactly" is decided as in the 3D
 * scene: the ray is cast along the line of sight and the face nearest to the viewer among
 * those turned to it is taken. Then the face and the point go into the shared handling of a
 * click on a face, and snapping to vertices, midpoints and quarters comes for free.
 */
export function hitAt(projection: Projection, at: Pt2): { ids: string[]; at: Vec } | null {
  const from = flatToSpace(projection, at);
  let best: { ids: string[]; at: Vec; rank: number; t: number } | null = null;

  for (const face of projection.faces) {
    if (!face.normal) continue;
    const slope = dot(projection.view, face.normal);
    if (Math.abs(slope) < EPS) continue;

    const t = dot(sub(face.corners[0], from), face.normal) / slope;
    const hit = add(from, scale(projection.view, t));
    if (!insideFace(face, hit)) continue;

    const rankOf = face.front ? 0 : 1;
    if (best && (best.rank < rankOf || (best.rank === rankOf && best.t <= t))) continue;
    best = { ids: [...face.ids], at: hit, rank: rankOf, t };
  }

  return best ? { ids: best.ids, at: best.at } : null;
}

/** Secondary bodies occupy their own displayed layer; ray depth chooses a face inside that layer. */
export function polyhedronFaceHitAt(projection: Projection, at: Pt2): { id: string; ids: string[]; depth: number } | null {
  const from = flatToSpace(projection, at);
  let best: { id: string; ids: string[]; depth: number } | null = null;
  for (const body of projection.shells)
    for (const face of body.faces) {
      const normal = outwardNormal(face.corners, body.centre);
      if (!normal) continue;
      const slope = dot(projection.view, normal);
      if (slope >= -EPS) continue;
      const depth = dot(sub(face.corners[0], from), normal) / slope;
      const hit = add(from, scale(projection.view, depth));
      if ((!best || depth < best.depth) && insideFace({ normal, corners: face.corners }, hit))
        best = { id: body.id, ids: [...face.ids], depth };
    }
  return best;
}

/**
 * The default basis is the base of the figure: the lowest face. The analysis of almost any
 * problem starts from it, and it is also the one most often needed in true size.
 */
export function defaultBase(input: ProjectionInput): FigureBase | null {
  // No faces but there is a solid — we draw it, in the view across the axis: so a cylinder stands
  // up as a rectangle and a cone as a triangle, that is, the way they are drawn.
  if (input.faces.length === 0) {
    const body = input.bodies[0];
    return body ? { kind: 'body-side', id: body.id } : null;
  }

  const centre = figureCenter(input);
  let best = 0;
  let bestScore = -Infinity;
  for (const [index, face] of input.faces.entries()) {
    const normal = outwardNormal(face.corners, centre);
    const score = normal ? -normal[2] : -Infinity;
    if (score > bestScore) {
      bestScore = score;
      best = index;
    }
  }
  return { kind: 'face', ids: [...input.faces[best].ids] };
}

/**
 * Whether this is the same base. A face is recognized by its set of vertices, not by the
 * traversal order: ABCD and BCDA are one face, and the drawing from them comes out the same.
 */
export function sameProjectionBase(left: ProjectionBase, right: ProjectionBase): boolean {
  if (left.kind === 'face' || right.kind === 'face') {
    if (left.kind !== 'face' || right.kind !== 'face') return false;
    return [...left.ids].sort().join('|') === [...right.ids].sort().join('|');
  }
  if (left.kind === 'coordinate-plane' || right.kind === 'coordinate-plane') {
    return left.kind === 'coordinate-plane' && right.kind === 'coordinate-plane' && left.plane === right.plane;
  }
  return left.kind === right.kind && left.id === right.id;
}

/** Whether the figure still has what the drawing is built relative to. */
export function baseExists(input: ProjectionInput, base: FigureBase): boolean {
  if (base.kind === 'vertex') return input.points.some((point) => point.id === base.id);
  if (base.kind === 'body-axis' || base.kind === 'body-side') {
    return input.bodies.some((body) => body.id === base.id);
  }
  const wanted = [...base.ids].sort().join('|');
  return input.faces.some((face) => [...face.ids].sort().join('|') === wanted);
}
