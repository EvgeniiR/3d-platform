import { describe, expect, it } from 'vitest';
import { findLibraryTask } from '../../tasks/library';
import { libraryInput, librarySolve } from '../../tasks/libraryCorpus.testSupport';
import { VOLUME_IDEA_ID } from '../templates/volumeIntro';
import refusalsJson from './bench-refusals.json';
import { PREFERENCES, type Preference } from './preferences';
import { parseRefusals } from './refusals';

/** The sentence a method refuses with when its volume would rest on the height the task asks for. */
const HEIGHT_GIVEN = 'Высота, на которой держится объём';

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
    expect(outcome.ok, outcome.ok ? '' : outcome.error).toBe(true);
    if (!outcome.ok) return;
    const steps = outcome.solution.steps;
    const titles = steps.map((step) => step.title).join(' | ');
    const task = findLibraryTask(row.task)!;
    if (task.kind === 'distance-point-plane') {
      expect(outcome.diagnostics?.kind, 'the public school proof retains checked provenance').toBe('semantic-proof');
      if (outcome.diagnostics?.kind !== 'semantic-proof') return;
      const volume = outcome.diagnostics.proof.applications.some((app) => app.rule === 'distance.from-volume');
      expect(typeof row.argument === 'string' ? [row.argument] : row.argument, titles).toContain(volume ? 'volume' : 'geometric');
      const opening = 'Найдём объём независимо от искомого расстояния, затем используем d = 3V/S.';
      if (volume) expect(steps[0]?.note, 'the first teaching paragraph explains the volume method').toContain(opening);
      else expect(steps[0]?.note).not.toContain(opening);
    } else {
      expect(typeof row.argument === 'string' ? [row.argument] : row.argument, titles).toContain(
        steps[0]?.id === VOLUME_IDEA_ID ? 'volume' : 'geometric',
      );
    }
    // Twice the row's length: a regrouping of the steps passes, a runaway solution does not.
    expect(steps.length, titles).toBeLessThanOrEqual(row.maxSteps * 2);
    if (row.step)
      expect(
        steps.map((step) => step.title),
        'the textbook step',
      ).toContain(row.step);
    if (row.theorem)
      expect(
        steps.some((step) => (step.note ?? '').includes(row.theorem!)),
        'the named theorem',
      ).toBe(true);
  });
});
