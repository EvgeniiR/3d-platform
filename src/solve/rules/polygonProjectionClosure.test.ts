/** Exact declared reads preserve every original projection port and wake late identity memberships. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { freezeSnapshot } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { polygonProjectionConvex } from './polygonProjection';

function fixture() {
  const cycle = ['P0', 'P1', 'P2', 'P3', 'P4'],
    projected = ['P0', 'Q1', 'Q2', 'Q3', 'Q4'];
  const facts: Claim[] = [
    { kind: 'convex-polygon', cycle },
    ...cycle.flatMap((point, at): Claim[] => [
      { kind: 'in-plane', point, plane: 'source' },
      { kind: 'in-plane', point: projected[at], plane: 'target' },
    ]),
    ...cycle.slice(1).map((point, at): Claim => ({ kind: 'foot-plane', point, plane: 'target', foot: projected[at + 1] })),
    { kind: 'angle', target: { kind: 'planes', first: 'source', second: 'target' }, value: { cosSquared: q('1/2'), cosSign: 1 } },
  ];
  const inputs: Claim[] = [...facts, { kind: 'length-sq', segment: ['P0', 'P1'], value: q('3') }];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries([
      ...cycle.map((point, at) => [
        point,
        { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int(at, at * at, at) } },
      ]),
      ...projected
        .slice(1)
        .map((point, at) => [
          point,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int(at + 1, (at + 1) ** 2, 0) } },
        ]),
    ]),
    planes: { source: { triple: ['P0', 'P1', 'P2'] }, target: { triple: ['P0', 'Q1', 'Q2'] } },
    reservedNames: [],
    sources: Object.fromEntries(
      inputs.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'isolated-projection-given' } }]),
    ),
  });
  const binding: RuleBinding = { kind: 'polygon.projection-convex', cycle, projected, first: 'source', second: 'target' };
  return { snapshot, facts, inputs, binding, target: { kind: 'convex-polygon' as const, cycle: projected } };
}

it.each([
  { point: 'P0', plane: 'target', label: 'identity vertex' },
  { point: 'Q3', plane: 'target', label: 'projected vertex' },
  { point: 'P3', plane: 'source', label: 'source vertex' },
])('wakes the original filtered polygon projection after late $label membership', ({ point, plane }) => {
  const f = fixture();
  const declared: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(snapshot, binding, premises) {
      const entry = binding.kind === 'source.admit' ? snapshot.sources[binding.source] : undefined;
      return snapshot.id === f.snapshot.id && !premises.length && entry && holds(snapshot, entry.claim)
        ? { outputs: [entry.claim], introduces: [] }
        : null;
    },
  };
  const views: Claim['kind'][][] = [];
  const original: RuleSpec = {
    ...polygonProjectionConvex,
    *propose(view) {
      views.push(view.facts.map(({ claim }) => claim.kind));
      yield* polygonProjectionConvex.propose(view);
    },
  };
  const context = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
  const registry = [declared, original],
    authority = { validate: (snapshot: typeof f.snapshot) => snapshot.id === f.snapshot.id };
  const workspace = createExtensibleInferenceWorkspace(f.snapshot, context, registry, authority);
  const late = f.inputs.findIndex((claim) => claim.kind === 'in-plane' && claim.point === point && claim.plane === plane);
  expect(late).toBeGreaterThanOrEqual(0);
  f.inputs.forEach((_claim, at) => {
    if (at !== late) expect(workspace.intern({ kind: 'source.admit', source: String(at) }, [])).not.toBeNull();
  });
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority,
    roots: [f.target],
    inheritedDiscovery: false,
    *discover() {},
  });
  const drain = () => {
    while (search.state() === 'running') search.resume(16);
  };
  drain();
  expect(search.roots()).toEqual([]);
  expect(views.length).toBeGreaterThan(0);
  const before = views.length;
  expect(workspace.intern({ kind: 'source.admit', source: String(late) }, [])).not.toBeNull();
  search.observeCheckedFacts();
  drain();
  expect(search.state()).toBe('closed');
  expect(search.roots()).toHaveLength(1);
  expect(workspace.facts[search.roots()[0]]).toEqual(f.target);
  expect(views.length).toBeGreaterThan(before);
  expect(views.at(-1)).toContain('in-plane');
  expect(views.every((kinds) => !kinds.includes('length-sq'))).toBe(true);
  expect(new Set(views.at(-1))).toEqual(new Set(['convex-polygon', 'in-plane', 'foot-plane', 'angle']));

  const support = [...liveFixtureSupports(workspace, search.roots(), { depth: 16 })][0]!;
  expect(support).toBeDefined();
  const concrete = workspace.materialize(support);
  const replayed = replayOrdinaryAcyclicProgram(f.snapshot, concrete.candidate, concrete.store, registry, undefined, authority, {
    context,
  });
  expect(replayed.ok, !replayed.ok ? replayed.error : '').toBe(true);
  if (!replayed.ok) throw Error(replayed.error);
  const app = replayed.proof.applications.find((application) => application.rule === 'polygon.projection-convex')!;
  expect(app.premises).toHaveLength(16);
  expect(app.outputs).toEqual([f.target]);
  for (let at = 0; at < f.facts.length; at++) {
    expect(
      polygonProjectionConvex.check(
        f.snapshot,
        f.binding,
        f.facts.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();
    const missing = { ...concrete.store };
    delete missing[app.premises[at].app];
    expect(replayOrdinaryAcyclicProgram(f.snapshot, concrete.candidate, missing, registry, undefined, authority, { context }).ok).toBe(
      false,
    );
  }
});
