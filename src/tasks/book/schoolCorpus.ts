import { tr } from '../../i18n/messages';
/**
 * Original exercises. The answer expressions below come from the stated school
 * identities, independently of every solver. Source context: school-methods-research.md.
 */
import { angleAnswer, exactValue, lengthAnswer } from '../../math/format';
import { parseExact } from '../../math/parse';
import type { LibraryExtraPoint, LibraryTask } from '../library';
import { SCHOOL, type BookEntry } from './entry';
import type { SolutionMethod, TaskKind } from '../../solve/types';

type Topic = NonNullable<LibraryTask['topic']>;
type Level = NonNullable<LibraryTask['level']>;
type Figure = { template: LibraryTask['template']; opening: string; title: string };
type Exercise = {
  id: string;
  title: string;
  kind: TaskKind;
  slots: Record<string, string[]>;
  value: string;
  focus: string;
  topic: Topic;
  level?: Level;
  extras?: LibraryExtraPoint[];
  methods?: SolutionMethod[];
};

const box: Figure = {
  template: { id: 'box', params: { a: '3', b: '4', c: '12' } },
  title: tr('Параллелепипед', [], 'ru'),
  opening: tr(
    'В прямоугольном параллелепипеде {figure} рёбра {line:A,B} = {param:a}, {line:A,D} = {param:b}, {line:A,A1} = {param:c}.',
    [],
    'ru',
  ),
};
const prism = (n: string, a: string, h: string, title: string): Figure => ({
  template: { id: 'prism', params: { n, a, h, origin: 'vertex' } },
  title,
  opening: tr(
    'В правильной {{0}} призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}.',
    [n === '3' ? tr('треугольной', [], 'ru') : tr('шестиугольной', [], 'ru')],
    'ru',
  ),
});
const pyramid = (n: string, a: string, h: string, title: string): Figure => ({
  template: { id: 'pyramid', params: { n, a, h, origin: 'center' } },
  title,
  opening: tr(
    'В правильной {{0}} пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}.',
    [n === '3' ? tr('треугольной', [], 'ru') : n === '4' ? tr('четырёхугольной', [], 'ru') : tr('шестиугольной', [], 'ru')],
    'ru',
  ),
});
const triPrism = prism('3', '6', '8', tr('Треугольная призма', [], 'ru'));
const hexPrism = prism('6', '4', '3', tr('Шестиугольная призма', [], 'ru'));
const squarePyramid = pyramid('4', '6', '4', tr('Четырёхугольная пирамида', [], 'ru'));
const triPyramid = pyramid('3', '6', '6', tr('Треугольная пирамида', [], 'ru'));
const hexPyramid = pyramid('6', '4', '3', tr('Шестиугольная пирамида', [], 'ru'));
const tetrahedron: Figure = {
  template: { id: 'tetrahedron', params: { a: '6' } },
  title: tr('Тетраэдр', [], 'ru'),
  opening: tr('В правильном тетраэдре {figure} все рёбра равны {param:a}.', [], 'ru'),
};
const octahedron: Figure = {
  template: { id: 'octahedron', params: { a: '4' } },
  title: tr('Октаэдр', [], 'ru'),
  opening: tr(
    'В правильном октаэдре {figure} все рёбра равны {param:a}; вершины {point:S} и {point:S1} лежат по разные стороны квадрата {point:A}{point:B}{point:C}{point:D}.',
    [],
    'ru',
  ),
};
const midpoint = (name: string, a: string, b: string): LibraryExtraPoint => ({ name, def: { kind: 'midpoint', a, b } });
const ratio = (name: string, a: string, b: string, m: string, n: string): LibraryExtraPoint => ({
  name,
  def: { kind: 'ratio', a, b, m, n },
});
const questions: Partial<Record<TaskKind, string>> = {
  'angle-lines': tr('Найдите угол между прямыми {field:l1} и {field:l2}.', [], 'ru'),
  'angle-line-plane': tr('Найдите угол между прямой {field:line} и плоскостью {field:plane}.', [], 'ru'),
  'angle-planes': tr('Найдите угол между плоскостями {field:plane1} и {field:plane2}.', [], 'ru'),
  'dihedral-edge': tr('Найдите двугранный угол с ребром {field:edge}, грани которого содержат точки {field:p1} и {field:p2}.', [], 'ru'),
  'distance-point-line': tr('Найдите расстояние от точки {field:point} до прямой {field:line}.', [], 'ru'),
  'distance-point-plane': tr('Найдите расстояние от точки {field:point} до плоскости {field:plane}.', [], 'ru'),
  'distance-skew-lines': tr('Найдите расстояние между скрещивающимися прямыми {field:l1} и {field:l2}.', [], 'ru'),
  'triangle-area': tr('Найдите площадь треугольника {field:tri}.', [], 'ru'),
  'tetrahedron-volume': tr('Найдите объём тетраэдра {field:tetra}.', [], 'ru'),
  section: tr('Постройте сечение многогранника плоскостью {field:plane} и найдите его площадь.', [], 'ru'),
  'solid-surface-area': tr('Найдите площадь полной поверхности многогранника.', [], 'ru'),
};
function answer(kind: TaskKind, value: string): string {
  const exact = parseExact(value);
  if (kind.startsWith('angle-') || kind === 'dihedral-edge') {
    return `\\varphi = ${angleAnswer(kind === 'angle-line-plane' ? 'arcsin' : 'arccos', exact).tex}`;
  }
  const symbol = kind.startsWith('distance-') ? 'd' : kind === 'tetrahedron-volume' ? 'V' : 'S';
  return `${symbol} = ${lengthAnswer(exactValue(exact))}`;
}
function exercise(figure: Figure, data: Exercise): BookEntry {
  const descriptions = (data.extras ?? []).map(({ name, def }) => {
    if (def.kind === 'midpoint') return tr('Точка {point:{{0}}} — середина отрезка {line:{{1}},{{2}}}.', [name, def.a, def.b], 'ru');
    if (def.kind === 'ratio')
      return tr(
        'Точка {point:{{0}}} делит отрезок {line:{{1}},{{2}}} в отношении {line:{{3}},{{4}}} : {line:{{5}},{{6}}} = {{7}} : {{8}}.',
        [name, def.a, def.b, def.a, name, name, def.b, def.m, def.n],
        'ru',
      );
    throw new Error('School fixtures must define their auxiliary points geometrically.');
  });
  return {
    id: data.id,
    title: `${figure.title}: ${data.title}`,
    template: figure.template,
    statement: [figure.opening, ...descriptions, questions[data.kind]].join(' '),
    kind: data.kind,
    slots: data.slots,
    extras: data.extras,
    methods: data.methods,
    level: data.level,
    topic: data.topic,
    focus: data.focus,
    expected: answer(data.kind, data.value),
  };
}

const ENTRIES: BookEntry[] = [
  // Rectangles, their diagonals, and triangles in a rectangular box.
  exercise(box, {
    id: 'school-box-diagonal-edge',
    title: tr('пространственная диагональ и ребро', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['A', 'B'] },
    value: '3/13',
    focus: tr('Два применения теоремы Пифагора и косинус угла.', [], 'ru'),
    topic: 'right-triangles',
    level: 'foundation',
  }),
  exercise(box, {
    id: 'school-box-diagonal-base',
    title: tr('наклон диагонали к основанию', [], 'ru'),
    kind: 'angle-line-plane',
    slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] },
    value: '12/13',
    focus: tr('Проекция наклонной на основание.', [], 'ru'),
    topic: 'projections',
    level: 'foundation',
  }),
  exercise(box, {
    id: 'school-box-oblique-plane',
    title: tr('наклон плоскости через ребро', [], 'ru'),
    kind: 'angle-planes',
    slots: { plane1: ['A', 'B', 'C'], plane2: ['A', 'B', 'C1'] },
    value: '1/√10',
    focus: tr('Линейный угол между плоскостями.', [], 'ru'),
    topic: 'linear-angle',
  }),
  exercise(box, {
    id: 'school-box-vertex-base-line',
    title: tr('расстояние от верхней вершины до ребра', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['A1'], line: ['B', 'C'] },
    value: '3*√17',
    focus: tr('Ребро, перпендикулярное плоскости грани.', [], 'ru'),
    topic: 'projections',
    level: 'foundation',
  }),
  exercise(box, {
    id: 'school-box-altitude-space-triangle',
    title: tr('высота пространственного треугольника', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['B'], line: ['A', 'C1'] },
    value: '12*√10/13',
    focus: tr('Два выражения площади прямоугольного треугольника.', [], 'ru'),
    topic: 'areas',
  }),
  exercise(box, {
    id: 'school-box-distance-diagonal-plane',
    title: tr('расстояние до диагональной плоскости', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['B'], plane: ['A', 'D', 'C1'] },
    value: '12/√17',
    focus: tr('Выбор удобного основания одной пирамиды.', [], 'ru'),
    topic: 'volumes',
    methods: ['volume', 'synthetic', 'coordinate'],
  }),
  exercise(box, {
    id: 'school-box-distance-intercepts',
    title: tr('плоскость через концы трёх рёбер', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['B', 'D', 'A1'] },
    value: '12/√26',
    focus: tr('Метод объёмов и формула Герона.', [], 'ru'),
    topic: 'volumes',
    level: 'exam',
    methods: ['volume', 'synthetic', 'coordinate'],
  }),
  exercise(box, {
    id: 'school-box-oblique-triangle-area',
    title: tr('площадь треугольника с диагональю грани', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['A', 'B', 'C1'] },
    value: '6*√10',
    focus: tr('Перпендикулярность прямой и плоскости в вычислении площади.', [], 'ru'),
    topic: 'areas',
    level: 'foundation',
  }),
  exercise(box, {
    id: 'school-box-corner-tetrahedron',
    title: tr('тетраэдр над половиной основания', [], 'ru'),
    kind: 'tetrahedron-volume',
    slots: { tetra: ['A', 'B', 'D', 'C1'] },
    value: '24',
    focus: tr('Площадь основания и высота пирамиды.', [], 'ru'),
    topic: 'volumes',
    level: 'foundation',
  }),
  exercise(box, {
    id: 'school-box-diagonal-section',
    title: tr('диагональное сечение', [], 'ru'),
    kind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
    value: '60',
    focus: tr('Распознавание прямоугольника в сечении.', [], 'ru'),
    topic: 'sections',
  }),
  exercise(box, {
    id: 'school-box-triangular-section',
    title: tr('треугольное сечение у вершины', [], 'ru'),
    kind: 'section',
    slots: { plane: ['B', 'D', 'A1'] },
    value: '6*√26',
    focus: tr('Построение сечения и площадь по трём сторонам.', [], 'ru'),
    topic: 'sections',
    level: 'exam',
    methods: ['synthetic', 'traces', 'coordinate'],
  }),
  exercise(box, {
    id: 'school-box-midpoint-inclination',
    title: tr('середина бокового ребра и основание', [], 'ru'),
    kind: 'angle-line-plane',
    extras: [midpoint('M', 'B', 'B1')],
    slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] },
    value: '2/√5',
    focus: tr('Середина ребра и прямоугольный треугольник.', [], 'ru'),
    topic: 'similarity',
  }),

  // Equilateral bases contribute facts not present in rectangular boxes.
  exercise(triPrism, {
    id: 'school-prism3-skew-diagonals-angle',
    title: tr('диагонали соседних боковых граней', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] },
    value: '23/50',
    focus: tr('Параллельный перенос прямой и теорема косинусов.', [], 'ru'),
    topic: 'cosine-rule',
    level: 'exam',
  }),
  exercise(triPrism, {
    id: 'school-prism3-diagonal-base-edge',
    title: tr('диагональ грани и противоположное ребро', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['A', 'B1'], l2: ['B', 'C'] },
    value: '3/10',
    focus: tr('Угол между скрещивающимися прямыми через плоский треугольник.', [], 'ru'),
    topic: 'cosine-rule',
  }),
  exercise(triPrism, {
    id: 'school-prism3-face-diagonal-inclination',
    title: tr('наклон диагонали боковой грани', [], 'ru'),
    kind: 'angle-line-plane',
    slots: { line: ['A1', 'B'], plane: ['A', 'B', 'C'] },
    value: '4/5',
    focus: tr('Прямоугольный треугольник в боковой грани.', [], 'ru'),
    topic: 'right-triangles',
    level: 'foundation',
  }),
  exercise(triPrism, {
    id: 'school-prism3-upper-point-base-edge',
    title: tr('расстояние до противоположного ребра основания', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['A1'], line: ['B', 'C'] },
    value: '√91',
    focus: tr('Медиана равнобедренного треугольника как высота.', [], 'ru'),
    topic: 'projections',
  }),
  exercise(triPrism, {
    id: 'school-prism3-point-face-diagonal',
    title: tr('расстояние до диагонали боковой грани', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['A'], line: ['B', 'C1'] },
    value: '3*√91/5',
    focus: tr('Высота равнобедренного треугольника через площадь.', [], 'ru'),
    topic: 'areas',
  }),
  exercise(triPrism, {
    id: 'school-prism3-oblique-plane-distance',
    title: tr('расстояние до наклонной плоскости', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['A1'], plane: ['A', 'B', 'C1'] },
    value: '24*√273/91',
    focus: tr('Одна пирамида с двумя основаниями.', [], 'ru'),
    topic: 'volumes',
    level: 'exam',
    methods: ['volume', 'synthetic', 'coordinate'],
  }),
  exercise(triPrism, {
    id: 'school-prism3-distance-side-face',
    title: tr('расстояние до боковой грани', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['C'], plane: ['A', 'B', 'B1'] },
    value: '3*√3',
    focus: tr('Перпендикуляр к двум пересекающимся прямым.', [], 'ru'),
    topic: 'projections',
    level: 'foundation',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(triPrism, {
    id: 'school-prism3-tetrahedron-third',
    title: tr('пирамида внутри призмы', [], 'ru'),
    kind: 'tetrahedron-volume',
    slots: { tetra: ['A', 'B', 'C', 'A1'] },
    value: '24*√3',
    focus: tr('Сравнение объёмов призмы и пирамиды.', [], 'ru'),
    topic: 'volumes',
    level: 'foundation',
  }),
  exercise(triPrism, {
    id: 'school-prism3-triangle-two-top-vertices',
    title: tr('треугольник с двумя верхними вершинами', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['A', 'B1', 'C1'] },
    value: '3*√91',
    focus: tr('Равнобедренный треугольник вне грани многогранника.', [], 'ru'),
    topic: 'areas',
  }),
  exercise(triPrism, {
    id: 'school-prism3-quarter-edge',
    title: tr('точка на четверти бокового ребра', [], 'ru'),
    kind: 'angle-line-plane',
    extras: [ratio('M', 'C', 'C1', '1', '3')],
    slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] },
    value: '1/√10',
    focus: tr('Отношение частей ребра в вычислении угла.', [], 'ru'),
    topic: 'similarity',
  }),

  // Different chords in a regular hexagon lead to different plane triangles.
  exercise(hexPrism, {
    id: 'school-prism6-three-perpendiculars',
    title: tr('диагональ и перпендикулярная проекция', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['A', 'C1'], l2: ['A', 'F'] },
    value: '0',
    focus: tr('Теорема о трёх перпендикулярах для угла между прямыми.', [], 'ru'),
    topic: 'projections',
    level: 'foundation',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-triangle-altitude',
    title: tr('расстояние до наклонной диагонали', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['A'], line: ['C', 'F1'] },
    value: '20*√219/73',
    focus: tr('Площадь прямоугольного треугольника в пространстве.', [], 'ru'),
    topic: 'areas',
    level: 'exam',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-alternate-vertices-area',
    title: tr('треугольник над чередующимися вершинами', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['A', 'C', 'E1'] },
    value: '6*√15',
    focus: tr('Хорды правильного шестиугольника и формула площади.', [], 'ru'),
    topic: 'areas',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-alternate-base-volume',
    title: tr('пирамида на большом треугольнике основания', [], 'ru'),
    kind: 'tetrahedron-volume',
    slots: { tetra: ['A', 'C', 'E', 'A1'] },
    value: '12*√3',
    focus: tr('Площадь треугольника из трёх вершин шестиугольника.', [], 'ru'),
    topic: 'volumes',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-long-diagonal-section',
    title: tr('сечение через большую диагональ', [], 'ru'),
    kind: 'section',
    slots: { plane: ['A', 'D', 'A1'] },
    value: '24',
    focus: tr('Центральное диагональное сечение правильной призмы.', [], 'ru'),
    topic: 'sections',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-short-diagonal-section',
    title: tr('сечение, отсекающее треугольную призму', [], 'ru'),
    kind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
    value: '12*√3',
    focus: tr('Сечение через короткую диагональ основания.', [], 'ru'),
    topic: 'sections',
  }),
  exercise(hexPrism, {
    id: 'school-prism6-ratio-diagonal',
    title: tr('точка на трети дальнего ребра', [], 'ru'),
    kind: 'angle-line-plane',
    extras: [ratio('M', 'D', 'D1', '1', '2')],
    slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] },
    value: '1/√65',
    focus: tr('Длинная диагональ основания и отношение частей ребра.', [], 'ru'),
    topic: 'similarity',
  }),

  // A square pyramid separates its edge, apothem, and axial section.
  exercise(squarePyramid, {
    id: 'school-pyramid4-edge-base',
    title: tr('боковое ребро и основание', [], 'ru'),
    kind: 'angle-line-plane',
    slots: { line: ['S', 'A'], plane: ['A', 'B', 'C'] },
    value: '2*√34/17',
    focus: tr('Проекция бокового ребра и радиус описанной окружности основания.', [], 'ru'),
    topic: 'projections',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-base-dihedral',
    title: tr('двугранный угол при основании', [], 'ru'),
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['C'], p2: ['S'] },
    value: '3/5',
    focus: tr('Апофема и линейный угол двугранного угла.', [], 'ru'),
    topic: 'linear-angle',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-opposite-lateral-lines',
    title: tr('прямые противоположных боковых рёбер', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['S', 'A'], l2: ['S', 'C'] },
    value: '1/17',
    focus: tr('Отличие угла треугольника от угла между прямыми.', [], 'ru'),
    topic: 'cosine-rule',
    level: 'exam',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-centre-face-distance',
    title: tr('центр основания и боковая грань', [], 'ru'),
    kind: 'distance-point-plane',
    extras: [midpoint('O', 'A', 'C')],
    slots: { point: ['O'], plane: ['S', 'A', 'B'] },
    value: '12/5',
    focus: tr('Расстояние до боковой грани в осевом сечении.', [], 'ru'),
    topic: 'projections',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-far-vertex-face-distance',
    title: tr('вершина основания и дальняя боковая грань', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['C'], plane: ['S', 'A', 'B'] },
    value: '24/5',
    focus: tr('Метод объёмов без построения основания перпендикуляра.', [], 'ru'),
    topic: 'volumes',
    level: 'exam',
    methods: ['volume', 'synthetic', 'coordinate'],
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-apothem-distance',
    title: tr('расстояние от вершины до ребра основания', [], 'ru'),
    kind: 'distance-point-line',
    slots: { point: ['S'], line: ['A', 'B'] },
    value: '5',
    focus: tr('Апофема правильной пирамиды.', [], 'ru'),
    topic: 'right-triangles',
    level: 'foundation',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-diagonal-triangle',
    title: tr('площадь диагонального треугольника', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['S', 'A', 'C'] },
    value: '12*√2',
    focus: tr('Высота пирамиды в диагональном сечении.', [], 'ru'),
    topic: 'areas',
    level: 'foundation',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-half-base-tetrahedron',
    title: tr('пирамида над половиной квадрата', [], 'ru'),
    kind: 'tetrahedron-volume',
    slots: { tetra: ['S', 'A', 'B', 'C'] },
    value: '24',
    focus: tr('Общее значение высоты при разбиении основания.', [], 'ru'),
    topic: 'volumes',
    level: 'foundation',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-parallel-midsection',
    title: tr('сечение через середины боковых рёбер', [], 'ru'),
    kind: 'section',
    extras: [midpoint('M', 'S', 'A'), midpoint('N', 'S', 'B'), midpoint('K', 'S', 'C')],
    slots: { plane: ['M', 'N', 'K'] },
    value: '9',
    focus: tr('Подобие сечения и основания; квадрат коэффициента подобия.', [], 'ru'),
    topic: 'similarity',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-trapezoid-section',
    title: tr('сечение через ребро и середину бокового ребра', [], 'ru'),
    kind: 'section',
    extras: [midpoint('M', 'S', 'C')],
    slots: { plane: ['A', 'B', 'M'] },
    value: '9*√97/4',
    focus: tr('Параллельные следы сечения и высота трапеции.', [], 'ru'),
    topic: 'sections',
    level: 'exam',
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-edge-height-ratio',
    title: tr('высота точки на боковом ребре', [], 'ru'),
    kind: 'distance-point-plane',
    extras: [ratio('M', 'S', 'B', '1', '2')],
    slots: { point: ['M'], plane: ['A', 'B', 'C'] },
    value: '8/3',
    focus: tr('Подобие треугольников для расстояния до основания.', [], 'ru'),
    topic: 'similarity',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(squarePyramid, {
    id: 'school-pyramid4-unequal-edge-ratios',
    title: tr('тетраэдр с разными долями трёх рёбер', [], 'ru'),
    kind: 'tetrahedron-volume',
    extras: [midpoint('M', 'S', 'A'), ratio('N', 'S', 'B', '1', '2'), ratio('K', 'S', 'C', '2', '1')],
    slots: { tetra: ['S', 'M', 'N', 'K'] },
    value: '8/3',
    focus: tr('Отношения объёмов при изменении трёх рёбер; подобия тел здесь нет.', [], 'ru'),
    topic: 'volumes',
    level: 'exam',
  }),

  exercise(triPyramid, {
    id: 'school-pyramid3-base-dihedral',
    title: tr('двугранный угол с треугольным основанием', [], 'ru'),
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['C'], p2: ['S'] },
    value: '1/√13',
    focus: tr('Центр равностороннего основания и апофема.', [], 'ru'),
    topic: 'linear-angle',
  }),
  exercise(triPyramid, {
    id: 'school-pyramid3-vertex-face-distance',
    title: tr('расстояние до противоположной грани', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['A'], plane: ['S', 'B', 'C'] },
    value: '18/√13',
    focus: tr('Смена основания треугольной пирамиды.', [], 'ru'),
    topic: 'volumes',
    level: 'exam',
    methods: ['volume', 'synthetic', 'coordinate'],
  }),
  exercise(triPyramid, {
    id: 'school-pyramid3-skew-opposite-edges',
    title: tr('скрещивающиеся рёбра', [], 'ru'),
    kind: 'distance-skew-lines',
    slots: { l1: ['A', 'B'], l2: ['C', 'S'] },
    value: '9/2',
    focus: tr('Общий перпендикуляр в плоскости симметрии.', [], 'ru'),
    topic: 'projections',
    level: 'exam',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(hexPyramid, {
    id: 'school-pyramid6-axial-triangle',
    title: tr('осевое треугольное сечение', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['S', 'A', 'D'] },
    value: '12',
    focus: tr('Большая диагональ шестиугольного основания.', [], 'ru'),
    topic: 'areas',
    level: 'foundation',
  }),
  exercise(hexPyramid, {
    id: 'school-pyramid6-centre-side-face',
    title: tr('центр основания и боковая плоскость', [], 'ru'),
    kind: 'distance-point-plane',
    extras: [midpoint('O', 'A', 'D')],
    slots: { point: ['O'], plane: ['S', 'A', 'B'] },
    value: '6/√7',
    focus: tr('Радиус вписанной окружности основания и расстояние до грани.', [], 'ru'),
    topic: 'projections',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(hexPyramid, {
    id: 'school-pyramid6-parallel-section',
    title: tr('шестиугольник через середины боковых рёбер', [], 'ru'),
    kind: 'section',
    extras: [midpoint('M', 'S', 'A'), midpoint('N', 'S', 'B'), midpoint('K', 'S', 'C')],
    slots: { plane: ['M', 'N', 'K'] },
    value: '6*√3',
    focus: tr('Параллельное сечение и отношение площадей.', [], 'ru'),
    topic: 'similarity',
  }),

  // Symmetry and ratios of a regular tetrahedron.
  exercise(tetrahedron, {
    id: 'school-tetrahedron-opposite-edge-angle',
    title: tr('угол между противоположными рёбрами', [], 'ru'),
    kind: 'angle-lines',
    slots: { l1: ['A', 'B'], l2: ['C', 'D'] },
    value: '0',
    focus: tr('Симметрия правильного тетраэдра.', [], 'ru'),
    topic: 'projections',
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-face-median',
    title: tr('медиана грани и её сторона', [], 'ru'),
    kind: 'angle-lines',
    extras: [midpoint('M', 'B', 'C')],
    slots: { l1: ['A', 'M'], l2: ['A', 'B'] },
    value: '√3/2',
    focus: tr('Высота, медиана и биссектриса равностороннего треугольника.', [], 'ru'),
    topic: 'right-triangles',
    level: 'foundation',
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-height',
    title: tr('высота правильного тетраэдра', [], 'ru'),
    kind: 'distance-point-plane',
    slots: { point: ['D'], plane: ['A', 'B', 'C'] },
    value: '2*√6',
    focus: tr('Центр основания и теорема Пифагора.', [], 'ru'),
    topic: 'projections',
    methods: ['synthetic', 'coordinate'],
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-half-edge-height',
    title: tr('середина ребра и противоположная грань', [], 'ru'),
    kind: 'distance-point-plane',
    extras: [midpoint('M', 'A', 'D')],
    slots: { point: ['M'], plane: ['A', 'B', 'C'] },
    value: '√6',
    focus: tr('Подобие прямоугольных треугольников.', [], 'ru'),
    topic: 'similarity',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-skew-distance',
    title: tr('расстояние между противоположными рёбрами', [], 'ru'),
    kind: 'distance-skew-lines',
    slots: { l1: ['A', 'B'], l2: ['C', 'D'] },
    value: '3*√2',
    focus: tr('Общий перпендикуляр между серединами рёбер.', [], 'ru'),
    topic: 'projections',
    level: 'exam',
    methods: ['synthetic', 'volume', 'coordinate'],
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-midpoint-face-area',
    title: tr('треугольник из середин трёх рёбер', [], 'ru'),
    kind: 'triangle-area',
    extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'A', 'D')],
    slots: { tri: ['M', 'N', 'K'] },
    value: '9*√3/4',
    focus: tr('Три средние линии и площадь равностороннего треугольника.', [], 'ru'),
    topic: 'similarity',
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-similar-volume',
    title: tr('малый тетраэдр у вершины', [], 'ru'),
    kind: 'tetrahedron-volume',
    extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'A', 'D')],
    slots: { tetra: ['A', 'M', 'N', 'K'] },
    value: '9*√2/4',
    focus: tr('Куб коэффициента подобия в отношении объёмов.', [], 'ru'),
    topic: 'similarity',
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-midpoint-square-section',
    title: tr('четырёхугольное сечение через середины', [], 'ru'),
    kind: 'section',
    extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'C', 'D')],
    slots: { plane: ['M', 'N', 'K'] },
    value: '9',
    focus: tr('Средние линии, параллелограмм и прямой угол в сечении.', [], 'ru'),
    topic: 'sections',
    level: 'exam',
  }),
  exercise(tetrahedron, {
    id: 'school-tetrahedron-median-plane-area',
    title: tr('треугольник в плоскости симметрии', [], 'ru'),
    kind: 'triangle-area',
    extras: [midpoint('M', 'B', 'C')],
    slots: { tri: ['A', 'M', 'D'] },
    value: '9*√2',
    focus: tr('Медианы двух граней и площадь равнобедренного треугольника.', [], 'ru'),
    topic: 'areas',
  }),

  // Internal dihedral angles need their half-planes, not just an acute plane angle.
  exercise(octahedron, {
    id: 'school-octahedron-obtuse-dihedral',
    title: tr('тупой внутренний двугранный угол', [], 'ru'),
    kind: 'dihedral-edge',
    slots: { edge: ['A', 'B'], p1: ['S'], p2: ['S1'] },
    value: '-1/3',
    focus: tr('Теорема косинусов для внутреннего двугранного угла.', [], 'ru'),
    topic: 'linear-angle',
    level: 'exam',
  }),
  exercise(octahedron, {
    id: 'school-octahedron-equatorial-section',
    title: tr('сечение через четыре вершины', [], 'ru'),
    kind: 'section',
    slots: { plane: ['A', 'B', 'C'] },
    value: '16',
    focus: tr('Сечение через вершины без новых точек пересечения.', [], 'ru'),
    topic: 'sections',
    level: 'foundation',
  }),
  exercise(octahedron, {
    id: 'school-octahedron-quarter-volume',
    title: tr('тетраэдр в половине октаэдра', [], 'ru'),
    kind: 'tetrahedron-volume',
    slots: { tetra: ['S', 'A', 'B', 'C'] },
    value: '16*√2/3',
    focus: tr('Разбиение октаэдра на пирамиды и тетраэдры.', [], 'ru'),
    topic: 'volumes',
  }),
  exercise(octahedron, {
    id: 'school-octahedron-axial-triangle',
    title: tr('треугольник через противоположные вершины', [], 'ru'),
    kind: 'triangle-area',
    slots: { tri: ['S', 'A', 'S1'] },
    value: '8',
    focus: tr('Обратная теорема Пифагора в пространственном треугольнике.', [], 'ru'),
    topic: 'right-triangles',
  }),
  // A total surface asks nothing of the prism or pyramid reading the octahedron has no
  // room for: eight equal equilateral faces are the figure's own definition.
  exercise(octahedron, {
    id: 'school-octahedron-surface-area',
    title: tr('площадь полной поверхности', [], 'ru'),
    kind: 'solid-surface-area',
    slots: {},
    value: '32*√3',
    focus: tr('Равные равносторонние грани правильного многогранника.', [], 'ru'),
    topic: 'areas',
    level: 'foundation',
  }),
];

export const SCHOOL_CORPUS: LibraryTask[] = ENTRIES.map(SCHOOL);
