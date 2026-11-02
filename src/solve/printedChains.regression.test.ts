/** Every equality a solution prints is true: a chain, and the rows that state one quantity, evaluate to one number. */
import { expect, it } from 'vitest';
import { libraryInput, sampledBook, supportedLibraryMethods } from '../tasks/libraryCorpus.testSupport';
import { printedChainFailures } from '../math/printedArithmetic.testSupport';
import { solve } from './solvers';

/** Entries whose chains lost their brackets, or joined two angles, once: always read. `DEEP=1` reads the whole book. */
const ALWAYS = [
  'school-pyramid8-volume',
  'school-pyramid12-volume',
  'school-prism8-surface',
  'school-prism12-surface',
  'school-pyramid12-axial-section',
  'supplement1-prism-kb1c1',
];

it.each(sampledBook(ALWAYS).map((task) => [task.id, task] as const))(
  '%s prints only true equalities in every advertised method',
  (_id, task) => {
    for (const method of supportedLibraryMethods(task)) {
      const result = solve(task.kind, { ...libraryInput(task).input, method });
      // Whether a method solves is the coverage tests' question; this one reads what a solution prints. The entries named above must print.
      if (ALWAYS.includes(task.id) && method === 'synthetic') expect(result.ok, `${task.id}/${method}`).toBe(true);
      if (!result.ok) continue;
      for (const step of result.solution.steps) expect(printedChainFailures(step.lines), `${task.id}/${method}: ${step.title}`).toEqual([]);
    }
  },
);
