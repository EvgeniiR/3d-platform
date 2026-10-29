import { setAppLocale } from '../i18n/locale';
import { createSolverRuntimeExecution } from './solverRuntimeExecution';
import type { SolverRuntimeCommand, SolverRuntimeResponse } from './solverRuntimeProtocol';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<SolverRuntimeCommand>) => void) | null;
  postMessage(response: SolverRuntimeResponse): void;
};
const execution = createSolverRuntimeExecution({
  async load(locale) {
    setAppLocale(locale);
    const [{ createSolverExecutor }, { createExplorationExecutor }, { createSearchExecution }] = await Promise.all([
      import('./solverExecution'),
      import('./explorationExecution'),
      import('./explorationSearchExecution'),
    ]);
    return { createSolver: createSolverExecutor, createExploration: createExplorationExecutor, createSearch: createSearchExecution };
  },
  post: (response) => scope.postMessage(response),
  schedule: (callback) => setTimeout(callback, 0),
  cancel: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
});
scope.onmessage = ({ data }) => {
  void execution.handle(data).catch((error) => {
    if (data.type !== 'command') return;
    const message = error instanceof Error ? error.message : String(error);
    if (data.channel === 'solver') {
      scope.postMessage({
        port: data.port,
        channel: data.channel,
        response: { id: data.command.id, key: data.command.request.key, type: 'error', error: message },
      });
    } else if (data.channel === 'exploration') {
      scope.postMessage({
        port: data.port,
        channel: data.channel,
        response: { key: data.command.key, epoch: data.command.epoch, sequence: data.command.sequence, type: 'error', error: message },
      });
    } else {
      scope.postMessage({
        port: data.port,
        channel: data.channel,
        response: { key: data.command.key, epoch: data.command.epoch, job: data.command.job, type: 'error', error: message },
      });
    }
  });
};
