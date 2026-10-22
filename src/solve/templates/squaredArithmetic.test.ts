import { expect, it } from 'vitest';
import { application, candidate, fixtureAuthority, q, ref, source, world } from '../claim/core.testSupport';
import { freezeSnapshot } from '../claim/identity';
import { replay } from '../claim/replay';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import type { Claim, NamingContext } from '../claim/types';
import { metricPythagoras, metricPythagorasLeg } from '../rules/pilotMetric';
import { buildRenderPlan } from '../claim/render';
import { createMathTemplate } from './math';

it('uses the same squared-only leg derivation in the explanation and arithmetic audit', () => {
  const length = (a: string, b: string, value: string): Claim => ({ kind: 'length-sq', segment: [a, b], value: q(value) });
  const claims: Claim[] = [
    length('A', 'B', '1'),
    length('B', 'C', '2'),
    length('A', 'D', '1'),
    { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['A', 'C'] },
    { kind: 'orthogonal-directions', first: ['A', 'C'], second: ['A', 'D'] },
  ];
  const base = world();
  const snapshot = freezeSnapshot({
    ...base,
    sources: Object.fromEntries(claims.map((claim, i) => [String(i), { claim, origin: base.sources.edge.origin }])),
  });
  const givens = claims.map((claim, i) => application(snapshot, { kind: 'source.admit', source: String(i) }, [], [claim]));
  const leg = application(
    snapshot,
    { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'C' },
    [ref(givens[3]), ref(givens[0]), ref(givens[1])],
    [length('A', 'C', '1')],
  );
  const hypotenuse = application(
    snapshot,
    { kind: 'metric.pythagoras', at: 'A', a: 'C', b: 'D' },
    [ref(givens[4]), ref(leg), ref(givens[2])],
    [length('C', 'D', '2')],
  );
  const payload = candidate([...givens, leg, hypotenuse]);
  // This fixture explicitly admits its exact stated facts; geometric calculations use real rules.
  const admit = {
    ...source(),
    check: (
      snapshot: Parameters<typeof metricPythagoras.check>[0],
      binding: Parameters<typeof metricPythagoras.check>[1],
      premises: readonly Claim[],
    ) => {
      if (binding.kind !== 'source.admit' || premises.length) return null;
      const given = snapshot.sources[binding.source];
      return given ? { outputs: [given.claim], introduces: [] } : null;
    },
  };
  const rules = [admit, metricPythagorasLeg, metricPythagoras];
  const checked = replay(snapshot, payload.candidate, payload.store, rules, {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT });
  if (!checked.ok) throw Error(checked.error);
  const proof = checked.proof;
  const plan = buildRenderPlan(snapshot, proof, rules);
  const block = plan.blocks.find((item) => item.applications.some((app) => app.id === leg.id))!;
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: () => {
      throw Error('No plane in this derivation');
    },
    planeRef: () => {
      throw Error('No plane in this derivation');
    },
    forApplication: () => {
      throw Error('No grouping in this derivation');
    },
  };
  const fragment = createMathTemplate(snapshot, proof).renderApplication(
    proof.applications.find((app) => app.id === leg.id)!,
    { block, naming },
  )!;
  expect(fragment.lines).toEqual(['AC^{2}=BC^{2}-AB^{2}', 'AC^{2}=2-1=1']);
  expect(proof.quality?.arithmetic).toMatchObject({ operations: 6, unknown: [] });
});
