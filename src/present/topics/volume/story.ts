import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { HALF_VOLUME } from './model';

const TITLE = 'Где разрезать пирамиду, чтобы получить половину объёма?';
const parts = ['Параллельный разрез', 'Сдвиг вершины', 'Пирамида и призма'];
const base: State = {
  scene: 0,
  cut: 0.75,
  shear: 0,
  blade: 1,
  split: 0,
  heightMark: 0,
  altitude: 0,
  sliceStack: 0,
  inset: 0,
  tiles: 0,
  twins: 0,
  heightRow: 0,
  areaRow: 0,
  volumeRows: 0,
  fromBase: 0,
  spread: 0,
  prismWide: 0,
  seams: 0,
  cells: 0,
  pair: 0,
  proof: 0,
  pairTurn: 0,
  profileTurn: 0,
  profileInk: 0,
  equalBases: 0,
  prismResult: 0,
  baseSplit: 0,
  formula: 0,
};
const table: Table = {
  condition: 'Как связаны величины',
  columns: [
    {
      id: 'change',
      title: 'При выбранном разрезе',
      rows: [
        { id: 'height', name: 'высота сверху / полная высота', marked: true },
        { id: 'area', name: 'площадь сечения / площадь основания', marked: true },
        { id: 'upper', name: 'объём сверху / весь объём', marked: true },
        { id: 'lower', name: 'объём снизу / весь объём', marked: true },
      ],
    },
    {
      id: 'keep',
      title: 'Объёмы тел',
      rows: [
        { id: 'equality', name: 'части призмы', marked: true },
        { id: 'whole', name: 'призма', marked: true },
        { id: 'onePart', name: 'пирамида', marked: true },
        { id: 'volumeLaw', name: 'доля объёма сверху', marked: true },
        { id: 'sum', name: 'сумма объёмов', marked: true },
      ],
    },
  ],
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const look: Action = { kind: 'wait', duration: 0.18 };
const predict = (text = 'Сначала выскажите предположение.'): Action[] => [{ kind: 'hold', text }, look];
const set = (values: State): Action => ({ kind: 'put', set: values, world: true });
const move = (values: State, duration: number): Action => ({ kind: 'tween', set: values, duration, rhythm: 'body' });
const reveal = (values: State, duration: number): Action => ({ kind: 'tween', set: values, duration, rhythm: 'ink' });

const steps: readonly Step[] = [
  {
    id: 'opening-cut',
    part: 0,
    question: TITLE,
    drag: true,
    branches: ['check-cut'],
    actions: [ask(), say('Плоскость параллельна основанию. Выберите положение разреза и предложите классу предсказать результат.')],
  },
  {
    id: 'half-height',
    part: 0,
    question: 'Какова сторона сечения на середине высоты?',
    branches: ['profile'],
    actions: [
      ask(),
      move({ cut: 0.5, heightMark: 1 }, 1.05),
      ...predict(),
      set({ heightRow: 1 }),
      say('Если сторона основания равна a, на половине высоты сторона сечения равна a/2.'),
    ],
  },
  {
    id: 'four-squares',
    part: 0,
    question: 'Сколько таких сечений поместится на основании?',
    actions: [
      ask(),
      set({ inset: 1 }),
      ...predict(),
      move({ tiles: 1 }, 1.9),
      set({ areaRow: 1 }),
      say('Четыре квадрата покрывают основание. Если k — доля высоты от вершины, то сторона сечения равна ka, а площадь — k²S.'),
    ],
  },
  {
    id: 'similar-volumes',
    part: 0,
    question: 'Как относятся объёмы двух подобных пирамид?',
    actions: [
      ask(),
      set({ inset: 2, tiles: 0 }),
      ...predict('Площадь уменьшилась в четыре раза. Как повлияет уменьшение высоты вдвое?'),
      reveal({ tiles: 1 }, 1.35),
      say('У верхней и исходной пирамид все длины относятся как k, а объёмы — как k³. При k = 1/2 верхняя занимает 1/8 целой.'),
    ],
  },
  {
    id: 'split-volumes',
    part: 0,
    question: 'Сколько объёма по обе стороны разреза?',
    drag: true,
    actions: [
      ask(),
      set({ inset: 3, volumeRows: 1, heightMark: 0, blade: 0 }),
      move({ split: 1 }, 1.15),
      say('Над серединой высоты остаётся 1/8 объёма, под ней 7/8. Шкала рядом показывает доли объёма.'),
    ],
  },
  {
    id: 'find-half',
    part: 0,
    question: 'Куда сдвинуть разрез, чтобы объёмы сравнялись?',
    drag: true,
    actions: [
      ask(),
      move({ split: 0, blade: 1 }, 0.7),
      say('Совместите границу двух цветов с половиной шкалы объёма. Отсчитывайте высоту от вершины.'),
    ],
  },
  {
    id: 'half-proof',
    part: 0,
    question: 'Как найти точную долю высоты k для равных объёмов?',
    branches: ['from-base'],
    actions: [
      ask(),
      set({ inset: 0, heightRow: 0, areaRow: 0, volumeRows: 0, heightMark: 1 }),
      ...predict('Запишите уравнение для доли высоты k.'),
      move({ cut: HALF_VOLUME }, 1.2),
      set({ inset: 3, heightRow: 1, areaRow: 1, volumeRows: 1 }),
      say('Условие равенства объёмов даёт k³ = 1/2. От вершины до плоскости h · ∛(1/2), приблизительно 0,794h.'),
    ],
  },
  {
    id: 'move-apex',
    part: 1,
    question: 'Изменится ли объём всей пирамиды при сдвиге вершины?',
    drag: true,
    actions: [
      ask(),
      set({ inset: 0, heightRow: 0, areaRow: 0, volumeRows: 0, heightMark: 0 }),
      move({ altitude: 1 }, 0.8),
      ...predict('Основание закреплено. P движется параллельно основанию на высоте h.'),
      move({ shear: 1.64 }, 1.35),
      say('P и H сдвинулись, длина PH сохранилась. Сравним сечения прямой и наклонной пирамид.'),
    ],
  },
  {
    id: 'compare-slices',
    part: 1,
    question: 'Как сравнить сечения на одном уровне?',
    drag: true,
    actions: [
      ask(),
      set({ twins: 1, altitude: 1, heightRow: 1, areaRow: 1 }),
      move({ cut: 0.67 }, 1),
      say('На одной глубине kh от вершин площадь обоих сечений равна k²S. Передвиньте плоскость в обеих пирамидах.'),
    ],
  },
  {
    id: 'equal-layers',
    part: 1,
    question: 'Почему у этих пирамид одинаковый объём?',
    actions: [
      ask(),
      ...predict(),
      move({ cut: 0.25 }, 0.65),
      move({ cut: 0.83, sliceStack: 1 }, 1.55),
      say('У пирамид с равными S и h на каждом уровне равны площади сечений. По принципу Кавальери равны и объёмы.'),
    ],
  },
  {
    id: 'whole-prism',
    part: 2,
    question: 'Какую часть призмы занимает пирамида C′ABC?',
    actions: [
      ask(),
      set({ scene: 1, twins: 0, sliceStack: 0, heightRow: 0, areaRow: 0 }),
      ...predict('Какая у выделенной пирамиды высота? Какое у неё основание?'),
      say('У призмы и пирамиды C′ABC общие основание ABC и высота h. Объём призмы равен Sh.'),
    ],
  },
  {
    id: 'three-pieces',
    part: 2,
    question: 'На какие тела делят призму два треугольных сечения?',
    drag: true,
    actions: [
      ask(),
      reveal({ seams: 1 }, 1.5),
      ...predict(),
      set({ cells: 1 }),
      move({ spread: 1, prismWide: 1 }, 1.4),
      say('Плоскости ABC′ и AB′C′ разрезают призму на три тетраэдра. Верните их на место и проследите общие грани.'),
    ],
  },
  {
    id: 'first-pair',
    part: 2,
    question: 'Почему равны объёмы тетраэдров I и II?',
    actions: [
      ask(),
      move({ spread: 0, prismWide: 0 }, 0.8),
      set({ pair: 1, pairTurn: 0, proof: 0 }),
      ...predict('Найдите основания I и II в грани BCC′B′.'),
      move({ pairTurn: 1 }, 1.55),
      reveal({ proof: 1 }, 0.8),
      say('Диагональ BC′ делит грань BCC′B′ пополам. У I и II одна высота из A к плоскости этих оснований.'),
    ],
  },
  {
    id: 'second-pair',
    part: 2,
    question: 'Откуда опустить высоту к грани ABB′A′?',
    actions: [
      ask(),
      move({ pairTurn: 0, proof: 0 }, 0.95),
      set({ pair: 2 }),
      move({ pairTurn: 0.24 }, 0.65),
      ...predict('Выберите основания II и III в этой грани и назовите противоположную им вершину.'),
      move({ pairTurn: 1 }, 1.55),
      reveal({ proof: 1 }, 0.8),
      say('Диагональ AB′ делит грань пополам. Высота II и III — одно и то же расстояние от C′ до плоскости оснований.'),
    ],
  },
  {
    id: 'prism-third',
    part: 2,
    question: 'Откуда в формуле объёма пирамиды берётся треть?',
    actions: [
      ask(),
      move({ pairTurn: 0, proof: 0 }, 0.9),
      set({ pair: 0 }),
      move({ spread: 1, prismWide: 1 }, 1.0),
      move({ spread: 0, prismWide: 0 }, 1.15),
      reveal({ prismResult: 1 }, 0.68),
      say('Три равновеликих тетраэдра заполняют призму. Первый из них имеет её основание ABC и её высоту. Его объём равен Sh/3.'),
    ],
  },
  {
    id: 'same-base',
    part: 2,
    question: 'А если вершина треугольной пирамиды находится в другом месте?',
    actions: [
      ask(),
      set({ scene: 4, shear: 0 }),
      move({ shear: 1.45 }, 1.05),
      say('У любой треугольной пирамиды с той же площадью основания S и высотой h по принципу Кавальери тот же объём Sh/3.'),
    ],
  },
  {
    id: 'any-base',
    part: 2,
    question: 'А если в основании многоугольник?',
    actions: [
      ask(),
      set({ scene: 2, baseSplit: 0, shear: 0.65, formula: 0 }),
      ...predict(),
      move({ baseSplit: 1 }, 0.9),
      { kind: 'wait', duration: 0.45 },
      move({ baseSplit: 0 }, 1),
      set({ formula: 1 }),
      say('Разбейте основание на треугольники. У всех полученных пирамид одна высота h. Сумма их объёмов равна Sh/3.'),
    ],
  },
  {
    id: 'return-cut',
    part: 2,
    question: 'Какую долю объёма занимает верхняя пирамида?',
    drag: true,
    branches: ['through-apex'],
    actions: [
      ask(),
      set({ scene: 0, cut: HALF_VOLUME, inset: 3, blade: 1, altitude: 0, heightMark: 0, heightRow: 1, areaRow: 1, volumeRows: 1 }),
      say(
        'При k = ∛(1/2) объёмы равны. В рабочей области плоскость проходит через середины боковых рёбер. Какую долю она отсечёт у вершины?',
      ),
    ],
  },
];

const branches: Readonly<Record<string, Branch>> = {
  'check-cut': {
    label: 'Проверить свой разрез',
    question: 'Какие доли объёма получились у вашего разреза?',
    actions: [
      ask(),
      look,
      set({ inset: 3, heightRow: 1, volumeRows: 1 }),
      move({ split: 0.8 }, 0.9),
      say('Шкала показывает обе доли для выбранной плоскости. Чтобы попробовать ещё раз, вернитесь к пирамиде.'),
    ],
  },
  profile: {
    label: 'Сравнить треугольники',
    question: 'Что даёт сечение через высоту PH?',
    actions: [
      ask(),
      look,
      set({ scene: 3 }),
      reveal({ profileInk: 1 }, 0.75),
      ...predict('В плоскости PAB найдите полную высоту h и высоту kh верхней пирамиды. Здесь k — доля высоты от P.'),
      move({ profileTurn: 1 }, 1.4),
      say('MN параллельно AB, поэтому треугольники PMN и PAB подобны. Отношение MN/AB равно отношению высот kh/h = k.'),
    ],
  },
  'from-base': {
    label: 'Отсчитать от основания',
    question: 'Как далеко плоскость от основания?',
    actions: [ask(), look, set({ fromBase: 1 }), say('От основания до разреза остаётся h · (1 − ∛(1/2)), приблизительно 0,206h.')],
  },
  'through-apex': {
    label: 'Через вершину',
    returnMode: 'direct',
    question: 'Как разделить объём пополам плоскостью через вершину?',
    actions: [
      ask(),
      look,
      set({ scene: 2, baseSplit: 0, formula: 0, equalBases: 1 }),
      move({ baseSplit: 0.9 }, 0.95),
      move({ baseSplit: 0 }, 1),
      say('Плоскость через вершину и диагональ квадратного основания даёт две пирамиды с равными основаниями и общей высотой.'),
    ],
  },
};

export const story = { title: TITLE, parts, base, table, steps, branches };
