/**
 * Figure geometry for drawing and solving: points, faces, ready input for the solvers.
 *
 * A figure is its vertices. Which of them share a face is derived from their
 * coordinates by the convex hull and never stored: a saved list of faces could only
 * repeat what the coordinates already say, or contradict them — and the contradiction
 * used to cost the whole figure, edges included, the moment a vertex moved.
 */

import { displayName } from '../math/format';
import { convexHullFaces } from '../geometry/hull';
import type { V3 } from '../math/vec3';
import { isPlaneSlotValue, slotIds, type GivenPlane, type Pt, type SlotValue } from '../solve/types';
import { givenPlane } from '../solve/givenPlane';
import type { ResolvedPoint, ResolvedScene, Scene } from './types';

export interface FigureFace {
  ids: string[];
  positions: V3[];
}

export type FigureStatus = 'valid' | 'incomplete' | 'invalid';

export interface FigureIssue {
  code:
    | 'invalid-coordinate'
    | 'insufficient-vertices'
    | 'hull-failed'
    | 'interior-vertex'
    | 'vertex-on-face'
    | 'coincident-vertex';
  severity: 'warning' | 'error';
  message: string;
  pointIds?: string[];
}

export interface FigureCapabilities {
  faces: boolean;
  sections: boolean;
  unfolding: boolean;
  projection: boolean;
  visibility: boolean;
}

export interface FigureAnalysis {
  status: FigureStatus;
  /** Постоянное пояснение успешного автоматического режима. */
  notice: string | null;
  issues: FigureIssue[];
  capabilities: FigureCapabilities;
}

export type FigureCapability = keyof FigureCapabilities;

export interface FigureGeometry {
  /** Точки с корректными координатами. */
  points: (ResolvedPoint & { position: V3 })[];
  faces: FigureFace[];
  analysis: FigureAnalysis;
}

const BLOCKED_CAPABILITIES: FigureCapabilities = {
  faces: false,
  sections: false,
  unfolding: false,
  projection: false,
  visibility: false,
};

const CONVEX_CAPABILITIES: FigureCapabilities = {
  faces: true,
  sections: true,
  unfolding: true,
  projection: true,
  visibility: true,
};

/** Единая причина, почему алгоритму нельзя работать с текущей фигурой. */
export function capabilityError(analysis: FigureAnalysis, capability: FigureCapability): string | null {
  if (analysis.capabilities[capability]) return null;
  const issue = analysis.issues.find((item) => item.severity === 'error') ?? analysis.issues[0];
  return issue
    ? `Операция недоступна: ${issue.message}`
    : 'Операция доступна только для замкнутого выпуклого многогранника';
}

export function computeFigure(scene: Scene, resolved: ResolvedScene): FigureGeometry {
  const byId = new Map(resolved.valid.map((p) => [p.id, p]));
  const vertices = resolved.valid.filter((p) => p.role === 'vertex');
  const brokenVertices = resolved.points.filter((p) => p.role === 'vertex' && !p.position);

  if (brokenVertices.length > 0) {
    const names = brokenVertices.map((point) => displayName(point.name)).join(', ');
    return invalidGeometry(resolved, [{
      code: 'invalid-coordinate',
      severity: 'error',
      message: `Исправьте координаты вершин: ${names}`,
      pointIds: brokenVertices.map((point) => point.id),
    }]);
  }

  if (vertices.length < 4) {
    return {
      points: resolved.valid,
      faces: [],
      analysis: {
        status: 'incomplete',
        notice: null,
        // Набор вершин, которых пока мало, — это ход работы, а не поломка: первую
        // вершину иначе не добавить вовсе. Поэтому сообщение считает, сколько осталось,
        // и не говорит «исправьте»; тон подсказки выбирает интерфейс по коду.
        issues: vertices.length === 0 ? [] : [{
          code: 'insufficient-vertices',
          severity: 'warning',
          message: `Вершин ${vertices.length} из 4 — многогранник появится, когда их станет четыре`,
        }],
        capabilities: BLOCKED_CAPABILITIES,
      },
    };
  }

  const nameOf = (id: string) => displayName(resolved.byId.get(id)?.name ?? '?');
  const hull = convexHullFaces(vertices.map((p) => ({ id: p.id, position: p.position })));

  // A vertex out of place is news about that vertex, not about the figure: the surface
  // is still built, so the report says what happened to it and nothing more. Two vertices
  // in one spot are named even when the hull failed — otherwise «нужно четыре вершины»
  // would argue with a table that plainly shows eight.
  const merged: FigureIssue[] = hull.coincident.length === 0 ? [] : [{
    code: 'coincident-vertex',
    severity: 'warning',
    message: hull.coincident
      .map((pair) => `Вершины ${nameOf(pair.id)} и ${nameOf(pair.with)} стоят в одной точке`)
      .join('; '),
    pointIds: hull.coincident.map((pair) => pair.id),
  }];

  const faces: FigureFace[] = hull.faces.map((ids) => ({
    ids,
    positions: ids.map((id) => (byId.get(id) as ResolvedPoint & { position: V3 }).position),
  }));
  if (faces.length === 0 || hull.warning) {
    return invalidGeometry(resolved, [
      {
        code: 'hull-failed',
        severity: 'error',
        message: hull.warning ?? 'Не удалось построить выпуклую оболочку',
      },
      ...merged,
    ]);
  }

  const issues: FigureIssue[] = [...merged];
  if (hull.onFace.length > 0) {
    issues.push({
      code: 'vertex-on-face',
      severity: 'warning',
      message: vertexPhrase(
        hull.onFace.map(nameOf),
        'лежит внутри грани, а не в её углу',
        'лежат внутри граней, а не в их углах',
      ),
      pointIds: [...hull.onFace],
    });
  }

  const onSurface = new Set(hull.coincident.map((pair) => pair.id));
  const surfaceIds = new Set([...faces.flatMap((face) => face.ids), ...hull.onFace, ...onSurface]);
  const interior = vertices.filter((point) => !surfaceIds.has(point.id));
  if (interior.length > 0) {
    issues.push({
      code: 'interior-vertex',
      severity: 'warning',
      message: vertexPhrase(
        interior.map((point) => displayName(point.name)),
        'лежит внутри выпуклой оболочки и не входит в её поверхность',
        'лежат внутри выпуклой оболочки и не входят в её поверхность',
      ),
      pointIds: interior.map((point) => point.id),
    });
  }

  return {
    points: resolved.valid,
    faces,
    analysis: {
      status: 'valid',
      // Faces of a figure built from a template need no explaining; the notice belongs
      // where vertices are typed in by hand and faces appear as if by themselves.
      notice: scene.template ? null : 'Грани автоматически построены как выпуклая оболочка введённых вершин.',
      issues,
      capabilities: CONVEX_CAPABILITIES,
    },
  };
}

/** Сообщение читает учитель: одна вершина лежит, несколько — лежат. */
function vertexPhrase(names: readonly string[], one: string, many: string): string {
  return names.length === 1 ? `Вершина ${names[0]} ${one}` : `Вершины ${names.join(', ')} ${many}`;
}

function invalidGeometry(resolved: ResolvedScene, issues: FigureIssue[]): FigureGeometry {
  return {
    points: resolved.valid,
    faces: [],
    analysis: {
      status: 'invalid',
      notice: null,
      issues,
      capabilities: BLOCKED_CAPABILITIES,
    },
  };
}

/**
 * Faces written in a document against the faces its vertices actually have.
 *
 * Nothing in the app authors a face any more, so a list of faces can only come from
 * a file. It is checked once, on import, and only to warn: the figure is drawn from
 * the vertices either way, and a file that disagrees describes a body the platform
 * does not support — non-convex, or simply stale.
 */
export function describeFacesMismatch(
  declared: readonly string[][],
  faces: readonly FigureFace[],
): string | null {
  const key = (ids: readonly string[]) => [...ids].sort().join('|');
  const actual = new Set(faces.map((face) => key(face.ids)));
  const written = new Set(declared.map(key));
  if (actual.size === written.size && [...written].every((face) => actual.has(face))) return null;
  return 'Грани в файле не совпадают с выпуклой оболочкой вершин; фигура построена по вершинам';
}

/**
 * Edges of the polyhedron: the sides of its faces, each counted once.
 *
 * This is the whole topology the app knows. It answers both "what to draw as a
 * frame" — without it a polyhedron would look like a handful of transparent
 * patches — and "is this segment an edge", which decides both the word used for
 * it and whether drawing over it creates anything at all.
 */
export function faceBoundaryEdges(faces: readonly FigureFace[]): [string, string][] {
  const seen = new Set<string>();
  const edges: [string, string][] = [];
  for (const face of faces) {
    for (let i = 0; i < face.ids.length; i += 1) {
      const a = face.ids[i];
      const b = face.ids[(i + 1) % face.ids.length];
      const key = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
  }
  return edges;
}

/** The same edges as keys, for callers that only ask "is this pair an edge". */
export function topologyEdgeKeys(faces: readonly FigureFace[]): Set<string> {
  return new Set(faceBoundaryEdges(faces).map(([a, b]) => (a < b ? `${a}|${b}` : `${b}|${a}`)));
}

/** Точки в виде, удобном решателям. */
export function toSolvePoints(geometry: FigureGeometry): Pt[] {
  return geometry.points.map((p) => ({ id: p.id, name: p.name, position: p.position }));
}

/**
 * Слоты, заполненные идентификаторами, превращаются в точки для решателя.
 *
 * A point a slot names but the figure could not place — its ratio is being typed, its
 * dependency is gone — is left out of the slot, and the slot is then one point short. The
 * solver would say so in words about counting («нужно точек: 2»), which is not the cause.
 * Given the resolved scene, `unresolved` keeps the cause per slot, in the words the point's
 * own resolution gives it — «Точка M: Допишите выражение.» — for the solver to say instead.
 *
 * A field holding a plane given by parallelism also comes out read as a plane (`planes`):
 * its construction (`GivenPlane`), or the sentence saying why it fixes no plane. Its `slots`
 * entry then holds only the points the plane passes through, and every reader of a plane
 * asks `planeOfSlot`, which reads a field of three points from `slots` as it always did.
 */
export function slotsToPoints(
  slots: Readonly<Record<string, SlotValue>>,
  points: readonly Pt[],
  resolved?: ResolvedScene,
): {
  slots: Record<string, Pt[]>;
  planes: Record<string, GivenPlane | string>;
  missing: string[];
  unresolved: Record<string, string>;
} {
  const byId = new Map(points.map((p) => [p.id, p]));
  const result: Record<string, Pt[]> = {};
  const planes: Record<string, GivenPlane | string> = {};
  const missing: string[] = [];
  const unresolved: Record<string, string> = {};
  const causeOf = (id: string): string | undefined => {
    const failed = resolved?.byId.get(id);
    return failed?.error ? `Точка ${displayName(failed.name)}: ${failed.error}` : undefined;
  };
  for (const [key, value] of Object.entries(slots)) {
    const chosen: Pt[] = [];
    for (const id of slotIds(value)) {
      const point = byId.get(id);
      if (point) {
        chosen.push(point);
        continue;
      }
      missing.push(id);
      const cause = causeOf(id);
      if (cause && unresolved[key] === undefined) unresolved[key] = cause;
    }
    result[key] = chosen;
  }
  for (const [key, value] of Object.entries(slots)) {
    if (!isPlaneSlotValue(value)) continue;
    const plane = givenPlane(value, byId, causeOf);
    planes[key] = plane;
    if (typeof plane !== 'string') result[key] = plane.through;
  }
  return { slots: result, planes, missing, unresolved };
}
