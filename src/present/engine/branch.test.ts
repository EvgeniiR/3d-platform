import { describe, expect, it } from 'vitest';
import {
  advance,
  canHold,
  closeBranch,
  compileShow,
  isHolding,
  openBranch,
  opening,
  pressBack,
  pressNext,
  settle,
  shellOf,
  stateOf,
} from './player';
import type { Action } from './timeline';
import type { Branch, Stage, Topic } from './topic';

const noStage: Stage = { resize() {}, draw() {}, grab: () => null, hand() {}, dispose() {} };
const predictions: readonly Action[] = [
  { kind: 'ask' },
  { kind: 'hold', text: 'Первая догадка.' },
  { kind: 'put', set: { display: 1 } },
  { kind: 'ask', text: 'Второй вопрос?' },
  { kind: 'hold', text: 'Вторая догадка.' },
  { kind: 'put', set: { display: 2 } },
  { kind: 'say', text: 'Две проверки.' },
  { kind: 'ask', text: 'Третий вопрос?' },
  { kind: 'hold', text: 'Третья догадка.' },
  { kind: 'put', set: { display: 3 } },
  { kind: 'say', text: 'Вывод.' },
];

function lesson(actions: readonly Action[], returnMode?: Branch['returnMode']) {
  const topic: Topic = {
    title: '',
    parts: [''],
    base: { reading: 0, display: 0 },
    table: { condition: '', columns: [] },
    steps: [
      {
        id: 'laboratory',
        part: 0,
        drag: true,
        branches: ['prediction'],
        question: 'Основной вопрос?',
        actions: [{ kind: 'ask' }, { kind: 'say', text: 'Ответ.' }],
      },
    ],
    branches: { prediction: { label: 'Проверка', question: 'Первый вопрос?', actions, returnMode } },
    createStage: () => noStage,
  };
  const show = compileShow(topic);
  const parent = settle(show, opening(show), { reading: 0.75 }, 'Ответ учителя.');
  const opened = openBranch(show, parent, 'prediction');
  return { show, parent, opened };
}

describe('teacher-controlled branch predictions', () => {
  it('stops on opening, before an immediate change of drawing, question or answer', () => {
    const { show, parent, opened } = lesson(predictions);
    expect(stateOf(show, opened)).toEqual(stateOf(show, parent));
    expect(shellOf(show, opened)).toMatchObject({
      inBranch: true,
      atRest: false,
      holding: true,
      question: 'Первый вопрос?',
      answer: null,
      waiting: 'Первая догадка.',
      waitingOpacity: 1,
      nextPress: 'check',
      canGoNext: true,
      canChangeTier: true,
    });
    expect(canHold(show, opened)).toBe(false);
    expect(pressBack(show, opened)).toBe(opened);
    expect(pressNext(show, opened)).toBe(opened);
    const resting = advance(show, opened, 30);
    expect(advance(show, resting, 60)).toBe(resting);
    const released = pressNext(show, resting);
    expect(isHolding(show, released)).toBe(false);
    expect(stateOf(show, released)).toEqual({ reading: 0.75, display: 1 });
    expect(pressNext(show, released)).toBe(released);
  });

  it('consumes one hold per deliberate press across any time jump, including adjacent predictions', () => {
    const { show, opened, parent } = lesson(predictions, 'direct');
    let here = opened;
    for (const [index, text] of ['Первая догадка.', 'Вторая догадка.', 'Третья догадка.'].entries()) {
      expect(isHolding(show, here)).toBe(true);
      expect(shellOf(show, here).waiting).toBe(text);
      expect(stateOf(show, here).display).toBe(index);
      expect(pressNext(show, here)).toBe(here);
      here = pressNext(show, advance(show, here, 2));
      expect(pressNext(show, here)).toBe(here);
      here = advance(show, here, 100);
    }
    expect(shellOf(show, here)).toMatchObject({
      holding: false,
      inBranch: true,
      answer: 'Вывод.',
      waiting: null,
      canGoNext: false,
      canChangeTier: true,
    });
    expect(advance(show, here, 5)).toBe(here);
    expect(pressNext(show, here)).toBe(here);
    expect(closeBranch(show, here)).toEqual(parent);
  });

  it('ignores a second tap even when the next prediction arrives immediately after the first', () => {
    const { show, opened } = lesson(predictions);
    const moving = pressNext(show, advance(show, opened, 1));
    const next = advance(show, moving, 0.45);
    expect(shellOf(show, next)).toMatchObject({ holding: true, nextHeld: true });
    const early = advance(show, next, 0.5);
    expect(pressNext(show, early)).toBe(early);
    const ready = advance(show, early, 0.06);
    expect(shellOf(show, ready).nextHeld).toBe(false);
    expect(isHolding(show, pressNext(show, ready))).toBe(false);
  });

  it('catches a later first hold at every common refresh rate and can return while waiting, playing or finished', () => {
    for (const mode of [undefined, 'direct'] as const) {
      const { show, parent, opened } = lesson([{ kind: 'wait', duration: 0.4 }, ...predictions], mode);
      expect(isHolding(show, opened)).toBe(false);
      for (const fps of [20, 24, 30, 60, 90, 120, 144, 240]) {
        let point = opened;
        for (let i = 0; i <= fps; i++) point = advance(show, point, 1 / fps);
        expect(shellOf(show, point)).toMatchObject({ holding: true, waiting: 'Первая догадка.' });
        expect(stateOf(show, point).display).toBe(0);
        const moving = pressNext(show, advance(show, point, 1));
        for (const frame of [opened, point, advance(show, moving, 0.1)]) {
          const closing = closeBranch(show, frame);
          const returned = mode === 'direct' ? closing : advance(show, closing, 20);
          if (mode === undefined) {
            expect(closing.branch?.rate).toBeLessThan(0);
            expect(pressNext(show, closing)).toBe(closing);
            expect(isHolding(show, closing)).toBe(false);
            expect(stateOf(show, closing)).toEqual(stateOf(show, frame));
          }
          expect(returned).toEqual(parent);
          expect(shellOf(show, returned).answer).toBe('Ответ учителя.');
        }
      }
    }
  });

  it('rewinds an investigation past every question with its overall label until the actual parent returns', () => {
    const { show, parent, opened } = lesson(predictions);
    let finished = opened;
    for (let i = 0; i < predictions.filter((action) => action.kind === 'hold').length; i++) {
      finished = advance(show, pressNext(show, advance(show, finished, 2)), 20);
    }
    const back = closeBranch(show, finished);
    const { holds, duration } = back.branch!.timeline;
    for (const hold of holds) {
      for (const time of [hold.from + 0.1, hold.at]) {
        const frame = advance(show, back, (duration - time) / Math.abs(back.branch!.rate));
        expect(shellOf(show, frame)).toMatchObject({
          inBranch: true,
          question: 'Проверка',
          answer: null,
          waiting: null,
          waitingOpacity: 0,
          holding: false,
          canGoNext: false,
        });
      }
    }
    expect(advance(show, back, 10)).toEqual(parent);
    const plain = lesson([
      { kind: 'ask', text: 'Геометрический вопрос?' },
      { kind: 'wait', duration: 2 },
      { kind: 'say', text: 'Ответ.' },
    ]);
    const reverse = closeBranch(plain.show, advance(plain.show, plain.opened, 10));
    expect(shellOf(plain.show, reverse)).toMatchObject({ question: 'Геометрический вопрос?', answer: 'Ответ.' });
  });

  it('finishes a terminal prediction exactly once even when the hold is the final action', () => {
    const { show, opened, parent } = lesson([{ kind: 'hold', text: 'Догадка.' }], 'direct');
    expect(shellOf(show, opened).question).toBe('Первый вопрос?');
    const final = pressNext(show, advance(show, opened, 1));
    expect(shellOf(show, final)).toMatchObject({ inBranch: true, canGoNext: false, canChangeTier: true, holding: false, waiting: null });
    expect(advance(show, final, 100)).toBe(final);
    expect(closeBranch(show, final)).toEqual(parent);
  });
});
