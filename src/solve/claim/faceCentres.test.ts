import { describe, expect, it } from 'vitest';
import { v3int, vAdd, vScale } from '../../math/vec3';
import { Plan } from '../planning/demands';
import { generatedDefinitionEligible } from '../definitions/declarations';
import { application, candidate, fixed, graphRule, q, ref } from './core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot } from './identity';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay } from './replay';
import { claimPoints, definitionParents, faceCentrePosition, holds, resolvePoint } from './truth';
import type { Claim, PointDefinition, PointRecord, ProofSnapshot, RuleBinding, Square, Triple } from './types';

const triangle: Triple = ['A', 'B', 'D'];
const cycle: Square = ['A', 'B', 'C', 'D'];
const centroid: Claim = { kind: 'triangle-centroid', point: 'G', triangle };
const centre: Claim = { kind: 'parallelogram-centre', point: 'O', cycle };
const triangleDefinition: PointDefinition = { kind: 'face-center', definition: 'triangle-medians', refs: triangle };
const quadDefinition: PointDefinition = { kind: 'face-center', definition: 'parallelogram-diagonals', refs: cycle };
const median: RuleBinding = { kind: 'centre.triangle-median', centre: 'G', triangle, midpoint: 'M' };
const diagonals: RuleBinding = { kind: 'centre.parallelogram-diagonals', centre: 'O', cycle };
const edge: Claim = { kind: 'length-sq', segment: ['A', 'B'], value: q('36') };

/** Isolated core geometry, not a publicly source-admitted native figure. */
function fixture(overrides: Record<string, PointRecord> = {}): ProofSnapshot {
  return freezeSnapshot({
    points: {
      A: fixed(0, 0, 0),
      B: fixed(6, 0, 0),
      C: fixed(8, 3, 3),
      D: fixed(2, 3, 3),
      G: { origin: 'given', name: 'Authored G', definition: triangleDefinition },
      O: { origin: 'given', name: 'Authored O', definition: quadDefinition },
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'B', b: 'D' } },
      ...overrides,
    },
    planes: {},
    sources: {},
    reservedNames: ['Authored G', 'Authored O'],
  });
}
function replayFixture(snapshot: ProofSnapshot, binding: RuleBinding, output: Claim = edge) {
  const app = application(snapshot, binding, [], [output]),
    graph = candidate([app]);
  // Injected rules isolate traversal and truth. They are not the two geometric theorem implementations.
  return replay(
    snapshot,
    graph.candidate,
    graph.store,
    [graphRule(binding, [], [output])],
    {},
    { validate: (actual) => actual.id === snapshot.id },
    { context: PILOT_PROOF_CONTEXT },
  );
}
function cycles<T extends readonly string[]>(vertices: T): T[] {
  return [vertices, [...vertices].reverse()].flatMap((order) =>
    order.map((_, i) => [...order.slice(i), ...order.slice(0, i)] as unknown as T),
  );
}

describe('authored face-centre core semantics', () => {
  it('realizes nonregular centres exactly across scales, translations and every permitted order', () => {
    for (const scale of ['1/3', '2', '-3', 'sqrt(2)']) {
      const original = fixture(),
        move = (p: ReturnType<typeof v3int>) => vAdd(v3int(7, -5, 11), vScale(p, q(scale)));
      const points = Object.fromEntries(
        Object.entries(original.points).map(([id, record]) => [
          id,
          record.definition.kind === 'fixed'
            ? { ...record, definition: { kind: 'fixed' as const, position: move(record.definition.position) } }
            : record,
        ]),
      );
      for (const refs of cycles(triangle)) {
        const snapshot = freezeSnapshot({
          ...original,
          points: { ...points, G: { ...points.G, definition: { kind: 'face-center', definition: 'triangle-medians', refs } } },
        });
        expect(resolvePoint(snapshot, 'G')).toEqual(move({ x: q('8/3'), y: q('1'), z: q('1') }));
        expect(holds(snapshot, { ...centroid, triangle: refs } as Claim)).toBe(true);
        expect(holds(snapshot, { kind: 'polygon-centre', point: 'G', cycle: refs })).toBe(false);
      }
      for (const refs of cycles(cycle)) {
        const snapshot = freezeSnapshot({
          ...original,
          points: { ...points, O: { ...points.O, definition: { kind: 'face-center', definition: 'parallelogram-diagonals', refs } } },
        });
        expect(resolvePoint(snapshot, 'O')).toEqual(move({ x: q('4'), y: q('3/2'), z: q('3/2') }));
        expect(holds(snapshot, { kind: 'parallelogram-centre', point: 'O', cycle: refs })).toBe(true);
        expect(holds(snapshot, { kind: 'polygon-centre', point: 'O', cycle: refs })).toBe(false);
      }
    }
  });

  it('keeps semantic IDs and quadrilateral order while canonicalizing valid face symmetries', () => {
    for (const refs of cycles(triangle)) expect(factKey({ kind: 'triangle-centroid', point: 'G', triangle: refs })).toBe(factKey(centroid));
    for (const refs of cycles(cycle)) expect(factKey({ kind: 'parallelogram-centre', point: 'O', cycle: refs })).toBe(factKey(centre));
    expect(factKey({ kind: 'parallelogram-centre', point: 'O', cycle: ['A', 'C', 'B', 'D'] })).not.toBe(factKey(centre));
    const snapshot = fixture({
      G2: { origin: 'given', definition: triangleDefinition },
      O2: { origin: 'given', definition: quadDefinition },
    });
    for (const [claim, alias] of [
      [centroid, 'G2'],
      [centre, 'O2'],
    ] as const) {
      expect(holds(snapshot, { ...claim, point: alias } as Claim)).toBe(true);
      expect(factKey({ ...claim, point: alias } as Claim)).not.toBe(factKey(claim));
    }
    expect(snapshot.points.G.name).toBe('Authored G');
    expect(snapshot.points.G.definition).toEqual(triangleDefinition);
    expect(snapshot.points.O.definition).toEqual(quadDefinition);
    const first = application(snapshot, median, [], [edge]);
    const otherVertex = application(snapshot, { ...median, triangle: ['B', 'A', 'D'] }, [], [edge]);
    expect(first.id).not.toBe(otherVertex.id);
  });

  it('rejects wrong modes, arities, crossed cycles, degeneracy and malformed spatial faces', () => {
    const original = fixture(),
      positions = cycle.map((id) => resolvePoint(original, id)!);
    expect(faceCentrePosition('triangle-medians', positions)).toBeNull();
    expect(faceCentrePosition('parallelogram-diagonals', positions.slice(0, 3))).toBeNull();
    expect(faceCentrePosition('regular-polygon-symmetry' as 'triangle-medians', positions)).toBeNull();
    for (const refs of [
      ['A', 'C', 'B', 'D'],
      ['A', 'B', 'B', 'D'],
      ['A', 'B', 'C'],
      ['A', 'B', 'C', 'missing'],
    ]) {
      const definition = { ...quadDefinition, refs } as unknown as PointDefinition;
      const snapshot = fixture({ O: { origin: 'given', definition } });
      expect(resolvePoint(snapshot, 'O')).toBeNull();
      expect(holds(snapshot, { kind: 'parallelogram-centre', point: 'O', cycle: refs as unknown as Square })).toBe(false);
    }
    const defects: readonly Record<string, PointRecord>[] = [
      { D: fixed(2, 0, 0), C: fixed(8, 0, 0) }, // Collinear.
      { D: fixed(0, 0, 0), C: fixed(6, 0, 0) }, // Coordinate-coincident distinct IDs.
      { C: fixed(9, 3, 3) }, // Not a parallelogram.
      { C: fixed(8, 3, 4) }, // Not planar.
    ];
    for (const overrides of defects) {
      const snapshot = fixture(overrides);
      expect(resolvePoint(snapshot, 'O')).toBeNull();
      expect(holds(snapshot, centre)).toBe(false);
    }
    for (const refs of [
      ['A', 'A', 'D'],
      ['A', 'B'],
      ['A', 'B', 'D', 'C'],
      ['A', 'B', 'missing'],
    ]) {
      const snapshot = fixture({ G: { origin: 'given', definition: { ...triangleDefinition, refs } as unknown as PointDefinition } });
      expect(resolvePoint(snapshot, 'G')).toBeNull();
      expect(holds(snapshot, { kind: 'triangle-centroid', point: 'G', triangle: refs as unknown as Triple })).toBe(false);
    }
    expect(resolvePoint(fixture({ D: fixed(2, 0, 0) }), 'G')).toBeNull();
    for (const [point, claim] of [
      ['G', centroid],
      ['O', centre],
    ] as const)
      expect(holds(fixture({ [point]: fixed(99, 1, 1) }), claim)).toBe(false);
  });

  it('retains all definition and claim parents and rejects missing, cyclic or unintroduced ancestry', () => {
    const snapshot = fixture();
    expect(definitionParents(triangleDefinition)).toEqual(triangle);
    expect(definitionParents(quadDefinition)).toEqual(cycle);
    expect(claimPoints(snapshot, centroid)).toEqual(['G', ...triangle]);
    expect(claimPoints(snapshot, centre)).toEqual(['O', ...cycle]);
    const child = fixture({ T: { origin: 'given', definition: { kind: 'division', a: 'A', b: 'G', t: q('1/2') } } });
    expect(resolvePoint(child, 'T')).toEqual({ x: q('4/3'), y: q('1/2'), z: q('1/2') });
    for (const point of triangle) {
      const points = { ...snapshot.points };
      delete points[point];
      expect(resolvePoint(freezeSnapshot({ ...snapshot, points }), 'G')).toBeNull();
    }
    const cyclic = fixture({
      G: { origin: 'given', definition: { kind: 'face-center', definition: 'triangle-medians', refs: ['G', 'B', 'D'] } },
    });
    expect(resolvePoint(cyclic, 'G')).toBeNull();
    expect(replayFixture(cyclic, median).ok).toBe(false);
    const auxiliaryParent = fixture({ D: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'B', b: 'C' } } });
    expect(replayFixture(auxiliaryParent, median)).toMatchObject({ ok: false, error: 'Given depends on an unintroduced point' });
  });

  it('refuses centre auxiliaries in identity, resolution, replay and construction dispatch', () => {
    for (const [point, definition] of [
      ['G', triangleDefinition],
      ['O', quadDefinition],
    ] as const) {
      expect(generatedDefinitionEligible(definition)).toBe(false);
      expect(() => auxiliaryId(definition)).toThrow('eligible semantic construction');
      const snapshot = fixture({ [point]: { origin: 'auxiliary', definition } });
      expect(resolvePoint(snapshot, point)).toBeNull();
      // Reject even an unused illegal auxiliary supplied to an unrelated proof.
      expect(replayFixture(snapshot, { kind: 'section.noncollinear', triangle, cycle: triangle }).ok).toBe(false);
      const plan = new Plan(fixture());
      plan.construct(point);
      expect(plan.requests).toEqual([]);
    }
  });

  it('checks every new binding field and output dependency even when a test rule ignores it', () => {
    const snapshot = fixture({ H: { origin: 'auxiliary', definition: { kind: 'midpoint', a: 'A', b: 'B' } } });
    for (const binding of [median, diagonals]) {
      expect(replayFixture(snapshot, binding).ok).toBe(true);
      for (const [key, value] of Object.entries(binding)) {
        if (key === 'kind') continue;
        const replacements = Array.isArray(value) ? value.map((_, i) => value.map((id, j) => (i === j ? 'H' : id))) : ['H'];
        for (const replacement of replacements)
          expect(replayFixture(snapshot, { ...binding, [key]: replacement } as RuleBinding)).toMatchObject({
            ok: false,
            error: 'Point absent from premise ancestry',
          });
      }
    }
    for (const claim of [centroid, centre]) {
      expect(replayFixture(snapshot, median, { ...claim, point: 'H' } as Claim)).toMatchObject({
        ok: false,
        error: 'Point absent from premise ancestry',
      });
      const field = claim.kind === 'triangle-centroid' ? 'triangle' : 'cycle',
        vertices = claim.kind === 'triangle-centroid' ? claim.triangle : cycle;
      for (let i = 0; i < vertices.length; i++)
        expect(
          replayFixture(snapshot, median, { ...claim, [field]: vertices.map((point, j) => (i === j ? 'H' : point)) } as Claim),
        ).toMatchObject({ ok: false, error: 'Point absent from premise ancestry' });
    }
  });

  it('keeps centre evidence, source authorization and producer dependencies separate from exact truth', () => {
    const snapshot = freezeSnapshot({
        ...fixture(),
        sources: { 'fixture-centroid': { claim: centroid, origin: { kind: 'point-definition', point: 'G' } } },
      }),
      sourceBinding: RuleBinding = { kind: 'source.admit', source: 'fixture-centroid' };
    const source = application(snapshot, sourceBinding, [], [centroid]);
    const conclusion: Claim = { kind: 'division', point: 'G', a: 'A', b: 'M', t: q('2/3') };
    const root = application(snapshot, median, [ref(source)], [conclusion]);
    const rules = [graphRule(sourceBinding, [], [centroid]), graphRule(median, [centroid], [conclusion])];
    const graph = candidate([source, root]),
      options = { context: PILOT_PROOF_CONTEXT };
    expect(holds(snapshot, conclusion)).toBe(true);
    expect(replay(snapshot, graph.candidate, graph.store, rules, {}, { validate: () => true }, options)).toMatchObject({ ok: true });
    expect(replay(snapshot, graph.candidate, graph.store, rules, {}, { validate: () => false }, options).ok).toBe(false);
    const missing = candidate([root]);
    expect(replay(snapshot, missing.candidate, missing.store, rules, {}, { validate: () => true }, options).ok).toBe(false);
    const noPremise = application(snapshot, median, [], [conclusion]),
      unproved = candidate([noPremise]);
    expect(replay(snapshot, unproved.candidate, unproved.store, rules, {}, { validate: () => true }, options).ok).toBe(false);
  });
});
