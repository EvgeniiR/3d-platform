/**
 * The sweep every technique carries: each question of the grid's core figures in the classes the technique serves,
 * on the first two dimension sets of its figure, solved by the geometric and the coordinate method.
 */
import { GRID_FIGURES, enumerateGrid, gridCaseId, gridTask, variantsOf, type GridKind } from '../../bench/grid';
import { librarySolve } from '../../../tasks/libraryCorpus.testSupport';

export interface SweepRow {
  readonly id: string;
  readonly cls: string;
  readonly estimate: number | null;
  /** Steps of the geometric solution, null when the method refused. */
  readonly steps: number | null;
  /** The geometric answer is the coordinate answer; null when either method refused. */
  readonly agrees: boolean | null;
}

export interface Sweep {
  readonly kinds: readonly GridKind[];
  readonly classes: readonly string[];
  /** Every `stride`-th question is solved (the sweep is sampled to bound a worker's time). */
  readonly stride?: number;
}

export function sweep({ kinds, classes, stride = 1 }: Sweep): SweepRow[] {
  const rows: SweepRow[] = [];
  let seen = 0;
  for (const def of GRID_FIGURES) {
    if (!def.variants.some((v) => v.tier === 'core')) continue;
    for (const variant of variantsOf(def, 'full').slice(0, 2)) {
      for (const c of enumerateGrid(def, variant, { constructed: false, kinds }).cases) {
        if (!classes.includes(c.cls)) continue;
        if (seen++ % stride) continue;
        const id = gridCaseId(def, variant, c.question);
        const task = gridTask(def, variant, c.question, id);
        const geometric = librarySolve(task, 'synthetic');
        const coordinate = librarySolve(task, 'coordinate');
        rows.push({
          id: `${def.id}|${variant}|${id}`,
          cls: c.cls,
          estimate: c.estimate,
          steps: geometric.ok ? geometric.solution.steps.length : null,
          agrees: geometric.ok && coordinate.ok ? geometric.solution.answerTex === coordinate.solution.answerTex : null,
        });
      }
    }
  }
  return rows;
}

export interface SweepTally {
  readonly total: number;
  readonly disagree: string[];
  readonly refused: number;
  readonly over: number;
}

export function tally(rows: readonly SweepRow[]): SweepTally {
  return {
    total: rows.length,
    disagree: rows.filter((r) => r.agrees === false).map((r) => r.id),
    refused: rows.filter((r) => r.steps === null).length,
    over: rows.filter((r) => r.steps !== null && r.estimate !== null && r.steps > r.estimate).length,
  };
}
