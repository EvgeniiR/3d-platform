/**
 * Развёртка многогранника: грани раскладываются на плоскость.
 *
 * Грани обходятся деревом смежности — каждая следующая поворачивается вокруг общего
 * с родителем ребра, пока не ляжет в ту же плоскость. Ребро при этом остаётся на месте,
 * а грань уходит на свободную от родителя сторону, поэтому длины и углы сохраняются
 * по построению: развёртка каждой грани — движение, а не проекция.
 *
 * Экранная раскладка считается в обычных числах: нормированные векторы и двугранные
 * углы не всегда выражаются в Σcᵢ√rᵢ. Это не меняет математического контракта:
 * каждая грань переносится изометрией. Точным остаётся определение поставленной на ней
 * точки: щелчок переводится обратно
 * в пространство (`flatToSpace`) и разбирается тем же `faceClickToPlacement`, что и
 * щелчок по 3D-сцене, а доли u и v от движения не зависят.
 *
 * Модуль намеренно не знает ни про three.js, ни про React — только числа.
 */

import { add, cross, dot, EPS, scale, sub, unit, type Frame, type Pt2, type Vec } from './vec';

export type { Frame, Pt2, Vec };

/** Грань как её видит развёртка: вершины по кругу и их координаты. */
export interface UnfoldInput {
  ids: string[];
  corners: Vec[];
}

export interface UnfoldFace {
  ids: string[];
  /** Вершины грани на плоскости развёртки — в том же порядке, что и ids. */
  flat: Pt2[];
  /** Откуда грань пришла в дереве и по какому ребру согнута. */
  parent: number | null;
  hinge: [string, string] | null;
  /** Изометрия «плоскость развёртки → пространство» для этой грани. */
  frame: Frame;
}

export interface Unfolding {
  faces: UnfoldFace[];
  bounds: { min: Pt2; max: Pt2 };
  /** Пары наложившихся друг на друга граней. */
  overlaps: [number, number][];
  warning: string | null;
}

/**
 * Собственная система координат грани: начало в первой вершине, `ex` вдоль первого ребра,
 * `ey` — в плоскости грани перпендикулярно ему. В ней грань становится плоским
 * многоугольником, и дальше вся раскладка идёт в двух измерениях.
 */
function faceFrame(corners: readonly Vec[]): Frame | null {
  const origin = corners[0];
  const ex = unit(sub(corners[1], origin));
  if (!ex) return null;

  // Нормаль строим по первой вершине, не лежащей на прямой первых двух.
  let normal: Vec | null = null;
  for (let i = 2; i < corners.length; i += 1) {
    normal = unit(cross(ex, sub(corners[i], origin)));
    if (normal) break;
  }
  if (!normal) return null;

  return { origin, ex, ey: cross(normal, ex) };
}

function toLocal(frame: Frame, at: Vec): Pt2 {
  const leg = sub(at, frame.origin);
  return [dot(leg, frame.ex), dot(leg, frame.ey)];
}

// ──────────────── движения плоскости через комплексные числа ────────────────

/** Движение плоскости: z ↦ a·z + b, а при `flip` — z ↦ a·z̄ + b (с отражением). */
interface Motion {
  a: Pt2;
  b: Pt2;
  flip: boolean;
}

const IDENTITY: Motion = { a: [1, 0], b: [0, 0], flip: false };

function cMul(x: Pt2, y: Pt2): Pt2 {
  return [x[0] * y[0] - x[1] * y[1], x[0] * y[1] + x[1] * y[0]];
}

function cSub(x: Pt2, y: Pt2): Pt2 {
  return [x[0] - y[0], x[1] - y[1]];
}

function cAdd(x: Pt2, y: Pt2): Pt2 {
  return [x[0] + y[0], x[1] + y[1]];
}

function cConj(x: Pt2): Pt2 {
  return [x[0], -x[1]];
}

function cDiv(x: Pt2, y: Pt2): Pt2 | null {
  const norm = y[0] * y[0] + y[1] * y[1];
  if (norm < EPS * EPS) return null;
  return [(x[0] * y[0] + x[1] * y[1]) / norm, (x[1] * y[0] - x[0] * y[1]) / norm];
}

function applyMotion(motion: Motion, z: Pt2): Pt2 {
  return cAdd(cMul(motion.a, motion.flip ? cConj(z) : z), motion.b);
}

function undoMotion(motion: Motion, z: Pt2): Pt2 | null {
  const w = cDiv(cSub(z, motion.b), motion.a);
  if (!w) return null;
  return motion.flip ? cConj(w) : w;
}

/**
 * Движение, переводящее пару точек в пару точек. Таких всегда два: прямое и с отражением.
 * Какое из них нужно, решает сторона — грань обязана лечь по другую сторону от сгиба.
 */
function motionByPair(from: [Pt2, Pt2], to: [Pt2, Pt2], flip: boolean): Motion | null {
  const source = cSub(from[1], from[0]);
  const target = cSub(to[1], to[0]);
  const a = cDiv(target, flip ? cConj(source) : source);
  if (!a) return null;
  const anchor = flip ? cConj(from[0]) : from[0];
  return { a, b: cSub(to[0], cMul(a, anchor)), flip };
}

function cross2(from: Pt2, to: Pt2, at: Pt2): number {
  return (to[0] - from[0]) * (at[1] - from[1]) - (to[1] - from[1]) * (at[0] - from[0]);
}

function centroid2(points: readonly Pt2[]): Pt2 {
  let x = 0;
  let y = 0;
  for (const p of points) {
    x += p[0];
    y += p[1];
  }
  return [x / points.length, y / points.length];
}

/** Площадь простого многоугольника — по ней выбирается корневая грань. */
export function polygonArea(points: readonly Pt2[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(sum) / 2;
}

// ───────────────────────────── смежность ─────────────────────────────

function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Ребро → грани, которые его делят. Соседними считаются грани с общим ребром. */
function edgeMap(faces: readonly UnfoldInput[]): Map<string, number[]> {
  const map = new Map<string, number[]>();
  for (const [index, face] of faces.entries()) {
    for (let i = 0; i < face.ids.length; i += 1) {
      const key = edgeKey(face.ids[i], face.ids[(i + 1) % face.ids.length]);
      const known = map.get(key);
      if (known) known.push(index);
      else map.set(key, [index]);
    }
  }
  return map;
}

// ───────────────────────────── наложения ─────────────────────────────

/** Многоугольник, стянутый к центру, — касание по общему ребру не считается наложением. */
function shrink(points: readonly Pt2[], factor: number): Pt2[] {
  const center = centroid2(points);
  return points.map(
    (p) => [center[0] + (p[0] - center[0]) * factor, center[1] + (p[1] - center[1]) * factor] as Pt2,
  );
}

/** Пересекаются ли выпуклые многоугольники — по теореме о разделяющей оси. */
function overlap(a: readonly Pt2[], b: readonly Pt2[]): boolean {
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i += 1) {
      const from = polygon[i];
      const to = polygon[(i + 1) % polygon.length];
      const axis: Pt2 = [-(to[1] - from[1]), to[0] - from[0]];
      let minA = Infinity;
      let maxA = -Infinity;
      let minB = Infinity;
      let maxB = -Infinity;
      for (const p of a) {
        const value = p[0] * axis[0] + p[1] * axis[1];
        minA = Math.min(minA, value);
        maxA = Math.max(maxA, value);
      }
      for (const p of b) {
        const value = p[0] * axis[0] + p[1] * axis[1];
        minB = Math.min(minB, value);
        maxB = Math.max(maxB, value);
      }
      if (maxA < minB || maxB < minA) return false;
    }
  }
  return true;
}

// ───────────────────────────── главное ─────────────────────────────

/**
 * Раскладка граней на плоскость.
 *
 * `root` — с какой грани начинать. Без него корень подбирается перебором: берётся
 * развёртка без наложений и самая компактная. Грани, до которых нельзя дойти
 * по общим рёбрам, в развёртку не попадают — об этом говорит `warning`.
 */
export function unfoldFigure(
  faces: readonly UnfoldInput[],
  options: { root?: number } = {},
): Unfolding {
  const empty: Unfolding = {
    faces: [],
    bounds: { min: [0, 0], max: [0, 0] },
    overlaps: [],
    warning: null,
  };
  if (faces.length === 0) return { ...empty, warning: 'Развёртывать нечего: у фигуры нет граней' };

  const frames = faces.map((face) => (face.corners.length >= 3 ? faceFrame(face.corners) : null));
  const local = faces.map((face, index) => {
    const frame = frames[index];
    return frame ? face.corners.map((corner) => toLocal(frame, corner)) : null;
  });
  if (local.every((polygon) => polygon === null)) {
    return { ...empty, warning: 'Ни одну грань не удалось разложить: вершины вырождены' };
  }

  const edges = edgeMap(faces);
  const usable = (index: number) => local[index] !== null;

  if (options.root !== undefined && usable(options.root)) {
    return layout(faces, frames, local, edges, options.root, 'bfs');
  }

  // Раскладка зависит от того, с какой грани начать и в каком порядке обходить соседей,
  // а стоит каждая копейки — поэтому перебираем все варианты и берём лучший.
  // Обход в ширину растит развёртку звездой вокруг корня (у куба — знакомый крест),
  // в глубину — полосой (у призмы — привычная лента боковых граней с основаниями
  // по краям). Что окажется удачнее, решает оценка, а не догадка про вид фигуры.
  let best: Unfolding | null = null;
  let bestScore = Infinity;
  for (let candidate = 0; candidate < faces.length; candidate += 1) {
    if (!usable(candidate)) continue;
    for (const order of ['bfs', 'dfs'] as const) {
      const unfolding = layout(faces, frames, local, edges, candidate, order);
      const score = quality(unfolding, faces.length);
      if (score < bestScore) {
        bestScore = score;
        best = unfolding;
      }
    }
  }
  return best ?? empty;
}

/**
 * Чем развёртка хуже: меньше — лучше. Сначала считаются настоящие беды — потерянные
 * грани и наложения. Дальше — размер занятого места с поправкой на вытянутость:
 * развёртку либо печатают на листе, либо показывают на доске, и в обоих случаях
 * длинная лента на весь экран хуже компактного пятна.
 */
function quality(unfolding: Unfolding, total: number): number {
  const { min, max } = unfolding.bounds;
  const w = Math.max(max[0] - min[0], EPS);
  const h = Math.max(max[1] - min[1], EPS);
  const stretch = 1 + Math.abs(Math.log(w / h));
  return (total - unfolding.faces.length) * 1e12 + unfolding.overlaps.length * 1e9 + w * h * stretch;
}

function layout(
  faces: readonly UnfoldInput[],
  frames: readonly (Frame | null)[],
  local: readonly (Pt2[] | null)[],
  edges: Map<string, number[]>,
  root: number,
  order: 'bfs' | 'dfs',
): Unfolding {
  const placed = new Map<number, { motion: Motion; flat: Pt2[]; parent: number | null; hinge: [string, string] | null }>();
  placed.set(root, {
    motion: IDENTITY,
    flat: local[root] as Pt2[],
    parent: null,
    hinge: null,
  });

  // Очередной сосед разворачивается вокруг общего ребра. Откуда брать следующую грань —
  // с начала очереди или с конца — и есть разница между звездой и лентой.
  const queue: number[] = [root];
  while (queue.length > 0) {
    const parent = (order === 'bfs' ? queue.shift() : queue.pop()) as number;
    const parentPlace = placed.get(parent) as NonNullable<ReturnType<typeof placed.get>>;
    const parentIds = faces[parent].ids;

    for (let i = 0; i < parentIds.length; i += 1) {
      const u = parentIds[i];
      const v = parentIds[(i + 1) % parentIds.length];
      const neighbours = edges.get(edgeKey(u, v)) ?? [];

      for (const child of neighbours) {
        if (child === parent || placed.has(child) || local[child] === null) continue;

        const childIds = faces[child].ids;
        const iu = childIds.indexOf(u);
        const iv = childIds.indexOf(v);
        if (iu < 0 || iv < 0) continue;

        const childLocal = local[child] as Pt2[];
        const hingeTo: [Pt2, Pt2] = [parentPlace.flat[i], parentPlace.flat[(i + 1) % parentIds.length]];
        const hingeFrom: [Pt2, Pt2] = [childLocal[iu], childLocal[iv]];

        // Родитель лежит по одну сторону от сгиба — значит ребёнку на другую.
        const parentSide = Math.sign(cross2(hingeTo[0], hingeTo[1], centroid2(parentPlace.flat)));
        let chosen: { motion: Motion; flat: Pt2[] } | null = null;
        for (const flip of [false, true]) {
          const motion = motionByPair(hingeFrom, hingeTo, flip);
          if (!motion) continue;
          const flat = childLocal.map((p) => applyMotion(motion, p));
          const side = Math.sign(cross2(hingeTo[0], hingeTo[1], centroid2(flat)));
          if (side !== 0 && side === -parentSide) {
            chosen = { motion, flat };
            break;
          }
          if (!chosen) chosen = { motion, flat };
        }
        if (!chosen) continue;

        placed.set(child, { motion: chosen.motion, flat: chosen.flat, parent, hinge: [u, v] });
        queue.push(child);
      }
    }
  }

  const result: UnfoldFace[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  // Грань, до которой не дошли, в результат не попадает, поэтому номера сдвигаются:
  // `parent` должен указывать в результат, иначе складывание пойдёт не по тому дереву.
  const renumbered = new Map<number, number>();
  for (let index = 0; index < faces.length; index += 1) {
    if (placed.has(index) && frames[index]) renumbered.set(index, renumbered.size);
  }

  for (let index = 0; index < faces.length; index += 1) {
    const place = placed.get(index);
    const frame = frames[index];
    if (!place || !frame) continue;

    result.push({
      ids: [...faces[index].ids],
      flat: place.flat,
      parent: place.parent === null ? null : (renumbered.get(place.parent) ?? null),
      hinge: place.hinge,
      frame: netFrame(frame, place.motion),
    });
    for (const [x, y] of place.flat) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  const overlaps: [number, number][] = [];
  for (let i = 0; i < result.length; i += 1) {
    for (let j = i + 1; j < result.length; j += 1) {
      // Стягиваем к центру: соседние грани касаются по сгибу, и это не наложение.
      if (overlap(shrink(result[i].flat, 0.98), shrink(result[j].flat, 0.98))) overlaps.push([i, j]);
    }
  }

  const lost = faces.length - result.length;
  const warning =
    lost > 0
      ? `Не удалось разложить ${lost} ${lost === 1 ? 'грань' : 'граней'}: они не связаны с остальными общим ребром`
      : overlaps.length > 0
        ? 'Грани развёртки накладываются — попробуйте развернуть от другой грани'
        : null;

  return {
    faces: result,
    bounds: { min: [minX, minY], max: [maxX, maxY] },
    overlaps,
    warning,
  };
}

/**
 * Система координат развёртки в пространстве: где на фигуре окажется точка плоскости.
 * Строится по трём точкам — так не приходится выводить формулу обратного движения,
 * а орты выходят единичными сами, потому что все преобразования по дороге — движения.
 */
function netFrame(frame: Frame, motion: Motion): Frame {
  const at = (z: Pt2): Vec => {
    const w = undoMotion(motion, z) ?? [0, 0];
    return add(frame.origin, add(scale(frame.ex, w[0]), scale(frame.ey, w[1])));
  };
  const origin = at([0, 0]);
  return { origin, ex: sub(at([1, 0]), origin), ey: sub(at([0, 1]), origin) };
}

/** Точка развёртки → точка в пространстве. */
export function flatToSpace(face: UnfoldFace, at: Pt2): Vec {
  return add(face.frame.origin, add(scale(face.frame.ex, at[0]), scale(face.frame.ey, at[1])));
}

// ─────────────────────────── складывание ───────────────────────────

/**
 * Положение грани в пространстве: куда уходят начало координат развёртки и три орта.
 * От `Frame` отличается третьим ортом — он нужен, потому что поворот вокруг ребра
 * сгиба выводит точки из плоскости развёртки.
 */
export interface Placement extends Frame {
  ez: Vec;
}

/** Точка плоскости развёртки в пространстве при данном положении грани. */
export function placeAt(placement: Placement, at: Pt2): Vec {
  return add(placement.origin, add(scale(placement.ex, at[0]), scale(placement.ey, at[1])));
}

function placementOf(frame: Frame): Placement {
  return { ...frame, ez: cross(frame.ex, frame.ey) };
}

function applyPlacement(p: Placement, v: Vec): Vec {
  return add(p.origin, add(scale(p.ex, v[0]), add(scale(p.ey, v[1]), scale(p.ez, v[2]))));
}

/** Обратное движение: орты единичны и попарно перпендикулярны, поэтому это три произведения. */
function unapplyPlacement(p: Placement, v: Vec): Vec {
  const leg = sub(v, p.origin);
  return [dot(leg, p.ex), dot(leg, p.ey), dot(leg, p.ez)];
}

/** Поворот вокруг оси, проходящей через точку, — формула Родрига. */
function rotateAround(at: Vec, axis: Vec, angle: number, v: Vec): Vec {
  const leg = sub(v, at);
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return add(
    at,
    add(add(scale(leg, c), scale(cross(axis, leg), s)), scale(axis, dot(axis, leg) * (1 - c))),
  );
}

/**
 * Композиция движений через образы четырёх точек. Выводить формулу произведения матриц
 * не нужно: движение однозначно задано тем, куда уходят начало и три орта.
 */
function compose(outer: Placement, inner: (v: Vec) => Vec): Placement {
  const origin = applyPlacement(outer, inner([0, 0, 0]));
  return {
    origin,
    ex: sub(applyPlacement(outer, inner([1, 0, 0])), origin),
    ey: sub(applyPlacement(outer, inner([0, 1, 0])), origin),
    ez: sub(applyPlacement(outer, inner([0, 0, 1])), origin),
  };
}

/**
 * Угол сгиба между гранью и её родителем.
 *
 * Двугранный угол и разбор его знака писать не приходится. Движение
 * `Q = положение_родителя⁻¹ ∘ положение_ребёнка` оставляет ребро сгиба неподвижным
 * поточечно — обе грани отправляют его в одни и те же точки фигуры, — а движение
 * пространства, оставляющее прямую поточечно неподвижной, есть поворот вокруг неё.
 * Значит угол достаётся из одной точки вне сгиба.
 */
function hingeAngle(parent: Placement, child: Placement, at: Vec, axis: Vec, probe: Vec): number {
  const moved = unapplyPlacement(parent, applyPlacement(child, probe));
  const foot = add(at, scale(axis, dot(sub(probe, at), axis)));
  const arm = sub(probe, foot);
  const turned = sub(moved, foot);
  const lengthSq = dot(arm, arm);
  if (lengthSq < EPS) return 0;
  return Math.atan2(dot(cross(axis, arm), turned) / lengthSq, dot(arm, turned) / lengthSq);
}

/**
 * Положение каждой грани при степени раскрытия `t`: 0 — исходная фигура, 1 — плоская
 * развёртка. Корневая грань стоит на месте, каждая следующая повёрнута вокруг своего
 * ребра сгиба на `(1 − t)` от полного угла, а движения перемножаются вниз по дереву.
 *
 * При `t = 0` цепочка сворачивается обратно в `frame` каждой грани, то есть в саму фигуру;
 * при `t = 1` все повороты обнуляются, и развёртка ложится в плоскость корневой грани —
 * фигура раскрывается на своём основании, а не улетает в мировую плоскость.
 * Скреплённость по сгибам получается по построению: соседи делят ось поворота.
 */
export function foldTransforms(unfolding: Unfolding, t: number): Placement[] {
  const base = unfolding.faces.map((face) => placementOf(face.frame));
  const result: (Placement | null)[] = base.map(() => null);

  for (const [index, face] of unfolding.faces.entries()) {
    if (face.parent === null) result[index] = base[index];
  }

  // Родитель должен быть посчитан раньше ребёнка, а в массиве грани лежат в порядке
  // исходной фигуры — поэтому идём до неподвижной точки, а не одним проходом.
  let grown = true;
  while (grown) {
    grown = false;
    for (const [index, face] of unfolding.faces.entries()) {
      if (result[index] || face.parent === null || face.hinge === null) continue;
      const parent = result[face.parent];
      if (!parent) continue;

      const corner = (id: string): Vec | null => {
        const at = face.ids.indexOf(id);
        return at < 0 ? null : [face.flat[at][0], face.flat[at][1], 0];
      };
      const from = corner(face.hinge[0]);
      const to = corner(face.hinge[1]);
      const axis = from && to ? unit(sub(to, from)) : null;
      if (!from || !axis) {
        result[index] = base[index];
        grown = true;
        continue;
      }

      const middle = centroid2(face.flat);
      const angle = hingeAngle(base[face.parent], base[index], from, axis, [middle[0], middle[1], 0]);
      const turn = (1 - t) * angle;
      result[index] = compose(parent, (v) => rotateAround(from, axis, turn, v));
      grown = true;
    }
  }

  return result.map((placement, index) => placement ?? base[index]);
}

/**
 * Точка пространства → точка развёртки, если она лежит в плоскости этой грани.
 * `null` означает «мимо этой грани»: точка вне её плоскости. Орты единичные
 * и перпендикулярные, поэтому разложение — это два скалярных произведения.
 */
export function spaceToFlat(face: UnfoldFace, at: Vec, tolerance = 1e-7): Pt2 | null {
  const leg = sub(at, face.frame.origin);
  const normal = cross(face.frame.ex, face.frame.ey);
  if (Math.abs(dot(leg, normal)) > tolerance) return null;
  return [dot(leg, face.frame.ex), dot(leg, face.frame.ey)];
}

/**
 * Где точка фигуры оказывается на развёртке. Их может быть несколько: вершина куба
 * попадает на развёртку трижды, и это не ошибка, а суть развёртки.
 */
export function placesOf(unfolding: Unfolding, at: Vec): { face: number; flat: Pt2 }[] {
  const places: { face: number; flat: Pt2 }[] = [];
  for (const [face, unfolded] of unfolding.faces.entries()) {
    const flat = spaceToFlat(unfolded, at);
    if (flat && insideFlat(unfolded.flat, flat)) places.push({ face, flat });
  }
  return places;
}

// ──────────────── что видно на поверхности: общее для чертежа и сцены ────────────────

/** Точка модели на конкретной грани развёртки. Одна точка попадает на несколько граней. */
export interface SurfaceMark {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  face: number;
  at: Pt2;
}

/** Часть отрезка, лежащая на грани. Диагонали внутри тела сюда не попадают. */
export interface SurfaceSegment {
  id: string;
  /** Stable scene-object id shared by every unfolded copy of the segment. */
  sourceId: string;
  face: number;
  a: Pt2;
  b: Pt2;
}

/**
 * Куда попадают точки модели на развёртке. Вершина куба показывается трижды — по разу
 * на каждой грани, которой принадлежит; так развёртка и устроена.
 */
export function surfaceMarks(
  unfolding: Unfolding,
  points: readonly { id: string; name: string; role: 'vertex' | 'aux'; at: Vec; faceIds?: readonly string[] }[],
): SurfaceMark[] {
  const marks: SurfaceMark[] = [];
  for (const point of points) {
    const places = placesOf(unfolding, point.at);
    const attached = point.faceIds ? unfolding.faces.findIndex((face) =>
      [...face.ids].sort().join('|') === [...point.faceIds!].sort().join('|')) : -1;
    if (attached >= 0 && !places.some((place) => place.face === attached)) {
      const flat = spaceToFlat(unfolding.faces[attached], point.at);
      if (flat) places.push({ face: attached, flat });
    }
    for (const place of places) {
      marks.push({ id: point.id, name: point.name, role: point.role, face: place.face, at: place.flat });
    }
  }
  return marks;
}

/**
 * Отрезки на поверхности: рисуется та часть, что лежит в грани. Диагональ внутри куба
 * не показывается вовсе — её на поверхности нет; стороны сечения показываются целиком,
 * потому что каждая лежит в своей грани.
 */
export function surfaceSegments(
  unfolding: Unfolding,
  segments: readonly { id: string; a: Vec; b: Vec; faceIds?: readonly string[] }[],
): SurfaceSegment[] {
  const result: SurfaceSegment[] = [];
  for (const segment of segments) {
    const from = placesOf(unfolding, segment.a);
    const to = placesOf(unfolding, segment.b);
    const attached = segment.faceIds ? unfolding.faces.findIndex((face) =>
      [...face.ids].sort().join('|') === [...segment.faceIds!].sort().join('|')) : -1;
    if (attached >= 0) {
      const face = unfolding.faces[attached];
      const a = spaceToFlat(face, segment.a);
      const b = spaceToFlat(face, segment.b);
      if (a && b) {
        if (!from.some((place) => place.face === attached)) from.push({ face: attached, flat: a });
        if (!to.some((place) => place.face === attached)) to.push({ face: attached, flat: b });
      }
    }
    for (const start of from) {
      const end = to.find((place) => place.face === start.face);
      if (end) result.push({
        id: `${segment.id}@${start.face}`,
        sourceId: segment.id,
        face: start.face,
        a: start.flat,
        b: end.flat,
      });
    }
  }
  return result;
}

/**
 * Choose one deterministic visible copy per scene segment.
 *
 * A segment on a cut or fold can belong to more than one unfolded face. Every copy is
 * drawn because it explains the sheet, but a measurement describes the scene object and
 * must therefore be written only once. Segments absent from the supplied sheet cannot
 * enter the result.
 */
export function oneSurfaceSegmentPerSource(
  segments: readonly SurfaceSegment[],
): SurfaceSegment[] {
  const seen = new Set<string>();
  return segments.filter((segment) => {
    if (seen.has(segment.sourceId)) return false;
    seen.add(segment.sourceId);
    return true;
  });
}

/** Окружность грани, положенная на развёртку. */
export interface SurfaceCircle {
  id: string;
  face: number;
  at: Pt2;
  radius: number;
}

/**
 * Куда попадают окружности граней.
 *
 * Развёртка грани — движение, поэтому окружность остаётся окружностью того же радиуса:
 * в плоскость переносится только центр. Отсюда и один источник для обоих показов —
 * плоского чертежа, который рисует её `<circle>`, и складывания, которое ведёт её
 * ломаной вместе с гранью.
 */
export function surfaceCircles(
  unfolding: Unfolding,
  circles: readonly { id: string; faceIds: readonly string[]; center: Vec; radius: number }[],
): SurfaceCircle[] {
  const key = (ids: readonly string[]) => [...ids].sort().join('|');
  const byFace = new Map(unfolding.faces.map((face, index) => [key(face.ids), index]));
  const result: SurfaceCircle[] = [];
  for (const circle of circles) {
    const index = byFace.get(key(circle.faceIds));
    if (index === undefined || circle.radius <= 0) continue;
    const middle = spaceToFlat(unfolding.faces[index], circle.center, circle.radius * 1e-6 + 1e-7);
    if (middle) result.push({ id: circle.id, face: index, at: middle, radius: circle.radius });
  }
  return result;
}

/** Замкнутая ломаная по окружности в координатах развёртки её грани. */
export function surfaceCircleRing(circle: SurfaceCircle, segments = 96): Pt2[] {
  const ring: Pt2[] = [];
  for (let step = 0; step < segments; step += 1) {
    const angle = (2 * Math.PI * step) / segments;
    ring.push([
      circle.at[0] + circle.radius * Math.cos(angle),
      circle.at[1] + circle.radius * Math.sin(angle),
    ]);
  }
  return ring;
}

/** Лежит ли точка внутри выпуклого многоугольника развёртки (граница — своя). */
export function insideFlat(polygon: readonly Pt2[], at: Pt2): boolean {
  if (polygon.length < 3) return false;
  let scaleOf = 0;
  for (const p of polygon) scaleOf = Math.max(scaleOf, Math.abs(p[0]), Math.abs(p[1]));
  const eps = 1e-9 * Math.max(1, scaleOf) ** 2;

  let positive = 0;
  let negative = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const value = cross2(polygon[i], polygon[(i + 1) % polygon.length], at);
    if (value > eps) positive += 1;
    else if (value < -eps) negative += 1;
  }
  return positive === 0 || negative === 0;
}

/** Какая грань развёртки накрывает точку. Наложились — берём первую, их и так подсвечивают. */
export function faceAt(unfolding: Unfolding, at: Pt2): number | null {
  for (const [index, face] of unfolding.faces.entries()) {
    if (insideFlat(face.flat, at)) return index;
  }
  return null;
}
