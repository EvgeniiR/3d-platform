import { tr } from '../i18n/messages';
import { statementBodyText } from './bodyStatement';
import { PLAIN_SCALE } from '../math/dimension';
/**
 * Original school practice: each task declares its mathematical givens, construction,
 * selected objects, and question. Official source context is documented separately;
 * these exercises are not reproduced official examination problems.
 */

import { displayName } from '../math/format';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { polyhedronId, resolvePolyhedra, withPolyhedron } from '../model/polyhedra';
import { choiceLabel, getTemplate, statedGiven } from '../model/templates';
import { addPoint, faceRefsForDisplay, mapDefinitionRefs, resolveScene, sceneFromTemplate, traversalForDisplay, withSegment } from '../model/scene';
import { recognizeFaceCenter, type FaceCenterDefinition } from '../model/faceCenter';
import { recognizePolyhedronCenter, type PolyhedronCenterDefinition } from '../model/polyhedronCenter';
import type { PointDef, Scene } from '../model/types';
import { getTaskSpec, isPolyhedronId, targetTakes, threePointPlaneOnly, type SlotValue, type SolutionMethod, type TaskKind } from '../solve/types';
import { formatPlane, readPlaneRef, type PlaneForm, type PlaneNames } from '../model/planeRef';
import type { StatementNode } from '../app/document';
import { compileStatementTemplate } from '../app/statementSource';
import type { RouteCode } from '../solve/routes';
import { SCHOOL_CORPUS } from './schoolCorpus';
import { SUPPLEMENT1 } from './supplement1';
import { SOLID_PRACTICE } from './solidPractice';

/**
 * A point definition as a task-book entry writes it: every reference is a name, either a
 * vertex or an extra listed earlier. The circle-based kinds are absent: the task book
 * authors no circles. A centre may omit its `definition`; the loader recognises it exactly
 * as the editor does and refuses a mismatch.
 */
export type LibraryPointDef =
  | Exclude<PointDef, { kind: 'face-center' | 'polyhedron-center' | 'on-circle' | 'cross-circle' }>
  | (Omit<Extract<PointDef, { kind: 'face-center' }>, 'definition'> & { definition?: FaceCenterDefinition })
  | (Omit<Extract<PointDef, { kind: 'polyhedron-center' }>, 'definition'> & { definition?: PolyhedronCenterDefinition });

export interface LibraryExtraPoint {
  name: string;
  def: LibraryPointDef;
}

/**
 * A field of a task-book record, in point names: the list every field holds, or — in a plane
 * field that accepts it (`SlotSpec.planeDefinitions`) — a plane given by parallelism, `refs`
 * in the flat layout of its form: «(K, L ∥ SC)» is `{ refs: ['K', 'L', 'S', 'C'], form:
 * 'parallel-line' }`.
 */
export type LibrarySlotValue = string[] | { refs: string[]; form: PlaneForm };

export interface LibraryTask {
  id: string;
  title: string;
  /** The authored wording with explicit subject placeholders `{figure}`, `{field:key}` and the like. */
  statement: string;
  template: { id: string; params: Record<string, string> };
  /**
   * A polyhedron given by its vertices; only with `template: { id: 'empty', params: {} }`.
   * The loaded scene has no template, so no premises by definition apply (D-030).
   */
  vertices?: { name: string; x: string; y: string; z: string }[];
  /** Auxiliary points (edge midpoints and the like), given by vertex names. */
  extras?: LibraryExtraPoint[];
  /** Segments worth drawing for clarity (by point names). */
  drawn?: [string, string][];
  /**
   * Polyhedra on chosen points, each as the names of its points in the order the statement
   * names them. A body field refers to one by `polyhedron-N` (1-based index into this list):
   * the loader builds the objects after the extras and maps the token to the derived id.
   */
  polyhedra?: string[][];
  kind: TaskKind;
  /** Filling of the task's slots with point names. */
  slots: Record<string, LibrarySlotValue>;
  /** Oracle fixture: used only by the test that checks the tasks against the solver. */
  expected?: string;
  /** Oracle fixture for `Solution.answerText`, the answer in words; absent when the answer has none. */
  expectedText?: string;
  /** Preferred classroom method; advertised alternatives are covered by corpus checks. */
  method?: SolutionMethod;
  /**
   * The route of that method the entry pins, with point *names* as the entry spells them (the
   * loader maps them to ids): the textbook's own argument where the cheapest route is another.
   * Absent means the default route.
   */
  route?: RouteCode;
  methods?: SolutionMethod[];
  level?: 'foundation' | 'standard' | 'exam';
  /** Which collection the task belongs to; absent means the core taskbook (`catalogMetadata.ts`). */
  collection?: 'core' | 'supplement-1';
  topic?: 'right-triangles' | 'cosine-rule' | 'projections' | 'linear-angle' | 'areas' | 'volumes' | 'similarity' | 'sections' | 'coordinates' | 'round-solids' | 'parallelism';
  /** A learning objective, shown without disclosing the answer. */
  focus?: string;
  sourceFamily?: 'platform-school';
  /** Independent mathematical reason for the fixture, never displayed as a solution. */
  oracleReason?: string;
}

const RAW_LIBRARY: LibraryTask[] = [
  {
    id: 'cube-diagonals-perpendicular',
    title: tr("Куб: угол между AC₁ и BD", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите угол между прямыми {field:l1} и {field:l2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'C1'],
      ['B', 'D'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['B', 'D'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 90^\\circ',
  },
  {
    id: 'cube-face-diagonals',
    title: tr("Куб: угол между AB₁ и BC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите угол между скрещивающимися диагоналями смежных граней {field:l1} и {field:l2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'B1'],
      ['B', 'C1'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'cube-midpoint-angle',
    title: tr("Куб: M — середина CC₁, угол между AM и BB₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} точка {point:M} — середина ребра {line:C,C1}. Найдите угол между прямыми {field:l1} и {field:l2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    extras: [{ name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
    drawn: [['A', 'M']],
    kind: 'angle-lines',
    slots: { l1: ['A', 'M'], l2: ['B', 'B1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}',
  },
  {
    id: 'cube-line-plane',
    title: tr("Куб: угол между AA₁ и плоскостью BDC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите угол между прямой {field:line} и плоскостью {field:plane}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'angle-line-plane',
    slots: { line: ['A', 'A1'], plane: ['B', 'D', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = \\operatorname{arcsin}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 35^\\circ16^{\\prime}',
  },
  {
    id: 'cube-planes-angle',
    title: tr("Куб: угол между плоскостями ABC и BDC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите угол между плоскостью основания {field:plane1} и плоскостью {field:plane2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'angle-planes',
    slots: { plane1: ['A', 'B', 'C'], plane2: ['B', 'D', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{\\sqrt{3}}{3}\\right) \\approx 54^\\circ44^{\\prime}',
  },
  {
    id: 'cube-dihedral-abc1',
    title: tr("Куб: двугранный угол при ребре AB", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите двугранный угол с ребром {field:edge}, грани которого содержат точки {field:p1} и {field:p2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'C1'],
      ['B', 'C1'],
    ],
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['D'], p2: ['C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 45^\\circ',
  },
  {
    id: 'cube-distance-point-plane',
    title: tr("Куб: расстояние от A до плоскости BDC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите расстояние от вершины {field:point} до плоскости {field:plane}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['B', 'D', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'volume', 'coordinate'],
    expected: 'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
  },
  {
    id: 'cube-distance-point-line',
    title: tr("Куб: расстояние от A₁ до прямой BD", [], 'ru'),
    statement: tr("В кубе {figure} с ребром {param:a} найдите расстояние от вершины {field:point} до прямой {field:line}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [['B', 'D']],
    kind: 'distance-point-line',
    slots: { point: ['A1'], line: ['B', 'D'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: 'd = 2\\sqrt{6} \\approx 4,899',
  },
  {
    id: 'cube-distance-skew',
    title: tr("Куб: расстояние между AB₁ и BC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} найдите расстояние между скрещивающимися прямыми {field:l1} и {field:l2}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['A', 'B1'],
      ['B', 'C1'],
    ],
    kind: 'distance-skew-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'volume', 'coordinate'],
    expected: 'd = \\dfrac{4\\sqrt{3}}{3} \\approx 2,3094',
  },
  {
    id: 'cube-plane-equation',
    title: tr("Куб: уравнение плоскости BDC₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} введите прямоугольную систему координат с началом в вершине {point:A}. Положительные полуоси x, y, z направьте вдоль рёбер {line:A,B}, {line:A,D}, {line:A,A1} соответственно. Составьте уравнение плоскости {field:plane}.", [], 'ru'),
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
    title: tr("Куб: объём тетраэдра ABDA₁", [], 'ru'),
    statement: tr("В кубе {figure} с ребром {param:a} найдите объём тетраэдра {field:tetra}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['A1', 'B'],
      ['A1', 'D'],
    ],
    kind: 'tetrahedron-volume',
    slots: { tetra: ['A', 'B', 'D', 'A1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: 'V = \\dfrac{32}{3} \\approx 10,6667',
  },
  {
    id: 'cube-section-triangle',
    title: tr("Куб: сечение плоскостью BDA₁", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} постройте сечение плоскостью, проходящей через точки {field:plane}, и найдите его площадь.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    kind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
    method: 'traces',
    methods: ['traces', 'synthetic', 'coordinate'],
    expected: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
  {
    id: 'cube-section-hexagon',
    title: tr("Куб: сечение через середины рёбер", [], 'ru'),
    statement:
      tr("В кубе {figure} с ребром {param:a} точки {point:M}, {point:N}, {point:K} — середины рёбер {line:A,B}, {line:B,C} и {line:C,C1}. Постройте сечение плоскостью {field:plane} и найдите его площадь.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    extras: [
      { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } },
      { name: 'N', def: { kind: 'midpoint', a: 'B', b: 'C' } },
      { name: 'K', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
    ],
    kind: 'section',
    slots: { plane: ['M', 'N', 'K'] },
    method: 'traces',
    methods: ['traces', 'synthetic', 'coordinate'],
    expected: 'S = 12\\sqrt{3} \\approx 20,7846',
  },
  {
    id: 'pyramid-dihedral-base',
    title: tr("Пирамида: двугранный угол при основании", [], 'ru'),
    statement:
      tr("В правильной четырёхугольной пирамиде {figure} сторона основания равна {param:a}, высота равна {param:h}. Найдите двугранный угол при ребре основания {field:edge} между основанием, содержащим точку {field:p1}, и боковой гранью, содержащей точку {field:p2}.", [], 'ru'),
    template: { id: 'pyramid', params: { n: '4', a: '2', h: '√3', origin: 'center' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['D'], p2: ['S'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'pyramid-lateral-edge-angle',
    title: tr("Пирамида: угол бокового ребра с основанием", [], 'ru'),
    statement:
      tr("В правильной треугольной пирамиде {figure} сторона основания равна {param:a}, высота равна {param:h}. Найдите угол между боковым ребром {field:line} и плоскостью основания {field:plane}.", [], 'ru'),
    template: { id: 'pyramid', params: { n: '3', a: '3', h: '3', origin: 'center' } },
    drawn: [['S', 'A']],
    kind: 'angle-line-plane',
    slots: { line: ['S', 'A'], plane: ['A', 'B', 'C'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'prism6-diagonals',
    title: tr("Шестиугольная призма: угол между AD и BE", [], 'ru'),
    statement:
      tr("В правильной шестиугольной призме {figure} со стороной основания {param:a} найдите угол между прямыми {field:l1} и {field:l2}.", [], 'ru'),
    template: { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
    drawn: [
      ['A', 'D'],
      ['B', 'E'],
    ],
    kind: 'angle-lines',
    slots: { l1: ['A', 'D'], l2: ['B', 'E'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = 60^\\circ',
  },
  {
    id: 'prism6-distance-plane',
    title: tr("Шестиугольная призма: расстояние до плоскости", [], 'ru'),
    statement:
      tr("В правильной шестиугольной призме {figure} со стороной основания {param:a} и боковым ребром {param:h} найдите расстояние от вершины {field:point} до плоскости {field:plane}.", [], 'ru'),
    template: { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
    drawn: [['B', 'C1']],
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['B', 'C', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'volume', 'coordinate'],
    expected: 'd = \\sqrt{3} \\approx 1,7321',
  },
  {
    id: 'tetrahedron-dihedral',
    title: tr("Тетраэдр: двугранный угол при ребре", [], 'ru'),
    statement:
      tr("В правильном тетраэдре {figure} с ребром {param:a} найдите двугранный угол при ребре {field:edge} между гранью, содержащей точку {field:p1}, и гранью, содержащей точку {field:p2}.", [], 'ru'),
    template: { id: 'tetrahedron', params: { a: '4' } },
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['C'], p2: ['D'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: '\\varphi = \\operatorname{arccos}\\left(\\dfrac{1}{3}\\right) \\approx 70^\\circ32^{\\prime}',
  },
  {
    id: 'triangle-area-section',
    title: tr("Куб: площадь треугольника BDC₁", [], 'ru'),
    statement: tr("В кубе {figure} с ребром {param:a} найдите площадь треугольника {field:tri}.", [], 'ru'),
    template: { id: 'cube', params: { a: '4' } },
    drawn: [
      ['B', 'D'],
      ['B', 'C1'],
      ['D', 'C1'],
    ],
    kind: 'triangle-area',
    slots: { tri: ['B', 'D', 'C1'] },
    method: 'synthetic',
    methods: ['synthetic', 'coordinate'],
    expected: 'S = 8\\sqrt{3} \\approx 13,8564',
  },
  {
    id: 'pyramid4-volume',
    title: tr("Правильная четырёхугольная пирамида: объём", [], 'ru'),
    statement:
      tr("В правильной пирамиде {figure} сторона основания равна {param:a}, а высота равна {param:h}. Найдите объём пирамиды.", [], 'ru'),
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
    title: tr("Правильная шестиугольная призма: объём", [], 'ru'),
    statement:
      tr("В правильной шестиугольной призме {figure} сторона основания равна {param:a}, а боковое ребро равно {param:h}. Найдите объём призмы.", [], 'ru'),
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
    title: tr("Правильная шестиугольная призма: полная поверхность", [], 'ru'),
    statement:
      tr("В правильной шестиугольной призме {figure} сторона основания равна {param:a}, а боковое ребро равно {param:h}. Найдите площадь полной поверхности призмы.", [], 'ru'),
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
    title: tr("Цилиндр: объём по радиусу и высоте", [], 'ru'),
    statement: tr("Дан {body:body-1}. Найдите его объём.", [], 'ru'),
    template: { id: 'cylinder', params: { r: '2', h: '5' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: 'V = 20\\pi \\approx 62,8319',
  },
  {
    id: 'cone-surface-area',
    title: tr("Конус: площадь полной поверхности", [], 'ru'),
    statement: tr("Дан {body:body-1}. Найдите площадь его полной поверхности.", [], 'ru'),
    template: { id: 'cone', params: { r: '3', h: '4' } },
    kind: 'solid-surface-area',
    slots: { body: ['body-1'] },
    expected: 'S = 24\\pi \\approx 75,3982',
  },
  {
    id: 'sphere-volume',
    title: tr("Шар: объём по радиусу", [], 'ru'),
    statement: tr("Дан {body:body-1}. Найдите его объём.", [], 'ru'),
    template: { id: 'sphere', params: { r: '3' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: 'V = 36\\pi \\approx 113,0973',
  },
  {
    id: 'cylinder-transverse-section',
    title: tr("Цилиндр: поперечное сечение", [], 'ru'),
    statement: tr("Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} — середины трёх различных образующих цилиндра. Постройте сечение плоскостью {field:plane} и найдите его площадь.", [], 'ru'),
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

export const LIBRARY: LibraryTask[] = [
  // An entry that says nothing about methods opens with the coordinate one; one that declares its own
  // keeps them: that is how a task states which argument a teacher opens it with. The main collection
  // opens with the school method wherever it answers with the coordinate method's result, and a section
  // opens with the trace method, which builds the section the way the school does.
  ...RAW_LIBRARY.map((task): LibraryTask => ({
    ...task,
    method: task.method ?? 'coordinate',
    methods: task.methods ?? ['coordinate'],
  })),
  ...SCHOOL_CORPUS,
  ...SOLID_PRACTICE,
  ...SUPPLEMENT1,
];

/** Names written in a task-book record, spoken the way the board speaks them. */
const RECORD_NAMES: PlaneNames = {
  point: displayName,
  line: (a, b) => displayName(a) + displayName(b),
  // The board's one traversal (`faceRefsForDisplay`), not the order the entry was written in.
  plane: (refs) => traversalForDisplay<string>(refs, (name) => [name, name]).map(displayName).join(''),
};

const POLYHEDRON_TOKEN = /^polyhedron-(\d+)$/;

/** The points of the polyhedron a body field names as `polyhedron-N`, or null when the value is no such token. */
function polyhedronTokenOf(task: LibraryTask, value: string): string[] | null {
  const match = POLYHEDRON_TOKEN.exec(value);
  return match ? task.polyhedra?.[Number(match[1]) - 1] ?? null : null;
}

/** A field of a record as the card shows it: its points, or its plane in the field style. */
function libraryFieldText(value: LibrarySlotValue | undefined, task: LibraryTask): string {
  if (value === undefined) return '';
  if (Array.isArray(value)) {
    const object = value.length === 1 ? polyhedronTokenOf(task, value[0]) : null;
    if (object) return tr("многогранник {{0}}", [object.map(displayName).join('')]);
    return value.map(displayName).join('');
  }
  const def = readPlaneRef(value);
  return typeof def === 'string' ? value.refs.map(displayName).join('') : formatPlane(def, RECORD_NAMES, 'field');
}

/** Flat text is needed by the taskbook cards; the working document gets structured nodes. */
export function libraryStatementText(task: LibraryTask): string {
  // Preview text needs names, not a resolved hull or lesson constructions.
  const built = sceneFromTemplate(task.template.id, task.template.params);
  const figure = task.vertices
    ? task.vertices.map((vertex) => displayName(vertex.name)).join('')
    : built.ok
    ? built.scene.points.filter((point) => point.role === 'vertex').map((point) => displayName(point.name)).join('')
    : tr("фигура");
  return tr(task.statement).replace(/\{(figure|body|field|param|given|point|line|face)(?::([^}]+))?\}/g, (_, kind: string, raw = '') => {
    if (kind === 'figure') return figure;
    if (kind === 'body' && built.ok) {
      const body = built.scene.bodies.find((candidate) => candidate.id === raw);
      // A task-book card previews the entry itself, which is written in plain numbers;
      // the magnitude belongs to the document a teacher opens it into.
      return body ? statementBodyText(built.scene, body, PLAIN_SCALE) : tr("тело");
    }
    if (kind === 'field') return libraryFieldText(task.slots[raw], task);
    if (kind === 'param') {
      const value = task.template.params[raw];
      if (value === undefined) return '?';
      const definition = getTemplate(task.template.id)?.params.find((param) => param.key === raw);
      return definition?.kind === 'choice' ? choiceLabel(definition, value) : value;
    }
    if (kind === 'given') {
      const value = task.template.params[raw];
      const definition = getTemplate(task.template.id)?.params.find((param) => param.key === raw);
      return value !== undefined && definition?.kind === 'choice' ? statedGiven(definition, value) : '?';
    }
    if (kind === 'point') return displayName(raw);
    // A line or a face is named as the opened statement names it — one traversal for the platform.
    if (kind === 'line' || kind === 'face') return traversalForDisplay<string>(raw.split(','), (name) => [name, name]).map(displayName).join('');
    return '?';
  });
}

export interface LoadedTask {
  scene: Scene;
  method: SolutionMethod;
  /** The pinned route over point ids, when the entry pins one. */
  route?: RouteCode;
  /** The task slots, filled with point identifiers. */
  slots: Record<string, SlotValue>;
  statement: StatementNode[];
}

export type LoadOutcome = { ok: true; loaded: LoadedTask } | { ok: false; error: string };

/** Expanding a taskbook entry into a ready state of the platform. */
export function loadLibraryTask(task: LibraryTask): LoadOutcome {
  const built = sceneFromTemplate(task.template.id, task.template.params);
  if (!built.ok) return { ok: false, error: built.error };

  let scene = built.scene;
  // A library title is a product label, reconstructed from the task id until the teacher names it.
  scene = { ...scene, title: '' };

  const idByName = new Map(scene.points.map((p) => [p.name, p.id]));
  const resolveName = (name: string): string | null => idByName.get(name) ?? null;

  if (task.vertices) {
    if (task.template.id !== 'empty' || Object.keys(task.template.params).length > 0) {
      return { ok: false, error: tr("Многогранник по координатам задаётся только с пустой заготовкой") };
    }
    for (const vertex of task.vertices) {
      if (idByName.has(vertex.name)) {
        return { ok: false, error: tr("Вершина {{0}} названа дважды", [displayName(vertex.name)]) };
      }
      const added = addPoint(scene, {
        name: vertex.name,
        role: 'vertex',
        def: { kind: 'coords', x: vertex.x, y: vertex.y, z: vertex.z },
      });
      scene = added.scene;
      idByName.set(vertex.name, added.id);
    }
    // Typed-in vertices are no template's figure: nothing about them is true by definition.
    scene = { ...scene, template: null };
  }

  const extras = task.extras ?? [];
  const hullFaces = extras.length > 0 ? computeFigure(scene, resolveScene(scene)).faces : [];
  const vertexPositions = resolveScene(scene).byId;

  for (const extra of extras) {
    if (idByName.has(extra.name)) {
      return { ok: false, error: tr("Точка {{0}} уже есть в фигуре", [displayName(extra.name)]) };
    }
    const unknown: string[] = [];
    const mapRef = (name: string): string => {
      const id = idByName.get(name);
      if (!id) unknown.push(name);
      return id ?? name;
    };
    let converted = mapDefinitionRefs(extra.def as PointDef, mapRef);
    if (unknown.length > 0) {
      return { ok: false, error: tr("Не найдена точка «{{0}}» для точки {{1}}", [displayName(unknown[0]), displayName(extra.name)]) };
    }

    if (
      converted.kind === 'face-center' || converted.kind === 'face-incenter' || converted.kind === 'face-circumcenter'
      || converted.kind === 'face-common-circle-center' || converted.kind === 'on-face'
    ) {
      const refs = converted.refs;
      const face = hullFaces.find((candidate) => sameSet(candidate.ids, refs));
      const notFace = { ok: false as const, error: tr("Точка {{0}}: {{1}} — не грань фигуры", [displayName(extra.name), refs.map((id) => displayName(nameOfId(scene, id))).join('')]) };
      if (!face) return notFace;
      if (converted.kind === 'on-face') {
        // u and v are measured from the first, second and last vertex: the order is the author's, but must go round the face.
        if (!isCyclicOrder(refs, face.ids)) return notFace;
      } else {
        const shown = faceRefsForDisplay(scene, face.ids);
        converted = { ...converted, refs: shown };
        if (converted.kind === 'face-center') {
          const positions = shown.map((id) => vertexPositions.get(id)!.position!);
          const recognized = recognizeFaceCenter(positions);
          if (!recognized.supported) return { ok: false, error: tr("Точка {{0}}: {{1}}", [displayName(extra.name), recognized.reason]) };
          const given = (extra.def as { definition?: string }).definition;
          if (given !== undefined && given !== recognized.definition) {
            return { ok: false, error: tr("Точка {{0}}: центр грани не «{{1}}», а «{{2}}»", [displayName(extra.name), given, recognized.definition]) };
          }
          converted = { ...converted, definition: recognized.definition };
        }
      }
    } else if (converted.kind === 'polyhedron-center') {
      const positions = converted.refs.map((id) => vertexPositions.get(id)?.position ?? null);
      if (positions.some((position) => position === null)) {
        return { ok: false, error: tr("Точка {{0}}: у вершины нет координат", [displayName(extra.name)]) };
      }
      const recognized = recognizePolyhedronCenter(positions as NonNullable<(typeof positions)[number]>[]);
      if (!recognized.supported) return { ok: false, error: tr("Точка {{0}}: {{1}}", [displayName(extra.name), recognized.reason]) };
      const given = (extra.def as { definition?: string }).definition;
      if (given !== undefined && given !== recognized.definition) {
        return { ok: false, error: tr("Точка {{0}}: центр многогранника не «{{1}}», а «{{2}}»", [displayName(extra.name), given, recognized.definition]) };
      }
      converted = { ...converted, definition: recognized.definition };
    }

    const added = addPoint(scene, { name: extra.name, role: 'aux', def: converted });
    scene = added.scene;
    idByName.set(extra.name, added.id);
  }

  // The vertices are entered — the figure's edges are already known, and constructions on them are not drawn.
  const edges = topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
  for (const [from, to] of task.drawn ?? []) {
    const a = resolveName(from);
    const b = resolveName(to);
    if (!a || !b) return { ok: false, error: tr("Не удалось построить отрезок {{0}}{{1}}", [from, to]) };
    scene = withSegment(scene, edges, a, b, 'drawn');
  }

  // Polyhedra on chosen points, after the points they stand on; an object that cannot be built never reaches the board.
  const polyhedronIds: string[] = [];
  for (const names of task.polyhedra ?? []) {
    const refs: string[] = [];
    for (const name of names) {
      const id = resolveName(name);
      if (!id) return { ok: false, error: tr("Не найдена точка «{{0}}» для многогранника {{1}}", [displayName(name), names.map(displayName).join('')]) };
      refs.push(id);
    }
    const id = polyhedronId(refs);
    if (polyhedronIds.includes(id)) return { ok: false, error: tr("Многогранник {{0}} задан дважды", [names.map(displayName).join('')]) };
    scene = withPolyhedron(scene, refs);
    const built = resolvePolyhedra(scene, resolveScene(scene)).find((candidate) => candidate.id === id);
    if (built?.error) return { ok: false, error: tr("Многогранник {{0}}: {{1}}", [names.map(displayName).join(''), built.error]) };
    polyhedronIds.push(id);
  }

  const slots: Record<string, SlotValue> = {};
  const bodyIds = new Set(scene.bodies.map((body) => body.id));
  const specs = getTaskSpec(task.kind).slots;
  for (const [key, value] of Object.entries(task.slots)) {
    const names = Array.isArray(value) ? value : value.refs;
    const ids: string[] = [];
    for (const name of names) {
      const token = POLYHEDRON_TOKEN.exec(name);
      const id = resolveName(name) ?? (bodyIds.has(name) ? name : token ? polyhedronIds[Number(token[1]) - 1] ?? null : null);
      if (!id) return { ok: false, error: tr("В задаче не найден объект {{0}}", [name]) };
      ids.push(id);
    }
    if (Array.isArray(value)) {
      // A polyhedron on points goes only where the field takes one: the section is never cut through it (D-001).
      const field = specs.find((candidate) => candidate.key === key);
      if (field?.target && ids.some(isPolyhedronId) && !targetTakes(field.target, 'polyhedron')) {
        return { ok: false, error: tr("Поле {{0}}: многогранник на точках здесь не принимается", [key]) };
      }
      slots[key] = ids;
      continue;
    }
    // A plane given by parallelism: the same checks the document parser makes, so a record
    // that no saved lesson could hold never reaches the board.
    const spec = specs.find((candidate) => candidate.key === key);
    if (!spec?.planeDefinitions) return { ok: false, error: spec ? threePointPlaneOnly(spec) : tr("В задаче нет поля {{0}}", [key]) };
    const read = readPlaneRef({ refs: ids, form: value.form });
    if (typeof read === 'string') return { ok: false, error: tr("Поле {{0}}: {{1}}", [key, read]) };
    slots[key] = { refs: ids, form: value.form };
  }

  const resolved = resolveScene(scene);
  if (resolved.errors.length > 0) {
    return { ok: false, error: tr("Ошибка в координатах точки {{0}}: {{1}}", [displayName(resolved.errors[0].name), resolved.errors[0].message]) };
  }

  const statement = compileStatementTemplate(tr(task.statement), (name) => idByName.get(name) ?? null);
  if (!statement.ok) return { ok: false, error: tr("Условие задачи из задачника: {{0}}", [statement.error]) };

  let route: RouteCode | undefined;
  if (task.route) {
    const unknown: string[] = [];
    const ids = (names: readonly string[]): string[] => names.map((name) => resolveName(name) ?? (unknown.push(name), name));
    const pinned = task.route;
    route = pinned.kind === 'plane' ? { ...pinned, points: ids(pinned.points), ...(pinned.via ? { via: pinned.via.map(ids) } : {}) }
      : pinned.kind === 'projection' ? { ...pinned, points: ids(pinned.points), along: ids(pinned.along) as [string, string] }
      : pinned.kind === 'parallel-plane' ? { ...pinned, along: ids(pinned.along) as [string, string] }
      : { ...pinned, sections: pinned.sections.map(ids) };
    if (unknown.length > 0) return { ok: false, error: tr("Ход решения: не найдена точка «{{0}}»", [displayName(unknown[0])]) };
  }

  return { ok: true, loaded: { scene, method: task.method ?? 'coordinate', ...(route ? { route } : {}), slots, statement: statement.nodes } };
}

export function findLibraryTask(id: string): LibraryTask | undefined {
  return LIBRARY.find((task) => task.id === id);
}

function sameSet(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && new Set(left).size === left.length && left.every((id) => right.includes(id));
}

function nameOfId(scene: Scene, id: string): string {
  return scene.points.find((point) => point.id === id)?.name ?? id;
}

/** `order` visits the face's vertices round its boundary, from any start and in either direction. */
function isCyclicOrder(order: readonly string[], face: readonly string[]): boolean {
  const n = face.length;
  if (order.length !== n) return false;
  for (const direction of [1, n - 1]) {
    const start = face.indexOf(order[0]);
    if (start < 0) return false;
    if (order.every((id, index) => face[(start + index * direction) % n] === id)) return true;
  }
  return false;
}
