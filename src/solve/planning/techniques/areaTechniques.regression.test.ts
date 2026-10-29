import { measurePlanId } from '../../measures/ruleDemands';
import { describe, expect, it } from 'vitest';
import { radEq, radMul, radMulRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vCross, vLenSq, vSub, vTriple } from '../../../math/vec3';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { loadLibraryTask } from '../../../tasks/library';
import { enumerateGrid, GRID_FIGURES, gridTask } from '../../bench/grid';
import { prepareMeasure } from '../../measures/prepare';
import { solvePreparedMeasure } from '../../measures/solve';
import type { MeasureKind } from '../../measures/types';
import { withDisabledRecipes } from './legacy';
import { TECHNIQUES, withTechniques } from './registry';

/**
 * Every area and volume technique, alone against the old recipes, on every triangle and tetrahedron question of the grid
 * (two dimension sets of each figure): where a technique applies it proves the coordinate value, and in the classes it is the
 * argument for it takes no more steps than the class estimate (one more when it avoids Heron's formula, which the estimates
 * of the classes count as natural) or the old winner.
 */
const kinds: readonly MeasureKind[] = ['triangle-area', 'tetrahedron-volume'];
const classesOf: Readonly<Record<string, readonly string[]>> = {
  'area.triangle.right-legs': ['right'],
  'area.triangle.equilateral': ['isosceles'],
  'area.triangle.isosceles-median': ['isosceles'],
  'area.triangle.plane-altitude': ['foot-height', 'other'],
  'area.triangle.three-perpendiculars': ['foot-height', 'other'],
  'area.triangle.altitude': ['foot-height', 'other'],
  'volume.tetra.base-height': ['face-height', 'partition', 'other'],
};
/** The measure partition cannot yet print the lengths of the two equal lateral edges of a hexagonal pyramid within a note. */
const UNPRESENTED = new Set(['area.triangle.isosceles-median|pyramid-6']);

function inputOf(task: ReturnType<typeof gridTask>) {
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw Error(loaded.error);
  return assembleSolveInput({
    ...loaded.loaded,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
}
function coordinate(kind: MeasureKind, input: ReturnType<typeof assembleSolveInput>) {
  if (kind === 'triangle-area') {
    const [a, b, c] = input.slots.tri.map((point) => point.position);
    return radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4));
  }
  const [a, b, c, d] = input.slots.tetra.map((point) => point.position);
  const triple = vTriple(vSub(b, a), vSub(c, a), vSub(d, a));
  return radMulRat(radMul(triple, triple), rat(1, 36));
}

describe('area and volume techniques over the core grid', () => {
  const cases = GRID_FIGURES.flatMap((def) =>
    def.variants.flatMap((variant) =>
      enumerateGrid(def, variant.id, { constructed: false })
        .cases.filter((entry) => kinds.includes(entry.kind as MeasureKind))
        .map((entry) => ({ def, variant: variant.id, entry })),
    ),
  );

  it('are exercised by the grid', () => {
    expect(cases.length).toBeGreaterThan(100);
  });

  it.each(TECHNIQUES.map((technique) => technique.id).filter((id) => id in classesOf))(
    '%s proves the coordinate value within the estimate of its classes or the old winner',
    (id) => {
      const technique = TECHNIQUES.find((entry) => entry.id === id)!;
      let used = 0,
        direct = 0;
      for (const { def, variant, entry } of cases) {
        const kind = entry.kind as MeasureKind;
        const task = gridTask(def, variant, entry.question, `sweep-${def.id}-${variant}-${used}`);
        const input = inputOf(task);
        const bare = withTechniques([], () => prepareMeasure(kind, input));
        if (bare.status !== 'ready') continue;
        const legacy = bare.plans.map((plan) => measurePlanId(plan));
        const label = `${def.id}/${variant} ${entry.cls} ${JSON.stringify(task.slots)}`;
        const outcome = withTechniques([technique], () =>
          withDisabledRecipes(legacy, () => {
            const prepared = prepareMeasure(kind, input);
            if (prepared.status !== 'ready' || !prepared.plans.some((plan) => measurePlanId(plan).startsWith(`technique.${id}#`)))
              return null;
            return solvePreparedMeasure(prepared);
          }),
        );
        if (!outcome) continue;
        used += 1;
        if (outcome.status !== 'proved' && UNPRESENTED.has(`${id}|${def.id}`)) {
          expect(outcome.status === 'not-found' && outcome.reason, label).toBe('presentation');
          continue;
        }
        expect(outcome.status, label).toBe('proved');
        if (outcome.status !== 'proved') continue;
        expect(radEq(outcome.value.squared, coordinate(kind, input)), label).toBe(true);
        // The search may still prefer Heron's formula to the argument of the technique; the estimate binds the proofs without it.
        if (outcome.proof.applications.some((app) => app.rule === 'area.heron')) continue;
        direct += 1;
        if (!classesOf[id].includes(entry.cls)) continue;
        const reference = withTechniques([], () => solvePreparedMeasure(bare));
        // A question the old recipes refuse has no old winner to compare with.
        if (reference.status !== 'proved') continue;
        const allowed = Math.max((entry.estimate ?? 0) + 1, reference.solution.steps.length);
        expect(outcome.solution.steps.length, `${label} (old winner ${reference.solution.steps.length})`).toBeLessThanOrEqual(allowed);
      }
      expect(used, `${id} applies to some question of the grid`).toBeGreaterThan(0);
      expect(direct, `${id} proves some question of the grid without Heron's formula`).toBeGreaterThan(0);
    },
    600_000,
  );
});

describe('boards a teacher shows', () => {
  const board = (
    technique: string,
    kind: MeasureKind,
    slots: Record<string, string[]>,
    template: { id: string; params: Record<string, string> },
    extras?: ReturnType<typeof gridTask>['extras'],
    heron = false,
  ) => {
    const task = {
      id: 'board',
      title: 'board',
      statement: 'Board: {figure}',
      template,
      kind,
      slots,
      ...(extras ? { extras } : {}),
      methods: ['synthetic'],
      method: 'synthetic',
    } as ReturnType<typeof gridTask>;
    const input = inputOf(task);
    const bare = withTechniques([], () => prepareMeasure(kind, input));
    // A question the old recipes refuse has no recipe to switch off.
    const legacy = bare.status === 'ready' ? bare.plans.map((plan) => measurePlanId(plan)) : [];
    const outcome = withTechniques(
      TECHNIQUES.filter((entry) => entry.id === technique),
      () =>
        withDisabledRecipes(legacy, () => {
          const prepared = prepareMeasure(kind, input);
          if (prepared.status !== 'ready') throw Error(prepared.reason);
          return solvePreparedMeasure(prepared);
        }),
    );
    if (outcome.status !== 'proved') throw Error(`${outcome.status} ${'reason' in outcome ? outcome.reason : ''}`);
    expect(radEq(outcome.value.squared, coordinate(kind, input))).toBe(true);
    // Inside one plan the search may still prefer Heron's formula over the argument the plan prepares (the objective decides).
    if (!heron) expect(outcome.proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
    return outcome.solution.steps.length;
  };
  const pyramid4 = { id: 'pyramid', params: { n: '4', a: '6', h: '4', origin: 'center' } };
  const pyramid6 = { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } };

  it('shows the triangle BDC1 of a box by the theorem of three perpendiculars, without Heron', () => {
    expect(
      board(
        'area.triangle.three-perpendiculars',
        'triangle-area',
        { tri: ['B', 'D', 'C1'] },
        { id: 'box', params: { a: '4', b: '3', c: '12' } },
      ),
    ).toBeLessThanOrEqual(4);
  });

  it('shows the triangle BDK of a cube by the median of the isosceles triangle, which the search may still weigh against Heron', () => {
    const ratio = [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }] as ReturnType<typeof gridTask>['extras'];
    expect(
      board('area.triangle.isosceles-median', 'triangle-area', { tri: ['B', 'D', 'K'] }, { id: 'cube', params: { a: '6' } }, ratio, true),
    ).toBeLessThanOrEqual(4);
  });

  it('shows the triangle ACM of a pyramid through the normal of the plane BDS', () => {
    const middle = [{ name: 'M', def: { kind: 'midpoint', a: 'S', b: 'B' } }] as ReturnType<typeof gridTask>['extras'];
    expect(board('area.triangle.plane-altitude', 'triangle-area', { tri: ['A', 'C', 'M'] }, pyramid4, middle)).toBeLessThanOrEqual(7);
  });

  it('takes the volume of a tetrahedron over the centre of a hexagon by its base area and the height', () => {
    expect(
      board('volume.tetra.base-height', 'tetrahedron-volume', { tetra: ['S', 'A', 'C', 'E'] }, pyramid6, undefined, true),
    ).toBeLessThanOrEqual(4);
    expect(
      board('volume.tetra.base-height', 'tetrahedron-volume', { tetra: ['S', 'A', 'B', 'C'] }, pyramid6, undefined, true),
    ).toBeLessThanOrEqual(4);
    expect(
      board(
        'volume.tetra.base-height',
        'tetrahedron-volume',
        { tetra: ['A', 'C', 'E', 'A1'] },
        { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
        undefined,
        true,
      ),
    ).toBeLessThanOrEqual(3);
  });
});
