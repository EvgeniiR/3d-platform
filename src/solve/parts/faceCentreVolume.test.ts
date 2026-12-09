import { expect, it } from 'vitest';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { solve } from '../solvers';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { checkedTeachingQuality } from '../claim/teachingQuality';
import { PART_RULES } from './registry';
it.each([
  ['6', '6', '6', '1296'],
  ['2', '3', '4', '16'],
])('proves the full face-centre volume for dimensions %s %s %s', (a, b, c, squared) => {
  const { task, input } = reviewedTraceInput('supplement1-cube-polyhedron-volume-face-centres', (task) => {
    task.template = { id: 'box', params: { a, b, c } };
  });
  const result = solve(task.kind, { ...input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(JSON.stringify(result));
  const p = result.diagnostics.proof,
    rootApplication = p.applications.find((a) => a.id === p.root.app)!,
    root = rootApplication.outputs[p.root.output];
  expect(root.kind === 'polyhedron-volume-sq' && radEq(root.value, parseExact(squared))).toBe(true);
  expect(p.applications.some((a) => a.rule === 'volume.bipyramid-partition')).toBe(true);
  expect(rootApplication.rule).toBe('volume.bipyramid-common-altitude');
  const baseArea = rootApplication.premises.find(({ app, output }) => {
    return p.applications.find(({ id }) => id === app)?.outputs[output].kind === 'polygon-area-sq';
  });
  expect(baseArea).toBeDefined();
  const [areaStep] = result.solution.steps;
  expect(result.diagnostics.blocks[areaStep.id]).toContain(baseArea?.app);
  expect(p.applications.some((a) => a.rule === 'solid.pyramid-volume')).toBe(false);
  expect(p.quality?.cost).toBeLessThanOrEqual(42);
  expect(p.applications.some((a) => a.rule === 'definition.octahedron')).toBe(false);
  if (!result.diagnostics.snapshot) throw Error('The body proof needs its checked source');
  const teaching = checkedTeachingQuality(result.diagnostics.snapshot, p, PART_RULES);
  expect(teaching.status).toBe('measured');
  expect(teaching.events.some((event) => event.technique === 'volume.bipyramid-common-altitude' && event.idea === 'volume')).toBe(true);
});
