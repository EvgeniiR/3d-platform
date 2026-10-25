/** The box plane-distance family needs qualitative directions and independent metric evidence. */
import { sweepSize } from '../../test/deep.testSupport';
import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE } from '../../math/dimension';
import { parseExact } from '../../math/parse';
import { radAdd, radDiv, radEq, radMul, radSquare } from '../../math/rad';
import { yieldSweep } from '../../test/sweep';
import { solve } from '../solvers';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
afterEach(() => setAppLocale('ru'));

it('derives a²b²c²/(a²b²+a²c²+b²c²) over positive box dimensions and equivalent line orientations', async () => {
  // The default tier takes one value of `b`; `DEEP=1` takes both.
  for (const a of ['1', '3/2'])
    for (const b of sweepSize(['2'], ['2', '5/3']))
      for (const c of ['1', '7/2']) {
        const { task, input } = reviewedTraceInput('cube-distance-skew', (task) => {
          task.template = { id: 'box', params: { a, b, c } };
        });
        const [aa, bb, cc] = [a, b, c].map((s) => radSquare(parseExact(s)));
        const expected = radDiv(radMul(radMul(aa, bb), cc), radAdd(radAdd(radMul(aa, bb), radMul(aa, cc)), radMul(bb, cc)))!;
        for (const reverseFirst of [false, true])
          for (const reverseSecond of [false, true])
            for (const exchange of [false, true]) {
              const first = reverseFirst ? [...input.slots.l1].reverse() : input.slots.l1;
              const second = reverseSecond ? [...input.slots.l2].reverse() : input.slots.l2;
              const result = solve(task.kind, {
                ...input,
                method: 'synthetic',
                slots: {
                  ...input.slots,
                  l1: exchange ? second : first,
                  l2: exchange ? first : second,
                },
              });
              if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(`${a},${b},${c}: no checked distance`);
              const proof = result.diagnostics.proof;
              const root = proof.applications.find((app) => app.id === proof.root.app)!;
              expect(['distance.lines-plane', 'distance.lines-volume']).toContain(root.rule);
              const value = root.outputs[proof.root.output];
              expect(value.kind === 'distance-between-lines-sq' && radEq(value.value, expected)).toBe(true);
              if (root.rule === 'distance.lines-plane') {
                expect(proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'angle'))).toBe(false);
                expect(proof.applications.some((app) => app.rule === 'section.nonparallel')).toBe(true);
              }
              expect(proof.applications.some((app) => app.rule === 'volume.base-height')).toBe(true);
              if (root.rule === 'distance.lines-plane')
                expect(proof.applications.some((app) => app.rule === 'distance.from-volume')).toBe(true);
              expect(result.search?.status).toBe('searched');
            }
        await yieldSweep();
      }
}, 120_000);

it.each(['ru', 'en'] as const)('keeps a printable school witness and symbolic scale in %s', (locale) => {
  setAppLocale(locale);
  const { task, input } = reviewedTraceInput('cube-distance-skew');
  const result = solve(task.kind, { ...input, method: 'synthetic', scale: SYMBOL_SCALE });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected checked school distance');
  expect(result.solution.steps.every((step) => step.cues.length && step.note)).toBe(true);
  expect(result.solution.steps.at(-1)!.id).toBe('scale-restore');
  expect(result.solution.answerTex).toContain('a');
  expect(result.diagnostics.proof.applications.some((app) => app.rule.startsWith('angle.'))).toBe(false);
  if (locale === 'en') expect(result.solution.steps.every((step) => !/[А-Яа-яЁё]/.test(step.note!))).toBe(true);
});

it('refuses invalid, parallel and coincident substitutions without a skew certificate', () => {
  const { task, input } = reviewedTraceInput('cube-distance-skew');
  const byId = (ids: string[]) => ids.map((id) => input.allPoints!.find((point) => point.id === id)!);
  for (const [first, second] of [
    [
      ['A', 'B'],
      ['D', 'C'],
    ],
    [
      ['A', 'B'],
      ['B', 'A'],
    ],
    [
      ['A', 'A'],
      ['B', 'C1'],
    ],
  ]) {
    const result = solve(task.kind, { ...input, method: 'synthetic', slots: { ...input.slots, l1: byId(first), l2: byId(second) } });
    expect(result.ok && result.diagnostics?.kind === 'semantic-proof').toBe(false);
  }
});
