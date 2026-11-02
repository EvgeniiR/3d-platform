import { expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { factShape } from '../claim/factShape';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { liveFixtureSupports } from '../claim/ordinaryFixture.testSupport';
import { proofContext } from '../claim/policy';
import { replay } from '../claim/replay';
import type { BackwardObligation, Claim, ClaimPattern, RuleRegistry, RuleSpec } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { activateFigureDefinition } from '../rules/figureDefinitionArena';
import { measureRatioScale } from '../rules/measureReadings';
import { sourceAdmit } from '../rules/pilotSources';
import { sectionDivisionScale } from '../rules/sectionRatios';
import type { IncrementalGeometryCursor, IncrementalGeometryView } from '../rules/incrementalGeometry';
import { createIncrementalSearch } from './incrementalSearch';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { ordinaryDiscovery } from './ordinaryDiscovery';

const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
const target = { kind: 'length-ratio-sq' as const, numerator: ['A', 'M'] as const, denominator: ['A', 'B'] as const };
const obligation = (claim: Claim): BackwardObligation | undefined =>
  claim.kind === 'directed-scale' &&
  factShape({ kind: 'length-ratio-sq', numerator: claim.first, denominator: claim.second }) === factShape(target)
    ? {
        binding: { kind: 'measure.ratio-scale', numerator: target.numerator, denominator: target.denominator },
        premises: [claim],
        conditions: [],
      }
    : undefined;

function* checkedScaleInverse(view: IncrementalGeometryView): IncrementalGeometryCursor {
  if (view.goal.kind !== 'length-ratio-sq') return;
  for (const claim of view.changedFacts?.() ?? view.facts?.() ?? []) {
    if (!view.spend()) return;
    const next = obligation(claim);
    if (next) yield { kind: 'row', obligation: next };
  }
}

function session(mode: 'inverse' | 'backward', missingChecker = false, longCursor = false, work?: number) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(scene, ['M'], {}, {}, 'definition-arena-v1')!)!;
  let calls = 0;
  const reading: RuleSpec = {
    ...measureRatioScale,
    theorem: {
      ...measureRatioScale.theorem!,
      reads: ['directed-scale'],
      ...(mode === 'backward' ? { backwardFacts: true as const } : {}),
      inverse:
        mode === 'inverse'
          ? function* (view) {
              if (view.goal.kind === 'length-ratio-sq') calls++;
              yield* checkedScaleInverse(view);
              if (longCursor && view.goal.kind === 'length-ratio-sq')
                for (let at = 0; at < 1000; at++) {
                  if (!view.spend()) return;
                  yield {
                    kind: 'row',
                    obligation: {
                      binding: { kind: 'source.admit', source: Object.keys(view.snapshot().sources)[0] },
                      premises: [],
                      conditions: [],
                    },
                  };
                }
            }
          : undefined,
    },
    ...(mode === 'backward'
      ? ({
          backwardKinds: ['length-ratio-sq'] as const,
          *backward(view) {
            calls++;
            for (const claim of view.facts ?? []) {
              if (!view.spend()) return;
              const next = obligation(claim);
              if (next) yield next;
            }
          },
        } satisfies Partial<RuleSpec>)
      : {}),
    ...(missingChecker ? { check: () => null } : {}),
  };
  // The late certificate arrives independently; only its original checker is
  // enrolled here, so new package proposers cannot pre-acquire this test premise.
  const registry: RuleRegistry = [sourceAdmit, { ...sectionDivisionScale, backward: undefined, theorem: undefined }, reading];
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY, undefined, [sourceAdmit.check]);
  const division = Object.entries(snapshot.sources).find(([, record]) => record.claim.kind === 'division' && record.claim.point === 'M')!;
  const admitted = workspace.intern({ kind: 'source.admit', source: division[0] }, [])!;
  const search = createIncrementalSearch({
    workspace,
    authority: FIGURE_AUTHORITY,
    context,
    registry,
    roots: [target],
    discover: ordinaryDiscovery,
    inheritedDiscovery: mode === 'inverse' ? false : undefined,
    ...(work === undefined ? {} : { limits: { work } }),
  });
  search.observeCheckedFacts();
  return { workspace, search, registry, division: admitted.edge.outputs[0], calls: () => calls };
}

function drain(search: ReturnType<typeof createIncrementalSearch>) {
  while (search.diagnostics().state === 'running') search.resume(64);
}

it.each(['inverse', 'backward'] as const)('wakes an exhausted %s from late original checked cooutputs without a new object', (mode) => {
  const { workspace, search, registry, division, calls } = session(mode);
  drain(search);
  expect(search.diagnostics().state).toBe('closed');
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics(),
    old = [...workspace.edges],
    points = workspace.snapshot.points,
    source = workspace.snapshot.id;
  const initialCalls = calls();
  const checked = workspace.intern({ kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } }, [division])!;
  expect(checked.edge.outputs).toHaveLength(2);
  search.observeCheckedFacts();
  drain(search);
  expect(search.roots()).toHaveLength(1);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ ...target, value: parseExact('1/4') });
  expect(search.diagnostics().factWakeups - before.factWakeups).toBe(1);
  expect(calls() - initialCalls).toBe(1);
  expect(search.diagnostics().work).toBeGreaterThan(before.work);
  expect(workspace.snapshot.id).toBe(source);
  expect(workspace.snapshot.points).toBe(points);
  old.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
  const support = [...liveFixtureSupports(workspace, search.roots(), { depth: 16 })].find((entry) => !!entry)!;
  const concrete = workspace.materialize(support);
  expect(replay(workspace.snapshot, concrete.candidate, concrete.store, registry, {}, FIGURE_AUTHORITY, { context }).ok).toBe(true);
  expect(
    replay(
      workspace.snapshot,
      concrete.candidate,
      concrete.store,
      registry.filter((rule) => rule.id !== 'measure.ratio-scale'),
      {},
      FIGURE_AUTHORITY,
      { context },
    ).ok,
  ).toBe(false);
  const stopped = search.diagnostics(),
    finalCalls = calls();
  search.observeCheckedFacts();
  expect(search.resume(64)).toEqual(stopped);
  expect(calls()).toBe(finalCalls);
});

it('keeps a late exact relation unproved when its original ratio checker is absent', () => {
  const { workspace, search, division } = session('inverse', true);
  drain(search);
  expect(workspace.intern({ kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } }, [division])).not.toBeNull();
  search.observeCheckedFacts();
  drain(search);
  expect(search.diagnostics().factWakeups).toBe(1);
  expect(search.roots()).toEqual([]);
});

it('does not notify a directed-scale reader for an unrelated checked source kind', () => {
  const { workspace, search, calls } = session('inverse');
  drain(search);
  const before = calls(),
    diagnostics = search.diagnostics();
  const unrelated = Object.entries(workspace.snapshot.sources).find(([, record]) => record.claim.kind === 'length-sq')!;
  expect(workspace.intern({ kind: 'source.admit', source: unrelated[0] }, [])).not.toBeNull();
  search.observeCheckedFacts();
  drain(search);
  expect(calls()).toBe(before);
  expect(search.diagnostics().factWakeups).toBe(diagnostics.factWakeups);
  expect(search.roots()).toEqual([]);
});

it('runs a ready checked-fact join ahead of an unfinished broad cursor without discarding that cursor', () => {
  const { workspace, search, division } = session('inverse', false, true);
  search.resume(8);
  expect(search.diagnostics().state).toBe('running');
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics().work;
  workspace.intern({ kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } }, [division]);
  search.observeCheckedFacts();
  for (let at = 0; at < 128 && !search.roots().length; at++) search.resume(1);
  expect(search.roots()).toHaveLength(1);
  expect(search.diagnostics().state).toBe('running');
  expect(search.diagnostics().work).toBeGreaterThan(before);
  expect(search.diagnostics().work - before).toBeLessThan(256);
  drain(search);
  expect(search.diagnostics().state).toBe('closed');
});

it('indexes checked worksheet conclusions before the first consumer spends its source allowance', () => {
  const { workspace, registry, division } = session('inverse');
  const scale = workspace.intern({ kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } }, [division])!;
  const ratio = workspace.intern({ kind: 'measure.ratio-scale', numerator: target.numerator, denominator: target.denominator }, [
    scale.edge.outputs[0],
  ])!;
  const search = createIncrementalSearch({
    workspace,
    registry,
    authority: FIGURE_AUTHORITY,
    context,
    roots: [target],
    limits: { work: 0 },
    inheritedDiscovery: false,
    *discover() {},
  });
  expect(search.roots()).toEqual(ratio.edge.outputs);
  expect(search.resume(1).state).toBe('bounded');
  expect(search.roots()).toEqual(ratio.edge.outputs);
});

function forwardSession(consumers: number, options: { missing?: boolean; facts?: number; helper?: boolean; dormant?: boolean } = {}) {
  const scene = templateScene('cube', { a: '6' });
  scene.points.push({ id: 'M', name: 'Teacher M', role: 'aux', def: { kind: 'midpoint', a: 'A', b: 'B' } });
  if (options.helper) scene.points.push({ id: 'K', name: 'Independent K', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'C1' } });
  const snapshot = ordinaryConstructorFrame(createFigureSnapshot(scene, ['M'], {}, {}, 'definition-arena-v1')!)!;
  const registry: RuleRegistry = [
    sourceAdmit,
    {
      ...sectionDivisionScale,
      theorem: { ...sectionDivisionScale.theorem, forwardFacts: ['division'] },
      ...(options.missing ? { check: () => null } : {}),
      ...(options.helper
        ? {
            check: (
              snapshot: Parameters<RuleSpec['check']>[0],
              binding: Parameters<RuleSpec['check']>[1],
              premises: Parameters<RuleSpec['check']>[2],
            ) => (snapshot.points.K ? sectionDivisionScale.check(snapshot, binding, premises) : null),
          }
        : {}),
    },
    {
      ...measureRatioScale,
      theorem: { ...measureRatioScale.theorem, inverse: checkedScaleInverse, outputKinds: ['length-ratio-sq'], reads: ['directed-scale'] },
    },
  ];
  const roots: ClaimPattern[] = [options.dormant ? { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'D' } } : target];
  const points = Object.keys(snapshot.points);
  for (const a of points)
    for (const b of points) {
      if (roots.length >= consumers) break;
      const goal = { ...target, numerator: [a, b] as const };
      if (a !== b && !roots.some((root) => factShape(root) === factShape(goal))) roots.push(goal);
    }
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY, undefined, [sourceAdmit.check]);
  const division = Object.entries(snapshot.sources).find(
    ([, record]) => record.claim.kind === 'division' && record.claim.point === 'M',
  )![0];
  if (options.dormant) workspace.intern({ kind: 'source.admit', source: division }, []);
  const search = createIncrementalSearch({
    workspace,
    authority: FIGURE_AUTHORITY,
    context,
    registry,
    roots,
    discover: ordinaryDiscovery,
    inheritedDiscovery: false,
    limits: { facts: options.facts ?? 512 },
  });
  return { workspace, search, registry, division };
}

it.each([1, 24])('shares one original forward proposer across %i consumers after a late checked division', (consumers) => {
  const { workspace, search, division } = forwardSession(consumers);
  drain(search);
  expect(search.roots()).toEqual([]);
  expect(search.diagnostics().forwardDispatches).toBe(0);
  workspace.intern({ kind: 'source.admit', source: division }, []);
  search.observeCheckedFacts();
  drain(search);
  expect(search.roots().some((fact) => factShape(workspace.facts[fact]) === factShape(target))).toBe(true);
  expect(search.diagnostics().forwardDispatches).toBe(1);
  expect(search.diagnostics().forwardWakeups).toBe(1);
  expect(new Set(workspace.edges.map((edge) => edge.key)).size).toBe(workspace.edges.length);
  const dispatches = search.diagnostics().forwardDispatches;
  const unrelated = Object.entries(workspace.snapshot.sources).find(([, record]) => record.claim.kind === 'length-sq')![0];
  workspace.intern({ kind: 'source.admit', source: unrelated }, []);
  search.observeCheckedFacts();
  drain(search);
  expect(search.diagnostics().forwardDispatches).toBe(dispatches);
});

it('retains a forward proposal across a fact capacity stop without resetting paid work', () => {
  const { workspace, search, division } = forwardSession(1, { facts: 1 });
  drain(search);
  const source = workspace.intern({ kind: 'source.admit', source: division }, [])!.edge;
  search.observeCheckedFacts();
  drain(search);
  expect(search.diagnostics().caps).toContain('facts');
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics();
  expect(search.resume(64)).toEqual(before);
  search.widenLimits({ facts: 32 });
  drain(search);
  expect(search.roots()).toHaveLength(1);
  expect(search.diagnostics().work).toBeGreaterThan(before.work);
  expect(workspace.edges[source.id]).toBe(source);
});

it('cannot replace a missing original forward checker with trusted proposer output', () => {
  const { workspace, search, division } = forwardSession(1, { missing: true });
  drain(search);
  workspace.intern({ kind: 'source.admit', source: division }, []);
  search.observeCheckedFacts();
  drain(search);
  expect(search.diagnostics().forwardDispatches).toBe(1);
  expect(workspace.facts.some((claim) => claim.kind === 'directed-scale')).toBe(false);
  expect(search.roots()).toEqual([]);
});

it('retries a null forward tuple after compatible domain growth and retains successful source evidence', () => {
  const { workspace, search, division } = forwardSession(1, { helper: true });
  drain(search);
  const source = workspace.intern({ kind: 'source.admit', source: division }, [])!.edge;
  search.observeCheckedFacts();
  drain(search);
  expect(search.roots()).toEqual([]);
  const before = search.diagnostics();
  expect(search.admitSnapshot(activateFigureDefinition(workspace.snapshot, 'K')!).ok).toBe(true);
  drain(search);
  expect(search.roots()).toHaveLength(1);
  expect(search.diagnostics().checkedTuples).toBeGreaterThan(before.checkedTuples);
  expect(search.diagnostics().work).toBeGreaterThan(before.work);
  expect(workspace.edges[source.id]).toBe(source);
});

it('keeps a scalar producer dormant for an angle and activates its old checked division when a ratio needs it', () => {
  const { workspace, search } = forwardSession(1, { dormant: true });
  const source = workspace.snapshot.id,
    previous = [...workspace.edges];
  drain(search);
  expect(search.diagnostics().forwardDispatches).toBe(0);
  expect(search.diagnostics().forwardRules[0].enabled).toBe(false);
  expect(search.addRoot(target)).toBe(true);
  drain(search);
  expect(search.diagnostics().forwardDispatches).toBe(1);
  expect(search.diagnostics().forwardRules[0].enabled).toBe(true);
  expect(search.roots().some((fact) => factShape(workspace.facts[fact]) === factShape(target))).toBe(true);
  expect(workspace.snapshot.id).toBe(source);
  previous.forEach((edge) => expect(workspace.edges[edge.id]).toBe(edge));
});

it('retains late checked-fact notification work across every small cap through copying and reader dispatch', () => {
  const baseline = session('inverse');
  drain(baseline.search);
  const initialWork = baseline.search.diagnostics().work;
  for (let offset = 0; offset <= 40; offset++) {
    const { workspace, search, division } = session('inverse', false, false, initialWork + offset);
    drain(search);
    const before = search.diagnostics().work;
    workspace.intern({ kind: 'section.division-scale', division: { point: 'M', a: 'A', b: 'B' } }, [division]);
    search.observeCheckedFacts();
    drain(search);
    search.widenLimits({ work: initialWork + 2048 });
    drain(search);
    expect(search.roots(), `cap offset ${offset}`).toHaveLength(1);
    expect(workspace.facts[search.roots()[0]]).toMatchObject({ ...target, value: parseExact('1/4') });
    expect(search.diagnostics().work).toBeGreaterThanOrEqual(before);
  }
});
