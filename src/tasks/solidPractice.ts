/** Exercises whose answers follow from independent elementary area and volume identities. */
import { tr } from '../i18n/messages';
import { exactValue, lengthAnswer, piAnswer, piValue } from '../math/format';
import { parseExact } from '../math/parse';
import type { LibraryExtraPoint, LibraryTask } from './library';

const elementary = ['synthetic', 'coordinate'] as const;
const expected = (symbol: 'S' | 'V', coefficient: string, circular = false): string => {
  const value = exactValue(parseExact(coefficient));
  return `${symbol} = ${circular ? piAnswer(piValue(value)) : lengthAnswer(value)}`;
};
const rim = (name: string, angle: string): LibraryExtraPoint => ({
  name, def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle },
});
const level = (name: string, angle: string): LibraryExtraPoint => ({
  name, def: { kind: 'side-angle', bodyId: 'body-1', angle, t: '1/2' },
});
const latitude = (name: string, longitude: string, latitude: string): LibraryExtraPoint => ({
  name, def: { kind: 'sphere-angle', bodyId: 'body-1', longitude, latitude },
});

function teachingFocus(task: LibraryTask): string {
  if (task.template.id === 'trapezoid-prism') return tr('Найдите высоту равнобедренной трапеции по теореме Пифагора, затем площадь основания и объём прямой призмы.', [], 'ru');
  if (task.template.id === 'octahedron') return tr('Разложите октаэдр на две равные квадратные пирамиды и найдите их высоты.', [], 'ru');
  if (task.kind === 'section') {
    if (task.template.id === 'sphere') return tr('Определите расстояние от центра шара до плоскости и найдите радиус сечения по теореме Пифагора.', [], 'ru');
    if (task.id === 'school-cone-half-height-section') return tr('Используйте подобие осевых треугольников для радиуса сечения на половине высоты.', [], 'ru');
    return tr('Распознайте осевое сечение и выразите его площадь через размеры тела.', [], 'ru');
  }
  if (['cylinder', 'cone', 'sphere'].includes(task.template.id)) return tr('Подставьте заданные размеры в формулу объёма или площади поверхности тела, сохраняя точное значение с π.', [], 'ru');
  if (task.kind === 'solid-surface-area') return tr('Найдите площадь правильного основания и сложите площади двух оснований и боковых граней.', [], 'ru');
  if (task.template.id === 'general-triangular-pyramid') return tr('Найдите площадь прямоугольного треугольника в основании; положение основания высоты не меняет формулу объёма пирамиды.', [], 'ru');
  return tr('Выведите площадь правильного основания через апофему и используйте высоту для вычисления объёма.', [], 'ru');
}

const EXERCISES: LibraryTask[] = [
  {
    id: 'school-trapezoid-prism-volume', title: tr('Призма с трапецией в основании: объём по боковой стороне', [], 'ru'),
    statement: tr('В прямой призме {figure} основание — равнобедренная трапеция {face:A,B,C,D}, в которой {line:A,B} ∥ {line:C,D}, {line:A,B} = {param:a}, {line:C,D} = {param:b}, {line:A,D} = {line:B,C} = {param:l}. Высота призмы равна {param:h}. Найдите объём призмы.', [], 'ru'),
    template: { id: 'trapezoid-prism', params: { baseGiven: 'leg', a: '8', b: '2', l: '5', h: '6' } },
    kind: 'solid-volume', slots: {}, methods: ['synthetic', 'coordinate'], expected: expected('V', '120'), topic: 'volumes',
    oracleReason: 'The leg projects onto (8-2)/2=3; the trapezoid height is sqrt(5²-3²)=4. Its area is (8+2)·4/2=20, and the right prism volume is 20·6=120.',
  },
  {
    id: 'school-prism8-volume', title: tr('Восьмиугольная призма: объём', [], 'ru'),
    statement: tr('В правильной восьмиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите объём призмы.', [], 'ru'),
    template: { id: 'prism', params: { n: '8', a: '2', h: '3' } }, kind: 'solid-volume', slots: {},
    methods: [...elementary], expected: expected('V', '24+24√2'), topic: 'volumes',
    oracleReason: 'A regular octagon of side a has area 2(1+sqrt(2))a²; multiply by height 3.',
  },
  {
    id: 'school-prism8-surface', title: tr('Восьмиугольная призма: полная поверхность', [], 'ru'),
    statement: tr('В правильной восьмиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите площадь полной поверхности призмы.', [], 'ru'),
    template: { id: 'prism', params: { n: '8', a: '2', h: '3' } }, kind: 'solid-surface-area', slots: {},
    methods: [...elementary], expected: expected('S', '64+16√2'), topic: 'areas',
    oracleReason: 'Two octagonal bases have area 16(1+sqrt(2)); eight lateral rectangles have total area 48.',
  },
  {
    id: 'school-prism12-volume', title: tr('Двенадцатиугольная призма: объём', [], 'ru'),
    statement: tr('В правильной двенадцатиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите объём призмы.', [], 'ru'),
    template: { id: 'prism', params: { n: '12', a: '2', h: '3' } }, kind: 'solid-volume', slots: {},
    methods: [...elementary], expected: expected('V', '72+36√3'), topic: 'volumes',
    oracleReason: 'A regular dodecagon of side a has area 3(2+sqrt(3))a²; multiply by height 3.',
  },
  {
    id: 'school-prism12-surface', title: tr('Двенадцатиугольная призма: полная поверхность', [], 'ru'),
    statement: tr('В правильной двенадцатиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите площадь полной поверхности призмы.', [], 'ru'),
    template: { id: 'prism', params: { n: '12', a: '2', h: '3' } }, kind: 'solid-surface-area', slots: {},
    methods: [...elementary], expected: expected('S', '120+24√3'), topic: 'areas',
    oracleReason: 'Twice the dodecagon area 24+12sqrt(3), plus perimeter 24 times height 3.',
  },
  {
    id: 'school-pyramid8-volume', title: tr('Восьмиугольная пирамида: объём', [], 'ru'),
    statement: tr('В правильной восьмиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите объём пирамиды.', [], 'ru'),
    template: { id: 'pyramid', params: { n: '8', a: '2', h: '3' } }, kind: 'solid-volume', slots: {},
    methods: [...elementary], expected: expected('V', '8+8√2'), topic: 'volumes',
    oracleReason: 'The octagonal base area is 8(1+sqrt(2)); height 3 cancels the factor one third.',
  },
  {
    id: 'school-pyramid12-volume', title: tr('Двенадцатиугольная пирамида: объём', [], 'ru'),
    statement: tr('В правильной двенадцатиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите объём пирамиды.', [], 'ru'),
    template: { id: 'pyramid', params: { n: '12', a: '2', h: '3' } }, kind: 'solid-volume', slots: {},
    methods: [...elementary], expected: expected('V', '24+12√3'), topic: 'volumes',
    oracleReason: 'The dodecagonal base area is 24+12sqrt(3); height 3 cancels the factor one third.',
  },
  {
    id: 'school-pyramid12-axial-section', title: tr('Двенадцатиугольная пирамида: осевое сечение', [], 'ru'),
    statement: tr('В правильной двенадцатиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите площадь сечения плоскостью {field:plane}.', [], 'ru'),
    template: { id: 'pyramid', params: { n: '12', a: '2', h: '3' } }, kind: 'section', slots: { plane: ['S', 'A', 'G'] },
    methods: [...elementary], expected: expected('S', '3√2+3√6'), topic: 'sections',
    oracleReason: 'AG is a diameter of length 2(sqrt(6)+sqrt(2)); the section altitude is 3.',
  },
  {
    id: 'school-general-triangular-pyramid-volume', title: tr('Треугольная пирамида: объём по основанию и высоте', [], 'ru'),
    statement: tr('В пирамиде {figure} стороны основания {line:A,B} = {param:a}, {line:A,C} = {param:b}, {given:angle}, высота равна {param:h}, {given:foot}. Найдите объём пирамиды.', [], 'ru'),
    template: { id: 'general-triangular-pyramid', params: { a: '3', b: '4', angle: '90', h: '6', foot: 'centroid' } },
    kind: 'solid-volume', slots: {}, expected: expected('V', '12'), topic: 'volumes',
    oracleReason: 'The right triangular base has area 3·4/2=6; volume is 6·6/3=12 regardless of the apex foot.',
  },
  {
    id: 'school-octahedron-volume', title: tr('Октаэдр: объём двух пирамид', [], 'ru'),
    statement: tr('В правильном октаэдре {figure} все рёбра равны {param:a}. Найдите объём октаэдра.', [], 'ru'),
    template: { id: 'octahedron', params: { a: '3' } }, kind: 'solid-volume', slots: {},
    methods: [...elementary], expected: expected('V', '9√2'), topic: 'volumes',
    oracleReason: 'Two square pyramids of base area 9 and height 3/sqrt(2) give 9sqrt(2).',
  },
  {
    id: 'school-cylinder-surface', title: tr('Цилиндр: полная поверхность', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите площадь его полной поверхности.', [], 'ru'),
    template: { id: 'cylinder', params: { r: '3', h: '4' } }, kind: 'solid-surface-area', slots: { body: ['body-1'] },
    expected: expected('S', '42', true), topic: 'round-solids',
    oracleReason: '2πr²+2πrh = 18π+24π.',
  },
  {
    id: 'school-cone-volume', title: tr('Конус: объём', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите его объём.', [], 'ru'),
    template: { id: 'cone', params: { r: '3', h: '4' } }, kind: 'solid-volume', slots: { body: ['body-1'] },
    expected: expected('V', '12', true), topic: 'round-solids',
    oracleReason: 'πr²h/3 = π·9·4/3.',
  },
  {
    id: 'school-sphere-surface', title: tr('Шар: площадь сферы', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите площадь его поверхности.', [], 'ru'),
    template: { id: 'sphere', params: { r: '3' } }, kind: 'solid-surface-area', slots: { body: ['body-1'] },
    expected: expected('S', '36', true), topic: 'round-solids',
    oracleReason: '4πr² = 36π.',
  },
  {
    id: 'school-cylinder-axial-section', title: tr('Цилиндр: осевое сечение', [], 'ru'),
    statement: tr('Дан {body:body-1}. Точка {point:M} лежит на окружности нижнего основания. Найдите площадь сечения плоскостью {field:plane}, проходящей через ось цилиндра.', [], 'ru'),
    template: { id: 'cylinder', params: { r: '3', h: '4' } }, extras: [rim('M', '0')],
    kind: 'section', slots: { target: ['body-1'], plane: ['O', 'O1', 'M'] },
    expected: expected('S', '24'), topic: 'round-solids', oracleReason: 'An axial rectangle has sides 2r=6 and h=4.',
  },
  {
    id: 'school-cone-axial-section', title: tr('Конус: осевое сечение', [], 'ru'),
    statement: tr('Дан {body:body-1}. Точка {point:M} лежит на окружности основания. Найдите площадь сечения плоскостью {field:plane}, проходящей через ось конуса.', [], 'ru'),
    template: { id: 'cone', params: { r: '3', h: '4' } }, extras: [rim('M', '0')],
    kind: 'section', slots: { target: ['body-1'], plane: ['O', 'S', 'M'] },
    expected: expected('S', '12'), topic: 'round-solids', oracleReason: 'The axial triangle has base 2r=6 and altitude h=4.',
  },
  {
    id: 'school-cone-half-height-section', title: tr('Конус: сечение через середины образующих', [], 'ru'),
    statement: tr('Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} — середины трёх различных образующих. Найдите площадь сечения плоскостью {field:plane}.', [], 'ru'),
    template: { id: 'cone', params: { r: '4', h: '6' } }, extras: [level('M', '0'), level('N', '90'), level('K', '180')],
    kind: 'section', slots: { target: ['body-1'], plane: ['M', 'N', 'K'] },
    expected: expected('S', '4', true), topic: 'round-solids', oracleReason: 'Similarity halves the radius, so the circular area is π·2².',
  },
  {
    id: 'school-sphere-great-section', title: tr('Шар: большой круг', [], 'ru'),
    statement: tr('Дан {body:body-1}. Точки {point:M} и {point:N} лежат на сфере, радиусы {line:O,M} и {line:O,N} перпендикулярны. Найдите площадь сечения плоскостью {field:plane}.', [], 'ru'),
    template: { id: 'sphere', params: { r: '3' } }, extras: [latitude('M', '0', '0'), latitude('N', '90', '0')],
    kind: 'section', slots: { target: ['body-1'], plane: ['O', 'M', 'N'] },
    expected: expected('S', '9', true), topic: 'round-solids', oracleReason: 'A plane through the centre cuts a disk of the sphere radius 3.',
  },
  {
    id: 'school-sphere-latitude-section', title: tr('Шар: сечение на широте 30°', [], 'ru'),
    statement: tr('Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} лежат на сфере на широте 30°, их долготы равны соответственно 0°, 90° и 180°. Найдите площадь сечения плоскостью {field:plane}.', [], 'ru'),
    template: { id: 'sphere', params: { r: '4' } }, extras: [latitude('M', '0', '30'), latitude('N', '90', '30'), latitude('K', '180', '30')],
    kind: 'section', slots: { target: ['body-1'], plane: ['M', 'N', 'K'] },
    expected: expected('S', '12', true), topic: 'round-solids', oracleReason: 'The centre is at distance r sin30°=2 from the plane; squared section radius is 16−4=12.',
  },
];

export const SOLID_PRACTICE: LibraryTask[] = EXERCISES.map((task): LibraryTask => ({
  ...task, method: task.methods?.[0] ?? 'coordinate', methods: task.methods ?? ['coordinate'],
  sourceFamily: 'platform-school', level: 'standard', focus: teachingFocus(task),
}));
