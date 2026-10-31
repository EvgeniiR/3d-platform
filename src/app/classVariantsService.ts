import { classVariantsSelectionKey } from './classVariantsProtocol';
import type { PinnedClassVariant, ClassVariantsPreservation } from './document';
import { appLocale } from '../i18n/locale';
import type { ClassVariantsOptions, ClassVariantsResult, ClassVariantsTask, NextClassVariantsOptions } from '../tasks/classVariants';
import type { SetEntry } from '../tasks/classVariantsSet';
import { retainVariantAnswers } from './classVariantsPresentation';
import type { ClassVariantsCommand, ClassVariantsResponse, VariantCheck, VariantOperation, VariantResults } from './classVariantsProtocol';

export interface ClassVariantsWorker {
  onmessage: ((event: MessageEvent<ClassVariantsResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(command: ClassVariantsCommand): void;
  terminate(): void;
}
const emptyStats = (): ClassVariantsResult['stats'] => ({
  rejectedByStepGate: 0,
  stepValuesCompared: 0,
  stepValuesSkipped: 0,
  secondSweepTried: 0,
});
interface JobOptions {
  signal?: AbortSignal;
  onProgress?: ClassVariantsOptions['onProgress'];
  onChecked?: (index: number, checked: VariantCheck) => void;
}

/** One worker per operation: cancellation really interrupts its synchronous exact work. */
export function createClassVariantsService(
  createWorker: () => ClassVariantsWorker = () => new Worker(new URL('./classVariantsWorker.ts', import.meta.url), { type: 'module' }),
) {
  let generation = 0;
  let tasks = 0;
  const tokens = new WeakMap<ClassVariantsTask, number>();
  const run = <K extends VariantOperation['kind']>(
    task: ClassVariantsTask,
    operation: Extract<VariantOperation, { kind: K }>,
    options: JobOptions = {},
  ): Promise<VariantResults[K]> =>
    new Promise((resolve, reject) => {
      const id = ++generation;
      let taskToken = tokens.get(task);
      if (taskToken === undefined) {
        taskToken = ++tasks;
        tokens.set(task, taskToken);
      }
      const locale = appLocale();
      const selectionKey = classVariantsSelectionKey(task);
      let worker: ClassVariantsWorker | null = null;
      let settled = false;
      let variants: NonNullable<ClassVariantsResult['variants']> = [];
      let preservation: ClassVariantsPreservation | undefined;
      let tried = 0;
      let stats = emptyStats();
      const stop = () => {
        options.signal?.removeEventListener('abort', abort);
        if (worker) {
          worker.onmessage = null;
          worker.onerror = null;
          worker.onmessageerror = null;
          worker.terminate();
          worker = null;
        }
      };
      const finish = (result: VariantResults[K]) => {
        if (settled) return;
        settled = true;
        stop();
        resolve(result);
      };
      const fail = (error: unknown) => {
        if (settled) return;
        settled = true;
        stop();
        reject(error instanceof Error ? error : new Error(String(error)));
      };
      const abort = () => {
        if (operation.kind === 'generate' || operation.kind === 'next') {
          finish({
            ok: false,
            code: 'aborted',
            found: variants.length,
            tried,
            stats,
            variants,
            ...(preservation ? { preservation } : {}),
          } as VariantResults[K]);
        } else fail(new DOMException('Variant operation aborted', 'AbortError'));
      };
      if (options.signal?.aborted) {
        abort();
        return;
      }
      options.signal?.addEventListener('abort', abort, { once: true });
      try {
        const active = createWorker();
        if (settled) {
          active.terminate();
          return;
        }
        worker = active;
        const current = (data?: ClassVariantsResponse) =>
          !settled &&
          worker === active &&
          (!data || (data.id === id && data.taskToken === taskToken && data.selectionKey === selectionKey && data.locale === locale));
        active.onmessage = ({ data }) => {
          if (!current(data)) return;
          if (appLocale() !== locale) {
            fail(new DOMException('Variant language changed', 'AbortError'));
            return;
          }
          try {
            if (data.type === 'error') {
              fail(new Error(data.error));
              return;
            }
            retainVariantAnswers(data.presented, locale);
            if (data.type === 'progress') {
              if (operation.kind !== 'generate' && operation.kind !== 'next') return;
              if (data.variants) variants = data.variants;
              if (data.preservation) preservation = data.preservation;
              tried = data.progress.tried;
              stats = data.stats;
              options.onProgress?.(data.progress);
            } else if (data.type === 'checked') {
              if (operation.kind === 'validate') options.onChecked?.(data.index, data.checked);
            } else if (data.kind === operation.kind) finish(data.result as VariantResults[K]);
          } catch (error) {
            fail(error);
          }
        };
        active.onerror = (event) => {
          if (current()) fail(new Error(event.message || 'Variant worker failed'));
        };
        active.onmessageerror = () => {
          if (current()) fail(new Error('Variant worker response could not be read'));
        };
        // postMessage detaches the request by structured clone before the caller can edit it.
        active.postMessage({ id, taskToken, selectionKey, locale, task, operation });
      } catch (error) {
        fail(error);
      }
    });
  return {
    generate: (task: ClassVariantsTask, options: Omit<ClassVariantsOptions, 'onCheckpoint'>) =>
      run(task, { kind: 'generate', count: options.count }, options),
    next: (task: ClassVariantsTask, options: Omit<NextClassVariantsOptions, 'onCheckpoint'>) =>
      run(task, { kind: 'next', count: options.count, setSize: options.setSize, exclude: options.exclude }, options),
    validate: (task: ClassVariantsTask, variants: readonly PinnedClassVariant[], options: JobOptions = {}) =>
      run(task, { kind: 'validate', variants }, options),
    open: (task: ClassVariantsTask, variant: PinnedClassVariant, signal?: AbortSignal) => run(task, { kind: 'open', variant }, { signal }),
    teacher: (
      task: ClassVariantsTask,
      params: Record<string, string>,
      existing: readonly Record<string, string>[],
      known: readonly import('../tasks/classVariants').ClassVariant[],
      signal?: AbortSignal,
    ) => run(task, { kind: 'teacher', params, existing, known }, { signal }),
    warnings: (task: ClassVariantsTask, entries: readonly SetEntry[], indexes: readonly number[], signal?: AbortSignal) =>
      run(task, { kind: 'warnings', entries, indexes }, { signal }),
  };
}
export const classVariantsService = createClassVariantsService();
