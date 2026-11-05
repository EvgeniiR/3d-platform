/** Actual source preparation, bounded competition and fresh replay of the frozen complete area set. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { DEEP } from '../../test/deep.testSupport';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { SECTION_MIGRATION_REFERENCES } from '../bench/references.section-migration';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { factKey } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { solveSection } from './solve';
afterEach(() => setAppLocale('ru'));
// The other retained sources (cube KLM, cube parallel BC1 and D1CEK, and the four general-source fixtures) are coverage gaps listed in the producer inventory.
const ids = ['supplement1-prism-parallel-a1n-mb'];
const task = (id: string) => LIBRARY.find((t) => t.id === id) ?? GENERAL_BOOK_FIXTURES.find((t) => t.id === id)!;
function solve(source: LibraryTask, method: 'synthetic' | 'traces', reverse = false) {
  const loaded = loadLibraryTask(source);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `W${i}`;
    });
    if (Array.isArray(slots.plane)) slots.plane = [...slots.plane].reverse();
  }
  return solveSection({ ...assembleSolveInput({ scene, taskKind: 'section', slots }), method, chapter: 'polyhedra' }, 'section', {});
}
function checked(result: ReturnType<typeof solve>) {
  expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  const fresh = replay(
    result.snapshot,
    result.candidate,
    result.store,
    SECTION_RULES,
    { auxiliaries: 3, goalCorners: result.snapshot.section!.goalCorners.length },
    SECTION_AUTHORITY,
    { context: result.proof.context, goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context) },
  );
  expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
  for (const app of result.proof.applications) for (const c of app.outputs) expect(holds(result.snapshot, c), factKey(c)).toBe(true);
  for (const s of result.solution.steps) {
    expect(s.lines.length).toBeLessThanOrEqual(9);
    expect(s.note!.length).toBeLessThanOrEqual(340);
    expect(s.cues.length).toBeGreaterThan(0);
  }
  return result;
}
/** Twice the length a teacher's reference writes: presentation may split steps, but not run away. */
const stepCeiling = (teacherSteps: number) => 2 * Math.floor(Math.max(teacherSteps + 1, teacherSteps * 1.25));
describe('complete retained source area composition', () => {
  // The default tier writes the first source in both languages and the others in English; `DEEP=1` writes all in both.
  // Each source mode is its own search of about half a minute, so each is its own test.
  it.each(ids.flatMap((id, at) => (['synthetic', 'traces'] as const).map((method) => [id, method, at] as const)))(
    'retains the frozen whole argument for %s by the %s source mode in its languages',
    (id, method, at) => {
      const reference =
        SECTION_MIGRATION_REFERENCES.find((r) => r.task === id) ??
        GENERAL_SOURCE_REFERENCES.find((r) => r.task === id && r.context === 'synthetic-migration-probe')!;
      if (!('squared' in reference.expected)) throw Error('An independently frozen area reference is required');
      const ceiling = stepCeiling(reference.teacherSteps.length);
      for (const locale of DEEP || at === 0 ? (['ru', 'en'] as const) : (['en'] as const)) {
        setAppLocale(locale);
        const result = checked(solve(task(id), method));
        expect(radEq(result.squaredArea, reference.expected.squared)).toBe(true);
        expect(result.visibleSteps).toBeLessThanOrEqual(ceiling);
        if (locale === 'en') expect(result.solution.steps.flatMap((s) => [s.title, s.note]).join('\n')).not.toMatch(/[А-Яа-я]/);
      }
    },
    60000,
  );
});
