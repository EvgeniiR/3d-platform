import { expect, it } from 'vitest';
import { factKey } from '../claim/identity';
import { proofSemanticSignature } from '../claim/proofQuality';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { incrementalGeometryFixtures } from '../planning/incrementalGeometryFixtures.testSupport';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { createIncrementalAngleSession, incrementalAngleSession } from './incrementalSession';
import { angleMethodPolicy } from './methodPolicy';
import { prepareAngle } from './prepare';
import { ANGLE_RULES } from './registry';
import { solvePreparedAngle } from './solve';

it.each(incrementalGeometryFixtures)(
  'retains the actual first-publication owner while the same theorem frontier continues for $id',
  (fixture) => {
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
    const seen = new Set<string>();
    for (let slice = 0; slice < 16; slice++) {
      owner.advance(16);
      for (const support of owner.supports) {
        const concrete = owner.workspace.materialize(support);
        const replayed = replayOrdinaryAcyclicProgram(
          owner.workspace.snapshot,
          concrete.candidate,
          concrete.store,
          ANGLE_RULES,
          undefined,
          FIGURE_AUTHORITY,
          { context: task.context, goalPolicy: angleMethodPolicy(owner.workspace.snapshot, task.question, 'geometry') },
        );
        if (replayed.ok) seen.add(proofSemanticSignature(replayed.proof));
      }
    }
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
      // The retained frontier keeps every point the published proof constructed and never loses an acquisition while it continues;
      // this figure is fully explored by those two constructions (the session saturates its extraction work without a third).
      const acquired = new Set(owner.diagnostics().agenda.acquisitions.map(({ point }) => point));
      expect(owner.diagnostics().agenda.acquisitions.length).toBeGreaterThanOrEqual(initial.agenda.acquisitions.length);
      const constructed = Object.keys(first.snapshot.points).filter((point) => point.startsWith('aux:'));
      expect(constructed.length).toBeGreaterThan(0);
      for (const point of constructed) expect(acquired.has(point)).toBe(true);
    }
  },
);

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
  expect(owner.agenda.admitSnapshot(checked.snapshot).ok).toBe(true);
  const archive = new Map(checked.proof.applications.map((application) => [application.id, application]));
  for (const application of checked.proof.applications) {
    const premises = application.premises.map((port) => owner.workspace.fact(factKey(archive.get(port.app)!.outputs[port.output])));
    expect(premises.every((fact) => fact !== undefined)).toBe(true);
    const retained = owner.workspace.intern(application.binding, premises as number[]);
    expect(retained?.edge.conclusions.map(factKey)).toEqual(application.outputs.map(factKey));
  }
  owner.agenda.observeCheckedFacts();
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
  owner.widenLimits({ proposals: 16384, depth: 32, goals: 512 });
  expect(owner.limits.goals).toBe(512);
  expect(owner.agenda.diagnostics().work).toBe(spent);
  expect(() => owner.advance(64)).not.toThrow();
  expect(owner.agenda.diagnostics().work).toBeGreaterThan(spent);
  retained.forEach((edge) => expect(owner.workspace.edges[edge.id]).toBe(edge));
});
