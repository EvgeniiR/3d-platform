import { runWaves } from '../solve/exploration/schoolProofSearchControl';
import { searchStateOf, searchWave } from '../solve/exploration/schoolProofSearch';
import type { ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';

type Wave = typeof searchWave;

/**
 * Runs the waves of one search and streams each wave's findings as plain data the moment the wave ends. The search owns
 * no session and grants no authority; whatever it reports is replayed and finalized by the session before it is used.
 */
export function executeSearch(
  command: ExplorationSearchCommand,
  post: (response: ExplorationSearchResponse) => void,
  wave: Wave = searchWave,
): void {
  const binding = { key: command.key, epoch: command.epoch, job: command.job };
  try {
    const state = searchStateOf(command.spec);
    const outcome = runWaves(
      {
        wave: (next) => wave(command.request, command.spec, state, next),
        stream: (found, progress) =>
          void post({ ...binding, type: 'wave', wave: progress.wave, quiet: progress.quiet, found, retention: progress.retention }),
      },
      { wave: command.wave, quiet: command.quiet, retention: command.spec.retention },
    );
    if (outcome !== 'abandoned')
      post({ ...binding, type: 'finished', end: outcome.end, wave: outcome.progress.wave, quiet: outcome.progress.quiet });
  } catch (error) {
    post({ ...binding, type: 'error', error: error instanceof Error ? error.message : String(error) });
  }
}
