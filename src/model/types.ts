import type { V3 } from '../math/vec3';
import type { SegmentColor } from '../scene/palette';

/** Способ задания точки. Всё, кроме 'coords', вычисляется из других точек. */
export type PointDef =
  | { kind: 'coords'; x: string; y: string; z: string }
  /** Середина отрезка AB. */
  | { kind: 'midpoint'; a: string; b: string }
  /** Точка, делящая AB в отношении m : n, считая от A. */
  | { kind: 'ratio'; a: string; b: string; m: string; n: string }
  /** Однозначно определённый центр валидированной грани. */
  | {
      kind: 'face-center';
      /** Вершины настоящей грани в порядке обхода. */
      refs: string[];
      definition: 'triangle-medians' | 'parallelogram-diagonals' | 'regular-polygon-symmetry';
    }
  /**
   * Точка на грани: P = A + u·(B−A) + v·(D−A), где A, B и D — первая, вторая
   * и последняя вершины грани, то есть два ребра, выходящие из одного угла.
   * `refs` — все вершины грани по кругу, как в Scene.faces.
   */
  | { kind: 'on-face'; refs: string[]; u: string; v: string }
  /**
   * Точка на прямой AB: P = A + t·(B−A). В отличие от 'ratio' коэффициент любой,
   * в том числе больше единицы и отрицательный, — так задаётся точка на продолжении.
   */
  | { kind: 'on-line'; a: string; b: string; t: string }
  /** Точка пересечения прямых AB и CD. */
  | { kind: 'cross-lines'; a: string; b: string; c: string; d: string }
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
}

export interface EdgeStyleOverride {
  /** Канонический ключ `minId|maxId`; ребро само получается только из валидированных граней. */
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
  edgeStyles: EdgeStyleOverride[];
  /** Грани в виде списков id точек. Заполняется шаблоном; иначе считается по выпуклой оболочке. */
  faces: string[][] | null;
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
