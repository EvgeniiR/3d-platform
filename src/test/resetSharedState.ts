import { setAppLocale } from '../i18n/locale';
import { resetRetainedSolverState } from '../solve/claim/retainedState';

// The unit suite does not isolate test files (`vitest.config.ts`): a worker keeps its modules
// from one file to the next, which is what saves re-importing the solver graph for every file.
// A file that changes the interface language must not hand the change to the next one, so every
// file starts in the language a fresh module graph starts in.
setAppLocale('ru');
// Solver sessions kept between solves make a result depend on the files that ran before in this
// worker, so every file also starts without them, as in a fresh process.
resetRetainedSolverState();
