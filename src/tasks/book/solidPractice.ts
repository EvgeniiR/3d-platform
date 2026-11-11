/** Exercises whose answers follow from independent elementary area and volume identities. */
import { tr } from '../../i18n/messages';
import { exactValue, lengthAnswer, piAnswer, piValue } from '../../math/format';
import { parseExact } from '../../math/parse';
import { isRoundTemplate } from '../../model/templates';
import type { LibraryExtraPoint, LibraryTask } from '../library';
import { PRACTICE, type BookEntry } from './entry';

const elementary = ['synthetic', 'coordinate'] as const;
const expected = (symbol: 'S' | 'V', coefficient: string, circular = false): string => {
  const value = exactValue(parseExact(coefficient));
  return `${symbol} = ${circular ? piAnswer(piValue(value)) : lengthAnswer(value)}`;
};
const rim = (name: string, angle: string): LibraryExtraPoint => ({
  name,
  def: { kind: 'rim-angle', bodyId: 'body-1', cap: 'base', angle },
});
const level = (name: string, angle: string): LibraryExtraPoint => ({
  name,
  def: { kind: 'side-angle', bodyId: 'body-1', angle, t: '1/2' },
});
const latitude = (name: string, longitude: string, latitude: string): LibraryExtraPoint => ({
  name,
  def: { kind: 'sphere-angle', bodyId: 'body-1', longitude, latitude },
});

function teachingFocus(task: BookEntry): string {
  if (task.template.id === 'trapezoid-prism')
    return tr('Найдите высоту равнобедренной трапеции по теореме Пифагора, затем площадь основания и объём прямой призмы.', [], 'ru');
  if (task.template.id === 'octahedron')
    return tr('Разбейте октаэдр на две равные правильные четырёхугольные пирамиды и найдите их высоты.', [], 'ru');
  if (task.kind === 'section') {
    if (task.template.id === 'sphere')
      return tr('Определите расстояние от центра шара до плоскости и найдите радиус сечения по теореме Пифагора.', [], 'ru');
    if (task.id === 'school-cone-half-height-section')
      return tr('Используйте подобие осевых треугольников для радиуса сечения на половине высоты.', [], 'ru');
    return tr('Распознайте осевое сечение и выразите его площадь через размеры тела.', [], 'ru');
  }
  if (task.template.id === 'frustum-cone' && task.kind === 'solid-surface-area')
    return tr('Найдите образующую усечённого конуса по теореме Пифагора и сложите площади двух оснований и боковой поверхности.', [], 'ru');
  if (task.template.id === 'frustum-cone')
    return tr('Найдите объём как разность объёмов двух подобных конусов или по формуле объёма усечённого конуса.', [], 'ru');
  if (task.template.id === 'frustum-pyramid')
    return tr('Найдите площади квадратов в основаниях и подставьте их в формулу объёма усечённой пирамиды.', [], 'ru');
  if (isRoundTemplate(task.template.id))
    return tr('Подставьте заданные размеры в формулу объёма или площади поверхности тела, сохраняя точное значение с π.', [], 'ru');
  if (task.kind === 'solid-surface-area')
    return tr('Найдите площадь правильного основания и сложите площади двух оснований и боковых граней.', [], 'ru');
  if (task.template.id === 'general-triangular-pyramid')
    return tr(
      'Найдите площадь прямоугольного треугольника в основании; положение основания высоты не меняет формулу объёма пирамиды.',
      [],
      'ru',
    );
  return tr('Выведите площадь правильного основания через апофему и используйте высоту для вычисления объёма.', [], 'ru');
}

const EXERCISES: BookEntry[] = [
  {
    id: 'school-trapezoid-prism-volume',
    title: tr('Призма с трапецией в основании: объём по боковой стороне', [], 'ru'),
    statement: tr(
      'В прямой призме {figure} основание — равнобедренная трапеция {face:A,B,C,D}, в которой {line:A,B} ∥ {line:C,D}, {line:A,B} = {param:a}, {line:C,D} = {param:b}, {line:A,D} = {line:B,C} = {param:l}. Высота призмы равна {param:h}. Найдите объём призмы.',
      [],
      'ru',
    ),
    template: { id: 'trapezoid-prism', params: { baseGiven: 'leg', a: '8', b: '2', l: '5', h: '6' } },
    kind: 'solid-volume',
    slots: {},
    method: 'coordinate',
    methods: ['coordinate'],
    expected: expected('V', '120'),
    topic: 'volumes',
  },
  {
    id: 'school-prism8-volume',
    title: tr('Восьмиугольная призма: объём', [], 'ru'),
    statement: tr(
      'В правильной восьмиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите объём призмы.',
      [],
      'ru',
    ),
    template: { id: 'prism', params: { n: '8', a: '2', h: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: [...elementary],
    expected: expected('V', '24+24√2'),
    topic: 'volumes',
  },
  {
    id: 'school-prism8-surface',
    title: tr('Восьмиугольная призма: площадь полной поверхности', [], 'ru'),
    statement: tr(
      'В правильной восьмиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите площадь полной поверхности призмы.',
      [],
      'ru',
    ),
    template: { id: 'prism', params: { n: '8', a: '2', h: '3' } },
    kind: 'solid-surface-area',
    slots: {},
    methods: [...elementary],
    expected: expected('S', '64+16√2'),
    topic: 'areas',
  },
  {
    id: 'school-prism12-volume',
    title: tr('Двенадцатиугольная призма: объём', [], 'ru'),
    statement: tr(
      'В правильной двенадцатиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите объём призмы.',
      [],
      'ru',
    ),
    template: { id: 'prism', params: { n: '12', a: '2', h: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: [...elementary],
    expected: expected('V', '72+36√3'),
    topic: 'volumes',
  },
  {
    id: 'school-prism12-surface',
    title: tr('Двенадцатиугольная призма: площадь полной поверхности', [], 'ru'),
    statement: tr(
      'В правильной двенадцатиугольной призме {figure} сторона основания равна {param:a}, боковое ребро — {param:h}. Найдите площадь полной поверхности призмы.',
      [],
      'ru',
    ),
    template: { id: 'prism', params: { n: '12', a: '2', h: '3' } },
    kind: 'solid-surface-area',
    slots: {},
    methods: [...elementary],
    expected: expected('S', '120+24√3'),
    topic: 'areas',
  },
  {
    id: 'school-pyramid8-volume',
    title: tr('Восьмиугольная пирамида: объём', [], 'ru'),
    statement: tr(
      'В правильной восьмиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите объём пирамиды.',
      [],
      'ru',
    ),
    template: { id: 'pyramid', params: { n: '8', a: '2', h: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: [...elementary],
    expected: expected('V', '8+8√2'),
    topic: 'volumes',
  },
  {
    id: 'school-pyramid12-volume',
    title: tr('Двенадцатиугольная пирамида: объём', [], 'ru'),
    statement: tr(
      'В правильной двенадцатиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите объём пирамиды.',
      [],
      'ru',
    ),
    template: { id: 'pyramid', params: { n: '12', a: '2', h: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: [...elementary],
    expected: expected('V', '24+12√3'),
    topic: 'volumes',
  },
  {
    id: 'school-pyramid12-axial-section',
    title: tr('Двенадцатиугольная пирамида: осевое сечение', [], 'ru'),
    statement: tr(
      'В правильной двенадцатиугольной пирамиде {figure} сторона основания равна {param:a}, высота — {param:h}. Найдите площадь сечения плоскостью {field:plane}.',
      [],
      'ru',
    ),
    template: { id: 'pyramid', params: { n: '12', a: '2', h: '3' } },
    kind: 'section',
    slots: { plane: ['S', 'A', 'G'] },
    methods: [...elementary],
    expected: expected('S', '3√2+3√6'),
    topic: 'sections',
  },
  {
    id: 'school-general-triangular-pyramid-volume',
    title: tr('Треугольная пирамида: объём по основанию и высоте', [], 'ru'),
    statement: tr(
      'В пирамиде {figure} стороны основания {line:A,B} = {param:a}, {line:A,C} = {param:b}, {given:angle}, высота равна {param:h}, {given:foot}. Найдите объём пирамиды.',
      [],
      'ru',
    ),
    template: { id: 'general-triangular-pyramid', params: { a: '3', b: '4', angle: '90', h: '6', foot: 'centroid' } },
    kind: 'solid-volume',
    slots: {},
    expected: expected('V', '12'),
    topic: 'volumes',
  },
  {
    id: 'school-octahedron-volume',
    title: tr('Октаэдр: объём двух пирамид', [], 'ru'),
    statement: tr('В правильном октаэдре {figure} все рёбра равны {param:a}. Найдите объём октаэдра.', [], 'ru'),
    template: { id: 'octahedron', params: { a: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: [...elementary],
    expected: expected('V', '9√2'),
    topic: 'volumes',
  },
  {
    id: 'school-cylinder-surface',
    title: tr('Цилиндр: площадь полной поверхности', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите площадь его полной поверхности.', [], 'ru'),
    template: { id: 'cylinder', params: { r: '3', h: '4' } },
    kind: 'solid-surface-area',
    slots: { body: ['body-1'] },
    expected: expected('S', '42', true),
    topic: 'round-solids',
  },
  {
    id: 'school-cone-volume',
    title: tr('Конус: объём', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите его объём.', [], 'ru'),
    template: { id: 'cone', params: { r: '3', h: '4' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: expected('V', '12', true),
    topic: 'round-solids',
  },
  {
    id: 'school-sphere-surface',
    title: tr('Шар: площадь сферы', [], 'ru'),
    statement: tr('Дан {body:body-1}. Найдите площадь его поверхности.', [], 'ru'),
    template: { id: 'sphere', params: { r: '3' } },
    kind: 'solid-surface-area',
    slots: { body: ['body-1'] },
    expected: expected('S', '36', true),
    topic: 'round-solids',
  },
  {
    id: 'school-cylinder-axial-section',
    title: tr('Цилиндр: осевое сечение', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}. Точка {point:M} лежит на окружности нижнего основания. Найдите площадь сечения плоскостью {field:plane}, проходящей через ось цилиндра.',
      [],
      'ru',
    ),
    template: { id: 'cylinder', params: { r: '3', h: '4' } },
    extras: [rim('M', '0')],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['O', 'O1', 'M'] },
    expected: expected('S', '24'),
    topic: 'round-solids',
  },
  {
    id: 'school-cone-axial-section',
    title: tr('Конус: осевое сечение', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}. Точка {point:M} лежит на окружности основания. Найдите площадь сечения плоскостью {field:plane}, проходящей через ось конуса.',
      [],
      'ru',
    ),
    template: { id: 'cone', params: { r: '3', h: '4' } },
    extras: [rim('M', '0')],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['O', 'S', 'M'] },
    expected: expected('S', '12'),
    topic: 'round-solids',
  },
  {
    id: 'school-cone-half-height-section',
    title: tr('Конус: сечение через середины образующих', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} — середины трёх различных образующих. Найдите площадь сечения плоскостью {field:plane}.',
      [],
      'ru',
    ),
    template: { id: 'cone', params: { r: '4', h: '6' } },
    extras: [level('M', '0'), level('N', '90'), level('K', '180')],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['M', 'N', 'K'] },
    expected: expected('S', '4', true),
    topic: 'round-solids',
  },
  {
    id: 'school-sphere-great-section',
    title: tr('Шар: большой круг', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}. Точки {point:M} и {point:N} лежат на сфере, радиусы {line:O,M} и {line:O,N} перпендикулярны. Найдите площадь сечения плоскостью {field:plane}.',
      [],
      'ru',
    ),
    template: { id: 'sphere', params: { r: '3' } },
    extras: [latitude('M', '0', '0'), latitude('N', '90', '0')],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['O', 'M', 'N'] },
    expected: expected('S', '9', true),
    topic: 'round-solids',
  },
  {
    id: 'school-sphere-latitude-section',
    title: tr('Шар: сечение на широте 30°', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}. Точки {point:M}, {point:N}, {point:K} лежат на сфере на широте 30°, их долготы равны соответственно 0°, 90° и 180°. Найдите площадь сечения плоскостью {field:plane}.',
      [],
      'ru',
    ),
    template: { id: 'sphere', params: { r: '4' } },
    extras: [latitude('M', '0', '30'), latitude('N', '90', '30'), latitude('K', '180', '30')],
    kind: 'section',
    slots: { target: ['body-1'], plane: ['M', 'N', 'K'] },
    expected: expected('S', '12', true),
    topic: 'round-solids',
  },
  {
    id: 'school-frustum-cone-volume',
    title: tr('Усечённый конус: объём', [], 'ru'),
    statement: tr('Дан {body:body-1}, высота — {param:h}. Найдите его объём.', [], 'ru'),
    template: { id: 'frustum-cone', params: { r: '5', r2: '2', h: '4' } },
    kind: 'solid-volume',
    slots: { body: ['body-1'] },
    expected: expected('V', '52', true),
    topic: 'round-solids',
  },
  {
    id: 'school-frustum-cone-surface',
    title: tr('Усечённый конус: площадь полной поверхности', [], 'ru'),
    statement: tr(
      'Дан {body:body-1}, высота — {param:h}. Найдите площадь его полной поверхности.',
      [],
      'ru',
    ),
    template: { id: 'frustum-cone', params: { r: '5', r2: '2', h: '4' } },
    kind: 'solid-surface-area',
    slots: { body: ['body-1'] },
    expected: expected('S', '64', true),
    topic: 'round-solids',
  },
  {
    id: 'school-frustum-pyramid-volume',
    title: tr('Усечённая пирамида: объём', [], 'ru'),
    statement: tr(
      'В правильной четырёхугольной усечённой пирамиде {figure} стороны оснований равны {param:a} и {param:b}, высота — {param:h}. Найдите объём усечённой пирамиды.',
      [],
      'ru',
    ),
    template: { id: 'frustum-pyramid', params: { n: '4', a: '4', b: '2', h: '3' } },
    kind: 'solid-volume',
    slots: {},
    methods: ['coordinate'],
    expected: expected('V', '28'),
    topic: 'volumes',
  },
];

export const SOLID_PRACTICE: LibraryTask[] = EXERCISES.map((task) => PRACTICE({ ...task, focus: teachingFocus(task) }));
