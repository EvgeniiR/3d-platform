import { afterEach, describe, expect, it, vi } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { newNativeBoxIncumbentFixture } from '../sections/sectionIncumbentEmbedding.testSupport';
import { embedSectionIncumbent, sectionIncumbentEmbeddingView } from '../sections/sectionIncumbentEmbedding';
import { sectionRootValueProfileView } from '../sections/sectionRootValueProfile';
import { finiteSupportArenaView } from '../claim/finiteSupportArena';
import { compileSectionSymbolicProfile } from '../claim/symbolicTeachingPrototype.testSupport';
import { replay, searchLimits } from '../claim/replay';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from '../sections/registry';
import * as finalization from '../sections/finalize';
import { admitDeclaredSectionInferenceRecords } from './sectionInferenceArchive';
import * as checkedRecords from './sectionInferenceArchive';
import {
  createSelectedSectionProfile,
  embedSelectedSectionWitness,
  selectedSectionProfileView,
  selectedSectionProfileStats,
  selectedSectionWitnessView,
} from './selectedSectionWitness';

function fixture() {
  const f = newNativeBoxIncumbentFixture({ checkedRecords: true });
  const records = admitDeclaredSectionInferenceRecords({
    input: f.input,
    recipe: f.recipe,
    records: {
      snapshot: f.snapshot,
      context: f.workspace.context,
      facts: f.workspace.facts,
      edges: f.workspace.edges,
      producers: f.workspace.facts.map((_, fact) => ({ fact, producers: f.workspace.producers(fact) })),
    },
  });
  if (records.status !== 'checked-records') throw Error(records.reason);
  const profile = createSelectedSectionProfile(records);
  if (profile.status !== 'certified') throw Error(profile.reason);
  return { ...f, records, sourceProfile: profile.profile };
}
afterEach(() => {
  vi.restoreAllMocks();
  setAppLocale('ru');
});

describe('fresh source-only selected section witness', () => {
  it('publishes the same current bilingual proof and cost as the legacy path without granting its capabilities', () => {
    const f = fixture();
    const root = selectedSectionProfileView(f.sourceProfile);
    expect(root.source.sourceEdges).toBe(f.records.workspace.edges);
    expect(root.source.rootFacts).toHaveLength(1);
    expect(root.compilation).toBe('not-performed');
    expect(root).not.toHaveProperty('arena');
    expect(root.source).not.toHaveProperty('workspace');
    expect(root.source).not.toHaveProperty('intern');
    expect(root.value.roots[0]).not.toHaveProperty('family');
    expect(() => finiteSupportArenaView(f.sourceProfile as never)).toThrow('Unknown');
    expect(() => sectionRootValueProfileView(f.sourceProfile as never)).toThrow('Unknown');
    expect(compileSectionSymbolicProfile(f.sourceProfile as never).status).toBe('unsupported');
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const selected = embedSelectedSectionWitness({ profile: f.sourceProfile, recipe: f.recipe, candidate: f.candidate, store: f.store });
      const legacy = embedSectionIncumbent({ profile: f.profile, recipe: f.recipe, candidate: f.candidate, store: f.store });
      expect(selected.status, 'reason' in selected ? selected.reason : '').toBe('embedded');
      expect(legacy.status, 'reason' in legacy ? legacy.reason : '').toBe('embedded');
      if (selected.status !== 'embedded' || legacy.status !== 'embedded') return;
      const view = selectedSectionWitnessView(selected.witness),
        old = sectionIncumbentEmbeddingView(legacy.incumbent);
      expect(view.proof.applications).toHaveLength(20);
      expect(view.cost).toBe(old.cost);
      expect(view.rating.signature).toBe(old.rating.signature);
      expect(view.publication.solution).toEqual(old.publication.solution);
      expect(view.publication.audit.gaps).toEqual([]);
      expect(view.membership.status).toBe('verified-original-source-language');
      expect(view.grammarCompleteness).toBe('not-certified');
      expect(() => sectionIncumbentEmbeddingView(selected.witness as never)).toThrow('Unknown');
      expect(compileSectionSymbolicProfile(f.profile, {}, { incumbent: selected.witness as never }).status).toBe('unsupported');
      expect(() => selectedSectionWitnessView({ ...selected.witness })).toThrow('Unknown');
      setAppLocale(locale === 'ru' ? 'en' : 'ru');
      expect(() => selectedSectionWitnessView(selected.witness)).toThrow('Unknown or changed');
    }
    expect(selectedSectionProfileStats(f.sourceProfile).validations.calls).toBeGreaterThan(4);
  });
  it('uses a fresh private objective after the exposed source profile cache is poisoned', () => {
    const f = fixture(),
      root = selectedSectionProfileView(f.sourceProfile);
    const proof = replay(f.snapshot, f.candidate, f.store, SECTION_RULES, searchLimits(), SECTION_AUTHORITY, {
      context: root.source.context,
      goalPolicy: sectionGoalPolicy(f.snapshot, root.source.context),
    });
    if (!proof.ok) throw Error(proof.error);
    const poisoned = root.objective.rank(root.plan, { ...proof.proof, applications: [] }, root.source.registry);
    Reflect.deleteProperty(poisoned, 'rejected');
    Object.assign(poisoned, { cost: 0, measured: true, signature: 'poisoned' });
    const result = embedSelectedSectionWitness({ profile: f.sourceProfile, recipe: f.recipe, candidate: f.candidate, store: f.store });
    expect(result.status).toBe('embedded');
    if (result.status !== 'embedded') return;
    const view = selectedSectionWitnessView(result.witness);
    expect(view.cost).toBeGreaterThan(0);
    expect(view.rating.signature).not.toBe('poisoned');
  });
  it('rejects forged source capabilities, changed recipes, unsupported depth and physical cutoffs', () => {
    const f = fixture();
    expect(createSelectedSectionProfile({ ...f.records }).status).toBe('unsupported');
    expect(() => selectedSectionProfileView({ ...f.sourceProfile })).toThrow('Unknown');
    expect(createSelectedSectionProfile(f.records, { depth: 33 }).status).toBe('unsupported');
    expect(createSelectedSectionProfile(f.records, { limits: { work: 0 } }).status).toBe('inconclusive');
    expect(createSelectedSectionProfile(f.records, { limits: { bytes: 0 } }).status).toBe('inconclusive');
    const request = { profile: f.sourceProfile, recipe: f.recipe, candidate: f.candidate, store: f.store };
    expect(embedSelectedSectionWitness({ ...request, recipe: { ...f.recipe, id: 'foreign' } }).status).toBe('unsupported');
    expect(embedSelectedSectionWitness({ ...request, replayLimits: { depth: 33 } }).status).toBe('unsupported');
    expect(embedSelectedSectionWitness(request, { work: 0 }).status).toBe('inconclusive');
    expect(embedSelectedSectionWitness(request, { publishedBytes: 1 }).status).toBe('inconclusive');
    const shallow = createSelectedSectionProfile(f.records, { depth: 1 });
    if (shallow.status !== 'certified') throw Error(shallow.reason);
    expect(embedSelectedSectionWitness({ ...request, profile: shallow.profile }).status).not.toBe('embedded');
  });
  it('preserves typed checked-source work and byte cutoffs across the shared pipeline boundary', () => {
    const f = fixture(),
      original = checkedRecords.checkedSectionInferenceRecordsView;
    for (const reason of ['work', 'bytes']) {
      let calls = 0;
      const spy = vi.spyOn(checkedRecords, 'checkedSectionInferenceRecordsView').mockImplementation((records) => {
        calls++;
        return calls === 2
          ? {
              status: 'inconclusive',
              stage: 'checked-record-validation',
              reason,
              stats: { ...records.stats, work: 0, bytes: 0, checkerCalls: 0 },
            }
          : original(records);
      });
      expect(
        embedSelectedSectionWitness({ profile: f.sourceProfile, recipe: f.recipe, candidate: f.candidate, store: f.store }),
      ).toMatchObject({ status: 'inconclusive', reason });
      expect(calls).toBe(2);
      spy.mockRestore();
    }
  });
  it('revalidates the private checked source after the real publisher callback', () => {
    const f = fixture(),
      original = finalization.createSectionFinalizer;
    vi.spyOn(finalization, 'createSectionFinalizer').mockImplementation((...args) => {
      const finish = original(...args);
      return (...values) => {
        const value = finish(...values);
        return {
          ...value,
          publish: () => {
            const published = value.publish!();
            expect(f.records.workspace.intern({ kind: 'source.admit', source: 'figure.edge.["A","A1"]' }, [])?.added).toBe(true);
            return published;
          },
        };
      };
    });
    expect(embedSelectedSectionWitness({ profile: f.sourceProfile, recipe: f.recipe, candidate: f.candidate, store: f.store }).status).toBe(
      'unsupported',
    );
    expect(() => selectedSectionProfileView(f.sourceProfile)).toThrow();
  });
});
