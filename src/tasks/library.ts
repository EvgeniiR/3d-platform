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
import { statementReferenceNode, statementTextNode, type StatementNode, type StatementReference } from '../app/document';

export interface LibraryExtraPoint {
  name: string;
  def:
    | { kind: 'midpoint'; a: string; b: string }
    | { kind: 'ratio'; a: string; b: string; m: string; n: string }
    | { kind: 'coords'; x: string; y: string; z: string };
}

export interface LibraryTask {
  id: string;
  title: string;
  /** Авторская формулировка с явными предметными плейсхолдерами `{figure}`, `{field:key}` и т. п. */
  statement: string;
  symbolicScale: false;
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

type RawLibraryTask = Omit<LibraryTask, 'symbolicScale'>;

const RAW_LIBRARY: RawLibraryTask[] = [
  {
    id: 'cube-diagonals-perpendicular',
    title: 'Куб: угол между AC₁ и BD',
    statement:
      'В кубе {figure} с ребром {param:a} найдите угол между прямыми {field:l1} и {field:l2}.',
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
      'В кубе {figure} с ребром {param:a} найдите угол между скрещивающимися диагоналями смежных граней {field:l1} и {field:l2}.',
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
      'В кубе {figure} с ребром {param:a} точка {point:M} — середина ребра {line:C,C1}. Найдите угол между прямыми {field:l1} и {field:l2}.',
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
      'В кубе {figure} с ребром {param:a} найдите угол между прямой {field:line} и плоскостью {field:plane}.',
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
      'В кубе {figure} с ребром {param:a} найдите угол между плоскостью основания {field:plane1} и плоскостью {field:plane2}.',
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
      'В кубе {figure} с ребром {param:a} найдите двугранный угол при ребре {field:edge} между плоскостью основания и плоскостью ABС₁.',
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
      'В кубе {figure} с ребром {param:a} найдите расстояние от вершины {field:point} до плоскости {field:plane}.',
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
    statement: 'В кубе {figure} с ребром {param:a} найдите расстояние от вершины {field:point} до прямой {field:line}.',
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
      'В кубе {figure} с ребром {param:a} найдите расстояние между скрещивающимися прямыми {field:l1} и {field:l2}.',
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
      'Введите систему координат с началом в вершине {point:A} куба {figure} с ребром {param:a} и составьте уравнение плоскости {field:plane}.',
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
    statement: 'В кубе {figure} с ребром {param:a} найдите объём тетраэдра {field:tetra}.',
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
      'В кубе {figure} с ребром {param:a} постройте сечение плоскостью, проходящей через точки {field:plane}, и найдите его площадь.',
    template: { id: 'cube', params: { a: '4' } },
    kind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
    expected: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
  {
    id: 'cube-section-hexagon',
    title: 'Куб: сечение через середины рёбер',
    statement:
      'В кубе {figure} с ребром {param:a} точки {point:M}, {point:N}, {point:K} — середины рёбер {line:A,B}, {line:B,C} и {line:C,C1}. Постройте сечение плоскостью {field:plane} и найдите его площадь.',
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
      'В правильной четырёхугольной пирамиде {figure} сторона основания равна {param:a}, высота равна {param:h}. Найдите двугранный угол при ребре основания {field:edge}.',
    template: { id: 'pyramid', params: { n: '4', a: '2', h: '√3', origin: 'center' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['D'], p2: ['S'] },
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'pyramid-lateral-edge-angle',
    title: 'Пирамида: угол бокового ребра с основанием',
    statement:
      'В правильной треугольной пирамиде {figure} сторона основания равна {param:a}, высота равна {param:h}. Найдите угол между боковым ребром {field:line} и плоскостью основания {field:plane}.',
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
      'В правильной шестиугольной призме {figure} со стороной основания {param:a} найдите угол между прямыми {field:l1} и {field:l2}.',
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
      'В правильной шестиугольной призме {figure} со стороной основания {param:a} и боковым ребром {param:h} найдите расстояние от вершины {field:point} до плоскости {field:plane}.',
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
      'В правильном тетраэдре {figure} с ребром {param:a} найдите двугранный угол при ребре {field:edge}.',
    template: { id: 'tetrahedron', params: { a: '4' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['C'], p2: ['D'] },
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70°32′',
  },
  {
    id: 'triangle-area-section',
    title: 'Куб: площадь треугольника BDC₁',
    statement: 'В кубе {figure} с ребром {param:a} найдите площадь треугольника {field:tri}.',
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

export const LIBRARY: LibraryTask[] = RAW_LIBRARY.map(({ statement, ...task }) => ({
  ...task,
  statement,
  symbolicScale: false,
}));

function displayName(name: string): string {
  return name.replace(/1/g, '₁').replace(/2/g, '₂').replace(/3/g, '₃');
}

/** Плоский текст нужен карточкам задачника; рабочий документ получает структурированные узлы. */
export function libraryStatementText(task: LibraryTask): string {
  const loaded = loadLibraryTask(task);
  const figure = loaded.ok
    ? loaded.loaded.scene.points.filter((point) => point.role === 'vertex').map((point) => displayName(point.name)).join('')
    : 'фигура';
  return task.statement.replace(/\{(figure|field|param|point|line|face)(?::([^}]+))?\}/g, (_, kind: string, raw = '') => {
    if (kind === 'figure') return figure;
    if (kind === 'field') return (task.slots[raw] ?? []).map(displayName).join('');
    if (kind === 'param') return task.template.params[raw] ?? '?';
    if (kind === 'point') return displayName(raw);
    if (kind === 'line' || kind === 'face') return raw.split(',').map(displayName).join('');
    return '?';
  });
}

export interface LoadedTask {
  scene: Scene;
  /** Слоты задачи, заполненные идентификаторами точек. */
  slots: Record<string, string[]>;
  statement: StatementNode[];
}

export type LoadOutcome = { ok: true; loaded: LoadedTask } | { ok: false; error: string };

function compileLibraryStatement(template: string, idByName: ReadonlyMap<string, string>): StatementNode[] | null {
  const nodes: StatementNode[] = [];
  const pattern = /\{(figure|field|param|point|line|face)(?::([^}]+))?\}/g;
  let offset = 0;
  for (const match of template.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index > offset) nodes.push(statementTextNode(template.slice(offset, index)));
    const kind = match[1];
    const value = match[2] ?? '';
    let reference: StatementReference | null = null;
    if (kind === 'figure') reference = { kind: 'figure' };
    if (kind === 'field' && value) reference = { kind: 'taskField', key: value };
    if (kind === 'param' && value) reference = { kind: 'parameter', key: value };
    if (kind === 'point') {
      const id = idByName.get(value);
      if (id) reference = { kind: 'point', pointId: id };
    }
    if (kind === 'line') {
      const [aName, bName] = value.split(',');
      const a = idByName.get(aName);
      const b = idByName.get(bName);
      if (a && b && a !== b) reference = { kind: 'line', a, b };
    }
    if (kind === 'face') {
      const refs = value.split(',').map((name) => idByName.get(name));
      if (refs.length >= 3 && refs.every((id) => id !== undefined)) reference = { kind: 'face', refs: refs as string[] };
    }
    if (!reference) return null;
    nodes.push(statementReferenceNode(reference));
    offset = index + match[0].length;
  }
  if (offset < template.length) nodes.push(statementTextNode(template.slice(offset)));
  return nodes.length > 0 ? nodes : [statementTextNode('')];
}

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

  const statement = compileLibraryStatement(task.statement, idByName);
  if (!statement) return { ok: false, error: 'Не удалось собрать условие задачи из задачника' };

  return { ok: true, loaded: { scene, slots, statement } };
}

export function findLibraryTask(id: string): LibraryTask | undefined {
  return LIBRARY.find((task) => task.id === id);
}
