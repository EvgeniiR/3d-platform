/**
 * Перетаскивание точки мышью: из места, куда её притащили, — в новое определение.
 *
 * Точка живёт не координатами, а определением (PointDef), и считается точной
 * арифметикой. Мышь же даёт float, поэтому «положить куда притащили» нельзя: одно
 * перетаскивание вершины превратило бы √3 в 1.7321 и обесценило бы точный ответ.
 * Поэтому драг записывает только узлы сетки — ровно как привязка при щелчке по грани.
 *
 * Второе правило: перетаскивание не меняет вид определения. Щелчок по грани может
 * стать «серединой AB» (snapToNode в onFace.ts), но точка, которую тащат, обязана
 * остаться тем же, чем была, — иначе она сменит природу прямо под курсором.
 *
 * On a round solid this rule follows the semantic surface rather than its record shape.
 * The point stays on the same cap or lateral surface; snapping decides whether an angle
 * or chart definition records the new place. `bodyTargetToPointDef` preserves that
 * surface, so a lateral point cannot slip onto a rim and become unable to move back.
 *
 * Модуль намеренно не зависит ни от three.js, ни от React — только числа.
 */

import type { PointDef } from './types';
import {
  decimalString,
  faceParameters,
  insideFace,
  niceRatio,
  quarterString,
  ratioParts,
  type Vec,
} from './onFace';

/** Поверхность, по которой едет точка. Сцена по ней строит луч, модель — определение. */
export type DragConstraint =
  /** Свободно: горизонталь через точку, а с Shift — вертикаль. */
  | { kind: 'space'; origin: Vec }
  /** Плоскость грани. */
  | { kind: 'plane'; origin: Vec; normal: Vec }
  /** Прямая, на которой лежит точка. */
  | { kind: 'line'; from: Vec; to: Vec };

export interface DragOptions {
  /** Позиции опорных точек определения — вершины грани для on-face, концы отрезка для ratio. */
  refs: readonly Vec[];
  /** Привязка к сетке. Тот же выключатель, что и у щелчка по грани. */
  snap: boolean;
}

/** Шаг сетки для свободных координат: половинки читаются как школьные, четверти уже мельче нужного. */
export const COORD_STEP = 1 / 2;

function sub(a: Vec, b: Vec): Vec {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot(a: Vec, b: Vec): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec, b: Vec): Vec {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/**
 * Ближайшее кратное шагу — так, чтобы −0 не попал в запись.
 *
 * Exported for the flat «Набросок» page too: a sketch point drags on the same grid step
 * as a scene point (`COORD_STEP`), so the two pages feel like one document even though a
 * sketch coordinate is a plain number, not a `Rad` (see `SketchPoint` in `model/types.ts`).
 */
export function snapTo(value: number, step: number): number {
  const snapped = Math.round(value / step) * step;
  return Object.is(snapped, -0) ? 0 : snapped;
}

/**
 * Можно ли двигать такую точку и по какой поверхности.
 * null — положение определяется другими точками (середина, центр), двигать нечего.
 */
export function dragConstraintFor(def: PointDef, at: Vec, refs: readonly Vec[]): DragConstraint | null {
  switch (def.kind) {
    case 'coords':
      return { kind: 'space', origin: at };
    case 'on-circle':
    case 'on-face': {
      if (refs.length < 3) return null;
      const normal = cross(sub(refs[1], refs[0]), sub(refs[refs.length - 1], refs[0]));
      if (dot(normal, normal) < 1e-18) return null;
      return { kind: 'plane', origin: refs[0], normal };
    }
    case 'ratio':
    case 'on-line':
      return refs.length === 2 ? { kind: 'line', from: refs[0], to: refs[1] } : null;
    // A surface point raycasts its solid; `bodyTargetToPointDef` uses body geometry
    // instead of point references to construct the replacement definition.
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return { kind: 'space', origin: at };
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
      return null;
  }
}

export function isDraggable(def: PointDef): boolean {
  switch (def.kind) {
    case 'coords':
    case 'on-circle':
    case 'on-face':
    case 'ratio':
    case 'on-line':
    case 'on-body':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return true;
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
      return false;
  }
}

/**
 * Точка притащена в target — каким станет её определение.
 * null означает «оставить как было»: точку вытащили за пределы грани, грань вырождена
 * или новое место совпало со старым.
 */
export function dragToDef(def: PointDef, target: Vec, options: DragOptions): PointDef | null {
  const { refs, snap } = options;

  if (def.kind === 'coords') {
    const write = (value: number) => (snap ? quarterString(snapTo(value, COORD_STEP)) : decimalString(value));
    return { kind: 'coords', x: write(target[0]), y: write(target[1]), z: write(target[2]) };
  }

  if (def.kind === 'on-face') {
    if (refs.length !== def.refs.length || refs.length < 3) return null;
    const params = faceParameters(refs, target);
    if (!params) return null;

    const polygon = refs
      .map((corner) => faceParameters(refs, corner))
      .filter((p): p is { u: number; v: number } => p !== null);
    if (polygon.length !== refs.length) return null;
    // За край грани точку не пускаем: она перестала бы быть точкой этой грани.
    if (!insideFace(polygon, params.u, params.v)) return null;

    // Сетка четвертей частично выходит за треугольные и шестиугольные грани — там,
    // как и при щелчке, честнее оставить точку на месте, а не выкидывать её за край.
    const snappedU = snapTo(params.u, 1 / 4);
    const snappedV = snapTo(params.v, 1 / 4);
    const useSnapped = snap && insideFace(polygon, snappedU, snappedV);
    return {
      ...def,
      u: useSnapped ? quarterString(snappedU) : decimalString(params.u),
      v: useSnapped ? quarterString(snappedV) : decimalString(params.v),
    };
  }

  if (def.kind === 'on-line') {
    if (refs.length !== 2) return null;
    const leg = sub(refs[1], refs[0]);
    const lengthSq = dot(leg, leg);
    if (lengthSq < 1e-18) return null;
    // Не ограничиваем отрезком — в этом и смысл точки на прямой, — но и улететь
    // на сто длин не даём: случайный рывок мышью иначе раздувает всю сцену.
    const raw = Math.min(5, Math.max(-4, dot(sub(target, refs[0]), leg) / lengthSq));
    return { ...def, t: snap ? quarterString(snapTo(raw, 1 / 4)) : decimalString(raw) };
  }

  if (def.kind === 'ratio') {
    if (refs.length !== 2) return null;
    const leg = sub(refs[1], refs[0]);
    const lengthSq = dot(leg, leg);
    if (lengthSq < 1e-18) return null;
    const raw = dot(sub(target, refs[0]), leg) / lengthSq;
    const t = Math.min(1, Math.max(0, raw));
    if (snap) {
      const { m, n } = ratioParts(niceRatio(t));
      return { ...def, m, n };
    }
    return { ...def, m: decimalString(t), n: decimalString(1 - t) };
  }

  switch (def.kind) {
    case 'on-circle':
    case 'cross-circle':
    case 'midpoint':
    case 'polyhedron-center':
    case 'face-center':
    case 'face-incenter':
    case 'face-common-circle-center':
    case 'face-circumcenter':
    case 'on-body':
    case 'cross-lines':
    case 'cross-plane':
    case 'foot-plane':
    case 'foot-line':
    case 'reflect-point':
    case 'reflect-plane':
    case 'rim-angle':
    case 'sphere-angle':
    case 'side-angle':
      return null;
  }
}
