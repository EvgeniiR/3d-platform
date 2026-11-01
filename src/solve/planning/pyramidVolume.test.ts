import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { vMid } from '../../math/vec3';
import { auxiliaryId, freezeSnapshot, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { PointRecord, ProofSnapshot, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionRegularBase } from '../rules/definitionRegular';
import {
  incidenceDefinition,
  
  
  
} from '../rules/pilotIncidence';
import { pyramidBaseVolumeRecipe } from './pyramidVolume';

function fixture(triple: Triple = ['A', 'B', 'C'], a = '4', h = '3') {
  const scene = templateScene('pyramid', { n: '4', a, h });
  const base = createFigureSnapshot(scene, [], { target: { triple } }, {})!;
  return { scene, base };
}
function recipe(base: ProofSnapshot) {
  const result = pyramidBaseVolumeRecipe(base, 'target');
  expect(result).not.toBeNull();
  return result!;
}

describe('pure lateral pyramid volume demands', () => {

  it('requests measurements without deriving their values from rational or radical coordinates', () => {
    let reference: string | undefined;
    for (const [a, h] of [
      ['1/3', '2'],
      ['4', '3'],
      ['sqrt(2)', 'sqrt(3)'],
    ]) {
      const { base } = fixture(['A', 'B', 'C'], a, h),
        result = recipe(base);
      for (const demand of result.demands) for (const fact of demand.facts) expect('value' in fact).toBe(false);
      const structure = stableKey(result);
      reference ??= structure;
      expect(structure).toBe(reference);
      const absent = recipe(freezeSnapshot({ ...base, sources: {} }));
      expect(absent.demands.some(({ binding }) => binding.kind === 'source.admit')).toBe(false);
      expect(absent.demands.flatMap(({ facts }) => facts).some((fact) => fact.kind === 'length-sq')).toBe(true);
      for (const { binding } of result.demands) if (binding.kind === 'source.admit') expect(base.sources[binding.source]).toBeDefined();
    }
  });

  it('connects a different native target carrier through declaration evidence', () => {
    const { scene } = fixture();
    const base = createFigureSnapshot(scene, [], { native: { triple: ['A', 'B', 'C'] }, target: { triple: ['B', 'C', 'D'] } }, {})!;
    const result = recipe(base);
    const prepared = createFigureSnapshot(scene, result.witnesses, { ...base.planes, ...result.planes }, result.auxiliaries)!;
    expect(FIGURE_AUTHORITY.validate(prepared)).toBe(true);
    expect(prepared.figure).toEqual(base.figure);
    const declaration = definitionRegularBase.check(
      prepared,
      { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] },
      [],
    )!;
    expect(declaration.outputs).toContainEqual({ kind: 'in-plane', point: 'A', plane: 'target' });
    const defining = ['B', 'C'].flatMap(
      (point) =>
        incidenceDefinition.check(prepared, { kind: 'incidence.definition', point, carrier: { kind: 'plane', plane: 'target' } }, [])!
          .outputs,
    );
    const memberships = [...declaration.outputs, ...defining];
    for (const point of ['A', 'B', 'C']) expect(memberships).toContainEqual({ kind: 'in-plane', point, plane: 'target' });
    expect(result.demands.find(({ binding }) => binding.kind === 'distance.from-volume')!.facts).toEqual(
      expect.arrayContaining([
        { kind: 'in-plane', point: 'A', plane: 'target' },
        { kind: 'tetra-volume-sq', tetra: ['S', 'A', 'B', 'C'] },
      ]),
    );
  });

  it('reuses authored semantic half divisions but never coincident fixed positions', () => {
    const { base } = fixture();
    const points: Record<string, PointRecord> = {
      ...base.points,
      O: { origin: 'given', definition: { kind: 'division', a: 'C', b: 'A', t: parseExact('1/2') } },
      M: { origin: 'given', definition: { kind: 'midpoint', a: 'B', b: 'A' } },
      H: { origin: 'given', definition: { kind: 'foot-line', point: 'O', line: ['M', 'S'] } },
    };
    const reused = recipe(freezeSnapshot({ ...base, points }));
    expect(reused.auxiliaries).toEqual({});
    expect(reused.witnesses).toEqual(expect.arrayContaining(['O', 'M', 'H']));
    expect(reused.demands.map(({ binding }) => binding)).toContainEqual({
      kind: 'construction.division',
      point: 'O',
      a: 'C',
      b: 'A',
      t: parseExact('1/2'),
    });
    const fixedCentre: PointRecord = {
      origin: 'given',
      definition: { kind: 'fixed', position: vMid(resolvePoint(base, 'A')!, resolvePoint(base, 'C')!) },
    };
    const coincident = recipe(freezeSnapshot({ ...base, points: { ...base.points, O: fixedCentre } }));
    expect(Object.keys(coincident.auxiliaries)).toHaveLength(3);
    expect(coincident.witnesses).not.toContain('O');
  });

  it('completes only bounded bindings and retains both leg and direction orientations', () => {
    const { base } = fixture(),
      result = recipe(base);
    expect(result.demands.length).toBeLessThan(100);
    for (const kind of ['metric.pythagoras', 'metric.right-triangle-altitude', 'perpendicular.two-directions'] as const) {
      const bindings = result.demands.map(({ binding }) => binding).filter((binding) => binding.kind === kind);
      expect(bindings.length).toBeGreaterThan(0);
      for (const binding of bindings) {
        if (binding.kind === 'perpendicular.two-directions') {
          expect(binding.first).toHaveLength(2);
          expect(binding.second).toHaveLength(2);
          expect(bindings).toContainEqual({ ...binding, first: binding.second, second: binding.first });
        } else if (binding.kind === 'metric.pythagoras' || binding.kind === 'metric.right-triangle-altitude') {
          expect(binding.a).toBeTruthy();
          expect(binding.b).toBeTruthy();
          expect(bindings).toContainEqual({ ...binding, a: binding.b, b: binding.a });
        }
      }
    }
    expect(result.demands.every(({ binding }) => !Object.values(binding).includes(undefined))).toBe(true);
  });

  it('returns null for unsupported figure roles and semantic ID conflicts', () => {
    const { base } = fixture();
    expect(pyramidBaseVolumeRecipe(base, 'absent')).toBeNull();
    expect(pyramidBaseVolumeRecipe(freezeSnapshot({ ...base, figure: undefined }), 'target')).toBeNull();
    for (const triple of [
      ['S', 'A', 'B'],
      ['A', 'A', 'B'],
    ] as const)
      expect(pyramidBaseVolumeRecipe(freezeSnapshot({ ...base, planes: { ...base.planes, target: { triple } } }), 'target')).toBeNull();
    for (const n of ['3', '6']) {
      const other = createFigureSnapshot(templateScene('pyramid', { n, a: '4', h: '3' }), [], { target: { triple: ['A', 'B', 'C'] } }, {})!;
      expect(pyramidBaseVolumeRecipe(other, 'target')).toBeNull();
    }
    const collision = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
    expect(
      pyramidBaseVolumeRecipe(freezeSnapshot({ ...base, points: { ...base.points, [collision]: base.points.A } }), 'target'),
    ).toBeNull();
    expect(
      pyramidBaseVolumeRecipe(
        freezeSnapshot({ ...base, points: { ...base.points, A: { ...base.points.A, origin: 'auxiliary' } } }),
        'target',
      ),
    ).toBeNull();
  });
});
