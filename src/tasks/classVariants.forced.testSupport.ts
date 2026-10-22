import type { SolveInput } from '../solve/types';

/**
 * Two ways to make the engine meet a task that does not build or a method that refuses, which no sweep of
 * ordinary lengths of the book's figures reaches: the real module with a switch in front of it.
 * The suites that use the switches mock `sceneTemplate` and `solvers` with it.
 */
export const forced = {
  failBuild: null as null | ((params: Record<string, string>) => boolean),
  refuse: null as null | ((input: SolveInput) => boolean),
};
