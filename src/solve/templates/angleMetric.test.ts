import { planeReference } from '../claim/planes';
import { requirePlaneTriple } from '../claim/planes';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { templateScene } from '../../test/scenes';
import { escapeName } from '../../math/format';
import { factKey, stableKey } from '../claim/identity';
import { application, candidate, ref } from '../claim/core.testSupport';
import { buildRenderPlan } from '../claim/render';
import { replay } from '../claim/replay';
import { search } from '../claim/search';
import { AngleMetricSpine, metricLine } from '../angles/metricDemands';
import { focusAngleRules } from '../angles/demands';
import type { Application, Claim, NamingContext, ReplayedProof } from '../claim/types';
import { angleLinesDirections } from '../rules/angleMetric';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { LINE_TEST_CONTEXT, LINE_TEST_RULES, proveLines } from '../angles/lineStrategies.testSupport';
import { createMathTemplate, consumedSlots } from './math';
import { angleMetricProfile, createAngleMetricTemplate } from './angleMetric';

afterEach(() => setAppLocale('ru'));
function renderer(f: Pick<ReturnType<typeof proveLines>['successes'][number], 'snapshot' | 'proof'>, proof: ReplayedProof = f.proof!) {
  const names = Object.fromEntries(Object.entries(f.snapshot.points).map(([id, record], i) => [id, record.name ?? `P${i}`]));
  const naming: NamingContext = {
    planeRef: (id) => planeReference(f.snapshot.planes[id]),
    forApplication: () => {
      throw new Error('Fixture does not render grouped applications');
    },
    names,
    point: (id) => ({ id, name: names[id], position: proof.points[id] }),
    plane: (id) => requirePlaneTriple(f.snapshot, id).map((point) => ({ id: point, name: names[point], position: proof.points[point] })),
  };
  const math = createMathTemplate(f.snapshot, proof),
    render = createAngleMetricTemplate(f.snapshot, proof, math);
  const plan = buildRenderPlan(f.snapshot, proof, LINE_TEST_RULES),
    consumed = consumedSlots(proof);
  return {
    names,
    render,
    consumed,
    fragment: (app: Application) => {
      const block = plan.blocks.find((block) => block.applications.some((member) => member.id === app.id))!;
      return render(app, { naming, block });
    },
  };
}
function rows(lines: readonly string[]) {
  return lines.reduce((total, line) => total + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
}

describe('checked elementary angle fragments', () => {
  it('retains the signed intermediate witness in the non-obtuse line-result step', () => {
    const scene = templateScene('pyramid', { n: '4', a: '3/2', h: '1/3' });
    const result = proveLines(scene, ['S', 'A'], ['S', 'C']);
    const f = result.successes.find((attempt) => attempt.proof!.applications.some((app) => app.rule === 'angle.cosine'))!;
    const r = renderer(f),
      before = stableKey([f.snapshot, f.proof]);
    const cosine = f.proof!.applications.find((app) => app.rule === 'angle.cosine')!,
      root = f.proof!.applications.find((app) => app.id === f.proof!.root.app)!;
    const intermediate = r.fragment(cosine)!,
      final = r.fragment(root)!;
    expect(intermediate.lines.some((line) => line.includes('\\cos\\theta'))).toBe(true);
    expect(intermediate.angles).toHaveLength(1);
    expect(final.angles).toEqual(intermediate.angles);
    expect(final.lines[0]).toContain('|\\cos\\theta|');
    expect(final.lines.at(-1)).toContain('\\varphi=');
    expect(cosine.outputs[0].kind === 'angle' && cosine.outputs[0].value.cosSign).toBe(-1);
    for (const fragment of [intermediate, final]) {
      expect(fragment.lines.some((line) => /\\dfrac\{\\dfrac/.test(line))).toBe(false);
      expect(fragment.lines.some((line) => line.includes('+-'))).toBe(false);
      for (const cue of fragment.angles ?? []) expect(fragment.uses).toEqual(expect.arrayContaining([cue.at, cue.first, cue.second]));
    }
    expect(rows(intermediate.lines)).toBeLessThanOrEqual(angleMetricProfile(cosine, r.consumed)!);
    expect(rows(final.lines)).toBeLessThanOrEqual(angleMetricProfile(root, r.consumed)!);
    expect(stableKey([f.snapshot, f.proof])).toBe(before);
    expect(() => r.fragment({ ...cosine })).toThrow('outside its checked proof');
  });
  it('states the named parallel carrier transfer once for an acute line angle', () => {
    const scene = templateScene('prism', { n: '6', a: '4', h: '2' });
    scene.points.forEach((point, at) => {
      point.name = `Point${at}`;
    });
    setAppLocale('en');
    const found = proveLines(scene, ['A', 'B'], ['D', 'A1']).successes.find((attempt) => {
      const root = attempt.proof!.applications.find((app) => app.id === attempt.proof!.root.app)!,
        binding = root.binding;
      return binding.kind === 'angle.lines' && [binding.first, binding.second].filter((line) => line.includes(binding.at)).length === 1;
    });
    expect(found).toBeDefined();
    if (!found) throw Error('No checked single-carrier angle transfer');
    const root = found.proof!.applications.find((app) => app.id === found.proof!.root.app)!,
      fragment = renderer(found).fragment(root)!;
    expect(root.outputs[0]).toMatchObject({ kind: 'angle', value: { cosSign: 1 } });
    expect(fragment.notes.join(' ')).toMatch(/∥.+angle between.+equals the angle between/);
    expect(fragment.notes.join(' ')).not.toContain('Incidences and parallelism');
    expect(fragment.uses).toEqual(expect.arrayContaining(['A', 'B', 'D', 'A1']));
  });
  it('prints only consumed directed equality slots and the paid median derivation', () => {
    // The fragment contract belongs to this checked argument, independently of whether
    // ordinary angle search chooses a shorter perpendicular argument on the same tetrahedron.
    const scene = templateScene('tetrahedron', { a: '6' }),
      selected = ['A', 'B', 'C', 'D'],
      base = createFigureSnapshot(scene, selected, {}, {})!,
      spine = new AngleMetricSpine(base),
      point = spine.addAux({ kind: 'translation', origin: 'A', from: 'C', to: 'D' }, 'X'),
      midpoint = spine.addAux({ kind: 'midpoint', a: 'A', b: 'D' }, 'M');
    expect(spine.construct(point) && spine.construct(midpoint)).toBe(true);
    for (const [a, b] of [
      ['B', midpoint],
      ['B', 'C'],
      ['C', midpoint],
    ])
      expect(spine.ensureLength(a, b)).toBe(true);
    spine.add({ kind: 'metric.translation-length', point, origin: 'A', from: 'C', to: 'D', vertex: 'B', midpoint }, [
      { kind: 'equal-directed-segments', first: ['A', point], second: ['C', 'D'] },
      spine.division(midpoint)!,
      { kind: 'length-sq', segment: metricLine('B', midpoint) },
      { kind: 'length-sq', segment: metricLine('B', 'C') },
      { kind: 'length-sq', segment: metricLine('C', midpoint) },
    ]);
    const recipe = spine.finish('translation-fragment-fixture')!,
      snapshot = createFigureSnapshot(scene, selected, recipe.planes, recipe.auxiliaries)!,
      found = search({
        snapshot,
        rules: focusAngleRules({ snapshot, recipe }, LINE_TEST_RULES),
        authority: FIGURE_AUTHORITY,
        context: LINE_TEST_CONTEXT,
        goal: (claim: Claim) => claim.kind === 'length-sq' && claim.segment.includes(point) && claim.segment.includes('B'),
      });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') throw Error(found.reason);
    const fullReplay = replay(snapshot, found.candidate, found.store, LINE_TEST_RULES, undefined, FIGURE_AUTHORITY, {
      context: LINE_TEST_CONTEXT,
    });
    if (!fullReplay.ok) throw Error(fullReplay.error);
    const f = { snapshot, proof: fullReplay.proof };
    const translation = f.proof!.applications.find((app) => app.rule === 'construction.translation')!;
    const certificate = { root: ref(translation, 2), applications: [translation.id] };
    const checked = replay(f.snapshot, certificate, { [translation.id]: translation }, LINE_TEST_RULES, undefined, FIGURE_AUTHORITY, {
      context: LINE_TEST_CONTEXT,
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) throw new Error(checked.error);
    const r = renderer(f, checked.proof),
      app = checked.proof.applications[0],
      fragment = r.fragment(app)!;
    expect(fragment.lines).toHaveLength(1);
    const output = app.outputs[2];
    if (output.kind !== 'equal-directed-segments') throw new Error('Expected directed cooutput');
    expect(fragment.lines[0]).toBe(
      `\\overrightarrow{${output.first.map((id) => escapeName(r.names[id])).join('')}}=\\overrightarrow{${output.second.map((id) => escapeName(r.names[id])).join('')}}`,
    );
    expect(rows(fragment.lines)).toBe(angleMetricProfile(app, r.consumed));
    const full = renderer(f),
      metric = f.proof!.applications.find((app) => app.rule === 'metric.translation-length')!,
      median = full.fragment(metric)!;
    expect(median.notes.join(' ')).toContain('медианы');
    expect(rows(median.lines)).toBeLessThanOrEqual(angleMetricProfile(metric, full.consumed)!);
    expect(median.lines.some((line) => line.includes('\\begin{aligned}'))).toBe(true);
  });
  it('owns all rule profiles explicitly and returns null for other applications', () => {
    const f = proveLines(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B'], ['A', 'D']).successes[0];
    const source = f.proof!.applications.find((app) => app.rule === 'definition.box')!;
    const binding = { kind: 'angle.lines-directions', first: ['A', 'B'], second: ['A', 'D'] } as const;
    const output = source.outputs.findIndex(
      (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: binding.first, second: binding.second }),
    );
    const checked = angleLinesDirections.check(f.snapshot, binding, [source.outputs[output]])!;
    const root = application(f.snapshot, binding, [ref(source, output)], checked.outputs);
    const graph = candidate([source, root]);
    const replayed = replay(f.snapshot, graph.candidate, graph.store, LINE_TEST_RULES, undefined, FIGURE_AUTHORITY, {
      context: LINE_TEST_CONTEXT,
    });
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    const r = renderer(f, replayed.proof),
      checkedRoot = replayed.proof.applications.find((app) => app.id === replayed.proof.root.app)!;
    expect(r.fragment(checkedRoot)!.lines).toEqual(['AB\\perp AD', '\\varphi=90^\\circ']);
    expect(angleMetricProfile(source, r.consumed)).toBeNull();
    expect(r.fragment(source)).toBeNull();
    for (const app of replayed.proof.applications) {
      const profile = angleMetricProfile(app, r.consumed);
      if (profile === null) continue;
      const fragment = r.fragment(app)!;
      expect(rows(fragment.lines)).toBeLessThanOrEqual(profile);
      if (profile === 0) expect(fragment.lines).toEqual([]);
    }
  });
  it('reads the tangent of an acute angle from its legs and closes the conclusion in the same function', () => {
    const f = proveLines(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B'], ['A', 'C1']).successes.find((attempt) =>
      attempt.proof!.applications.some((app) => app.rule === 'angle.right-tangent'),
    )!;
    const r = renderer(f);
    const tangent = f.proof!.applications.find((app) => app.rule === 'angle.right-tangent')!,
      root = f.proof!.applications.find((app) => app.id === f.proof!.root.app)!;
    expect(f.proof!.applications.some((app) => app.rule === 'angle.right-ratio' || app.rule === 'angle.cosine')).toBe(false);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const step = r.fragment(tangent)!,
        final = r.fragment(root)!;
      expect(step.lines[0]).toMatch(/^\\theta=\\angle /);
      expect(step.lines[1]).toMatch(/^\\operatorname\{tg\}\\theta=\\dfrac\{.+\}\{.+\}$/);
      expect(step.lines.at(-1)).toBe('\\operatorname{tg}\\theta=\\dfrac{5}{2}');
      expect(rows(step.lines)).toBeLessThanOrEqual(angleMetricProfile(tangent, r.consumed)!);
      expect(step.angles).toHaveLength(1);
      if (locale === 'en') expect(step.notes.join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      expect(final.lines.join(' ')).not.toMatch(/\\sin|\\cos/);
      expect(final.lines[0]).toMatch(/^\\operatorname\{tg\}\\varphi=\\dfrac\{.+\}\{.+\}=\\dfrac\{5\}\{2\}$/);
      expect(final.lines.at(-1)).toContain('\\operatorname{arctg}');
      expect(final.notes.join(' ')).not.toMatch(/sin|cos|тангенс/);
    }
  });
});
