import { planeFromPoints, type Plane } from '../geometry/section';
import { tr } from '../i18n/messages';
import { radIsZero, radSign } from '../math/rad';
import { vCross, vDot, vEq, vSub, type V3 } from '../math/vec3';
import { pointName } from './sceneNames';
import { withoutLostPyramidBases } from './pyramidBases';
import type { ResolvedScene, Scene, ScenePolygon } from './types';

export const MAX_POLYGON_VERTICES = 40;
export const MAX_POLYGON_NAME_LENGTH = 80;

export type PolygonError =
  | 'vertex-count'
  | 'duplicate'
  | 'unresolved'
  | 'collinear'
  | 'nonplanar'
  | 'crossed'
  | 'straight-angle'
  | 'concave'
  | 'unsupported'
  | 'name';

export function polygonErrorText(error: PolygonError): string {
  switch (error) {
    case 'vertex-count':
      return tr('Для многоугольника нужно от 3 до {{0}} вершин', [MAX_POLYGON_VERTICES]);
    case 'duplicate':
      return tr('Две вершины многоугольника совпадают');
    case 'unresolved':
      return tr('Не у всех вершин многоугольника есть координаты');
    case 'collinear':
      return tr('Все вершины лежат на одной прямой: многоугольника нет');
    case 'nonplanar':
      return tr('Вершины многоугольника должны лежать в одной плоскости');
    case 'crossed':
      return tr('Стороны пересекаются. Укажите вершины по порядку обхода');
    case 'straight-angle':
      return tr('Три соседние вершины лежат на одной прямой. Оставьте только угловые вершины');
    case 'concave':
      return tr('Эти вершины образуют невыпуклый многоугольник');
    case 'unsupported':
      return tr('Не удалось точно проверить выпуклость многоугольника');
    case 'name':
      return tr('Название многоугольника должно содержать не больше {{0}} символов', [MAX_POLYGON_NAME_LENGTH]);
  }
}

export function scenePolygons(scene: Scene): readonly ScenePolygon[] {
  return scene.polygons ?? [];
}

export function polygonName(scene: Scene, polygon: Pick<ScenePolygon, 'name' | 'refs'>): string {
  return polygon.name ?? polygon.refs.map((ref) => pointName(scene, ref)).join('');
}

export function describePolygon(scene: Scene, polygon: Pick<ScenePolygon, 'name' | 'refs'>): string {
  const name = polygonName(scene, polygon);
  return polygon.refs.length === 3 ? tr('треугольник {{0}}', [name]) : tr('многоугольник {{0}}', [name]);
}

/** Rotation and reversal keep the same boundary. Other permutations can change the sides. */
export function polygonId(refs: readonly string[]): string {
  let first = 0;
  for (let i = 1; i < refs.length; i += 1) {
    if (refs[i] < refs[first]) first = i;
  }
  const forward = [...refs.slice(first), ...refs.slice(0, first)];
  const backward = [forward[0], ...forward.slice(1).reverse()];
  return `polygon-${JSON.stringify(forward[1] <= backward[1] ? forward : backward)}`;
}

export type PolygonBoundary = { positions: V3[]; plane: Plane; error?: never } | { positions: null; plane: null; error: PolygonError };

export type ResolvedPolygon = ScenePolygon & PolygonBoundary;

const invalid = (error: PolygonError): PolygonBoundary => ({ positions: null, plane: null, error });

/** Resolve the proposed traversal exactly, without changing its vertices or order. */
export function resolvePolygonBoundary(
  resolved: { byId: ReadonlyMap<string, { position: V3 | null }> },
  refs: readonly string[],
): PolygonBoundary {
  if (refs.length < 3 || refs.length > MAX_POLYGON_VERTICES) return invalid('vertex-count');
  if (new Set(refs).size !== refs.length) return invalid('duplicate');
  const positions: V3[] = [];
  for (const ref of refs) {
    const position = resolved.byId.get(ref)?.position;
    if (!position) return invalid('unresolved');
    if (positions.some((previous) => vEq(previous, position))) return invalid('duplicate');
    positions.push(position);
  }

  const [a, b] = positions;
  let plane: Plane | null = null;
  for (const point of positions.slice(2)) {
    plane = planeFromPoints(a, b, point);
    if (plane) break;
  }
  if (!plane) return invalid('collinear');
  const { normal } = plane;
  if (positions.some((point) => !radIsZero(vDot(vSub(point, a), normal)))) return invalid('nonplanar');

  try {
    const count = positions.length;
    const next = (i: number) => (i + 1) % count;
    const sides = positions.map((start, i) => {
      const direction = vSub(positions[next(i)], start);
      return positions.map((point) => radSign(vDot(vCross(direction, vSub(point, start)), normal)));
    });
    const between = (i: number, j: number) => radSign(vDot(vSub(positions[j], positions[i]), vSub(positions[j], positions[next(i)]))) <= 0;

    for (let i = 0; i < count; i += 1) {
      for (let j = i + 2; j < count && next(j) !== i; j += 1) {
        const a = sides[i][j];
        const b = sides[i][next(j)];
        const c = sides[j][i];
        const d = sides[j][next(i)];
        if (
          (a * b < 0 && c * d < 0) ||
          (a === 0 && between(i, j)) ||
          (b === 0 && between(i, next(j))) ||
          (c === 0 && between(j, i)) ||
          (d === 0 && between(j, next(i)))
        ) {
          return invalid('crossed');
        }
      }
    }

    const turns = sides.map((edge, i) => edge[next(next(i))]);
    if (turns.includes(0)) return invalid('straight-angle');
    if (turns.some((turn) => turn !== turns[0])) return invalid('concave');
    return { positions, plane };
  } catch {
    return invalid('unsupported');
  }
}

export function resolvePolygons(scene: Scene, resolved: ResolvedScene): ResolvedPolygon[] {
  return scenePolygons(scene).map((polygon) => ({ ...polygon, ...resolvePolygonBoundary(resolved, polygon.refs) }));
}

type PolygonPlan = { ok: true; scene: Scene; id: string } | { ok: false; error: PolygonError };

export function planPolygon(scene: Scene, resolved: ResolvedScene, refs: readonly string[], name?: string): PolygonPlan {
  const boundary = resolvePolygonBoundary(resolved, refs);
  if (boundary.error !== undefined) return { ok: false, error: boundary.error };
  if (name !== undefined && name.length > MAX_POLYGON_NAME_LENGTH) return { ok: false, error: 'name' };
  const id = polygonId(refs);
  const polygons = scenePolygons(scene);
  if (polygons.some((polygon) => polygon.id === id)) return { ok: true, scene, id };
  const polygon: ScenePolygon = { id, refs: [...refs], ...(name?.trim() ? { name } : {}) };
  return { ok: true, scene: { ...scene, polygons: [...polygons, polygon] }, id };
}

export function replaceScenePolygons(scene: Scene, polygons: ScenePolygon[]): Scene {
  if (polygons.length > 0) return withoutLostPyramidBases({ ...scene, polygons });
  if (scene.polygons === undefined) return scene;
  const { polygons: _previous, ...rest } = scene;
  return withoutLostPyramidBases(rest);
}
