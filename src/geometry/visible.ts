/**
 * Что у выпуклого многогранника видно, а что закрыто телом.
 *
 * Правило одно и то же для плоского чертежа и для 3D-сцены, поэтому и живёт в одном
 * месте: разойдись эти два счёта — и ребро, штриховое на выносном чертеже, оказалось бы
 * сплошным в сцене рядом с ним.
 *
 * Перебора заслонений не нужно. У выпуклого тела грань видна, если обращена к зрителю,
 * а ребро — если к зрителю обращена хотя бы одна из его граней. Для произвольной точки
 * луч от зрителя отсекается по полупространствам граней.
 *
 * Модуль получает только поверхность, которую модель заранее проверила как замкнутую
 * и выпуклую; неподдерживаемая топология до вычисления видимости не доходит.
 */

import { occludedBySolid, silhouetteCuts, type Solid } from './quadric';
import { centroid, cross, dot, EPS, length, scale, sub, unit, type Eye, type Vec } from './vec';

export type { Eye };

/**
 * Всё, что в сцене способно заслонять: выпуклый многогранник и круглые тела рядом с ним.
 *
 * Собрано в одну запись, потому что вопрос «видно ли это» задаётся сцене целиком.
 * Считать заслонение отдельно по многограннику и отдельно по шару значило бы получить
 * два ответа там, где нужен один, и разойтись между 3D-сценой и выносным чертежом.
 */
export interface Occluders {
  faces: readonly VisibleFace[];
  /** Внутренняя точка многогранника: по ней грани разворачиваются наружу. */
  centre: Vec;
  solids: readonly Solid[];
}

/** Грань, как её видит правило видимости: вершины по кругу и их координаты. */
export interface VisibleFace {
  ids: readonly string[];
  corners: readonly Vec[];
}

/** Кусок линии с постоянной видимостью. */
export interface VisibilitySpan {
  from: Vec;
  to: Vec;
  hidden: boolean;
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Нормаль грани по первым трём невырожденным вершинам. */
export function faceNormal(corners: readonly Vec[]): Vec | null {
  if (corners.length < 3) return null;
  const base = sub(corners[1], corners[0]);
  for (let i = 2; i < corners.length; i += 1) {
    const normal = unit(cross(base, sub(corners[i], corners[0])));
    if (normal) return normal;
  }
  return null;
}

/**
 * Нормаль наружу. Порядку вершин доверять нельзя: выпуклая оболочка разворачивает
 * грани наружу (`hull.ts`), а грани заготовок записаны как записаны. Сторону
 * определяет сама фигура — наружу та, что уводит от её центра.
 */
export function outwardNormal(corners: readonly Vec[], centre: Vec): Vec | null {
  const normal = faceNormal(corners);
  if (!normal) return null;
  return dot(normal, sub(centroid(corners), centre)) < 0 ? scale(normal, -1) : normal;
}

/** Направление взгляда на точку — «от зрителя к ней». */
function lookAt(eye: Eye, at: Vec): Vec {
  return eye.kind === 'parallel' ? eye.direction : sub(at, eye.at);
}

/**
 * Обращена ли каждая грань к зрителю. Грань, видимая с ребра (взгляд скользит вдоль
 * её плоскости), не считается обращённой: собственной площади на чертеже у неё нет,
 * а её рёбра всё равно достанутся соседним граням.
 */
export function frontFaces(
  faces: readonly VisibleFace[],
  centre: Vec,
  eye: Eye,
): boolean[] {
  return faces.map((face) => {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) return false;
    return dot(normal, lookAt(eye, centroid(face.corners))) < -EPS;
  });
}

/** Рёбра, у которых хотя бы одна грань обращена к зрителю, — они и видны. */
export function visibleEdgeKeys(
  faces: readonly VisibleFace[],
  front: readonly boolean[],
): Set<string> {
  const keys = new Set<string>();
  for (const [index, face] of faces.entries()) {
    if (!front[index]) continue;
    for (let i = 0; i < face.ids.length; i += 1) {
      keys.add(edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]));
    }
  }
  return keys;
}

/**
 * Закрыт ли телом путь от зрителя к точке.
 *
 * Выпуклое тело — пересечение полупространств его граней. Отрезок от камеры к точке
 * (или луч при параллельном взгляде) отсекается по каждому полупространству; если от
 * него остался непустой кусок до самой точки, тело стоит перед ней. Сам конец пути
 * исключён: точка на обращённой к нам грани касается тела только в себе и видна.
 */
export function occluded(scene: Occluders, eye: Eye, at: Vec): boolean {
  for (const solid of scene.solids) {
    if (occludedBySolid(solid, eye, at)) return true;
  }
  return occludedByFaces(scene.faces, scene.centre, eye, at);
}

function occludedByFaces(
  faces: readonly VisibleFace[],
  centre: Vec,
  eye: Eye,
  at: Vec,
): boolean {
  const planes: { normal: Vec; corner: Vec }[] = [];
  for (const face of faces) {
    const normal = outwardNormal(face.corners, centre);
    if (!normal) continue;
    planes.push({ normal, corner: face.corners[0] });
  }
  // Ни одной невырожденной грани — заслонять нечем.
  if (planes.length === 0) return false;

  if (eye.kind === 'point') {
    const direction = sub(at, eye.at);
    if (length(direction) < EPS) return false;

    // t идёт от камеры (0) к точке (1). Небольшой зазор у единицы не даёт
    // передней поверхности заслонить саму себя при погрешности обычных чисел.
    let enter = 0;
    let leave = 1 - 1e-7;
    for (const plane of planes) {
      const start = dot(plane.normal, sub(eye.at, plane.corner));
      const slope = dot(plane.normal, direction);
      if (Math.abs(slope) < EPS) {
        if (start > EPS) return false;
        continue;
      }
      const boundary = -start / slope;
      if (slope < 0) enter = Math.max(enter, boundary);
      else leave = Math.min(leave, boundary);
      if (enter > leave + EPS) return false;
    }
    return enter <= leave + EPS;
  }

  // Для параллельного взгляда зритель находится в бесконечности против направления
  // взгляда. Параметр t идёт по прямой at + t·direction, а путь к точке — t < 0.
  const direction = unit(eye.direction);
  if (!direction) return false;
  let enter = -Infinity;
  let leave = -1e-7;
  for (const plane of planes) {
    const end = dot(plane.normal, sub(at, plane.corner));
    const slope = dot(plane.normal, direction);
    if (Math.abs(slope) < EPS) {
      if (end > EPS) return false;
      continue;
    }
    const boundary = -end / slope;
    if (slope < 0) enter = Math.max(enter, boundary);
    else leave = Math.min(leave, boundary);
    if (enter > leave + EPS) return false;
  }
  return enter <= leave + EPS;
}

/** Точка отрезка с параметром t от 0 до 1. */
function along(from: Vec, direction: Vec, t: number): Vec {
  return [
    from[0] + direction[0] * t,
    from[1] + direction[1] * t,
    from[2] + direction[2] * t,
  ];
}

/**
 * Делит линию там, где она меняет видимость относительно выпуклого тела.
 *
 * Граница тени выпуклого многогранника состоит из его граней и плоскостей,
 * проведённых от зрителя через рёбра силуэта. Можно взять плоскости всех рёбер:
 * лишние разрезы затем склеятся, зато не приходится отдельно восстанавливать силуэт.
 */
export function splitByVisibility(
  scene: Occluders,
  eye: Eye,
  from: Vec,
  to: Vec,
): VisibilitySpan[] {
  const { faces, centre } = scene;
  const direction = sub(to, from);
  if (length(direction) < EPS) return [];
  if (faces.length === 0 && scene.solids.length === 0) return [{ from, to, hidden: false }];

  const cuts = [0, 1];
  const addPlaneCut = (normal: Vec | null, point: Vec) => {
    if (!normal) return;
    const slope = dot(normal, direction);
    if (Math.abs(slope) < EPS) return;
    const t = dot(normal, sub(point, from)) / slope;
    if (t > 1e-8 && t < 1 - 1e-8) cuts.push(t);
  };

  // Переход с «перед телом» на «внутри/за телом» проходит через плоскость грани.
  for (const face of faces) addPlaneCut(outwardNormal(face.corners, centre), face.corners[0]);

  // Переход через край проекции тела проходит в плоскости «зритель — ребро».
  const usedEdges = new Set<string>();
  for (const face of faces) {
    for (let index = 0; index < face.corners.length; index += 1) {
      const next = (index + 1) % face.corners.length;
      const key = edgeKey(face.ids[index], face.ids[next]);
      if (usedEdges.has(key)) continue;
      usedEdges.add(key);
      const a = face.corners[index];
      const b = face.corners[next];
      const edge = sub(b, a);
      const towardEye = eye.kind === 'point' ? sub(eye.at, a) : eye.direction;
      addPlaneCut(unit(cross(edge, towardEye)), a);
    }
  }

  // Круглое тело добавляет свои места смены заслонения: поверхность и границу тени.
  for (const solid of scene.solids) {
    for (const t of silhouetteCuts(solid, eye, from, direction)) {
      if (t > 1e-8 && t < 1 - 1e-8) cuts.push(t);
    }
  }

  cuts.sort((a, b) => a - b);
  const unique = cuts.filter((value, index) => index === 0 || value - cuts[index - 1] > 1e-8);
  const spans: VisibilitySpan[] = [];
  for (let index = 0; index + 1 < unique.length; index += 1) {
    const start = unique[index];
    const end = unique[index + 1];
    if (end - start < 1e-8) continue;
    const hidden = occluded(scene, eye, along(from, direction, (start + end) / 2));
    const previous = spans[spans.length - 1];
    if (previous?.hidden === hidden) {
      previous.to = along(from, direction, end);
    } else {
      spans.push({
        from: along(from, direction, start),
        to: along(from, direction, end),
        hidden,
      });
    }
  }
  return spans;
}
