/** The refusals of the geometric method. */
export class SchoolProofError extends Error {}
/**
 * The figure is not one whose definition the school argument knows. The sentence says what
 * is missing for this figure; the methods to choose instead depend on the task and are
 * appended where the task is known (`solveSchool`).
 */
export class UnsupportedFigureError extends SchoolProofError {}
