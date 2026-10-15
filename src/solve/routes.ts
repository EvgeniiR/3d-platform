import { tr } from '../i18n/messages';
/**
 * Routes of a school solution (stage 7, owner's decision): a route is a valid argument of one
 * method that differs from another in its auxiliary constructions — the carrier plane (a face
 * or a diagonal section), a projection, or the parallel-plane pair. Mirror walks and letter
 * choices are not routes. The default route is the cheapest by `STEP_WEIGHT`; the teacher can
 * switch to another one. The producers of routes (B, D, E, F) report each route's *shape*
 * and build its `RouteOption`; this file owns the vocabulary, the cost and the choice.
 */
import type { Solution } from './types';

/**
 * A route as stored data: language-independent, by point ids (D-021). The labels are built at
 * display time from the current point names and never stored.
 */
export type RouteCode =
  /**
   * A face or a diagonal section, as point ids in the naming order. `via` names the diagonal
   * sections the trace is drawn through before it reaches that plane, each by its point ids,
   * when they are other planes than the carrier itself: §7, example 5 argues in the base ABCD after a
   * trace in ABC₁D₁, which puts a point beyond B. Absent means the trace needs no other section.
   * A point the construction adds (that point beyond B) has no id and needs none: the
   * construction fixes it.
   */
  | { kind: 'plane'; points: string[]; via?: string[][] }
  /** Parallel projection onto the plane of `points` along the line through `along`. */
  | { kind: 'projection'; points: string[]; along: [string, string] }
  /** The plane through the premise line, parallel to the given plane (the §10 pair). */
  | { kind: 'parallel-plane'; along: [string, string] }
  /** Traces; the diagonal sections used, `[]` meaning faces only. */
  | { kind: 'traces'; sections: string[][] };

/** A canonical string: equal codes give equal keys. Ids are kept in their given order. */
export function routeKey(code: RouteCode): string {
  switch (code.kind) {
    case 'plane':
      return `plane:${code.points.join(',')}${code.via ? `|${code.via.map((s) => s.join(',')).join(';')}` : ''}`;
    case 'projection':
      return `projection:${code.points.join(',')}|${code.along.join(',')}`;
    case 'parallel-plane':
      return `parallel-plane:${code.along.join(',')}`;
    case 'traces':
      return `traces:${code.sections.map((s) => s.join(',')).join(';')}`;
  }
}

/** What one step of a route is, for the cost. Each step of a shape carries exactly one kind. */
export type StepKind =
  | 'given'
  | 'listing'
  | 'closing'
  | 'trace'
  | 'lemma'
  | 'outside-point'
  | 'diagonal-section'
  | 'aux-line'
  | 'aux-plane'
  | 'projection'
  | 'linear-equation';

/**
 * The cost table. A weight counts the extra facts the class has to accept beyond one drawn
 * line, not the characters on screen: a step with more elementary facts per line scores
 * higher, which is what "simpler argument" means.
 */
export const STEP_WEIGHT: Readonly<Record<StepKind, number>> = {
  // Nothing new.
  given: 0,
  listing: 0,
  closing: 0,
  // One line, one reason: a trace through known points, or a parallel to a known line, on a face.
  trace: 1,
  // One elementary theorem: parallelogram, Thales / «пирамида», midline, hourglass,
  // congruence, diagonals bisect.
  lemma: 1,
  // Read off the drawing, an extra line.
  'outside-point': 1,
  // A new plane plus its definition fact (parallel edges give a parallelogram).
  'diagonal-section': 2,
  // Drawn, then placed by similarity.
  'aux-line': 2,
  // Existence of the plane plus its own trace.
  'aux-plane': 3,
  // A new theorem (§8) plus a check of the direction (∥ α, not ∥ π); each image is then a
  // step of its own with its lemma.
  projection: 3,
  // Algebra beyond a proportion.
  'linear-equation': 2,
};

/**
 * The step kinds that are an auxiliary object of the figure; the first tie-break counts them.
 * A projection set-up is one too: it brings a direction and the images of the segment's ends,
 * as a section brings a plane. Without it a projection would win every tie on cost against
 * the argument in the figure's own planes — in §7 пр. 5, a chapter before projection is taught.
 */
const AUXILIARY: ReadonlySet<StepKind> = new Set<StepKind>(['diagonal-section', 'aux-line', 'aux-plane', 'outside-point', 'projection']);

export function routeCost(shape: readonly StepKind[]): number {
  return shape.reduce((sum, kind) => sum + STEP_WEIGHT[kind], 0);
}

export function auxiliaryObjects(shape: readonly StepKind[]): number {
  return shape.filter((kind) => AUXILIARY.has(kind)).length;
}

/** One route of a task: its code, its display label, its cost and the solution it gives. */
export interface RouteOption {
  code: RouteCode;
  /** Russian, built at display time from the current point names. */
  label: string;
  cost: number;
  /** The shape the cost was taken from; the tie-breaks read it. */
  shape: StepKind[];
  solution: Solution;
}

/**
 * Third tie-break: the fixed order face < diagonal section < parallel plane < projection.
 * A plane route is a diagonal section exactly when its shape introduces one.
 */
function carrierRank(option: Pick<RouteOption, 'code' | 'shape'>): number {
  const { code, shape } = option;
  switch (code.kind) {
    case 'parallel-plane':
      return 2;
    case 'projection':
      return 3;
    case 'plane':
      return shape.includes('diagonal-section') ? 1 : 0;
    case 'traces':
      return code.sections.length > 0 ? 1 : 0;
  }
}

/**
 * Cost, then fewer auxiliary objects, then fewer steps: the part of the order of routes that
 * reads nothing but the shape of an argument, so an argument that is not a selectable route
 * (a shorter school proof of the same angle or distance) is chosen by the same rule.
 */
export function compareShapes(a: readonly StepKind[], b: readonly StepKind[], aSteps = a.length, bSteps = b.length): number {
  return routeCost(a) - routeCost(b) || fewerObjectsThenSteps(a, b, aSteps, bSteps);
}
function fewerObjectsThenSteps(a: readonly StepKind[], b: readonly StepKind[], aSteps: number, bSteps: number): number {
  return auxiliaryObjects(a) - auxiliaryObjects(b) || aSteps - bSteps;
}

/**
 * The shape of an argument whose steps are not classified one by one: each printed step is one
 * elementary theorem, and each point the argument had to build is an auxiliary object. Enough
 * to choose between two proofs of one angle or distance, which differ in how many theorems they
 * use and how much they construct.
 */
export function argumentShape(steps: number, constructedPoints: number): StepKind[] {
  return [...Array<StepKind>(steps).fill('lemma'), ...Array<StepKind>(constructedPoints).fill('aux-line')];
}

/**
 * The order of routes: cost, then fewer auxiliary objects, then fewer steps, then the carrier
 * order. The last comparison is the key, so the choice never depends on the producers' order.
 */
export function compareRoutes(a: RouteOption, b: RouteOption): number {
  return (
    a.cost - b.cost ||
    fewerObjectsThenSteps(a.shape, b.shape, a.solution.steps.length, b.solution.steps.length) ||
    carrierRank(a) - carrierRank(b) ||
    (routeKey(a.code) < routeKey(b.code) ? -1 : routeKey(a.code) > routeKey(b.code) ? 1 : 0)
  );
}

/** The default route: the minimum of `compareRoutes`. `options` must not be empty. */
export function pickRoute(options: readonly RouteOption[]): RouteOption {
  return options.reduce((best, option) => (compareRoutes(option, best) < 0 ? option : best));
}

/**
 * Applies the teacher's choice to the enumerated routes. An absent request gives the default
 * silently; an unknown or no-longer-valid one gives the default and marks the solution
 * `routeFallback`. That is a fact about the preparation, not a line of the solution, so it is a
 * field and never a string in `warnings`: the warnings are shown over the answer, in front of
 * the class, and the field is for the route row to say it beside the route choice.
 * The result's `solution` carries `route` and, for two or more routes, `routes` (best first),
 * with labels built from the options, never from stored text.
 */
export function chooseRoute(options: readonly RouteOption[], requested?: RouteCode): Solution {
  const fallback = pickRoute(options);
  const found = requested ? options.find((o) => routeKey(o.code) === routeKey(requested)) : undefined;
  const chosen = found ?? fallback;
  const sorted = [...options].sort(compareRoutes);
  return {
    ...chosen.solution,
    route: chosen.code,
    ...(requested && !found ? { routeFallback: true as const } : {}),
    ...(options.length >= 2 ? { routes: sorted.map(({ code, label, cost }) => ({ code, label, cost })) } : {}),
  };
}

/** Label helpers for the producers; `names` are the current display names of the points, in order. */
export const routeLabels = {
  face: (name: string) => tr('через грань {{0}}', [name]),
  section: (name: string) => tr('через диагональное сечение {{0}}', [name]),
  /** A carrier reached by a trace through other diagonal sections: «через грань ABCD и диагональное сечение ABC₁D₁». */
  via: (carrier: string, sections: readonly string[]) =>
    tr('{{0}} и {{1}} {{2}}', [
      carrier,
      sections.length === 1 ? tr('диагональное сечение') : tr('диагональные сечения'),
      sections.join(tr(' и ')),
    ]),
  projection: (plane: string, line: string) => tr('параллельным проектированием на грань {{0}} вдоль {{1}}', [plane, line]),
  parallelPlane: (line: string) => tr('через плоскость, параллельную данной, через {{0}}', [line]),
  tracesFaces: () => tr('следами по граням'),
  tracesSection: (name: string) => tr('следами через диагональное сечение {{0}}', [name]),
  tracesSections: (names: readonly string[]) =>
    names.length === 1
      ? tr('следами через диагональное сечение {{0}}', [names[0]])
      : tr('следами через диагональные сечения {{0}}', [names.join(tr(' и '))]),
};
