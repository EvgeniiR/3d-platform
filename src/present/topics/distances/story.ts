import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';

export const TITLE = 'Где скрещивающиеся прямые ближе всего друг к другу?';
export const PARTS = ['Точка и плоскость', 'Два подвижных конца', 'Общий перпендикуляр', 'Задача о кубе'];
export const TABLE: Table = {
  condition: 'Расстояния в пространстве',
  columns: [
    {
      id: 'lengths',
      title: 'Длины',
      rows: [
        { id: 'chosen', name: 'Выбранный отрезок', marked: true },
        { id: 'shadow', name: 'Длина проекции', marked: true },
        { id: 'height', name: 'Высота QQ′', marked: true },
        { id: 'plane', name: 'До плоскости', marked: true },
        { id: 'face', name: 'До грани', marked: true },
        { id: 'bound', name: 'Наименьшая длина', marked: true },
        { id: 'identity', name: 'По теореме Пифагора', marked: true },
        { id: 'width', name: 'Сторона AD', marked: true },
      ],
    },
  ],
};
export const BASE: State = {
  scene: 0,
  ink: 1,
  s: -3.2,
  t: 3.8,
  lockP: 0,
  pairVisible: 1,
  testAngles: 0,
  plane: 0,
  parallel: 0,
  trace: 0,
  common: 0,
  witness: 0,
  profile: 0,
  plan: 0,
  bound: 0,
  segments: 0,
  segmentFoot: 0,
  segmentDone: 0,
  x: 2.4,
  y: 3.2,
  footShow: 0,
  orbit: 0,
  turn: 0,
  faceX: 0,
  faceKnown: 0,
  width: 3,
  side: 0,
  crossing: 0,
  boxFoot: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text: string): Action => ({ kind: 'hold', text });
const wait = (duration: number): Action => ({ kind: 'wait', duration });
const put = (set: State): Action => ({ kind: 'put', set, world: true });
const move = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'body', set, duration });
const fade = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'fade', set, duration });
const scene = (id: number, values: State = {}): Action[] => [
  fade({ ink: 0 }, 0.35),
  put({ ...BASE, ...values, scene: id, ink: 0 }),
  fade({ ink: 1 }, 0.65),
];

export const STEPS: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    question: TITLE,
    drag: true,
    actions: [ask(), say('Выберите на каждой прямой по точке. Соедините их и попробуйте укоротить отрезок PQ.')],
  },
  {
    id: 'plane-foot',
    part: 0,
    question: 'Точка S вне плоскости α. Какая точка плоскости ближе всего к S?',
    drag: true,
    actions: [
      ...scene(1),
      ask(),
      hold('Куда по плоскости α передвинуть точку X?'),
      fade({ footShow: 1 }, 0.9),
      move({ x: 0, y: 0 }, 1.4),
      say('В основании перпендикуляра H отрезок SX достигает наименьшей длины. Здесь SH = 3 см.'),
    ],
  },
  {
    id: 'slope',
    part: 0,
    question: 'Как сравнить все наклонные с перпендикуляром?',
    drag: true,
    branches: ['circle'],
    actions: [
      ask(),
      move({ x: 2.4, y: 3.2 }, 1.15),
      fade({ witness: 1, profile: 1 }, 0.65),
      say('SX² = SH² + HX² по теореме Пифагора. При HX > 0 наклонная SX длиннее SH.'),
    ],
  },
  {
    id: 'outside',
    part: 0,
    question: 'Точка S движется на высоте 3 см над плоскостью α. Что изменится у края грани?',
    drag: true,
    actions: [
      ...scene(2),
      ask(),
      hold('Когда H выйдет за край квадрата, что произойдёт с расстояниями до грани и до плоскости?'),
      move({ faceX: 4 }, 1.75),
      put({ faceKnown: 1 }),
      say('E — ближайшая к S точка квадрата. Теперь E лежит на краю грани, а H — за её пределами. Поэтому SE > SH = 3 см.'),
    ],
  },
  {
    id: 'seek',
    part: 1,
    question: 'Как движутся P и Q, пока PQ укорачивается?',
    drag: true,
    actions: [
      ...scene(0),
      ask(),
      move({ s: -0.4, t: 5 }, 1.2),
      say('Каждая точка свободно движется по своей прямой. Можно сначала закрепить одну из них.'),
    ],
  },
  {
    id: 'fixed-q',
    part: 1,
    question: 'Для численного примера закрепим Q в показанном положении. Где на a поставить P?',
    actions: [
      ask(),
      wait(0.85),
      hold('Укажите ближайшее положение точки P.'),
      move({ s: 3 }, 1.45),
      fade({ testAngles: 1 }, 0.55),
      hold('T — другая точка прямой a. Сравните QT и QP, пользуясь прямым углом при P.'),
      fade({ profile: 1, witness: 1 }, 0.65),
      say(
        'Для любой другой T на a гипотенуза QT длиннее катета QP. Точка Q′ — проекция Q на нижнюю плоскость. По катетам 3 и 4 получаем QP = 5 см.',
      ),
    ],
  },
  {
    id: 'one-right',
    part: 1,
    question: 'PQ перпендикулярен прямой a. Достаточно ли этого для минимума?',
    drag: true,
    actions: [
      ask(),
      put({ lockP: 1 }),
      fade({ profile: 0, witness: 0 }, 0.45),
      hold('Можно ли сохранить PQ ⟂ a и получить PQ короче 5 см?'),
      move({ t: 2.5 }, 1.6),
      fade({ profile: 1, witness: 1 }, 0.5),
      say('Пока Q движется, PQ остаётся перпендикулярен a. Найдите положение, в котором PQ станет перпендикулярен ещё и b.'),
    ],
  },
  {
    id: 'plane-through-a',
    part: 2,
    question: 'Как найти общий перпендикуляр с помощью проекции?',
    actions: [
      ask(),
      say('Спроецируем b на плоскость через a. Построим эту плоскость параллельно b.'),
      fade({ profile: 0, witness: 0, pairVisible: 0, testAngles: 0 }, 0.85),
      put({ lockP: 0, s: 1.5 }),
      fade({ parallel: 1 }, 0.9),
      fade({ plane: 1 }, 0.8),
      say('Через R на a проводим c ∥ b. Пересекающиеся a и c задают плоскость α. Прямая b лежит вне α и параллельна c, поэтому b ∥ α.'),
    ],
  },
  {
    id: 'construct',
    part: 2,
    question: 'В какой точке плоскости α искать конец общего перпендикуляра?',
    actions: [
      ask(),
      fade({ parallel: 0, trace: 1 }, 0.9),
      move({ plan: 0.52 }, 0.85),
      hold('Проекция прямой b на α — прямая b′. Укажите, где a пересекается с b′.'),
      fade({ common: 1 }, 0.85),
      move({ plan: 0 }, 0.9),
      say('В M, где a пересекает b′, проведём перпендикуляр к α до точки N на b. Тогда MN ⟂ a и MN ⟂ b′, а из b ∥ b′ следует MN ⟂ b.'),
    ],
  },
  {
    id: 'minimum',
    part: 2,
    question: 'Почему любой соединяющий отрезок имеет длину хотя бы MN?',
    drag: true,
    actions: [
      ask(),
      say('Возьмём произвольные точки P на a и Q на b. Спроецируем отрезок PQ на α.'),
      put({ s: -3.4, t: 3.5, testAngles: 1 }),
      fade({ pairVisible: 1 }, 0.6),
      fade({ witness: 1, profile: 1 }, 0.85),
      fade({ bound: 1 }, 0.4),
      say(
        'Все точки прямой b равноудалены от параллельной ей плоскости α, поэтому QQ′ = MN. По теореме Пифагора PQ² = MN² + PQ′², значит PQ ≥ MN.',
      ),
    ],
  },
  {
    id: 'equal',
    part: 2,
    question: 'Сколько пар точек дают эту наименьшую длину?',
    drag: true,
    branches: ['segments'],
    actions: [
      ask(),
      hold('Когда PQ = MN? Какова тогда длина PQ′ и какие точки совпадают?'),
      move({ s: 0, t: 0 }, 1.55),
      say('Равенство требует P = Q′. У a и b′ единственная общая точка M, а прямо над ней на b лежит N.'),
    ],
  },
  {
    id: 'cube',
    part: 3,
    question: 'Как найти расстояние между прямыми AB и DA₁ в кубе?',
    actions: [
      ...scene(3),
      ask(),
      hold('На какой грани искать оба конца искомого отрезка?'),
      fade({ side: 1 }, 0.9),
      say('Ребро AB перпендикулярно грани ADD₁A₁. Достаточно из A опустить в этой грани перпендикуляр на DA₁.'),
    ],
  },
  {
    id: 'cube-foot',
    part: 3,
    question: 'Где этот перпендикуляр в квадрате ADD₁A₁?',
    actions: [
      ask(),
      fade({ crossing: 1 }, 0.9),
      fade({ boxFoot: 1 }, 0.8),
      say('Диагонали квадрата перпендикулярны и делятся пополам. AM равно половине диагонали, то есть a√2/2 при ребре a.'),
    ],
  },
  {
    id: 'rectangle',
    part: 3,
    question: 'А если растянуть квадратную грань в прямоугольник?',
    drag: true,
    actions: [
      ask(),
      hold('M — основание перпендикуляра из A на DA₁. При растяжении останется ли M в центре O?'),
      move({ width: 4.65 }, 1.55),
      say(
        'Диагонали делятся пополам в O. Основание высоты M сместилось вдоль DA₁. Из площади треугольника ADA₁ получаем AM · DA₁ = AD · AA₁.',
      ),
    ],
  },
  {
    id: 'return-cube',
    part: 3,
    question: 'Как проверить ответ для куба с ребром 3 см?',
    actions: [
      ask(),
      move({ width: 3 }, 1.15),
      say('M — середина DA₁. Отрезок AM перпендикулярен AB и DA₁, а его длина равна 3√2/2 см. Проверьте построение в рабочей области.'),
    ],
  },
];

export const BRANCHES: Readonly<Record<string, Branch>> = {
  circle: {
    label: 'Равные наклонные',
    question: 'Где лежат X, для которых SX = 5 см?',
    returnMode: 'direct',
    actions: [
      put({ orbit: 1 }),
      ask(),
      hold('Расстояние HX остаётся равным 4 см. Какую линию опишет X в плоскости и почему?'),
      { kind: 'tween', rhythm: 'ink', set: { turn: 1 }, duration: 2.9 },
      say('HX² = 5² − 3² = 16. Все подходящие точки X лежат на окружности радиуса 4 см с центром H.'),
    ],
  },
  segments: {
    label: 'Если заданы отрезки',
    question: 'Как найти расстояние между выделенными отрезками?',
    returnMode: 'direct',
    actions: [
      ask(),
      move({ s: 0, t: 0 }, 0.5),
      fade({ profile: 0, witness: 0 }, 0.45),
      move({ s: 4, t: 2.4 }, 0.75),
      fade({ segments: 1 }, 0.65),
      hold('Точка P лежит на a на расстоянии от 2 до 5 см справа от M. Как найти кратчайшую проекцию от P до b′?'),
      fade({ segmentFoot: 1, witness: 1 }, 0.6),
      say('Опустим PQ′ ⟂ b′. Из треугольника MKT получаем sin ∠KMT = 4/5. В треугольнике MPQ′ отсюда PQ′ = MP · 4/5.'),
      hold(
        'В MKT имеем sin ∠KMT = KT/MT = 4/5. В MPQ′ угол при M тот же, поэтому PQ′ = MP · 4/5. При каком MP от 2 до 5 см проекция короче всего?',
      ),
      move({ s: 2, t: 1.2 }, 1.4),
      fade({ witness: 1, segmentDone: 1 }, 0.55),
      say(
        'При MP = 2 см имеем PQ′ = 8/5 см, а Q лежит на медном отрезке. Высота QQ′ равна 3 см. По Пифагору PQ² = 3² + (8/5)², и минимум PQ равен 17/5 см.',
      ),
    ],
  },
};
