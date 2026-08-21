/**
 * Перевод щелчка по грани в точное определение точки.
 *
 * Луч мыши даёт приближённые координаты, а сцена хранит только точные значения,
 * поэтому попадание не записывается как есть: оно превращается либо в уже знакомую
 * точку (вершина, середина ребра, центр грани), либо в точку на грани с параметрами
 * u и v, кратными четверти.
 *
 * Модуль намеренно не зависит ни от three.js, ни от React — только числа.
 */

import type { PointDef } from './types';

export type Vec = readonly [number, number, number];

/** Что пришло из сцены: грань (вершины по кругу) и точка попадания луча. */
export interface FaceHit {
  ids: string[];
  /** Координаты вершин грани — в том же порядке и количестве, что и ids. */
  corners: Vec[];
  /** Куда попал луч. */
  at: Vec;
}

/** Результат: либо уже существующая вершина грани, либо описание новой точки. */
export type FaceSpot = { kind: 'existing'; id: string } | { kind: 'new'; def: PointDef };

/**
 * То же плюс место, куда точка встанет. Координаты приближённые — они нужны только
 * подсветке под курсором; в сцену идёт определение, и оно остаётся точным.
 */
export interface FacePlacement {
  spot: FaceSpot;
  at: Vec;
}

export interface FaceSnapOptions {
  /** Привязывать ли к узлам грани и к сетке четвертей. */
  snap: boolean;
}

/** Насколько близко к узлу нужно щёлкнуть, в долях среднего ребра грани. */
const NODE_TOLERANCE = 0.12;

/**
 * Насколько близко к ребру нужно щёлкнуть, чтобы получить точку на ребре, а не на грани.
 * Меньше узлового: у ребра полоса тянется по всей длине, и слишком широкая отъедала бы
 * заметный кусок грани.
 */
const EDGE_TOLERANCE = 0.1;

/** Доли отрезка, к которым притягивается точка, делящая его в отношении. */
const NICE_RATIOS = [0, 1 / 5, 1 / 4, 1 / 3, 2 / 5, 1 / 2, 3 / 5, 2 / 3, 3 / 4, 4 / 5, 1];

/** Знаков после запятой, когда привязка выключена. */
const FREE_DIGITS = 4;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function dist(a: Vec, b: Vec): number {
  return Math.sqrt(dot(sub(a, b), sub(a, b)));
}

function mid(a: Vec, b: Vec): Vec {
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
}

function centroid(points: readonly Vec[]): Vec {
  let x = 0;
  let y = 0;
  let z = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
    z += p[2];
  }
  const n = points.length;
  return [x / n, y / n, z / n];
}

function faceCenterDefinition(corners: readonly Vec[]): Extract<PointDef, { kind: 'face-center' }>['definition'] | null {
  if (corners.length === 3) return 'triangle-medians';
  const centre = centroid(corners);
  const scale = Math.max(1, averageEdge(corners));
  const close = (a: Vec, b: Vec) => dist(a, b) <= scale * 1e-8;
  if (corners.length === 4 && close(mid(corners[0], corners[2]), mid(corners[1], corners[3]))) {
    return 'parallelogram-diagonals';
  }
  if (corners.length >= 5) {
    const side = dist(corners[0], corners[1]);
    const radius = dist(corners[0], centre);
    const regular = corners.every((corner, index) =>
      Math.abs(dist(corner, corners[(index + 1) % corners.length]) - side) <= scale * 1e-8 &&
      Math.abs(dist(corner, centre) - radius) <= scale * 1e-8,
    );
    if (regular) return 'regular-polygon-symmetry';
  }
  return null;
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y > 0) [x, y] = [y, x % y];
  return x || 1;
}

/** Ближайшая красивая доля отрезка: 1/4, 1/3, 2/5 и подобные. */
export function niceRatio(t: number): number {
  let best = NICE_RATIOS[0];
  for (const candidate of NICE_RATIOS) {
    if (Math.abs(candidate - t) < Math.abs(best - t)) best = candidate;
  }
  return best;
}

/**
 * Отношение m : n по доле t, считая от первого конца: 1/4 → 1 : 3.
 * Шестьдесят долей делятся и на 3, и на 4, и на 5 — все красивые доли ложатся на них точно.
 */
export function ratioParts(t: number): { m: string; n: string } {
  const parts = Math.round(t * 60);
  if (parts % 60 === 0) return t < 0.5 ? { m: '0', n: '1' } : { m: '1', n: '0' };
  const rest = 60 - parts;
  const divisor = gcd(parts, rest);
  return { m: String(parts / divisor), n: String(rest / divisor) };
}

/** Доля вдоль отрезка и расстояние до него — по ним и решается, попали ли в ребро. */
function alongEdge(from: Vec, to: Vec, at: Vec): { t: number; distance: number } | null {
  const leg = sub(to, from);
  const lengthSq = dot(leg, leg);
  if (lengthSq < 1e-18) return null;
  const t = Math.min(1, Math.max(0, dot(sub(at, from), leg) / lengthSq));
  const nearest: Vec = [from[0] + t * leg[0], from[1] + t * leg[1], from[2] + t * leg[2]];
  return { t, distance: dist(at, nearest) };
}

/** Число, кратное четверти, в виде дроби: 0, 1/2, -3/4, 5/4. */
export function quarterString(value: number): string {
  const quarters = Math.round(value * 4);
  if (quarters === 0) return '0';
  const divisor = gcd(quarters, 4);
  const numerator = quarters / divisor;
  const denominator = 4 / divisor;
  return denominator === 1 ? String(numerator) : `${numerator}/${denominator}`;
}

/** Приближённое значение с ограниченным числом знаков — для режима без привязки. */
export function decimalString(value: number): string {
  const factor = 10 ** FREE_DIGITS;
  const rounded = Math.round(value * factor) / factor;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/**
 * Разложение точки грани по базису из двух рёбер, выходящих из первой вершины.
 * Тот же базис берёт и точное вычисление в resolveScene, иначе щелчок и результат разошлись бы.
 * Для четырёхугольной грани сетка четвертей получается обычной клеткой, а не косой.
 */
export function faceParameters(corners: readonly Vec[], at: Vec): { u: number; v: number } | null {
  if (corners.length < 3) return null;
  const legA = sub(corners[1], corners[0]);
  const legB = sub(corners[corners.length - 1], corners[0]);
  const target = sub(at, corners[0]);

  const aa = dot(legA, legA);
  const ab = dot(legA, legB);
  const bb = dot(legB, legB);
  const det = aa * bb - ab * ab;
  if (!(Math.abs(det) > 1e-12 * Math.max(1, aa * bb))) return null;

  const ta = dot(target, legA);
  const tb = dot(target, legB);
  return { u: (ta * bb - tb * ab) / det, v: (aa * tb - ta * ab) / det };
}

/** Лежит ли точка внутри выпуклой грани (границу считаем своей). */
export function insideFace(polygon: readonly { u: number; v: number }[], u: number, v: number): boolean {
  if (polygon.length < 3) return false;
  let scale = 0;
  for (const p of polygon) scale = Math.max(scale, Math.abs(p.u), Math.abs(p.v));
  const eps = 1e-9 * Math.max(1, scale) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = (b.u - a.u) * (v - a.v) - (b.v - a.v) * (u - a.u);
    if (cross > eps) positive += 1;
    else if (cross < -eps) negative += 1;
  }
  // Выпуклый многоугольник: точка внутри, если все повороты в одну сторону.
  return positive === 0 || negative === 0;
}

/**
 * Куда поставить точку на грани, если её ставят кнопкой, а не щелчком.
 *
 * Доли считаются по двум рёбрам, выходящим из одного угла, поэтому «серединой» пара
 * (1/2; 1/2) бывает только у параллелограмма: у треугольника она лежит на
 * противоположной стороне, а у произвольного четырёхугольника не значит ничего.
 *
 * Первой пробуется (1/4; 1/4) — узел той же четвертной сетки, на которую ложится
 * щелчок по грани, и заведомо не центр. Центр грани — отдельное построение с
 * собственным определением (D-013), и кнопка «точка на грани» не должна ставить точку
 * туда же, выдавая одно за другое. Остальные доли — на случай грани, внутрь которой
 * первая пара не попала.
 */
export function faceSpotParameters(corners: readonly Vec[]): { u: string; v: string } | null {
  const parameters = corners.map((corner) => faceParameters(corners, corner));
  if (parameters.some((at) => at === null)) return null;
  const polygon = parameters as { u: number; v: number }[];
  for (const [text, value] of [['1/4', 0.25], ['1/3', 1 / 3], ['1/2', 0.5]] as const) {
    if (insideFace(polygon, value, value)) return { u: text, v: text };
  }
  return null;
}

/** Средняя длина ребра грани — масштаб, от которого считается допуск привязки. */
function averageEdge(corners: readonly Vec[]): number {
  let total = 0;
  for (let i = 0; i < corners.length; i += 1) total += dist(corners[i], corners[(i + 1) % corners.length]);
  return total / corners.length;
}

/**
 * Ближайший характерный узел грани: вершина, середина ребра или центр.
 * Возвращает готовое определение точки, а не координаты, — так в решении вместо
 * дробей в базисе появляется привычное «середина AB» или «центр ABCD».
 */
function snapToNode(hit: FaceHit, tolerance: number): FacePlacement | null {
  const { ids, corners, at } = hit;
  const candidates: { distance: number; placement: FacePlacement }[] = [];
  const consider = (node: Vec, spot: FaceSpot) =>
    candidates.push({ distance: dist(at, node), placement: { spot, at: node } });

  for (let i = 0; i < corners.length; i += 1) {
    const j = (i + 1) % corners.length;
    consider(corners[i], { kind: 'existing', id: ids[i] });
    consider(mid(corners[i], corners[j]), { kind: 'new', def: { kind: 'midpoint', a: ids[i], b: ids[j] } });
  }
  const centerDefinition = faceCenterDefinition(corners);
  if (centerDefinition) {
    consider(centroid(corners), {
      kind: 'new',
      def: { kind: 'face-center', refs: [...ids], definition: centerDefinition },
    });
  }

  const best = candidates
    .filter((candidate) => candidate.distance <= tolerance)
    .sort((a, b) => a.distance - b.distance)[0];
  return best ? best.placement : null;
}

/**
 * Щелчок рядом с ребром грани → точка на ребре.
 *
 * В условиях задач точки почти всегда лежат на рёбрах: «M делит ребро AB в отношении
 * 1 : 3». Раньше такая точка записывалась через грань — «на грани ABB1A1, u = 1/4, v = 0», —
 * и через какую именно из двух граней, решал случай. Точка на ребре зависит только от
 * двух его концов, поэтому и описывается однозначно, и переживает то, что грань перестала
 * быть плоской.
 */
function snapToEdge(hit: FaceHit, tolerance: number): FacePlacement | null {
  const { ids, corners, at } = hit;

  let best: { index: number; t: number; distance: number } | null = null;
  for (let i = 0; i < corners.length; i += 1) {
    const along = alongEdge(corners[i], corners[(i + 1) % corners.length], at);
    if (!along || along.distance > tolerance) continue;
    if (!best || along.distance < best.distance) best = { index: i, t: along.t, distance: along.distance };
  }
  if (!best) return null;

  const i = best.index;
  const j = (i + 1) % corners.length;
  const t = niceRatio(best.t);
  const from = corners[i];
  const to = corners[j];
  const place: Vec = [0, 1, 2].map((axis) => from[axis] + t * (to[axis] - from[axis])) as unknown as Vec;

  // Концы и середина ребра называются своими именами: «A» и «середина AB» понятнее,
  // чем «0 : 1» и «1 : 1». Обычно их ловит привязка к узлам, но округление доли
  // способно привести сюда же.
  if (t === 0) return { spot: { kind: 'existing', id: ids[i] }, at: from };
  if (t === 1) return { spot: { kind: 'existing', id: ids[j] }, at: to };
  if (t === 0.5) return { spot: { kind: 'new', def: { kind: 'midpoint', a: ids[i], b: ids[j] } }, at: place };

  const { m, n } = ratioParts(t);
  return { spot: { kind: 'new', def: { kind: 'ratio', a: ids[i], b: ids[j], m, n } }, at: place };
}

/**
 * Главная функция: щелчок по грани → точка.
 * null означает, что грань непригодна (меньше трёх вершин или вырождена).
 */
export function faceClickToSpot(hit: FaceHit, options: FaceSnapOptions): FaceSpot | null {
  return faceClickToPlacement(hit, options)?.spot ?? null;
}

/**
 * То же самое, но с местом, куда точка встанет: одна и та же функция отвечает и за
 * подсветку под курсором, и за то, что произойдёт по щелчку, — иначе они разошлись бы.
 */
export function faceClickToPlacement(hit: FaceHit, options: FaceSnapOptions): FacePlacement | null {
  const { ids, corners, at } = hit;
  if (ids.length < 3 || corners.length !== ids.length) return null;

  const params = faceParameters(corners, at);
  if (!params) return null;

  // Привязки идут каскадом, а не общим соревнованием «кто ближе»: расстояние до отрезка
  // всегда не больше расстояния до его конца, и в общем зачёте ребро всегда било бы вершину.
  if (options.snap) {
    const scale = averageEdge(corners);
    const node = snapToNode(hit, NODE_TOLERANCE * scale);
    if (node) return node;
    const edge = snapToEdge(hit, EDGE_TOLERANCE * scale);
    if (edge) return edge;
  }

  let { u, v } = params;
  let snapped = false;
  if (options.snap) {
    const snappedU = Math.round(u * 4) / 4;
    const snappedV = Math.round(v * 4) / 4;
    // Сетка четвертей частично выходит за треугольные и шестиугольные грани —
    // тогда честнее оставить точку там, где щёлкнули.
    const polygon = corners
      .map((corner) => faceParameters(corners, corner))
      .filter((p): p is { u: number; v: number } => p !== null);
    if (polygon.length === corners.length && insideFace(polygon, snappedU, snappedV)) {
      u = snappedU;
      v = snappedV;
      snapped = true;
    }
  }

  const origin = corners[0];
  const legA = sub(corners[1], origin);
  const legB = sub(corners[corners.length - 1], origin);
  return {
    spot: {
      kind: 'new',
      def: {
        kind: 'on-face',
        refs: [...ids],
        u: snapped ? quarterString(u) : decimalString(u),
        v: snapped ? quarterString(v) : decimalString(v),
      },
    },
    at: [0, 1, 2].map((axis) => origin[axis] + u * legA[axis] + v * legB[axis]) as unknown as Vec,
  };
}
