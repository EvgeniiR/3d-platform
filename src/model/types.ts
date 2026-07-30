import type { V3 } from '../math/vec3';

/** Способ задания точки. Всё, кроме 'coords', вычисляется из других точек. */
export type PointDef =
  | { kind: 'coords'; x: string; y: string; z: string }
  /** Середина отрезка AB. */
  | { kind: 'midpoint'; a: string; b: string }
  /** Точка, делящая AB в отношении m : n, считая от A. */
  | { kind: 'ratio'; a: string; b: string; m: string; n: string }
  /** Центр (среднее арифметическое) набора точек — центр грани, основания. */
  | { kind: 'centroid'; refs: string[] }
  /**
   * Точка на грани: P = A + u·(B−A) + v·(D−A), где A, B и D — первая, вторая
   * и последняя вершины грани, то есть два ребра, выходящие из одного угла.
   * `refs` — все вершины грани по кругу, как в Scene.faces.
   */
  | { kind: 'on-face'; refs: string[]; u: string; v: string };

export interface ScenePoint {
  id: string;
  name: string;
  /** 'vertex' — вершина многогранника, 'aux' — вспомогательная точка (середина ребра и т. п.). */
  role: 'vertex' | 'aux';
  def: PointDef;
}

/** Отрезок: ребро самого многогранника либо построенный отрезок между вершинами. */
export interface Segment {
  id: string;
  a: string;
  b: string;
  kind: 'edge' | 'drawn';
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
