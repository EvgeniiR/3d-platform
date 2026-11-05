import { expect, it } from 'vitest';
import { planeId, stableKey } from '../claim/identity';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
import { proofContext } from '../claim/policy';
import type { BackwardObligation, BackwardView, ClaimPattern, PlaneRecord, RuleRegistry, Triple } from '../claim/types';
import { ANGLE_RULES } from '../angles/registry';
import { FIGURE_AUTHORITY, createFigureSnapshot } from '../rules/figureSources';
import { incrementalGeometryFixtures } from './incrementalGeometryFixtures.testSupport';
import { declareMetricSourcePlanes } from './structure/metricSourceCapabilities';
import { ordinaryConstructorFrame } from './ordinaryConstructorFrame';
import { createIncrementalSearch } from './incrementalSearch';
import { modelScreen } from './modelScreen';

// The cube fixture has edge 6, A = (0,0,0); the planes are (A,B,C1) and (A,B1,D).
const fixture = incrementalGeometryFixtures[1];
const input = fixture.input();
const first = input.slots.plane1.map(({ id }) => id) as unknown as Triple;
const second = input.slots.plane2.map(({ id }) => id) as unknown as Triple;
const planes: Record<string, PlaneRecord> = { [planeId(first)]: { triple: first }, [planeId(second)]: { triple: second } };
const snapshot = ordinaryConstructorFrame(
  declareMetricSourcePlanes(createFigureSnapshot(input.scene!, [...first, ...second], planes, {})!),
)!;
const context = proofContext({ chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false });
const plane = planeId(first);

const orthogonal = (a: [string, string], b: [string, string]): ClaimPattern => ({ kind: 'orthogonal-directions', first: a, second: b });
const parallel = (a: [string, string], b: [string, string]): ClaimPattern => ({ kind: 'parallel-directions', first: a, second: b });

it('refutes a ground relation that is false in the exact model and keeps a true one', () => {
  const screen = modelScreen(snapshot);
  expect(screen.refutes(orthogonal(['A', 'B'], ['A', 'D']))).toBe(false);
  expect(screen.refutes(orthogonal(['A', 'B'], ['A', 'C']))).toBe(true);
  expect(screen.refutes(parallel(['A', 'B'], ['D', 'C']))).toBe(false);
  expect(screen.refutes(parallel(['A', 'B'], ['A', 'D']))).toBe(true);
  expect(screen.refutes({ kind: 'in-plane', point: 'D1', plane })).toBe(false);
  expect(screen.refutes({ kind: 'in-plane', point: 'C', plane })).toBe(true);
  expect(screen.refutes({ kind: 'line-perp-plane', line: ['A', 'D'], plane })).toBe(true);
});

it('never screens a demand that mentions an undefined object or asks for a value', () => {
  const screen = modelScreen(snapshot);
  expect(screen.refutes(orthogonal(['A', 'Z'], ['A', 'D']))).toBe(false);
  expect(screen.refutes({ kind: 'in-plane', point: 'C', plane: 'plane:missing' })).toBe(false);
  expect(screen.refutes({ kind: 'length-sq', segment: ['A', 'B'] })).toBe(false);
  expect(screen.refutes({ kind: 'angle', target: { kind: 'lines', first: ['A', 'B'], second: ['A', 'D'] } })).toBe(false);
});

it('evaluates each demand once per snapshot and screens nothing when the allowance is spent', () => {
  let charged = 0;
  const demand = orthogonal(['A', 'B'], ['B', 'C1']);
  const metered = modelScreen(snapshot, () => ((charged += 1), true));
  const verdict = metered.refutes(demand);
  expect(modelScreen(snapshot, () => ((charged += 1), true)).refutes(demand)).toBe(verdict);
  expect(charged).toBe(1);
  expect(modelScreen(snapshot, () => false).refutes(orthogonal(['A', 'C'], ['B', 'D']))).toBe(false);
});

function search(roots: ClaimPattern[], registry: RuleRegistry = ANGLE_RULES) {
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, FIGURE_AUTHORITY, undefined, []);
  return createIncrementalSearch({ workspace, authority: FIGURE_AUTHORITY, context, registry, roots });
}

it('does not open a root goal that the model refutes and counts it', () => {
  const refuted = search([parallel(['A', 'B'], ['A', 'D'])]);
  expect(refuted.diagnostics()).toMatchObject({ goals: 0, prunedGoals: 1 });
  const kept = search([parallel(['A', 'B'], ['D', 'C'])]);
  expect(kept.diagnostics()).toMatchObject({ goals: 1, prunedGoals: 0 });
});

it('drops an offered obligation row whose ground premise is false in the model and keeps one that is true', () => {
  const root: ClaimPattern = { kind: 'length-sq', segment: ['A', 'C1'] };
  const falsePremise = orthogonal(['A', 'B'], ['A', 'C']),
    truePremise = orthogonal(['A', 'B'], ['A', 'D']);
  const screen = modelScreen(snapshot);
  expect(screen.refutes(falsePremise)).toBe(true);
  expect(screen.refutes(truePremise)).toBe(false);
  // A rival proposer offers the two rows next to the genuine ones, with the binding of a row the rule itself offers.
  const carrier = ANGLE_RULES.find((rule) => rule.id === 'metric.pythagoras' && rule.backward)!;
  expect(carrier).toBeDefined();
  const offered: BackwardObligation[] = [];
  const registry: RuleRegistry = ANGLE_RULES.map((rule) =>
    rule !== carrier
      ? rule
      : {
          ...rule,
          *backward(view: BackwardView) {
            let sample: BackwardObligation | undefined;
            for (const obligation of rule.backward!(view)) {
              sample ??= obligation;
              yield obligation;
            }
            if (!sample) return;
            for (const premise of [falsePremise, truePremise]) {
              const row = { ...sample, premises: [premise] };
              offered.push(row);
              yield row;
            }
          },
        },
  );
  const run = search([root], registry);
  let diagnostic = run.diagnostics();
  while (diagnostic.state === 'running') diagnostic = run.resume(64);
  expect(offered.length).toBeGreaterThan(0);
  const premises = run.obligations().flatMap(({ obligation }) => obligation.premises.map((premise) => stableKey(premise)));
  expect(premises).toContain(stableKey(truePremise));
  expect(premises).not.toContain(stableKey(falsePremise));
  expect(diagnostic.prunedRows).toBeGreaterThan(0);
  for (const { obligation } of run.obligations()) for (const premise of obligation.premises) expect(screen.refutes(premise)).toBe(false);
});
