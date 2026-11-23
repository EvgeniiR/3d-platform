import type { Action, Rhythm, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { CUT_STATION, PYRAMID_HALF_SIDE, SQUARE_CUT } from './model';

export const TITLE = 'Как измерить угол между страницами раскрытой книги?';
export const PARTS = ['Раскрытая книга', 'Диагонали куба', 'Наклонная', 'Пирамида'];
export const TABLE: Table = {
  condition: 'Измеряем углы',
  columns: [
    {
      id: 'measure',
      title: 'Величина угла',
      rows: [
        { id: 'section', name: 'на срезе', marked: true },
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
      title: 'У этой пирамиды',
      rows: [
        { id: 'edgeBase', name: 'ребро и основание', marked: true },
        { id: 'faceBase', name: 'грань и основание', marked: true },
      ],
    },
  ],
};
export const BASE: State = {
  scene: 0,
  visible: 1,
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
  height: PYRAMID_HALF_SIDE,
  edgeTriangle: 0,
  faceTriangle: 0,
  profiles: 0,
};

const ask = (): Action => ({ kind: 'ask' });
const say = (text: string): Action => ({ kind: 'say', text });
const hold = (text: string): Action => ({ kind: 'hold', text });
const move = (set: State, duration: number, rhythm: Rhythm = 'body'): Action => ({ kind: 'tween', set, duration, rhythm });
const place = (set: State): Action => ({ kind: 'put', set, world: true });
const into = (scene: number): Action[] => [move({ visible: 0 }, 0.29, 'fade'), place({ scene }), move({ visible: 1 }, 0.44, 'fade')];

export const STEPS: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    question: TITLE,
    actions: [ask(), say('Две плоские страницы соединены вдоль прямой. Представьте, как приложить к ним транспортир.')],
  },
  {
    id: 'oblique-cut',
    part: 0,
    drag: true,
    question: 'Косой срез дал 90°. Можно ли по нему определить угол раскрытия книги?',
    actions: [
      move({ cutVis: 1 }, 0.74, 'ink'),
      move({ inset: 1 }, 0.54, 'camera'),
      move({ measure: 1 }, 0.54, 'ink'),
      ask(),
      hold('Как проверить это, оставив страницы неподвижными?'),
      move({ shear: 0 }, 1.9),
      move({ trueVis: 1 }, 0.36, 'ink'),
      say('Страницы неподвижны. В косом срезе было 90°, а в срезе поперёк корешка — 120°. Так раскрыта эта книга.'),
    ],
  },
  {
    id: 'linear-angle',
    part: 0,
    question: 'Какой срез измеряет двугранный угол?',
    actions: [
      ask(),
      move({ spine: 1 }, 0.55, 'ink'),
      move({ firstSquare: 1 }, 0.5, 'ink'),
      move({ secondSquare: 1 }, 0.5, 'ink'),
      say('Сгиб ℓ — общее ребро страниц. Лучи OA и OB перпендикулярны ℓ. Угол AOB называют линейным углом двугранного угла.'),
    ],
  },
  {
    id: 'slide-cut',
    part: 0,
    drag: true,
    question: 'Изменится ли угол в другом месте корешка?',
    actions: [
      ask(),
      hold('Предскажите, что произойдёт при параллельном переносе среза.'),
      move({ slideRef: 1 }, 0.28, 'fade'),
      move({ station: 1.1 }, 1.4),
      say('Срезы параллельны. На каждой странице соответствующие лучи сонаправлены, поэтому углы равны.'),
    ],
  },
  {
    id: 'book-opening',
    part: 0,
    drag: true,
    question: 'Раскрытие книги и угол между плоскостями равны?',
    actions: [
      move({ station: 0, slideRef: 0 }, 0.62),
      ask(),
      hold('Сравните раскрытие в 120° с углом между плоскостями страниц.'),
      move({ planes: 1 }, 0.62, 'ink'),
      say(
        'Страницы задают определённый двугранный угол. Для двух пересекающихся плоскостей берут меньший из смежных углов или прямой, когда они равны.',
      ),
    ],
  },
  {
    id: 'cube-diagonals',
    part: 1,
    branches: ['flatten-faces'],
    question: 'Какой угол образуют диагонали соседних граней?',
    actions: [
      ...into(1),
      ask(),
      hold('Грани куба перпендикулярны. Назовите угол BED.'),
      move({ triangle: 1 }, 0.82, 'ink'),
      move({ faceOn: 1 }, 1.24, 'camera'),
      say('EB, ED и BD — диагонали равных квадратов. Треугольник BED равносторонний, поэтому ∠BED = 60°.'),
    ],
  },
  {
    id: 'skew-lines',
    part: 1,
    drag: true,
    question: 'Как измерить угол между скрещивающимися прямыми?',
    actions: [
      move({ faceOn: 0, triangle: 0 }, 0.72, 'camera'),
      move({ skewVis: 1 }, 0.5, 'ink'),
      ask(),
      hold('Прямые EB и DC проходят мимо друг друга. Как сохранить направление DC?'),
      move({ transport: 0.5 }, 0.9),
      move({ squareRule: 1 }, 0.62, 'camera'),
      hold('Прямая совместилась с AB. Как диагональ BE делит прямой угол ABF в квадрате ABFE?'),
      move({ bisect: 1 }, 0.62, 'ink'),
      move({ transport: 1 }, 1.12),
      say('Диагональ EB делит прямой угол квадрата пополам. Через P проходит прямая, параллельная AB и DC. Меньший угол с EB равен 45°.'),
    ],
  },
  {
    id: 'projection',
    part: 2,
    question: 'С какой прямой основания сравнить наклонную?',
    actions: [
      ...into(2),
      ask(),
      hold('Точка O лежит в плоскости π, а A — над ней. Куда на π спроецируется отрезок OA?'),
      move({ foot: 1 }, 1.12, 'ink'),
      say('H — основание перпендикуляра из A. Отрезок OH служит ортогональной проекцией OA. Угол AOH измеряет наклон прямой к плоскости.'),
    ],
  },
  {
    id: 'choose-ray',
    part: 2,
    drag: true,
    branches: ['same-radius'],
    question: 'Какой луч плоскости даст наименьший угол с OA?',
    actions: [
      move({ compare: 1 }, 0.48, 'ink'),
      ask(),
      hold('Справа углы совмещены по стороне OA. Куда повернуть луч OQ в плоскости, чтобы его угол с OA стал наименьшим?'),
      move({ bearing: 0 }, 1.32),
      say('Угол с OA наименьший, когда луч OQ направлен вдоль проекции OH. Поверните его в противоположную сторону и сравните углы.'),
    ],
  },
  {
    id: 'vertical',
    part: 2,
    drag: true,
    branches: ['lay-flat'],
    question: 'Как проецируется прямая, перпендикулярная плоскости π?',
    actions: [
      move({ compare: 0, verticalLab: 1 }, 0.46, 'fade'),
      ask(),
      hold('Поднимем A прямо над O. Как изменятся OH и угол с плоскостью?'),
      move({ elevation: 90 }, 1.48),
      say('Когда прямая перпендикулярна плоскости, её проекция — точка, а угол с плоскостью равен 90°.'),
    ],
  },
  {
    id: 'pyramid-edge',
    part: 3,
    question: 'Как измерить наклон бокового ребра пирамиды?',
    actions: [
      ...into(3),
      ask(),
      hold('В правильной пирамиде SO — высота. Найдите на основании проекцию ребра SA.'),
      move({ edgeTriangle: 1 }, 0.95, 'ink'),
      say('Ребро SA проектируется на AO. Его наклон измеряет ∠SAO в прямоугольном треугольнике SOA.'),
    ],
  },
  {
    id: 'pyramid-face',
    part: 3,
    drag: true,
    question: 'Что наклонено круче — боковая грань или её ребро?',
    actions: [
      ask(),
      hold('AB — общее ребро грани SAB и основания. Какой перпендикулярный срез даст угол между ними?'),
      move({ faceTriangle: 1 }, 0.85, 'ink'),
      move({ profiles: 1 }, 0.8, 'camera'),
      say('M — середина AB. MS и MO перпендикулярны AB. При общей высоте SO и OM < OA получаем ∠SMO > ∠SAO. Грань круче ребра.'),
    ],
  },
];

export const BRANCHES: Readonly<Record<string, Branch>> = {
  'flatten-faces': {
    label: 'А если развернуть грани?',
    question: 'Сохранится ли угол между диагоналями при разворачивании?',
    actions: [
      ask(),
      move({ faceOn: 0, triangle: 0 }, 0.72, 'camera'),
      move({ bookAside: 1 }, 0.62, 'fade'),
      move({ unfold: 1 }, 1.9),
      say('В развёртке диагонали образовали 90°. Каждая грань сохранила свои длины и углы, а взаимное положение граней изменилось.'),
    ],
  },
  'same-radius': {
    label: 'Почему угол наименьший?',
    question: 'Что покажет сравнение при OQ = OH?',
    actions: [
      ask(),
      move({ proofActive: 1 }, 0.18, 'fade'),
      move({ bearing: 65 }, 0.86),
      move({ equalRadii: 1 }, 0.92),
      move({ proofTriangle: 1 }, 0.6, 'ink'),
      move({ proofView: 1 }, 1.2, 'camera'),
      hold('H и Q лежат в π. Какой угол в треугольнике AHQ прямой? Как это поможет сравнить AQ и AH при Q ≠ H?'),
      move({ rightKnown: 1, oppositeSides: 1 }, 0.63, 'ink'),
      hold('У треугольников AOH и AOQ сторона OA общая, а OQ = OH. Как по третьим сторонам AH и AQ сравнить углы при O?'),
      { kind: 'ask', text: 'В треугольниках AOQ и AOH сторона OA общая, а OQ = OH. Как сравнить углы между этими сторонами?' },
      move({ proofAnswer: 1 }, 0.32, 'ink'),
      say('Третья сторона AQ длиннее AH. Значит, ∠AOQ > ∠AOH.'),
    ],
  },
  'lay-flat': {
    label: 'А если прямая параллельна плоскости?',
    question: 'Какой угол даёт прямая, параллельная плоскости?',
    actions: [
      ask(),
      move({ elevation: 0 }, 1.3),
      { kind: 'wait', duration: 0.65 },
      move({ parallelLift: 0.85, verticalLab: 0 }, 1.14),
      say('У прямой в плоскости угол с ней равен 0°. После подъёма прямая параллельна своей проекции, поэтому угол также равен 0°.'),
    ],
  },
};
