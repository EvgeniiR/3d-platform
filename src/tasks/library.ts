/**
 * Задачник: готовые задачи в стиле задания №14 ЕГЭ.
 *
 * Каждая запись полностью описывает состояние площадки: какой многогранник
 * построить, какие вспомогательные точки добавить, какие отрезки провести
 * и что именно найти. Один щелчок — и на экране готовая задача с чертежом.
 */

import { addPoint, resolveScene, sceneFromTemplate, withSegment } from '../model/scene';
import type { Scene } from '../model/types';
import type { TaskKind } from '../solve/types';

export interface LibraryExtraPoint {
  name: string;
  def:
    | { kind: 'midpoint'; a: string; b: string }
    | { kind: 'ratio'; a: string; b: string; m: string; n: string }
    | { kind: 'centroid'; refs: string[] }
    | { kind: 'coords'; x: string; y: string; z: string };
}

export interface LibraryTask {
  id: string;
  title: string;
  /** Текст условия — показывается над решением. */
  statement: string;
  template: { id: string; params: Record<string, string> };
  /** Вспомогательные точки (середины рёбер и т. п.), задаются по именам вершин. */
  extras?: LibraryExtraPoint[];
  /** Отрезки, которые стоит провести для наглядности (по именам точек). */
  drawn?: [string, string][];
  kind: TaskKind;
  /** Заполнение слотов задачи именами точек. */
  slots: Record<string, string[]>;
  /** Ответ — проверяется тестами и служит подсказкой преподавателю. */
  expected?: string;
}

export const LIBRARY: LibraryTask[] = [
  {
    id: 'cube-diagonals-perpendicular',
    title: 'Куб: угол между AC₁ и BD',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите угол между прямыми AC₁ и BD.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'C1'],
      ['B', 'D'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    expected: '\\varphi = 90^\\circ',
  },
  {
    id: 'cube-face-diagonals',
    title: 'Куб: угол между AB₁ и BC₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите угол между скрещивающимися диагоналями смежных граней AB₁ и BC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'B1'],
      ['B', 'C1'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'cube-midpoint-angle',
    title: 'Куб: M — середина CC₁, угол между AM и BB₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 точка M — середина ребра CC₁. Найдите угол между прямыми AM и BB₁.',
    template: { id: 'cube', params: { a: '4' } },
    extras: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
    drawn: [['A', 'M']],
    kind: 'angle-lines',
    slots: { l1: ['A', 'M'], l2: ['B', 'B1'] },
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70°32′',
  },
  {
    id: 'cube-line-plane',
    title: 'Куб: угол между AA₁ и плоскостью BDC₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите угол между прямой AA₁ и плоскостью BDC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'angle-line-plane',
    slots: { line: ['A', 'A1'], plane: ['B', 'D', 'C1'] },
    expected: '\\varphi = \\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 35°16′',
  },
  {
    id: 'cube-planes-angle',
    title: 'Куб: угол между плоскостями ABC и BDC₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите угол между плоскостью основания ABC и плоскостью BDC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'angle-planes',
    slots: { plane1: ['A', 'B', 'C'], plane2: ['B', 'D', 'C1'] },
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 54°44′',
  },
  {
    id: 'cube-dihedral-abc1',
    title: 'Куб: двугранный угол при ребре AB',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите двугранный угол при ребре AB между плоскостью основания и плоскостью ABC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'C1'],
      ['B', 'C1'],
    ],
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['D'], p2: ['C1'] },
    expected: '\\varphi = 45^\\circ',
  },
  {
    id: 'cube-distance-point-plane',
    title: 'Куб: расстояние от A до плоскости BDC₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите расстояние от вершины A до плоскости BDC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['B', 'D', 'C1'] },
    expected: 'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
  },
  {
    id: 'cube-distance-point-line',
    title: 'Куб: расстояние от A₁ до прямой BD',
    statement: 'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите расстояние от вершины A₁ до прямой BD.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [['B', 'D']],
    kind: 'distance-point-line',
    slots: { point: ['A1'], line: ['B', 'D'] },
    expected: 'd = 2\\sqrt{6} \\approx 4,899',
  },
  {
    id: 'cube-distance-skew',
    title: 'Куб: расстояние между AB₁ и BC₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите расстояние между скрещивающимися прямыми AB₁ и BC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'B1'],
      ['B', 'C1'],
    ],
    kind: 'distance-skew-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    expected: 'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
  },
  {
    id: 'cube-plane-equation',
    title: 'Куб: уравнение плоскости BDC₁',
    statement:
      'Введите систему координат с началом в вершине A куба ABCDA₁B₁C₁D₁ с ребром 4 и составьте уравнение плоскости BDC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'plane-equation',
    slots: { plane: ['B', 'D', 'C1'] },
    expected: 'x+y-z-4 = 0',
  },
  {
    id: 'cube-tetra-volume',
    title: 'Куб: объём тетраэдра ABDA₁',
    statement: 'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите объём тетраэдра ABDA₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['A1', 'B'],
      ['A1', 'D'],
    ],
    kind: 'tetrahedron-volume',
    slots: { tetra: ['A', 'B', 'D', 'A1'] },
    expected: 'V = \\dfrac{32}{3} \\approx 10,6667',
  },
  {
    id: 'cube-section-triangle',
    title: 'Куб: сечение плоскостью BDA₁',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 постройте сечение плоскостью, проходящей через точки B, D и A₁, и найдите его площадь.',
    template: { id: 'cube', params: { a: '4' } },
    kind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
    expected: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
  {
    id: 'cube-section-hexagon',
    title: 'Куб: сечение через середины рёбер',
    statement:
      'В кубе ABCDA₁B₁C₁D₁ с ребром 4 точки M, N, K — середины рёбер AB, BC и CC₁. Постройте сечение плоскостью MNK и найдите его площадь.',
    template: { id: 'cube', params: { a: '4' } },
    extras: [
      { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { name: 'N', def: { kind: 'midpoint', a: 'B', b: 'C' } },
      { name: 'K', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
    ],
    kind: 'section',
    slots: { plane: ['M', 'N', 'K'] },
    expected: 'S = 12\\sqrt{3} \\approx 20,7846',
  },
  {
    id: 'pyramid-dihedral-base',
    title: 'Пирамида: двугранный угол при основании',
    statement:
      'В правильной четырёхугольной пирамиде SABCD сторона основания равна 2, высота равна √3. Найдите двугранный угол при ребре основания AB.',
    template: { id: 'pyramid', params: { n: '4', a: '2', h: '√3', origin: 'center' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['D'], p2: ['S'] },
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'pyramid-lateral-edge-angle',
    title: 'Пирамида: угол бокового ребра с основанием',
    statement:
      'В правильной треугольной пирамиде SABC сторона основания равна 3, высота равна 3. Найдите угол между боковым ребром SA и плоскостью основания.',
    template: { id: 'pyramid', params: { n: '3', a: '3', h: '3', origin: 'center' } },
    drawn: [['S', 'A']],
    kind: 'angle-line-plane',
    slots: { line: ['S', 'A'], plane: ['A', 'B', 'C'] },
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'prism6-diagonals',
    title: 'Шестиугольная призма: угол между AD и BE',
    statement:
      'В правильной шестиугольной призме ABCDEFA₁B₁C₁D₁E₁F₁ со стороной основания 2 найдите угол между прямыми AD и BE.',
    template: { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
    drawn: [
      ['A', 'D'],
      ['B', 'E'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'D'], l2: ['B', 'E'] },
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'prism6-distance-plane',
    title: 'Шестиугольная призма: расстояние до плоскости',
    statement:
      'В правильной шестиугольной призме со стороной основания 2 и боковым ребром 3 найдите расстояние от вершины A до плоскости BCC₁.',
    template: { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
    drawn: [['B', 'C1']],
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['B', 'C', 'C1'] },
    expected: 'd = \\sqrt{3} \\approx 1,7321',
  },
  {
    id: 'tetrahedron-dihedral',
    title: 'Тетраэдр: двугранный угол при ребре',
    statement:
      'В правильном тетраэдре ABCD с ребром 4 найдите двугранный угол при ребре AB.',
    template: { id: 'tetrahedron', params: { a: '4' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['C'], p2: ['D'] },
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70°32′',
  },
  {
    id: 'triangle-area-section',
    title: 'Куб: площадь треугольника BDC₁',
    statement: 'В кубе ABCDA₁B₁C₁D₁ с ребром 4 найдите площадь треугольника BDC₁.',
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'triangle-area',
    slots: { tri: ['B', 'D', 'C1'] },
    expected: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
];

export interface LoadedTask {
  scene: Scene;
  /** Слоты задачи, заполненные идентификаторами точек. */
  slots: Record<string, string[]>;
}

export type LoadOutcome = { ok: true; loaded: LoadedTask } | { ok: false; error: string };

/** Разворачивание записи задачника в готовое состояние площадки. */
export function loadLibraryTask(task: LibraryTask): LoadOutcome {
  const built = sceneFromTemplate(task.template.id, task.template.params);
  if (!built.ok) return { ok: false, error: built.error };

  let scene = built.scene;
  scene = { ...scene, title: task.title };

  const idByName = new Map(scene.points.map((p) => [p.name, p.id]));
  const resolveName = (name: string): string | null => idByName.get(name) ?? null;

  for (const extra of task.extras ?? []) {
    const def = extra.def;
    let converted;
    if (def.kind === 'midpoint') {
      const a = resolveName(def.a);
      const b = resolveName(def.b);
      if (!a || !b) return { ok: false, error: `Не найдена вершина для точки ${extra.name}` };
      converted = { kind: 'midpoint' as const, a, b };
    } else if (def.kind === 'ratio') {
      const a = resolveName(def.a);
      const b = resolveName(def.b);
      if (!a || !b) return { ok: false, error: `Не найдена вершина для точки ${extra.name}` };
      converted = { kind: 'ratio' as const, a, b, m: def.m, n: def.n };
    } else if (def.kind === 'centroid') {
      const refs = def.refs.map(resolveName);
      if (refs.some((r) => r === null)) return { ok: false, error: `Не найдена вершина для точки ${extra.name}` };
      converted = { kind: 'centroid' as const, refs: refs as string[] };
    } else {
      converted = { kind: 'coords' as const, x: def.x, y: def.y, z: def.z };
    }
    const added = addPoint(scene, { name: extra.name, role: 'aux', def: converted });
    scene = added.scene;
    idByName.set(extra.name, added.id);
  }

  for (const [from, to] of task.drawn ?? []) {
    const a = resolveName(from);
    const b = resolveName(to);
    if (!a || !b) return { ok: false, error: `Не удалось построить отрезок ${from}${to}` };
    scene = withSegment(scene, a, b, 'drawn');
  }

  const slots: Record<string, string[]> = {};
  for (const [key, names] of Object.entries(task.slots)) {
    const ids: string[] = [];
    for (const name of names) {
      const id = resolveName(name);
      if (!id) return { ok: false, error: `В задаче не найдена точка ${name}` };
      ids.push(id);
    }
    slots[key] = ids;
  }

  const resolved = resolveScene(scene);
  if (resolved.errors.length > 0) {
    return { ok: false, error: `Ошибка в координатах: ${resolved.errors[0].message}` };
  }

  return { ok: true, loaded: { scene, slots } };
}

export function findLibraryTask(id: string): LibraryTask | undefined {
  return LIBRARY.find((task) => task.id === id);
}
