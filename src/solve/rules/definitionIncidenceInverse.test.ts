/** Routine definition incidence precedes scans while retaining every constructed endpoint's original existence. */
import { expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, ref, world } from '../claim/core.testSupport';
import { auxiliaryId, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { Claim, ClaimPattern, ProofSnapshot } from '../claim/types';
import type { IncrementalGeometryEvent, IncrementalGeometryView } from './incrementalGeometry';
import { incidenceDefinition } from './pilotIncidence';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { constructionMidpoint } from './pilotSquarePyramid';

function rows(snapshot: ProofSnapshot, goal: ClaimPattern, spend = () => true) {
  const view: IncrementalGeometryView = { snapshot: () => snapshot, goal, points: () => Object.keys(snapshot.points), spend };
  const cursor = incidenceDefinition.theorem!.inverse!(view);
  const events: IncrementalGeometryEvent[] = [];
  let step = cursor.next();
  while (!step.done) {
    events.push(step.value);
    step = cursor.next(null);
  }
  return events;
}
it('checks native endpoint incidence without a source catalogue or any fabricated existence premise', () => {
  const snapshot = world();
  const goal = { kind: 'on-line' as const, point: 'A', line: ['A', 'B'] as const };
  const events = rows(snapshot, goal);
  expect(events).toHaveLength(1);
  const event = events[0];
  if (event.kind !== 'row') throw Error('Expected the original primitive incidence');
  expect(event.obligation.premises).toEqual([]);
  const checked = incidenceDefinition.check(snapshot, event.obligation.binding, []);
  expect(checked?.outputs).toEqual([goal]);
  const app = application(snapshot, event.obligation.binding, [], checked!.outputs);
  const graph = candidate([app]);
  expect(
    replay(snapshot, graph.candidate, graph.store, [incidenceDefinition], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
  expect(rows(snapshot, { ...goal, point: 'C' })).toEqual([]);
});
it('keeps exact auxiliary existence ports across work pauses and rejects their removal or a changed definition', () => {
  const base = world();
  const M = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
  const snapshot = freezeSnapshot({
    ...base,
    points: { ...base.points, [M]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } },
  });
  const goal: ClaimPattern = { kind: 'on-line', point: M, line: [M, 'C'] };
  let ticks = 0;
  const paused = rows(snapshot, goal, () => ++ticks % 2 !== 0);
  expect(paused.some((event) => event.kind === 'checkpoint')).toBe(true);
  const events = paused.filter((event): event is Extract<IncrementalGeometryEvent, { kind: 'row' }> => event.kind === 'row');
  expect(events).toEqual(rows(snapshot, goal));
  const row = events[0].obligation;
  expect(row.premises).toHaveLength(1);
  const binding = { kind: 'construction.midpoint' as const, point: M, a: 'A', b: 'B' };
  const introduced = constructionMidpoint.check(snapshot, binding, [])!;
  const constructor = application(snapshot, binding, [], introduced.outputs, introduced.introduces);
  const premises = row.premises as Claim[];
  const checked = incidenceDefinition.check(snapshot, row.binding, premises)!;
  const app = application(snapshot, row.binding, [ref(constructor)], checked.outputs);
  const graph = candidate([constructor, app]);
  expect(
    replay(snapshot, graph.candidate, graph.store, [constructionMidpoint, incidenceDefinition], {}, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(true);
  expect(incidenceDefinition.check(snapshot, row.binding, [])).toBeNull();
  const changed = freezeSnapshot({
    ...snapshot,
    points: { ...snapshot.points, [M]: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'D' } } },
  });
  expect(constructionMidpoint.check(changed, binding, [])).toBeNull();
  const forged = { ...graph.store, [app.id]: { ...app, premises: [] } };
  expect(
    replay(snapshot, graph.candidate, forged, [constructionMidpoint, incidenceDefinition], {}, fixtureAuthority, {
      context: PILOT_PROOF_CONTEXT,
    }).ok,
  ).toBe(false);
});

it('keeps an explicitly requested native endpoint available without a consuming theorem', () => {
  const snapshot = world();
  const registry = [incidenceDefinition];
  const workspace = createExtensibleInferenceWorkspace(snapshot, PILOT_PROOF_CONTEXT, registry, fixtureAuthority);
  const search = createIncrementalSearch({
    workspace,
    registry,
    authority: fixtureAuthority,
    context: PILOT_PROOF_CONTEXT,
    roots: [{ kind: 'on-line', point: 'A', line: ['A', 'B'] }],
    *discover() {},
    limits: { work: 1024 },
  });
  while (search.state() === 'running' && !search.roots().length) search.resume(8);
  expect(search.roots()).toHaveLength(1);
  expect(workspace.edges.some((edge) => edge.rule === 'incidence.definition')).toBe(true);
});
