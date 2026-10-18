import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { parseExact as q } from '../../math/parse';
import { radSquare } from '../../math/rad';
import { templateScene } from '../../test/scenes';
import { application, candidate, ref } from '../claim/core.testSupport';
import { factKey } from '../claim/identity';
import { replay } from '../claim/replay';
import { buildRenderPlan, renderProof } from '../claim/render';
import { resolvePoint } from '../claim/truth';
import type { Claim, NamingContext, ProofSnapshot, ReplayedProof, RuleBinding } from '../claim/types';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { MEASURE_READING_RULES } from '../rules/measureReadings';
import { sourceAdmit } from '../rules/pilotSources';
import { createMathTemplate } from './math';
import { createMeasureReadingTemplate, measureReadingNoteProfile, measureReadingProfile } from './measureReadings';

function world(a = '3', b = '4', t = '-1/2') {
  const scene = templateScene('box', { a, b, c: '5' });
  scene.points.push({ id: 'P', name: 'P', role: 'aux', def: { kind: 'on-line', a: 'A', b: 'B', t } });
  return createFigureSnapshot(scene, ['P'], {}, {})!;
}
/** Rule-checked fragment fixtures retain real claims; full provenance replay is checked separately below. */
function fixture(snapshot: ProofSnapshot, binding: RuleBinding, inputs: readonly Claim[]) {
  const rule = MEASURE_READING_RULES.find((rule) => rule.id === binding.kind)!;
  const checked = rule.check(snapshot, binding, inputs);
  if (!checked) throw Error('Rejected ratio fragment fixture');
  const app = application(snapshot, binding, [], checked.outputs);
  const proof: ReplayedProof = {
    snapshot: snapshot.id,
    root: ref(app),
    applications: [app],
    cost: 0,
    context: { chapter: 'foundations', method: 'synthetic', allowBeyondSyllabus: false },
    points: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, resolvePoint(snapshot, id)!])),
  };
  const naming: NamingContext = {
    names: Object.fromEntries(Object.keys(snapshot.points).map((id) => [id, id])),
    point: (id) => ({ id, name: id, position: proof.points[id] }),
    planeRef: () => {
      throw Error('Ratio reading has no plane');
    },
    plane: () => {
      throw Error('Ratio reading has no plane');
    },
    forApplication: () => {
      throw Error('Ratio reading has no introduction');
    },
  };
  const context = { block: { id: 'ratio', applications: [app], dependsOn: [] }, naming };
  const render = createMeasureReadingTemplate(snapshot, proof, { ...createMathTemplate(snapshot, proof), premises: () => [...inputs] });
  return { app, context, render, fragment: () => render(app, context)! };
}
const physicalRows = (lines: readonly string[]) => lines.reduce((count, line) => count + line.split('\\\\').length, 0);
afterEach(() => setAppLocale('ru'));

describe('checked measurement ratio fragments', () => {
  it('retains the signed actual relation while showing the reversed reciprocal as a positive length ratio in both languages', () => {
    const snapshot = world();
    const relation: Claim = { kind: 'directed-scale', first: ['A', 'P'], second: ['A', 'B'], scale: q('-1/2') };
    const f = fixture(snapshot, { kind: 'measure.ratio-scale', numerator: ['B', 'A'], denominator: ['P', 'A'] }, [relation]);
    setAppLocale('ru');
    const ru = f.fragment();
    setAppLocale('en');
    const en = f.fragment();
    expect(en.lines).toEqual(ru.lines);
    expect(en.segments).toEqual(ru.segments);
    expect(en.lines[0]).toBe('AP\\uparrow\\downarrow AB,\\quad AP=\\dfrac{1}{2}\\,AB');
    expect(en.lines.join(' ')).not.toContain('^{2}');
    expect(en.lines.at(-1)).toBe('\\dfrac{BA}{PA}=2');
    expect(en.title).toBe('Ratio of the lengths of BA and PA');
    expect(en.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    for (const fragment of [ru, en]) {
      expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(measureReadingProfile(f.app, new Map())!);
      expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(9);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(measureReadingNoteProfile(f.app, snapshot)!);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(340);
      expect(fragment.segments).toEqual([
        ['A', 'B'],
        ['A', 'P'],
      ]);
      expect([...fragment.uses].sort()).toEqual(['A', 'B', 'P']);
      expect(fragment.planes).toEqual([]);
    }
    expect(relation).toEqual({ kind: 'directed-scale', first: ['A', 'P'], second: ['A', 'B'], scale: q('-1/2') });
  });
  it.each(['-2/3', '1/3', '5/4'])('reads the absolute directed scale %s directly with rational simplification', (t) => {
    const relation: Claim = { kind: 'directed-scale', first: ['A', 'P'], second: ['A', 'B'], scale: q(t) };
    const f = fixture(world('3', '4', t), { kind: 'measure.ratio-scale', numerator: ['A', 'P'], denominator: ['A', 'B'] }, [relation]);
    expect(f.fragment().lines.join(' ')).not.toContain('^{2}');
    expect(f.fragment().lines.at(-1)).toContain(t === '5/4' ? '\\dfrac{5}{4}' : t === '1/3' ? '\\dfrac{1}{3}' : '\\dfrac{2}{3}');
  });
  it('rejects the degenerate zero-length directed ratio at the checked theorem boundary', () => {
    const rule = MEASURE_READING_RULES.find((r) => r.id === 'measure.ratio-scale')!;
    expect(
      rule.check(world('3', '4', '0'), { kind: 'measure.ratio-scale', numerator: ['A', 'P'], denominator: ['A', 'B'] }, [
        { kind: 'directed-scale', first: ['A', 'P'], second: ['A', 'B'], scale: q('0') },
      ]),
    ).toBeNull();
  });
  it('shows the explicit equal-directed alternative and keeps the requested endpoint orientation', () => {
    const f = fixture(world(), { kind: 'measure.ratio-scale', numerator: ['B', 'A'], denominator: ['D', 'C'] }, [
      { kind: 'equal-directed-segments', first: ['A', 'B'], second: ['D', 'C'] },
    ]);
    const fragment = f.fragment();
    expect(fragment.lines[0]).toBe('AB\\parallel DC,\\quad AB=DC');
    expect(fragment.lines.join(' ')).not.toContain('^{2}');
    expect(fragment.lines.at(-1)).toBe('\\dfrac{BA}{DC}=1');
    expect(fragment.segments).toEqual([
      ['A', 'B'],
      ['D', 'C'],
    ]);
    expect(() => f.render({ ...f.app }, f.context)).toThrow('outside its checked proof');
    expect(() => f.render({ ...f.app, snapshot: 'foreign' }, f.context)).toThrow('outside its checked proof');
    const unrelated = { ...f.app, binding: { kind: 'metric.pythagoras' as const, at: 'A', a: 'B', b: 'D' } };
    expect(f.render(unrelated, f.context)).toBeNull();
    expect(measureReadingProfile(unrelated, new Map())).toBeNull();
    expect(measureReadingNoteProfile(unrelated, world())).toBeNull();
  });
  it('substitutes fractional proved metrics through shared colon division without nested fractions', () => {
    const snapshot = world('1/2', 'sqrt(2)/3');
    const f = fixture(snapshot, { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['A', 'D'] }, [
      { kind: 'length-sq', segment: ['A', 'B'], value: q('1/4') },
      { kind: 'length-sq', segment: ['A', 'D'], value: q('2/9') },
    ]);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const fragment = f.fragment();
      expect(fragment.lines).toContain('\\left(\\dfrac{AB}{AD}\\right)^{2}=\\dfrac{1}{4} : \\dfrac{2}{9}');
      expect(fragment.lines.at(-1)).toBe('\\dfrac{AB}{AD}=\\dfrac{3\\sqrt{2}}{4}');
      expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(9);
      expect(fragment.notes.join(' ').length).toBeLessThanOrEqual(measureReadingNoteProfile(f.app, snapshot)!);
      expect(fragment.segments).toEqual([
        ['A', 'B'],
        ['A', 'D'],
      ]);
    }
  });
  it('uses shared scalar definitions to keep radical substitutions at two summands per physical row', () => {
    const snapshot = world('1+sqrt(2)', '1');
    const f = fixture(snapshot, { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['A', 'D'] }, [
      { kind: 'length-sq', segment: ['A', 'B'], value: radSquare(q('1+sqrt(2)')) },
      { kind: 'length-sq', segment: ['A', 'D'], value: q('1') },
    ]);
    const fragment = f.fragment();
    expect(fragment.lines.some((line) => line.startsWith('k_{1}='))).toBe(true);
    expect(fragment.lines.at(-1)).toBe('\\dfrac{AB}{AD}=1+\\sqrt{2}');
    expect(fragment.lines.flatMap((line) => line.split('\\\\')).every((line) => line.split('+').length <= 2)).toBe(true);
    expect(physicalRows(fragment.lines)).toBeLessThanOrEqual(9);
  });
  it('renders an independently replayed native-source ratio with complete dependency diagnostics', () => {
    const snapshot = world();
    const claims: Claim[] = [
      { kind: 'length-sq', segment: ['A', 'B'], value: q('9') },
      { kind: 'length-sq', segment: ['A', 'D'], value: q('16') },
    ];
    const sourceApps = claims.map((claim) => {
      const [source] = Object.entries(snapshot.sources).find(([, value]) => factKey(value.claim) === factKey(claim))!;
      const binding: RuleBinding = { kind: 'source.admit', source };
      return application(snapshot, binding, [], sourceAdmit.check(snapshot, binding, [])!.outputs);
    });
    const binding: RuleBinding = { kind: 'measure.ratio-lengths', numerator: ['A', 'B'], denominator: ['A', 'D'] };
    const output = MEASURE_READING_RULES[0].check(
      snapshot,
      binding,
      sourceApps.flatMap((app) => app.outputs),
    )!;
    const app = application(
      snapshot,
      binding,
      sourceApps.map((source) => ref(source)),
      output.outputs,
    );
    const graph = candidate([...sourceApps, app]),
      registry = [sourceAdmit, ...MEASURE_READING_RULES];
    const checked = replay(snapshot, graph.candidate, graph.store, registry, undefined, FIGURE_AUTHORITY, {
      context: { chapter: 'planimetry', method: 'synthetic', allowBeyondSyllabus: false },
    });
    if (!checked.ok) throw Error(checked.error);
    const proof = checked.proof,
      template = createMeasureReadingTemplate(snapshot, proof, createMathTemplate(snapshot, proof));
    const plan = buildRenderPlan(snapshot, proof, registry);
    const rendered = renderProof(snapshot, proof, plan, (block, naming) => {
      const fragment = template(
        proof.applications.find((member) => member.id === app.id)!,
        { block, naming },
      )!;
      return {
        title: fragment.title,
        lines: fragment.lines,
        note: fragment.notes.join(' '),
        uses: fragment.uses,
        cues: fragment.segments.map(([a, b]) => ({
          kind: 'segment' as const,
          from: naming.point(a).position,
          to: naming.point(b).position,
          color: 'result' as const,
        })),
      };
    });
    expect(rendered.steps).toHaveLength(1);
    expect(rendered.steps[0].lines.at(-1)).toBe('\\dfrac{AB}{AD}=\\dfrac{3}{4}');
    expect(Object.values(rendered.diagnostics).flat()).toEqual(expect.arrayContaining([...sourceApps, app].map((member) => member.id)));
  });
});
