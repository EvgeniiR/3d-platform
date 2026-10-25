import { describe, expect, it } from 'vitest';
import { adoptSchoolProofs, sameSchoolProofChoice, schoolProofSearchJob } from './index';
import { expectOk, libraryRequest, openSession, walkToCompletion, type SchoolView } from './schoolProofExploration.testSupport';
import { schoolProofProviderOf } from './schoolProofProvider';
import { searchStateOf, searchWave } from './schoolProofSearch';

/** Tasks whose proofs offer one theorem with its legs, lines or polygon read in several ways. */
const TASKS = ['cube-diagonals-perpendicular', 'cube-midpoint-angle', 'school-prism6-long-diagonal-section'] as const;

/** A session after two search waves, so that several proofs, and with them several readings of one step, are retained. */
function searched(id: string) {
  const request = libraryRequest(id);
  const { session, view } = openSession(request);
  const job = expectOk(schoolProofSearchJob(session, view.state));
  for (const wave of [1, 2] as const)
    expectOk(adoptSchoolProofs(session, view.state, structuredClone([...searchWave(request, job, searchStateOf(job), wave).found])));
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
  it.each(TASKS)('%s offers no two choices with the same title, requirements and consequences', (id) => {
    const twins: string[] = [];
    const numbered: string[] = [];
    for (const pick of [() => 0, (seen: SchoolView) => seen.choices.length - 1]) {
      const { session, view } = searched(id);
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
  }, 180_000);

  it('merges a theorem whose legs, lines or polygon are read in the other order, and nothing that differs', () => {
    const { session } = searched('prism6-diagonals');
    const provider = schoolProofProviderOf(session)!;
    const macros = provider.witnesses.flatMap((witness) => witness.projection.macros);
    const raw = (macro: (typeof macros)[number]) => JSON.stringify([macro.target, macro.action.rule, macro.action.binding]);
    const swapped = (macro: (typeof macros)[number]) => {
      const { binding } = macro.action;
      return binding.kind === 'metric.pythagoras'
        ? JSON.stringify([macro.target, macro.action.rule, { ...binding, a: binding.b, b: binding.a }])
        : undefined;
    };
    const twins = macros.filter((macro) => macros.some((other) => swapped(macro) === raw(other) && raw(other) !== raw(macro)));
    expect(twins.length).toBeGreaterThan(0);
    for (const macro of twins)
      for (const other of macros.filter((entry) => raw(entry) === swapped(macro))) {
        expect(provider.choiceKey(other)).toBe(provider.choiceKey(macro));
        // A path saved under one reading is restored under the other.
        expect(sameSchoolProofChoice(session, macro.action, other.action)).toBe(true);
      }
    const first = macros[0],
      second = macros.find((macro) => provider.choiceKey(macro) !== provider.choiceKey(first))!;
    expect(sameSchoolProofChoice(session, first.action, second.action)).toBe(false);
    // Different content stays different: two readings of one goal that need different facts are two ways.
    const byTarget = new Map<string, Set<string>>();
    for (const macro of macros) byTarget.set(macro.target, (byTarget.get(macro.target) ?? new Set()).add(provider.choiceKey(macro)));
    expect([...byTarget.values()].some((keys) => keys.size > 1)).toBe(true);
  });
});
