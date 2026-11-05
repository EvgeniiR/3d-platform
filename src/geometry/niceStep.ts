/** The step of marked integers on an axis, drawn or counted: 1, 2, 5, 10, 20, 50, … */

const EPS = 1e-9;

/** The smallest of 1, 2, 5, 10, 20, 50, … that is at least `least`. */
export function niceStep(least: number): number {
  if (!(least > 1)) return 1;
  const power = 10 ** Math.floor(Math.log10(least));
  for (const factor of [1, 2, 5, 10]) if (factor * power >= least - EPS) return factor * power;
  return 10 * power;
}
