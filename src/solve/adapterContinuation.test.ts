import { freezeConstructorCatalogue } from './planning/constructorCatalogue';
import { expect, it } from 'vitest';
import { parseExact } from '../math/parse';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { application, ref } from './claim/core.testSupport';
import { withCompetitionScope, type CompetitionScope } from './claim/competitionScope';
import { auxiliaryId, freezeSnapshot } from './claim/identity';
import { replay } from './claim/replay';
import type { CompetitionPlan } from './claim/competition';
import type { ProofContext } from './claim/types';
import { prepareMeasure } from './measures/prepare';
import { MEASURE_RULES } from './measures/registry';
import { measureGoalPolicy, solvePreparedMeasure } from './measures/solve';
import { preparePointPlane } from './pointPlane/prepare';
import { pointPlaneMethodPolicy } from './pointPlane/pointPlaneMethodPolicy';
import { solvePreparedPointPlane } from './pointPlane/solve';
import { FIGURE_AUTHORITY } from './rules/figureSources';
import { POINT_PLANE_RULES } from './rules/pointPlaneRegistry';
import { prepareOrdinarySection } from './sections/ordinary';
import { SECTION_RULES } from './sections/registry';
import { sectionGoalPolicy } from './sections/goalPolicy';
import { solvePreparedSection } from './sections/solve';
import { SECTION_AUTHORITY } from './rules/sectionSources';

function constructionScope(context: ProofContext): CompetitionScope {
  return {
    id: 'adapter-construction-union',
    continuation: (_competition, plan: CompetitionPlan) => {
      const definition = { kind: 'midpoint' as const, a: 'B', b: 'C' },
        point = auxiliaryId(definition),
        { id: _id, ...base } = plan.snapshot,
        record = { origin: 'auxiliary' as const, definition },
        catalogue = plan.snapshot.constructors
          ? freezeConstructorCatalogue(plan.snapshot, { [point]: record }, [], plan.snapshot.constructors.limits)
          : null,
        snapshot = freezeSnapshot({
          ...base,
          points: { ...base.points, [point]: record },
          ...(catalogue?.ok ? { constructors: catalogue.catalogue } : {}),
        }),
        constructor = application(
          snapshot,
          { kind: 'construction.midpoint', point, a: 'B', b: 'C' },
          [],
          [{ kind: 'division', point, a: 'B', b: 'C', t: parseExact('1/2') }],
          [point],
        );
      return [
        {
          snapshot,
          context,
          applications: [constructor],
          outputs: [ref(constructor)],
          required: [],
        },
      ];
    },
  };
}

it('publishes an ordinary measure against its authenticated construction union and original target policy', () => {
  const input = assembleSolveInput({
      scene: templateScene('cube', { a: '4' }),
      taskKind: 'triangle-area',
      slots: { tri: ['A', 'B', 'C'] },
    }),
    task = prepareMeasure('triangle-area', input);
  if (task.status !== 'ready') throw Error(task.reason);
  const result = withCompetitionScope(constructionScope(task.context), () => solvePreparedMeasure(task));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  if (!task.source) throw Error('The original source is required');
  expect(task.source.id).not.toBe(result.snapshot.id);
  expect(result.value.squared).toEqual(parseExact('64'));
  expect(result.proof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  expect(
    replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, {}, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    }).ok,
  ).toBe(true);
});

it('keeps point-plane certificates and final publication on the adopted snapshot', () => {
  const input = assembleSolveInput({
      scene: templateScene('general-tetrahedron', { a: '3', b: '4', h: '6', angle: '90', foot: 'A' }),
      taskKind: 'distance-point-plane',
      slots: { point: ['A'], plane: ['B', 'C', 'D'] },
    }),
    task = preparePointPlane(input);
  if (task.status !== 'ready') throw Error(task.reason);
  const result = withCompetitionScope(constructionScope(task.context), () => solvePreparedPointPlane(task, { rules: POINT_PLANE_RULES }));
  expect(result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  expect(task.source.id).not.toBe(result.snapshot.id);
  expect(result.squared).toEqual(parseExact('144/29'));
  expect(result.checkedProof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  const root = result.applications[result.proof.root.app].outputs[result.proof.root.output];
  if (root.kind !== 'distance-sq') throw Error('Expected distance root');
  expect(
    replay(result.snapshot, result.proof, result.applications, POINT_PLANE_RULES, {}, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: pointPlaneMethodPolicy(result.snapshot, root, result.argumentPlan),
    }).ok,
  ).toBe(true);
});

it('rebuilds ordinary section publication and task-order rendering for the authenticated union', () => {
  const input = assembleSolveInput({
      scene: templateScene('cube', { a: '4' }),
      taskKind: 'section',
      slots: { target: ['figure'], plane: ['B', 'D', 'A1'] },
    }),
    task = prepareOrdinarySection(input, 'section');
  if (task.status !== 'ready') throw Error(task.reason);
  const result = withCompetitionScope(constructionScope(task.context), () => solvePreparedSection(task, { candidateBudget: 1 }));
  expect(result.status, 'error' in result ? result.error : 'reason' in result ? result.reason : result.status).toBe('proved');
  if (result.status !== 'proved' || result.kind !== 'section') throw Error(result.status);
  expect(task.source?.base.id).not.toBe(result.snapshot.id);
  expect(result.squaredArea).toEqual(parseExact('192'));
  expect(result.presentation).toBe('task-order');
  expect(result.proof.snapshot).toBe(result.snapshot.id);
  expect(result.solution.steps.length).toBeGreaterThan(0);
  expect(
    replay(result.snapshot, result.candidate, result.store, SECTION_RULES, { goalCorners: 0, auxiliaries: 8 }, SECTION_AUTHORITY, {
      context: task.context,
      goalPolicy: sectionGoalPolicy(result.snapshot, task.context),
    }).ok,
  ).toBe(true);
});
