import type { Action, Rhythm, State } from '../../engine/timeline';
import type { Branch, Step, Table } from '../../engine/topic';
import { caption } from './claims';
import { CUBE_C, FLAT, HOME, PYR_C } from './model';

/**
 * «Как пространство ложится на плоскость» as data: the steps, their timing and their words. The
 * values the actions set belong to the frame of this topic; every sentence is a Russian message
 * source with its English in `src/i18n/en.json`.
 */

const tween =
  (rhythm: Rhythm) =>
  (set: State, duration: number, lead?: number): Action => ({ kind: 'tween', rhythm, set, duration, ...(lead ? { lead } : {}) });
/**
 * A body sinks into its drawing past the sheet, not just to it: at the tail of an easing it would creep, and its last joint would
 * stand alone on the sheet. The turn that follows takes over that tail, which happens behind the sheet, and starts at speed, in the
 * rhythm of a body: the camera's own slow start would leave the bare drawing standing askew on the ray for a second.
 */
const SINK_PAST = 1.2;
const SINK_LEAD = 0.35;
const cam = tween('camera');
const body = tween('body');
const rise = tween('rise');
const light = tween('light');
const fade = tween('fade');
const ink = tween('ink');
const ray = tween('ray');
const wait = (duration: number): Action => ({ kind: 'wait', duration });
const put = (set: State): Action => ({ kind: 'put', set });
/** The same, for a jump that places the world, out of sight. */
const place = (set: State): Action => ({ kind: 'put', set, world: true });
const sun = (duration: number, ...points: readonly (readonly [number, number])[]): Action => ({
  kind: 'walk',
  keys: ['u', 'v'],
  points,
  duration,
});
const say = (text: string | null): Action => ({ kind: 'say', text });
const ask = (text?: string): Action => ({ kind: 'ask', text });
/** The show waits for the class's guess. It says so, and nothing else: the frame around it must hold no answer. */
const hold = (): Action => ({ kind: 'hold', text: 'Как вы думаете?' });
/** The words of a hold go out before the next ones come. */
const RELEASED = 0.25;
// Linear: the flight has its own shape inside, and the plate needs the whole of it.
const row = (name: string): Action => ink({ [`row_${name}`]: 1 }, 1.2);
const lightRows = (...names: string[]): Action => fade(Object.fromEntries(names.map((name) => [`lit_${name}`, 1])), 0.5);
const unlight = (...names: string[]): Action => fade(Object.fromEntries(names.map((name) => [`lit_${name}`, 0])), 0.3);

/** The answer of a step that the sun can be dragged in: one spelling, with the sun of the step's own rest. */
const atRest = (step: string): string | null => caption(step, HOME[0], HOME[1])?.answer ?? null;

// A question is asked when the scene is ready to answer it, never while things are still going back
// to their places. This is the time to read it before the frame answers.
const READ = 1.1;

export const TITLE = 'Как пространство ложится на плоскость';

/**
 * The way out at the last step: a share address holding the regular triangular pyramid of the
 * template, `{ format, version: 42, scene: { template: { id: 'pyramid', params } }, ... }`, so
 * that the workspace's own treatment of an incoming link looks after the teacher's draft.
 */
export const WORKSPACE =
  '#s=eyJmb3JtYXQiOiJzdGVyZW9tZXRyeS1kb2N1bWVudCIsInZlcnNpb24iOjQyLCJzY2VuZSI6eyJ0ZW1wbGF0ZSI6eyJpZCI6InB5cmFtaWQiLCJwYXJhbXMiOnsidm9sdW1lVW5rbm93biI6Im5vbmUiLCJuIjoiMyIsImJhc2VNZWFzdXJlIjoic2lkZSIsImEiOiIyIiwiaGVpZ2h0TW9kZSI6ImhlaWdodCIsImgiOiI0Iiwib3JpZ2luIjoiY2VudGVyIn19fSwidGFza0tpbmQiOiJzb2xpZC12b2x1bWUiLCJzbG90cyI6e30sInN0YXRlbWVudCI6IiJ9';
export const PARTS = ['Откуда берётся чертёж', 'Что он искажает, а что сохраняет', 'Как им пользоваться'];

/** The table has a subject: it is about this one way of drawing. Rows are properties, not objects. */
export const TABLE: Table = {
  condition: 'При параллельной проекции',
  columns: [
    {
      id: 'change',
      title: 'Может меняться',
      rows: [
        { id: 'len', name: 'длины', marked: true },
        { id: 'ang', name: 'углы', marked: true },
        { id: 'form', name: 'форма', drawing: 'shape' },
        { id: 'cross', name: 'пересечения', drawing: 'crossing' },
      ],
    },
    {
      id: 'keep',
      title: 'Сохраняется',
      rows: [
        { id: 'flat', name: 'фигуры, параллельные листу' },
        { id: 'line', name: 'прямые остаются прямыми', note: 'кроме прямых вдоль лучей' },
        { id: 'par', name: 'параллельны или совпадают' },
        { id: 'ratio', name: 'отношения на прямой', marked: true, ratio: true },
      ],
    },
  ],
};

/** Where the cube stands for the hexagon: apart from the sheet and its shadow in the main view. */
export const OFF_HEX = [-1.6, -1.0, 3.5] as const;
export { HOME };
/** One over the distance to the lamp: as near as it comes with the whole shadow on the sheet. */
const LAMP = 0.14;
/** The sun of the pyramid: the lines of the finished drawing stand well apart. */
export const PYRAMID_SUN = [0.275, 0.5] as const;
/**
 * Where the disc stands in each view: as far out as the stage lets it, the disc and its ring a margin inside it over the whole range of
 * the hand, on every screen. The main view, and the close ones.
 */
const MAIN_REACH = 0.94;
const NEAR_REACH = 0.9;
const DRAWING_REACH = 0.85;
const FAN_REACH = 0.78;
// The eye at the height of the corner: from there the rays of the high suns rise steeply on the screen. The range of `ang` stops short
// of the highest suns so that the disc can stay this far out, clear of the corner of the cube.
const LEVEL_REACH = 0.66;
/** The same for the views far aside, with the plane of the disc swung parallel to the sheet. */
const SIDE_REACH = 0.5;
const LADDER_REACH = 0.32;
/** How much of the flood shows when it is not the subject: at rest it only says where the light comes from. */
const FLOW_REST = 0.15;

export const BASE: State = {
  cam: 0,
  ...FLAT,
  eye: 0,
  pull: 0,
  close: 0,
  reach: 1,
  swing: 0,
  high: 0,
  side: 0,
  level: 0,
  fan: 0,
  ribbons: 0,
  ladder: 0,
  aimX: 0,
  aimY: 0,
  eyeH: 4,
  pyrSun: 0,
  u: HOME[0],
  v: HOME[1],
  inv: 0,
  room: 1,
  pre: 0,
  flow: FLOW_REST,
  lit: 0,
  arrive: 0,
  sunVis: 0,
  slide: 7.4,
  turn: 0,
  offX: 0,
  offY: 0,
  offZ: 0,
  cube: 1,
  wire: 1,
  pyr: 0,
  pyrSh: 0,
  rays: 0,
  dim: 0,
  replace: 0,
  fLen: 0,
  lenBack: 0,
  fFlat: 0,
  fAng: 0,
  fFace: 0,
  fLine: 0,
  lineTrace: 0,
  fPar: 0,
  parLines: 0,
  parPoints: 0,
  parRays: 0,
  fMid: 0,
  fTrap: 0,
  fDiag: 0,
  diagRay: 0,
  fPoint: 0,
  fBeat: 0,
  perpGap: 0,
  pRise: 0,
  fBase: 0,
  trapRay: 0,
  real: 0,
  plates: 0,
  grip: 0,
  gripPulse: 0,
  ghost: 0,
  frontA: 0,
  frontB: 0,
  solid: 0,
  ink: 1,
  inkGrow: 12,
  solidK: 0,
  faceA: 0,
  faceB: 0,
  hexInk: 0,
  pBase: 0,
  pMid: 0,
  pMed: 0,
  pO: 0,
  pH: 0,
  pLat: 0,
  pRay: 0,
  pFade: 0,
  pInk: 1,
  perp: 0,
  two: 0,
  changeDim: 0,
  table: 0,
  keepGlow: 0,
  note: 0,
  rowTwo: 0,
  row_len: 0,
  row_ang: 0,
  row_form: 0,
  row_cross: 0,
  row_flat: 0,
  row_line: 0,
  row_par: 0,
  row_ratio: 0,
  lit_len: 0,
  lit_ang: 0,
  lit_form: 0,
  lit_cross: 0,
  lit_flat: 0,
  lit_line: 0,
  lit_par: 0,
  lit_ratio: 0,
};

/** Under the middle of the pyramid, at the sun of the drawing. */
const PYRAMID_SUN_FOOT = [PYR_C[0] - PYRAMID_SUN[0] * PYR_C[2], PYR_C[1] - PYRAMID_SUN[1] * PYR_C[2]] as const;
/** Where the second cube stands: the middle of its shadow under the mirror sun is that of the first. */
const TWIN = [-2 * HOME[0] * CUBE_C[2], -2 * HOME[1] * CUBE_C[2]] as const;
const TRUST = 'Чему на этом рисунке можно верить?';
/** Where the view along the rays looks: the point of the sheet under the middle of the body. */
const aim = (x: number, y: number, z: number, u: number, v: number, height: number): State => ({
  aimX: x - u * z,
  aimY: y - v * z,
  eyeH: height,
});

const AUTHORED: readonly Step[] = [
  {
    id: 'open',
    part: 0,
    entryAtQuestion: true,
    question: TRUST,
    actions: [ask(), say('Все шесть граней куба — квадраты. На этом чертеже квадратами выглядят только две.')],
  },
  {
    id: 'shadow',
    part: 0,
    question: 'Откуда взялся такой рисунок?',
    actions: [
      ask(),
      wait(0.8),
      cam({ cam: 1 }, 2.2),
      rise({ slide: 0 }, 2.6),
      wait(0.2),
      light({ sunVis: 1 }, 0.6),
      // The sun takes over from the room at once, but the sheet keeps the level of the room (`pre`)
      // until the plane of the light has reached it: the shadow is born where the light lands.
      put({ rays: 1, lit: 1, room: 0, pre: 1, flow: 1 }),
      ray({ arrive: 1 }, 2.8),
      put({ pre: 0 }),
      fade({ flow: FLOW_REST }, 0.7),
      fade({ ink: 0 }, 0.9),
      say('Такую тень отбрасывает каркас куба.'),
    ],
  },
  // Before the sun's rays are named: a near light is what makes "very far away" matter.
  {
    id: 'lamp',
    part: 0,
    question: 'А если вместо солнца лампа?',
    actions: [
      ask(),
      wait(0.5),
      cam({ pull: 0.8, reach: 1.8 }, 1.2),
      fade({ inv: LAMP }, 3.0),
      wait(0.2),
      say('Лучи лампы расходятся. Поэтому тень грани, параллельной листу, шире самой грани.'),
    ],
  },
  {
    id: 'rays',
    drag: true,
    part: 0,
    question: 'Как солнце рисует эту тень?',
    branches: ['solid', 'twoSuns'],
    actions: [
      fade({ inv: 0 }, 1.4),
      cam({ pull: 0, reach: MAIN_REACH }, 1.2),
      ask(),
      wait(0.8),
      sun(3.0, [0.62, 0.14], [0.2, 0.42], HOME),
      say(atRest('rays')),
    ],
  },
  {
    id: 'len',
    entryAtQuestion: true,
    drag: true,
    part: 1,
    question: 'Тень ребра такой же длины, как ребро?',
    actions: [
      // From here the subject is one edge and two numbers: the camera comes closer once, for the whole part, and the sun with it, so that the disc keeps to the stage.
      cam({ close: 1, reach: NEAR_REACH }, 1.2),
      fade({ rays: 0, dim: 1, fLen: 1 }, 0.8),
      ask(),
      wait(READ),
      sun(3.0, [0.68, 0.46], [0.18, 0.08], HOME),
      wait(0.2),
      // The table condenses out of the dark to take its first row: until now the picture had the window to itself.
      ink({ row_len: 1, table: 1 }, 1.2),
      // One object at a time: the edge that changed has gone into the table, now the edge that does not.
      fade({ fLen: 0 }, 0.3),
      put({ lenBack: 1 }),
      fade({ fFlat: 1 }, 0.4),
      sun(1.5, [0.6, 0.2], HOME),
      // At the rest both stand side by side: the words say "not always", and the sun in the hand must be able to show it.
      fade({ fLen: 1 }, 0.4),
      say(atRest('len')),
    ],
  },
  {
    id: 'ang',
    drag: true,
    part: 1,
    question: 'Прямой угол останется прямым?',
    actions: [
      fade({ fFlat: 0, fLen: 0 }, 0.3),
      cam({ level: 1, reach: LEVEL_REACH }, 1.3),
      fade({ fAng: 1 }, 0.6),
      ask(),
      wait(READ),
      // The walk stays clear of v = 0: there the angle happens to be right, and a stop on it would argue with the answer.
      sun(3.2, [0.64, 0.16], [0.18, 0.38], HOME),
      wait(0.2),
      row('ang'),
      // The angle stays: at the rest the case that changed and the case that did not stand together, as the words say.
      fade({ fFace: 1 }, 0.5),
      say(atRest('ang')),
      row('flat'),
    ],
  },
  {
    id: 'hex',
    part: 1,
    question: 'Какой ещё может быть тень куба?',
    actions: [
      fade({ fFace: 0, fAng: 0, dim: 0 }, 0.6),
      cam({ level: 0, reach: NEAR_REACH }, 1.1),
      ask(),
      wait(READ),
      hold(),
      wait(RELEASED),
      say('Повернём куб: его диагональ посмотрит прямо на лист.'),
      // The sun steps in first: under the sun of the last step the moving cube would throw its shadow off the sheet.
      sun(0.8, [0.25, 0.15]),
      // Further from the sheet as well: from the main view the cube then stands clear of the sheet and of its hexagon.
      body({ turn: 1, offX: OFF_HEX[0], offY: OFF_HEX[1], offZ: OFF_HEX[2] }, 2.0),
      fade({ fDiag: 1 }, 0.4),
      wait(0.5),
      // One ray, through the end of the diagonal nearer the sun: the walk turns it onto the diagonal, and the shadow of the diagonal
      // shrinks to where it lands. The words that say so come after it has happened, never while the sun is still on its way.
      fade({ diagRay: 1 }, 0.5),
      wait(0.4),
      sun(2.2, [0, 0]),
      wait(0.3),
      say('Теперь свет идёт вдоль этой диагонали.'),
      // The ray stays while the sentence is read, then goes with the disc it comes from.
      wait(2.9),
      light({ sunVis: 0, diagRay: 0 }, 0.3),
      wait(0.4),
      say('Посмотрим вдоль лучей: куб ложится точно на свою тень.'),
      put(aim(1.2 + OFF_HEX[0], 1.2 + OFF_HEX[1], 0, 0, 0, 3.2)),
      cam({ eye: 1 }, 2.0),
      ink({ hexInk: 6 }, 1.2),
      wait(0.4),
      ink({ fPoint: 1 }, 0.9),
      say('Например, правильным шестиугольником: форма меняется. А диагональ вдоль лучей стала точкой.'),
      row('form'),
    ],
  },
  {
    id: 'line',
    drag: true,
    part: 1,
    question: 'Прямая останется прямой?',
    actions: [
      say('Вернём куб на место.'),
      fade({ hexInk: 0, fDiag: 0, fPoint: 0 }, 0.3),
      // Still along the rays, which go back to the sun of the rest with the cube: the body stays on its shadow all the way, and the shadow on
      // the sheet. So the cube is in its place before the camera leaves it, and one move takes that to the view of this step. From there
      // the place the turned cube stood in lies below the stage.
      body(
        { turn: 0, offX: 0, offY: 0, offZ: 0, u: HOME[0], v: HOME[1], ...aim(CUBE_C[0], CUBE_C[1], CUBE_C[2], HOME[0], HOME[1], 3.4) },
        1.6,
      ),
      cam({ eye: 0, fan: 1, reach: FAN_REACH }, 1.7),
      light({ sunVis: 1 }, 0.3),
      say(null),
      fade({ dim: 1, fLine: 1 }, 0.6),
      ask(),
      wait(0.9),
      // Well off the plane of the rays through the line, on both sides: from this view the fan opens wide and then closes to one stroke,
      // which is the argument of the step. Suns near that plane would show a stick from start to end.
      sun(4.2, [0.66, 0.5], [0.2, -0.02], HOME),
      // The shadow of the whole line, out to the margins of the page, as in `par`: the shadow of the segment alone is a short dash,
      // about 60 px on a 1024 x 768 projector, too small a mark for the claim to rest on. On the screen it continues the one stroke.
      ink({ lineTrace: 1 }, 0.9),
      say(atRest('line')),
      row('line'),
      fade({ note: 1 }, 0.4),
    ],
  },
  {
    id: 'par',
    drag: true,
    part: 1,
    question: 'Параллельные останутся параллельными?',
    branches: ['specials'],
    actions: [
      fade({ fLine: 0, lineTrace: 0 }, 0.3),
      cam({ fan: 0, ribbons: 1, reach: SIDE_REACH, swing: 1 }, 1.8),
      fade({ fPar: 1, plates: 1 }, 0.8),
      ask(),
      wait(READ),
      sun(3.4, [0.64, 0.12], [0.2, 0.42], HOME),
      // The ribbons are the reason, seen from aside; the result lies on the sheet, and a sheet seen at a slant cannot show
      // whether lines on it are parallel. So the camera goes back to the view of the drawing, and the four traces are
      // continued across the page, long enough to be compared by eye. The hand at the rest turns them all together.
      cam({ ribbons: 0, reach: NEAR_REACH, swing: 0 }, 1.6),
      ink({ parLines: 1 }, 1.2),
      say(atRest('par')),
      row('par'),
    ],
  },
  {
    id: 'ratio',
    drag: true,
    part: 1,
    question: 'Середина отрезка останется серединой?',
    actions: [
      fade({ fPar: 0, plates: 0, parLines: 0 }, 0.4),
      cam({ ladder: 1, reach: LADDER_REACH, swing: 1 }, 1.6),
      fade({ fMid: 1 }, 0.6),
      ask(),
      wait(READ),
      sun(3.2, [0.22, 0.12], [0.66, 0.42], HOME),
      say(atRest('ratio')),
      row('ratio'),
    ],
  },
  {
    id: 'trap',
    entryAtQuestion: true,
    part: 2,
    question: 'А если прямые лежат в одной плоскости?',
    actions: [
      fade({ fMid: 0 }, 0.3),
      cam({ ladder: 0, reach: NEAR_REACH, swing: 0 }, 1.6),
      // The lines first, then the words about them.
      fade({ fTrap: 1 }, 0.7),
      ask('На листе прямые пересекаются. А на самом деле?'),
      wait(READ),
      hold(),
      fade({ trapRay: 1 }, 0.6),
      wait(0.3),
      light({ sunVis: 0 }, 0.3),
      // The camera really goes aside: only there do the two lines come apart on the screen as well.
      cam({ side: 1, close: 0, reach: 1 }, 2.0),
      wait(0.2),
      say('Нет, не пересекаются: один луч прошёл через две разные точки, а сами прямые скрещиваются.'),
      row('cross'),
      // The point of the sentence, while it is read: one ray, and first one line, then the other, each at a point of its own.
      wait(1.6),
      ink({ fBeat: 1 }, 1.0),
      ink({ fBeat: 2 }, 1.0),
      wait(2.1),
      say(null),
      // The pair on the stage changes, so the headline changes with it: a frame never answers a question about lines that have gone.
      fade({ fTrap: 0, trapRay: 0, real: 1 }, 0.8),
      ask(),
      wait(READ),
      // Lines in one plane may also be parallel, so the rule needs both halves: one plane, and a crossing on the drawing.
      say('Если такие прямые пересекаются на чертеже, то и на самом деле. Настоящую точку отмечают буквой.'),
    ],
  },
  {
    id: 'dash',
    part: 2,
    question: 'Какая грань здесь передняя?',
    actions: [
      fade({ real: 0, dim: 0 }, 0.3),
      cam({ side: 0 }, 1.1),
      light({ sunVis: 1 }, 0.2),
      put({ inkGrow: 0, ink: 1, replace: 1, solidK: 3 }),
      ink({ inkGrow: 12 }, 0.7),
      ask(),
      wait(READ),
      // The two readings, each with its own face in front and the three edges behind it sunk: without this the question is empty.
      fade({ faceA: 1 }, 0.15),
      wait(1.15),
      fade({ faceA: 0 }, 0.12),
      fade({ faceB: 1 }, 0.15),
      wait(1.15),
      fade({ faceB: 0 }, 0.12),
      light({ sunVis: 0 }, 0.2),
      put(aim(1.2, 1.2, 6, HOME[0], HOME[1], 3.2)),
      cam({ eye: 1 }, 1.4),
      say('Чертёж — вид со стороны солнца: скрытое от солнца скрыто и от нас.'),
      rise({ slide: 7.2 + SINK_PAST }, 0.9),
      // The body has gone into the sheet and left a drawing, and a drawing is read square-on, the sheet whole and level, as on the
      // first frame. Seen along the ray it would stand a few degrees askew, which reads as a crooked sheet, not as a view.
      body({ eye: 0, cam: 0 }, 1.6, SINK_LEAD),
      fade({ faceA: 0.6 }, 0.3),
      // The edges the sun does not reach go dashed one by one, while the sentence that gives the reason is read.
      ink({ solidK: 2 }, 0.7),
      wait(0.85),
      ink({ solidK: 1 }, 0.7),
      wait(0.85),
      ink({ solidK: 0 }, 0.7),
      wait(1.1),
      say('Передняя — левая нижняя. Скрытые рёбра рисуем штрихами: это договорённость, у настоящей тени штрихов нет.'),
    ],
  },
  {
    id: 'base',
    part: 2,
    question: 'Какой треугольник рисовать в основании?',
    actions: [
      ask('Теперь нарисуем сами'),
      say('Правильная треугольная пирамида: основание правильное, вершина над его центром.'),
      fade({ faceA: 0 }, 0.2),
      put({ wire: 0 }),
      cam({ cam: 1, high: 1 }, 1.7),
      // The cube's drawing stays on the sheet while the camera leaves, so the sheet is never empty for long.
      fade({ ink: 0 }, 0.35),
      place({ u: PYRAMID_SUN[0], v: PYRAMID_SUN[1], pyrSun: 1, cube: 0, slide: 0, replace: 0, inkGrow: 12, solidK: 0 }),
      fade({ pyr: 1, pyrSh: 0.2, sunVis: 1 }, 0.7),
      fade({ fBase: 1 }, 0.4),
      wait(2.4),
      say(null),
      ask(),
      wait(0.9),
      // From nearly flat to tall: the walk must show the triangle really changing, or "any triangle" is only a claim.
      sun(3.6, [0.42, 0.11], [0.15, 0.5], PYRAMID_SUN),
      say('Любой: основание не параллельно листу, и форма меняется. Что оно правильное, задано условием, а не чертежом.'),
      lightRows('form'),
      fade({ fBase: 0 }, 0.3),
      ink({ pBase: 3 }, 1.5),
    ],
  },
  {
    id: 'centre',
    part: 2,
    question: 'Где на чертеже центр основания?',
    actions: [
      unlight('form'),
      // The pyramid has been met whole: now the work is on the drawing, and the camera goes in on it for the two steps of the construction.
      cam({ close: 1, reach: DRAWING_REACH }, 1.4),
      ask(),
      wait(READ),
      hold(),
      fade({ pRay: 1 }, 0.5),
      ink({ pMid: 1 }, 0.5),
      fade({ pRay: 0 }, 0.3),
      // Why a median and not a perpendicular: the natural guess is shown failing, on the very points that do hold.
      ink({ perp: 1 }, 0.9),
      say('Перпендикуляр из B не попал в середину: углы ненадёжны, а середины сохраняются.'),
      // What the sentence says, drawn: how far the foot of the perpendicular is from the middle.
      wait(2.2),
      ink({ perpGap: 1 }, 1.4),
      wait(2.9),
      say(null),
      ink({ perp: 0, perpGap: 0 }, 0.3),
      ink({ pMed: 2 }, 1.4),
      ink({ pO: 1 }, 0.4),
      fade({ two: 1, rowTwo: 1 }, 0.3),
      say('На пересечении медиан: они лежат в плоскости основания, а отношение 2 : 1 сохраняется.'),
      lightRows('ratio'),
    ],
  },
  {
    id: 'edges',
    drag: true,
    part: 2,
    question: 'Куда идёт высота пирамиды?',
    actions: [
      unlight('ratio'),
      fade({ two: 0 }, 0.2),
      ask(),
      wait(0.9),
      ink({ pH: 1 }, 1.0),
      say('Вверх: высота параллельна листу и не искажается. Так находим S.'),
      lightRows('flat'),
      // The same length up the body and up the sheet, in the same time: that is what parallel to the sheet gives.
      wait(1.4),
      ink({ pRise: 1 }, 2.4),
      wait(1.6),
      unlight('flat'),
      ink({ pLat: 3 }, 1.6),
      say(atRest('edges')),
      lightRows('line'),
    ],
  },
  {
    id: 'final',
    part: 2,
    question: TRUST,
    actions: [
      unlight('line'),
      ask(),
      wait(0.9),
      fade({ pFade: 1 }, 0.3),
      light({ sunVis: 0 }, 0.3),
      // Into the sheet only from the sun's side: from anywhere else the body and the drawing visibly disagree.
      put(aim(PYRAMID_SUN_FOOT[0], PYRAMID_SUN_FOOT[1], 0, 0, 0, 3.4)),
      cam({ eye: 1 }, 1.9),
      // On the ray the view does not depend on these: the square-on frame the camera leaves for is set while nothing shows it.
      put({ cam: 0, high: 0, close: 0, reach: 1 }),
      rise({ slide: 8.2 + SINK_PAST }, 1.6),
      put({ pyr: 0, pyrSh: 0 }),
      // The room comes back quickly, over the tail of the sink: spread over the turn, its passing blue reads as the sheet dimming.
      // The sun's light goes once the room has taken over from it.
      fade({ room: 1 }, 0.4, SINK_LEAD),
      body({ eye: 0 }, 2.4, SINK_LEAD),
      put({ lit: 0 }),
      fade({ changeDim: 1, keepGlow: 1, lit_flat: 1, lit_line: 1, lit_par: 1, lit_ratio: 1 }, 0.9),
      say('Прямая вдоль лучей даёт точку. На остальных сохраняются отношения отрезков. Образы параллельных прямых могут совпасть.'),
    ],
  },
];

/**
 * The ring of the disc belongs to the rests where the sun can be taken: it comes at the end of such a
 * step, the first time with a wave, and goes with the press that leaves it.
 */
const FIRST_HAND = AUTHORED.find((step) => step.drag)?.id;
export const STEPS: readonly Step[] = AUTHORED.map((step) => ({
  ...step,
  actions: [
    put({ grip: 0 }),
    ...step.actions,
    ...(step.drag ? [step.id === FIRST_HAND ? fade({ grip: 1, gripPulse: 1 }, 1.2) : fade({ grip: 1 }, 0.3)] : []),
  ],
}));

// Played on top of the resting frame and back along the same path, so the return is exact. The main
// line is complete without any of them.
export const BRANCHES: Readonly<Record<string, Branch>> = {
  specials: {
    label: 'Особые положения',
    question: 'Всегда ли рёбра остаются разными прямыми?',
    actions: [
      ask(),
      fade({ grip: 0 }, 0.2),
      sun(2.0, [0.5, 0]),
      wait(0.2),
      say('Лучи идут в плоскости рёбер: пары рёбер слились.'),
      wait(4.4),
      say(null),
      // Aside, so that the shadow stays on the sheet, and out from the sheet, so that the cube does not stand over its own square.
      body({ offX: -1.4, offZ: 1.2 }, 1.4),
      fade({ dim: 0, fPar: 0.4, plates: 0, parLines: 0 }, 0.5),
      sun(2.4, [0, 0]),
      wait(0.2),
      // What each edge became, marked: the shadows of the rods alone are small dark joints at the corners of the square. With the
      // rays along the edges, which the words name.
      fade({ parPoints: 1, parRays: 1 }, 0.5),
      say('Четыре ребра, параллельные лучам, проецируются в четыре точки. Тени остальных рёбер образуют квадрат.'),
    ],
  },
  solid: {
    label: 'Сплошной куб',
    question: 'А если куб сплошной?',
    actions: [
      ask(),
      fade({ rays: 0, grip: 0 }, 0.4),
      fade({ solid: 1 }, 1.0),
      wait(0.2),
      say('Тень сплошного куба — пятно: рёбер не видно.'),
    ],
  },
  twoSuns: {
    label: 'Два солнца, одна тень',
    question: 'Может ли другой куб дать ту же тень?',
    actions: [
      ask(),
      fade({ rays: 0, grip: 0 }, 0.4),
      // The claim holds for the sun of the show, wherever the hand has left it.
      cam({ pull: 1, u: HOME[0], v: HOME[1] }, 1.6),
      fade({ frontA: 1 }, 0.5),
      wait(0.7),
      fade({ ghost: 1 }, 0.3),
      // The sun goes through the normal to its mirror image, and the cube moves so that the middle of its shadow stands still:
      // one square of the drawing passes through the other, and the same drawing is back with the two the other way round.
      // Its rays run almost along the view, so the disc stands far down its ray, clear of the cube it would otherwise sit on.
      body({ offX: TWIN[0], offY: TWIN[1], u: -HOME[0], v: -HOME[1], reach: 2.3 }, 3.2),
      fade({ frontB: 1 }, 0.5),
      say('Другое солнце, куб сдвинут, тень та же. Но спереди теперь другой квадрат.'),
    ],
  },
};
