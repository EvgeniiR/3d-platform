import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { LIBRARY } from '../tasks/library';
import { libraryInput } from '../tasks/libraryCorpus.testSupport';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import * as coordinate from './coordinates/publicAdapter';
import { getMethodOptions } from './methods';
import { solve } from './solvers';
import { invalidateSolveMemo, memoized } from './solveMemo';
import { PLAIN_SCALE, SYMBOL_SCALE } from '../math/dimension';
import type { Pt, SolutionMethod, SolveInput } from './types';

afterEach(() => {
  setAppLocale('ru');
  vi.restoreAllMocks();
});

const task = LIBRARY.find((entry) => entry.kind === 'section')!;
const answer = (outcome: ReturnType<typeof solve>): string => (outcome.ok ? outcome.solution.answerTex : outcome.error);

describe('one solve of a method per input', () => {
  it('refreshes only the selected public solve while retaining preparation and other methods', () => {
    const input = { ...libraryInput(task).input, method: 'synthetic' as const };
    const compute = () => ({});
    try {
      const selected = memoized('solve', task.kind, input, compute);
      const method = memoized('method', task.kind, input, compute);
      const preparation = memoized('preparation', task.kind, input, compute);
      const coordinates = memoized('solve', task.kind, { ...input, method: 'coordinate' }, compute);
      invalidateSolveMemo(task.kind, input);
      expect(memoized('solve', task.kind, input, compute)).not.toBe(selected);
      expect(memoized('method', task.kind, input, compute)).not.toBe(method);
      expect(memoized('preparation', task.kind, input, compute)).toBe(preparation);
      expect(memoized('solve', task.kind, { ...input, method: 'coordinate' }, compute)).toBe(coordinates);
    } finally {
      invalidateSolveMemo(task.kind, input);
      invalidateSolveMemo(task.kind, { ...input, method: 'coordinate' });
    }
  });

  it('keys explicit curriculum independently of inferred topic and caller-owned arrays', () => {
    const input = libraryInput(task).input;
    const compute = vi.fn(() => ({}));
    const curriculum = { provenance: 'explicit' as const, chapters: ['foundations' as const] };
    const first = memoized('explicit-curriculum', task.kind, { ...input, curriculum }, compute);
    const unrestricted = memoized('explicit-curriculum', task.kind, input, compute);
    expect(unrestricted).not.toBe(first);
    expect(memoized('explicit-curriculum', task.kind, { ...input, curriculum: structuredClone(curriculum) }, compute)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('never reuses a proof across curriculum chapters', () => {
    const input = libraryInput(task).input;
    const compute = vi.fn(() => ({}));
    const first = memoized('curriculum-test', task.kind, { ...input, chapter: 'perpendicularity' }, compute);
    const later = memoized('curriculum-test', task.kind, { ...input, chapter: 'volumes' }, compute);
    expect(later).not.toBe(first);
    expect(memoized('curriculum-test', task.kind, { ...input, chapter: 'perpendicularity' }, compute)).toBe(first);
    expect(compute).toHaveBeenCalledTimes(2);
  });

  it('gives the same solution to every copy of an input, whatever it is copied with', () => {
    const input = libraryInput(task).input;
    const first = solve(task.kind, { ...input, method: 'coordinate', scale: null });
    const again = solve(task.kind, { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    expect(first.ok && again.ok).toBe(true);
    if (!first.ok || !again.ok) return;
    expect(again.solution).toBe(first.solution);
  });

  it('solves a method once for the list of methods and for the page', () => {
    const asked = vi.spyOn(coordinate, 'coordinateSectionOutcome');
    const original = libraryInput(task).input;
    const input = { ...original, slots: { ...original.slots } };
    getMethodOptions(task.kind, input);
    const calls = asked.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    solve(task.kind, { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    solve(task.kind, { ...input, method: 'coordinate' });
    expect(asked.mock.calls.length).toBe(calls);
  });

  it('does not return an answer of another scene for a changed one', () => {
    const lengthOf = (edge: string): string => {
      const built = sceneFromTemplate('cube', { a: edge });
      if (!built.ok) throw new Error(built.error);
      const resolved = resolveScene(built.scene);
      const point = (name: string): Pt => {
        const found = built.scene.points.find((candidate) => candidate.name === name)!;
        return { id: found.id, name: found.name, position: resolved.byId.get(found.id)!.position! };
      };
      const input: SolveInput = {
        scene: built.scene,
        slots: { segment: [point('A'), point('C1')] },
        allPoints: built.scene.points.map((p) => point(p.name)),
        method: 'coordinate',
      };
      return answer(solve('segment-length', input));
    };
    expect(lengthOf('4')).not.toBe(lengthOf('5'));
  });

  it('does not return an answer in the other language', () => {
    const input = libraryInput(task).input;
    const russian = answer(solve(task.kind, { ...input, method: 'synthetic' }));
    setAppLocale('en');
    const english = answer(solve(task.kind, { ...input, method: 'synthetic' }));
    expect(english).not.toBe(russian);
    setAppLocale('ru');
    expect(answer(solve(task.kind, { ...input, method: 'synthetic' }))).toBe(russian);
  });

  it('keys the scale only by what the solvers read of it', () => {
    const input = libraryInput(task).input;
    const plain = solve(task.kind, { ...input, method: 'coordinate', scale: PLAIN_SCALE });
    const symbolic = solve(task.kind, { ...input, method: 'coordinate', scale: SYMBOL_SCALE });
    expect(plain.ok && symbolic.ok).toBe(true);
    if (!plain.ok || !symbolic.ok) return;
    expect(symbolic.solution).not.toBe(plain.solution);
  });

  it('words a refusal for the methods that answer without solving anything again', () => {
    const asked = vi.spyOn(coordinate, 'coordinateSectionOutcome');
    const input = libraryInput(task).input;
    const options = getMethodOptions(task.kind, input);
    const once = asked.mock.calls.length;
    const methods: SolutionMethod[] = ['synthetic', 'traces', 'volume', 'coordinate'];
    expect(options.map((option) => option.method)).toEqual(methods);
    getMethodOptions(task.kind, input);
    expect(asked.mock.calls.length).toBe(once);
  });
});
