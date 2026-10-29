import { setAppLocale } from '../i18n/locale';
import type { ExplorationSearchCommand, ExplorationSearchControlCommand, ExplorationSearchResponse } from './explorationProtocol';
import type { createSearchExecution } from './explorationSearchExecution';

/** Pausing releases the event loop while retaining the source-bound search frontier in this worker. */
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ExplorationSearchCommand | ExplorationSearchControlCommand>) => void) | null;
  postMessage: (response: ExplorationSearchResponse) => void;
};
let execution: ReturnType<typeof createSearchExecution> | undefined;
let binding: Pick<ExplorationSearchCommand, 'key' | 'epoch' | 'job'> | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let paused = false;
let generation = 0;
const schedule = () => {
  if (paused || !execution || timer !== undefined) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (!paused && execution?.advance()) schedule();
  }, 0);
};
scope.onmessage = async ({ data }) => {
  if (data.type !== 'search') {
    if (!binding || data.key !== binding.key || data.epoch !== binding.epoch || data.job !== binding.job) return;
    paused = data.type === 'pause';
    if (paused && timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    if (!paused) schedule();
    return;
  }
  const current = ++generation;
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  execution = undefined;
  binding = data;
  paused = false;
  setAppLocale(data.request.locale);
  const { createSearchExecution } = await import('./explorationSearchExecution');
  if (generation !== current) return;
  execution = createSearchExecution(data, (response) => scope.postMessage(response));
  schedule();
};
