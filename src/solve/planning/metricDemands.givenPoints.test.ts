import { describe, expect, it } from 'vitest';
import { parseExact } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, stableKey } from '../claim/identity';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { MetricSpine } from './metricDemands';

describe('metric auxiliary lookup among given-only definitions', () => {
  it('terminates circular endpoint shares while retaining independent native face membership', () => {
    for (const a of ['1/3', '4', 'sqrt(2)'])
      for (const reversed of [false, true]) {
        const base = createFigureSnapshot(
          templateScene('cube', { a }),
          [],
          { base: { triple: ['A', 'B', 'C'] }, top: { triple: ['A1', 'B1', 'C1'] } },
          {},
        )!;
        const spine = new MetricSpine(base);
        const register = (point: string, other: string) =>
          spine.registerDivision(point, reversed ? other : point, reversed ? point : other, parseExact(reversed ? '1' : '0'));
        register('D', 'C');
        register('D1', 'C1');
        expect(spine.membership('D', { kind: 'plane', plane: 'base' })).toBe(true);
        expect(spine.membership('D1', { kind: 'plane', plane: 'base' })).toBe(false);
        expect(spine.membership('D1', { kind: 'plane', plane: 'top' })).toBe(true);
        expect(spine.demands.some((d) => d.binding.kind === 'incidence.affine')).toBe(false);
      }
  });
  it('skips admitted triangular centroids while reusing an authored reversed half-division', () => {
    const scene = templateScene('tetrahedron', { a: 'sqrt(2)' });
    scene.points.push(
      { id: 'G', name: 'Given centroid', role: 'aux', def: { kind: 'face-center', definition: 'triangle-medians', refs: ['A', 'B', 'C'] } },
      { id: 'Z', name: 'Given midpoint', role: 'aux', def: { kind: 'on-line', a: 'D', b: 'C', t: '1/2' } },
    );
    const base = createFigureSnapshot(scene, ['G', 'Z'], {}, {})!;
    expect(base).not.toBeNull();
    expect(FIGURE_AUTHORITY.validate(base)).toBe(true);
    expect(base.sources['definition.G'].claim.kind).toBe('triangle-centroid');
    const before = stableKey(base),
      spine = new MetricSpine(base);
    expect(spine.addAux({ kind: 'midpoint', a: 'C', b: 'D' })).toBe('Z');
    expect(spine.addAux({ kind: 'division', a: 'C', b: 'D', t: parseExact('1/2') })).toBe('Z');
    expect(spine.auxiliaries).toEqual({});
    const definition = { kind: 'midpoint', a: 'A', b: 'D' } as const;
    const created = spine.addAux(definition);
    expect(created).toBe(auxiliaryId(definition));
    expect(spine.addAux({ kind: 'midpoint', a: 'D', b: 'A' })).toBe(created);
    expect(Object.keys(spine.auxiliaries)).toEqual([created]);
    expect(stableKey(base)).toBe(before);
    expect(spine.addAux(base.points.G.definition)).toBe('G');
    expect(Object.keys(spine.auxiliaries)).toEqual([created]);
    expect(() => spine.addAux(base.points.A.definition)).toThrow('semantic construction');
  });

  it('does not alias a given parallelogram centre to a diagonal midpoint at the same position', () => {
    const scene = templateScene('box', { a: '2', b: '3', c: '4' });
    scene.points.push({
      id: 'G',
      name: 'Given face centre',
      role: 'aux',
      def: { kind: 'face-center', definition: 'parallelogram-diagonals', refs: ['A', 'B', 'C', 'D'] },
    });
    const base = createFigureSnapshot(scene, ['G'], {}, {})!;
    expect(base).not.toBeNull();
    expect(base.sources['definition.G'].claim.kind).toBe('parallelogram-centre');
    const spine = new MetricSpine(base),
      definition = { kind: 'midpoint', a: 'A', b: 'C' } as const;
    expect(spine.addAux(definition)).toBe(auxiliaryId(definition));
    expect(Object.keys(spine.auxiliaries)).toHaveLength(1);
    expect(spine.snapshot.points.G).toBe(base.points.G);
    scene.points.push({ id: 'Z', name: 'Authored diagonal midpoint', role: 'aux', def: { kind: 'midpoint', a: 'C', b: 'A' } });
    const withMidpoint = createFigureSnapshot(scene, ['G', 'Z'], {}, {})!,
      reuse = new MetricSpine(withMidpoint);
    expect(reuse.addAux(definition)).toBe('Z');
    expect(reuse.auxiliaries).toEqual({});
  });
});

it('terminates cyclic affine carrier replacement without inventing orthogonality', () => {
  for (const share of ['1/4', '1/2', '3/4']) {
    const scene = templateScene('cube', { a: '4' });
    scene.points.push(
      { id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'A1', t: share } },
      { id: 'Q', name: 'Q', role: 'aux', def: { kind: 'on-line', a: 'A1', b: 'A', t: share } },
    );
    const spine = new MetricSpine(createFigureSnapshot(scene, ['P', 'Q'], {}, {})!);
    expect(spine.orthogonal(['A', 'P'], ['A1', 'Q'])).toBe(false);
    expect(spine.orthogonal(['Q', 'A1'], ['P', 'A'])).toBe(false);
    expect(spine.demands.some((demand) => demand.facts.some((fact) => fact.kind === 'orthogonal-directions'))).toBe(false);
    expect(spine.orthogonal(['A', 'P'], ['A', 'B'])).toBe(true);
  }
});
