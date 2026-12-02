import { describe, expect, it } from 'vitest';
import { compile, stateAt, wordsAt, type Action, type State } from './timeline';

const START: State = { a: 0, b: 1, u: 0.4, v: 0.3 };
const ACTIONS: readonly Action[] = [
  { kind: 'ask' },
  { kind: 'wait', duration: 0.5 },
  { kind: 'tween', rhythm: 'camera', set: { a: 1 }, duration: 2 },
  { kind: 'put', set: { b: 5 } },
  {
    kind: 'walk',
    keys: ['u', 'v'],
    points: [
      [0.6, 0.1],
      [0.2, 0.4],
      [0.4, 0.3],
    ],
    duration: 3,
  },
  { kind: 'say', text: 'Первая часть.' },
  { kind: 'tween', rhythm: 'fade', set: { a: 0, b: 2 }, duration: 1 },
  { kind: 'say', text: 'Первая часть. И вторая.' },
  { kind: 'wait', duration: 1 },
  { kind: 'say', text: null },
  { kind: 'say', text: 'Другой ответ.' },
];
const timeline = compile(ACTIONS, START);
const moments = Array.from({ length: 401 }, (_, index) => (timeline.duration * index) / 400);

describe('the timeline', () => {
  it('adds up the time of its actions, an answer included', () => {
    expect(timeline.duration).toBeCloseTo(0.5 + 2 + 3 + 0.45 + 1 + 0.45 + 1 + 0.45, 10);
    expect(timeline.end).toEqual({ a: 0, b: 2, u: 0.4, v: 0.3 });
  });

  it('starts from its resting state and ends on the next one, without a jump at either end', () => {
    expect(stateAt(timeline, 0)).toEqual(START);
    expect(stateAt(timeline, timeline.duration)).toEqual(timeline.end);
    expect(stateAt(timeline, timeline.duration + 5)).toEqual(timeline.end);
    const walkEnd = 0.5 + 2 + 3;
    const near = stateAt(timeline, walkEnd - 1e-6);
    const at = stateAt(timeline, walkEnd);
    expect(near.u).toBeCloseTo(at.u, 4);
    expect(near.v).toBeCloseTo(at.v, 4);
  });

  it('is a pure function of time: any order of asking gives the same state and changes nothing', () => {
    const before = JSON.stringify(timeline);
    const forward = moments.map((moment) => stateAt(timeline, moment));
    const backward = [...moments].reverse().map((moment) => stateAt(timeline, moment));
    expect(backward.reverse()).toEqual(forward);
    expect(JSON.stringify(timeline)).toBe(before);
    expect(START).toEqual({ a: 0, b: 1, u: 0.4, v: 0.3 });
  });

  it('moves a value only inside its own action', () => {
    expect(stateAt(timeline, 0.5).a).toBe(0);
    expect(stateAt(timeline, 2.5).a).toBe(1);
    expect(stateAt(timeline, 2.4999).b).toBe(1);
    expect(stateAt(timeline, 2.5).b).toBe(5);
    for (const moment of moments) {
      const { a, b } = stateAt(timeline, moment);
      expect(Number.isFinite(a) && Number.isFinite(b)).toBe(true);
    }
  });

  it('lets a move with a lead take over the tail of the one before it, and never a value that is still moving', () => {
    const led = compile(
      [
        { kind: 'tween', rhythm: 'rise', set: { a: 1 }, duration: 1.5 },
        { kind: 'put', set: { b: 3 } },
        { kind: 'tween', rhythm: 'camera', set: { u: 1 }, duration: 2, lead: 0.4 },
        { kind: 'wait', duration: 1 },
      ],
      START,
    );
    expect(led.duration).toBeCloseTo(1.1 + 2 + 1, 10);
    expect(led.moves).toEqual([
      [0, 1.5],
      [1.1, 3.1],
    ]);
    expect(stateAt(led, 1.3).u).toBeGreaterThan(START.u);
    expect(stateAt(led, 1.3).a).toBeLessThan(1);
    expect(stateAt(led, led.duration)).toEqual(led.end);
    expect(() =>
      compile(
        [
          { kind: 'tween', rhythm: 'rise', set: { a: 1 }, duration: 1 },
          { kind: 'tween', rhythm: 'fade', set: { a: 0 }, duration: 1, lead: 0.5 },
        ],
        START,
      ),
    ).toThrow('lead');
    expect(() => compile([{ kind: 'tween', rhythm: 'fade', set: { a: 1 }, duration: 1, lead: 0.5 }], START)).toThrow('lead');
  });

  it('refuses a value the start does not hold', () => {
    expect(() => compile([{ kind: 'put', set: { missing: 1 } }], START)).toThrow('missing');
    expect(() => compile([{ kind: 'tween', rhythm: 'ink', set: { missing: 1 }, duration: 1 }], START)).toThrow('missing');
    expect(() => compile([{ kind: 'walk', keys: ['u', 'missing'], points: [[0, 0]], duration: 1 }], START)).toThrow('missing');
  });
});

describe('the words of a timeline', () => {
  const words = (time: number) => wordsAt(timeline, 'Вопрос шага?', time);

  it('holds nothing back and shows nothing early', () => {
    const silent = compile(
      [{ kind: 'wait', duration: 1 }, { kind: 'ask' }, { kind: 'wait', duration: 1 }, { kind: 'say', text: 'Ответ.' }],
      {},
    );
    expect(wordsAt(silent, 'Вопрос?', 0.99)).toMatchObject({ question: null, answer: null });
    expect(wordsAt(silent, 'Вопрос?', 1)).toMatchObject({ question: 'Вопрос?', questionAt: 1, answer: null });
    expect(wordsAt(silent, 'Вопрос?', 2)).toMatchObject({ answer: 'Ответ.', answerAt: 2 });
  });

  it('takes the text of an ask when it has one, the question of the step otherwise', () => {
    const asked = compile([{ kind: 'ask', text: 'Объявление' }, { kind: 'wait', duration: 1 }, { kind: 'ask' }], {});
    expect(wordsAt(asked, 'Вопрос?', 0.5).question).toBe('Объявление');
    expect(wordsAt(asked, 'Вопрос?', 1).question).toBe('Вопрос?');
  });

  it('keeps the moment of an answer when the next one only adds to it', () => {
    const first = words(5.5);
    expect(first.answer).toBe('Первая часть.');
    const added = words(6.95);
    expect(added.answer).toBe('Первая часть. И вторая.');
    expect(added.answerAt).toBe(first.answerAt);
  });

  it('counts a new moment for a different answer, and takes an answer away with null', () => {
    const replaced = compile(
      [
        { kind: 'say', text: 'Один.' },
        { kind: 'wait', duration: 1 },
        { kind: 'say', text: null },
        { kind: 'wait', duration: 1 },
        { kind: 'say', text: 'Два.' },
      ],
      {},
    );
    expect(wordsAt(replaced, '', 1.45)).toMatchObject({ answer: null });
    expect(wordsAt(replaced, '', replaced.duration)).toMatchObject({ answer: 'Два.', answerAt: 2.45 });
  });
});

describe('the moves of the world', () => {
  const start = { x: 0, y: 0 };

  it('are the camera, the body and the rise, and nothing else', () => {
    const timeline = compile(
      [
        { kind: 'tween', rhythm: 'fade', set: { x: 1 }, duration: 1 },
        { kind: 'tween', rhythm: 'camera', set: { y: 1 }, duration: 2 },
        { kind: 'tween', rhythm: 'ink', set: { x: 0 }, duration: 1 },
        { kind: 'tween', rhythm: 'body', set: { y: 0 }, duration: 0.5 },
        { kind: 'wait', duration: 1 },
      ],
      start,
    );
    expect(timeline.moves).toEqual([
      [1, 3],
      [4, 4.5],
    ]);
    expect(timeline.still).toBe(4.5);
  });

  it('count a jump that places the world, out of sight', () => {
    const timeline = compile(
      [
        { kind: 'wait', duration: 2 },
        { kind: 'put', set: { x: 1 }, world: true },
        { kind: 'wait', duration: 1 },
        { kind: 'put', set: { y: 1 } },
      ],
      start,
    );
    expect(timeline.still).toBe(2);
    expect(timeline.moves).toEqual([]);
  });
});
