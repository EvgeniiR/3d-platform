import { describe, expect, it } from 'vitest';
import { KIND_METHODS, otherMethodsSentence } from './methodSupport';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { getMethodOptions } from './methods';
import { TASK_SPECS, answerKey, type SolutionMethod } from './types';

describe('the method table', () => {
  it('lists every task kind, with the coordinate method for all of them but the perpendicularity proofs', () => {
    expect(Object.keys(KIND_METHODS).sort()).toEqual(TASK_SPECS.map((spec) => spec.kind).sort());
    // Perpendicularity proofs are answered by the geometric family only; the coordinate table refuses them explicitly.
    const geometricOnly = ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'];
    for (const [kind, methods] of Object.entries(KIND_METHODS))
      if (geometricOnly.includes(kind)) expect(methods, kind).toEqual(['synthetic']);
      else expect(methods, kind).toContain('coordinate');
  });

  it('keeps the arguments the gates of the three methods used to hard-code', () => {
    const withMethod = (method: SolutionMethod) =>
      TASK_SPECS.map((spec) => spec.kind).filter((kind) => KIND_METHODS[kind].includes(method));
    expect(withMethod('volume')).toEqual(['angle-line-plane', 'distance-point-plane', 'distance-skew-lines']);
    expect(withMethod('traces')).toEqual([
      'segment-plane-ratio',
      'segment-plane-length',
      'section',
      'section-kind',
      'construct-section',
      'construct-parallel-sections',
      'construct-parallel-line',
      'construct-projection',
    ]);
    expect(withMethod('synthetic')).not.toContain('plane-equation');
  });

  it('names the other arguments of a kind, and never the volume one', () => {
    expect(otherMethodsSentence('plane-equation', 'synthetic')).toBe('Выберите координатно-векторный метод.');
    expect(otherMethodsSentence('angle-lines', 'traces')).toBe('Выберите геометрический или координатно-векторный метод.');
    expect(otherMethodsSentence('angle-lines', 'volume')).toBe('Выберите геометрический или координатно-векторный метод.');
    expect(otherMethodsSentence('distance-skew-lines', 'synthetic')).toBe('Выберите координатно-векторный метод.');
    expect(otherMethodsSentence('section', 'synthetic')).toBe('Выберите метод следов или координатно-векторный.');
  });

  it('offers all three methods for the plane-and-segment questions, and says so in a refusal', () => {
    for (const kind of ['segment-plane-ratio', 'segment-plane-length'] as const) {
      expect(KIND_METHODS[kind]).toEqual(['coordinate', 'synthetic', 'traces']);
      expect(otherMethodsSentence(kind, 'synthetic')).toBe('Выберите метод следов или координатно-векторный.');
      expect(otherMethodsSentence(kind, 'traces')).toBe('Выберите геометрический или координатно-векторный метод.');
    }
  });
});

describe('a refusal names every method that does answer', () => {
  it('the volume method refusing a section points at the trace method too', () => {
    const task = LIBRARY.find((entry) => entry.kind === 'section')!;
    const options = getMethodOptions('section', libraryInput(task).input);
    expect(options.find((option) => option.method === 'traces')?.available).toBe(true);
    const volume = options.find((option) => option.method === 'volume');
    expect(volume?.available).toBe(false);
    expect(volume?.reason).toContain('метод следов');
  });

  it('every refusal of a method lists the available methods of the kind and no other', () => {
    const named: Record<string, SolutionMethod> = {
      геометрический: 'synthetic',
      'метод следов': 'traces',
      'координатно-векторный': 'coordinate',
    };
    const seen = new Set<string>();
    for (const task of LIBRARY) {
      if (seen.has(task.kind)) continue;
      seen.add(task.kind);
      for (const option of getMethodOptions(task.kind, libraryInput(task).input)) {
        if (option.available || !option.reason) continue;
        const tail = /Выберите ([^.]*)\.\s*$/.exec(option.reason)?.[1];
        if (!tail) continue;
        for (const [name, method] of Object.entries(named)) {
          if (tail.includes(name)) expect(KIND_METHODS[task.kind], `${task.kind}/${option.method}: ${option.reason}`).toContain(method);
        }
      }
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('a printed answer identity', () => {
  it('is the formula alone unless the answer has words', () => {
    expect(answerKey({ answerTex: 'd = 2' })).toBe('d = 2');
    expect(answerKey({ answerText: 'Прямые скрещиваются', answerTex: 'x' })).not.toBe(answerKey({ answerTex: 'x' }));
    expect(answerKey({ answerText: 'a', answerTex: 'x' })).not.toBe(answerKey({ answerText: 'b', answerTex: 'x' }));
  });
});
