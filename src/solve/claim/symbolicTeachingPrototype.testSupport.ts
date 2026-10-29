/** Offline bounded mechanism prototype. No production search imports this module. */
import {
  originalSectionDrawingBoundView,
  type OriginalSectionDrawingBound,
  type OriginalSectionDrawingBoundView,
} from '../bench/originalSectionDrawingBound';
import { PROOF_QUALITY_MANIFEST } from './proofQuality';
import { compoundWork } from './compoundWork';
import { teachingRuleCoverage, SECTION_TEACHING_WEIGHTS, type TeachingIdea } from './teachingQuality';
import { TEACHING_OBJECTIVE_VERSION } from './teachingObjective';
import type { Application, RuleId } from './types';
import {
  sectionIncumbentEmbeddingView,
  type SectionIncumbentEmbedding,
  type SectionIncumbentView,
} from '../sections/sectionIncumbentEmbedding';
import {
  sectionRootValueProfileView,
  type SectionRootValueProfile,
  type SectionRootValueProfileView,
} from '../sections/sectionRootValueProfile';
import {
  decodeFiniteSupportModel,
  finiteSupportArenaView,
  type FiniteSupportArena,
  type FiniteSupportArenaView,
  type FiniteSupportModel,
  type FiniteSupportProduction,
} from './finiteSupportArena';

import { BoundedCnf, SymbolicLimit, literalValue, type SymbolicLimits, type SymbolicAssignment } from './boundedCnf';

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
const compiledTruths = new WeakMap<CompiledSymbolicArena, number>();

/** Pure ownership accessor; it neither expands the grammar nor mutates its circuit. */
export function symbolicArenaSource(compiled: CompiledSymbolicArena): FiniteSupportArenaView {
  if (
    !compiledOwners.has(compiled) ||
    finiteSupportArenaView(compiled.arena) !== compiled.source ||
    compiled.cnf.truth !== compiledTruths.get(compiled)
  )
    throw Error('Foreign symbolic source');
  return compiled.source;
}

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
            children: Object.freeze(production.children.map((child) => occurrence(child, literal, production.edge.rule, depth + 1))),
          }),
        );
      }
      cnf.exactlyOne(
        choices.map((choice) => choice.literal),
        active,
      );
      return Object.freeze({ family, active, parentRule, choices: Object.freeze(choices) });
    };
    cnf.reserve(64 + 16 * source.roots.length);
    const rootVariables = source.roots.map(() => cnf.variable());
    semantic.push(...rootVariables);
    cnf.exactlyOne(rootVariables);
    const roots = source.roots.map((family, i) => occurrence(family, rootVariables[i]));
    const compiled = Object.freeze({ arena, source, cnf, roots: Object.freeze(roots), choices: Object.freeze(semantic) });
    compiledTruths.set(compiled, cnf.truth);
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

/** Exact primitive event annotations for the observed original arena's compound-NONE bindings. */
const FEATURE_PRIMITIVES: ReadonlySet<RuleId> = new Set([
  'area.heron',
  'area.right-triangle',
  'definition.box',
  'incidence.definition',
  'incidence.line-in-plane',
  'incidence.noncollinear-plane',
  'metric.congruent-right-triangles',
  'metric.equal-segment',
  'metric.pythagoras',
  'perpendicular.plane-direction',
  'position.native-outside',
  'section.area-fan',
  'section.area-goal',
  'section.area-partition',
  'section.area-rectangle',
  'section.boundary',
  'section.direction-contained',
  'section.native-face',
  'section.parallel-membership',
  'section.parallelogram',
  'section.plane-definition',
  'section.polygon-partition',
  'section.shape',
  'source.admit',
]);
const FEATURE_IDEAS: readonly TeachingIdea[] = Object.freeze([
  'construction',
  'parallel-ratio',
  'congruence-similarity',
  'right-triangle',
  'metric',
  'perpendicular-projection',
  'area',
  'volume',
  'classification',
  'boundary',
]);
// Source guard on teachingQuality's union edges, not a second primitive idea table.
const FEATURE_TRANSPORTS: ReadonlySet<RuleId> = new Set([
  'metric.equal-segment',
  'section.equal-length',
  'section.scale-as-division',
  'section.division-scale',
]);
interface FeatureEvent {
  readonly idea: TeachingIdea;
  readonly technique: RuleId;
}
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
export function compileTeachingFeatureLowerBounds(
  compiled: CompiledSymbolicArena,
):
  | { readonly status: 'compiled'; readonly features: TeachingFeatureLowerBounds }
  | Exclude<SymbolicCompilation, { readonly status: 'compiled' }> {
  try {
    const source = symbolicArenaSource(compiled),
      cnf = compiled.cnf;
    cnf.reserve(128 + 96 * source.registry.length);
    const specs = new Map(source.registry.map((spec) => [spec.id, spec]));
    const annotations = new Map<SymbolicChoice, FeatureEvent | undefined>(),
      transportIdeas = new Set<TeachingIdea>();
    const inspect = (site: SymbolicOccurrence): void => {
      for (const choice of site.choices) {
        const edge = choice.production.edge,
          spec = specs.get(edge.rule);
        cnf.reserve(192);
        if (!FEATURE_PRIMITIVES.has(edge.rule) || edge.binding.kind !== edge.rule || !spec)
          throw Error('Unsupported teaching primitive annotation');
        const app: Application = {
          id: 'feature:primitive',
          snapshot: source.snapshot.id,
          rule: edge.rule,
          revision: edge.revision,
          binding: edge.binding,
          outputs: edge.conclusions,
          introduces: edge.introduces,
          premises: [],
        };
        // The whitelist proves NONE for every needed subset; this also checks its full-output result.
        const work = compoundWork(source.snapshot, app, edge.conclusions);
        if (
          work.techniques !== undefined ||
          work.scalarReadings?.length ||
          work.lengths.length ||
          work.angles?.length ||
          work.ratios?.length ||
          work.lines.length ||
          work.points.length ||
          work.projectionPoints?.length
        )
          throw Error('Changed compound-NONE teaching profile');
        const idea = teachingRuleCoverage(spec);
        if (idea === 'unmapped' || idea === 'construction') throw Error('Unsupported teaching event coverage');
        const event =
          idea === 'definition' || idea === 'identity' || (edge.binding.kind === 'section.area-fan' && edge.binding.triangles.length === 1)
            ? undefined
            : Object.freeze({ idea, technique: edge.rule });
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
        const children = choice.children.map(frontier),
          own = annotations.get(choice);
        if (own) {
          cnf.reserve(128 + 2 * (own.idea.length + own.technique.length));
          const bin = teachingPresenceBin(own.idea, own.technique, transportIdeas);
          const literals = bins.get(bin) ?? [];
          literals.push(choice.literal);
          bins.set(bin, literals);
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
              pair.literals.push(literal);
              pairs.set(key, pair);
            }
          } else results[at].push(cnf.and([choice.literal, cnf.or(children.map((child) => child[at]))]));
        }
      }
      return Object.freeze(results.map((literals) => cnf.or(literals)));
    };
    for (const root of compiled.roots) frontier(root);
    cnf.reserve(128 + 192 * (bins.size + pairs.size));
    const ideas = Object.freeze([...bins].map(([bin, literals]) => Object.freeze({ bin, literal: cnf.or(literals) }))),
      transitions = Object.freeze(
        [...pairs.values()].map(({ from, to, literals }) => Object.freeze({ from, to, literal: cnf.or(literals) })),
      );
    cnf.reserve(32 + 48 * (ideas.length + transitions.length));
    const terms = Object.freeze([
      ...ideas.map(({ literal }) => Object.freeze({ literal, weight: SECTION_TEACHING_WEIGHTS.ideas })),
      ...transitions.map(({ literal }) => Object.freeze({ literal, weight: SECTION_TEACHING_WEIGHTS.transitions })),
    ]);
    return {
      status: 'compiled',
      features: Object.freeze({
        version: TEACHING_OBJECTIVE_VERSION,
        arena: compiled.arena,
        source,
        scope: 'measured-current-lower-bound',
        ideas,
        transitions,
        terms,
        drawing: 0,
        repetition: 0,
      }),
    };
  } catch (error) {
    return error instanceof SymbolicLimit
      ? { status: 'inconclusive', reason: error.reason }
      : { status: 'unsupported', reason: String(error) };
  }
}

export interface SectionSymbolicEvidence {
  readonly incumbent?: SectionIncumbentEmbedding;
  readonly drawingBound?: OriginalSectionDrawingBound;
}
export interface CurrentSectionTeachingBounds {
  readonly terms: TeachingFeatureLowerBounds['terms'];
  readonly drawing: 0 | 1;
  readonly weightedDrawing: number;
  readonly arena: FiniteSupportArena;
  readonly source: FiniteSupportArenaView;
  readonly optimization: SectionRootValueProfileView['optimization'];
}

/** Trusted section evidence is consumed, while original score/N pruning stays closed. */
export function compileSectionSymbolicProfile(
  profile: SectionRootValueProfile,
  limits: Partial<SymbolicLimits> = {},
  evidence: SectionSymbolicEvidence = {},
):
  | {
      readonly status: 'compiled';
      readonly compiled: CompiledSymbolicArena;
      readonly rootProfile: SectionRootValueProfileView;
      readonly optimization: SectionRootValueProfileView['optimization'];
      readonly features: TeachingFeatureLowerBounds;
      readonly currentIncumbent: () => SectionIncumbentView | undefined;
      readonly currentDrawingBound: () => OriginalSectionDrawingBoundView | undefined;
      readonly currentTeachingBounds: () => CurrentSectionTeachingBounds;
    }
  | Exclude<SymbolicCompilation, { readonly status: 'compiled' }> {
  try {
    const rootProfile = sectionRootValueProfileView(profile),
      incumbent = evidence.incumbent,
      drawingBound = evidence.drawingBound;
    // A numeric view is never retained as authority: locale/source validity is checked at each use.
    const currentIncumbent = (): SectionIncumbentView | undefined => {
      if (sectionRootValueProfileView(profile) !== rootProfile) throw Error('Changed symbolic section profile');
      if (incumbent === undefined) return undefined;
      const view = sectionIncumbentEmbeddingView(incumbent);
      if (
        view.profile !== profile ||
        view.rootProfile !== rootProfile ||
        view.rootProfile.arena !== rootProfile.arena ||
        view.rootProfile.source !== rootProfile.source
      )
        throw Error('Foreign symbolic section incumbent');
      return view;
    };
    const currentDrawingBound = (): OriginalSectionDrawingBoundView | undefined => {
      if (sectionRootValueProfileView(profile) !== rootProfile) throw Error('Changed symbolic section profile');
      if (drawingBound === undefined) return undefined;
      const view = originalSectionDrawingBoundView(drawingBound);
      if (
        view.profile !== profile ||
        view.rootProfile !== rootProfile ||
        view.arena !== rootProfile.arena ||
        view.source !== rootProfile.source ||
        view.source.namespace !== rootProfile.source.namespace ||
        view.minimum !== 1 ||
        view.measure !== 'drawingComplexity' ||
        view.accounting !== PROOF_QUALITY_MANIFEST
      )
        throw Error('Foreign symbolic section drawing bound');
      return view;
    };
    currentIncumbent();
    currentDrawingBound();
    if (
      rootProfile.objectiveVersion !== TEACHING_OBJECTIVE_VERSION ||
      Object.entries(SECTION_TEACHING_WEIGHTS).some(
        ([key, value]) => rootProfile.weights[key as keyof typeof SECTION_TEACHING_WEIGHTS] !== value,
      )
    )
      throw Error('Unsupported current teaching feature weights');
    const result = compileSymbolicArena(rootProfile.arena, limits);
    if (result.status !== 'compiled') return result;
    const featureResult = compileTeachingFeatureLowerBounds(result.compiled);
    if (featureResult.status !== 'compiled') return featureResult;
    const features = featureResult.features,
      truth = compiledTruths.get(result.compiled);
    if (truth === undefined) throw Error('Foreign symbolic truth literal');
    const currentTeachingBounds = (): CurrentSectionTeachingBounds => {
      currentIncumbent();
      const bound = currentDrawingBound(),
        drawing = bound?.minimum ?? 0,
        weightedDrawing = drawing * SECTION_TEACHING_WEIGHTS.construction;
      // Re-authenticate at bound construction; no cached numeric evidence or original-domain cut.
      result.compiled.cnf.reserve(96 + 48 * (features.terms.length + 1));
      // Accounting is an exposed method: validate again after any caller wrapper executes.
      currentIncumbent();
      if (currentDrawingBound() !== bound) throw Error('Changed symbolic section drawing bound');
      const terms = Object.freeze(
        bound ? [...features.terms, Object.freeze({ literal: truth, weight: weightedDrawing })] : [...features.terms],
      );
      return Object.freeze({
        terms,
        drawing,
        weightedDrawing,
        arena: rootProfile.arena,
        source: rootProfile.source,
        optimization: rootProfile.optimization,
      });
    };
    return {
      ...result,
      features,
      rootProfile,
      optimization: rootProfile.optimization,
      currentIncumbent,
      currentDrawingBound,
      currentTeachingBounds,
    };
  } catch (error) {
    return { status: 'unsupported', reason: String(error) };
  }
}
