import type { V3 } from '../math/vec3';
import type { SegmentColor } from '../scene/palette';

/** Способ задания точки. Всё, кроме 'coords', вычисляется из других точек. */
export type PointDef =
  | { kind: 'coords'; x: string; y: string; z: string }
  /** Середина отрезка AB. */
  | { kind: 'midpoint'; a: string; b: string }
  /** Точка, делящая AB в отношении m : n, считая от A. */
  | { kind: 'ratio'; a: string; b: string; m: string; n: string }
  /** A centre whose mathematical meaning is verified from the referenced vertices. */
  | {
      kind: 'polyhedron-center';
      refs: string[];
      definition: 'center-of-symmetry' | 'regular-tetrahedron-center';
    }
  /** Однозначно определённый центр настоящей грани многогранника. */
  | {
      kind: 'face-center';
      /** Вершины настоящей грани в порядке обхода. */
      refs: string[];
      definition: 'triangle-medians' | 'parallelogram-diagonals' | 'regular-polygon-symmetry';
    }
  /**
   * Centre of the circle inscribed in a face, or of the one through its vertices.
   *
   * Kept apart from 'face-center' on purpose: that one names a single point in three
   * ways, while these are two other points — for a scalene triangle all three stand
   * apart, and it is these two that answer «основание высоты конуса».
   */
  | { kind: 'face-incenter'; refs: string[] }
  | { kind: 'face-circumcenter'; refs: string[] }
  /**
   * Точка на грани: P = A + u·(B−A) + v·(D−A), где A, B и D — первая, вторая
   * и последняя вершины грани, то есть два ребра, выходящие из одного угла.
   * `refs` — все вершины грани по кругу, как в гранях, найденных оболочкой.
   */
  | { kind: 'on-face'; refs: string[]; u: string; v: string }
  /**
   * Точка на прямой AB: P = A + t·(B−A). В отличие от 'ratio' коэффициент любой,
   * в том числе больше единицы и отрицательный, — так задаётся точка на продолжении.
   */
  | { kind: 'on-line'; a: string; b: string; t: string }
  /** Exact rational chart coordinates on a round solid's surface. */
  | {
      kind: 'on-body';
      bodyId: string;
      surface: 'base' | 'top' | 'side' | 'sphere';
      chart?: 'positive' | 'negative';
      u: string;
      v: string;
      t?: string;
    }
  /** Точка пересечения прямых AB и CD. */
  | { kind: 'cross-lines'; a: string; b: string; c: string; d: string }
  /**
   * Основание перпендикуляра из точки на плоскость грани — её проекция.
   * Считается точно: частное на скалярный квадрат нормали остаётся в наших радикалах.
   * Этим же определением задаётся точка касания вписанного шара с гранью.
   */
  | { kind: 'foot-plane'; point: string; refs: string[] }
  /** Основание перпендикуляра из точки на прямую AB — её проекция на прямую. */
  | { kind: 'foot-line'; point: string; a: string; b: string }
  /** Точка, симметричная данной относительно точки: диаметрально противоположная. */
  | { kind: 'reflect-point'; point: string; center: string }
  /** Точка, симметричная данной относительно плоскости грани. */
  | { kind: 'reflect-plane'; point: string; refs: string[] }
  /**
   * Точка окружности основания круглого тела под заданным углом.
   *
   * Угол отсчитывается от того же нулевого направления, что и карта поверхности тела,
   * поэтому 0° — ровно та точка, которую ставит кнопка «точка на окружности основания».
   * Точен для углов, кратных 15°: у остальных косинус не записывается радикалами.
   */
  | { kind: 'rim-angle'; bodyId: string; cap: 'base' | 'top'; angle: string }
  /**
   * A sphere point at a named latitude and longitude.
   *
   * Latitude starts at the horizontal great circle through the centre; longitude starts
   * at the task coordinate frame's Ox axis (D-083). A surface chart can locate the same
   * point but cannot assert “latitude 45°”. Because a point name is an assertion (D-013),
   * this is a distinct definition rather than an alias (D-039). Multiples of 15° resolve
   * exactly in the supported radical field.
   */
  | { kind: 'sphere-angle'; bodyId: string; latitude: string; longitude: string }
  /**
   * A cylinder or cone lateral point: angle around the axis and height share.
   *
   * The angle uses the same zero direction as `rim-angle`, so equal angles lie on one
   * generatrix. The height share starts at the base and divides that generatrix in the
   * ratio `t : (1-t)`.
   */
  | { kind: 'side-angle'; bodyId: string; angle: string; t: string }
  /** Точка пересечения прямой AB с плоскостью грани (первые три вершины задают плоскость). */
  | { kind: 'cross-plane'; a: string; b: string; refs: string[] };

export interface ScenePoint {
  id: string;
  name: string;
  /** 'vertex' — вершина многогранника, 'aux' — вспомогательная точка (середина ребра и т. п.). */
  role: 'vertex' | 'aux';
  def: PointDef;
  /** Точка появилась как конец построения и удаляется, когда больше ничему не нужна. */
  origin?: 'segment';
  /**
   * Taken off every drawing while it stays in the document (D-055).
   *
   * Only a construction carries this field. A vertex of the polyhedron never does: the
   * figure *is* its vertices, so a hidden one would describe a different body.
   */
  hidden?: true;
}

/**
 * Отрезок: ребро самого многогранника либо построенный отрезок между вершинами.
 *
 * Оформление — стрелка, цвет, жирность — необязательное: без него отрезок выглядит
 * ровно как раньше, поэтому прежние сохранённые задачи и ссылки читаются без изменений.
 */
export interface Segment {
  id: string;
  a: string;
  b: string;
  kind: 'edge' | 'drawn';
  /** Продолжать ли прямую за концы: пунктиром, и по нему можно ставить точки. */
  extend?: boolean;
  /** Стрелка у конца b — отрезок становится вектором. */
  arrow?: boolean;
  /** Имя цвета из `SEGMENT_COLORS`; без него — цвет своего вида. */
  color?: SegmentColor;
  /** Жирная линия. */
  bold?: boolean;
  /** Убран с чертежей, но остался в документе (D-055). Только у `kind: 'drawn'`. */
  hidden?: true;
}

/**
 * A circle drawn on a face of the figure.
 *
 * Like every construction in the scene it is stored by what it means, not by where it
 * ended up: the vertices of its face and which of the two circles it is. Resizing the
 * figure moves the circle with it instead of leaving a ring of stale numbers behind.
 */
export interface SceneCircle {
  id: string;
  kind: 'face-incircle' | 'face-circumcircle';
  /** Вершины грани по обходу — как в `on-face` и в гранях, найденных оболочкой. */
  refs: string[];
  /** Имя цвета из `SEGMENT_COLORS`; без него — свой цвет построения. */
  color?: SegmentColor;
  bold?: boolean;
  /** Убрана с чертежей, но осталась в документе (D-055). */
  hidden?: true;
}

/**
 * Радиус круглого тела. Как и всё в сцене, он задан смыслом, а не числом: «радиус
 * вписанной окружности основания» переживает изменение размеров пирамиды, а
 * записанное вместо него число — нет.
 */
export type BodyRadius =
  /** Выражение: `2`, `5/2`, `√3`. */
  | { kind: 'expr'; value: string }
  /** Расстояние между двумя точками — так задаётся шар, описанный около многогранника. */
  | { kind: 'to-point'; from: string; to: string }
  /** Радиус вписанной или описанной окружности грани — так вписывают конус и цилиндр. */
  | { kind: 'face-incircle'; refs: string[] }
  | { kind: 'face-circumcircle'; refs: string[] };

/**
 * Круглое тело: цилиндр, конус или шар.
 *
 * Оно не описывается списком граней и потому живёт рядом с многогранником, а не внутри
 * него. Ось и центр задаются точками сцены: тогда «конус, вписанный в пирамиду» — это
 * вершина S, центр вписанной окружности основания и её же радиус, то есть ровно то, что
 * сказано в условии задачи.
 */
export type SceneBody =
  | {
      id: string;
      kind: 'cylinder';
      /** Центры оснований. */
      base: string;
      top: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'cone';
      base: string;
      apex: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    }
  | {
      id: string;
      kind: 'sphere';
      center: string;
      radius: BodyRadius;
      color?: SegmentColor;
      bold?: boolean;
      /** Убрано с чертежей, но осталось в документе (D-055). */
      hidden?: true;
    };

/**
 * Тело до того, как получило имя. Условный тип распределяется по вариантам —
 * обычный `Omit` схлопнул бы размеченное объединение в один объект без различающего
 * поля, и `body.kind` перестал бы сужать тип.
 */
type WithoutId<T> = T extends unknown ? Omit<T, 'id'> : never;

export type NewBody = WithoutId<SceneBody>;

export interface EdgeStyleOverride {
  /** Канонический ключ `minId|maxId`; само ребро получается только из граней оболочки. */
  key: string;
  color?: SegmentColor;
  bold?: boolean;
}

export interface TemplateState {
  id: string;
  params: Record<string, string>;
}

export interface Scene {
  title: string;
  /** Шаблон, из которого получена фигура (для повторной генерации по параметрам). */
  template: TemplateState | null;
  points: ScenePoint[];
  segments: Segment[];
  circles: SceneCircle[];
  /** Круглые тела рядом с многогранником: он остаётся телом вершин, они — своим. */
  bodies: SceneBody[];
  edgeStyles: EdgeStyleOverride[];
}

export interface ResolvedPoint {
  id: string;
  name: string;
  role: 'vertex' | 'aux';
  /** Точная позиция либо null, если в определении ошибка. */
  position: V3 | null;
  error: string | null;
}

export interface ResolvedScene {
  points: ResolvedPoint[];
  byId: Map<string, ResolvedPoint>;
  /** Точки с корректными координатами — с ними работают решатели. */
  valid: (ResolvedPoint & { position: V3 })[];
  errors: { pointId: string; name: string; message: string }[];
}
