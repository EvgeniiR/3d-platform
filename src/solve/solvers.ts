/**
 * The entry of the solvers: `solve` checks the fields of the task, refuses what no method can
 * answer, and hands the rest to the method of the input (the coordinate-vector solvers in
 * `coordinate.ts`, the geometric method in `school.ts`, the trace method in `traces.ts`).
 */
import { tr } from '../i18n/messages';
import { solveCoordinate } from './coordinate';
import { sectionKindGate } from './coordinateSections';
import { planeFromPoints } from '../geometry/section';
import { displayName } from '../math/format';
import { vEq } from '../math/vec3';
import { getTaskSpec, threePointPlaneOnly, type GivenPlane, type SolveInput, type SolveOutcome, type TaskKind } from './types';
import { parallelSectionsGate } from './parallelSections';
import { segmentMeetsPlane, segmentPlaneRefusal } from './segmentPlane';
import { claimRefusal, isClaimKind } from './claims';
import { solveConstructionTraces } from './constructionTraces';
import { solveSchool } from './school';
import { incidenceOutcome } from './incidence';
import { KIND_METHODS, type Offered, otherMethodsSentence, otherMethodsTail, retargetable, wordRefusal } from './methodSupport';
import { scopeRefusal } from './methodScope';
import { memoized } from './solveMemo';
import { canonicalFaces } from './solveInputFaces';
import { measureTraceSection, measureTraceSegment, proveTraceVertices } from './traceMeasurement';
import { solveTraces } from './traces';
import { withStepViews } from './stepViews';
import { parallelPlaneSlot, planeOfSlot } from './givenPlane';
import { solutionQuestion } from './question';
import type { MethodSolveOutcome, SemanticProofDiagnostics, SolveProofDiagnostics, Solution, SolutionMethod } from './types';
import { coordinateSectionOutcome } from './coordinates/publicAdapter';
import { letterBuiltPoints } from './cueLabels';
import { applyMeasureScale } from './dimensions';
import { POINT_PLANE_ACTIVATION_ENABLED, POINT_PLANE_RULES } from './rules/pointPlaneRegistry';
import { preparePointPlane } from './pointPlane/prepare';
import { solvePreparedPointPlane } from './pointPlane/solve';
import { ANGLE_ACTIVATION_ENABLED, ANGLE_RULES } from './angles/registry';
import { prepareAngle } from './angles/prepare';
import { solvePreparedAngle } from './angles/solve';
import type { AngleKind } from './angles/types';
import { POINT_LINE_ACTIVATION_ENABLED, POINT_LINE_RULES } from './pointLine/registry';
import { preparePointLine } from './pointLine/prepare';
import { solvePreparedPointLine } from './pointLine/solve';
import { MEASURE_ACTIVATION_ENABLED, MEASURE_RULES } from './measures/registry';
import { prepareMeasure } from './measures/prepare';
import { solvePreparedMeasure } from './measures/solve';
import { partsOutcome } from './partsPublic';
import { perpendicularOutcome } from './perpendicularPublic';
import { SKEW_ACTIVATION_ENABLED, SKEW_RULES } from './skew/registry';
import { prepareSkew } from './skew/prepare';
import { solvePreparedSkew } from './skew/solve';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
export { planeOfSlot } from './givenPlane';

/**
 * A solve before it is worded for a reader: a refusal keeps the tails that name the other methods
 * open (`wordRefusal`), and `byTraces` says it was the trace method that refused, which is worded
 * after asking the other methods which of them answer.
 */
type Solved =
  | { ok: true; solution: Solution; diagnostics?: SolveProofDiagnostics }
  | { ok: false; error: string; byTraces: boolean; reason?: 'internal-error'; detail?: string };

/**
 * The solution of the task by `input.method`, kept once per input (`solveMemo.ts`): the list of methods, the
 * page and the section limit ask for the same thing.
 */
export function solve(kind: TaskKind, input: SolveInput): SolveOutcome {
  return worded(kind, canonicalFaces(input), null);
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
      solution: input.scale ? applyMeasureScale(solved.solution, kind, input.scale) : solved.solution,
      ...(solved.diagnostics ? { diagnostics: solved.diagnostics } : {}),
    };
  return {
    ok: false,
    error: wordRefusal(solved.error, offered ?? (solved.byTraces ? answeringBesidesTraces(kind, input, solved.error) : null)),
    ...(solved.reason ? { reason: solved.reason, detail: solved.detail } : {}),
  };
}

/**
 * A refusal of the trace method ends by sending the teacher to another method. Asked directly it
 * would name every method the kind has, among them one that refuses these data as well (a section
 * through three interior points: the geometric argument cannot derive the corners either). The
 * list of methods words every refusal knowing which methods answer; this does the same for a
 * refusal that did not come through it, by asking the others once.
 */
function answeringBesidesTraces(kind: TaskKind, input: SolveInput, error: string): Offered {
  if (!wordRefusal(error, null).endsWith(otherMethodsSentence(kind, 'traces'))) return null;
  return new Set(KIND_METHODS[kind].filter((method) => method !== 'traces' && solveOnce(kind, { ...input, method, scale: null }).ok));
}

function solveOnce(kind: TaskKind, input: SolveInput): Solved {
  return memoized('solve', kind, input, () => {
    try {
      return solveFresh(kind, input);
    } catch (error) {
      // The one boundary every caller goes through: a defect in a solver never reaches the interface as an exception.
      return {
        ok: false,
        error: tr('Платформа не смогла завершить решение этих данных. Выберите другой метод или измените задачу.'),
        byTraces: false,
        reason: 'internal-error',
        detail: error instanceof Error ? error.message : String(error),
      };
    }
  });
}

function solveFresh(kind: TaskKind, input: SolveInput): Solved {
  const spec = getTaskSpec(kind);
  for (const slot of spec.slots) {
    // A body-choice slot holds no points and cannot be checked by point rules:
    // its value is parsed by the task's own solver.
    if (slot.target) {
      if (kind === 'volume-ratio' && !input.targetSlots?.[slot.key]) return refused(tr('Не выбрано: {{0}}', [slot.label]));
      continue;
    }
    // A plane given by parallelism is checked as the construction it is, by the resolution
    // that fixes it (`planeOfSlot`), and only where the field accepts one: every other plane
    // field keeps three points and says so.
    if (slot.plane && parallelPlaneSlot(input, slot.key)) {
      if (!slot.planeDefinitions) return refused(threePointPlaneOnly(slot));
      const given = planeOfSlot(input, slot.key);
      if (typeof given === 'string') return refused(given);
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

  // A method the kind does not have, and a round body under a task of polyhedra, are refused here once.
  const outOfScope = scopeRefusal(kind, input);
  if (outOfScope !== null) return { ok: false, error: outOfScope, byTraces: input.method === 'traces' };

  // A task that is degenerate by its own statement (the line lies in the plane, the point is on the line) is answered
  // here for every method, in one step, instead of through each method's general construction (`incidence.ts`).
  const evident = incidenceOutcome(kind, input);
  const outcome: MethodSolveOutcome = evident ?? dispatched(kind, input);
  if (!outcome.ok) return { ok: false, error: outcome.error, byTraces: evident === null && input.method === 'traces' };
  // Every method's steps are looked at by the same rules, so the geometric and the
  // coordinate explanation of one angle stand the class at one place (`stepViews.ts`).
  const solution: Solution = {
    ...withStepViews(kind, input.slots, planesOf(kind, input), outcome.solution),
    question: solutionQuestion(kind, input, outcome.solution.question),
    method: input.method ?? 'coordinate',
  };
  return {
    ok: true,
    solution:
      outcome.finish === 'semantic-proof'
        ? solution
        : letterBuiltPoints(
            solution,
            (input.allPoints ?? []).map((point) => point.position),
          ),
    ...(outcome.finish === 'semantic-proof' && outcome.diagnostics ? { diagnostics: outcome.diagnostics } : {}),
  };
}

/** A refusal decided before any method ran. */
const refused = (error: string): Solved => ({ ok: false, error, byTraces: false });

/** What the method of the input makes of the task, before the steps are looked at and the scale applied; kept once per input. */
function dispatched(kind: TaskKind, input: SolveInput): MethodSolveOutcome {
  return memoized('method', kind, input, () => {
    const semantic =
      partsOutcome(kind, input) ??
      perpendicularOutcome(kind, input) ??
      semanticPointPlane(kind, input) ??
      semanticAngle(kind, input) ??
      semanticPointLine(kind, input) ??
      semanticMeasure(kind, input) ??
      semanticSkew(kind, input);
    if (semantic) return semantic;
    const nativeCoordinate = coordinateSectionOutcome(kind, input);
    if (nativeCoordinate) return nativeCoordinate;
    return input.method === 'traces'
      ? isConstructionTask(kind)
        ? solveConstructionTraces(kind, input)
        : solveTraces(kind, input, measureTraceSection, proveTraceVertices, measureTraceSegment)
      : input.method && input.method !== 'coordinate'
        ? limitGeometricSection(kind, input, solveSchool(kind, input, input.method))
        : solveCoordinate(kind, input);
  });
}

/** Capability precedes search; an admitted attempt owns both its proof and its refusal. */
function semanticPointPlane(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!POINT_PLANE_ACTIVATION_ENABLED || kind !== 'distance-point-plane' || (input.method !== 'synthetic' && input.method !== 'volume'))
    return null;
  const prepared = preparePointPlane(input);
  if (prepared.status === 'outside-framework') return null;
  const outcome = prepared.status === 'ready' ? solvePreparedPointPlane(prepared, { rules: POINT_PLANE_RULES }) : prepared;
  if (outcome.status === 'proved') return semanticProof(outcome.solution, outcome.checkedProof, outcome.rendered.diagnostics);
  if (outcome.status === 'unsupported-method')
    return {
      ok: false,
      error: retargetable(
        tr(
          'Высота, на которой держится объём, равна искомому расстоянию: ответ стоял бы в решении раньше, чем метод его выводит, и независимости, ради которой берут другое основание, здесь нет. Выберите геометрический метод.',
        ),
        kind,
        input.method,
      ),
    };
  return semanticRefusal(kind, input.method, outcome.status === 'not-found');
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
  const prepared = prepareAngle(kind, input);
  if (prepared.status === 'outside-framework') return null;
  const outcome = prepared.status === 'ready' ? solvePreparedAngle(prepared, { rules: ANGLE_RULES }) : prepared;
  if (outcome.status === 'proved') return semanticProof(outcome.solution, outcome.proof, outcome.rendered.diagnostics);
  if (outcome.status === 'unsupported-method')
    return {
      ok: false,
      error:
        tr(
          'Высота, на которой держится объём, равна расстоянию от точки до плоскости, которое метод должен найти: синус угла стоял бы в решении раньше, чем метод его выводит, и независимости, ради которой берут другое основание, здесь нет. ',
        ) + otherMethodsTail(kind, input.method),
    };
  return semanticRefusal(kind, input.method, outcome.status === 'not-found');
}

function semanticPointLine(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!POINT_LINE_ACTIVATION_ENABLED || kind !== 'distance-point-line' || input.method !== 'synthetic') return null;
  const prepared = preparePointLine(input);
  if (prepared.status === 'outside-framework') return null;
  const outcome = prepared.status === 'ready' ? solvePreparedPointLine(prepared, { rules: POINT_LINE_RULES }) : prepared;
  if (outcome.status === 'proved') return semanticProof(outcome.solution, outcome.proof, outcome.rendered.diagnostics);
  return semanticRefusal(kind, input.method, outcome.status === 'not-found');
}

function semanticMeasure(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!MEASURE_ACTIVATION_ENABLED || (kind !== 'triangle-area' && kind !== 'tetrahedron-volume') || input.method !== 'synthetic')
    return null;
  const prepared = prepareMeasure(kind, input);
  if (prepared.status === 'outside-framework') return null;
  const outcome = prepared.status === 'ready' ? solvePreparedMeasure(prepared, { rules: MEASURE_RULES }) : prepared;
  if (outcome.status === 'proved') return semanticProof(outcome.solution, outcome.proof, outcome.rendered.diagnostics);
  return semanticRefusal(kind, input.method, false);
}

function semanticSkew(kind: TaskKind, input: SolveInput): MethodSolveOutcome | null {
  if (!SKEW_ACTIVATION_ENABLED || kind !== 'distance-skew-lines' || (input.method !== 'synthetic' && input.method !== 'volume'))
    return null;
  const prepared = prepareSkew(input);
  if (prepared.status === 'outside-framework') return null;
  const outcome = prepared.status === 'ready' ? solvePreparedSkew(prepared, { rules: SKEW_RULES }) : prepared;
  if (outcome.status === 'proved') return semanticProof(outcome.solution, outcome.proof, outcome.rendered.diagnostics);
  return semanticRefusal(kind, input.method, outcome.status === 'not-found');
}

/** Only a rendered, independently checked proof bypasses legacy lettering and step finishing. */
function semanticProof(
  solution: Solution,
  proof: SemanticProofDiagnostics['proof'],
  blocks: SemanticProofDiagnostics['blocks'],
): MethodSolveOutcome {
  return { ok: true, finish: 'semantic-proof', solution, diagnostics: { kind: 'semantic-proof', proof, blocks } };
}

/** Search details stay in adapter diagnostics; the classroom sees the missing mathematical proof. */
function semanticRefusal(kind: TaskKind, method: SolutionMethod, incomplete: boolean): MethodSolveOutcome {
  if (incomplete) {
    const alternatives = [otherMethodsTail(kind, method)];
    return {
      ok: false,
      error: isAngleKind(kind)
        ? tr('Для этой конфигурации пока не удалось построить полное школьное доказательство угла. {{0}}', alternatives)
        : tr('Для этой конфигурации пока не удалось построить полное школьное доказательство расстояния. {{0}}', alternatives),
    };
  }
  return {
    ok: false,
    error: tr('Не удалось завершить точное школьное доказательство для этих данных. Выберите другой метод или уточните построение.'),
  };
}

/**
 * Legacy coordinate sections retain the 1.5 printed-step comparison with school arguments.
 * A checked coordinate proof has its own cost and presentation partition: shortening it must not
 * remove an independently valid geometric method. The mixed legacy/checked case keeps that method,
 * without rerunning legacy coordinates or substituting a historical step count.
 */
const GEOMETRIC_SECTION_LIMIT = { numerator: 3, denominator: 2 };

function limitGeometricSection(kind: TaskKind, input: SolveInput, outcome: SolveOutcome): SolveOutcome {
  if (!outcome.ok || input.method !== 'synthetic' || (kind !== 'section' && kind !== 'section-kind')) return outcome;
  // The coordinate solution is the one the page shows for that method, solved once.
  const coordinate = dispatched(kind, { ...input, method: 'coordinate' });
  if (!coordinate.ok || coordinate.diagnostics?.kind === 'coordinate-proof') return outcome;
  const { numerator, denominator } = GEOMETRIC_SECTION_LIMIT;
  if (outcome.solution.steps.length * denominator <= coordinate.solution.steps.length * numerator) return outcome;
  return {
    ok: false,
    error: tr('Геометрическое решение этого сечения намного длиннее координатно-векторного, поэтому здесь оно не показывается. {{0}}', [
      otherMethodsTail(kind, 'synthetic'),
    ]),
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

/** Every plane field of the task that fixes a plane, read by `planeOfSlot`. */
function planesOf(kind: TaskKind, input: SolveInput): Record<string, GivenPlane> {
  const planes: Record<string, GivenPlane> = {};
  for (const slot of getTaskSpec(kind).slots) {
    if (!slot.plane) continue;
    const given = planeOfSlot(input, slot.key);
    if (typeof given !== 'string') planes[slot.key] = given;
  }
  return planes;
}
