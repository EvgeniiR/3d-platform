import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../i18n/locale';
import { parseExact } from '../math/parse';
import { RAD_ONE, radAdd, radDiv, radEq, radSquare } from '../math/rad';
import { addPoint } from '../model/sceneObjects';
import { templateScene } from '../test/scenes';
import { assembleSolveInput } from '../tasks/taskSolveInput';
import { replay } from './claim/replay';
import { freezeSnapshot } from './claim/identity';
import { planeOfSlot } from './givenPlane';
import { SECTION_AUTHORITY } from './rules/sectionSources';
import { segmentMeetsPlane } from './segmentPlane';
import { solve } from './solvers';
import { TRACE_MEASURE_RENDER_POLICY } from './traceMeasurementTeaching';
import { traceOnPlane } from './traces';
import {
  prepareTraceContinuation,
  schoolSegmentPlaneContinuation,
  TRACE_MEASURE_RULES,
  traceMeasureGoalPolicy,
} from './traceSchoolContinuation';
import type { SolveInput } from './types';

afterEach(() => setAppLocale('ru'));
function cube(a = '6', t = '1/2', reverse = false): SolveInput {
  const added = addPoint(templateScene('cube', { a }), { name: 'M', role: 'aux', def: { kind: 'on-line', a: 'C', b: 'C1', t } });
  return {
    ...assembleSolveInput({
      scene: added.scene,
      taskKind: 'segment-plane-ratio',
      slots: {
        from: [reverse ? 'C' : 'A1'],
        to: [reverse ? 'A1' : 'C'],
        plane: ['B', 'D', added.id],
      },
    }),
    method: 'synthetic',
  };
}
function retained(request: SolveInput) {
  const field = planeOfSlot(request, 'plane');
  if (typeof field === 'string') throw Error(field);
  const meeting = segmentMeetsPlane(request.slots.from[0].position, request.slots.to[0].position, field.plane);
  if (!meeting.ok) throw Error(meeting.cause);
  const points = ['A', 'C', 'C1', 'A1'].map((id) => request.allPoints!.find((p) => p.id === id)!);
  const trace = traceOnPlane(request, { kind: 'section', points }, undefined, [{ at: meeting.point, name: 'K' }]);
  if (!trace.ok) throw Error(trace.error);
  const prepared = prepareTraceContinuation('segment-plane-ratio', request, trace, { id: 'trace-K', name: 'K', position: meeting.point });
  if (prepared.status !== 'ready') throw Error(prepared.reason);
  return { prepared, trace, meeting: { id: 'trace-K', name: 'K', position: meeting.point } };
}

it('uses proved diagonal bisection, similarity and Menelaus across shares, scales and reversed endpoints', () => {
  for (const [a, t] of [
    ['6', '1/2'],
    ['7/2', '1/3'],
    ['4', '2/3'],
  ])
    for (const reverse of [false, true]) {
      const request = cube(a, t, reverse),
        result = solve('segment-plane-ratio', request);
      const coordinate = solve('segment-plane-ratio', { ...request, method: 'coordinate' });
      expect(result.ok && result.solution.argument).toBe('school');
      expect(result.ok && result.solution.answerTex).toBe(coordinate.ok && coordinate.solution.answerTex);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected replayed auxiliary construction');
      expect(result.solution.steps.length).toBeLessThanOrEqual(8);
      const { prepared, trace, meeting } = retained(request);
      const continued = schoolSegmentPlaneContinuation('segment-plane-ratio', request, trace, meeting);
      if (!continued.ok || continued.diagnostics?.kind !== 'semantic-proof') throw Error('Expected independently retained proof');
      expect(continued.solution.answerTex).toBe(result.solution.answerTex);
      const proof = continued.diagnostics.proof;
      const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
      const candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
      const root = store[proof.root.app];
      expect(root.binding).toEqual(prepared.target);
      const height = parseExact(t);
      // A1 + s(C − A1) meets BDM at s = (1 + t)/(1 + 2t), so the ratio from A1 is (1 + t)/t.
      const ratio = radDiv(radAdd(RAD_ONE, height), height)!;
      const expected = radSquare(reverse ? radDiv(RAD_ONE, ratio)! : ratio);
      const value = root.outputs[proof.root.output];
      expect(value.kind === 'length-ratio-sq' && radEq(value.value, expected)).toBe(true);
      const placement = root.premises
        .map(({ app }) => store[app])
        .find(({ binding }) => binding.kind === 'section.menelaus' && binding.target === prepared.target.point);
      if (!placement) throw Error('Expected the retained Menelaus placement of the requested point');
      const supports = new Set<string>();
      const pending = placement.premises.map(({ app }) => app);
      while (pending.length) {
        const id = pending.pop()!;
        if (supports.has(id)) continue;
        supports.add(id);
        pending.push(...store[id].premises.map(({ app }) => app));
      }
      expect([...supports].some((id) => store[id].rule === 'section.triangle-scale')).toBe(true);
      const diagonals = [...supports]
        .map((id) => store[id])
        .find(
          ({ binding }) => binding.kind === 'section.diagonal-midpoints' && ['A', 'B', 'C', 'D'].every((id) => binding.cycle.includes(id)),
        );
      if (diagonals?.binding.kind !== 'section.diagonal-midpoints') throw Error('Expected the proved bisection of the base diagonals');
      const centre = diagonals.binding.point;
      const half = parseExact('1/2');
      for (const [a, b] of [
        ['A', 'C'],
        ['B', 'D'],
      ])
        expect(
          diagonals.outputs.some(
            (claim) =>
              claim.kind === 'division' &&
              claim.point === centre &&
              [claim.a, claim.b].includes(a) &&
              [claim.a, claim.b].includes(b) &&
              radEq(claim.t, half),
          ),
        ).toBe(true);
      expect(proof.applications.flatMap((app) => app.introduces).length).toBe(3);
      const stages = TRACE_MEASURE_RENDER_POLICY.partition!(proof)!;
      const owner = new Map(stages.flatMap((stage, index) => stage.map((id) => [id, index] as const)));
      expect(owner.size).toBe(proof.applications.length);
      for (const app of proof.applications)
        for (const premise of app.premises) expect(owner.get(premise.app)!).toBeLessThanOrEqual(owner.get(app.id)!);
      expect(
        replay(prepared.snapshot, candidate, store, TRACE_MEASURE_RULES, {}, SECTION_AUTHORITY, {
          context: proof.context,
          goalPolicy: traceMeasureGoalPolicy(prepared.snapshot, prepared.question, prepared.target),
        }).ok,
      ).toBe(true);
    }
}, 60_000);

it('retains school proofs for a native pyramid edge with either authored source orientation', () => {
  for (const t of ['1/3', '1/2', '2/3']) {
    const added = addPoint(templateScene('pyramid', { n: '4', a: '6', h: '4', origin: 'center' }), {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-line', a: 'C', b: 'S', t },
    });
    const request = {
      ...assembleSolveInput({
        scene: added.scene,
        taskKind: 'segment-plane-ratio',
        slots: {
          from: ['S'],
          to: ['D'],
          plane: ['A', 'B', added.id],
        },
      }),
      method: 'synthetic' as const,
    };
    const result = solve('segment-plane-ratio', request);
    expect(result.ok && result.solution.argument).toBe('school');
    const coordinate = solve('segment-plane-ratio', { ...request, method: 'coordinate' });
    expect(result.ok && result.solution.answerTex).toBe(coordinate.ok && coordinate.solution.answerTex);
  }
}, 60_000);

it('rejects missing similarity evidence, changed source data and unrelated route pins', () => {
  const request = cube(),
    { prepared, trace, meeting } = retained(request),
    result = schoolSegmentPlaneContinuation('segment-plane-ratio', request, trace, meeting);
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected school proof');
  const proof = result.diagnostics.proof,
    candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
  const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
  for (const theorem of ['section.triangle-scale', 'section.diagonal-midpoints'])
    expect(
      replay(
        prepared.snapshot,
        candidate,
        store,
        TRACE_MEASURE_RULES.map((rule) => (rule.id === theorem ? { ...rule, check: () => null } : rule)),
        {},
        SECTION_AUTHORITY,
        { context: proof.context },
      ).ok,
    ).toBe(false);
  const { id: _id, ...changed } = structuredClone(prepared.snapshot);
  changed.admission!.scene.points.find((p) => p.name === 'M')!.def = { kind: 'on-line', a: 'C', b: 'C1', t: '1/3' };
  const stale = freezeSnapshot(changed);
  expect(SECTION_AUTHORITY.validate(stale)).toBe(false);
  expect(replay(stale, candidate, store, TRACE_MEASURE_RULES, {}, SECTION_AUTHORITY, { context: proof.context }).ok).toBe(false);
  expect(solve('segment-plane-ratio', { ...request, route: { kind: 'traces', sections: [] } }).ok).toBe(false);
}, 60_000);

it('publishes the spatial-line construction in both interface languages', () => {
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const result = solve('segment-plane-ratio', { ...cube(), method: 'traces' });
    expect(result.ok && result.solution.argument).toBe('school');
    if (!result.ok) throw Error(result.error);
    expect(result.solution.steps).toHaveLength(7);
    if (locale === 'en') expect(result.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(step.note ?? ''))).toBe(true);
  }
}, 60_000);
