import { setAppLocale } from '../i18n/locale';
import type { ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';

/**
 * The search for further ways to a solution. It runs apart from the session worker, so a teacher's move is never queued
 * behind it; the service stops it by terminating the worker, since a wave cannot be interrupted from inside.
 */
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ExplorationSearchCommand>) => void) | null;
  postMessage: (response: ExplorationSearchResponse) => void;
};

scope.onmessage = async ({ data }) => {
  // Install the locale before translated metadata loads, as the session worker does.
  setAppLocale(data.request.locale);
  const { executeSearch } = await import('./explorationSearchExecution');
  executeSearch(data, (response) => scope.postMessage(response));
};
