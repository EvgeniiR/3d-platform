import { expect, it } from 'vitest';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { prepareSectionSource } from './prepare';
import { TraceBoundaryBuilder } from './traceBoundaryBuilder';

it('proves trace noncollinearity across an opposite parallel edge without metric prerequisites', () => {
  for (const [u, v, w] of [
    ['1/3', '1/3', '1/2'],
    ['7/20', '3/4', '1/2'],
    ['3/8', '3/4', '1/2'],
    ['1/4', '2/5', '1/3'],
    ['3/4', '2/3', '2/3'],
  ]) {
    const { input } = reviewedTraceInput('supplement1-cube-hexagon', (task) => {
      task.extras = [
        { name: 'K', def: { kind: 'on-line', a: 'A', b: 'B', t: u } },
        { name: 'L', def: { kind: 'on-line', a: 'A', b: 'A1', t: v } },
        { name: 'M', def: { kind: 'on-line', a: 'C1', b: 'D1', t: w } },
      ];
    });
    const source = prepareSectionSource({ ...input, method: 'synthetic' }, 'section');
    if (source.status !== 'ready') throw Error(source.status);
    const builder = new TraceBoundaryBuilder(source.base, source.question);
    builder.noncollinearTriangle(['K', 'L', 'M']);
    const demands = builder.s.demands;
    // Noncollinearity is the routine existence guard on the authored definitions, not a structural or metric derivation.
    expect(
      demands.some(({ binding }) => binding.kind === 'incidence.noncollinear' && binding.triangle.join() === 'K,L,M'),
    ).toBe(true);
    expect(demands.some(({ binding }) => /^(metric\.|length\.|area\.)/.test(binding.kind))).toBe(false);
    expect(demands.flatMap(({ facts }) => facts).some((claim) => claim.kind === 'length-sq' || claim.kind === 'triangle-area-sq')).toBe(
      false,
    );
  }
});
