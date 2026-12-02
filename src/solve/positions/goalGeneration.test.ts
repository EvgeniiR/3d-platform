/** A contained line is parallel to the opposite prism base. */
import { expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { preparePosition } from './prepare';
import { solvePreparedPosition, positionGoalPolicy } from './solve';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POSITION_ADAPTER_RULES } from './registry';

it('proves the advertised prism line-plane task through the common source and theorem agenda', () => {
  const task = LIBRARY.find((entry) => entry.id === 'supplement1-prism-proof-a1l-abc')!;
  const input = { ...libraryInput(task).input, method: 'synthetic' as const };
  const prepared = preparePosition('prove-line-plane-parallel', input);
  if (prepared.status !== 'ready') throw new Error(prepared.reason);
  expect(prepared.goal.kind).toBe('line-plane-parallel');
  const result = solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES });
  if (result.status !== 'proved')
    throw new Error(result.status + ':' + ('error' in result ? result.error : 'reason' in result ? result.reason : ''));

  const store = Object.fromEntries(result.proof.applications.map((app) => [app.id, app]));
  const root = store[result.proof.root.app];
  expect(root.binding.kind).toBe('position.line-in-parallel-plane');
  const [containment, bases] = root.premises;
  expect(store[containment.app].rule).toBe('incidence.line-in-plane');
  expect(store[containment.app].outputs[containment.output].kind).toBe('line-in-plane');
  expect(store[bases.app].rule).toBe('position.prism-base-planes');
  expect(store[bases.app].outputs[bases.output].kind).toBe('planes-parallel');

  const placement = store[containment.app].premises.find((ref) => store[ref.app].rule === 'incidence.affine');
  expect(placement).toBeDefined();
  const division = store[placement!.app].premises.find((ref) => store[ref.app].outputs[ref.output].kind === 'division');
  expect(division).toBeDefined();
  expect(store[division!.app].rule).toBe('source.admit');

  const certificate = {
    root: result.proof.root,
    applications: result.proof.applications.map((app) => app.id),
  };
  const check = (evidence: typeof store) =>
    replay(result.snapshot, certificate, evidence, POSITION_ADAPTER_RULES, undefined, FIGURE_AUTHORITY, {
      context: prepared.context,
      goalPolicy: positionGoalPolicy(result.snapshot, prepared.question),
    });
  expect(check(store)).toMatchObject({ ok: true });
  for (const ref of [containment, bases, division!]) {
    const evidence = { ...store };
    delete evidence[ref.app];
    expect(check(evidence)).toMatchObject({ ok: false });
  }
});
