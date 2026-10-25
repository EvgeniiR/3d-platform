/** Actual source preparation, bounded competition and fresh replay of the frozen complete area set. */
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { DEEP, sweepSize } from '../../test/deep.testSupport';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { GENERAL_BOOK_FIXTURES } from '../bench/references.general-source-fixtures';
import { SECTION_MIGRATION_REFERENCES } from '../bench/references.section-migration';
import { GENERAL_SOURCE_REFERENCES } from '../bench/references.general-source';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { factKey } from '../claim/identity';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { SECTION_AREA_PLANNERS, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { solveSection } from './solve';
afterEach(() => setAppLocale('ru'));
const ids = [
  'supplement1-cube-klm',
  'supplement1-cube-parallel-bc1',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-d1cek',
  ...GENERAL_BOOK_FIXTURES.slice(0, 4).map((t) => t.id),
];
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
  return solveSection({ ...assembleSolveInput({ scene, taskKind: 'section', slots }), method, chapter: 'polyhedra' }, 'section', {
    planners: SECTION_AREA_PLANNERS,
  });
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
  it.each(ids.map((id, at) => [id, at] as const))(
    'retains the frozen whole argument for %s in both source modes and languages',
    (id, at) => {
      const reference =
        SECTION_MIGRATION_REFERENCES.find((r) => r.task === id) ??
        GENERAL_SOURCE_REFERENCES.find((r) => r.task === id && r.context === 'synthetic-migration-probe')!;
      if (!('squared' in reference.expected)) throw Error('An independently frozen area reference is required');
      const ceiling = stepCeiling(reference.teacherSteps.length);
      for (const method of ['synthetic', 'traces'] as const)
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
  it('sweeps general-source dimensions, shares, labels and source order through the actual area composer', () => {
    for (const source of GENERAL_BOOK_FIXTURES.slice(0, sweepSize(2, 4)))
      for (const changed of [false, true]) {
        const params = source.template.params;
        const variant: LibraryTask = {
          ...source,
          template: {
            ...source.template,
            params: { ...params, a: changed ? '7/2' : params.a, b: changed ? '7/3' : params.b, h: changed ? '11/3' : params.h },
          },
        };
        // The prism's source right angle is a geometric relation between its two authored sides.
        if (source.template.id === 'general-prism') variant.template.params.b = changed ? '7' : params.b;
        const result = checked(solve(variant, changed ? 'traces' : 'synthetic', changed));
        const reference = GENERAL_SOURCE_REFERENCES.find((r) => r.task === source.id && r.context === 'synthetic-migration-probe')!;
        expect(result.visibleSteps).toBeLessThanOrEqual(stepCeiling(reference.teacherSteps.length));
      }
    for (const t of sweepSize(['1/4'], ['1/5', '1/4', '2/5'])) {
      const source: LibraryTask = {
        ...task('supplement1-tetrahedron-mnk'),
        extras: [
          { name: 'M', def: { kind: 'midpoint', a: 'A', b: 'B' } },
          { name: 'N', def: { kind: 'on-line', a: 'C', b: 'B', t: `1-(${t})` } },
          { name: 'K', def: { kind: 'midpoint', a: 'D', b: 'C' } },
        ],
      };
      expect(checked(solve(source, 'traces', true)).visibleSteps).toBeLessThanOrEqual(stepCeiling(5));
    }
  }, 60000);
});
