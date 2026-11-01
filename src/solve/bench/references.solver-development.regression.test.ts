/** Existing references, collector diagnostics and scorer gate the newly admitted mathematical families. */
import { MOVES_WITH_IMPROVEMENT } from './benchMoves.testSupport';
import { afterEach, describe, expect, it } from 'vitest';
import { setAppLocale } from '../../i18n/locale';
import { tr } from '../../i18n/messages';
import { displayName } from '../../math/format';
import { radEq } from '../../math/rad';
import { findLibraryTask, loadLibraryTask, type LibraryTask } from '../../tasks/library';
import { taskSolveInput } from '../../tasks/taskSolveInput';
import { replay } from '../claim/replay';
import { partSourceAuthority } from '../parts/authority';
import { preparePartSource } from '../parts/prepare';
import { PART_RULES } from '../parts/registry';
import { partGoalPolicy } from '../parts/solve';
import { solve } from '../solvers';
import { copyPublicAnswer } from './answerDefinitions';
import baselineJson from './bench-baseline.json';
import refusalsJson from './bench-refusals.json';
import { parseRefusals } from './refusals';
import { corpusDiagnostics } from './corpus';
import { inspectProofDiagnostics, serializeProofDiagnostics } from './proofDiagnostics';
import { SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES, type TeacherReference } from './references';
import { along, answer, length, parallel } from './references.fixtures';
import { centreBodyDraft } from './references.solver-development';
import { validateReference } from './references.validation';
import { caseKey, parseBaseline, referenceCeiling, scoreCorpus, type ReferenceYardstick, type ScorerRecord } from './scorer';
import { localesFor } from '../../test/deep.testSupport';

/** The default tier renders the first use in both languages and each later one in one, alternating (`localesFor`); `DEEP=1` renders both everywhere. */
let localeTurn = 0;

afterEach(() => setAppLocale('ru'));
const baseline = parseBaseline(baselineJson);
const retired = new Set(
  parseRefusals(refusalsJson)
    .filter((entry) => entry.tag === 'engine-retired')
    .map(caseKey),
);
const sourceOf = (task: string): LibraryTask => {
  const source = findLibraryTask(task);
  if (!source) throw Error(`Missing source task ${task}`);
  return source;
};
type AcceptedReference = TeacherReference & ReferenceYardstick;

function accept(reference: AcceptedReference, source: LibraryTask, inBook: boolean) {
  expect(validateReference(reference, source).filter((check) => !check.holds)).toEqual([]);
  for (const locale of localesFor(localeTurn++)) {
    setAppLocale(locale);
    const loaded = loadLibraryTask(source);
    if (!loaded.ok) throw Error(loaded.error);
    const { scene, slots, statement } = loaded.loaded;
    const assembled = taskSolveInput({
      scene,
      slots,
      scale: { kind: 'plain' },
      taskKind: source.kind,
      statement: {
        mode: 'scene',
        edited: false,
        nodes: statement,
        ...(inBook ? { generator: { kind: 'library' as const, taskId: source.id } } : {}),
      },
    });
    if (!assembled) throw Error('Missing public input');
    const input = { ...assembled, method: reference.method };
    const result = solve(source.kind, input);
    if (!result.ok || result.diagnostics?.kind !== 'semantic-proof') throw Error(result.ok ? 'Missing checked school proof' : result.error);
    const { proof } = result.diagnostics;
    expect(proof.context).toMatchObject({ method: reference.method, allowBeyondSyllabus: false });
    if (!('squared' in reference.expected)) throw Error('Missing independent numeric answer');
    const root = proof.applications.find((app) => app.id === proof.root.app)!.outputs[proof.root.output];
    const claims = proof.applications.flatMap((app) => app.outputs);
    if (source.kind === 'solid-volume') {
      expect(root.kind === 'polyhedron-volume-sq' && radEq(root.value, reference.expected.squared)).toBe(true);
      // Full selected-body coverage and both perpendicular heights are part of this route's contract.
      expect(claims.some((claim) => claim.kind === 'bipyramid-partition')).toBe(true);
      expect(claims.filter((claim) => claim.kind === 'line-perp-plane').length).toBeGreaterThanOrEqual(2);
      expect(proof.applications.some((app) => app.rule === 'definition.octahedron' || app.rule.startsWith('classification.'))).toBe(false);
      const fresh = preparePartSource('solid-volume', input);
      if (fresh.status !== 'ready') throw Error('Fresh selected-body source admission required');
      const snapshot = result.diagnostics.snapshot;
      if (!snapshot || !partSourceAuthority(fresh.question).validate(snapshot))
        throw Error('The retained selected proof needs its authenticated definition extension');
      const checked = replay(
        snapshot,
        { root: proof.root, applications: proof.applications.map((app) => app.id) },
        Object.fromEntries(proof.applications.map((app) => [app.id, app])),
        PART_RULES,
        undefined,
        partSourceAuthority(fresh.question),
        { context: proof.context, goalPolicy: partGoalPolicy(snapshot, fresh.question) },
      );
      expect(checked.ok, checked.ok ? '' : checked.error).toBe(true);
      for (const step of result.solution.steps) {
        const applications = result.diagnostics.blocks[step.id].map((id) => proof.applications.find((app) => app.id === id)!);
        if (applications.length && applications.every((app) => app.binding.kind === 'metric.equal-segment')) {
          const lengths = applications.map((app) => {
            if (app.binding.kind !== 'metric.equal-segment') throw Error('Missing length-transfer binding');
            return app.binding.second.map((id) => displayName(scene.points.find((point) => point.id === id)!.name)).join('');
          });
          expect(step.title).toBe(tr('Длины отрезков {{0}}', [[...new Set(lengths)].join(', ')]));
        }
      }
    } else {
      expect(source.kind).toBe('segment-plane-ratio');
      expect(root.kind === 'length-ratio-sq' && radEq(root.value, reference.expected.squared)).toBe(true);
      expect(proof.applications.find((app) => app.id === proof.root.app)?.binding.kind).toBe('measure.trace-meeting');
      expect(claims.some((claim) => claim.kind === 'division')).toBe(true);
      expect(result.solution.argument).toBe('school');
    }
    const serialized = serializeProofDiagnostics(result.diagnostics, result.solution.steps, reference.method);
    expect(inspectProofDiagnostics(serialized, result.solution.steps, reference.method)).toMatchObject({
      status: 'measured',
      structuralIssues: [],
      forwardReferences: 0,
    });
    expect(result.solution.steps.length).toBeLessThanOrEqual(referenceCeiling(reference));
    expect(new Set(result.solution.steps.map((step) => step.title)).size).toBe(result.solution.steps.length);
    // The segment-plane family publishes its proof without a bounded-search outcome; the families that search account for it.
    const search = result.search?.status === 'searched' ? result.search : undefined;
    if (search) {
      expect(search.outcome).toBe('proved');
      expect(search.attempts.some((attempt) => attempt.id === search.winner && attempt.outcome === 'proved')).toBe(true);
      expect(search.quality).toEqual(proof.quality);
      expect(search.quality?.cost).toBeGreaterThan(0);
      expect(search.stats.proposals).toBe(search.attempts.reduce((total, attempt) => total + attempt.stats.proposals, 0));
      if (!search.candidates) throw Error('Missing candidate accounting');
      expect(search.candidates.available).toBe(search.candidates.attempted + search.candidates.unsearchedPlanIds.length);
      expect(search.candidates.attempted).toBe(search.attempts.length);
    }
    // All proof work is retained alongside printed steps; an unattempted plan is never counted as a loser.
    const record: ScorerRecord = {
      task: reference.task,
      method: reference.method,
      kind: source.kind,
      status: 'ok',
      stepCount: result.solution.steps.length,
      steps: result.solution.steps,
      answer: copyPublicAnswer(result.solution),
      diagnostics: { ...corpusDiagnostics(reference.method, result.solution.steps, true), semanticProof: serialized, ...(search ? { search } : {}) },
    };
    if (locale === 'ru' && inBook) {
      const score = scoreCorpus([record], baseline, [reference], 'references'),
        key = caseKey(record);
      expect(score.referenceAcceptance).toContainEqual({
        task: reference.task,
        method: reference.method,
        basis: reference.acceptance!.basis,
        membership: reference.acceptance!.membership,
        ceiling: referenceCeiling(reference),
      });
      const previous = baseline.records.find((entry) => caseKey(entry) === key)!;
      // Old retired-engine prose has no checked mathematical-work baseline. Keep its byte-answer,
      // printed-count and dimension-heuristic deltas explicit, separate from the new exact reference
      // acceptance. The committed baseline and the full historical corpus ratchet remain unchanged.
      const historical = score.regressions.filter(
        (message) =>
          retired.has(key) &&
          previous.semanticQuality === undefined &&
          previous.pedagogicalCost === undefined &&
          previous.coordinateCost === undefined &&
          (message === `${key}: answer changed` ||
            message.startsWith(`${key}: steps worsened `) ||
            message.startsWith(`${key}: one-dimension steps worsened `)),
      );
      expect(
        score.regressions.filter((message) => !historical.includes(message) && !MOVES_WITH_IMPROVEMENT.test(message)),
        JSON.stringify(score.regressions),
      ).toEqual([]);
      if (historical.length)
        console.info('Historical unmeasured-engine comparison', {
          task: record.task,
          method: record.method,
          deltas: historical,
          checkedWork: proof.quality,
          visibleSteps: record.stepCount,
          referenceCeiling: referenceCeiling(reference),
        });
    }
  }
}

describe('new public source-family reference acceptance', () => {
  it('enrolls both school prism entries and both selected centre bodies in the existing benchmark', () => {
    expect(SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES.map(({ task, method }) => `${task}/${method}`)).toEqual([
      'supplement1-prism-plane-bm-parallel-nk/synthetic',
      'supplement1-prism-plane-bm-parallel-nk/traces',
      'supplement1-cube-polyhedron-volume-face-centres/synthetic',
      'supplement1-box-polyhedron-volume-face-centres/synthetic',
    ]);
    for (const reference of SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES)
      expect(reference.validation).toMatchObject({ proofReplay: 'not-implemented', pedagogy: 'unreviewed' });
  });
  it.each(SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES)(
    '$task/$method: exact source, complete proof and actual ordinary-budget outcomes',
    (reference) => accept(reference, sourceOf(reference.task), true),
  );

  it('rejects incomplete, repeated and non-supporting selected-solid boundary witnesses', () => {
    const reference = SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES.find(
      (row) => row.task === 'supplement1-cube-polyhedron-volume-face-centres',
    )!;
    const evidence = reference.evidence!,
      faces = evidence.solidFaces!;
    for (const solidFaces of [faces.slice(1), [...faces.slice(1), faces[1]], [['O1', 'O3', 'O5'], ...faces.slice(1)]])
      expect(validateReference({ ...reference, evidence: { ...evidence, solidFaces } }).some((check) => !check.holds)).toBe(true);
    const source = sourceOf(reference.task);
    expect(validateReference(reference, { ...source, polyhedra: [source.polyhedra![0].slice(1)] }).some((check) => !check.holds)).toBe(
      true,
    );
    expect(() => validateReference(reference, { ...source, slots: {} })).toThrow('authored body target');
    const extras = source.extras!.map((point) =>
      point.name === 'O1' ? { ...point, def: { kind: 'on-line' as const, a: 'A', b: 'C', t: '1/3' } } : point,
    );
    expect(validateReference(reference, { ...source, extras }).some((check) => !check.holds)).toBe(true);
  });

  it('keeps held-out parameter records outside the task book and uses their original structured source', () => {
    const prism = SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES.find((row) => row.method === 'synthetic' && row.task.includes('prism'))!;
    const source: LibraryTask = {
      ...structuredClone(sourceOf(prism.task)),
      id: 'held-out-prism-plane-2-5-3-7-1-7',
      template: { id: 'prism', params: { n: '3', a: '5', h: '13/3', origin: 'vertex' } },
      extras: [
        { name: 'M', def: { kind: 'on-line', a: 'A1', b: 'A', t: '3/5' } },
        { name: 'N', def: { kind: 'ratio', a: 'B', b: 'C', m: '3', n: '4' } },
        { name: 'K', def: { kind: 'on-line', a: 'B1', b: 'B', t: '6/7' } },
      ],
      expected: undefined,
    };
    const heldOut: AcceptedReference = {
      ...prism,
      task: source.id,
      teacherSteps: [
        'Project parallel to NK onto AA₁B₁B. The image T of C lies on BB₁, and the image X of the cutting point L lies on AT and BM.',
        'Similarity in triangle BCT gives BK/BT=BN/BC=3/7. Since BK=13/21, BT=13/9; the given share gives AM=26/15.',
        'AM is parallel to BT. The intersecting-transversal triangles AMX and TBX give AX/XT=AM/BT=6/5.',
        'Parallel projection preserves directed division, so AL/LC=AX/XT=6/5 and AL/AC=6/11.',
        'The strictly parallel defining direction and BM determine a unique plane, and this interior point L is its unique meeting with AC.',
      ],
      expected: answer('ratio', 36, 25, 'AL:LC=6:5'),
      evidence: {
        kind: 'segment-plane-ratio',
        assumptions: ['m=2/5, n=3/7, k=1/7, a=5, h=13/3; the ratio is mn/k=6/5.'],
        constructions: [
          { name: 'T', at: along('B', 'B1', 1, 3) },
          { name: 'X', at: along('A', 'T', 6, 11) },
          { name: 'L', at: along('A', 'C', 6, 11) },
        ],
        assertions: [
          parallel('C', 'T', 'N', 'K'),
          parallel('L', 'X', 'N', 'K'),
          parallel('B', 'X', 'B', 'M'),
          length('A', 'M', 676, 225),
          length('B', 'T', 169, 81),
          length('A', 'L', 900, 121),
          length('L', 'C', 625, 121),
        ],
      },
      provenance: { ...prism.provenance, source: 'src/solve/bench/references.solver-development.regression.test.ts' },
      acceptance: { basis: 'engineering-milestone', membership: 'held-out', maxSteps: 5 },
    };
    expect(findLibraryTask(source.id)).toBeUndefined();
    accept(heldOut, source, false);

    const original = SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES.find((row) => row.task.includes('box-polyhedron'))!;
    const bodySource: LibraryTask = {
      ...structuredClone(sourceOf(original.task)),
      id: 'held-out-centres-box-5-7-12',
      template: { id: 'box', params: { a: '5', b: '7', c: '12' } },
      expected: undefined,
    };
    bodySource.extras = bodySource.extras!.map((point) => {
      if (point.def.kind !== 'face-center') throw Error('Expected face centre source');
      const [a, , b] = point.def.refs;
      return { ...point, def: { kind: 'ratio', a: b, b: a, m: '1', n: '1' } };
    });
    bodySource.polyhedra![0].reverse();
    const bodyReference: AcceptedReference = {
      ...original,
      ...centreBodyDraft(bodySource.id, 5, 7, 12),
      evidence: {
        ...centreBodyDraft(bodySource.id, 5, 7, 12).evidence,
        assumptions: [
          'The rectangular box has dimensions 5,7,12. Each authored ratio 1:1 on a native face diagonal defines its centre. The selected vertex order is reversed.',
        ],
      },
      provenance: { ...original.provenance, source: 'src/solve/bench/references.solver-development.regression.test.ts' },
      acceptance: { basis: 'engineering-milestone', membership: 'held-out', maxSteps: 10 },
    };
    expect(findLibraryTask(bodySource.id)).toBeUndefined();
    accept(bodyReference, bodySource, false);
  });
});
