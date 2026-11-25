import { compile, stateAt, wordsAt, type State, type Timeline } from './timeline';
import type { PresentationText, Topic } from './topic';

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
  /** One per step, with authored entry states at independently playable part boundaries. */
  readonly timelines: readonly Timeline[];
  readonly partEntries: readonly (number | undefined)[];
}

interface HandValues {
  /** Local changes layered over the compiled frame. */
  readonly held: State | null;
  /** The answer at the last settled grip, if it supplies one. */
  readonly heldAnswer: PresentationText | null;
  /** Discrete choices restore their authored values without interpolating through other choices. */
  readonly choiceKeys?: readonly string[];
}

interface BranchPlay extends HandValues {
  /** Index of the next hold the teacher has yet to release, even at the end of the timeline. */
  readonly nextHold: number;
  readonly guard: number;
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

export interface Position extends HandValues {
  readonly step: number;
  readonly time: number;
  readonly rate: number;
  readonly branch: BranchPlay | null;
  /** The preview of an authored part before playback starts. */
  readonly entering?: true;
  /** The earliest step of this visit, reached by opening a part directly. */
  readonly visitStart?: number;
  readonly carried: Carried | null;
  /** What is left of the moments after a press that finished a step. */
  readonly finishHold?: number;
  /** A genuine prediction may share its time with the finished step. Opening and Back land on the finished side. */
  readonly terminalHold?: true;
}

export function compileShow(topic: Topic): Show {
  const partEntries = topic.parts.map((): number | undefined => undefined);
  const seenParts = new Set<number>();
  const baseKeys = Object.keys(topic.base);
  let state = topic.base;
  const timelines = topic.steps.map((step, index) => {
    const { entry, entryAtQuestion } = step;
    if (entry || entryAtQuestion) {
      if (seenParts.has(step.part)) throw new Error(`Only the first step in a part may have an entry: ${step.id}`);
      partEntries[step.part] = index;
    }
    if (entry) {
      if (
        Object.keys(entry).length !== baseKeys.length ||
        baseKeys.some((key) => !Object.hasOwn(entry, key) || !Number.isFinite(entry[key]))
      ) {
        throw new Error(`A part entry needs a complete initial state: ${step.id}`);
      }
      state = entry;
    }
    seenParts.add(step.part);
    const timeline = compile(step.actions, state);
    if (entryAtQuestion) {
      const question = timeline.questions[0];
      if (
        !question ||
        timeline.holds.some((hold) => hold.at <= question.time) ||
        timeline.answers.some((answer) => answer.time < question.time && answer.text !== null)
      ) {
        throw new Error(`A question entry must have a question before any prediction or answer: ${step.id}`);
      }
    }
    state = timeline.end;
    return timeline;
  });
  return { topic, timelines, partEntries };
}

function atTime(step: number, time: number): Position {
  return { step, time, rate: 0, branch: null, held: null, heldAnswer: null, carried: null };
}

function entryTime(show: Show, step: number): number {
  return show.topic.steps[step].entryAtQuestion ? show.timelines[step].questions[0].time : 0;
}

function atEntry(show: Show, step: number): Position {
  return { ...atTime(step, entryTime(show, step)), entering: true, visitStart: step };
}

/** Nothing plays before the teacher asks. */
export function opening(show: Show, entryStep?: string): Position {
  if (entryStep !== undefined) {
    const step = show.topic.steps.findIndex(({ id }) => id === entryStep);
    if (!show.partEntries.includes(step)) throw new Error(`Unknown presentation entry: ${entryStep}`);
    return atEntry(show, step);
  }
  return show.topic.steps[0].entry ? atEntry(show, 0) : atTime(0, show.timelines[0].duration);
}

function canGoToPart(show: Show, position: Position): boolean {
  return position.branch ? !position.branch.rate : Boolean(position.entering) || isAtRest(show, position) || isHolding(show, position);
}

export function goToPart(show: Show, position: Position, part: number): Position {
  const step = show.partEntries[part];
  if (step === undefined || !canGoToPart(show, position) || (position.entering && position.step === step)) return position;
  return atEntry(show, step);
}

/**
 * Sums of frame times do not land on a moment exactly. What is this close to a stop has come to it: left a hair short of a hold, the show
 * would count the hold as behind it on the next frame and play through.
 */
const SAME_MOMENT = 1e-9;

/** Where forward play stops next: at the next hold of the step, or at its end. */
function nextStop(timeline: Timeline, time: number): { time: number; terminalHold?: true } {
  const hold = timeline.holds.find((candidate) => candidate.at > time + SAME_MOMENT);
  return { time: hold?.at ?? timeline.duration, terminalHold: hold?.at === timeline.duration ? true : undefined };
}

function mainHoldAt(timeline: Timeline, position: Position) {
  if (position.rate || (position.time >= timeline.duration - SAME_MOMENT && !position.terminalHold)) return undefined;
  return timeline.holds.find((hold) => Math.abs(hold.at - position.time) < SAME_MOMENT);
}

function pendingHoldAt(branch: BranchPlay) {
  const hold = branch.timeline.holds[branch.nextHold];
  return hold && Math.abs(hold.at - branch.time) < SAME_MOMENT ? hold : undefined;
}

/** The show stands at a hold, waiting for the class. Nothing moves, and it is not a rest: the step has more to say. */
export function isHolding(show: Show, position: Position): boolean {
  if (position.branch) return !position.branch.rate && Boolean(pendingHoldAt(position.branch));
  return Boolean(mainHoldAt(show.timelines[position.step], position));
}

/** The same position, the very same object, when nothing moves: a resting show draws nothing. */
export function advance(show: Show, position: Position, seconds: number): Position {
  if (position.branch) return playBranch(position, position.branch, seconds);
  const moved = play(show, position, seconds);
  if (!position.finishHold) return moved;
  const arriving = position.rate > 0 && moved.rate === 0 && isHolding(show, moved);
  const left = Math.max(position.finishHold - seconds, arriving ? FINISH_GUARD_SECONDS : 0);
  return { ...moved, finishHold: left || undefined };
}

function playBranch(position: Position, branch: BranchPlay, seconds: number): Position {
  const guard = Math.max(0, branch.guard - seconds);
  if (!branch.rate) return guard === branch.guard ? position : { ...position, branch: { ...branch, guard } };
  const time = branch.time + seconds * branch.rate;
  if (branch.rate < 0) {
    return time <= 0 ? { ...position, branch: null } : { ...position, branch: { ...branch, time, guard } };
  }
  const hold = branch.timeline.holds[branch.nextHold];
  if (hold && time >= hold.at - SAME_MOMENT) {
    // Discard overshoot: time spent in a slow frame cannot answer the next question for the class.
    return { ...position, branch: { ...branch, time: hold.at, rate: 0, guard: Math.max(guard, FINISH_GUARD_SECONDS) } };
  }
  if (time >= branch.timeline.duration) return { ...position, branch: { ...branch, time: branch.timeline.duration, rate: 0, guard: 0 } };
  return { ...position, branch: { ...branch, time, guard } };
}

function play(show: Show, position: Position, seconds: number): Position {
  if (!position.rate) return position;
  const time = position.time + seconds * position.rate;
  const timeline = show.timelines[position.step];
  if (position.rate > 0) {
    const stop = nextStop(timeline, position.time);
    if (time >= stop.time - SAME_MOMENT) {
      // A press on its way to end the wait for the hold must not land on the hold and play the demonstration before anyone has guessed.
      const held = stop.time < timeline.duration || stop.terminalHold ? { finishHold: FINISH_GUARD_SECONDS } : {};
      return { ...position, ...stop, rate: 0, carried: null, ...held };
    }
  }
  const visitEntry = position.step === position.visitStart;
  if (position.rate < 0 && time <= (visitEntry ? entryTime(show, position.step) : 0)) {
    if (visitEntry) return atEntry(show, position.step);
    return { ...position, step: position.step - 1, time: show.timelines[position.step - 1].duration, rate: 0, carried: null };
  }
  const { carried } = position;
  return { ...position, time, carried: carried && Math.abs(time - carried.time) < CARRY_SECONDS ? carried : null };
}

export function isAtRest(show: Show, position: Position): boolean {
  return (
    !position.entering &&
    !position.branch &&
    !position.rate &&
    !position.terminalHold &&
    position.time >= show.timelines[position.step].duration - SAME_MOMENT
  );
}

/** The hand lets go: its values leave with the step instead of jumping back. */
function letGo(show: Show, position: Position, step: number, time: number): Position {
  let carried = position.carried;
  if (position.held) {
    // A grip can settle a whole frame. Only its actual departures from the authored rest
    // travel with the hand; the next step may switch the geometric construction instantly.
    const scripted = show.timelines[position.step].end;
    const changes = Object.entries(position.held).filter(([key, value]) => value !== scripted[key] && !position.choiceKeys?.includes(key));
    carried = changes.length ? { step, time, values: Object.fromEntries(changes) } : null;
  }
  return { ...position, held: null, heldAnswer: null, carried, choiceKeys: undefined, terminalHold: undefined };
}

function releasePrediction(hand: HandValues, timeline: Timeline, stop: Timeline['holds'][number]): HandValues {
  const choiceKeys = stop.keepChoices
    ? hand.choiceKeys?.filter(
        (key) =>
          !timeline.segments.some(
            (segment) => segment.end >= stop.at && ('key' in segment ? segment.key === key : segment.keys.includes(key)),
          ),
      )
    : undefined;
  const held = hand.held && choiceKeys?.length ? Object.fromEntries(choiceKeys.map((key) => [key, hand.held![key]])) : null;
  return { held, heldAnswer: null, choiceKeys: held ? choiceKeys : undefined };
}

const isGuarded = (position: Position): boolean =>
  Boolean(position.finishHold) || (position.rate > 0 && !position.branch && position.time < FINISH_GUARD_SECONDS);

/**
 * Starts the next step. A press in the middle of a step takes it to its next stop, a hold or its end, and a press at a hold plays on
 * from there: the guess was asked for so that the demonstration could answer it, and no press may skip that. One during Back turns it forward again.
 */
export function pressNext(show: Show, position: Position): Position {
  const { branch } = position;
  if (branch) {
    const stop = pendingHoldAt(branch);
    if (branch.rate || !stop || branch.guard > 0) return position;
    const rate = branch.time < branch.timeline.duration ? FORWARD : 0;
    return {
      ...position,
      branch: {
        ...branch,
        rate,
        nextHold: branch.nextHold + 1,
        guard: rate ? RELEASE_GUARD_SECONDS : 0,
        ...releasePrediction(branch, branch.timeline, stop),
      },
    };
  }
  if (isGuarded(position)) return position;
  if (position.entering) {
    return { ...position, entering: undefined, rate: FORWARD, finishHold: position.time > 0 ? FINISH_GUARD_SECONDS : undefined };
  }
  if (position.rate > 0)
    return {
      ...position,
      ...nextStop(show.timelines[position.step], position.time),
      rate: 0,
      carried: null,
      finishHold: FINISH_GUARD_SECONDS,
    };
  if (position.rate < 0) return { ...position, rate: FORWARD };
  const timeline = show.timelines[position.step];
  const stop = mainHoldAt(timeline, position);
  if (stop) {
    return {
      ...position,
      ...releasePrediction(position, timeline, stop),
      carried: null,
      rate: position.terminalHold ? 0 : FORWARD,
      terminalHold: undefined,
      finishHold: RELEASE_GUARD_SECONDS,
    };
  }
  if (endsRoute(show, position)) return position;
  const step = position.step + 1;
  const moving = letGo(show, position, step, 0);
  return { ...moving, step, time: 0, rate: FORWARD, carried: show.topic.steps[step].entry ? null : moving.carried };
}

function endsRoute(show: Show, position: Position): boolean {
  return position.step >= show.timelines.length - 1 || show.topic.steps[position.step].end === true;
}

function canGoBack(position: Position): boolean {
  return !position.branch && !position.entering && (position.step > 0 || position.visitStart === 0);
}

export function pressBack(show: Show, position: Position): Position {
  if (!canGoBack(position)) return position;
  const stop = mainHoldAt(show.timelines[position.step], position);
  const moving = letGo(show, position, position.step, position.time);
  // The exact hold timestamp may also contain the first action of the reveal.
  const time = stop ? stop.at - 2 * SAME_MOMENT : position.time;
  return { ...moving, time, rate: BACK, carried: stop ? null : moving.carried, finishHold: undefined };
}

export function canHold(show: Show, position: Position): boolean {
  const { branch, step } = position;
  if (branch) {
    if (branch.rate) return false;
    const stop = pendingHoldAt(branch);
    return stop ? stop.interactive === true : show.topic.branches[branch.id].drag === true;
  }
  const stop = mainHoldAt(show.timelines[step], position);
  return stop ? stop.interactive === true : isAtRest(show, position) && show.topic.steps[step].drag === true;
}

function withHand(position: Position, values: Partial<HandValues>): Position {
  return position.branch ? { ...position, branch: { ...position.branch, ...values } } : { ...position, ...values };
}

/** The hand moves: the frame follows it, the words do not. */
export function hold(show: Show, position: Position, held: State): Position {
  return canHold(show, position) ? withHand(position, { held: { ...(position.branch ?? position).held, ...held } }) : position;
}

function selectedAnswer(show: Show, position: Position, values: State, fallback: string | null): PresentationText | null {
  const scene = position.branch ? show.topic.branches[position.branch.id] : show.topic.steps[position.step];
  if (!scene.selectedAnswer || isHolding(show, position)) return fallback;
  return scene.selectedAnswer({ ...stateOf(show, position), ...values });
}

/** The hand has stopped: the frame stands where it stopped, and the answer is asked again. */
export function settle(show: Show, position: Position, held: State, answer: string | null): Position {
  return canHold(show, position)
    ? withHand(position, {
        held: { ...(position.branch ?? position).held, ...held },
        heldAnswer: selectedAnswer(show, position, held, answer),
      })
    : position;
}

export function choose(show: Show, position: Position, values: State): Position {
  if (
    !canHold(show, position) ||
    Object.entries(values).some(([key, value]) => !Object.hasOwn(show.topic.base, key) || !Number.isFinite(value))
  )
    return position;
  const { held, choiceKeys } = position.branch ?? position;
  return withHand(position, {
    held: { ...held, ...values },
    heldAnswer: selectedAnswer(show, position, values, null),
    choiceKeys: [...new Set([...(choiceKeys ?? []), ...Object.keys(values)])],
  });
}

export function openBranch(show: Show, position: Position, id: string): Position {
  if (!isAtRest(show, position) || !show.topic.steps[position.step].branches?.includes(id)) return position;
  const timeline = compile(show.topic.branches[id].actions, stateOf(show, position));
  const first = timeline.holds[0];
  const waiting = first?.from === 0;
  return {
    ...position,
    branch: {
      id,
      timeline,
      nextHold: 0,
      time: waiting ? first.at : 0,
      rate: waiting ? 0 : FORWARD,
      guard: waiting ? FINISH_GUARD_SECONDS : 0,
      held: null,
      heldAnswer: null,
    },
  };
}

export function closeBranch(show: Show, position: Position): Position {
  const { branch } = position;
  if (!branch) return position;
  return show.topic.branches[branch.id].returnMode === 'direct'
    ? { ...position, branch: null }
    : { ...position, branch: { ...branch, rate: BRANCH_RETURN, guard: 0, held: null, heldAnswer: null, choiceKeys: undefined } };
}

export function stateOf(show: Show, position: Position): State {
  const { branch } = position;
  if (branch) {
    const state = pendingHoldAt(branch)?.state ?? stateAt(branch.timeline, branch.time);
    return branch.held ? { ...state, ...branch.held } : state;
  }
  const timeline = show.timelines[position.step];
  if (position.entering) {
    return show.topic.steps[position.step].entryAtQuestion ? stateAt(timeline, position.time) : timeline.start;
  }
  const stop = mainHoldAt(timeline, position);
  const state = stop?.state ?? stateAt(timeline, position.time);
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
  readonly entering: boolean;
  readonly canGoToPart: boolean;
  readonly question: string | null;
  readonly questionOpacity: number;
  readonly answer: PresentationText | null;
  readonly answerOpacity: number;
  readonly atRest: boolean;
  /** The stage can rebuild without interrupting either timeline. */
  readonly canChangeTier: boolean;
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
  if (position.branch) return isHolding(show, position) ? 'check' : 'next';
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
  const { step, time } = position;
  const start = step === position.visitStart ? entryTime(show, step) : 0;
  if (position.rate < 0) return through(time - start, timeline.duration - start);
  const from = timeline.holds.filter((hold) => hold.at <= time + SAME_MOMENT).at(-1)?.at ?? start;
  return through(time - from, nextStop(timeline, time).time - from);
}

export function shellOf(show: Show, position: Position): ShellView {
  const { topic, timelines } = show;
  const step = topic.steps[position.step];
  const atRest = isAtRest(show, position);
  const { branch, entering = false } = position;
  const { heldAnswer } = branch ?? position;
  const timeline = branch?.timeline ?? timelines[position.step];
  const time = branch?.time ?? position.time;
  const stop = branch ? pendingHoldAt(branch) : mainHoldAt(timeline, position);
  const holding = isHolding(show, position);
  const branchFinished = branch && !branch.rate && !stop && time >= timeline.duration;
  // Rewinding a worked investigation is not asking the class to solve its earlier exercises again.
  const words =
    branch && branch.rate < 0 && timeline.holds.length
      ? { question: topic.branches[branch.id].label, questionAt: 0, answer: null, answerAt: 0, waiting: null, waitingOpacity: 0 }
      : wordsAt(timeline, branch ? topic.branches[branch.id].question : step.question, time, stop);
  const first = atRest && position.step === 0;
  const atQuestionEntry = step.entryAtQuestion === true;
  const sameQuestion =
    position.step === position.visitStart &&
    words.questionAt === entryTime(show, position.step) &&
    (atQuestionEntry || words.question === step.question);
  const answer = entering ? null : (atRest || branchFinished) && heldAnswer !== null ? heldAnswer : words.answer;
  const done = (index: number) =>
    index >= (position.visitStart ?? 0) && (index < position.step || (index === position.step && (atRest || branch !== null)));
  return {
    stepId: step.id,
    part: step.part,
    progress: topic.parts.map((_, part) => {
      const steps = topic.steps.map((candidate, index) => ({ candidate, index })).filter(({ candidate }) => candidate.part === part);
      return steps.length ? steps.filter(({ index }) => done(index)).length / steps.length : 0;
    }),
    entering,
    canGoToPart: canGoToPart(show, position),
    question: entering && !atQuestionEntry ? step.question : words.question,
    questionOpacity: branch || first || entering || sameQuestion ? 1 : unit((time - words.questionAt) / QUESTION_SECONDS),
    answer,
    answerOpacity: answer === null ? 0 : first || heldAnswer !== null ? 1 : unit((time - words.answerAt) / ANSWER_SECONDS),
    atRest,
    canChangeTier: canGoToPart(show, position),
    canGoBack: canGoBack(position),
    canGoNext: branch ? holding : !(endsRoute(show, position) && atRest),
    nextHeld: branch ? branch.guard > 0 : isGuarded(position),
    holding,
    waiting: entering || atRest || branchFinished ? null : words.waiting,
    waitingOpacity: entering || atRest || branchFinished ? 0 : words.waitingOpacity,
    inBranch: branch !== null,
    branches: atRest ? (step.branches ?? []) : [],
    nextPress: nextPress(show, position),
    played: played(show, position),
  };
}
