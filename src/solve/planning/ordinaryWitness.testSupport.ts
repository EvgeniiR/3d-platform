/** Real retained search witnesses for source-owned family contracts. */
import { expect } from 'vitest';
import { createOrdinaryFamilySession, type OrdinaryFamilyTask } from '../claim/ordinaryFamily';
import { replay } from '../claim/replay';
import { stableKey } from '../claim/identity';
import type { ReplayedProof, RuleRegistry } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { ordinarySourceChecks } from '../rules/ordinarySourceChecks';

export function retainedOrdinaryWitness(
  task: OrdinaryFamilyTask,
  rules: RuleRegistry,
  accepts: (proof: ReplayedProof) => boolean = () => true,
) {
  expect(Object.values(task.source.points).every(({ origin }) => origin === 'given')).toBe(true);
  const owner = createOrdinaryFamilySession({ task, rules, authority: FIGURE_AUTHORITY, stableChecks: ordinarySourceChecks(rules) });
  let work = 0,
    checked = 0,
    inspected = 0;
  let selected: ReturnType<typeof owner.workspace.materialize> | undefined;
  for (let slice = 0; slice < 2048 && !selected; slice++) {
    owner.advance(16);
    const diagnostic = owner.diagnostics();
    expect(diagnostic.agenda.work).toBeGreaterThanOrEqual(work);
    expect(owner.workspace.edges.length).toBeGreaterThanOrEqual(checked);
    work = diagnostic.agenda.work;
    checked = owner.workspace.edges.length;
    while (inspected < owner.supports.length) {
      const candidate = owner.workspace.materialize(owner.supports[inspected++]);
      const original = replay(owner.workspace.snapshot, candidate.candidate, candidate.store, rules, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      });
      if (original.ok && accepts(original.proof)) {
        selected = candidate;
        break;
      }
    }
    if (diagnostic.agenda.state !== 'running' && diagnostic.extraction.status !== 'running') break;
  }
  expect(selected, stableKey(owner.diagnostics())).toBeDefined();
  if (!selected) throw Error('No checked witness for the requested mathematical method');
  return { owner, ...selected };
}
