import type { Action, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';

export const TITLE = 'Сколько сторон может быть у сечения куба?';
export const PARTS = ['Три точки', 'Следы на гранях', 'Движение плоскости', 'Тетраэдр'];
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
  otherTrace: 0,
  extension: 0,
  bottom: 0,
  trace: 0,
  spokes: 0,
  tilt: 0,
  share: 0.5,
  support: 0,
  r: 0.5,
  q: 0.25,
  tetraLines: 0,
  tetraExtension: 0,
  tetraAcross: 0,
  tetraFill: 0,
  parallel: 0,
  corner: 0,
  cornerHeight: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text = 'Как вы думаете?'): Action => ({ kind: 'hold', text });
const wait = (duration: number): Action => ({ kind: 'wait', duration });
const put = (set: State): Action => ({ kind: 'put', set });
const move = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'body', set, duration });
const draw = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'ink', set, duration });
const fade = (set: State, duration: number): Action => ({ kind: 'tween', rhythm: 'fade', set, duration });

export const OPEN_CUT_ANSWER = 'На обеих частях виден шестиугольник. Это и есть сечение куба.';
export const STEPS: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    question: TITLE,
    actions: [ask(), say('P, Q и R — середины трёх рёбер. Какую фигуру вы ожидаете увидеть на срезе через эти точки?')],
  },
  {
    id: 'triangle',
    part: 0,
    question: 'Если соединить три точки, получится граница сечения?',
    actions: [
      ask(),
      draw({ guess: 1 }, 1.1),
      hold(),
      fade({ facePair: 1 }, 0.65),
      say('На двух гранях, сходящихся у P, нет ни Q, ни R. Так же проверяются остальные пары. Стороны треугольника проходят внутри куба.'),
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
    id: 'projection',
    part: 1,
    question: 'Как построить след плоскости PQR на основании?',
    actions: [
      ask(),
      move({ flat: 0, split: 0, cut: 0, guess: 0, project: 1 }, 1.35),
      fade({ throughP: 1 }, 0.45),
      hold('P лежит в обеих плоскостях. Где найти вторую точку их общей прямой?'),
      draw({ drops: 1 }, 0.9),
      draw({ extension: 1 }, 1.1),
      say(
        'Прямая QR лежит в плоскости сечения, а её проекция Q₀R₀ — в плоскости основания. Их общая точка X принадлежит обеим плоскостям.',
      ),
    ],
  },
  {
    id: 'bottom-trace',
    part: 1,
    question: 'Как использовать точку X за пределами куба?',
    actions: [
      ask(),
      hold(),
      draw({ bottom: 1, trace: 1 }, 1.2),
      say('И X, и P лежат в плоскости PQR и в плоскости основания. Прямая XP — их след. Внутри нижней грани остаётся сторона PU.'),
    ],
  },
  {
    id: 'parallel-faces',
    part: 1,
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
    part: 1,
    question: 'Где находится последняя вершина?',
    branches: ['other-trace'],
    actions: [
      ask(),
      draw({ trace: 4 }, 0.65),
      hold('W и P лежат на одной грани. Как использовать PW на противоположной грани?'),
      draw({ trace: 6 }, 1.2),
      fade({ cut: 1 }, 0.55),
      say('На грани напротив той, что содержит отрезок PW, проводим через Q параллельную ему прямую. Находим V и соединяем её с R.'),
    ],
  },
  {
    id: 'midpoints',
    part: 1,
    question: 'Почему P одинаково удалена от вершин A и C₁?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.3),
      put({ proof: 1 }),
      fade({ visible: 1 }, 0.4),
      hold('Сравните катеты двух прямоугольных треугольников с общей вершиной P.'),
      draw({ witness: 1 }, 0.65),
      say('В треугольниках ABP и C₁CP катеты равны ребру куба и его половине. Равны и гипотенузы AP и C₁P.'),
    ],
  },
  {
    id: 'midplane',
    part: 1,
    question: 'Почему U, V и W тоже середины рёбер?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.27),
      put({ proof: 2, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('Для каждой отмеченной середины повторяются те же два треугольника. Где лежат точки, равноудалённые от A и C₁?'),
      draw({ witness: 1 }, 0.8),
      say(
        'Середины равноудалены от A и C₁ и лежат в плоскости, перпендикулярной AC₁ в её середине O. Это плоскость PQR. Она даёт U, V и W на остальных трёх рёбрах.',
      ),
    ],
  },
  {
    id: 'side',
    part: 1,
    question: 'Как длина стороны PU связана с диагональю грани?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.24),
      put({ proof: 3, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('P и U — середины двух сторон треугольника BCD. Найдите его третью сторону.'),
      draw({ witness: 1 }, 0.68),
      say('PU — средняя линия треугольника BCD. Она параллельна диагонали грани BD и вдвое короче её.'),
    ],
  },
  {
    id: 'radius',
    part: 1,
    question: 'Почему расстояние OP равно стороне сечения?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.24),
      put({ proof: 4, witness: 0 }),
      fade({ visible: 1 }, 0.35),
      hold('P и O — середины CB и CA₁. С какой диагональю грани сравнить OP и как связаны их длины?'),
      draw({ witness: 1 }, 0.68),
      say('OP — средняя линия треугольника BCA₁ и равна половине BA₁. Диагонали квадратных граней BA₁ и BD равны, поэтому OP = PU.'),
    ],
  },
  {
    id: 'regular',
    part: 1,
    question: 'Почему этот шестиугольник правильный?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.25),
      put({ proof: 0, flat: 1 }),
      fade({ visible: 1 }, 0.35),
      draw({ spokes: 1 }, 0.85),
      say(
        'Для каждой стороны и каждого радиуса получается такая же средняя линия длиной в полдиагонали грани. Поэтому вокруг O лежат шесть равносторонних треугольников.',
      ),
    ],
  },
  {
    id: 'tilt',
    part: 2,
    question: 'Все ли шестиугольные сечения правильные?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.38),
      put({ scene: 1 }),
      fade({ visible: 1 }, 0.45),
      hold(),
      move({ tilt: 1 }, 1.5),
      say('Поворачиваем плоскость вокруг центра куба. У шестиугольника теперь есть стороны разной длины.'),
    ],
  },
  {
    id: 'sweep',
    part: 2,
    question: 'Какие сечения даст плоскость при таком наклоне?',
    drag: true,
    actions: [
      ask(),
      move({ share: 0.39 }, 0.65),
      wait(0.85),
      move({ share: 0.28 }, 0.65),
      wait(0.85),
      move({ share: 0.17 }, 0.65),
      say('Двигайте плоскость и считайте стороны. На рисунке справа мы смотрим на срез под прямым углом.'),
    ],
  },
  {
    id: 'vertex-event',
    part: 2,
    question: 'В какой момент добавляется сторона?',
    drag: true,
    actions: [
      ask(),
      move({ share: 0.305 }, 0.7),
      hold('Найдите вершину куба, к которой подходит плоскость.'),
      move({ share: 1 / 3 }, 1),
      hold('Плоскость дошла до вершины. Справа ещё четыре стороны. Где появится пятая?'),
      move({ share: 0.39 }, 1),
      say('В момент встречи с вершиной куба сечение ещё четырёхугольное. За вершиной появляется новая сторона, и получается пятиугольник.'),
    ],
  },
  {
    id: 'maximum',
    part: 2,
    question: 'Может ли появиться седьмая сторона?',
    branches: ['contacts'],
    actions: [
      ask(),
      hold(),
      move({ share: 0.5 }, 0.85),
      say(
        'У многоугольника не меньше трёх сторон. Плоскость, проходящая через внутренность куба, вырезает из каждой из шести граней не более одного отрезка.',
      ),
    ],
  },
  {
    id: 'tetrahedron',
    part: 3,
    question: 'Будет ли треугольником сечение тетраэдра плоскостью PQR?',
    actions: [
      ask(),
      fade({ visible: 0 }, 0.35),
      put({ scene: 2 }),
      fade({ visible: 1 }, 0.42),
      hold(),
      draw({ tetraLines: 1 }, 0.95),
      say('PQ лежит на грани ABC, PR — на ABD. Точка R общая для плоскостей PQR и BCD. Где найти вторую?'),
    ],
  },
  {
    id: 'outside',
    part: 3,
    question: 'Зачем продолжать ребро BC?',
    actions: [
      ask(),
      draw({ tetraExtension: 1 }, 1.08),
      say('Продолжения PQ и BC пересекаются в X вне тетраэдра. X принадлежит и секущей плоскости, и плоскости BCD.'),
    ],
  },
  {
    id: 'fourth',
    part: 3,
    question: 'Как найдётся четвёртая вершина T?',
    drag: true,
    branches: ['parallel'],
    actions: [
      ask(),
      hold(),
      draw({ tetraAcross: 1 }, 1.05),
      fade({ tetraFill: 1 }, 0.5),
      say('Прямая XR пересекает CD в точке T. Двигайте R по ребру BD и следите, как за ней движется T.'),
    ],
  },
  {
    id: 'finish',
    part: 3,
    question: 'Как проверить, что сечение построено целиком?',
    branches: ['corner'],
    actions: [
      ask(),
      fade({ tetraExtension: 0, tetraAcross: 0 }, 0.75),
      say('PQ, QT, TR и RP замыкают контур на четырёх гранях. Срез у одной вершины пересекает три ребра и даёт треугольник.'),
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
      move({ share: 0 }, 0.8),
      hold('Общая часть — одна вершина. Что изменится, если повернуть плоскость до ближайшего ребра?'),
      move({ support: 1 }, 0.85),
      hold('Сейчас общая часть — ребро. Каким будет пересечение, когда плоскость пройдёт через всю грань?'),
      move({ support: 2 }, 0.85),
      hold('Сколько общих точек у куба и плоскости теперь?'),
      say('Общих точек бесконечно много. Это вся квадратная грань, включая её внутренние точки.'),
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
      say('Плоскость PQR содержит PQ, параллельную BC. Её след на грани BCD тоже параллелен BC и проходит через R. Так находим T.'),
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
