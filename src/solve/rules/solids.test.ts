import { describe, expect, it } from 'vitest';
import { parseExact as q } from '../../math/parse';
import { radMul, radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { auxiliaryId, factKey, freezeSnapshot, stableKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, PointRecord, RuleBinding, Triple } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from './figureSources';
import { sectionNativeFaces } from './sectionIncidence';
import { SOLID_RULES, solidPrismVolume, solidPyramidVolume, pyramidStatedHeightVolume } from './solids';

type SolidBinding = Extract<RuleBinding, { kind: 'solid.prism-volume' | 'solid.pyramid-volume' }>;
const areaFactors: Record<string, string> = { '3': '3', '4': '16', '6': '108', '8': '64*(3+2*sqrt(2))', '12': '144*(7+4*sqrt(3))' };
/** Isolated theorem premises: exact textbook area and height inputs, not coordinate-derived givens. */
function fixture(kind = 'prism', n = '4', scale = '1') {
  const s = q(scale),
    ss = radSquare(s);
  const scene = templateScene(kind, { n, a: `2*(${scale})`, b: `3*(${scale})`, c: `5*(${scale})`, h: `3*(${scale})` });
  const initial = createFigureSnapshot(scene, [], {}, {})!,
    figure = initial.figure!;
  const pyramid = figure.kind === 'regular-pyramid' || figure.kind === 'regular-tetrahedron';
  const base =
    figure.kind === 'box' || figure.kind === 'regular-prism'
      ? figure.bottom
      : figure.kind === 'regular-pyramid'
        ? figure.base
        : ['A', 'B', 'C'];
  const apex =
    figure.kind === 'box' || figure.kind === 'regular-prism' ? figure.top[0] : figure.kind === 'regular-pyramid' ? figure.apex : 'D';
  const auxiliaries: Record<string, PointRecord> = {};
  let foot = base[0];
  if (pyramid) {
    const add = (definition: PointRecord['definition']) => {
      const id = auxiliaryId(definition);
      auxiliaries[id] = { origin: 'auxiliary', definition };
      return id;
    };
    foot =
      base.length === 3
        ? add({ kind: 'division', a: base[2], b: add({ kind: 'midpoint', a: base[0], b: base[1] }), t: q('2/3') })
        : add({ kind: 'midpoint', a: base[0], b: base[base.length / 2] });
  }
  const snapshot = createFigureSnapshot(scene, [], { base: { triple: base.slice(0, 3) as unknown as Triple } }, auxiliaries)!;
  const vertices = [...new Set(sectionNativeFaces(figure).flat())].sort();
  const area = radMul(q(kind === 'box' ? '36' : kind === 'tetrahedron' ? '3' : areaFactors[n]), radSquare(ss));
  const height = radMul(q(kind === 'box' ? '25' : kind === 'cube' ? '4' : kind === 'tetrahedron' ? '8/3' : '9'), ss);
  const binding: SolidBinding = {
    kind: pyramid ? 'solid.pyramid-volume' : 'solid.prism-volume',
    vertices,
    base,
    basePlane: 'base',
    apex,
    foot,
  };
  const premises: Claim[] = [
    { kind: 'polygon-area-sq', cycle: base, value: area },
    ...[...new Set([...base, foot])].map((point): Claim => ({ kind: 'in-plane', point, plane: 'base' })),
    { kind: 'line-perp-plane', line: [apex, foot].sort() as [string, string], plane: 'base' },
    { kind: 'length-sq', segment: [apex, foot].sort() as [string, string], value: height },
  ];
  const expected = radMul(radMul(area, height), q(pyramid ? '1/9' : '1'));
  return { snapshot, binding, premises, expected, rule: pyramid ? solidPyramidVolume : solidPrismVolume };
}

describe('native whole-solid volume theorems', () => {
  it('derives the full volume over positive rational and radical scales with every premise indispensable', () => {
    for (const [kind, n] of [
      ['cube', '4'],
      ['box', '4'],
      ...['3', '4', '6', '8', '12'].map((n) => ['prism', n]),
      ['pyramid', '4'],
      ['pyramid', '3'],
      ['pyramid', '6'],
      ['tetrahedron', '3'],
    ])
      for (const scale of ['1/3', '1', 'sqrt(2)']) {
        const f = fixture(kind, n, scale);
        expect(FIGURE_AUTHORITY.validate(f.snapshot)).toBe(true);
        expect(
          f.premises.every((claim) => holds(f.snapshot, claim)),
          `${kind}/${n}/${scale}`,
        ).toBe(true);
        const result = f.rule.check(f.snapshot, f.binding, f.premises);
        expect(result, `${kind}/${n}/${scale}`).not.toBeNull();
        expect(result!.outputs).toEqual([{ kind: 'solid-volume-sq', vertices: f.binding.vertices, value: f.expected }]);
        for (let at = 0; at < f.premises.length; at++)
          expect(
            f.rule.check(
              f.snapshot,
              f.binding,
              f.premises.filter((_, i) => i !== at),
            ),
            `missing ${at}`,
          ).toBeNull();
        const variants = [[...f.binding.base].reverse(), [...f.binding.base.slice(1), f.binding.base[0]]];
        for (const base of variants) {
          const binding = { ...f.binding, base, vertices: [...f.binding.vertices].reverse() };
          const ordered: Claim[] = [
            f.premises[0],
            ...[...new Set([...base, binding.foot])].map((point): Claim => ({ kind: 'in-plane', point, plane: binding.basePlane })),
            ...f.premises.slice(-2),
          ];
          const output = f.rule.check(f.snapshot, binding, ordered);
          expect(output).not.toBeNull();
          expect(factKey(output!.outputs[0])).toBe(factKey(result!.outputs[0]));
        }
      }
  });

  it('proposes only measured native candidates and charges attempted joins', () => {
    for (const f of [fixture('box'), fixture('pyramid')]) {
      let spent = 0;
      const facts = f.premises.map((claim) => ({ claim, key: factKey(claim) }));
      const proposals = [...f.rule.propose({ snapshot: f.snapshot, facts, spend: () => ++spent <= 100 })];
      expect(spent).toBeLessThan(100);
      expect(proposals.some((p) => stableKey(p.binding) === stableKey(f.binding))).toBe(true);
      expect([...f.rule.propose({ snapshot: f.snapshot, facts, spend: () => false })]).toEqual([]);
      expect([...f.rule.propose({ snapshot: f.snapshot, facts: [], spend: () => true })]).toEqual([]);
      expect(f.rule).toMatchObject({ family: 'formula', chapter: 'volumes', cost: 3, print: 'step' });
    }
    expect(SOLID_RULES).toEqual([solidPrismVolume, solidPyramidVolume, pyramidStatedHeightVolume]);
  });

  it('accepts the original pyramid height for its own base without a constructed foot', () => {
    for (const n of ['3', '4', '6', '8', '12'])
      for (const scale of ['1/3', '1', 'sqrt(2)']) {
        const f = fixture('pyramid', n, scale);
        const { base, apex } = f.binding;
        const binding = { kind: 'solid.pyramid-stated-height-volume' as const, base, apex };
        const [area] = f.premises;
        const snapshot = createFigureSnapshot(f.snapshot.admission!.scene, [], {}, {})!;
        expect(pyramidStatedHeightVolume.check(snapshot, binding, [area])?.outputs[0]).toMatchObject({
          kind: 'solid-volume-sq',
          value: f.expected,
        });
        expect(pyramidStatedHeightVolume.check(snapshot, binding, [])).toBeNull();
        expect(pyramidStatedHeightVolume.check(snapshot, { ...binding, base: [apex, ...base.slice(1)] }, [area])).toBeNull();
        expect(pyramidStatedHeightVolume.check(snapshot, { ...binding, apex: base[0] }, [area])).toBeNull();
      }
    const indirectDimensions: Record<string, string>[] = [
      { heightMode: 'lateral-edge', lateralEdge: '5' },
      { heightMode: 'apothem', apothem: '5' },
    ];
    for (const params of indirectDimensions) {
      const scene = templateScene('pyramid', { n: '4', a: '2', ...params });
      const snapshot = createFigureSnapshot(scene, [], {}, {})!;
      const f = fixture('pyramid');
      expect(snapshot.figure).toMatchObject({
        kind: 'regular-pyramid',
        mode: params.heightMode === 'lateral-edge' ? 'side-lateral-edge' : 'side-apothem',
      });
      expect(
        pyramidStatedHeightVolume.check(
          snapshot,
          { kind: 'solid.pyramid-stated-height-volume', base: f.binding.base, apex: f.binding.apex },
          [f.premises[0]],
        ),
      ).toBeNull();
    }
  });

  it('allows a box side as the complete base and the opposite prism ring with endpoint feet', () => {
    const f = fixture('box');
    for (const [base, apex, foot, area, height] of [
      [['A', 'B', 'B1', 'A1'], 'D', 'A', '100', '9'],
      [['A1', 'B1', 'C1', 'D1'], 'A', 'A1', '36', '25'],
    ] as const) {
      const snapshot = createFigureSnapshot(f.snapshot.admission!.scene, [], { face: { triple: [base[0], base[1], base[2]] } }, {})!;
      const binding: SolidBinding = { ...f.binding, base, basePlane: 'face', apex, foot };
      const inputs: Claim[] = [
        { kind: 'polygon-area-sq', cycle: base, value: q(area) },
        ...base.map((point): Claim => ({ kind: 'in-plane', point, plane: 'face' })),
        { kind: 'line-perp-plane', line: [apex, foot].sort() as [string, string], plane: 'face' },
        { kind: 'length-sq', segment: [apex, foot], value: q(height) },
      ];
      expect(solidPrismVolume.check(snapshot, binding, inputs)?.outputs).toEqual([
        { kind: 'solid-volume-sq', vertices: binding.vertices, value: q('900') },
      ]);
    }
  });

  it('rejects partial solids, nonnative bases, false heights and metric substitutions', () => {
    const f = fixture('box');
    const bad: SolidBinding[] = [
      { ...f.binding, vertices: f.binding.vertices.slice(1) },
      { ...f.binding, vertices: [...f.binding.vertices, 'A'] },
      { ...f.binding, vertices: ['alias', ...f.binding.vertices.slice(1)] },
      { ...f.binding, base: ['A', 'B', 'C'] },
      { ...f.binding, base: ['A', 'C', 'B', 'D'] },
      { ...f.binding, base: ['A', 'B', 'C1', 'D1'] },
      { ...f.binding, apex: 'A' },
      { ...f.binding, foot: 'B' },
      { ...f.binding, foot: f.binding.apex },
      { ...f.binding, basePlane: 'missing' },
      { ...f.binding, kind: 'solid.pyramid-volume' },
    ];
    for (const binding of bad)
      expect((binding.kind === 'solid.pyramid-volume' ? solidPyramidVolume : f.rule).check(f.snapshot, binding, f.premises)).toBeNull();
    for (const value of ['0', '-1', '1'])
      for (const at of [0, f.premises.length - 1]) {
        const altered = f.premises.map((claim, i) =>
          i === at && (claim.kind === 'polygon-area-sq' || claim.kind === 'length-sq') ? { ...claim, value: q(value) } : claim,
        );
        expect(f.rule.check(f.snapshot, f.binding, altered)).toBeNull();
      }
    const differentHeight = [...f.premises.slice(0, -1), { kind: 'length-sq' as const, segment: ['A', 'B'] as const, value: q('4') }];
    expect(f.rule.check(f.snapshot, f.binding, differentHeight)).toBeNull();
  });

  it('requires independently revalidated native source authority even when all metric claims are true', () => {
    const f = fixture('pyramid');
    const admission = structuredClone(f.snapshot.admission!);
    admission.scene.template!.params.h = '7';
    const inverse = structuredClone(f.snapshot.admission!);
    inverse.scene.template!.params.heightMode = 'apothem';
    inverse.scene.template!.params.apothem = 'sqrt(10)';
    for (const snapshot of [
      freezeSnapshot({ ...f.snapshot, admission: undefined }),
      freezeSnapshot({ ...f.snapshot, figure: undefined }),
      freezeSnapshot({ ...f.snapshot, admission }),
      freezeSnapshot({ ...f.snapshot, admission: inverse }),
    ])
      expect(f.rule.check(snapshot, f.binding, f.premises)).toBeNull();
    expect(solidPrismVolume.check(f.snapshot, { ...f.binding, kind: 'solid.prism-volume' }, f.premises)).toBeNull();
  });
});
