/** Геометрия фигуры для отрисовки и решения: точки, грани, готовый вход для решателей. */

import { convexHullFaces } from '../geometry/hull';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vCentroid, vCross, vDot, vIsZero, vSub, vTriple } from '../math/vec3';
import type { Pt } from '../solve/types';
import type { ResolvedPoint, ResolvedScene, Scene } from './types';

export interface FigureFace {
  ids: string[];
  positions: V3[];
}

export type FacesSource = 'template' | 'declared' | 'hull' | 'none';
export type FigureStatus = 'valid' | 'incomplete' | 'invalid';

export interface FigureIssue {
  code:
    | 'invalid-coordinate'
    | 'insufficient-vertices'
    | 'hull-failed'
    | 'invalid-face'
    | 'degenerate-face'
    | 'non-planar-face'
    | 'non-convex-face'
    | 'non-supporting-face'
    | 'open-surface'
    | 'disconnected-surface'
    | 'interior-vertex';
  severity: 'warning' | 'error';
  message: string;
  faceIds?: string[];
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
  source: FacesSource;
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
  /** Откуда взяты грани: из шаблона или из выпуклой оболочки. */
  facesSource: FacesSource;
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
    const names = brokenVertices.map((point) => point.name).join(', ');
    return invalidGeometry(resolved, scene.faces ? declaredSource(scene) : 'hull', [{
      code: 'invalid-coordinate',
      severity: 'error',
      message: `Исправьте координаты вершин: ${names}`,
      pointIds: brokenVertices.map((point) => point.id),
    }]);
  }

  if (scene.faces && scene.faces.length > 0) {
    const source = declaredSource(scene);
    const checked = validateDeclaredFaces(scene.faces, vertices, byId, resolved);
    if (checked.issues.some((issue) => issue.severity === 'error')) {
      return invalidGeometry(resolved, source, checked.issues);
    }
    return {
      points: resolved.valid,
      faces: checked.faces,
      facesSource: source,
      analysis: {
        status: 'valid',
        source,
        notice: source === 'declared' ? 'Явно заданные грани проверены: поверхность замкнута и выпукла.' : null,
        issues: checked.issues,
        capabilities: CONVEX_CAPABILITIES,
      },
    };
  }

  if (vertices.length < 4) {
    return {
      points: resolved.valid,
      faces: [],
      facesSource: 'none',
      analysis: {
        status: 'incomplete',
        source: 'none',
        notice: null,
        issues: vertices.length === 0 ? [] : [{
          code: 'insufficient-vertices',
          severity: 'warning',
          message: 'Для объёмной фигуры нужно не меньше четырёх вершин',
        }],
        capabilities: BLOCKED_CAPABILITIES,
      },
    };
  }

  const hull = convexHullFaces(vertices.map((p) => ({ id: p.id, position: p.position })));
  const faces: FigureFace[] = hull.faces.map((ids) => ({
    ids,
    positions: ids.map((id) => (byId.get(id) as ResolvedPoint & { position: V3 }).position),
  }));
  if (faces.length === 0 || hull.warning) {
    return invalidGeometry(resolved, 'hull', [{
      code: 'hull-failed',
      severity: 'error',
      message: hull.warning ?? 'Не удалось построить выпуклую оболочку',
    }]);
  }

  const surfaceIds = new Set(faces.flatMap((face) => face.ids));
  const interior = vertices.filter((point) => !surfaceIds.has(point.id));
  const issues: FigureIssue[] = interior.length === 0 ? [] : [{
    code: 'interior-vertex',
    severity: 'warning',
    message: `Вершины ${interior.map((point) => point.name).join(', ')} лежат внутри выпуклой оболочки и не входят в её поверхность`,
    pointIds: interior.map((point) => point.id),
  }];
  return {
    points: resolved.valid,
    faces,
    facesSource: 'hull',
    analysis: {
      status: 'valid',
      source: 'hull',
      notice: 'Грани автоматически построены как выпуклая оболочка введённых вершин.',
      issues,
      capabilities: CONVEX_CAPABILITIES,
    },
  };
}

function declaredSource(scene: Scene): FacesSource {
  return scene.template ? 'template' : 'declared';
}

function invalidGeometry(
  resolved: ResolvedScene,
  source: FacesSource,
  issues: FigureIssue[],
): FigureGeometry {
  return {
    points: resolved.valid,
    faces: [],
    facesSource: source,
    analysis: {
      status: 'invalid',
      source,
      notice: null,
      issues,
      capabilities: BLOCKED_CAPABILITIES,
    },
  };
}

interface DeclaredFacesResult {
  faces: FigureFace[];
  issues: FigureIssue[];
}

/**
 * Явные грани — данные автора, а не доказательство существования многогранника.
 * Здесь они превращаются в единственную форму, которую разрешено отдавать алгоритмам:
 * замкнутую поверхность выпуклого тела с плоскими выпуклыми гранями.
 */
function validateDeclaredFaces(
  declared: readonly string[][],
  vertices: readonly (ResolvedPoint & { position: V3 })[],
  byId: ReadonlyMap<string, ResolvedPoint & { position: V3 }>,
  resolved: ResolvedScene,
): DeclaredFacesResult {
  const issues: FigureIssue[] = [];
  const vertexIds = new Set(vertices.map((point) => point.id));
  const faces: FigureFace[] = [];

  for (const ids of declared) {
    const unique = new Set(ids);
    const points = ids.map((id) => byId.get(id));
    if (
      ids.length < 3 ||
      unique.size !== ids.length ||
      points.some((point) => !point || !vertexIds.has(point.id))
    ) {
      issues.push({
        code: 'invalid-face',
        severity: 'error',
        message: `Грань ${faceName(ids, resolved)} должна содержать не меньше трёх различных вершин фигуры`,
        faceIds: [...ids],
      });
      continue;
    }
    faces.push({ ids: [...ids], positions: points.map((point) => point!.position) });
  }
  if (issues.length > 0 || faces.length === 0) {
    if (faces.length === 0 && issues.length === 0) {
      issues.push({ code: 'invalid-face', severity: 'error', message: 'У фигуры не задано ни одной корректной грани' });
    }
    return { faces: [], issues };
  }

  const hull = convexHullFaces(vertices.map((point) => ({ id: point.id, position: point.position })));
  if (hull.warning || hull.faces.length === 0) {
    issues.push({
      code: 'hull-failed',
      severity: 'error',
      message: hull.warning ?? 'Вершины не образуют объёмную выпуклую фигуру',
    });
    return { faces: [], issues };
  }

  const hullFacets = hull.faces.map((ids) => new Set(ids));
  const extremeIds = new Set(hull.faces.flat());
  const interior = vertices.filter((point) => !extremeIds.has(point.id));
  if (interior.length > 0) {
    issues.push({
      code: 'interior-vertex',
      severity: 'error',
      message: `Заявленные вершины ${interior.map((point) => point.name).join(', ')} лежат внутри выпуклой оболочки`,
      pointIds: interior.map((point) => point.id),
    });
  }

  const centre = vCentroid(vertices.map((point) => point.position));
  const normalized: FigureFace[] = [];
  for (const face of faces) {
    const normal = faceNormalExact(face.positions);
    if (!normal) {
      issues.push({
        code: 'degenerate-face',
        severity: 'error',
        message: `Грань ${faceName(face.ids, resolved)} вырождена: её вершины лежат на одной прямой`,
        faceIds: face.ids,
      });
      continue;
    }
    if (!isPlanarFace(face.positions)) {
      issues.push({
        code: 'non-planar-face',
        severity: 'error',
        message: `Грань ${faceName(face.ids, resolved)} не является плоской`,
        faceIds: face.ids,
      });
      continue;
    }
    if (!isConvexFace(face.positions, normal)) {
      issues.push({
        code: 'non-convex-face',
        severity: 'error',
        message: `Вершины грани ${faceName(face.ids, resolved)} заданы не по контуру выпуклого многоугольника`,
        faceIds: face.ids,
      });
      continue;
    }
    if (!hullFacets.some((facet) => face.ids.every((id) => facet.has(id)))) {
      issues.push({
        code: 'non-supporting-face',
        severity: 'error',
        message: `Грань ${faceName(face.ids, resolved)} проходит внутри тела и не принадлежит выпуклой оболочке`,
        faceIds: face.ids,
      });
      continue;
    }

    // Все потребители получают согласованный обход наружу, а не угадывают сторону сами.
    const outward = radSign(vDot(normal, vSub(face.positions[0], centre))) >= 0;
    normalized.push(outward ? face : {
      ids: [...face.ids].reverse(),
      positions: [...face.positions].reverse(),
    });
  }

  if (normalized.length === faces.length) {
    validateClosedSurface(normalized, issues);
  }
  return {
    faces: issues.some((issue) => issue.severity === 'error') ? [] : normalized,
    issues,
  };
}

/** Первые три неколлинеарные вершины с направлением, заданным обходом грани. */
function faceNormalExact(positions: readonly V3[]): V3 | null {
  if (positions.length < 3) return null;
  for (let index = 1; index + 1 < positions.length; index += 1) {
    const normal = vCross(vSub(positions[index], positions[0]), vSub(positions[index + 1], positions[0]));
    if (!vIsZero(normal)) return normal;
  }
  return null;
}

/** Все ненулевые повороты выпуклого контура должны смотреть в одну сторону. */
function isConvexFace(positions: readonly V3[], normal: V3): boolean {
  let turn = 0;
  for (let index = 0; index < positions.length; index += 1) {
    const a = positions[index];
    const b = positions[(index + 1) % positions.length];
    const c = positions[(index + 2) % positions.length];
    const sign = radSign(vDot(normal, vCross(vSub(b, a), vSub(c, b))));
    if (sign === 0) continue;
    if (turn !== 0 && sign !== turn) return false;
    turn = sign;
  }
  return turn !== 0;
}

function validateClosedSurface(faces: readonly FigureFace[], issues: FigureIssue[]): void {
  const incidence = new Map<string, number[]>();
  for (const [faceIndex, face] of faces.entries()) {
    for (let index = 0; index < face.ids.length; index += 1) {
      const key = edgeKey(face.ids[index], face.ids[(index + 1) % face.ids.length]);
      incidence.set(key, [...(incidence.get(key) ?? []), faceIndex]);
    }
  }
  const broken = [...incidence.entries()].filter(([, owners]) => owners.length !== 2);
  if (broken.length > 0) {
    issues.push({
      code: 'open-surface',
      severity: 'error',
      message: `Поверхность не замкнута: ${broken.length} рёбер принадлежат не двум граням`,
    });
    return;
  }

  const reached = new Set<number>([0]);
  const queue = [0];
  while (queue.length > 0) {
    const current = queue.shift() as number;
    for (const owners of incidence.values()) {
      if (!owners.includes(current)) continue;
      for (const owner of owners) {
        if (reached.has(owner)) continue;
        reached.add(owner);
        queue.push(owner);
      }
    }
  }
  if (reached.size !== faces.length) {
    issues.push({
      code: 'disconnected-surface',
      severity: 'error',
      message: 'Грани образуют несколько несвязанных поверхностей',
    });
  }
}

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function faceName(ids: readonly string[], resolved: ResolvedScene): string {
  return ids.map((id) => resolved.byId.get(id)?.name ?? '?').join('');
}

/**
 * Плоская ли грань. Проверка точная: смешанное произведение равно нулю тогда и только
 * тогда, когда точка лежит в плоскости первых трёх, — никаких epsilon не нужно.
 * Вырожденную грань (все вершины на одной прямой) здесь не разбираем: это другая беда,
 * и о ней говорит вычисление точки на грани.
 */
export function isPlanarFace(positions: readonly V3[]): boolean {
  if (positions.length <= 3) return true;
  for (let base = 2; base < positions.length; base += 1) {
    const legA = vSub(positions[1], positions[0]);
    const legB = vSub(positions[base], positions[0]);
    if (vIsZero(vCross(legA, legB))) continue;
    for (let i = 2; i < positions.length; i += 1) {
      if (i === base) continue;
      if (!radIsZero(vTriple(legA, legB, vSub(positions[i], positions[0])))) return false;
    }
    return true;
  }
  return true;
}

/**
 * Рёбра по граням — для фигур, набранных вручную: сами грани найдены оболочкой,
 * а рёбра берутся как стороны этих граней, иначе многогранник выглядел бы
 * набором прозрачных пятен без каркаса.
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

/** Точки в виде, удобном решателям. */
export function toSolvePoints(geometry: FigureGeometry): Pt[] {
  return geometry.points.map((p) => ({ id: p.id, name: p.name, position: p.position }));
}

/** Слоты, заполненные идентификаторами, превращаются в точки для решателя. */
export function slotsToPoints(
  slots: Record<string, string[]>,
  points: readonly Pt[],
): { slots: Record<string, Pt[]>; missing: string[] } {
  const byId = new Map(points.map((p) => [p.id, p]));
  const result: Record<string, Pt[]> = {};
  const missing: string[] = [];
  for (const [key, ids] of Object.entries(slots)) {
    const chosen: Pt[] = [];
    for (const id of ids) {
      const point = byId.get(id);
      if (point) chosen.push(point);
      else missing.push(id);
    }
    result[key] = chosen;
  }
  return { slots: result, missing };
}
