import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { radEq } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { solve } from '../solvers';
import { prepareAngle } from './prepare';
import { planPerpendicularSections } from './perpendicularSectionStrategies';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
afterEach(() => setAppLocale('ru'));

it('generates and replays the cube perpendicular section without an endpoint-foot assertion', () => {
  const { task, input } = reviewedTraceInput('cube-line-plane');
  const result = solve(task.kind, { ...input, method: 'synthetic' });
  if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing checked proof' : result.error);
  const proof = result.diagnostics.proof;
  const root = proof.applications.find((app) => app.id === proof.root.app)!;
  expect(root.rule).toBe('angle.line-plane-section');
  const value = root.outputs[proof.root.output];
  expect(value.kind === 'angle' && radEq(value.value.cosSquared, parseExact('2/3'))).toBe(true);
  expect(proof.applications.some((app) => app.rule === 'perpendicular.planes')).toBe(true);
  expect(proof.applications.some((app) => app.rule.startsWith('volume.'))).toBe(false);
  expect(proof.applications.some((app) => app.outputs.some((claim) => claim.kind === 'foot-plane'))).toBe(false);
});

it('requires a square transverse face before proposing the diagonal shortcut', () => {
  const { input } = reviewedTraceInput('cube-line-plane', (task) => {
    task.template = { id: 'box', params: { a: '2', b: '3', c: '4' } };
  });
  const prepared = prepareAngle('angle-line-plane', { ...input, method: 'synthetic' });
  if (prepared.status !== 'ready') throw Error(prepared.status);
  const base = prepared.incremental!.source;
  expect(planPerpendicularSections({ base, question: prepared.question, context: prepared.context })).toEqual([]);
});
