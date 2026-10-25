import { expect, it } from 'vitest';
import { sweepSize } from '../../test/deep.testSupport';
import { yieldSweep } from '../../test/sweep';
import { parseExact } from '../../math/parse';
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
  expect(swept).toBeGreaterThan(sweepSize(5, 30));
  // The parallel-section task whose proof carries directed ratios along one line: the rows state incidence instead.
  const task = LIBRARY.find((entry) => entry.id === 'supplement1-pyramid-parallel-ak-bk')!;
  const loaded = libraryInput(task).input;
  const rows = solve(task.kind, { ...loaded, slots: { ...loaded.slots }, method: 'synthetic', scale: null });
  if (!rows.ok) throw Error(rows.error);
  const printed = rows.solution.steps.flatMap((step) => step.lines);
  if (rows.diagnostics?.kind !== 'semantic-proof') throw Error('Expected retained incidence proof');
  expect(rows.diagnostics.proof.applications.flatMap((app) => app.outputs)).toEqual(
    expect.arrayContaining([expect.objectContaining({ kind: 'division', a: 'S', b: 'B', t: parseExact('1/3') })]),
  );
  expect(printed.some((row) => /BK\\parallel BK|SP(?:_\{1\})?\\parallel SB|P(?:_\{1\})?B\\parallel SB/.test(row))).toBe(false);
}, 240_000);
