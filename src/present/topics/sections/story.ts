import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { cubeSection, SWEEP_EXTENT, SWEEP_NORMAL, EVENT_SHARE, EVENT_STOPS, SWEEP_EXAMPLES } from './model';

const EVENT_AFTER = 'За вершиной D общая точка сменяется отрезком на выделенной грани. Этот отрезок становится пятой стороной.';

export const TITLE = 'Сколько сторон может быть у сечения куба?';
export const PARTS = ['Разрез куба', 'Число сторон', 'Построение по следам', 'Правильный шестиугольник', 'Тетраэдр'];
export const GUIDE = {
  prerequisites:
    'В основном показе достаточно знать грани и рёбра куба. Для построений пригодится прямая пересечения плоскостей, для доказательства правильности — средняя линия треугольника.',
  outcomes:
    'Получите сечения с 3, 4, 5 и 6 сторонами и выясните, почему седьмой стороны быть не может. Отдельно можно построить сечение по трём точкам, доказать правильность шестиугольника и применить метод следов в тетраэдре.',
};
export const BASE: State = {
  scene: 0,
  visible: 1,
  guess: 0,
  split: 0,
  flat: 0,
  cut: 0,
  project: 0,
  drops: 0,
  throughP: 0,
  facePair: 0,
  proof: 0,
  witness: 0,
  radiusPoint: 0,
  otherTrace: 0,
  extension: 0,
  bottom: 0,
  trace: 0,
  spokes: 0,
  tilt: 0,
  share: 0.5,
  gallery: 0,
  support: 0,
  r: 0.5,
  q: 0.25,
  tetraLines: 0,
  tetraExtension: 0,
  tetraAcross: 0,
  tetraFill: 0,
  transfer: 0,
  parallel: 0,
  corner: 0,
  cornerHeight: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text: string): Action => ({ kind: 'hold', text });
const put = (set: State): Action => ({ kind: 'put', set });
const move = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'body', set, duration });
const draw = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'ink', set, duration });
const fade = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'fade', set, duration });

export const OPEN_CUT_ANSWER = 'Сечение — весь шестиугольник вместе с внутренними точками. Он виден на обеих половинах куба.';
export const STEPS: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    entry: BASE,
    question: TITLE,
    actions: [ask(), say('Три точки, не лежащие на одной прямой, задают плоскость. Её общая часть с кубом называется сечением.')],
  },
  {
    id: 'triangle',
    part: 0,
    question: 'Если соединить три точки, получится граница сечения?',
    actions: [
      ask(),
      draw({ guess: 1 }, 1.1),
      hold('Назовите грани, на которых лежит P. Есть ли на одной из них точка Q или R?'),
      fade({ facePair: 1 }, 0.65),
      say(
        'Каждая сторона сечения лежит на грани куба. Ни у одной пары из P, Q и R нет общей грани, поэтому отрезки PQ, QR и RP проходят внутри куба, кроме концов.',
      ),
    ],
  },
  {
    id: 'open-cut',
    part: 0,
    question: 'Что откроется, если раздвинуть части куба?',
    drag: true,
    actions: [
      ask(),
      fade({ facePair: 0 }, 0.35),
      hold('Сколько вершин вы ожидаете увидеть на срезе?'),
      move({ split: 0.92, cut: 1 }, 1.65),
      say(OPEN_CUT_ANSWER),
    ],
  },
  {
    id: 'face-on',
    part: 0,
    question: 'Где оказались стороны треугольника PQR?',
    actions: [
      ask(),
      move({ flat: 1 }, 1.25),
      say('При взгляде прямо на срез видно, что P, Q и R идут через одну вершину. Стороны PQR — диагонали сечения.'),
    ],
  },
  {
    id: 'tilt',
    part: 1,
    entry: { ...BASE, scene: 1 },
    question: 'Все ли шестиугольные сечения правильные?',
    actions: [
      ask(),
      hold('Повернём плоскость вокруг центра куба. Что может измениться у шестиугольника при таком повороте?'),
      move({ tilt: 1 }, 1.5),
      say('Плоскость повернулась вокруг центра куба. Сторон всё ещё шесть, но теперь не все стороны равны.'),
    ],
  },
  {
    id: 'sweep',
    selectedAnswer: ({ share }) => {
      const count = cubeSection(SWEEP_NORMAL, share * SWEEP_EXTENT).length;
      if (!count) return 'Плоскость прошла мимо куба. У неё нет общих точек с кубом.';
      if (count === 1) return 'Плоскость касается куба в одной вершине. Здесь ещё нет стороны многоугольника.';
      return { source: 'Число сторон сечения — {{0}}. Найдите для каждой стороны грань куба, на которой она лежит.', values: [count] };
    },
    part: 1,
    question: 'Как меняется сечение, если сохранить наклон плоскости?',
    drag: true,
    actions: [
      ask(),
      move({ share: SWEEP_EXAMPLES[0].share }, 1.4),
      say('Справа сечение показано без искажения формы. Выберите число сторон или двигайте плоскость за кольцо.'),
    ],
  },
  {
    id: 'vertex-event',
    selectedAnswer: ({ share }) => {
      if (share < EVENT_SHARE)
        return 'Сечение — четырёхугольник. Прямая на виде справа проходит мимо выделенной грани, поэтому эта грань ещё не даёт стороны.';
      if (share === EVENT_SHARE)
        return 'Плоскость касается выделенной грани только в D. Одна точка не образует стороны, поэтому у сечения по-прежнему четыре стороны.';
      return EVENT_AFTER;
    },
    part: 1,
    question: 'Откуда берётся пятая сторона?',
    drag: true,
    actions: [
      ask(),
      move({ share: EVENT_STOPS[0].share }, 0.72),
      hold('Выделена грань, которой плоскость ещё не достигла. Где они встретятся?'),
      move({ share: EVENT_SHARE }, 0.95),
      hold('Плоскость встретила грань только в точке D. Что появится на этой грани при дальнейшем движении?'),
      move({ share: EVENT_STOPS[2].share }, 1.12),
      say(EVENT_AFTER),
    ],
  },
  {
    id: 'maximum',
    part: 1,
    question: 'Может ли появиться седьмая сторона?',
    drag: true,
    end: true,
    branches: ['contacts'],
    actions: [
      ask(),
      hold('Плоскость проходит через внутренность куба. Сколько сторон сечения может дать одна грань?'),
      move({ share: SWEEP_EXAMPLES[3].share, gallery: 1 }, 0.85),
      say(
        'Каждая сторона лежит на грани. Прямая пересечения плоскостей даёт в выпуклой грани не более одной стороны. Граней шесть, а у многоугольника не меньше трёх сторон. Справа — все четыре случая.',
      ),
    ],
  },
  {
    id: 'projection',
    part: 2,
    entry: { ...BASE, project: 1, throughP: 1 },
    question: 'Как построить след плоскости PQR на основании?',
    actions: [
      ask(),
      hold('След на основании — прямая пересечения плоскости PQR с плоскостью основания. Точка P уже на ней. Как найти ещё одну точку?'),
      draw({ drops: 1 }, 0.85),
      hold('Возьмём прямую QR в секущей плоскости и спроецируем её на основание. Где у прямой и её проекции окажется общая точка?'),
      draw({ extension: 1 }, 1.1),
      say('Точка X на QR совпадает со своей проекцией. Она лежит и в секущей плоскости, и в плоскости основания.'),
    ],
  },
  {
    id: 'bottom-trace',
    part: 2,
    question: 'Как использовать точку X за пределами куба?',
    actions: [
      ask(),
      hold('Какие две построенные точки лежат сразу в обеих плоскостях? Проведите через них прямую мысленно.'),
      draw({ bottom: 1, trace: 1 }, 1.2),
      say('И X, и P лежат в плоскости PQR и в плоскости основания. Прямая XP — их след. Внутри нижней грани остаётся сторона PU.'),
    ],
  },
  {
    id: 'parallel-faces',
    part: 2,
    question: 'Как перенести след на противоположную грань?',
    actions: [
      ask(),
      fade({ project: 0, extension: 0, drops: 0, throughP: 0, bottom: 0 }, 0.75),
      draw({ trace: 2 }, 0.7),
      hold('Как пройдёт след той же плоскости через R на параллельной грани?'),
      draw({ trace: 3 }, 0.72),
      say('На параллельных гранях следы одной секущей плоскости параллельны. Через R проводим RW параллельно UQ.'),
    ],
  },
  {
    id: 'closed-contour',
    part: 2,
    end: true,
    question: 'Где находится последняя вершина?',
    branches: ['other-trace'],
    actions: [
      ask(),
      draw({ trace: 4 }, 0.65),
      hold('W и P лежат на одной грани. Как использовать PW на противоположной грани?'),
      draw({ trace: 5 }, 0.7),
      hold('Через Q провели прямую, параллельную PW, и нашли V. С какой точкой на верхней грани нужно соединить V?'),
      draw({ trace: 6 }, 0.7),
      fade({ cut: 1 }, 0.55),
      say('Соединяем V и R на верхней грани. Контур PUQVRW замкнулся.'),
    ],
  },
  {
    id: 'midpoints',
    part: 3,
    entry: { ...BASE, proof: 1 },
    question: 'Почему P одинаково удалена от вершин A и C₁?',
    actions: [
      ask(),
      hold('Сравните катеты двух прямоугольных треугольников с общей вершиной P.'),
      draw({ witness: 1 }, 0.65),
      say('В треугольниках ABP и C₁CP катеты равны ребру куба и его половине. Равны и гипотенузы AP и C₁P.'),
    ],
  },
  {
    id: 'midplane',
    part: 3,
    question: 'Почему U, V и W тоже середины рёбер?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.27),
      put({ proof: 2, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('Для каждой отмеченной середины повторяются те же два треугольника. Где лежат точки, равноудалённые от A и C₁?'),
      draw({ witness: 1 }, 0.8),
      say(
        'Для каждой отмеченной середины M верно AM = C₁M. Медиана MO равнобедренного треугольника перпендикулярна AC₁. Все шесть середин лежат в плоскости через O, перпендикулярной AC₁. Это плоскость PQR.',
      ),
    ],
  },
  {
    id: 'side',
    part: 3,
    question: 'Как длина стороны PU связана с диагональю грани?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.24),
      put({ proof: 3, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('P и U — середины двух сторон треугольника BCD. Найдите его третью сторону.'),
      draw({ witness: 1 }, 0.68),
      say(
        'PU — средняя линия треугольника BCD и равна половине BD. Любая сторона сечения соединяет середины соседних рёбер одной грани, поэтому равна её полудиагонали.',
      ),
    ],
  },
  {
    id: 'radius',
    selectedAnswer: ({ radiusPoint }) =>
      radiusPoint === 0
        ? 'В треугольнике CBA₁ точки P и O — середины CB и CA₁. Значит, OP = BA₁/2. Отрезок BA₁ — диагональ грани.'
        : 'В треугольнике CDA₁ точки U и O — середины CD и CA₁. Значит, OU = DA₁/2. Диагонали квадратных граней равны, поэтому OU = OP.',
    part: 3,
    drag: true,
    question: 'Почему отрезки из O равны сторонам?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.24),
      put({ proof: 4, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('P и O — середины CB и CA₁. С какой диагональю грани сравнить OP и как связаны их длины?'),
      draw({ witness: 1 }, 0.68),
      say(
        'Из конца ребра проведём диагональ куба. Её середина O и середина ребра задают среднюю линию. Третья сторона треугольника — диагональ грани.',
      ),
    ],
  },
  {
    id: 'regular',
    part: 3,
    end: true,
    question: 'Почему этот шестиугольник правильный?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.25),
      put({ proof: 0, flat: 1, cut: 1, trace: 6 }),
      fade({ visible: 1 }, 0.35),
      draw({ spokes: 1 }, 0.85),
      say(
        'Стороны и отрезки из O к вершинам равны полудиагонали грани. Значит, все шесть треугольников с вершиной O равносторонние. Стороны шестиугольника равны, а каждый его угол равен 120°.',
      ),
    ],
  },
  {
    id: 'tetrahedron',
    part: 4,
    entry: { ...BASE, scene: 2 },
    question: 'Будет ли треугольником сечение тетраэдра плоскостью PQR?',
    actions: [
      ask(),
      hold('Какие пары из P, Q и R лежат на одной грани? Какие отрезки уже можно провести?'),
      draw({ tetraLines: 1 }, 0.95),
      say('PQ лежит на грани ABC, PR — на ABD. Точка R общая для плоскостей PQR и BCD. Где найти вторую?'),
    ],
  },
  {
    id: 'outside',
    part: 4,
    question: 'Зачем продолжать ребро BC?',
    actions: [
      ask(),
      hold('Выберите прямую, которая лежит в плоскости PQR и пересекает плоскость грани BCD.'),
      draw({ tetraExtension: 1 }, 1.08),
      say('Продолжения PQ и BC пересекаются в X вне тетраэдра. X принадлежит и секущей плоскости, и плоскости BCD.'),
    ],
  },
  {
    id: 'fourth',
    part: 4,
    question: 'Как найдётся четвёртая вершина T?',
    drag: true,
    branches: ['parallel'],
    actions: [
      ask(),
      hold('X и R лежат в плоскости сечения и в плоскости BCD. Какой прямой нужно пересечь ребро CD?'),
      draw({ tetraAcross: 1 }, 1.05),
      fade({ tetraFill: 1 }, 0.5),
      say('Прямая XR пересекает CD в точке T. Двигайте R по ребру BD и следите, как за ней движется T.'),
    ],
  },
  {
    id: 'closed-tetra',
    part: 4,
    question: 'Как проверить, что сечение построено целиком?',
    actions: [
      ask(),
      fade({ tetraExtension: 0, tetraAcross: 0 }, 0.75),
      say('PQ, QT, TR и RP замыкают контур на четырёх гранях тетраэдра. Каждая из них уже дала одну сторону.'),
    ],
  },
  {
    id: 'finish',
    part: 4,
    question: 'А если R взять на ребре AD?',
    end: true,
    branches: ['corner'],
    actions: [
      ask(),
      fade({ tetraFill: 0, tetraLines: 0 }, 0.4),
      fade({ visible: 0 }, 0.25),
      put({ transfer: 1 }),
      fade({ visible: 1 }, 0.35),
      hold('Теперь на трёх рёбрах из A по одной точке. Какие пары лежат на одной грани?'),
      draw({ tetraLines: 1 }, 1.3),
      fade({ tetraFill: 1 }, 0.45),
      say('PQ лежит на ABC, QR — на ACD, RP — на ABD. Три стороны замкнулись, поэтому сечение — треугольник.'),
    ],
  },
];

export const BRANCHES: Readonly<Record<string, Branch>> = {
  'other-trace': {
    label: 'Найти V иначе',
    question: 'Можно ли получить V, начав с точки R?',
    actions: [
      ask(),
      fade({ cut: 0 }, 0.3),
      draw({ trace: 4 }, 0.55),
      hold('Снизу уже построен PU. Как провести след на верхней грани через R?'),
      draw({ otherTrace: 1 }, 0.7),
      draw({ otherTrace: 2 }, 0.55),
      fade({ cut: 1 }, 0.35),
      say('Через R на верхней грани проводим прямую, параллельную PU. Она приходит в ту же точку V. Остаётся соединить V с Q.'),
    ],
  },
  contacts: {
    label: 'Касание',
    question: 'Как плоскость может касаться куба, не проходя внутрь?',
    actions: [
      ask(),
      move({ gallery: 0, share: 0 }, 0.8),
      hold('Общая часть — одна вершина. Что изменится, если повернуть плоскость до ближайшего ребра?'),
      move({ support: 1 }, 0.85),
      hold('Сейчас общая часть — ребро. Каким будет пересечение, когда плоскость пройдёт через всю грань?'),
      move({ support: 2 }, 0.85),
      hold('Сколько общих точек у куба и плоскости теперь?'),
      say('Общих точек бесконечно много. Они заполняют всю квадратную грань. При касании в вершине или по ребру площадь равна нулю.'),
    ],
  },
  parallel: {
    label: 'Параллельный след',
    question: 'Что делать, если PQ параллельна BC?',
    actions: [
      ask(),
      fade({ tetraAcross: 0, tetraFill: 0 }, 0.35),
      fade({ tetraExtension: 0 }, 0.35),
      move({ q: 0.5 }, 1),
      hold('Теперь PQ — средняя линия треугольника ABC. Какое направление имеет след через R?'),
      draw({ parallel: 1, tetraFill: 1 }, 1),
      say(
        'Обе плоскости содержат прямые одного направления, PQ и BC. Их общая прямая через R имеет то же направление и пересекает CD в точке T.',
      ),
    ],
  },
  corner: {
    label: 'Срез вершины',
    question: 'Как получить треугольное сечение тетраэдра?',
    actions: [
      fade({ visible: 0 }, 0.32),
      put({ corner: 1 }),
      fade({ visible: 1 }, 0.32),
      ask(),
      hold('Какие три ребра пересечёт плоскость, параллельная основанию ABC?'),
      move({ cornerHeight: 0.55 }, 1.1),
      say(
        'Внутри тетраэдра плоскость, параллельная ABC, пересекает DA, DB и DC. Сечение — треугольник. Четыре грани дают не больше четырёх сторон.',
      ),
    ],
  },
};

export const TABLE: Table = {
  condition: 'Плоское сечение',
  columns: [
    {
      id: 'section',
      title: 'На чертеже',
      rows: [
        { id: 'given', name: 'Даны', marked: true },
        { id: 'point', name: 'Точка X', marked: true },
        { id: 'meet', name: 'След', marked: true },
        { id: 'sides', name: 'Сторон', marked: true },
        { id: 'faceContact', name: 'Пересечение с выделенной гранью', marked: true },
        { id: 'shape', name: 'Пересечение', marked: true },
        { id: 'br', name: 'BR / BD', marked: true },
        { id: 'ct', name: 'CT / CD', marked: true },
        { id: 'length', name: 'Сравнение длин', marked: true },
        { id: 'cubeCounts', name: 'Стороны сечения куба', marked: true },
        { id: 'tetraCounts', name: 'Стороны сечения тетраэдра', marked: true },
      ],
    },
  ],
};
