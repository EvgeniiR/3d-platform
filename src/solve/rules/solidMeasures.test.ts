import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radDiv, radFromInt, radMul, radSquare } from '../../math/rad';
import { rat } from '../../math/rational';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, canonicalSurfaceTerms, factKey, freezeSnapshot } from '../claim/identity';
import { figureFaces } from '../claim/sectionTruth';
import type { Claim, PointRecord, RuleBinding, Square, Tetra, Triple } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { hasGeneralBase } from './figureCapabilities';
import {
  SOLID_MEASURE_RULES,
  areaNativeCongruentFaces,
  areaRegularFan,
  areaTrianglePolygon,
  solidOctahedronVolume,
  solidSurfaceSum,
  solidTetrahedronVolume,
} from './solidMeasures';

const baseAreas: Record<string, string> = { '3': '3', '4': '16', '6': '108', '8': '64*(3+2*sqrt(2))', '12': '144*(7+4*sqrt(3))' };
const lateralAreas: Record<string, string> = { '3': '28/3', '4': '10', '6': '12', '8': '12+2*sqrt(2)', '12': '16+4*sqrt(3)' };
/** Textbook measures are explicit isolated theorem premises, never coordinate-derived source givens. */
function fixture(kind = 'box', n = '4', scale = '1') {
  const scene = templateScene(kind, { n, a: `2*(${scale})`, b: `3*(${scale})`, c: `5*(${scale})`, h: `3*(${scale})` });
  const initial = createFigureSnapshot(scene, [], {}, {})!,
    figure = initial.figure!;
  if (hasGeneralBase(figure)) throw new Error('Expected a regular native fixture');
  const base =
    figure.kind === 'box' || figure.kind === 'regular-prism'
      ? figure.bottom
      : figure.kind === 'regular-pyramid'
        ? figure.base
        : figure.kind === 'regular-octahedron'
          ? figure.equator
          : figure.vertices.slice(0, 3);
  const auxiliaries: Record<string, PointRecord> = {};
  const add = (definition: PointRecord['definition']) => {
    const id = auxiliaryId(definition);
    auxiliaries[id] = { origin: 'auxiliary', definition };
    return id;
  };
  const centre =
    base.length === 3
      ? add({ kind: 'division', a: base[2], b: add({ kind: 'midpoint', a: base[0], b: base[1] }), t: q('2/3') })
      : add({ kind: 'midpoint', a: base[0], b: base[base.length / 2] });
  const snapshot = createFigureSnapshot(scene, [], { base: { triple: [base[0], base[1], base[2]] } }, auxiliaries)!;
  const faces = figureFaces(figure),
    vertices = [...new Set(faces.flat())].sort(),
    s4 = radSquare(radSquare(q(scale)));
  const factors =
    kind === 'cube'
      ? faces.map(() => '16')
      : kind === 'box'
        ? ['36', '36', '100', '225', '100', '225']
        : kind === 'prism'
          ? [baseAreas[n], baseAreas[n], ...faces.slice(2).map(() => '36')]
          : kind === 'pyramid'
            ? [baseAreas[n], ...faces.slice(1).map(() => lateralAreas[n])]
            : faces.map(() => '3');
  const areas: Extract<Claim, { kind: 'polygon-area-sq' }>[] = faces.map((cycle, i) => ({
    kind: 'polygon-area-sq',
    cycle,
    value: radMul(q(factors[i]), s4),
  }));
  return { scene, snapshot, figure, base, centre, faces, vertices, areas, s4 };
}
function allPremisesRequired(
  rule: typeof solidSurfaceSum,
  snapshot: ReturnType<typeof fixture>['snapshot'],
  binding: RuleBinding,
  premises: Claim[],
) {
  expect(rule.check(snapshot, binding, premises)).not.toBeNull();
  for (let at = 0; at < premises.length; at++)
    expect(
      rule.check(
        snapshot,
        binding,
        premises.filter((_, i) => i !== at),
      ),
      `missing ${at}`,
    ).toBeNull();
}
const scaled = (value: string, scale: string, power: number) => {
  let result = q(value);
  for (let i = 0; i < power; i++) result = radMul(result, q(scale));
  return result;
};

describe('native solid measure leaves', () => {
  it('lifts positive triangle and full native tetrahedron roots without changing their measures', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)']) {
      const f = fixture('tetrahedron', '3', scale),
        triangle: Triple = [f.faces[0][0], f.faces[0][1], f.faces[0][2]],
        tetra = f.vertices as unknown as Tetra;
      const area: Claim = { kind: 'triangle-area-sq', triangle, value: scaled('3', scale, 4) };
      for (const cycle of [triangle, [...triangle].reverse() as unknown as Triple]) {
        const binding = { kind: 'area.triangle-polygon' as const, cycle };
        allPremisesRequired(areaTrianglePolygon, f.snapshot, binding, [area]);
        expect(areaTrianglePolygon.check(f.snapshot, binding, [area])?.outputs).toEqual([
          { kind: 'polygon-area-sq', cycle, value: area.value },
        ]);
      }
      const volume: Claim = { kind: 'tetra-volume-sq', tetra, value: scaled('8/9', scale, 6) };
      const binding = { kind: 'solid.tetrahedron-volume' as const, vertices: [...tetra].reverse() as unknown as Tetra };
      allPremisesRequired(solidTetrahedronVolume, f.snapshot, binding, [volume]);
      expect(
        solidTetrahedronVolume.check(f.snapshot, { ...binding, vertices: [tetra[0], tetra[1], tetra[2], tetra[2]] }, [volume]),
      ).toBeNull();
      expect(solidTetrahedronVolume.check(f.snapshot, binding, [{ ...volume, value: q('0') }])).toBeNull();
      expect(
        areaTrianglePolygon.check(f.snapshot, { kind: 'area.triangle-polygon', cycle: triangle }, [{ ...area, value: q('0') }]),
      ).toBeNull();
      const box = fixture();
      expect(
        solidTetrahedronVolume.check(box.snapshot, { kind: 'solid.tetrahedron-volume', vertices: ['A', 'B', 'C', 'A1'] }, [
          { kind: 'tetra-volume-sq', tetra: ['A', 'B', 'C', 'A1'], value: q('25') },
        ]),
      ).toBeNull();
    }
  });

  it('uses regularity, the actual centre and a measured central triangle for each supported fan', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const scale of ['1/3', 'sqrt(2)']) {
        const f = fixture('prism', n, scale),
          cycle = f.base,
          triangle: Triple = [f.centre, cycle[0], cycle[1]];
        const measured: Claim = { kind: 'triangle-area-sq', triangle, value: radDiv(f.areas[0].value, radFromInt(Number(n) ** 2))! };
        const premises: Claim[] = [{ kind: 'regular-polygon', cycle }, { kind: 'polygon-centre', point: f.centre, cycle }, measured];
        const binding = { kind: 'area.regular-fan' as const, cycle, centre: f.centre };
        allPremisesRequired(areaRegularFan, f.snapshot, binding, premises);
        expect(areaRegularFan.check(f.snapshot, binding, premises)?.outputs).toEqual([f.areas[0]]);
        expect(
          areaRegularFan.check(f.snapshot, { ...binding, cycle: [cycle[1], cycle[0], ...cycle.slice(2).reverse()] }, premises),
        ).not.toBeNull();
        expect(areaRegularFan.check(f.snapshot, { ...binding, centre: cycle[0] }, premises)).toBeNull();
        expect(
          areaRegularFan.check(f.snapshot, binding, [...premises.slice(0, 2), { ...measured, triangle: [f.centre, cycle[0], cycle[2]] }]),
        ).toBeNull();
      }
  });

  it('sums every native face once and preserves positive exact nested-root terms', () => {
    const cases = [
      ['cube', '4'],
      ['box', '4'],
      ['tetrahedron', '3'],
      ['octahedron', '4'],
      ...['3', '4', '6', '8', '12'].flatMap((n) => [
        ['prism', n],
        ['pyramid', n],
      ]),
    ];
    for (const [kind, n] of cases)
      for (const scale of ['1/3', 'sqrt(2)']) {
        const f = fixture(kind, n, scale),
          binding = { kind: 'solid.surface-sum' as const, vertices: f.vertices, faces: f.faces };
        allPremisesRequired(solidSurfaceSum, f.snapshot, binding, f.areas);
        const output = solidSurfaceSum.check(f.snapshot, binding, f.areas)!;
        expect(output.outputs).toEqual([
          {
            kind: 'solid-surface-area',
            vertices: f.vertices,
            terms: canonicalSurfaceTerms(f.areas.map((c) => ({ coefficient: rat(1n), radicand: c.value }))),
          },
        ]);
        const faces = [...f.faces].reverse().map((face) => [...face].reverse());
        const reordered = solidSurfaceSum.check(
          f.snapshot,
          { ...binding, vertices: [...f.vertices].reverse(), faces },
          [...f.areas].reverse(),
        )!;
        expect(factKey(reordered.outputs[0])).toBe(factKey(output.outputs[0]));
        expect(
          solidSurfaceSum.check(f.snapshot, { ...binding, faces: [...f.faces.slice(1), f.faces[1]] }, [...f.areas.slice(1), f.areas[1]]),
        ).toBeNull();
        expect(solidSurfaceSum.check(f.snapshot, { ...binding, vertices: f.vertices.slice(1) }, f.areas)).toBeNull();
        expect(
          solidSurfaceSum.check(
            f.snapshot,
            binding,
            f.areas.map((c, i) => (i ? c : { ...c, value: q('-1') })),
          ),
        ).toBeNull();
      }
  });

  it('transfers only requested other faces within one certified native orbit', () => {
    for (const [kind, n, indices] of [
      ['box', '4', [0, 1]],
      ['prism', '8', [0, 1]],
      ['prism', '12', [2, 4, 8]],
      ['pyramid', '12', [1, 4, 8]],
      ['tetrahedron', '3', [0, 2]],
      ['octahedron', '4', [1, 4, 7]],
    ] as const)
      for (const scale of ['1/3', 'sqrt(2)']) {
        const f = fixture(kind, n, scale),
          faces = indices.map((i) => f.faces[i]),
          representative = faces[0],
          premises = [f.areas[indices[0]]];
        const binding = { kind: 'area.native-congruent-faces' as const, representative, faces };
        allPremisesRequired(areaNativeCongruentFaces, f.snapshot, binding, premises);
        const output = areaNativeCongruentFaces.check(f.snapshot, binding, premises)!;
        expect(output.outputs).toEqual(indices.slice(1).map((i) => f.areas[i]));
        expect(output.introduces).toEqual([]);
        expect(areaNativeCongruentFaces.check(f.snapshot, { ...binding, faces: faces.slice(1) }, premises)).toBeNull();
        expect(
          areaNativeCongruentFaces.check(f.snapshot, { ...binding, faces: [...faces, [...representative].reverse()] }, premises),
        ).toBeNull();
        expect(areaNativeCongruentFaces.check(f.snapshot, { ...binding, faces: [representative, f.vertices] }, premises)).toBeNull();
        const reordered = areaNativeCongruentFaces.check(
          f.snapshot,
          { ...binding, faces: [...faces].reverse().map((face) => [...face].reverse()) },
          premises,
        )!;
        expect(new Set(reordered.outputs.map(factKey))).toEqual(new Set(output.outputs.map(factKey)));
      }
  });

  it('requires three independently proved equal box edges for cross-axis cube transfers', () => {
    const f = fixture('cube'),
      binding = { kind: 'area.native-congruent-faces' as const, representative: f.faces[0], faces: f.faces };
    const metrics: Claim[] = [
      ['A', 'B'],
      ['A', 'D'],
      ['A', 'A1'],
    ].map((segment) => ({ kind: 'length-sq', segment: [segment[0], segment[1]], value: q('4') }));
    allPremisesRequired(areaNativeCongruentFaces, f.snapshot, binding, [f.areas[0], ...metrics]);
    expect(
      areaNativeCongruentFaces.check(f.snapshot, { ...binding, faces: [f.faces[0], f.faces[2]] }, [f.areas[0], ...metrics])?.outputs,
    ).toEqual([f.areas[2]]);
    const box = fixture('box');
    const unequal: Claim[] = [
      metrics[0],
      { ...metrics[1], kind: 'length-sq', segment: ['A', 'D'], value: q('9') },
      { ...metrics[2], kind: 'length-sq', segment: ['A', 'A1'], value: q('25') },
    ];
    expect(
      areaNativeCongruentFaces.check(box.snapshot, { ...binding, faces: [box.faces[0], box.faces[2]] }, [box.areas[0], ...unequal]),
    ).toBeNull();
    const prism = fixture('prism', '4');
    expect(
      areaNativeCongruentFaces.check(
        prism.snapshot,
        { kind: 'area.native-congruent-faces', representative: prism.faces[0], faces: [prism.faces[0], prism.faces[2]] },
        [prism.areas[0]],
      ),
    ).toBeNull();
    const pyramid = fixture('pyramid');
    expect(
      areaNativeCongruentFaces.check(
        pyramid.snapshot,
        { kind: 'area.native-congruent-faces', representative: pyramid.faces[1], faces: [pyramid.faces[1], pyramid.faces[0]] },
        [pyramid.areas[1]],
      ),
    ).toBeNull();
  });

  it('derives octahedron volume from two positive perpendicular heights, with no free volume premise', () => {
    for (const scale of ['1/3', '1', 'sqrt(2)']) {
      const f = fixture('octahedron', '4', scale);
      if (f.figure.kind !== 'regular-octahedron') throw new Error('Octahedron fixture required');
      const equator = f.figure.equator,
        poles = f.figure.poles;
      const binding = { kind: 'solid.octahedron-volume' as const, vertices: f.vertices, equator, poles, centre: f.centre, plane: 'base' };
      const inputs = (equator: Square, poles: readonly [string, string]): Claim[] => [
        { kind: 'polygon-area-sq', cycle: equator, value: scaled('16', scale, 4) },
        ...[...equator, f.centre].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
        ...poles.flatMap((pole): Claim[] => [
          { kind: 'line-perp-plane', line: [pole, f.centre], plane: 'base' },
          { kind: 'length-sq', segment: [pole, f.centre], value: scaled('2', scale, 2) },
        ]),
      ];
      const premises = inputs(equator, poles);
      allPremisesRequired(solidOctahedronVolume, f.snapshot, binding, premises);
      expect(solidOctahedronVolume.check(f.snapshot, binding, premises)?.outputs).toEqual([
        { kind: 'solid-volume-sq', vertices: f.vertices, value: scaled('128/9', scale, 6) },
      ]);
      const reverse: Square = [equator[3], equator[2], equator[1], equator[0]],
        swapped = [poles[1], poles[0]] as const;
      expect(
        solidOctahedronVolume.check(f.snapshot, { ...binding, equator: reverse, poles: swapped }, inputs(reverse, swapped)),
      ).not.toBeNull();
      for (const axis of [0, 1]) {
        const alternate: Square = [poles[0], equator[(axis + 1) % 4], poles[1], equator[(axis + 3) % 4]];
        const alternatePoles = [equator[axis], equator[(axis + 2) % 4]] as const;
        const snapshot = createFigureSnapshot(
          f.scene,
          [],
          { base: { triple: [alternate[0], alternate[1], alternate[2]] } },
          Object.fromEntries(Object.entries(f.snapshot.points).filter(([, record]) => record.origin === 'auxiliary')),
        )!;
        expect(
          solidOctahedronVolume.check(
            snapshot,
            { ...binding, equator: alternate, poles: alternatePoles },
            inputs(alternate, alternatePoles),
          ),
        ).not.toBeNull();
      }
      expect(solidOctahedronVolume.check(f.snapshot, { ...binding, poles: [equator[0], poles[1]] }, premises)).toBeNull();
      expect(
        solidOctahedronVolume.check(f.snapshot, { ...binding, equator: [equator[0], equator[2], equator[1], equator[3]] }, premises),
      ).toBeNull();
      expect(
        solidOctahedronVolume.check(f.snapshot, binding, [
          ...premises.slice(0, -1),
          { kind: 'length-sq', segment: [poles[1], f.centre], value: q('0') },
        ]),
      ).toBeNull();
    }
  });

  it('rejects absent native authority and keeps all proposal enumeration charged', () => {
    const f = fixture('cube'),
      binding = { kind: 'solid.surface-sum' as const, vertices: f.vertices, faces: f.faces };
    expect(solidSurfaceSum.check(freezeSnapshot({ ...f.snapshot, admission: undefined }), binding, f.areas)).toBeNull();
    const facts = f.areas.map((claim) => ({ claim, key: factKey(claim) }));
    for (const rule of SOLID_MEASURE_RULES) {
      expect([...rule.propose({ snapshot: f.snapshot, facts, spend: () => false })]).toEqual([]);
      let spent = 0;
      [...rule.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= 120 })];
      expect(spent).toBeLessThanOrEqual(121);
    }
    const available = [f.areas[0]].map((claim) => ({ claim, key: factKey(claim) }));
    const proposals = [...areaNativeCongruentFaces.propose({ snapshot: f.snapshot, facts: available, spend: () => true })];
    expect(proposals.some((p) => p.binding.kind === 'area.native-congruent-faces' && p.binding.faces.length === 2)).toBe(true);
    expect(
      proposals.every((p) =>
        areaNativeCongruentFaces.check(
          f.snapshot,
          p.binding,
          p.premises.map((key) => available.find((f) => f.key === key)!.claim),
        ),
      ),
    ).toBe(true);
  });
});
