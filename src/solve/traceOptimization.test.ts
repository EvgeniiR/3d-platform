import { displayName, escapeName } from '../math/format';
/** Cheap theorem replay and continuation checks; full public/range cases live in the regression file. */
import { expect, it } from 'vitest';
import { RAD_ONE, radEq } from '../math/rad';
import { replay } from './claim/replay';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { SECTION_RULES } from './sections/registry';
import {
  prepareTraceContinuation,
  schoolSegmentPlaneContinuation,
  TRACE_MEASURE_RULES,
  traceMeasureGoalPolicy,
} from './traceSchoolContinuation';
import { prismMeetingTrace, checkedTraceBoundary, reviewedTraceInput } from './traceOptimization.testSupport';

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
  expect(result.solution.steps).toHaveLength(4);
  expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
  expect(result.solution.steps.every((step) => step.cues.length > 0)).toBe(true);
  const label = (id: string) =>
    displayName(result.diagnostics?.kind === 'semantic-proof' ? (result.diagnostics.names?.[id] ?? prepared.names[id] ?? id) : id);
  for (const labels of [
    ['B', 'C', 'X', 'N', 'K'],
    ['L', 'C', 'X', 'A', 'M'],
  ]) {
    const application = proof.applications.find(
      (app) =>
        app.binding.kind === 'section.triangle-scale' &&
        [...new Set([...app.binding.first, ...app.binding.second].map(label))].sort().join() === [...labels].sort().join(),
    );
    expect(application).toBeDefined();
    const owner = result.solution.steps.find(
      (step) => result.diagnostics?.kind === 'semantic-proof' && result.diagnostics.blocks[step.id]?.includes(application!.id),
    );
    expect(owner).toBeDefined();
    const visible = owner!.cues.flatMap((cue) => (cue.kind === 'point' ? [cue.label] : []));
    expect(labels.every((label) => visible.includes(label))).toBe(true);
  }
});

it('generates and independently replays a complete opposite-face contour with one exterior point', () => {
  const { input } = reviewedTraceInput('supplement1-cube-hexagon');
  const { snapshot, archive, boundary: app, verified, events, exteriorCount } = checkedTraceBoundary(input);
  expect(exteriorCount).toBe(1);
  expect(events.filter((event) => event.kind === 'parallel')).toHaveLength(2);
  expect(verified.ok).toBe(true);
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

import { solveSection } from './sections/solve';
it('renders the checked interior-anchor prism continuation without a detached incidence block', () => {
  const { input } = reviewedTraceInput('supplement1-prism-klm');
  const result = solveSection({ ...input, method: 'synthetic' }, 'section');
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
  if (result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected a checked section boundary');
  const diagnostics = result.diagnostics,
    proof = diagnostics.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
  if (root.kind !== 'section-boundary') throw Error('Expected the constructed contour');
  const owners = result.solution.steps.filter((step) => diagnostics.blocks[step.id]?.includes(proof.root.app));
  expect(owners).toHaveLength(1);
  expect(owners[0]).toBe(result.solution.steps.at(-1));
  const orderedVertices = root.cycle.map((point) => escapeName(diagnostics.names?.[point] ?? point)).join('');
  expect(owners[0].lines.some((line) => line.includes(orderedVertices))).toBe(true);
  expect(owners[0].cues.some((cue) => cue.kind === 'polygon' && cue.points.length === root.cycle.length)).toBe(true);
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
