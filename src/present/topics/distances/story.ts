import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { TILTED_PLANE } from './model';

export const TITLE = 'Где скрещивающиеся прямые ближе всего друг к другу?';
export const PARTS = ['Точка и плоскость', 'Два подвижных конца', 'Общий перпендикуляр', 'Куб и прямоугольный параллелепипед'];
export const GUIDE = {
  prerequisites: 'Теорема Пифагора, параллельность и перпендикулярность в пространстве, площадь треугольника, синус острого угла.',
  outcomes: 'Построить общий перпендикуляр, доказать, что он кратчайший, и найти его длину в кубе и прямоугольном параллелепипеде.',
};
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
        { id: 'distanceC', name: 'Расстояние CC′', marked: true },
        { id: 'distanceD', name: 'Расстояние DD′', marked: true },
        { id: 'area', name: 'Площадь треугольника ADA₁', marked: true },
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
  auxiliary: 0,
  tilt: 0,
  translation: 0,
  projectionInset: 0,
  meeting: 0,
  planInset: 0,
  trace: 0,
  common: 0,
  witness: 0,
  profile: 0,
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
  boxPlan: 0,
  area: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text: string, interactive = false): Action => ({ kind: 'hold', text, interactive });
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
    entry: BASE,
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
    question: 'Что меняется, когда S проходит над краем грани?',
    drag: true,
    actions: [
      ...scene(2),
      ask(),
      hold('Передвиньте S за край квадрата. Что произойдёт с расстояниями до грани и до плоскости?', true),
      move({ faceX: 4 }, 1.75),
      put({ faceKnown: 1 }),
      say('Для любой точки X грани SX² = SH² + HX². Значит, ищем ближайшую к H точку грани. Если H за краем, это E, и SE > SH = 3 см.'),
    ],
  },
  {
    id: 'seek',
    part: 1,
    entry: BASE,
    question: 'Как движутся P и Q, пока PQ укорачивается?',
    drag: true,
    actions: [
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
      hold('Передвиньте Q. Можно ли сохранить PQ ⟂ a и получить PQ короче 5 см?', true),
      move({ t: 2.5 }, 1.6),
      fade({ profile: 1, witness: 1 }, 0.5),
      say('Пока Q движется, PQ остаётся перпендикулярен a. Найдите положение, в котором PQ станет перпендикулярен ещё и b.'),
    ],
  },
  {
    id: 'plane-through-a',
    part: 2,
    entry: { ...BASE, auxiliary: 1, tilt: TILTED_PLANE, pairVisible: 0, plane: 1 },
    question: 'Как уравнять высоты точек прямой b?',
    actions: [
      ask(),
      hold('Плоскость должна содержать a. Сравните высоты CC′ и DD′ в двух положениях плоскости.', true),
      move({ tilt: 0 }, 1.45),
      say(
        'Через R на a проведём c ∥ b. Прямые a и c задают α. Прямые a и b скрещиваются, поэтому α не содержит b. Из b ∥ c следует b ∥ α.',
      ),
    ],
  },
  {
    id: 'project-b',
    part: 2,
    question: 'Почему проекция b′ сохраняет направление b?',
    actions: [
      ask(),
      hold('Опустим перпендикуляр CC′. Куда попадёт вся прямая b при переносе на вектор CC′?'),
      fade({ projectionInset: 1 }, 0.55),
      move({ translation: 1 }, 1.7),
      say(
        'Переносом на CC′ прямая b переходит в прямую через C′, параллельную c. Она лежит в α. Все точки b проходят один и тот же путь перпендикулярно α, значит их проекции образуют b′ ∥ b.',
      ),
    ],
  },
  {
    id: 'construct',
    part: 2,
    question: 'Почему a и b′ обязательно встретятся?',
    actions: [
      ask(),
      put({ auxiliary: 0, trace: 1, planInset: 1 }),
      hold('Посмотрите на α сверху. Что известно о направлениях a и b′, если a и b скрещиваются?'),
      fade({ meeting: 1 }, 0.6),
      say(
        'Прямые a и b′ лежат в α. Они не параллельны, ведь b′ ∥ b, а a и b скрещиваются. Поэтому они пересекаются в единственной точке M.',
      ),
    ],
  },
  {
    id: 'common-perpendicular',
    part: 2,
    question: 'Как провести общий перпендикуляр через M?',
    actions: [
      ask(),
      hold('Какое направление перпендикулярно обеим прямым a и b′?'),
      move({ common: 1 }, 1.25),
      say(
        'Так как M лежит на b′, перпендикуляр к α из M проходит через точку N на b. Он перпендикулярен a и b′, а из b′ ∥ b следует MN ⟂ b.',
      ),
    ],
  },
  {
    id: 'minimum',
    part: 2,
    question: 'Почему PQ ≥ MN?',
    drag: true,
    actions: [
      ask(),
      put({ s: -3.4, t: 3.5, testAngles: 1 }),
      fade({ pairVisible: 1, witness: 1, profile: 1 }, 0.85),
      fade({ bound: 1 }, 0.4),
      say('Для любых P на a и Q на b имеем QQ′ = MN. По Пифагору PQ² = MN² + PQ′². Значит, PQ ≥ MN, с равенством при P = Q′.'),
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
      hold('Передвигайте P и Q. При каком положении проекция PQ′ стягивается в точку?', true),
      move({ s: 0, t: 0 }, 1.55),
      say(
        'Равенство требует P = Q′, то есть P = M и Q = N. Любой общий перпендикуляр направлен по нормали к α, поскольку он перпендикулярен a и c ∥ b. Поэтому его проекция тоже стягивается в M.',
      ),
    ],
  },
  {
    id: 'cube',
    part: 3,
    entry: { ...BASE, scene: 3 },
    question: 'Как найти расстояние между прямыми AB и DA₁ в кубе?',
    actions: [
      ask(),
      hold('На какой грани искать оба конца искомого отрезка?'),
      fade({ side: 1 }, 0.9),
      say(
        'AB ⟂ AD и AB ⟂ AA₁, поэтому AB перпендикулярно плоскости грани ADD₁A₁. Любая прямая этой грани через A перпендикулярна AB. Остаётся опустить перпендикуляр из A на DA₁.',
      ),
    ],
  },
  {
    id: 'cube-foot',
    part: 3,
    question: 'Где этот перпендикуляр в квадрате ADD₁A₁?',
    actions: [
      ask(),
      hold('Какое свойство диагоналей квадрата подскажет положение M?'),
      fade({ crossing: 1, boxPlan: 1 }, 0.9),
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
      hold('Передвиньте D. При растяжении останется ли основание перпендикуляра M в центре O?', true),
      move({ width: 4 }, 1.55),
      say(
        'Диагонали прямоугольника по-прежнему делятся пополам в O. Высота AM остаётся перпендикулярной DA₁, поэтому её основание M смещается вдоль диагонали.',
      ),
    ],
  },
  {
    id: 'rectangle-proof',
    part: 3,
    question: 'Как вычислить AM при AD = 4 см и AA₁ = 3 см?',
    actions: [
      ask(),
      fade({ area: 0.5 }, 0.65),
      hold('Найдите площадь треугольника ADA₁ по катетам. Как выразить ту же площадь через DA₁ и AM?'),
      fade({ area: 1 }, 0.7),
      say('Площадь равна 4 · 3/2 = 6 см². Также она равна 5 · AM/2, так как DA₁ = 5 см по Пифагору. Поэтому AM = 12/5 см.'),
    ],
  },
  {
    id: 'return-cube',
    part: 3,
    question: 'Как проверить ответ для куба с ребром 3 см?',
    actions: [
      ask(),
      fade({ area: 0 }, 0.4),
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
        'Угол при M в обоих треугольниках один и тот же. Передвиньте P по выделенному отрезку. При каком MP величина PQ′ = MP · 4/5 наименьшая?',
        true,
      ),
      move({ s: 2, t: 1.2 }, 1.4),
      fade({ witness: 1, segmentDone: 1 }, 0.55),
      say(
        'При MP = 2 см имеем PQ′ = 8/5 см, а Q лежит на медном отрезке. Высота QQ′ равна 3 см. По Пифагору PQ² = 3² + (8/5)², и минимум PQ равен 17/5 см.',
      ),
    ],
  },
};
