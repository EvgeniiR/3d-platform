/**
 * The default tier of the regression suite runs sweeps of a size a pull request can afford;
 * `DEEP=1` (`npm run test:deep`) restores every sampled-down sweep to its full size. A sweep
 * that is smaller by default says so beside its constants and takes the full value from here.
 */
export const DEEP = process.env.DEEP === '1';

/** `full` when the deep tier runs, `reduced` otherwise. */
export const sweepSize = <T>(reduced: T, full: T): T => (DEEP ? full : reduced);

/**
 * The languages a sweep over several items renders each item in. An item is solved once per language, and the search
 * does not depend on the language; the default tier renders the first item in both languages and each later one in one,
 * alternating, so both languages stay checked on every kind of item. `DEEP=1` renders every item in both.
 */
export const localesFor = (at: number): readonly ('ru' | 'en')[] => (DEEP || at === 0 ? ['ru', 'en'] : [at % 2 === 1 ? 'en' : 'ru']);
