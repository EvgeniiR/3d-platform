import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { v3int } from '../../math/vec3';
import { application, candidate, fixed, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { applicationCost } from '../claim/policy';
import { replay } from '../claim/replay';
import { holds } from '../claim/truth';
import type { Claim, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { incidenceDefinition } from './pilotIncidence';
import { positionNativeOutside } from './positions';
import { incidenceConvexTriangle, incidenceNoncollinearPlane } from './incidenceSeparation';

const binding = { kind: 'incidence.noncollinear-plane', triangle: ['P', 'Q', 'R'], plane: 'base' } as const;
const premises: readonly Claim[] = [
  { kind: 'in-plane', point: 'P', plane: 'base' },
  { kind: 'in-plane', point: 'Q', plane: 'base' },
  { kind: 'not-in-plane', point: 'R', plane: 'base' },
];
/** Fixed realizations isolate the theorem; they do not authorize new native source facts. */
function fixture(rotated = false) {
  const positions = { P: [0, 0, 0], Q: [2, 0, 0], R: [1, 1, 2], X: [0, 1, 0], Z: [0, 0, 0] };
  return freezeSnapshot({
    points: Object.fromEntries(
      Object.entries(positions).map(([id, [x, y, z]]) => [
        id,
        rotated
          ? { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int(z + 3, x - 2, y + 4) } }
          : fixed(x, y, z),
      ]),
    ),
    planes: { base: { triple: ['P', 'Q', 'X'] }, invalid: { triple: ['P', 'Z', 'Q'] } },
    sources: {},
    reservedNames: [],
  });
}

describe('noncollinearity from actual plane separation', () => {
  it.each([false, true])('checks the ordered separation hypotheses, including rotated realization=%s', (rotated) => {
    const s = fixture(rotated),
      result = incidenceNoncollinearPlane.check(s, binding, premises);
    expect(result).toEqual({ outputs: [{ kind: 'noncollinear', triangle: binding.triangle }], introduces: [] });
    premises.forEach((claim) => expect(holds(s, claim)).toBe(true));
    expect(
      applicationCost(incidenceNoncollinearPlane, result!, { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false }),
    ).toBe(0);
    for (let i = 0; i < premises.length; i++)
      expect(
        incidenceNoncollinearPlane.check(
          s,
          binding,
          premises.filter((_, j) => i !== j),
        ),
      ).toBeNull();
    expect(incidenceNoncollinearPlane.check(s, binding, [premises[1], premises[0], premises[2]])).toBeNull();
    expect(
      incidenceNoncollinearPlane.check(s, { ...binding, triangle: ['Q', 'P', 'R'] }, [premises[1], premises[0], premises[2]]),
    ).not.toBeNull();
    expect(incidenceNoncollinearPlane.check(s, binding, [...premises, { kind: 'in-plane', point: 'X', plane: 'base' }])).toBeNull();
    expect(
      incidenceNoncollinearPlane.check(s, binding, [...premises.slice(0, 2), { kind: 'noncollinear', triangle: binding.triangle }]),
    ).toBeNull();
  });
  it('rejects coincident carriers, invalid planes and false exclusion evidence', () => {
    const s = fixture();
    for (const triangle of [
      ['P', 'P', 'R'],
      ['P', 'Z', 'R'],
      ['P', 'Q', 'X'],
    ] as const) {
      const b = { ...binding, triangle };
      expect(
        incidenceNoncollinearPlane.check(s, b, [
          { kind: 'in-plane', point: triangle[0], plane: 'base' },
          { kind: 'in-plane', point: triangle[1], plane: 'base' },
          { kind: 'not-in-plane', point: triangle[2], plane: 'base' },
        ]),
      ).toBeNull();
    }
    for (const plane of ['missing', 'invalid'])
      expect(
        incidenceNoncollinearPlane.check(
          s,
          { ...binding, plane },
          premises.map((c) => ({ ...c, plane }) as Claim),
        ),
      ).toBeNull();
    expect(
      incidenceNoncollinearPlane.check(s, binding, [...premises.slice(0, 2), { kind: 'not-in-plane', point: 'R', plane: 'missing' }]),
    ).toBeNull();
  });
  it('charges indexed membership joins and uses triangle hints only to bound proposals', () => {
    const snapshot = fixture(),
      facts = premises.map((claim) => ({ claim, key: factKey(claim) }));
    let charges = 0;
    const proposed = [
      ...incidenceNoncollinearPlane.propose({
        snapshot,
        facts,
        requestedTriangles: [['R', 'P', 'Q']],
        spend: () => {
          charges++;
          return true;
        },
      }),
    ];
    expect(proposed).toEqual([
      { binding, premises: premises.map(factKey) },
      { binding: { ...binding, triangle: ['Q', 'P', 'R'] }, premises: [premises[1], premises[0], premises[2]].map(factKey) },
    ]);
    expect(charges).toBeGreaterThan(facts.length);
    proposed.forEach((p) =>
      expect(
        incidenceNoncollinearPlane.check(
          snapshot,
          p.binding,
          p.premises.map((key) => facts.find((f) => f.key === key)!.claim),
        ),
      ).not.toBeNull(),
    );
    expect([...incidenceNoncollinearPlane.propose({ snapshot, facts, requestedTriangles: [['P', 'Q', 'X']], spend: () => true })]).toEqual(
      [],
    );
    let stopped = 0;
    expect([...incidenceNoncollinearPlane.propose({ snapshot, facts, spend: () => ++stopped < 2 })]).toEqual([]);
    expect(stopped).toBe(2);
    expect([...incidenceNoncollinearPlane.propose({ snapshot, facts: facts.slice(0, 2), spend: () => true })]).toEqual([]);
  });
  it('publicly replays the native pyramid diagonal triangle without any area premise', () => {
    const snapshot = createFigureSnapshot(
      templateScene('pyramid', { n: '4', a: '6', h: '6' }),
      [],
      { side: { triple: ['S', 'A', 'B'] } },
      {},
    )!;
    const memberships = ['S', 'A'].map((point) => {
      const b: RuleBinding = { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'side' } };
      return application(snapshot, b, [], incidenceDefinition.check(snapshot, b, [])!.outputs);
    });
    const outsideBinding: RuleBinding = { kind: 'position.native-outside', point: 'C', plane: 'side', face: ['S', 'A', 'B'] };
    const outside = application(snapshot, outsideBinding, [], positionNativeOutside.check(snapshot, outsideBinding, [])!.outputs);
    const b: RuleBinding = { kind: 'incidence.noncollinear-plane', triangle: ['S', 'A', 'C'], plane: 'side' };
    const parents = [...memberships, outside],
      result = incidenceNoncollinearPlane.check(
        snapshot,
        b,
        parents.map((a) => a.outputs[0]),
      )!;
    const root = application(
        snapshot,
        b,
        parents.map((a) => ref(a)),
        result.outputs,
      ),
      graph = candidate([...parents, root]);
    const answer = replay(
      snapshot,
      graph.candidate,
      graph.store,
      [incidenceDefinition, positionNativeOutside, incidenceNoncollinearPlane],
      {},
      FIGURE_AUTHORITY,
      { context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false } },
    );
    if (!answer.ok) throw Error(answer.error);
    expect(answer.proof.applications).toHaveLength(4);
    expect(answer.proof.applications.flatMap((a) => a.outputs).some((c) => c.kind === 'triangle-area-sq')).toBe(false);
    expect(root.outputs).toEqual([{ kind: 'noncollinear', triangle: ['S', 'A', 'C'] }]);
    const convexBinding = { kind: 'incidence.convex-triangle', triangle: ['C', 'S', 'A'] } as const;
    const convex = application(
      snapshot,
      convexBinding,
      [ref(root)],
      incidenceConvexTriangle.check(snapshot, convexBinding, root.outputs)!.outputs,
    );
    const extended = candidate([...parents, root, convex]);
    const convexProof = replay(
      snapshot,
      extended.candidate,
      extended.store,
      [incidenceDefinition, positionNativeOutside, incidenceNoncollinearPlane, incidenceConvexTriangle],
      {},
      FIGURE_AUTHORITY,
      { context: { method: 'synthetic', chapter: 'polyhedra', allowBeyondSyllabus: false } },
    );
    expect(convexProof.ok, convexProof.ok ? '' : convexProof.error).toBe(true);
    expect(convex.outputs).toEqual([{ kind: 'convex-polygon', cycle: convexBinding.triangle }]);
  });
});

it('requires actual noncollinearity and retains a requested triangle orientation', () => {
  const snapshot = fixture(),
    input: Claim = { kind: 'noncollinear', triangle: ['Q', 'R', 'P'] };
  const binding = { kind: 'incidence.convex-triangle', triangle: ['P', 'Q', 'R'] } as const;
  const result = incidenceConvexTriangle.check(snapshot, binding, [input]);
  expect(result).toEqual({ outputs: [{ kind: 'convex-polygon', cycle: binding.triangle }], introduces: [] });
  expect(
    applicationCost(incidenceConvexTriangle, result!, { method: 'synthetic', chapter: 'foundations', allowBeyondSyllabus: false }),
  ).toBe(0);
  expect(incidenceConvexTriangle.check(snapshot, binding, [])).toBeNull();
  expect(incidenceConvexTriangle.check(snapshot, binding, [input, input])).toBeNull();
  for (const triangle of [
    ['P', 'P', 'R'],
    ['P', 'Z', 'Q'],
  ] as const)
    expect(incidenceConvexTriangle.check(snapshot, { ...binding, triangle }, [{ kind: 'noncollinear', triangle }])).toBeNull();
  const facts = [{ claim: input, key: factKey(input) }];
  let charges = 0;
  expect([
    ...incidenceConvexTriangle.propose({
      snapshot,
      facts,
      requestedBindings: [binding],
      spend: () => {
        charges++;
        return true;
      },
    }),
  ]).toEqual([{ binding, premises: [factKey(input)] }]);
  expect(charges).toBeGreaterThan(1);
  expect([...incidenceConvexTriangle.propose({ snapshot, facts, requestedBindings: [binding], spend: () => false })]).toEqual([]);
  expect([...incidenceConvexTriangle.propose({ snapshot, facts: [], requestedBindings: [binding], spend: () => true })]).toEqual([]);
  expect([...incidenceConvexTriangle.propose({ snapshot, facts, spend: () => true })]).toEqual([
    { binding: { ...binding, triangle: input.triangle }, premises: [factKey(input)] },
  ]);
});
