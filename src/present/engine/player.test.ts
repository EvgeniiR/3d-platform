import { describe, expect, it } from 'vitest';
import {
  advance,
  canHold,
  closeBranch,
  compileShow,
  hold,
  isAtRest,
  isHolding,
  openBranch,
  opening,
  pressBack,
  pressNext,
  settle,
  shellOf,
  stateOf,
  type Position,
} from './player';
import type { Stage, Topic } from './topic';

const noStage: Stage = { resize() {}, draw() {}, grab: () => null, hand() {}, dispose() {} };
const topic: Topic = {
  title: 'Тема',
  parts: ['Первая', 'Вторая'],
  base: { x: 0, y: 0 },
  table: { condition: '', columns: [] },
  steps: [
    { id: 'one', part: 0, question: 'Один?', actions: [{ kind: 'ask' }, { kind: 'say', text: 'Да, один.' }] },
    {
      id: 'two',
      part: 0,
      drag: true,
      question: 'Два?',
      branches: ['aside'],
      actions: [
        { kind: 'ask' },
        { kind: 'wait', duration: 0.5 },
        { kind: 'tween', rhythm: 'camera', set: { x: 3 }, duration: 3 },
        { kind: 'say', text: 'Да, два.' },
      ],
    },
    {
      id: 'three',
      part: 1,
      question: 'Три?',
      actions: [{ kind: 'tween', rhythm: 'fade', set: { x: 1, y: 2 }, duration: 2 }, { kind: 'ask' }, { kind: 'say', text: 'Да, три.' }],
    },
  ],
  branches: {
    aside: {
      label: 'В сторону',
      question: 'В сторону?',
      actions: [{ kind: 'ask' }, { kind: 'tween', rhythm: 'body', set: { y: 9 }, duration: 2 }, { kind: 'say', text: 'Да.' }],
    },
  },
  createStage: () => noStage,
};
const show = compileShow(topic);

/** A step that stops for a guess, between two that do not. */
const guessing = compileShow({
  ...topic,
  branches: {},
  steps: [
    { id: 'before', part: 0, drag: true, question: 'Раньше?', actions: [{ kind: 'ask' }, { kind: 'say', text: 'Раньше.' }] },
    {
      id: 'guess',
      part: 0,
      drag: true,
      question: 'Как?',
      actions: [
        { kind: 'ask' },
        { kind: 'wait', duration: 1 },
        { kind: 'hold', text: 'Ждём.' },
        { kind: 'tween', rhythm: 'camera', set: { x: 3 }, duration: 3 },
        { kind: 'say', text: 'Вот так.' },
      ],
    },
    { id: 'after', part: 1, question: 'Потом?', actions: [{ kind: 'ask' }, { kind: 'say', text: 'Потом.' }] },
  ],
});
const STOP = guessing.timelines[1].holds[0].at;
const atRest = (step: number): Position => ({
  step,
  time: guessing.timelines[step].duration,
  rate: 0,
  branch: null,
  held: null,
  heldAnswer: null,
  carried: null,
});
const entered = pressNext(guessing, atRest(0));
const waiting = advance(guessing, advance(guessing, entered, STOP + 0.1), 1);

const FRAME = 1 / 60;
function play2(start: Position, until: (position: Position) => boolean): Position {
  let position = start;
  for (let frame = 0; frame < 10_000 && !until(position); frame++) position = advance(guessing, position, FRAME);
  return position;
}
/** Advances frame by frame until the predicate holds, returning every position on the way. */
function play(start: Position, until: (position: Position) => boolean, limit = 10_000): Position[] {
  const passed = [start];
  while (!until(passed[passed.length - 1])) {
    if (passed.length > limit) throw new Error('The show does not arrive');
    passed.push(advance(show, passed[passed.length - 1], FRAME));
  }
  return passed;
}
const rest = (step: number): Position => ({
  step,
  time: show.timelines[step].duration,
  rate: 0,
  branch: null,
  held: null,
  heldAnswer: null,
  carried: null,
});
const resting = (position: Position) => isAtRest(show, position);

describe('the first frame', () => {
  it('stands finished, with its words in place', () => {
    const start = opening(show);
    expect(start).toEqual(rest(0));
    expect(isAtRest(show, start)).toBe(true);
    expect(shellOf(show, start)).toMatchObject({
      stepId: 'one',
      question: 'Один?',
      questionOpacity: 1,
      answer: 'Да, один.',
      answerOpacity: 1,
      canGoBack: false,
      canGoNext: true,
    });
  });
});

describe('time', () => {
  it('leaves a resting position the very same object, so that nothing is drawn', () => {
    const start = opening(show);
    expect(advance(show, start, 0.016)).toBe(start);
    const stopped = closeBranch(show, start);
    expect(stopped).toBe(start);
  });

  it('stops exactly at the end of a step', () => {
    const passed = play(pressNext(show, rest(0)), resting);
    expect(passed[passed.length - 1]).toEqual(rest(1));
    for (let index = 1; index < passed.length; index++) expect(passed[index].time).toBeGreaterThanOrEqual(passed[index - 1].time);
  });
});

describe('a hold', () => {
  it('stops the show after its question, with nothing moving, and says so in the place of the answer', () => {
    expect(waiting).toMatchObject({ step: 1, time: STOP, rate: 0 });
    expect(advance(guessing, waiting, 1)).toBe(waiting);
    expect(isHolding(guessing, waiting)).toBe(true);
    expect(isAtRest(guessing, waiting)).toBe(false);
    expect(shellOf(guessing, waiting)).toMatchObject({
      question: 'Как?',
      answer: null,
      waiting: 'Ждём.',
      waitingOpacity: 1,
      holding: true,
      atRest: false,
    });
  });

  it('is a function of the time: its words come up before it and go after it, on the way back too', () => {
    const at = (time: number, rate: number) => shellOf(guessing, { ...entered, time, rate });
    expect(at(0.9, 1).waiting).toBe(null);
    expect(at(STOP - 0.2, 1).waitingOpacity).toBeCloseTo(at(STOP - 0.2, -3).waitingOpacity);
    expect(at(STOP + 0.1, 1).waitingOpacity).toBeGreaterThan(0);
    expect(at(STOP + 0.3, 1).waiting).toBe(null);
  });

  it('is reached by a press on the way to it, and not passed', () => {
    const middle = advance(guessing, entered, 0.5);
    expect(pressNext(guessing, middle)).toMatchObject({ time: STOP, rate: 0 });
  });

  it('ends with a press that plays the demonstration and does not skip it', () => {
    const released = pressNext(guessing, advance(guessing, waiting, 5));
    expect(released).toMatchObject({ step: 1, time: STOP, rate: 1 });
    expect(isHolding(guessing, released)).toBe(false);
    const played = play2(released, (position) => isAtRest(guessing, position));
    expect(shellOf(guessing, played).answer).toBe('Вот так.');
    expect(pressNext(guessing, advance(guessing, played, 0.5))).toMatchObject({ step: 2, time: 0, rate: 1 });
  });

  it('stops at it at any pace of the frames, a frame ending a hair short of it included', () => {
    for (let fps = 20; fps <= 240; fps += 1) {
      for (const seconds of [1 / fps, Math.round(1e4 / fps) / 1e4]) {
        let position = entered;
        for (let frame = 0; frame < 2000 && position.rate; frame++) position = advance(guessing, position, seconds);
        expect(position.time, `${seconds} s a frame`).toBe(STOP);
      }
    }
  });

  it('takes no press in the moment it stops by itself: that press was meant for the way to it', () => {
    const arrived = play2(entered, (position) => isHolding(guessing, position));
    expect(pressNext(guessing, arrived)).toBe(arrived);
    expect(shellOf(guessing, arrived).nextHeld).toBe(true);
    expect(pressNext(guessing, advance(guessing, arrived, 0.5))).toMatchObject({ time: STOP, rate: 1 });
  });

  it('keeps both guards around it: neither tap of a double passes it or skips what it released', () => {
    const arrived = pressNext(guessing, advance(guessing, entered, 0.5));
    expect(pressNext(guessing, arrived)).toBe(arrived);
    expect(shellOf(guessing, arrived).nextHeld).toBe(true);
    const released = pressNext(guessing, advance(guessing, arrived, 0.31));
    expect(released.rate).toBe(1);
    expect(pressNext(guessing, released)).toBe(released);
    // A second away, a tap, a click and a key alike: they are all this one function.
    const moment = advance(guessing, released, 0.99);
    expect(pressNext(guessing, moment)).toBe(moment);
    expect(shellOf(guessing, moment).nextHeld).toBe(true);
    expect(pressNext(guessing, advance(guessing, moment, 0.02))).toMatchObject({ step: 1, rate: 0, time: guessing.timelines[1].duration });
  });

  it('is left by Back for the rest before the step, and Back from after it does not stop there', () => {
    const fromHold = play2(pressBack(guessing, waiting), (position) => position.rate === 0);
    expect(fromHold).toMatchObject({ step: 0, time: guessing.timelines[0].duration });
    const fromRest = play2(pressBack(guessing, atRest(1)), (position) => position.rate === 0);
    expect(fromRest).toMatchObject({ step: 0, time: guessing.timelines[0].duration });
  });

  it('takes no hand and opens no branch, whatever the rest of the step allows', () => {
    expect(canHold(guessing, waiting)).toBe(false);
    expect(hold(guessing, waiting, { x: 1 })).toBe(waiting);
  });
});

describe('the frame on the two sides of a prediction', () => {
  it('keeps the drawing and question before a simultaneous put, ask and answer until Check', () => {
    const sequence = compileShow({
      ...topic,
      steps: [
        topic.steps[0],
        {
          ...topic.steps[1],
          question: 'Где точка?',
          actions: [
            { kind: 'ask' },
            { kind: 'hold', text: 'Выберите место.' },
            { kind: 'put', set: { x: 9 } },
            { kind: 'ask', text: 'Где оказалась точка?' },
            { kind: 'say', text: 'На оси.' },
          ],
        },
      ],
    });
    const going = pressNext(sequence, opening(sequence));
    const stop = advance(sequence, going, 20);
    expect(stateOf(sequence, stop).x).toBe(0);
    expect(shellOf(sequence, stop)).toMatchObject({ question: 'Где точка?', answer: null, waiting: 'Выберите место.', holding: true });
    const checked = pressNext(sequence, advance(sequence, stop, 1));
    expect(stateOf(sequence, checked).x).toBe(9);
    expect(shellOf(sequence, advance(sequence, checked, 0.3))).toMatchObject({
      question: 'Где оказалась точка?',
      answer: 'На оси.',
      holding: false,
      waiting: null,
    });
  });

  it('distinguishes a genuine final prediction from a finished opening, a released rest and a return by Back', () => {
    const sequence = compileShow({
      ...topic,
      steps: [1, 2].map((value) => ({
        id: String(value),
        part: 0,
        drag: true,
        question: 'Сколько?',
        actions: [{ kind: 'ask' }, { kind: 'hold', text: 'Предскажите.' }, { kind: 'put', set: { x: value } }],
      })),
    });
    const first = opening(sequence);
    expect(shellOf(sequence, first)).toMatchObject({ atRest: true, holding: false, waiting: null });
    expect(stateOf(sequence, first).x).toBe(1);
    const moving = pressNext(sequence, first);
    const end = advance(sequence, moving, 4);
    expect(shellOf(sequence, end)).toMatchObject({ atRest: false, holding: true, canGoNext: true, waiting: 'Предскажите.' });
    expect(canHold(sequence, end)).toBe(false);
    expect(stateOf(sequence, end).x).toBe(1);
    const released = pressNext(sequence, advance(sequence, end, 1));
    expect(shellOf(sequence, released)).toMatchObject({ atRest: true, holding: false, canGoNext: false, waiting: null });
    expect(stateOf(sequence, released).x).toBe(2);
    const back = advance(sequence, pressBack(sequence, released), 5);
    expect(shellOf(sequence, back)).toMatchObject({ stepId: '1', atRest: true, holding: false, waiting: null });
    expect(stateOf(sequence, back).x).toBe(1);
  });
});

describe('Next', () => {
  it('starts the following step from its beginning, which is where the previous one rests', () => {
    const started = pressNext(show, rest(1));
    expect(started).toMatchObject({ step: 2, time: 0, rate: 1 });
    expect(stateOf(show, started)).toEqual(stateOf(show, rest(1)));
  });

  it('finishes a step in the middle, without losing a thing', () => {
    const middle = advance(show, pressNext(show, rest(0)), 1);
    expect(isAtRest(show, middle)).toBe(false);
    expect(advance(show, pressNext(show, middle), 0.31)).toEqual(rest(1));
  });

  it('takes a second press in the first moments of a step for a double tap, whatever made it', () => {
    const started = pressNext(show, rest(0));
    expect(pressNext(show, started)).toBe(started);
    expect(shellOf(show, started).nextHeld).toBe(true);
    const moment = advance(show, started, 0.29);
    expect(pressNext(show, moment)).toBe(moment);
    const later = advance(show, moment, 0.02);
    expect(shellOf(show, later).nextHeld).toBe(false);
    expect(pressNext(show, later)).toMatchObject({ step: 1, rate: 0 });
  });

  it('takes a second press right after the press that finished a step for a double tap, and leaves its answer on the screen', () => {
    const middle = advance(show, pressNext(show, rest(0)), 1);
    const finished = pressNext(show, middle);
    expect(finished).toMatchObject({ step: 1, rate: 0 });
    expect(isAtRest(show, finished)).toBe(true);
    expect(shellOf(show, finished).nextHeld).toBe(true);
    expect(pressNext(show, finished)).toBe(finished);
    const moment = advance(show, finished, 0.29);
    expect(pressNext(show, moment)).toBe(moment);
    expect(shellOf(show, moment).answer).toBe(shellOf(show, rest(1)).answer);
    const later = advance(show, moment, 0.02);
    expect(shellOf(show, later).nextHeld).toBe(false);
    expect(pressNext(show, later)).toMatchObject({ step: 2, time: 0, rate: 1 });
  });

  it('lets a resting show rest again once those moments are over', () => {
    const finished = advance(show, pressNext(show, advance(show, pressNext(show, rest(0)), 1)), 0.31);
    expect(advance(show, finished, 0.1)).toBe(finished);
    expect(finished).toEqual(rest(1));
  });

  it('holds back nothing but that press: a step starts at once, and Back and a step turned forward are as they were', () => {
    const middle = advance(show, pressNext(show, rest(0)), 1);
    const finished = advance(show, pressNext(show, middle), 0.31);
    expect(pressNext(show, finished)).toMatchObject({ step: 2, time: 0, rate: 1 });
    expect(shellOf(show, finished).nextHeld).toBe(false);
    const going = pressBack(show, advance(show, pressNext(show, rest(0)), 0.1));
    expect(going.rate).toBeLessThan(0);
    expect(pressNext(show, going).rate).toBe(1);
  });

  it('does nothing past the last step, and is not offered there', () => {
    const last = rest(2);
    expect(pressNext(show, last)).toBe(last);
    expect(shellOf(show, last).canGoNext).toBe(false);
    expect(shellOf(show, pressNext(show, rest(1))).canGoNext).toBe(true);
  });

  it('turns a running Back forward again, from the same frame', () => {
    const going = advance(show, pressBack(show, rest(1)), 0.5);
    const turned = pressNext(show, going);
    expect(stateOf(show, turned)).toEqual(stateOf(show, going));
    expect(turned).toMatchObject({ step: 1, rate: 1 });
    expect(play(turned, resting).at(-1)).toEqual(rest(1));
  });
});

describe('Back', () => {
  it('runs the same timeline: every frame on the way back is a frame of the way forward', () => {
    const going = play(pressBack(show, rest(1)), (position) => position.step === 0);
    for (const position of going.slice(0, -1)) {
      const forward = stateOf(show, { step: 1, time: position.time, rate: 1, branch: null, held: null, heldAnswer: null, carried: null });
      expect(stateOf(show, position)).toEqual(forward);
    }
  });

  it('is three times faster and lands exactly on the rest of the previous step', () => {
    const going = play(pressBack(show, rest(1)), (position) => position.step === 0);
    expect(going.at(-1)).toEqual(rest(0));
    expect((going.length - 1) * FRAME).toBeCloseTo(show.timelines[1].duration / 3, 1);
  });

  it('undoes a step at any point of it, the words included', () => {
    const start = opening(show);
    const shell = shellOf(show, start);
    for (const seconds of [0.01, 0.5, 1, 3.5]) {
      const middle = advance(show, pressNext(show, start), seconds);
      const back = play(pressBack(show, middle), resting).at(-1)!;
      expect(back).toEqual(start);
      expect(shellOf(show, back)).toEqual(shell);
    }
  });

  it('does nothing on the first step, and is not offered there', () => {
    const start = opening(show);
    expect(pressBack(show, start)).toBe(start);
    expect(shellOf(show, start).canGoBack).toBe(false);
    expect(shellOf(show, rest(1)).canGoBack).toBe(true);
  });

  it('leaves the state of an answer as it was on the way forward, moment by moment', () => {
    const { duration } = show.timelines[1];
    for (let index = 0; index <= 100; index++) {
      const time = (duration * index) / 100;
      const forward = shellOf(show, { step: 1, time, rate: 1, branch: null, held: null, heldAnswer: null, carried: null });
      const going = shellOf(show, { step: 1, time, rate: -3, branch: null, held: null, heldAnswer: null, carried: null });
      // Only Next differs, and it says so: a press there turns Back forward.
      const backward = { ...going, nextHeld: forward.nextHeld, nextPress: forward.nextPress, played: forward.played };
      expect(backward).toEqual(forward);
    }
  });
});

describe('what Next says, and how far the show has played', () => {
  const at = (time: number, rate = 1) => shellOf(guessing, { ...entered, time, rate });

  it('says the next step at a rest and checks at a hold, with nothing filling while the show stands', () => {
    expect(shellOf(show, opening(show))).toMatchObject({ nextPress: 'next', played: null });
    expect(shellOf(show, rest(1))).toMatchObject({ nextPress: 'next', played: null });
    expect(shellOf(guessing, waiting)).toMatchObject({ nextPress: 'check', played: null });
    expect(shellOf(guessing, advance(guessing, waiting, 3))).toEqual(shellOf(guessing, waiting));
  });

  it('says skip while a step plays, from its first frame, the moments that take no press included', () => {
    const started = pressNext(show, rest(0));
    expect(shellOf(show, started)).toMatchObject({ nextPress: 'skip', played: 0, nextHeld: true });
    expect(shellOf(guessing, entered)).toMatchObject({ nextPress: 'skip', played: 0 });
  });

  it('fills through the stretch to the next stop, through a wait as well, and is full as the stop comes', () => {
    // The wait before the hold: the picture stands, the fill does not.
    expect(at(0.5).played).toBeCloseTo(0.5 / STOP, 2);
    expect(at(STOP - 0.3).played!).toBeGreaterThan(at(STOP - 0.6).played!);
    expect(at(STOP - 1e-4).played).toBeGreaterThan(0.99);
    const arrived = play2(entered, (position) => isHolding(guessing, position));
    expect(shellOf(guessing, arrived)).toMatchObject({ nextPress: 'check', played: null });
  });

  it('starts again from empty at a hold once the class is answered, and fills to the end of the step', () => {
    const { duration } = guessing.timelines[1];
    const released = pressNext(guessing, advance(guessing, waiting, 0.5));
    expect(shellOf(guessing, released)).toMatchObject({ nextPress: 'skip', played: 0, nextHeld: true });
    expect(at((STOP + duration) / 2).played).toBeCloseTo(0.5, 2);
    expect(at(duration - 1e-4).played).toBeGreaterThan(0.99);
  });

  it('only grows frame by frame on the way forward, and is never missing while the show moves', () => {
    for (const passed of [play(pressNext(show, rest(0)), resting), play(pressNext(show, rest(1)), resting)]) {
      const filled = passed.slice(0, -1).map((position) => shellOf(show, position).played);
      expect(filled.every((value) => value !== null)).toBe(true);
      for (let index = 1; index < filled.length; index++) expect(filled[index]!).toBeGreaterThanOrEqual(filled[index - 1]!);
      expect(shellOf(show, passed.at(-1)!).played).toBeNull();
    }
  });

  it('says forward during Back, and empties towards the start of the step, past a hold too', () => {
    const going = play(pressBack(show, rest(1)), (position) => position.step === 0);
    const shells = going.slice(1, -1).map((position) => shellOf(show, position));
    expect(shells.every((shell) => shell.nextPress === 'forward')).toBe(true);
    for (let index = 1; index < shells.length; index++) expect(shells[index].played!).toBeLessThanOrEqual(shells[index - 1].played!);
    expect(shells[0].played).toBeGreaterThan(0.9);
    expect(shellOf(show, going.at(-1)!)).toMatchObject({ nextPress: 'next', played: null });
    expect(shellOf(guessing, advance(guessing, pressBack(guessing, waiting), 0.1)).played).toBeCloseTo(
      (STOP - 0.3) / guessing.timelines[1].duration,
      2,
    );
  });

  it('neither says nor fills anything of its own in a branch, where it is not offered', () => {
    const passed = play(openBranch(show, rest(1), 'aside'), (position) => position.branch?.rate === 0);
    for (const position of passed) expect(shellOf(show, position)).toMatchObject({ canGoNext: false, nextPress: 'next', played: null });
  });
});

describe('a branch', () => {
  it('is offered only at the rest of its step', () => {
    expect(shellOf(show, rest(1)).branches).toEqual(['aside']);
    expect(shellOf(show, rest(0)).branches).toEqual([]);
    const middle = advance(show, pressNext(show, rest(0)), 1);
    expect(shellOf(show, middle).branches).toEqual([]);
    expect(openBranch(show, middle, 'aside')).toBe(middle);
    expect(openBranch(show, rest(0), 'aside')).toEqual(rest(0));
  });

  it('plays over the resting frame and comes back exactly to it', () => {
    const before = rest(1);
    const opened = openBranch(show, before, 'aside');
    expect(stateOf(show, opened)).toEqual(stateOf(show, before));
    const played = play(opened, (position) => position.branch?.rate === 0).at(-1)!;
    expect(stateOf(show, played).y).toBe(9);
    expect(shellOf(show, played)).toMatchObject({
      inBranch: true,
      question: 'В сторону?',
      answer: 'Да.',
      canGoBack: false,
      canGoNext: false,
    });
    expect(pressNext(show, played)).toBe(played);
    expect(pressBack(show, played)).toBe(played);
    const returned = play(closeBranch(show, played), (position) => position.branch === null).at(-1)!;
    expect(returned).toEqual(before);
    expect(stateOf(show, returned)).toEqual(stateOf(show, before));
  });
});

describe('the parts', () => {
  it('count a step as done only when it has finished', () => {
    expect(shellOf(show, rest(0)).progress).toEqual([0.5, 0]);
    expect(shellOf(show, pressNext(show, rest(0))).progress).toEqual([0.5, 0]);
    expect(shellOf(show, rest(1)).progress).toEqual([1, 0]);
    expect(shellOf(show, rest(2))).toMatchObject({ part: 1, progress: [1, 1] });
  });
});

describe('the words on the way', () => {
  it('come up from nothing, and only after their moment', () => {
    const atStart = shellOf(show, { step: 2, time: 0, rate: 1, branch: null, held: null, heldAnswer: null, carried: null });
    expect(atStart).toMatchObject({ question: null, questionOpacity: 0, answer: null, answerOpacity: 0 });
    const asked = shellOf(show, { step: 2, time: 2.1, rate: 1, branch: null, held: null, heldAnswer: null, carried: null });
    expect(asked.question).toBe('Три?');
    expect(asked.questionOpacity).toBeGreaterThan(0);
    expect(asked.questionOpacity).toBeLessThan(1);
  });
});

describe('the hand', () => {
  const held = { x: 0.25 };

  it('is taken only at the rest of a step that allows it', () => {
    expect(canHold(show, rest(0))).toBe(false);
    expect(canHold(show, rest(1))).toBe(true);
    expect(canHold(show, { ...rest(1), rate: 1, time: 0 })).toBe(false);
    expect(hold(show, rest(0), held)).toEqual(rest(0));
  });

  it('moves the frame and leaves the words until it stops', () => {
    const before = shellOf(show, rest(1));
    const moving = hold(show, rest(1), held);
    expect(stateOf(show, moving).x).toBe(0.25);
    expect(shellOf(show, moving)).toEqual(before);
    const stopped = settle(show, moving, { x: 0.3 }, 'Другой ответ.');
    expect(stateOf(show, stopped).x).toBe(0.3);
    expect(shellOf(show, stopped).answer).toBe('Другой ответ.');
  });

  it('retains each hand adjustment when another handle moves or snaps', () => {
    const first = settle(show, rest(1), { x: 0.2 }, null);
    const moving = hold(show, first, { y: 3 });
    expect(stateOf(show, moving)).toMatchObject({ x: 0.2, y: 3 });
    const second = settle(show, moving, { y: 4 }, null);
    expect(stateOf(show, second)).toMatchObject({ x: 0.2, y: 4 });
  });

  it('carries only actual hand adjustments across an authored change of construction', () => {
    const sequence = compileShow({
      ...topic,
      base: { x: 0, world: 0 },
      steps: [
        { ...topic.steps[0], drag: true },
        { ...topic.steps[1], actions: [{ kind: 'put', set: { world: 1 }, world: true }, { kind: 'ask' }] },
      ],
    });
    const first = opening(sequence);
    const fullSnapshot = { ...stateOf(sequence, first), x: 0.25 };
    const next = pressNext(sequence, settle(sequence, first, fullSnapshot, null));
    expect(stateOf(sequence, next)).toEqual({ x: 0.25, world: 1 });
  });

  it('touches no timeline: the same step played again has its own values', () => {
    const left = pressBack(show, settle(show, rest(1), held, 'Другой ответ.'));
    const back = play(left, resting).at(-1)!;
    expect(play(pressNext(show, back), resting).at(-1)).toEqual(rest(1));
  });

  it('leaves with the step without a jump, and fades out of the timeline', () => {
    const before = stateOf(show, rest(1)).x;
    const stopped = settle(show, rest(1), held, 'Другой ответ.');
    const leaving = pressNext(show, stopped);
    expect(stateOf(show, leaving).x).toBe(0.25);
    expect(shellOf(show, leaving).answer).toBeNull();
    const passed = play(leaving, resting);
    const steps = passed.slice(1).map((position, i) => Math.abs(stateOf(show, position).x - stateOf(show, passed[i]).x));
    expect(Math.max(...steps)).toBeLessThan(Math.abs(0.25 - before) + 0.05);
    expect(passed.at(-1)).toEqual(rest(2));
  });

  it('stands where it was left through a branch and back', () => {
    const stopped = settle(show, rest(1), held, 'Другой ответ.');
    const inBranch = play(openBranch(show, stopped, 'aside'), (position) => position.branch?.rate === 0);
    const back = play(closeBranch(show, inBranch.at(-1)!), (position) => position.branch === null);
    expect(stateOf(show, back.at(-1)!).x).toBe(0.25);
    expect(shellOf(show, back.at(-1)!).answer).toBe('Другой ответ.');
  });
});
