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
import { KIND_METHODS, type Offered, otherMethodsSentence, otherMethodsTail, wordRefusal } from './methodSupport';
import { scopeRefusal } from './methodScope';
import { memoized } from './solveMemo';
import { canonicalFaces } from './solveInputFaces';
import { measureTraceSection, proveTraceVertices } from './traceMeasurement';
import { solveTraces } from './traces';
import { withStepViews } from './stepViews';
import { parallelPlaneSlot, planeOfSlot } from './givenPlane';
import { solutionQuestion } from './question';
import type { Solution, SolutionMethod } from './types';
import { letterBuiltPoints } from './cueLabels';
import { applyMeasureScale } from './dimensions';

// The one reader of a plane field for every method; it lives beside `givenPlane`.
export { planeOfSlot } from './givenPlane';

/**
 * A solve before it is worded for a reader: a refusal keeps the tails that name the other methods
 * open (`wordRefusal`), and `byTraces` says it was the trace method that refused, which is worded
 * after asking the other methods which of them answer.
 */
type Solved = { ok: true; solution: Solution } | { ok: false; error: string; byTraces: boolean };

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
  if (solved.ok) return { ok: true, solution: input.scale ? applyMeasureScale(solved.solution, kind, input.scale) : solved.solution };
  return {
    ok: false,
    error: wordRefusal(solved.error, offered ?? (solved.byTraces ? answeringBesidesTraces(kind, input, solved.error) : null)),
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
  return memoized('solve', kind, input, () => solveFresh(kind, input));
}

function solveFresh(kind: TaskKind, input: SolveInput): Solved {
  const spec = getTaskSpec(kind);
  for (const slot of spec.slots) {
    // A body-choice slot holds no points and cannot be checked by point rules:
    // its value is parsed by the task's own solver.
    if (slot.target) continue;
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
  const outcome = evident ?? dispatched(kind, input);
  if (!outcome.ok) return { ok: false, error: outcome.error, byTraces: evident === null && input.method === 'traces' };
  // Every method's steps are looked at by the same rules, so the geometric and the
  // coordinate explanation of one angle stand the class at one place (`stepViews.ts`).
  return {
    ok: true,
    solution: letterBuiltPoints(
      {
        ...withStepViews(kind, input.slots, planesOf(kind, input), outcome.solution),
        question: solutionQuestion(kind, input, outcome.solution.question),
        method: input.method ?? ('coordinate' as const),
      },
      (input.allPoints ?? []).map((point) => point.position),
    ),
  };
}

/** A refusal decided before any method ran. */
const refused = (error: string): Solved => ({ ok: false, error, byTraces: false });

/** What the method of the input makes of the task, before the steps are looked at and the scale applied; kept once per input. */
function dispatched(kind: TaskKind, input: SolveInput): SolveOutcome {
  return memoized('method', kind, input, () =>
    input.method === 'traces'
      ? isConstructionTask(kind)
        ? solveConstructionTraces(kind, input)
        : solveTraces(kind, input, measureTraceSection, proveTraceVertices)
      : input.method && input.method !== 'coordinate'
        ? limitGeometricSection(kind, input, solveSchool(kind, input, input.method))
        : solveCoordinate(kind, input),
  );
}

/**
 * The geometric solution of a section is shown only while it is at most one and a half times as long
 * as the coordinate-vector solution of the same task, counted in printed steps (the owner's decision,
 * Oct 2026). Where the construction needs many proved ratios, the school way is the trace method or the
 * coordinates, and a page of similar triangles before the first area formula teaches nothing the shorter
 * solution does not. The yardstick is the coordinate method, not the trace one: the trace method is being
 * shortened, and the limit must not then take the geometric method away from sections it solved before.
 * The comparison is made at solve time; a task the coordinate method cannot answer has nothing to be
 * compared with and keeps its solution. The refusal does not say the geometric method cannot do the
 * section: it can, at length.
 */
const GEOMETRIC_SECTION_LIMIT = { numerator: 3, denominator: 2 };

function limitGeometricSection(kind: TaskKind, input: SolveInput, outcome: SolveOutcome): SolveOutcome {
  if (!outcome.ok || input.method !== 'synthetic' || (kind !== 'section' && kind !== 'section-kind')) return outcome;
  // The coordinate solution is the one the page shows for that method, solved once.
  const coordinate = dispatched(kind, { ...input, method: 'coordinate' });
  if (!coordinate.ok) return outcome;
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
