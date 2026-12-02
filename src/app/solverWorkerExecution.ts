/** Automatic continuation of one selected solve that its clock handed back; no interactive history or imported frontier. */
import type { SolverExecutionOptions } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';

interface Host {
  execute(command: SolverCommand, publish: (response: SolverResponse) => void, options?: SolverExecutionOptions): void;
  post(response: SolverResponse): void;
  /** Schedules a later event-loop turn, allowing a new request to cancel the current work. */
  schedule(callback: () => void): unknown;
  cancel(timer: unknown): void;
}
interface Job {
  readonly command: SolverCommand;
  timer?: unknown;
}

/** The synchronous executor remains usable without timers; the production worker owns scheduling. */
export function createSolverWorkerExecution(host: Host) {
  let active: Job | undefined;
  let disposed = false;
  const current = (job: Job) => !disposed && active === job;
  const cancel = () => {
    if (active?.timer !== undefined) host.cancel(active.timer);
    active = undefined;
  };
  const post = (job: Job, response: SolverResponse) => {
    if (current(job) && response.id === job.command.id && response.key === job.command.request.key) host.post(response);
  };
  const failure = (job: Job, error: unknown) => {
    post(job, {
      id: job.command.id,
      key: job.command.request.key,
      type: 'error',
      error: error instanceof Error ? error.message : String(error),
    });
  };
  const resume = (job: Job) => {
    if (!current(job)) return;
    const timer = host.schedule(() => {
      if (!current(job) || job.timer !== timer) return;
      job.timer = undefined;
      try {
        host.execute(
          job.command,
          (response) =>
            post(
              job,
              response.type === 'selected'
                ? { id: response.id, key: response.key, type: 'continued', outcome: response.outcome }
                : response,
            ),
          { resume: true },
        );
      } catch (error) {
        failure(job, error);
      }
    });
    job.timer = timer;
  };
  return {
    handle(command: SolverCommand) {
      if (disposed) return;
      cancel();
      const job: Job = { command };
      active = job;
      let suspended = false;
      try {
        host.execute(command, (response) => {
          if (response.type === 'methods' && response.continuing) suspended = true;
          post(job, response);
        });
        if (suspended) resume(job);
      } catch (error) {
        failure(job, error);
      }
    },
    cancel,
    dispose() {
      cancel();
      disposed = true;
    },
  };
}
