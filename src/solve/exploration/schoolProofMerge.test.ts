import { describe, expect, it } from 'vitest';
import { adoptSchoolProofs, schoolProofSearchJob } from './index';
import {
  expectOk,
  libraryRequest,
  openSession,
  searchUntil,
  walkToCompletion,
  type SchoolView,
} from './schoolProofExploration.testSupport';

/** Tasks whose proofs offer one theorem with its legs, lines or polygon read in several ways. */
const TASKS = ['cube-diagonals-perpendicular', 'cube-midpoint-angle', 'school-prism6-long-diagonal-section'] as const;

/** Duplicate sweeps inspect a bounded live prefix of the search. */
async function searched(id: string) {
  const request = libraryRequest(id);
  const { session, view } = openSession(request);
  const job = expectOk(schoolProofSearchJob(session, view.state));
  let slices = 0;
  await searchUntil(request, job, (batch) => {
    if (batch.length) expectOk(adoptSchoolProofs(session, view.state, structuredClone([...batch])));
    return ++slices >= 8;
  });
  return { session, view: expectOk(session.view()) };
}
/** What the teacher reads of a choice: its title, what it requires and what it produces. */
const visible = (choice: SchoolView['choices'][number]) =>
  JSON.stringify([
    choice.presentation?.title,
    (choice.requiresPresentation ?? []).map((entry) => entry.title).sort(),
    (choice.producesPresentation ?? []).map((entry) => entry.title).sort(),
  ]);

describe('ways that look the same are one way', () => {
  it.each(TASKS)(
    '%s offers no two choices with the same title, requirements and consequences',
    async (id) => {
      const twins: string[] = [];
      const numbered: string[] = [];
      for (const pick of [() => 0, (seen: SchoolView) => seen.choices.length - 1]) {
        const { session, view } = await searched(id);
        walkToCompletion(session, view, pick, (seen) => {
          // Every open goal, not only the focused one, offers its own ways.
          for (const goal of seen.openGoals) {
            const at = goal.status === 'choose-method' ? expectOk(session.view(seen.state, goal.ref)) : seen;
            const shown = at.choices.map(visible);
            for (const [index, choice] of shown.entries()) if (shown.indexOf(choice) !== index) twins.push(choice);
            for (const choice of at.choices)
              if (/\(вариант \d+\)/.test(choice.presentation?.title ?? '')) numbered.push(choice.presentation!.title);
          }
        });
      }
      expect(twins).toEqual([]);
      expect(numbered).toEqual([]);
    },
    180_000,
  );
});
