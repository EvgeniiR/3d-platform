import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate } from '../claim/core.testSupport';
import { replayOrdinaryAcyclicProgram } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { incidenceDefinition } from '../rules/pilotIncidence';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { angleCosine, angleLines } from '../rules/angleMetric';
import { metricAffineLength, metricDivisionLength } from '../rules/elementaryMetric';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
function fixture(external = false) {
  const scene = templateScene('tetrahedron', { a: '3' });
  if (external) scene.points.push({ id: 'P', name: 'Teacher P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '-1' } });
  const snapshot = createFigureSnapshot(scene, external ? ['P', 'C'] : ['A', 'B', 'C'], { side: { triple: ['A', 'C', 'D'] } }, {})!;
  expect(FIGURE_AUTHORITY.validate(snapshot)).toBe(true);
  const checked = (rule: RuleSpec, binding: RuleBinding, premises: readonly Claim[] = []) => {
    const result = rule.check(snapshot, binding, premises);
    if (!result) throw new Error(`Rejected real fixture application ${rule.id}`);
    return result.outputs;
  };
  const facts = Object.keys(snapshot.sources).flatMap((source) => checked(sourceAdmit, { kind: 'source.admit', source }));
  const length = (a: string, b: string) =>
    facts.find((claim) => claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b))!;
  return { snapshot, checked, facts, length };
}
describe('original angle evidence contracts', () => {
  it('requires all three measured sides for the original cosine theorem', () => {
    const f = fixture(),
      binding: RuleBinding = { kind: 'angle.cosine', at: 'A', a: 'B', b: 'C' };
    const premises = [f.length('A', 'B'), f.length('A', 'C'), f.length('B', 'C')];
    expect(angleCosine.check(f.snapshot, binding, premises)).not.toBeNull();
    for (let omitted = 0; omitted < premises.length; omitted++)
      expect(
        angleCosine.check(
          f.snapshot,
          binding,
          premises.filter((_claim, index) => index !== omitted),
        ),
      ).toBeNull();
  });
  it('preserves an actual obtuse ray value through the original non-obtuse line-angle fold', () => {
    const f = fixture(true);
    const division = f.facts.find((claim) => claim.kind === 'division')!;
    const parts = f.checked(metricDivisionLength, { kind: 'metric.division-length', point: 'P', a: 'A', b: 'B' }, [
      division,
      f.length('A', 'B'),
    ]);
    const affine = f.checked(metricAffineLength, { kind: 'metric.affine-length', point: 'P', a: 'A', b: 'B', vertex: 'C' }, [
      division,
      f.length('C', 'A'),
      f.length('C', 'B'),
      f.length('A', 'B'),
    ]);
    const pa = parts.find((claim) => claim.kind === 'length-sq' && claim.segment.includes('A'))!;
    const [angle] = f.checked(angleCosine, { kind: 'angle.cosine', at: 'A', a: 'C', b: 'P' }, [f.length('A', 'C'), pa, affine[0]]);
    if (angle.kind !== 'angle') throw new Error('Expected a checked ray angle');
    expect(angle.value.cosSign).toBe(-1);
    const binding: RuleBinding = { kind: 'angle.lines', first: ['A', 'C'], second: ['A', 'P'], at: 'A', a: 'C', b: 'P' };
    const result = angleLines.check(f.snapshot, binding, [angle])!;
    expect(result.outputs[0]).toMatchObject({ kind: 'angle', value: { cosSign: 1, cosSquared: angle.value.cosSquared } });
    expect(angle.value.cosSign).toBe(-1);
    expect(angleLines.check(f.snapshot, binding, [])).toBeNull();
  });
  it('independently replays a native endpoint incidence without metric evidence', () => {
    const f = fixture(),
      binding: RuleBinding = { kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', 'D'] } };
    const checked = incidenceDefinition.check(f.snapshot, binding, [])!;
    expect(checked.outputs).toEqual([{ kind: 'on-line', point: 'C', line: ['C', 'D'] }]);
    const app = application(f.snapshot, binding, [], checked.outputs, checked.introduces),
      input = candidate([app]);
    expect(
      replayOrdinaryAcyclicProgram(f.snapshot, input.candidate, input.store, [incidenceDefinition], {}, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(true);
    expect(incidenceDefinition.check(f.snapshot, { ...binding, point: 'A' }, [])).toBeNull();
  });
});
