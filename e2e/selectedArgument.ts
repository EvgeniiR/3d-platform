/** Real saved whole-proof intent; the browser must independently reconstruct it on import. */
import type { AppState } from '../src/app/store';
import { appLocale, setAppLocale } from '../src/i18n/locale';
import { assembleSolveInput } from '../src/tasks/taskSolveInput';
import { solve } from '../src/solve/solvers';
import { captureArgument, createArgumentOperation } from '../src/solve/argumentSelection';
import { ARGUMENT_KINDS } from '../src/solve/argumentSelection/types';
import { captureSolutionSource, captureWalkthroughProgress, solutionSourceFingerprint } from '../src/app/solutionProgress';

export function selectedArgumentLesson(state: AppState, locale: 'ru' | 'en'): AppState {
  const previous = appLocale();
  try {
    setAppLocale(locale);
    const input = { ...assembleSolveInput(state), method: state.solutionMethod, route: state.solutionRoute, scale: state.scale };
    const kind = ARGUMENT_KINDS.find((kind) => kind === state.taskKind);
    if (!kind) throw Error('The fixture requires a supported whole-proof kind');
    const captured = captureArgument(kind, input, solve(state.taskKind, input), createArgumentOperation());
    if (captured.status !== 'ready') throw Error(captured.reason);
    const hidden = {
      ...state,
      revealed: 0,
      revealedStage: 'full' as const,
      activeStepId: null,
      hideAnswer: true,
      walkthrough: 'card' as const,
    };
    return {
      ...state,
      solutionProgress: {
        version: 1,
        basis: solutionSourceFingerprint(state),
        source: captureSolutionSource(state),
        surface: 'walkthrough',
        walkthrough: captureWalkthroughProgress(
          hidden,
          captured.publication.solution,
          { kind: 'argument', argument: captured.intent },
          captured.publication.diagnostics,
        ),
      },
    };
  } finally {
    setAppLocale(previous);
  }
}
