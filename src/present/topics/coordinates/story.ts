import type { Action, Rhythm, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { namedLength } from './readings';
import { planeSection, A, HEIGHT, IN_PLANE_DIRECTIONS, TRANSFER_HEIGHT } from './model';

export const TITLE = 'Всегда ли можно направить оси координат вдоль рёбер?';
export const PARTS = ['Оси, вектор и длина', 'Плоскость и расстояние'];
export const GUIDE = {
  prerequisites: 'Теорема Пифагора, скалярное произведение и перпендикулярность прямой и плоскости.',
  outcomes: 'Выбрать оси в призме, найти длину по координатам и вывести расстояние до наклонной плоскости двумя способами.',
};
export const BASE = {
  plate: 0,
  angle: 60,
  angleMark: 0,
  ox: A[0],
  oy: A[1],
  midline: 0,
  gram: 0,
  dotRead: 0,
  sumRead: 0,
  baseCalc: 0,
  lengthRead: 0,
  turn: 0,
  walk: 0,
  chord: 0,
  vectorRead: 0,
  trail: 0,
  planeAxes: 0,
  slice: 0,
  trace: 0,
  extend: 0,
  planeX: IN_PLANE_DIRECTIONS[2].x,
  planeT: IN_PLANE_DIRECTIONS[2].t,
  normalTrial: 0,
  normal: 0,
  unit: 0,
  ghost: 0,
  flip: 1,
  foot: 0,
  across: 0,
  decompose: 0,
  project: 0,
  areaBase: 0,
  compare: 0,
  height: HEIGHT,
  heightRead: 0,
};
const PLANE_ENTRY: State = { ...BASE, plate: 2 };
const ask: Action = { kind: 'ask' };
const hold = (text: string): Action => ({ kind: 'hold', text });
const say = (text: string): Action => ({ kind: 'say', text });
const cut = (set: State): Action => ({ kind: 'put', set, world: true });
const move = (set: State, duration: number, rhythm: Rhythm = 'body'): Action => ({ kind: 'tween', rhythm, set, duration });

export const RIGHT_AXES = 'Оси x и y перпендикулярны при угле 90°. Ось z перпендикулярна основанию при любом повороте y.';

export const STEPS: readonly Step[] = [
  {
    id: 'prism',
    part: 0,
    entry: BASE,
    question: 'Подойдут ли три ребра из A в кубе и в призме?',
    actions: [
      ask,
      hold('Боковые рёбра перпендикулярны основаниям. Сравните углы между рёбрами в основаниях.'),
      move({ angleMark: 1 }, 0.65, 'ink'),
      say('В кубе три ребра из A попарно перпендикулярны. В этой призме угол между рёбрами основания при A равен 60°.'),
    ],
    branches: ['oblique'],
  },
  {
    id: 'try-rulers',
    selectedAnswer: ({ angle }) =>
      angle === 90
        ? RIGHT_AXES
        : angle < 90
          ? 'Острый угол между x и y станет прямым, если увеличить его до 90°. Ось z перпендикулярна основанию.'
          : 'Тупой угол между x и y станет прямым, если уменьшить его до 90°. Ось z перпендикулярна основанию.',
    part: 0,
    question: 'Куда направить вторую ось?',
    actions: [
      cut({ plate: 1 }),
      ask,
      { kind: 'hold', text: 'Поверните ось y на виде сверху. При каком угле оси x и y перпендикулярны?', interactive: true },
      move({ angle: 90 }, 1.2),
      say(RIGHT_AXES),
    ],
    drag: true,
  },
  {
    id: 'base-height',
    part: 0,
    question: 'Где поставить начало, чтобы C лежала на оси y?',
    actions: [
      ask,
      hold('Через какую точку на AB проходит высота из C?'),
      move({ midline: 1 }, 0.6, 'ink'),
      move({ ox: 0 }, 0.9),
      move({ baseCalc: 1 }, 0.4, 'fade'),
      say('Высота CM проходит через середину AB. Получаем C на оси y, а CM находим по треугольнику AMC.'),
    ],
  },
  {
    id: 'address',
    part: 0,
    question: 'Как записать положение вершины C′?',
    actions: [
      cut({ plate: 2 }),
      ask,
      move({ walk: 1 }, 1.25, 'ink'),
      say('От M идём на 2√3 вдоль y до C и на 2 вверх до C′. Смещение по x равно нулю.'),
    ],
  },
  {
    id: 'displacement',
    part: 0,
    question: 'Как перейти от двух точек к одному вектору?',
    actions: [
      ask,
      move({ chord: 1 }, 0.6, 'ink'),
      move({ vectorRead: 1 }, 1.25, 'ink'),
      say('Идём из A через M и C к C′. По каждой оси вычитаем координату начала из координаты конца.'),
    ],
  },
  {
    id: 'length',
    part: 0,
    question: 'Как компоненты дают длину AC′?',
    actions: [
      ask,
      hold('Сначала найдите AC по двум приращениям в основании. Как учесть подъём до C′?'),
      move({ lengthRead: 1 }, 0.7, 'ink'),
      say('Первое применение теоремы Пифагора даёт AC. Второе добавляет квадрат подъёма: AC′ = 2√5.'),
    ],
  },
  {
    id: 'translate',
    part: 0,
    question: 'Что изменится при параллельном переносе осей?',
    actions: [
      ask,
      move({ trail: 1, ox: 1 }, 1.1),
      say('Из координат обеих точек вычитается одно и то же смещение MO. Их разность сохраняется.'),
    ],
    drag: true,
  },
  {
    id: 'rotate',
    part: 0,
    question: 'Что сохраняется при повороте осей?',
    actions: [
      ask,
      move({ ox: 0, oy: 0, trail: 0 }, 0.6),
      move({ turn: 30 }, 1.15),
      say('Компоненты меняются. Теорема Пифагора для новых взаимно перпендикулярных смещений даёт ту же длину AC′.'),
    ],
    drag: true,
    end: true,
  },
  {
    id: 'restore-frame',
    part: 1,
    entry: PLANE_ENTRY,
    question: 'Как найти расстояние от C до плоскости ABC′?',
    actions: [
      cut(PLANE_ENTRY),
      ask,
      hold('Какая сторона основания ABC целиком лежит в выделенной плоскости?'),
      move({ planeAxes: 1, ox: 0 }, 1.0, 'ink'),
      say('Высота CM делит сторону AB пополам. Берём M за начало, x вдоль AB, y вдоль MC, z вертикально вверх.'),
    ],
  },
  {
    id: 'plane',
    part: 1,
    question: 'Как из наклона MC′ получить уравнение ABC′?',
    actions: [
      cut({ plate: 3 }),
      ask,
      move({ slice: 1 }, 1.1, 'camera'),
      move({ trace: 1 }, 0.8, 'ink'),
      hold('Смотрим вдоль x. На MC′ подъёму на 2 отвечает приращение y на 2√3. Чему равно отношение y/z вне начала?'),
      move({ extend: 1 }, 0.9, 'ink'),
      say('В сечении y = √3z. Прямые, параллельные AB, заполняют плоскость и меняют только x, поэтому условие на y и z то же.'),
    ],
  },
  {
    id: 'normal',
    part: 1,
    question: 'Почему коэффициенты уравнения дают нормаль?',
    actions: [
      ask,
      hold(
        'Нормаль — ненулевой вектор, перпендикулярный плоскости. На виде вдоль x найдите Δy и Δz. По компонентам MP вычислите Δy − √3Δz.',
      ),
      { kind: 'wait', duration: 0.25 },
      cut({ normalTrial: 1 }),
      hold(
        'Для выбранной точки n · MP = 0. Запишите y − √3z = 0 для произвольной точки P плоскости и для M. Что даст вычитание второго равенства из первого?',
      ),
      move({ normal: 1 }, 0.85, 'ink'),
      say(
        'Вычитая уравнения для P и M, получаем Δy − √3Δz = 0 для любого MP. Вектор n перпендикулярен и AB, и MC′. Эти прямые пересекаются, значит n — нормаль к плоскости.',
      ),
    ],
    drag: true,
    branches: ['opposite'],
  },
  {
    id: 'foot',
    part: 1,
    question: 'Где измерять расстояние от C до ABC′?',
    actions: [
      ask,
      move({ foot: 1 }, 0.85, 'ink'),
      hold('CF перпендикулярен MC′. Какую вторую прямую проведём через F в плоскости ABC′?'),
      move({ across: 1 }, 0.7, 'ink'),
      say(
        'Через F проводим ℓ параллельно AB. Она перпендикулярна сечению, поэтому CF ⟂ ℓ. Две прямые через F дают перпендикуляр к плоскости.',
      ),
    ],
  },
  {
    id: 'normal-distance',
    part: 1,
    question: 'Почему проекция MC на нормаль имеет длину CF?',
    actions: [
      ask,
      move({ decompose: 1 }, 0.8, 'ink'),
      hold('Какая часть пути M → F → C даёт нулевую проекцию на нормаль?'),
      move({ unit: 1 }, 0.8),
      move({ project: 1 }, 1.0),
      say(
        'Проекция MF равна нулю. FC направлен по нормали и при переносе сохраняет длину. Делим n на |n| = 2, чтобы измерить проекцию в единицах длины.',
      ),
    ],
  },
  {
    id: 'section',
    selectedAnswer: ({ areaBase }) =>
      areaBase === 0
        ? 'Основание MC, высота CC′. Их произведение 2√3 · 2 даёт удвоенную площадь треугольника MCC′.'
        : 'Основание MC′ = 4, высота CF. Площадь та же, поэтому 4 · CF = 2√3 · 2 и CF = √3.',
    part: 1,
    question: 'Как проверить расстояние без координат?',
    actions: [
      ask,
      hold('Запишите удвоенную площадь треугольника MCC′ двумя способами.'),
      move({ areaBase: 1, compare: 1 }, 0.95, 'ink'),
      say('Меняем основание с MC на MC′. Площадь та же, новая высота CF. Равенство двух произведений снова даёт √3.'),
    ],
    drag: true,
  },
  {
    id: 'height',
    selectedAnswer: ({ height }) => ({
      source: '{{0}}, {{1}}. Из равенства площадей CF = MC · CC′ / MC′. При изменении высоты меняются и катет CC′, и гипотенуза MC′.',
      values: [namedLength('CC′', height), namedLength('CF', planeSection(height).byArea)],
    }),
    part: 1,
    question: 'Если высота призмы утроится, утроится ли расстояние?',
    actions: [
      ask,
      move({ height: TRANSFER_HEIGHT }, 1.0),
      hold('Теперь CC′ = 6, а MC прежний. Сравните с 3√3 и обоснуйте прогноз.'),
      move({ heightRead: 1 }, 0.85, 'ink'),
      say('При CC′ = 6 получаем CF = 3. Выросла и гипотенуза, а нормаль повернулась. Обе проверки учитывают новый наклон.'),
    ],
    drag: true,
  },
];

export const BRANCHES: Readonly<Record<string, Branch>> = {
  oblique: {
    label: 'Скалярное произведение',
    question: 'Что даст обычная формула на косых осях?',
    actions: [
      cut({ plate: 1 }),
      ask,
      move({ gram: 1 }, 0.8, 'ink'),
      hold('Вектор u идёт из O в U, v — из O в V. Чему равно произведение этих единичных векторов?'),
      move({ dotRead: 1 }, 0.4, 'fade'),
      hold('Теперь перемножьте одноимённые координаты и сложите.'),
      move({ sumRead: 1 }, 0.4, 'fade'),
      say('По углу получаем 1/2, а по координатной сумме 0. Формула суммы произведений требует ортонормированного базиса.'),
    ],
  },
  opposite: {
    label: 'Развернуть нормаль',
    question: 'Что покажет противоположная нормаль?',
    actions: [
      ask,
      move({ ghost: 1 }, 0.35, 'fade'),
      hold('Что изменится при умножении уравнения на −1?'),
      move({ normal: 0 }, 0.35, 'fade'),
      cut({ flip: -1 }),
      move({ normal: 1 }, 0.8, 'ink'),
      say('Штрих показывает исходную нормаль, стрелка — противоположную. Их длины равны. Оба уравнения задают одну плоскость.'),
    ],
  },
};

export const TABLE: Table = {
  condition: 'Координаты и векторы',
  columns: [
    {
      id: 'frame',
      title: 'В выбранной системе',
      rows: [
        ['targetPlane', 'Искомая плоскость'],
        ['sides', 'Стороны основания'],
        ['upright', 'Боковое ребро'],
        ['unitRule', 'Общая единица длины'],
        ['axisDirection', 'Направление оси z'],
        ['axisangle', 'Угол между x и y'],
        ['obliqueVectors', 'Единичные векторы в основании'],
        ['actualDot', 'По углу между векторами'],
        ['componentSum', 'Сумма произведений координат'],
        ['pair', 'Проверяем направления'],
        ['baseline', 'Половины стороны'],
        ['altitude', 'Высота основания'],
        ['pointA', 'Точка A'],
        ['pointC', 'Точка C′'],
        ['difference', 'Вектор AC′'],
        ['xChange', 'Приращение по оси x'],
        ['shift', 'Перенос начала MO'],
        ['squares', 'По теореме Пифагора'],
        ['norm', 'Длина AC′'],
        ['sectionPlane', 'Вертикальное сечение'],
        ['slope', 'Наклон следа MC′'],
        ['plane', 'Уравнение плоскости'],
        ['planeVector', 'Вектор (M→P)'],
        ['coefficients', 'Вектор коэффициентов'],
        ['normal', 'Нормаль'],
        ['verify', 'Проверка перпендикулярности'],
        ['directions', 'Прямые через F'],
        ['sumVectors', 'Сумма векторов'],
        ['unitVector', 'Единичная нормаль'],
        ['projection', 'Проекция на нормаль'],
        ['hypotenuse', 'Гипотенуза сечения'],
        ['twiceArea', 'Удвоенная площадь'],
        ['projected', 'Расстояние CF по нормали'],
        ['area', 'Расстояние CF по площади'],
      ].map(([id, name]) => ({ id, name, marked: true })),
    },
  ],
};
