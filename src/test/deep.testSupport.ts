/**
 * The default tier of the regression suite runs sweeps of a size a pull request can afford;
 * `DEEP=1` (`npm run test:deep`) restores every sampled-down sweep to its full size. A sweep
 * that is smaller by default says so beside its constants and takes the full value from here.
 */
export const DEEP = process.env.DEEP === '1';

/** `full` when the deep tier runs, `reduced` otherwise. */
export const sweepSize = <T>(reduced: T, full: T): T => (DEEP ? full : reduced);
