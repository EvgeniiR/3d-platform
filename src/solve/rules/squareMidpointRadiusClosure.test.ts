/** Both original square-radius conclusions share the same four checked premises and one complete bundle. */
import { expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { applicationId, factKey, freezeSnapshot } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { createIncrementalSearch } from '../planning/incrementalSearch';
import { createFigureSnapshot } from './figureSources';
import { squareMidpointRadius } from './pilotSquarePyramid';

function fixture() {
  const scene = templateScene('pyramid', { n: '4', a: '6', h: '4' });
  scene.points.push({ id: 'O', name: 'O', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'C' } });
  scene.points.push({ id: 'U', name: 'U', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const native = createFigureSnapshot(scene, ['O', 'U'], {}, {})!;
  const square = ['A', 'B', 'C', 'D'] as const;
  const facts: Claim[] = [
    { kind: 'square', cycle: square },
    { kind: 'centre', point: 'O', square },
    { kind: 'division', point: 'U', a: 'B', b: 'A', t: q('1/2') },
    { kind: 'length-sq', segment: ['B', 'A'], value: q('36') },
  ];
  const inputs: Claim[] = [...facts, { kind: 'on-line', point: 'A', line: ['A', 'B'] }];
  const snapshot = freezeSnapshot({
    ...native,
    sources: Object.fromEntries(
      inputs.map((claim, at) => [String(at), { claim, origin: { kind: 'template' as const, clause: 'isolated-radius-given' } }]),
    ),
  });
  const binding: RuleBinding = { kind: 'square.midpoint-radius', square, centre: 'O', midpoint: 'U' };
  const outputs: Claim[] = [
    { kind: 'orthogonal-directions', first: ['O', 'U'], second: ['A', 'B'] },
    { kind: 'length-sq', segment: ['O', 'U'], value: q('9') },
  ];
  return { snapshot, facts, inputs, binding, outputs };
}

it.each(['centre', 'division'] as const)('wakes both original radius outputs after a late filtered %s premise', (kind) => {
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
    ...squareMidpointRadius,
    *propose(view) {
      views.push(view.facts.map(({ claim }) => claim.kind));
      yield* squareMidpointRadius.propose(view);
    },
  };
  const context = { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false } as const;
  const registry = [declared, original],
    authority = { validate: (snapshot: typeof f.snapshot) => snapshot.id === f.snapshot.id };
  const workspace = createExtensibleInferenceWorkspace(f.snapshot, context, registry, authority);
  const late = f.inputs.findIndex((claim) => claim.kind === kind);
  f.inputs.forEach((_claim, at) => {
    if (at !== late) expect(workspace.intern({ kind: 'source.admit', source: String(at) }, [])).not.toBeNull();
  });
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority,
    roots: f.outputs,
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
  expect(search.roots()).toHaveLength(2);
  expect(
    search
      .roots()
      .map((root) => factKey(workspace.facts[root]))
      .sort(),
  ).toEqual(f.outputs.map(factKey).sort());
  expect(views.length).toBeGreaterThan(before);
  expect(views.every((kinds) => !kinds.includes('on-line') && !kinds.includes('orthogonal-directions'))).toBe(true);
  expect(new Set(views.at(-1))).toEqual(new Set(['square', 'centre', 'division', 'length-sq']));
  for (let at = 0; at < f.facts.length; at++)
    expect(
      squareMidpointRadius.check(
        f.snapshot,
        f.binding,
        f.facts.filter((_claim, index) => index !== at),
      ),
    ).toBeNull();

  for (const root of search.roots()) {
    const support = [...liveFixtureSupports(workspace, [root], { depth: 16 })][0]!;
    expect(support).toBeDefined();
    const concrete = workspace.materialize(support);
    const replayed = replayOrdinaryAcyclicProgram(f.snapshot, concrete.candidate, concrete.store, registry, undefined, authority, {
      context,
    });
    expect(replayed.ok, !replayed.ok ? replayed.error : '').toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    const app = replayed.proof.applications.find((application) => application.rule === 'square.midpoint-radius')!;
    expect(app.premises).toHaveLength(4);
    expect(app.outputs).toEqual(f.outputs);
    expect(app.introduces).toEqual([]);
    for (const port of app.premises) {
      const missing = { ...concrete.store };
      delete missing[port.app];
      expect(replayOrdinaryAcyclicProgram(f.snapshot, concrete.candidate, missing, registry, undefined, authority, { context }).ok).toBe(
        false,
      );
    }
    const { id: _id, ...payload } = app;
    const kept = app.outputs[concrete.candidate.root.output];
    const truncated = { ...payload, outputs: [kept] };
    const forged = { ...truncated, id: applicationId(truncated) };
    const candidate = {
      root: { app: forged.id, output: 0, fact: factKey(kept) },
      applications: concrete.candidate.applications.map((id) => (id === app.id ? forged.id : id)),
    };
    expect(
      replayOrdinaryAcyclicProgram(f.snapshot, candidate, { ...concrete.store, [forged.id]: forged }, registry, undefined, authority, {
        context,
      }).ok,
    ).toBe(false);
  }
});
