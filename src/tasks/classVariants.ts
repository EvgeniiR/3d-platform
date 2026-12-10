import { variantArgumentProgress } from '../app/classVariantDocument';
import { sceneCommonGivens } from '../app/document';
import {
  captureArgument,
  prepareArgumentSeries,
  instantiateSeriesArgument,
  reconstructArgument,
  recheckArgument,
  createArgumentOperation,
  type ArgumentSeries,
  type ArgumentOperation,
  type ArgumentPublication,
  type ArgumentUsage,
  type ArgumentFailure,
} from '../solve/argumentSelection';
import { argumentIntentIdentity } from '../solve/argumentSelection/codec';
import type { StoredArgumentIntent } from '../solve/argumentSelection/types';
import { immutable } from '../solve/claim/identity';
import { applyMeasureScale } from '../solve/dimensions';
import type { Solution } from '../solve/types';
import type { ClassVariantsPreservation } from '../app/classVariantsTypes';
import { appLocale } from '../i18n/locale';
/**
 * Problem variants: other numbers for the task that is open on the board, as many variants as the teacher asks for.
 *
 * A variant of a document is the same document with other values of the figure's lengths. The
 * figure comes from a template, so changing a length is `rebuildFromTemplate(…, { keepWork })`: the
 * points built on the figure follow, the task fields keep their points, and the statement — whose
 * numbers are live references to the template's parameters — says the new numbers. The engine stores
 * no computed proof: the same document and selected argument with the same count give the same set (no randomness, no dependence on the
 * interface language). A new series retains the original's complete selected theorem/binding argument and
 * freshly reconstructs, checks and publishes it for each numeric candidate. The set stores original/candidate
 * semantic choices, never a proof or authority; opening a candidate freshly checks that choice again. Existing
 * sets without this preservation profile keep their declared automatic-solution validation until regeneration.
 *
 * Automatic generation covers eligible template tasks; selected-argument series cover the admitted
 * point-to-plane distance and solid-volume binding profile. An unsupported pinned choice refuses preservation. The input is
 * the board's state (`AppState`) or anything with the same task fields (`ClassVariantsTask`).
 *
 * ## API for the dialog
 *
 *  - `classVariantsEligibility(task)` — cheap and synchronous (a few template rebuilds): whether the
 *    task can have variants at all, and a stable refusal code when it cannot. `manualNumbers` reports
 *    digits typed by hand into the statement, which no variant changes: warn about them.
 *  - `classVariantsLengths(task)` — the lengths a teacher is asked for when typing a variant of their own: the
 *    template's keys and names, and the values in the document.
 *  - `generateClassVariants(task, { count, signal, onProgress })` — the search itself; asynchronous,
 *    abortable, it yields to the event loop between candidates. Resolves with the variants found (at most
 *    `count`, and fewer when equally hard ones run out: `requested` says how many were asked for), or with a
 *    refusal (`too-few`, or a code of the checks that need the solver). An aborted search resolves with the
 *    code `aborted` and the variants accepted so far (`variants`): the dialog's «stop and take what is found»
 *    keeps them, closing it drops them. `too-few` carries what was found too (fewer than `MIN_VARIANTS`), so
 *    that the teacher can add numbers of their own to it. Every variant says whether it is `strict` or `loose`
 *    (`balance`, below).
 *  - Editing a set: `nextClassVariants(task, { exclude, count, setSize, … })` is the next variants of the very
 *    sequence the search walks, leaving out the lengths in `exclude` (the variants the set holds and those
 *    the teacher removed) — «Replace» asks for one, «Fill up to N» for the rest; `setSize` records the intended
 *    whole-set size; the remaining eligible variants retain the same preference order. `checkTeacherVariant(task,
 *    params, existing)` judges numbers the teacher typed: they may lie outside the generator's profile and
 *    balance, or give an answer another variant of the set has (warnings), never where the figure does not
 *    build, a method the board offers refuses the task (D-069), or the lengths are not positive numbers or are
 *    already in the set (refusals).
 *    `classVariantFromParams(task, params)` re-validates a stored variant (the figure builds and every
 *    method solves it) and gives the variant with its answer back; no balance rule is applied, since the
 *    set may hold the teacher's own. `classVariantsBasis(task)` is a language-free fingerprint of everything
 *    that defines the question except the varied lengths; a stored set is stale when it differs.
 *  - `classVariantsRefusalText(code)`, `variantsCountText(found, requested)`, `variantsFewReasonText()`,
 *    `classVariantCheckText(code, reason)`, `teacherVariantWarningText(warning)` — the sentences for the teacher, in the interface
 *    language at the moment of the call.
 *  - `variantStatementParts(variant)`, `variantStatementText(variant)`, `variantGivens(variant)`,
 *    `solveVariant(variant)` — what a card shows, resolved at display time (a language switch after the
 *    search changes the words, not the variants). The figure of a variant is `variant.task.scene`.
 *
 * ## What counts as an equally hard variant
 *
 * Candidates are values of the template's lengths that the statement states (a length the solver is
 * never told cannot be changed), tried in the order of their closeness to the original numbers. A
 * candidate is kept when all of these hold:
 *  - the profile of the lengths is the original's: lengths that were different keep their order (two
 *    that were equal are a coincidence of numbers and may part), every ratio of two lengths is within a
 *    factor of two of the original ratio, no two lengths are further apart than 6 : 1 unless that pair was
 *    in the original (a box 3 × 4 × 12 does not become 2 × 4 × 16), and whole numbers stay whole. The values
 *    lie between half and two and a half times the original, whole numbers up to 20: the first sweep. A
 *    figure with exactly one stated length has no ratio to keep, so it takes any whole number from 2 to 30,
 *    nearest to the original first. That range is not tied to the original: for an original of 6 it
 *    includes 2, a third of it, and for an original of 4 it includes 30;
 *  - the figure builds, the scene resolves, and the task is solved by the method that is cheapest, by the
 *    freshly reconstructed chosen argument, and by every other method the board offers for the original (D-069: a
 *    variant is never offered for a method that would refuse it);
 *  - the answer has the original's shape (`answerShape`: a rational number, a rational multiple of one
 *    root, a sum of roots, a multiple of π, an inverse trigonometric function of …) and numbers no more
 *    than one digit longer;
 *    That is the loose class, where a whole number and a fraction are both «rational» and `k√m` and
 *    `p√m/q` are both «a multiple of a root»; a candidate whose answer is also of the original's own
 *    class (a whole answer stays whole, a fraction a fraction, a bare root a bare root) is strict;
 *  - the solution has as many steps as the original's (a degenerate special case — a right angle, a
 *    coincident point, a shortened path — has fewer);
 *  - the answer differs from the original's and from every variant already kept;
 *  - the solution of the method of the document is no harder than the original's step by step
 *    (`compareSolutionSteps`, `classVariantSteps.ts`). A box 3 × 4 × 12 has the diagonal `AC₁ = 13`, a box
 *    3 × 4 × 10 has `5√5`: both answers can be «a root», but the second one works with roots from the first
 *    line. Every exact value of a formula line is compared with the value at the same place of the original: a
 *    rational one may not become irrational (a root, π), and its numbers may be at most one digit longer.
 *    A whole number that becomes a fraction and `k√m` that becomes `p√m/q` are effects of an odd number and
 *    are allowed. A line that cannot be aligned or read is not judged; `stats` counts them.
 *
 * The search runs until it has `count` strict variants or the candidates run out. The set takes strict
 * variants first, followed by other eligible variants until the requested count. Each group keeps its
 * acceptance order. A difference in the finer answer form does not discard an otherwise equally hard
 * candidate; its card names the difference. Completed smaller sets are prefixes of completed larger sets.
 *
 * When the first sweep ends before `count` strict variants are found, a figure of several lengths gets a
 * second sweep after it: whole numbers up to 30, values up to three times the original, the same ratio and
 * aspect bounds, in the same order of closeness. It is what finds variants of an original whose sides are a
 * Pythagorean set (a box 3 × 4 × 12, whose diagonal is 13, has 4 × 6 × 12 and 6 × 10 × 15 with a whole diagonal
 * of their own), and its cost is bounded by counts and not by a clock — at most 400 candidates and 30 solves by
 * the method of the document — so that the set does not depend on the speed of the machine. The sweeps
 * make one sequence: the set for a smaller count is the front of the set for a larger one.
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
import type { AnswerDefinitions } from '../solve/answerDefinitions';
import { storedStatement, type StatementState } from '../app/document';
import type { AppState } from '../app/store';
import { PLAIN_SCALE, dimensionalPlain, measuredLabel } from '../math/dimension';
import { decimalLabel } from '../i18n/numbers';
import { radIsSimpleRational } from '../math/format';
import { tryParseExact } from '../math/parse';
import { radEq, radToNumber } from '../math/rad';
import { mapBodyRefs } from '../model/bodies';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { rebuildFromTemplate, sceneFromTemplate } from '../model/sceneTemplate';
import { activeParams, getTemplate, parameterSentenceLabel, resolveTemplateDimensions } from '../model/templates';
import { presentTemplate } from '../model/templatePresentation';
import { templateNativeSlots } from '../model/templateNativeSlots';
import type { PointDef, Scene, SceneBody } from '../model/types';
import { answerShape, type AnswerShape } from '../solve/answerShape';
import { answerFollowsScale } from '../solve/dimensions';
import { getMethodOptions } from '../solve/methods';

import { answerKey, slotIds, targetObjectOf, type SolutionMethod, type TaskKind, type SolveInput } from '../solve/types';
import { compareSolutionSteps, type StepLines } from './classVariantSteps';
import { statementParts, statementText, type StatementPart } from './statement';
import { solveTaskWith, taskSolveInput } from './taskSolveInput';

/** The part of a document that decides the question; the board's `AppState` has all of it. */
export type ClassVariantsTask = Pick<
  AppState,
  'scene' | 'scale' | 'taskKind' | 'solidMeasure' | 'slots' | 'solutionMethod' | 'solutionRoute'
> & {
  statement: StatementState;
  /** Live document ownership only; never persisted as mathematical intent. */
  documentToken?: string;
  /** Current deliberately selected ordinary argument; never an optimizer cache. */
  argument?: StoredArgumentIntent;
  /** A stored set fixes its original choices across later worker commands. */
  preservation?: ClassVariantsPreservation;
  /** Only existing legacy sets keep automatic-solution validation. */
  legacyVariants?: true;
};

/** The fewest variants that make a set: a single one is the task itself with other numbers, not a choice between variants. */
export const MIN_VARIANTS = 2;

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
  | 'authored-givens'
  /** A linked statement still names an unavailable object or withdrawn given. */
  | 'statement-incomplete'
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
  /** Fewer than `MIN_VARIANTS` equally hard variants exist. */
  | 'too-few'
  | 'argument-unsupported'
  | 'argument-stale'
  | 'argument-invalid'
  | 'argument-inconclusive'
  | 'argument-capacity';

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
  dimensionPower: 1 | 2 | 3;
}

interface Plan {
  templateId: string;
  /** Current mathematical labels; presentation data only, never persisted. */
  labels: Record<string, string>;
  sentenceLabels: Record<string, string>;
  /** Every parameter of the template, as the document holds it. */
  base: Record<string, string>;
  /** The lengths that vary, one group each. */
  groups: Group[];
  /** Every length of the template in its order, with its group (or -1: held as written) and original value. */
  profile: { key: string; group: number; original: number; dimensionPower: 1 | 2 | 3 }[];
  manualNumbers: boolean;
  /** Inverse givens keep the proportions of the actual derived lengths, never compare volume with length. */
  derivedProfile?: Record<string, number>;
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : inner,
  );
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
  const definition = template ? getTemplate(template.id) : undefined;
  if (!template || !definition) return false;
  const fresh = sceneFromTemplate(template.id, template.params);
  const slots = templateNativeSlots(definition, scene);
  if (!fresh.ok || !slots?.complete) return false;
  const idOf = new Map<string, string>();
  const nativePointIds = new Set<string>();
  for (const [index, anchor] of fresh.scene.points.entries()) {
    const point = slots.points[index];
    if (!point || point.role !== anchor.role || !sameDefinition(point.def, anchor.def)) return false;
    idOf.set(anchor.id, point.id);
    nativePointIds.add(point.id);
  }
  if (scene.points.some((point) => !nativePointIds.has(point.id) && point.def.kind === 'coords')) return false;
  const nativeBodyIds = new Set<string>();
  const essence = (body: SceneBody) => stableJson({ ...body, id: undefined, color: undefined, bold: undefined, hidden: undefined });
  for (const [index, body] of fresh.scene.bodies.entries()) {
    const actual = slots.bodies[index];
    if (!actual || essence(mapBodyRefs(body, (ref) => idOf.get(ref) ?? ref)) !== essence(actual)) return false;
    nativeBodyIds.add(actual.id);
  }
  return !scene.bodies.some((body) => !nativeBodyIds.has(body.id) && body.radius.kind === 'expr');
}

type PlanOutcome = { ok: true; plan: Plan } | { ok: false; code: ClassVariantsRefusal };

const statementFaceCache = new WeakMap<Scene, readonly (readonly string[])[]>();

/** Only a face reference needs the hull to decide whether its named face still exists. */
function statementFaces(task: ClassVariantsTask): readonly (readonly string[])[] | undefined {
  if (task.statement.mode !== 'scene' || !task.statement.nodes.some((node) => node.kind === 'reference' && node.reference.kind === 'face'))
    return undefined;
  const cached = statementFaceCache.get(task.scene);
  if (cached) return cached;
  const faces = computeFigure(task.scene, resolveScene(task.scene)).faces.map((face) => face.ids);
  statementFaceCache.set(task.scene, faces);
  return faces;
}

/**
 * The lengths of the template that the statement states, and the profile of every length. A length the solver
 * is not told is not a number of the task: it is held as written. Direct parameter references state the length;
 * indirect givens ask the resolved statement, because a round body states its radius through its body reference.
 */
function statedLengths(
  task: ClassVariantsTask,
  templateId: string,
  lengthKeys: readonly string[],
  base: Record<string, string>,
): { varied: { key: string; value: Frac }[]; profile: Plan['profile'] } {
  const before = statementText(task);
  const varied: { key: string; value: Frac }[] = [];
  const profile: Plan['profile'] = [];
  for (const key of lengthKeys) {
    const value = positiveRational(base[key]);
    // A direct reference states the length even when doubling it would violate a triangle
    // inequality. Indirect givens (a round body's own description) still ask the rendered
    // statement, trying both directions rather than assuming the larger value builds.
    let stated =
      value !== null &&
      task.statement.mode === 'scene' &&
      task.statement.nodes.some((node) => node.kind === 'reference' && node.reference.kind === 'parameter' && node.reference.key === key);
    if (value && !stated) {
      for (const changed of [frac(value.n * 2, value.d), frac(value.n, value.d * 2)]) {
        const rebuilt = rebuildFromTemplate(task.scene, templateId, { ...base, [key]: fracText(changed) }, { keepWork: true });
        if (rebuilt.ok && statementText({ ...task, scene: rebuilt.rebuilt.scene }) !== before) {
          stated = true;
          break;
        }
      }
    }
    if (value && stated) varied.push({ key, value });
    const definition = getTemplate(templateId)?.params.find((param) => param.key === key);
    profile.push({
      key,
      group: -1,
      original: value ? fracValue(value) : (numberOf(base[key]) ?? 1),
      dimensionPower: definition?.kind === 'expr' ? (definition.dimensionPower ?? 1) : 1,
    });
  }
  return { varied, profile };
}

/** The structure of the task as the generator reads it, or the first reason it cannot be varied. */
function planOf(task: ClassVariantsTask): PlanOutcome {
  const state = task.scene.template;
  const template = state ? getTemplate(state.id) : undefined;
  if (!state || !template) return { ok: false, code: 'no-template' };
  const parameters = activeParams(template, state.params);
  const lengths = parameters.filter((param) => param.kind === 'expr');
  if (lengths.length === 0) return { ok: false, code: 'no-length' };
  if (task.statement.mode === 'plain') return { ok: false, code: 'plain-statement' };
  if (sceneCommonGivens(task.statement) !== undefined) return { ok: false, code: 'authored-givens' };
  if (!followsTemplate(task.scene)) return { ok: false, code: 'literal-points' };
  if (statementParts(task, statementFaces(task)).some((part) => part.kind === 'reference' && part.broken))
    return { ok: false, code: 'statement-incomplete' };

  const base = Object.fromEntries(parameters.map((param) => [param.key, state.params[param.key] ?? param.default]));
  const { varied, profile } = statedLengths(
    task,
    state.id,
    lengths.map((length) => length.key),
    base,
  );
  if (varied.length === 0) return { ok: false, code: 'no-stated-lengths' };

  // Two parameters that happen to hold the same number are a coincidence of the numbers, not a property of the figure.
  const groups: Group[] = varied.map(({ key, value }) => {
    const definition = lengths.find((param) => param.key === key)!;
    return { keys: [key], original: value, dimensionPower: definition.dimensionPower ?? 1 };
  });
  for (const entry of profile) entry.group = groups.findIndex((group) => group.keys.includes(entry.key));

  const manualNumbers =
    task.statement.nodes.some((node) => node.kind === 'text' && /[0-9]/.test(node.text)) ||
    (task.statement.parts?.some(
      (part) => (part.kind === 'prompt' && /[0-9]/.test(part.text)) || (part.kind === 'solve' && /[0-9]/.test(part.given ?? '')),
    ) ??
      false);
  const presented = presentTemplate(template, task.scene).params;
  const labels = Object.fromEntries(presented.map((param) => [param.key, param.label]));
  const sentenceLabels = Object.fromEntries(presented.map((param) => [param.key, parameterSentenceLabel(param)]));
  let derivedProfile: Record<string, number> | undefined;
  if (groups.some((group) => group.dimensionPower > 1)) {
    try {
      const lengthKeys = new Set(
        template.params
          .filter((parameter) => parameter.kind === 'expr' && (parameter.dimensionPower ?? 1) === 1)
          .map((parameter) => parameter.key),
      );
      derivedProfile = Object.fromEntries(
        Object.entries(resolveTemplateDimensions(state.id, base))
          .filter(([key]) => lengthKeys.has(key))
          .map(([key, value]) => [key, radToNumber(value)]),
      );
    } catch {
      return { ok: false, code: 'literal-points' };
    }
  }
  return {
    ok: true,
    plan: {
      templateId: state.id,
      labels,
      sentenceLabels,
      base,
      groups,
      profile,
      manualNumbers,
      ...(derivedProfile ? { derivedProfile } : {}),
    },
  };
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

/** A length the generator varies, as the teacher is asked for it when typing a variant of their own. */
export interface ClassVariantsLength {
  /** The template's key of the parameter: the key of `params` in `checkTeacherVariant`. */
  key: string;
  /** The template's own name of the length, the same one `variantGivens` labels a given with. */
  label: string;
  /** The value in the document, as written. */
  original: string;
  dimensionPower?: 1 | 2 | 3;
  inputLabel?: string;
}

/** The lengths a teacher types for a variant of their own, in the template's order; empty for a task that cannot have variants. */
export function classVariantsLengths(task: ClassVariantsTask): ClassVariantsLength[] {
  const planned = planOf(task);
  const template = getTemplate(task.scene.template?.id ?? '');
  if (!planned.ok || !template) return [];
  return planned.plan.groups
    .flatMap((group) => group.keys)
    .map((key) => ({
      key,
      label: planned.plan.labels[key] ?? key,
      original: planned.plan.base[key],
      dimensionPower: planned.plan.groups.find((group) => group.keys.includes(key))!.dimensionPower,
      inputLabel: measuredLabel(
        planned.plan.labels[key] ?? key,
        task.scale,
        planned.plan.groups.find((group) => group.keys.includes(key))!.dimensionPower,
      ),
    }));
}

// ---------------------------------------------------------------------------------------------
// Candidates
// ---------------------------------------------------------------------------------------------

/** The ratio of two lengths may move by this factor from the original ratio, either way. */
const SPREAD = 2;
/**
 * No two lengths of the figure are further apart than this, unless that pair already was in the original: a
 * box 2 × 4 × 16 is a matchbox, not the 3 × 4 × 12 it was made from.
 */
const ASPECT_CAP = 6;
/** A figure with one stated length has no ratio to keep: any whole number in this range, 2 up to 30. */
const SINGLE_LENGTH_RANGE = { low: 2, high: 30 };
/** Digits beyond which a number of an answer is not read at a glance — `radIsReadable`'s four. */
const READABLE_DIGITS = 4;
const EPSILON = 1e-9;

/**
 * How far from the original a sweep looks. The first sweep stays near the original: up to two and a half
 * times its values, whole numbers up to 20, the 24 nearest values of a length. The second sweep is for a figure
 * whose first one did not give enough variants of the original's own kind (a Pythagorean original, whose
 * integer sides few other lengths reproduce): up to three times the values, whole numbers up to 30.
 */
interface Sweep {
  growth: number;
  integerCeiling: number;
  valuesPerGroup: number;
}

const FIRST_SWEEP: Sweep = { growth: 2.5, integerCeiling: 20, valuesPerGroup: 24 };
const SECOND_SWEEP: Sweep = { growth: 3, integerCeiling: 30, valuesPerGroup: 40 };
/**
 * The second sweep tries at most this many candidates, nearest to the original first. A count and not a clock, so
 * that the set does not depend on the speed of the machine.
 */
const SECOND_SWEEP_LIMIT = 400;
/**
 * The second sweep also stops after this many candidates that needed the method of the document on top of the
 * cheap one — a count of solves and not a clock, for the same reason. Some methods (the traces of a section) cost
 * a tenth of a second a candidate, and a wider search for them would run for a minute.
 */
const SECOND_SWEEP_SOLVES = 30;

interface Candidate {
  values: Frac[];
  distance: number;
  /** The lengths as `lengthsKey` writes them. */
  key: string;
}

/** The numerators a length may take, for a sweep: from half the original up to `growth` times it. */
function rangeOf(original: Frac, single: boolean, sweep: Sweep, power = 1): { low: number; high: number; unrestricted: boolean } {
  if (power > 1) {
    const root = Math.round(fracValue(original) ** (1 / power));
    if (single && root ** power === fracValue(original) && root <= SINGLE_LENGTH_RANGE.high)
      return {
        low: SINGLE_LENGTH_RANGE.low ** power * original.d,
        high: SINGLE_LENGTH_RANGE.high ** power * original.d,
        unrestricted: true,
      };
    return {
      low: Math.max(1, Math.ceil(original.n / SPREAD ** power)),
      high: Math.min(Math.floor(original.n * sweep.growth ** power), Math.max(sweep.integerCeiling ** power * original.d, original.n)),
      unrestricted: false,
    };
  }
  if (single && original.d === 1 && original.n <= SINGLE_LENGTH_RANGE.high) return { ...SINGLE_LENGTH_RANGE, unrestricted: true };
  const low = Math.max(1, Math.ceil(original.n / SPREAD));
  const high =
    original.d === 1
      ? Math.min(Math.floor(original.n * sweep.growth), Math.max(sweep.integerCeiling, original.n))
      : Math.floor(original.n * sweep.growth);
  return { low, high, unrestricted: false };
}

function valuesOf(original: Frac, single: boolean, sweep: Sweep): Frac[] {
  const { low, high, unrestricted } = rangeOf(original, single, sweep);
  const values: Frac[] = [];
  for (let numerator = low; numerator <= high; numerator += 1) values.push(frac(numerator, original.d));
  const near = (f: Frac) => Math.abs(Math.log(fracValue(f) / fracValue(original)));
  return values
    .sort((a, b) => near(a) - near(b) || fracValue(a) - fracValue(b))
    .slice(0, unrestricted ? values.length : sweep.valuesPerGroup);
}

/** Numeric givens scale with their dimension: a volume changes by the cube of a length factor. */
function quantityValues(group: Group, single: boolean, sweep: Sweep): Frac[] {
  const power = group.dimensionPower;
  if (power === 1) return valuesOf(group.original, single, sweep);
  const n = Math.round(group.original.n ** (1 / power)),
    d = Math.round(group.original.d ** (1 / power));
  const root = n ** power === group.original.n && d ** power === group.original.d ? frac(n, d) : null;
  const values = root
    ? valuesOf(root, single, sweep).map((value) => frac(value.n ** power, value.d ** power))
    : [
        [1, 2],
        [2, 3],
        [3, 4],
        [4, 5],
        [1, 1],
        [5, 4],
        [4, 3],
        [3, 2],
        [2, 1],
        [3, 1],
      ].map(([n, d]) => frac(group.original.n * n ** power, group.original.d * d ** power));
  const { low, high } = rangeOf(group.original, single, sweep, power);
  return values.filter(
    (value) =>
      Number.isSafeInteger(value.n) &&
      Number.isSafeInteger(value.d) &&
      (group.original.d !== 1 || value.d === 1) &&
      fracValue(value) * group.original.d >= low &&
      fracValue(value) * group.original.d <= high,
  );
}

function compareValues(a: readonly Frac[], b: readonly Frac[]): number {
  for (let index = 0; index < a.length; index += 1) {
    const difference = fracValue(a[index]) - fracValue(b[index]);
    if (Math.abs(difference) > EPSILON) return difference;
  }
  return 0;
}

type ProfileEntry = Plan['profile'][number];

/**
 * Whether two lengths, with these values, keep the original's profile: the order of lengths that were different
 * stays, their ratio is within `SPREAD` of the original ratio, and it is not above `ASPECT_CAP` unless the
 * original ratio was.
 */
function pairAllowed(a: ProfileEntry, va: number, b: ProfileEntry, vb: number): boolean {
  const order = Math.sign(a.original - b.original);
  if (order !== 0 && order !== (Math.abs(va - vb) < EPSILON ? 0 : Math.sign(va - vb))) return false;
  const shift = va / vb / (a.original / b.original);
  if (shift > SPREAD + EPSILON || shift < 1 / SPREAD - EPSILON) return false;
  const spread = (x: number, y: number) => Math.max(x / y, y / x);
  return spread(va, vb) <= Math.max(ASPECT_CAP, spread(a.original, b.original)) + EPSILON;
}

/** The profile over every pair of lengths whose values are known (`null`: not chosen yet). */
function profileHolds(plan: Plan, valueOf: (entry: ProfileEntry) => number | null): boolean {
  for (let i = 0; i < plan.profile.length; i += 1) {
    const a = plan.profile[i];
    const va = valueOf(a);
    if (va === null) continue;
    for (let j = i + 1; j < plan.profile.length; j += 1) {
      const b = plan.profile[j];
      const vb = valueOf(b);
      // Two lengths of one group move together: their ratio is the original's.
      if (vb === null || a.dimensionPower !== b.dimensionPower || (a.group >= 0 && a.group === b.group)) continue;
      if (!pairAllowed(a, va, b, vb)) return false;
    }
  }
  return true;
}

/** Geometric proportions use the lengths resolved from volume, with exact reconstruction before numeric ranking. */
function derivedProfileHolds(plan: Plan, params: Record<string, string>): boolean {
  if (!plan.derivedProfile) return true;
  try {
    const dimensions = resolveTemplateDimensions(plan.templateId, params);
    const entries = Object.entries(plan.derivedProfile);
    for (let i = 0; i < entries.length; i++)
      for (let j = i + 1; j < entries.length; j++) {
        const [a, originalA] = entries[i],
          [b, originalB] = entries[j];
        if (!dimensions[a] || !dimensions[b]) return false;
        if (
          !pairAllowed(
            { key: a, group: -1, original: originalA, dimensionPower: 1 },
            radToNumber(dimensions[a]),
            { key: b, group: -1, original: originalB, dimensionPower: 1 },
            radToNumber(dimensions[b]),
          )
        )
          return false;
      }
    return true;
  } catch {
    return false;
  }
}

/** The lengths of a candidate or of a variant as one string, in the order of the groups: its identity within a task. */
function lengthsKey(plan: Plan, params: Record<string, string>): string {
  return plan.groups
    .flatMap((group) => group.keys)
    .map((key) => {
      const value = positiveRational(params[key] ?? '');
      return value ? fracText(value) : `?${params[key]}`;
    })
    .join('|');
}

/**
 * Every assignment of values to the groups that keeps the original's profile, nearest to the original
 * first, leaving out the original itself and the assignments of `skip`. The profile: see `pairAllowed`; whole
 * numbers stay whole and values lie in the range of the sweep.
 */
function enumerateCandidates(plan: Plan, sweep: Sweep, skip: ReadonlySet<string>): Candidate[] {
  const choices = plan.groups.map((group) => quantityValues(group, plan.groups.length === 1, sweep));
  const result: Candidate[] = [];
  const chosen: Frac[] = [];
  const valueOf = (entry: ProfileEntry): number | null => {
    if (entry.group < 0) return entry.original;
    return entry.group < chosen.length ? fracValue(chosen[entry.group]) : null;
  };
  const walk = (depth: number): void => {
    if (depth === choices.length) {
      if (!derivedProfileHolds(plan, paramsFor(plan, chosen))) return;
      const same = chosen.every((value, index) => value.n === plan.groups[index].original.n && value.d === plan.groups[index].original.d);
      const key = chosen.map(fracText).join('|');
      if (!same && !skip.has(key)) {
        const distance = chosen.reduce(
          (sum, value, index) =>
            sum + Math.abs(Math.log(fracValue(value) / fracValue(plan.groups[index].original))) / plan.groups[index].dimensionPower,
          0,
        );
        result.push({ values: [...chosen], distance, key });
      }
      return;
    }
    for (const value of choices[depth]) {
      chosen.push(value);
      if (profileHolds(plan, valueOf)) walk(depth + 1);
      chosen.pop();
    }
  };
  walk(0);
  return result.sort((a, b) => (Math.abs(a.distance - b.distance) > EPSILON ? a.distance - b.distance : compareValues(a.values, b.values)));
}

/** Whether these values are within what the generator would try in its widest sweep. */
function withinProfile(plan: Plan, values: readonly Frac[]): boolean {
  const single = plan.groups.length === 1;
  const inRange = plan.groups.every((group, index) => {
    const { low, high } = rangeOf(group.original, single, SECOND_SWEEP, group.dimensionPower);
    const scaled = fracValue(values[index]) * group.original.d;
    return scaled >= low - EPSILON && scaled <= high + EPSILON && (group.original.d !== 1 || values[index].d === 1);
  });
  return (
    inRange &&
    profileHolds(plan, (entry) => (entry.group < 0 ? entry.original : fracValue(values[entry.group]))) &&
    derivedProfileHolds(plan, paramsFor(plan, values))
  );
}

/** The name of a length in the middle of a sentence: «высота», «AB». */
function lengthName(plan: Plan, key: string): string {
  return plan.sentenceLabels[key] ?? key;
}

/** Why `withinProfile` says no, in the order of its checks: the first length or pair that breaks the original's profile. */
function profileProblem(plan: Plan, values: readonly Frac[]): ProfileProblem | null {
  const single = plan.groups.length === 1;
  for (const [index, group] of plan.groups.entries()) {
    const { low, high } = rangeOf(group.original, single, SECOND_SWEEP, group.dimensionPower);
    const scaled = fracValue(values[index]) * group.original.d;
    const length = lengthName(plan, group.keys[0]);
    if (scaled < low - EPSILON || scaled > high + EPSILON) {
      return {
        kind: 'range',
        length,
        value: fracText(values[index]),
        original: fracText(group.original),
        ratio: fracValue(values[index]) / fracValue(group.original),
      };
    }
    if (group.original.d === 1 && values[index].d !== 1)
      return { kind: 'whole', length, value: fracText(values[index]), original: fracText(group.original) };
  }
  const valueOf = (entry: ProfileEntry): number => (entry.group < 0 ? entry.original : fracValue(values[entry.group]));
  const shown = (entry: ProfileEntry): string => (entry.group < 0 ? `${entry.original}` : fracText(values[entry.group]));
  for (let i = 0; i < plan.profile.length; i += 1) {
    const a = plan.profile[i];
    for (let j = i + 1; j < plan.profile.length; j += 1) {
      const b = plan.profile[j];
      if (a.dimensionPower !== b.dimensionPower || (a.group >= 0 && a.group === b.group)) continue;
      const va = valueOf(a);
      const vb = valueOf(b);
      const first = lengthName(plan, a.key);
      const second = lengthName(plan, b.key);
      const order = Math.sign(a.original - b.original);
      const now = Math.abs(va - vb) < EPSILON ? 0 : Math.sign(va - vb);
      if (order !== 0 && order !== now) {
        return {
          kind: 'order',
          first,
          second,
          firstValue: shown(a),
          secondValue: shown(b),
          was: order > 0 ? '>' : '<',
          now: now > 0 ? '>' : now < 0 ? '<' : '=',
        };
      }
      const shift = va / vb / (a.original / b.original);
      if (shift > SPREAD + EPSILON || shift < 1 / SPREAD - EPSILON)
        return { kind: 'ratio', first, second, was: a.original / b.original, now: va / vb };
      const spread = (x: number, y: number) => Math.max(x / y, y / x);
      if (spread(va, vb) > Math.max(ASPECT_CAP, spread(a.original, b.original)) + EPSILON) {
        return { kind: 'aspect', first, second, firstValue: shown(a), secondValue: shown(b) };
      }
    }
  }
  return null;
}

function paramsFor(plan: Plan, values: readonly Frac[]): Record<string, string> {
  const params = { ...plan.base };
  plan.groups.forEach((group, index) => {
    for (const key of group.keys) params[key] = fracText(values[index]);
  });
  return params;
}

/** The values of the stated lengths in `params` (a length it does not name keeps the document's value), or `null` when one is not a positive number. */
function readLengths(plan: Plan, params: Record<string, string>): Frac[] | null {
  const values: Frac[] = [];
  for (const group of plan.groups) {
    const raw = params[group.keys[0]];
    const value = raw === undefined ? group.original : positiveRational(raw.trim());
    if (!value) return null;
    values.push(value);
  }
  return values;
}

// ---------------------------------------------------------------------------------------------
// Solving a candidate
// ---------------------------------------------------------------------------------------------

interface Evaluation {
  solution: Solution;
  publication?: ArgumentPublication;
  key: string;
  definitions?: AnswerDefinitions;
  tex: string;
  text?: string;
  steps: number;
  /** The formula lines of the solution, for the comparison of the steps. */
  stepLines: StepLines[];
  shape: AnswerShape;
}

function evaluate(task: ClassVariantsTask, input: SolveInput, method: SolutionMethod, work?: VariantArgumentWork): Evaluation | null {
  if (work) work.secondarySolves++;
  try {
    const outcome = solveTaskWith(task, input, method, {
      scale: PLAIN_SCALE,
      route: method === task.solutionMethod ? task.solutionRoute : undefined,
    });
    if (!outcome.ok) return null;
    const { solution } = outcome;
    return evaluationOf(solution);
  } catch {
    return null;
  }
}

function evaluationOf(solution: Solution, publication?: ArgumentPublication): Evaluation {
  return {
    solution,
    ...(publication ? { publication } : {}),
    key: answerKey(solution),
    tex: solution.answerTex,
    text: solution.answerText,
    ...(solution.answerDefinitions ? { definitions: solution.answerDefinitions } : {}),
    steps: solution.steps.length,
    stepLines: solution.steps.map((step) => ({ id: step.id, lines: step.lines })),
    shape: answerShape(solution.answerTex, solution.answerText),
  };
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

/** Whether the numbers of a candidate's answer are longer than the original's allow: one digit more, and readable. */
function heightExceeds(original: AnswerShape, candidate: AnswerShape): boolean {
  return candidate.height > Math.min(original.height + 1, Math.max(READABLE_DIGITS, original.height));
}

/** Whether a candidate's answer is as easy as the original's: same shape, numbers at most one digit longer, and readable. */
function sameDifficulty(original: AnswerShape, candidate: AnswerShape): boolean {
  return candidate.kind === original.kind && candidate.kind !== 'unknown' && !heightExceeds(original, candidate);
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
function answerNeverMoves(task: ClassVariantsTask, plan: Plan, method: SolutionMethod, original: Evaluation, context?: Context): boolean {
  const moves: Frac[][] = [];
  for (const factor of PROBE_FACTORS) {
    const scaled = plan.groups.map((group) => frac(group.original.n * factor ** group.dimensionPower, group.original.d));
    if (plan.groups.length > 1) {
      plan.groups.forEach((_, index) => moves.push(plan.groups.map((other, at) => (at === index ? scaled[index] : other.original))));
    }
    moves.push(scaled);
  }
  return moves.every((values) => {
    const probe = withParams(task, plan, paramsFor(plan, values));
    const input = probe && taskSolveInput(probe);
    const answer =
      probe && input
        ? context?.argument && method === context.primary
          ? primaryEvaluation(context, { task: probe, input }, { teacher: true })
          : evaluate(probe, input, method, context?.argument?.work)
        : null;
    return answer !== null && answer.key === original.key;
  });
}

/** What every check of a candidate is measured against: the original task, solved. */
interface Context {
  task: ClassVariantsTask;
  plan: Plan;
  /** The method that decides most candidates alone: the coordinate one when the board offers it. */
  cheap: SolutionMethod;
  /** The method of the document; it fixes the answer and the length of the solution. */
  primary: SolutionMethod;
  /** Every other method the board offers for the original. */
  others: SolutionMethod[];
  originalCheap: Evaluation;
  originalPrimary: Evaluation;
  argument?: { series: ArgumentSeries; operation: ArgumentOperation; original: ArgumentPublication; work: VariantArgumentWork };
  stopped?: ClassVariantsRefusal;
  lastArgumentFailure?: ClassVariantsRefusal;
}

type Prepared = { ok: true; context: Context } | { ok: false; code: ClassVariantsRefusal; work?: VariantArgumentWork };

/**
 * Plans the task and solves the original. With `probe`, the answer is also checked for dependence on the lengths
 * (a few more solves): the search and the teacher's own variants need it, the opening of a stored one does not.
 */
export interface VariantArgumentWork {
  originalSolves: number;
  originalMethodDiscoveries: number;
  primaryReconstructions: number;
  /** Every ordinary evaluate call outside the retained primary, including cheap probes and the original.
   * Method discovery is reported separately because its registry owns its own ordinary checks. */
  secondarySolves: number;
  notApplicable: number;
  failures: Record<string, number>;
  usage?: ArgumentUsage;
}
/** An owned immutable original and one accounting operation for an entire worker command. */
export interface ClassVariantCommandContext {
  readonly task: ClassVariantsTask;
}
const commands = new WeakMap<
  ClassVariantCommandContext,
  {
    original: ClassVariantsTask;
    prepared?: Prepared;
    probed: boolean;
    operation: ArgumentOperation;
    work: VariantArgumentWork;
    locale: string;
  }
>();
export function createClassVariantCommand(task: ClassVariantsTask, signal?: AbortSignal): ClassVariantCommandContext {
  const owned = immutable({
    scene: task.scene,
    scale: task.scale,
    taskKind: task.taskKind,
    ...(task.solidMeasure ? { solidMeasure: task.solidMeasure } : {}),
    slots: task.slots,
    solutionMethod: task.solutionMethod,
    solutionRoute: task.solutionRoute,
    statement: task.statement,
    documentToken: task.documentToken,
    ...(task.argument ? { argument: task.argument } : {}),
    ...(task.preservation ? { preservation: task.preservation } : {}),
    ...(task.legacyVariants ? { legacyVariants: true as const } : {}),
  });
  const command = Object.freeze({ task: owned });
  const locale = appLocale();
  commands.set(command, {
    original: task,
    probed: false,
    locale,
    operation: createArgumentOperation({ cancelled: () => Boolean(signal?.aborted || appLocale() !== locale) }),
    work: {
      originalSolves: 0,
      originalMethodDiscoveries: 0,
      primaryReconstructions: 0,
      secondarySolves: 0,
      notApplicable: 0,
      failures: {},
    },
  });
  return command;
}
/** Actual command work; a failed or partial command never reports virtual search savings. */
export function classVariantCommandWork(command: ClassVariantCommandContext): VariantArgumentWork {
  const state = commands.get(command);
  if (!state) throw Error('Unknown class variant command');
  return { ...state.work, failures: { ...state.work.failures }, usage: state.operation.usage() };
}

function argumentRefusal(status: ArgumentFailure['status']): ClassVariantsRefusal {
  return status === 'capacity'
    ? 'argument-capacity'
    : status === 'inconclusive'
      ? 'argument-inconclusive'
      : status === 'stale'
        ? 'argument-stale'
        : status === 'unsupported'
          ? 'argument-unsupported'
          : 'argument-invalid';
}
function prepare(task: ClassVariantsTask, probe: boolean, command = createClassVariantCommand(task)): Prepared {
  const owned = commands.get(command);
  if (!owned || owned.original !== task || owned.locale !== appLocale()) throw Error('Stale class variant command');
  owned.prepared ??= prepareFresh(command.task, false, owned.operation, owned.work);
  if (!owned.prepared.ok) return { ...owned.prepared, work: classVariantCommandWork(command) };
  if (probe && !owned.probed) {
    owned.probed = true;
    const { context } = owned.prepared;
    if (answerNeverMoves(context.task, context.plan, context.cheap, context.originalCheap, context)) {
      owned.prepared = { ok: false, code: singleScale(context.plan) ? 'scale-only' : 'answer-independent' };
      return owned.prepared;
    }
    if (context.stopped) return { ok: false, code: context.stopped, work: classVariantCommandWork(command) };
  }
  return owned.prepared;
}
function prepareFresh(task: ClassVariantsTask, probe: boolean, operation: ArgumentOperation, work: VariantArgumentWork): Prepared {
  const planned = planOf(task);
  if (!planned.ok) return planned;
  const { plan } = planned;
  const structural = structuralRefusal(task, plan);
  if (structural) return { ok: false, code: structural };

  const originalInput = taskSolveInput(task);
  if (!originalInput) return { ok: false, code: 'not-solved' };
  const primary = task.solutionMethod;
  let selected: ArgumentPublication | undefined;
  let series: ArgumentSeries | undefined;
  const admitted = task.taskKind === 'distance-point-plane' || task.taskKind === 'solid-volume';
  if (!admitted && (task.argument || task.preservation)) return { ok: false, code: 'argument-unsupported' };
  // Families outside reconstruction retain the established automatic policy when no choice is pinned.
  if (!task.legacyVariants && (task.taskKind === 'distance-point-plane' || task.taskKind === 'solid-volume')) {
    const input = { ...originalInput, method: primary, route: task.solutionRoute, scale: PLAIN_SCALE };
    let intent = task.preservation?.original ?? task.argument;
    const pinned = Boolean(intent);
    if (!intent) {
      work.originalSolves++;
      const solved = solveTaskWith(task, originalInput, primary, { scale: PLAIN_SCALE, route: task.solutionRoute });
      const captured = captureArgument(task.taskKind, input, solved, operation);
      if (captured.status === 'ready') intent = captured.intent;
      else if (captured.status !== 'unsupported') return { ok: false, code: argumentRefusal(captured.status) };
    }
    if (intent) {
      const prepared = prepareArgumentSeries(task.taskKind, input, intent, operation);
      if (prepared.status === 'ready') {
        selected = prepared.original;
        series = prepared.series;
      } else if (pinned || prepared.status !== 'unsupported') return { ok: false, code: argumentRefusal(prepared.status) };
    }
  }
  if (selected) work.originalMethodDiscoveries++;
  const available = getMethodOptions(
    task.taskKind,
    originalInput,
    selected ? { method: primary, outcome: { ok: true, solution: selected.solution, diagnostics: selected.diagnostics } } : undefined,
  )
    .filter((option) => option.available)
    .map((option) => option.method);
  if (!available.includes(primary)) return { ok: false, code: 'not-solved' };
  // The cheap method decides most candidates alone; the primary one fixes the answer and the length of the solution.
  const cheap: SolutionMethod = available.includes('coordinate') ? 'coordinate' : primary;
  const others = available.filter((method) => method !== cheap && method !== primary);

  const originalCheap =
    selected && cheap === primary
      ? evaluationOf(selected.solution, selected)
      : evaluate(task, originalInput, cheap, selected ? work : undefined);
  const originalPrimary = selected
    ? evaluationOf(selected.solution, selected)
    : cheap === primary
      ? originalCheap
      : evaluate(task, originalInput, primary);
  if (!originalCheap || !originalPrimary) return { ok: false, code: 'not-solved' };
  if (originalCheap.shape.kind === 'unknown' || originalPrimary.shape.kind === 'unknown') return { ok: false, code: 'unrecognised-answer' };
  if (probe && answerNeverMoves(task, plan, cheap, originalCheap))
    return { ok: false, code: singleScale(plan) ? 'scale-only' : 'answer-independent' };
  return {
    ok: true,
    context: {
      task,
      plan,
      cheap,
      primary,
      others,
      originalCheap,
      originalPrimary,
      ...(selected && series ? { argument: { series, operation, original: selected, work } } : {}),
    },
  };
}

function primaryEvaluation(
  context: Context,
  built: Built,
  options: { stored?: StoredArgumentIntent; teacher?: boolean; stats?: ClassVariantsStats } = {},
): Evaluation | null {
  if (!context.argument) return evaluate(built.task, built.input, context.primary);
  const { operation, series, original, work } = context.argument;
  const kind = original.intent.kind;
  const input = { ...built.input, method: context.primary, route: context.task.solutionRoute, scale: PLAIN_SCALE };
  work.primaryReconstructions++;
  const result = options.stored
    ? reconstructArgument(kind, input, options.stored, operation)
    : options.teacher
      ? recheckArgument(kind, input, original.intent, operation)
      : instantiateSeriesArgument(series, input, (a, b) => compareSolutionSteps(a.steps, b.steps));
  work.usage = operation.usage();
  if ('comparison' in result && result.comparison && options.stats) {
    options.stats.stepValuesCompared += result.comparison.compared;
    options.stats.stepValuesSkipped += result.comparison.skipped;
    if (result.comparison.heavier) options.stats.rejectedByStepGate++;
  }
  if (result.status !== 'published') {
    context.lastArgumentFailure = result.status === 'not-applicable' ? 'argument-invalid' : argumentRefusal(result.status);
    work.failures[result.reason] = (work.failures[result.reason] ?? 0) + 1;
    if (result.status === 'not-applicable') work.notApplicable++;
    else if (result.status === 'inconclusive' || result.status === 'capacity') context.stopped = argumentRefusal(result.status);
    return null;
  }
  if (argumentIntentIdentity(result.intent) !== series.argumentIdentity) {
    work.failures['argument-identity'] = (work.failures['argument-identity'] ?? 0) + 1;
    return null;
  }
  context.lastArgumentFailure = undefined;
  return evaluationOf(result.solution, result);
}
function secondaryRefused(context: Context, built: Built): boolean {
  return context.others.some((method) => {
    return evaluate(built.task, built.input, method, context.argument?.work) === null;
  });
}
function preservationOf(context: Context): ClassVariantsPreservation | undefined {
  return context.argument ? { profile: 'selected-argument-series-v1', original: context.argument.original.intent } : undefined;
}

// ---------------------------------------------------------------------------------------------
// The variants
// ---------------------------------------------------------------------------------------------

/**
 * How near a variant is to the original's own kind of answer. `strict`: a whole answer stays whole, a fraction a
 * fraction, a bare root a bare root. `loose`: only the merged class matched («rational», «a multiple of a root»);
 * the set holds such variants only when too few strict ones exist.
 */
type ClassVariantBalance = 'strict' | 'loose';

export interface ClassVariant {
  /** Complete semantic intent only; publication evidence remains command-local. */
  argument?: StoredArgumentIntent;
  seriesArgument?: StoredArgumentIntent;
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
  answerDefinitions?: AnswerDefinitions;
  balance: ClassVariantBalance;
  /**
   * The finer class of the answer (`AnswerShape.fine`) of the variant and of the original, taken from the method
   * that tells them apart: language-free, for `looseAnswerText`.
   */
  answerFine: { variant: string; original: string };
}

interface Built {
  task: ClassVariantsTask;
  input: SolveInput;
}

function buildCandidate(context: Context, params: Record<string, string>): Built | null {
  const task = withParams(context.task, context.plan, params);
  const input = task && taskSolveInput(task);
  return task && input ? { task, input } : null;
}

function balanceOf(context: Context, quick: Evaluation, main: Evaluation): ClassVariantBalance {
  return sameFineClass(context.originalCheap.shape, quick.shape) && sameFineClass(context.originalPrimary.shape, main.shape)
    ? 'strict'
    : 'loose';
}

/** The answer of a task as a card prints it: in the document's quantity, while the checks ran on bare coefficients. */
function writtenAnswer(context: Context, built: Built, main: Evaluation): WarningValue {
  const { task } = context;
  if (main.publication) {
    const solution = applyMeasureScale(main.solution, task.taskKind, task.scale);
    return {
      tex: solution.answerTex,
      ...(solution.answerText !== undefined ? { text: solution.answerText } : {}),
      ...(solution.answerDefinitions ? { definitions: solution.answerDefinitions } : {}),
    };
  }
  const written =
    task.scale.kind === 'plain'
      ? null
      : solveTaskWith(built.task, built.input, context.primary, { scale: task.scale, route: task.solutionRoute });
  const solution = written && written.ok ? written.solution : null;
  const text = solution ? solution.answerText : main.text;
  const definitions = solution ? solution.answerDefinitions : main.definitions;
  return {
    tex: solution ? solution.answerTex : main.tex,
    ...(text !== undefined ? { text } : {}),
    ...(definitions ? { definitions } : {}),
  };
}

/** The variant of a candidate that cleared its checks. */
function makeVariant(context: Context, built: Built, params: Record<string, string>, quick: Evaluation, main: Evaluation): ClassVariant {
  if (main.publication) {
    const current = { ...main.publication, solution: applyMeasureScale(main.solution, context.task.taskKind, context.task.scale) };
    const checked = variantArgumentProgress(built.task, current);
    if (checked.status !== 'ready') {
      context.stopped = checked.reason === 'capacity' ? 'argument-capacity' : 'argument-invalid';
      throw new Error(context.stopped);
    }
  }
  const { plan } = context;
  const answer = writtenAnswer(context, built, main);
  const answerText = answer.text;
  // Where the finer classes differ, that is what the teacher is told: the method of the document first.
  const primaryDiffers = !sameFineClass(context.originalPrimary.shape, main.shape);
  const answerFine =
    primaryDiffers || sameFineClass(context.originalCheap.shape, quick.shape)
      ? { variant: main.shape.fine, original: context.originalPrimary.shape.fine }
      : { variant: quick.shape.fine, original: context.originalCheap.shape.fine };
  const lengths: Record<string, string> = {};
  for (const group of plan.groups) for (const key of group.keys) lengths[key] = params[key];
  return {
    number: 0,
    params,
    lengths,
    task: main.publication ? { ...built.task, argument: main.publication.intent } : built.task,
    ...(main.publication ? { argument: main.publication.intent, seriesArgument: context.argument!.original.intent } : {}),
    answerTex: answer.tex,
    ...(answerText !== undefined ? { answerText } : {}),
    ...(answer.definitions ? { answerDefinitions: answer.definitions } : {}),
    balance: balanceOf(context, quick, main),
    answerFine,
  };
}

// ---------------------------------------------------------------------------------------------
// The search
// ---------------------------------------------------------------------------------------------

/** What the search looked at and what it dropped, for diagnostics and for the tests. */
interface ClassVariantsStats {
  argument?: VariantArgumentWork;
  /** Candidates that cleared every check before the comparison of the solution's steps and were dropped by it. */
  rejectedByStepGate: number;
  /** Values of the steps read on both sides and compared, over all candidates that reached the gate. */
  stepValuesCompared: number;
  /** Values and lines the gate could not align or read: not looked at, never a reason to reject. */
  stepValuesSkipped: number;
  /** Candidates tried by the second, wider sweep. */
  secondSweepTried: number;
}

const noStats = (work?: VariantArgumentWork): ClassVariantsStats => ({
  rejectedByStepGate: 0,
  stepValuesCompared: 0,
  stepValuesSkipped: 0,
  secondSweepTried: 0,
  ...(work ? { argument: work } : {}),
});
const snapshotStats = (stats: ClassVariantsStats): ClassVariantsStats => ({
  ...stats,
  ...(stats.argument ? { argument: { ...stats.argument, failures: { ...stats.argument.failures } } } : {}),
});

export type ClassVariantsResult =
  | {
      ok: true;
      variants: ClassVariant[];
      preservation?: ClassVariantsPreservation;
      /** How many variants were asked for; `variants` is shorter when equally hard ones ran out. */
      requested: number;
      /** Candidates examined. */
      tried: number;
      stats: ClassVariantsStats;
    }
  | {
      ok: false;
      code: ClassVariantsRefusal | 'aborted';
      found: number;
      tried: number;
      stats: ClassVariantsStats;
      /**
       * The checked choices retained when the search stops. A later strict candidate can rank before a loose
       * checkpoint candidate. `too-few` also carries its choices, so the teacher can add numbers of their own.
       */
      variants?: ClassVariant[];
      preservation?: ClassVariantsPreservation;
    };

export interface ClassVariantsProgress {
  accepted: number;
  target: number;
  tried: number;
}

export interface ClassVariantsCheckpoint {
  readonly variants: readonly ClassVariant[];
  readonly target: number;
  readonly tried: number;
  readonly stats: ClassVariantsResult['stats'];
  readonly preservation?: ClassVariantsPreservation;
}

export interface ClassVariantsOptions {
  /** How many different variants to look for. */
  count: number;
  command?: ClassVariantCommandContext;
  /** Closing the dialog aborts the search; the promise then resolves with `code: 'aborted'`. */
  signal?: AbortSignal;
  /**
   * Called at the start, whenever a variant is kept, and whenever the search yields. `tried` only grows;
   * `accepted` is the size of the set that stopping now would give (`chooseSet`); it never decreases.
   * A later strict candidate can precede a loose candidate in the next checked checkpoint.
   */
  onProgress?: (progress: ClassVariantsProgress) => void;
  /** Transport observation at existing report points; only fully validated choices are exposed. */
  onCheckpoint?: (checkpoint: ClassVariantsCheckpoint) => void;
}

export interface NextClassVariantsOptions extends ClassVariantsOptions {
  /**
   * The intended total size of the edited set (`count` is only how many more to find).
   * Eligible choices retain the same preference order independently of the whole-set size.
   */
  setSize: number;
  /**
   * The lengths of variants the set holds already, or that the teacher removed (`ClassVariant.params`; the stated
   * lengths are all that is read): they are not returned again, and their answers are not given to another variant.
   */
  exclude: readonly Record<string, string>[];
}

/** The search gives the event loop a turn this often, in milliseconds, so the page stays responsive. */
const SLICE_MS = 12;

const now = (): number => (typeof performance === 'undefined' ? Date.now() : performance.now());
const macrotask = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

/** A candidate that cleared every check; `excluded`: the caller holds it already, it still takes part in the sequence. */
interface Accepted {
  variant: ClassVariant;
  excluded: boolean;
}

const isStrict = (entry: Accepted): boolean => entry.variant.balance === 'strict';

function strictCount(accepted: readonly Accepted[]): number {
  return accepted.filter((entry) => !entry.excluded && isStrict(entry)).length;
}

/** Prefer the original answer form, then fill with other checked choices; exclusions never return. */
function chooseSet(accepted: readonly Accepted[], target: number): ClassVariant[] {
  const eligible = accepted.filter((entry) => !entry.excluded);
  return [...eligible.filter(isStrict), ...eligible.filter((entry) => !isStrict(entry))]
    .slice(0, target)
    .map((entry, index) => ({ ...entry.variant, number: index + 1 }));
}

interface SearchOutcome {
  accepted: Accepted[];
  tried: number;
  stats: ClassVariantsStats;
  aborted: boolean;
}

/**
 * The deterministic sequence of equally hard variants: the candidates of the first sweep in the order of their
 * closeness to the original and, when the first sweep ends before `target` strict variants are found, the
 * candidates of the second sweep after them. Each is kept when it clears every check, in this order:
 * the cheap method solves it with an answer of the original's shape; the answer is new (read off the cheap
 * method's, which prints the same, so that a repeated answer costs no solve of the method of the document); the
 * method of the document does the same with as many steps; the steps of its solution are no harder than the original's
 * (`compareSolutionSteps`); every other method of the board solves it too (D-069).
 * Stops after `target` strict variants outside `exclude`, or when the
 * candidates run out.
 */
async function search(
  context: Context,
  target: number,
  exclude: readonly Record<string, string>[],
  options: Pick<ClassVariantsOptions, 'signal' | 'onProgress' | 'onCheckpoint'>,
): Promise<SearchOutcome> {
  const { plan, cheap, primary, originalCheap, originalPrimary } = context;
  const accepted: Accepted[] = [];
  const stats = noStats();
  if (context.argument) stats.argument = context.argument.work;
  // An answer belongs to one set of lengths: the same answer coming from other lengths is a duplicate.
  // The answers of the variants the caller holds are reserved before the search starts.
  const seen = new Map<string, string>([[originalPrimary.key, '']]);
  const excluded = new Set<string>();
  for (const params of exclude) {
    const values = readLengths(plan, params);
    if (!values) continue;
    const full = paramsFor(plan, values);
    const key = lengthsKey(plan, full);
    excluded.add(key);
    const built = buildCandidate(context, full);
    const answer =
      built &&
      (context.argument
        ? cheap === primary
          ? primaryEvaluation(context, built, { teacher: true })
          : evaluate(built.task, built.input, cheap, context.argument?.work)
        : evaluate(built.task, built.input, primary));
    if (answer && !seen.has(answer.key)) seen.set(answer.key, key);
  }
  const isTaken = (answer: string, lengths: string): boolean => {
    const owner = seen.get(answer);
    return owner !== undefined && owner !== lengths;
  };
  let tried = 0;
  let secondSolves = 0;
  let lastBreath = now();
  const report = () => {
    if (!options.onProgress && !options.onCheckpoint) return;
    const variants = chooseSet(accepted, target);
    options.onProgress?.({ accepted: variants.length, target, tried });
    options.onCheckpoint?.({
      variants,
      target,
      tried,
      stats: snapshotStats(stats),
      ...(preservationOf(context) ? { preservation: preservationOf(context) } : {}),
    });
  };
  report();

  const finished = (aborted: boolean): SearchOutcome => ({ accepted, tried, stats, aborted });
  const covered = (): boolean => strictCount(accepted) >= target;

  if (context.stopped) return finished(false);
  const first = enumerateCandidates(plan, FIRST_SWEEP, new Set());
  const firstKeys = new Set(first.map((candidate) => candidate.key));
  // A single stated length is already searched in its widest range; a figure of several lengths gets a second look.
  const sweeps: { candidates: () => Candidate[]; second: boolean }[] = [
    { candidates: () => first, second: false },
    {
      candidates: () => (plan.groups.length > 1 ? enumerateCandidates(plan, SECOND_SWEEP, firstKeys).slice(0, SECOND_SWEEP_LIMIT) : []),
      second: true,
    },
  ];

  for (const sweep of sweeps) {
    if (covered()) break;
    for (const candidate of sweep.candidates()) {
      if (covered()) break;
      if (options.signal?.aborted) return finished(true);
      if (now() - lastBreath > SLICE_MS) {
        report();
        await macrotask();
        lastBreath = now();
        if (options.signal?.aborted) return finished(true);
      }
      tried += 1;
      if (sweep.second) stats.secondSweepTried += 1;

      const params = paramsFor(plan, candidate.values);
      const built = buildCandidate(context, params);
      if (!built) continue;
      const quick =
        context.argument && cheap === primary
          ? primaryEvaluation(context, built, { stats })
          : evaluate(built.task, built.input, cheap, context.argument?.work);
      if (context.stopped) return finished(false);
      if (!quick || !sameDifficulty(originalCheap.shape, quick.shape)) continue;
      if (sweep.second && cheap !== primary) {
        if (secondSolves >= SECOND_SWEEP_SOLVES) break;
        secondSolves += 1;
      }
      // Every method of the board prints the same answer word for word (coreMethods.regression.test.ts), so the cheap method
      // already tells whether the answer is taken. The primary solve can cost a hundred times the cheap one, and a
      // figure whose answer depends on fewer lengths than it has repeats answers in most of its candidates: they
      // are turned away here, before it. The same check after the primary solve stays, it is the only one when the
      // two methods are the same. This sits after the second sweep's count of solves on purpose: a turned-away
      // candidate is counted as before, so the sequence of variants does not change.
      if (cheap !== primary && isTaken(quick.key, candidate.key)) continue;
      const main = context.argument
        ? cheap === primary
          ? quick
          : primaryEvaluation(context, built, { stats })
        : cheap === primary
          ? quick
          : evaluate(built.task, built.input, primary);
      if (context.stopped) return finished(false);
      if (!main || !sameDifficulty(originalPrimary.shape, main.shape)) continue;
      if (main.steps !== originalPrimary.steps) continue;
      if (isTaken(main.key, candidate.key)) continue;
      const comparison = context.argument
        ? { heavier: false, compared: 0, skipped: 0 }
        : compareSolutionSteps(originalPrimary.stepLines, main.stepLines);
      stats.stepValuesCompared += comparison.compared;
      stats.stepValuesSkipped += comparison.skipped;
      if (comparison.heavier) {
        stats.rejectedByStepGate += 1;
        continue;
      }
      // Every method the board offers for the original must solve the variant too (D-069).
      if (secondaryRefused(context, built)) continue;

      seen.set(main.key, candidate.key);
      let variant: ClassVariant;
      try {
        variant = makeVariant(context, built, params, quick, main);
      } catch (error) {
        if (context.stopped) return finished(false);
        throw error;
      }
      accepted.push({ variant, excluded: excluded.has(candidate.key) });
      report();
    }
  }
  return finished(false);
}

/** Looks for `count` equally hard variants of the task; see the module description for what that means. */
export async function generateClassVariants(task: ClassVariantsTask, options: ClassVariantsOptions): Promise<ClassVariantsResult> {
  const target = Math.max(1, Math.floor(options.count));
  const prepared = prepare(task, true, options.command ?? createClassVariantCommand(task, options.signal));
  if (!prepared.ok) return { ok: false, code: prepared.code, found: 0, tried: 0, stats: noStats(prepared.work) };
  const outcome = await search(prepared.context, target, [], options);
  const variants = chooseSet(outcome.accepted, target);
  const { tried, stats } = outcome;
  const preservation = preservationOf(prepared.context);
  if (prepared.context.stopped)
    return {
      ok: false,
      code: prepared.context.stopped,
      found: variants.length,
      tried,
      stats,
      variants,
      ...(preservation ? { preservation } : {}),
    };
  if (outcome.aborted)
    return { ok: false, code: 'aborted', found: variants.length, tried, stats, variants, ...(preservation ? { preservation } : {}) };
  if (variants.length < MIN_VARIANTS)
    return { ok: false, code: 'too-few', found: variants.length, tried, stats, variants, ...(preservation ? { preservation } : {}) };
  return { ok: true, variants, requested: target, tried, stats, ...(preservation ? { preservation } : {}) };
}

export type NextClassVariantsResult =
  | {
      ok: true;
      /** Up to `requested` variants, in the order of the sequence, numbered from 1. Fewer when the candidates ran out. */
      variants: ClassVariant[];
      preservation?: ClassVariantsPreservation;
      requested: number;
      /** The candidates ran out before `requested` were found. */
      exhausted: boolean;
      tried: number;
      stats: ClassVariantsStats;
    }
  | {
      ok: false;
      code: ClassVariantsRefusal | 'aborted';
      found: number;
      tried: number;
      stats: ClassVariantsStats;
      variants?: ClassVariant[];
      preservation?: ClassVariantsPreservation;
    };

/**
 * The next variants of the very sequence `generateClassVariants` walks, leaving out those in `exclude`: a set the
 * teacher edited asks for one more instead of a removed variant («Replace», count 1) or for the rest of the
 * requested number («Fill up to N»). Excluded variants keep their place in the deterministic search,
 * but are not returned and their answers are not given again. A task that cannot have variants is refused
 * with the code of the checks, as by `generateClassVariants`; a task with fewer left than asked for returns what is
 * left (`exhausted`).
 */
export async function nextClassVariants(task: ClassVariantsTask, options: NextClassVariantsOptions): Promise<NextClassVariantsResult> {
  const target = Math.max(1, Math.floor(options.count));
  const prepared = prepare(task, true, options.command ?? createClassVariantCommand(task, options.signal));
  if (!prepared.ok) return { ok: false, code: prepared.code, found: 0, tried: 0, stats: noStats(prepared.work) };
  const outcome = await search(prepared.context, target, options.exclude, options);
  const variants = chooseSet(outcome.accepted, target);
  const { tried, stats } = outcome;
  const preservation = preservationOf(prepared.context);
  if (prepared.context.stopped)
    return {
      ok: false,
      code: prepared.context.stopped,
      found: variants.length,
      tried,
      stats,
      variants,
      ...(preservation ? { preservation } : {}),
    };
  if (outcome.aborted)
    return { ok: false, code: 'aborted', found: variants.length, tried, stats, variants, ...(preservation ? { preservation } : {}) };
  return {
    ok: true,
    variants,
    requested: target,
    exhausted: variants.length < target,
    tried,
    stats,
    ...(preservation ? { preservation } : {}),
  };
}

/** Rechecks a stored candidate before any document replacement can be offered. */
export function openClassVariant(
  task: ClassVariantsTask,
  params: Record<string, string>,
  argument: StoredArgumentIntent | undefined,
  command = createClassVariantCommand(task),
): { ok: true; task: ClassVariantsTask; publication?: ArgumentPublication } | ClassVariantCheckFailure {
  if (!argument && task.preservation) return { ok: false, code: 'no-variants', reason: 'argument-invalid' };
  const solved = solveParams(task, params, false, { command, argument });
  if (!solved.ok) return solved;
  const { context, built } = solved;
  if (!argument) return { ok: true, task: built.task };
  if (!context.argument) return { ok: false, code: 'no-variants', reason: 'argument-unsupported' };
  const restored = reconstructArgument(
    argument.kind,
    { ...built.input, method: context.primary, route: task.solutionRoute, scale: task.scale },
    argument,
    context.argument.operation,
  );
  if (restored.status !== 'published') return { ok: false, code: 'no-variants', reason: argumentRefusal(restored.status) };
  return { ok: true, task: { ...built.task, argument: restored.intent }, publication: restored };
}

// ---------------------------------------------------------------------------------------------
// A variant given by its numbers
// ---------------------------------------------------------------------------------------------

/** Why numbers cannot become a variant. */
export type ClassVariantCheckCode =
  /** A stated length is not a positive number (a whole number, a fraction, a decimal). */
  | 'invalid-number'
  /** The figure does not build with these lengths, or loses points or segments of the work. */
  | 'does-not-build'
  /** The task, with these lengths, is not solved by the method of the document or by another method the board offers (D-069). */
  | 'not-solved'
  /** The set holds a variant with these lengths already (or these are the original's own). */
  | 'duplicate'
  /** The task cannot have variants at all; `reason` is the code of the checks. */
  | 'no-variants';

export type ClassVariantCheckFailure = { ok: false; code: ClassVariantCheckCode; reason?: ClassVariantsRefusal };

/** An answer as a warning quotes it: TeX, and the words that go before it when the answer is a statement of facts. */
interface WarningValue {
  tex: string;
  definitions?: AnswerDefinitions;
  text?: string;
}

/**
 * Which part of a variant's lengths the generator would not try, and how: `value` and `original` are numbers as
 * written (`5/2`), `length` the template's name of the length, in the middle of a sentence («высота», «AB»).
 */
type ProfileProblem =
  /** The value is `ratio` times the original, outside what the sweeps try (from one half up to three times, or 2 to 30 for a lone length). */
  | { kind: 'range'; length: string; value: string; original: string; ratio: number }
  /** The original is a whole number and the value is not. */
  | { kind: 'whole'; length: string; value: string; original: string }
  /** Two lengths of different size in the original are not in that order now (`was`, `now`: the sign between them). */
  | { kind: 'order'; first: string; second: string; firstValue: string; secondValue: string; was: '<' | '>'; now: '<' | '=' | '>' }
  /** The ratio of two lengths moved by more than a factor of two. */
  | { kind: 'ratio'; first: string; second: string; was: number; now: number }
  /** Two lengths are more than 6 : 1 apart and were not in the original. */
  | { kind: 'aspect'; first: string; second: string; firstValue: string; secondValue: string };

/**
 * What the teacher's own numbers have that the generator would not accept, with what is needed to say it
 * concretely (the answers, the value of the step, the length). These are warnings: the teacher may keep such a
 * variant knowingly. They are derived from the variant and the task, never stored.
 */
export type TeacherVariantWarning =
  /** The numbers of the answer are longer than the original's allow. */
  | { kind: 'heavier-answer'; answer: WarningValue; original: WarningValue }
  /** The answer is of another kind than the original's (a root instead of a fraction, an angle that is no longer a table one …). */
  | { kind: 'other-answer-kind'; answer: WarningValue; original: WarningValue; fine: { variant: string; original: string } }
  /** The solution has more steps than the original's. */
  | { kind: 'more-steps'; steps: number; original: number }
  /** A value of the solution is harder than the original's at the same place: a root where there was a rational number, or longer numbers. */
  | { kind: 'heavier-value'; reason: 'rational-became-irrational' | 'longer-number'; fact: string; original: string }
  /** The lengths are outside what the generator tries: their ratios, their order, the range; `null`: not told apart. */
  | { kind: 'outside-profile'; problem: ProfileProblem | null }
  /** The answer is the original's: the variant tells nothing new. */
  | { kind: 'same-answer-as-original' }
  /** Another variant of the set has this answer. */
  | { kind: 'same-answer-as-other' };

export type TeacherVariantCheck = { ok: true; variant: ClassVariant; warnings: TeacherVariantWarning[] } | ClassVariantCheckFailure;

type Solved =
  | { ok: true; context: Context; params: Record<string, string>; values: Frac[]; built: Built; quick: Evaluation; main: Evaluation }
  | ClassVariantCheckFailure;

/** Builds the task with these lengths and solves it with every method the board offers; the generator's balance rules are not applied. */
function solveParams(
  task: ClassVariantsTask,
  params: Record<string, string>,
  probe: boolean,
  options: { command?: ClassVariantCommandContext; argument?: StoredArgumentIntent } = {},
): Solved {
  const prepared = prepare(task, probe, options.command);
  if (!prepared.ok) return { ok: false, code: 'no-variants', reason: prepared.code };
  const { context } = prepared;
  const values = readLengths(context.plan, params);
  if (!values) return { ok: false, code: 'invalid-number' };
  const full = paramsFor(context.plan, values);
  const built = buildCandidate(context, full);
  if (!built) return { ok: false, code: 'does-not-build' };
  const quick =
    context.argument && context.cheap === context.primary
      ? primaryEvaluation(context, built, { stored: options.argument, teacher: true })
      : evaluate(built.task, built.input, context.cheap, context.argument?.work);
  if (context.argument && options.argument && argumentIntentIdentity(options.argument) !== context.argument.series.argumentIdentity)
    return { ok: false, code: 'no-variants', reason: 'argument-invalid' };
  const main = context.argument
    ? context.cheap === context.primary
      ? quick
      : primaryEvaluation(context, built, { stored: options.argument, teacher: true })
    : context.cheap === context.primary
      ? quick
      : evaluate(built.task, built.input, context.primary);
  if (!main && context.argument)
    return { ok: false, code: 'no-variants', reason: context.stopped ?? context.lastArgumentFailure ?? 'argument-invalid' };
  if (!quick || !main || secondaryRefused(context, built)) return { ok: false, code: 'not-solved' };
  return { ok: true, context, params: full, values, built, quick, main };
}

/**
 * Re-validates a variant held by its numbers (a stored set opened later): the figure builds and every method the
 * board offers solves it. None of the generator's balance rules is applied, so it accepts what the generator or the
 * teacher put in the set. `params` needs the stated lengths only (`ClassVariant.params`).
 */
export function classVariantFromParams(
  task: ClassVariantsTask,
  params: Record<string, string>,
  options: { command?: ClassVariantCommandContext; argument?: StoredArgumentIntent } = {},
): { ok: true; variant: ClassVariant } | ClassVariantCheckFailure {
  const solved = solveParams(task, params, false, options);
  if (!solved.ok) return solved;
  const { context, built, quick, main } = solved;
  try {
    return { ok: true, variant: makeVariant(context, built, solved.params, quick, main) };
  } catch (error) {
    if (context.stopped) return { ok: false, code: 'no-variants', reason: context.stopped };
    throw error;
  }
}

/**
 * Checks the numbers a teacher typed for a variant of their own. They may lie outside the generator's ranges and
 * balance rules — those are warnings — but never where the figure does not build or a method the board offers
 * refuses the task (D-069). `existing` is the set the variant would join: the same lengths twice are refused, and
 * an answer that another variant of the set has already is a warning (`same-answer-as-other`). `known` are those
 * answers when the caller has them (the complete printed answers of the set's variants): they are compared
 * as they stand and nothing of the set is solved again; without them the set's variants are solved here.
 */
export function checkTeacherVariant(
  task: ClassVariantsTask,
  params: Record<string, string>,
  existing: readonly Record<string, string>[] = [],
  known?: readonly Pick<ClassVariant, 'answerTex' | 'answerText' | 'answerDefinitions'>[],
  options: { command?: ClassVariantCommandContext } = {},
): TeacherVariantCheck {
  const solved = solveParams(task, params, true, options);
  if (!solved.ok) return solved;
  const { context, built, quick, main, values } = solved;
  const { plan, originalCheap, originalPrimary } = context;
  const key = lengthsKey(plan, solved.params);
  const taken = existing.some((other) => {
    const otherValues = readLengths(plan, other);
    return otherValues !== null && lengthsKey(plan, paramsFor(plan, otherValues)) === key;
  });
  const sameAsOriginal = plan.groups.every((group, index) => values[index].n === group.original.n && values[index].d === group.original.d);
  if (taken || sameAsOriginal) return { ok: false, code: 'duplicate' };

  const warnings: TeacherVariantWarning[] = [];
  let variant: ClassVariant;
  try {
    variant = makeVariant(context, built, solved.params, quick, main);
  } catch (error) {
    if (context.stopped) return { ok: false, code: 'no-variants', reason: context.stopped };
    throw error;
  }
  const pairs = [
    [originalCheap.shape, quick.shape],
    [originalPrimary.shape, main.shape],
  ] as const;
  const answer: WarningValue = {
    tex: variant.answerTex,
    ...(variant.answerText !== undefined ? { text: variant.answerText } : {}),
    ...(variant.answerDefinitions ? { definitions: variant.answerDefinitions } : {}),
  };
  const original = (): WarningValue =>
    writtenAnswer(context, { task: context.task, input: taskSolveInput(context.task)! }, originalPrimary);
  if (pairs.some(([before, after]) => after.kind !== before.kind || after.kind === 'unknown')) {
    warnings.push({ kind: 'other-answer-kind', answer, original: original(), fine: variant.answerFine });
  } else if (pairs.some(([before, after]) => heightExceeds(before, after))) {
    warnings.push({ kind: 'heavier-answer', answer, original: original() });
  }
  if (main.steps > originalPrimary.steps) warnings.push({ kind: 'more-steps', steps: main.steps, original: originalPrimary.steps });
  const comparison = compareSolutionSteps(originalPrimary.stepLines, main.stepLines);
  if (comparison.heavier && comparison.reason && comparison.first) {
    warnings.push({ kind: 'heavier-value', reason: comparison.reason, fact: comparison.first.fact, original: comparison.first.original });
  }
  if (!withinProfile(plan, values)) warnings.push({ kind: 'outside-profile', problem: profileProblem(plan, values) });
  if (main.key === originalPrimary.key) warnings.push({ kind: 'same-answer-as-original' });
  // The answers of the set. A caller that has them already (the dialog solved every variant to draw its card) passes
  // them in, in the document's quantity as `ClassVariant` holds them; otherwise they are solved again here, by the
  // method of the document, because a variant stores its numbers and not its answer.
  const sameAsOther = known
    ? known.some((other) => answerKey(other) === answerKey(variant))
    : existing.some((other) => {
        const otherValues = readLengths(plan, other);
        const otherBuilt = otherValues && buildCandidate(context, paramsFor(plan, otherValues));
        const otherAnswer = otherBuilt && primaryEvaluation(context, otherBuilt, { teacher: true });
        return otherAnswer !== null && otherAnswer.key === main.key;
      });
  if (sameAsOther) warnings.push({ kind: 'same-answer-as-other' });
  return { ok: true, variant, warnings };
}

// ---------------------------------------------------------------------------------------------
// The question a set stands for
// ---------------------------------------------------------------------------------------------

/** 53-bit string hash (cyrb53): stable across runs and platforms, which is all a fingerprint needs. */
function fingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** The value with every point id replaced by the point's name: ids are an accident of the document, names are the task. */
function byName(value: unknown, names: ReadonlyMap<string, string>): unknown {
  if (typeof value === 'string') return names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((item) => byName(item, names));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, inner]) => inner !== undefined)
        .map(([key, inner]) => [key, byName(inner, names)]),
    );
  }
  return value;
}

/** Fields of a drawn object that say how it looks or what it is called inside the document, not what it is. */
const LOOKS = new Set(['id', 'color', 'bold', 'hidden']);

function withoutLooks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutLooks);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([key]) => !LOOKS.has(key))
        .map(([key, inner]) => [key, withoutLooks(inner)]),
    );
  }
  return value;
}

/**
 * A fingerprint of everything that defines the question except the varied lengths: the template and its
 * parameters that are not varied (a polygon's side count, an angle, a length the statement does not state), the
 * kind of task and its fields by the names of their points, the points, solids and sections built on the figure, the
 * structure of the statement without the values of its parameters, and the method and route of the solution.
 * A stored set of variants is stale when this string differs from the one stored with it. Language-free: the
 * statement enters as the code that generates it or as the text a person typed, never as generated words.
 */
export function classVariantsBasis(task: ClassVariantsTask): string {
  const state = task.scene.template;
  const template = state ? getTemplate(state.id) : undefined;
  const names = new Map(task.scene.points.map((point) => [point.id, task.preservation ? point.id : point.name]));
  let fixed: [string, string][] = [];
  let nativePointIds = new Set<string>();
  let nativeBodyIds = new Set<string>();
  if (state && template) {
    const parameters = activeParams(template, state.params);
    const base = Object.fromEntries(parameters.map((param) => [param.key, state.params[param.key] ?? param.default]));
    const lengthKeys = parameters.filter((param) => param.kind === 'expr').map((param) => param.key);
    const varied = new Set(statedLengths(task, state.id, lengthKeys, base).varied.map((entry) => entry.key));
    // Default given modes describe the same question as documents written before mode selectors
    // existed. Keep their stored variant bases valid, whether those defaults are explicit or omitted.
    // Other choices and every nondefault mode still distinguish mathematically different givens.
    const defaultModes = new Set(
      parameters
        .filter((param) => param.kind === 'choice' && param.role === 'givens' && base[param.key] === param.default)
        .map((param) => param.key),
    );
    fixed = Object.entries(base)
      .filter(([key]) => !varied.has(key) && !defaultModes.has(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const slots = templateNativeSlots(template, task.scene);
    nativePointIds = new Set(slots?.points.flatMap((point) => (point ? [point.id] : [])) ?? []);
    nativeBodyIds = new Set(slots?.bodies.flatMap((body) => (body ? [body.id] : [])) ?? []);
  }
  const { scene } = task;
  const statement = storedStatement(task.statement);
  const source = {
    template: state ? { id: state.id, fixed } : null,
    kind: task.taskKind,
    ...(task.solidMeasure ? { solidMeasure: task.solidMeasure } : {}),
    method: task.solutionMethod,
    route: task.solutionRoute ?? null,
    slots: byName(task.slots, names),
    // The template's own vertices are what its parameters make of them; the points added later are the work.
    points: scene.points
      .filter((point) => !nativePointIds.has(point.id))
      .map((point) => byName({ name: task.preservation ? point.id : point.name, role: point.role, def: point.def }, names)),
    bodies: scene.bodies
      .filter((body) => !nativeBodyIds.has(body.id))
      .map((body) => byName(withoutLooks(mapBodyRefs(body, (ref) => names.get(ref) ?? ref)), names)),
    polyhedra: scene.polyhedra.map((polyhedron) => byName(withoutLooks(polyhedron), names)),
    sections: scene.sections.map((section) => byName(withoutLooks(section), names)),
    circles: scene.circles.map((circle) => byName(withoutLooks(circle), names)),
    statement:
      statement.mode === 'scene'
        ? {
            mode: 'scene',
            ...(statement.parts ? { parts: byName(statement.parts, names) } : {}),
            nodes: statement.nodes.map((node) =>
              node.kind === 'text'
                ? { text: node.text }
                : {
                    reference:
                      node.reference.kind === 'parameter' ? { kind: 'parameter', key: node.reference.key } : byName(node.reference, names),
                  },
            ),
          }
        : statement,
  };
  return `${task.preservation ? 'cv2' : 'cv1'}:${fingerprint(stableJson(source))}`;
}

// ---------------------------------------------------------------------------------------------
// What a card shows
// ---------------------------------------------------------------------------------------------

/** The statement of the variant, resolved in the language in force. */
export function variantStatementParts(variant: ClassVariant, validFaces?: readonly (readonly string[])[]): StatementPart[] {
  return statementParts(variant.task, validFaces ?? statementFaces(variant.task));
}

export function variantStatementText(variant: ClassVariant): string {
  return variantStatementParts(variant)
    .map((part) => part.text)
    .join('');
}

/** The lengths the variant changes, labelled as the template names them and written in the document's quantity: «AB = 3». */
export function variantGivens(variant: ClassVariant): { label: string; text: string }[] {
  const template = getTemplate(variant.task.scene.template?.id ?? '');
  const presented = template ? presentTemplate(template, variant.task.scene) : undefined;
  return Object.entries(variant.lengths).map(([key, value]) => {
    const parameter = presented?.params.find((param) => param.key === key);
    return {
      label: parameter?.label ?? key,
      text: dimensionalPlain(value, parameter?.kind === 'expr' ? (parameter.dimensionPower ?? 1) : 1, variant.task.scale),
    };
  });
}

/** The answer of the variant written now: the words of an answer in words follow the language in force. */
export function solveVariant(variant: ClassVariant): Pick<ClassVariant, 'answerTex' | 'answerText' | 'answerDefinitions'> | null {
  const input = taskSolveInput(variant.task);
  if (!input) return null;
  if (variant.argument && (variant.task.taskKind === 'distance-point-plane' || variant.task.taskKind === 'solid-volume')) {
    const restored = reconstructArgument(
      variant.task.taskKind,
      { ...input, method: variant.task.solutionMethod, scale: variant.task.scale },
      variant.argument,
      createArgumentOperation(),
    );
    if (restored.status !== 'published') return null;
    const { answerTex, answerText, answerDefinitions } = restored.solution;
    return { answerTex, ...(answerText !== undefined ? { answerText } : {}), ...(answerDefinitions ? { answerDefinitions } : {}) };
  }

  const outcome = solveTaskWith(variant.task, input, variant.task.solutionMethod, {
    scale: variant.task.scale,
    route: variant.task.solutionRoute,
  });
  if (!outcome.ok) return null;
  const { answerTex, answerText, answerDefinitions } = outcome.solution;
  return { answerTex, ...(answerText !== undefined ? { answerText } : {}), ...(answerDefinitions ? { answerDefinitions } : {}) };
}

// ---------------------------------------------------------------------------------------------
// Words for the teacher
// ---------------------------------------------------------------------------------------------

export function classVariantsRefusalText(code: ClassVariantsRefusal | 'aborted'): string {
  switch (code) {
    case 'argument-unsupported':
      return tr('Выбранный ход решения пока нельзя сохранить для вариантов. Выберите другой ход решения.');
    case 'argument-stale':
      return tr('Выбранный ход относится к другим данным. Проверьте его заново перед подбором вариантов.');
    case 'argument-invalid':
      return tr('Не удалось подтвердить выбранный ход решения на текущих данных. Сохранённый выбор не изменён.');
    case 'argument-inconclusive':
      return tr('Проверка выбранного хода потребовала слишком много вычислений. Повторите попытку или уменьшите число вариантов.');
    case 'argument-capacity':
      return tr('Выбранный ход решения слишком велик для сохранения.');

    case 'no-template':
      return tr('Вершины фигуры заданы координатами, а не размерами (длиной ребра, высотой, радиусом), поэтому менять в ней нечего.');
    case 'no-length':
      return tr('У этой фигуры нет размеров, которые можно изменить.');
    case 'authored-givens':
      return tr('Для вариантов нужны исходные данные, связанные с размерами фигуры. Сейчас исходные данные написаны вручную.');
    case 'plain-statement':
      return tr('Условие набрано текстом: числа в нём не связаны с чертежом, и заменить их на другие нельзя.');
    case 'statement-incomplete':
      return tr(
        'В условии есть недоступные объекты или размеры. Замените или удалите их в условии, прежде чем подбирать и печатать варианты.',
      );
    case 'literal-points':
      return tr(
        'На чертеже есть точки или тела, заданные числами, а не через размеры фигуры. При других размерах они остались бы на месте, и это была бы другая задача.',
      );
    case 'no-stated-lengths':
      return tr('В условии не названо ни одного размера фигуры, поэтому заменять нечего.');
    case 'answer-independent':
      return tr(
        'Ответ не зависит от размеров фигуры (отношение частей отрезка, параллельность, вид сечения…): другие числа дали бы тот же ответ.',
      );
    case 'scale-only':
      return tr(
        'У фигуры один размер, а искомая величина при изменении размера не меняется (угол, отношение): другие числа дали бы тот же ответ.',
      );
    case 'not-solved':
      return tr('Исходную задачу площадка не решает выбранным способом, поэтому проверить варианты нечем.');
    case 'unrecognised-answer':
      return tr('Площадка не умеет сравнивать ответы этой задачи по сложности, а неравноценные варианты раздавать нельзя.');
    case 'too-few':
      return `${tr('Равноценных вариантов меньше двух.')} ${variantsFewReasonText()}`;
    case 'aborted':
      return tr('Подбор прерван.');
  }
}

/**
 * Why numbers cannot become a variant, for the teacher. `reason` is the code of the checks, when the task itself
 * cannot have variants.
 */
export function classVariantCheckText(code: ClassVariantCheckCode, reason?: ClassVariantsRefusal): string {
  switch (code) {
    case 'invalid-number':
      return tr('Размеры задаются положительными числами: целым, обыкновенной или десятичной дробью.');
    case 'does-not-build':
      return tr('С такими размерами чертёж не строится или построенные на фигуре точки и отрезки не сохраняются.');
    case 'not-solved':
      return tr('С такими размерами хотя бы один из предлагаемых способов не решает задачу, поэтому выдавать такой вариант нельзя.');
    case 'duplicate':
      return tr('Вариант с такими размерами уже есть в наборе, либо это размеры исходной задачи.');
    case 'no-variants':
      return reason ? classVariantsRefusalText(reason) : tr('Для этой задачи нельзя подобрать варианты.');
  }
}

/** A piece of a warning: words, or an answer to set in a formula. */
export type WarningPart = string | WarningValue;

/**
 * A sentence with values in it, as parts: `sentence` is the translated text with a stand-in for every value, which is
 * cut out again, so that a formula stays a formula and the words stay words in whichever language is in force.
 */
function composed(sentence: (marks: string[]) => string, values: readonly WarningPart[]): WarningPart[] {
  const marks = values.map((_, index) => `\u0001${index}\u0001`);
  const parts: WarningPart[] = [];
  for (const piece of sentence(marks).split(/(\u0001\d+\u0001)/)) {
    const mark = /^\u0001(\d+)\u0001$/.exec(piece);
    if (mark) parts.push(values[Number(mark[1])]);
    else if (piece !== '') parts.push(piece);
  }
  return parts;
}

/** A number for a sentence: one decimal below ten, whole above, in the decimal mark of the language. */
function roughly(value: number): string {
  return decimalLabel(`${value >= 10 ? Math.round(value) : Math.round(value * 10) / 10}`);
}

/** The finer class of an answer in the teacher's words, or `null` when the classes are not told apart in words. */
function answerKindText(fine: string): string | null {
  const bare = fine.replace(/^neg:/, '');
  if (bare === 'integer') return tr('целое число');
  if (bare === 'fraction') return tr('дробь');
  if (bare === 'pi') return tr('число с π');
  if (bare.includes('radical')) return bare.includes('fraction') ? tr('дробь с корнем') : tr('число с корнем');
  return null;
}

/**
 * What differs in the answer of a `loose` variant, for the label on its card: «ответ — дробь, в исходной задаче —
 * целое число». The classes that `loose` merges are told apart in words; anything else gets the general label.
 */
export function looseAnswerText(variant: Pick<ClassVariant, 'answerFine'>): string {
  const own = answerKindText(variant.answerFine.variant);
  const original = answerKindText(variant.answerFine.original);
  return own && original && own !== original ? tr('ответ — {{0}}, в исходной задаче — {{1}}', [own, original]) : tr('другой вид ответа');
}

/** The caution about a teacher's own numbers as parts, in the interface language at the moment of the call. */
export function teacherVariantWarningParts(warning: TeacherVariantWarning): WarningPart[] {
  switch (warning.kind) {
    case 'heavier-answer':
      return composed(
        ([a, b]) => tr('Числа в ответе {{0}} длиннее, чем в ответе исходной задачи {{1}}.', [a, b]),
        [warning.answer, warning.original],
      );
    case 'other-answer-kind': {
      const own = answerKindText(warning.fine.variant);
      const original = answerKindText(warning.fine.original);
      return own && original && own !== original
        ? composed(
            ([a, b]) => tr('Ответ {{0}} — {{1}}, в исходной задаче {{2}} — {{3}}.', [a, own, b, original]),
            [warning.answer, warning.original],
          )
        : composed(([a, b]) => tr('Ответ {{0}} другого вида, чем в исходной задаче: {{1}}.', [a, b]), [warning.answer, warning.original]);
    }
    case 'more-steps':
      return [tr('Шагов в решении: {{0}}, в исходной задаче: {{1}}.', [warning.steps, warning.original])];
    case 'heavier-value': {
      const fact = { tex: warning.fact };
      const original = { tex: warning.original };
      return warning.reason === 'rational-became-irrational'
        ? composed(([a, b]) => tr('На шаге {{0}} появляется корень или π, а в исходной задаче там {{1}}.', [a, b]), [fact, original])
        : composed(([a, b]) => tr('На шаге {{0}} числа длиннее, чем в исходной задаче: там {{1}}.', [a, b]), [fact, original]);
    }
    case 'outside-profile': {
      const problem = warning.problem;
      if (!problem)
        return [
          tr(
            'Размеры выходят за пределы, в которых площадка подбирает варианты: их порядок, соотношения или диапазон отличаются от исходных.',
          ),
        ];
      switch (problem.kind) {
        case 'range':
          return [
            tr('{{0}} = {{1}}: это значение {{3}} из исходной задачи, умноженное на {{2}}.', [
              problem.length,
              problem.value,
              roughly(problem.ratio),
              problem.original,
            ]),
          ];
        case 'whole':
          return [
            tr('{{0}} = {{1}} — не целое число, а в исходной задаче {{2}} — целое.', [problem.length, problem.value, problem.original]),
          ];
        case 'order':
          return [
            tr('Теперь {{0}} = {{1}} {{2}} {{3}} = {{4}}, а в исходной задаче {{0}} {{5}} {{3}}.', [
              problem.first,
              problem.firstValue,
              problem.now,
              problem.second,
              problem.secondValue,
              problem.was,
            ]),
          ];
        case 'ratio':
          return [
            tr('Отношение «{{0}} : {{1}}» было {{2}}, стало {{3}}: оно изменилось больше чем вдвое.', [
              problem.first,
              problem.second,
              roughly(problem.was),
              roughly(problem.now),
            ]),
          ];
        case 'aspect':
          return [
            tr('{{0}} = {{1}} и {{2}} = {{3}} различаются больше чем в 6 раз, а в исходной задаче — нет.', [
              problem.first,
              problem.firstValue,
              problem.second,
              problem.secondValue,
            ]),
          ];
      }
      return [];
    }
    case 'same-answer-as-original':
      return [tr('Ответ совпадает с ответом исходной задачи.')];
    case 'same-answer-as-other':
      return [tr('Ответ совпадает с ответом другого варианта набора: у двух вариантов был бы один и тот же ответ.')];
  }
}

/** TeX written as plain text, for a line that is not set in a formula (a test, a label). */
function plainTex(tex: string): string {
  return tex
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√$1')
    .replace(/\\pi/g, 'π')
    .replace(/\\approx/g, '≈')
    .replace(/\{,\}/g, ',')
    .replace(/\^\\circ/g, '°')
    .replace(/_\{?(\d)\}?/g, (_, digit: string) => String.fromCharCode(0x2080 + Number(digit)))
    .replace(/[{}\\]/g, '');
}

/** The caution about a teacher's own numbers as one line of plain text. */
export function teacherVariantWarningText(warning: TeacherVariantWarning): string {
  return teacherVariantWarningParts(warning)
    .map((part) => {
      if (typeof part === 'string') return part;
      const definitions = part.definitions
        ? ` (${tr('Обозначения')}: ${part.definitions.blocks.flatMap((block) => block.rows.map((row) => plainTex(row.tex))).join('; ')})`
        : '';
      return `${part.text !== undefined ? `${part.text} ` : ''}${plainTex(part.tex)}${definitions}`;
    })
    .join('');
}

/** The sentence over the variants: all that was asked for were found, or how many equally hard ones there are. */
export function variantsCountText(found: number, requested: number): string {
  return found >= requested
    ? tr('Подобрано вариантов: {{0}}.', [found])
    : tr('Равноценных вариантов нашлось {{0}} из {{1}}.', [found, requested]);
}

/** Why a search can come up short; follows `variantsCountText` when fewer variants were found than asked for. */
export function variantsFewReasonText(): string {
  return tr('Берутся только размеры, при которых ответ записывается так же, как в исходной задаче, а решение не длиннее и не сложнее.');
}
