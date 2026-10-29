/** These presentation records exercise witness ownership; they issue no theorem or replay authority. */
import { expect, it } from 'vitest';
import type { Application, RuleId } from '../claim/types';
import { factKey } from '../claim/identity';
import { schoolGoalOf } from './schoolProofProjection';
import type { SchoolProofMacro } from './schoolProofProjection';
import { createSchoolProofNarrationIndex } from './schoolProofNarration';
import { SAMPLES } from './schoolProofClaimSamples.testSupport';

const target = SAMPLES['distance-to-line-sq'];
const action = {
  kind: 'school-move' as const,
  rule: 'distance.to-line' as const,
  binding: { kind: 'distance.to-line' as const, point: 'A', line: ['B', 'D'] as const, foot: 'H' },
  target: schoolGoalOf(target),
};
const ref = (app: string) => ({ app, output: 0, fact: factKey(target) });
function macro(id: string): SchoolProofMacro {
  return {
    semanticKey: id,
    action,
    target: factKey(action.target.claim),
    selectedOutput: ref(id),
    requires: [],
    produces: [{ ref: ref(id), claim: target }],
    applications: [id],
    basis: ['distance.to-line'],
  };
}
const app = (id: string, rule: RuleId, premises: readonly string[] = []): Application =>
  ({ id, rule, premises: premises.map(ref), outputs: [target], introduces: [] }) as unknown as Application;

it('switches narration with the exact compatible witness even when its final semantic action is unchanged', () => {
  const index = createSchoolProofNarrationIndex();
  const initial = macro('first-root'),
    later = macro('later-root');
  expect(initial.action).toBe(later.action);
  index.remember(
    initial,
    {
      applications: [app('first-root', 'distance.to-line', ['first-idea']), app('first-idea', 'metric.isosceles-altitude')],
    },
    'distance',
  );
  index.remember(
    later,
    {
      applications: [
        app('later-root', 'distance.to-line', ['later-idea']),
        app('later-idea', 'area.heron'),
        app('unused', 'metric.isosceles-altitude'),
      ],
    },
    'distance',
  );

  // The later compatible continuation has the same final move but a different consumed mathematical argument.
  for (const selected of [initial, later, initial]) {
    const info = index.get(action, selected)!;
    expect(info.ideas).toEqual(['distance.to-line', selected === initial ? 'metric.isosceles-altitude' : 'area.heron']);
  }
  expect(index.get(action)?.ideas).toEqual(['distance.to-line', 'metric.isosceles-altitude']);
  expect(index.get(action, { ...later })).toBeUndefined();
  expect(index.get({ ...action, binding: { ...action.binding, foot: 'X' } }, later)).toBeUndefined();
});

it('names a distance by the normal carrier of its consumed projection, never an unused sibling', () => {
  const index = createSchoolProofNarrationIndex();
  const selected = macro('root');
  const distanceAction = {
    ...action,
    rule: 'distance.perpendicular' as const,
    binding: { kind: 'distance.perpendicular' as const, point: 'A', foot: 'H', plane: 'p' },
  };
  const actual = { ...selected, action: distanceAction };
  const projection = (id: string, foot: string, line: readonly [string, string]) =>
    ({
      ...app(id, 'incidence.normal-projection'),
      binding: { kind: 'incidence.normal-projection', point: 'B', foot, line, plane: 'p' },
    }) as Application;
  index.remember(
    actual,
    {
      applications: [
        { ...app('root', 'distance.perpendicular', ['projection']), binding: distanceAction.binding },
        projection('projection', 'H', ['A', 'C1']),
        projection('unused', 'H', ['B', 'D1']),
      ],
    },
    'distance',
  );
  expect(index.get(distanceAction, actual)?.normalProjection).toEqual(['A', 'C1']);
  const differentFoot = { ...actual };
  index.remember(
    differentFoot,
    {
      applications: [
        { ...app('root', 'distance.perpendicular', ['projection']), binding: distanceAction.binding },
        projection('projection', 'X', ['A', 'C1']),
      ],
    },
    'distance',
  );
  expect(index.get(distanceAction, differentFoot)?.normalProjection).toBeUndefined();
});
