/**
 * The show as data. A step is a question, a list of actions played one after another, and an
 * answer. The actions compile into plain segments that keep their starting values, so a state is
 * `stateAt(timeline, time)`: a pure function. Back is the same timeline run the other way, and any
 * moment can be asked for directly, with no history. Nothing here knows a topic or a renderer.
 */

/** What a frame depends on: named numbers, and nothing else. */
export type State = Readonly<Record<string, number>>;

type Point = readonly [number, number];

// Each kind of action has its own rhythm, because a shared curve is what makes everything feel like
// one slide transition. The camera is heavy, light is quick, ink is a steady hand.
const RHYTHMS = {
  camera: (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2),
  body: (t: number) => 1 - (1 - t) ** 3,
  rise: (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2),
  light: (t: number) => 1 - (1 - t) ** 2,
  fade: (t: number) => 0.5 - Math.cos(Math.PI * t) / 2,
  ink: (t: number) => t,
  ray: (t: number) => t,
};

export type Rhythm = keyof typeof RHYTHMS;

/** What moves the world. Everything else may play while the sheet, the body and the camera stand still. */
const WORLD_RHYTHMS: ReadonlySet<Rhythm> = new Set(['camera', 'body', 'rise']);

export type Action =
  | { readonly kind: 'wait'; readonly duration: number }
  /** Sets values at once. `world`: the jump places the world, out of sight, and counts for `Timeline.still`. */
  | { readonly kind: 'put'; readonly set: State; readonly world?: boolean }
  /**
   * `lead`: starts that many seconds before the end of what comes before it, so that a move takes over the tail of another one
   * the eye no longer follows, instead of the picture waiting on it. It never sets a value that is still moving.
   */
  | { readonly kind: 'tween'; readonly rhythm: Rhythm; readonly set: State; readonly duration: number; readonly lead?: number }
  /** Carries two values along a smooth path from where they stand through the points. */
  | { readonly kind: 'walk'; readonly keys: readonly [string, string]; readonly points: readonly Point[]; readonly duration: number }
  /** Shows a question: its own text, or the question of the step. */
  | { readonly kind: 'ask'; readonly text?: string }
  /** Shows an answer, or takes it away with `null`. Words are Russian message sources. */
  | { readonly kind: 'say'; readonly text: string | null }
  /**
   * The show stops here until the teacher presses Next: a guess has to come before what it is about. The world stands
   * still, the step is not at rest, and `text` says that the show is waiting for the class. An interactive
   * hold can take temporary scene changes while the class explores the question.
   */
  | {
      readonly kind: 'hold';
      readonly text: string;
      readonly interactive?: boolean;
      /** Keep discrete choices through the reveal for keys the timeline leaves alone. */
      readonly keepChoices?: true;
    };

/** The answer takes this long to come up; the step is not at rest before it has. */
const ANSWER_SECONDS = 0.45;
/** The words of a hold go out over this long once it is released. */
const HOLD_GOES_SECONDS = 0.25;

interface Tween {
  readonly key: string;
  readonly start: number;
  readonly end: number;
  readonly from: number;
  readonly to: number;
  readonly ease: (t: number) => number;
}

interface Walk {
  readonly keys: readonly [string, string];
  readonly start: number;
  readonly end: number;
  readonly points: readonly Point[];
}

interface Spoken {
  readonly time: number;
  readonly text: string | null;
}

interface Asked {
  readonly time: number;
  readonly text: string | undefined;
}

/** A stop of the show: its words come up from `from`, and it stands at `at`. */
interface Hold {
  /** The authored frame and question before an immediately following put, ask or answer. */
  readonly state: State;
  readonly question?: Asked;
  readonly from: number;
  readonly at: number;
  readonly text: string;
  readonly interactive?: boolean;
  readonly keepChoices?: true;
}

export interface Timeline {
  readonly segments: readonly (Tween | Walk)[];
  readonly answers: readonly Spoken[];
  readonly questions: readonly Asked[];
  readonly holds: readonly Hold[];
  /** The declared moves of the world, as [start, end]. Outside them the sheet, the body and the camera stand still. */
  readonly moves: readonly (readonly [number, number])[];
  /** The moment after which the world no longer changes. */
  readonly still: number;
  readonly duration: number;
  readonly start: State;
  readonly end: State;
}

/** A timeline from a resting state. A key the state does not hold is an authoring error, not a NaN on screen. */
export function compile(actions: readonly Action[], start: State): Timeline {
  const segments: (Tween | Walk)[] = [];
  const answers: Spoken[] = [];
  const questions: Asked[] = [];
  const holds: Hold[] = [];
  const moves: (readonly [number, number])[] = [];
  const state: Record<string, number> = { ...start };
  let time = 0;
  let still = 0;
  const known = (key: string): string => {
    if (!(key in state)) throw new Error(`A timeline sets the unknown value ${key}`);
    return key;
  };
  for (const action of actions) {
    switch (action.kind) {
      case 'wait':
        time += action.duration;
        break;
      case 'ask':
        questions.push({ time, text: action.text });
        break;
      case 'say':
        answers.push({ time, text: action.text });
        if (action.text !== null) time += ANSWER_SECONDS;
        break;
      case 'hold':
        holds.push({
          from: time,
          at: time + ANSWER_SECONDS,
          text: action.text,
          state: { ...state },
          question: questions.at(-1),
          interactive: action.interactive,
          keepChoices: action.keepChoices,
        });
        time += ANSWER_SECONDS;
        break;
      case 'put':
        for (const [key, to] of Object.entries(action.set)) {
          segments.push({ key: known(key), start: time, end: time, from: to, to, ease: RHYTHMS.ink });
          state[key] = to;
        }
        if (action.world) still = Math.max(still, time);
        break;
      case 'walk': {
        const [first, second] = action.keys;
        const points: Point[] = [[state[known(first)], state[known(second)]], ...action.points];
        segments.push({ keys: action.keys, start: time, end: time + action.duration, points });
        time += action.duration;
        [state[first], state[second]] = points[points.length - 1];
        break;
      }
      case 'tween': {
        const begin = time - (action.lead ?? 0);
        const end = begin + action.duration;
        for (const [key, to] of Object.entries(action.set)) {
          const moving = segments.some(
            (segment) =>
              (('key' in segment && segment.key === key) || ('keys' in segment && segment.keys.includes(key))) && segment.end > begin,
          );
          if (begin < 0 || moving) throw new Error(`A lead reaches back over ${key}`);
          segments.push({ key: known(key), start: begin, end, from: state[key], to, ease: RHYTHMS[action.rhythm] });
          state[key] = to;
        }
        time = Math.max(time, end);
        if (WORLD_RHYTHMS.has(action.rhythm)) {
          still = Math.max(still, end);
          moves.push([begin, end]);
        }
        break;
      }
    }
  }
  return { segments, answers, questions, holds, moves, still, duration: time, start, end: state };
}

/** A Catmull-Rom path through the points, read at `progress` from 0 to 1. */
function along(points: readonly Point[], progress: number): Point {
  const last = points.length - 1;
  const position = Math.min(last - 1e-9, progress * last);
  const index = Math.floor(position);
  const f = position - index;
  const at = (i: number) => points[Math.max(0, Math.min(last, i))];
  const coordinate = (c: 0 | 1): number => {
    const a = at(index - 1)[c];
    const b = at(index)[c];
    const d = at(index + 1)[c];
    const e = at(index + 2)[c];
    return 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f ** 3);
  };
  return [coordinate(0), coordinate(1)];
}

export function stateAt(timeline: Timeline, time: number): State {
  const state: Record<string, number> = { ...timeline.start };
  for (const segment of timeline.segments) {
    if (time < segment.start) continue;
    if ('points' in segment) {
      const p = Math.min(1, (time - segment.start) / (segment.end - segment.start));
      // An even walk with a soft start and stop: a thing being carried, not a slide transition.
      [state[segment.keys[0]], state[segment.keys[1]]] =
        p >= 1 ? segment.points[segment.points.length - 1] : along(segment.points, p * p * (3 - 2 * p));
    } else if (time >= segment.end) state[segment.key] = segment.to;
    else
      state[segment.key] =
        segment.from + (segment.to - segment.from) * segment.ease((time - segment.start) / (segment.end - segment.start));
  }
  return state;
}

export interface Words {
  readonly question: string | null;
  readonly questionAt: number;
  readonly answer: string | null;
  readonly answerAt: number;
  /** The words of a hold, and how far they have come up, from 0 to 1. */
  readonly waiting: string | null;
  readonly waitingOpacity: number;
}

/** The words at a moment. Neither the question nor the answer exists before its moment. */
export function wordsAt(timeline: Timeline, stepQuestion: string, time: number, before?: Hold): Words {
  if (before) {
    return {
      question: before.question?.text ?? stepQuestion,
      questionAt: before.question?.time ?? 0,
      answer: null,
      answerAt: 0,
      waiting: before.text,
      waitingOpacity: 1,
    };
  }
  const reached = (moment: number) => time >= moment - 1e-9;
  let answer: string | null = null;
  let answerAt = 0;
  for (const said of timeline.answers) {
    if (!reached(said.time)) continue;
    // An addition to the answer stands next to it: the answer itself does not go out and come back.
    if (!(answer !== null && said.text?.startsWith(answer))) answerAt = said.time;
    answer = said.text;
  }
  const asked = timeline.questions.filter((question) => reached(question.time)).at(-1);
  const hold = timeline.holds.find((candidate) => reached(candidate.from) && time < candidate.at + HOLD_GOES_SECONDS);
  const coming = hold ? (time - hold.from) / (hold.at - hold.from) : 0;
  const going = hold ? (hold.at + HOLD_GOES_SECONDS - time) / HOLD_GOES_SECONDS : 0;
  return {
    question: asked ? (asked.text ?? stepQuestion) : null,
    questionAt: asked?.time ?? 0,
    answer,
    answerAt,
    waiting: hold?.text ?? null,
    waitingOpacity: Math.max(0, Math.min(1, coming, going)),
  };
}
