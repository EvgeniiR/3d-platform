import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { radEq, radFromInt } from '../../math/rad';
import { createFiniteSupportArenaCompiler, finiteSupportArenaView, type FiniteSupportArena } from '../claim/finiteSupportArena';
import { factKey, immutable, stableKey } from '../claim/identity';
import type { InferenceTemplate } from '../claim/inferenceWorkspace';
import { compileSectionSymbolicProfile } from '../claim/symbolicTeachingPrototype.testSupport';
import { withTeachingActivation } from '../claim/teachingEnrollment';
import type { Claim, ProofContext, RuleRegistry } from '../claim/types';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { prepareSectionSource } from './prepare';
import { SECTION_RULES } from './registry';
import { sectionAreaValue, sectionKindValue } from './goalValue';
import {
  createSectionRootValueProfile,
  sectionRootValueProfileView,
  type SectionRootValueProfile,
  type SectionRootValueRequest,
} from './sectionRootValueProfile';

const cycle = ['A', 'C', 'C1', 'A1'];
function fixture(
  options: {
    values?: readonly number[];
    aliases?: boolean;
    edges?: boolean;
    narrow?: boolean;
    context?: ProofContext;
    registry?: RuleRegistry;
    fullBox?: boolean;
  } = {},
) {
  const input = assembleSolveInput({
    scene: templateScene('box', { a: '3', b: '4', c: '5' }),
    taskKind: 'section',
    slots: { plane: ['A', 'C', 'A1'] },
  });
  const admitted = prepareSectionSource(input, 'section');
  if (admitted.status !== 'ready') throw Error(admitted.reason);
  const plane = admitted.question.plane;
  let facts = immutable((options.values ?? [625]).map((n): Claim => ({ kind: 'section-area-sq', plane, cycle, value: radFromInt(n) })));
  let edges = immutable(
    (options.edges === false ? [] : facts).map((claim, id): InferenceTemplate => ({
      id,
      key: String(id),
      estimate: 0,
      rule: 'section.area-goal',
      revision: 1,
      binding: { kind: 'section.area-goal', plane, cycle },
      premises: [],
      outputs: [id],
      requires: [],
      introduces: [],
      conclusions: [options.aliases ? ({ ...claim, cycle: ['C1', 'C', 'A', 'A1'] } as Claim) : claim],
    })),
  );
  if (options.fullBox) {
    const binding = { kind: 'definition.box' as const, source: 'figure' as const };
    const checked = SECTION_RULES.find((rule) => rule.id === binding.kind)!.check(admitted.base, binding, []);
    if (!checked) throw Error('Missing original box theorem');
    const all = [...facts];
    const outputs = checked.outputs.map((claim) => {
      let id = all.findIndex((item) => factKey(item) === factKey(claim));
      if (id < 0) {
        id = all.length;
        all.push(claim);
      }
      return id;
    });
    facts = immutable(all);
    edges = immutable([
      ...edges,
      {
        id: edges.length,
        key: 'full-box',
        estimate: 0,
        rule: binding.kind,
        revision: 1 as const,
        binding,
        premises: [],
        outputs,
        conclusions: checked.outputs,
        requires: [],
        introduces: checked.introduces,
      },
    ]);
  }
  const source = {
    snapshot: admitted.base,
    context: options.context ?? admitted.context,
    registry: options.registry ?? SECTION_RULES,
    namespace: immutable({}),
    facts,
    edges,
    authorized: true,
    matches: () => true,
  };
  // A bookkeeping archive tests value/coverage, never checked derivability or proof existence.
  const compiler = createFiniteSupportArenaCompiler({
    workspace: source,
    authority: SECTION_AUTHORITY,
    goal: (claim) => !options.narrow && claim.kind === 'section-area-sq',
    depth: 4,
    coverage: { archive: 'captured-complete', discovery: 'prefix', generation: 'unknown' },
    discoveryRuleIds: [],
    stop: { reason: 'fixture', pendingRules: 0, caps: [] },
  });
  let state = compiler.advance(1000);
  while (state.status === 'running') state = compiler.advance(1000);
  if (state.status !== 'compiled') throw Error(state.status);
  const request: SectionRootValueRequest = { arena: state.arena, input, planId: 'declared-native', cycle };
  return { request, source, plane };
}
function certified(request: SectionRootValueRequest): SectionRootValueProfile {
  const result = createSectionRootValueProfile(request);
  expect(result.status, 'reason' in result ? result.reason : result.status).toBe('certified');
  if (result.status !== 'certified') throw Error(result.reason);
  return result.profile;
}

describe('section all-root value profile', () => {
  it('owns actual source policy and retains distinct original raw aliases without claiming reachability', () => {
    const { request, source } = fixture({ aliases: true });
    const profile = certified(request),
      view = sectionRootValueProfileView(profile);
    const symbolic = compileSectionSymbolicProfile(profile);
    expect(symbolic.status).toBe('compiled');
    if (symbolic.status === 'compiled') {
      expect(symbolic.rootProfile).toBe(view);
      expect(symbolic.compiled.arena).toBe(view.arena);
      expect(symbolic.compiled.source).toBe(view.source);
      expect(symbolic.optimization).not.toHaveProperty('cost');
      expect(symbolic.optimization).toBe(view.optimization);
      expect(symbolic.optimization.status).toBe('blocked');
    }
    expect(radEq(view.value.common, radFromInt(625))).toBe(true);
    expect(view.value.roots).toEqual([{ fact: 0, family: 0, producers: [{ inference: 0, output: 0 }] }]);
    expect(view.value.rawAliases[0].claim).toBe(source.edges[0].conclusions[0]);
    expect(view.value.rawAliases[0].claim).not.toBe(source.facts[0]);
    expect(view.readValue(source.edges[0].conclusions[0])).not.toBeNull();
    expect(view.goalPolicy.id).toContain('section-method:');
    expect(view.objective.id).toBe('teaching-work-v5');
    expect(view.objective.incomplete).toBe('measured-first');
    expect(Object.isFrozen(view.objective)).toBe(true);
    expect(view.source.coverage.discovery).toBe('prefix');
    expect(view.reachability).toBe('not-certified');
    expect(view.factUniverseBound).toBe('not-certified');
    expect(view.optimization.status).toBe('blocked');
    expect(view.publicationEmbedding).toBe('unavailable');
    Object.assign(request.input, { scale: { kind: 'unit', unit: 'm' } });
    expect(view.quantity).toEqual({ kind: 'plain' });
  });
  it('retains the complete original box bundle even outside root reachability', () => {
    const { request, source } = fixture({ fullBox: true });
    const view = sectionRootValueProfileView(certified(request));
    expect(source.edges[1].conclusions).toHaveLength(60);
    expect(view.source.sourceEdges[1]).toBe(source.edges[1]);
    expect(view.source.excludedEdgeIds).toContain(1);
    expect(view.value.rawAliases).toHaveLength(1);
  });
  it('certifies a true zero-production root without calling it reachable', () => {
    const { request } = fixture({ edges: false });
    const view = sectionRootValueProfileView(certified(request));
    expect(view.value.roots[0].producers).toEqual([]);
    expect(view.source.families[view.value.roots[0].family].productions).toEqual([]);
    expect(view.reachability).toBe('not-certified');
  });
  it('refuses an opaque narrower arena goal even when its structural compilation succeeds', () => {
    const { request } = fixture({ narrow: true });
    expect(createSectionRootValueProfile(request)).toMatchObject({ status: 'unsupported', reason: 'Incomplete matching section root set' });
  });
  it('covers contradictory extra roots before any price or reachability exclusion', () => {
    const { request } = fixture({ values: [625, 626], edges: false });
    expect(createSectionRootValueProfile(request)).toMatchObject({
      status: 'unsupported',
      reason: 'Stronger all-root invariant has a false matching raw claim',
    });
  });
  it('rejects foreign context and original input content', () => {
    const { request } = fixture({ context: { chapter: 'parallelism', method: 'synthetic', allowBeyondSyllabus: false } });
    expect(createSectionRootValueProfile(request)).toMatchObject({ status: 'unsupported', reason: 'Foreign section context' });
    const other = fixture();
    const changed = assembleSolveInput({
      scene: templateScene('box', { a: '3', b: '4', c: '6' }),
      taskKind: 'section',
      slots: { plane: ['A', 'C', 'A1'] },
    });
    expect(createSectionRootValueProfile({ ...other.request, input: changed }).status).toBe('unsupported');
  });
  it('rejects replaced theorem authority and scoped control policy', () => {
    const registry = SECTION_RULES.map((rule, i) => (i === 0 ? { ...rule, check: () => null } : rule));
    const { request } = fixture({ registry });
    expect(createSectionRootValueProfile(request)).toMatchObject({
      status: 'unsupported',
      reason: 'Registry is not the full current section registry',
    });
    const foreignDiscovery = SECTION_RULES.map((rule, i) => (i === 0 ? { ...rule, deferredDiscovery: function* () {} } : rule));
    expect(createSectionRootValueProfile(fixture({ registry: foreignDiscovery }).request).status).toBe('unsupported');
    const current = fixture();
    expect(
      withTeachingActivation(
        () => 'control',
        () => createSectionRootValueProfile(current.request),
      ),
    ).toMatchObject({ status: 'unsupported' });
  });
  it('rejects later oversized or accessor-bearing metadata without invoking getters', () => {
    for (const mode of ['getter', 'oversized'] as const) {
      const registry = SECTION_RULES.map((rule) => ({ ...rule }));
      const { request } = fixture({ registry });
      const profile = certified(request);
      let invoked = false;
      if (mode === 'getter')
        Object.defineProperty(registry[0], 'discovery', {
          get() {
            invoked = true;
            throw Error('Getter ran');
          },
        });
      else Object.assign(registry[0], { discovery: { kind: 'fact-shapes', shapes: new Array(500_000) } });
      expect(() => sectionRootValueProfileView(profile)).toThrow();
      expect(invoked).toBe(false);
    }
  });
  it('binds physical quantities separately from identical numeric geometry and authenticates handles', () => {
    const { request } = fixture();
    const cm = sectionRootValueProfileView(certified({ ...request, input: { ...request.input, scale: { kind: 'unit', unit: 'cm' } } }));
    const m = sectionRootValueProfileView(certified({ ...request, input: { ...request.input, scale: { kind: 'unit', unit: 'm' } } }));
    expect(cm.quantity).not.toEqual(m.quantity);
    expect(cm.squaredAreaPower).toBe(4);
    expect(cm.publicAreaPower).toBe(2);
    expect(() => sectionRootValueProfileView({ profile: 'section-area-root-value-v1' })).toThrow('Unknown');
    expect(
      createSectionRootValueProfile({ ...request, input: { ...request.input, scale: { kind: 'unit', unit: 'km' } as never } }).status,
    ).toBe('unsupported');
  });
  it('preflights plain input before cloning and returns typed physical cutoffs', () => {
    const { request } = fixture();
    let invoked = false;
    const input = { ...request.input };
    Object.defineProperty(input, 'faces', {
      enumerable: true,
      get() {
        invoked = true;
        throw Error('Getter ran');
      },
    });
    expect(createSectionRootValueProfile({ ...request, input }).status).toBe('unsupported');
    expect(invoked).toBe(false);
    for (const malformed of [
      Object.defineProperty({ ...request.input }, 'hidden', { value: 1 }),
      { ...request.input, faces: new Array(2) },
      { ...request.input, faces: Object.assign([], { extra: 1 }) },
    ])
      expect(createSectionRootValueProfile({ ...request, input: malformed }).status).toBe('unsupported');
    for (const limit of [{ work: 0 }, { bytes: 0 }, { work: 10 }, { bytes: 100 }])
      expect(createSectionRootValueProfile(request, limit).status).toBe('inconclusive');
    expect(createSectionRootValueProfile(request, { work: 200_001 }).status).toBe('unsupported');
  });
  it('invalidates a handle when its original arena namespace changes', () => {
    const { request, source } = fixture();
    const profile = certified(request);
    source.namespace = immutable({ foreign: true });
    expect(() => sectionRootValueProfileView(profile)).toThrow();
  });
  it('keeps the existing exact goal projectors and rejects polygon-area aliases', () => {
    const { request, source, plane } = fixture();
    const recipe = { question: { kind: 'section' as const, plane }, cycle };
    expect(stableKey(sectionAreaValue(recipe, source.facts[0]))).toBe(stableKey(radFromInt(625)));
    expect(sectionAreaValue(recipe, { kind: 'polygon-area-sq', cycle, value: radFromInt(625) })).toBeNull();
    expect(sectionAreaValue({ ...recipe, cycle: ['A', 'B', 'C'] }, source.facts[0])).toBeNull();
    expect(sectionKindValue(recipe, source.facts[0])).toBeNull();
    expect(finiteSupportArenaView(request.arena as FiniteSupportArena).sourceEdges[0].conclusions).toHaveLength(1);
  });
});
