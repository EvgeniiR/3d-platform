import { sectionProofFixture } from './proof.testSupport';
/** Ordinary source search and fresh replay precede the shared teaching layout. */
import { afterEach, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import type { NamingContext } from '../claim/types';
import { replay } from '../claim/replay';
import { createMathTemplate } from '../templates/math';
import {
  createPerpendicularOffsetLengthTemplate,
  perpendicularOffsetLengthNoteProfile,
  perpendicularOffsetLengthProfile,
} from '../templates/perpendicularOffsetLength';
import { perpendicularOffsetLength } from '../rules/perpendicularOffsetLength';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { sectionGoalPolicy } from './goalPolicy';
import { composeSectionRules, SECTION_RULES } from './registry';
afterEach(() => setAppLocale('ru'));
const registry = composeSectionRules(SECTION_RULES, [perpendicularOffsetLength]);
it('derives the frozen MNK section area with two offset theorems and Pythagoras rather than affine length formulas', () => {
  const loaded = loadLibraryTask(GENERAL_BOOK_FIXTURES[3]);
  if (!loaded.ok) throw Error(loaded.error);
  const input = {
    ...assembleSolveInput({ scene: loaded.loaded.scene, taskKind: 'section', slots: loaded.loaded.slots }),
    method: 'synthetic' as const,
  };
  const result = sectionProofFixture(input, 'synthetic', registry);
  const { snapshot, recipe } = result;
  const checked = replay(snapshot, result.candidate, result.store, registry, result.attempts[0].allocatedLimits, SECTION_AUTHORITY, {
    context: result.proof.context,
    goalPolicy: sectionGoalPolicy(snapshot, result.proof.context),
  });
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) return;
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output],
    reference = GENERAL_SOURCE_REFERENCES.find((r) => r.task === GENERAL_BOOK_FIXTURES[3].id && r.method === 'synthetic')!;
  if (root.kind !== 'section-area-sq' || !('squared' in reference.expected)) throw Error('Area root expected');
  expect(radEq(root.value, reference.expected.squared)).toBe(true);
  expect(checked.proof.applications.filter((app) => app.rule === 'metric.perpendicular-offset-length')).toHaveLength(2);
  expect(checked.proof.applications.some((app) => app.rule === 'metric.affine-length')).toBe(false);
  expect(Object.keys(recipe.auxiliaries).filter((id) => !recipe.goalCorners.some((p) => p.point === id))).toHaveLength(3);
  const proof = checked.proof,
    naming: NamingContext = {
      names: Object.fromEntries(
        Object.entries(snapshot.points).map(([id, p]) => [id, p.name ?? ('preferredName' in p ? p.preferredName : undefined) ?? id]),
      ),
      point: (id) => ({ id, name: naming.names[id], position: proof.points[id] }),
      plane: (id) =>
        requirePlaneTriple(snapshot, id).map((point) => ({ id: point, name: naming.names[point], position: proof.points[point] })),
      planeRef: (id) => planeReference(snapshot.planes[id]),
      forApplication: () => {
        throw Error('Ungrouped offset calculation');
      },
    },
    render = createPerpendicularOffsetLengthTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  for (const app of proof.applications.filter((app) => app.rule === 'metric.perpendicular-offset-length')) {
    const localized = (['ru', 'en'] as const).map((locale) => {
      setAppLocale(locale);
      const fragment = render(app, { naming, block: { id: app.id, applications: [app], dependsOn: [] } })!;
      expect(fragment.lines.length).toBe(perpendicularOffsetLengthProfile(app));
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(perpendicularOffsetLengthNoteProfile(app)!);
      for (const line of fragment.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      if (locale === 'en') expect([fragment.title, ...fragment.notes].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      return fragment;
    });
    expect(localized[0].lines).toEqual(localized[1].lines);
    expect(() => render({ ...app }, { naming, block: { id: app.id, applications: [app], dependsOn: [] } })).toThrow('checked application');
  }
});
