import { afterEach, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { templateScene } from '../../test/scenes';
import { application, ref } from '../claim/core.testSupport';
import { resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ReplayedProof, RuleBinding } from '../claim/types';
import { createFigureSnapshot } from '../rules/figureSources';
import { ANGLE_METRIC_RULES } from '../rules/angleMetric';
import { createAngleMetricTemplate, angleMetricProfile } from './angleMetric';
import { createMathTemplate } from './math';
import { parallelBasesAreaSubstitution } from './sectionAreaRelations';

afterEach(() => setAppLocale('ru'));
function fragment(binding: RuleBinding, inputs: Claim[]) {
  const scene = templateScene('tetrahedron', { a: '2' });
  scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t: '-1' } });
  const snapshot = createFigureSnapshot(scene, ['P'], {}, {})!;
  const parents = inputs.map((claim, i) => application(snapshot, { kind: 'source.admit', source: `fixture-${i}` }, [], [claim]));
  const rule = ANGLE_METRIC_RULES.find((r) => r.id === binding.kind)!;
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw Error('Rejected structural reading fixture');
  const app = application(
    snapshot,
    binding,
    parents.map((a) => ref(a)),
    checked.outputs,
  );
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    applications: [...parents, app],
    root: ref(app),
    cost: 0,
    context: { method: 'synthetic', chapter: 'perpendicularity', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    plane: () => [],
    planeRef: () => {
      throw Error('No planes');
    },
    forApplication: () => naming,
  };
  const render = createAngleMetricTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
  return { app, emit: () => render(app, { naming, block: { id: 'structural', applications: [app], dependsOn: [] } })! };
}
it('reads the checked sixty-degree consequence without a new cosine computation in both languages', () => {
  const f = fragment({ kind: 'angle.equilateral', at: 'A', a: 'B', b: 'C' }, [
    { kind: 'length-sq', segment: ['A', 'B'], value: q('4') },
    { kind: 'length-sq', segment: ['A', 'C'], value: q('4') },
    { kind: 'length-sq', segment: ['B', 'C'], value: q('4') },
  ]);
  for (const locale of ['ru', 'en'] as const) {
    setAppLocale(locale);
    const out = f.emit();
    expect(out.lines).toContain('\\theta=\\angle BAC=60^\\circ');
    expect(out.lines.join('')).not.toContain('\\cos');
    expect(out.lines).toHaveLength(angleMetricProfile(f.app, new Map())!);
    expect(out.segments).toHaveLength(3);
    if (locale === 'en') expect(out.notes.join('')).not.toMatch(/[А-Яа-я]/);
  }
});
it('retains the reversed ray and reads the supplement of its proved reference angle', () => {
  const f = fragment({ kind: 'angle.scaled-rays', at: 'A', a: 'P', b: 'C', reference: ['A', 'B', 'C'] }, [
    { kind: 'angle', target: { kind: 'rays', at: 'A', first: 'B', second: 'C' }, value: { cosSquared: q('1/4'), cosSign: 1 } },
    { kind: 'directed-scale', first: ['A', 'P'], second: ['A', 'B'], scale: q('-1') },
    { kind: 'equal-directed-segments', first: ['A', 'C'], second: ['A', 'C'] },
  ]);
  expect(f.emit().lines).toContain('\\angle PAC=120^\\circ');
  expect(f.emit().angles).toEqual(
    expect.arrayContaining([
      { at: 'A', first: 'P', second: 'C' },
      { at: 'A', first: 'B', second: 'C' },
    ]),
  );
});
it('uses the positive trapezoid product and rejects degenerate metric readings', () => {
  expect(parallelBasesAreaSubstitution(q('2'), q('8'), q('3'))).not.toContain('^{2}');
  expect(() => parallelBasesAreaSubstitution(q('0'), q('8'), q('3'))).toThrow('positive');
  expect(() => parallelBasesAreaSubstitution(q('2'), q('8'), q('-3'))).toThrow('positive');
});
