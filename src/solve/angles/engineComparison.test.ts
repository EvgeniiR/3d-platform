import { afterEach, expect, it, vi } from 'vitest';
import { parseExact } from '../../math/parse';
import { radEq } from '../../math/rad';
import { setAppLocale } from '../../i18n/locale';
import { compete, type CompetitionEngine } from '../claim/competition';
import { GOAL, R, X, Y, application, ref, fixtureAuthority, graphRule, source, world } from '../claim/core.testSupport';
import { factKey, stableKey } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import * as searchModule from '../claim/search';
import type { Claim, RuleBinding } from '../claim/types';
import { ANGLE_RULES } from './registry';
import { angleEngineFixtures } from './engineComparison.testSupport';
import { solveAngle, solvePreparedAngle } from './solve';
import type { SolveInput } from '../types';

afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

it('preserves the independently enumerated tiny complete support set under both engines', () => {
  const snapshot = world();
  const direct: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };
  const middle: RuleBinding = { kind: 'metric.pythagoras', at: 'A', a: 'B', b: 'C' };
  const indirect: RuleBinding = { kind: 'distance.zero', point: 'D', plane: 'base' };
  const rules = [source(), graphRule(direct, [R], [Y, GOAL]), graphRule(middle, [R], [X]), graphRule(indirect, [X], [Y, GOAL])];
  const goal = (c: Claim) => factKey(c) === factKey(GOAL);
  const admitted = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [R]);
  const step = application(snapshot, middle, [ref(admitted)], [X]);
  const short = application(snapshot, direct, [ref(admitted)], [Y, GOAL]);
  const long = application(snapshot, indirect, [ref(step)], [Y, GOAL]);
  const signature = (context: unknown, root: unknown, apps: readonly ReturnType<typeof application>[]) =>
    stableKey({ context, root, applications: [...apps].sort((a, b) => a.id.localeCompare(b.id)) });
  const expected = [
    signature(PILOT_PROOF_CONTEXT, ref(short, 1), [admitted, short]),
    signature(PILOT_PROOF_CONTEXT, ref(long, 1), [admitted, step, long]),
  ].sort();
  for (const engine of ['compact', 'inference'] as CompetitionEngine[]) {
    let supports: string[] = [];
    const outcome = compete({
      engine,
      plans: [{ id: 'tiny', snapshot, rules, goal, goalPolicy: { id: 'tiny-goal', accept: () => true } }],
      context: PILOT_PROOF_CONTEXT,
      authority: fixtureAuthority,
      registry: rules,
      renderPolicy: { id: 'tiny-render', split: (block) => [block.applications.map((a) => a.id)] },
      readValue: (_p, c) => (c.kind === 'distance-sq' ? c.value : null),
      equalValues: radEq,
      finalize: () => ({}),
      observeCandidates: (pool) => {
        supports = pool.candidates
          .map((candidate) => {
            const checked = replay(snapshot, candidate.candidate, candidate.store, rules, candidate.limits, fixtureAuthority, {
              context: PILOT_PROOF_CONTEXT,
            });
            expect(checked.ok).toBe(true);
            expect(candidate.proof.root.output).toBe(1);
            return signature(candidate.proof.context, candidate.proof.root, candidate.proof.applications);
          })
          .sort();
      },
    });
    expect(outcome.status).toBe('proved');
    expect(outcome.stats.caps).toEqual([]);
    expect(supports).toEqual(expected);
  }
});

it('routes an actual native angle through explicit inference without changing the default control', () => {
  setAppLocale('en');
  const fixture = angleEngineFixtures()[0],
    before = stableKey(fixture.task);
  const search = vi.spyOn(searchModule, 'search');
  const control = solvePreparedAngle(fixture.task, { rules: ANGLE_RULES, engine: 'compact' });
  expect(control.status).toBe('proved');
  expect(search.mock.calls.every(([r]) => r.workspace === undefined)).toBe(true);
  search.mockClear();
  const inferred = solvePreparedAngle(fixture.task, { rules: ANGLE_RULES, engine: 'inference' });
  expect(inferred.status).toBe('proved');
  if ('attempts' in inferred) for (const attempt of inferred.attempts) expect(attempt.found.agenda?.inference?.inheritedTemplates).toBe(0);
  expect(search.mock.calls.length).toBeGreaterThan(0);
  expect(search.mock.calls.every(([r]) => !!r.workspace && r.retainWorkspace === undefined)).toBe(true);
  expect(new Set(search.mock.calls.map(([r]) => r.workspace)).size).toBe(search.mock.calls.length);
  if (control.status !== 'proved' || inferred.status !== 'proved') throw Error('Expected native proof');
  expect(radEq(inferred.value.cosSquared, parseExact('0'))).toBe(true);
  expect(control.value).toEqual(inferred.value);
  expect(control.selection?.objective).toBe(inferred.selection?.objective);
  expect(inferred.selection?.measurement?.policy).toBe(control.selection?.measurement?.policy);
  expect(inferred.proof.context).toEqual(fixture.task.context);
  expect(stableKey(fixture.task)).toBe(before);
});

it('rejects engineering engine selection for other angle kinds', () => {
  expect(() => solveAngle('angle-line-plane', {} as SolveInput, { rules: ANGLE_RULES, engine: 'compact' })).toThrow(
    'only supports angle-lines',
  );
  const task = angleEngineFixtures()[0].task;
  expect(() =>
    solvePreparedAngle(
      { ...task, question: { kind: 'angle-line-plane', target: { kind: 'line-plane', line: ['A', 'B'], plane: 'base' } } },
      { rules: ANGLE_RULES, engine: 'inference' },
    ),
  ).toThrow('only supports angle-lines');
});
