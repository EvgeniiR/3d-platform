import { expect, it } from 'vitest';
import { buildRenderPlan } from './claim/render';
import { finalizePresentation } from './claim/presentationFinalize';
import { planeOfSlot } from './givenPlane';
import { measureGoal } from './measures/solve';
import { renderMeasureSolution } from './measures/templates';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { segmentMeetsPlane } from './segmentPlane';
import { lowerTraceMeasureCertificate } from './traceMeasureCertificate';
import { reviewedTraceInput } from './traceOptimization.testSupport';
import {
  prepareTraceContinuation,
  prepareTraceMeasureSource,
  TRACE_MEASURE_RULES,
  traceMeasureGoalPolicy,
  traceMeasureQuestion,
  traceMeasureRenderPolicy,
  traceMeasureRoute,
} from './traceSchoolContinuation';
import { traceOnPlane } from './traces';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';

function sourceFixture(id: string, kind: 'segment-plane-ratio' | 'segment-plane-length', faceIds: string[]) {
  const { input } = reviewedTraceInput(id);
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') throw Error(field);
  const meeting = segmentMeetsPlane(input.slots.from[0].position, input.slots.to[0].position, field.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const face = faceIds.map((id) => input.allPoints!.find((point) => point.id === id)!);
  const trace = traceOnPlane(input, { kind: 'face', points: face }, undefined, [{ at: meeting.point, name: 'K' }]);
  if (!trace.ok) throw Error(trace.error);
  const prepared = prepareTraceContinuation(kind, input, trace, { id: 'trace-K', name: 'K', position: meeting.point });
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return { input, prepared, route: trace.route };
}
const fixture = () => sourceFixture('supplement1-box-plane-cm-b1d', 'segment-plane-length', ['B', 'B1', 'C1', 'C']);
const tetraFixture = () => sourceFixture('supplement1-tetrahedron-plane-dm-parallel-an', 'segment-plane-ratio', ['A', 'B', 'C']);

it('authenticates the current trace header without choosing a route or meeting point', () => {
  const { input, prepared } = fixture();
  const source = prepareTraceMeasureSource('segment-plane-length', input);
  if (source.status !== 'ready') throw Error(source.reason);
  expect(traceMeasureQuestion(source, prepared.target)).toEqual(prepared.question);
  expect(traceMeasureQuestion(source, { ...prepared.target, a: prepared.target.b, b: prepared.target.a })).toBeNull();
  expect(traceMeasureQuestion(source, { ...prepared.target, measure: 'ratio' })).toBeNull();
  expect(traceMeasureQuestion(source, { ...prepared.target, plane: 'unrelated' })).toBeNull();
});

function spatialFixture() {
  const added = addPoint(templateScene('cube', { a: '6' }), {
    name: 'M',
    role: 'aux',
    def: { kind: 'on-line', a: 'C', b: 'C1', t: '1/2' },
  });
  const input = {
    ...assembleSolveInput({
      scene: added.scene,
      taskKind: 'segment-plane-ratio',
      slots: { from: ['A1'], to: ['C'], plane: ['B', 'D', added.id] },
    }),
    method: 'synthetic' as const,
  };
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') throw Error(field);
  const meeting = segmentMeetsPlane(input.slots.from[0].position, input.slots.to[0].position, field.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const points = ['A', 'C', 'C1', 'A1'].map((id) => input.allPoints!.find((point) => point.id === id)!);
  const trace = traceOnPlane(input, { kind: 'section', points }, undefined, [{ at: meeting.point, name: 'K' }]);
  if (!trace.ok) throw Error(trace.error);
  const prepared = prepareTraceContinuation('segment-plane-ratio', input, trace, { id: 'trace-K', name: 'K', position: meeting.point });
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return { input, prepared, route: trace.route };
}

it.each([fixture, spatialFixture, tetraFixture])(
  'checks retained exact trace applications with original rules and publishes their semantic evidence (%#)',
  (make) => {
    const { prepared, route } = make();
    const request = {
      ...prepared,
      goal: measureGoal(prepared.question),
      goalPolicy: traceMeasureGoalPolicy(prepared.snapshot, prepared.question, prepared.target),
      rules: TRACE_MEASURE_RULES,
      authority: SECTION_AUTHORITY,
    };
    const checked = lowerTraceMeasureCertificate(request);
    expect(
      checked.status,
      checked.status === 'checked' ? undefined : checked.reason + ('pending' in checked ? JSON.stringify(checked.pending) : ''),
    ).toBe('checked');
    if (checked.status !== 'checked') throw Error(checked.reason);
    const plan = buildRenderPlan(prepared.snapshot, checked.proof, TRACE_MEASURE_RULES, { policy: traceMeasureRenderPolicy });
    const published = finalizePresentation(
      renderMeasureSolution(prepared.snapshot, checked.proof, TRACE_MEASURE_RULES, prepared.question, plan, prepared.names, true),
      checked.proof,
      prepared.snapshot,
    );
    expect(published.derivation.gaps).toEqual([]);
    expect(published.derivation.semantics.contract).toBe('semantic-explanation-v1');
    expect(traceMeasureRoute(prepared.snapshot, checked.proof, route)?.route).toEqual(route);
    expect(traceMeasureRoute(prepared.snapshot, checked.proof, { kind: 'traces', sections: [['A', 'B', 'C1']] })).toBeNull();
    expect(
      lowerTraceMeasureCertificate({
        ...request,
        rules: TRACE_MEASURE_RULES.filter((rule) => rule.id !== (make === tetraFixture ? 'section.menelaus' : 'section.triangle-scale')),
      }).status,
    ).toBe('invalid');
    expect(lowerTraceMeasureCertificate({ ...request, limits: { applications: 0 } })).toMatchObject({
      status: 'bounded',
      stats: { caps: ['applications'] },
    });
    for (const capacity of ['proposals', 'expansions', 'combinations', 'goals'] as const)
      expect(lowerTraceMeasureCertificate({ ...request, limits: { [capacity]: 0 } })).toMatchObject({
        status: 'bounded',
        stats: { caps: [capacity] },
      });
  },
);
