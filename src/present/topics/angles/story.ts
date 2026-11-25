import type { Action, Rhythm, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { degreeText } from './drawing';
import { book, inclination, CUT_STATION, PYRAMID_HALF_SIDE, SQUARE_CUT, TRANSFER_WIDE } from './model';

export const TITLE = 'Какие два луча задают угол в пространстве?';
export const PARTS = ['Страницы книги', 'Прямые в кубе', 'Прямая и плоскость', 'Грани пирамиды'];
export const GUIDE = {
  prerequisites: 'Прямоугольные треугольники, тангенс острого угла и перпендикулярность прямой и плоскости.',
  outcomes:
    'Выбирать лучи для измерения углов между прямыми, прямой и плоскостью, двумя гранями. Сравнивать наклоны по прямоугольным треугольникам.',
};
export const TABLE: Table = {
  condition: 'Что измеряем',
  columns: [
    {
      id: 'measure',
      title: 'Угол',
      rows: [
        { id: 'section', name: 'в секущей плоскости', marked: true },
        { id: 'opening', name: 'раскрытие страниц', marked: true },
        { id: 'planes', name: 'между плоскостями', marked: true },
        { id: 'diagonals', name: 'между диагоналями', marked: true },
        { id: 'skew', name: 'между прямыми', marked: true },
        { id: 'inclination', name: 'с плоскостью', marked: true },
        { id: 'comparison', name: 'с выбранным лучом', marked: true },
      ],
    },
    {
      id: 'pyramid',
      title: 'Наклон к основанию',
      rows: [
        { id: 'edgeBase', name: 'ребро SA', marked: true },
        { id: 'faceBase', name: 'грань SAB', marked: true },
        { id: 'adjacentBase', name: 'грань SBC', marked: true },
      ],
    },
  ],
};
export const BASE: State = {
  scene: 0,
  opening: 120,
  shear: SQUARE_CUT,
  station: CUT_STATION,
  spine: 0,
  firstSquare: 0,
  secondSquare: 0,
  cutVis: 0,
  measure: 0,
  inset: 0,
  trueVis: 0,
  slideRef: 0,
  planes: 0,
  triangle: 0,
  faceOn: 0,
  unfold: 0,
  bookAside: 0,
  transport: 0,
  squareRule: 0,
  bisect: 0,
  crossing: 0.64,
  skewVis: 0,
  elevation: 42,
  bearing: 55,
  foot: 0,
  compare: 0,
  equalRadii: 0,
  proofActive: 0,
  proofTriangle: 0,
  rightKnown: 0,
  proofAnswer: 0,
  proofView: 0,
  oppositeSides: 0,
  verticalLab: 0,
  parallelLift: 0,
  projectionProfile: 0,
  height: PYRAMID_HALF_SIDE,
  stretch: 1,
  edgeTriangle: 0,
  faceTriangle: 0,
  faceRayChoice: 0,
  profiles: 0,
  profileChoice: 0,
  transferReveal: 0,
  prediction: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text: string): Action => ({ kind: 'hold', text });
const move = (set: State, duration: number, rhythm: Rhythm = 'body'): Action => ({ kind: 'tween', set, duration, rhythm });

export const STEPS: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    entry: BASE,
    question: 'Как приложить транспортир к раскрытой книге?',
    actions: [ask(), say('На каждой странице нужен луч. Оба луча начинаются в одной точке корешка. Как их направить?')],
  },
  {
    id: 'oblique-cut',
    selectedAnswer: ({ opening, shear, station }) =>
      shear === 0
        ? 'Срез перпендикулярен корешку. Оба его луча перпендикулярны корешку, поэтому угол среза равен раскрытию книги.'
        : {
            source: 'Косой срез даёт угол {{0}}. Страницы остались на месте, и раскрытие книги по-прежнему 120°.',
            values: [degreeText(book(opening, shear, station).traceAngle)],
          },
    part: 0,
    drag: true,
    question: 'Косой срез дал 90°. Так ли раскрыта книга?',
    actions: [
      move({ cutVis: 1 }, 0.74, 'ink'),
      move({ inset: 1 }, 0.54, 'camera'),
      move({ measure: 1 }, 0.54, 'ink'),
      ask(),
      hold('Справа показаны лучи среза в натуральную величину. Что будет с углом, если повернуть только срез?'),
      move({ shear: 0 }, 1.9),
      move({ trueVis: 1 }, 0.36, 'ink'),
      say('Книга раскрыта на 120°. Поворот среза меняет направления лучей на страницах, хотя сами страницы остаются неподвижными.'),
    ],
  },
  {
    id: 'linear-angle',
    part: 0,
    question: 'Какие лучи измеряют двугранный угол?',
    actions: [
      ask(),
      move({ spine: 1 }, 0.55, 'ink'),
      move({ firstSquare: 1 }, 0.5, 'ink'),
      move({ secondSquare: 1 }, 0.5, 'ink'),
      say(
        'Из одной точки общего ребра ℓ проведём по лучу на каждой странице, оба перпендикулярно ℓ. Угол AOB называется линейным углом двугранного угла.',
      ),
    ],
  },
  {
    id: 'slide-cut',
    part: 0,
    drag: true,
    question: 'Можно ли выбрать другую точку корешка?',
    actions: [
      ask(),
      hold('Мысленно перенесите срез поперёк корешка вдоль ℓ. Что произойдёт с направлениями лучей на каждой странице?'),
      move({ slideRef: 1 }, 0.28, 'fade'),
      move({ station: 1.1 }, 1.4),
      say(
        'На каждой странице оба луча перпендикулярны ℓ и направлены внутрь страницы. Параллельный перенос сохраняет их направления и угол между ними.',
      ),
    ],
  },
  {
    id: 'book-opening',
    selectedAnswer: ({ opening, shear, station }) => {
      if (opening === 90) return 'Срез перпендикулярен корешку. Оба смежных угла прямые, поэтому и угол между плоскостями равен 90°.';
      const plane = book(opening, shear, station).planeAngle;
      return {
        source:
          opening < 90
            ? 'На срезе поперёк корешка раскрытие книги {{0}} уже даёт меньший угол. Это и есть угол между плоскостями.'
            : 'На срезе поперёк корешка раскрытие книги {{0}} даёт тупой угол. Угол между плоскостями — смежный с ним острый угол {{1}}.',
        values: [degreeText(opening), degreeText(plane)],
      };
    },
    part: 0,
    drag: true,
    question: 'Равны ли раскрытие книги и угол между плоскостями?',
    actions: [
      move({ station: 0, slideRef: 0 }, 0.62),
      ask(),
      hold('Книга раскрыта на 120°. Мысленно продолжите один луч за O. Чему равен смежный угол?'),
      move({ planes: 1 }, 0.62, 'ink'),
      say(
        'Срез перпендикулярен корешку. Меньший из смежных углов даёт угол между плоскостями. При раскрытии на 120° это 60°, при 90° оба угла прямые.',
      ),
    ],
  },
  {
    id: 'cube-diagonals',
    part: 1,
    entry: { ...BASE, scene: 1 },
    branches: ['flatten-faces'],
    question: 'Грани куба перпендикулярны. А их диагонали EB и ED?',
    actions: [
      ask(),
      hold('Для угла между гранями нужны лучи поперёк общего ребра. Здесь лучи EB и ED уже заданы. Как найти их угол в треугольнике BED?'),
      move({ triangle: 1 }, 0.82, 'ink'),
      move({ faceOn: 1 }, 1.24, 'camera'),
      say('Соединим B и D. Все три стороны BED — диагонали равных квадратов. Треугольник равносторонний, поэтому ∠BED = 60°.'),
    ],
  },
  {
    id: 'skew-lines',
    part: 1,
    drag: true,
    question: 'Как измерить угол прямых EB и DC без общей точки?',
    actions: [
      move({ faceOn: 0, triangle: 0 }, 0.72, 'camera'),
      move({ skewVis: 1 }, 0.5, 'ink'),
      ask(),
      hold('Лучи для измерения должны начинаться в одной точке. Куда перенести прямую DC, сохранив её направление?'),
      move({ transport: 0.5 }, 0.9),
      move({ squareRule: 1 }, 0.62, 'camera'),
      hold('DC параллельна AB. Как диагональ BE делит прямой угол ABF квадрата ABFE?'),
      move({ bisect: 1 }, 0.62, 'ink'),
      move({ transport: 1 }, 1.12),
      say('Через любую точку P на EB проведём прямую, параллельную DC. Направления те же, что у EB и AB, поэтому меньший угол всегда 45°.'),
    ],
  },
  {
    id: 'projection',
    part: 2,
    entry: { ...BASE, scene: 2 },
    question: 'С каким лучом плоскости сравнить наклонную OA?',
    actions: [
      ask(),
      hold('Угол прямых мы измеряли лучами с общим началом. Здесь O лежит в π, A — над ней. Как получить из A вторую точку в π?'),
      move({ foot: 1 }, 1.12, 'ink'),
      move({ projectionProfile: 1 }, 0.72, 'camera'),
      say(
        'Опустим AH ⟂ π. Точка O остаётся на месте, а A переходит в H. Луч OH задаёт направление ортогональной проекции, а ∠AOH измеряет наклон OA к π.',
      ),
    ],
  },
  {
    id: 'choose-ray',
    selectedAnswer: ({ elevation, bearing }) =>
      bearing === 0
        ? { source: 'Q совпала с H. Луч OQ идёт вдоль проекции OA, поэтому угол {{0}} наименьший.', values: [degreeText(elevation)] }
        : {
            source:
              'Угол с выбранным лучом {{0}}, а с проекцией {{1}}. При равных OQ и OH большему углу противолежит более длинная сторона AQ.',
            values: [degreeText(inclination(elevation, bearing).comparison), degreeText(elevation)],
          },
    part: 2,
    drag: true,
    branches: ['same-radius'],
    question: 'В каком направлении угол с OA наименьший?',
    actions: [
      move({ projectionProfile: 0 }, 0.34, 'camera'),
      move({ compare: 1, equalRadii: 1 }, 0.58, 'camera'),
      ask(),
      hold('Повернём в плоскости луч OQ. Справа оба угла совмещены по стороне OA. Куда направить OQ, чтобы получить наименьший угол?'),
      move({ bearing: 0 }, 1.32),
      say('При Q ≠ H имеем AH ⟂ HQ и AQ > AH. Сторона OA общая, OQ = OH, поэтому ∠AOQ > ∠AOH. При Q = H получаем наименьший угол ∠AOH.'),
    ],
  },
  {
    id: 'vertical',
    selectedAnswer: ({ elevation }) =>
      elevation === 90
        ? 'Перпендикуляр проектируется в точку O. Его угол с плоскостью равен 90°.'
        : elevation === 0
          ? 'Прямая лежит в плоскости. Её угол с этой плоскостью равен 0°.'
          : {
              source: 'Отрезок OH — проекция OA. Угол между OA и OH на виде сбоку равен {{0}}. Это наклон OA к плоскости.',
              values: [degreeText(elevation)],
            },
    part: 2,
    drag: true,
    branches: ['lay-flat'],
    question: 'Что происходит с проекцией на краях диапазона?',
    actions: [
      move({ compare: 0 }, 0.34, 'camera'),
      move({ projectionProfile: 1, verticalLab: 1 }, 0.58, 'camera'),
      ask(),
      hold('Поднимем A прямо над O. Что станет с проекцией OH? А если опустить A в плоскость?'),
      move({ elevation: 90 }, 1.48),
      say(
        'У перпендикуляра проекция сжимается в точку, угол равен 90°. Если прямая лежит в плоскости, она совпадает со своей проекцией и угол равен 0°.',
      ),
    ],
  },
  {
    id: 'pyramid-edge',
    part: 3,
    entry: { ...BASE, scene: 3 },
    question: 'Где измерить наклон ребра SA к основанию?',
    actions: [
      ask(),
      hold('Вершина S находится над центром O квадратного основания. Какой отрезок получим, спроецировав SA на основание?'),
      move({ edgeTriangle: 1 }, 0.95, 'ink'),
      move({ profiles: 1 }, 0.8, 'camera'),
      say('Точка A уже в основании, а S проектируется в O. Наклон ребра измеряет ∠SAO в прямоугольном треугольнике SOA.'),
    ],
  },
  {
    id: 'pyramid-face',
    part: 3,
    drag: true,
    question: 'Что круче — грань SAB или ребро SA?',
    actions: [
      ask(),
      {
        kind: 'hold',
        text: 'Грань SAB и основание сходятся вдоль AB. Точка M — середина AB. Выберите пару лучей для измерения угла между гранью и основанием.',
        interactive: true,
        keepChoices: true,
      },
      move({ faceTriangle: 1 }, 0.85, 'ink'),
      say(
        'SM и OM перпендикулярны AB, поэтому ∠SMO измеряет наклон грани. Подъём SO один и тот же. Поскольку OM < OA, тангенс угла при M больше, чем при A. Грань круче ребра.',
      ),
    ],
  },
  {
    id: 'rectangular-pyramid',
    selectedAnswer: ({ stretch }) => {
      if (stretch === 1)
        return 'У квадратного основания OM = ON. Прямоугольные треугольники SOM и SON равны по двум катетам, поэтому наклоны граней равны.';
      return stretch > 1
        ? 'OM < ON. При общем подъёме SO тангенс SO/OM больше, чем SO/ON. Поэтому грань SAB круче грани SBC.'
        : 'ON < OM. При общем подъёме SO тангенс SO/ON больше, чем SO/OM. Поэтому грань SBC круче грани SAB.';
    },
    part: 3,
    drag: true,
    question: 'Какая боковая грань круче, если основание — прямоугольник?',
    actions: [
      move({ stretch: TRANSFER_WIDE }, 1.12),
      ask(),
      {
        kind: 'hold',
        text: 'S над центром прямоугольника, AB длиннее BC. Выберите грань и объясните свой выбор по срезу поперёк её ребра основания.',
        interactive: true,
      },
      move({ transferReveal: 1 }, 1.14, 'ink'),
      say(
        'У граней общая высота SO. Расстояние OM до AB равно половине BC, а ON до BC — половине AB. Круче грань с более коротким катетом в основании.',
      ),
    ],
  },
];

export const BRANCHES: Readonly<Record<string, Branch>> = {
  'flatten-faces': {
    label: 'Развернуть грани',
    question: 'Изменит ли развёртка угол BED?',
    actions: [
      ask(),
      move({ faceOn: 0, triangle: 0 }, 0.72, 'camera'),
      move({ bookAside: 1 }, 0.62, 'fade'),
      move({ unfold: 1 }, 1.9),
      say('Грань сохраняет свои углы при повороте вокруг общего ребра. Вместе с ней поворачивается ED, и угол с EB меняется с 60° на 90°.'),
    ],
  },
  'same-radius': {
    label: 'Почему угол наименьший?',
    question: 'Как сравнить углы, если отложить OQ = OH?',
    actions: [
      ask(),
      move({ proofActive: 1 }, 0.18, 'fade'),
      move({ bearing: 65 }, 0.86),
      move({ equalRadii: 1 }, 0.35),
      move({ proofTriangle: 1 }, 0.6, 'ink'),
      move({ proofView: 1 }, 1.2, 'camera'),
      hold('H и Q лежат в π. Какой угол в треугольнике AHQ прямой? Как это поможет сравнить AQ и AH при Q ≠ H?'),
      move({ rightKnown: 1, oppositeSides: 1 }, 0.63, 'ink'),
      hold('У треугольников AOH и AOQ сторона OA общая, а OQ = OH. Как по третьим сторонам AH и AQ сравнить углы при O?'),
      { kind: 'ask', text: 'В каком из треугольников угол при O больше?' },
      move({ proofAnswer: 1 }, 0.32, 'ink'),
      say(
        'AQ — гипотенуза, поэтому AQ > AH. В треугольниках с одинаковыми двумя сторонами больший угол лежит против большей третьей стороны. Значит, ∠AOQ > ∠AOH.',
      ),
    ],
  },
  'lay-flat': {
    label: 'Поднять параллельно плоскости',
    question: 'Какой угол даёт прямая, параллельная плоскости?',
    actions: [
      ask(),
      move({ elevation: 0 }, 1.3),
      { kind: 'wait', duration: 0.65 },
      move({ parallelLift: 0.85, verticalLab: 0 }, 1.14),
      say('Обе точки поднимаются на одну высоту. Прямая остаётся параллельна своей проекции, поэтому угол с плоскостью равен 0°.'),
    ],
  },
};
