import { setAppLocale } from '../i18n/locale';
import type { SolverCommand, SolverResponse } from './solverProtocol';

// Static translated metadata must evaluate only after the request's locale is installed.
// A locale change replaces this worker; its imported metadata never changes in place.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<SolverCommand>) => void) | null;
  postMessage: (response: SolverResponse) => void;
};
let execute: ReturnType<typeof import('./solverExecution').createSolverExecutor> | undefined;

scope.onmessage = async ({ data }) => {
  const {
    id,
    request: { key, locale },
  } = data;
  try {
    setAppLocale(locale);
    const { createSolverExecutor } = await import('./solverExecution');
    execute ??= createSolverExecutor();
    execute(data, (response) => scope.postMessage(response));
  } catch (error) {
    scope.postMessage({ id, key, type: 'error', error: error instanceof Error ? error.message : String(error) });
  }
};
