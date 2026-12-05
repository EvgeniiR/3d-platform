import { describe, expect, it } from 'vitest';
import { templateScene } from '../../test/scenes';
import { addPoint } from '../../model/sceneObjects';
import { RAD_ONE, radSub } from '../../math/rad';
import { parseExact } from '../../math/parse';
import { freezeSnapshot } from '../claim/identity';
import type { Claim, ProofSnapshot } from '../claim/types';
import { createFigureSnapshot } from './figureSources';
import { homotheticLateralEdges, sectionCongruentCevians, sectionPyramidLateralCongruence } from './sectionPyramidSymmetry';

function source(t = '1/3') {
  let scene = templateScene('pyramid', { n: '4', a: '6', h: '6' });
  for (const [name, def] of [
    ['O', { kind: 'midpoint' as const, a: 'A', b: 'C' }],
    ['L', { kind: 'on-line' as const, a: 'S', b: 'D', t }],
    ['K', { kind: 'on-line' as const, a: 'S', b: 'C', t }],
  ] as const)
    scene = addPoint(scene, { name, role: 'aux', def }).scene;
  const snapshot = createFigureSnapshot(scene, ['O', 'L', 'K'], {}, {});
  if (!snapshot || snapshot.figure?.kind !== 'regular-pyramid') throw Error('Expected regular pyramid');
  return snapshot;
}
describe('regular pyramid lateral congruence and equal directed cevians', () => {
  it('requires every explicit base, height and paired-side premise', () => {
    const snapshot = source(),
      figure = snapshot.figure!;
    if (figure.kind !== 'regular-pyramid') throw Error('Expected pyramid');
    const binding = { kind: 'section.pyramid-lateral-congruence' as const, cycle: ['A', 'B', 'C', 'D'] as const, apex: 'S', centre: 'O' };
    const premises: Claim[] = [
      ...binding.cycle.map((point) => ({ kind: 'in-plane' as const, point, plane: figure.basePlane })),
      { kind: 'not-in-plane', point: 'S', plane: figure.basePlane },
      { kind: 'regular-polygon', cycle: binding.cycle },
      { kind: 'polygon-centre', point: 'O', cycle: binding.cycle },
      { kind: 'line-perp-plane', line: ['S', 'O'], plane: figure.basePlane },
    ];
    const lateral = sectionPyramidLateralCongruence.check(snapshot, binding, premises);
    expect(lateral).not.toBeNull();
    for (let i = 0; i < premises.length; i++)
      expect(
        sectionPyramidLateralCongruence.check(
          snapshot,
          binding,
          premises.filter((_, j) => j !== i),
        ),
      ).toBeNull();
    const cevians = {
      kind: 'section.congruent-cevians' as const,
      firstTriangle: ['S', 'D', 'A'] as const,
      secondTriangle: ['S', 'C', 'B'] as const,
      first: 'L',
      second: 'K',
    };
    const evidence: Claim[] = [
      lateral!.outputs[1],
      lateral!.outputs[0],
      lateral!.outputs[2],
      { kind: 'division', point: 'L', a: 'S', b: 'D', t: parseExact('1/3') },
      { kind: 'division', point: 'K', a: 'S', b: 'C', t: parseExact('1/3') },
    ];
    expect(sectionCongruentCevians.check(snapshot, cevians, evidence)?.outputs).toEqual([
      { kind: 'equal-length', first: ['A', 'L'], second: ['B', 'K'] },
    ]);
    for (let i = 0; i < evidence.length; i++)
      expect(
        sectionCongruentCevians.check(
          snapshot,
          cevians,
          evidence.filter((_, j) => j !== i),
        ),
      ).toBeNull();
    expect(sectionCongruentCevians.check(snapshot, { ...cevians, secondTriangle: ['S', 'B', 'C'] }, evidence)).toBeNull();
    const { id: _id, ...data } = snapshot;
    const altered = freezeSnapshot({
      ...data,
      points: { ...snapshot.points, K: { origin: 'given', definition: { kind: 'division', a: 'S', b: 'C', t: parseExact('1/2') } } },
    });
    expect(sectionCongruentCevians.check(altered, cevians, evidence)).toBeNull();
    const forged: ProofSnapshot = freezeSnapshot({ ...data, figure: { ...figure, apex: 'A' } });
    expect(sectionPyramidLateralCongruence.check(forged, binding, premises)).toBeNull();
  });
  it('uses native regular-pyramid symmetry only for two proved corresponding shares', () => {
    const binding = {
      kind: 'section.congruent-cevians',
      source: 'regular-pyramid',
      firstTriangle: ['S', 'D', 'A'],
      secondTriangle: ['S', 'C', 'B'],
      first: 'L',
      second: 'K',
    } as const;
    for (const ratio of ['1/5', '1/3', '1/2', '2/3', '4/5']) {
      const snapshot = source(ratio),
        t = parseExact(ratio);
      const shares: Claim[] = [
        { kind: 'division', point: 'L', a: 'D', b: 'S', t: radSub(RAD_ONE, t) },
        { kind: 'division', point: 'K', a: 'S', b: 'C', t },
      ];
      expect(sectionCongruentCevians.check(snapshot, binding, shares)?.outputs).toEqual([
        { kind: 'equal-length', first: ['A', 'L'], second: ['B', 'K'] },
      ]);
      for (const share of shares) expect(sectionCongruentCevians.check(snapshot, binding, [share])).toBeNull();
      expect(sectionCongruentCevians.check(snapshot, { ...binding, secondTriangle: ['S', 'C', 'A'] }, shares)).toBeNull();
      const { id: _id, ...data } = snapshot;
      expect(sectionCongruentCevians.check(freezeSnapshot({ ...data, figure: undefined }), binding, shares)).toBeNull();
    }
  });
  it('sweeps strict interior shares and reversed directed carriers', () => {
    for (const t of ['1/5', '1/3', '1/2', '2/3', '4/5']) {
      const snapshot = source(t),
        value = parseExact(t);
      const facts: Claim[] = [
        { kind: 'equal-length', first: ['S', 'D'], second: ['S', 'C'] },
        { kind: 'equal-length', first: ['S', 'A'], second: ['S', 'B'] },
        { kind: 'equal-length', first: ['D', 'A'], second: ['C', 'B'] },
        { kind: 'division', point: 'L', a: 'S', b: 'D', t: value },
        { kind: 'division', point: 'K', a: 'S', b: 'C', t: value },
      ];
      expect(
        sectionCongruentCevians.check(
          snapshot,
          { kind: 'section.congruent-cevians', firstTriangle: ['S', 'D', 'A'], secondTriangle: ['S', 'C', 'B'], first: 'L', second: 'K' },
          facts,
        ),
      ).not.toBeNull();
    }
  });
});

it('transfers equal lateral edges only with all three common directed shares', () => {
  const reference = ['S', 'B', 'A'] as const,
    image = ['K', 'P', 'Q'] as const;
  const binding = { kind: 'section.homothetic-lateral-edges' as const, centre: 'C', reference, image };
  for (const ratio of ['1/4', '1/2', '2/3', '5/6']) {
    const t = parseExact(ratio);
    let scene = templateScene('pyramid', { n: '3', a: '5/2', h: '7' });
    for (const [i, name] of image.entries()) {
      scene = addPoint(scene, { name, role: 'aux', def: { kind: 'on-line', a: 'C', b: reference[i], t: ratio } }).scene;
    }
    const snapshot = createFigureSnapshot(scene, image, {}, {})!;
    const shares = image.map((point, i) =>
      i === 1
        ? { kind: 'division' as const, point, a: reference[i], b: 'C', t: radSub(RAD_ONE, t) }
        : { kind: 'division' as const, point, a: 'C', b: reference[i], t },
    );
    expect(homotheticLateralEdges.check(snapshot, binding, shares)?.outputs).toEqual([
      { kind: 'equal-length', first: ['K', 'P'], second: ['K', 'Q'] },
    ]);
    for (let i = 0; i < shares.length; i++) {
      expect(
        homotheticLateralEdges.check(
          snapshot,
          binding,
          shares.filter((_, j) => j !== i),
        ),
      ).toBeNull();
      expect(
        homotheticLateralEdges.check(
          snapshot,
          binding,
          shares.map((d, j) => (j === i ? { ...d, t: parseExact('1/5') } : d)),
        ),
      ).toBeNull();
    }
    expect(homotheticLateralEdges.check(snapshot, { ...binding, reference: ['A', 'B', 'S'] }, shares)).toBeNull();
  }
});
