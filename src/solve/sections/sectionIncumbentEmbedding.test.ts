import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq, radFromInt } from '../../math/rad';
import { replay, searchLimits } from '../claim/replay';
import { immutable } from '../claim/identity';
import { createFiniteSupportArenaCompiler } from '../claim/finiteSupportArena';
import { sectionRootValueProfileView, createSectionRootValueProfile } from './sectionRootValueProfile';
import { sectionGoalPolicy } from './goalPolicy';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { sectionAreaValue } from './goalValue';
import { newNativeBoxIncumbentFixture } from './sectionIncumbentEmbedding.testSupport';
import { embedSectionIncumbent, sectionIncumbentEmbeddingView, type SectionIncumbentRequest } from './sectionIncumbentEmbedding';
import * as finalization from './finalize';

let native: ReturnType<typeof newNativeBoxIncumbentFixture> | undefined;
const fixture = () => (native ??= newNativeBoxIncumbentFixture());
const request = (): SectionIncumbentRequest => {
  const f = fixture();
  return { profile: f.profile, recipe: f.recipe, candidate: f.candidate, store: f.store };
};
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe('fresh current section incumbent embedding', () => {
  it('replays a NEW twenty-check 3x4x5 witness, proves exact arena membership and publishes current RU/EN', () => {
    const f = fixture();
    expect(f.checks).toBe(20);
    expect(f.workspace.edges[1].conclusions).toHaveLength(105);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const result = embedSectionIncumbent(request());
      expect(result.status, 'reason' in result ? result.reason : result.status).toBe('embedded');
      if (result.status !== 'embedded') return;
      const view = sectionIncumbentEmbeddingView(result.incumbent);
      expect(view.profile).toBe(f.profile);
      expect(radEq(view.rootProfile.value.common, radFromInt(625))).toBe(true);
      expect(view.membership.model.nodes).toHaveLength(20);
      expect(view.cost).toBeGreaterThan(0);
      expect(view.rating.measured).toBe(true);
      expect(view.cost).toBe(view.rating.cost);
      expect(view.publication.locale).toBe(locale);
      expect(view.publication.solution.answerTex).toContain('25');
      expect(view.publication.local.gaps).toEqual([]);
      expect(view.publication.audit.gaps).toEqual([]);
      expect(view.replayDomain).toMatchObject({
        provenance: 'owned-declared-current-section-defaults-v1',
        baseline: { depth: 16, goalCorners: 0, auxiliaries: 8 },
      });
      expect(view.factUniverseBound).toBe('not-certified');
      expect(view.optimization).toBe('not-authorized-by-incumbent-alone');
      expect(Object.isFrozen(view.rating)).toBe(true);
      expect(Object.isFrozen(view.publication.solution.steps[0].lines)).toBe(true);
    }
  });
  it('ignores a poisoned externally callable profile objective cache and returns owned immutable cost', () => {
    const f = fixture(),
      root = sectionRootValueProfileView(f.profile);
    const checked = replay(f.snapshot, f.candidate, f.store, SECTION_RULES, searchLimits(), SECTION_AUTHORITY, {
      context: root.source.context,
      goalPolicy: sectionGoalPolicy(f.snapshot, root.source.context),
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) return;
    const poisoned = root.objective.rank(root.plan, { ...checked.proof, applications: [] }, root.source.registry);
    Reflect.deleteProperty(poisoned, 'rejected');
    Object.assign(poisoned, { cost: 0, measured: true, signature: 'poisoned' });
    expect(root.objective.rank(root.plan, checked.proof, root.source.registry)).toMatchObject({ cost: 0, signature: 'poisoned' });
    const result = embedSectionIncumbent(request());
    expect(result.status, 'reason' in result ? result.reason : result.status).toBe('embedded');
    if (result.status !== 'embedded') return;
    const view = sectionIncumbentEmbeddingView(result.incumbent);
    expect(view.cost).toBeGreaterThan(0);
    expect(view.rating.signature).not.toBe('poisoned');
    expect(() => Object.assign(view.rating, { cost: 0 })).toThrow();
    expect(sectionIncumbentEmbeddingView(result.incumbent).cost).toBe(view.cost);
  });
  it('rejects a valid proof outside the exact declared support language', () => {
    const f = fixture(),
      root = sectionRootValueProfileView(f.profile);
    const source = { ...f.workspace, edges: immutable([]) };
    const compiler = createFiniteSupportArenaCompiler({
      workspace: source,
      authority: SECTION_AUTHORITY,
      goal: (claim) => sectionAreaValue(f.recipe, claim) !== null,
      depth: 16,
      coverage: { archive: 'captured-complete', discovery: 'unknown', generation: 'unknown' },
      discoveryRuleIds: [],
      stop: { reason: 'empty-declared-language', pendingRules: 0, caps: [] },
    });
    let state = compiler.advance(1000);
    while (state.status === 'running') state = compiler.advance(1000);
    expect(state.status).toBe('compiled');
    if (state.status !== 'compiled') return;
    const profile = createSectionRootValueProfile({ arena: state.arena, input: root.input, planId: f.recipe.id, cycle: f.recipe.cycle });
    expect(profile.status).toBe('certified');
    if (profile.status !== 'certified') return;
    expect(embedSectionIncumbent({ ...request(), profile: profile.profile })).toMatchObject({
      status: 'unsupported',
      reason: 'Current certificate is outside the exact captured arena bundles',
    });
  });
  it('rejects inconsistent recipe source definitions and publication-locale reuse', () => {
    const f = fixture();
    expect(embedSectionIncumbent({ ...request(), recipe: { ...f.recipe, planes: {} } }).status).toBe('unsupported');
    expect(
      embedSectionIncumbent({
        ...request(),
        recipe: { ...f.recipe, auxiliaries: { Z: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } } },
      }).status,
    ).toBe('unsupported');
    const result = embedSectionIncumbent(request());
    expect(result.status).toBe('embedded');
    if (result.status !== 'embedded') return;
    setAppLocale('en');
    expect(() => sectionIncumbentEmbeddingView(result.incumbent)).toThrow('Unknown or changed');
    setAppLocale('ru');
    expect(sectionIncumbentEmbeddingView(result.incumbent).publication.locale).toBe('ru');
  });
  it('refuses forged handles, altered plans/stores and replay-budget increases', () => {
    expect(() => sectionIncumbentEmbeddingView({ profile: 'current-section-incumbent-v1' })).toThrow('Unknown');
    expect(embedSectionIncumbent({ ...request(), recipe: { ...fixture().recipe, id: 'foreign' } }).status).toBe('unsupported');
    expect(embedSectionIncumbent({ ...request(), replayLimits: { depth: 17 } }).status).toBe('unsupported');
    expect(embedSectionIncumbent({ ...request(), candidate: { ...fixture().candidate, applications: [] } }).status).toBe('unsupported');
    expect(embedSectionIncumbent({ ...request(), replayLimits: { replayOperations: 0 } }).status).toBe('inconclusive');
  });
  it('returns typed zero/positive physical cutoffs and never invokes input getters', () => {
    for (const limit of [
      { work: 0 },
      { bytes: 100 },
      { applications: 19 },
      { outputOccurrences: 1 },
      { premiseReferences: 1 },
      { steps: 0 },
      { publishedBytes: 1 },
    ])
      expect(embedSectionIncumbent(request(), limit).status).toBe('inconclusive');
    let invoked = false;
    const recipe = { ...fixture().recipe };
    Object.defineProperty(recipe, 'cycle', {
      enumerable: true,
      get() {
        invoked = true;
        throw Error('Getter ran');
      },
    });
    expect(embedSectionIncumbent({ ...request(), recipe }).status).toBe('unsupported');
    expect(invoked).toBe(false);
  });
  it('revalidates source identity after the last actual publisher callback', () => {
    const f = newNativeBoxIncumbentFixture();
    const original = finalization.createSectionFinalizer;
    vi.spyOn(finalization, 'createSectionFinalizer').mockImplementation((...args) => {
      const finish = original(...args);
      return (...values) => {
        const value = finish(...values);
        return {
          ...value,
          publish: () => {
            const published = value.publish!();
            expect(f.workspace.intern({ kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, [])?.added).toBe(true);
            return published;
          },
        };
      };
    });
    const result = embedSectionIncumbent({ profile: f.profile, recipe: f.recipe, candidate: f.candidate, store: f.store });
    expect(result.status).toBe('unsupported');
  });
  it('keeps finalizer interruption and gapped publication from issuing any incumbent', () => {
    vi.spyOn(finalization, 'createSectionFinalizer').mockImplementation(() => {
      throw Error('Publication budget interrupted');
    });
    expect(embedSectionIncumbent(request()).status).toBe('inconclusive');
    vi.restoreAllMocks();
    vi.spyOn(finalization, 'createSectionFinalizer').mockImplementation(() => () => ({ gaps: ['fixture-gap'] }) as never);
    expect(embedSectionIncumbent(request()).status).toBe('unsupported');
  });
});
