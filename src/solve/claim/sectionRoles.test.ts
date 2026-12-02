import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { constructionMidpoint } from '../rules/pilotSquarePyramid';
import { application, candidate, fixtureAuthority, GOAL, graphRule, q, ref, world } from './core.testSupport';
import { auxiliaryId, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { createReplaySession, replay } from './replay';
import { definitionOnLine, goalCornerRoles } from './sectionRoles';
import { existence } from '../rules/pilotIncidence';
import type { Claim, ProofSnapshot, SourceAuthority } from './types';

function fixture() {
  const scene = templateScene('cube', { a: '2' }),
    definition = { kind: 'midpoint' as const, a: 'A', b: 'B' },
    point = auxiliaryId(definition);
  const original = createFigureSnapshot(scene, ['A'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
  const snapshot = freezeSnapshot({
    ...original,
    admission: { ...original.admission!, question: { kind: 'section', plane: { refs: ['A', 'B', 'C'] } } },
    points: { ...original.points, [point]: { origin: 'auxiliary', definition } },
    section: { kind: 'section', plane: 'base', goalCorners: [{ point, edge: ['A', 'B'] }] },
  });
  const authority: SourceAuthority = {
    validate: FIGURE_AUTHORITY.validate,
    goalCorner: (s, p) => {
      const role = s.section?.goalCorners.find((c) => c.point === p);
      return role ? { plane: s.section!.plane, edge: role.edge } : null;
    },
  };
  const claim: Claim = { kind: 'division', point, a: 'A', b: 'B', t: q('1/2') };
  const app = application(snapshot, { kind: 'construction.midpoint', point, a: 'A', b: 'B' }, [], [claim], [point]);
  return { snapshot, point, authority, graph: candidate([app]) };
}
describe('paid section corner role admission', () => {
  it('applies disjoint default-zero corner and ordinary budgets in partial and public replay', () => {
    const f = fixture(),
      context = PILOT_PROOF_CONTEXT,
      goalPolicy = { id: 'isolated-role-test', accept: () => true };
    expect(FIGURE_AUTHORITY.validate(f.snapshot)).toBe(true);
    expect(goalCornerRoles(f.snapshot, f.authority)).toEqual(new Set([f.point]));
    const check = (limits: { auxiliaries?: number; goalCorners?: number }, authority = f.authority) =>
      replay(f.snapshot, f.graph.candidate, f.graph.store, [constructionMidpoint], limits, authority, { context, goalPolicy });
    expect(check({ auxiliaries: 0 })).toMatchObject({ ok: false, error: 'Goal corner budget' });
    expect(check({ auxiliaries: 0, goalCorners: 1 })).toMatchObject({ ok: true, proof: { cost: 2 } });
    expect(check({ auxiliaries: 0, goalCorners: 1 }, FIGURE_AUTHORITY)).toMatchObject({ ok: false, error: 'Auxiliary point budget' });
    expect(
      createReplaySession(
        f.snapshot,
        [constructionMidpoint],
        { auxiliaries: 0, goalCorners: 0 },
        f.authority,
        context,
      )(f.graph.candidate, f.graph.store),
    ).toMatchObject({ ok: false, error: 'Goal corner budget' });
    expect(
      replay(f.snapshot, f.graph.candidate, f.graph.store, [constructionMidpoint], { goalCorners: 1 }, f.authority, {
        context,
        goalPolicy: {
          id: 'boundary-required',
          accept: (_s, p) => p.applications.some((a) => a.outputs.some((c) => c.kind === 'section-boundary')),
        },
      }),
    ).toMatchObject({ ok: false, error: 'Goal proof policy rejected candidate' });
  });
  it('honors explicit section introduction budgets in public and partial replay', () => {
    const base = world();
    const definitions = [
      ['A', 'B'],
      ['A', 'C'],
      ['A', 'D'],
      ['B', 'C'],
    ].map(([a, b]) => ({ kind: 'midpoint' as const, a, b }));
    const snapshot = freezeSnapshot({
      ...base,
      points: {
        ...base.points,
        ...Object.fromEntries(definitions.map((definition) => [auxiliaryId(definition), { origin: 'auxiliary' as const, definition }])),
      },
      section: { kind: 'section', plane: 'base', goalCorners: [] },
    });
    const introductions = definitions.map((definition) => {
      const point = auxiliaryId(definition);
      return application(
        snapshot,
        { kind: 'construction.midpoint', point, a: definition.a, b: definition.b },
        [],
        [{ kind: 'division', point, a: definition.a, b: definition.b, t: q('1/2') }],
        [point],
      );
    });
    const binding = { kind: 'distance.perpendicular' as const, point: 'D', foot: 'A', plane: 'base' };
    for (const count of [1, 3, 4]) {
      const apps = introductions.slice(0, count);
      const rules = [
        constructionMidpoint,
        graphRule(
          binding,
          apps.flatMap((app) => app.outputs),
          [GOAL],
        ),
      ];
      const root = application(
        snapshot,
        binding,
        apps.map((app) => ref(app)),
        [GOAL],
      );
      const graph = candidate([...apps, root]);
      for (const auxiliaries of [0, 1, 2, 3, 4, 99]) {
        const expected = count <= auxiliaries ? { ok: true } : { ok: false, error: 'Auxiliary point budget' };
        expect(
          replay(snapshot, graph.candidate, graph.store, rules, { auxiliaries }, fixtureAuthority, {
            context: PILOT_PROOF_CONTEXT,
            goalPolicy: { id: 'isolated-budget-test', accept: () => true },
          }),
        ).toMatchObject(expected);
        const partial = createReplaySession(snapshot, rules, { auxiliaries }, fixtureAuthority, PILOT_PROOF_CONTEXT);
        expect(partial(graph.candidate, graph.store)).toMatchObject(expected);
        expect(partial(graph.candidate, graph.store)).toMatchObject(expected);
      }
    }
  });
  it('rejects pseudo-given, non-edge, duplicate-slot, endpoint and optional-foot exemptions', () => {
    const f = fixture(),
      data = f.snapshot;
    const corrupted: ProofSnapshot[] = [
      freezeSnapshot({ ...data, points: { ...data.points, [f.point]: { ...data.points[f.point], origin: 'given' } } }),
      freezeSnapshot({ ...data, section: { ...data.section!, goalCorners: [{ point: f.point, edge: ['A', 'C'] }] } }),
      freezeSnapshot({ ...data, section: { ...data.section!, goalCorners: [...data.section!.goalCorners, ...data.section!.goalCorners] } }),
      freezeSnapshot({
        ...data,
        points: { ...data.points, [f.point]: { origin: 'auxiliary', definition: { kind: 'division', a: 'A', b: 'B', t: q('0') } } },
      }),
      freezeSnapshot({
        ...data,
        points: { ...data.points, [f.point]: { origin: 'auxiliary', definition: { kind: 'foot-line', point: 'C', line: ['A', 'B'] } } },
      }),
    ];
    for (const snapshot of corrupted) expect(() => goalCornerRoles(snapshot, f.authority)).toThrow();
    expect(FIGURE_AUTHORITY.validate(corrupted[0])).toBe(false);
    expect(() =>
      goalCornerRoles(data, {
        ...f.authority,
        goalCorner: (_s, p) => (p === 'C' ? { plane: 'base', edge: ['B', 'C'] } : f.authority.goalCorner!(data, p)),
      }),
    ).toThrow('Undeclared');
  });
  it('requires matching meet evidence in the shared existence bridge', () => {
    const f = fixture(),
      snapshot = freezeSnapshot({
        ...f.snapshot,
        points: {
          ...f.snapshot.points,
          X: { origin: 'auxiliary', definition: { kind: 'line-intersection', first: ['A', 'C'], second: ['B', 'D'] } },
          Y: {
            origin: 'auxiliary',
            definition: { kind: 'parallel-intersection', through: 'A', direction: ['B', 'C'], carrier: ['D', 'C'] },
          },
        },
      });
    const x: Claim = { kind: 'on-line', point: 'X', line: ['C', 'A'] },
      y: Claim = { kind: 'on-line', point: 'Y', line: ['C', 'D'] };
    expect(existence(snapshot, ['X', 'Y'], [x, y])).toEqual([x, y]);
    expect(existence(snapshot, ['X'], [])).toBeNull();
    // Both incidences are checked cooutputs of the same meet introduction; an unrelated line is not a meet witness.
    expect(existence(snapshot, ['X'], [{ kind: 'on-line', point: 'X', line: ['B', 'D'] }])).toEqual([
      { kind: 'on-line', point: 'X', line: ['B', 'D'] },
    ]);
    expect(existence(snapshot, ['X'], [{ kind: 'on-line', point: 'X', line: ['A', 'B'] }])).toBeNull();
  });
});

it('classifies nested declared subcarriers without granting incidence to coordinate aliases or cycles', () => {
  const f = fixture();
  const nested = freezeSnapshot({
    ...f.snapshot,
    points: {
      ...f.snapshot.points,
      K: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } },
      T: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'K' } },
      X: { origin: 'auxiliary', definition: { kind: 'line-intersection', first: ['A', 'T'], second: ['C', 'D'] } },
    },
  });
  expect(definitionOnLine(nested, 'T', ['A', 'B'])).toBe(true);
  expect(definitionOnLine(nested, 'X', ['A', 'B'])).toBe(true);
  const changed = freezeSnapshot({
    ...nested,
    points: { ...nested.points, K: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'C' } } },
  });
  expect(definitionOnLine(changed, 'T', ['A', 'B'])).toBe(false);
  const circular = {
    ...nested,
    points: { ...nested.points, K: { origin: 'auxiliary' as const, definition: { kind: 'midpoint' as const, a: 'A', b: 'T' } } },
  };
  expect(definitionOnLine(circular, 'T', ['A', 'B'])).toBe(false);
  const alias = { ...nested, points: { ...nested.points, Q: { ...nested.points.A } } };
  expect(definitionOnLine(alias, 'Q', ['A', 'B'])).toBe(false);
});
