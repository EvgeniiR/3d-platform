import { measurePlanId } from './ruleDemands';
import { TECHNIQUES, withTechniques } from '../planning/techniques/registry';
import { withDisabledRecipes } from '../planning/techniques/legacy';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { buildRenderPlan } from '../claim/render';
import { factKey } from '../claim/identity';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { checkPrintedProof } from '../claim/presentationFinalize';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { createMeasureRenderPolicy, MEASURE_RENDER_POLICY } from './renderPolicy';
import { withCompetitionScope } from '../claim/competitionScope';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { renderMeasureSolution } from './templates';
import { consumedSlots, createMathTemplate, formulaProfile } from '../templates/math';
import type { MeasureKind } from './types';

afterEach(() => setAppLocale('ru'));
const prism = { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } };
const pyramid = (n: string) => ({ id: 'pyramid', params: { n, a: '6', h: '4', origin: 'center' } });
function prepare(
  technique: string,
  kind: MeasureKind,
  template: LibraryTask['template'],
  slots: Record<string, string[]>,
  extras?: LibraryTask['extras'],
) {
  const loaded = loadLibraryTask({
    id: 'composition',
    title: 'Composition',
    statement: '{figure}',
    kind,
    template,
    slots,
    extras,
    methods: ['synthetic'],
    method: 'synthetic',
  });
  if (!loaded.ok) throw Error(loaded.error);
  const input = assembleSolveInput({
    ...loaded.loaded,
    taskKind: kind,
    statement: { mode: 'scene', nodes: loaded.loaded.statement, edited: false, generator: { kind: 'library', taskId: 'composition' } },
  });
  const bare = withTechniques([], () => prepareMeasure(kind, input));
  const legacy = bare.status === 'ready' ? bare.plans.map((plan) => measurePlanId(plan)) : [];
  const task = withTechniques(
    TECHNIQUES.filter((entry) => entry.id === technique),
    () => withDisabledRecipes(legacy, () => prepareMeasure(kind, input)),
  );
  if (task.status !== 'ready') throw Error(task.reason);
  // Exercise the original median and slant calculations; their newly available formula rivals have separate solve coverage.
  // Every prerequisite alternative within the intended checked calculation remains open.
  const selected =
    technique.includes('isosceles-median') || technique.includes('three-perpendiculars') || technique.includes('right-legs')
      ? {
          ...task,
          plans: task.plans.map((plan) =>
            !plan.goalGraph
              ? plan
              : {
                  ...plan,
                  goalGraph: {
                    ...plan.goalGraph,
                    alternatives: plan.goalGraph.alternatives.filter((alternative) => {
                      if (technique.includes('isosceles-median')) return alternative.binding.kind !== 'area.heron';
                      if (technique.includes('three-perpendiculars')) return alternative.binding.kind !== 'metric.right-triangle-altitude';
                      const figure = plan.snapshot.figure;
                      const target = plan.goalGraph!.nodes.find((node) => node.id === alternative.target)!.goal;
                      if (figure?.kind !== 'regular-prism' || target.kind !== 'length-sq') return true;
                      const root = plan.goalGraph!.alternatives.find((row) => row.binding.kind === 'area.right-triangle')!.binding;
                      if (root.kind !== 'area.right-triangle' || !target.segment.includes(root.rightVertex)) return true;
                      const at = figure.bottom.indexOf(root.rightVertex);
                      const other = target.segment.find((point) => point !== root.rightVertex)!;
                      if (at < 0 || !figure.top.includes(other) || figure.top[at] === other) return true;
                      // This fixture measures the oblique leg in the parallel upper base before applying Pythagoras.
                      return alternative.binding.kind === 'metric.pythagoras' && alternative.binding.at === figure.top[at];
                    }),
                  },
                },
          ),
        }
      : task;
  const result = solvePreparedMeasure(selected);
  if (result.status !== 'proved') throw Error(result.status);
  return { result, task: selected, input };
}
type CompositionCase = {
  name: string;
  technique: string;
  kind: MeasureKind;
  template: LibraryTask['template'];
  slots: Record<string, string[]>;
  extras?: LibraryTask['extras'];
  ceiling: number;
};
const cases: readonly CompositionCase[] = [
  {
    name: 'a right area after the plane normal',
    technique: 'area.triangle.right-legs',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'B', 'E1'] },
    ceiling: 4,
  },
  {
    name: 'an isosceles median with its midpoint',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: pyramid('3'),
    slots: { tri: ['A', 'B', 'S'] },
    ceiling: 6,
  },
  {
    name: 'the two preparations of three perpendiculars',
    technique: 'area.triangle.three-perpendiculars',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'B', 'F1'] },
    ceiling: 5,
  },
  {
    name: 'a median area with an authored ratio point',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: { id: 'cube', params: { a: '6' } },
    slots: { tri: ['B', 'D', 'K'] },
    extras: [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
    ceiling: 4,
  },
  {
    name: 'a transferred height and its area',
    technique: 'area.triangle.plane-altitude',
    kind: 'triangle-area',
    template: pyramid('4'),
    slots: { tri: ['A', 'C', 'M'] },
    extras: [{ name: 'M', def: { kind: 'midpoint', a: 'S', b: 'B' } }],
    ceiling: 7,
  },
  {
    name: 'the stated height and its normal before a hexagonal-pyramid median',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } },
    slots: { tri: ['A', 'C', 'S'] },
    ceiling: 6,
  },
  {
    name: 'a Pythagorean slant height consumed by its area',
    technique: 'area.triangle.three-perpendiculars',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'D', 'E1'] },
    ceiling: 5,
  },
  {
    name: 'the base area consumed by a volume',
    technique: 'volume.tetra.base-height',
    kind: 'tetrahedron-volume',
    template: { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } },
    slots: { tetra: ['S', 'A', 'B', 'C'] },
    ceiling: 4,
  },
];

describe('checked measure consumer stages', () => {
  it('announces the dependent centroid and median constructions separately for inverse apothem data', () => {
    const { result, task, input } = prepare(
      'area.triangle.three-perpendiculars',
      'triangle-area',
      { id: 'pyramid', params: { n: '3', a: '6', heightMode: 'apothem', apothem: 'sqrt(19)', origin: 'center' } },
      { tri: ['A', 'B', 'S'] },
    );
    const limits = result.attempts.find((attempt) => attempt.id === result.planId)!.allocatedLimits;
    expect(limits.auxiliaries).toBe(3);
    expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(3);
    expect(result.proof.applications.some((app) => app.rule === 'perpendicular.three')).toBe(true);
    const checked = replay(result.snapshot, result.candidate, result.store, MEASURE_RULES, limits, FIGURE_AUTHORITY, {
      context: task.context,
      goalPolicy: measureGoalPolicy(result.snapshot, task.question),
    });
    expect(checked.ok).toBe(true);
    if (!checked.ok) throw Error(checked.error);
    const [a, b, c] = input.slots.tri.map((point) => point.position);
    expect(radEq(result.value.squared, radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4)))).toBe(true);
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const proof = { ...checked.proof, applications: [...checked.proof.applications].reverse() };
      const rendered = renderMeasureSolution(result.snapshot, proof, MEASURE_RULES, task.question);
      expect(checkPrintedProof(proof, rendered, result.snapshot).gaps).toEqual([]);
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      for (const block of rendered.plan.blocks) expect(block.applications.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(1);
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
      }
    }
  });
  it.each(cases)('$name retains the full proof within the existing bilingual limit', (entry) => {
    const { result, task, input } = prepare(entry.technique, entry.kind, entry.template, entry.slots, entry.extras);
    const store = Object.fromEntries(result.proof.applications.map((app) => [app.id, app]));
    const replayed = replay(
      result.snapshot,
      { root: result.proof.root, applications: result.proof.applications.map((app) => app.id) },
      store,
      MEASURE_RULES,
      undefined,
      FIGURE_AUTHORITY,
      { context: task.context, goalPolicy: measureGoalPolicy(result.snapshot, task.question) },
    );
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    if (entry.kind === 'triangle-area') {
      const [a, b, c] = input.slots.tri.map((point) => point.position);
      expect(radEq(result.value.squared, radMulRat(vLenSq(vCross(vSub(b, a), vSub(c, a))), rat(1, 4)))).toBe(true);
    }
    for (const locale of ['ru', 'en'] as const) {
      setAppLocale(locale);
      const proof = { ...replayed.proof, applications: [...replayed.proof.applications].reverse() };
      const rendered = renderMeasureSolution(result.snapshot, proof, MEASURE_RULES, task.question);
      expect(rendered.solution.steps.length).toBeLessThanOrEqual(entry.ceiling);
      expect(checkPrintedProof(proof, rendered, result.snapshot).gaps).toEqual([]);
      const owned = Object.values(rendered.rendered.diagnostics).flat();
      expect(owned.length).toBe(proof.applications.length);
      expect(new Set(owned)).toEqual(new Set(proof.applications.map((app) => app.id)));
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      }
    }
  });
  it('omits an unused altitude calculation but restores it when its length is the checked root', () => {
    const { result, task } = prepare('area.triangle.right-legs', 'triangle-area', prism, { tri: ['A', 'B', 'E1'] });
    const consumed = consumedSlots(result.proof);
    const altitude = result.proof.applications.find(
      (app) =>
        app.binding.kind === 'regular.side-altitude' &&
        app.outputs.some((claim, index) => claim.kind === 'orthogonal-directions' && consumed.get(app.id)?.has(index)) &&
        !app.outputs.some((claim, index) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(index)),
    )!;
    expect(altitude).toBeDefined();
    const math = createMathTemplate(result.snapshot, result.proof),
      names = result.rendered.names;
    const naming = {
      names,
      point: (id: string) => ({ id, name: names[id], position: result.proof.points[id] }),
      plane: (id: string) =>
        requirePlaneTriple(result.snapshot, id).map((point) => ({ id: point, name: names[point], position: result.proof.points[point] })),
      planeRef: (id: string) => planeReference(result.snapshot.planes[id]),
      forApplication() {
        return this;
      },
    };
    const block = { id: 'altitude', applications: [altitude], dependsOn: [] };
    expect(math.renderApplication(altitude, { block, naming })!.lines).toHaveLength(1);
    expect(formulaProfile(altitude, consumed)).toBe(1);
    const used = result.proof.applications.find(
      (app) =>
        app.binding.kind === 'regular.side-altitude' &&
        app.outputs.some((claim, index) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(index)),
    )!;
    expect(math.renderApplication(used, { block: { ...block, applications: [used] }, naming })!.lines).toHaveLength(4);
    expect(formulaProfile(used, consumed)).toBe(4);
    const slot = altitude.outputs.findIndex((claim) => claim.kind === 'length-sq'),
      root = { app: altitude.id, output: slot, fact: factKey(altitude.outputs[slot]) },
      archive = new Map(result.proof.applications.map((app) => [app.id, app])),
      selected = new Set<string>();
    const visit = (id: string) => {
      if (selected.has(id)) return;
      selected.add(id);
      archive.get(id)!.premises.forEach((ref) => visit(ref.app));
    };
    visit(altitude.id);
    const store = Object.fromEntries([...selected].map((id) => [id, archive.get(id)!]));
    const replayed = replay(result.snapshot, { root, applications: [...selected] }, store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
      context: task.context,
    });
    expect(replayed.ok).toBe(true);
    if (!replayed.ok) throw Error(replayed.error);
    const full = createMathTemplate(result.snapshot, replayed.proof).renderApplication(altitude, { block, naming })!;
    expect(full.lines).toHaveLength(4);
    expect(formulaProfile(altitude, consumedSlots(replayed.proof))).toBe(4);
    expect(full.lines.some((line) => line.includes('=3\\cdot 4=12'))).toBe(true);
  });
  it('keeps the ordinary paragraphs for wide authored names at a rational scale', () => {
    const { result, task } = prepare(
      'area.triangle.isosceles-median',
      'triangle-area',
      { id: 'cube', params: { a: '5/2' } },
      { tri: ['B', 'D', 'K1234567'] },
      [{ name: 'K1234567', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
    );
    const ordinary = buildRenderPlan(result.snapshot, result.proof, MEASURE_RULES, { policy: MEASURE_RENDER_POLICY });
    const rendered = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question);
    expect(rendered.plan.blocks.map((block) => block.applications.map((app) => app.id))).toEqual(
      ordinary.blocks.map((block) => block.applications.map((app) => app.id)),
    );
    expect(checkPrintedProof(result.proof, rendered, result.snapshot).gaps).toEqual([]);
    expect(Object.values(rendered.rendered.names)).toContain('K1234567');
  });
  it('revalidates its retained plan across languages and names, preserving external partitions', () => {
    setAppLocale('ru');
    const { result, task } = prepare(
      'area.triangle.isosceles-median',
      'triangle-area',
      { id: 'cube', params: { a: '5/2' } },
      { tri: ['B', 'D', 'K'] },
      [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
    );
    const retained = result.renderPlan;
    if ('kind' in retained) throw Error('Expected an ordinary measure plan');
    const direct = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question);
    expect(renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, direct.plan).plan).toBe(direct.plan);
    const check = (rendered: ReturnType<typeof renderMeasureSolution>) => {
      expect(rendered.solution.answerTex.split('\\approx')[0]).toBe(result.solution.answerTex.split('\\approx')[0]);
      expect(checkPrintedProof(result.proof, rendered, result.snapshot).gaps).toEqual([]);
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(result.proof.applications.map((app) => app.id)));
      for (const step of rendered.solution.steps) {
        expect(step.lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
      }
    };
    setAppLocale('en');
    expect(renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, direct.plan).plan).not.toBe(direct.plan);
    const english = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained);
    expect(english.plan).not.toBe(retained);
    check(english);
    setAppLocale('ru');
    const russian = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, english.plan);
    expect(russian.plan).not.toBe(english.plan);
    check(russian);
    const midpoint = result.proof.applications.find((app) => app.binding.kind === 'metric.isosceles-altitude')!;
    if (midpoint.binding.kind !== 'metric.isosceles-altitude') throw Error('Expected a median');
    const point = midpoint.binding.midpoint,
      names = { [point]: 'M1234567' };
    const wide = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained, names);
    expect(wide.plan).not.toBe(retained);
    expect(wide.solution.steps.length).toBeGreaterThan(russian.solution.steps.length);
    expect(wide.rendered.names[point]).toBe('M1234567');
    check(wide);
    const pinned = withCompetitionScope({ id: 'retained-measure-name', renderNames: { points: names, reserved: ['M'] } }, () =>
      renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained),
    );
    expect(pinned.plan).not.toBe(retained);
    expect(pinned.rendered.names[point]).toBe('M1234567');
    check(pinned);
    // Neither matching fields nor a claimed wire tag can manufacture this owner's private issuance.
    setAppLocale('en');
    const copied = { ...retained },
      forged = { ...retained, presentationOwner: 'measure-consumer-stages' };
    for (const external of [copied, forged]) {
      const preserved = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, external);
      expect(preserved.plan).toBe(external);
      check(preserved);
    }
    const external = buildRenderPlan(result.snapshot, result.proof, MEASURE_RULES, {
      policy: { ...createMeasureRenderPolicy(result.snapshot, MEASURE_RULES) },
    });
    setAppLocale('ru');
    expect(renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, external).plan).toBe(external);
    // Reusing the real policy does not make its old closed-over source the new plan's presentation source.
    const copiedSource = Object.freeze({ ...result.snapshot });
    expect(FIGURE_AUTHORITY.validate(copiedSource)).toBe(true);
    const wrongSource = buildRenderPlan(copiedSource, result.proof, MEASURE_RULES, {
      policy: createMeasureRenderPolicy(result.snapshot, MEASURE_RULES),
    });
    const rebuiltSource = renderMeasureSolution(copiedSource, result.proof, MEASURE_RULES, task.question, wrongSource);
    expect(rebuiltSource.plan).not.toBe(wrongSource);
    expect(checkPrintedProof(result.proof, rebuiltSource, copiedSource).gaps).toEqual([]);
  });
  it('does not cache mutable certificates and retains only the last context for a frozen proof', () => {
    const { result, task } = prepare(
      'area.triangle.isosceles-median',
      'triangle-area',
      { id: 'cube', params: { a: '6' } },
      { tri: ['B', 'D', 'K'] },
      [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
    );
    const policy = createMeasureRenderPolicy(result.snapshot, MEASURE_RULES);
    setAppLocale('ru');
    const first = policy.partition!(result.proof);
    expect(policy.partition!(result.proof)).toBe(first);
    setAppLocale('en');
    policy.partition!(result.proof);
    setAppLocale('ru');
    expect(policy.partition!(result.proof)).not.toBe(first);
    const applications = [...result.proof.applications],
      mutable = Object.freeze({ ...result.proof, applications });
    const before = policy.partition!(mutable);
    const issued = renderMeasureSolution(result.snapshot, mutable, MEASURE_RULES, task.question);
    applications.reverse();
    const after = policy.partition!(mutable);
    expect(after).not.toBe(before);
    expect(new Set(after!.flat())).toEqual(new Set(before!.flat()));
    const rebuilt = renderMeasureSolution(result.snapshot, mutable, MEASURE_RULES, task.question, issued.plan);
    expect(rebuilt.plan).not.toBe(issued.plan);
    expect(checkPrintedProof(mutable, rebuilt, result.snapshot).gaps).toEqual([]);
  });
});
