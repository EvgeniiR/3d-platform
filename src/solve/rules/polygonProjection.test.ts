import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application, candidate, graphRule, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import type { Claim, RuleBinding } from '../claim/types';
import { polygonProjectionConvex } from './polygonProjection';

function fixture(size = 5, slope = 1, scale = 1) {
  const cycle = Array.from({ length: size }, (_, i) => `P${i}`);
  const projected = cycle.map((point, i) => (i === 0 ? point : `Q${i}`));
  const snapshot = freezeSnapshot({
    points: Object.fromEntries([
      ...cycle.map((id, i) => [
        id,
        { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int(i * scale, i * i * scale, i * scale * slope) } },
      ]),
      ...projected
        .slice(1)
        .map((id, at) => [
          id,
          { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int((at + 1) * scale, (at + 1) ** 2 * scale, 0) } },
        ]),
    ]),
    planes: { source: { triple: [cycle[0], cycle[1], cycle[2]] }, target: { triple: [projected[0], projected[1], projected[2]] } },
    sources: {},
    reservedNames: [],
  });
  const binding: RuleBinding = { kind: 'polygon.projection-convex', cycle, projected, first: 'source', second: 'target' };
  const facts: Claim[] = [
    { kind: 'convex-polygon', cycle },
    ...cycle.flatMap((point, i): Claim[] => [
      { kind: 'in-plane', point, plane: 'source' },
      { kind: 'in-plane', point: projected[i], plane: 'target' },
    ]),
    ...cycle.flatMap((point, i): Claim[] => (i === 0 ? [] : [{ kind: 'foot-plane', point, plane: 'target', foot: projected[i] }])),
    {
      kind: 'angle',
      target: { kind: 'planes', first: 'source', second: 'target' },
      value: { cosSquared: q(`1/${1 + slope * slope}`), cosSign: 1 },
    },
  ];
  return { snapshot, binding, facts, cycle, projected };
}

describe('convexity of noncollapsed orthogonal polygon projections', () => {
  it('derives the image from proved feet, identity vertices and plane angle over a range of shapes', () => {
    for (const size of [3, 4, 5, 8])
      for (const slope of [0, 1, 2, -3])
        for (const scale of [1, 3]) {
          const f = fixture(size, slope, scale);
          const output = polygonProjectionConvex.check(f.snapshot, f.binding, f.facts);
          expect(output?.outputs).toEqual([{ kind: 'convex-polygon', cycle: f.projected }]);
          for (let i = 0; i < f.facts.length; i++)
            expect(
              polygonProjectionConvex.check(
                f.snapshot,
                f.binding,
                f.facts.filter((_, at) => at !== i),
              ),
            ).toBeNull();
        }
  });

  it('discovers correspondence without a recipe and retains every hypothesis in independent replay', () => {
    const f = fixture();
    const sourceBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'P0', a: 'P1', b: 'P2' };
    const source = graphRule(sourceBinding, [], f.facts);
    const sourceApp = application(f.snapshot, sourceBinding, [], f.facts);
    const checked = polygonProjectionConvex.check(f.snapshot, f.binding, f.facts)!;
    const app = application(
      f.snapshot,
      f.binding,
      f.facts.map((_, i) => ref(sourceApp, i)),
      checked.outputs,
    );
    const graph = candidate([sourceApp, app]);
    const rules = [source, polygonProjectionConvex];
    expect(
      replay(f.snapshot, graph.candidate, graph.store, rules, {}, { validate: () => true }, { context: PILOT_PROOF_CONTEXT }),
    ).toMatchObject({ ok: true });
    const found = solveOrdinaryFixture({
      snapshot: f.snapshot,
      rules,
      bindings: [sourceBinding],
      root: { kind: 'convex-polygon', cycle: f.projected },
      authority: { validate: () => true },
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey({ kind: 'convex-polygon', cycle: f.projected }),
    });
    expect(found.status, JSON.stringify(found.stats)).toBe('proved');
    if (found.status === 'proved') expect(found.proof.applications.at(-1)?.rule).toBe('polygon.projection-convex');
  });

  it('meters correspondence discovery and honors a finite relevant-polygon domain', () => {
    const f = fixture();
    const facts = f.facts.map((claim) => ({ claim, key: factKey(claim) }));
    for (let limit = 0; limit < facts.length + 3; limit++) {
      let spent = 0;
      expect([...polygonProjectionConvex.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= limit })]).toEqual([]);
      expect(spent).toBeLessThanOrEqual(limit + 1);
    }
    expect([...polygonProjectionConvex.propose({ snapshot: f.snapshot, facts, requestedPolygons: [], spend: () => true })]).toEqual([]);
    expect([
      ...polygonProjectionConvex.propose({ snapshot: f.snapshot, facts, requestedPolygons: [f.cycle], spend: () => true }),
    ]).toHaveLength(1);
  });

  it('rejects malformed correspondences and zero-cosine or false angle evidence', () => {
    const f = fixture();
    expect(polygonProjectionConvex.check(f.snapshot, { ...f.binding, projected: [...f.projected].reverse() }, f.facts)).toBeNull();
    for (const cosSquared of ['0', '-1', '2']) {
      const angle: Claim = {
        kind: 'angle',
        target: { kind: 'planes', first: 'source', second: 'target' },
        value: { cosSquared: q(cosSquared), cosSign: 1 },
      };
      expect(polygonProjectionConvex.check(f.snapshot, f.binding, [...f.facts.slice(0, -1), angle])).toBeNull();
    }
    expect(polygonProjectionConvex.check(f.snapshot, { ...f.binding, projected: f.projected.slice(1) }, f.facts)).toBeNull();
  });
});
