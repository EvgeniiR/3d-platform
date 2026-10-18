/** Cheap theorem replay and continuation checks; full public/range cases live in the regression file. */
import { expect, it } from 'vitest';
import { RAD_ONE, radEq } from '../math/rad';
import { replay } from './claim/replay';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { prepareSectionSource } from './sections/prepare';
import { SECTION_RULES } from './sections/registry';
import { sourceTraceSectionBoundaries } from './sections/sourceTraceSectionStrategies';
import {
  prepareTraceContinuation,
  schoolSegmentPlaneContinuation,
  TRACE_MEASURE_RULES,
  traceMeasureGoalPolicy,
} from './traceSchoolContinuation';
import { prismMeetingTrace, replayTraceBoundary, reviewedTraceInput } from './traceOptimization.testSupport';

it('retains X and L and independently replays both signed similarity arguments', () => {
  const { input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk');
  const { trace, meeting } = prismMeetingTrace(input);
  const prepared = prepareTraceContinuation('segment-plane-ratio', input, trace, meeting);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const result = schoolSegmentPlaneContinuation('segment-plane-ratio', input, trace, meeting);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Expected checked proof' : result.error);
  const proof = result.diagnostics.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  expect(root.kind === 'length-ratio-sq' && radEq(root.value, RAD_ONE)).toBe(true);
  expect(Object.values(prepared.names).sort()).toEqual(['L', 'X']);
  expect(proof.applications.filter((app) => app.introduces.length)).toHaveLength(2);
  expect(proof.applications.filter((app) => app.rule === 'section.triangle-scale')).toHaveLength(2);
  const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
  expect(
    replay(
      prepared.snapshot,
      { root: proof.root, applications: proof.applications.map((app) => app.id) },
      store,
      TRACE_MEASURE_RULES,
      {},
      SECTION_AUTHORITY,
      { context: proof.context, goalPolicy: traceMeasureGoalPolicy(prepared.snapshot, prepared.question, prepared.target) },
    ).ok,
  ).toBe(true);
  expect(result.solution.argument).toBe('school');
  expect(result.solution.steps).toHaveLength(5);
  expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(5);
  expect(result.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
  for (const [index, labels] of [
    [1, ['B', 'C', 'X', 'N', 'K']],
    [3, ['L', 'C', 'X', 'A', 'M']],
  ] as const) {
    const visible = result.solution.steps[index].cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : []));
    expect(labels.every((label) => visible.includes(label))).toBe(true);
  }
});

it('generates and independently replays a complete opposite-face contour with one exterior point', () => {
  const { input } = reviewedTraceInput('supplement1-cube-hexagon');
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const generated = sourceTraceSectionBoundaries(admitted);
  const recipe = generated.plans[0];
  expect(Object.keys(recipe.auxiliaries).length - recipe.goalCorners.length).toBe(1);
  expect(recipe.traceEvents.filter((event) => event.kind === 'parallel')).toHaveLength(2);
  const { snapshot, archive, boundary, verified } = replayTraceBoundary(admitted, recipe);
  expect(verified.ok).toBe(true);
  const app = archive[boundary.ref.app];
  const premises = app.premises.map((ref) => archive[ref.app].outputs[ref.output]);
  const rule = SECTION_RULES.find((entry) => entry.id === 'section.boundary')!;
  expect(
    rule.check(
      snapshot,
      app.binding,
      premises.filter((fact) => fact.kind !== 'division'),
    ),
  ).toBeNull();
});

import { prepareSection } from './sections/prepare';
import { solvePreparedSection } from './sections/solve';
import { SECTION_AREA_PLANNERS } from './sections/registry';
it('renders the checked interior-anchor prism continuation without a detached incidence block', () => {
  const { input } = reviewedTraceInput('supplement1-prism-klm');
  const prepared = prepareSection({ ...input, method: 'synthetic' }, 'section', SECTION_AREA_PLANNERS);
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  const plan = prepared.plans.find((candidate) => candidate.recipe.id === 'section.parallel-face.prism-interior-anchor.corners.area')!;
  const result = solvePreparedSection({ ...prepared, plans: [plan] });
  if (result.status !== 'proved') throw Error(`${result.status}:${'error' in result ? result.error : ''}`);
  expect(result.solution.steps.length).toBeLessThanOrEqual(15);
  expect(result.solution.steps.every((step) => step.title && step.lines.length && step.cues.length)).toBe(true);
  expect(result.solution.answerTex).toContain('67');
});

import { solve } from './solvers';
it('states the constructed contour and ordered vertices in one final stage', () => {
  const { task, input } = reviewedTraceInput('supplement1-prism-construct-section-pentagon');
  const result = solve(task.kind, input);
  if (!result.ok) throw Error(result.error);
  expect(result.solution.steps.filter((step) => step.id === 'traces-close')).toHaveLength(1);
  expect(result.solution.steps.some((step) => step.id === 'traces-vertices')).toBe(false);
  expect(result.solution.steps.at(-1)!.lines.length).toBeGreaterThanOrEqual(2);
  expect(result.solution.steps.at(-1)!.cues.some((cue) => cue.kind === 'polygon')).toBe(true);
  expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
});

import { assembleSolveInput } from '../tasks/taskSolveInput';
it('preserves renamed authored points through the retained meeting definitions', () => {
  const { task, input } = reviewedTraceInput('supplement1-prism-plane-bm-parallel-nk');
  const scene = structuredClone(input.scene!);
  const names: Record<string, string> = { A: 'E', C: 'F', M: 'U', N: 'V', K: 'W' };
  scene.points = scene.points.map((point) => ({ ...point, name: names[point.id] ?? point.name }));
  const renamed = {
    ...assembleSolveInput({
      scene,
      taskKind: task.kind,
      slots: {
        plane: { refs: ['B', 'M', 'N', 'K'], form: 'parallel-line' },
        from: ['A'],
        to: ['C'],
      },
    }),
    method: 'traces' as const,
  };
  const { trace, meeting } = prismMeetingTrace(renamed);
  const result = schoolSegmentPlaneContinuation('segment-plane-ratio', renamed, trace, meeting);
  if (!result.ok) throw Error(result.error);
  const labels = result.solution.steps.flatMap((step) => step.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : [])));
  expect(['E', 'F', 'U', 'V', 'W', 'X', 'L'].every((label) => labels.includes(label))).toBe(true);
});
