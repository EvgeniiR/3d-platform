import { cross, dot, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { direction, shadow, seg } from '../../fx/geo';
import type { Rect, View } from '../../stage/sheetFrame';

/**
 * The exact bodies and the rules of the frame, in plain numbers: no Three.js, so that the tests
 * check the very functions the picture uses. The sheet is the plane z = 0, the body stands at
 * z > 0, the sun is (u, v): rays shift a point by (-u, -v) per unit of depth.
 */

export const HALF = 1.2;
export const CUBE_C: Vec = [1.2, 1.2, 6.0];
export const CUBE_V = {
  A: [-1, -1, 1],
  B: [1, -1, 1],
  C: [1, -1, -1],
  D: [-1, -1, -1],
  A1: [-1, 1, 1],
  B1: [1, 1, 1],
  C1: [1, 1, -1],
  D1: [-1, 1, -1],
} as const satisfies Record<string, Vec>;
export type CubeVertex = keyof typeof CUBE_V;
export const CUBE_NAMES = Object.keys(CUBE_V) as readonly CubeVertex[];
export const CUBE_E: readonly (readonly [CubeVertex, CubeVertex])[] = [
  ['A', 'B'],
  ['B', 'C'],
  ['C', 'D'],
  ['D', 'A'],
  ['A1', 'B1'],
  ['B1', 'C1'],
  ['C1', 'D1'],
  ['D1', 'A1'],
  ['A', 'A1'],
  ['B', 'B1'],
  ['C', 'C1'],
  ['D', 'D1'],
];
export const CUBE_F: readonly (readonly CubeVertex[])[] = [
  ['A', 'B', 'B1', 'A1'],
  ['D', 'C', 'C1', 'D1'],
  ['B', 'C', 'C1', 'B1'],
  ['A', 'D', 'D1', 'A1'],
  ['A1', 'B1', 'C1', 'D1'],
  ['A', 'B', 'C', 'D'],
];

// A rotation that puts a body diagonal on the normal of the sheet, with a vertex of the hexagon up.
const EZ = direction([1, 1, 1]);
const EY = direction([1, 1, -2]);
const EX = cross(EY, EZ);
/** The rows of that rotation. */
export const R_DIAG: readonly [Vec, Vec, Vec] = [EX, EY, EZ];
const DIAG_ANGLE = Math.acos((EX[0] + EY[1] + EZ[2] - 1) / 2);
const DIAG_AXIS = direction([EZ[1] - EY[2], EX[2] - EZ[0], EY[0] - EX[1]]);

/** The cube turns on the one arc from its place to the diagonal: `turn` is how far along it. */
export function turned(p: Vec, turn: number): Vec {
  const angle = DIAG_ANGLE * turn;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const across = cross(DIAG_AXIS, p);
  const along = dot(DIAG_AXIS, p) * (1 - c);
  return [
    p[0] * c + across[0] * s + DIAG_AXIS[0] * along,
    p[1] * c + across[1] * s + DIAG_AXIS[1] * along,
    p[2] * c + across[2] * s + DIAG_AXIS[2] * along,
  ];
}

export function cubePoints(turn = 0, off: Vec = [0, 0, 0]): Record<CubeVertex, Vec> {
  const entries = CUBE_NAMES.map((name) => {
    const [x, y, z] = CUBE_V[name];
    const r = turned([x * HALF, y * HALF, z * HALF], turn);
    return [name, [CUBE_C[0] + off[0] + r[0], CUBE_C[1] + off[1] + r[1], CUBE_C[2] + off[2] + r[2]]];
  });
  return Object.fromEntries(entries) as Record<CubeVertex, Vec>;
}

// A regular triangular pyramid with a horizontal base: its axis is parallel to the sheet.
const PYR_B = 3.6;
const PYR_H = 3.2;
const PYR_O: Vec = [1.2, 1.0, 6.0];
const PYR_TURN = (-42.5 * Math.PI) / 180;
export type PyramidPoint = 'A' | 'B' | 'C' | 'O' | 'S' | 'M' | 'N' | 'K';

export function pyramidPoints(): Record<PyramidPoint, Vec> {
  const radius = PYR_B / Math.sqrt(3);
  const corner = (i: number): Vec => {
    const a = Math.PI / 2 + PYR_TURN + (i * 2 * Math.PI) / 3;
    return [PYR_O[0] + radius * Math.cos(a), PYR_O[1], PYR_O[2] + radius * Math.sin(a)];
  };
  const [B, A, C] = [corner(0), corner(1), corner(2)];
  const middle = (a: Vec, b: Vec): Vec => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  return { A, B, C, O: PYR_O, S: [PYR_O[0], PYR_O[1] + PYR_H, PYR_O[2]], M: middle(A, C), N: middle(B, C), K: middle(A, B) };
}
/** The middle of the pyramid. */
export const PYR_C: Vec = [PYR_O[0], PYR_O[1] + PYR_H * 0.4, PYR_O[2]];

/** The sheet: a bounded object, in sheet units, on the 0.4 grid. */
export const PAGE = { x0: -5.6, y0: -4.4, x1: 2.0, y1: 3.6, margin: -4.8 };
/** The sheet as x0 y0 x1 y1, for what keeps to it. */
export const PAGE_BOX = [PAGE.x0, PAGE.y0, PAGE.x1, PAGE.y1] as const;
/** The length printed as 1: the edge of the cube is 10. */
export const MARK_UNIT = 0.24;
/** The square-on frame: the whole sheet, centred, as one composition. The first and the last frame share it. */
export const FLAT = { flatX: (PAGE.x0 + PAGE.x1) / 2, flatY: (PAGE.y0 + PAGE.y1) / 2, flatH: 4.22 };

export interface SunRange {
  readonly u0: number;
  readonly u1: number;
  readonly v0: number;
  readonly v1: number;
}
/**
 * Where the teacher may put the sun. It is the one rectangle in which, for the fixed camera, the
 * shadow of the cube stays on the sheet and clear of the body; the regression sweep walks it. The
 * centre (0, 0) is outside on purpose: rays along the edges are a special position, and special
 * positions live in the branches.
 */
export const SUN_RANGE: SunRange = { u0: 0.15, u1: 0.7, v0: -0.12, v1: 0.5 };
export const clampSun = (u: number, v: number, range: SunRange = SUN_RANGE): readonly [number, number] => [
  Math.min(range.u1, Math.max(range.u0, u)),
  Math.min(range.v1, Math.max(range.v0, v)),
];
/**
 * Where the sun stands whenever it is not being shown off: every walk starts and ends here, so it
 * does not creep between steps. Not 45 degrees: there two depth edges lie on one line of the drawing.
 */
export const HOME = [0.4, 0.28] as const;
/** Rays and tracers start this high above the body: only the short ribbons drawn by hand use it. */
export const SUN_H = 4.2;

/**
 * The disc stands at the right end of the flow, whole on the stage, so that the rays read as coming
 * out of it and the table never cuts it. It always stays on the very ray through the body:
 * c + T (u, v, 1), and only T varies. T comes from a plane through which all rays pass, tilted
 * towards the camera's right: a plane parallel to the sheet would put the disc in the middle of the
 * stage, and one exactly along the view would squeeze two numbers into one line on the screen.
 * SUN_TILT smaller presses the disc to the edge and makes it touchier in the hand: across the screen the
 * whole range of u is SUN_TILT times the change of T, here about 120 pixels at 1080. The pointer still
 * meets the plane in one point, so the disc stands where the hand leads it. SUN_L places it; SUN_TMAX is
 * only for suns far outside the teacher's range, in a branch.
 *
 * `reach` scales that plane: the disc is only where the sun is drawn, so a camera that moves in or back
 * takes it along its ray to keep it on the stage. The rays do not depend on it. `swing` turns the plane
 * until it lies parallel to the sheet, for the views far aside: the tilted plane is seen edge-on from
 * about 55 degrees off the normal, and there the whole range of u would fall on one column of pixels.
 */
const VIEW_AZ = (-27 * Math.PI) / 180;
const VIEW_EL = (9 * Math.PI) / 180;
const SUN_R = (() => {
  const x = Math.sin(VIEW_AZ) * Math.cos(VIEW_EL);
  const y = Math.cos(VIEW_AZ) * Math.cos(VIEW_EL);
  const l = Math.hypot(x, y);
  return [y / l, -x / l] as const;
})();
const SUN_TILT = 0.8;
const SUN_L = 9.95;
const SUN_TMAX = 12;
const SUN_W = [SUN_R[0], 0, SUN_R[1] + SUN_TILT] as const;
// A sun behind the normal exists only in a branch: it comes closer so that the disc stays on the stage there too.
export const sunT = (u: number, reach = 1, swing = 0): number =>
  reach * Math.min(SUN_TMAX, SUN_L / (SUN_W[0] * (1 - swing) * u + SUN_W[2])) * Math.max(0.35, Math.min(1, 1 + 2 * u));
export const sunPos = (u: number, v: number, c: Vec, reach = 1, swing = 0): Vec => {
  const t = sunT(u, reach, swing);
  return [c[0] + u * t, c[1] + v * t, c[2] + t];
};
/** The middle of the cube where it stands now: moved by the offset, and turned about itself, so the turn does not move it. */
export const cubeCentre = (S: State): Vec => [CUBE_C[0] + S.offX, CUBE_C[1] + S.offY, CUBE_C[2] + S.offZ];
/**
 * The point whose ray the disc stands on: the middle of the body on the stage, where it stands now. A class reads the disc as the
 * direction of the light, so the screen line through the body along the light must pass through it, and on a ray through a place
 * the body has left it would not. Once the pyramid has taken its place (`pyrSun`), the middle of the pyramid, which is higher: on the
 * ray through the old middle of the cube the disc hung at the height of the base, and the light read as coming from below the body.
 * The slide of the body along its ray needs nothing: it keeps the body on this very line.
 */
export const sunAnchor = (S: State): Vec => {
  const c = cubeCentre(S);
  return [c[0], c[1] + (PYR_C[1] - CUBE_C[1]) * S.pyrSun, c[2]];
};
/** The sun the pointer means: the line (a, b) meets the plane of the disc in one point, and that point is on one ray. */
export function sunFromLine(a: Vec, b: Vec, c: Vec, reach = 1, swing = 0): readonly [number, number] {
  const w = (p: Vec) => SUN_W[0] * (1 - swing) * (p[0] - c[0]) + SUN_W[2] * (p[2] - c[2]);
  const k = (SUN_L * reach - w(a)) / (w(b) - w(a));
  const q = [0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * k - c[i]);
  return [q[0] / q[2], q[1] / q[2]];
}

/**
 * The sun under a hand that may be anywhere, the range of the step being what it may reach. Every
 * camera of the show stands upright and the plane of the disc holds the vertical, so a column of pixels is one u:
 * u reads the hand across, and v reads it up and down at that u. So the limits are put on the hand,
 * in pixels, before the plane is met: past a limit only the other axis is left to act. Clamping the
 * answer instead would be too late: far enough to the right the plane is met behind the body, where
 * the sign of v flips, and on the way there v runs off although the hand only went right. The lens
 * is not quite parallel, so a limit depends a little on the other value: three rounds settle that.
 */
export function sunFromHand(
  x: number,
  y: number,
  range: SunRange,
  reach: number,
  swing: number,
  lineAt: (x: number, y: number) => readonly [Vec, Vec],
  pixelOf: (p: Vec) => readonly [number, number],
  c: Vec,
): readonly [number, number] {
  const disc = (p: number, q: number) => pixelOf(sunPos(p, q, c, reach, swing));
  const within = (value: number, a: number, b: number) => Math.min(Math.max(a, b), Math.max(Math.min(a, b), value));
  let [u, v] = [(range.u0 + range.u1) / 2, (range.v0 + range.v1) / 2];
  for (let round = 0; round < 3; round++) {
    const across = within(x, disc(range.u0, v)[0], disc(range.u1, v)[0]);
    const down = within(y, disc(u, range.v0)[1], disc(u, range.v1)[1]);
    const [a, b] = lineAt(across, down);
    [u, v] = clampSun(...sunFromLine(a, b, c, reach, swing), range);
  }
  return [u, v];
}

/**
 * The camera, as a pure function of the state: nothing about it follows the sun on its own. `cam` = 1
 * is the main view, about 30 degrees off the normal; 0 looks square at the sheet. `high` lifts the eye
 * for the pyramid, whose base is edge-on from the main view. `side` turns far aside, for the one step
 * where two lines must be seen apart. `POSES` are the views the steps of the middle open in. `eye` flies onto a ray: from there, and only from there, the
 * body lies exactly on its shadow. The lens is nearly parallel, because the show claims parallel rays
 * and they must look parallel; on the ray it narrows further until the body and its shadow agree to
 * within a pixel.
 */
const VIEW_MAIN = { az: (VIEW_AZ * 180) / Math.PI, el: (VIEW_EL * 180) / Math.PI, fov: 0.7, H: 4.55, t: [0.72, -0.34, 2.6] } as const;
// High enough that the base of the pyramid is a readable triangle, and no higher: from further up the rays of the sun lie flat
// on the screen, the disc sinks to the height of the base and the light reads as coming from below the body.
const HIGH = { el: 20, H: 4.7, t: [0.72, -0.2, 2.6] } as const;
// `close`: the same angle from nearer. In the main view the subject is one edge or a few small numbers, and this is as near as the
// camera comes with the whole sheet on the stage: a sheet cut by a few pixels reads as a sheet of another shape. In the high view the
// subject is the drawing, so the camera goes in on that and the sheet runs well under both bands, which is what makes it read as going in.
const CLOSE = { H: 4.27, t: [0.8, -0.23, 2.6] } as const;
const HIGH_CLOSE = { H: 3.7, t: [0.75, 0.4, 2.6] } as const;
// Far enough aside for the two lines to come apart, not so far that the sheet and its crossing turn into a strip.
const SIDE = { az: -58, el: 12, H: 4.3, t: [-0.6, 0.2, 3.6] } as const;
/**
 * Where the camera stands when a step of the middle opens. The claims differ, so the frame does: each view is there for what it shows.
 * `level`: the eye at the height of the corner. The arms of the angle stand square on the screen, so 90 degrees looks it, and the angle
 * on the sheet is read beside it; a touch above 0, or the cube folds flat.
 * `fan`: in the plane of the rays through the line at the sun of the rest, which is why it is this number and no rounder one. The line,
 * its rays and its shadow are one stroke there: that is the reason a line stays a line. The hand opens the fan again.
 * `ribbons`: far aside and above, where the four ribbons stand apart and are seen along their length. They are the argument of the step;
 * its result lies on the sheet, so the step goes back to the close main view for its answer and its rest.
 * `ladder`: nearly square to the plane of the ladder and close, with the sheet running under both bands: the rungs are long and the
 * equal steps on the two rails can be compared. It swings aside and in from the close main view, the rest of `par`. The cube stands
 * left of the middle and a little high: the disc and its ring need the room between it and the table, clear of both, under every sun
 * of the hand.
 */
const POSES = [
  { key: 'level', az: -27, el: 2.5, H: 4.27, t: [0.8, -0.33, 2.6] },
  { key: 'fan', az: -27, el: 32.1, H: 4.6, t: [0.72, 0.1, 2.6] },
  { key: 'ribbons', az: -60, el: 24, H: 4.45, t: [-0.2, -0.05, 3.4] },
  { key: 'ladder', az: -60, el: 15, H: 3.2, t: [0.65, -0.3, 3.633] },
] as const;
const EYE_FOV = 0.06;
const between = (a: number, b: number, k: number) => a + (b - a) * k;

/** What the views are composed for: the stage of a 1920 x 1080 screen. */
const COMPOSED = { x: 0, y: 208, w: 1500, h: 776, k: 1 } as const;

/**
 * `rect`: the stage it is for. On a stage narrower than the composition the camera stands further
 * back, so that the sheet, the body and the sun all stay in it and only the picture gets smaller. The
 * square-on frame and the view along a ray hold only the sheet, which is no wider than it is tall, and need no such step.
 */
export function viewOf(S: State, rect: Rect = COMPOSED): View {
  const wide = Math.max(1, COMPOSED.w / COMPOSED.h / (rect.w / rect.h));
  const c = S.cam;
  const h = S.high;
  let az = VIEW_MAIN.az * c;
  let el = between(VIEW_MAIN.el, HIGH.el, h) * c;
  const near = S.close;
  const main = { H: between(VIEW_MAIN.H, CLOSE.H, near), t: VIEW_MAIN.t.map((x, k) => between(x, CLOSE.t[k], near)) };
  const high = { H: between(HIGH.H, HIGH_CLOSE.H, near), t: HIGH.t.map((x, k) => between(x, HIGH_CLOSE.t[k], near)) };
  let H = between(S.flatH, between(main.H, high.H, h) * wide, c);
  let fov: number = VIEW_MAIN.fov;
  const flat = [S.flatX, S.flatY, 0];
  let t = [0, 1, 2].map((k) => between(flat[k], between(main.t[k], high.t[k], h), c));
  const side = S.side;
  if (side > 0) {
    az = between(az, SIDE.az, side);
    el = between(el, SIDE.el, side);
    H = between(H, SIDE.H * wide, side);
    t = t.map((x, k) => between(x, SIDE.t[k], side));
  }
  for (const pose of POSES) {
    const k = S[pose.key];
    if (k > 0) {
      az = between(az, pose.az, k);
      el = between(el, pose.el, k);
      H = between(H, pose.H * wide, k);
      t = t.map((x, i) => between(x, pose.t[i], k));
    }
  }
  if (S.pull > 0) {
    H += 1.9 * wide * S.pull;
    t[1] -= 1.55 * S.pull;
    t[0] += 0.9 * S.pull;
  }
  az = (az * Math.PI) / 180;
  el = (el * Math.PI) / 180;
  const e = S.eye;
  if (e > 0) {
    const n = Math.hypot(S.u, S.v, 1);
    az = between(az, Math.atan2(S.u, 1), e);
    el = between(el, Math.asin(S.v / n), e);
    H = between(H, S.eyeH, e);
    fov = between(fov, EYE_FOV, e);
    const aim = [S.aimX, S.aimY, 0];
    t = t.map((x, k) => between(x, aim[k], e));
  }
  return { az, el, fov, H, t: [t[0], t[1], t[2]] };
}

/** The same projection the renderer uses, in plain numbers, for the checks. Returns CSS pixels of the rect. */
export function project(p: Vec, view: View, rect: Rect): readonly [number, number] {
  const f = (view.fov * Math.PI) / 180;
  const distance = view.H / Math.tan(f / 2);
  const d: Vec = [Math.sin(view.az) * Math.cos(view.el), Math.sin(view.el), Math.cos(view.az) * Math.cos(view.el)];
  const eye: Vec = [view.t[0] + d[0] * distance, view.t[1] + d[1] * distance, view.t[2] + d[2] * distance];
  const r = direction(cross([0, 1, 0], d));
  const up = cross(d, r);
  const w: Vec = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  const k = 1 / (Math.tan(f / 2) * -dot(w, d));
  return [rect.x + rect.w / 2 + (dot(w, r) * k * rect.h) / 2, rect.y + rect.h / 2 - (dot(w, up) * k * rect.h) / 2];
}

/** Letters stepping aside from the line of the height, which they stand on. */
const LETTER: Readonly<Record<string, readonly [number, number]>> = { O: [-0.28, 0.96], M: [0.1, -1] };

/** Where a letter of the drawing stands, in pixels from its point: outward from the centre of the base. */
export function letterAt(
  name: string,
  p: readonly [number, number],
  o: readonly [number, number],
  scale: number,
): readonly [number, number] {
  const [dx, dy] = LETTER[name] ?? [p[0] - o[0], p[1] - o[1]];
  const l = Math.hypot(dx, dy) || 1;
  return [p[0] + (dx / l) * 34 * scale, p[1] + (dy / l) * 34 * scale];
}

/**
 * The stage: what is left between the bands and the table. Fixed for the whole show. On a screen
 * narrower than 16:9 the table gives up most of the extra height it would take: the numbers of
 * `--r` and `--s` in `ui/present.css`.
 */
export const stageRect = (width: number, height: number): Rect => {
  const u = height / 1080;
  const t = Math.min(u, width / 1920);
  const w = width - 420 * (t + (u - t) * 0.3);
  return { x: 0, y: 208 * u, w, h: height - 208 * u - 96 * u, k: Math.min(u, w / COMPOSED.w) };
};

/**
 * How far inside the stage the disc, its ring and its name keep, in pixels at 1080: cut by the band of the title, the bar or the
 * table, or only touching one, a disc reads as standing behind it, and a name on the bar reads as a word of the bar.
 */
export const SUN_GAP = 12;
/** What the disc and its name must stay inside: the stage, and while the table has not come, the window up to its right end. */
export const sunRoom = (S: State, rect: Rect, width: number): Rect => ({ ...rect, w: S.table > 0 ? rect.w : width - rect.x });

/** One place the sun's name may stand in, centred on (x, y): how far inside the stage past the margin, and how far from all else drawn. */
export interface NamePlace {
  readonly x: number;
  readonly y: number;
  readonly inside: number;
  readonly clear: number;
}
/**
 * The two places of the sun's name: under the disc, and over it. The words are longer than the disc, so near the table or the left
 * end they move along to stay whole. The stage, even before the table has come: words the table would come down on would have to move
 * away. `size` is the box of the words, `gap` how far a box is from everything else drawn, both in pixels.
 */
export function sunNamePlaces(
  disc: readonly [number, number],
  room: Rect,
  size: readonly [number, number],
  gap: (x0: number, y0: number, x1: number, y1: number) => number,
): readonly [NamePlace, NamePlace] {
  const k = room.k;
  const [w, h] = size;
  const x = Math.max(room.x + w / 2 + SUN_GAP * k, Math.min(disc[0], room.x + room.w - w / 2 - SUN_GAP * k));
  const place = (y: number): NamePlace => ({
    x,
    y,
    inside: Math.min(y - h / 2 - room.y, room.y + room.h - y - h / 2) - SUN_GAP * k,
    clear: gap(x - w / 2, y - h / 2, x + w / 2, y + h / 2),
  });
  return [place(disc[1] + 92 * k), place(disc[1] - 92 * k)];
}
/**
 * Where the name stands: 0 under the disc, 1 over it, -1 nowhere. One place at a time, whole: two faint copies at a rest read as two
 * names. A place is taken only with room to spare and kept as long as it has any, so the name does not flicker on the border between
 * the two; the stage fades it from one to the other in a moment of its own, not with the disc. `prev` is the place it stands in now.
 */
export function pickSunName(prev: number, places: readonly NamePlace[], k: number): number {
  const fits = (i: number, inside: number, clear: number) => places[i].inside >= inside * k && places[i].clear >= clear * k;
  if (prev >= 0 && fits(prev, NAME_KEEP[0], NAME_KEEP[1])) return prev;
  for (const [inside, clear] of [NAME_TAKE, NAME_KEEP]) {
    const i = [0, 1].find((j) => fits(j, inside, clear));
    if (i !== undefined) return i;
  }
  return -1;
}
/** The room past the margin and the gap to all else drawn, in pixels at 1080, with which a place of the name is taken and is kept. */
const NAME_TAKE = [8, 14] as const;
export const NAME_KEEP = [0, 4] as const;

type Px = readonly [number, number];
/** Everything drawn that the sun and its name keep clear of, on the screen: strokes as segments with their half width, words as boxes. */
export interface Drawn {
  readonly strokes: readonly (readonly [Px, Px, number])[];
  readonly boxes: readonly (readonly [number, number, number, number])[];
}
/**
 * What the frame draws, on the screen: the rods and joints of the bodies and the ink on the sheet, each as thick as it is at its own
 * depth, and the boxes of the words over them (the marks, the chips, the letters). Faint things are left out. The rays count only
 * for the name (`rays`): a ray is drawn out of the disc or past it by construction, so for the disc itself it is no obstacle, but a
 * word lying along one reads as crossed out.
 */
export function drawnOf(
  frame: {
    readonly rods: readonly { readonly a: Vec; readonly b: Vec; readonly r: number; readonly alpha: number }[];
    readonly balls: readonly { readonly c: Vec; readonly r: number; readonly alpha: number }[];
    readonly ink: readonly { readonly a: Vec; readonly b: Vec; readonly w: number; readonly alpha: number }[];
    readonly ribbons: readonly {
      readonly a: Vec;
      readonly b: Vec;
      readonly w: number;
      readonly from: readonly [number, number];
      readonly to: readonly [number, number];
    }[];
  },
  px: (p: Vec) => Px,
  boxes: Drawn['boxes'],
  rays = false,
): Drawn {
  const thick = (p: Vec, r: number) => {
    const [a, b] = [px(p), px([p[0] + r, p[1], p[2]])];
    return Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  return {
    strokes: [
      ...frame.rods.filter((rod) => rod.alpha > 0.05).map((rod) => [px(rod.a), px(rod.b), thick(rod.a, rod.r)] as const),
      ...frame.balls.filter((ball) => ball.alpha > 0.05).map((ball) => [px(ball.c), px(ball.c), thick(ball.c, ball.r)] as const),
      ...frame.ink.filter((ink) => ink.alpha > 0.05).map((ink) => [px(ink.a), px(ink.b), thick(ink.a, ink.w)] as const),
      // A ray's width is in pixels already.
      ...(rays
        ? frame.ribbons.filter((ray) => Math.max(ray.from[1], ray.to[1]) > 0.05).map((ray) => [px(ray.a), px(ray.b), ray.w] as const)
        : []),
    ],
    boxes,
  };
}
/** How far a box is from everything drawn, in pixels: 0 where they touch. */
export function gapToBox(drawn: Drawn, x0: number, y0: number, x1: number, y1: number): number {
  const apart = (b: readonly number[]) => Math.hypot(Math.max(0, b[0] - x1, x0 - b[2]), Math.max(0, b[1] - y1, y0 - b[3]));
  return Math.max(0, Math.min(Infinity, ...drawn.strokes.map(([a, b, w]) => boxGap(x0, y0, x1, y1, a, b) - w), ...drawn.boxes.map(apart)));
}
/** How far a disc is from everything drawn, in pixels: below 0 where they overlap. */
export function gapToDisc(drawn: Drawn, c: Px, r: number): number {
  const toSegment = (a: Px, b: Px) => {
    const d = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1] || 1e-12)));
    return Math.hypot(c[0] - a[0] - t * d[0], c[1] - a[1] - t * d[1]);
  };
  const toBox = (b: readonly number[]) => Math.hypot(Math.max(0, b[0] - c[0], c[0] - b[2]), Math.max(0, b[1] - c[1], c[1] - b[3]));
  return Math.min(Infinity, ...drawn.strokes.map(([a, b, w]) => toSegment(a, b) - w), ...drawn.boxes.map(toBox)) - r;
}

/** How far a box is from a segment, in the plane: 0 where they meet. */
function boxGap(x0: number, y0: number, x1: number, y1: number, a: readonly [number, number], b: readonly [number, number]): number {
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const hx = (x1 - x0) / 2;
  const hy = (y1 - y0) / 2;
  // The distance from a box is convex along the segment: a ternary search finds its least value.
  const at = (t: number) => {
    const px = Math.abs(a[0] + (b[0] - a[0]) * t - cx) - hx;
    const py = Math.abs(a[1] + (b[1] - a[1]) * t - cy) - hy;
    return Math.hypot(Math.max(px, 0), Math.max(py, 0));
  };
  let [lo, hi] = [0, 1];
  for (let i = 0; i < 40; i++) {
    const m1 = lo + (hi - lo) / 3;
    const m2 = hi - (hi - lo) / 3;
    if (at(m1) <= at(m2)) hi = m2;
    else lo = m1;
  }
  return at((lo + hi) / 2);
}

export function lampOf(S: State, c: Vec): Vec | null {
  if (S.inv <= 1e-4) return null;
  const l = Math.hypot(S.u, S.v, 1) * S.inv;
  return [c[0] + S.u / l, c[1] + S.v / l, c[2] + 1 / l];
}

/**
 * How far along the ray the source is drawn. The rays of a far lamp meet beyond the stage, so the
 * disc waits where it stands and turns into the lamp there; from the moment the rays meet at the disc
 * the lamp stands where they meet. The source only ever comes closer: `lampMix` is how far it has turned.
 */
export const lampMix = (S: State): number => Math.min(1, Math.hypot(S.u, S.v, 1) * S.inv * sunT(S.u, S.reach, S.swing));
/** Where the disc stands: the one place the drawing of the sun, the rays drawn from it and the hand all take it from. */
export function discAt(S: State): Vec {
  const c = sunAnchor(S);
  const far = sunT(S.u, S.reach, S.swing);
  const t = S.inv > 1e-4 ? Math.min(far, 1 / (Math.hypot(S.u, S.v, 1) * S.inv)) : far;
  return [c[0] + S.u * t, c[1] + S.v * t, c[2] + t];
}

/**
 * How much of the sun's name the frame leaves room for. By these moments the class knows the disc, and each of them needs the place
 * or the eye for something else: the numbers beside the edge at the midpoint, the turned cube it would sit on, a row in flight over it,
 * and the swing to and from the ladder, where the whole cube sweeps under the name, which waits against the table. On the way to and
 * from the level view the disc runs past the corner of the cube faster than the name could step aside: it dips out halfway. The four
 * rays along the edges at the special positions run past the disc on both sides, and say where the light comes from by themselves.
 */
export function sunNameRoom(S: State): number {
  const flying = Object.keys(S)
    .filter((key) => key.startsWith('row_'))
    .map((key) => seg(S[key], 0, 0.1) * (1 - seg(S[key], 0.9, 1)));
  return (
    (1 - S.fMid) * (1 - S.turn) * (1 - S.parRays) * (1 - seg(S.ladder, 0, 0.25)) * Math.abs(2 * S.level - 1) * (1 - Math.max(0, ...flying))
  );
}

/** The shadow of a point: on the sheet, along the sun's rays or from the lamp. */
export function shadowPt(p: Vec, u: number, v: number, lamp: Vec | null): Vec {
  if (!lamp) return shadow(p, u, v);
  const t = lamp[2] / (lamp[2] - p[2]);
  return [lamp[0] + (p[0] - lamp[0]) * t, lamp[1] + (p[1] - lamp[1]) * t, 0];
}
