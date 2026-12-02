import { describe, expect, it } from 'vitest';
import type { Vec } from '../../../geometry/vec';
import { compileShow } from '../../engine/player';
import { compile, stateAt, type State, type Timeline } from '../../engine/timeline';
import { tagSpots, type MarkFocus } from '../../fx/marks';
import { SUN_RADIUS, SUN_RING } from '../../fx/sun';
import { PALETTES, type Rect } from '../../stage/sheetFrame';
import { rangeOf } from './claims';
import { describe as frameOf } from './frame';
import {
  MARK_UNIT,
  NAME_KEEP,
  PAGE_BOX,
  PYR_C,
  SUN_GAP,
  discAt,
  drawnOf,
  gapToBox,
  gapToDisc,
  lampMix,
  letterAt,
  pickSunName,
  project,
  stageRect,
  sunNamePlaces,
  sunNameRoom,
  sunRoom,
  viewOf,
  type NamePlace,
} from './model';
import { BRANCHES, STEPS } from './story';
import { topic } from './topic';

/**
 * Where the sun stands on the screen, walked over every moment of every step and branch and over the whole range of the hand: a
 * class reads the disc as the direction of the light, and reads its name as a word of the picture.
 */

const show = compileShow(topic);
const SIZES = [
  [1920, 1080],
  [1366, 768],
  [1024, 768],
] as const;
/**
 * How far, in pixels, the line of light through the body may pass from the middle of the disc. The disc is drawn on that line by
 * construction, so anything visible is a defect: half a pixel is below what a projector resolves, and above rounding.
 */
const ON_LINE = 0.5;
/**
 * How far the disc, or its ring, keeps from everything drawn wherever the hand can leave it, in pixels at 1080: the rods and joints of
 * the body, the ink on the sheet and the words of the marks. Nearer, the ring reads as caught on the corner of the cube or on a
 * number, and the hand that takes the disc there seems to take that.
 */
const CLEAR_OF_BODY = 16;
/** The box of the sun's name at 1080: the Russian words, the longer of the two, measured in the browser, and a little over. */
const NAME: readonly [number, number] = [320, 30];
/**
 * The boxes of the other words, estimated a little over what the browser draws, at 1080 per character and in height: the big
 * numbers of the marks, the chips, the italic letters of the drawing.
 */
const TAG = [26, 46] as const;
const CHIP = [20, 44] as const;
const LETTER = [30, 44] as const;
/** The fade of the name from one place to the other, in `present.css`: within it the name must not change its place again. */
const NAME_FADE = 0.25;

interface Seen {
  /** The distance from the middle of the disc to the line of light through the body, in pixels. */
  readonly line: number;
  /** How far inside the room the disc, or its ring, stands past the margin, in pixels at 1080: never below 0. */
  readonly inside: number;
  /** How far the disc, or its ring, is from everything drawn, in pixels at 1080. */
  readonly clear: number;
  /** The two places of the name, and how much of it shows wherever it stands. */
  readonly places: readonly NamePlace[];
  readonly shown: number;
}

/** The middle of the body on the stage, taken from what the frame draws: the eight corners of the cube, or the pyramid's own middle. */
function bodyMiddle(S: State, points: Readonly<Record<string, Vec>>): Vec {
  if (S.pyr > 0) return PYR_C;
  const corners = ['A', 'B', 'C', 'D', 'A1', 'B1', 'C1', 'D1'].map((name) => points[name]);
  return [0, 1, 2].map((k) => corners.reduce((sum, p) => sum + p[k], 0) / 8) as unknown as Vec;
}

function look(S: State, rect: Rect, width: number): Seen {
  const view = viewOf(S, rect);
  const px = (p: Vec) => project(p, view, rect);
  const frame = frameOf(S, PALETTES.dark);
  const k = rect.k;
  const q = px(discAt(S));
  const middle = bodyMiddle(S, frame.points);
  // Towards the source: under a lamp the light through the body comes from the lamp, under the sun along (u, v, 1).
  const toward: Vec = frame.lampPos ?? [middle[0] + S.u, middle[1] + S.v, middle[2] + 1];
  const [a, b] = [px(middle), px(toward)];
  const d = [b[0] - a[0], b[1] - a[1]];
  const line = Math.abs(d[0] * (q[1] - a[1]) - d[1] * (q[0] - a[0])) / Math.hypot(d[0], d[1]);
  const room = sunRoom(S, rect, width);
  const edge = (x: number, y: number) => Math.min(x - room.x, room.x + room.w - x, y - room.y, room.y + room.h - y);
  const radius = SUN_RADIUS * (S.grip > 0.05 ? SUN_RING : 1) * k;
  // The words over the frame, as the stage puts them: the marks, the chips and the letters of the drawing.
  const box = (x: number, y: number, [w, h]: readonly [number, number]) => [x - w / 2, y - h / 2, x + w / 2, y + h / 2] as const;
  const spots = tagSpots({
    u: S.u,
    v: S.v,
    focus: frame.focus as MarkFocus,
    flight: { len: S.row_len, lenBack: S.lenBack, ang: S.row_ang, ratio: S.row_ratio },
    locale: 'ru',
    unit: MARK_UNIT,
    page: PAGE_BOX,
    k,
    px: (p) => {
      const [x, y] = px(p);
      return { x, y };
    },
    size: (_key, text) => [text.length * TAG[0] * k, TAG[1] * k],
  });
  const middleOfDrawing = frame.pyrMid ? px(frame.pyrMid) : null;
  const boxes = [
    ...Object.values(spots)
      .filter((spot) => spot.alpha > 0.3)
      .map((spot) => box(spot.x, spot.y, [spot.text.length * TAG[0] * k, TAG[1] * k])),
    ...frame.chips
      .filter((chip) => chip.alpha > 0.05)
      .map((chip) => box(...px(chip.at), [chip.text.length * CHIP[0] * k + 28 * k, CHIP[1] * k])),
    ...(middleOfDrawing
      ? frame.labels
          .filter((label) => frame.points[label.at])
          .map((label) => box(...letterAt(label.text, px(frame.points[label.at]), middleOfDrawing, k), [LETTER[0] * k, LETTER[1] * k]))
      : []),
    ...(frame.realAt && frame.realAt.k > 0.05
      ? [box(px(frame.realAt.p)[0] + 30 * k, px(frame.realAt.p)[1] - 30 * k, [LETTER[0] * k, LETTER[1] * k])]
      : []),
  ];
  const drawn = drawnOf(frame, px, boxes);
  const underName = drawnOf(frame, px, boxes, true);
  const lamp = lampMix(S) ** 2 * (3 - 2 * lampMix(S));
  return {
    line,
    inside: (edge(q[0], q[1]) - radius) / k - SUN_GAP,
    clear: gapToDisc(drawn, q, radius) / k,
    places: sunNamePlaces(q, rect, [NAME[0] * k, NAME[1] * k], (x0, y0, x1, y1) => gapToBox(underName, x0, y0, x1, y1)),
    shown: S.sunVis * Math.abs(2 * lamp - 1) * sunNameRoom(S),
  };
}

/** Where the stage puts the name once it has settled, from wherever it stood: it takes a place, then keeps to it. */
function settled(places: readonly NamePlace[], k: number, from: number): number {
  let at = from;
  for (let i = 0; i < 3; i++) at = pickSunName(at, places, k);
  return at;
}

/** Every step and every branch, from its own start: a branch is played on the rest of its step. */
const RUNS: readonly (readonly [string, Timeline])[] = show.timelines.flatMap((timeline, index) => [
  [STEPS[index].id, timeline] as const,
  ...(STEPS[index].branches ?? []).map((id) => [`${STEPS[index].id}/${id}`, compile(BRANCHES[id].actions, timeline.end)] as const),
]);

describe('the sun on the screen', () => {
  describe.each(SIZES)('on %i x %i', (width, height) => {
    const rect = stageRect(width, height);
    const k = rect.k;
    /** The place the name settles in stands inside the stage and clear of everything drawn, and there is one, or none if none fits. */
    const nameProblems = (seen: Seen, at: string): string[] => {
      if (seen.shown < 0.02) return [];
      return [-1, 0, 1].flatMap((from) => {
        const i = settled(seen.places, k, from);
        if (pickSunName(i, seen.places, k) !== i) return [`${at}: the name does not settle`];
        if (i < 0)
          return seen.places.some((place) => place.inside >= NAME_KEEP[0] * k && place.clear >= NAME_KEEP[1] * k)
            ? [`${at}: no name although a place fits`]
            : [];
        const place = seen.places[i];
        return place.inside < 0 || place.clear < NAME_KEEP[1] * k ? [`${at}: the name in a place that does not fit`] : [];
      });
    };

    it.each(RUNS.map(([id, timeline]) => [id, timeline] as const))(
      'stands on the line of light through the body, inside the stage, its name whole and clear, in %s',
      (id, timeline) => {
        const failures: string[] = [];
        for (let time = 0; time <= timeline.duration + 1e-9; time += 0.1) {
          const S = stateAt(timeline, time);
          if (S.sunVis < 0.05) continue;
          const seen = look(S, rect, width);
          const at = `${id} at ${time.toFixed(1)}`;
          if (seen.line > ON_LINE) failures.push(`${at}: ${seen.line.toFixed(2)} px off the line`);
          if (seen.inside < 0) failures.push(`${at}: the disc ${seen.inside.toFixed(1)} px past the margin`);
          failures.push(...nameProblems(seen, at));
        }
        expect(failures.slice(0, 6).join('\n')).toBe('');
      },
    );

    it.each(RUNS.map(([id, timeline]) => [id, timeline] as const))(
      'moves its name from place to place no faster than it fades, and not as it comes to rest, in %s',
      (id, timeline) => {
        // The stage as it is: one place remembered from frame to frame, at 60 a second, and forgotten while the name is out. A move
        // of a shown name fades; one in the last moment of the step would still be fading at rest, where nothing may change.
        let at = -1;
        let changed = -Infinity;
        const flicker: string[] = [];
        for (let frame = 0; frame <= timeline.duration * 60; frame++) {
          const time = frame / 60;
          const S = stateAt(timeline, time);
          const seen = S.sunVis < 0.004 ? null : look(S, rect, width);
          if (!seen || seen.shown < 0.004) {
            at = -1;
            continue;
          }
          const next = pickSunName(at, seen.places, k);
          if (next !== at && at >= 0) {
            if (time - changed < NAME_FADE) flicker.push(`${id} at ${time.toFixed(2)}: again within the fade`);
            if (time > timeline.duration - NAME_FADE) flicker.push(`${id} at ${time.toFixed(2)}: still fading at rest`);
            changed = time;
          }
          at = next;
        }
        expect(flicker.slice(0, 4)).toEqual([]);
      },
    );

    it('holds its name back from the border between the two places: a hand that trembles there does not move it', () => {
      // Down the whole stage and back up, in steps of under a pixel, each step trembling by two pixels: the name keeps its place while
      // it fits, so it moves once at the foot, where the place under the disc runs out, and once at the head, and no more.
      const below = (y: number) => sunNamePlaces([rect.x + rect.w / 2, y], rect, [NAME[0] * k, NAME[1] * k], () => Infinity);
      let at = 0;
      let switches = 0;
      const path = [
        ...Array.from({ length: 1500 }, (_, i) => rect.y + (rect.h * i) / 1500),
        ...Array.from({ length: 1500 }, (_, i) => rect.y + rect.h * (1 - i / 1500)),
      ];
      for (const y of path) {
        for (const tremble of [0, 2 * k, -2 * k, 0]) {
          const next = pickSunName(at, below(y + tremble), k);
          if (next !== at) [at, switches] = [next, switches + 1];
        }
      }
      expect(switches).toBe(2);
    });

    it('rests with its name whole in one place at the end of every step and branch that shows it', () => {
      const missing = RUNS.filter(([, timeline]) => timeline.end.sunVis > 0.5)
        .map(([id, timeline]) => [id, look(timeline.end, rect, width)] as const)
        .filter(([, seen]) => seen.shown > 0.5 && [-1, 0, 1].some((from) => settled(seen.places, k, from) < 0))
        .map(([id]) => id);
      expect(missing).toEqual([]);
    });

    it.each(STEPS.filter((step) => step.drag).map((step) => step.id))(
      'stays so, and clear of all else drawn, wherever the hand leaves it at the rest of %s',
      (id) => {
        const rest = show.timelines[STEPS.findIndex((step) => step.id === id)].end;
        const range = rangeOf(id);
        const failures: string[] = [];
        for (let i = 0; i <= 16; i++) {
          for (let j = 0; j <= 16; j++) {
            const u = range.u0 + ((range.u1 - range.u0) * i) / 16;
            const v = range.v0 + ((range.v1 - range.v0) * j) / 16;
            const seen = look({ ...rest, u, v }, rect, width);
            const at = `${id} at (${u.toFixed(3)}, ${v.toFixed(3)})`;
            if (seen.line > ON_LINE) failures.push(`${at}: ${seen.line.toFixed(2)} px off the line`);
            if (seen.inside < 0) failures.push(`${at}: the ring ${seen.inside.toFixed(1)} px past the margin`);
            if (seen.clear < CLEAR_OF_BODY) failures.push(`${at}: the ring ${seen.clear.toFixed(1)} px from what is drawn`);
            failures.push(...nameProblems(seen, at));
          }
        }
        expect(failures.slice(0, 6).join('\n')).toBe('');
      },
    );
  });
});
