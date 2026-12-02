import { describe, expect, it } from 'vitest';
import { radFromInt, radMul } from '../../math/rad';
import { v3 } from '../../math/vec3';
import { application, candidate, fixtureAuthority, fixed, graphRule, q, R, source, world, GOAL } from './core.testSupport';
import { factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { buildRenderPlan } from './render';
import { createReplaySession, replay } from './replay';
import { solveOrdinaryFixture } from './ordinaryFixture.testSupport';
import { holds } from './truth';
import type { Claim, Cycle, PointRecord, ProofContext, ReplayOptions, RuleBinding, RuleSpec } from './types';

const context = PILOT_PROOF_CONTEXT;
const binding: RuleBinding = { kind: 'metric.pythagoras-leg', at: 'A', a: 'B', b: 'C' };
const goalBinding: RuleBinding = { kind: 'distance.perpendicular', point: 'D', foot: 'A', plane: 'base' };

describe('expansion truth and semantic identities', () => {
  it('sweeps regular cycles, orientations and scales without accepting crossed or collapsed polygons', () => {
    const polygons = [
      [
        ['0', '0'],
        ['2', '0'],
        ['1', 'sqrt(3)'],
      ],
      [
        ['0', '0'],
        ['2', '0'],
        ['2', '2'],
        ['0', '2'],
      ],
      [
        ['2', '0'],
        ['1', 'sqrt(3)'],
        ['-1', 'sqrt(3)'],
        ['-2', '0'],
        ['-1', '-sqrt(3)'],
        ['1', '-sqrt(3)'],
      ],
    ];
    for (const vertices of polygons)
      for (const scale of [1, 2, 7]) {
        const points: Record<string, PointRecord> = Object.fromEntries(
          vertices.map(([x, y], i) => [
            String(i),
            {
              origin: 'given',
              definition: { kind: 'fixed', position: v3(radMul(q(x), radFromInt(scale)), radMul(q(y), radFromInt(scale)), q('0')) },
            },
          ]),
        );
        const n = vertices.length;
        const centre = n === 3 ? ['1', 'sqrt(3)/3'] : n === 4 ? ['1', '1'] : ['0', '0'];
        points.O = {
          origin: 'given',
          definition: {
            kind: 'fixed',
            position: v3(radMul(q(centre[0]), radFromInt(scale)), radMul(q(centre[1]), radFromInt(scale)), q('0')),
          },
        };
        const snapshot = freezeSnapshot({ points, planes: {}, sources: {}, reservedNames: [] });
        const cycle: Cycle = vertices.map((_, i) => String(i));
        const key = factKey({ kind: 'regular-polygon', cycle });
        for (const direction of [cycle, [...cycle].reverse()])
          for (let i = 0; i < n; i++) {
            const order = [...direction.slice(i), ...direction.slice(0, i)];
            expect(holds(snapshot, { kind: 'regular-polygon', cycle: order })).toBe(true);
            expect(holds(snapshot, { kind: 'polygon-centre', point: 'O', cycle: order })).toBe(true);
            expect(factKey({ kind: 'regular-polygon', cycle: order })).toBe(key);
          }
        expect(holds(snapshot, { kind: 'regular-polygon', cycle: [...cycle.slice(0, -1), cycle[0]] })).toBe(false);
        if (n > 3)
          expect(holds(snapshot, { kind: 'regular-polygon', cycle: [cycle[0], cycle[2], cycle[1], ...cycle.slice(3)] })).toBe(false);
      }
  });
  it('keeps directed equality oriented and checks projection, area and volume independently', () => {
    const { id: _id, ...data } = world();
    const snapshot = freezeSnapshot({ ...data, points: { ...data.points, E: fixed(1, 1, 0), F: fixed(0, 0, -1) } });
    const directed: Claim = { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['C', 'E'] };
    const reversed: Claim = { ...directed, first: ['B', 'A'], second: ['E', 'C'] };
    const wrong: Claim = { ...directed, second: ['E', 'C'] };
    expect(holds(snapshot, directed)).toBe(true);
    expect(holds(snapshot, reversed)).toBe(true);
    expect(holds(snapshot, wrong)).toBe(false);
    expect(factKey(directed)).toBe(factKey(reversed));
    expect(factKey(directed)).not.toBe(factKey(wrong));
    expect(holds(snapshot, { ...wrong, kind: 'parallel-directions' })).toBe(true);
    expect(holds(snapshot, { kind: 'parallel-directions', first: ['A', 'A'], second: ['C', 'E'] })).toBe(false);
    expect(holds(snapshot, { kind: 'foot-plane', point: 'D', plane: 'base', foot: 'A' })).toBe(true);
    expect(holds(snapshot, { kind: 'foot-plane', point: 'D', plane: 'base', foot: 'B' })).toBe(false);
    expect(holds(snapshot, { kind: 'equal-plane-distances', first: 'D', second: 'F', plane: 'base' })).toBe(true);
    expect(holds(snapshot, { kind: 'equal-plane-distances', first: 'D', second: 'B', plane: 'base' })).toBe(false);
    const area: Claim = { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: q('1/4') };
    const volume: Claim = { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'D'], value: q('1/36') };
    for (const claim of [area, volume]) {
      expect(holds(snapshot, claim)).toBe(true);
      expect(holds(snapshot, { ...claim, value: q('1') })).toBe(false);
      expect(holds(snapshot, { ...claim, value: q('-1') })).toBe(false);
    }
    expect(factKey(area)).toBe(factKey({ ...area, triangle: ['C', 'A', 'B'] }));
    expect(factKey(volume)).toBe(factKey({ ...volume, tetra: ['D', 'B', 'C', 'A'] }));
    expect(holds(snapshot, { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'E'], value: q('0') })).toBe(true);
    expect(holds(snapshot, { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'C'], value: q('0') })).toBe(false);
  });
  it('requires the matching relative definition for a charged division introduction', () => {
    const { id: _id, ...data } = world();
    const snapshot = freezeSnapshot({
      ...data,
      points: { ...data.points, M: { origin: 'auxiliary', definition: { kind: 'division', a: 'A', b: 'B', t: q('1/3') } } },
    });
    const build: RuleBinding = { kind: 'construction.division', point: 'M', a: 'B', b: 'A', t: q('2/3') };
    const division: Claim = { ...build, kind: 'division' };
    const rule: RuleSpec = { ...graphRule(build, [], [division]), check: () => ({ outputs: [division], introduces: ['M'] }) };
    const app = application(snapshot, build, [], [division], ['M']);
    const graph = candidate([app]);
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, { context })).toMatchObject({
      ok: true,
      proof: { cost: 2 },
    });
    const falseBinding: RuleBinding = { ...build, t: q('1/3') };
    const forged = application(snapshot, falseBinding, [], [division], ['M']);
    const bad = candidate([forged]);
    expect(
      replay(snapshot, bad.candidate, bad.store, [{ ...rule, id: falseBinding.kind }], undefined, fixtureAuthority, { context }).ok,
    ).toBe(false);
  });
});

describe('curriculum and method policy at independent replay', () => {
  it('keeps inferred chapters soft and explicit allowed chapters mandatory in search and fresh replay', () => {
    const snapshot = world();
    const rule: RuleSpec = { ...graphRule(binding, [], [GOAL]), chapter: 'volumes' };
    const app = application(snapshot, binding, [], [GOAL]);
    const graph = candidate([app]);
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, { context }).ok).toBe(true);
    const limited = { ...context, curriculum: { provenance: 'explicit' as const, chapters: ['foundations' as const] } };
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, { context: limited })).toMatchObject({
      ok: false,
      error: 'Rule outside explicit curriculum',
    });
    const result = solveOrdinaryFixture({
      snapshot,
      root: GOAL,
      rules: [rule],
      context: limited,
      authority: fixtureAuthority,
      goal: (claim) => factKey(claim) === factKey(GOAL),
    });
    expect(result.status).not.toBe('proved');
    expect(result.stats.applications).toBe(0);
  });

  it('requires explicit context and freezes a replay session curriculum independently of caller mutation', () => {
    const snapshot = world();
    const rule: RuleSpec = { ...graphRule(binding, [], [GOAL]), chapter: 'volumes' };
    const app = application(snapshot, binding, [], [GOAL]);
    const graph = candidate([app]);
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, {} as ReplayOptions)).toMatchObject({
      ok: false,
      error: 'Missing proof context',
    });
    const mutable = { ...context };
    const session = createReplaySession(snapshot, [rule], {}, fixtureAuthority, mutable);
    mutable.chapter = 'volumes';
    expect(session(graph.candidate, graph.store)).toMatchObject({ ok: true, proof: { cost: 1, context: { chapter: 'perpendicularity' } } });
    expect(replay(snapshot, graph.candidate, graph.store, [rule], undefined, fixtureAuthority, { context: mutable })).toMatchObject({
      ok: true,
      proof: { cost: 0 },
    });
  });

  it('charges later chapters consistently in replay, render and search while disabling beyond-syllabus rules', () => {
    const snapshot = world();
    const late: RuleSpec = { ...graphRule(binding, [], [GOAL], 0), family: 'formula', chapter: 'volumes' };
    const step = graphRule(goalBinding, [R], [GOAL], 0, 'step');
    const rules = [late, graphRule({ kind: 'source.admit', source: 'edge' }, [], [R], 0, 'step'), step];
    const result = solveOrdinaryFixture({
      snapshot,
      root: GOAL,
      rules,
      context,
      authority: fixtureAuthority,
      goal: (c) => factKey(c) === factKey(GOAL),
    });
    expect(result.status).toBe('proved');
    if (result.status === 'proved') {
      expect(result.proof.cost).toBe(0);
      expect(result.proof.applications).toHaveLength(2);
      expect(buildRenderPlan(snapshot, result.proof, rules).blocks).toHaveLength(2);
    }
    const app = application(snapshot, binding, [], [GOAL]);
    const graph = candidate([app]);
    for (const [chapter, cost] of [
      ['foundations', 1],
      ['volumes', 0],
    ] as const) {
      const checked = replay(snapshot, graph.candidate, graph.store, [late], undefined, fixtureAuthority, {
        context: { ...context, chapter },
      });
      expect(checked).toMatchObject({ ok: true, proof: { cost } });
      if (checked.ok) expect(buildRenderPlan(snapshot, checked.proof, [late]).cost).toBe(cost);
    }
    const forbidden: RuleSpec = { ...late, family: 'beyond-syllabus' };
    expect(replay(snapshot, graph.candidate, graph.store, [forbidden], undefined, fixtureAuthority, { context }).ok).toBe(false);
    expect(
      solveOrdinaryFixture({ snapshot, root: GOAL, rules: [forbidden], context, authority: fixtureAuthority, goal: () => true }),
    ).toMatchObject({
      status: 'not-found',
      stats: { applications: 0 },
    });
    expect(
      replay(snapshot, graph.candidate, graph.store, [{ ...late, family: undefined } as unknown as RuleSpec], undefined, fixtureAuthority, {
        context,
      }).ok,
    ).toBe(false);
  });
  it('filters rejected goals before ranking and reruns method policy after full final replay', () => {
    const snapshot = world();
    const volumeContext: ProofContext = { ...context, method: 'volume' };
    const cheap = graphRule(binding, [], [GOAL]);
    const valid = graphRule(goalBinding, [R], [GOAL], 2);
    const rules = [source(), cheap, valid];
    let policyChecks = 0;
    const goalPolicy = {
      id: 'fixture-independent-spine',
      accept: (_snapshot: typeof snapshot, proof: Parameters<typeof buildRenderPlan>[1]) => {
        policyChecks++;
        return proof.applications.some((app) => app.rule === goalBinding.kind);
      },
    };
    const found = solveOrdinaryFixture({
      snapshot,
      root: GOAL,
      rules,
      context: volumeContext,
      goalPolicy,
      authority: fixtureAuthority,
      goal: (c) => factKey(c) === factKey(GOAL),
    });
    expect(found.status).toBe('proved');
    expect(policyChecks).toBeGreaterThanOrEqual(3);
    if (found.status === 'proved') expect(found.proof.cost).toBe(2);
    const app = application(snapshot, binding, [], [GOAL]);
    const graph = candidate([app]);
    expect(createReplaySession(snapshot, rules, {}, fixtureAuthority, volumeContext)(graph.candidate, graph.store).ok).toBe(true);
    expect(replay(snapshot, graph.candidate, graph.store, rules, undefined, fixtureAuthority, { context: volumeContext })).toMatchObject({
      ok: false,
      error: 'Volume proof requires a goal policy',
    });
    expect(
      replay(snapshot, graph.candidate, graph.store, rules, undefined, fixtureAuthority, { context: volumeContext, goalPolicy }),
    ).toMatchObject({ ok: false, error: 'Goal proof policy rejected candidate' });
  });
});
