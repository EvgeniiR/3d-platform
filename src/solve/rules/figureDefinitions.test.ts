import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { parseExact } from '../../math/parse';
import { radMul } from '../../math/rad';
import { radToPlain } from '../../math/format';
import { vCentroid } from '../../math/vec3';
import { factKey, freezeSnapshot } from '../claim/identity';
import { holds, resolvePoint } from '../claim/truth';
import type { Claim, RuleBinding, RuleSpec } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { metricPythagoras } from './pilotMetric';
import { line, orthogonal } from './pilotIncidence';
import { definitionBox, definitionPrism } from './definitionBoxPrism';
import { definitionRegularBase, pyramidHeightDirection, pyramidStatedHeight } from './definitionRegular';

function checked(
  rule: RuleSpec,
  snapshot: NonNullable<ReturnType<typeof createFigureSnapshot>>,
  binding: RuleBinding,
  premises: readonly Claim[] = [],
) {
  const result = rule.check(snapshot, binding, premises);
  expect(result, binding.kind).not.toBeNull();
  result!.outputs.forEach((claim) => expect(holds(snapshot, claim), factKey(claim)).toBe(true));
  premises.forEach((_claim, omitted) =>
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_entry, at) => at !== omitted),
      ),
    ).toBeNull(),
  );
  return result!.outputs;
}
describe('definition facts from independently checked figure sources', () => {
  it('declares box axes and native face incidence over unequal edge and scale grids', () => {
    for (const a of ['1/3', '2', 'sqrt(2)'])
      for (const b of ['1/2', '3', 'sqrt(3)'])
        for (const c of ['1', '4']) {
          const scene = templateScene('box', { a, b, c });
          const snapshot = createFigureSnapshot(
            scene,
            ['A'],
            { base: { triple: ['A', 'B', 'C'] }, side: { triple: ['A1', 'B1', 'A'] }, diagonal: { triple: ['A', 'C', 'B1'] } },
            {},
          )!;
          const claims = checked(definitionBox, snapshot, { kind: 'definition.box', source: 'figure' });
          expect(claims).toContainEqual({ kind: 'in-plane', point: 'D', plane: 'base' });
          expect(claims).toContainEqual({ kind: 'in-plane', point: 'B', plane: 'side' });
          expect(claims).toContainEqual({ kind: 'equal-directed-segments', first: ['A', 'B'], second: ['A1', 'B1'] });
          expect(claims.some((claim) => claim.kind === 'length-sq')).toBe(false);
          expect(claims.some((claim) => claim.kind === 'in-plane' && claim.plane === 'diagonal')).toBe(false);
        }
  });
  it('declares prism translation and four-vertex lateral face membership for both native bases', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const side of ['1', '2', 'sqrt(2)'])
        for (const h of ['1/2', '3']) {
          const scene = templateScene('prism', { n, a: side, h });
          const snapshot = createFigureSnapshot(
            scene,
            ['A1'],
            { base: { triple: ['A', 'B', 'C'] }, top: { triple: ['A1', 'B1', 'C1'] }, lateral: { triple: ['A1', 'B1', 'A'] } },
            {},
          )!;
          const claims = checked(definitionPrism, snapshot, { kind: 'definition.prism', source: 'figure' });
          expect(claims).toContainEqual({ kind: 'in-plane', point: 'B', plane: 'lateral' });
          expect(claims).toContainEqual({ kind: 'equal-directed-segments', first: ['A', 'A1'], second: ['B', 'B1'] });
          expect(claims).toContainEqual({ kind: 'line-perp-plane', line: ['B', 'B1'], plane: 'base' });
          expect(claims.some((claim) => claim.kind === 'length-sq')).toBe(false);
        }
  });
  it('does not treat an auxiliary coincident with a native vertex as a declared face carrier', () => {
    const scene = templateScene('box', { a: '3', b: '4', c: '5' });
    const copied = scene.points.find((point) => point.id === 'A1')!;
    scene.points.push({ ...structuredClone(copied), id: 'Coincident', name: 'Coincident', role: 'aux' });
    const snapshot = createFigureSnapshot(scene, ['Coincident'], { apparent: { triple: ['A', 'B', 'Coincident'] } }, {})!;
    const claims = checked(definitionBox, snapshot, { kind: 'definition.box', source: 'figure' });
    expect(holds(snapshot, { kind: 'in-plane', point: 'B1', plane: 'apparent' })).toBe(true);
    expect(claims.some((claim) => 'plane' in claim && claim.plane === 'apparent')).toBe(false);
  });
  it('admits exactly the native regular cycles and keeps shared tetrahedron edges atomic', () => {
    for (const kind of ['prism', 'pyramid', 'tetrahedron'])
      for (const n of kind === 'tetrahedron' ? ['3'] : ['3', '4', '6', '8', '12']) {
        const snapshot = createFigureSnapshot(templateScene(kind, { n, a: '4', h: '3' }), [], {}, {})!;
        const proposals = [...definitionRegularBase.propose({ snapshot, facts: [], spend: () => true })];
        expect(proposals).toHaveLength(kind === 'prism' ? 2 : kind === 'tetrahedron' ? 4 : 1);
        for (const proposal of proposals) {
          const claims = checked(definitionRegularBase, snapshot, proposal.binding);
          expect(claims.some((claim) => claim.kind === 'regular-polygon')).toBe(true);
          expect(claims.some((claim) => claim.kind === 'length-sq')).toBe(false);
        }
        if (kind === 'tetrahedron')
          expect(Object.values(snapshot.sources).filter((source) => source.claim.kind === 'length-sq')).toHaveLength(6);
        const source = snapshot.figure!;
        if (source.kind === 'regular-pyramid' && source.base.length === 6) {
          const invalid = [...source.base];
          [invalid[1], invalid[2]] = [invalid[2], invalid[1]];
          expect(
            definitionRegularBase.check(snapshot, { kind: 'definition.regular-base', source: 'figure', cycle: invalid }, []),
          ).toBeNull();
        }
      }
  });
  it('provides square side right angles so diagonals and triangle areas are derived, not admitted', () => {
    const snapshot = createFigureSnapshot(templateScene('pyramid', { n: '4', a: '4', h: '3' }), [], {}, {})!;
    const claims = checked(definitionRegularBase, snapshot, {
      kind: 'definition.regular-base',
      source: 'figure',
      cycle: ['A', 'B', 'C', 'D'],
    });
    expect(claims.filter((claim) => claim.kind === 'orthogonal-directions')).toHaveLength(4);
    const angle = orthogonal(line('A', 'B'), line('B', 'C'));
    expect(claims.map(factKey)).toContain(factKey(angle));
    const sources = Object.values(snapshot.sources).map((source) => source.claim);
    const ab = sources.find((claim) => claim.kind === 'length-sq' && factKey({ ...claim, segment: ['A', 'B'] }) === factKey(claim))!;
    const bc = sources.find((claim) => claim.kind === 'length-sq' && factKey({ ...claim, segment: ['B', 'C'] }) === factKey(claim))!;
    expect(sources.some((claim) => claim.kind === 'length-sq' && factKey({ ...claim, segment: ['A', 'C'] }) === factKey(claim))).toBe(
      false,
    );
    expect(metricPythagoras.check(snapshot, { kind: 'metric.pythagoras', at: 'B', a: 'A', b: 'C' }, [angle, ab, bc])).toEqual({
      outputs: [{ kind: 'length-sq', segment: ['A', 'C'], value: parseExact('32') }],
      introduces: [],
    });
  });
  it('requires a proved base centre for height direction and never admits a tetrahedron height value', () => {
    for (const kind of ['pyramid', 'tetrahedron'])
      for (const n of kind === 'tetrahedron' ? ['3'] : ['3', '4', '6']) {
        const scene = templateScene(kind, { n, a: '4', h: '3' });
        const apex = kind === 'pyramid' ? 'S' : 'D',
          cycle = scene.points.filter((point) => point.id !== apex).map((point) => point.id);
        const initial = createFigureSnapshot(scene, [], {}, {})!;
        const centroid = vCentroid(cycle.map((point) => resolvePoint(initial, point)!));
        scene.points.push({
          id: 'O',
          name: 'O',
          role: 'aux',
          def: { kind: 'coords', x: radToPlain(centroid.x), y: radToPlain(centroid.y), z: radToPlain(centroid.z) },
        });
        const snapshot = createFigureSnapshot(scene, ['O'], { base: { triple: ['A', 'B', 'C'] } }, {})!;
        const centre: Claim = { kind: 'polygon-centre', point: 'O', cycle };
        const outputs = checked(pyramidHeightDirection, snapshot, { kind: 'pyramid.height-direction', apex, centre: 'O', base: 'base' }, [
          centre,
        ]);
        expect(outputs).toHaveLength(1);
        expect(outputs[0].kind).toBe('line-perp-plane');
        if (kind === 'tetrahedron')
          expect(
            pyramidStatedHeight.check(
              snapshot,
              { kind: 'pyramid.stated-height', apex, centre: 'O', base: (snapshot.figure as { basePlane: string }).basePlane },
              [centre],
            ),
          ).toBeNull();
        else {
          const stated = checked(
            pyramidStatedHeight,
            snapshot,
            { kind: 'pyramid.stated-height', apex, centre: 'O', base: (snapshot.figure as { basePlane: string }).basePlane },
            [centre],
          );
          expect(stated).toContainEqual({ kind: 'length-sq', segment: ['O', 'S'], value: radMul(parseExact('3'), parseExact('3')) });
        }
      }
  });
  it('withdraws every declaration rule when the retained raw source is corrupted', () => {
    const snapshot = createFigureSnapshot(
      templateScene('prism', { n: '3', a: '4', h: '3' }),
      [],
      { base: { triple: ['A', 'B', 'C'] } },
      {},
    )!;
    const admission = structuredClone(snapshot.admission!);
    admission.scene.template!.params.h = '7';
    const { id: _id, ...data } = snapshot;
    const forged = freezeSnapshot({ ...data, admission });
    expect(definitionPrism.check(forged, { kind: 'definition.prism', source: 'figure' }, [])).toBeNull();
    expect(
      definitionRegularBase.check(forged, { kind: 'definition.regular-base', source: 'figure', cycle: ['A', 'B', 'C'] }, []),
    ).toBeNull();
  });
});
