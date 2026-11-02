import { describe, expect, it } from 'vitest';
import { radEq, radMul, radMulRat } from '../../../math/rad';
import { rat } from '../../../math/rational';
import { vCross, vLenSq, vSub, vTriple } from '../../../math/vec3';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { loadLibraryTask } from '../../../tasks/library';
import { enumerateGrid, GRID_FIGURES, gridTask } from '../../bench/grid';
import { prepareMeasure } from '../../measures/prepare';
import { measureGoalPolicy, solvePreparedMeasure } from '../../measures/solve';
import type { MeasureKind } from '../../measures/types';
import { replayOrdinaryAcyclicProgram } from '../../claim/replay';
import { FIGURE_AUTHORITY } from '../../rules/figureSources';
import { MEASURE_RULES } from '../../measures/registry';

/** Representative school arguments retain their exact values, original rules and teacher step bounds on the shared source path. */
const kinds: readonly MeasureKind[] = ['triangle-area', 'tetrahedron-volume'];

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

describe('area and volume questions in the core grid', () => {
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
});

describe('boards a teacher shows', () => {
  const board = (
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
    const prepared = prepareMeasure(kind, input);
    expect(prepared.status).toBe('ready');
    if (prepared.status !== 'ready') throw Error(prepared.reason);
    const outcome = solvePreparedMeasure(prepared);
    if (outcome.status !== 'proved') throw Error(`${outcome.status} ${'reason' in outcome ? outcome.reason : ''}`);
    expect(radEq(outcome.value.squared, coordinate(kind, input))).toBe(true);
    const root = outcome.proof.applications.find((app) => app.id === outcome.proof.root.app)!;
    if (kind === 'tetrahedron-volume') {
      expect(root.rule).toBe('volume.base-height');
      expect(outcome.proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'triangle-area-sq'))).toBe(true);
    } else {
      expect(['area.base-altitude', 'area.heron']).toContain(root.rule);
      if (root.rule === 'area.base-altitude')
        expect(outcome.proof.applications.some((app) => app.rule === 'metric.isosceles-altitude')).toBe(true);
    }
    expect(
      replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: measureGoalPolicy(outcome.snapshot, prepared.question),
      }).ok,
    ).toBe(true);
    const missingRoot = MEASURE_RULES.map((rule) => (rule.id === root.rule ? { ...rule, check: () => null } : rule));
    expect(
      replayOrdinaryAcyclicProgram(outcome.snapshot, outcome.candidate, outcome.store, missingRoot, undefined, FIGURE_AUTHORITY, {
        context: prepared.context,
        goalPolicy: measureGoalPolicy(outcome.snapshot, prepared.question),
      }).ok,
    ).toBe(false);
    // The ordinary objective may prefer the independently checked Heron argument to a median construction.
    if (!heron) expect(outcome.proof.applications.some((app) => app.rule === 'area.heron')).toBe(false);
    return outcome.solution.steps.length;
  };
  const pyramid6 = { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } };

  it('shows the triangle BDK of a cube by the median of the isosceles triangle, which the search may still weigh against Heron', () => {
    const ratio = [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }] as ReturnType<typeof gridTask>['extras'];
    expect(board('triangle-area', { tri: ['B', 'D', 'K'] }, { id: 'cube', params: { a: '6' } }, ratio, true)).toBeLessThanOrEqual(4);
  });

  it.each([
    { title: 'the alternating base vertices of a hexagonal pyramid', points: ['S', 'A', 'C', 'E'], template: pyramid6, ceiling: 4 },
    { title: 'three adjacent base vertices of a hexagonal pyramid', points: ['S', 'A', 'B', 'C'], template: pyramid6, ceiling: 4 },
    {
      title: 'an alternating base triangle of a hexagonal prism',
      points: ['A', 'C', 'E', 'A1'],
      template: { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } },
      ceiling: 3,
    },
  ])('takes the tetrahedron volume over $title by its base area and height', ({ points, template, ceiling }) => {
    expect(board('tetrahedron-volume', { tetra: points }, template, undefined, true)).toBeLessThanOrEqual(ceiling);
  });
});
