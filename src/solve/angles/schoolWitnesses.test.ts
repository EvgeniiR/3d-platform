import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareSkew } from '../skew/prepare';
import { SKEW_RULES } from '../skew/registry';
import { solvePreparedSkew } from '../skew/solve';
import type { SolutionMethod } from '../types';

afterEach(() => setAppLocale('ru'));
function bookInput(id: string, method: SolutionMethod) {
  const task = findLibraryTask(id)!,
    loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return {
    task,
    input: {
      ...assembleSolveInput({
        scene: loaded.loaded.scene,
        slots: loaded.loaded.slots,
        taskKind: task.kind,
        statement: {
          mode: 'scene',
          nodes: loaded.loaded.statement,
          edited: false,
          generator: { kind: 'library', taskId: task.id },
        },
      }),
      method,
    },
  };
}

describe('advertised school distance and dihedral arguments', () => {
  it.each(['ru', 'en'] as const)('renders and independently replays the cube skew-distance argument in %s', (locale) => {
    setAppLocale(locale);
    const { task, input } = bookInput('cube-distance-skew', 'synthetic');
    const prepared = prepareSkew(input);
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const result = solvePreparedSkew(prepared, { rules: SKEW_RULES });
    expect(result.status).toBe('proved');
    if (result.status !== 'proved') throw Error(result.status);
    expect(result.solution.answerTex.replaceAll('.', ',')).toBe(task.expected);
    expect(
      replay(result.snapshot, result.candidate, result.store, SKEW_RULES, undefined, FIGURE_AUTHORITY, { context: prepared.context }).ok,
    ).toBe(true);
    for (const step of result.solution.steps) {
      expect(step.note!.length).toBeLessThanOrEqual(340);
      expect(step.cues.length).toBeGreaterThan(0);
      if (locale === 'en') expect(step.note).not.toMatch(/[\u0400-\u04ff]/);
    }
  });
});
