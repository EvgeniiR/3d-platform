import { describe, expect, it } from 'vitest';
import { adoptSchoolProofs, sameSchoolProofChoice, schoolProofSearchJob } from './index';
import {
  expectOk,
  libraryRequest,
  openSession,
  searchUntil,
  walkToCompletion,
  type SchoolView,
} from './schoolProofExploration.testSupport';
import { schoolProofProviderOf } from './schoolProofProvider';

/** Tasks whose proofs offer one theorem with its legs, lines or polygon read in several ways. */
const TASKS = ['cube-diagonals-perpendicular', 'cube-midpoint-angle', 'school-prism6-long-diagonal-section'] as const;

/** Duplicate sweeps inspect a bounded live prefix; the raw-symmetry case below requires a real searched adoption. */
async function searched(id: string, ready?: (session: ReturnType<typeof openSession>['session']) => boolean) {
  const request = libraryRequest(id);
  const { session, view } = openSession(request);
  const job = expectOk(schoolProofSearchJob(session, view.state));
  let adopted = 0,
    slices = 0;
  const found = await searchUntil(request, job, (batch) => {
    if (batch.length) adopted += expectOk(adoptSchoolProofs(session, view.state, structuredClone([...batch]))).adoption.adopted;
    return ready ? adopted > 0 && ready(session) : ++slices >= 8;
  });
  if (ready) {
    expect(found.length).toBeGreaterThan(0);
    expect(adopted).toBeGreaterThan(0);
  }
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

  it('merges a theorem whose legs, lines or polygon are read in the other order, and nothing that differs', async () => {
    const { session } = await searched('prism6-diagonals', (candidate) => {
      const macros = schoolProofProviderOf(candidate)!.witnesses.flatMap((witness) => witness.projection.macros);
      return macros.some(
        (macro) =>
          macro.action.binding.kind === 'metric.pythagoras' &&
          macros.some((other) => {
            const binding = macro.action.binding;
            return (
              binding.kind === 'metric.pythagoras' &&
              macro.target === other.target &&
              JSON.stringify({ ...binding, a: binding.b, b: binding.a }) === JSON.stringify(other.action.binding) &&
              JSON.stringify(binding) !== JSON.stringify(other.action.binding)
            );
          }),
      );
    });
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
