import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { incidenceDefinition } from '../rules/pilotIncidence';
import { factKey } from '../claim/identity';
import type { Claim, RuleBinding, RuleSpec, RuleView } from '../claim/types';
import { angleCosine, angleLines } from '../rules/angleMetric';
import { metricAffineLength, metricDivisionLength } from '../rules/elementaryMetric';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { sourceAdmit } from '../rules/pilotSources';
import { focusRules } from '../planning/focus';
import type { RuleDemand } from './types';
import type { DistancePlan } from '../planning/goalPlan';

const focusAngleRules = (prepared: DistancePlan, registry: readonly RuleSpec[]) =>
  focusRules(prepared.snapshot, prepared.recipe!.demands, registry, prepared.recipe!.ruleIds, { finiteOnly: true });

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
  const prepare = (demands: readonly RuleDemand[], ruleIds = demands.map((demand) => demand.binding.kind)): DistancePlan => ({
    snapshot,
    recipe: { id: 'test.real-checked-demands', argument: 'geometry', auxiliaries: {}, planes: {}, witnesses: [], ruleIds, demands },
  });
  return { snapshot, checked, facts, length, prepare };
}
function proposals(rule: RuleSpec, snapshot: DistancePlan['snapshot'], claims: readonly Claim[], limit = 1000) {
  let spent = 0;
  const view: RuleView = { snapshot, facts: claims.map((claim) => ({ key: factKey(claim), claim })), spend: () => ++spent <= limit };
  return { proposals: [...rule.propose(view)], spent };
}

describe('finite angle premise and binding requests', () => {
  it('filters actual measured triangles while retaining the original check and metadata', () => {
    const f = fixture();
    const binding: RuleBinding = { kind: 'angle.cosine', at: 'A', a: 'B', b: 'C' };
    const prepared = f.prepare([
      {
        binding,
        facts: [
          { kind: 'length-sq', segment: ['B', 'A'] },
          { kind: 'length-sq', segment: ['C', 'A'] },
          { kind: 'length-sq', segment: ['C', 'B'] },
        ],
      },
    ]);
    const [focused] = focusAngleRules(prepared, [angleCosine]);
    for (const field of ['check', 'revision', 'cost', 'family', 'chapter', 'print'] as const)
      expect(focused[field]).toBe(angleCosine[field]);
    const result = proposals(focused, f.snapshot, f.facts);
    expect(result.proposals).toHaveLength(1);
    expect(result.proposals[0].binding).toEqual(binding);
    expect(result.proposals[0].premises).toEqual([f.length('A', 'B'), f.length('A', 'C'), f.length('B', 'C')].map(factKey));
    expect(focused.check(f.snapshot, binding, [f.length('A', 'B'), f.length('A', 'C'), f.length('B', 'C')])).not.toBeNull();
    expect(
      proposals(
        focused,
        f.snapshot,
        f.facts.filter((claim) => factKey(claim) !== factKey(f.length('B', 'C'))),
      ).proposals,
    ).toEqual([]);
  });

  it('preserves an actual obtuse ray value through an unvalued angle demand and the registered line-angle fold', () => {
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
    const [focused] = focusAngleRules(
      f.prepare([{ binding, facts: [{ kind: 'angle', target: { kind: 'rays', at: 'A', first: 'P', second: 'C' } }] }]),
      [angleLines],
    );
    const found = proposals(focused, f.snapshot, [angle]);
    expect(found.proposals).toEqual([{ binding, premises: [factKey(angle)] }]);
    const result = focused.check(f.snapshot, binding, [angle])!;
    expect(result.outputs[0]).toMatchObject({ kind: 'angle', value: { cosSign: 1, cosSquared: angle.value.cosSquared } });
    expect(angle.value.cosSign).toBe(-1);
  });

  it('charges enumeration and rejected source bindings, and stops at the supplied spend budget', () => {
    const f = fixture();
    const sources = Object.keys(f.snapshot.sources);
    const binding: RuleBinding = { kind: 'source.admit', source: sources[0] };
    const [focused] = focusAngleRules(f.prepare([{ binding, facts: [] }]), [sourceAdmit]);
    const found = proposals(focused, f.snapshot, []);
    expect(found.proposals).toEqual([{ binding, premises: [] }]);
    expect(found.spent).toBeGreaterThan(sources.length);
    for (const limit of [0, 1, 2]) {
      const limited = proposals(focused, f.snapshot, [], limit);
      expect(limited.spent).toBeLessThanOrEqual(limit + 1);
      expect(limited.proposals.length).toBeLessThanOrEqual(1);
    }
  });

  it('gives no wildcard permission to a rule ID without a declared full binding', () => {
    const f = fixture();
    const [listedOnly] = focusAngleRules(f.prepare([], ['angle.cosine']), [angleCosine]);
    expect(proposals(listedOnly, f.snapshot, f.facts)).toEqual({ proposals: [], spent: 0 });
    expect(() =>
      focusAngleRules(f.prepare([{ binding: { kind: 'source.admit', source: Object.keys(f.snapshot.sources)[0] }, facts: [] }], []), [
        sourceAdmit,
      ]),
    ).toThrow('disables a requested rule');
  });
  it('enumerates a declared native carrier before any metric evidence and independently replays its incidence', () => {
    const f = fixture();
    const binding: RuleBinding = { kind: 'incidence.definition', point: 'C', carrier: { kind: 'line', line: ['C', 'D'] } };
    const demand: RuleDemand = { binding, facts: [] };
    const extra: RuleDemand[] = [
      { binding: { kind: 'incidence.affine', point: 'C', carrier: { kind: 'line', line: ['D', 'C'] } }, facts: [] },
      { binding: { kind: 'incidence.line-in-plane', line: ['D', 'C'], plane: 'side' }, facts: [] },
    ];
    expect(
      proposals(incidenceDefinition, f.snapshot, []).proposals.some(
        (proposal) => proposal.binding.kind === 'incidence.definition' && proposal.binding.carrier.kind === 'line',
      ),
    ).toBe(false);
    expect(() => focusAngleRules(f.prepare([demand, ...extra]), [incidenceDefinition])).toThrow('unregistered rule');
    const [focused] = focusAngleRules(f.prepare([demand]), [incidenceDefinition]);
    const found = proposals(focused, f.snapshot, []);
    expect(found.proposals).toEqual([{ binding, premises: [] }]);
    const [single] = focusAngleRules(f.prepare([demand]), [incidenceDefinition]);
    expect(found.spent).toBe(proposals(single, f.snapshot, []).spent);
    const checked = focused.check(f.snapshot, binding, [])!;
    expect(checked.outputs).toEqual([{ kind: 'on-line', point: 'C', line: ['C', 'D'] }]);
    const app = application(f.snapshot, binding, [], checked.outputs, checked.introduces);
    const input = candidate([app]);
    const result = replay(f.snapshot, input.candidate, input.store, [incidenceDefinition], {}, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    });
    expect(result.ok).toBe(true);
    expect(proposals(focused, f.snapshot, [], 0)).toEqual({ proposals: [], spent: 1 });
  });
});
