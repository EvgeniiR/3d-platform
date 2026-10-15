import { tr } from '../i18n/messages';
import type { Rad } from '../math/rad';
import { argumentShape, compareShapes } from './routes';
import { printedShape } from './schoolFinish';
import { type SchoolProof } from './schoolProof';
import { SchoolProofError } from './schoolProofError';
import type { Cue, SolutionMethod, SolutionStep } from './types';

/**
 * How the school method chooses between arguments for one question.
 *
 * A route is a way of arguing; a plan says how the routes of one case compete. The competition
 * is declared as data, never implied by `return`, `??` or `try`/`catch` around a list:
 *   - `cheapest`: every route is built, and the one that prints fewest steps and builds fewest
 *     points wins (`routes.ts`); equal routes go to the one listed first;
 *   - `first`: a pedagogical preference, the first route that builds is printed.
 * `RouteTrace` records what each route did, so a route no task reaches is visible to a test.
 *
 * Every attempt is built on a fork of the proof (`SchoolProof.fork`, D-100), and only the one that is
 * printed is adopted: what a route that lost wrote, a point, a fact or a letter, is gone with
 * it, so the argument that wins reads nothing a rival left behind and its text does not depend
 * on the order the routes were tried in. The order of a list decides one thing, a tie.
 *
 * Three more tools serve the same rule where a plan does not fit: `Candidates` for the loops inside a
 * route that try every reading of a figure, `onFork` and `tryOnFork` for one attempt that is kept or
 * dropped whole, and `cheapest` for derivations built from facts alone that write nothing to the proof.
 */

export type SchoolMethod = Exclude<SolutionMethod, 'coordinate'>;

/** An argument for an angle or a distance: what `solution()` of `schoolText.ts` takes. */
export interface Argument {
  steps: SolutionStep[];
  answer: string;
  cues: Cue[];
  /** The squared cosine of an angle the argument found, for an argument that goes on with it. */ cosSq?: Rad | null;
}

export interface RouteEvent {
  route: string;
  /** `skipped`: the route did not apply; `null`: it built nothing; `refused`: it threw a refusal; `built`: it lost; `won`: it was printed. */
  outcome: 'skipped' | 'null' | 'refused' | 'built' | 'won';
  /** The number of steps the argument prints, for a route that was built. */
  printed?: number;
  /** The number of points the printed argument constructs, for a route that was built; with `printed` it is what the choice between routes compares. */
  constructed?: number;
}
export interface RouteTrace {
  record(event: RouteEvent): void;
}
/** What a plan runs under. `trace` is set only by a test: production pays nothing for it. */
export interface Ctx {
  method: SchoolMethod;
  trace?: RouteTrace;
}

export interface RouteSpec<Q, T = Argument> {
  /** Stable id, used by the trace and the reachability test: `skew.perpendicular-plane`. */
  id: string;
  /** The methods the route belongs to; absent for every method. */
  methods?: readonly SchoolMethod[];
  /** An exact precheck that writes nothing; `false` means this configuration is not the route's (`skipped`). */
  applies?(q: Q, proof: SchoolProof): boolean;
  /** `null` means the route does not apply; a `SchoolProofError` is a refusal with a reason. */
  build(q: Q, proof: SchoolProof, ctx: Ctx): T | null;
}
export type Plan<Q, T = Argument> =
  { cheapest: readonly (RouteSpec<Q, T> | Plan<Q, T>)[] } | { first: readonly (RouteSpec<Q, T> | Plan<Q, T>)[] };

interface Built {
  steps: SolutionStep[];
}

/** The options best first (equal ones in the order given), and what each prints. */
function rank(proof: SchoolProof, options: readonly Built[]): { order: number[]; printed: number[]; constructed: number[] } {
  const printed: number[] = [],
    built: number[] = [],
    shapes: ReturnType<typeof argumentShape>[] = [];
  options.forEach((option) => {
    const { steps, constructed } = printedShape(proof, option.steps);
    printed.push(steps);
    built.push(constructed);
    shapes.push(argumentShape(steps, constructed));
  });
  // The comparison is lexicographic, so a stable sort keeps the listed order of equals and its first element is what a scan for the strictly smaller finds.
  const order = options.map((_, index) => index).sort((a, b) => compareShapes(shapes[a], shapes[b], printed[a], printed[b]));
  return { order, printed, constructed: built };
}

const isRoute = <Q, T>(entry: RouteSpec<Q, T> | Plan<Q, T>): entry is RouteSpec<Q, T> => 'build' in entry;

/** The ids of every route of a plan, those of the plans inside it included. */
export function routeIds<Q, T>(plan: Plan<Q, T>): string[] {
  const entries = 'first' in plan ? plan.first : plan.cheapest;
  return entries.flatMap((entry) => (isRoute(entry) ? [entry.id] : routeIds(entry)));
}

/** What `build` makes on a fork of the proof, which becomes the proof; a refusal leaves the proof as it was. */
export function onFork<T>(proof: SchoolProof, build: (fork: SchoolProof) => T): T {
  const fork = proof.fork(),
    value = build(fork);
  proof.adopt(fork);
  return value;
}
/** As `onFork`, and `null` (the attempt does not apply) leaves the proof as it was too. */
export function tryOnFork<T>(proof: SchoolProof, build: (fork: SchoolProof) => T | null): T | null {
  const fork = proof.fork(),
    value = build(fork);
  if (value !== null) proof.adopt(fork);
  return value;
}

/**
 * The cheapest of arguments that were built from facts alone and wrote nothing into the proof (the
 * derivations of `parallelProof.ts`): the one that prints fewest steps, then builds fewest points,
 * the first of equals. It is the measure `runPlan` ranks routes by, so a search that weighs
 * derivations and a plan that weighs routes agree on which argument is shorter (D-100).
 */
export function cheapest<T>(proof: SchoolProof, options: readonly (T | null)[], stepsOf: (option: T) => SolutionStep[]): T | null {
  const found = options.filter((option): option is T => option !== null);
  if (found.length < 2) return found[0] ?? null;
  return found[
    rank(
      proof,
      found.map((option) => ({ steps: stepsOf(option) })),
    ).order[0]
  ];
}

/**
 * Arguments for one question that are built one after another, each on a fork of the proof, so
 * that the one printed is the only one whose writes stay (`best`). For the loops inside a route
 * that try every way of reading a figure and keep the shortest.
 */
export class Candidates<T extends Built> {
  private readonly built: { value: T; fork: SchoolProof }[] = [];
  private firstRefusal: SchoolProofError | undefined;
  constructor(private readonly proof: SchoolProof) {}
  /** The first refusal an attempt ended in, for the message when no attempt builds. */
  get refusal(): SchoolProofError | undefined {
    return this.firstRefusal;
  }
  /**
   * Builds one candidate on a fork of the proof, or of `from` when the candidates share a first
   * part that was built on a fork of their own; a refusal or `null` leaves no candidate and nothing
   * in the proof. `build` takes the fork where the caller's own proof would stand, under the same
   * name, so that the argument reads as it did before the fork.
   */
  attempt(build: (fork: SchoolProof) => T | null, from: SchoolProof = this.proof): void {
    const fork = from.fork();
    let value: T | null;
    try {
      value = build(fork);
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      this.firstRefusal ??= error;
      return;
    }
    if (value) this.built.push({ value, fork });
  }
  /** A candidate built by hand on `fork`, which must come from the proof (a fork of a fork is as good). */
  add(value: T, fork: SchoolProof): void {
    this.built.push({ value, fork });
  }
  get values(): readonly T[] {
    return this.built.map((candidate) => candidate.value);
  }
  /** Every candidate, the one that prints fewest steps first and equal ones in the order they were built; nothing is adopted. */
  ranked(): T[] {
    return rank(this.proof, this.values).order.map((index) => this.built[index].value);
  }
  /** Makes the proof what the candidate `value` wrote; the candidate must be one of these. */
  adopt(value: T): void {
    const found = this.built.find((candidate) => candidate.value === value);
    if (found) this.proof.adopt(found.fork);
  }
  /**
   * The candidate that prints fewest steps (the first of equals), its fork adopted as the proof; `null` for none.
   * `raw` counts the steps as built instead of as printed, for the two choices whose printed count misleads (`volume`'s
   * base and the rhombus area of `schoolArea.ts`): there the printed count prefers a candidate with fewer constructed
   * points or merged steps, and the whole solution then prints far more than the candidate that was shorter as built.
   */
  best(count: 'printed' | 'raw' = 'printed'): T | null {
    let best = -1;
    if (count === 'raw')
      this.built.forEach((candidate, index) => {
        if (best < 0 || candidate.value.steps.length < this.built[best].value.steps.length) best = index;
      });
    else best = rank(this.proof, this.values).order[0] ?? -1;
    if (best < 0) return null;
    this.proof.adopt(this.built[best].fork);
    return this.built[best].value;
  }
}

/**
 * Runs a plan on the proof as it stands, and leaves in it what the printed route wrote.
 *
 * `cheapest` builds every route in listed order, each on a fork, each refusal kept (the first
 * is the message when nothing builds), and prints the shortest. `first` stops at the first route
 * that builds, and at a refusal: what stands after a refusing route is not tried. A route that
 * applies to neither the method nor the configuration is skipped.
 */
export function runPlan<Q, T extends Built>(plan: Plan<Q, T>, q: Q, proof: SchoolProof, ctx: Ctx): T {
  const first = 'first' in plan,
    entries = first ? plan.first : plan.cheapest;
  const record = (route: string, outcome: RouteEvent['outcome'], printed?: { steps: number; constructed: number }): void =>
    route === ''
      ? undefined
      : ctx.trace?.record({
          route,
          outcome,
          ...(printed === undefined ? {} : { printed: printed.steps, constructed: printed.constructed }),
        });
  const built: { route: string; value: T; fork: SchoolProof }[] = [];
  let refusal: SchoolProofError | undefined;
  for (const entry of entries) {
    const route = isRoute(entry) ? entry.id : '';
    if (isRoute(entry) && ((entry.methods && !entry.methods.includes(ctx.method)) || (entry.applies && !entry.applies(q, proof)))) {
      record(route, 'skipped');
      continue;
    }
    const fork = proof.fork();
    let value: T | null;
    try {
      value = isRoute(entry) ? entry.build(q, fork, ctx) : runPlan(entry, q, fork, ctx);
    } catch (error) {
      if (!(error instanceof SchoolProofError)) throw error;
      record(route, 'refused');
      if (first) throw error;
      refusal ??= error;
      continue;
    }
    if (!value) {
      record(route, 'null');
      continue;
    }
    if (first) {
      proof.adopt(fork);
      record(route, 'won', ctx.trace ? printedShape(proof, value.steps) : undefined);
      return value;
    }
    built.push({ route, value, fork });
  }
  const { order, printed, constructed } = rank(
    proof,
    built.map((option) => option.value),
  );
  const best = order[0] ?? -1;
  if (best < 0) throw refusal ?? new SchoolProofError(tr('Для этих данных школьный вывод не построен.'));
  built.forEach((option, index) =>
    record(option.route, index === best ? 'won' : 'built', { steps: printed[index], constructed: constructed[index] }),
  );
  proof.adopt(built[best].fork);
  return built[best].value;
}
