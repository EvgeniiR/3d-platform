import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { vMid } from '../../math/vec3';
import { auxiliaryId, canonicalLine, factKey, freezeSnapshot, planeId, stableKey } from '../claim/identity';
import { resolvePoint } from '../claim/truth';
import type { Claim, PointRecord, ProofSnapshot, RuleSpec, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { definitionRegularBase } from '../rules/definitionRegular';
import {
  incidenceDefinition,
  incidenceLineInPlane,
  perpendicularPlaneDirection,
  perpendicularTwoDirections,
} from '../rules/pilotIncidence';
import { pyramidBaseVolumeRecipe } from './pyramidVolume';
import { volumeBaseHeight, volumeAffineScale, distanceFromVolume } from '../rules/tetraVolume';
import { areaRightTriangle } from '../rules/triangleArea';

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
  it('matches original incidence and perpendicular proposers by exact binding identity', () => {
    const { scene, base } = fixture(),
      result = recipe(base);
    const snapshot = createFigureSnapshot(scene, result.witnesses, { ...base.planes, ...result.planes }, result.auxiliaries)!;
    const o = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'C' });
    const m = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
    const axial = planeId(['S', o, m]);
    // These line orders are the measured radius and height producers' actual output convention.
    const radius = canonicalLine([m, o]),
      height = canonicalLine(['S', o]);
    const common: Claim[] = [
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: height },
      { kind: 'orthogonal-directions', first: ['A', 'B'], second: radius },
      { kind: 'line-in-plane', line: height, plane: axial },
      { kind: 'line-in-plane', line: radius, plane: axial },
      { kind: 'on-line', point: o, line: height },
      { kind: 'on-line', point: o, line: radius },
    ];
    const matches = (rule: RuleSpec, claims: readonly Claim[]) => {
      let spent = 0;
      const proposals = [
        ...rule.propose({ snapshot, facts: claims.map((claim) => ({ claim, key: factKey(claim) })), spend: () => ++spent <= 500 }),
      ];
      expect(spent).toBeLessThan(500);
      const allowed = new Set(result.demands.filter(({ binding }) => binding.kind === rule.id).map(({ binding }) => stableKey(binding)));
      const found = proposals.filter(({ binding }) => allowed.has(stableKey(binding)));
      expect(found.length, rule.id).toBeGreaterThan(0);
      for (const proposal of found)
        expect(
          rule.check(
            snapshot,
            proposal.binding,
            proposal.premises.map((key) => claims.find((claim) => factKey(claim) === key)!),
          ),
          rule.id,
        ).not.toBeNull();
    };
    matches(perpendicularTwoDirections, common);
    matches(perpendicularPlaneDirection, [
      { kind: 'line-perp-plane', line: height, plane: 'target' },
      { kind: 'line-in-plane', line: radius, plane: 'target' },
    ]);
    matches(incidenceLineInPlane, [
      { kind: 'in-plane', point: m, plane: axial },
      { kind: 'in-plane', point: o, plane: axial },
      { kind: 'length-sq', segment: radius, value: parseExact('4') },
    ]);
    const foot = auxiliaryId({ kind: 'foot-line', point: o, line: ['S', m] });
    const lateral = planeId(['S', 'A', 'B']);
    matches(volumeBaseHeight, [
      { kind: 'triangle-area-sq', triangle: ['S', 'A', 'B'], value: parseExact('52') },
      ...['S', 'A', 'B', foot].map((point): Claim => ({ kind: 'in-plane', point, plane: lateral })),
      { kind: 'line-perp-plane', line: canonicalLine([o, foot]), plane: lateral },
      { kind: 'length-sq', segment: canonicalLine([o, foot]), value: parseExact('36/13') },
    ]);
    matches(volumeAffineScale, [
      { kind: 'division', point: o, a: 'A', b: 'C', t: parseExact('1/2') },
      ...['S', 'A', 'B'].map((point): Claim => ({ kind: 'in-plane', point, plane: lateral })),
      { kind: 'tetra-volume-sq', tetra: [o, 'S', 'A', 'B'], value: parseExact('16') },
    ]);
    matches(distanceFromVolume, [
      { kind: 'tetra-volume-sq', tetra: ['S', 'A', 'B', 'C'], value: parseExact('64') },
      { kind: 'triangle-area-sq', triangle: ['A', 'B', 'C'], value: parseExact('64') },
      ...['A', 'B', 'C'].map((point): Claim => ({ kind: 'in-plane', point, plane: 'target' })),
    ]);
    for (const { binding } of result.demands) {
      if (binding.kind === 'perpendicular.two-directions') {
        expect(binding.line).toEqual(canonicalLine(binding.line));
        expect(binding.first).toEqual(canonicalLine(binding.first));
        expect(binding.second).toEqual(canonicalLine(binding.second));
      }
      if ((binding.kind === 'incidence.definition' || binding.kind === 'incidence.affine') && binding.carrier.kind === 'line')
        expect(binding.carrier.line).toEqual(canonicalLine(binding.carrier.line));
      if (binding.kind === 'construction.foot-line') {
        const definition = snapshot.points[binding.foot].definition;
        expect(definition.kind).toBe('foot-line');
        if (definition.kind === 'foot-line') expect(binding.line).toEqual(definition.line);
      }
    }
  });

  it('keeps the actual base carrier and independent lateral volume chain across native triples', () => {
    const triples: Triple[] = [
      ['A', 'B', 'C'],
      ['A', 'C', 'B'],
      ['B', 'A', 'C'],
      ['B', 'C', 'A'],
      ['C', 'A', 'B'],
      ['C', 'B', 'A'],
      ['A', 'B', 'D'],
      ['A', 'C', 'D'],
      ['D', 'C', 'B'],
    ];
    for (const triple of triples) {
      const { scene, base } = fixture(triple);
      const before = stableKey(base),
        result = recipe(base);
      expect(Object.keys(result.auxiliaries)).toHaveLength(3);
      expect(Object.keys(result.planes).length).toBeLessThanOrEqual(3);
      const prepared = createFigureSnapshot(scene, result.witnesses, { ...base.planes, ...result.planes }, result.auxiliaries)!;
      expect(FIGURE_AUTHORITY.validate(prepared)).toBe(true);
      expect(prepared.figure).toEqual(base.figure);
      const areaFacts: Claim[] = [
        { kind: 'orthogonal-directions', first: ['A', 'B'], second: ['B', 'C'] },
        { kind: 'length-sq', segment: ['A', 'B'], value: parseExact('16') },
        { kind: 'length-sq', segment: ['B', 'C'], value: parseExact('16') },
      ];
      let spent = 0;
      const areaBindings = new Set(
        result.demands.filter(({ binding }) => binding.kind === 'area.right-triangle').map(({ binding }) => stableKey(binding)),
      );
      const proposals = [
        ...areaRightTriangle.propose({
          snapshot: prepared,
          facts: areaFacts.map((claim) => ({ claim, key: factKey(claim) })),
          spend: () => ++spent <= 100,
        }),
      ];
      expect(proposals.some(({ binding }) => areaBindings.has(stableKey(binding)))).toBe(true);
      expect(spent).toBeLessThan(100);
      expect(result.demands.map(({ binding }) => binding)).toContainEqual({
        kind: 'distance.from-volume',
        point: 'S',
        plane: 'target',
        base: ['A', 'B', 'C'],
      });
      const declaration = definitionRegularBase.check(
        prepared,
        { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C', 'D'] },
        [],
      );
      expect(declaration).not.toBeNull();
      const memberships = [...declaration!.outputs, ...Object.values(prepared.sources).map(({ claim }) => claim)];
      for (const point of ['A', 'B', 'C']) expect(memberships).toContainEqual({ kind: 'in-plane', point, plane: 'target' });
      const scaling = result.demands.filter(({ binding }) => binding.kind === 'volume.affine-scale');
      expect(scaling).toHaveLength(1);
      expect(scaling[0].binding).toMatchObject({ fixed: expect.arrayContaining(['S', 'A', 'B']), a: 'A', b: 'C' });
      expect(result.ruleIds).toContain('metric.right-triangle-altitude');
      expect(result.ruleIds).not.toContain('angle.line-plane-distance');
      expect(stableKey(base)).toBe(before);
      expect(Object.isFrozen(result.demands)).toBe(true);
      expect(recipe(base)).toEqual(result);
    }
  });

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
