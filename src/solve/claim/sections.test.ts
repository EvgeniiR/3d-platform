import { describe, expect, it } from 'vitest';
import { v3int } from '../../math/vec3';
import { fixed, q, world, source, application, candidate, R, fixtureAuthority } from './core.testSupport';
import { auxiliaryId, factKey, freezeSnapshot, planeId, semanticPlaneId } from './identity';
import { planeAnchors, planeDependencies, planeTriple } from './planes';
import { PILOT_PROOF_CONTEXT } from './policy';
import { replay, searchLimits } from './replay';
import { holds, resolvePlane, resolvePoint } from './truth';
import type { PlaneRecord, PointDefinition, Claim } from './types';

const points = {
  A: fixed(0, 0, 0),
  B: fixed(2, 0, 0),
  C: fixed(2, 2, 0),
  D: fixed(0, 2, 0),
  E: fixed(0, 0, 2),
  F: fixed(2, 0, 2),
  G: fixed(2, 2, 2),
  H: fixed(0, 2, 2),
};
const base = () =>
  freezeSnapshot({
    points,
    planes: { base: { triple: ['A', 'B', 'C'] }, cut: { definition: { form: 'parallel-plane', point: 'E', reference: ['A', 'B', 'C'] } } },
    sources: {},
    reservedNames: [],
  });
describe('section core contracts', () => {
  it('preserves legacy plane identity and distinguishes relative roles from anchors', () => {
    const s = base();
    expect(semanticPlaneId({ triple: ['C', 'B', 'A'] })).toBe(planeId(['A', 'B', 'C']));
    expect(planeTriple(s, 'cut')).toBeNull();
    expect(planeAnchors(s, 'cut')).toEqual(['E']);
    expect(planeDependencies(s, 'cut')).toEqual(['E', 'A', 'B', 'C']);
    expect(holds(s, { kind: 'in-plane', point: 'A', plane: 'cut' })).toBe(false);
    expect(holds(s, { kind: 'direction-in-plane', line: ['A', 'B'], plane: 'cut' })).toBe(true);
    expect(holds(s, { kind: 'parallel-plane-directions', first: 'base', second: 'base' })).toBe(true);
    const a: PlaneRecord = {
      definition: {
        form: 'parallel-lines',
        point: 'E',
        lines: [
          ['A', 'B'],
          ['B', 'C'],
        ],
      },
    };
    const b: PlaneRecord = {
      definition: {
        form: 'parallel-lines',
        point: 'E',
        lines: [
          ['C', 'B'],
          ['B', 'A'],
        ],
      },
    };
    expect(semanticPlaneId(a)).toBe(semanticPlaneId(b));
    expect(semanticPlaneId(a)).not.toBe(
      semanticPlaneId({
        definition: {
          form: 'parallel-lines',
          point: 'F',
          lines: [
            ['A', 'B'],
            ['B', 'C'],
          ],
        },
      }),
    );
  });
  it('retains strict model refusals rather than treating contained lines as parallel', () => {
    for (const definition of [
      { form: 'parallel-plane', point: 'A', reference: ['A', 'B', 'C'] },
      { form: 'parallel-line', points: ['A', 'B'], line: ['C', 'D'] },
      {
        form: 'parallel-lines',
        point: 'E',
        lines: [
          ['A', 'B'],
          ['D', 'C'],
        ],
      },
    ] as const) {
      const s = freezeSnapshot({ ...base(), planes: { bad: { definition } } });
      expect(resolvePlane(s, 'bad')).toBeNull();
    }
  });
  it('resolves only unique finite intersections, with symmetric meet and role-sensitive parallel identity', () => {
    const defs: Record<string, PointDefinition> = {
      M: { kind: 'line-intersection', first: ['A', 'C'], second: ['B', 'D'] },
      P: { kind: 'parallel-intersection', through: 'D', direction: ['A', 'B'], carrier: ['B', 'C'] },
      parallel: { kind: 'line-intersection', first: ['A', 'B'], second: ['C', 'D'] },
      skew: { kind: 'line-intersection', first: ['A', 'B'], second: ['C', 'G'] },
    };
    const s = freezeSnapshot({
      ...base(),
      points: {
        ...points,
        ...Object.fromEntries(Object.entries(defs).map(([id, definition]) => [id, { origin: 'auxiliary' as const, definition }])),
      },
    });
    expect(resolvePoint(s, 'M')).toEqual(v3int(1, 1, 0));
    expect(resolvePoint(s, 'P')).toEqual(v3int(2, 2, 0));
    expect(resolvePoint(s, 'parallel')).toBeNull();
    expect(resolvePoint(s, 'skew')).toBeNull();
    expect(auxiliaryId(defs.M)).toBe(auxiliaryId({ kind: 'line-intersection', first: ['D', 'B'], second: ['C', 'A'] }));
  });
  it('checks strict polygon convexity, exact area, inclusive shapes and complete native boundary', () => {
    const s = freezeSnapshot({
      ...base(),
      figure: { kind: 'box', bottom: ['A', 'B', 'C', 'D'], top: ['E', 'F', 'G', 'H'], edges: [q('2'), q('2'), q('2')], mode: 'edges' },
    });
    expect(holds(s, { kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D'], value: q('16') })).toBe(true);
    expect(holds(s, { kind: 'polygon-area-sq', cycle: ['A', 'B', 'C', 'D'], value: q('64') })).toBe(false);
    expect(holds(s, { kind: 'convex-polygon', cycle: ['A', 'C', 'B', 'D'] })).toBe(false);
    expect(holds(s, { kind: 'shape', cycle: ['A', 'B', 'C', 'D'], property: 'rectangle' })).toBe(true);
    expect(holds(s, { kind: 'section-boundary', plane: 'cut', cycle: ['E', 'F', 'G', 'H'] })).toBe(true);
    expect(holds(s, { kind: 'section-boundary', plane: 'cut', cycle: ['E', 'F', 'G'] })).toBe(false);
    expect(holds(s, { kind: 'section-kind', plane: 'cut', cycle: ['E', 'F', 'G', 'H'], value: 'rectangle' })).toBe(false);
    expect(holds(s, { kind: 'section-kind', plane: 'cut', cycle: ['E', 'F', 'G', 'H'], value: 'square' })).toBe(true);
  });
  it('keeps signed correspondence distinct and rejects a reversed similarity claim', () => {
    const s = base();
    const claim = { kind: 'parallel-triangles' as const, first: ['A', 'B', 'C'] as const, second: ['E', 'F', 'G'] as const, scale: q('1') };
    expect(holds(s, claim)).toBe(true);
    expect(holds(s, { ...claim, second: ['E', 'G', 'F'] })).toBe(false);
    expect(factKey(claim)).not.toBe(factKey({ ...claim, second: ['E', 'G', 'F'] }));
    expect(holds(s, { kind: 'directed-scale', first: ['A', 'B'], second: ['C', 'D'], scale: q('-1') })).toBe(true);
  });
  it('rejects malformed tuple arity rather than certifying only the first vertices', () => {
    const s = base();
    for (const claim of [
      { kind: 'noncollinear', triangle: ['A', 'B', 'C', 'D'] },
      { kind: 'parallel-triangles', first: ['A', 'B', 'C', 'D'], second: ['E', 'F', 'G'], scale: q('1') },
      { kind: 'directed-scale', first: ['A', 'B', 'C'], second: ['D', 'C'], scale: q('1') },
    ])
      expect(holds(s, claim as unknown as Claim)).toBe(false);
  });

  it('keeps cached legacy replay valid and requires an explicit policy for section public replay', () => {
    const s = world(),
      app = application(s, { kind: 'source.admit', source: 'edge' }, [], [R]),
      g = candidate([app]);
    expect(searchLimits().goalCorners).toBe(0);
    expect(replay(s, g.candidate, g.store, [source()], {}, fixtureAuthority, { context: PILOT_PROOF_CONTEXT }).ok).toBe(true);
    const section = freezeSnapshot({ ...s, section: { kind: 'section', plane: 'base', goalCorners: [] } });
    const next = application(section, app.binding, [], [R]),
      graph = candidate([next]);
    for (const method of ['synthetic', 'traces'] as const)
      expect(
        replay(section, graph.candidate, graph.store, [source()], {}, fixtureAuthority, { context: { ...PILOT_PROOF_CONTEXT, method } }),
      ).toMatchObject({ ok: false, error: expect.stringContaining('goal policy') });
  });
});
