import { expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { application, candidate } from '../claim/core.testSupport';
import { auxiliaryId } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import type { RuleBinding, RuleSpec } from '../claim/types';
import { bindSourceDeclarationPlanes, definitionBox, definitionPrism, sourceDeclarationPlanes } from './definitionBoxPrism';
import { definitionOctahedron } from './definitionOctahedron';
import { definitionRegularBase } from './definitionRegular';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { MetricSpine } from '../planning/metricDemands';
import { Plan } from '../planning/demands';

const profiles = [
  ['cube', definitionBox, { kind: 'definition.box', source: 'figure' }],
  ['prism', definitionPrism, { kind: 'definition.prism', source: 'figure' }],
  ['prism', definitionRegularBase, { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] }],
  ['octahedron', definitionOctahedron, { kind: 'definition.octahedron', source: 'figure' }],
] as const;

it.each(profiles)(
  'keeps %s carrier roles finite across later plane activation and replays the complete old bundle',
  (shape, rule, legacy) => {
    const scene = templateScene(shape, { n: '4', a: '6', h: '4' }),
      initial = createFigureSnapshot(scene, [], {}, {}, 'definition-arena-v1')!,
      expanded = createFigureSnapshot(scene, [], { later: { triple: ['A', 'B', 'C'] } }, {}, 'definition-arena-v1')!,
      binding = { ...legacy, planes: sourceDeclarationPlanes(initial) } as RuleBinding,
      original = rule.check(initial, binding as never, [])!;
    expect(original).not.toBeNull();
    expect(rule.check(expanded, binding as never, [])).toEqual(original);
    const current = rule.check(expanded, { ...binding, planes: sourceDeclarationPlanes(expanded) } as never, [])!;
    expect(current.outputs.some((claim) => 'plane' in claim && claim.plane === 'later')).toBe(true);
    expect(current.outputs.length).toBeGreaterThan(original.outputs.length);
    // Stored old bindings keep their historical snapshot-wide meaning; current proposers always bind roles explicitly.
    expect(rule.check(expanded, legacy as never, [])!.outputs).toEqual(current.outputs);
    const rebound = application(expanded, binding, [], original.outputs, [], rule.revision),
      graph = candidate([rebound]);
    expect(
      replay(expanded, graph.candidate, graph.store, [rule as RuleSpec], undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
    if (rule.revision > 1) {
      // An argument saved under an earlier revision of a revised rule does not replay under the current one.
      const saved = candidate([application(expanded, binding, [], original.outputs, [], 1)]);
      expect(
        replay(expanded, saved.candidate, saved.store, [rule as RuleSpec], undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT })
          .ok,
      ).toBe(false);
    }
    const missing = application(expanded, binding, [], original.outputs.slice(1), [], rule.revision),
      incomplete = candidate([missing]);
    expect(
      replay(expanded, incomplete.candidate, incomplete.store, [rule as RuleSpec], undefined, FIGURE_AUTHORITY, {
        context: PILOT_PROOF_CONTEXT,
      }).ok,
    ).toBe(false);
    for (const planes of [['missing'], ['later', 'later']]) expect(rule.check(expanded, { ...binding, planes } as never, [])).toBeNull();
    const proposals = [...rule.propose({ snapshot: expanded, facts: [], spend: () => true })];
    expect(proposals.length).toBeGreaterThan(0);
    expect(proposals.every((proposal) => 'planes' in proposal.binding && proposal.binding.planes?.includes('later'))).toBe(true);
  },
);

it('does not name a generated carrier in a zero-premise native source application', () => {
  const scene = templateScene('cube', { a: '6' }),
    definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    midpoint = auxiliaryId(definition),
    snapshot = createFigureSnapshot(
      scene,
      [],
      {
        native: { triple: ['A', 'B', 'C'] },
        generated: { triple: ['A', 'C', midpoint] },
      },
      { [midpoint]: { origin: 'auxiliary', definition } },
      'definition-arena-v1',
    )!;
  expect(sourceDeclarationPlanes(snapshot)).toEqual(['native']);
  const binding = { kind: 'definition.box' as const, source: 'figure' as const, planes: sourceDeclarationPlanes(snapshot) },
    checked = definitionBox.check(snapshot, binding, [])!,
    app = application(snapshot, binding, [], checked.outputs),
    graph = candidate([app]);
  expect(
    replay(snapshot, graph.candidate, graph.store, [definitionBox], undefined, FIGURE_AUTHORITY, { context: PILOT_PROOF_CONTEXT }).ok,
  ).toBe(true);
});

it('keeps checked drawing cost independent of unused source declaration carriers', () => {
  const scene = templateScene('cube', { a: '6' });
  const snapshot = createFigureSnapshot(scene, [], { diagonal: { triple: ['A', 'C', 'C1'] } }, {})!;
  const measure = (planes: readonly string[]) => {
    const binding = { kind: 'definition.box', source: 'figure', planes } as const;
    const checked = definitionBox.check(snapshot, binding, [])!;
    const app = application(snapshot, binding, [], checked.outputs);
    const graph = candidate([app]);
    const result = replay(snapshot, graph.candidate, graph.store, [definitionBox], undefined, FIGURE_AUTHORITY, {
      context: PILOT_PROOF_CONTEXT,
    });
    if (!result.ok) throw Error('Expected the native source fact to replay');
    return result.proof.quality;
  };

  const minimal = measure([]);
  expect(minimal).toMatchObject({ auxiliaryPlanes: 0, drawingComplexity: 0, cost: 0 });
  expect(sourceDeclarationPlanes(snapshot)).toEqual(['diagonal']);
  expect(measure(sourceDeclarationPlanes(snapshot))).toEqual(minimal);
});

it('binds finite producer requests at issuance and preserves an explicitly chosen carrier set', () => {
  const initial = createFigureSnapshot(templateScene('cube', { a: '6' }), [], {}, {})!,
    spine = new MetricSpine(initial);
  spine.planes.later = { triple: ['A', 'B', 'C'] };
  const requests = spine.finish('finite-source-roles')!.demands.filter(({ binding }) => binding.kind === 'definition.box');
  expect(requests).toHaveLength(1);
  expect(requests[0].binding).toMatchObject({ planes: ['later'] });
  const plan = new Plan(spine.snapshot);
  plan.add({ kind: 'definition.box', source: 'figure' });
  expect(plan.requests.find(({ binding }) => binding.kind === 'definition.box')!.binding).toMatchObject({ planes: ['later'] });
  const chosen = { kind: 'definition.box' as const, source: 'figure' as const, planes: [] };
  expect(bindSourceDeclarationPlanes(spine.snapshot, chosen)).toBe(chosen);
  expect(definitionBox.check(spine.snapshot, chosen, [])).toEqual(definitionBox.check(initial, chosen, []));
});
