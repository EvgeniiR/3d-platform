import { fixtureAuthority, q, R, world } from './claim/core.testSupport';
import { PILOT_PROOF_CONTEXT } from './claim/policy';
import { factKey, freezeSnapshot, stableKey } from './claim/identity';
import type { Claim, ProofSnapshot, ReplayedProof, RuleSpec } from './claim/types';
import type { RuleDemand } from './planning/demandTypes';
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
      checked.status === 'checked'
        ? undefined
        : checked.reason +
            ('ordinary' in checked
              ? JSON.stringify(checked.ordinary, (_key, value) => (typeof value === 'bigint' ? value.toString() : value))
              : ''),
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

it('resumes one checked trace job and drains extraction after its finite premise agenda closes', () => {
  // An injected original rule chain isolates lifecycle from geometric discovery and publication.
  const steps = 24,
    base = world();
  const { id: _worldId, ...source } = base;
  const snapshot = freezeSnapshot({
    ...source,
    planes: {
      ...base.planes,
      ...Object.fromEntries(
        Array.from({ length: steps }, (_unused, index) => [`trace-plane-${index}`, { triple: ['A', 'B', 'C'] as const }]),
      ),
    },
  });
  const claim = (index: number): Claim => ({ kind: 'distance-sq', point: 'D', plane: `trace-plane-${index}`, value: q('1') });
  let firstChecks = 0;
  const sourceRule: RuleSpec = {
    id: 'incidence.line-in-plane',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(_snapshot, binding, premises) {
      if (binding.kind !== 'incidence.line-in-plane') return null;
      const index = Number(binding.plane.replace('trace-plane-', ''));
      if (!binding.plane.startsWith('trace-plane-') || !Number.isInteger(index) || index < 0 || index >= steps) return null;
      if (premises.length !== (index ? 1 : 0) || (index && factKey(premises[0]) !== factKey(claim(index - 1)))) return null;
      if (!index) firstChecks++;
      return { outputs: [claim(index)], introduces: [] };
    },
  };
  const target = { kind: 'measure.trace-meeting' as const, point: 'B', a: 'A', b: 'C', plane: 'base', measure: 'length' as const };
  const targetRule: RuleSpec = {
    id: 'measure.trace-meeting',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(_snapshot, binding, premises) {
      return stableKey(binding) === stableKey(target) && premises.length === 1 && factKey(premises[0]) === factKey(claim(steps - 1))
        ? { outputs: [R], introduces: [] }
        : null;
    },
  };
  const demands: RuleDemand[] = Array.from({ length: steps }, (_unused, index) => ({
    binding: { kind: 'incidence.line-in-plane', line: ['A', 'B'], plane: `trace-plane-${index}` },
    facts: index ? [claim(index - 1)] : [],
  }));
  demands.push({ binding: target, facts: [claim(steps - 1)] });
  const request = {
    snapshot,
    context: PILOT_PROOF_CONTEXT,
    demands,
    target,
    rules: [sourceRule, targetRule],
    authority: fixtureAuthority,
    goal: (value: Claim) => factKey(value) === factKey(R),
    goalPolicy: {
      id: 'test.closed-trace-agenda',
      accept: (_snapshot: ProofSnapshot, proof: ReplayedProof) =>
        proof.applications.find((app) => app.id === proof.root.app)?.binding.kind === target.kind,
    },
  };
  const paused = lowerTraceMeasureCertificate({ ...request, limits: { proposals: 4096, expansions: 100 } });
  expect(paused.status, JSON.stringify(paused)).toBe('bounded');
  expect(firstChecks).toBeGreaterThan(0);
  const before = firstChecks;
  const resumed = lowerTraceMeasureCertificate({ ...request, limits: { proposals: 4096, expansions: 4096 } });
  expect(resumed.status, resumed.status === 'checked' ? '' : JSON.stringify(resumed)).toBe('checked');
  // A second command reuses the finite source graph and performs only the same fresh replay checks.
  const resumedChecks = firstChecks - before;
  const checkedBefore = firstChecks;
  expect(lowerTraceMeasureCertificate({ ...request, limits: { proposals: 4096, expansions: 4096 } }).status).toBe('checked');
  expect(firstChecks - checkedBefore).toBe(resumedChecks);
  if (resumed.status === 'checked') expect(resumed.proof.applications).toHaveLength(steps + 1);
});
