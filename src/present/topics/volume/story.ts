import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { HALF_VOLUME, QUARTER_VOLUME } from './model';

const TITLE = 'Где разрезать пирамиду, чтобы получить половину объёма?';
const parts = ['Параллельный разрез', 'Сдвиг вершины', 'Пирамида и призма'];
const guide = {
  prerequisites:
    'Подобие треугольников, площади многоугольников, объём прямой и наклонной призмы, сравнение объёмов по включению, кубический корень.',
  outcomes:
    'Найдите положение разреза для заданной доли объёма. В дополнительных частях объясните, почему сдвиг вершины сохраняет объём и откуда берётся формула Sh/3.',
};
const base: State = {
  scene: 0,
  cut: 0.75,
  shear: 0,
  blade: 1,
  split: 0,
  heightMark: 0,
  altitude: 0,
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
  prismTargetInk: 0,
  baseSplit: 0,
  formula: 0,
  scaleFactor: 0.5,
  layers: 3,
  enclosing: 1,
  layerInk: 0,
  gapInk: 0,
  bandFocus: 1,
  boundTetrahedron: 0,
};
const table: Table = {
  condition: 'Как связаны величины',
  columns: [
    {
      id: 'change',
      title: 'При выбранном разрезе',
      rows: [
        { id: 'height', name: 'высота сверху / полная высота', marked: true },
        { id: 'baseHeight', name: 'расстояние от основания / полная высота', marked: true },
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
        { id: 'wholeGap', name: 'разность оценок для целой пирамиды', marked: true },
        { id: 'volumeGap', name: 'разность внешней и внутренней оценок', marked: true },
        { id: 'matchingStacks', name: 'объёмы двух стопок призм', marked: true },
      ],
    },
  ],
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const look: Action = { kind: 'wait', duration: 0.18 };
const predict = (text = 'Сначала выскажите предположение.'): Action[] => [{ kind: 'hold', text }, look];
const investigate = (text: string): Action[] => [{ kind: 'hold', text, interactive: true, keepChoices: true }, look];
const set = (values: State): Action => ({ kind: 'put', set: values, world: true });
const move = (values: State, duration: number): Action => ({ kind: 'tween', set: values, duration, rhythm: 'body' });
const reveal = (values: State, duration: number): Action => ({ kind: 'tween', set: values, duration, rhythm: 'ink' });

const steps: readonly Step[] = [
  {
    id: 'opening-cut',
    part: 0,
    entry: base,
    question: TITLE,
    drag: true,
    branches: ['check-cut'],
    actions: [
      ask(),
      say(
        'Передвиньте плоскость параллельно основанию. Какую долю объёма займёт верхняя пирамида? Сначала оцените на глаз, затем проверьте.',
      ),
    ],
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
      say(
        'Сечение через высоту даёт два подобных треугольника. Их высоты относятся как 1/2, поэтому стороне основания a соответствует отрезок a/2.',
      ),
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
    id: 'split-volumes',
    part: 0,
    question: 'Какую долю объёма отсекает плоскость на половине высоты?',
    drag: true,
    actions: [
      ask(),
      ...predict(),
      set({ inset: 3, heightRow: 0, areaRow: 0, volumeRows: 1, heightMark: 0, blade: 0 }),
      move({ split: 1 }, 1.05),
      say('На середине высоты шкала показывает 1/8 сверху и 7/8 снизу. Передвиньте разрез, чтобы две части шкалы стали равными.'),
    ],
  },
  {
    id: 'bound-layer',
    selectedAnswer: ({ bandFocus, layers }) =>
      bandFocus === 0
        ? {
            source:
              'У вершины верхнее сечение — точка. Поэтому ΔS равна площади золотого квадрата. Умножаем ΔS на h/{{0}} и складываем по всем слоям. Получаем Sh/{{0}}.',
            values: [layers],
          }
        : {
            source:
              'Золотая рамка имеет площадь ΔS. В этом слое разность объёмов равна ΔS · h/{{0}}. Квадрат и рамки заполняют основание, поэтому для всей стопки получаем Sh/{{0}}.',
            values: [layers],
          },
    part: 0,
    question: 'Как оценить объём одного слоя пирамиды?',
    drag: true,
    actions: [
      ask(),
      set({ scene: 6, layers: 3, enclosing: 0, layerInk: 1, gapInk: 0, bandFocus: 1 }),
      ...investigate(
        'Высоту h разделили на n равных частей. Переключайте призмы выделенного слоя. Какой из двух квадратов служит основанием каждой призмы?',
      ),
      set({ enclosing: 1 }),
      ...predict('У обеих призм одна высота. Как по двум квадратам справа найти разность объёмов этих призм?'),
      reveal({ gapInk: 1 }, 0.8),
      say(
        'В каждом слое разность объёмов равна ΔS · h/n. Квадрат и рамки на виде сверху заполняют основание, поэтому сумма разностей площадей равна S, а объёмов — Sh/n.',
      ),
    ],
  },
  {
    id: 'similar-volumes',
    part: 0,
    question: 'Почему объём меняется как куб масштаба?',
    drag: true,
    branches: ['scale-bounds'],
    actions: [
      ask(),
      set({ scene: 5, enclosing: 1, layerInk: 0, gapInk: 0 }),
      ...predict('Справа верхняя пирамида. Разделим обе высоты на n слоёв. Как соотносятся площади оснований призм и толщины слоёв?'),
      reveal({ layerInk: 1 }, 0.9),
      say(
        'У каждой призмы площадь основания умножилась на k², высота — на k. Объём каждой стопки умножился на k³. Разность оценок стремится к нулю, значит и объём пирамиды умножился на k³.',
      ),
    ],
  },
  {
    id: 'half-proof',
    part: 0,
    question: 'Как найти точную долю высоты k для равных объёмов?',
    branches: ['from-base'],
    actions: [
      ask(),
      set({ scene: 0, inset: 0, heightRow: 0, areaRow: 0, volumeRows: 0, heightMark: 1, blade: 1, split: 0 }),
      ...predict('Запишите уравнение для доли высоты k.'),
      move({ cut: HALF_VOLUME }, 1.05),
      set({ inset: 3, heightRow: 1, areaRow: 1, volumeRows: 1 }),
      say('Условие равенства объёмов даёт k³ = 1/2. От вершины до плоскости h · ∛(1/2), приблизительно 0,794h.'),
    ],
  },
  {
    id: 'quarter-cut',
    part: 0,
    end: true,
    question: 'Как оставить сверху четверть объёма, отсчитывая от основания?',
    actions: [
      ask(),
      set({ cut: 0.75, inset: 0, fromBase: 1, heightRow: 0, areaRow: 0, volumeRows: 0 }),
      ...predict('На рисунке d = h/4. Будет ли объём сверху равен 1/4? Запишите уравнение для d.'),
      move({ cut: QUARTER_VOLUME }, 1.15),
      set({ inset: 3, volumeRows: 1 }),
      say(
        'От вершины до плоскости h − d, поэтому (1 − d/h)³ = 1/4. От основания нужно отложить d = h · (1 − ∛(1/4)), приблизительно 0,370h.',
      ),
    ],
  },
  {
    id: 'move-apex',
    part: 1,
    entry: { ...base, cut: 0.58, altitude: 1 },
    question: 'Изменится ли объём всей пирамиды при сдвиге вершины?',
    drag: true,
    actions: [
      ask(),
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
      say(
        'На общей глубине kh сечения получаются из основания с коэффициентом k. Одно сечение — параллельный перенос другого, площадь обоих равна k²S.',
      ),
    ],
  },
  {
    id: 'equal-layers',
    part: 1,
    question: 'Почему у этих пирамид одинаковый объём?',
    drag: true,
    branches: ['shear-bounds'],
    actions: [
      ask(),
      set({ scene: 7 }),
      ...predict('На всех уровнях площади равны. Что можно сказать об объёмах призм одинаковой толщины?'),
      reveal({ layerInk: 1 }, 0.9),
      say(
        'У двух пирамид одинаковые внутренние оценки и одинаковые внешние. Разность этих оценок Sh/n можно сделать сколь угодно малой. Равенство объёмов по равным площадям сечений называют принципом Кавальери.',
      ),
    ],
  },
  {
    id: 'whole-prism',
    part: 2,
    entry: { ...base, scene: 1 },
    question: 'Какую часть призмы занимает пирамида C′ABC?',
    actions: [
      ask(),
      ...predict('Укажите основание ABC и высоту пирамиды C′ABC к этому основанию.'),
      reveal({ prismTargetInk: 1 }, 0.65),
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
    branches: ['tetrahedron-bounds'],
    question: 'Почему равны объёмы тетраэдров I и II?',
    actions: [
      ask(),
      move({ spread: 0, prismWide: 0 }, 0.8),
      set({ pair: 1, pairTurn: 0, proof: 0 }),
      ...predict('Найдите основания I и II в грани BCC′B′.'),
      move({ pairTurn: 1 }, 1.55),
      ...predict('У оснований равные площади, вершина A общая. Сравните площади сечений на одной высоте. Что это даёт для объёмов?'),
      reveal({ proof: 1 }, 0.8),
      say('Диагональ BC′ делит грань пополам, а высота из A общая. На любом уровне площади сечений равны. По принципу Кавальери V₁ = V₂.'),
    ],
  },
  {
    id: 'second-pair',
    part: 2,
    question: 'Откуда провести высоту к ABB′A′?',
    actions: [
      ask(),
      move({ pairTurn: 0, proof: 0 }, 0.95),
      set({ pair: 2 }),
      move({ pairTurn: 0.24 }, 0.65),
      ...predict('Выберите основания II и III в этой грани и назовите противоположную им вершину.'),
      move({ pairTurn: 1 }, 1.55),
      reveal({ proof: 1 }, 0.8),
      say('Диагональ AB′ делит грань пополам. Высота из C′ общая. Площади сечений совпадают на каждом уровне, значит V₂ = V₃.'),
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
    question: 'А если сдвинуть вершину?',
    actions: [
      ask(),
      set({ scene: 4, shear: 0 }),
      move({ shear: 1.45 }, 1.05),
      say('На любой глубине kh от вершины площадь сечения k²S. При тех же S и h она та же, что у C′ABC, поэтому объём Sh/3.'),
    ],
  },
  {
    id: 'any-base',
    part: 2,
    question: 'А если в основании многоугольник?',
    branches: ['through-apex'],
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
];

const bounds = (
  introduction: string,
  scene = 6,
  conclusion = 'Площадь золотой области × h/n даёт зазор слоя. Такие области заполняют основание S. Общий зазор Sh/n стремится к нулю.',
): Action[] => [
  ask(),
  set({ scene, layers: 3, enclosing: 1, layerInk: 1, bandFocus: 1 }),
  ...investigate(introduction),
  reveal({ gapInk: 1 }, 0.8),
  say(conclusion),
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
  'scale-bounds': {
    label: 'Почему работают стопки призм?',
    question: 'Как оценить объём пирамиды?',
    returnMode: 'direct',
    drag: true,
    actions: bounds('Переключайте стопки. Меньшие сечения дают нижнюю оценку, большие — верхнюю. Как влияет число слоёв n?'),
  },
  'shear-bounds': {
    label: 'Как строятся наклонные призмы?',
    question: 'Как построить наклонные стопки?',
    returnMode: 'direct',
    drag: true,
    actions: bounds('Боковые рёбра параллельны PO, где O — центр основания. Какая стопка внутри пирамиды, а какая вмещает её?'),
  },
  'tetrahedron-bounds': {
    label: 'Доказать равенство через слои',
    question: 'Почему объёмы I и II равны?',
    returnMode: 'direct',
    drag: true,
    actions: bounds(
      'Переключайте I и II. Меньшие сечения дают нижнюю оценку, большие — верхнюю. Совпадают ли эти оценки у I и II?',
      8,
      'Нижние оценки I и II равны, верхние тоже. Разности площадей дают S₁. Умножаем на h₁/n. Зазор S₁h₁/n стремится к нулю, поэтому V₁ = V₂.',
    ),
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

export const story = { title: TITLE, guide, parts, base, table, steps, branches };
