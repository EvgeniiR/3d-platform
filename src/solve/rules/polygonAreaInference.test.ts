import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { graphRule } from '../claim/core.testSupport';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import type { Claim, Triple } from '../claim/types';
import { areaHeron } from './triangleArea';
import { sectionAreaFan } from './sectionAreas';

// The parabola chain and its closing chord form a convex polygon for every size below.
function fixture(size: number, scale: number) {
  const cycle = Array.from({ length: size }, (_, i) => `P${i}`);
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      cycle.map((id, i) => [
        id,
        {
          origin: 'given' as const,
          definition: { kind: 'fixed' as const, position: v3int(i * scale, i * i * scale, 0) },
        },
      ]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const facts: Claim[] = [{ kind: 'convex-polygon', cycle }];
  for (let a = 0; a < size; a++)
    for (let b = a + 1; b < size; b++)
      facts.push({
        kind: 'length-sq',
        segment: [cycle[a], cycle[b]],
        value: parseExact(String(((b - a) ** 2 + (b * b - a * a) ** 2) * scale * scale)),
      });
  // Shoelace is an independent numeric oracle, never a premise of the school proof.
  let twiceArea = 0;
  for (let a = 0; a < size; a++) {
    const b = (a + 1) % size;
    twiceArea += (a * b * b - b * a * a) * scale * scale;
  }
  return { snapshot, cycle, facts, expected: parseExact(`${twiceArea * twiceArea}/4`) };
}

describe('configuration-independent polygon area inference', () => {
  it('generates fan triangles and measures the complete polygon without planes or planner demands', () => {
    for (const size of [3, 4, 5, 6])
      for (const scale of [1, 3]) {
        const f = fixture(size, scale);
        const registry = [
          graphRule({ kind: 'metric.pythagoras', at: f.cycle[0], a: f.cycle[1], b: f.cycle[2] }, [], f.facts),
          areaHeron,
          sectionAreaFan,
        ];
        const authority = { validate: () => true };
        const found = solveOrdinaryFixture({
          snapshot: f.snapshot,
          rules: registry,
          authority,
          bindings: [{ kind: 'metric.pythagoras', at: f.cycle[0], a: f.cycle[1], b: f.cycle[2] }],
          root: { kind: 'polygon-area-sq', cycle: f.cycle },
          context: PILOT_PROOF_CONTEXT,
          goal: (claim) =>
            claim.kind === 'polygon-area-sq' &&
            factKey({ kind: 'convex-polygon', cycle: claim.cycle }) === factKey({ kind: 'convex-polygon', cycle: f.cycle }),
        });
        expect(found.status, `${size}, ${scale}`).toBe('proved');
        if (found.status !== 'proved') continue;
        const root = found.store[found.candidate.root.app];
        expect(root.outputs[found.candidate.root.output]).toEqual({ kind: 'polygon-area-sq', cycle: f.cycle, value: f.expected });
        expect(found.proof.applications.filter((app) => app.rule === 'area.heron')).toHaveLength(size - 2);
        expect(found.snapshot.sources).toEqual(f.snapshot.sources);
        expect(replay(found.snapshot, found.candidate, found.store, registry, {}, authority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(
          true,
        );
        // A polygon is an enumeration hint; no missing side length becomes evidence.
        const triangle: Triple = [f.cycle[0], f.cycle[1], f.cycle[2]];
        expect(areaHeron.check(f.snapshot, { kind: 'area.heron', triangle }, [])).toBeNull();
      }
  });
});
