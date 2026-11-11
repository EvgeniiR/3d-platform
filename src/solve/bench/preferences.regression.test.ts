import { describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput, librarySolve } from '../../tasks/libraryCorpus.testSupport';
import refusalsJson from './bench-refusals.json';
import { PREFERENCES, type Preference } from './preferences';
import { parseRefusals } from './refusals';

/** The sentence a method refuses with when its volume would rest on the height the task asks for. */
const HEIGHT_GIVEN = 'Чтобы вычислить объём, нужна высота';

const label = (row: Preference) => `${row.task} / ${row.method}${row.chapter ? ` / ${row.chapter}` : ''}`;
const declared = parseRefusals(refusalsJson);

describe('the preference table of teacher-facing expectations', () => {
  it('names a library task once per method and chapter, and a chapter only where it is not the task’s own', () => {
    expect(new Set(PREFERENCES.map(label)).size).toBe(PREFERENCES.length);
    for (const row of PREFERENCES) {
      const task = findLibraryTask(row.task);
      expect(task, label(row)).toBeDefined();
      if (row.chapter) expect(libraryInput(task!).input.chapter, label(row)).not.toBe(row.chapter);
      expect(row.why.trim(), label(row)).not.toBe('');
    }
  });

  it.each(PREFERENCES.map((row) => [label(row), row] as const))('%s', (_label, row) => {
    const outcome = librarySolve(findLibraryTask(row.task)!, row.method, row.chapter ? { chapter: row.chapter } : {});
    if ('refused' in row) {
      expect(outcome.ok, 'the method is expected to refuse').toBe(false);
      if (outcome.ok) return;
      expect(outcome.error).toContain(HEIGHT_GIVEN);
      // A refusal of the first kind is declared to the benchmark ratchet, with its reason.
      if (row.refused === 'honest-method')
        expect(declared.some((d) => d.task === row.task && d.method === row.method && d.tag === 'honest-method')).toBe(true);
      return;
    }
    // A pair the solver declares refused is recorded in `bench-refusals.json`; it keeps its explanation.
    if (!outcome.ok && declared.some((d) => d.task === row.task && d.method === row.method)) {
      expect(outcome.error.trim()).not.toBe('');
      return;
    }
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok) return;
    const steps = outcome.solution.steps;
    const titles = steps.map((step) => step.title).join(' | ');
    const task = findLibraryTask(row.task)!;
    if (task.kind === 'distance-point-plane')
      expect(outcome.diagnostics?.kind, 'the public school proof retains checked provenance').toBe('semantic-proof');
    // Twice the row's length: a regrouping of the steps passes, a runaway solution does not.
    expect(steps.length, titles).toBeLessThanOrEqual(row.maxSteps * 2);
  });
});
