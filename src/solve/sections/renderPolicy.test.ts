import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { SCHOOL_RENDER_POLICY } from '../claim/schoolRenderPolicy';
import { sectionProofFixture } from './proof.testSupport';
import { SECTION_RULES } from './registry';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { parseExact } from '../../math/parse';
import { rebuild, sectionBase } from './prepare.testSupport';
import { createSectionRenderPolicy } from './renderPolicy';

afterEach(() => setAppLocale('ru'));

function fixture(size = '2') {
  const f = sectionProofFixture(
    assembleSolveInput({ scene: templateScene('cube', { a: size }), taskKind: 'section', slots: { plane: ['B', 'D', 'A1'] } }),
  );
  return { ...f, root: f.store[f.proof.root.app], rules: SECTION_RULES };
}

describe('checked section presentation policy', () => {
  it('admits independent section sources and requires an admitted section context', () => {
    const f = fixture(),
      other = sectionBase();
    expect(() => createSectionRenderPolicy([f.snapshot, other, f.snapshot])).not.toThrow();
    expect(() => createSectionRenderPolicy([])).toThrow('admitted section snapshots');
    expect(() => createSectionRenderPolicy([rebuild(f.snapshot, { section: undefined })])).toThrow('admitted section snapshots');
  });

  it('delegates the freshly replayed argument partition to the shared school policy in both languages', () => {
    const f = fixture(),
      policy = createSectionRenderPolicy([f.snapshot]);
    expect(f.claim).toMatchObject({ kind: 'section-area-sq', plane: f.snapshot.section!.plane, value: parseExact('12') });
    expect(new Set(f.claim.cycle)).toEqual(new Set(['B', 'D', 'A1']));
    const partitions = [];
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const partition = policy.partition!(f.proof);
      expect(partition).toEqual(SCHOOL_RENDER_POLICY.partition!(f.proof));
      partitions.push(partition);
    }
    expect(partitions[0]).toEqual(partitions[1]);
    expect(policy.group).toBe(SCHOOL_RENDER_POLICY.group);
    expect(policy.split).toBe(SCHOOL_RENDER_POLICY.split);
  });

  it('rejects a foreign snapshot at the actual partition boundary', () => {
    const f = fixture(),
      policy = createSectionRenderPolicy([f.snapshot]);
    expect(() => policy.partition!({ ...f.proof, snapshot: 'foreign' })).toThrow('differs from its admitted source');
  });

  it('retains original replay protection against foreign roots and changed complete output bundles', () => {
    const f = fixture(),
      other = fixture('4');
    const submit = (apps: typeof f.proof.applications, root = apps.at(-1)!) => {
      const submitted = candidate(apps, f.root);
      submitted.candidate = { ...submitted.candidate, root: root.outputs.length ? ref(root) : { ...ref(f.root), app: root.id } };
      return replay(f.snapshot, submitted.candidate, submitted.store, f.rules, {}, SECTION_AUTHORITY, {
        context: f.proof.context,
        goalPolicy: sectionGoalPolicy(f.snapshot, f.proof.context),
      });
    };
    expect(submit(f.proof.applications).ok).toBe(true);
    const foreign = candidate(f.proof.applications, f.root);
    foreign.candidate = { ...foreign.candidate, root: ref(other.root) };
    expect(
      replay(f.snapshot, foreign.candidate, foreign.store, f.rules, {}, SECTION_AUTHORITY, {
        context: f.proof.context,
        goalPolicy: sectionGoalPolicy(f.snapshot, f.proof.context),
      }).ok,
    ).toBe(false);
    for (const outputs of [[], [{ ...f.root.outputs[0], value: parseExact('13') }]]) {
      const forged = application(f.snapshot, f.root.binding, f.root.premises, outputs as typeof f.root.outputs);
      expect(submit([...f.proof.applications.filter((app) => app.id !== f.root.id), forged], forged).ok).toBe(false);
    }
  });
});

// Actual bilingual row/note bounds belong to claim/render.test.ts and semantic publication.
// The original oversized twelve-triangle partition rejection remains in templates/sectionAreas.test.ts.
