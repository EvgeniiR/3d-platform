import { writeFileSync } from 'node:fs';
/** Development acceptance of existing measure roots; the public activation flag stays false. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { SYMBOL_SCALE, unitScale } from '../../math/dimension';
import { plainName } from '../../math/format';
import { printedArithmetic } from '../../math/printedArithmetic.testSupport';
import { radDiv, radEq, radMulRat, radSquare, radToNumber } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vDot, vEq, vLenSq, vSub } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { replay } from '../claim/replay';
import * as search from '../claim/search';
import type { ApplicationStore, Candidate } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { stepDefinedLabels } from '../solutionLabels';
import { NOTE_BUDGET, type Solution, type SolveInput } from '../types';
import { prepareMeasure } from './prepare';
import { MEASURE_RULES } from './registry';
import { measureBlockRows } from './renderPolicy';
import { residualMeasureAssembly, residualMeasureRows } from './residualPresentation';
import { measureGoal, measureGoalPolicy } from './solve';
import type { MeasureKind } from './types';

const activation = vi.hoisted(() => ({ enabled: false, production: false }));
vi.mock('./registry', async (original) => {
  const actual = await original<typeof import('./registry')>();
  activation.production = actual.MEASURE_ACTIVATION_ENABLED;
  return {
    ...actual,
    get MEASURE_ACTIVATION_ENABLED() {
      return activation.enabled;
    },
  };
});
beforeEach(() => {
  activation.enabled = true;
});
afterEach(() => {
  activation.enabled = activation.production;
  setAppLocale('ru');
  vi.restoreAllMocks();
});

// Existing standalone engineering ceilings are retained at the real public boundary.
const sources = [
  { task: 'supplement1-cube-km', kind: 'segment-length', maxSteps: 2 },
  { task: 'supplement1-tetrahedron-midline', kind: 'segment-ratio', maxSteps: 2 },
  { task: 'supplement1-cube-diagonals-ratio', kind: 'segment-ratio', maxSteps: 3 },
  { task: 'school-box-oblique-triangle-area', kind: 'triangle-area', maxSteps: 2 },
  { task: 'school-tetrahedron-midpoint-face-area', kind: 'triangle-area', maxSteps: 3 },
  { task: 'cube-tetra-volume', kind: 'tetrahedron-volume', maxSteps: 2 },
  { task: 'school-tetrahedron-similar-volume', kind: 'tetrahedron-volume', maxSteps: 4 },
  // Independent native source arguments are frozen before evaluating these final proofs.
  { task: 'supplement1-tetrahedron-centroids', kind: 'segment-ratio', maxSteps: 3 },
  { task: 'school-prism6-alternate-vertices-area', kind: 'triangle-area', maxSteps: 4 },
  { task: 'school-pyramid6-axial-triangle', kind: 'triangle-area', maxSteps: 2 },
  { task: 'school-tetrahedron-median-plane-area', kind: 'triangle-area', maxSteps: 3 },
  { task: 'triangle-area-section', kind: 'triangle-area', maxSteps: 3 },
  { task: 'school-prism3-triangle-two-top-vertices', kind: 'triangle-area', maxSteps: 4 },
  { task: 'school-pyramid4-diagonal-triangle', kind: 'triangle-area', maxSteps: 3 },
  { task: 'school-octahedron-axial-triangle', kind: 'triangle-area', maxSteps: 4 },
  { task: 'school-prism3-tetrahedron-third', kind: 'tetrahedron-volume', maxSteps: 3 },
  { task: 'school-prism6-alternate-base-volume', kind: 'tetrahedron-volume', maxSteps: 3, expectedCost: 7 },
  { task: 'school-pyramid4-half-base-tetrahedron', kind: 'tetrahedron-volume', maxSteps: 3 },
  { task: 'school-octahedron-quarter-volume', kind: 'tetrahedron-volume', maxSteps: 4, expectedCost: 11 },
  { task: 'school-box-corner-tetrahedron', kind: 'tetrahedron-volume', maxSteps: 3 },
  { task: 'school-pyramid4-unequal-edge-ratios', kind: 'tetrahedron-volume', maxSteps: 4 },
  { task: 'supplement1-pyramid-sa-bc', kind: 'segment-length', maxSteps: 4 },
  { task: 'supplement1-tetrahedron-mn', kind: 'segment-length', maxSteps: 3 },
] as const;
type Source = (typeof sources)[number];

// These independent source changes are fixed before evaluating the public adapter.
const variations = [
  { id: 'source', dimensions: null, reorder: false },
  { id: 'resized-and-renamed', dimensions: { a: '11/3', b: '7/5', c: '13/4', h: '17/6' }, reorder: true },
] as const;

function sourceInput(source: Source, variation: (typeof variations)[number]): SolveInput {
  const original = findLibraryTask(source.task)!;
  const dimensions: Readonly<Record<string, string>> | null = variation.dimensions;
  const task = dimensions
    ? {
        ...original,
        template: {
          ...original.template,
          params: Object.fromEntries(Object.entries(original.template.params).map(([key, value]) => [key, dimensions[key] ?? value])),
        },
      }
    : original;
  const loaded = loadLibraryTask(task);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  if (variation.reorder) {
    const selected = Object.values(slots).find(Array.isArray)?.[0];
    const point = scene.points.find((point) => point.id === selected);
    if (!point) throw new Error('Source variation must retain an authored requested point');
    point.name = 'Q';
    scene.points.reverse();
  }
  const input = assembleSolveInput({
    scene,
    taskKind: source.kind,
    slots,
    statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: source.task } },
  });
  if (variation.reorder) {
    input.slots = Object.fromEntries(Object.entries(input.slots).map(([key, points]) => [key, [...points].reverse()]));
    input.faces = [...input.faces!].reverse();
  }
  return { ...input, method: 'synthetic', scale: null };
}

/** Exact coordinate identities independent of the measure engine, rules and answer formatter. */
function sourceSquared(kind: MeasureKind, input: SolveInput) {
  const squaredLength = (slot: string) => vLenSq(vSub(input.slots[slot][1].position, input.slots[slot][0].position));
  if (kind === 'segment-length') return squaredLength('segment');
  if (kind === 'segment-ratio') {
    const ratio = radDiv(squaredLength('s1'), squaredLength('s2'));
    if (!ratio) throw new Error('Source ratio denominator is zero');
    return ratio;
  }
  const [a, b, c, d] = input.slots[kind === 'triangle-area' ? 'tri' : 'tetra'].map((point) => point.position);
  const cross = vCross(vSub(b, a), vSub(c, a));
  return kind === 'triangle-area' ? radMulRat(vLenSq(cross), rat(1, 4)) : radMulRat(radSquare(vDot(cross, vSub(d, a))), rat(1, 36));
}

function readable(
  solution: Solution,
  input: SolveInput,
  auxiliaryPositions: readonly (typeof input.slots)[string][number]['position'][],
  english: boolean,
) {
  expect(new Set(solution.steps.map((step) => step.id)).size).toBe(solution.steps.length);
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  const definitions = solution.steps.flatMap(stepDefinedLabels).map(plainName);
  expect(new Set(definitions).size).toBe(definitions.length);
  const introduced = new Set<string>();
  const seen = new Set<string>();
  for (const step of solution.steps) {
    stepDefinedLabels(step).forEach((name) => introduced.add(plainName(name)));
    expect(step.title.trim()).not.toBe('');
    expect(step.note?.trim()).toBeTruthy();
    expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.lines.length).toBeGreaterThan(0);
    expect(step.lines.reduce((n, line) => n + 1 + (line.match(/\\\\/g)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
    expect(step.cues.length).toBeGreaterThan(0);
    expect((step.dependsOn ?? []).every((id) => seen.has(id))).toBe(true);
    for (const cue of step.cues)
      if (cue.kind === 'point' && cue.label && auxiliaryPositions.some((at) => vEq(at, cue.at)))
        expect(introduced.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
    for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    if (english) expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
    seen.add(step.id);
  }
  expect(solution.question.trim()).not.toBe('');
  expect(solution.cues.length).toBeGreaterThan(0);
}

describe('existing measure family public development acceptance', () => {
  it('opens the production flag and explicitly covers all four measure roots', () => {
    expect(activation.production).toBe(true);
    expect(new Set(sources.map((source) => source.kind))).toEqual(
      new Set(['segment-length', 'segment-ratio', 'triangle-area', 'tetrahedron-volume']),
    );
    activation.enabled = false;
    const run = vi.spyOn(search, 'search');
    for (const source of sources) expect(solve(source.kind, sourceInput(source, variations[0])).ok).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  for (const source of sources) {
    const cases = variations.flatMap((variation) => (['ru', 'en'] as const).map((locale) => ({ ...variation, locale })));
    it.each(cases)(`${source.task}: actual public search, replay and final output ($id, $locale)`, (variation) => {
      setAppLocale(variation.locale);
      const input = sourceInput(source, variation);
      const run = vi.spyOn(search, 'search');
      const result = solve(source.kind, input);
      if (process.env.MEASURE_ACCEPTANCE_CAPTURE) {
        writeFileSync(
          `${process.env.MEASURE_ACCEPTANCE_CAPTURE}/${source.task}-${variation.id}-${variation.locale}.json`,
          JSON.stringify(result, (_, value) => (typeof value === 'bigint' ? value.toString() : value), 2),
        );
      }
      expect(result.ok, !result.ok ? result.error : '').toBe(true);
      if (!result.ok) throw new Error(result.error);
      expect(run.mock.calls.length).toBeGreaterThan(0);
      if (result.diagnostics?.kind !== 'semantic-proof') throw new Error('Every accepted public measure needs actual proof evidence');
      const proof = result.diagnostics.proof;
      if ('expectedCost' in source) expect(proof.cost).toBe(source.expectedCost);
      const prepared = prepareMeasure(source.kind, input);
      if (prepared.status !== 'ready') throw new Error(`Source admission changed after public search: ${prepared.status}`);
      const selected = prepared.plans.find((plan) => plan.snapshot.id === proof.snapshot);
      if (!selected) throw new Error('Public winner does not match a freshly admitted original source');
      const candidate: Candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
      const store: ApplicationStore = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
      const options = { context: prepared.context, goalPolicy: measureGoalPolicy(selected.snapshot, prepared.question) };
      const checked = replay(selected.snapshot, candidate, store, MEASURE_RULES, undefined, FIGURE_AUTHORITY, options);
      expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
      if (!checked.ok) throw new Error(checked.error);
      expect(checked.proof).toEqual(proof);
      const assembly = residualMeasureAssembly(proof);
      if (assembly) {
        expect(assembly.stages.every((stage) => stage.length > 0)).toBe(true);
        expect(
          assembly.stages
            .flat()
            .map((app) => app.id)
            .sort(),
        ).toEqual(proof.applications.map((app) => app.id).sort());
        expect(assembly.stages).toHaveLength(result.solution.steps.length);
        for (const [stage, applications] of assembly.stages.entries()) {
          const rows = result.solution.steps[stage].lines.reduce((count, line) => count + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
          expect(rows).toBeLessThanOrEqual(measureBlockRows(applications, proof));
          expect(measureBlockRows(applications, proof)).toBeLessThanOrEqual(9);
        }
        expect(() => residualMeasureRows({ ...proof.applications[0] }, proof)).toThrow('outside its checked proof');
        // A different consumer or an extra application cannot inherit the native partition.
        expect(residualMeasureAssembly({ ...proof, root: { ...proof.root, app: proof.applications[0].id } })).toBeNull();
        expect(residualMeasureAssembly({ ...proof, applications: [...proof.applications, proof.applications[0]] })).toBeNull();
      }

      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      if (!measureGoal(prepared.question)(root)) throw new Error('Public root must measure its original requested object');
      expect(radEq(root.value, sourceSquared(source.kind, input))).toBe(true);
      const rhs = result.solution.answerTex.split('\\approx')[0].split('=');
      expect(rhs).toHaveLength(2);
      expect(printedArithmetic(rhs[1])).toBeCloseTo(Math.sqrt(radToNumber(sourceSquared(source.kind, input))), 10);
      if (variation.id === 'source')
        expect(result.solution.answerTex).toBe(
          variation.locale === 'ru'
            ? findLibraryTask(source.task)!.expected
            : findLibraryTask(source.task)!.expected!.replace(/(?<=\d),(?=\d)/g, '.'),
        );
      const assessment = inspectProofDiagnostics(
        serializeProofDiagnostics(result.diagnostics, result.solution.steps, 'synthetic'),
        result.solution.steps,
        'synthetic',
      );
      expect(assessment.status).toBe('measured');
      expect(assessment.structuralIssues).toEqual([]);
      expect(result.solution.steps.length).toBeLessThanOrEqual(source.maxSteps);
      expect(result.solution.method).toBe('synthetic');
      const auxiliaryPositions = Object.entries(selected.snapshot.points)
        .filter(
          ([id, point]) =>
            point.origin === 'auxiliary' && proof.points[id] && !input.allPoints!.some((point) => vEq(point.position, proof.points[id])),
        )
        .map(([id]) => proof.points[id]);
      readable(result.solution, input, auxiliaryPositions, variation.locale === 'en');
      if (variation.reorder) expect(result.solution.question).toContain('Q');

      // Common finishing must neither repeat school steps nor attach dimensions to a ratio.
      const symbolic = solve(source.kind, { ...input, scale: SYMBOL_SCALE });
      const unit = solve(source.kind, { ...input, scale: unitScale('cm') });
      if (!symbolic.ok || !unit.ok) throw new Error('A positive common scale must preserve the accepted measure proof');
      expect(symbolic.diagnostics).toEqual(result.diagnostics);
      expect(unit.diagnostics).toEqual(result.diagnostics);
      expect(unit.solution.steps).toEqual(result.solution.steps);
      expect(symbolic.solution.steps[0].id).toBe('scale-normalization');
      if (source.kind === 'segment-ratio') {
        expect(symbolic.solution.steps.slice(1)).toEqual(result.solution.steps);
        expect(symbolic.solution.answerTex).toBe(result.solution.answerTex);
        expect(unit.solution.answerTex).toBe(result.solution.answerTex);
      } else {
        const power = source.kind === 'segment-length' ? 1 : source.kind === 'triangle-area' ? 2 : 3;
        expect(symbolic.solution.steps.at(-1)!.id).toBe('scale-restore');
        expect(symbolic.solution.steps.slice(1, -1)).toEqual(result.solution.steps);
        expect(symbolic.solution.answerTex).toContain(power === 1 ? '\\,a' : `a^{${power}}`);
        const label = variation.locale === 'ru' ? '\\text{см}' : '\\text{cm}';
        expect(unit.solution.answerTex).toContain(power === 1 ? label : `${label}^{${power}}`);
      }
      readable(symbolic.solution, input, auxiliaryPositions, variation.locale === 'en');
      expect(replay(selected.snapshot, candidate, store, MEASURE_RULES, undefined, { validate: () => false }, options).ok).toBe(false);
    });
  }

  it.each(['supplement1-tetrahedron-midline', 'supplement1-tetrahedron-centroids'])(
    'preserves the ordered dimensionless ratio for %s',
    (id) => {
      const source = sources.find((source) => source.task === id)!;
      const input = sourceInput(source, variations[0]);
      const reversed = { ...input, slots: { s1: input.slots.s2, s2: input.slots.s1 } };
      const result = solve('segment-ratio', reversed);
      if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw new Error('The reciprocal source ratio must be proved');
      const proof = result.diagnostics.proof;
      if ('expectedCost' in source) expect(proof.cost).toBe(source.expectedCost);
      const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
      expect(root.kind).toBe('length-ratio-sq');
      if (root.kind !== 'length-ratio-sq') return;
      expect(radEq(root.value, sourceSquared('segment-ratio', reversed))).toBe(true);
      expect(result.solution.steps.length).toBeLessThanOrEqual(source.maxSteps);
      expect(result.solution.answerTex).toContain(id.endsWith('centroids') ? '3:1' : '2:1');
    },
  );
});
