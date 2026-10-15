import { type Ctx, type Plan, routeIds, runPlan } from './schoolChoose';
import { type SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import { tr } from '../i18n/messages';
import type { Solution, SolutionStep, TaskKind, SolveInput } from './types';

/**
 * A family of task kinds the school method answers, one module each: it reads the slots of the
 * task and returns the solution. `school.ts` knows only this interface and the table of the
 * solvers; a new kind (or a new route of a kind) is a file and one line of a table, and the
 * dispatcher is not touched.
 */
export interface KindSolver {
  kinds: readonly TaskKind[];
  /** The ids of the routes of its plans (`routeIds`), for the test that every one of them wins somewhere; absent for a solver without plans. */
  routes?: readonly string[];
  solve(kind: TaskKind, input: SolveInput, proof: SchoolProof, ctx: Ctx): Solution;
}

/**
 * One configuration of a question and how its routes compete. The configurations of a kind are
 * mutually exclusive and decided exactly; the first whose `when` holds is the one used, so a
 * kind's table ends with a case that holds for everything left.
 */
export interface KindCase<Q, T> {
  id: string;
  when(q: Q, ctx: Ctx): boolean;
  plan: Plan<Q, T>;
}

/** A kind answered by a plan: the question is read, a case picks the plan, the argument that wins is concluded into a solution. */
export function planned<Q, T extends { steps: SolutionStep[] }>(solver: {
  kinds: readonly TaskKind[];
  /** Validates the slots and reads them into the question, refusing what the figure cannot say. */
  question(kind: TaskKind, input: SolveInput, proof: SchoolProof, ctx: Ctx): Q;
  cases: readonly KindCase<Q, T>[];
  conclude(kind: TaskKind, q: Q, best: T, proof: SchoolProof): Solution;
  /** The ids of routes that a route of the cases runs inside itself, so they are not in the cases. */
  insideRoutes?: readonly string[];
}): KindSolver {
  return {
    kinds: solver.kinds,
    routes: [...solver.cases.flatMap(({ plan }) => routeIds(plan)), ...(solver.insideRoutes ?? [])],
    solve(kind, input, proof, ctx) {
      const q = solver.question(kind, input, proof, ctx);
      const chosen = solver.cases.find((candidate) => candidate.when(q, ctx));
      if (!chosen) throw new SchoolProofError(tr('Для этого вида задачи выбранный школьный метод пока недоступен.'));
      return solver.conclude(kind, q, runPlan(chosen.plan, q, proof, ctx), proof);
    },
  };
}
