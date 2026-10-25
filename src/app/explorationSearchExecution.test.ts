import { describe, expect, it } from 'vitest';
import { executeSearch } from './explorationSearchExecution';
import type { ExplorationSearchCommand, ExplorationSearchResponse } from './explorationProtocol';
import { schoolRequest } from './explorationSchoolProof.testSupport';
import { RETENTION_CEILINGS } from '../solve/exploration/schoolProofAccounting';
import { LAST_WAVE, QUIET_WAVES } from '../solve/exploration/schoolProofSearchControl';

const SPEC = {
  primary: 'competition',
  root: 'goal',
  performed: [],
  required: [],
  known: [],
  offered: [],
  retention: { witnesses: 1, macros: 1, bytes: 1 },
};
const PROOF = { competition: 'competition', signature: 'signature' } as never;
const command = (patch: Partial<ExplorationSearchCommand> = {}): ExplorationSearchCommand => ({
  type: 'search',
  key: 'task',
  epoch: 3,
  job: 9,
  request: schoolRequest(),
  spec: SPEC,
  wave: 1,
  quiet: 0,
  ...patch,
});
const run = (wave: Parameters<typeof executeSearch>[2], patch?: Partial<ExplorationSearchCommand>) => {
  const posted: ExplorationSearchResponse[] = [];
  executeSearch(command(patch), (response) => posted.push(response), wave);
  return posted;
};
const empty = { found: [], newChoices: 0, macros: 0, bytes: 0 };

describe('the search worker execution', () => {
  it('streams every wave under the binding of its command, then reports how the search ended', () => {
    const waves: number[] = [];
    const posted = run((_, __, ___, wave) => {
      waves.push(wave);
      return wave === 1 ? { found: [PROOF], newChoices: 1, macros: 5, bytes: 100 } : empty;
    });
    expect(waves).toEqual([1, 2, 3]);
    expect(posted.map((response) => response.type)).toEqual(['wave', 'wave', 'wave', 'finished']);
    expect(posted.every((response) => response.key === 'task' && response.epoch === 3 && response.job === 9)).toBe(true);
    expect(posted[0]).toMatchObject({ wave: 2, quiet: 0, found: [PROOF], retention: { witnesses: 2, macros: 6, bytes: 101 } });
    expect(posted[2]).toMatchObject({ wave: 4, quiet: QUIET_WAVES, found: [] });
    expect(posted[3]).toMatchObject({ type: 'finished', end: 'quiet', wave: 4, quiet: QUIET_WAVES });
  });

  it('resumes from the wave and quiet count it was given', () => {
    const waves: number[] = [];
    const posted = run(
      (_, __, ___, wave) => {
        waves.push(wave);
        return empty;
      },
      { wave: 3, quiet: 1 },
    );
    expect(waves).toEqual([3]);
    expect(posted.at(-1)).toMatchObject({ type: 'finished', end: 'quiet' });
  });

  it('ends at the last wave while choices keep appearing', () => {
    const waves: number[] = [];
    const posted = run((_, __, ___, wave) => {
      waves.push(wave);
      return { found: [], newChoices: 1, macros: 0, bytes: 0 };
    });
    expect(waves).toEqual(Array.from({ length: LAST_WAVE }, (_, index) => index + 1));
    expect(posted.at(-1)).toMatchObject({ type: 'finished', end: 'waves' });
  });

  it('ends when the accounting reaches its ceiling and runs no further wave', () => {
    let ran = 0;
    const posted = run(
      () => {
        ran += 1;
        return empty;
      },
      { spec: { ...SPEC, retention: { witnesses: RETENTION_CEILINGS.witnesses, macros: 0, bytes: 0 } } },
    );
    expect(ran).toBe(0);
    expect(posted).toMatchObject([{ type: 'finished', end: 'ceiling' }]);
  });

  it('reports a failing wave as an error and never throws', () => {
    const posted = run(() => {
      throw new Error('boom');
    });
    expect(posted).toMatchObject([{ type: 'error', error: 'boom', key: 'task', epoch: 3, job: 9 }]);
  });
});
