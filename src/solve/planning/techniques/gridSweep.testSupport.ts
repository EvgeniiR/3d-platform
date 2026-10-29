/** A sweep of grid questions through the public solver: the synthetic answer against the coordinate one, with the step count. */
import { spread } from '../../worlds.testSupport';
import { GRID_FIGURES, constructedOf, enumerateTier, gridTask, type GridCase, type GridKind } from '../../bench/grid';
import { loadLibraryTask } from '../../../tasks/library';
import { assembleSolveInput } from '../../../tasks/taskSolveInput';
import { answerKey } from '../../types';
import { solve } from '../../solvers';

export interface SweepRow {
  readonly id: string;
  readonly cls: string;
  readonly estimate: number | null;
  /** Steps of the synthetic solution, `null` when the method refuses. */
  readonly steps: number | null;
  readonly answer: string | null;
  readonly coordinate: string | null;
}

/** The vertex-domain questions of `kind` in the classes on every core figure and both dimension sets: a fixed spread of at most `cap`. */
export function sweepCases(kind: GridKind, classes: readonly string[], cap: number): GridCase[] {
  return spread(
    enumerateTier('full', { kinds: [kind] }).flatMap((group) =>
      group.cases.filter((item) => classes.includes(item.cls) && constructedOf(item.question) === null),
    ),
    cap,
  );
}

/** Solves one grid question by both methods. */
export function sweepRow(item: GridCase): SweepRow {
  const def = GRID_FIGURES.find((figure) => figure.id === item.figure)!;
  const task = gridTask(def, item.variant, item.question, 'sweep');
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const input = assembleSolveInput({
    scene: loaded.loaded.scene,
    slots: loaded.loaded.slots,
    taskKind: task.kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: task.id } },
  });
  const run = (method: 'synthetic' | 'coordinate') => {
    const outcome = solve(task.kind, { ...input, method });
    return outcome.ok ? outcome.solution : null;
  };
  const synthetic = run('synthetic'),
    coordinate = run('coordinate');
  return {
    id: `${item.figure}/${item.variant}/${item.key}`,
    cls: item.cls,
    estimate: item.estimate,
    steps: synthetic ? synthetic.steps.length : null,
    answer: synthetic ? answerKey(synthetic) : null,
    coordinate: coordinate ? answerKey(coordinate) : null,
  };
}
