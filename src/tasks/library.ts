import { statementBodyText } from './bodyStatement';
import { PLAIN_SCALE } from '../math/dimension';
/**
 * Original school practice: each task declares its mathematical givens, construction,
 * selected objects, and question. Official source context is documented separately;
 * these exercises are not reproduced official examination problems.
 */

import { displayName } from '../math/format';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { addPoint, resolveScene, sceneFromTemplate, withSegment } from '../model/scene';
import type { Scene } from '../model/types';
import type { SolutionMethod, TaskKind } from '../solve/types';
import type { StatementNode } from '../app/document';
import { compileStatementTemplate } from '../app/statementSource';
import { SCHOOL_CORPUS } from './schoolCorpus';
import { SUPPLEMENT1 } from './supplement1';

export interface LibraryExtraPoint {
  name: string;
  def:
    | { kind: 'midpoint'; a: string; b: string }
    | { kind: 'ratio'; a: string; b: string; m: string; n: string }
    | { kind: 'coords'; x: string; y: string; z: string }
    | {
        kind: 'on-body';
        bodyId: string;
        surface: 'base' | 'top' | 'side' | 'sphere';
        chart?: 'positive' | 'negative';
        u: string;
        v: string;
        t?: string;
      };
}

export interface LibraryTask {
  id: string;
  title: string;
  /** Авторская формулировка с явными предметными плейсхолдерами `{figure}`, `{field:key}` и т. п. */
  statement: string;
  template: { id: string; params: Record<string, string> };
  /** Вспомогательные точки (середины рёбер и т. п.), задаются по именам вершин. */
  extras?: LibraryExtraPoint[];
  /** Отрезки, которые стоит провести для наглядности (по именам точек). */
  drawn?: [string, string][];
  kind: TaskKind;
  /** Заполнение слотов задачи именами точек. */
  slots: Record<string, string[]>;
  /** Oracle fixture: используется только тестом соответствия задач решателю. */
  expected?: string;
  /** Preferred classroom method; advertised alternatives are covered by corpus checks. */
  method?: SolutionMethod;
  methods?: SolutionMethod[];
  level?: 'foundation' | 'standard' | 'exam';
  /** Which collection the task belongs to; absent means the core taskbook (`catalogMetadata.ts`). */
  collection?: 'core' | 'supplement-1';
  topic?: 'right-triangles' | 'cosine-rule' | 'projections' | 'linear-angle' | 'areas' | 'volumes' | 'similarity' | 'sections' | 'coordinates' | 'round-solids';
  /** A learning objective, shown without disclosing the answer. */
  focus?: string;
  sourceFamily?: 'platform-school';
  /** Independent mathematical reason for the fixture, never displayed as a solution. */
  oracleReason?: string;
}

const RAW_LIBRARY: LibraryTask[] = [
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
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}',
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
    expected: '\\varphi = \\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 35^\\circ16^{\\prime}',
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
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 54^\\circ44^{\\prime}',
  },
  {
    id: 'cube-dihedral-abc1',
    title: 'Куб: двугранный угол при ребре AB',
    statement:
      'В кубе {figure} с ребром {param:a} найдите двугранный угол с ребром {field:edge}, грани которого содержат точки {field:p1} и {field:p2}.',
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
      'В кубе {figure} с ребром {param:a} введите прямоугольную систему координат с началом в вершине {point:A}. Положительные полуоси x, y, z направьте вдоль рёбер {line:A,B}, {line:A,D}, {line:A,A1} соответственно. Составьте уравнение плоскости {field:plane}.',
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
    methods: ['coordinate', 'synthetic', 'traces'],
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
    methods: ['coordinate', 'synthetic', 'traces'],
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
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}',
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
  {
    id: 'pyramid4-volume',
    title: 'Правильная четырёхугольная пирамида: объём',
    statement:
      'В правильной пирамиде {figure} сторона основания равна {param:a}, а высота равна {param:h}. Найдите объём пирамиды.',
    template: { id: 'pyramid', params: { n: '4', a: '6', h: '4' } },
    kind: 'solid-volume',
    slots: {},
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    level: 'foundation',
    expected: 'V = 48',
  },
  {
    id: 'prism6-volume',
    title: 'Правильная шестиугольная призма: объём',
    statement:
      'В правильной шестиугольной призме {figure} сторона основания равна {param:a}, а боковое ребро равно {param:h}. Найдите объём призмы.',
    template: { id: 'prism', params: { n: '6', a: '3', h: '4' } },
    kind: 'solid-volume',
    slots: {},
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    level: 'standard',
    expected: 'V = 54\\sqrt{3} \\approx 93,5307',
  },
  {
    id: 'prism6-surface-area',
    title: 'Правильная шестиугольная призма: полная поверхность',
    statement:
      'В правильной шестиугольной призме {figure} сторона основания равна {param:a}, а боковое ребро равно {param:h}. Найдите площадь полной поверхности призмы.',
    template: { id: 'prism', params: { n: '6', a: '2', h: '5' } },
    kind: 'solid-surface-area',
    slots: {},
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    level: 'standard',
    expected: 'S = 60+12\\sqrt{3} \\approx 80,7846',
  },
  {
    id: 'cylinder-volume',
    title: 'Цилиндр: объём по радиусу и высоте',
    statement: 'Дан {body:body-1}. Найдите его объём.',
    template: { id: 'cylinder', params: { r: '2', h: '5' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: 'V = 20\\pi \\approx 62,8319',
  },
  {
    id: 'cone-surface-area',
    title: 'Конус: площадь полной поверхности',
    statement: 'Дан {body:body-1}. Найдите площадь его полной поверхности.',
    template: { id: 'cone', params: { r: '3', h: '4' } },
    kind: 'solid-surface-area',
    slots: { body: ['body-1'] },
    expected: 'S = 24\\pi \\approx 75,3982',
  },
  {
    id: 'sphere-volume',
    title: 'Шар: объём по радиусу',
    statement: 'Дан {body:body-1}. Найдите его объём.',
    template: { id: 'sphere', params: { r: '3' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: 'V = 36\\pi \\approx 113,0973',
  },
  {
    id: 'cylinder-transverse-section',
    title: 'Цилиндр: поперечное сечение',
    statement: 'Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} — середины трёх различных образующих цилиндра. Постройте сечение плоскостью {field:plane} и найдите его площадь.',
    template: { id: 'cylinder', params: { r: '2', h: '5' } },
    extras: [
      { name: 'M', def: { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: '0', v: '0', t: '1/2' } },
      { name: 'N', def: { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'positive', u: '1', v: '0', t: '1/2' } },
      { name: 'K', def: { kind: 'on-body', bodyId: 'body-1', surface: 'side', chart: 'negative', u: '0', v: '0', t: '1/2' } },
    ],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['M', 'N', 'K'] },
    expected: 'S = 4\\pi \\approx 12,5664',
  },
];

// Keep the established opening method while making verified school alternatives discoverable.
const EXISTING_SCHOOL_METHODS = new Set([
  'cube-diagonals-perpendicular', 'cube-face-diagonals', 'cube-midpoint-angle',
  'cube-line-plane', 'cube-planes-angle', 'cube-dihedral-abc1',
  'cube-distance-point-plane', 'cube-distance-point-line', 'cube-distance-skew',
  'cube-tetra-volume', 'cube-section-triangle', 'cube-section-hexagon', 'pyramid-dihedral-base',
  'pyramid-lateral-edge-angle', 'prism6-diagonals', 'prism6-distance-plane',
  'tetrahedron-dihedral', 'triangle-area-section',
]);
const EXISTING_VOLUME_METHODS = new Set(['cube-distance-point-plane', 'cube-distance-skew', 'prism6-distance-plane']);
export const LIBRARY: LibraryTask[] = [
  // The two sets above are a legacy default for entries that say nothing about methods.
  // An entry that declares its own keeps them: that is how a task states which argument a
  // teacher opens it with, and the older list must not quietly overwrite the statement.
  ...RAW_LIBRARY.map((task): LibraryTask => ({
    ...task,
    method: task.method ?? 'coordinate',
    methods: task.methods ?? (EXISTING_SCHOOL_METHODS.has(task.id)
      ? EXISTING_VOLUME_METHODS.has(task.id) ? ['coordinate', 'synthetic', 'volume'] : ['coordinate', 'synthetic']
      : ['coordinate']),
  })),
  ...SCHOOL_CORPUS,
  ...SUPPLEMENT1,
];

/** Плоский текст нужен карточкам задачника; рабочий документ получает структурированные узлы. */
export function libraryStatementText(task: LibraryTask): string {
  // Preview text needs names, not a resolved hull or lesson constructions.
  const built = sceneFromTemplate(task.template.id, task.template.params);
  const figure = built.ok
    ? built.scene.points.filter((point) => point.role === 'vertex').map((point) => displayName(point.name)).join('')
    : 'фигура';
  return task.statement.replace(/\{(figure|body|field|param|point|line|face)(?::([^}]+))?\}/g, (_, kind: string, raw = '') => {
    if (kind === 'figure') return figure;
    if (kind === 'body' && built.ok) {
      const body = built.scene.bodies.find((candidate) => candidate.id === raw);
      // A task-book card previews the entry itself, which is written in plain numbers;
      // the magnitude belongs to the document a teacher opens it into.
      return body ? statementBodyText(built.scene, body, PLAIN_SCALE) : 'тело';
    }
    if (kind === 'field') return (task.slots[raw] ?? []).map(displayName).join('');
    if (kind === 'param') return task.template.params[raw] ?? '?';
    if (kind === 'point') return displayName(raw);
    if (kind === 'line' || kind === 'face') return raw.split(',').map(displayName).join('');
    return '?';
  });
}

export interface LoadedTask {
  scene: Scene;
  method: SolutionMethod;
  /** Слоты задачи, заполненные идентификаторами точек. */
  slots: Record<string, string[]>;
  statement: StatementNode[];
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
      if (!a || !b) return { ok: false, error: `Не найдена вершина для точки ${displayName(extra.name)}` };
      converted = { kind: 'midpoint' as const, a, b };
    } else if (def.kind === 'ratio') {
      const a = resolveName(def.a);
      const b = resolveName(def.b);
      if (!a || !b) return { ok: false, error: `Не найдена вершина для точки ${displayName(extra.name)}` };
      converted = { kind: 'ratio' as const, a, b, m: def.m, n: def.n };
    } else if (def.kind === 'coords') {
      converted = { kind: 'coords' as const, x: def.x, y: def.y, z: def.z };
    } else {
      converted = { ...def };
    }
    const added = addPoint(scene, { name: extra.name, role: 'aux', def: converted });
    scene = added.scene;
    idByName.set(extra.name, added.id);
  }

  // Вершины набраны — рёбра фигуры уже известны, и построения по ним не проводятся.
  const edges = topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
  for (const [from, to] of task.drawn ?? []) {
    const a = resolveName(from);
    const b = resolveName(to);
    if (!a || !b) return { ok: false, error: `Не удалось построить отрезок ${from}${to}` };
    scene = withSegment(scene, edges, a, b, 'drawn');
  }

  const slots: Record<string, string[]> = {};
  const bodyIds = new Set(scene.bodies.map((body) => body.id));
  for (const [key, names] of Object.entries(task.slots)) {
    const ids: string[] = [];
    for (const name of names) {
      const id = resolveName(name) ?? (bodyIds.has(name) ? name : null);
      if (!id) return { ok: false, error: `В задаче не найден объект ${name}` };
      ids.push(id);
    }
    slots[key] = ids;
  }

  const resolved = resolveScene(scene);
  if (resolved.errors.length > 0) {
    return { ok: false, error: `Ошибка в координатах: ${resolved.errors[0].message}` };
  }

  const statement = compileStatementTemplate(task.statement, (name) => idByName.get(name) ?? null);
  if (!statement.ok) return { ok: false, error: `Условие задачи из задачника: ${statement.error}` };

  return { ok: true, loaded: { scene, method: task.method ?? 'coordinate', slots, statement: statement.nodes } };
}

export function findLibraryTask(id: string): LibraryTask | undefined {
  return LIBRARY.find((task) => task.id === id);
}
