import { expect, it } from 'vitest';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { createFigureSnapshot } from '../rules/figureSources';
import { MetricSpine } from './metricDemands';
it('requests checked congruence of trace triangles before repeating their hypotenuse evaluation', () => {
  const { input } = reviewedTraceInput('supplement1-cube-hexagon', (task) => {
    task.statement = '';
    task.extras = [
      { name: 'K', def: { kind: 'ratio', a: 'A', b: 'B', m: '1', n: '2' } },
      { name: 'L', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '3' } },
      { name: 'P', def: { kind: 'ratio', a: 'B', b: 'A', m: '1', n: '2' } },
      { name: 'Q', def: { kind: 'ratio', a: 'B', b: 'B1', m: '1', n: '3' } },
    ];
    task.slots = { plane: ['K', 'L', 'P'] };
  });
  const scene = input.scene!,
    snapshot = createFigureSnapshot(
      scene,
      scene.points.map((p) => p.id),
      {},
      {},
    );
  if (!snapshot) throw Error('Invalid source');
  const s = new MetricSpine(snapshot, true);
  expect(s.ensureLength('K', 'L')).toBe(true);
  expect(s.ensureLength('P', 'Q')).toBe(true);
  expect(
    s.demands.some((d) => d.binding.kind === 'metric.congruent-right-triangles' && [...d.binding.first, ...d.binding.second].includes('P')),
  ).toBe(true);
  expect(s.demands.some((d) => d.binding.kind === 'metric.equal-segment' && d.binding.second.every((p) => ['P', 'Q'].includes(p)))).toBe(
    true,
  );
  expect(
    s.demands.some((d) => d.binding.kind === 'metric.pythagoras' && [d.binding.a, d.binding.b].every((p) => ['P', 'Q'].includes(p))),
  ).toBe(false);
});

it('requests incidence of a native face diagonal without first measuring its length', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  const snapshot = createFigureSnapshot(
    input.scene!,
    input.scene!.points.map((p) => p.id),
    {},
    {},
  );
  if (!snapshot) throw Error('Invalid source');
  const s = new MetricSpine(snapshot),
    plane = s.carrier(['B', 'C', 'B1']);
  expect(s.contained(['B', 'C1'], plane)).toBe(true);
  expect(
    s.demands
      .filter((d) => d.binding.kind === 'incidence.line-in-plane' || d.binding.kind === 'incidence.definition')
      .flatMap((d) => d.facts)
      .some((f) => f.kind === 'length-sq'),
  ).toBe(false);
  expect(s.demands.some((d) => d.binding.kind.startsWith('metric.'))).toBe(false);
});
