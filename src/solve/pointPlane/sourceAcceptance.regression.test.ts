/** Actual public source tasks, their searched proofs and final teaching steps; pedagogy remains unreviewed. */
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { PLAIN_SCALE, SYMBOL_SCALE } from '../../math/dimension';
import { plainName } from '../../math/format';
import { printedArithmetic } from '../../math/printedArithmetic.testSupport';
import { radDiv, radEq, radSquare, radToNumber } from '../../math/rad';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { assembleSolveInput } from '../../tasks/taskSolveInput';
import { POINT_PLANE_ACCEPTANCE_REFERENCES } from '../bench/references';
import { validateReference } from '../bench/references.validation';
import { inspectProofDiagnostics, serializeProofDiagnostics } from '../bench/proofDiagnostics';
import { PREFERENCES } from '../bench/preferences';
import { compatibleSourceExtension } from '../claim/sourceLifecycle';
import { replay } from '../claim/replay';
import type { ApplicationStore, Candidate, ProofSnapshot, ReplayedProof } from '../claim/types';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { solve } from '../solvers';
import { expectMeasurementStepsEqual } from '../measurementSteps.testSupport';
import { stepDefinedLabels } from '../solutionLabels';
import { NOTE_BUDGET, type Solution, type SolveInput } from '../types';
import { pointPlaneArgument } from './argument';
import { preparePointPlane } from './prepare';
import { pointPlaneMethodPolicy } from './pointPlaneMethodPolicy';
import { STEP_ROW_LIMIT, physicalRows } from '../claim/stepRows';

afterEach(() => setAppLocale('ru'));

// Membership and these source perturbations are fixed before tuning this acceptance wave.
// The held-out dimensions are independent of the calibration dimensions and of solver output.
const variations = [
  { id: 'source', membership: 'calibration', dimensions: null },
  { id: 'resized', membership: 'calibration', dimensions: { a: '5', b: '2', c: '7', h: '3' } },
  { id: 'held-out', membership: 'held-out', dimensions: { a: '7/3', b: '11/5', c: '13/4', h: '17/6' } },
] as const;

// The pairs that the whole-task-book run refuses are dropped from the advertisement and recorded in the task-book refusals,
// so the acceptance does not assert their coverage.
const REFUSED = new Set([
  'school-box-distance-intercepts/synthetic',
  'school-box-distance-diagonal-plane/synthetic',
  'school-prism3-oblique-plane-distance/volume',
  'school-pyramid4-far-vertex-face-distance/synthetic',
]);

// One source from each materially different admitted geometry; the full nominal reference set stays mandatory.
const variedPairs = new Set([
  'cube-distance-point-plane/volume',
  'school-pyramid6-centre-side-face/synthetic',
  'school-tetrahedron-half-edge-height/synthetic',
]);

function sourceInput(task: LibraryTask, variation: (typeof variations)[number]): SolveInput {
  const dimensions: Readonly<Record<string, string>> | null = variation.dimensions;
  const varied = dimensions
    ? {
        ...task,
        template: {
          ...task.template,
          params: Object.fromEntries(Object.entries(task.template.params).map(([key, value]) => [key, dimensions[key] ?? value])),
        },
      }
    : task;
  const loaded = loadLibraryTask(varied);
  if (!loaded.ok) throw new Error(loaded.error);
  const { scene, slots, statement } = loaded.loaded;
  if (variation.membership === 'held-out') {
    const point = scene.points.find((point) => point.id === (Array.isArray(slots.point) ? slots.point[0] : undefined));
    if (!point) throw new Error('The held-out source must name its requested point');
    point.name = 'Q';
  }
  const input = assembleSolveInput({
    scene,
    taskKind: task.kind,
    slots,
    statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: task.id } },
  });
  if (variation.membership === 'held-out') {
    input.slots = { ...input.slots, plane: [...input.slots.plane].reverse() };
    input.faces = [...input.faces!].reverse();
  }
  return input;
}

/** Independent determinant identity; no solver, proof rule, distance helper or printed answer is read. */
function sourceSquaredDistance(input: SolveInput) {
  const [a, b, c] = input.slots.plane;
  const n = vCross(vSub(b.position, a.position), vSub(c.position, a.position));
  const square = radDiv(radSquare(vDot(vSub(input.slots.point[0].position, a.position), n)), vDot(n, n));
  if (!square) throw new Error('Acceptance source has no exact plane distance');
  return square;
}

function checkedWinner(input: SolveInput, proof: ReplayedProof, snapshot: ProofSnapshot | undefined) {
  const prepared = preparePointPlane(input);
  if (prepared.status !== 'ready') throw new Error(`Public source is not admitted: ${prepared.status}`);
  if (!snapshot || !FIGURE_AUTHORITY.validate(snapshot) || !compatibleSourceExtension(prepared.source, snapshot))
    throw Error('The public proof needs a freshly authenticated extension of its original source');
  const candidate: Candidate = { root: proof.root, applications: proof.applications.map((app) => app.id) };
  const store: ApplicationStore = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
  const options = {
    context: proof.context,
    goalPolicy: pointPlaneMethodPolicy(
      snapshot,
      prepared.question,
      proof.applications.some((app) => app.rule === 'distance.from-volume') ? 'volume' : 'geometry',
    ),
  };
  expect(proof.context.method).toBe(prepared.context.method);
  const { rules } = pointPlaneArgument(prepared);
  const checked = replay(snapshot, candidate, store, rules, undefined, FIGURE_AUTHORITY, options);
  expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
  if (!checked.ok) throw new Error(checked.error);
  expect(checked.proof).toEqual(proof);
  const root = checked.proof.applications.find((app) => app.id === checked.proof.root.app)!.outputs[checked.proof.root.output];
  if (root.kind !== 'distance-sq') throw new Error('The public root must claim a plane distance');
  expect(root.point).toBe(input.slots.point[0].id);
  expect(root.plane).toBe(prepared.question.plane);
  expect(radEq(root.value, sourceSquaredDistance(input))).toBe(true);
  return { snapshot, root, candidate, store, rules, options };
}

function readable(solution: Solution, snapshot: ProofSnapshot, proof: ReplayedProof, input: SolveInput, english: boolean) {
  expect(new Set(solution.steps.map((step) => step.id)).size).toBe(solution.steps.length);
  expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
  const definitions = solution.steps.flatMap(stepDefinedLabels).map(plainName);
  expect(new Set(definitions).size).toBe(definitions.length);
  const auxiliaryPositions = Object.entries(snapshot.points)
    .filter(
      ([id, point]) =>
        point.origin === 'auxiliary' && proof.points[id] && !input.allPoints!.some((given) => vEq(given.position, proof.points[id])),
    )
    .map(([id]) => proof.points[id]);
  const introduced = new Set<string>();
  const seen = new Set<string>();
  for (const step of solution.steps) {
    stepDefinedLabels(step).forEach((name) => introduced.add(plainName(name)));
    expect(step.title.trim()).not.toBe('');
    expect(step.note?.trim()).toBeTruthy();
    expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
    expect(step.lines.length).toBeGreaterThan(0);
    expect(physicalRows(step.lines)).toBeLessThanOrEqual(STEP_ROW_LIMIT);
    expect(step.cues.length).toBeGreaterThan(0);
    expect((step.dependsOn ?? []).every((parent) => seen.has(parent))).toBe(true);
    for (const cue of step.cues)
      if (cue.kind === 'point' && cue.label && auxiliaryPositions.some((at) => vEq(at, cue.at)))
        expect(introduced.has(plainName(cue.label)), `Define ${cue.label} before drawing it`).toBe(true);
    for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
    if (step.view) {
      expect(vIsZero(step.view.direction)).toBe(false);
      expect(step.view.along.trim()).not.toBe('');
    }
    if (english) expect(`${step.title} ${step.note}`).not.toMatch(/[А-Яа-яЁё]/);
    seen.add(step.id);
  }
  expect(solution.steps.some((step) => step.view)).toBe(true);
  expect(solution.question.trim()).not.toBe('');
  expect(solution.cues.length).toBeGreaterThan(0);
}

describe('strict public point-to-plane source acceptance', () => {
  it('enrolls every migrated school reference without replacing existing preference bounds', () => {
    for (const reference of POINT_PLANE_ACCEPTANCE_REFERENCES) {
      expect(findLibraryTask(reference.task)!.kind).toBe('distance-point-plane');
      // A pair the solver declares refused has no acceptance gate: its reference stays as the teacher's text.
      if (REFUSED.has(`${reference.task}/${reference.method}`)) {
        expect(reference.acceptance).toBeUndefined();
        continue;
      }
      expect(reference.acceptance).toMatchObject({ basis: 'engineering-milestone', membership: 'calibration' });
      const preferred = PREFERENCES.find(
        (row) => row.task === reference.task && row.method === reference.method && row.chapter === undefined,
      );
      if (preferred && 'maxSteps' in preferred) expect(reference.acceptance!.maxSteps).toBe(preferred.maxSteps);
      else expect(reference.acceptance!.maxSteps).toBeUndefined();
    }
  });

  for (const reference of POINT_PLANE_ACCEPTANCE_REFERENCES.filter((row) => !REFUSED.has(`${row.task}/${row.method}`))) {
    describe(`${reference.task}/${reference.method}`, () => {
      const selected = variedPairs.has(`${reference.task}/${reference.method}`) ? variations : [variations[0]];
      const cases = selected.flatMap((variation) => (['ru', 'en'] as const).map((locale) => ({ ...variation, locale })));
      it.each(cases)('accepts $id ($membership, $locale) through search, fresh replay and final steps', (variation) => {
        const task = findLibraryTask(reference.task)!;
        if (variation.id === 'source') {
          expect(validateReference(reference).filter((check) => !check.holds)).toEqual([]);
          expect(reference.validation.pedagogy).toBe('unreviewed');
        }
        const locale = variation.locale;
        setAppLocale(locale);
        const input = { ...sourceInput(task, variation), method: reference.method, scale: null };
        const result = solve(task.kind, input);
        expect(result.ok, !result.ok ? result.error : '').toBe(true);
        if (!result.ok) throw new Error(result.error);
        if (result.diagnostics?.kind !== 'semantic-proof') throw new Error('Every accepted public result needs typed proof evidence');
        const proof = result.diagnostics.proof;
        const checked = checkedWinner(input, proof, result.diagnostics.snapshot);
        const printed = result.solution.answerTex.split('\\approx')[0].split('=');
        expect(printed).toHaveLength(2);
        expect(printedArithmetic(printed[1])).toBeCloseTo(Math.sqrt(radToNumber(sourceSquaredDistance(input))), 10);
        if (variation.id === 'source' && 'squared' in reference.expected)
          expect(radEq(checked.root.value, reference.expected.squared)).toBe(true);
        const assessment = inspectProofDiagnostics(
          serializeProofDiagnostics(result.diagnostics, result.solution.steps, reference.method),
          result.solution.steps,
          reference.method,
        );
        expect(assessment.status).toBe('measured');
        expect(assessment.structuralIssues).toEqual([]);
        expect(result.solution.method).toBe(reference.method);
        readable(result.solution, checked.snapshot, proof, input, locale === 'en');
        if (variation.membership === 'held-out') expect(result.solution.question).toContain('Q');

        if (variation.id === 'source' && variedPairs.has(`${reference.task}/${reference.method}`)) {
          const scaled = solve(task.kind, { ...input, scale: SYMBOL_SCALE });
          expect(scaled.ok, !scaled.ok ? scaled.error : '').toBe(true);
          if (!scaled.ok) throw new Error(scaled.error);
          expect(scaled.diagnostics).toEqual(result.diagnostics);
          expect(scaled.solution.steps[0].id).toBe('scale-normalization');
          expect(scaled.solution.steps.at(-1)!.id).toBe('scale-restore');
          expectMeasurementStepsEqual(scaled.solution.steps.slice(1, -1), SYMBOL_SCALE, result.solution.steps, input.scale ?? PLAIN_SCALE);
          expect(scaled.solution.answerTex).toMatch(/\\,a(?:\s|$|\\)/);
          readable(scaled.solution, checked.snapshot, proof, input, locale === 'en');
        }
      });
    });
  }

  it('rejects corrupted actual public provenance instead of trusting a reported replay status', () => {
    const reference = POINT_PLANE_ACCEPTANCE_REFERENCES.find((row) => row.task === 'cube-distance-point-plane' && row.method === 'volume')!;
    const input = { ...sourceInput(findLibraryTask(reference.task)!, variations[0]), method: reference.method };
    const result = solve('distance-point-plane', input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw new Error('Missing actual public proof');
    const checked = checkedWinner(input, result.diagnostics.proof, result.diagnostics.snapshot);
    const missing = Object.fromEntries(Object.entries(checked.store).filter(([id]) => id !== checked.candidate.root.app));
    expect(replay(checked.snapshot, checked.candidate, missing, checked.rules, undefined, FIGURE_AUTHORITY, checked.options).ok).toBe(
      false,
    );
    expect(
      replay(checked.snapshot, checked.candidate, checked.store, checked.rules, undefined, { validate: () => false }, checked.options).ok,
    ).toBe(false);
  });
});
