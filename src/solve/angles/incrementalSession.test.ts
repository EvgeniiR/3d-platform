import { expect, it } from 'vitest';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { prepareAngle } from './prepare';
import { solvePreparedAngle } from './solve';
import { ANGLE_RULES } from './registry';
import { incrementalAngleSession, createIncrementalAngleSession } from './incrementalSession';
import { createCompetitionSearchSession } from '../claim/competitionSession';
import { withCompetitionScope } from '../claim/competitionScope';
import { auxiliaryId, factKey } from '../claim/identity';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { angleMethodPolicy } from './methodPolicy';
import { parseExact } from '../../math/parse';
import { application, ref } from '../claim/core.testSupport';
import { admitConstructionWorld } from '../planning/constructionRequests';
import { proofSemanticSignature } from '../claim/proofQuality';

it.each(incrementalGeometryFixtures)('retains the actual first-publication owner while research continues for $id', (fixture) => {
  const task = prepareAngle('angle-planes', fixture.input());
  if (task.status !== 'ready' || !task.incremental) throw Error('Not an admitted incremental source');
  const first = solvePreparedAngle(task, { rules: ANGLE_RULES });
  expect(first.status).toBe('proved');
  if (first.status !== 'proved') throw Error(first.status);
  const owner = incrementalAngleSession(task, { rules: ANGLE_RULES });
  expect(owner.id).toBe(first.incremental!.session.id);
  const initial = owner.diagnostics(),
    namespace = owner.workspace.namespace;
  const templates = [...owner.workspace.edges];
  const scheduling = createCompetitionSearchSession(8);
  const seen = new Set<string>();
  for (let slice = 0; slice < 16; slice++) {
    scheduling.beginSlice();
    withCompetitionScope(
      {
        id: 'continuing-incremental-owner',
        session: scheduling,
        collect: (pool) => {
          for (const candidate of pool.candidates) seen.add(proofSemanticSignature(candidate.proof));
        },
      },
      () => solvePreparedAngle(task, { rules: ANGLE_RULES }),
    );
  }
  expect(scheduling.jobs).toBe(1);
  expect(owner.workspace.namespace).toBe(namespace);
  expect(owner.id).toBe(first.incremental!.session.id);
  expect(owner.diagnostics().turns).toBeGreaterThan(initial.turns);
  expect(owner.diagnostics().extraction.stats.work).toBeGreaterThan(initial.extraction.stats.work);
  templates.forEach((template) => expect(owner.workspace.edges[template.id]).toBe(template));
  expect(seen.size).toBeGreaterThan(0);
  expect(
    replayOrdinaryAcyclicProgram(first.snapshot, first.candidate, first.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: angleMethodPolicy(first.snapshot, task.question, 'geometry'),
    }).ok,
  ).toBe(true);
  const selected = first.proof.applications.find((application) => application.id === first.proof.root.app)!.outputs[
    first.proof.root.output
  ];
  expect(factKey(selected)).toBe(first.proof.root.fact);
  if (fixture.id === 'cube-crossed-diagonal-planes') {
    expect(owner.diagnostics().agenda.acquisitions.length).toBeGreaterThan(initial.agenda.acquisitions.length);
    expect(owner.diagnostics().agenda.acquisitions.some(({ point }) => point !== null && !first.snapshot.points[point])).toBe(true);
  }
});

it('admits a newly checked helper after a finite discovery pass closes and wakes its existing consumers', () => {
  const task = prepareAngle('angle-planes', incrementalGeometryFixtures[0].input());
  if (task.status !== 'ready') throw Error('Missing source');
  const owner = createIncrementalAngleSession(task, { rules: ANGLE_RULES });
  while (owner.agenda.diagnostics().state === 'running') owner.advance(64);
  expect(owner.agenda.diagnostics().state).toBe('closed');
  const before = owner.diagnostics(),
    snapshot = owner.workspace.snapshot,
    namespace = owner.workspace.namespace,
    templates = [...owner.workspace.edges];
  const definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    point = auxiliaryId(definition);
  const admitted = admitConstructionWorld(
    owner.workspace.snapshot,
    { [point]: { origin: 'auxiliary', definition, preferredName: 'M' } },
    owner.workspace.snapshot.constructors!.limits,
  );
  if (!admitted.ok) throw Error(admitted.reason);
  const binding = { kind: 'construction.midpoint' as const, point, a: 'A', b: 'B' };
  const checked = ANGLE_RULES.find((rule) => rule.id === binding.kind)!.check(admitted.snapshot, binding, [])!;
  const introduction = application(admitted.snapshot, binding, [], checked.outputs, checked.introduces);
  const data = { snapshot: admitted.snapshot, context: task.context, outputs: [ref(introduction)], applications: [introduction] };
  const invalid = { ...data, applications: [{ ...introduction, outputs: [{ ...checked.outputs[0], t: parseExact('1/3') }] }] };
  expect(owner.admitContinuations([invalid as typeof data]).ok).toBe(false);
  expect(owner.workspace.snapshot).toBe(snapshot);
  expect(owner.workspace.edges).toEqual(templates);
  const imported = owner.admitContinuations([data]);
  expect(imported.ok).toBe(true);
  expect(owner.workspace.namespace).toBe(namespace);
  expect(owner.workspace.snapshot.points[point].definition).toEqual(definition);
  expect(owner.agenda.diagnostics().state).toBe('running');
  expect(owner.agenda.diagnostics().reopenedConsumers).toBeGreaterThan(before.agenda.reopenedConsumers);
  const checkCount = owner.workspace.extensionStatistics().checked;
  owner.advance(16, true);
  expect(owner.diagnostics().turns).toBeGreaterThan(before.turns);
  expect(owner.workspace.extensionStatistics().checked).toBeGreaterThanOrEqual(checkCount);
  templates.forEach((template) => expect(owner.workspace.edges[template.id]).toBe(template));
});

it('accepts independently checked complete evidence after a discovery resource stop without resetting its budget', () => {
  const task = prepareAngle('angle-planes', incrementalGeometryFixtures[0].input());
  if (task.status !== 'ready') throw Error('Missing source');
  const checked = solvePreparedAngle(task, { rules: ANGLE_RULES });
  if (checked.status !== 'proved') throw Error('Missing original certificate');
  const owner = createIncrementalAngleSession(task, { rules: ANGLE_RULES, limits: { proposals: 1 } });
  owner.advance(64);
  const before = owner.diagnostics();
  expect(before.agenda.state).toBe('bounded');
  expect(before.agenda.caps).toContain('work');
  const data = {
    snapshot: checked.snapshot,
    context: task.context,
    outputs: [checked.proof.root],
    applications: checked.proof.applications,
  };
  expect(owner.admitContinuations([data]).ok).toBe(true);
  expect(owner.agenda.diagnostics().caps).toEqual(before.agenda.caps);
  expect(owner.agenda.diagnostics().work).toBe(before.agenda.work);
  for (let turn = 0; !owner.supports.length && owner.diagnostics().extraction.status !== 'resource' && turn < 4096; turn++)
    owner.advance(1);
  expect(owner.supports.length).toBeGreaterThan(0);
  expect(owner.agenda.diagnostics().state).toBe('bounded');
  expect(owner.agenda.diagnostics().work).toBe(before.agenda.work);
  const materialized = owner.workspace.materialize(owner.supports[0]);
  expect(
    replayOrdinaryAcyclicProgram(
      owner.workspace.snapshot,
      materialized.candidate,
      materialized.store,
      ANGLE_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context: task.context, goalPolicy: angleMethodPolicy(owner.workspace.snapshot, task.question, 'geometry') },
    ).ok,
  ).toBe(true);
  const retained = [...owner.workspace.edges],
    spent = owner.agenda.diagnostics().work;
  owner.widenResearch({ proposals: 16384, depth: 32, goals: 512 });
  expect(owner.limits.goals).toBe(512);
  expect(owner.agenda.diagnostics().work).toBe(spent);
  expect(() => owner.advance(64, true)).not.toThrow();
  expect(owner.agenda.diagnostics().work).toBeGreaterThan(spent);
  retained.forEach((edge) => expect(owner.workspace.edges[edge.id]).toBe(edge));
});
