import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { auditCandidate } from './proofDiagrams';
import { FIRST_TIE, SECOND_TIE, winningFaceCounts } from './model';

export const TITLE = 'Как пауку найти кратчайший путь по поверхности комнаты?';
export const PARTS = ['Путь на поверхности', 'Паук и муха', 'Как сравнить все пути', 'Если муха поднимется'];
export const GUIDE = {
  prerequisites: 'Неравенство треугольника, теорема Пифагора, подобие треугольников.',
  outcomes:
    'В задаче Генри Дьюдени «Паук и муха» нужно найти кратчайший путь по поверхности комнаты. Сначала предложите маршрут, затем сравните развёртки. В части «Как сравнить все пути» класс докажет минимум.',
};
export const BASE: State = {
  open: 0,
  trace: 0,
  legs: 0,
  seam: 1.1,
  height: 1,
  reveal: 0,
  seams: 0,
  proof: 0,
  firstWall: 0,
  continuation: 3,
  proofFamily: 3,
};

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
      id: 'audit',
      title: 'Выбранная полоса',
      rows: [
        { id: 'status', name: 'Проверка переходов', marked: true },
        { id: 'deltaU', name: '|Δu|', marked: true },
        { id: 'deltaV', name: '|Δv|', marked: true },
        { id: 'square', name: 'AB²', marked: true },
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
        { id: 'ceilingLength', name: 'участок MN', marked: true },
      ],
    },
  ],
};

// The question, room and original 40-foot route are problem 75 of H. E. Dudeney's The Canterbury Puzzles.
export const STEPS: Step[] = [
  {
    id: 'room',
    part: 0,
    entry: { ...BASE },
    question: TITLE,
    actions: [
      ask,
      say(
        'Комната 30 × 12 × 12 футов. Паук и муха на противоположных стенах, посередине по ширине. Паук на фут ниже потолка, муха на фут выше пола.',
      ),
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
    entry: { ...BASE },
    question: 'Сколько пройдёт паук через потолок?',
    actions: [
      ask,
      pause(
        'В задаче Генри Дьюдени длина комнаты 30 футов, высота — 12. Паук на фут ниже потолка, муха на фут выше пола. Какие три отрезка составят путь через потолок?',
      ),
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
      pause('Путь длины 40 найден. Что ещё нужно проверить, чтобы назвать его кратчайшим?'),
      move({ open: 0 }, 1.8),
      draw({ seams: 4 }, 1.8),
      say(
        'Путь длины 40 действительно проходит по пяти граням. Может ли другой путь быть короче? Это проверим в части «Как сравнить все пути».',
      ),
    ],
    branches: ['mirror'],
  },
  {
    id: 'simple-chains',
    part: 2,
    entry: { ...BASE },
    question: 'Может ли кратчайший путь вернуться на прежнюю грань?',
    actions: [
      ask,
      draw({ trace: 1 }),
      draw({ reveal: 1 }),
      say('Берём P до выхода, Q после возврата. Отрезок PQ лежит в грани. Точка T вне её плоскости, поэтому длина обхода ≥ PT + TQ > PQ.'),
    ],
  },
  {
    id: 'vertex-rule',
    part: 2,
    question: 'Как сократить путь через вершину?',
    actions: [
      set({ reveal: 0 }),
      ask,
      draw({ reveal: 1 }),
      say('У вершины три прямых угла. Угол меньшего сектора < 180°. На его развёртке PQ срезает путь вблизи вершины.'),
    ],
    branches: ['vertex'],
  },
  {
    id: 'turning',
    part: 2,
    question: 'Что выдаёт лишний поворот на ребре?',
    actions: [
      set({ ...BASE, open: 1, seam: 1.1, trace: 1 }),
      ask,
      pause('На двух раскрытых гранях найдите участок, который можно срезать.'),
      draw({ reveal: 1 }),
      move({ seam: 3 }),
      say(
        'При раскрытии вдоль ребра любой излом можно срезать. Идти вдоль ребра тоже нельзя: чтобы начать или закончить, придётся повернуть или пройти вершину. Остаётся один отрезок.',
      ),
    ],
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
    end: true,
    question: 'Как доказать, что короче 40 здесь не пройти?',
    actions: [
      set({ reveal: 0 }),
      ask,
      pause('Между торцами четыре грани образуют пояс. Сколько полос можно составить без повторения граней?'),
      draw({ reveal: 1 }, 1.15),
      say(
        'С каждой из четырёх первых граней есть семь продолжений. Среди 28 полос наименьший квадрат длины равен 1600. Значит, кратчайший путь равен 40.',
      ),
    ],
    branches: ['count'],
  },
  {
    id: 'move-fly',
    selectedAnswer: ({ height }) => {
      const [first, second] = winningFaceCounts(height);
      if (second)
        return {
          source: 'На этой высоте пути по {{0}} и по {{1}} граням одинаково коротки. На двух развёртках справа видны оба варианта.',
          values: [first, second],
        };
      return {
        source:
          'У кратчайшего пути число граней — {{0}}. Проследите его на комнате и на полосе справа. Длины для остальных семейств приведены в таблице.',
        values: [first],
      };
    },
    part: 3,
    entry: { ...BASE, trace: 1 },
    question: 'Как изменится лучший путь, если муха поднимется?',
    drag: true,
    actions: [
      set({ height: 1, trace: 1 }),
      ask,
      pause(
        'Когда муха в единице от пола, кратчайший путь проходит по пяти граням. Будут ли нужны все пять, если муха поднимется до середины стены?',
      ),
      wait(0.25),
      set({ reveal: 1 }),
      say(
        'Поднимите муху от 1 до 6. Цветные полосы на шкале показывают, сколько граней проходит кратчайший путь. На границах видны представители обоих семейств.',
      ),
    ],
    branches: ['thresholds'],
  },
  {
    id: 'height-bounds',
    selectedAnswer: ({ proofFamily }) =>
      [
        'Среди путей по трём граням путь через потолок имеет длину 43 − h. При 1 ≤ h ≤ 6 он не длиннее путей через пол или боковую стену.',
        'В столбце разностей вычтен квадрат длины пути «потолок → стена». Все разности неотрицательны. Значит, этот путь кратчайший среди четырёхгранных.',
        'Среди путей по пяти граням минимум даёт полоса от потолка через стену к полу. Её катеты на развёртке равны 31 + h и 24.',
        'Для шести граней квадрат длины не меньше 37² + 31². Это больше 42², а путь через потолок имеет длину не более 42. Шесть граней не дают минимума.',
      ][proofFamily],
    part: 3,
    question: 'Какие полосы могут выиграть?',
    drag: true,
    actions: [
      set({ height: 1, open: 1, trace: 1, legs: 1, reveal: 0, proofFamily: 1 }),
      ask,
      pause('При h = 1 сложите отрезки на каждом синем катете. Как найти квадрат длины пути AB по этой развёртке?'),
      wait(0.25),
      set({ reveal: 1 }),
      say(
        'При h = 1 катеты равны 37 и 17. По теореме Пифагора L² = 37² + 17² = 1658. В первой строке AB² − L² = 0, потому что путь сравнивается с самим собой.',
      ),
    ],
  },
  {
    id: 'finish',
    part: 3,
    question: 'Как найти кратчайший путь?',
    actions: [
      set({ height: 1, open: 0, trace: 1, legs: 0 }),
      ask,
      move({ open: 1 }, 1.4),
      say('Разверните полосы без повторения граней. Сравните длины отрезков, идущих по граням через сгибы по порядку.'),
    ],
  },
  {
    id: 'workspace',
    part: 3,
    question: 'Какова длина участка на потолке?',
    branches: ['dimensions'],
    actions: [
      set({ open: 1, trace: 1, reveal: 0 }),
      ask,
      pause('Путь PQ длины 40 пересекает потолок между M и N. Как извлечь длину одного участка из всей развёртки?'),
      draw({ reveal: 1 }),
      say(
        'На развёртке PQ идёт на 32 вправо и 24 вверх. Участок MN начинается на сгибе u = 0 и заканчивается на v = 12. Найдите его горизонтальную проекцию.',
      ),
    ],
  },
];

export const BRANCHES: Record<string, Branch> = {
  dimensions: {
    label: 'Проверить длину MN',
    question: 'Как найти длину MN по подобию?',
    actions: [
      set({ legs: 1, proof: 0 }),
      ask,
      draw({ proof: 1 }),
      say(
        'От P до N подъём 6, то есть четверть подъёма до Q. Значит, до N по горизонтали 8. До M — 1. По подобию MN = 40 · (8 − 1)/32 = 35/4.',
      ),
    ],
  },
  diagonal: {
    label: 'А пространственная диагональ?',
    question: 'Может ли паук пройти по диагонали комнаты?',
    actions: [
      set({ trace: 0 }),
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
      set({ open: 0, trace: 0 }),
      ask,
      draw({ trace: 1 }, 1.3),
      say('Отражение в средней плоскости комнаты переставляет боковые стены и оставляет A и B на месте. Получаем второй путь длины 40.'),
    ],
  },
  vertex: {
    label: 'Почему сектор меньше 180°',
    question: 'Что получится, если разрезать поверхность вдоль OR?',
    actions: [
      set({ reveal: 0 }),
      ask,
      draw({ reveal: 1 }),
      say(
        'При вершине O сходятся три угла граней по 90°. Из двух секторов между OP и OQ меньший не больше 270°/2 = 135°. В нём отрезок PQ короче пути через O.',
      ),
    ],
  },
  count: {
    selectedAnswer: ({ firstWall, continuation }) => {
      const strip = auditCandidate(firstWall, continuation);
      if (!strip.valid) return 'Отрезок выходит за край полосы в точке X. Его длину нельзя сравнивать с длинами путей на поверхности.';
      return {
        source: 'Отрезок пересекает сгибы по порядку и остаётся на полосе. Его квадрат длины {{0}} можно включить в сравнение.',
        values: [strip.length2],
      };
    },
    returnMode: 'direct',
    drag: true,
    label: 'Проверить все 28 полос',
    question: 'Для каких полос отрезок AB задаёт путь?',
    actions: [
      set({ reveal: 0, firstWall: 0, continuation: 3 }),
      ask,
      {
        kind: 'hold',
        text: 'Выберите первую грань и направление. Предскажите, останется ли отрезок AB на этой полосе.',
        interactive: true,
        keepChoices: true,
      },
      draw({ reveal: 1 }),
      say('В строке выбранной первой грани стоят квадраты длин допустимых отрезков. Крестик означает выход за край бумаги.'),
    ],
  },
  thresholds: {
    returnMode: 'direct',
    label: 'Найти точные равенства',
    question: 'При каких высотах меняется победитель?',
    actions: [
      set({ height: 1, proof: 0 }),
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
