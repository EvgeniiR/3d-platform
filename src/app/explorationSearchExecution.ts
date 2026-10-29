import { runSearchSlice } from '../solve/exploration/schoolProofSearchControl';
import { searchStateOf, searchWave } from '../solve/exploration/schoolProofSearch';
import type { ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';

type Wave = typeof searchWave;

/** One live producer, including its checked frontier and extraction cursor, survives every pause. */
export function createSearchExecution(
  command: ExplorationSearchCommand,
  post: (response: ExplorationSearchResponse) => void,
  wave: Wave = searchWave,
): { advance(): boolean } {
  const binding = { key: command.key, epoch: command.epoch, job: command.job };
  const state = searchStateOf(command.spec);
  let progress = { wave: command.wave, quiet: command.quiet, retention: command.spec.retention };
  let finished = false;
  return {
    advance() {
      if (finished) return false;
      try {
        const outcome = runSearchSlice(
          {
            ceilings: command.spec.retentionCeilings,
            wave: (next) => wave(command.request, command.spec, state, next),
            stream: (found, next) =>
              void post({ ...binding, type: 'wave', wave: next.wave, quiet: next.quiet, found, retention: next.retention }),
          },
          progress,
        );
        if (outcome === 'abandoned') return !(finished = true);
        progress = outcome.progress;
        if (outcome.end) {
          finished = true;
          post({ ...binding, type: 'finished', end: outcome.end, wave: progress.wave, quiet: progress.quiet });
        }
      } catch (error) {
        finished = true;
        post({ ...binding, type: 'error', error: error instanceof Error ? error.message : String(error) });
      }
      return !finished;
    },
  };
}

/** Synchronous harness adapter; the worker schedules the live execution one slice at a time. */
export function executeSearch(
  command: ExplorationSearchCommand,
  post: (response: ExplorationSearchResponse) => void,
  wave: Wave = searchWave,
): void {
  const execution = createSearchExecution(command, post, wave);
  while (execution.advance()) {
    /* Keep the same producer. */
  }
}
