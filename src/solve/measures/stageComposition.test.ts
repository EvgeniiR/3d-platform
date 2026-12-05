import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { radEq, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vLenSq, vSub } from '../../math/vec3';
import { loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { buildRenderPlan, withRenderNamePins } from '../claim/render';
import { ref } from '../claim/core.testSupport';
import type { EvidenceRef } from '../claim/types';
import { planeReference, requirePlaneTriple } from '../claim/planes';
import { checkPrintedProof } from '../claim/presentationFinalize';
import { replay } from '../claim/replay';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { createMeasureRenderPolicy } from './renderPolicy';
import { measureGoalPolicy, solvePreparedMeasure } from './solve';
import { renderMeasureSolution } from './templates';
import { consumedSlots, createMathTemplate, formulaProfile } from '../templates/math';
import type { MeasureKind } from './types';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));
const prism = { id: 'prism', params: { n: '6', a: '2', h: '3', origin: 'vertex' } };
const pyramid = (n: string) => ({ id: 'pyramid', params: { n, a: '6', h: '4', origin: 'center' } });
function prepare(
  technique: string,
  kind: MeasureKind,
  template: LibraryTask['template'],
  slots: Record<string, string[]>,
  extras?: LibraryTask['extras'],
  without: readonly string[] = [],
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
  const task = prepareMeasure(kind, input);
  if (task.status !== 'ready') throw Error(task.reason);
  // These original-rule variants exercise the declared median and slant derivations.
  const rules = MEASURE_RULES.filter((rule) =>
    technique.includes('isosceles-median')
      ? rule.id !== 'area.heron'
      : technique.includes('three-perpendiculars')
        ? rule.id !== 'metric.right-triangle-altitude'
        : true,
  ).filter((rule) => !without.includes(rule.id));
  const result = solvePreparedMeasure(task, { rules });
  if (result.status !== 'proved') throw Error(`${result.status}:${'reason' in result ? result.reason : ''}`);
  return { result, task, input };
}
type CompositionCase = {
  name: string;
  technique: string;
  kind: MeasureKind;
  template: LibraryTask['template'];
  slots: Record<string, string[]>;
  extras?: LibraryTask['extras'];
};
const cases: readonly CompositionCase[] = [
  {
    name: 'a right area after the plane normal',
    technique: 'area.triangle.right-legs',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'B', 'E1'] },
  },
  {
    name: 'an isosceles median with its midpoint',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: pyramid('3'),
    slots: { tri: ['A', 'B', 'S'] },
  },
  {
    name: 'the two preparations of three perpendiculars',
    technique: 'area.triangle.three-perpendiculars',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'B', 'F1'] },
  },
  {
    name: 'a median area with an authored ratio point',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: { id: 'cube', params: { a: '6' } },
    slots: { tri: ['B', 'D', 'K'] },
    extras: [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
  },
  {
    name: 'a transferred height and its area',
    technique: 'area.triangle.plane-altitude',
    kind: 'triangle-area',
    template: pyramid('4'),
    slots: { tri: ['A', 'C', 'M'] },
    extras: [{ name: 'M', def: { kind: 'midpoint', a: 'S', b: 'B' } }],
  },
  {
    name: 'the stated height and its normal before a hexagonal-pyramid median',
    technique: 'area.triangle.isosceles-median',
    kind: 'triangle-area',
    template: { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } },
    slots: { tri: ['A', 'C', 'S'] },
  },
  {
    name: 'a Pythagorean slant height consumed by its area',
    technique: 'area.triangle.three-perpendiculars',
    kind: 'triangle-area',
    template: prism,
    slots: { tri: ['A', 'D', 'E1'] },
  },
  {
    name: 'the base area consumed by a volume',
    technique: 'volume.tetra.base-height',
    kind: 'tetrahedron-volume',
    template: { id: 'pyramid', params: { n: '6', a: '2', h: '3', origin: 'center' } },
    slots: { tetra: ['S', 'A', 'B', 'C'] },
  },
];

describe('checked measure consumer stages', () => {
  it('announces the dependent midpoint constructions separately for inverse apothem data', () => {
    const { result, task, input } = prepare(
      'area.triangle.three-perpendiculars',
      'triangle-area',
      { id: 'pyramid', params: { n: '3', a: '6', heightMode: 'apothem', apothem: 'sqrt(19)', origin: 'center' } },
      { tri: ['A', 'B', 'S'] },
      undefined,
      // The stated apothem is the altitude of the lateral face, so the search prefers its direct area (or Heron) to
      // constructions; this fixture withholds both, and the proof halves the face at the foot of the apothem after the base midpoint.
      ['area.base-altitude', 'area.heron'],
    );
    const limits = result.attempts.find((attempt) => attempt.id === result.planId)!.allocatedLimits;
    expect(limits.auxiliaries).toBe(3);
    expect(result.proof.applications.flatMap((app) => app.introduces)).toHaveLength(2);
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
      const proof = { ...checked.proof, applications: [...checked.proof.applications] };
      const rendered = renderMeasureSolution(result.snapshot, proof, MEASURE_RULES, task.question);
      expect(checkPrintedProof(proof, rendered, result.snapshot).gaps).toEqual([]);
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(proof.applications.map((app) => app.id)));
      for (const block of rendered.plan.blocks) expect(block.applications.flatMap((app) => app.introduces).length).toBeLessThanOrEqual(1);
      for (const step of rendered.solution.steps) {
        expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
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
      const proof = { ...replayed.proof, applications: [...replayed.proof.applications] };
      const rendered = renderMeasureSolution(result.snapshot, proof, MEASURE_RULES, task.question);
      expect(checkPrintedProof(proof, rendered, result.snapshot).gaps).toEqual([]);
      const owned = Object.values(rendered.rendered.diagnostics).flat();
      expect(owned.length).toBe(proof.applications.length);
      expect(new Set(owned)).toEqual(new Set(proof.applications.map((app) => app.id)));
      for (const step of rendered.solution.steps) {
        expect(physicalRows(step.lines), `${entry.name} ${step.title}`).toBeLessThanOrEqual(9);
        expect(step.note!.length).toBeLessThanOrEqual(340);
        if (locale === 'en') expect([step.title, step.note].join(' ')).not.toMatch(/[А-Яа-яЁё]/);
        for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      }
    }
  });
  it('omits an unused altitude calculation but restores it when its length is the checked root', () => {
    const { result, task } = prepare('area.triangle.right-legs', 'triangle-area', prism, { tri: ['A', 'B', 'E1'] }, undefined, [
      'regular.hexagon-short-chords',
    ]);
    const consumed = consumedSlots(result.proof);
    const altitude = result.proof.applications.find(
      (app) =>
        app.binding.kind === 'regular.side-altitude' &&
        app.outputs.some((claim, index) => claim.kind === 'length-sq' && consumed.get(app.id)?.has(index)),
    )!;
    expect(altitude).toBeDefined();
    const perpendicular = altitude.outputs.findIndex((claim) => claim.kind === 'orthogonal-directions');
    const consumer = result.proof.applications.find((app) =>
      app.premises.some((premise) => premise.app === altitude.id && premise.output === perpendicular),
    )!;
    expect(consumer).toBeDefined();
    const archive = new Map(result.proof.applications.map((app) => [app.id, app]));
    const replayTo = (root: EvidenceRef) => {
      const selected = new Set<string>();
      const visit = (id: string) => {
        if (selected.has(id)) return;
        selected.add(id);
        archive.get(id)!.premises.forEach((port) => visit(port.app));
      };
      visit(root.app);
      const store = Object.fromEntries([...selected].map((id) => [id, archive.get(id)!]));
      const replayed = replay(result.snapshot, { root, applications: [...selected] }, store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, {
        context: task.context,
      });
      if (!replayed.ok) throw Error(replayed.error);
      return replayed.proof;
    };
    const names = result.rendered.names;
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
    const directionProof = replayTo(ref(consumer));
    const directionSlots = consumedSlots(directionProof);
    expect([...directionSlots.get(altitude.id)!]).toEqual([perpendicular]);
    expect(createMathTemplate(result.snapshot, directionProof).renderApplication(altitude, { block, naming })!.lines).toHaveLength(1);
    expect(formulaProfile(altitude, directionSlots)).toBe(1);
    expect(createMathTemplate(result.snapshot, result.proof).renderApplication(altitude, { block, naming })!.lines).toHaveLength(4);
    expect(formulaProfile(altitude, consumed)).toBe(4);
    const lengthProof = replayTo(
      ref(
        altitude,
        altitude.outputs.findIndex((claim) => claim.kind === 'length-sq'),
      ),
    );
    const full = createMathTemplate(result.snapshot, lengthProof).renderApplication(altitude, { block, naming })!;
    expect(full.lines).toHaveLength(4);
    expect(formulaProfile(altitude, consumedSlots(lengthProof))).toBe(4);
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
    const rendered = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question);
    expect(checkPrintedProof(result.proof, rendered, result.snapshot).gaps).toEqual([]);
    expect(Object.values(rendered.rendered.names)).toContain('K1234567');
  });
  it('revalidates retained proof structure across languages, names and external partitions', () => {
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
    const check = (rendered: ReturnType<typeof renderMeasureSolution>) => {
      expect(rendered.solution.answerTex.split('\\approx')[0]).toBe(result.solution.answerTex.split('\\approx')[0]);
      expect(checkPrintedProof(result.proof, rendered, result.snapshot).gaps).toEqual([]);
      expect(new Set(Object.values(rendered.rendered.diagnostics).flat())).toEqual(new Set(result.proof.applications.map((app) => app.id)));
      for (const step of rendered.solution.steps) {
        expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
        expect(step.note!.length).toBeLessThanOrEqual(340);
      }
    };
    setAppLocale('en');
    check(renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, direct.plan));
    const english = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained);
    check(english);
    setAppLocale('ru');
    const russian = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, english.plan);
    check(russian);
    const point = result.proof.applications.flatMap((app) => app.introduces)[0];
    if (!point) throw Error('Expected a construction point to rename');
    const names = { [point]: 'M1234567' };
    const wide = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained, names);
    expect(wide.rendered.names[point]).toBe('M1234567');
    check(wide);
    const pinned = withRenderNamePins({ points: names, reserved: ['M'] }, () =>
      renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, retained),
    );
    expect(pinned.rendered.names[point]).toBe('M1234567');
    check(pinned);
    // Copied and tagged plans cannot replace the checked mathematical partition.
    setAppLocale('en');
    const copied = { ...retained },
      forged = { ...retained, presentationOwner: 'measure-consumer-stages' };
    for (const external of [copied, forged]) {
      const preserved = renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, external);
      check(preserved);
    }
    const external = buildRenderPlan(result.snapshot, result.proof, MEASURE_RULES, {
      policy: { ...createMeasureRenderPolicy(result.snapshot, MEASURE_RULES) },
    });
    setAppLocale('ru');
    check(renderMeasureSolution(result.snapshot, result.proof, MEASURE_RULES, task.question, external));
    // Reusing the real policy does not make its old closed-over source the new plan's presentation source.
    const copiedSource = Object.freeze({ ...result.snapshot });
    expect(FIGURE_AUTHORITY.validate(copiedSource)).toBe(true);
    const wrongSource = buildRenderPlan(copiedSource, result.proof, MEASURE_RULES, {
      policy: createMeasureRenderPolicy(result.snapshot, MEASURE_RULES),
    });
    const rebuiltSource = renderMeasureSolution(copiedSource, result.proof, MEASURE_RULES, task.question, wrongSource);
    expect(checkPrintedProof(result.proof, rebuiltSource, copiedSource).gaps).toEqual([]);
  });
  it('retains the complete mathematical partition after caller ordering and locale changes', () => {
    const { result, task } = prepare(
      'area.triangle.isosceles-median',
      'triangle-area',
      { id: 'cube', params: { a: '6' } },
      { tri: ['B', 'D', 'K'] },
      [{ name: 'K', def: { kind: 'ratio', a: 'A', b: 'A1', m: '1', n: '2' } }],
    );
    const applications = [...result.proof.applications],
      mutable = Object.freeze({ ...result.proof, applications });
    const render = () => renderMeasureSolution(result.snapshot, mutable, MEASURE_RULES, task.question);
    setAppLocale('ru');
    const before = render();
    setAppLocale('en');
    const english = render();
    expect(english.solution.steps.map((step) => step.title + step.note).join(' ')).not.toMatch(/[А-Яа-яЁё]/);
    setAppLocale('ru');
    expect(render().solution).toEqual(before.solution);
    applications.reverse();
    const after = render();
    expect(checkPrintedProof(mutable, after, result.snapshot).gaps).toEqual([]);
    expect(new Set(Object.values(after.rendered.diagnostics).flat())).toEqual(new Set(applications.map((app) => app.id)));
    expect(Object.values(after.rendered.diagnostics).flat()).toHaveLength(applications.length);
    expect(after.solution.answerTex).toBe(before.solution.answerTex);
  });
});
