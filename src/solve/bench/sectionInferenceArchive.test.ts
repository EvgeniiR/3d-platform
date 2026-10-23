import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { createInferenceWorkspace } from '../claim/inferenceWorkspace';
import { createFiniteSupportArenaCompiler, finiteSupportArenaView } from '../claim/finiteSupportArena';
import { freezeConstructorCatalogue } from '../planning/constructorCatalogue';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from '../sections/registry';
import { prepareSectionSource } from '../sections/prepare';
import type { SectionPlanRecipe } from '../sections/types';
import type { RuleBinding } from '../claim/types';
import {
  admitDeclaredSectionInferenceRecords,
  admitObservedSectionArchive,
  APPROVED_SECTION_OBSERVATION,
  observedSectionArchiveAdmissionView,
  checkedSectionInferenceRecordsView,
  type DeclaredSectionRecordsRequest,
} from './sectionInferenceArchive';

function fixture(cycle = false) {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const constructors = freezeConstructorCatalogue(admitted.base, {}, []);
  if (!constructors.ok) throw Error(constructors.reason);
  const planes = Object.fromEntries(Array.from({ length: 9 }, (_, id) => [`diagnostic-plane-${id}`, { triple: ['A', 'B', 'C'] as const }]));
  const { id: _id, ...data } = admitted.base;
  const snapshot = freezeSnapshot({ ...data, planes: { ...planes, ...data.planes }, constructors: constructors.catalogue });
  const recipe: SectionPlanRecipe = {
    id: 'tiny-declared-native',
    question: admitted.question,
    cycle: ['A', 'C', 'C1', 'A1'],
    auxiliaries: {},
    goalCorners: [],
    planes,
    ruleIds: ['definition.box', 'source.admit', 'metric.pythagoras'],
    demands: [],
    traceEvents: [],
  };
  const workspace = createInferenceWorkspace(snapshot, admitted.context, SECTION_RULES, SECTION_AUTHORITY);
  const put = (binding: RuleBinding, premises: readonly number[] = []) => {
    const value = workspace.intern(binding, premises);
    if (!value?.added) throw Error(`Fixture intern ${binding.kind}`);
    return value.edge;
  };
  const box = put({ kind: 'definition.box', source: 'figure' });
  const source = (a: string, b: string) => {
    const id = Object.keys(snapshot.sources).find((id) => {
      const c = snapshot.sources[id].claim;
      return c.kind === 'length-sq' && [...c.segment].sort().join() === [a, b].sort().join();
    });
    if (!id) throw Error('Source missing');
    return put({ kind: 'source.admit', source: id }).outputs[0];
  };
  const ab = source('A', 'B'),
    bc = source('B', 'C');
  const orth = workspace.fact(factKey({ kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'C'] }));
  if (orth === undefined) throw Error('Orthogonal missing');
  put({ kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [orth, ab, bc]);
  if (cycle) {
    const at = box.conclusions.findIndex(
      (claim) => claim.kind === 'equal-directed-segments' && [claim.first, claim.second].some((line) => [...line].sort().join() === 'A,B'),
    );
    const claim = box.conclusions[at];
    if (claim?.kind !== 'equal-directed-segments') throw Error('Equal relation missing');
    const first = [...claim.first].sort() as [string, string],
      second = [...claim.second].sort() as [string, string];
    const firstFact = workspace.facts.findIndex((c) => c.kind === 'length-sq' && [...c.segment].sort().join() === first.join());
    const seed = firstFact >= 0 ? firstFact : source(...first);
    const forward = put({ kind: 'metric.equal-segment', first, second }, [box.outputs[at], seed]);
    put({ kind: 'metric.equal-segment', first: second, second: first }, [box.outputs[at], forward.outputs[0]]);
  }
  const request: DeclaredSectionRecordsRequest = {
    input,
    recipe,
    records: {
      snapshot,
      context: admitted.context,
      facts: workspace.facts,
      edges: workspace.edges,
      producers: workspace.facts.map((_claim, fact) => ({ fact, producers: workspace.producers(fact) })),
    },
  };
  return { request, workspace, ab, orth };
}
function checked(request: DeclaredSectionRecordsRequest) {
  const result = admitDeclaredSectionInferenceRecords(request);
  expect(result.status).toBe('checked-records');
  if (result.status !== 'checked-records') throw Error(JSON.stringify(result));
  return result;
}
function changed(edit: (request: any) => void) {
  const { request } = fixture();
  const copy = structuredClone(request);
  edit(copy);
  return admitDeclaredSectionInferenceRecords(copy);
}

describe('trusted finite section archive admission', () => {
  it('rechecks real full bundles and temporal raw facts into a fresh namespace without minting archive/A authority', () => {
    const { request, workspace } = fixture(),
      result = checked(request);
    expect(result.workspace).not.toBe(workspace);
    expect(result.workspace.namespace).not.toBe(workspace.namespace);
    expect(result.workspace.snapshot).not.toBe(workspace.snapshot);
    expect(result.workspace.snapshot.id).toBe(workspace.snapshot.id);
    expect(stableKey(result.workspace.facts)).toBe(stableKey(request.records.facts));
    expect(stableKey(result.workspace.edges)).toBe(stableKey(request.records.edges));
    expect(result.workspace.edges[0].outputs.length).toBeGreaterThan(64);
    expect(result.factMapping).toEqual(request.records.facts.map((_claim, id) => id));
    expect(result.templateMapping).toEqual(request.records.edges.map((_edge, id) => id));
    for (let id = 0; id < result.workspace.facts.length; id++) {
      expect(result.workspace.witness(id)).toBeUndefined();
      expect(result.workspace.producers(id)).toEqual(request.records.producers[id].producers);
    }
    expect(result.stats.checkerCalls).toBe(request.records.edges.length);
    expect(result.stats.producerOccurrences).toBe(request.records.edges.reduce((sum, edge) => sum + edge.outputs.length, 0));
    expect(result).toHaveProperty('kind', 'declared-finite-set');
    for (const key of ['arena', 'coverage', 'observation', 'archivedAvailable', 'authorized']) expect(key in result).toBe(false);
  });
  it('retains a later semantic producer cycle and lets unchanged A exclude full-output ancestry conflicts', () => {
    const { request, ab } = fixture(true),
      result = checked(request);
    expect(result.workspace.edges.filter((edge) => edge.rule === 'metric.equal-segment')).toHaveLength(2);
    const compiler = createFiniteSupportArenaCompiler({
      workspace: result.workspace,
      authority: SECTION_AUTHORITY,
      goal: (claim) => factKey(claim) === factKey(result.workspace.facts[ab]),
      depth: 8,
      coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
      discoveryRuleIds: [],
      stop: { reason: 'separate-test-only-declared-grammar', pendingRules: 0, caps: [] },
    });
    let state = compiler.advance();
    while (state.status === 'running') state = compiler.advance();
    expect(state.status).toBe('compiled');
    if (state.status === 'compiled') {
      expect(state.stats.cycleExcluded).toBeGreaterThan(0);
      expect(finiteSupportArenaView(state.arena).sourceEdges).toBe(result.workspace.edges);
    }
  });
  it.each([
    'id',
    'key',
    'estimate',
    'revision',
    'rule',
    'raw',
    'outputs',
    'requires',
    'introduces',
    'fact',
    'producer',
    'missing-producer',
    'temporal',
  ])('rejects %s record corruption without exposing a checked prefix', (field) => {
    const result = changed((r) => {
      const edge = r.records.edges[0];
      if (field === 'id') edge.id = 99;
      if (field === 'key') edge.key += 'x';
      if (field === 'estimate') edge.estimate++;
      if (field === 'revision') edge.revision = 2;
      if (field === 'rule') edge.rule = 'source.admit';
      if (field === 'raw') edge.conclusions = edge.conclusions.slice(1);
      if (field === 'outputs') edge.outputs = edge.outputs.slice(1);
      if (field === 'requires') edge.requires = [];
      if (field === 'introduces') edge.introduces = ['A'];
      if (field === 'fact') r.records.facts[0] = { ...r.records.facts[0], kind: 'in-plane', point: 'A', plane: 'base' };
      if (field === 'producer') r.records.producers[0].producers[0].output++;
      if (field === 'missing-producer') r.records.producers.pop();
      if (field === 'temporal') {
        const [a, b] = r.records.edges;
        r.records.edges = [b, a, ...r.records.edges.slice(2)];
        r.records.edges.forEach((e: any, id: number) => (e.id = id));
      }
    });
    expect(result.status).toBe('unsupported');
    expect('workspace' in result).toBe(false);
    expect('arena' in result).toBe(false);
  });
  it('rejects a semantically equal changed first raw fact representation', () => {
    const { request, orth } = fixture();
    const copy = structuredClone(request) as any;
    const claim = copy.records.facts[orth];
    copy.records.facts[orth] = { ...claim, first: [...claim.first].reverse() };
    expect(factKey(copy.records.facts[orth])).toBe(factKey(request.records.facts[orth]));
    expect(admitDeclaredSectionInferenceRecords(copy).status).toBe('unsupported');
  });
  it.each(['input', 'context', 'plane', 'point', 'catalogue', 'cycle', 'auxiliary', 'recipe-plane', 'custom-authority'])(
    'rejects %s source/recipe substitution',
    (field) => {
      const result = changed((r) => {
        if (field === 'input') r.input.scene.template.params.a = '7';
        if (field === 'context') r.records.context.chapter = 'volumes';
        if (field === 'plane') r.records.snapshot.planes[r.recipe.question.plane] = { triple: ['A', 'B', 'C'] };
        if (field === 'point') delete r.records.snapshot.points.A;
        if (field === 'catalogue') r.records.snapshot.constructors.entries = ['A'];
        if (field === 'cycle') r.recipe.cycle = ['A', 'B', 'C'];
        if (field === 'auxiliary') r.recipe.auxiliaries.A = { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'B', b: 'C' } };
        if (field === 'recipe-plane') r.recipe.planes.foreign = { triple: ['A', 'B', 'C'] };
        if (field === 'custom-authority') r.authority = { validate: true };
      });
      expect(result.status).toBe('unsupported');
      expect('workspace' in result).toBe(false);
    },
  );
  it('owns caller records and refuses accessors before invoking them', () => {
    const { request } = fixture();
    let called = false;
    Object.defineProperty(request.records, 'foreign', {
      enumerable: true,
      get() {
        called = true;
        return 1;
      },
    });
    expect(admitDeclaredSectionInferenceRecords(request).status).toBe('unsupported');
    expect(called).toBe(false);
  });
  it.each(['work', 'bytes', 'checkerCalls'] as const)('enforces zero and positive %s limits with no prefix result', (kind) => {
    const { request } = fixture();
    expect(admitDeclaredSectionInferenceRecords(request, { [kind]: 0 }).status).toBe('inconclusive');
    const baseline = checked(request);
    const result = admitDeclaredSectionInferenceRecords(request, { [kind]: baseline.stats[kind] - 1 });
    expect(result.status).toBe('inconclusive');
    expect('workspace' in result).toBe(false);
  });
  it('distinguishes declared quantity from authenticated historical quantity', () => {
    const { request } = fixture();
    const declared = { ...request, input: { ...request.input, scale: { kind: 'unit' as const, unit: 'cm' as const } } };
    const result = checked(declared);
    expect(result.input.scale).toEqual({ kind: 'unit', unit: 'cm' });
    expect('observation' in result).toBe(false);
    expect('arena' in result).toBe(false);
  });
  it('refuses arbitrary encoded bytes before decode and only copies bounded approved-size buffers', () => {
    const { request } = fixture();
    expect(admitObservedSectionArchive(new Uint8Array(), request).status).toBe('unsupported');
    const bytes = new Uint8Array(APPROVED_SECTION_OBSERVATION.bytes);
    const result = admitObservedSectionArchive(bytes, request);
    expect(result.status).toBe('unsupported');
    if (result.status === 'unsupported') expect(result.stage).toBe('encoded');
    expect('workspace' in result).toBe(false);
    expect(admitObservedSectionArchive(bytes, request, { encodedBytes: bytes.length - 1 }).status).toBe('inconclusive');
    expect(admitObservedSectionArchive(bytes, request, { bytes: 0 }).status).toBe('inconclusive');
  });
  it('uses the intrinsic bounded byte length without invoking a shadow getter', () => {
    const { request } = fixture();
    const bytes = new Uint8Array(APPROVED_SECTION_OBSERVATION.bytes);
    let calls = 0;
    Object.defineProperty(bytes, 'byteLength', {
      get() {
        calls++;
        return 1000000000;
      },
    });
    const result = admitObservedSectionArchive(bytes, request);
    expect(result.status).toBe('unsupported');
    expect(result.stats.encodedBytes).toBe(APPROVED_SECTION_OBSERVATION.bytes);
    expect(calls).toBe(0);
  });
  it('authenticates only original checked records with separately paid current validation', () => {
    const result = checked(fixture().request);
    const issuance = { ...result.stats };
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.stats)).toBe(true);
    const first = checkedSectionInferenceRecordsView(result);
    expect(first.status).toBe('current');
    if (first.status !== 'current') throw Error(first.reason);
    expect(first.records).toBe(result);
    expect(first.stats.work).toBeGreaterThan(0);
    expect(first.stats.bytes).toBeGreaterThan(0);
    expect(first.stats.checkerCalls).toBe(0);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.stats)).toBe(true);
    const second = checkedSectionInferenceRecordsView(result);
    expect(second.status).toBe('current');
    expect(second.stats).toEqual(first.stats);
    expect(result.stats).toEqual(issuance);
    expect(checkedSectionInferenceRecordsView({ ...result }).status).toBe('unsupported');
    expect('arena' in first).toBe(false);
    expect('admission' in first).toBe(false);
    expect('coverage' in first).toBe(false);
  });
  it('fails closed on changed checked-record methods and same-data source identity', () => {
    const result = checked(fixture().request);
    const workspace = result.workspace as { -readonly [K in keyof typeof result.workspace]: (typeof result.workspace)[K] };
    const materialize = workspace.materialize;
    workspace.materialize = (...args) => materialize(...args);
    expect(checkedSectionInferenceRecordsView(result).status).toBe('unsupported');
    workspace.materialize = materialize;
    expect(checkedSectionInferenceRecordsView(result).status).toBe('current');
    const snapshot = workspace.snapshot;
    workspace.snapshot = Object.freeze({ ...snapshot });
    expect(checkedSectionInferenceRecordsView(result).status).toBe('unsupported');
    workspace.snapshot = snapshot;
    expect(checkedSectionInferenceRecordsView(result).status).toBe('current');
    expect(result.stats.checkerCalls).toBe(result.workspace.edges.length);
    expect('observation' in result).toBe(false);
  });
  it('never turns declared records or a forged object into an authenticated observed import receipt', () => {
    const result = checked(fixture().request);
    expect('admission' in result).toBe(false);
    expect(() => observedSectionArchiveAdmissionView({ profile: 'observed-section-archive-admission-v1' })).toThrow('Unknown or changed');
    expect(Object.isSealed(result.workspace)).toBe(true);
    expect(() => Object.defineProperty(result.workspace, 'unexpected', { value: true })).toThrow();
    const methods = Object.getOwnPropertyDescriptors(result.workspace);
    expect(methods.facts.get).toBeTypeOf('function');
    expect(methods.edges.get).toBeTypeOf('function');
    expect(methods.materialize.writable).toBe(true); // Receipt guard, rather than shared mutable memo state, observes later method replacement.
  });
});
