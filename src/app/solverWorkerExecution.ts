/** Bounded automatic continuation of one ordinary request; no interactive history or imported frontier. */
import type { SolutionMethodOption } from '../solve/methods';
import type { SolveOutcome } from '../solve/types';
import type { SolverExecutionSlice } from './solverExecution';
import type { SolverCommand, SolverResponse } from './solverProtocol';

interface Host {
  execute(command: SolverCommand, publish: (response: SolverResponse) => void, slice?: SolverExecutionSlice): void;
  post(response: SolverResponse): void;
  /** Schedules a later event-loop turn, allowing a new request to cancel the current work. */
  schedule(callback: () => void): unknown;
  cancel(timer: unknown): void;
}
interface Job {
  readonly command: SolverCommand;
  slices: number;
  outcome?: SolveOutcome;
  timer?: unknown;
}
const SLICE_MILLISECONDS = 250;
const MAX_CONTINUATION_SLICES = 8;

function resumable(command: SolverCommand, outcome: SolveOutcome | undefined): boolean {
  const search = outcome?.search;
  return command.request.input.method === 'synthetic' && command.request.selection?.kind !== 'argument' &&
    outcome?.ok === false && search?.status === 'searched' && search.completion !== 'exhausted' &&
    Boolean(search.lifecycle && !search.lifecycle.cancelled);
}
function progress(outcome: SolveOutcome | undefined): string {
  const owner = outcome?.search?.lifecycle;
  return owner ? JSON.stringify([owner.id, owner.revision, owner.checked, owner.extractionWork, owner.sourceWork]) : '';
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
  const schedule = (job: Job) => {
    if (!current(job)) return;
    const timer = host.schedule(() => {
      if (!current(job) || job.timer !== timer) return;
      job.timer = undefined;
      const before = job.outcome;
      const result: { outcome?: SolveOutcome; methods?: SolutionMethodOption[]; failed?: boolean } = {};
      try {
        job.slices++;
        host.execute(job.command, (response) => {
          if (!current(job)) return;
          if (response.type === 'selected') result.outcome = response.outcome;
          else if (response.type === 'methods') result.methods = response.methods;
          else if (response.type === 'error') { result.failed = true; post(job, response); }
        }, { resume: true, milliseconds: SLICE_MILLISECONDS });
        if (!current(job) || result.failed) return;
        if (!result.outcome) throw Error('Solver continuation returned no selected outcome');
        job.outcome = result.outcome;
        const continuing = job.slices < MAX_CONTINUATION_SLICES && resumable(job.command, result.outcome) &&
          before?.search?.lifecycle?.id === result.outcome.search?.lifecycle?.id && progress(before) !== progress(result.outcome);
        post(job, { id: job.command.id, key: job.command.request.key, type: 'continued',
          outcome: result.outcome, methods: result.methods ?? [], continuing });
        if (continuing) schedule(job);
      } catch (error) {
        post(job, { id: job.command.id, key: job.command.request.key, type: 'error', error: error instanceof Error ? error.message : String(error) });
      }
    });
    job.timer = timer;
  };
  return {
    handle(command: SolverCommand) {
      if (disposed) return;
      cancel();
      const job: Job = { command, slices: 0 };
      active = job;
      let failed = false;
      try {
        host.execute(command, (response) => {
          if (!current(job)) return;
          if (response.type === 'selected') job.outcome = response.outcome;
          if (response.type === 'error') failed = true;
          post(job, response.type === 'methods' ? { ...response, continuing: resumable(command, job.outcome) } : response);
        });
        if (!failed && resumable(command, job.outcome)) schedule(job);
      } catch (error) {
        post(job, { id: command.id, key: command.request.key, type: 'error', error: error instanceof Error ? error.message : String(error) });
      }
    },
    cancel,
    dispose() { cancel(); disposed = true; },
  };
}
