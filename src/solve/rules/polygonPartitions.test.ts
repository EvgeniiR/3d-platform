import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { v3int } from '../../math/vec3';
import { application, candidate, graphRule, ref } from '../claim/core.testSupport';
import { factKey, freezeSnapshot } from '../claim/identity';
import { PILOT_PROOF_CONTEXT } from '../claim/policy';
import { polygonChordPartitions } from '../claim/polygonPartitions';
import { replayOrdinaryAcyclicProgram as replay } from '../claim/replay';
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import { holds } from '../claim/truth';
import type { Claim, Cycle, RuleBinding } from '../claim/types';
import { POLYGON_PARTITION_RULES, sectionAreaPartition, sectionPolygonPartition } from './polygonPartitions';

function fixture(size = 6, scale = 1) {
  const cycle = Array.from({ length: size }, (_, i) => `P${i}`);
  const snapshot = freezeSnapshot({
    points: Object.fromEntries(
      cycle.map((id, i) => [
        id,
        { origin: 'given' as const, definition: { kind: 'fixed' as const, position: v3int(i * scale, i * i * scale, 0) } },
      ]),
    ),
    planes: {},
    sources: {},
    reservedNames: [],
  });
  const metric = (part: Cycle): Claim => {
    const indices = part.map((id) => cycle.indexOf(id));
    const twice =
      indices.reduce((sum, a, i) => {
        const b = indices[(i + 1) % indices.length];
        return sum + a * b * b - b * a * a;
      }, 0) *
      scale *
      scale;
    return { kind: 'polygon-area-sq', cycle: part, value: q(`${twice * twice}/4`) };
  };
  return { snapshot, cycle, metric, parent: { kind: 'convex-polygon', cycle } as Claim };
}

describe('school polygon partition and area sum rules', () => {
  it('derives convex children only from the convex parent and adds their proved areas', () => {
    for (const size of [4, 5, 6, 8])
      for (const scale of [1, 3]) {
        const f = fixture(size, scale);
        for (const { cycle, parts } of polygonChordPartitions(f.cycle)) {
          const binding: RuleBinding = { kind: 'section.polygon-partition', cycle, parts };
          const checked = sectionPolygonPartition.check(f.snapshot, binding, [f.parent]);
          expect(checked).not.toBeNull();
          expect(checked!.outputs.every((c) => holds(f.snapshot, c))).toBe(true);
          expect(sectionPolygonPartition.check(f.snapshot, binding, [])).toBeNull();
          const sumBinding: RuleBinding = { kind: 'section.area-partition', cycle, parts };
          const premises = [checked!.outputs[0], ...parts.map(f.metric)];
          expect(sectionAreaPartition.check(f.snapshot, sumBinding, premises)?.outputs).toEqual([f.metric(cycle)]);
          for (let at = 0; at < premises.length; at++)
            expect(
              sectionAreaPartition.check(
                f.snapshot,
                sumBinding,
                premises.filter((_, i) => i !== at),
              ),
            ).toBeNull();
        }
      }
  });

  it('discovers a split into two quadrilaterals and independently replays the proof without a recipe', () => {
    const f = fixture();
    const parts = [f.cycle.slice(0, 4), [...f.cycle.slice(3), f.cycle[0]]];
    const facts = [f.parent, ...parts.map(f.metric)];
    const source = graphRule({ kind: 'metric.pythagoras', at: 'P0', a: 'P1', b: 'P2' }, [], facts);
    const rules = [source, ...POLYGON_PARTITION_RULES];
    const found = solveOrdinaryFixture({
      snapshot: f.snapshot,
      rules,
      bindings: [{ kind: 'metric.pythagoras', at: 'P0', a: 'P1', b: 'P2' }],
      root: { kind: 'polygon-area-sq', cycle: f.cycle },
      authority: { validate: () => true },
      context: PILOT_PROOF_CONTEXT,
      goal: (claim) => factKey(claim) === factKey(f.metric(f.cycle)),
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') return;
    expect(found.proof.applications.some((app) => app.rule === 'section.polygon-partition')).toBe(true);
    expect(found.proof.applications.at(-1)?.rule).toBe('section.area-partition');
    expect(
      replay(found.snapshot, found.candidate, found.store, rules, {}, { validate: () => true }, { context: PILOT_PROOF_CONTEXT }).ok,
    ).toBe(true);
  });

  it('accepts general multi-chord subdivisions and triangle metrics, and rejects forged certificates', () => {
    const f = fixture();
    const parts = [
      [f.cycle[0], f.cycle[1], f.cycle[2]],
      [f.cycle[0], f.cycle[2], f.cycle[3]],
      [f.cycle[0], f.cycle[3], f.cycle[4], f.cycle[5]],
    ];
    const partitionBinding: RuleBinding = { kind: 'section.polygon-partition', cycle: f.cycle, parts };
    const partition = sectionPolygonPartition.check(f.snapshot, partitionBinding, [f.parent])!;
    const areas = parts.map((part): Claim => {
      const metric = f.metric(part);
      if (metric.kind !== 'polygon-area-sq') throw new Error('Fixture metric');
      return part.length === 3 ? { kind: 'triangle-area-sq', triangle: [part[2], part[0], part[1]], value: metric.value } : metric;
    });
    const sumBinding: RuleBinding = { kind: 'section.area-partition', cycle: f.cycle, parts };
    expect(sectionAreaPartition.check(f.snapshot, sumBinding, [partition.outputs[0], ...areas])?.outputs).toEqual([f.metric(f.cycle)]);
    const forged: Claim = { kind: 'polygon-partition', cycle: f.cycle, parts: [parts[0], parts[2]] };
    expect(holds(f.snapshot, forged)).toBe(false);
    expect(sectionAreaPartition.check(f.snapshot, { ...sumBinding, parts: [parts[0], parts[2]] }, [forged, areas[0], areas[2]])).toBeNull();
    // A replay must retain the partition producer and cannot replace the certificate with an area claim.
    const sourceBinding: RuleBinding = { kind: 'metric.pythagoras', at: 'P0', a: 'P1', b: 'P2' };
    const source = graphRule(sourceBinding, [], [f.parent, ...areas]);
    const sourceApp = application(f.snapshot, sourceBinding, [], [f.parent, ...areas]);
    const partitionApp = application(f.snapshot, partitionBinding, [ref(sourceApp)], partition.outputs);
    const sum = sectionAreaPartition.check(f.snapshot, sumBinding, [partition.outputs[0], ...areas])!;
    const sumApp = application(f.snapshot, sumBinding, [ref(partitionApp), ...areas.map((_, i) => ref(sourceApp, i + 1))], sum.outputs);
    const graph = candidate([sourceApp, partitionApp, sumApp]);
    expect(
      replay(
        f.snapshot,
        graph.candidate,
        graph.store,
        [source, ...POLYGON_PARTITION_RULES],
        {},
        { validate: () => true },
        { context: PILOT_PROOF_CONTEXT },
      ).ok,
    ).toBe(true);
  });
});
