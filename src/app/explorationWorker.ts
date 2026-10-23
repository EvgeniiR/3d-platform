import { setAppLocale } from '../i18n/locale';
import type { ExplorationCommand, ExplorationResponse } from './explorationProtocol';
import type { NativeSectionOptimizationJob } from '../solve/runtime/resourceOptimizationTypes';

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ExplorationCommand>) => void) | null;
  postMessage: (response: ExplorationResponse) => void;
};
let execute: ReturnType<typeof import('./explorationExecution').createExplorationExecutor> | undefined;
let executeNative: ReturnType<typeof import('./nativeExplorationExecution').createNativeExplorationExecutor> | undefined;
let running: ExplorationCommand | null = null;
// Live run/world receipts remain in this worker. Transport receives their plain observations only.
let optimization: NativeSectionOptimizationJob | undefined;

scope.onmessage = async ({ data }) => {
  if (running) {
    scope.postMessage({ key: data.key, epoch: data.epoch, sequence: data.sequence, type: 'rejected', reason: 'pending' });
    return;
  }
  running = data;
  try {
    if (data.type === 'optimize-section') {
      const binding = data.request.binding;
      if (binding.requestKey !== data.key || binding.workerEpoch !== data.epoch || binding.sequence !== data.sequence)
        throw new Error('Finite optimization request binding does not match its worker envelope');
      setAppLocale(binding.locale);
      optimization = undefined;
      const { executeNativeSectionOptimizationJob, resourceOptimizationWorldDelivery } =
        await import('../solve/runtime/resourceOptimization');
      optimization = await executeNativeSectionOptimizationJob(data.request, (view) => {
        if (running === data)
          scope.postMessage({ key: data.key, epoch: data.epoch, sequence: data.sequence, type: 'optimization-progress', view });
      });
      // This observation spends the SAME run's remaining allowance, never a fresh deadline.
      const observed = resourceOptimizationWorldDelivery(optimization.world, optimization.run);
      scope.postMessage({
        key: data.key,
        epoch: data.epoch,
        sequence: data.sequence,
        type: 'optimization-completed',
        view: observed.view,
      });
      return;
    }
    if (data.type === 'native-create' || data.type === 'native-action') {
      if (data.type === 'native-create') setAppLocale(data.request.locale);
      const [{ createNativeExplorationExecutor }, facade] = await Promise.all([
        import('./nativeExplorationExecution'),
        import('../solve/exploration/nativeSectionFacade'),
      ]);
      executeNative ??= createNativeExplorationExecutor(facade);
      scope.postMessage(await executeNative(data));
      return;
    }
    if (data.type === 'create') setAppLocale(data.request.locale);
    // As with the ordinary solver worker, install locale before translated metadata loads.
    const { createExplorationExecutor } = await import('./explorationExecution');
    execute ??= createExplorationExecutor();
    scope.postMessage(execute(data));
  } catch (error) {
    scope.postMessage({
      key: data.key,
      epoch: data.epoch,
      sequence: data.sequence,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  } finally {
    if (running === data) running = null;
  }
};
