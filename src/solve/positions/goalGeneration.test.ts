/** A contained direction transfers through a certified pair of parallel native planes. */
import { expect, it } from 'vitest';
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { preparePosition } from './prepare';
import { solvePreparedPosition, positionGoalPolicy } from './solve';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { POSITION_ADAPTER_RULES } from './registry';

it('proves the advertised prism line-plane task with all specialized planners disabled', () => {
  const task = LIBRARY.find((entry) => entry.id === 'supplement1-prism-proof-a1l-abc')!;
  const input = { ...libraryInput(task).input, method: 'synthetic' as const };
  const prepared = preparePosition('prove-line-plane-parallel', input, { planners: [], concurrencyPlanners: [] });
  if (prepared.status !== 'ready') throw new Error(prepared.reason);
  expect(prepared.plans.every((plan) => plan.recipe.id.startsWith('goal.position.'))).toBe(true);
  expect(prepared.plans.some((plan) => plan.recipe.demands.some((d) => d.binding.kind === 'section.plane-direction-transfer'))).toBe(true);
  const result = solvePreparedPosition(prepared, { rules: POSITION_ADAPTER_RULES });
  if (result.status !== 'proved')
    throw new Error(result.status + ':' + ('error' in result ? result.error : 'reason' in result ? result.reason : ''));
  expect(result.proof.applications.some((app) => app.rule === 'section.plane-direction-transfer')).toBe(true);
  expect(result.proof.applications.some((app) => app.rule === 'position.native-outside')).toBe(true);
  const store = Object.fromEntries(result.proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      result.snapshot,
      {
        root: result.proof.root,
        applications: result.proof.applications.map((app) => app.id),
      },
      store,
      POSITION_ADAPTER_RULES,
      undefined,
      FIGURE_AUTHORITY,
      {
        context: prepared.context,
        goalPolicy: positionGoalPolicy(result.snapshot, prepared.question),
      },
    ),
  ).toMatchObject({ ok: true });
});
