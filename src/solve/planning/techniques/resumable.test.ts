import { expect, it } from 'vitest';
import { parseExact } from '../../../math/parse';
import { auxiliaryId } from '../../claim/identity';
import { templateScene } from '../../../test/scenes';
import { createFigureSnapshot } from '../../rules/figureSources';
import { POINT_LINE_RULES } from '../../pointLine/registry';
import { withCompetitionScope } from '../../claim/competitionScope';
import { createGenerationSession } from '../generationSession';
import { prepareResumableGoalPlans } from '../goalPlan';
import { defineGoalTechnique } from './types';

it('publishes a closed technique world while another role reader still has deferred work', () => {
  const scene = templateScene('cube', { a: '4' });
  const source = createFigureSnapshot(scene, ['A', 'B', 'C'], {}, {});
  if (!source) throw Error('Missing admitted source');
  const fast = defineGoalTechnique({
    language: 'goal-graph',
    id: 'a-fast',
    goals: ['distance-point-line'],
    argument: 'geometry',
    *roles() {
      yield { key: 'fast', constructions: 0 };
    },
    propose() {
      return { root: { kind: 'length-sq', segment: ['A', 'B'] }, auxiliaries: {}, planes: {}, rows: [] };
    },
  });
  let slowRoles = 0;
  const slow = defineGoalTechnique({
    language: 'goal-graph',
    id: 'z-slow',
    goals: ['distance-point-line'],
    argument: 'geometry',
    *roles() {
      for (let at = 0; at < 100_000; at++) {
        slowRoles++;
        yield { key: String(at), constructions: 0 };
      }
    },
    propose() {
      return null;
    },
  });
  const generation = createGenerationSession();
  let plans: ReturnType<typeof prepareResumableGoalPlans>['plans'] = [];
  for (let slice = 0; slice < 64 && !plans.length; slice++) {
    generation.beginSlice();
    plans = withCompetitionScope({ id: 'independent-role-readers', generation }, () =>
      prepareResumableGoalPlans(
        { kind: 'distance-point-line', point: 'A', line: ['B', 'C'] },
        source,
        { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
        POINT_LINE_RULES,
        () => source,
        {
          publisher: { id: 'control', goalPolicy: 'control', presentation: 'control', requiredChapters: [] },
          constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
          expansionDepth: 6,
        },
        'distance',
        [fast, slow],
      ),
    ).plans;
  }
  expect(plans.map(({ plan }) => plan.id)).toContain('technique.a-fast#fast');
  expect(slowRoles).toBeLessThan(100_000);
  expect(generation.runnable).toBe(true);
  expect(generation.resourcePause).toBeUndefined();
});

it('reconstructs separate requested role declarations in one bounded source cache and refuses a foreign role key', () => {
  const scene = templateScene('cube', { a: '4' });
  const source = createFigureSnapshot(scene, ['A', 'B', 'C'], {}, {});
  if (!source) throw Error('Missing admitted source');
  const constructed: number[] = [];
  const technique = defineGoalTechnique<import('./types').TechniqueRole & { readonly at: number }>({
    language: 'goal-graph',
    id: 'target-control',
    goals: ['distance-point-line'],
    argument: 'geometry',
    *roles() {
      yield { key: 'zero', constructions: 1, at: 0 };
      yield { key: 'one', constructions: 1, at: 1 };
    },
    propose(_goal, role) {
      constructed.push(role.at);
      const definition = { kind: 'division' as const, a: 'A', b: 'B', t: parseExact(role.at ? '1/3' : '1/2') };
      const point = auxiliaryId(definition);
      return {
        root: { kind: 'length-sq', segment: ['A', point] },
        auxiliaries: { [point]: { origin: 'auxiliary', definition } },
        planes: {},
        rows: [],
        metricFrame: ['A', 'B', point],
      };
    },
  });
  const generation = createGenerationSession();
  const reconstruct = (key: string) => {
    let result: ReturnType<typeof prepareResumableGoalPlans> | undefined;
    for (let slice = 0; slice < 64; slice++) {
      generation.beginSlice();
      result = withCompetitionScope({ id: 'requested-role', generation, reconstructionTarget: `technique.target-control#${key}` }, () =>
        prepareResumableGoalPlans(
          { kind: 'distance-point-line', point: 'A', line: ['B', 'C'] },
          source,
          { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
          POINT_LINE_RULES,
          (proposal) => createFigureSnapshot(scene, ['A', 'B', 'C'], proposal.planes, proposal.auxiliaries),
          {
            publisher: { id: 'control', goalPolicy: 'control', presentation: 'control', requiredChapters: [] },
            constructors: { auxiliaries: 3, depth: 3, enumeration: 64 },
            expansionDepth: 6,
          },
          'distance',
          [technique],
        ),
      );
      if (result.plans.length || !generation.runnable) break;
    }
    return result!;
  };
  const first = reconstruct('zero'),
    second = reconstruct('one');
  expect(first.plans.map(({ plan }) => plan.id)).toEqual(['technique.target-control#zero']);
  expect(second.plans.map(({ plan }) => plan.id)).toEqual(['technique.target-control#one']);
  expect(first.plans[0].snapshot.id).not.toBe(second.plans[0].snapshot.id);
  expect(constructed).toEqual([0, 1]);
  expect(reconstruct('foreign-source-role').plans).toEqual([]);
  expect(constructed).toEqual([0, 1]);
});
