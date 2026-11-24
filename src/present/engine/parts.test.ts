import { describe, expect, it } from 'vitest';
import {
  advance,
  canHold,
  choose,
  closeBranch,
  compileShow,
  goToPart,
  openBranch,
  opening,
  pressBack,
  pressNext,
  settle,
  shellOf,
  stateOf,
} from './player';
import type { Stage, Topic } from './topic';

const noStage: Stage = { resize() {}, draw() {}, grab: () => null, hand() {}, dispose() {} };
const topic: Topic = {
  title: 'Lesson',
  parts: ['First', 'Second', 'Investigation'],
  base: { x: 0, selection: 0, reveal: 0 },
  table: { condition: '', columns: [] },
  steps: [
    {
      id: 'first',
      part: 0,
      entry: { x: 2, selection: 0, reveal: 0 },
      question: 'First question?',
      drag: true,
      branches: ['investigation', 'direct'],
      actions: [{ kind: 'ask' }, { kind: 'put', set: { x: 3, reveal: 1 } }, { kind: 'say', text: 'First answer.' }],
    },
    {
      id: 'second',
      part: 1,
      entry: { x: 11, selection: 2, reveal: 0 },
      question: 'Second question?',
      end: true,
      actions: [
        { kind: 'put', set: { x: 12 } },
        { kind: 'ask', text: 'Which construction works?' },
        { kind: 'hold', text: 'Try a construction.', interactive: true },
        { kind: 'put', set: { reveal: 1 } },
        { kind: 'say', text: 'Second answer.' },
      ],
    },
    {
      id: 'separate',
      part: 2,
      entry: { x: 7, selection: 4, reveal: 0 },
      question: 'A separate investigation?',
      actions: [{ kind: 'ask' }, { kind: 'say', text: 'Conclusion.' }],
    },
  ],
  branches: {
    investigation: {
      label: 'Investigation',
      question: 'What happens?',
      drag: true,
      actions: [
        { kind: 'ask' },
        { kind: 'hold', text: 'Make a prediction.', interactive: true },
        { kind: 'put', set: { reveal: 3 } },
        { kind: 'say', text: 'Branch answer.' },
      ],
    },
    direct: {
      label: 'Direct',
      question: 'What happens?',
      returnMode: 'direct',
      drag: true,
      actions: [{ kind: 'ask' }, { kind: 'say', text: 'Branch answer.' }],
    },
  },
  createStage: () => noStage,
};

const show = compileShow(topic);
const first = opening(show);
const firstRest = advance(show, pressNext(show, first), 10);

describe('author-defined part entry', () => {
  it('opens at the question-only preview and first Next plays that step', () => {
    expect(shellOf(show, first)).toMatchObject({
      stepId: 'first',
      entering: true,
      question: 'First question?',
      questionOpacity: 1,
      answer: null,
      atRest: false,
      canGoBack: false,
      canGoNext: true,
    });
    expect(stateOf(show, first)).toEqual({ x: 2, selection: 0, reveal: 0 });
    expect(stateOf(show, pressNext(show, first))).toEqual({ x: 3, selection: 0, reveal: 1 });
    expect(shellOf(show, firstRest)).toMatchObject({ stepId: 'first', atRest: true, answer: 'First answer.' });
  });

  it('initializes each independent part without player history and never skips its prediction', () => {
    const touched = settle(show, choose(show, firstRest, { selection: 9 }), { x: 80 }, 'Teacher reading.');
    const fromBranch = openBranch(show, touched, 'investigation');
    const direct = goToPart(show, fromBranch, 1);
    expect(direct).toEqual(goToPart(show, first, 1));
    expect(stateOf(show, direct)).toEqual({ x: 11, selection: 2, reveal: 0 });
    expect(shellOf(show, direct)).toMatchObject({
      entering: true,
      question: 'Second question?',
      answer: null,
      waiting: null,
      progress: [0, 0, 0],
    });
    const moving = pressNext(show, direct);
    expect(goToPart(show, moving, 2)).toBe(moving);
    expect(pressNext(show, moving)).toBe(moving);
    const held = advance(show, moving, 100);
    expect(shellOf(show, held)).toMatchObject({ holding: true, answer: null, canGoToPart: true, nextHeld: true });
    expect(stateOf(show, held).reveal).toBe(0);
    expect(pressNext(show, held)).toBe(held);
    const back = pressBack(show, held);
    expect(stateOf(show, back).reveal).toBe(0);
    expect(shellOf(show, back).answer).toBeNull();
    expect(advance(show, back, 10)).toEqual(direct);
    expect(goToPart(show, held, 1)).toEqual(direct);
  });

  it('uses the same start in sequential play and only reaches an independent later investigation by its part button', () => {
    const touched = settle(show, firstRest, { x: 80 }, null);
    const moving = pressNext(show, touched);
    expect(stateOf(show, moving)).toEqual(stateOf(show, pressNext(show, goToPart(show, first, 1))));
    const prediction = advance(show, moving, 10);
    const ready = advance(show, prediction, 2);
    const result = advance(show, pressNext(show, ready), 10);
    expect(shellOf(show, result)).toMatchObject({ stepId: 'second', atRest: true, canGoNext: false, canGoToPart: true });
    expect(pressNext(show, result)).toBe(result);
    expect(shellOf(show, goToPart(show, result, 2))).toMatchObject({ stepId: 'separate', entering: true, answer: null });
    expect(advance(show, pressBack(show, result), 10).step).toBe(0);
  });

  it('guards the next prediction when one frame both reaches it and expires the preceding release guard', () => {
    const adjacent = compileShow({
      ...topic,
      steps: [
        {
          ...topic.steps[0],
          actions: [
            { kind: 'hold', text: 'First prediction.' },
            { kind: 'wait', duration: 0.54 },
            { kind: 'hold', text: 'Second prediction.' },
          ],
        },
      ],
    });
    const first = advance(adjacent, pressNext(adjacent, opening(adjacent)), 5);
    const checked = pressNext(adjacent, advance(adjacent, first, 1));
    const second = advance(adjacent, checked, 1.1);
    expect(shellOf(adjacent, second)).toMatchObject({ waiting: 'Second prediction.', nextHeld: true });
    expect(pressNext(adjacent, second)).toBe(second);
    const finished = pressNext(adjacent, advance(adjacent, second, 0.31));
    expect(shellOf(adjacent, finished)).toMatchObject({ atRest: true, canGoNext: false, waiting: null });
  });

  it('rejects incomplete or misplaced entries when compiling a lesson', () => {
    expect(() => compileShow({ ...topic, steps: [{ ...topic.steps[0], entry: { x: 2 } }] })).toThrow(/complete initial state/);
    expect(() => compileShow({ ...topic, steps: [topic.steps[0], { ...topic.steps[1], part: 0 }] })).toThrow(/first step/);
  });
});

describe('temporary diagram choices', () => {
  it('preserves other hand values and restores discrete values without interpolation', () => {
    const continuous = compileShow({
      ...topic,
      steps: [topic.steps[0], { ...topic.steps[1], entry: undefined, actions: [{ kind: 'wait', duration: 2 }] }],
    });
    const visible = settle(continuous, firstRest, { x: 8 }, 'A reading.');
    const changed = choose(continuous, visible, { selection: 3 });
    expect(stateOf(continuous, changed)).toEqual({ x: 8, selection: 3, reveal: 1 });
    expect(choose(continuous, changed, { unknown: 1 })).toBe(changed);
    const moving = advance(continuous, pressNext(continuous, changed), 0.4);
    expect(stateOf(continuous, moving)).toEqual({ x: 5.5, selection: 0, reveal: 1 });
    expect(choose(continuous, moving, { selection: 7 })).toBe(moving);
  });

  it('supports a choice at a main prediction, with a clean scripted reveal and no improvised answer', () => {
    const start = goToPart(show, first, 1);
    const ready = advance(show, advance(show, pressNext(show, start), 20), 2);
    expect(canHold(show, ready)).toBe(true);
    const chosen = settle(show, choose(show, ready, { selection: 4 }), { x: 15 }, 'Exploration answer.');
    expect(stateOf(show, chosen)).toEqual({ x: 15, selection: 4, reveal: 0 });
    expect(shellOf(show, chosen)).toMatchObject({ holding: true, answer: null });
    const released = pressNext(show, chosen);
    expect(canHold(show, released)).toBe(false);
    expect(stateOf(show, released)).toEqual({ x: 12, selection: 2, reveal: 1 });
  });

  it.each(['main', 'branch'] as const)('preserves opted-in choices during the %s reveal until leaving its timeline', (scope) => {
    const actions = [
      { kind: 'ask' },
      { kind: 'put', set: { selection: 2 } },
      { kind: 'hold', text: 'Test a choice.', interactive: true, keepChoices: true },
      { kind: 'put', set: { reveal: 1 } },
      { kind: 'say', text: 'Look at that choice now.' },
    ] as const;
    const retaining = compileShow({
      ...topic,
      steps: [topic.steps[0], { ...topic.steps[1], actions }, topic.steps[2]],
      branches: { ...topic.branches, investigation: { ...topic.branches.investigation, actions } },
    });
    const parent = firstRest;
    const direct = goToPart(retaining, parent, 1);
    const start = scope === 'main' ? pressNext(retaining, direct) : openBranch(retaining, parent, 'investigation');
    const prediction = advance(retaining, advance(retaining, start, 10), 2);
    const selected = settle(retaining, choose(retaining, prediction, { selection: 4, reveal: 2 }), { x: 15 }, 'Temporary reading.');
    expect(stateOf(retaining, selected)).toEqual({ x: 15, selection: 4, reveal: 2 });
    const released = pressNext(retaining, selected);
    expect(stateOf(retaining, released)).toEqual({ x: scope === 'main' ? 11 : 3, selection: 4, reveal: 1 });
    const result = advance(retaining, released, 5);
    expect(stateOf(retaining, result)).toEqual(stateOf(retaining, released));
    expect(shellOf(retaining, result).answer).toBe('Look at that choice now.');
    expect(stateOf(retaining, goToPart(retaining, result, 2))).toEqual({ x: 7, selection: 4, reveal: 0 });
    if (scope === 'branch') expect(advance(retaining, closeBranch(retaining, result), 10)).toEqual(parent);
    else expect(advance(retaining, pressBack(retaining, result), 10)).toEqual(direct);
  });

  it('keeps each branch edit independent and restores the parent through either return mode', () => {
    const parent = settle(show, choose(show, firstRest, { selection: 5 }), { x: 9 }, 'Parent answer.');
    const prediction = openBranch(show, parent, 'investigation');
    const chosen = choose(show, prediction, { selection: 2 });
    expect(canHold(show, prediction)).toBe(true);
    expect(stateOf(show, chosen)).toEqual({ x: 9, selection: 2, reveal: 1 });
    const released = pressNext(show, advance(show, chosen, 2));
    const rest = advance(show, released, 20);
    expect(canHold(show, rest)).toBe(true);
    expect(stateOf(show, rest)).toEqual({ x: 9, selection: 5, reveal: 3 });
    const dragged = settle(show, rest, { x: 18 }, 'Branch reading.');
    expect(stateOf(show, dragged)).toEqual({ x: 18, selection: 5, reveal: 3 });
    expect(shellOf(show, dragged)).toMatchObject({ answer: 'Branch reading.', answerOpacity: 1 });
    expect(advance(show, closeBranch(show, dragged), 20)).toEqual(parent);
    const direct = advance(show, openBranch(show, parent, 'direct'), 5);
    expect(closeBranch(show, choose(show, direct, { selection: 2 }))).toEqual(parent);
  });
});
