/**
 * The scorer messages that are movements, not regressions: the printed answer text, the step counts, the costs, the
 * pedagogical-cost proofs and the step ceilings of the accepted references move with every valid change of the
 * presentation and of the teaching objective, and the optimality gate and the task-book run measure the routes.
 */
export const MOVES_WITH_IMPROVEMENT =
  /: (answer changed|steps worsened|pedagogical cost worsened|mathematical quality worsened|coordinate cost worsened|coordinate proof blocks worsened|one-dimension steps worsened)|: absolute reference ceiling exceeded|: measured semantic proof missing or invalid for pedagogical cost baseline/;
