import { compile, stateAt, wordsAt, type State, type Timeline } from './timeline';
import type { Topic } from './topic';

/**
 * Where the show stands, and every way that can change. Pure functions over an immutable position:
 * the frame clock only advances time, and nothing here decides what happens when.
 */

const FORWARD = 1;
/** Back is the same timeline, three times faster, down to where the previous step rested. */
const BACK = -3;
const BRANCH_RETURN = -1.6;
/** How long the words take to come up. */
const QUESTION_SECONDS = 0.35;
const ANSWER_SECONDS = 0.4;
/** Leaving a step, what the hand set does not jump: it fades into the timeline over this much of it. */
const CARRY_SECONDS = 0.8;
/**
 * A board double-taps easily, and the second tap of a double must not throw away what the first one
 * was for. So the first moments of a step take no press to finish it, and the moments after a press
 * that finished a step take no press to start the next: its answer would never be seen. Shorter than
 * any deliberate second press, and counted in the show's own time, so a tap, a click and a key are the same.
 */
const FINISH_GUARD_SECONDS = 0.3;
/** After a hold is released Next takes no press for this long: the class waited for what comes now, and a second tap must not skip to the end of it. */
const RELEASE_GUARD_SECONDS = 1;

export interface Show {
  readonly topic: Topic;
  /** One per step, each starting where the one before it ended. */
  readonly timelines: readonly Timeline[];
}

interface BranchPlay {
  readonly id: string;
  readonly timeline: Timeline;
  readonly time: number;
  readonly rate: number;
}

/** Values the hand left behind, on their way back to the timeline. */
interface Carried {
  readonly step: number;
  readonly time: number;
  readonly values: State;
}

export interface Position {
  readonly step: number;
  readonly time: number;
  readonly rate: number;
  readonly branch: BranchPlay | null;
  /** What the teacher set by hand at the rest of a step. The timeline itself is untouched. */
  readonly held: State | null;
  /** The answer true of where the hand has stopped. It changes only then, never while the hand moves. */
  readonly heldAnswer: string | null;
  readonly carried: Carried | null;
  /** What is left of the moments after a press that finished a step. */
  readonly finishHold?: number;
}

export function compileShow(topic: Topic): Show {
  const timelines: Timeline[] = [];
  let state = topic.base;
  for (const step of topic.steps) {
    const timeline = compile(step.actions, state);
    timelines.push(timeline);
    state = timeline.end;
  }
  return { topic, timelines };
}

/** The first frame stands finished: nothing plays before the teacher asks. */
export function opening(show: Show): Position {
  return { step: 0, time: show.timelines[0].duration, rate: 0, branch: null, held: null, heldAnswer: null, carried: null };
}

/**
 * Sums of frame times do not land on a moment exactly. What is this close to a stop has come to it: left a hair short of a hold, the show
 * would count the hold as behind it on the next frame and play through.
 */
const SAME_MOMENT = 1e-9;

/** Where forward play stops next: at the next hold of the step, or at its end. */
function nextStop(timeline: Timeline, time: number): number {
  return timeline.holds.find((hold) => hold.at > time + SAME_MOMENT)?.at ?? timeline.duration;
}

/** The show stands at a hold, waiting for the class. Nothing moves, and it is not a rest: the step has more to say. */
export function isHolding(show: Show, position: Position): boolean {
  return !position.branch && !position.rate && show.timelines[position.step].holds.some((hold) => Math.abs(hold.at - position.time) < SAME_MOMENT);
}

/** The same position, the very same object, when nothing moves: a resting show draws nothing. */
export function advance(show: Show, position: Position, seconds: number): Position {
  const moved = play(show, position, seconds);
  if (!position.finishHold) return moved;
  const left = position.finishHold - seconds;
  return { ...moved, finishHold: left > 0 ? left : undefined };
}

function play(show: Show, position: Position, seconds: number): Position {
  const { branch } = position;
  if (branch) {
    if (!branch.rate) return position;
    const time = Math.min(branch.timeline.duration, Math.max(0, branch.time + seconds * branch.rate));
    if (time <= 0 && branch.rate < 0) return { ...position, branch: null };
    return { ...position, branch: { ...branch, time, rate: time >= branch.timeline.duration ? 0 : branch.rate } };
  }
  if (!position.rate) return position;
  const time = position.time + seconds * position.rate;
  const timeline = show.timelines[position.step];
  if (position.rate > 0) {
    const stop = nextStop(timeline, position.time);
    if (time >= stop - SAME_MOMENT) {
      // A press on its way to end the wait for the hold must not land on the hold and play the demonstration before anyone has guessed.
      const held = stop < timeline.duration ? { finishHold: FINISH_GUARD_SECONDS } : {};
      return { ...position, time: stop, rate: 0, carried: null, ...held };
    }
  }
  if (time <= 0 && position.rate < 0) {
    return { ...position, step: position.step - 1, time: show.timelines[position.step - 1].duration, rate: 0, carried: null };
  }
  const { carried } = position;
  return { ...position, time, carried: carried && Math.abs(time - carried.time) < CARRY_SECONDS ? carried : null };
}

export function isAtRest(show: Show, position: Position): boolean {
  return !position.branch && !position.rate && position.time >= show.timelines[position.step].duration - 1e-9;
}

/** The hand lets go: its values leave with the step instead of jumping back. */
function letGo(position: Position, step: number, time: number): Position {
  const carried = position.held ? { step, time, values: position.held } : position.carried;
  return { ...position, held: null, heldAnswer: null, carried };
}

const isGuarded = (position: Position): boolean => Boolean(position.finishHold) || (position.rate > 0 && !position.branch && position.time < FINISH_GUARD_SECONDS);

/**
 * Starts the next step. A press in the middle of a step takes it to its next stop, a hold or its end, and a press at a hold plays on
 * from there: the guess was asked for so that the demonstration could answer it, and no press may skip that. One during Back turns it forward again.
 */
export function pressNext(show: Show, position: Position): Position {
  if (position.branch) return position;
  if (isGuarded(position)) return position;
  if (position.rate > 0) return { ...position, time: nextStop(show.timelines[position.step], position.time), rate: 0, carried: null, finishHold: FINISH_GUARD_SECONDS };
  if (position.rate < 0) return { ...position, rate: FORWARD };
  if (isHolding(show, position)) return { ...position, rate: FORWARD, finishHold: RELEASE_GUARD_SECONDS };
  if (position.step >= show.timelines.length - 1) return position;
  return { ...letGo(position, position.step + 1, 0), step: position.step + 1, time: 0, rate: FORWARD };
}

export function pressBack(_show: Show, position: Position): Position {
  if (position.branch || position.step === 0) return position;
  return { ...letGo(position, position.step, position.time), rate: BACK };
}

export function canHold(show: Show, position: Position): boolean {
  return isAtRest(show, position) && show.topic.steps[position.step].drag === true;
}

/** The hand moves: the frame follows it, the words do not. */
export function hold(show: Show, position: Position, held: State): Position {
  return canHold(show, position) ? { ...position, held } : position;
}

/** The hand has stopped: the frame stands where it stopped, and the answer is asked again. */
export function settle(show: Show, position: Position, held: State, answer: string | null): Position {
  return canHold(show, position) ? { ...position, held, heldAnswer: answer } : position;
}

export function openBranch(show: Show, position: Position, id: string): Position {
  if (!isAtRest(show, position) || !show.topic.steps[position.step].branches?.includes(id)) return position;
  const timeline = compile(show.topic.branches[id].actions, stateOf(show, position));
  return { ...position, branch: { id, timeline, time: 0, rate: FORWARD } };
}

export function closeBranch(_show: Show, position: Position): Position {
  return position.branch ? { ...position, branch: { ...position.branch, rate: BRANCH_RETURN } } : position;
}

export function stateOf(show: Show, position: Position): State {
  if (position.branch) return stateAt(position.branch.timeline, position.branch.time);
  const state = stateAt(show.timelines[position.step], position.time);
  if (position.held) return { ...state, ...position.held };
  const { carried } = position;
  if (!carried || carried.step !== position.step) return state;
  const k = Math.abs(position.time - carried.time) / CARRY_SECONDS;
  if (k >= 1) return state;
  const eased = k * k * (3 - 2 * k);
  const faded = Object.entries(carried.values).map(([key, value]) => [key, value + (state[key] - value) * eased]);
  return { ...state, ...Object.fromEntries(faded) };
}

/** What the words, the parts and the buttons of the shell show at a position. */
export interface ShellView {
  readonly stepId: string;
  readonly part: number;
  /** How much of each part is done, from 0 to 1. */
  readonly progress: readonly number[];
  readonly question: string | null;
  readonly questionOpacity: number;
  readonly answer: string | null;
  readonly answerOpacity: number;
  readonly atRest: boolean;
  readonly canGoBack: boolean;
  readonly canGoNext: boolean;
  /** Next is there, but takes no press for a moment. */
  readonly nextHeld: boolean;
  /** The show stands waiting for the class, with nothing moving. */
  readonly holding: boolean;
  /** What it says meanwhile, in the place of the answer. */
  readonly waiting: string | null;
  readonly waitingOpacity: number;
  readonly inBranch: boolean;
  readonly branches: readonly string[];
  /**
   * What a press on Next does here, and so the word it says. A frame that stands still between two actions looks finished, so while
   * the show plays the button says that a press skips the rest of it; during Back it says that a press turns the same frame forward.
   */
  readonly nextPress: NextPress;
  /**
   * While the show moves, how far it is towards where it is going, from 0 to 1, and null while it stands. Forward that is the stretch
   * from the stop before to the stop a press would jump to, full as it comes; Back runs past every hold, so its stretch is the whole
   * step, emptying towards its start. Pure in the position, so a rest draws nothing for it either.
   */
  readonly played: number | null;
}

export type NextPress = 'next' | 'skip' | 'check' | 'forward';

const unit = (value: number) => Math.min(1, Math.max(0, value));

function nextPress(show: Show, position: Position): NextPress {
  if (position.branch) return 'next';
  if (position.rate > 0) return 'skip';
  if (position.rate < 0) return 'forward';
  return isHolding(show, position) ? 'check' : 'next';
}

/** A thousandth is less than a pixel of the button on any screen, and it keeps the frames that change nothing visible from rendering the shell. */
const PLAYED_GRAIN = 1000;
const through = (done: number, whole: number) => (whole > 0 ? Math.round(unit(done / whole) * PLAYED_GRAIN) / PLAYED_GRAIN : 1);

function played(show: Show, position: Position): number | null {
  if (position.branch || !position.rate) return null;
  const timeline = show.timelines[position.step];
  const { time } = position;
  if (position.rate < 0) return through(time, timeline.duration);
  const from = timeline.holds.filter((hold) => hold.at <= time + SAME_MOMENT).at(-1)?.at ?? 0;
  return through(time - from, nextStop(timeline, time) - from);
}

export function shellOf(show: Show, position: Position): ShellView {
  const { topic, timelines } = show;
  const step = topic.steps[position.step];
  const atRest = isAtRest(show, position);
  const { branch, heldAnswer } = position;
  const words = branch
    ? wordsAt(branch.timeline, topic.branches[branch.id].question, branch.time)
    : wordsAt(timelines[position.step], step.question, position.time);
  const time = branch ? branch.time : position.time;
  // The first frame stands finished: it is what the class sees before anything is played.
  const first = !branch && position.step === 0;
  const done = (index: number) => index < position.step || (index === position.step && position.time >= timelines[index].duration);
  return {
    stepId: step.id,
    part: step.part,
    progress: topic.parts.map((_, part) => {
      const steps = topic.steps.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => candidate.part === part);
      return steps.filter(({ index }) => done(index)).length / steps.length;
    }),
    question: words.question,
    questionOpacity: branch || first ? 1 : unit((time - words.questionAt) / QUESTION_SECONDS),
    answer: atRest && heldAnswer !== null ? heldAnswer : words.answer,
    answerOpacity: first ? 1 : words.answer === null ? 0 : unit((time - words.answerAt) / ANSWER_SECONDS),
    atRest,
    canGoBack: !branch && position.step > 0,
    canGoNext: !branch && !(position.step === topic.steps.length - 1 && atRest),
    nextHeld: isGuarded(position),
    holding: isHolding(show, position),
    waiting: words.waiting,
    waitingOpacity: words.waitingOpacity,
    inBranch: branch !== null,
    branches: atRest ? (step.branches ?? []) : [],
    nextPress: nextPress(show, position),
    played: played(show, position),
  };
}
