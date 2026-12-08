import { tr } from '../i18n/messages';
/**
 * Routes of a school solution: a route is a valid argument of one
 * method that differs from another in its auxiliary constructions — the carrier plane (a face
 * or a diagonal section), a projection, or the parallel-plane pair. Mirror walks and letter
 * choices are not routes. Uncertified route proposals are priced by `STEP_WEIGHT`. The teacher can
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

/** A mathematical event of a route. Grouping events into printed steps does not change this ledger. */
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
 * Each weight counts the mathematical facts or constructions the class must establish.
 * Every event remains in the ledger when several events share one printed step.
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
  /** The route ends in a school argument; such a route is ordered before one that has a coordinate tail. */
  finished?: boolean;
  solution: Solution;
}

/** Mathematical event work and auxiliary construction burden are independent of printed grouping. */
export function compareShapes(a: readonly StepKind[], b: readonly StepKind[]): number {
  return routeCost(a) - routeCost(b) || auxiliaryObjects(a) - auxiliaryObjects(b);
}

/** Equal mathematical work is ordered by semantic route identity, never by rendered steps or carrier recipes. */
export function compareRoutes(
  a: Pick<RouteOption, 'code' | 'shape' | 'finished'>,
  b: Pick<RouteOption, 'code' | 'shape' | 'finished'>,
): number {
  return (
    Number(!a.finished) - Number(!b.finished) ||
    compareShapes(a.shape, b.shape) ||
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
export function chooseRoute<T extends RouteOption>(
  options: readonly T[],
  requested?: RouteCode,
  compare: (first: T, second: T) => number = compareRoutes,
): Solution {
  const sorted = [...options].sort(compare);
  const fallback = sorted[0];
  const found = requested ? options.find((o) => routeKey(o.code) === routeKey(requested)) : undefined;
  const chosen = found ?? fallback;
  return {
    ...chosen.solution,
    route: chosen.code,
    routeLabel: chosen.label,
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
  parallelPlane: (line: string) => tr('через плоскость, параллельную данной и проходящую через {{0}}', [line]),
  tracesFaces: () => tr('следами по граням'),
  tracesAuxiliaryPlanes: (names: readonly string[]) => tr('следами через вспомогательные плоскости {{0}}', [names.join(tr(' и '))]),
  tracesSection: (name: string) => tr('следами через диагональное сечение {{0}}', [name]),
  tracesSections: (names: readonly string[]) =>
    names.length === 1
      ? tr('следами через диагональное сечение {{0}}', [names[0]])
      : tr('следами через диагональные сечения {{0}}', [names.join(tr(' и '))]),
};
