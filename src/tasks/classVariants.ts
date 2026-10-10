/**
 * Class variants: other numbers for the task that is open on the board, one set per student.
 *
 * A variant of a document is the same document with other values of the figure's lengths. The
 * figure comes from a template, so changing a length is `rebuildFromTemplate(…, { keepWork })`: the
 * points built on the figure follow, the task fields keep their points, and the statement — whose
 * numbers are live references to the template's parameters — says the new numbers. Nothing is stored:
 * the same document and the same count always give the same set (no randomness, no dependence on the
 * interface language), so a sheet of answers can be printed again from the document alone.
 *
 * Works for any document whose figure is a template's — a library task or a teacher's own. The input is
 * the board's state (`AppState`) or anything with the same task fields (`ClassVariantsTask`).
 *
 * ## API for the dialog
 *
 *  - `classVariantsEligibility(task)` — cheap and synchronous (a few template rebuilds): whether the
 *    task can have variants at all, and a stable refusal code when it cannot. `manualNumbers` reports
 *    digits typed by hand into the statement, which no variant changes: warn about them.
 *  - `generateClassVariants(task, { count, signal, onProgress })` — the search itself; asynchronous,
 *    abortable, it yields to the event loop between candidates. Resolves with the variants and the tier
 *    reached (`class`, `half`, `pairs`), or with a refusal (`too-few`, or a code of the checks that need
 *    the solver). An aborted search resolves with the code `aborted` and the variants accepted so far
 *    (`variants`): the dialog's «stop and take what is found» keeps them, closing it drops them.
 *  - `classVariantsRefusalText(code)`, `classVariantsTierText(tier, found, count)` — the sentences for
 *    the teacher, in the interface language at the moment of the call.
 *  - `variantStatementParts(variant)`, `variantStatementText(variant)`, `variantGivens(variant)`,
 *    `solveVariant(variant)` — what a card shows, resolved at display time (a language switch after the
 *    search changes the words, not the variants). The figure of a variant is `variant.task.scene`.
 *
 * ## What counts as an equally hard variant
 *
 * Candidates are values of the template's lengths that the statement states (a length the student is
 * never told cannot be changed), tried in the order of their closeness to the original numbers. A
 * candidate is kept when all of these hold:
 *  - the profile of the lengths is the original's: lengths that were different keep their order (two
 *    that were equal are a coincidence of numbers and may part), every ratio of two lengths is within a
 *    factor of two of the original ratio, the values lie between half and two and a half times the
 *    original (integers up to 20), and whole numbers stay whole. A figure with exactly one stated length
 *    has no ratio to keep, so it takes any whole number from 2 to 30, nearest to the original first;
 *  - the figure builds, the scene resolves, and the task is solved by the method that is cheapest, by the
 *    method of the document, and by every other method the board offers for the original (D-069: a
 *    variant is never offered for a method that would refuse it);
 *  - the answer has the original's shape (`answerShape`: a rational number, a rational multiple of one
 *    root, a sum of roots, a multiple of π, an inverse trigonometric function of …) and numbers no more
 *    than one digit longer;
 *    That is the loose class, where a whole number and a fraction are both «rational» and `k√m` and
 *    `p√m/q` are both «a multiple of a root»; a candidate whose answer is also of the original's own
 *    class (a whole answer stays whole, a fraction a fraction, a bare root a bare root) is strict;
 *  - the solution has as many steps as the original's (a degenerate special case — a right angle, a
 *    coincident point, a shortened path — has fewer);
 *  - the answer differs from the original's and from every variant already kept.
 *
 * The search runs until it has `count` strict variants or the candidates run out. When there are at least
 * `MIN_CLASS_VARIANTS` strict ones, the set is the strict ones alone, in the order of acceptance, up to
 * `count`; otherwise it is everything accepted, strict and loose, in that order. Balance beats coverage:
 * a half class whose answers are all whole numbers is preferred to a whole class that mixes «60» with
 * «845/3». The loose class is the fallback that keeps a task with few strict variants usable.
 *
 * ## When a task has no variants
 *
 * Refused with a code (`ClassVariantsRefusal`): the figure is not a template's or has no length; the
 * statement is plain text; points or bodies are set by numbers that do not follow the figure; the
 * statement states no length; the answer does not depend on the lengths. Whether a kind's answer does
 * is established by the very transformations the generator applies: the original is solved again with
 * every stated length scaled by two and three, one at a time and all together, and an
 * answer that never moves is independent (several lengths) or dimensionless with a single scale (a
 * cube's edge under an angle). Kinds that are affine-invariant by definition are refused without a solve
 * (`AFFINE_KINDS`) so that the board can hide the entry point.
 */
import { tr } from '../i18n/messages';
import type { StatementState } from '../app/document';
import type { AppState } from '../app/store';
import { PLAIN_SCALE, dimensionalPlain } from '../math/dimension';
import { radIsSimpleRational } from '../math/format';
import { tryParseExact } from '../math/parse';
import { radEq, radToNumber } from '../math/rad';
import { mapBodyRefs } from '../model/bodies';
import { rebuildFromTemplate, sceneFromTemplate } from '../model/scene';
import { defaultParams, getTemplate } from '../model/templates';
import type { PointDef, Scene, SceneBody } from '../model/types';
import { answerShape, type AnswerShape } from '../solve/answerShape';
import { answerFollowsScale } from '../solve/dimensions';
import { getMethodOptions } from '../solve/methods';
import type { SolveInput } from '../solve/solvers';
import { answerKey, slotIds, targetObjectOf, type SolutionMethod, type TaskKind } from '../solve/types';
import { statementParts, statementText, type StatementPart } from './statement';
import { solveTaskWith, taskSolveInput } from './taskSolveInput';

/** The part of a document that decides the question; the board's `AppState` has all of it. */
export type ClassVariantsTask = Pick<AppState, 'scene' | 'scale' | 'taskKind' | 'slots' | 'solutionMethod' | 'solutionRoute'> & {
  statement: StatementState;
};

/** The fewest variants worth handing out: two neighbouring desks get different ones. */
export const MIN_CLASS_VARIANTS = 4;

/**
 * Why a task has no variants. Stable codes: the words are chosen at display time
 * (`classVariantsRefusalText`), and a test names the expected code of every task.
 */
export type ClassVariantsRefusal =
  /** The figure is not a template's (typed vertex coordinates, an empty scene). */
  | 'no-template'
  /** The template has no length to change. */
  | 'no-length'
  /** The statement is plain text: its numbers are not tied to the figure. */
  | 'plain-statement'
  /** Points or bodies are set by numbers that do not follow the template's lengths. */
  | 'literal-points'
  /** The statement states none of the figure's lengths. */
  | 'no-stated-lengths'
  /** The answer does not depend on the lengths (ratios, parallelism, the kind of a section …). */
  | 'answer-independent'
  /** One length only and an answer that a change of scale does not touch (an angle in a cube). */
  | 'scale-only'
  /** The original task is not solved by the document's method. */
  | 'not-solved'
  /** The answer is written in a form `answerShape` does not read, so equal difficulty cannot be checked. */
  | 'unrecognised-answer'
  /** Fewer than `MIN_CLASS_VARIANTS` equally hard variants exist. */
  | 'too-few';

/** How far the class is covered: a variant for everyone, for half the class, for neighbouring desks. */
export type ClassVariantsTier = 'class' | 'half' | 'pairs';

/**
 * Kinds whose answer is unchanged by every affine map of the figure, which is all that a template's
 * lengths do to the figure and to points built from it by midpoints, ratios and intersections:
 * parallelism, incidence and the ratio in which a point divides a segment are affine notions. A task of
 * such a kind is refused without a solve, so that the board can hide the entry point. A task of another
 * kind whose answer happens to be independent of the lengths is found by solving it again (see the module
 * description); a task of these kinds whose extras break affinity (a perpendicular foot) is refused here
 * all the same, which only costs a variant that was never worth its caveats.
 */
const AFFINE_KINDS: ReadonlySet<TaskKind> = new Set<TaskKind>([
  'segment-plane-ratio', // the ratio in which a plane divides a segment
  'lines-position', // the mutual position of two lines and their common point
  'prove-lines-parallel',
  'prove-line-plane-parallel',
  'prove-planes-parallel',
  'prove-lines-skew',
  'prove-segments-concurrent',
  // The answer names what is built (the polygon, the image, the face), and an affine map keeps incidence and parallelism.
  'construct-parallel-sections',
  'construct-parallel-line',
  'construct-projection',
  'construct-section',
]);

// ---------------------------------------------------------------------------------------------
// The figure's lengths
// ---------------------------------------------------------------------------------------------

/** A positive rational length, in lowest terms; JavaScript numbers are exact for the small values used here. */
interface Frac {
  n: number;
  d: number;
}

function fracText(f: Frac): string {
  return f.d === 1 ? `${f.n}` : `${f.n}/${f.d}`;
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

function frac(n: number, d: number): Frac {
  const g = gcd(n, d);
  return { n: n / g, d: d / g };
}

function fracValue(f: Frac): number {
  return f.n / f.d;
}

/** A positive rational written plainly (`3`, `5/2`, `2.5`), or `null`: `√3` and the like are not varied. */
function positiveRational(raw: string): Frac | null {
  const parsed = tryParseExact(raw);
  if (!parsed.ok || !radIsSimpleRational(parsed.value) || parsed.value.terms.length !== 1) return null;
  const { n, d } = parsed.value.terms[0].c;
  if (n <= 0n || n > 100000n || d > 100000n) return null;
  return frac(Number(n), Number(d));
}

function numberOf(raw: string): number | null {
  const parsed = tryParseExact(raw);
  return parsed.ok ? radToNumber(parsed.value) : null;
}

/** One stated length of the template, varied on its own. */
interface Group {
  keys: string[];
  original: Frac;
}

interface Plan {
  templateId: string;
  /** Every parameter of the template, as the document holds it. */
  base: Record<string, string>;
  /** The lengths that vary, one group each. */
  groups: Group[];
  /** Every length of the template in its order, with its group (or -1: held as written) and original value. */
  profile: { key: string; group: number; original: number }[];
  manualNumbers: boolean;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, inner: unknown) => inner && typeof inner === 'object' && !Array.isArray(inner)
    ? Object.fromEntries(Object.entries(inner as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    : inner);
}

/**
 * Whether two definitions of a template vertex are the same point. Coordinates are compared as numbers: the
 * template writes a negative one with the typographic minus, and a document that went through a file,
 * a draft or a share link holds the same number with the plain one.
 */
function sameDefinition(a: PointDef, b: PointDef): boolean {
  if (a.kind !== 'coords' || b.kind !== 'coords') return stableJson(a) === stableJson(b);
  return (['x', 'y', 'z'] as const).every((axis) => {
    const left = tryParseExact(a[axis]);
    const right = tryParseExact(b[axis]);
    return left.ok && right.ok ? radEq(left.value, right.value) : a[axis] === b[axis];
  });
}

/**
 * Whether the scene is the template's figure with work built on it, the work following the lengths.
 *
 * The template's own points and bodies must be what the template makes of its parameters (a vertex the
 * teacher dragged or retyped is a literal point now). Of the points added later, those set by coordinates
 * stay where they are when a length changes, and a body of the scene whose radius is a number does not
 * follow either; every other definition is relative to the figure or to other points and follows it.
 */
function followsTemplate(scene: Scene): boolean {
  const template = scene.template;
  if (!template) return false;
  const fresh = sceneFromTemplate(template.id, template.params);
  if (!fresh.ok) return false;
  const anchors = fresh.scene.points;
  if (scene.points.length < anchors.length) return false;
  const idOf = new Map<string, string>();
  for (let index = 0; index < anchors.length; index += 1) {
    const point = scene.points[index];
    if (point.role !== anchors[index].role || !sameDefinition(point.def, anchors[index].def)) return false;
    idOf.set(anchors[index].id, point.id);
  }
  if (scene.points.slice(anchors.length).some((point) => point.def.kind === 'coords')) return false;
  const templateBodies = fresh.scene.bodies;
  if (scene.bodies.length < templateBodies.length) return false;
  const essence = (body: SceneBody) => stableJson({ ...body, id: undefined, color: undefined, bold: undefined, hidden: undefined });
  for (let index = 0; index < templateBodies.length; index += 1) {
    if (essence(mapBodyRefs(templateBodies[index], (ref) => idOf.get(ref) ?? ref)) !== essence(scene.bodies[index])) return false;
  }
  return !scene.bodies.slice(templateBodies.length).some((body) => body.radius.kind === 'expr');
}

type PlanOutcome = { ok: true; plan: Plan } | { ok: false; code: ClassVariantsRefusal };

/** The structure of the task as the generator reads it, or the first reason it cannot be varied. */
function planOf(task: ClassVariantsTask): PlanOutcome {
  const state = task.scene.template;
  const template = state ? getTemplate(state.id) : undefined;
  if (!state || !template) return { ok: false, code: 'no-template' };
  const lengths = template.params.filter((param) => param.kind === 'expr');
  if (lengths.length === 0) return { ok: false, code: 'no-length' };
  if (task.statement.mode === 'plain') return { ok: false, code: 'plain-statement' };
  if (!followsTemplate(task.scene)) return { ok: false, code: 'literal-points' };

  const base = { ...defaultParams(template), ...state.params };
  const before = statementText(task);
  const varied: { key: string; value: Frac }[] = [];
  const profile: Plan['profile'] = [];
  for (const length of lengths) {
    const value = positiveRational(base[length.key]);
    // A length the student is not told is not a number of the task: it is held as written.
    // The statement is asked, not its nodes: a round body states its radius through the body, not through the parameter.
    let stated = false;
    if (value) {
      const doubled = rebuildFromTemplate(task.scene, state.id, { ...base, [length.key]: fracText(frac(value.n * 2, value.d)) }, { keepWork: true });
      stated = doubled.ok && statementText({ ...task, scene: doubled.rebuilt.scene }) !== before;
    }
    if (value && stated) varied.push({ key: length.key, value });
    profile.push({ key: length.key, group: -1, original: value ? fracValue(value) : numberOf(base[length.key]) ?? 1 });
  }
  if (varied.length === 0) return { ok: false, code: 'no-stated-lengths' };

  const groups: Group[] = [];
  for (const { key, value } of varied) {
    // Two parameters that happen to hold the same number are a coincidence of the numbers, not a property of the figure.
    groups.push({ keys: [key], original: value });
  }
  for (const entry of profile) entry.group = groups.findIndex((group) => group.keys.includes(entry.key));

  const manualNumbers = task.statement.nodes.some((node) => node.kind === 'text' && /[0-9]/.test(node.text));
  return { ok: true, plan: { templateId: state.id, base, groups, profile, manualNumbers } };
}

/** One scale for the whole figure: every length of the template moves together. */
function singleScale(plan: Plan): boolean {
  return plan.groups.length === 1 && plan.profile.every((entry) => entry.group === 0);
}

/** The refusals that need no solve: the figure, the statement, and what is known of the kind of answer. */
function structuralRefusal(task: ClassVariantsTask, plan: Plan): ClassVariantsRefusal | null {
  if (AFFINE_KINDS.has(task.taskKind)) return 'answer-independent';
  // One scale for the whole figure and an answer that a scale does not move.
  if (singleScale(plan) && !answerFollowsScale(task.taskKind)) return 'scale-only';
  return null;
}

export type ClassVariantsEligibility =
  | {
    ok: true;
    /** The template's lengths that the generator changes. */
    lengths: string[];
    /**
     * The statement carries digits typed by hand. They are text, and no variant changes them: say so
     * above the preview.
     */
    manualNumbers: boolean;
  }
  | { ok: false; code: ClassVariantsRefusal };

/**
 * Whether the task can have variants, from the document alone and without solving anything.
 * A few template rebuilds: call it once per task, not once per frame.
 */
export function classVariantsEligibility(task: ClassVariantsTask): ClassVariantsEligibility {
  const planned = planOf(task);
  if (!planned.ok) return planned;
  const code = structuralRefusal(task, planned.plan);
  if (code) return { ok: false, code };
  return { ok: true, lengths: planned.plan.groups.flatMap((group) => group.keys), manualNumbers: planned.plan.manualNumbers };
}

// ---------------------------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------------------------

/** Values within this factor of the original are tried, and the ratio of two lengths may move by it. */
const SPREAD = 2;
const GROWTH = 2.5;
/** Whole numbers go no further than this, unless the original already did. */
const INTEGER_CEILING = 20;
/** The values tried for one length are the nearest to the original; more only slows the search. */
const VALUES_PER_GROUP = 24;
/** A figure with one stated length has no ratio to keep: any whole number in this range, 2 up to 30. */
const SINGLE_LENGTH_RANGE = { low: 2, high: 30 };
/** Digits beyond which a number of an answer is not read at a glance — `radIsReadable`'s four. */
const READABLE_DIGITS = 4;
const EPSILON = 1e-9;

interface Candidate {
  values: Frac[];
  distance: number;
}

function valuesOf(original: Frac, single: boolean): Frac[] {
  const wide = single && original.d === 1 && original.n <= SINGLE_LENGTH_RANGE.high;
  const low = wide ? SINGLE_LENGTH_RANGE.low : Math.max(1, Math.ceil(original.n / SPREAD));
  const high = wide ? SINGLE_LENGTH_RANGE.high
    : original.d === 1
      ? Math.min(Math.floor(original.n * GROWTH), Math.max(INTEGER_CEILING, original.n))
      : Math.floor(original.n * GROWTH);
  const values: Frac[] = [];
  for (let numerator = low; numerator <= high; numerator += 1) values.push(frac(numerator, original.d));
  const near = (f: Frac) => Math.abs(Math.log(fracValue(f) / fracValue(original)));
  return values.sort((a, b) => near(a) - near(b) || fracValue(a) - fracValue(b)).slice(0, wide ? values.length : VALUES_PER_GROUP);
}

function compareValues(a: readonly Frac[], b: readonly Frac[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const difference = fracValue(a[index]) - fracValue(b[index]);
    if (Math.abs(difference) > EPSILON) return difference;
  }
  return 0;
}

/**
 * Every assignment of values to the groups that keeps the original's profile, nearest to the original
 * first. The profile: the order of lengths that were different stays, and every ratio of two
 * lengths is within `SPREAD` of the original one (the figure stays recognisably itself).
 */
function enumerateCandidates(plan: Plan): Candidate[] {
  const choices = plan.groups.map((group) => valuesOf(group.original, plan.groups.length === 1));
  const result: Candidate[] = [];
  const chosen: Frac[] = [];
  const valueOf = (entry: Plan['profile'][number]): number | null => {
    if (entry.group < 0) return entry.original;
    return entry.group < chosen.length ? fracValue(chosen[entry.group]) : null;
  };
  const consistent = (): boolean => {
    for (let i = 0; i < plan.profile.length; i += 1) {
      const a = plan.profile[i];
      const va = valueOf(a);
      if (va === null) continue;
      for (let j = i + 1; j < plan.profile.length; j += 1) {
        const b = plan.profile[j];
        const vb = valueOf(b);
        if (vb === null || (a.group >= 0 && a.group === b.group)) continue;
        const order = Math.sign(a.original - b.original);
        if (order !== 0 && order !== (Math.abs(va - vb) < EPSILON ? 0 : Math.sign(va - vb))) return false;
        const shift = (va / vb) / (a.original / b.original);
        if (shift > SPREAD + EPSILON || shift < 1 / SPREAD - EPSILON) return false;
      }
    }
    return true;
  };
  const walk = (depth: number): void => {
    if (depth === choices.length) {
      const same = chosen.every((value, index) => value.n === plan.groups[index].original.n && value.d === plan.groups[index].original.d);
      if (!same) {
        const distance = chosen.reduce((sum, value, index) => sum + Math.abs(Math.log(fracValue(value) / fracValue(plan.groups[index].original))), 0);
        result.push({ values: [...chosen], distance });
      }
      return;
    }
    for (const value of choices[depth]) {
      chosen.push(value);
      if (consistent()) walk(depth + 1);
      chosen.pop();
    }
  };
  walk(0);
  return result.sort((a, b) => (Math.abs(a.distance - b.distance) > EPSILON ? a.distance - b.distance : compareValues(a.values, b.values)));
}

function paramsFor(plan: Plan, values: readonly Frac[]): Record<string, string> {
  const params = { ...plan.base };
  plan.groups.forEach((group, index) => {
    for (const key of group.keys) params[key] = fracText(values[index]);
  });
  return params;
}

// ---------------------------------------------------------------------------------------------
// Solving a candidate
// ---------------------------------------------------------------------------------------------

interface Evaluation {
  key: string;
  tex: string;
  text?: string;
  steps: number;
  shape: AnswerShape;
}

function evaluate(task: ClassVariantsTask, input: SolveInput, method: SolutionMethod): Evaluation | null {
  try {
    const outcome = solveTaskWith(task, input, method, { scale: PLAIN_SCALE, route: method === task.solutionMethod ? task.solutionRoute : undefined });
    if (!outcome.ok) return null;
    const { solution } = outcome;
    return { key: answerKey(solution), tex: solution.answerTex, text: solution.answerText, steps: solution.steps.length, shape: answerShape(solution.answerTex, solution.answerText) };
  } catch {
    return null;
  }
}

/** The task with the lengths changed, or `null` when the figure does not survive it intact. */
function withParams(task: ClassVariantsTask, plan: Plan, params: Record<string, string>): ClassVariantsTask | null {
  const built = rebuildFromTemplate(task.scene, plan.templateId, params, { keepWork: true });
  if (!built.ok || !built.rebuilt.keptIdentity) return null;
  const { scene, dropped } = built.rebuilt;
  if (dropped.points > 0 || dropped.segments > 0) return null;
  // The task fields keep their points: a missing one would make a different question.
  const known = new Set([...scene.points.map((p) => p.id), ...scene.bodies.map((b) => b.id), ...scene.polyhedra.map((p) => p.id)]);
  const intact = Object.values(task.slots).every((value) => slotIds(value).every((id) => known.has(id) || targetObjectOf(id) === 'figure'));
  return intact ? { ...task, scene } : null;
}

/** Whether a candidate's answer is as easy as the original's: same shape, numbers at most one digit longer, and readable. */
function sameDifficulty(original: AnswerShape, candidate: AnswerShape): boolean {
  return candidate.kind === original.kind && candidate.kind !== 'unknown'
    && candidate.height <= Math.min(original.height + 1, Math.max(READABLE_DIGITS, original.height));
}

/**
 * Whether the answer is of the original's own class, before «a whole number and a fraction are both rational»
 * and «k√m and p√m/q are both a multiple of a root» are applied: a whole answer stays whole, a fraction stays a fraction.
 */
function sameFineClass(original: AnswerShape, candidate: AnswerShape): boolean {
  return candidate.fine === original.fine;
}

const PROBE_FACTORS = [2, 3];

/**
 * Whether the answer survives the transformations the generator applies. The original is solved again with
 * each stated length multiplied by two and by three, and with all of them at once; an answer that
 * never moves cannot be varied. A transformation that does not build, or does not solve, says nothing.
 */
function answerNeverMoves(task: ClassVariantsTask, plan: Plan, method: SolutionMethod, original: Evaluation): boolean {
  const moves: Frac[][] = [];
  for (const factor of PROBE_FACTORS) {
    const scaled = plan.groups.map((group) => frac(group.original.n * factor, group.original.d));
    if (plan.groups.length > 1) {
      plan.groups.forEach((_, index) => moves.push(plan.groups.map((other, at) => (at === index ? scaled[index] : other.original))));
    }
    moves.push(scaled);
  }
  return moves.every((values) => {
    const probe = withParams(task, plan, paramsFor(plan, values));
    const input = probe && taskSolveInput(probe);
    const answer = probe && input ? evaluate(probe, input, method) : null;
    return answer !== null && answer.key === original.key;
  });
}

// ---------------------------------------------------------------------------------------------
// The search
// ---------------------------------------------------------------------------------------------

export interface ClassVariant {
  /** 1, 2, 3 … in the order found: the nearer to the original numbers, the lower. */
  number: number;
  /** Every parameter of the template. */
  params: Record<string, string>;
  /** The lengths the generator varies, by template key, with their values in this variant. */
  lengths: Record<string, string>;
  /** The document of the variant: the board's task with the figure rebuilt; its statement reads the new numbers. */
  task: ClassVariantsTask;
  /** The answer in the document's quantity, as written when the search ran. `solveVariant` writes it again for the language in force. */
  answerTex: string;
  answerText?: string;
}

export type ClassVariantsResult =
  | {
    ok: true;
    tier: ClassVariantsTier;
    variants: ClassVariant[];
    /** The size of the class asked for. */
    requested: number;
    /** Candidates examined. */
    tried: number;
  }
  | {
    ok: false;
    code: ClassVariantsRefusal | 'aborted';
    found: number;
    tried: number;
    /**
     * An aborted search keeps what it had accepted. The order of acceptance does not depend on when the
     * search stops, so these are the first `found` variants of the very sequence a full search gives:
     * stopping early is taking a prefix.
     */
    variants?: ClassVariant[];
  };

export interface ClassVariantsProgress {
  accepted: number;
  target: number;
  tried: number;
}

export interface ClassVariantsOptions {
  /** The size of the class: how many different variants to look for. */
  count: number;
  /** Closing the dialog aborts the search; the promise then resolves with `code: 'aborted'`. */
  signal?: AbortSignal;
  /**
 * Called at the start, whenever a variant is kept, and whenever the search yields. `tried` only grows;
 * `accepted` is the size of the set that stopping now would give (`chooseSet`), which drops once, when the
 * strict variants reach the minimum and the loose ones leave the set.
 */
  onProgress?: (progress: ClassVariantsProgress) => void;
}

/** The tier the number of variants found reaches for a class of this size, or `null` below the minimum. */
export function tierOf(found: number, count: number): ClassVariantsTier | null {
  if (found >= count) return 'class';
  if (found < MIN_CLASS_VARIANTS) return null;
  return found >= Math.ceil(count / 2) ? 'half' : 'pairs';
}

/** The search gives the event loop a turn this often, in milliseconds, so the page stays responsive. */
const SLICE_MS = 12;

const now = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());
const macrotask = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

/** A candidate that cleared every check, and whether its answer is of the original's own class (not only of the merged one). */
interface Accepted {
  variant: ClassVariant;
  strict: boolean;
}

function strictCount(accepted: readonly Accepted[]): number {
  return accepted.filter((entry) => entry.strict).length;
}

/**
 * The set the search stands for at this moment, in the order of acceptance and numbered from 1: the strict
 * variants alone when there are `MIN_CLASS_VARIANTS` of them (balance beats coverage: a half class of one
 * kind of answer is better than a whole class of mixed ones), otherwise every variant accepted, strict
 * and loose, which is the fallback that keeps a task with few strict variants usable. At most `target`.
 * The rule changes once on the way, when the strict variants reach the minimum, and the set can shrink
 * then; from there on it only grows, and it is a prefix of what the full search ends with.
 */
function chooseSet(accepted: readonly Accepted[], target: number): ClassVariant[] {
  const strict = strictCount(accepted) >= MIN_CLASS_VARIANTS;
  return accepted
    .filter((entry) => !strict || entry.strict)
    .slice(0, target)
    .map((entry, index) => ({ ...entry.variant, number: index + 1 }));
}

/** Looks for `count` equally hard variants of the task; see the module description for what that means. */
export async function generateClassVariants(task: ClassVariantsTask, options: ClassVariantsOptions): Promise<ClassVariantsResult> {
  const target = Math.max(1, Math.floor(options.count));
  const refuse = (code: ClassVariantsRefusal | 'aborted', found = 0, tried = 0): ClassVariantsResult => ({ ok: false, code, found, tried });
  const aborted = (kept: ClassVariant[], tried: number): ClassVariantsResult => ({ ok: false, code: 'aborted', found: kept.length, tried, variants: kept });

  const planned = planOf(task);
  if (!planned.ok) return refuse(planned.code);
  const { plan } = planned;
  const structural = structuralRefusal(task, plan);
  if (structural) return refuse(structural);

  const originalInput = taskSolveInput(task);
  if (!originalInput) return refuse('not-solved');
  const available = getMethodOptions(task.taskKind, originalInput).filter((option) => option.available).map((option) => option.method);
  const primary = task.solutionMethod;
  if (!available.includes(primary)) return refuse('not-solved');
  // The cheap method decides most candidates alone; the primary one fixes the answer and the length of the solution.
  const cheap: SolutionMethod = available.includes('coordinate') ? 'coordinate' : primary;
  const others = available.filter((method) => method !== cheap && method !== primary);

  const originalCheap = evaluate(task, originalInput, cheap);
  const originalPrimary = cheap === primary ? originalCheap : evaluate(task, originalInput, primary);
  if (!originalCheap || !originalPrimary) return refuse('not-solved');
  if (originalCheap.shape.kind === 'unknown' || originalPrimary.shape.kind === 'unknown') return refuse('unrecognised-answer');
  if (answerNeverMoves(task, plan, cheap, originalCheap)) return refuse(singleScale(plan) ? 'scale-only' : 'answer-independent');

  const candidates = enumerateCandidates(plan);
  const accepted: Accepted[] = [];
  const seen = new Set<string>([originalPrimary.key]);
  let tried = 0;
  let lastBreath = now();
  const report = () => options.onProgress?.({ accepted: chooseSet(accepted, target).length, target, tried });
  report();

  for (const candidate of candidates) {
    if (strictCount(accepted) >= target) break;
    if (options.signal?.aborted) return aborted(chooseSet(accepted, target), tried);
    if (now() - lastBreath > SLICE_MS) {
      report();
      await macrotask();
      lastBreath = now();
      if (options.signal?.aborted) return aborted(chooseSet(accepted, target), tried);
    }
    tried += 1;

    const params = paramsFor(plan, candidate.values);
    const built = withParams(task, plan, params);
    const input = built && taskSolveInput(built);
    if (!built || !input) continue;
    const quick = evaluate(built, input, cheap);
    if (!quick || !sameDifficulty(originalCheap.shape, quick.shape)) continue;
    const main = cheap === primary ? quick : evaluate(built, input, primary);
    if (!main || !sameDifficulty(originalPrimary.shape, main.shape)) continue;
    if (main.steps !== originalPrimary.steps || seen.has(main.key)) continue;
    // Every method the board offers for the original must solve the variant too (D-069).
    if (others.some((method) => evaluate(built, input, method) === null)) continue;

    seen.add(main.key);
    // The answer a card prints is written in the document's quantity; the checks above ran on bare coefficients.
    const written = task.scale.kind === 'plain' ? null : solveTaskWith(built, input, primary, { scale: task.scale, route: task.solutionRoute });
    const solution = written && written.ok ? written.solution : null;
    const answerText = solution ? solution.answerText : main.text;
    const lengths: Record<string, string> = {};
    for (const group of plan.groups) for (const key of group.keys) lengths[key] = params[key];
    accepted.push({
      strict: sameFineClass(originalCheap.shape, quick.shape) && sameFineClass(originalPrimary.shape, main.shape),
      variant: {
        number: 0,
        params,
        lengths,
        task: built,
        answerTex: solution ? solution.answerTex : main.tex,
        ...(answerText !== undefined ? { answerText } : {}),
      },
    });
    report();
  }

  const variants = chooseSet(accepted, target);
  const tier = tierOf(variants.length, target);
  if (!tier) return refuse('too-few', variants.length, tried);
  return { ok: true, tier, variants, requested: target, tried };
}

// ---------------------------------------------------------------------------------------------
// What a card shows
// ---------------------------------------------------------------------------------------------

/** The statement of the variant, resolved in the language in force. */
export function variantStatementParts(variant: ClassVariant, validFaces?: readonly (readonly string[])[]): StatementPart[] {
  return statementParts(variant.task, validFaces);
}

export function variantStatementText(variant: ClassVariant): string {
  return statementText(variant.task);
}

/** The lengths the variant changes, labelled as the template names them and written in the document's quantity: «AB = 3». */
export function variantGivens(variant: ClassVariant): { label: string; text: string }[] {
  const template = getTemplate(variant.task.scene.template?.id ?? '');
  return Object.entries(variant.lengths).map(([key, value]) => ({
    label: template?.params.find((param) => param.key === key)?.label ?? key,
    text: dimensionalPlain(value, 1, variant.task.scale),
  }));
}

/** The answer of the variant written now: the words of an answer in words follow the language in force. */
export function solveVariant(variant: ClassVariant): { answerTex: string; answerText?: string } | null {
  const input = taskSolveInput(variant.task);
  if (!input) return null;
  const outcome = solveTaskWith(variant.task, input, variant.task.solutionMethod, { scale: variant.task.scale, route: variant.task.solutionRoute });
  if (!outcome.ok) return null;
  const { answerTex, answerText } = outcome.solution;
  return { answerTex, ...(answerText !== undefined ? { answerText } : {}) };
}

// ---------------------------------------------------------------------------------------------
// Words for the teacher
// ---------------------------------------------------------------------------------------------

export function classVariantsRefusalText(code: ClassVariantsRefusal | 'aborted'): string {
  switch (code) {
    case 'no-template':
      return tr("Вершины фигуры заданы координатами, а не размерами (длиной ребра, высотой, радиусом), поэтому менять в ней нечего.");
    case 'no-length':
      return tr("У этой фигуры нет размеров, которые можно изменить.");
    case 'plain-statement':
      return tr("Условие набрано текстом: числа в нём не связаны с чертежом, и заменить их на другие нельзя.");
    case 'literal-points':
      return tr("На чертеже есть точки или тела, заданные числами, а не через размеры фигуры. При других размерах они остались бы на месте, и это была бы другая задача.");
    case 'no-stated-lengths':
      return tr("В условии не названо ни одного размера фигуры, поэтому заменять нечего.");
    case 'answer-independent':
      return tr("Ответ не зависит от размеров фигуры (отношение частей отрезка, параллельность, вид сечения…): другие числа дали бы тот же ответ.");
    case 'scale-only':
      return tr("У фигуры один размер, а искомая величина при изменении размера не меняется (угол, отношение): другие числа дали бы тот же ответ.");
    case 'not-solved':
      return tr("Исходную задачу платформа не решает выбранным способом, поэтому проверить варианты нечем.");
    case 'unrecognised-answer':
      return tr("Платформа не умеет сравнивать ответы этой задачи по сложности, а неравноценные варианты раздавать нельзя.");
    case 'too-few':
      return tr("Равноценных вариантов меньше четырёх. Берутся только размеры, при которых ответ записывается так же, как в исходной задаче, а решение не длиннее и не сложнее.");
    case 'aborted':
      return tr("Подбор прерван.");
  }
}

/** The sentence over the cards: how far the class is covered, and how to hand the variants out. */
export function classVariantsTierText(tier: ClassVariantsTier, found: number, count: number): string {
  switch (tier) {
    case 'class':
      return tr("Найдено вариантов: {{0}}. Каждому ученику достанется свой.", [found]);
    case 'half':
      return tr("Найдено вариантов: {{0}} из {{1}}. Раздавайте их по порядку: одинаковые варианты не окажутся рядом.", [found, count]);
    case 'pairs':
      return tr("Найдено вариантов: {{0}}. Раздавайте их по порядку: соседние парты получат разные варианты.", [found]);
  }
}
