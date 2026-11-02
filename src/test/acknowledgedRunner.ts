import { VitestTestRunner } from 'vitest/runners';
import { getFn, type VitestRunner } from 'vitest/suite';
import { installAcknowledgements, TaskAcknowledgements } from './taskAcknowledgements';

/** Finish dispatched reporting before a synchronous proof can occupy the worker. */
export default class AcknowledgedTestRunner extends VitestTestRunner {
  onTaskUpdate?: VitestRunner['onTaskUpdate'];
  private acknowledgements = new TaskAcknowledgements();
  private uninstall?: () => void;
  private wrapped = false;

  onBeforeCollect(): void {
    if (this.uninstall) return;
    // Vitest injects this callback after construction; wrapping earlier misses its RPC promise.
    if (!this.wrapped) {
      const dispatch = this.onTaskUpdate?.bind(this);
      if (!dispatch) throw Error('The framework task-update callback is missing');
      this.onTaskUpdate = (...args) => this.acknowledgements.track(dispatch(...args));
      this.wrapped = true;
    }
    this.uninstall = installAcknowledgements(this.acknowledgements);
  }

  async runTask(test: Parameters<NonNullable<VitestRunner['runTask']>>[0]): Promise<void> {
    await this.acknowledgements.drain();
    const fn = getFn(test);
    if (!fn) throw Error('Test function is not found');
    // The collected callback already owns timeout and fixtures; the framework still owns retries and hooks.
    await fn();
  }

  override onAfterRunFiles(): void {
    this.uninstall?.();
    this.uninstall = undefined;
    super.onAfterRunFiles();
  }
}
