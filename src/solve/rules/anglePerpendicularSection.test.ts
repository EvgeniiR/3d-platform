/** The perpendicular-section reading consumes its complete geometric certificate. */
import { expect, it } from 'vitest';
import { reviewedTraceInput } from '../traceOptimization.testSupport';
import { solveAngle } from '../angles/solve';
import { ANGLE_RULES } from '../angles/registry';
import { RAD_ZERO } from '../../math/rad';
import { angleLinePlaneSection } from './angleProjection';

it('rejects a missing plane, intersection carrier, realized direction or measured angle', () => {
  const { input } = reviewedTraceInput('cube-line-plane');
  const result = solveAngle('angle-line-plane', { ...input, method: 'synthetic' }, { rules: ANGLE_RULES });
  if (result.status !== 'proved') throw Error(result.status);
  const app = result.proof.applications.find((a) => a.id === result.proof.root.app)!;
  if (app.binding.kind !== 'angle.line-plane-section') throw Error('Missing perpendicular-section reading');
  const binding = app.binding;
  const facts = app.premises.map((ref) => result.store[ref.app].outputs[ref.output]);
  expect(angleLinePlaneSection.check(result.snapshot, binding, facts)).not.toBeNull();
  for (let i = 0; i < facts.length; i++)
    expect(
      angleLinePlaneSection.check(
        result.snapshot,
        binding,
        facts.filter((_, at) => at !== i),
      ),
    ).toBeNull();
  expect(angleLinePlaneSection.check(result.snapshot, { ...binding, section: binding.plane }, facts)).toBeNull();
  expect(angleLinePlaneSection.check(result.snapshot, { ...binding, along: binding.at }, facts)).toBeNull();
  // An endpoint foot is neither claimed nor needed: the theorem concerns the projection line.
  expect(facts.some((fact) => fact.kind === 'foot-plane')).toBe(false);
  const measured = facts.find((fact) => fact.kind === 'angle')!;
  if (measured.kind !== 'angle') throw Error('Missing checked ray angle');
  for (const value of [
    { ...measured.value, cosSign: -1 as const },
    { cosSquared: RAD_ZERO, cosSign: 0 as const },
  ]) {
    const changed = facts.map((fact) => (fact === measured ? { ...measured, value } : fact));
    expect(angleLinePlaneSection.check(result.snapshot, binding, changed)).toBeNull();
  }
});
