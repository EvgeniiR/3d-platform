import { describe, expect, it } from 'vitest';
import { auxiliaryId, factKey, freezeSnapshot } from '../claim/identity';
import { application, candidate, ref } from '../claim/core.testSupport';
import { replay } from '../claim/replay';
import { constructionMidpoint } from './pilotSquarePyramid';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, Cycle, PointDefinition, PointRecord, ProofSnapshot, RuleBinding, RuleSpec } from '../claim/types';
import { parseExact as q } from '../../math/parse';
import { RAD_ONE, radEq, radMul, radSub } from '../../math/rad';
import { v3, vScale } from '../../math/vec3';
import { line, orthogonal } from './pilotIncidence';
import { constructionDivision, equilateralMedianAngle, regularCentre, regularRadius, regularSideAltitude } from './regularMetric';
import { fragmentFixture } from '../templates/dihedralRealization.testSupport';

function fixture(n: number, scale: string, rotation = 0, sign = 1) {
  const coords =
    n === 3
      ? [
          ['0', '0'],
          ['1', '0'],
          ['1/2', 'sqrt(3)/2'],
        ]
      : n === 4
        ? [
            ['0', '0'],
            ['1', '0'],
            ['1', '1'],
            ['0', '1'],
          ]
        : [
            ['0', '0'],
            ['1', '0'],
            ['3/2', 'sqrt(3)/2'],
            ['1', 'sqrt(3)'],
            ['0', 'sqrt(3)'],
            ['-1/2', 'sqrt(3)/2'],
          ];
  const points: Record<string, PointRecord> = Object.fromEntries(
    coords.map(([x, y], at) => [
      String(at),
      {
        origin: 'given',
        definition: { kind: 'fixed', position: vScale(v3(q(x), q(y), q('0')), q(scale)) },
      },
    ]),
  );
  const cycle: Cycle = Array.from({ length: n }, (_, at) => String((rotation + sign * at + n) % n));
  const add = (definition: PointDefinition) => {
    const id = auxiliaryId(definition);
    points[id] = { origin: 'auxiliary', definition };
    return id;
  };
  const midpoint = add({ kind: 'midpoint', a: cycle[1], b: cycle[2] });
  const centre =
    n === 3 ? add({ kind: 'division', a: cycle[0], b: midpoint, t: q('2/3') }) : add({ kind: 'midpoint', a: cycle[0], b: cycle[n / 2] });
  const sideMidpoint = add({ kind: 'midpoint', a: cycle[0], b: cycle[1] });
  const snapshot = () => freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
  return { points, cycle, centre, midpoint, sideMidpoint, snapshot, add, square: radMul(q(scale), q(scale)) };
}
function checked(rule: RuleSpec, snapshot: ProofSnapshot, binding: RuleBinding, premises: readonly Claim[]) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  for (const claim of result!.outputs) expect(holds(snapshot, claim), binding.kind).toBe(true);
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
      `${binding.kind} removed ${at}`,
    ).toBeNull();
  return result!.outputs;
}
const div = (point: string, a: string, b: string, t: string): Claim => ({ kind: 'division', point, a, b, t: q(t) });

describe('regular polygon metric rules', () => {
  it('bisects a sixty-degree angle only from an equilateral triangle and the midpoint of its opposite side', () => {
    for (let rotation = 0; rotation < 3; rotation++) {
      const f = fixture(3, 'sqrt(2)', rotation);
      const [at, side, other] = f.cycle;
      const regular: Claim = { kind: 'regular-polygon', cycle: f.cycle };
      const binding = { kind: 'angle.equilateral-median', at, side, other, midpoint: f.midpoint } as const;
      for (const [a, b] of [
        [side, other],
        [other, side],
      ]) {
        const [angle] = checked(equilateralMedianAngle, f.snapshot(), binding, [regular, div(f.midpoint, a, b, '1/2')]);
        expect(angle).toMatchObject({
          kind: 'angle',
          target: { kind: 'rays', at, first: side, second: f.midpoint },
          value: { cosSign: 1, cosSquared: q('3/4') },
        });
        expect(equilateralMedianAngle.check(f.snapshot(), binding, [regular, div(f.midpoint, a, b, '1/3')])).toBeNull();
        expect(equilateralMedianAngle.check(f.snapshot(), binding, [regular, div(f.midpoint, at, b, '1/2')])).toBeNull();
      }
    }
  });

  it('derives centres and both radii over positive rational/radical scales and every cycle symmetry', () => {
    for (const n of [3, 4, 6])
      for (const scale of ['1/7', '1', '11/3', 'sqrt(2)', '1+sqrt(3)'])
        for (let rotation = 0; rotation < n; rotation++)
          for (const sign of [1, -1]) {
            const f = fixture(n, scale, rotation, sign),
              [a, b, c] = f.cycle;
            const regular: Claim = { kind: 'regular-polygon', cycle: f.cycle };
            const chain =
              n === 3 ? [div(f.midpoint, b, c, '1/2'), div(f.centre, a, f.midpoint, '2/3')] : [div(f.centre, a, f.cycle[n / 2], '1/2')];
            const [centre] = checked(
              regularCentre,
              f.snapshot(),
              { kind: 'regular.centre', cycle: f.cycle, centre: f.centre, ...(n === 3 ? { medianMidpoint: f.midpoint } : {}) },
              [regular, ...chain],
            );
            const midpoint = div(f.sideMidpoint, a, b, '1/2');
            const side: Claim = { kind: 'length-sq', segment: line(a, b), value: f.square };
            for (const vertex of f.cycle) {
              const out = checked(
                regularRadius,
                f.snapshot(),
                { kind: 'regular.radius', cycle: f.cycle, centre: f.centre, vertex, sideMidpoint: f.sideMidpoint },
                [regular, centre, midpoint, side],
              );
              expect(out[0].kind).toBe('length-sq');
              if (out[0].kind === 'length-sq')
                expect(radEq(out[0].value, radMul(f.square, q(n === 3 ? '1/3' : n === 4 ? '1/2' : '1')))).toBe(true);
              expect(factKey(out[1])).toBe(factKey(orthogonal(line(f.centre, f.sideMidpoint), line(a, b))));
            }
            const reversed = chain.map((claim) =>
              claim.kind === 'division' ? { ...claim, a: claim.b, b: claim.a, t: radSub(RAD_ONE, claim.t) } : claim,
            );
            checked(
              regularCentre,
              f.snapshot(),
              { kind: 'regular.centre', cycle: f.cycle, centre: f.centre, ...(n === 3 ? { medianMidpoint: f.midpoint } : {}) },
              [regular, ...reversed],
            );
          }
  });
  it('accepts every triangular median without rotating the registered cycle', () => {
    const f = fixture(3, 'sqrt(2)');
    for (let at = 0; at < 3; at++) {
      const a = f.cycle[at],
        b = f.cycle[(at + 1) % 3],
        c = f.cycle[(at + 2) % 3];
      const midpoint = f.add({ kind: 'midpoint', a: b, b: c });
      const centre = f.add({ kind: 'division', a, b: midpoint, t: q('2/3') });
      const binding: RuleBinding = { kind: 'regular.centre', cycle: f.cycle, centre, medianMidpoint: midpoint };
      checked(regularCentre, f.snapshot(), binding, [
        { kind: 'regular-polygon', cycle: f.cycle },
        div(midpoint, b, c, '1/2'),
        div(centre, a, midpoint, '2/3'),
      ]);
      checked(regularCentre, f.snapshot(), binding, [
        { kind: 'regular-polygon', cycle: f.cycle },
        div(midpoint, c, b, '1/2'),
        div(centre, midpoint, a, '1/3'),
      ]);
    }
  });
  it('requires the triangular 2:1 median chain even when a fixed point occupies the centre', () => {
    const f = fixture(3, '2');
    const snapshot = f.snapshot();
    const point = resolvePoint(snapshot, f.centre)!;
    const fixed = freezeSnapshot({
      ...snapshot,
      points: { ...snapshot.points, O: { origin: 'given', definition: { kind: 'fixed', position: point } } },
    });
    expect(
      regularCentre.check(fixed, { kind: 'regular.centre', cycle: f.cycle, centre: 'O', medianMidpoint: f.midpoint }, [
        { kind: 'regular-polygon', cycle: f.cycle },
        div(f.midpoint, f.cycle[1], f.cycle[2], '1/2'),
      ]),
    ).toBeNull();
  });
  it('proves regular triangle, square and hexagon side altitudes including external feet', () => {
    for (const n of [3, 4, 6])
      for (const scale of ['1/3', '7', 'sqrt(2)', '1+sqrt(3)'])
        for (let rotation = 0; rotation < n; rotation++)
          for (const sign of [1, -1]) {
            const f = fixture(n, scale, rotation, sign);
            const [a, b] = f.cycle,
              side = line(a, b);
            for (let offset = 2; offset < n; offset++) {
              const t = n === 3 ? '1/2' : n === 4 ? (offset === 2 ? '1' : '0') : ['0', '0', '3/2', '1', '0', '-1/2'][offset];
              const endpoint = t === '0' ? a : t === '1' ? b : null;
              const foot = endpoint ?? f.add({ kind: 'division', a, b, t: q(t) });
              checked(
                regularSideAltitude,
                f.snapshot(),
                { kind: 'regular.side-altitude', cycle: f.cycle, vertex: f.cycle[offset], side, foot },
                [
                  { kind: 'regular-polygon', cycle: f.cycle },
                  ...(endpoint ? [] : [div(foot, a, b, t)]),
                  { kind: 'on-line', point: foot, line: side },
                  { kind: 'length-sq', segment: side, value: f.square },
                ],
              );
            }
          }
  });
  it('introduces finite signed division definitions only after their auxiliary parents are established', () => {
    for (const t of ['-2', '-1/2', '0', '1/3', '1', '7/2']) {
      const f = fixture(3, 'sqrt(2)');
      const point = f.add({ kind: 'division', a: f.cycle[0], b: f.midpoint, t: q(t) });
      const binding: RuleBinding = { kind: 'construction.division', point, a: f.cycle[0], b: f.midpoint, t: q(t) };
      const out = checked(constructionDivision, f.snapshot(), binding, [div(f.midpoint, f.cycle[1], f.cycle[2], '1/2')]);
      expect(out[0].kind).toBe('division');
      expect(
        constructionDivision.check(f.snapshot(), { ...binding, t: q('9') }, [div(f.midpoint, f.cycle[1], f.cycle[2], '1/2')]),
      ).toBeNull();
    }
    const f = fixture(3, 'sqrt(2)');
    const definition = { kind: 'division', a: f.cycle[0], b: f.midpoint, t: q('sqrt(2)') } as const;
    const point = f.add(definition);
    expect(
      constructionDivision.check(f.snapshot(), { ...definition, kind: 'construction.division', point }, [
        div(f.midpoint, f.cycle[1], f.cycle[2], '1/2'),
      ]),
    ).toBeNull();
  });
  it('independently replays centre/radius provenance through both point introductions', () => {
    const f = fixture(3, 'sqrt(2)'),
      [a, b, c] = f.cycle;
    const regular: Claim = { kind: 'regular-polygon', cycle: f.cycle };
    const edge: Claim = { kind: 'length-sq', segment: line(a, b), value: f.square };
    const snapshot = freezeSnapshot({
      ...f.snapshot(),
      sources: {
        regular: { claim: regular, origin: { kind: 'template', clause: 'test-regularity' } },
        edge: { claim: edge, origin: { kind: 'template', clause: 'test-stated-side' } },
      },
    });
    const sourceRule: RuleSpec = {
      id: 'source.admit',
      revision: 1,
      cost: 0,
      family: 'definition',
      chapter: 'foundations',
      print: 'inline',
      *propose() {},
      check(actual, binding, premises) {
        if (binding.kind !== 'source.admit' || premises.length || !actual.sources[binding.source]) return null;
        return { outputs: [actual.sources[binding.source].claim], introduces: [] };
      },
    };
    const source = application(snapshot, { kind: 'source.admit', source: 'regular' }, [], [regular]);
    const measuredSide = application(snapshot, { kind: 'source.admit', source: 'edge' }, [], [edge]);
    const midpointBinding: RuleBinding = { kind: 'construction.midpoint', point: f.midpoint, a: b, b: c };
    const midpointResult = constructionMidpoint.check(snapshot, midpointBinding, [])!;
    const midpoint = application(snapshot, midpointBinding, [], midpointResult.outputs, midpointResult.introduces);
    const divisionBinding: RuleBinding = { kind: 'construction.division', point: f.centre, a, b: f.midpoint, t: q('2/3') };
    const divisionResult = constructionDivision.check(snapshot, divisionBinding, midpoint.outputs)!;
    const division = application(snapshot, divisionBinding, [ref(midpoint)], divisionResult.outputs, divisionResult.introduces);
    const centreBinding: RuleBinding = { kind: 'regular.centre', cycle: f.cycle, centre: f.centre, medianMidpoint: f.midpoint };
    const centreResult = regularCentre.check(snapshot, centreBinding, [regular, ...midpoint.outputs, ...division.outputs])!;
    const centre = application(snapshot, centreBinding, [ref(source), ref(midpoint), ref(division)], centreResult.outputs);
    const radiusBinding: RuleBinding = { kind: 'regular.radius', cycle: f.cycle, centre: f.centre, vertex: a };
    const radiusResult = regularRadius.check(snapshot, radiusBinding, [regular, centre.outputs[0], edge])!;
    const radius = application(snapshot, radiusBinding, [ref(source), ref(centre), ref(measuredSide)], radiusResult.outputs);
    const submitted = candidate([source, measuredSide, midpoint, division, centre, radius]);
    const rules = [sourceRule, constructionMidpoint, constructionDivision, regularCentre, regularRadius];
    const authority = { validate: (actual: ProofSnapshot) => actual.id === snapshot.id };
    const options = {
      context: { chapter: 'perpendicularity' as const, method: 'synthetic' as const, allowBeyondSyllabus: false as const },
    };
    const replayed = replay(snapshot, submitted.candidate, submitted.store, rules, undefined, authority, options);
    expect(replayed.ok, replayed.ok ? '' : replayed.error).toBe(true);
    if (replayed.ok) expect(replayed.proof.cost).toBe(6);
    const missing = { ...submitted.candidate, applications: submitted.candidate.applications.filter((id) => id !== midpoint.id) };
    expect(replay(snapshot, missing, submitted.store, rules, undefined, authority, options).ok).toBe(false);
  });
  it('stops enumeration as soon as its charged proposal budget is exhausted', () => {
    const f = fixture(6, '2');
    const facts: Claim[] = [{ kind: 'regular-polygon', cycle: f.cycle }, div(f.centre, f.cycle[0], f.cycle[3], '1/2')];
    for (const rule of [constructionDivision, regularCentre, regularRadius, regularSideAltitude]) {
      let spent = 0;
      [
        ...rule.propose({
          snapshot: f.snapshot(),
          facts: facts.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => ++spent <= 1,
        }),
      ];
      expect(spent).toBeLessThanOrEqual(2);
    }
  });
});

it('opens native endpoint altitudes in every square and hexagon orientation without constructing a foot', () => {
  for (const n of [4, 6])
    for (const scale of ['1/3', '4', 'sqrt(2)'])
      for (let rotation = 0; rotation < n; rotation++)
        for (const direction of [1, -1]) {
          const f = fixture(n, scale, rotation, direction),
            snapshot = f.snapshot();
          const target = {
            kind: 'length-sq' as const,
            segment: n === 4 ? ([f.cycle[2], f.cycle[1]] as const) : ([f.cycle[0], f.cycle[2]] as const),
          };
          const rows = [
            ...regularSideAltitude.backward!({
              snapshot,
              goal: target,
              points: Object.keys(snapshot.points),
              facts: [{ kind: 'regular-polygon', cycle: f.cycle }],
              spend: () => true,
              early: true,
            }),
          ];
          expect(rows).toHaveLength(2);
          for (const row of rows) {
            expect(row.premises.map((claim) => claim.kind)).toEqual(['regular-polygon', 'on-line', 'length-sq']);
            const inputs = row.premises.map((claim) => (claim.kind === 'length-sq' ? { ...claim, value: f.square } : claim)) as Claim[];
            const result = regularSideAltitude.check(snapshot, row.binding, inputs)!;
            expect(result.outputs.map((claim) => claim.kind)).toEqual(['orthogonal-directions', 'length-sq']);
            expect(result.outputs[1]).toMatchObject({ kind: 'length-sq', value: radMul(f.square, q(n === 4 ? '1' : '3')) });
            expect(result.introduces).toEqual([]);
            for (let at = 0; at < inputs.length; at++)
              expect(
                regularSideAltitude.check(
                  snapshot,
                  row.binding,
                  inputs.filter((_claim, index) => index !== at),
                ),
              ).toBeNull();
            expect(regularSideAltitude.theorem!.outputs!(row.binding)!.map((claim) => claim.kind)).toEqual([
              'orthogonal-directions',
              'length-sq',
            ]);
            expect(fragmentFixture(snapshot, inputs, row.binding, regularSideAltitude, 1).proof.root.output).toBe(1);
          }
        }
});

it('subscribes the native altitude role only to a late checked regular-polygon given', async () => {
  const { incidenceDefinition } = await import('./pilotIncidence');
  const { createExtensibleInferenceWorkspace } = await import('../claim/inferenceWorkspace');
  const { createIncrementalSearch } = await import('../planning/incrementalSearch');
  const { liveFixtureSupports } = await import('../claim/ordinaryFixture.testSupport');
  const f = fixture(6, '4');
  const inputs: Claim[] = [
    { kind: 'length-sq', segment: ['2', '3'], value: f.square },
    ...f.cycle.flatMap((point, at): Claim[] => {
      const side = line(point, f.cycle[(at + 1) % 6]);
      return side.map((point) => ({ kind: 'on-line', point, line: side }));
    }),
    { kind: 'regular-polygon', cycle: f.cycle },
  ];
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(Object.entries(f.points).filter(([, record]) => record.origin === 'given')),
    planes: {},
    sources: Object.fromEntries(
      inputs.map((claim, at) => [`given:${at}`, { claim, origin: { kind: 'template' as const, clause: 'isolated-regular-worksheet' } }]),
    ),
    reservedNames: [],
  });
  // The source agenda delivers the literal regularity given after its checked numeric/incidence givens.
  const declared: RuleSpec = {
    id: 'source.admit',
    revision: 1,
    family: 'definition',
    chapter: 'foundations',
    cost: 0,
    print: 'inline',
    *propose() {},
    check(frame, binding, premises) {
      const claim = binding.kind === 'source.admit' ? frame.sources[binding.source]?.claim : undefined;
      return frame.id === snapshot.id && !premises.length && claim && holds(frame, claim) ? { outputs: [claim], introduces: [] } : null;
    },
  };
  const observations: boolean[] = [];
  const reading: RuleSpec = {
    ...regularSideAltitude,
    *backward(view) {
      observations.push((view.factsOfKind?.('regular-polygon') ?? view.facts ?? []).some((claim) => claim.kind === 'regular-polygon'));
      yield* regularSideAltitude.backward!(view);
    },
  };
  const registry = [declared, incidenceDefinition, reading],
    authority = { validate: (frame: ProofSnapshot) => frame.id === snapshot.id };
  const context = { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false } as const;
  const workspace = createExtensibleInferenceWorkspace(snapshot, context, registry, authority);
  const search = createIncrementalSearch({
    workspace,
    context,
    registry,
    authority,
    roots: [{ kind: 'length-sq', segment: ['0', '2'] }],
    *discover() {},
  });
  const drain = () => {
    while (search.state() === 'running') search.resume(16);
  };
  drain();
  expect(search.state()).toBe('closed');
  expect(observations).toContain(false);
  expect(observations).toContain(true);
  expect(search.roots()).toHaveLength(1);
  expect(workspace.facts[search.roots()[0]]).toMatchObject({ kind: 'length-sq', value: q('48') });
  const before = observations.length;
  expect(workspace.intern({ kind: 'incidence.definition', point: '0', carrier: { kind: 'line', line: ['0', '3'] } }, [])).not.toBeNull();
  search.observeCheckedFacts();
  drain();
  expect(observations).toHaveLength(before);
  const support = [...liveFixtureSupports(workspace, search.roots(), { depth: 16 })][0]!;
  const concrete = workspace.materialize(support);
  expect(replay(snapshot, concrete.candidate, concrete.store, registry, {}, authority, { context }).ok).toBe(true);
  expect(
    replay(
      snapshot,
      concrete.candidate,
      concrete.store,
      registry.filter((rule) => rule.id !== 'regular.side-altitude'),
      {},
      authority,
      { context },
    ).ok,
  ).toBe(false);
});
