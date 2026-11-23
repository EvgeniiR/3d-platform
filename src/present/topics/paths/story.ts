import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { FIRST_TIE, SECOND_TIE } from './model';

export const TITLE = 'Почему путь по пяти граням бывает короче пути по трём?';
export const PARTS = ['Путь на поверхности', 'Комната Дьюдени', 'Как сравнить все пути'];
export const BASE: State = { open: 0, trace: 0, legs: 0, seam: 1.1, height: 1, alternate: 0, reveal: 0, seams: 0, proof: 0 };

const set = (values: State): Action => ({ kind: 'put', set: values, world: true });
const move = (values: State, duration = 1.2): Action => ({ kind: 'tween', set: values, rhythm: 'body', duration });
const draw = (values: State, duration = 0.7): Action => ({ kind: 'tween', set: values, rhythm: 'ink', duration });
const wait = (duration: number): Action => ({ kind: 'wait', duration });
const say = (text: string): Action => ({ kind: 'say', text });
const pause = (text: string): Action => ({ kind: 'hold', text });
const ask: Action = { kind: 'ask' };

export const TABLE: Table = {
  condition: 'Длина пути',
  columns: [
    {
      id: 'experiment',
      title: 'Измерения',
      rows: [
        { id: 'strand', name: 'нить', marked: true },
        { id: 'height', name: 'муха над полом', marked: true },
      ],
    },
    {
      id: 'equations',
      title: 'Квадраты длин',
      rows: [
        { id: 'sq3', name: 'L₃²', marked: true },
        { id: 'sq4', name: 'L₄²', marked: true },
        { id: 'sq5', name: 'L₅²', marked: true },
      ],
    },
    {
      id: 'routes',
      title: 'Отрезки на развёртках',
      rows: [
        { id: 'three', name: 'три грани', marked: true },
        { id: 'four', name: 'четыре грани', marked: true },
        { id: 'five', name: 'пять граней', marked: true },
        { id: 'six', name: 'шесть граней', marked: true },
        { id: 'winner', name: 'кратчайший путь', marked: true },
      ],
    },
  ],
};

// The question, room and original 40-foot route are problem 75 of H. E. Dudeney's The Canterbury Puzzles.
export const STEPS: Step[] = [
  {
    id: 'room',
    part: 0,
    question: 'Как пауку найти кратчайший путь по поверхности комнаты?',
    actions: [
      ask,
      say('Комната 30 × 12 × 12. На средних вертикалях противоположных торцов сидят паук в единице от потолка и муха в единице от пола.'),
    ],
  },
  {
    id: 'chord',
    part: 0,
    question: 'Можно ли просто соединить A и B отрезком?',
    actions: [
      set({ trace: 0 }),
      ask,
      draw({ trace: 1 }),
      say('Середина отрезка висит в воздухе. Паук может идти только по поверхности комнаты.'),
    ],
    branches: ['diagonal'],
  },
  {
    id: 'two-faces',
    part: 0,
    question: 'Как найти лучший переход через одно ребро?',
    actions: [
      set({ open: 0, seam: 1.1, trace: 0 }),
      ask,
      say('Сначала заменим комнату двумя гранями куба. Точку перехода C на общем ребре пока выберем произвольно.'),
      wait(1.7),
      draw({ trace: 1 }),
      move({ open: 1 }, 1.5),
      say('Грани раскрылись вокруг общего ребра. Переносить точку C на развёртке можно так же, как на стенах комнаты.'),
    ],
  },
  {
    id: 'crossing',
    part: 0,
    question: 'Где поставить точку C, чтобы нить была короче?',
    drag: true,
    actions: [ask, say('Передвигайте C вдоль сгиба. Сравните длину ломаной с длиной отрезка AB.')],
  },
  {
    id: 'straighten',
    part: 0,
    question: 'Почему прямая на развёртке даёт минимум?',
    actions: [
      ask,
      move({ seam: 3 }),
      draw({ reveal: 1 }),
      say('AC + CB ≥ AB. Равенство достигается, когда C лежит на отрезке AB и на общем ребре.'),
    ],
    branches: ['cube-fold'],
  },
  {
    id: 'ceiling',
    part: 1,
    question: 'Сколько пройдёт паук через потолок?',
    actions: [
      set({ open: 0, trace: 0, legs: 0, reveal: 0, height: 1 }),
      ask,
      draw({ trace: 1 }, 1.1),
      move({ open: 1 }, 1.4),
      draw({ legs: 1 }),
      say('На развёртке торцы примыкают к потолку с двух сторон. Три отрезка дают 1 + 30 + 11 = 42.'),
    ],
  },
  {
    id: 'four-faces',
    part: 1,
    question: 'Что изменит ещё один поворот?',
    actions: [
      set({ open: 0, trace: 0, legs: 0 }),
      ask,
      move({ open: 1 }, 1.5),
      draw({ trace: 1 }, 1),
      draw({ legs: 1 }),
      say('Катеты равны 1 + 30 + 6 = 37 и 6 + 11 = 17. По теореме Пифагора длина пути равна √1658.'),
    ],
  },
  {
    id: 'five-faces',
    part: 1,
    question: 'Что получится, если захватить ещё и пол?',
    actions: [
      set({ open: 0, trace: 0, legs: 0 }),
      ask,
      pause('Предскажите, удастся ли сократить путь ещё раз.'),
      move({ open: 1 }, 1.7),
      draw({ trace: 1 }, 1.4),
      draw({ legs: 1 }, 0.6),
      say('По горизонтали 1 + 30 + 1 = 32, по вертикали 6 + 12 + 6 = 24. По теореме Пифагора AB = 40.'),
    ],
  },
  {
    id: 'fold-back',
    part: 1,
    question: 'Где пройдёт нить на сложенных гранях?',
    drag: true,
    actions: [
      set({ legs: 0, seams: 0 }),
      ask,
      move({ open: 0 }, 1.8),
      draw({ seams: 4 }, 1.8),
      say('Четыре метки остаются на рёбрах. Части нити встречаются в них при любом сгибе.'),
    ],
    branches: ['mirror'],
  },
  {
    id: 'simple-chains',
    part: 2,
    question: 'Может ли кратчайший путь вернуться на прежнюю грань?',
    actions: [
      set({ trace: 0, reveal: 0 }),
      ask,
      draw({ trace: 1 }),
      draw({ reveal: 1 }),
      say('Берём P до выхода, Q после возврата. Отрезок PQ лежит в грани. Точка T вне её плоскости, поэтому длина обхода ≥ PT + TQ > PQ.'),
    ],
    branches: ['vertex'],
  },
  {
    id: 'bad-net',
    part: 2,
    question: 'Всякий ли отрезок на чертеже задаёт путь?',
    actions: [
      set({ open: 1, trace: 0, legs: 0 }),
      ask,
      pause('Пересечёт ли AB выделенный сгиб с торцевой стеной внутри развёртки?'),
      draw({ trace: 1 }, 1.2),
      say('На этой полосе AB выходит через край и лишь затем попадает на торец. Между метками пришлось бы пройти по воздуху.'),
    ],
  },
  {
    id: 'compare',
    part: 2,
    question: 'Как доказать, что короче 40 здесь не пройти?',
    actions: [
      set({ reveal: 0 }),
      ask,
      draw({ reveal: 1 }, 1.15),
      say(
        'Проверяем 28 полос. При этой высоте прямой проход есть по трём, четырём и пяти граням. Минимальные длины в этих семействах — 42, √1658 и 40.',
      ),
    ],
    branches: ['count'],
  },
  {
    id: 'move-fly',
    part: 2,
    question: 'Как изменится лучший путь, если муха поднимется?',
    drag: true,
    actions: [
      set({ height: 1, trace: 1 }),
      ask,
      say('На комнате показан один из кратчайших путей. Когда выигрывают два семейства, видны оба варианта.'),
    ],
    branches: ['thresholds'],
  },
  {
    id: 'finish',
    part: 2,
    question: 'Как искать кратчайший путь на поверхности многогранника?',
    actions: [
      set({ height: 1, open: 0, trace: 1, legs: 0 }),
      ask,
      move({ open: 1 }, 1.4),
      say('Разверните каждую полосу. Отрезок должен пересечь общие рёбра по порядку, не покидая граней. Сравните длины таких отрезков.'),
    ],
  },
  {
    id: 'workspace',
    part: 2,
    question: 'Какова длина участка на потолке?',
    branches: ['dimensions'],
    actions: [
      set({ open: 1, trace: 1, reveal: 0 }),
      ask,
      draw({ reveal: 1 }),
      say('В чертеже паук P, муха Q. Весь путь через M, N, K и L равен 40. Найдите длину его участка MN на потолке.'),
    ],
  },
];

export const BRANCHES: Record<string, Branch> = {
  dimensions: {
    label: 'Вспомнить условие',
    question: 'Какие размеры нужны для участка MN?',
    actions: [
      set({ alternate: 6, legs: 1 }),
      ask,
      say(
        'Комната 30 × 12 × 12. На средних вертикалях торцов P на 1 ниже потолка, Q на 1 выше пола. На развёртке от P до Q 32 вправо и 24 вверх.',
      ),
    ],
  },
  diagonal: {
    label: 'А пространственная диагональ?',
    question: 'Может ли паук пройти по диагонали комнаты?',
    actions: [
      set({ alternate: 1, trace: 0 }),
      ask,
      draw({ trace: 1 }),
      say('Пространственная диагональ соединяет противоположные вершины и проходит внутри комнаты. Точки A и B лежат на торцевых стенах.'),
    ],
  },
  'cube-fold': {
    label: 'Сложить куб',
    question: 'Сохраняется ли минимум после сгибания?',
    actions: [
      ask,
      move({ open: 0 }, 1.4),
      say('При любом выборе C сгибание сохраняет обе части нити. Значит, сохраняется и наименьшая длина.'),
    ],
  },
  mirror: {
    label: 'Обойти с другой стороны',
    question: 'Единственный ли это путь длины 40?',
    actions: [
      set({ alternate: 2, open: 0, trace: 0 }),
      ask,
      draw({ trace: 1 }, 1.3),
      say('Отражение в средней плоскости комнаты переставляет боковые стены и оставляет A и B на месте. Получаем второй путь длины 40.'),
    ],
  },
  vertex: {
    label: 'А если пойти через вершину?',
    question: 'Может ли путь выиграть, проходя через вершину?',
    actions: [
      set({ alternate: 3, reveal: 0 }),
      ask,
      draw({ reveal: 1 }),
      say('У вершины куба O два сектора поверхности дают 3 × 90° = 270°. Один меньше 180°, поэтому в нём PQ < PO + OQ.'),
    ],
  },
  count: {
    returnMode: 'direct',
    label: 'Проверить все 28 полос',
    question: 'Сколько способов пройти от торца к торцу?',
    actions: [
      set({ alternate: 4, reveal: 0 }),
      ask,
      pause('Выберите первую грань пояса. Сколько продолжений дадут ещё одна, две или три грани?'),
      draw({ reveal: 1 }),
      say(
        'В каждой строке семь полос. Числа — квадраты длин, крестик — отрезок выходит из полосы. Наименьшее число 1600 встречается дважды.',
      ),
    ],
  },
  thresholds: {
    returnMode: 'direct',
    label: 'Найти точные равенства',
    question: 'При каких высотах меняется победитель?',
    actions: [
      set({ alternate: 5, height: 1, proof: 0 }),
      ask,
      pause('При какой высоте равны длины путей по пяти и четырём граням? Решите 98h − 156 = 0.'),
      wait(0.25),
      set({ proof: 1 }),
      move({ height: FIRST_TIE }, 1),
      set({ proof: 2 }),
      pause('Теперь сравните четыре и три грани. При какой высоте выполняется 50h − 156 = 0?'),
      wait(0.25),
      set({ proof: 3 }),
      move({ height: SECOND_TIE }, 1),
      say('Четыре и пять граней дают равные длины при h = 78/49, три и четыре — при h = 78/25.'),
    ],
  },
};
