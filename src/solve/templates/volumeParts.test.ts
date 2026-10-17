import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ReplayedProof, RuleBinding, Tetra, Triple } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { VOLUME_PART_RULES, volumePartVertices, volumeTetrahedronCut, volumePartitionRatio } from '../rules/volumeParts';
import { createMathTemplate } from './math';
import { createVolumePartsTemplate, volumePartsNoteProfile, volumePartsProfile } from './volumeParts';

const tetra: Tetra = ['A', 'B', 'D', 'A1'],
  cut: Triple = ['P', 'Q', 'R'];
function world() {
  const scene = templateScene('box', { a: '6', b: '8', c: '10' });
  cut.forEach((id, i) =>
    scene.points.push({ id, name: id, role: 'aux', def: { kind: 'on-line', a: tetra[i + 1], b: 'A', t: ['1/2', '2/3', '3/4'][i] } }),
  );
  return createFigureSnapshot(scene, cut, {}, {})!;
}
function fixture(binding: RuleBinding, inputs: readonly Claim[]) {
  const snapshot = world(),
    rule = VOLUME_PART_RULES.find((rule) => rule.id === binding.kind)!;
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw Error('Rejected volume-part fragment fixture');
  const app = application(snapshot, binding, [], checked.outputs),
    proof: ReplayedProof = {
      snapshot: snapshot.id,
      root: ref(app),
      applications: [app],
      cost: rule.cost,
      context: { chapter: 'volumes', method: 'synthetic', allowBeyondSyllabus: false },
      points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
    };
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    planeRef: () => {
      throw Error('No named plane in volume-part fragment');
    },
    plane: () => {
      throw Error('No named plane in volume-part fragment');
    },
    forApplication: () => {
      throw Error('No introduced points in volume-part fragment');
    },
  };
  const context = { block: { id: 'part', applications: [app], dependsOn: [] }, naming };
  const render = createVolumePartsTemplate(snapshot, proof, { ...createMathTemplate(snapshot, proof), premises: () => [...inputs] });
  return { snapshot, app, context, render, fragment: () => render(app, context)! };
}
afterEach(() => setAppLocale('ru'));

describe('checked volume-part fragments', () => {
  it('writes all five schemas in bounded bilingual rows with actual hull-edge cues', () => {
    const snapshot = world(),
      parts = volumePartVertices(tetra, cut),
      divisions = cut.map((point) => snapshot.sources[`definition.${point}`].claim);
    const cutOutputs = volumeTetrahedronCut.check(snapshot, { kind: 'volume.tetrahedron-cut', tetra, cut }, divisions)!.outputs;
    const remainderBinding: RuleBinding = { kind: 'volume.partition-ratio', tetra, cut, numerator: 'remainder', denominator: 'whole' };
    const remainderRatio = volumePartitionRatio.check(snapshot, remainderBinding, cutOutputs)!.outputs[0];
    const whole: Claim = { kind: 'tetra-volume-sq', tetra, value: q('6400') };
    const fixtures = [
      fixture({ kind: 'volume.selected-tetrahedron', tetra }, [whole]),
      fixture({ kind: 'volume.tetrahedron-cut', tetra, cut }, divisions),
      fixture(remainderBinding, cutOutputs),
      fixture({ kind: 'volume.part-scale', target: parts.remainder, whole: tetra }, [remainderRatio, whole]),
      fixture({ kind: 'volume.ratio-identity', vertices: parts.remainder }, []),
    ];
    for (const f of fixtures) {
      setAppLocale('ru');
      const ru = f.fragment();
      setAppLocale('en');
      const en = f.fragment();
      expect(en.lines).toEqual(ru.lines);
      expect(en.segments).toEqual(ru.segments);
      expect(en.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(en.title).not.toMatch(/[А-Яа-яЁё]/);
      for (const fragment of [ru, en]) {
        const rows = fragment.lines.flatMap((line) => line.split('\\\\'));
        expect(rows.length).toBeLessThanOrEqual(volumePartsProfile(f.app, new Map())!);
        expect(rows.length).toBeLessThanOrEqual(9);
        expect(rows.every((line) => line.split(/[+-]/).length <= 2)).toBe(true);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(volumePartsNoteProfile(f.app, f.snapshot)!);
        expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
        expect(fragment.segments.length).toBeGreaterThan(0);
        expect(fragment.uses).toEqual(expect.arrayContaining([...new Set(fragment.segments.flat())]));
        expect(fragment.planes).toEqual([]);
      }
      expect(() => f.render({ ...f.app }, f.context)).toThrow('outside its checked proof');
    }
    const cutFragment = fixtures[1].fragment();
    expect(cutFragment.lines[0]).toBe('\\dfrac{AP}{AB}=\\dfrac{1}{2}');
    expect(cutFragment.lines[1]).toBe('\\dfrac{AQ}{AD}=\\dfrac{1}{3}');
    expect(cutFragment.lines[2]).toBe('\\dfrac{AR}{AA_{1}}=\\dfrac{1}{4}');
    expect(cutFragment.lines.at(-1)).toContain('\\dfrac{1}{24}');
    expect(fixtures[2].fragment().lines.some((line) => line.includes(' : '))).toBe(true);
    expect(fixtures[3].fragment().lines.at(-1)).toContain('\\dfrac{230}{3}');
    expect(fixtures[4].fragment().lines).toHaveLength(1);
  });
  it('preserves the ordered unsquared small-to-remainder quotient and its reciprocal', () => {
    const snapshot = world(),
      divisions = cut.map((point) => snapshot.sources[`definition.${point}`].claim);
    const outputs = volumeTetrahedronCut.check(snapshot, { kind: 'volume.tetrahedron-cut', tetra, cut }, divisions)!.outputs;
    for (const [numerator, denominator, answer] of [
      ['small', 'remainder', '\\dfrac{1}{23}'],
      ['remainder', 'small', '23'],
    ] as const) {
      const f = fixture({ kind: 'volume.partition-ratio', tetra, cut, numerator, denominator }, outputs);
      const fragment = f.fragment();
      expect(fragment.lines.at(-1)).toContain(`=${answer}`);
      expect(fragment.lines.at(-1)).not.toContain('^{2}');
    }
  });
  it('does not claim unrelated rules or copy an unarchived application', () => {
    const f = fixture({ kind: 'volume.ratio-identity', vertices: tetra }, []);
    const unrelated = { ...f.app, binding: { kind: 'metric.pythagoras' as const, at: 'A', a: 'B', b: 'D' } };
    expect(f.render(unrelated, f.context)).toBeNull();
    expect(volumePartsProfile(unrelated, new Map())).toBeNull();
    expect(volumePartsNoteProfile(unrelated, f.snapshot)).toBeNull();
    expect(() => f.render({ ...f.app, snapshot: 'foreign' }, f.context)).toThrow('outside its checked proof');
  });
});
