import { expect, it } from 'vitest';
import { sweepSize } from '../../test/deep.testSupport';
import { yieldSweep } from '../../test/sweep';
import { LIBRARY } from '../../tasks/library';
import { inSampledBook, libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { solve } from '../solvers';

it('never calls segments of one line parallel, in any section task of the book', async () => {
  const point = '[A-Z](?:_\\{\\d+\\})?';
  const pair = new RegExp(`(?<![A-Za-z\\\\])(${point})(${point})\\\\parallel (${point})(${point})(?![A-Za-z_])`, 'g');
  const offenders: string[] = [];
  let swept = 0;
  // The default tier reads the sampled section tasks of the book (`inSampledBook`); `DEEP=1` reads all of them.
  for (const task of LIBRARY.filter((entry) => (entry.kind === 'section' || entry.kind === 'section-kind') && inSampledBook(entry))) {
    await yieldSweep();
    const loaded = libraryInput(task).input;
    const result = solve(task.kind, { ...loaded, slots: { ...loaded.slots }, method: 'synthetic', scale: null });
    if (!result.ok) continue;
    swept += 1;
    for (const step of result.solution.steps)
      for (const row of step.lines)
        for (const [, a, b, c, d] of row.matchAll(pair))
          if ([a, b].some((id) => [c, d].includes(id))) offenders.push(`${task.id} / ${step.title}: ${row}`);
  }
  expect(offenders, offenders.join('\n')).toEqual([]);
  // The solver proves four of the sampled section tasks of the book; the rest are recorded coverage gaps.
  expect(swept).toBeGreaterThan(sweepSize(3, 30));
}, 240_000);
