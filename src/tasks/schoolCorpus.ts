/**
 * Original exercises. The answer expressions below come from the stated school
 * identities, independently of every solver. Source context: school-methods-research.md.
 */
import { angleAnswer, exactValue, lengthAnswer } from '../math/format';
import { parseExact } from '../math/parse';
import type { LibraryExtraPoint, LibraryTask } from './library';
import type { SolutionMethod, TaskKind } from '../solve/types';

type Topic = NonNullable<LibraryTask['topic']>;
type Level = NonNullable<LibraryTask['level']>;
type Figure = { template: LibraryTask['template']; opening: string; title: string };
type Exercise = {
  id: string; title: string; kind: TaskKind; slots: Record<string, string[]>;
  value: string; reason: string; focus: string; topic: Topic; level?: Level;
  extras?: LibraryExtraPoint[]; methods?: SolutionMethod[];
};

const box: Figure = {
  template: { id: 'box', params: { a: '3', b: '4', c: '12' } },
  title: 'Параллелепипед',
  opening: 'В прямоугольном параллелепипеде {figure} рёбра {line:A,B} = {param:a}, {line:A,D} = {param:b}, {line:A,A1} = {param:c}.',
};
const prism = (n: string, a: string, h: string, title: string): Figure => ({
  template: { id: 'prism', params: { n, a, h, origin: 'vertex' } }, title,
  opening: `В правильной ${n === '3' ? 'треугольной' : 'шестиугольной'} призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}.`,
});
const pyramid = (n: string, a: string, h: string, title: string): Figure => ({
  template: { id: 'pyramid', params: { n, a, h, origin: 'center' } }, title,
  opening: `В правильной ${n === '3' ? 'треугольной' : n === '4' ? 'четырёхугольной' : 'шестиугольной'} пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}.`,
});
const triPrism = prism('3', '6', '8', 'Треугольная призма');
const hexPrism = prism('6', '4', '3', 'Шестиугольная призма');
const squarePyramid = pyramid('4', '6', '4', 'Четырёхугольная пирамида');
const triPyramid = pyramid('3', '6', '6', 'Треугольная пирамида');
const hexPyramid = pyramid('6', '4', '3', 'Шестиугольная пирамида');
const tetrahedron: Figure = {
  template: { id: 'tetrahedron', params: { a: '6' } }, title: 'Тетраэдр',
  opening: 'В правильном тетраэдре {figure} все рёбра равны {param:a}.',
};
const octahedron: Figure = {
  template: { id: 'octahedron', params: { a: '4' } }, title: 'Октаэдр',
  opening: 'В правильном октаэдре {figure} все рёбра равны {param:a}; вершины {point:S} и {point:S1} лежат по разные стороны квадрата {point:A}{point:B}{point:C}{point:D}.',
};
const midpoint = (name: string, a: string, b: string): LibraryExtraPoint => ({ name, def: { kind: 'midpoint', a, b } });
const ratio = (name: string, a: string, b: string, m: string, n: string): LibraryExtraPoint => ({ name, def: { kind: 'ratio', a, b, m, n } });
const questions: Partial<Record<TaskKind, string>> = {
  'angle-lines': 'Найдите угол между прямыми {field:l1} и {field:l2}.',
  'angle-line-plane': 'Найдите угол между прямой {field:line} и плоскостью {field:plane}.',
  'angle-planes': 'Найдите угол между плоскостями {field:plane1} и {field:plane2}.',
  'dihedral-edge': 'Найдите двугранный угол с ребром {field:edge}, грани которого содержат точки {field:p1} и {field:p2}.',
  'distance-point-line': 'Найдите расстояние от точки {field:point} до прямой {field:line}.',
  'distance-point-plane': 'Найдите расстояние от точки {field:point} до плоскости {field:plane}.',
  'distance-skew-lines': 'Найдите расстояние между скрещивающимися прямыми {field:l1} и {field:l2}.',
  'triangle-area': 'Найдите площадь треугольника {field:tri}.',
  'tetrahedron-volume': 'Найдите объём тетраэдра {field:tetra}.',
  'section': 'Постройте сечение многогранника плоскостью {field:plane} и найдите его площадь.',
  'solid-surface-area': 'Найдите площадь полной поверхности многогранника.',
};
function answer(kind: TaskKind, value: string): string {
  const exact = parseExact(value);
  if (kind.startsWith('angle-') || kind === 'dihedral-edge') {
    return `\\varphi = ${angleAnswer(kind === 'angle-line-plane' ? 'arcsin' : 'arccos', exact).tex}`;
  }
  const symbol = kind.startsWith('distance-') ? 'd' : kind === 'tetrahedron-volume' ? 'V' : 'S';
  return `${symbol} = ${lengthAnswer(exactValue(exact))}`;
}
function exercise(figure: Figure, data: Exercise): LibraryTask {
  const descriptions = (data.extras ?? []).map(({ name, def }) => {
    if (def.kind === 'midpoint') return `Точка {point:${name}} — середина отрезка {line:${def.a},${def.b}}.`;
    if (def.kind === 'ratio') return `Точка {point:${name}} делит отрезок {line:${def.a},${def.b}} в отношении {line:${def.a},${name}} : {line:${name},${def.b}} = ${def.m} : ${def.n}.`;
    throw new Error('School fixtures must define their auxiliary points geometrically.');
  });
  const methods = data.methods ?? ['synthetic', 'coordinate'];
  return {
    id: data.id, title: `${figure.title}: ${data.title}`, template: figure.template,
    statement: [figure.opening, ...descriptions, questions[data.kind]].join(' '),
    kind: data.kind, slots: data.slots, extras: data.extras,
    method: methods[0], methods, level: data.level ?? 'standard', topic: data.topic,
    focus: data.focus, sourceFamily: 'platform-school', expected: answer(data.kind, data.value), oracleReason: data.reason,
  };
}

export const SCHOOL_CORPUS: LibraryTask[] = [
  // Rectangles, their diagonals, and triangles in a rectangular box.
  exercise(box, { id: 'school-box-diagonal-edge', title: 'пространственная диагональ и ребро', kind: 'angle-lines', slots: { l1: ['A', 'C1'], l2: ['A', 'B'] }, value: '3/13', reason: 'AC=5, AC1=13; AB/AC1=3/13 in the right triangle ABC1.', focus: 'Два применения теоремы Пифагора и косинус угла.', topic: 'right-triangles', level: 'foundation' }),
  exercise(box, { id: 'school-box-diagonal-base', title: 'наклон диагонали к основанию', kind: 'angle-line-plane', slots: { line: ['A', 'C1'], plane: ['A', 'B', 'C'] }, value: '12/13', reason: 'AC=5 and CC1=12, so AC1=13 and sin(phi)=12/13.', focus: 'Проекция наклонной на основание.', topic: 'projections', level: 'foundation' }),
  exercise(box, { id: 'school-box-oblique-plane', title: 'наклон плоскости через ребро', kind: 'angle-planes', slots: { plane1: ['A', 'B', 'C'], plane2: ['A', 'B', 'C1'] }, value: '1/√10', reason: 'BC and BC1 are perpendicular to AB; BC/BC1=4/sqrt(160).', focus: 'Линейный угол между плоскостями.', topic: 'linear-angle' }),
  exercise(box, { id: 'school-box-vertex-base-line', title: 'расстояние от верхней вершины до ребра', kind: 'distance-point-line', slots: { point: ['A1'], line: ['B', 'C'] }, value: '3*√17', reason: 'A1B is perpendicular to BC by the three-perpendicular theorem; A1B²=3²+12².', focus: 'Теорема о трёх перпендикулярах.', topic: 'projections', level: 'foundation' }),
  exercise(box, { id: 'school-box-altitude-space-triangle', title: 'высота пространственного треугольника', kind: 'distance-point-line', slots: { point: ['B'], line: ['A', 'C1'] }, value: '12*√10/13', reason: 'Triangle ABC1 is right at B; its altitude is AB*BC1/AC1=3*sqrt(160)/13.', focus: 'Два выражения площади прямоугольного треугольника.', topic: 'areas' }),
  exercise(box, { id: 'school-box-distance-diagonal-plane', title: 'расстояние до диагональной плоскости', kind: 'distance-point-plane', slots: { point: ['B'], plane: ['A', 'D', 'C1'] }, value: '12/√17', reason: 'V(BADC1)=24; S(ADC1)=2*sqrt(153); 3V/S=12/sqrt(17).', focus: 'Выбор удобного основания одной пирамиды.', topic: 'volumes', methods: ['volume', 'synthetic', 'coordinate'] }),
  exercise(box, { id: 'school-box-distance-intercepts', title: 'плоскость через концы трёх рёбер', kind: 'distance-point-plane', slots: { point: ['A'], plane: ['B', 'D', 'A1'] }, value: '12/√26', reason: 'V(ABDA1)=24; Heron gives S(BDA1)=6*sqrt(26); d=3V/S.', focus: 'Метод объёмов и формула Герона.', topic: 'volumes', level: 'exam', methods: ['volume', 'synthetic', 'coordinate'] }),
  exercise(box, { id: 'school-box-oblique-triangle-area', title: 'площадь треугольника с диагональю грани', kind: 'triangle-area', slots: { tri: ['A', 'B', 'C1'] }, value: '6*√10', reason: 'AB perpendicular BC1, area=3*sqrt(4²+12²)/2.', focus: 'Перпендикулярность прямой и плоскости в вычислении площади.', topic: 'areas', level: 'foundation' }),
  exercise(box, { id: 'school-box-corner-tetrahedron', title: 'тетраэдр над половиной основания', kind: 'tetrahedron-volume', slots: { tetra: ['A', 'B', 'D', 'C1'] }, value: '24', reason: 'S(ABD)=3*4/2=6; height is12; V=6*12/3.', focus: 'Площадь основания и высота пирамиды.', topic: 'volumes', level: 'foundation' }),
  exercise(box, { id: 'school-box-diagonal-section', title: 'диагональное сечение', kind: 'section', slots: { plane: ['A', 'C', 'A1'] }, value: '60', reason: 'The section is a rectangle with sides sqrt(3²+4²)=5 and12.', focus: 'Распознавание прямоугольника в сечении.', topic: 'sections' }),
  exercise(box, { id: 'school-box-triangular-section', title: 'треугольное сечение у вершины', kind: 'section', slots: { plane: ['B', 'D', 'A1'] }, value: '6*√26', reason: 'Section sides are5,sqrt(153),sqrt(160); Heron area²=936.', focus: 'Построение сечения и площадь по трём сторонам.', topic: 'sections', level: 'exam', methods: ['synthetic', 'traces', 'coordinate'] }),
  exercise(box, { id: 'school-box-midpoint-inclination', title: 'середина бокового ребра и основание', kind: 'angle-line-plane', extras: [midpoint('M', 'B', 'B1')], slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, value: '2/√5', reason: 'BM=6; AM=sqrt(3²+6²); sine=6/sqrt(45).', focus: 'Середина ребра и прямоугольный треугольник.', topic: 'similarity' }),

  // Equilateral bases contribute facts not present in rectangular boxes.
  exercise(triPrism, { id: 'school-prism3-skew-diagonals-angle', title: 'диагонали соседних боковых граней', kind: 'angle-lines', slots: { l1: ['A', 'B1'], l2: ['B', 'C1'] }, value: '23/50', reason: 'After parallel translation, the cosine rule gives (8²-6²/2)/(6²+8²).', focus: 'Параллельный перенос прямой и теорема косинусов.', topic: 'cosine-rule', level: 'exam' }),
  exercise(triPrism, { id: 'school-prism3-diagonal-base-edge', title: 'диагональ грани и противоположное ребро', kind: 'angle-lines', slots: { l1: ['A', 'B1'], l2: ['B', 'C'] }, value: '3/10', reason: 'The projection onto AB has length6 and base angle is120°; acute cosine=6/(2*10).', focus: 'Угол между скрещивающимися прямыми через плоский треугольник.', topic: 'cosine-rule' }),
  exercise(triPrism, { id: 'school-prism3-face-diagonal-inclination', title: 'наклон диагонали боковой грани', kind: 'angle-line-plane', slots: { line: ['A1', 'B'], plane: ['A', 'B', 'C'] }, value: '4/5', reason: 'The side face is a6-by8 rectangle, diagonal10; sine=8/10.', focus: 'Прямоугольный треугольник в боковой грани.', topic: 'right-triangles', level: 'foundation' }),
  exercise(triPrism, { id: 'school-prism3-upper-point-base-edge', title: 'расстояние до противоположного ребра основания', kind: 'distance-point-line', slots: { point: ['A1'], line: ['B', 'C'] }, value: '√91', reason: 'The base altitude is3sqrt(3); square of required perpendicular is27+64.', focus: 'Высота равностороннего треугольника и три перпендикуляра.', topic: 'projections' }),
  exercise(triPrism, { id: 'school-prism3-point-face-diagonal', title: 'расстояние до диагонали боковой грани', kind: 'distance-point-line', slots: { point: ['A'], line: ['B', 'C1'] }, value: '3*√91/5', reason: 'Triangle ABC1 has sides6,10,10; area3sqrt(91), altitude to side10 is3sqrt(91)/5.', focus: 'Высота равнобедренного треугольника через площадь.', topic: 'areas' }),
  exercise(triPrism, { id: 'school-prism3-oblique-plane-distance', title: 'расстояние до наклонной плоскости', kind: 'distance-point-plane', slots: { point: ['A1'], plane: ['A', 'B', 'C1'] }, value: '24*√273/91', reason: 'Tetrahedron A1ABC1 has volume24sqrt(3); S(ABC1)=3sqrt(91).', focus: 'Одна пирамида с двумя основаниями.', topic: 'volumes', level: 'exam', methods: ['volume', 'synthetic', 'coordinate'] }),
  exercise(triPrism, { id: 'school-prism3-distance-side-face', title: 'расстояние до боковой грани', kind: 'distance-point-plane', slots: { point: ['C'], plane: ['A', 'B', 'B1'] }, value: '3*√3', reason: 'Altitude from C to AB in the equilateral base is also perpendicular to the vertical face.', focus: 'Перпендикуляр к двум пересекающимся прямым.', topic: 'projections', level: 'foundation', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(triPrism, { id: 'school-prism3-tetrahedron-third', title: 'пирамида внутри призмы', kind: 'tetrahedron-volume', slots: { tetra: ['A', 'B', 'C', 'A1'] }, value: '24*√3', reason: 'Base area9sqrt(3), height8; one third of prism volume.', focus: 'Сравнение объёмов призмы и пирамиды.', topic: 'volumes', level: 'foundation' }),
  exercise(triPrism, { id: 'school-prism3-triangle-two-top-vertices', title: 'треугольник с двумя верхними вершинами', kind: 'triangle-area', slots: { tri: ['A', 'B1', 'C1'] }, value: '3*√91', reason: 'Sides10,10,6 give altitude sqrt(100-9) and area3sqrt(91).', focus: 'Равнобедренный треугольник вне грани многогранника.', topic: 'areas' }),
  exercise(triPrism, { id: 'school-prism3-quarter-edge', title: 'точка на четверти бокового ребра', kind: 'angle-line-plane', extras: [ratio('M', 'C', 'C1', '1', '3')], slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, value: '1/√10', reason: 'CM=2, AC=6; sine=2/sqrt(40).', focus: 'Отношение частей ребра в вычислении угла.', topic: 'similarity' }),

  // Different chords in a regular hexagon lead to different plane triangles.
  exercise(hexPrism, { id: 'school-prism6-three-perpendiculars', title: 'диагональ и перпендикулярная проекция', kind: 'angle-lines', slots: { l1: ['A', 'C1'], l2: ['A', 'F'] }, value: '0', reason: 'AC is perpendicular to AF in a regular hexagon; AF is also perpendicular to CC1.', focus: 'Теорема о трёх перпендикулярах для угла между прямыми.', topic: 'projections', level: 'foundation' }),
  exercise(hexPrism, { id: 'school-prism6-triangle-altitude', title: 'расстояние до наклонной диагонали', kind: 'distance-point-line', slots: { point: ['A'], line: ['C', 'F1'] }, value: '20*√219/73', reason: 'AC=4sqrt(3), AF1=5 and AC perpendicular AF1; altitude=20sqrt(3)/sqrt(73).', focus: 'Площадь прямоугольного треугольника в пространстве.', topic: 'areas', level: 'exam' }),
  exercise(hexPrism, { id: 'school-prism6-alternate-vertices-area', title: 'треугольник над чередующимися вершинами', kind: 'triangle-area', slots: { tri: ['A', 'C', 'E1'] }, value: '6*√15', reason: 'AC=4sqrt(3); AE1=CE1=sqrt(57); altitude to AC=sqrt(45).', focus: 'Хорды правильного шестиугольника и формула площади.', topic: 'areas' }),
  exercise(hexPrism, { id: 'school-prism6-alternate-base-volume', title: 'пирамида на большом треугольнике основания', kind: 'tetrahedron-volume', slots: { tetra: ['A', 'C', 'E', 'A1'] }, value: '12*√3', reason: 'ACE is equilateral with side4sqrt(3), area12sqrt(3); height3.', focus: 'Площадь треугольника из трёх вершин шестиугольника.', topic: 'volumes' }),
  exercise(hexPrism, { id: 'school-prism6-long-diagonal-section', title: 'сечение через большую диагональ', kind: 'section', slots: { plane: ['A', 'D', 'A1'] }, value: '24', reason: 'AD=8, height3; the section is an8-by3 rectangle.', focus: 'Центральное диагональное сечение правильной призмы.', topic: 'sections' }),
  exercise(hexPrism, { id: 'school-prism6-short-diagonal-section', title: 'сечение, отсекающее треугольную призму', kind: 'section', slots: { plane: ['A', 'C', 'A1'] }, value: '12*√3', reason: 'AC=4sqrt(3), height3; the vertical section is rectangular.', focus: 'Сечение через короткую диагональ основания.', topic: 'sections' }),
  exercise(hexPrism, { id: 'school-prism6-ratio-diagonal', title: 'точка на трети дальнего ребра', kind: 'angle-line-plane', extras: [ratio('M', 'D', 'D1', '1', '2')], slots: { line: ['A', 'M'], plane: ['A', 'B', 'C'] }, value: '1/√65', reason: 'AD=8, DM=1; sine=1/sqrt(65).', focus: 'Длинная диагональ основания и отношение частей ребра.', topic: 'similarity' }),

  // A square pyramid separates its edge, apothem, and axial section.
  exercise(squarePyramid, { id: 'school-pyramid4-edge-base', title: 'боковое ребро и основание', kind: 'angle-line-plane', slots: { line: ['S', 'A'], plane: ['A', 'B', 'C'] }, value: '2*√34/17', reason: 'Circumradius of base=3sqrt(2), height4; lateral edge=sqrt(34), sine4/sqrt(34).', focus: 'Проекция бокового ребра и радиус описанной окружности основания.', topic: 'projections' }),
  exercise(squarePyramid, { id: 'school-pyramid4-base-dihedral', title: 'двугранный угол при основании', kind: 'dihedral-edge', slots: { edge: ['A', 'B'], p1: ['C'], p2: ['S'] }, value: '3/5', reason: 'Base inradius3 and height4 give apothem5; cosine of the linear angle=3/5.', focus: 'Апофема и линейный угол двугранного угла.', topic: 'linear-angle' }),
  exercise(squarePyramid, { id: 'school-pyramid4-opposite-lateral-lines', title: 'прямые противоположных боковых рёбер', kind: 'angle-lines', slots: { l1: ['S', 'A'], l2: ['S', 'C'] }, value: '1/17', reason: 'SA²=SC²=34, AC²=72; cosine of ASC=-1/17, acute line angle uses1/17.', focus: 'Отличие угла треугольника от угла между прямыми.', topic: 'cosine-rule', level: 'exam' }),
  exercise(squarePyramid, { id: 'school-pyramid4-centre-face-distance', title: 'центр основания и боковая грань', kind: 'distance-point-plane', extras: [midpoint('O', 'A', 'C')], slots: { point: ['O'], plane: ['S', 'A', 'B'] }, value: '12/5', reason: 'Right triangle SOM has legs4 and3, hypotenuse5; distance to SM=12/5.', focus: 'Расстояние до боковой грани в осевом сечении.', topic: 'projections', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(squarePyramid, { id: 'school-pyramid4-far-vertex-face-distance', title: 'вершина основания и дальняя боковая грань', kind: 'distance-point-plane', slots: { point: ['C'], plane: ['S', 'A', 'B'] }, value: '24/5', reason: 'V(CSAB)=24; S(SAB)=15; d=3*24/15.', focus: 'Метод объёмов без построения основания перпендикуляра.', topic: 'volumes', level: 'exam', methods: ['volume', 'synthetic', 'coordinate'] }),
  exercise(squarePyramid, { id: 'school-pyramid4-apothem-distance', title: 'расстояние от вершины до ребра основания', kind: 'distance-point-line', slots: { point: ['S'], line: ['A', 'B'] }, value: '5', reason: 'The apothem is sqrt(4²+3²)=5.', focus: 'Апофема правильной пирамиды.', topic: 'right-triangles', level: 'foundation' }),
  exercise(squarePyramid, { id: 'school-pyramid4-diagonal-triangle', title: 'площадь диагонального треугольника', kind: 'triangle-area', slots: { tri: ['S', 'A', 'C'] }, value: '12*√2', reason: 'AC=6sqrt(2); height from S to AC=4; area=12sqrt(2).', focus: 'Высота пирамиды в диагональном сечении.', topic: 'areas', level: 'foundation' }),
  exercise(squarePyramid, { id: 'school-pyramid4-half-base-tetrahedron', title: 'пирамида над половиной квадрата', kind: 'tetrahedron-volume', slots: { tetra: ['S', 'A', 'B', 'C'] }, value: '24', reason: 'S(ABC)=18; height4; V=18*4/3.', focus: 'Общее значение высоты при разбиении основания.', topic: 'volumes', level: 'foundation' }),
  exercise(squarePyramid, { id: 'school-pyramid4-parallel-midsection', title: 'сечение через середины боковых рёбер', kind: 'section', extras: [midpoint('M', 'S', 'A'), midpoint('N', 'S', 'B'), midpoint('K', 'S', 'C')], slots: { plane: ['M', 'N', 'K'] }, value: '9', reason: 'The section is a square similar to the base with ratio1/2; area36/4.', focus: 'Подобие сечения и основания; квадрат коэффициента подобия.', topic: 'similarity' }),
  exercise(squarePyramid, { id: 'school-pyramid4-trapezoid-section', title: 'сечение через ребро и середину бокового ребра', kind: 'section', extras: [midpoint('M', 'S', 'C')], slots: { plane: ['A', 'B', 'M'] }, value: '9*√97/4', reason: 'Section ABMN is a trapezoid with bases6,3 and altitude sqrt((9/2)²+2²)=sqrt(97)/2.', focus: 'Параллельные следы сечения и высота трапеции.', topic: 'sections', level: 'exam' }),
  exercise(squarePyramid, { id: 'school-pyramid4-edge-height-ratio', title: 'высота точки на боковом ребре', kind: 'distance-point-plane', extras: [ratio('M', 'S', 'B', '1', '2')], slots: { point: ['M'], plane: ['A', 'B', 'C'] }, value: '8/3', reason: 'SM/SB=1/3, so the remaining height is(2/3)*4.', focus: 'Подобие треугольников для расстояния до основания.', topic: 'similarity', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(squarePyramid, { id: 'school-pyramid4-unequal-edge-ratios', title: 'тетраэдр с разными долями трёх рёбер', kind: 'tetrahedron-volume', extras: [midpoint('M', 'S', 'A'), ratio('N', 'S', 'B', '1', '2'), ratio('K', 'S', 'C', '2', '1')], slots: { tetra: ['S', 'M', 'N', 'K'] }, value: '8/3', reason: 'V(SABC)=24; successive common-altitude ratios give24*(1/2)*(1/3)*(2/3)=8/3.', focus: 'Отношения объёмов при изменении трёх рёбер; подобия тел здесь нет.', topic: 'volumes', level: 'exam' }),

  exercise(triPyramid, { id: 'school-pyramid3-base-dihedral', title: 'двугранный угол с треугольным основанием', kind: 'dihedral-edge', slots: { edge: ['A', 'B'], p1: ['C'], p2: ['S'] }, value: '1/√13', reason: 'Base inradius=sqrt(3), apothem=sqrt(39); cosine=1/sqrt(13).', focus: 'Центр равностороннего основания и апофема.', topic: 'linear-angle' }),
  exercise(triPyramid, { id: 'school-pyramid3-vertex-face-distance', title: 'расстояние до противоположной грани', kind: 'distance-point-plane', slots: { point: ['A'], plane: ['S', 'B', 'C'] }, value: '18/√13', reason: 'V(SABC)=18sqrt(3), S(SBC)=3sqrt(39); d=3V/S=18/sqrt(13).', focus: 'Смена основания треугольной пирамиды.', topic: 'volumes', level: 'exam', methods: ['volume', 'synthetic', 'coordinate'] }),
  exercise(triPyramid, { id: 'school-pyramid3-skew-opposite-edges', title: 'скрещивающиеся рёбра', kind: 'distance-skew-lines', slots: { l1: ['A', 'B'], l2: ['C', 'S'] }, value: '9/2', reason: 'AB is perpendicular to median plane CSM. MC=3sqrt(3), altitude6, CS=4sqrt(3); distance=2S(MCS)/CS=9/2.', focus: 'Общий перпендикуляр в плоскости симметрии.', topic: 'projections', level: 'exam', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(hexPyramid, { id: 'school-pyramid6-axial-triangle', title: 'осевое треугольное сечение', kind: 'triangle-area', slots: { tri: ['S', 'A', 'D'] }, value: '12', reason: 'AD=8, height3; area=8*3/2.', focus: 'Большая диагональ шестиугольного основания.', topic: 'areas', level: 'foundation' }),
  exercise(hexPyramid, { id: 'school-pyramid6-centre-side-face', title: 'центр основания и боковая плоскость', kind: 'distance-point-plane', extras: [midpoint('O', 'A', 'D')], slots: { point: ['O'], plane: ['S', 'A', 'B'] }, value: '6/√7', reason: 'Inradius=2sqrt(3), height3, apothem=sqrt(21); right-triangle altitude=6/sqrt(7).', focus: 'Радиус вписанной окружности основания и расстояние до грани.', topic: 'projections', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(hexPyramid, { id: 'school-pyramid6-parallel-section', title: 'шестиугольник через середины боковых рёбер', kind: 'section', extras: [midpoint('M', 'S', 'A'), midpoint('N', 'S', 'B'), midpoint('K', 'S', 'C')], slots: { plane: ['M', 'N', 'K'] }, value: '6*√3', reason: 'Base area24sqrt(3), section similarity ratio1/2, so area6sqrt(3).', focus: 'Параллельное сечение и отношение площадей.', topic: 'similarity' }),

  // Symmetry and ratios of a regular tetrahedron.
  exercise(tetrahedron, { id: 'school-tetrahedron-opposite-edge-angle', title: 'угол между противоположными рёбрами', kind: 'angle-lines', slots: { l1: ['A', 'B'], l2: ['C', 'D'] }, value: '0', reason: 'The line joining midpoints of AC and BC is parallel AB; the isosceles-face symmetry yields perpendicular opposite edges.', focus: 'Симметрия правильного тетраэдра.', topic: 'projections' }),
  exercise(tetrahedron, { id: 'school-tetrahedron-face-median', title: 'медиана грани и её сторона', kind: 'angle-lines', extras: [midpoint('M', 'B', 'C')], slots: { l1: ['A', 'M'], l2: ['A', 'B'] }, value: '√3/2', reason: 'A median of an equilateral face bisects its60-degree angle.', focus: 'Высота, медиана и биссектриса равностороннего треугольника.', topic: 'right-triangles', level: 'foundation' }),
  exercise(tetrahedron, { id: 'school-tetrahedron-height', title: 'высота правильного тетраэдра', kind: 'distance-point-plane', slots: { point: ['D'], plane: ['A', 'B', 'C'] }, value: '2*√6', reason: 'Base circumradius=2sqrt(3); height²=6²-12=24.', focus: 'Центр основания и теорема Пифагора.', topic: 'projections', methods: ['synthetic', 'coordinate'] }),
  exercise(tetrahedron, { id: 'school-tetrahedron-half-edge-height', title: 'середина ребра и противоположная грань', kind: 'distance-point-plane', extras: [midpoint('M', 'A', 'D')], slots: { point: ['M'], plane: ['A', 'B', 'C'] }, value: '√6', reason: 'The midpoint height is half of the full altitude2sqrt(6).', focus: 'Подобие прямоугольных треугольников.', topic: 'similarity', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(tetrahedron, { id: 'school-tetrahedron-skew-distance', title: 'расстояние между противоположными рёбрами', kind: 'distance-skew-lines', slots: { l1: ['A', 'B'], l2: ['C', 'D'] }, value: '3*√2', reason: 'Their midpoint connector is the common perpendicular; length²=(3sqrt(3))²-3²=18.', focus: 'Общий перпендикуляр между серединами рёбер.', topic: 'projections', level: 'exam', methods: ['synthetic', 'volume', 'coordinate'] }),
  exercise(tetrahedron, { id: 'school-tetrahedron-midpoint-face-area', title: 'треугольник из середин трёх рёбер', kind: 'triangle-area', extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'A', 'D')], slots: { tri: ['M', 'N', 'K'] }, value: '9*√3/4', reason: 'Every side is3 by the midsegment theorem; equilateral area9sqrt(3)/4.', focus: 'Три средние линии и площадь равностороннего треугольника.', topic: 'similarity' }),
  exercise(tetrahedron, { id: 'school-tetrahedron-similar-volume', title: 'малый тетраэдр у вершины', kind: 'tetrahedron-volume', extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'A', 'D')], slots: { tetra: ['A', 'M', 'N', 'K'] }, value: '9*√2/4', reason: 'Original volume=18sqrt(2); similarity ratio1/2 gives volume ratio1/8.', focus: 'Куб коэффициента подобия в отношении объёмов.', topic: 'similarity' }),
  exercise(tetrahedron, { id: 'school-tetrahedron-midpoint-square-section', title: 'четырёхугольное сечение через середины', kind: 'section', extras: [midpoint('M', 'A', 'B'), midpoint('N', 'A', 'C'), midpoint('K', 'C', 'D')], slots: { plane: ['M', 'N', 'K'] }, value: '9', reason: 'The fourth midpoint lies on BD; all sides3, adjacent sides parallel to perpendicular opposite edges, so the section is a square.', focus: 'Средние линии, параллелограмм и прямой угол в сечении.', topic: 'sections', level: 'exam' }),
  exercise(tetrahedron, { id: 'school-tetrahedron-median-plane-area', title: 'треугольник в плоскости симметрии', kind: 'triangle-area', extras: [midpoint('M', 'B', 'C')], slots: { tri: ['A', 'M', 'D'] }, value: '9*√2', reason: 'AM=DM=3sqrt(3), AD=6; altitude to AD=sqrt(27-9)=3sqrt(2).', focus: 'Медианы двух граней и площадь равнобедренного треугольника.', topic: 'areas' }),

  // Internal dihedral angles need their half-planes, not just an acute plane angle.
  exercise(octahedron, { id: 'school-octahedron-obtuse-dihedral', title: 'тупой внутренний двугранный угол', kind: 'dihedral-edge', slots: { edge: ['A', 'B'], p1: ['S'], p2: ['S1'] }, value: '-1/3', reason: 'With M midpoint AB, MS=MS1=2sqrt(3) and SS1=4sqrt(2); cosine rule gives(12+12-32)/24=-1/3.', focus: 'Теорема косинусов для внутреннего двугранного угла.', topic: 'linear-angle', level: 'exam' }),
  exercise(octahedron, { id: 'school-octahedron-equatorial-section', title: 'сечение через четыре вершины', kind: 'section', slots: { plane: ['A', 'B', 'C'] }, value: '16', reason: 'The equatorial section is the square ABCD of side4.', focus: 'Сечение через вершины без новых точек пересечения.', topic: 'sections', level: 'foundation' }),
  exercise(octahedron, { id: 'school-octahedron-quarter-volume', title: 'тетраэдр в половине октаэдра', kind: 'tetrahedron-volume', slots: { tetra: ['S', 'A', 'B', 'C'] }, value: '16*√2/3', reason: 'S(ABC)=8, pyramid height=2sqrt(2), volume16sqrt(2)/3.', focus: 'Разбиение октаэдра на пирамиды и тетраэдры.', topic: 'volumes' }),
  exercise(octahedron, { id: 'school-octahedron-axial-triangle', title: 'треугольник через противоположные вершины', kind: 'triangle-area', slots: { tri: ['S', 'A', 'S1'] }, value: '8', reason: 'SA=AS1=4, SS1=4sqrt(2), so the triangle is right at A and area8.', focus: 'Обратная теорема Пифагора в пространственном треугольнике.', topic: 'right-triangles' }),
  // A total surface asks nothing of the prism or pyramid reading the octahedron has no
  // room for: eight equal equilateral faces are the figure's own definition.
  exercise(octahedron, { id: 'school-octahedron-surface-area', title: 'площадь полной поверхности', kind: 'solid-surface-area', slots: {}, value: '32*√3', reason: 'Eight equilateral faces of edge4; S=8*(sqrt(3)/4)*16=32sqrt(3).', focus: 'Равные равносторонние грани правильного многогранника.', topic: 'areas', level: 'foundation' }),
];
