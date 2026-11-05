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
import { solveOrdinaryFixture } from '../claim/ordinaryFixture.testSupport';
import type { Application, NamingContext, ProofSnapshot, ReplayedProof } from '../claim/types';
import { angleLinesDirections } from '../rules/angleMetric';
import { createFigureSnapshot, FIGURE_AUTHORITY } from '../rules/figureSources';
import { proveOrdinaryLines } from '../angles/ordinaryAngleProof.testSupport';
import { ANGLE_RULES } from '../angles/registry';
import { auxiliaryId } from '../claim/identity';
import { createMathTemplate, consumedSlots } from './math';
import { angleMetricProfile, createAngleMetricTemplate } from './angleMetric';

const LINE_TEST_CONTEXT = { chapter: 'perpendicularity', method: 'synthetic', allowBeyondSyllabus: false } as const;
afterEach(() => setAppLocale('ru'));
function renderer(f: { readonly snapshot: ProofSnapshot; readonly proof: ReplayedProof }, proof: ReplayedProof = f.proof!) {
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
  const plan = buildRenderPlan(f.snapshot, proof, ANGLE_RULES),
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
    const f = proveOrdinaryLines(scene, ['S', 'A'], ['S', 'C']);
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
    const found = proveOrdinaryLines(scene, ['A', 'B'], ['D', 'A1']);
    const transfer = found.proof.applications.find((app) => app.id === found.proof.root.app)!.binding;
    expect(transfer.kind === 'angle.lines' && [transfer.first, transfer.second].filter((line) => line.includes(transfer.at))).toHaveLength(
      1,
    );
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
    const scene = templateScene('tetrahedron', { a: '6' });
    const translationDefinition = { kind: 'translation' as const, origin: 'A', from: 'C', to: 'D' };
    const midpointDefinition = { kind: 'midpoint' as const, a: 'A', b: 'D' };
    const point = auxiliaryId(translationDefinition),
      midpoint = auxiliaryId(midpointDefinition);
    const snapshot = createFigureSnapshot(
      scene,
      ['A', 'B', 'C', 'D'],
      {},
      {
        [point]: { origin: 'auxiliary', definition: translationDefinition, preferredName: 'X' },
        [midpoint]: { origin: 'auxiliary', definition: midpointDefinition, preferredName: 'M' },
      },
    )!;
    const root = { kind: 'length-sq' as const, segment: [point, 'B'] as const };
    const found = solveOrdinaryFixture({
      snapshot,
      rules: ANGLE_RULES,
      authority: FIGURE_AUTHORITY,
      context: LINE_TEST_CONTEXT,
      root,
      bindings: [
        { ...translationDefinition, kind: 'construction.translation', point },
        { kind: 'construction.midpoint', point: midpoint, a: 'A', b: 'D' },
        ...['B', 'C'].map((vertex) => ({ kind: 'metric.affine-length' as const, point: midpoint, a: 'A', b: 'D', vertex })),
        { kind: 'metric.translation-length', point, origin: 'A', from: 'C', to: 'D', vertex: 'B', midpoint },
      ],
      goal: (claim) => claim.kind === 'length-sq' && claim.segment.includes(point) && claim.segment.includes('B'),
      // The contract is the median derivation of this argument, so a shorter parallelogram argument is not an answer here.
      goalPolicy: {
        id: 'translation-length-argument',
        accept: (_snapshot, proof) => {
          const root = proof.applications.find((application) => application.id === proof.root.app)?.outputs[proof.root.output];
          return (
            !!root &&
            root.kind === 'length-sq' &&
            root.segment.includes(point) &&
            root.segment.includes('B') &&
            proof.applications.some((application) => application.rule === 'metric.translation-length')
          );
        },
      },
    });
    expect(found.status).toBe('proved');
    if (found.status !== 'proved') throw Error(found.reason);
    const fullReplay = replay(found.snapshot, found.candidate, found.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
      context: LINE_TEST_CONTEXT,
    });
    if (!fullReplay.ok) throw Error(fullReplay.error);
    const f = { snapshot: found.snapshot, proof: fullReplay.proof };
    const translation = f.proof!.applications.find((app) => app.rule === 'construction.translation')!;
    const certificate = { root: ref(translation, 2), applications: [translation.id] };
    const checked = replay(f.snapshot, certificate, { [translation.id]: translation }, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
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
    const f = proveOrdinaryLines(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B'], ['A', 'D']);
    const source = f.proof!.applications.find((app) => app.rule === 'definition.box')!;
    const binding = { kind: 'angle.lines-directions', first: ['A', 'B'], second: ['A', 'D'] } as const;
    const output = source.outputs.findIndex(
      (claim) => factKey(claim) === factKey({ kind: 'orthogonal-directions', first: binding.first, second: binding.second }),
    );
    const checked = angleLinesDirections.check(f.snapshot, binding, [source.outputs[output]])!;
    const root = application(f.snapshot, binding, [ref(source, output)], checked.outputs);
    const graph = candidate([source, root]);
    const replayed = replay(f.snapshot, graph.candidate, graph.store, ANGLE_RULES, undefined, FIGURE_AUTHORITY, {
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
    // The direct route (plane-direction perpendicular, Pythagoras, right-ratio) takes 4 ideas against 6 for the
    // foot route that ends in the tangent, so the search prefers it; forbidding its closing rule keeps the tangent route exercised.
    const f = proveOrdinaryLines(templateScene('box', { a: '2', b: '3', c: '4' }), ['A', 'B'], ['A', 'C1'], ['angle.right-ratio']);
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
