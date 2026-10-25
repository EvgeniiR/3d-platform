import { afterEach, describe, expect, it } from 'vitest';
import { sweepSize } from '../../test/deep.testSupport';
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
import { rebuild } from './prepare.testSupport';

afterEach(() => setAppLocale('ru'));
const ids = [
  'supplement1-cube-klm',
  'supplement1-cube-parallel-bc1',
  'supplement1-prism-parallel-a1n-mb',
  'supplement1-cube-parallel-d1cek',
];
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
  it('keeps registered goal divisions dependent on their actual intersection theorem', () => {
    const result = checked(solve(source('supplement1-prism-parallel-a1n-mb')));
    const goal = result.snapshot.section!.goalCorners[0].point;
    const metric = result.proof.applications.find((a) => a.binding.kind === 'metric.division-length' && a.binding.point === goal)!;
    expect(metric).toBeDefined();
    const ancestry = metric.premises.find((p) => result.store[p.app].outputs[p.output].kind === 'division')!;
    expect(ancestry).toBeDefined();
    expect(result.store[ancestry.app].rule).toBe('section.thales');
    const store = { ...result.store };
    delete store[ancestry.app];
    expect(
      replay(result.snapshot, result.candidate, store, SECTION_RULES, { goalCorners: 1 }, SECTION_AUTHORITY, {
        context: result.proof.context,
        goalPolicy: sectionGoalPolicy(result.snapshot, result.proof.context),
      }).ok,
    ).toBe(false);
    const admission = result.snapshot.admission!,
      scene = structuredClone(admission.scene);
    scene.template!.params.h = '123';
    expect(SECTION_AUTHORITY.validate(rebuild(result.snapshot, { admission: { ...admission, scene } }))).toBe(false);
  });
  it('sweeps direct and inverse dimensions, source modes, point names and storage order', () => {
    // The default tier sweeps the first two sources; `DEEP=1` sweeps all of them.
    for (const id of ids.slice(0, sweepSize(2, ids.length)))
      for (const inverse of [false, true]) {
        const task = source(id);
        const variant: LibraryTask = {
          ...task,
          template: {
            ...task.template,
            params:
              task.template.id === 'cube'
                ? inverse
                  ? { definition: 'space-diagonal', spaceDiagonal: '5*sqrt(3)' }
                  : { definition: 'face-diagonal', faceDiagonal: '3*sqrt(2)' }
                : { n: '3', a: inverse ? '5/2' : '4', h: inverse ? '7/3' : '6', origin: 'vertex' },
          },
        };
        const result = solve(variant, inverse ? 'traces' : 'synthetic', inverse);
        expect(result.status, `${id}, inverse=${inverse}, ${'reason' in result ? result.reason : ''}`).toBe('proved');
        checked(result);
      }
  }, 60000);
  it('sweeps trapezoid shares including a vertical height through the section vertex', () => {
    for (const k of sweepSize(['1/3', '2/3'], ['1/3', '1/2', '2/3']))
      for (const l of sweepSize(['1/2'], ['1/2', '2/3'])) {
        const task: LibraryTask = {
          ...source(ids[0]),
          extras: [
            { name: 'K', def: { kind: 'on-line', a: 'D1', b: 'A1', t: `1-(${k})` } },
            { name: 'L', def: { kind: 'on-line', a: 'C1', b: 'D1', t: `1-(${l})` } },
            { name: 'M', def: { kind: 'midpoint', a: 'D', b: 'C' } },
          ],
        };
        checked(solve(task, 'traces', true));
      }
  }, 60000);
  it('sweeps parallel-plane intercept shares through checked adjacent lengths and area', () => {
    for (const e of sweepSize(['1/4', '3/4'], ['1/4', '1/2', '3/4']))
      for (const k of sweepSize(['1/3'], ['1/4', '1/3', '1/2'])) {
        const task: LibraryTask = {
          ...source(ids[3]),
          extras: [
            { name: 'E', def: { kind: 'on-line', a: 'B', b: 'A', t: `1-(${e})` } },
            { name: 'K', def: { kind: 'on-line', a: 'D1', b: 'D', t: `1-(${k})` } },
          ],
        };
        checked(solve(task, 'traces', true));
      }
  }, 60000);
});
