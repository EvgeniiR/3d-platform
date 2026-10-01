import { describe, expect, it } from 'vitest';
import { KIND_METHODS, hasOriginalRefusals, otherMethodsSentence } from './methodSupport';
import { TASK_SPECS, answerKey, type SolutionMethod } from './types';

describe('the method table', () => {
  it('lists every task kind, with the coordinate method for all of them', () => {
    expect(Object.keys(KIND_METHODS).sort()).toEqual(TASK_SPECS.map((spec) => spec.kind).sort());
    for (const methods of Object.values(KIND_METHODS)) expect(methods).toContain('coordinate');
  });

  it('keeps the arguments the gates of the three methods used to hard-code', () => {
    const withMethod = (method: SolutionMethod) => TASK_SPECS.map((spec) => spec.kind).filter((kind) => KIND_METHODS[kind].includes(method));
    expect(withMethod('volume')).toEqual(['distance-point-plane', 'distance-skew-lines']);
    expect(withMethod('traces')).toEqual(['segment-plane-ratio', 'segment-plane-length', 'section', 'section-kind', 'construct-section', 'construct-parallel-sections', 'construct-parallel-line', 'construct-projection']);
    expect(withMethod('synthetic')).not.toContain('plane-equation');
  });

  it('names the other arguments of a kind, and never the volume one', () => {
    expect(otherMethodsSentence('plane-equation', 'synthetic')).toBe('Выберите координатно-векторный метод.');
    expect(otherMethodsSentence('angle-lines', 'traces')).toBe('Выберите геометрический или координатно-векторный метод.');
    expect(otherMethodsSentence('angle-lines', 'volume')).toBe('Выберите геометрический или координатно-векторный метод.');
    expect(otherMethodsSentence('distance-skew-lines', 'synthetic')).toBe('Выберите координатно-векторный метод.');
    expect(otherMethodsSentence('section', 'synthetic')).toBe('Выберите метод следов или координатно-векторный.');
  });

  it('offers the coordinate method and the traces for the plane-and-segment questions, and says so in a refusal', () => {
    for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const) {
      expect(KIND_METHODS[kind]).toEqual(['coordinate', 'traces']);
      expect(otherMethodsSentence(kind, 'synthetic')).toBe('Выберите метод следов или координатно-векторный.');
      expect(otherMethodsSentence(kind, 'traces')).toBe('Выберите координатно-векторный метод.');
      expect(hasOriginalRefusals(kind)).toBe(false);
    }
  });

  it('marks the kinds whose refusals keep their original wording', () => {
    expect(hasOriginalRefusals('section')).toBe(true);
    expect(hasOriginalRefusals('angle-lines')).toBe(true);
  });
});

describe('a printed answer identity', () => {
  it('is the formula alone unless the answer has words', () => {
    expect(answerKey({ answerTex: 'd = 2' })).toBe('d = 2');
    expect(answerKey({ answerText: 'Прямые скрещиваются', answerTex: 'x' })).not.toBe(answerKey({ answerTex: 'x' }));
    expect(answerKey({ answerText: 'a', answerTex: 'x' })).not.toBe(answerKey({ answerText: 'b', answerTex: 'x' }));
  });
});
