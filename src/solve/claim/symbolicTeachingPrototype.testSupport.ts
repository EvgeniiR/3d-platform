/** Offline bounded mechanism prototype. No production search imports this module. */
import { compoundWork } from './compoundWork';
import { teachingRuleCoverage, TEACHING_WEIGHTS, type TeachingIdea } from './teachingQuality';
import { TEACHING_OBJECTIVE_VERSION } from './teachingObjective';
import type { Application, RuleId } from './types';
import { sectionIncumbentEmbeddingView, type SectionIncumbentEmbedding, type SectionIncumbentView } from '../sections/sectionIncumbentEmbedding';
import { sectionRootValueProfileView, type SectionRootValueProfile, type SectionRootValueProfileView } from '../sections/sectionRootValueProfile';
import {
  decodeFiniteSupportModel,
  finiteSupportArenaView,
  type FiniteSupportArena,
  type FiniteSupportArenaView,
  type FiniteSupportModel,
  type FiniteSupportProduction,
} from './finiteSupportArena';

export interface SymbolicLimits {
  readonly variables: number;
  readonly clauses: number;
  readonly literals: number;
  readonly bytes: number;
}
export const SYMBOLIC_LIMITS: SymbolicLimits = Object.freeze({
  variables: 100_000,
  clauses: 400_000,
  literals: 2_000_000,
  bytes: 16 * 1024 * 1024,
});
export class SymbolicLimit extends Error {
  constructor(readonly reason: keyof SymbolicLimits) {
    super(`Symbolic ${reason} capacity`);
  }
}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;

/** Tseitin circuit/PB compiler; all retained content is reserved before construction. */
export class BoundedCnf {
  readonly limits: SymbolicLimits;
  readonly truth: number;
  private stats: SymbolicLimits = { variables: 0, clauses: 0, literals: 0, bytes: 0 };
  private readonly rows: (readonly number[])[] = [];
  constructor(overrides: Partial<SymbolicLimits> = {}) {
    this.limits = Object.freeze({ ...SYMBOLIC_LIMITS, ...overrides });
    for (const key of Object.keys(this.limits) as (keyof SymbolicLimits)[])
      if (!(key in SYMBOLIC_LIMITS) || !natural(this.limits[key]) || this.limits[key] > SYMBOLIC_LIMITS[key])
        throw Error('Invalid symbolic capacity');
    this.truth = this.variable();
    this.clause([this.truth]);
  }
  statistics(): SymbolicLimits {
    return { ...this.stats };
  }
  reserve(bytes: number): void {
    if (!natural(bytes)) throw Error('Invalid symbolic reservation');
    this.take({ bytes });
  }
  private take(add: Partial<SymbolicLimits>): void {
    for (const key of Object.keys(add) as (keyof SymbolicLimits)[])
      if ((add[key] ?? 0) > this.limits[key] - this.stats[key]) throw new SymbolicLimit(key);
    this.stats = Object.fromEntries(
      (Object.keys(this.stats) as (keyof SymbolicLimits)[]).map((key) => [key, this.stats[key] + (add[key] ?? 0)]),
    ) as unknown as SymbolicLimits;
  }
  variable(): number {
    this.take({ variables: 1, bytes: 16 });
    return this.stats.variables;
  }
  clause(literals: readonly number[]): void {
    if (literals.some((literal) => !Number.isSafeInteger(literal) || !literal || Math.abs(literal) > this.stats.variables))
      throw Error('Foreign CNF literal');
    this.take({ clauses: 1, literals: literals.length, bytes: 32 + 8 * literals.length });
    this.rows.push(Object.freeze([...literals]));
  }
  and(literals: readonly number[]): number {
    this.reserve(16 + 8 * literals.length);
    if (literals.includes(-this.truth)) return -this.truth;
    const items = literals.filter((literal) => literal !== this.truth);
    if (!items.length) return this.truth;
    if (items.length === 1) return items[0];
    const result = this.variable();
    for (const literal of items) this.clause([-result, literal]);
    this.clause([result, ...items.map((literal) => -literal)]);
    return result;
  }
  or(literals: readonly number[]): number {
    this.reserve(16 + 8 * literals.length);
    return -this.and(literals.map((literal) => -literal));
  }
  exactlyOne(literals: readonly number[], gate = this.truth): void {
    this.reserve(32 + 8 * literals.length);
    this.clause([-gate, ...literals]);
    for (let a = 0; a < literals.length; a++) {
      this.clause([-literals[a], gate]);
      for (let b = a + 1; b < literals.length; b++) this.clause([-literals[a], -literals[b]]);
    }
  }
  /** Saturated threshold recurrence; integer weights, exact for every assignment. */
  atMost(terms: readonly { readonly literal: number; readonly weight: number }[], maximum: number): void {
    if (!Number.isSafeInteger(maximum) || terms.some(({ weight }) => !natural(weight))) throw Error('Invalid PB bound');
    if (maximum < 0) {
      this.clause([]);
      return;
    }
    const total = terms.reduce((sum, { weight }) => sum + weight, 0);
    if (!Number.isSafeInteger(total)) throw Error('Unsafe PB total');
    if (maximum >= total) return;
    // This is an explicit compiler support boundary, not a truncation of the sum.
    if (maximum > 4096) throw Error('Unsupported PB threshold width');
    const width = maximum + 1;
    this.reserve(16 + 8 * (width + 1));
    let before: number[] = Array.from({ length: width + 1 }, (_, k) => (k ? -this.truth : this.truth));
    for (const { literal, weight } of terms) {
      this.reserve(16 + 8 * (width + 1));
      const after = [this.truth];
      for (let k = 1; k <= width; k++)
        after.push(this.or([before[k], this.and([literal, before[Math.max(0, k - weight)]])]));
      before = after;
    }
    this.clause([-before[width]]);
  }
  /** Borrowed immutable rows; the array itself never escapes mutable ownership. */
  acceptsAssignment(assignment: ReadonlySet<number>): boolean {
    if ([...assignment].some((variable) => !Number.isSafeInteger(variable) || variable < 1 || variable > this.stats.variables)) return false;
    return this.rows.every((row) => row.some((literal) => literal > 0 ? assignment.has(literal) : !assignment.has(-literal)));
  }
  snapshot(): { readonly variables: number; readonly clauses: readonly (readonly number[])[] } {
    this.reserve(32 + 8 * this.rows.length);
    return Object.freeze({ variables: this.stats.variables, clauses: Object.freeze([...this.rows]) });
  }
  dimacs(): string {
    // Safe upper bound on decimal literal/header length; charge before building strings.
    this.reserve(128 + 24 * this.stats.literals + 8 * this.stats.clauses);
    return `p cnf ${this.stats.variables} ${this.rows.length}\n${this.rows.map((row) => `${row.join(' ')} 0\n`).join('')}`;
  }
}

export type SymbolicAssignment = ReadonlySet<number>;
export const literalValue = (model: SymbolicAssignment, literal: number): boolean =>
  literal > 0 ? model.has(literal) : !model.has(-literal);
export interface SymbolicChoice {
  readonly literal: number;
  readonly production: FiniteSupportProduction;
  readonly children: readonly SymbolicOccurrence[];
}
export interface SymbolicOccurrence {
  readonly family: number;
  readonly active: number;
  readonly parentRule: string | undefined;
  readonly choices: readonly SymbolicChoice[];
}
export interface CompiledSymbolicArena {
  readonly arena: FiniteSupportArena;
  readonly source: FiniteSupportArenaView;
  readonly cnf: BoundedCnf;
  readonly roots: readonly SymbolicOccurrence[];
  /** Only these semantic choice literals enter a model block, never Tseitin witnesses. */
  readonly choices: readonly number[];
}
const compiledOwners = new WeakSet<CompiledSymbolicArena>();

export type SymbolicCompilation =
  | { readonly status: 'compiled'; readonly compiled: CompiledSymbolicArena }
  | { readonly status: 'inconclusive'; readonly reason: keyof SymbolicLimits }
  | { readonly status: 'unsupported'; readonly reason: string };

/** Unroll finite grammar addresses, not complete Cartesian support combinations. */
export function compileSymbolicArena(arena: FiniteSupportArena, limits: Partial<SymbolicLimits> = {}): SymbolicCompilation {
  try {
    const source = finiteSupportArenaView(arena),
      cnf = new BoundedCnf(limits),
      semantic: number[] = [];
    const occurrence = (family: number, active: number, parentRule?: string, depth = 1): SymbolicOccurrence => {
      const member = source.families[family];
      if (!member) throw Error('Foreign symbolic family');
      if (depth > source.depth && member.productions.length) throw Error('Changed arena depth');
      cnf.reserve(80 + 8 * member.productions.length);
      const choices: SymbolicChoice[] = [];
      for (const productionId of member.productions) {
        const production = source.productions[productionId];
        if (!production || production.family !== family) throw Error('Foreign symbolic production');
        cnf.reserve(80 + 16 * production.children.length);
        const literal = cnf.variable();
        semantic.push(literal);
        choices.push(
          Object.freeze({
            literal,
            production,
            children: Object.freeze(
              production.children.map((child) => occurrence(child, literal, production.edge.rule, depth + 1)),
            ),
          }),
        );
      }
      cnf.exactlyOne(choices.map((choice) => choice.literal), active);
      return Object.freeze({ family, active, parentRule, choices: Object.freeze(choices) });
    };
    cnf.reserve(64 + 16 * source.roots.length);
    const rootVariables = source.roots.map(() => cnf.variable());
    semantic.push(...rootVariables);
    cnf.exactlyOne(rootVariables);
    const roots = source.roots.map((family, i) => occurrence(family, rootVariables[i]));
    const compiled = Object.freeze({ arena, source, cnf, roots: Object.freeze(roots), choices: Object.freeze(semantic) });
    compiledOwners.add(compiled);
    return { status: 'compiled', compiled };
  } catch (error) {
    return error instanceof SymbolicLimit
      ? { status: 'inconclusive', reason: error.reason }
      : { status: 'unsupported', reason: String(error) };
  }
}

/** Construct only a selected postorder model; A remains the sole structural decoder. */
export function decodeSymbolicAssignment(compiled: CompiledSymbolicArena, assignment: SymbolicAssignment) {
  if (finiteSupportArenaView(compiled.arena) !== compiled.source) throw Error('Changed symbolic arena');
  if (!compiled.cnf.acceptsAssignment(assignment)) throw Error('CNF model does not satisfy every clause');
  const nodes: { inference: number; premises: { node: number; output: number }[] }[] = [];
  const selected = (occurrence: SymbolicOccurrence): { node: number; output: number } => {
    const choices = occurrence.choices.filter((choice) => literalValue(assignment, choice.literal));
    if (choices.length !== 1) throw Error('Nonfunctional symbolic assignment');
    const choice = choices[0];
    compiled.cnf.reserve(64 + 16 * choice.children.length);
    const premises = choice.children.map(selected),
      node = nodes.length;
    nodes.push({ inference: choice.production.inference, premises });
    return { node, output: choice.production.output };
  };
  const roots = compiled.roots.filter((root) => literalValue(assignment, root.active));
  if (roots.length !== 1) throw Error('Nonfunctional symbolic root');
  const root = selected(roots[0]);
  const model: FiniteSupportModel = { nodes, root };
  return { model, decoded: decodeFiniteSupportModel(compiled.arena, model) };
}

export function blockSymbolicAssignment(compiled: CompiledSymbolicArena, assignment: SymbolicAssignment): void {
  compiled.cnf.clause(compiled.choices.map((literal) => (literalValue(assignment, literal) ? -literal : literal)));
}

/** Strict CLI protocol: both SAT status and a complete truth assignment are required. */
export function parseDimacsResult(output: string, exitCode: number, cnf: BoundedCnf):
  | { readonly status: 'sat'; readonly assignment: SymbolicAssignment }
  | { readonly status: 'unsat' }
  | { readonly status: 'inconclusive' } {
  const variables = cnf.statistics().variables;
  const statuses = output.split('\n').filter((line) => line.startsWith('s '));
  if (exitCode === 20 && statuses.length === 1 && statuses[0] === 's UNSATISFIABLE') return { status: 'unsat' };
  if (exitCode !== 10 || statuses.length !== 1 || statuses[0] !== 's SATISFIABLE') return { status: 'inconclusive' };
  const values = new Map<number, boolean>();
  let terminated = false;
  for (const line of output.split('\n').filter((line) => line.startsWith('v '))) {
    if (terminated) return { status: 'inconclusive' };
    const tokens = line.slice(2).trim().split(/\s+/);
    for (let at = 0; at < tokens.length; at++) {
      const token = tokens[at];
      if (token === '0') {
        if (at !== tokens.length - 1) return { status: 'inconclusive' };
        terminated = true;
        continue;
      }
      if (!/^-?[1-9]\d*$/.test(token)) return { status: 'inconclusive' };
      const literal = Number(token);
      if (!Number.isSafeInteger(literal) || Math.abs(literal) > variables) return { status: 'inconclusive' };
      const before = values.get(Math.abs(literal));
      if (before !== undefined && before !== (literal > 0)) return { status: 'inconclusive' };
      values.set(Math.abs(literal), literal > 0);
    }
  }
  if (!terminated || values.size !== variables) return { status: 'inconclusive' };
  const assignment = new Set([...values].filter(([, value]) => value).map(([variable]) => variable));
  return cnf.acceptsAssignment(assignment) ? { status: 'sat', assignment } : { status: 'inconclusive' };
}

/** Exact primitive event annotations for the observed original arena's compound-NONE bindings. */
const FEATURE_PRIMITIVES: ReadonlySet<RuleId> = new Set([
  'area.heron', 'area.right-triangle', 'definition.box', 'incidence.definition',
  'incidence.line-in-plane', 'incidence.noncollinear-plane', 'metric.congruent-right-triangles',
  'metric.equal-segment', 'metric.pythagoras', 'perpendicular.plane-direction', 'position.native-outside',
  'section.area-fan', 'section.area-goal', 'section.area-partition', 'section.area-rectangle',
  'section.boundary', 'section.direction-contained', 'section.native-face', 'section.parallel-membership',
  'section.parallelogram', 'section.plane-definition', 'section.polygon-partition', 'section.shape', 'source.admit',
]);
const FEATURE_IDEAS: readonly TeachingIdea[] = Object.freeze([
  'construction', 'parallel-ratio', 'congruence-similarity', 'right-triangle', 'metric',
  'perpendicular-projection', 'area', 'volume', 'classification', 'boundary',
]);
// Source guard on teachingQuality's union edges, not a second primitive idea table.
const FEATURE_TRANSPORTS: ReadonlySet<RuleId> = new Set([
  'metric.equal-segment', 'section.equal-length', 'section.scale-as-division', 'section.division-scale',
]);
interface FeatureEvent { readonly idea: TeachingIdea; readonly technique: RuleId }
export interface TeachingFeatureLowerBounds {
  readonly version: typeof TEACHING_OBJECTIVE_VERSION;
  readonly arena: FiniteSupportArena;
  readonly source: FiniteSupportArenaView;
  readonly scope: 'measured-current-lower-bound';
  readonly ideas: readonly { readonly bin: string; readonly literal: number }[];
  readonly transitions: readonly { readonly from: TeachingIdea; readonly to: TeachingIdea; readonly literal: number }[];
  readonly terms: readonly { readonly literal: number; readonly weight: number }[];
  readonly drawing: 0;
  readonly repetition: 0;
}

/** Possible transport intermediates can join different techniques of the same idea. */
export function teachingPresenceBin(idea: TeachingIdea, technique: RuleId, transportIdeas: ReadonlySet<TeachingIdea>): string {
  return idea === 'construction' || transportIdeas.has(idea) ? idea : `${idea}/${technique}`;
}

/**
 * Source-proved presence bounds, never occurrence sums: normalized duplicate applications cannot
 * create a bin or transition-pair type absent from their normalized concrete DAG.
 */
export function compileTeachingFeatureLowerBounds(compiled: CompiledSymbolicArena):
  | { readonly status: 'compiled'; readonly features: TeachingFeatureLowerBounds }
  | Exclude<SymbolicCompilation, { readonly status: 'compiled' }> {
  try {
    if (!compiledOwners.has(compiled) || finiteSupportArenaView(compiled.arena) !== compiled.source)
      throw Error('Foreign symbolic feature source');
    const { cnf, source } = compiled;
    cnf.reserve(128 + 96 * source.registry.length);
    const specs = new Map(source.registry.map((spec) => [spec.id, spec]));
    const annotations = new Map<SymbolicChoice, FeatureEvent | undefined>(),
      transportIdeas = new Set<TeachingIdea>();
    const inspect = (site: SymbolicOccurrence): void => {
      for (const choice of site.choices) {
        const edge = choice.production.edge, spec = specs.get(edge.rule);
        cnf.reserve(192);
        if (!FEATURE_PRIMITIVES.has(edge.rule) || edge.binding.kind !== edge.rule || !spec)
          throw Error('Unsupported teaching primitive annotation');
        const app: Application = {
          id: 'feature:primitive', snapshot: source.snapshot.id, rule: edge.rule, revision: edge.revision,
          binding: edge.binding, outputs: edge.conclusions, introduces: edge.introduces, premises: [],
        };
        // The whitelist proves NONE for every needed subset; this also checks its full-output result.
        const work = compoundWork(source.snapshot, app, edge.conclusions);
        if (work.techniques !== undefined || work.scalarReadings?.length || work.lengths.length || work.angles?.length ||
          work.ratios?.length || work.lines.length || work.points.length || work.projectionPoints?.length)
          throw Error('Changed compound-NONE teaching profile');
        const idea = teachingRuleCoverage(spec);
        if (idea === 'unmapped' || idea === 'construction') throw Error('Unsupported teaching event coverage');
        const event = idea === 'definition' || idea === 'identity' ||
          (edge.binding.kind === 'section.area-fan' && edge.binding.triangles.length === 1)
          ? undefined : Object.freeze({ idea, technique: edge.rule });
        annotations.set(choice, event);
        if (event && FEATURE_TRANSPORTS.has(event.technique)) transportIdeas.add(event.idea);
        for (const child of choice.children) inspect(child);
      }
    };
    for (const root of compiled.roots) inspect(root);
    cnf.reserve(256 + 80 * FEATURE_IDEAS.length * FEATURE_IDEAS.length);
    const bins = new Map<string, number[]>(),
      pairs = new Map<string, { from: TeachingIdea; to: TeachingIdea; literals: number[] }>();
    const frontier = (site: SymbolicOccurrence): readonly number[] => {
      cnf.reserve(96 + 16 * FEATURE_IDEAS.length + 80 * site.choices.length);
      const results: number[][] = FEATURE_IDEAS.map(() => []);
      for (const choice of site.choices) {
        cnf.reserve(96 + 16 * choice.children.length + 32 * FEATURE_IDEAS.length);
        const children = choice.children.map(frontier), own = annotations.get(choice);
        if (own) {
          cnf.reserve(128 + 2 * (own.idea.length + own.technique.length));
          const bin = teachingPresenceBin(own.idea, own.technique, transportIdeas);
          const literals = bins.get(bin) ?? [];
          literals.push(choice.literal); bins.set(bin, literals);
        }
        // Prepay all ten temporary child-bit vectors before any children.map below.
        cnf.reserve(8 * FEATURE_IDEAS.length * children.length);
        for (let at = 0; at < FEATURE_IDEAS.length; at++) {
          const idea = FEATURE_IDEAS[at];
          if (own) {
            results[at].push(idea === own.idea ? choice.literal : -cnf.truth);
            if (idea !== own.idea) {
              const literal = cnf.and([choice.literal, cnf.or(children.map((child) => child[at]))]);
              cnf.reserve(160 + 2 * (idea.length + own.idea.length));
              const key = `${idea}/${own.idea}`;
              const pair = pairs.get(key) ?? { from: idea, to: own.idea, literals: [] };
              pair.literals.push(literal); pairs.set(key, pair);
            }
          } else results[at].push(cnf.and([choice.literal, cnf.or(children.map((child) => child[at]))]));
        }
      }
      return Object.freeze(results.map((literals) => cnf.or(literals)));
    };
    for (const root of compiled.roots) frontier(root);
    cnf.reserve(128 + 192 * (bins.size + pairs.size));
    const ideas = Object.freeze([...bins].map(([bin, literals]) => Object.freeze({ bin, literal: cnf.or(literals) }))),
      transitions = Object.freeze([...pairs.values()].map(({ from, to, literals }) => Object.freeze({ from, to, literal: cnf.or(literals) })));
    cnf.reserve(32 + 48 * (ideas.length + transitions.length));
    const terms = Object.freeze([
      ...ideas.map(({ literal }) => Object.freeze({ literal, weight: TEACHING_WEIGHTS.ideas })),
      ...transitions.map(({ literal }) => Object.freeze({ literal, weight: TEACHING_WEIGHTS.transitions })),
    ]);
    return { status: 'compiled', features: Object.freeze({
      version: TEACHING_OBJECTIVE_VERSION, arena: compiled.arena, source, scope: 'measured-current-lower-bound',
      ideas, transitions, terms, drawing: 0, repetition: 0,
    }) };
  } catch (error) {
    return error instanceof SymbolicLimit ? { status: 'inconclusive', reason: error.reason } : { status: 'unsupported', reason: String(error) };
  }
}

export interface SectionSymbolicEvidence {
  readonly incumbent?: SectionIncumbentEmbedding;
}

/** Trusted section evidence is consumed, while original score/N pruning stays closed. */
export function compileSectionSymbolicProfile(profile: SectionRootValueProfile, limits: Partial<SymbolicLimits> = {}, evidence: SectionSymbolicEvidence = {}):
  | { readonly status: 'compiled'; readonly compiled: CompiledSymbolicArena; readonly rootProfile: SectionRootValueProfileView; readonly optimization: SectionRootValueProfileView['optimization']; readonly features: TeachingFeatureLowerBounds; readonly currentIncumbent: () => SectionIncumbentView | undefined }
  | Exclude<SymbolicCompilation, { readonly status: 'compiled' }> {
  try {
    const rootProfile = sectionRootValueProfileView(profile), incumbent = evidence.incumbent;
    // A numeric view is never retained as authority: locale/source validity is checked at each use.
    const currentIncumbent = (): SectionIncumbentView | undefined => {
      if (sectionRootValueProfileView(profile) !== rootProfile) throw Error('Changed symbolic section profile');
      if (incumbent === undefined) return undefined;
      const view = sectionIncumbentEmbeddingView(incumbent);
      if (view.profile !== profile || view.rootProfile !== rootProfile ||
        view.rootProfile.arena !== rootProfile.arena || view.rootProfile.source !== rootProfile.source)
        throw Error('Foreign symbolic section incumbent');
      return view;
    };
    currentIncumbent();
    if (rootProfile.objectiveVersion !== TEACHING_OBJECTIVE_VERSION ||
      Object.entries(TEACHING_WEIGHTS).some(([key, value]) => rootProfile.weights[key as keyof typeof TEACHING_WEIGHTS] !== value))
      throw Error('Unsupported current teaching feature weights');
    const result = compileSymbolicArena(rootProfile.arena, limits);
    if (result.status !== 'compiled') return result;
    const features = compileTeachingFeatureLowerBounds(result.compiled);
    return features.status === 'compiled'
      ? { ...result, features: features.features, rootProfile, optimization: rootProfile.optimization, currentIncumbent }
      : features;
  } catch (error) {
    return { status: 'unsupported', reason: String(error) };
  }
}
