import { setAppLocale, type AppLocale } from '../i18n/locale';
import type { SolverCommand, SolverResponse } from './solverProtocol';
import { createSolverWorkerExecution } from './solverWorkerExecution';

// Translated metadata evaluates only after the first locale is installed.
// A language change replaces the worker instead of mutating imported metadata.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<SolverCommand>) => void) | null;
  postMessage: (response: SolverResponse) => void;
};
let locale: AppLocale | undefined;
let revision = 0;
let execution: ReturnType<typeof createSolverWorkerExecution> | undefined;
let loading: Promise<ReturnType<typeof createSolverWorkerExecution>> | undefined;

scope.onmessage = async ({ data }) => {
  const received = ++revision;
  const {
    id,
    request: { key },
  } = data;
  try {
    if (locale !== undefined && locale !== data.request.locale) {
      execution?.cancel();
      throw Error('A solver worker cannot change its interface language');
    }
    locale ??= data.request.locale;
    setAppLocale(locale);
    loading ??= import('./solverExecution').then(({ createSolverExecutor }) => {
      execution = createSolverWorkerExecution({
        execute: createSolverExecutor(),
        post: (response) => scope.postMessage(response),
        schedule: (callback) => setTimeout(callback, 0),
        cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
      });
      return execution;
    });
    const owner = await loading;
    if (received === revision) owner.handle(data);
  } catch (error) {
    if (received === revision) scope.postMessage({ id, key, type: 'error', error: error instanceof Error ? error.message : String(error) });
  }
};
