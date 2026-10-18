import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { vDot, vLenSq, vSub } from '../../math/vec3';
import { radDiv } from '../../math/rad';
import { auxiliaryId, freezeSnapshot, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import { sectionBase } from '../sections/prepare.testSupport';
import { SECTION_AUTHORITY, sectionCapability, sectionStrategyCapability } from './sectionSources';
import { sectionBoundaryInventory, boundaryInventoryCycle } from './sectionBoundaryInventory';

function tetrahedronBase(shares: readonly string[]) {
  const scene = templateScene('tetrahedron', { a: '6' });
  for (const [at, edge] of [
    ['A', 'B'],
    ['B', 'C'],
    ['C', 'D'],
  ].entries())
    scene.points.push({ id: `P${at}`, name: `P${at}`, role: 'aux', def: { kind: 'on-line', a: edge[0], b: edge[1], t: shares[at] } });
  return sectionBase(assembleSolveInput({ scene, slots: { plane: ['P0', 'P1', 'P2'] } }));
}

describe('single original-source section boundary inventory', () => {
  it('admits unequal corner ratios independently of a configuration catalogue across dimensions and shares', () => {
    for (const a of ['2', 'sqrt(2)'])
      for (const first of ['1/9', '1/3', '3/4'])
        for (const second of ['1/7', '2/5'])
          for (const third of ['1/5', '4/7']) {
            const scene = templateScene('box', { a, b: '7/3', c: '5' });
            for (const [at, end] of ['B', 'D', 'A1'].entries())
              scene.points.push({
                id: `P${at}`,
                name: `P${at}`,
                role: 'aux',
                def: { kind: 'on-line', a: 'A', b: end, t: [first, second, third][at] },
              });
            const base = sectionBase(assembleSolveInput({ scene, slots: { plane: ['P0', 'P1', 'P2'] } }));
            expect(sectionStrategyCapability(base)).toBeNull();
            const inventory = sectionBoundaryInventory(base)!;
            expect(inventory.slots).toHaveLength(3);
            expect(inventory.goalEdges).toEqual([]);
            expect(inventory.slots.flatMap((slot) => slot.given).sort()).toEqual(['P0', 'P1', 'P2']);
            expect(SECTION_AUTHORITY.validate(base)).toBe(true);
            expect(sectionCapability(base)).toBe(inventory);
            expect(boundaryInventoryCycle(inventory, [], ['P0', 'P1', 'P2'])).not.toBeNull();
            expect(
              Object.values(base.sources).some(({ claim }) => claim.kind === 'section-boundary' || claim.kind === 'section-area-sq'),
            ).toBe(false);
          }
  });

  it('derives native face inventories from admitted source topology for every supported regular base size', () => {
    for (const n of [3, 4, 6, 8, 12]) {
      const base = sectionBase(
        assembleSolveInput({ scene: templateScene('prism', { n: String(n), a: '4', h: '3' }), slots: { plane: ['A', 'B', 'C'] } }),
      );
      const inventory = sectionBoundaryInventory(base)!;
      expect(inventory.slots).toHaveLength(n);
      expect(inventory.slots.every((slot) => !!slot.vertex && slot.given[0] === slot.vertex)).toBe(true);
      expect(inventory.goalCorners).toBe(0);
      expect(SECTION_AUTHORITY.validate(base)).toBe(true);
    }
  });

  it('authorizes the exact cut edge slot without admitting its computed share as a source fact', () => {
    const base = tetrahedronBase(['1/3', '2/3', '1/4']);
    const inventory = sectionBoundaryInventory(base)!;
    expect(sectionStrategyCapability(base)).toBeNull();
    expect(inventory.slots).toHaveLength(4);
    expect(inventory.goalEdges).toHaveLength(1);
    const slot = inventory.slots.find((entry) => entry.edge && !entry.given.length)!;
    const edge = slot.edge!,
      a = resolvePoint(base, edge[0])!,
      b = resolvePoint(base, edge[1])!;
    const t = radDiv(vDot(vSub(slot.position, a), vSub(b, a)), vLenSq(vSub(b, a)))!;
    const definition = { kind: 'division' as const, a: edge[0], b: edge[1], t };
    const id = auxiliaryId(definition);
    const goal = { point: id, edge };
    const { id: _id, ...data } = base;
    const candidate = freezeSnapshot({
      ...data,
      points: { ...base.points, [id]: { origin: 'auxiliary', definition } },
      section: { ...base.section!, goalCorners: [goal] },
    });
    expect(SECTION_AUTHORITY.validate(candidate)).toBe(true);
    expect(candidate.sources).toEqual(base.sources);
    const cycle = boundaryInventoryCycle(inventory, [goal])!;
    expect(boundaryInventoryCycle(inventory, [goal], [...cycle].reverse())).not.toBeNull();
    expect(boundaryInventoryCycle(inventory, [goal], [cycle[0], cycle[2], cycle[1], cycle[3]])).toBeNull();
    expect(boundaryInventoryCycle(inventory, [{ ...goal, edge: ['A', 'B'] }])).toBeNull();
    expect(boundaryInventoryCycle(inventory, [goal, goal])).toBeNull();
    const wrongDefinition = { kind: 'midpoint' as const, a: edge[0], b: edge[1] };
    const wrongId = auxiliaryId(wrongDefinition);
    const wrong = freezeSnapshot({
      ...data,
      points: { ...base.points, [wrongId]: { origin: 'auxiliary', definition: wrongDefinition } },
      section: { ...base.section!, goalCorners: [{ point: wrongId, edge }] },
    });
    expect(SECTION_AUTHORITY.validate(wrong)).toBe(false);
    expect(stableKey(sectionBoundaryInventory(candidate))).toBe(stableKey(inventory));
  });
});
