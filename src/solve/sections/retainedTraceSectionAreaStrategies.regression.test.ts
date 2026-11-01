import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { LIBRARY, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { SECTION_MIGRATION_REFERENCES } from '../bench/references.section-migration';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { retainedTraceSectionAreaPlanner, SECTION_RULES } from './registry';
import { sectionGoalPolicy } from './goalPolicy';
import { solveSection } from './solve';

afterEach(() => setAppLocale('ru'));
// The other retained sources (cube KLM, cube parallel BC1 and D1CEK) are coverage gaps listed in the producer inventory.
const ids = ['supplement1-prism-parallel-a1n-mb'];
const source = (id: string) => LIBRARY.find((t) => t.id === id)!;
function solve(task: LibraryTask, method: 'synthetic' | 'traces' = 'synthetic', reverse = false) {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  const { scene, slots } = loaded.loaded;
  if (reverse) {
    scene.points.reverse();
    scene.points.forEach((p, i) => {
      p.name = `V${i}`;
    });
    if (Array.isArray(slots.plane)) slots.plane = [...slots.plane].reverse();
  }
  const input = { ...assembleSolveInput({ scene, taskKind: 'section', slots }), method, chapter: 'polyhedra' as const };
  return solveSection(input, 'section', {
    planners: retainedTraceSectionAreaPlanner,
  });
}
function checked(result: ReturnType<typeof solve>) {
  expect(result.status, 'error' in result ? result.error : result.status).toBe('proved');
  if (result.status !== 'proved') throw Error(result.status);
  const limits = { auxiliaries: 3, goalCorners: result.snapshot.section!.goalCorners.length };
  const fresh = replay(result.snapshot, result.candidate, result.store, SECTION_RULES, limits, SECTION_AUTHORITY, {
    context: result.proof.context,
    goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
  });
  expect(fresh.ok, !fresh.ok ? fresh.error : '').toBe(true);
  for (const a of result.proof.applications) for (const c of a.outputs) expect(holds(result.snapshot, c), factKey(c)).toBe(true);
  return result;
}
describe('retained source section area search and provenance', () => {
  it.each(ids)('searches and freshly replays the original %s without injected metric facts', (id) => {
    const result = checked(solve(source(id)));
    const reference = SECTION_MIGRATION_REFERENCES.find((r) => r.task === id)!;
    expect(reference.expected.quantity).toBe('area');
    if (reference.expected.quantity !== 'area') throw Error('Expected an independent area reference');
    expect(radEq(result.squaredArea, reference.expected.squared)).toBe(true);
    expect(result.proof.applications.some((a) => a.rule === 'section.boundary')).toBe(true);
    expect(result.proof.applications.some((a) => a.rule === 'section.area-goal')).toBe(true);
  });
});
