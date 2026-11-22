import { tr } from '../i18n/messages';
/**
 * A polyhedron on chosen points of the scene (D-001): the object stores the points it is
 * spanned by, and its faces are recomputed from the current coordinates by the same exact
 * hull as the figure's (D-030). It is drawn and measured — never cut, unfolded or pointed
 * on — so nothing here offers it to a section or a net.
 *
 * Like a section (D-092), an object that cannot be built keeps living in the document with
 * its reason: a point moved into the middle of the body, or all points into one plane, is
 * an explanation shown in the catalogue and the inspector, not a silent disappearance.
 */

import { convexHullFaces } from '../geometry/hull';
import { classifyPolyhedron, type PolyhedronKind } from '../geometry/polyhedronKind';
import { vCross, vEq, vIsZero, vSub, type V3 } from '../math/vec3';
import { computeFigure, faceBoundaryEdges, type FigureFace } from './figure';
import { pointName } from './sceneNames';
import { canonicalEdgeKey } from './sceneObjects';
import { resolveScene } from './resolveScene';
import { resolveSections, type ResolvedSection } from './sections';
import { resolvePolygonBoundary, scenePolygons } from './polygons';
import { POLYHEDRON_ID_PREFIX } from '../solve/types';
import type { ResolvedScene, Scene, ScenePolyhedron } from './types';

// The id test lives with the task types, which cannot import this module (model/figure imports them).
/**
 * Derived from the definition, like a circle's or a section's (D-039): the same set of
 * points chosen in another order is the same polyhedron. The order is still stored — it is
 * what the object is called by.
 */
export function polyhedronId(refs: readonly string[]): string {
  return `${POLYHEDRON_ID_PREFIX}${[...refs].sort().join('+')}`;
}

const EDGE_PREFIX = 'polyhedron-edge|';

/**
 * The id of a derived edge of the drawing: one side of the hull of this polyhedron. It is
 * never stored — the polyhedron is (D-030) — and it names the object it belongs to, so a
 * press on the edge finds it without a second lookup.
 */
export function polyhedronEdgeId(polyhedron: string, edgeKey: string): string {
  return `${EDGE_PREFIX}${polyhedron}|${edgeKey}`;
}

/** The polyhedron a derived edge id belongs to, or null for any other segment. */
export function polyhedronOfEdgeId(segmentId: string): string | null {
  if (!segmentId.startsWith(EDGE_PREFIX)) return null;
  const rest = segmentId.slice(EDGE_PREFIX.length);
  const cut = rest.indexOf('|');
  return cut < 0 ? null : rest.slice(0, cut);
}

function polyhedronOfId(scene: Scene, id: string): ScenePolyhedron | null {
  return scene.polyhedra.find((polyhedron) => polyhedron.id === id) ?? null;
}

export function polyhedronOnPoints(scene: Scene, refs: readonly string[]): ScenePolyhedron | null {
  return polyhedronOfId(scene, polyhedronId(refs));
}

export function withPolyhedron(scene: Scene, refs: readonly string[]): Scene {
  const id = polyhedronId(refs);
  if (scene.polyhedra.some((polyhedron) => polyhedron.id === id)) return scene;
  return { ...scene, polyhedra: [...scene.polyhedra, { id, refs: [...refs] }] };
}

export function withoutPolyhedron(scene: Scene, id: string): Scene {
  return { ...scene, polyhedra: scene.polyhedra.filter((polyhedron) => polyhedron.id !== id) };
}

export function updatePolyhedron(scene: Scene, id: string, patch: Partial<ScenePolyhedron>): Scene {
  return {
    ...scene,
    polyhedra: scene.polyhedra.map((polyhedron) => (polyhedron.id === id ? { ...polyhedron, ...patch } : polyhedron)),
  };
}

export interface ResolvedPolyhedron {
  id: string;
  /** Faces of the hull, outward, as the figure's are; empty when there is an error. */
  faces: FigureFace[];
  /** The sentence that says why there is no polyhedron; null when there is one. */
  error: string | null;
  /** What the exact classifier calls it on the current coordinates (never the construction request); null with an error. */
  kind: PolyhedronKind | null;
  /** Whether the fixed corners still realize the selected base of this pyramid. */
  pyramidBase?: 'current' | 'stale';
}

export interface PolyhedronEdge {
  /** `polyhedronEdgeId`: names the object, so a press on the side finds it. */
  id: string;
  polyhedron: ScenePolyhedron;
  a: string;
  b: string;
}

/**
 * The sides the drawing gets from the polyhedra of the scene — one list for the viewport and
 * both flat drawings, so none of them needs drawing code of its own.
 *
 * A hidden object, or one that cannot be built, contributes nothing (D-055, D-069). A side
 * the figure already has, or that a line already drawn between the same two points covers, is
 * left to that line, and so is a side two polyhedra share: two coincident strokes read as one
 * thicker, unexplained line. `occupied` holds the canonical keys of the lines drawn already.
 */
export function polyhedronEdges(
  scene: Scene,
  resolved: readonly ResolvedPolyhedron[],
  hidden: ReadonlySet<string>,
  occupied: Iterable<string>,
): PolyhedronEdge[] {
  const taken = new Set(occupied);
  const edges: PolyhedronEdge[] = [];
  for (const found of resolved) {
    const polyhedron = scene.polyhedra.find((candidate) => candidate.id === found.id);
    if (!polyhedron || found.error !== null || hidden.has(found.id)) continue;
    for (const [a, b] of faceBoundaryEdges(found.faces)) {
      const key = canonicalEdgeKey(a, b);
      if (taken.has(key)) continue;
      taken.add(key);
      edges.push({ id: polyhedronEdgeId(found.id, key), polyhedron, a, b });
    }
  }
  return edges;
}

/** The hull needs at least this many points to enclose any volume. */
const LEAST_POINTS = 4;

/**
 * Every polyhedron of the scene against the current coordinates.
 *
 * A point that is not a corner is refused rather than dropped: the stored set would then
 * name a point the drawing does not use, and «многогранник MNKPQR» would be a claim about
 * six vertices made of five.
 */
export function resolvePolyhedra(scene: Scene, resolved: ResolvedScene): ResolvedPolyhedron[] {
  let sections: ResolvedSection[] | undefined;
  return scene.polyhedra.map((polyhedron) => {
    const source = polyhedron.pyramidBase;
    const failure = (error: string): ResolvedPolyhedron => ({
      id: polyhedron.id,
      faces: [],
      error,
      kind: null,
      ...(source ? { pyramidBase: 'stale' as const } : {}),
    });
    const name = (id: string) => pointName(scene, id);

    const positions = new Map<string, V3>();
    for (const ref of polyhedron.refs) {
      const point = resolved.byId.get(ref);
      if (!point) return failure(tr('Точка {{0}} не найдена в сцене', [name(ref)]));
      if (!point.position) return failure(tr('У точки {{0}} нет координат{{1}}', [name(ref), point.error ? `: ${point.error}` : '']));
      positions.set(ref, point.position);
    }
    if (polyhedron.refs.length < LEAST_POINTS) return failure(tr('Для многогранника нужно не меньше четырёх точек'));

    const hull = convexHullFaces(polyhedron.refs.map((id) => ({ id, position: positions.get(id) as V3 })));
    if (hull.coincident.length > 0) {
      const { id, with: twin } = hull.coincident[0];
      return failure(tr('Точки {{0}} и {{1}} совпадают', [name(twin), name(id)]));
    }
    if (hull.warning) {
      return failure(
        hull.warning === tr('Вершины лежат в одной плоскости — объёмной фигуры нет')
          ? tr('Точки лежат в одной плоскости: многогранника нет')
          : hull.warning === tr('Вершины лежат на одной прямой — объёмной фигуры нет')
            ? tr('Точки лежат на одной прямой: многогранника нет')
            : hull.warning,
      );
    }

    const faces: FigureFace[] = hull.faces.map((ids) => ({ ids, positions: ids.map((id) => positions.get(id) as V3) }));
    const corners = polyhedronCornerIds(faces);
    const inner = polyhedron.refs.find((ref) => !corners.has(ref));
    if (inner !== undefined) {
      return failure(tr('Точка {{0}} лежит внутри многогранника или на его грани: вершиной она не будет', [name(inner)]));
    }
    const result: ResolvedPolyhedron = { id: polyhedron.id, faces, error: null, kind: kindOf(faces) };
    if (!source) return result;

    let polygon: V3[] | null = null;
    if (source.kind === 'section') {
      sections ??= resolveSections(scene, resolved, computeFigure(scene, resolved).faces);
      const cut = sections.find((candidate) => candidate.id === source.id)?.geometry;
      if (cut?.kind === 'polygon') polygon = cut.polygon;
    } else {
      const stored = scenePolygons(scene).find((candidate) => candidate.id === source.id);
      if (stored) polygon = resolvePolygonBoundary(resolved, stored.refs).positions;
    }
    const base = pyramidBaseFace(polyhedron, faces);
    const matches =
      base && polygon && polygon.length === base.positions.length && polygon.every((point) => base.positions.some((at) => vEq(at, point)));
    return { ...result, pyramidBase: matches ? 'current' : 'stale' };
  });
}

/** The hull face opposite the apex recorded in the construction. */
export function pyramidBaseFace(polyhedron: ScenePolyhedron, faces: readonly FigureFace[]): FigureFace | undefined {
  const source = polyhedron.pyramidBase;
  return source && faces.find((face) => face.ids.length === polyhedron.refs.length - 1 && !face.ids.includes(source.apex));
}

const resolvedOfScene = new WeakMap<Scene, readonly ResolvedPolyhedron[]>();

/** `resolvePolyhedra` for a caller that holds only the scene; one resolve per scene value. */
export function resolvedPolyhedraOf(scene: Scene): readonly ResolvedPolyhedron[] {
  let found = resolvedOfScene.get(scene);
  if (!found) {
    found = resolvePolyhedra(scene, resolveScene(scene));
    resolvedOfScene.set(scene, found);
  }
  return found;
}

/** The exact school kind of the hull: vertices are the unique ids in face order (D-069). */
function kindOf(faces: readonly FigureFace[]): PolyhedronKind {
  const index = new Map<string, number>();
  const vertices: V3[] = [];
  for (const face of faces) {
    face.ids.forEach((id, i) => {
      if (!index.has(id)) {
        index.set(id, vertices.length);
        vertices.push(face.positions[i]);
      }
    });
  }
  return classifyPolyhedron(
    vertices,
    faces.map((face) => face.ids.map((id) => index.get(id) as number)),
  );
}

/**
 * The points that are a real corner of some face. The hull keeps a point in the middle of a
 * side as a vertex of the contour (it splits the edge), but a point on an edge, like one on
 * a face or inside, is not a vertex of the body: it turns in no face.
 */
export function polyhedronCornerIds(faces: readonly FigureFace[]): Set<string> {
  const corners = new Set<string>();
  for (const face of faces) {
    const n = face.ids.length;
    for (let i = 0; i < n; i += 1) {
      const before = face.positions[(i + n - 1) % n];
      const here = face.positions[i];
      const after = face.positions[(i + 1) % n];
      if (!vIsZero(vCross(vSub(here, before), vSub(after, here)))) corners.add(face.ids[i]);
    }
  }
  return corners;
}
