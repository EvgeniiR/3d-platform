import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { kindsAwaitingActivation } from './kindActivation';
import { KIND_METHODS, otherMethodsSentence, otherMethodsTail, retargetable, whenOffered, wordRefusal } from './methodSupport';
import { solve, solveAmong } from './solvers';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { getMethodOptions } from './methods';
import { TASK_SPECS, answerKey, type SolutionMethod } from './types';

afterEach(() => setAppLocale('ru'));

describe('the method table', () => {
  it('words method alternatives in the active locale across RU to EN to RU without reloading the registry', () => {
    const tail = otherMethodsTail('section', 'synthetic');
    for (const locale of ['ru', 'en', 'ru'] as const) {
      setAppLocale(locale);
      expect(otherMethodsSentence('section', 'synthetic')).toBe(
        locale === 'ru'
          ? 'Выберите метод следов или координатно-векторный.'
          : 'Choose the trace method or the coordinate and vector method.',
      );
      expect(otherMethodsSentence('plane-equation', 'synthetic')).toBe(
        locale === 'ru' ? 'Выберите координатно-векторный метод.' : 'Choose the coordinate and vector method.',
      );
      expect(otherMethodsSentence('angle-lines', 'traces')).toBe(
        locale === 'ru' ? 'Выберите геометрический или координатно-векторный метод.' : 'Choose geometric or coordinate and vector method.',
      );
      expect(wordRefusal(tail, new Set(['traces']))).toBe(locale === 'ru' ? 'Выберите метод следов.' : 'Choose the trace method.');
      expect(wordRefusal(tail, new Set(['coordinate']))).toBe(
        locale === 'ru' ? 'Выберите координатно-векторный метод.' : 'Choose the coordinate and vector method.',
      );
    }
  });
  it('lists every task kind, with the coordinate method for all of them but the perpendicularity proofs and the kinds awaiting activation', () => {
    expect(Object.keys(KIND_METHODS).sort()).toEqual(TASK_SPECS.map((spec) => spec.kind).sort());
    // Perpendicularity proofs are answered by the geometric family only; the coordinate table refuses them explicitly.
    const geometricOnly = ['prove-lines-perpendicular', 'prove-line-plane-perpendicular', 'prove-planes-perpendicular'];
    // A kind behind a false activation flag has only the geometric family so far; it needs the coordinate method at activation.
    const awaiting: readonly string[] = kindsAwaitingActivation();
    for (const [kind, methods] of Object.entries(KIND_METHODS))
      if (geometricOnly.includes(kind) || awaiting.includes(kind)) expect(methods, kind).toEqual(['synthetic']);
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

describe('the sentence that names the other methods', () => {
  it('says “method” for every method it names once the trace method is among them, in both languages', () => {
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      expect(otherMethodsSentence('section', 'volume')).toBe(
        locale === 'ru'
          ? 'Выберите геометрический, метод следов или координатно-векторный.'
          : 'Choose the geometric method, the trace method or the coordinate and vector method.',
      );
      expect(otherMethodsSentence('section', 'coordinate')).toBe(
        locale === 'ru' ? 'Выберите геометрический или метод следов.' : 'Choose the geometric method or the trace method.',
      );
      expect(otherMethodsSentence('section', 'synthetic', new Set(['traces', 'coordinate']))).toBe(
        locale === 'ru'
          ? 'Выберите метод следов или координатно-векторный.'
          : 'Choose the trace method or the coordinate and vector method.',
      );
    }
  });

  it('replaces a closing sentence that names the coordinate method, never a clause of a longer sentence', () => {
    const ended = retargetable('Уравнение не выводится. Выберите координатно-векторный метод.', 'section', 'synthetic');
    expect(wordRefusal(ended, new Set(['traces']))).toBe('Уравнение не выводится. Выберите метод следов.');
    const clause = retargetable('Уравнение не выводится. Для этой задачи выберите координатно-векторный метод.', 'section', 'synthetic');
    expect(wordRefusal(clause, new Set(['traces']))).toBe('Уравнение не выводится. Для этой задачи выберите координатно-векторный метод.');
    setAppLocale('en');
    const english = retargetable('There is no equation. Choose the coordinate and vector method for this problem.', 'section', 'synthetic');
    expect(wordRefusal(english, new Set(['traces']))).toBe(
      'There is no equation. Choose the coordinate and vector method for this problem.',
    );
  });

  it('leaves no stray full stop when the advice before the closing sentence was for a method that does not answer', () => {
    const message = retargetable(
      whenOffered('section', 'traces', 'Метод следов строит сечение. ') + 'Выберите координатно-векторный метод.',
      'section',
      'synthetic',
    );
    expect(wordRefusal(message, new Set(['traces']))).toBe('Метод следов строит сечение. Выберите метод следов.');
    expect(wordRefusal(message, new Set(['coordinate']))).toBe('Выберите координатно-векторный метод.');
    expect(wordRefusal(message, new Set())).toBe('Другой метод для этих данных недоступен.');
  });

  it.each(['synthetic', 'volume'] as const)('keeps the refusal of the %s method for a plane equation a sentence of its own', (method) => {
    const task = LIBRARY.find((entry) => entry.id === 'cube-plane-equation')!;
    const input = libraryInput(task).input;
    const refusals = (['ru', 'en'] as const).map((locale) => {
      setAppLocale(locale);
      const outcome = solve(task.kind, { ...input, method });
      expect(outcome.ok).toBe(false);
      return outcome.ok ? '' : outcome.error;
    });
    expect(refusals).toEqual([
      'Уравнение плоскости записывается в системе координат. Выберите координатно-векторный метод.',
      'A plane equation is written in a coordinate system. Choose the coordinate and vector method.',
    ]);
  });

  it('names the volume method in the refusal of a volume proof, in both languages', () => {
    const task = LIBRARY.find((entry) => entry.id === 'pyramid-lateral-edge-angle')!;
    const input = libraryInput(task).input;
    for (const [locale, named, other] of [
      ['ru', 'Метод объёмов', 'геометрическ'],
      ['en', 'volume method', 'geometric method'],
    ] as const) {
      setAppLocale(locale);
      const outcome = solve(task.kind, { ...input, method: 'volume' });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) throw Error('The volume proof of this angle is not supported');
      expect(outcome.error).toContain(named);
      expect(outcome.error.split(/[.!]\s/)[0]).not.toContain(other);
    }
  });

  it('sends the volume refusal of a point-plane distance only to a method that answers', () => {
    const task = LIBRARY.find((entry) => entry.id === 'school-tetrahedron-height')!;
    const input = { ...libraryInput(task).input, method: 'volume' as const };
    const tails = (answering: readonly SolutionMethod[]) => {
      const outcome = solveAmong(task.kind, input, answering);
      if (outcome.ok) throw Error('The native tetrahedron height has no admitted volume route');
      return outcome.error.slice(outcome.error.indexOf('здесь нет. ') + 'здесь нет. '.length);
    };
    expect(tails(['synthetic', 'coordinate'])).toBe('Выберите геометрический или координатно-векторный метод.');
    expect(tails(['coordinate'])).toBe('Выберите координатно-векторный метод.');
    expect(tails([])).toBe('Другой метод для этих данных недоступен.');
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
