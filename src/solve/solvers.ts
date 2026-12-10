import { PLAIN_SCALE } from '../math/dimension';
import { presentPublicSolution } from './publicPresentation';
import { retainedEvidence } from './claim/presentationFinalize';
import { stableKey } from './claim/identity';
import { SearchSuspended } from './claim/searchAllowance';
import { proofContext } from './claim/policy';
import { observePhase, observePrimarySolve } from './observation';
import { positionOutcome } from './positions/publicAdapter';
import { classificationOutcome } from './classificationPublic';
import { noSearchDiagnostics, searchDiagnostics, type SolveSearchDiagnostics } from './searchDiagnostics';
import { solidOutcome } from './solids/publicAdapter';
/**
 * The entry of the solvers: `solve` checks the fields of the task, refuses what no method can
 * answer, and hands the rest to the method of the input (the coordinate-vector solvers in
 * `coordinate.ts`, the checked geometric proof framework, the trace method in `traces.ts`).
 */
import { tr } from '../i18n/messages';
import { schoolRefusalExplanation } from './refusalReasons';
import { solveCoordinate } from './coordinate';
import { sectionKindGate } from './coordinateSections';
import { planeFromPoints } from '../geometry/section';
import { displayName } from '../math/format';
import { vEq } from '../math/vec3';
import { getTaskSpec, planeFieldFormRefusal, threePointPlaneOnly, type SolveInput, type SolveOutcome, type TaskKind } from './types';
import { parallelSectionsGate } from './parallelSections';
import { segmentMeetsPlane, segmentPlaneRefusal } from './segmentPlane';
import { claimRefusal, isClaimKind } from './claims';
import { solveConstructionTraces } from './constructionTraces';
import { incidenceOutcome } from './incidence';
import { KIND_METHODS, type Offered, hasMethodAlternatives, otherMethodsTail, wordRefusal } from './methodSupport';
import { solidMeasureRefusal, solidMeasureSupport } from './solidMeasureOptions';
import { scopeRefusal } from './methodScope';
import { memoized } from './solveMemo';
import { canonicalFaces } from './solveInputFaces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { solveTraces } from './traces';
import { schoolTraceMeasurement } from './traceSchoolMeasurement';
import { constructedPlaneSlot, planeOfSlot } from './givenPlane';
import type { MethodSolveOutcome, SemanticProofDiagnostics, SolveProofDiagnostics, Solution, SolutionMethod } from './types';
import { coordinateSectionOutcome } from './coordinates/publicAdapter';
import { applyMeasureScale } from './dimensions';
import { POINT_PLANE_ACTIVATION_ENABLED } from './rules/pointPlaneRegistry';
import { preparePointPlane } from './pointPlane/prepare';
import { solvePreparedPointPlane } from './pointPlane/solve';
import { ANGLE_ACTIVATION_ENABLED, ANGLE_RULES } from './angles/registry';
import { prepareAngle } from './angles/prepare';
import { solvePreparedAngle } from './angles/solve';
import type { AngleKind } from './angles/types';
import { POINT_LINE_ACTIVATION_ENABLED, POINT_LINE_RULES } from './pointLine/registry';
import { preparePointLine } from './pointLine/prepare';
import { solvePreparedPointLine } from './pointLine/solve';
import { measureOutcome } from './measures/publicAdapter';
import { partsOutcome } from './partsPublic';
import { inverseVolumeOutcome } from './inverseVolumePublic';
import { perpendicularOutcome } from './perpendicularPublic';
import { SKEW_ACTIVATION_ENABLED, SKEW_RULES } from './skew/registry';
import { prepareSkew } from './skew/prepare';
import { solvePreparedSkew } from './skew/solve';
import { sectionOutcome } from './sections/publicAdapter';
import { ordinaryPointPlaneInput } from './planning/pointPlaneInput';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
export { planeOfSlot } from './givenPlane';

/**
 * A solve before it is worded for a reader: a refusal keeps the tails that name the other methods
 * open (`wordRefusal`), then names only methods that answer the same input.
 */
type Solved = { readonly search?: SolveSearchDiagnostics } & (
  | { ok: true; solution: Solution; diagnostics?: SolveProofDiagnostics }
  | { ok: false; error: string; reason?: 'internal-error'; detail?: string }
);

/**
 * The solution of the task by `input.method`, kept once per input (`solveMemo.ts`): the list of methods, the
 * page and the section limit ask for the same thing.
 */
export function solve(kind: TaskKind, input: SolveInput): SolveOutcome {
  return observePrimarySolve(() => worded(kind, canonicalFaces(input), null));
}

/**
 * As `solve`, with a refusal worded for the methods that answer these data, which the list of
 * methods knows once it has solved them all: a refusal then never sends the teacher to a method the
 * list shows as unavailable.
 */
export function solveAmong(kind: TaskKind, input: SolveInput, answering: readonly SolutionMethod[]): SolveOutcome {
  return worded(kind, canonicalFaces(input), new Set(answering));
}

function worded(kind: TaskKind, input: SolveInput, offered: Offered): SolveOutcome {
  const solved = solveOnce(kind, input);
  if (solved.ok)
    return {
      ok: true,
      solution: applyMeasureScale(solved.solution, kind, input.scale ?? PLAIN_SCALE),
      ...(solved.diagnostics ? { diagnostics: solved.diagnostics } : {}),
      ...(solved.search ? { search: solved.search } : {}),
    };
  return {
    ok: false,
    error: wordRefusal(solved.error, offered ?? (hasMethodAlternatives(solved.error) ? answeringMethods(kind, input) : null)),
    ...(solved.reason ? { reason: solved.reason, detail: solved.detail } : {}),
    ...(solved.search ? { search: solved.search } : {}),
  };
}

/** Advice uses the same public gates as the method list; memoization keeps each method's solve once. */
function answeringMethods(kind: TaskKind, input: SolveInput): Offered {
  return observePhase(
    'alternative-methods',
    () =>
      new Set(
        KIND_METHODS[kind].filter(
          (method) => method !== (input.method ?? 'coordinate') && answers(kind, { ...input, method, route: undefined, scale: null }),
        ),
      ),
  );
}

/** A method whose search has not finished does not answer yet; the methods list, which follows, rewords the advice. */
function answers(kind: TaskKind, input: SolveInput): boolean {
  try {
    return solveOnce(kind, input).ok;
  } catch (error) {
    if (error instanceof SearchSuspended) return false;
    throw error;
  }
}

function solveOnce(kind: TaskKind, input: SolveInput): Solved {
  return memoized('solve', kind, input, () => {
    try {
      return solveFresh(kind, input);
    } catch (error) {
      if (error instanceof SearchSuspended) throw error;
      // The one boundary every caller goes through: a defect in a solver never reaches the interface as an exception.
      return {
        ok: false,
        error: tr('Площадка не смогла завершить решение для этих данных. Выберите другой метод или измените задачу.'),
        reason: 'internal-error',
        search: { status: 'unavailable', family: 'public', outcome: 'internal-error' },
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

function solveFresh(kind: TaskKind, input: SolveInput): Solved {
  const spec = getTaskSpec(kind);
  const ordinary = ordinaryPointPlaneInput(
    input,
    spec.slots.filter((slot) => slot.plane && !constructedPlaneSlot(input, slot.key)).map((slot) => slot.key),
  );
  if (typeof ordinary === 'string')
    return refused(
      tr('Положение используемых точек не согласуется с их построениями. Восстановите эти построения или выберите точки заново.'),
    );
  input = ordinary;
  if (input.curriculum) {
    try {
      proofContext({ chapter: 'foundations', method: 'synthetic', allowBeyondSyllabus: false, curriculum: input.curriculum });
    } catch {
      return refused(tr('Некорректно заданы ограничения на изученный материал.'));
    }
    if (!input.method || input.method === 'coordinate') return curriculumUnavailable();
  }
  for (const slot of spec.slots) {
    // A body-choice slot holds no points and cannot be checked by point rules:
    // its value is parsed by the task's own solver.
    if (slot.target) {
      if (kind === 'volume-ratio' && !input.targetSlots?.[slot.key]) return refused(tr('Не выбрано: {{0}}', [slot.label]));
      continue;
    }
    // Check both the slot's supported forms and the exact resolution of the authored plane.
    if (slot.plane && constructedPlaneSlot(input, slot.key)) {
      if (!slot.planeDefinitions) return refused(threePointPlaneOnly(slot));
      const given = planeOfSlot(input, slot.key);
      if (typeof given === 'string') return refused(given);
      const problem = planeFieldFormRefusal(slot, given.form === 'points' ? undefined : given.form);
      if (problem) return refused(problem);
      continue;
    }
    const chosen = input.slots[slot.key] ?? [];
    if (chosen.length !== slot.count) {
      // A point the teacher named but the figure cannot place is short for its own reason.
      const unresolved = input.unresolved?.[slot.key];
      if (unresolved) return refused(unresolved);
      return refused(tr('Не заполнено: {{0}} — нужно точек: {{1}}', [slot.label.toLowerCase(), slot.count]));
    }
    const ids = new Set(chosen.map((p) => p.id));
    if (ids.size !== chosen.length) {
      return refused(tr('{{0}}: точки не должны повторяться', [slot.label]));
    }
    // A line or plane must exist geometrically, even when coincident points have
    // different ids. Every method receives the same validated mathematical domain.
    if (slot.count === 2 && vEq(chosen[0].position, chosen[1].position)) {
      return refused(tr('{{0}}: точки прямой совпадают', [slot.label]));
    }
    if (slot.plane && !planeFromPoints(chosen[0].position, chosen[1].position, chosen[2].position)) {
      return refused(tr('{{0}}: три точки лежат на одной прямой и не задают плоскость', [slot.label]));
    }
  }

  if (kind === 'section-kind' || kind === 'construct-section') {
    const refusal = sectionKindGate(input);
    if (refusal) return refused(refusal);
  }
  if (kind === 'construct-parallel-sections') {
    const pair = parallelSectionsGate(input);
    if (typeof pair === 'string') return refused(pair);
  }
  // A proof task is refused unless its claim holds; every method then proves a true claim (`claims.ts`).
  const refusal = segmentPlaneGate(kind, input) ?? (isClaimKind(kind) ? claimRefusal(kind, input) : null);
  if (refusal !== null) return refused(refusal);

  if (input.solidMeasure !== undefined) {
    const target = input.targets?.[kind] ?? null;
    const body = input.bodies?.find(({ id }) => id === target);
    const error = solidMeasureRefusal(kind, input.solidMeasure, solidMeasureSupport(input.scene, target, body?.geometry.kind));
    if (error) return refused(error);
  }

  // A method the kind does not have, and a round body under a task of polyhedra, are refused here once.
  const outOfScope = scopeRefusal(kind, input);
  if (outOfScope !== null) return { ok: false, error: outOfScope, search: noSearchDiagnostics('public', 'method-scope') };

  // A task that is degenerate by its own statement (the line lies in the plane, the point is on the line) is answered
  // here for every method, in one step, instead of through each method's general construction (`incidence.ts`).
  const evident =
    input.curriculum || (input.route && (input.method === 'synthetic' || input.method === 'volume')) ? null : incidenceOutcome(kind, input);
  const outcome: MethodSolveOutcome = evident ?? dispatched(kind, input);
  // Legacy/coordinate continuations cannot silently inherit a school-rule eligibility promise.
  if (
    input.curriculum &&
    outcome.ok &&
    (outcome.diagnostics?.kind !== 'semantic-proof' ||
      stableKey(outcome.diagnostics.proof.context.curriculum) !== stableKey(input.curriculum))
  )
    return curriculumUnavailable();
  const execution: SolveSearchDiagnostics =
    outcome.search ??
    (evident
      ? noSearchDiagnostics('incidence', 'direct-computation')
      : input.method === 'coordinate' || input.method === undefined
        ? kind === 'section'
          ? { status: 'unavailable', family: 'coordinate', outcome: 'legacy-computation', reason: 'typed-preflight-not-retained' }
          : noSearchDiagnostics('coordinate', 'direct-computation')
        : input.method === 'traces'
          ? noSearchDiagnostics('traces', 'deterministic-construction')
          : { status: 'unavailable', family: input.method, outcome: 'execution-not-retained' });
  if (!outcome.ok) return { ok: false, error: outcome.error, search: execution };
  return {
    ok: true,
    solution: presentPublicSolution(kind, input, outcome.solution, outcome.finish === 'semantic-proof'),
    ...(outcome.finish === 'semantic-proof' && outcome.diagnostics ? { diagnostics: outcome.diagnostics } : {}),
    search: execution,
  };
}

/** Explicit learned material is admitted only through replayed school-rule proofs. */
function curriculumUnavailable(): MethodSolveOutcome {
  return {
    ok: false,
    search: noSearchDiagnostics('public', 'outside-framework', 'explicit-curriculum-unverified'),
    error: tr('Этот способ пока не проверяет ограничения на изученный материал. Выберите школьное доказательство с такой проверкой.'),
  };
}

/** A refusal decided before any method ran. */
const refused = (error: string): Solved => ({ ok: false, error, search: noSearchDiagnostics('public', 'validation') });

/** What the method of the input makes of the task, before the steps are looked at and the scale applied; kept once per input. */
function dispatched(kind: TaskKind, input: SolveInput): MethodSolveOutcome {
  return memoized('method', kind, input, () => {
    if (input.solidMeasure) return solveCoordinate(kind, input);
    const semantic =
      schoolTraceMeasurement(kind, input) ??
      sectionOutcome(kind, input) ??
      classificationOutcome(kind, input) ??
      partsOutcome(kind, input) ??
      perpendicularOutcome(kind, input) ??
      positionOutcome(kind, input) ??
      semanticPointPlane(kind, input) ??
      semanticAngle(kind, input) ??
      semanticPointLine(kind, input) ??
      inverseVolumeOutcome(kind, input) ??
      measureOutcome(kind, input) ??
      solidOutcome(kind, input) ??
      semanticSkew(kind, input);
    if (semantic) return semantic;
    if (input.curriculum) return curriculumUnavailable();
    if (input.method === 'synthetic' || input.method === 'volume') return frameworkRefusal(kind, input);
    const nativeCoordinate = coordinateSectionOutcome(kind, input);
    if (nativeCoordinate) return nativeCoordinate;
    return input.method === 'traces'
      ? isConstructionTask(kind)
        ? solveConstructionTraces(kind, input)
        : solveTraces(kind, input, measureTraceSection, proveTraceVertices)
      : solveCoordinate(kind, input);
  });
}

/** Capability precedes search; an admitted attempt owns both its proof and its refusal. */
function semanticPointPlane(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!POINT_PLANE_ACTIVATION_ENABLED || kind !== 'distance-point-plane' || (input.method !== 'synthetic' && input.method !== 'volume'))
    return null;
  const prepared = preparePointPlane(input);
  if (prepared.status === 'outside-framework')
    return frameworkRefusal(kind, input, noSearchDiagnostics('point-plane', prepared.status, prepared.reason, prepared.generation));
  const outcome = prepared.status === 'ready' ? solvePreparedPointPlane(prepared) : prepared;
  const execution = searchDiagnostics(
    'point-plane',
    outcome,
    prepared.status === 'ready' ? prepared.context : undefined,
    prepared.status === 'ready' ? prepared.ordinary.owner : undefined,
  );
  if (outcome.status === 'proved')
    return semanticProof(
      outcome.solution,
      retainedEvidence(outcome.checkedProof, outcome.rendered, outcome.snapshot, outcome.derivation),
      execution,
    );
  if (outcome.status === 'unsupported-method')
    return {
      ok: false,
      search: execution,
      error:
        tr(
          'Чтобы вычислить объём, нужна высота, равная искомому расстоянию: ответ появился бы в решении раньше, чем метод его выводит. Смена основания здесь не даёт независимого вычисления. ',
        ) + otherMethodsTail(kind, input.method),
    };
  return semanticRefusal(kind, input.method, outcome.status === 'not-found', execution);
}

function isAngleKind(kind: TaskKind): kind is AngleKind {
  return kind === 'angle-lines' || kind === 'angle-line-plane' || kind === 'angle-planes' || kind === 'dihedral-edge';
}

function semanticAngle(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (
    !ANGLE_ACTIVATION_ENABLED ||
    !isAngleKind(kind) ||
    (input.method !== 'synthetic' && !(kind === 'angle-line-plane' && input.method === 'volume'))
  )
    return null;
  // Preparation authenticates the source; the retained owner independently refreshes its live definition domain.
  const prepared = prepareAngle(kind, input);
  if (prepared.status === 'outside-framework')
    return frameworkRefusal(kind, input, noSearchDiagnostics('angle', prepared.status, prepared.reason, prepared.generation));
  const outcome = prepared.status === 'ready' ? solvePreparedAngle(prepared, { rules: ANGLE_RULES }) : prepared;
  const execution = searchDiagnostics(
    'angle',
    outcome,
    prepared.status === 'ready' ? prepared.context : undefined,
    'incremental' in outcome && outcome.incremental ? outcome.incremental.route : undefined,
  );
  if (outcome.status === 'proved')
    return semanticProof(
      outcome.solution,
      retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
      execution,
    );
  if (outcome.status === 'unsupported-method')
    return {
      ok: false,
      search: execution,
      error:
        tr(
          'Чтобы вычислить объём, нужна высота, равная тому самому расстоянию от точки до плоскости, которое метод должен найти: синус угла появился бы в решении раньше, чем метод его выводит. Смена основания здесь не даёт независимого вычисления. ',
        ) + otherMethodsTail(kind, input.method),
    };
  return semanticRefusal(kind, input.method, outcome.status === 'not-found', execution);
}

function semanticPointLine(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!POINT_LINE_ACTIVATION_ENABLED || kind !== 'distance-point-line' || input.method !== 'synthetic') return null;
  const prepared = preparePointLine(input);
  if (prepared.status === 'outside-framework')
    return frameworkRefusal(kind, input, noSearchDiagnostics('point-line', prepared.status, prepared.reason, prepared.generation));
  const outcome = prepared.status === 'ready' ? solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES }) : prepared;
  const execution = searchDiagnostics('point-line', outcome, prepared.status === 'ready' ? prepared.context : undefined, undefined);
  if (outcome.status === 'proved')
    return semanticProof(
      outcome.solution,
      retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
      execution,
    );
  return semanticRefusal(kind, input.method, outcome.status === 'not-found', execution);
}

function semanticSkew(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!SKEW_ACTIVATION_ENABLED || kind !== 'distance-skew-lines' || (input.method !== 'synthetic' && input.method !== 'volume'))
    return null;
  const prepared = prepareSkew(input);
  if (prepared.status === 'outside-framework')
    return frameworkRefusal(kind, input, noSearchDiagnostics('skew', prepared.status, prepared.reason, prepared.generation));
  const outcome = prepared.status === 'ready' ? solvePreparedSkew(prepared, { rules: SKEW_RULES }) : prepared;
  const execution = searchDiagnostics('skew', outcome, prepared.status === 'ready' ? prepared.context : undefined, undefined);
  if (outcome.status === 'proved')
    return semanticProof(
      outcome.solution,
      retainedEvidence(outcome.proof, outcome.rendered, outcome.snapshot, outcome.derivation),
      execution,
    );
  return semanticRefusal(kind, input.method, outcome.status === 'not-found', execution);
}

/** Only a rendered, independently checked proof bypasses legacy lettering and step finishing. */
function semanticProof(solution: Solution, diagnostics: SemanticProofDiagnostics, search?: SolveSearchDiagnostics): MethodSolveOutcome {
  return {
    ok: true,
    finish: 'semantic-proof',
    solution,
    diagnostics,
    ...(search ? { search } : {}),
  };
}

/** Search details stay in adapter diagnostics; the classroom sees the missing mathematical proof. */
function semanticRefusal(kind: TaskKind, method: SolutionMethod, incomplete: boolean, search?: SolveSearchDiagnostics): MethodSolveOutcome {
  if (search?.status === 'searched' && search.context?.curriculum)
    return {
      ok: false,
      search,
      error: tr(
        'Для этих данных пока не построено полное школьное доказательство с указанными ограничениями на изученный материал. {{0}}',
        [otherMethodsTail(kind, method)],
      ),
    };
  const explanation = schoolRefusalExplanation(kind, method, search?.reason);
  if (explanation) return { ok: false, ...(search ? { search } : {}), error: `${explanation} ${otherMethodsTail(kind, method)}` };
  if (incomplete) {
    const alternatives = [otherMethodsTail(kind, method)];
    return {
      ok: false,
      ...(search ? { search } : {}),
      error: isAngleKind(kind)
        ? tr('Для этой конфигурации пока не удалось построить полное школьное доказательство для угла. {{0}}', alternatives)
        : tr('Для этой конфигурации пока не удалось построить полное школьное доказательство для расстояния. {{0}}', alternatives),
    };
  }
  return {
    ok: false,
    ...(search ? { search } : {}),
    error: tr('Не удалось завершить точное школьное доказательство для этих данных. {{0}}', [otherMethodsTail(kind, method)]),
  };
}

/** Unsupported saved preparation is refused explicitly instead of selecting another argument. */
function frameworkRefusal(
  kind: TaskKind,
  input: SolveInput,
  search = noSearchDiagnostics('public', 'outside-framework'),
): MethodSolveOutcome {
  const tail = otherMethodsTail(kind, input.method ?? 'coordinate');
  const volume = input.method === 'volume';
  const explanation = schoolRefusalExplanation(kind, input.method ?? 'coordinate', search.reason);
  if (explanation) return { ok: false, search, error: `${explanation} ${tail}` };
  return {
    ok: false,
    search,
    error: input.route
      ? volume
        ? tr(
            'Доказательство методом объёмов по сохранённому построению для этих данных пока не поддерживается. Выберите другое построение или метод. {{0}}',
            [tail],
          )
        : tr(
            'Геометрическое доказательство по сохранённому построению для этих данных пока не поддерживается. Выберите другое построение или метод. {{0}}',
            [tail],
          )
      : Object.keys(input.planes ?? {}).length
        ? volume
          ? tr('Для этого способа задания плоскости площадка пока не поддерживает полное доказательство методом объёмов. {{0}}', [tail])
          : tr('Для этого способа задания плоскости площадка пока не поддерживает полное геометрическое доказательство. {{0}}', [tail])
        : volume
          ? tr('Для этих данных площадка пока не поддерживает полное доказательство методом объёмов. {{0}}', [tail])
          : tr('Для этих данных площадка пока не поддерживает полное доказательство выбранным геометрическим методом. {{0}}', [tail]),
  };
}

/**
 * The refusals of the two plane-and-segment questions, decided once before any method runs:
 * every method then sees only a configuration that has an answer (`segmentPlane.ts`).
 */
function segmentPlaneGate(kind: TaskKind, input: SolveInput): string | null {
  if (kind !== 'segment-plane-ratio' && kind !== 'segment-plane-length') return null;
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const [from] = input.slots.from;
  const [to] = input.slots.to;
  return segmentPlaneRefusal(kind, segmentMeetsPlane(from.position, to.position, given.plane), {
    from: displayName(from.name),
    to: displayName(to.name),
    plane: given.name.display,
  });
}

/** The two tasks whose answer is a point construction: a line through a point, the projection of a point. */
const isConstructionTask = (kind: TaskKind): boolean => kind === 'construct-parallel-line' || kind === 'construct-projection';
