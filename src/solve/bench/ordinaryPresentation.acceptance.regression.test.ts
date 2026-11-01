import { MOVES_WITH_IMPROVEMENT } from './benchMoves.testSupport';
import { createExtensibleInferenceWorkspace } from '../claim/inferenceWorkspace';
/** Frozen ordinary references through real public search, a fresh source replay and final bilingual steps. */
import { appendFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { renderToString } from 'katex';
import { setAppLocale } from '../../i18n/locale';
import { plainName } from '../../math/format';
import { RAD_ONE, radEq, radSub } from '../../math/rad';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { prepareAngle } from '../angles/prepare';
import { angleMethodPolicy } from '../angles/methodPolicy';
import { ANGLE_RULES } from '../angles/registry';
import { replay } from '../claim/replay';
import type { GoalProofPolicy, ProofSnapshot, RuleRegistry } from '../claim/types';
import { preparePointLine } from '../pointLine/prepare';
import { pointLineGoalPolicy } from '../pointLine/solve';
import { POINT_LINE_RULES } from '../pointLine/registry';
import { preparePointPlane } from '../pointPlane/prepare';
import { pointPlaneMethodPolicy } from '../pointPlane/pointPlaneMethodPolicy';
import { POINT_PLANE_RULES } from '../rules/pointPlaneRegistry';
import { FIGURE_AUTHORITY } from '../rules/figureSources';
import { stepDefinedLabels } from '../solutionLabels';
import { solve } from '../solvers';
import { prepareSkew } from '../skew/prepare';
import { SKEW_RULES } from '../skew/registry';
import { skewMethodPolicy } from '../skew/methodPolicy';
import { NOTE_BUDGET } from '../types';
import baselineJson from './bench-baseline.json';
import { copyPublicAnswer } from './answerDefinitions';
import { corpusDiagnostics } from './corpus';
import { inspectProofDiagnostics, serializeProofDiagnostics } from './proofDiagnostics';
import { BENCHMARK_REFERENCES, ORDINARY_TYPED_ACCEPTANCE_REFERENCES, SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES } from './references';
import { validateReference } from './references.validation';
import { caseKey, parseBaseline, scoreCorpus, type ScorerRecord } from './scorer';
import refusalsJson from './bench-refusals.json' with { type: 'json' };
import { parseRefusals } from './refusals';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
const baseline = parseBaseline(baselineJson);
const refused = new Set(parseRefusals(refusalsJson).map(({ task, method }) => caseKey({ task, method })));

describe('ordinary public typed proof presentation acceptance', () => {
  it('enrolls all enabled ordinary distance and angle references and keeps disabled domains explicit', () => {
    const kinds = new Set([
      'distance-point-plane',
      'distance-point-line',
      'distance-skew-lines',
      'angle-lines',
      'angle-line-plane',
      'angle-planes',
      'dihedral-edge',
    ]);
    for (const reference of BENCHMARK_REFERENCES.filter((row) => row.method === 'synthetic' || row.method === 'volume')) {
      const source = findLibraryTask(reference.task)!;
      const separatelyEnrolled = SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES.includes(reference);
      // A pair the solver declares refused is not enrolled: it has no proof to hold to a ceiling.
      expect(!!reference.acceptance, `${reference.task}/${reference.method}`).toBe(
        (kinds.has(source.kind) || separatelyEnrolled) && !refused.has(caseKey(reference)),
      );
      if (separatelyEnrolled) expect(['segment-plane-ratio', 'solid-volume']).toContain(source.kind);
    }
    expect(ORDINARY_TYPED_ACCEPTANCE_REFERENCES.length).toBeGreaterThan(0);
  });
  it.each(ORDINARY_TYPED_ACCEPTANCE_REFERENCES)('$task/$method: source, replay, reasons, order and absolute ceiling', (reference) => {
    accept(reference, findLibraryTask(reference.task)!);
  });
  it.each([
    'cube-midpoint-angle',
    'cube-planes-angle',
    'school-pyramid4-opposite-lateral-lines',
    'school-octahedron-obtuse-dihedral',
    'school-pyramid3-base-dihedral',
  ])('%s: preserves complete bounded proofs over exact scales and reordered renamed sources', (task) => {
    const reference = ORDINARY_TYPED_ACCEPTANCE_REFERENCES.find((row) => row.task === task && row.method === 'synthetic')!;
    const original = findLibraryTask(task)!;
    for (const scale of ['1/3', 'sqrt(2)', '7/2']) {
      const params = Object.fromEntries(
        Object.entries(original.template.params).map(([key, value]) => [
          key,
          ['a', 'b', 'c', 'h'].includes(key) ? `(${value})*(${scale})` : value,
        ]),
      );
      accept(reference, { ...original, template: { ...original.template, params } }, true);
    }
  });
});

function accept(reference: (typeof ORDINARY_TYPED_ACCEPTANCE_REFERENCES)[number], source: LibraryTask, variant = false) {
  if (!variant) expect(validateReference(reference).every((check) => check.holds)).toBe(true);
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    if (variant) {
      scene.points.forEach((point, index) => {
        point.name = `V${index + 1}`;
      });
      scene.points.reverse();
    }
    const original = taskSolveInput({
      scene,
      slots,
      scale: { kind: 'plain' },
      taskKind: source.kind,
      statement: { mode: 'scene', edited: false, nodes: statement, generator: { kind: 'library', taskId: source.id } },
    });
    if (!original) throw Error('Missing source input');
    const input = { ...original, method: reference.method };
    const result = solve(source.kind, input);
    expect(result.ok, !result.ok ? result.error : '').toBe(true);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error('Expected searched public typed proof');
    const { proof } = result.diagnostics;
    const snapshot = result.diagnostics.snapshot;
    if (!snapshot) throw Error('The public proof must retain its source domain');
    let sourceSnapshot: ProofSnapshot, rules: RuleRegistry, goalPolicy: GoalProofPolicy;
    if (source.kind === 'distance-point-plane') {
      const fresh = preparePointPlane(input);
      if (fresh.status !== 'ready') throw Error('Fresh point-plane source admission required');
      sourceSnapshot = fresh.source;
      rules = POINT_PLANE_RULES;
      goalPolicy = pointPlaneMethodPolicy(snapshot, fresh.question, reference.method === 'volume' ? 'volume' : 'geometry');
    } else if (source.kind === 'distance-point-line') {
      const fresh = preparePointLine(input);
      if (fresh.status !== 'ready') throw Error('Fresh point-line source admission required');
      sourceSnapshot = fresh.source;
      rules = POINT_LINE_RULES;
      goalPolicy = pointLineGoalPolicy(snapshot, fresh.question);
    } else if (source.kind === 'distance-skew-lines') {
      const fresh = prepareSkew(input);
      if (fresh.status !== 'ready') throw Error('Fresh skew-line source admission required');
      sourceSnapshot = fresh.source;
      rules = SKEW_RULES;
      goalPolicy = skewMethodPolicy(snapshot, fresh.originalSkewQuestion, reference.method === 'volume' ? 'volume' : 'geometry');
    } else {
      if (!['angle-lines', 'angle-line-plane', 'angle-planes', 'dihedral-edge'].includes(source.kind))
        throw Error('Unexpected enrolled family');
      const fresh = prepareAngle(source.kind as 'angle-lines' | 'angle-line-plane' | 'angle-planes' | 'dihedral-edge', input);
      if (fresh.status !== 'ready') throw Error('Fresh angle source admission required');
      if (!fresh.incremental) throw Error('Angle source is missing');
      sourceSnapshot = fresh.incremental.source;
      rules = ANGLE_RULES;
      goalPolicy = angleMethodPolicy(snapshot, fresh.question, reference.method === 'volume' ? 'volume' : 'geometry');
    }
    expect(createExtensibleInferenceWorkspace(sourceSnapshot, proof.context, rules, FIGURE_AUTHORITY).extend(snapshot)).toEqual({
      ok: true,
    });
    const store = Object.fromEntries(proof.applications.map((app) => [app.id, app]));
    const checked = replay(
      snapshot,
      { root: proof.root, applications: proof.applications.map((app) => app.id) },
      store,
      rules,
      undefined,
      FIGURE_AUTHORITY,
      { context: proof.context, goalPolicy },
    );
    expect(checked.ok, !checked.ok ? checked.error : '').toBe(true);
    if (checked.ok) expect(checked.proof).toEqual(proof);
    const root = store[proof.root.app].outputs[proof.root.output];
    if (!('squared' in reference.expected)) throw Error('Expected independent numeric reference');
    const expected = reference.expected;
    if (root.kind === 'angle')
      expect(radEq(root.value.cosSquared, expected.quantity === 'sine-angle' ? radSub(RAD_ONE, expected.squared) : expected.squared)).toBe(
        true,
      );
    else {
      if (root.kind !== 'distance-sq' && root.kind !== 'distance-to-line-sq' && root.kind !== 'distance-between-lines-sq')
        throw Error('Expected distance root');
      expect(radEq(root.value, expected.squared)).toBe(true);
    }
    if (root.kind === 'angle' && expected.cosineSign !== undefined) expect(root.value.cosSign).toBe(expected.cosineSign);
    const { solution } = result;
    const serialized = serializeProofDiagnostics(result.diagnostics, solution.steps, reference.method);
    expect(inspectProofDiagnostics(serialized, solution.steps, reference.method)).toMatchObject({
      status: 'measured',
      structuralIssues: [],
      forwardReferences: 0,
    });
    const record: ScorerRecord = {
      task: reference.task,
      method: reference.method,
      kind: source.kind,
      status: 'ok',
      stepCount: solution.steps.length,
      steps: solution.steps,
      answer: copyPublicAnswer(solution),
      diagnostics: { ...corpusDiagnostics(reference.method, solution.steps, true), semanticProof: serialized },
    };
    // The committed printed corpus is Russian; independent exact-answer and presentation gates run in both languages.
    if (locale === 'ru' && !variant) {
      const regressions = scoreCorpus([record], baseline, [reference], 'references').regressions.filter(
        (regression) => !MOVES_WITH_IMPROVEMENT.test(regression),
      );
      expect(regressions, regressions.join('\n')).toEqual([]);
    }
    const known = new Set(
      Object.values(snapshot.points).flatMap((point) => (point.origin === 'given' && point.name ? [plainName(point.name)] : [])),
    );
    expect(new Set(solution.steps.map((step) => step.title)).size).toBe(solution.steps.length);
    for (const step of solution.steps) {
      stepDefinedLabels(step).forEach((name) => known.add(plainName(name)));
      for (const cue of step.cues)
        if (cue.kind === 'point' && cue.label) expect(known.has(plainName(cue.label)), `Define ${cue.label} before use`).toBe(true);
      expect(step.note?.trim()).toBeTruthy();
      expect(step.note!.length).toBeLessThanOrEqual(NOTE_BUDGET);
      expect(step.lines.length).toBeGreaterThan(0);
      expect(step.cues.length).toBeGreaterThan(0);
      expect(step.lines.reduce((rows, line) => rows + 1 + (line.match(/\\\\/gu)?.length ?? 0), 0)).toBeLessThanOrEqual(9);
      for (const line of step.lines) expect(() => renderToString(line, { throwOnError: true })).not.toThrow();
      if (locale === 'en') expect(step.title + step.note).not.toMatch(/[А-Яа-яЁё]/u);
    }
    if (process.env.SOLVER_PRESENTATION_RECEIPT)
      appendFileSync(
        process.env.SOLVER_PRESENTATION_RECEIPT,
        JSON.stringify({
          task: reference.task,
          method: reference.method,
          locale,
          variant,
          cost: proof.cost,
          steps: solution.steps.map(({ title, note, lines, defines, definedPoints }) => ({ title, note, lines, defines, definedPoints })),
        }) + '\n',
      );
  }
}
