/** Fixed-input raw seed cases only; B owns neutrality, class guards, normalization and measurement. */
import { immutable, factKey } from './identity';
import { SECTION_RULES } from '../sections/registry';
import { SymbolicLimit, literalValue, type SymbolicAssignment } from './boundedCnf';
import {
  symbolicArenaSource,
  type CompiledSymbolicArena,
  type SymbolicChoice,
  type SymbolicOccurrence,
} from './symbolicTeachingPrototype.testSupport';
import type { FiniteSupportArenaView } from './finiteSupportArena';
import type { InferenceTemplate } from './inferenceWorkspace';
import type { Claim, RuleId } from './types';

export interface ArithmeticSeedLimits {
  readonly states: number;
  readonly transitions: number;
  readonly bytes: number;
}
const ARITHMETIC_SEED_LIMITS: ArithmeticSeedLimits = Object.freeze({ states: 4096, transitions: 16_384, bytes: 16 * 1024 * 1024 });
interface ArithmeticSeedStats extends ArithmeticSeedLimits {
  readonly fallbackChecks: number;
  readonly fastPaths: number;
  readonly inputReferences: number;
  readonly outputOccurrences: number;
  readonly maxFullOutputs: number;
  readonly assignmentTrueVariables: number;
  readonly cnfVariables: number;
  readonly cnfClauses: number;
  readonly cnfLiterals: number;
}
export interface ArithmeticSeedCase {
  readonly occurrence: SymbolicOccurrence;
  readonly choice: SymbolicChoice;
  readonly rawInputs: readonly Claim[];
  readonly rawOutputs: readonly Claim[];
  readonly introduces: readonly string[];
  readonly fallback: boolean;
}
export interface ArithmeticSeedProfile {
  readonly kind: 'arithmetic-seed-profile-v1';
}
export interface ArithmeticSeedProfileView {
  readonly compiled: CompiledSymbolicArena;
  readonly source: FiniteSupportArenaView;
  readonly root: ArithmeticSeedCase;
  readonly rootRaw: Claim;
  readonly cases: readonly ArithmeticSeedCase[];
  readonly stats: ArithmeticSeedStats;
}
export type ArithmeticSeedResult = { readonly stats: ArithmeticSeedStats } & (
  | { readonly status: 'profiled'; readonly profile: ArithmeticSeedProfile }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string }
);
class SeedLimit extends Error {}
/** Closed source-deterministic stock checker profile, independent of arithmetic no-op classification. */
const STOCK_KINDS: ReadonlySet<RuleId> = new Set([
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
const profiles = new WeakMap<
  ArithmeticSeedProfile,
  { readonly view: ArithmeticSeedProfileView; readonly valid: () => void; readonly admitted: ReadonlySet<InferenceTemplate> }
>();
function owned(profile: ArithmeticSeedProfile) {
  const value = profiles.get(profile);
  if (!value) throw Error('Unknown arithmetic seed profile');
  value.valid();
  return value;
}
export function arithmeticSeedProfileView(profile: ArithmeticSeedProfile): ArithmeticSeedProfileView {
  return owned(profile).view;
}
/** Admits exact original edge identities for fixed-input determinism, never scalar/no-op/price authority. */
export function arithmeticSeedProfileAdmitsEdge(profile: ArithmeticSeedProfile, edge: InferenceTemplate): boolean {
  const value = owned(profile);
  return value.view.source.sourceEdges[edge.id] === edge && value.admitted.has(edge);
}

/**
 * Stock makeRule checkers read only immutable source, binding and the exact ordered input vector;
 * hypotheses/conclusions and exact rejection are deterministic for this closed primitive profile.
 * Trusted accounting callbacks are internal B keyOf/cnf.reserve services, not imported authority.
 */
export function deriveArithmeticSeedProfile(
  compiled: CompiledSymbolicArena,
  assignment: SymbolicAssignment,
  accounting: { readonly key: (value: unknown) => string; readonly reserve: (bytes: number) => void },
  overrides: Partial<ArithmeticSeedLimits> = {},
): ArithmeticSeedResult {
  const stats = {
    states: 0,
    transitions: 0,
    bytes: 0,
    fallbackChecks: 0,
    fastPaths: 0,
    inputReferences: 0,
    outputOccurrences: 0,
    maxFullOutputs: 0,
    assignmentTrueVariables: 0,
    cnfVariables: 0,
    cnfClauses: 0,
    cnfLiterals: 0,
  };
  const snapshotStats = () => Object.freeze({ ...stats });
  try {
    const limits = { ...ARITHMETIC_SEED_LIMITS, ...overrides };
    for (const name of Object.keys(limits) as (keyof ArithmeticSeedLimits)[])
      if (
        !Object.hasOwn(ARITHMETIC_SEED_LIMITS, name) ||
        !Number.isSafeInteger(limits[name]) ||
        limits[name] < 0 ||
        limits[name] > ARITHMETIC_SEED_LIMITS[name]
      )
        throw Error('Invalid arithmetic seed capacity');
    const take = (name: keyof ArithmeticSeedLimits, amount = 1) => {
      if (!Number.isSafeInteger(amount) || amount < 0 || amount > limits[name] - stats[name]) throw new SeedLimit(name);
      if (name === 'bytes') accounting.reserve(amount);
      stats[name] += amount;
    };
    const key = (value: unknown) => {
      const text = accounting.key(value);
      take('bytes', 24 + 2 * text.length);
      return text;
    };
    const source = symbolicArenaSource(compiled),
      cnf = compiled.cnf,
      roots = compiled.roots,
      choices = compiled.choices;
    const statistics = cnf.statistics,
      accepts = cnf.acceptsAssignment,
      entry = statistics.call(cnf);
    stats.cnfVariables = entry.variables;
    stats.cnfClauses = entry.clauses;
    stats.cnfLiterals = entry.literals;
    const valid = (during = false) => {
      if (
        symbolicArenaSource(compiled) !== source ||
        compiled.cnf !== cnf ||
        compiled.roots !== roots ||
        compiled.choices !== choices ||
        cnf.statistics !== statistics ||
        cnf.acceptsAssignment !== accepts
      )
        throw Error('Changed arithmetic seed owner');
      const current = statistics.call(cnf);
      for (const field of ['variables', 'clauses', 'literals'] as const)
        if (during ? current[field] !== entry[field] : current[field] < entry[field]) throw Error('Changed arithmetic seed circuit');
    };
    if (!Number.isSafeInteger(source.depth) || source.depth < 1 || source.depth > 32) throw Error('Unsupported arithmetic seed depth');
    // Genuine Set iteration bypasses a supplied iterator; absence denotes false for every known variable.
    const size = Object.getOwnPropertyDescriptor(Set.prototype, 'size')!.get!.call(assignment) as number;
    if (!Number.isSafeInteger(size) || size < 0 || size > entry.variables) throw Error('Invalid arithmetic seed assignment');
    take('bytes', 64 + 32 * size);
    const model = new Set<number>();
    for (const variable of Set.prototype.values.call(assignment) as SetIterator<number>) {
      if (!Number.isSafeInteger(variable) || variable < 1 || variable > entry.variables || model.size >= size)
        throw Error('Invalid arithmetic seed assignment');
      model.add(variable);
    }
    if (model.size !== size || !accepts.call(cnf, model)) throw Error('Arithmetic seed does not satisfy the complete circuit');
    stats.assignmentTrueVariables = size;
    take('bytes', 256 + 112 * (source.sourceEdges.length + source.registry.length + SECTION_RULES.length + roots.length));
    const specs = new Map(source.registry.map((rule) => [rule.id, rule])),
      stock = new Map(SECTION_RULES.map((rule) => [rule.id, rule]));
    const admitted = new Set<InferenceTemplate>();
    for (const edge of source.sourceEdges) {
      take('transitions');
      const rule = specs.get(edge.rule),
        original = stock.get(edge.rule);
      if (
        source.sourceEdges[edge.id] === edge &&
        STOCK_KINDS.has(edge.rule) &&
        edge.binding.kind === edge.rule &&
        !edge.introduces.length &&
        rule &&
        original &&
        rule.check === original.check &&
        edge.revision === rule.revision &&
        rule.revision === original.revision
      )
        admitted.add(edge);
    }
    take('bytes', 64);
    const cases: ArithmeticSeedCase[] = [],
      seen = new Set<SymbolicOccurrence>();
    const visit = (site: SymbolicOccurrence, depth: number): ArithmeticSeedCase => {
      take('states');
      take('bytes', 160 + 8 * site.choices.length);
      if (depth > source.depth || depth > 32 || seen.has(site) || !literalValue(model, site.active))
        throw Error('Invalid selected arithmetic occurrence');
      seen.add(site);
      const family = source.families[site.family];
      if (!family) throw Error('Unknown arithmetic seed family');
      let choice: SymbolicChoice | undefined;
      for (const candidate of site.choices) {
        take('transitions');
        if (literalValue(model, candidate.literal)) {
          if (choice) throw Error('Nonfunctional arithmetic seed choice');
          choice = candidate;
        }
      }
      if (!choice) throw Error('Missing arithmetic seed choice');
      const production = choice.production,
        edge = production.edge;
      if (
        source.productions[production.id] !== production ||
        production.family !== site.family ||
        !family.productions.includes(production.id) ||
        source.sourceEdges[production.inference] !== edge ||
        !admitted.has(edge) ||
        edge.outputs[production.output] !== family.fact ||
        production.children.length !== edge.premises.length ||
        choice.children.length !== production.children.length
      )
        throw Error('Unsupported arithmetic seed production');
      if (edge.premises.length > 512 || edge.conclusions.length > 512) throw Error('Unsupported arithmetic seed arity');
      take('bytes', 64 + 24 * choice.children.length);
      const inputs: Claim[] = [];
      for (let role = 0; role < choice.children.length; role++) {
        take('transitions');
        stats.inputReferences++;
        const child = choice.children[role];
        if (child.family !== production.children[role] || child.active !== choice.literal || child.parentRule !== edge.rule)
          throw Error('Changed arithmetic seed role');
        const value = visit(child, depth + 1),
          raw = value.rawOutputs[value.choice.production.output];
        if (!raw) throw Error('Missing arithmetic seed input');
        key(raw);
        if (factKey(raw) !== factKey(source.facts[edge.premises[role]])) throw Error('Substituted arithmetic seed input');
        inputs.push(raw);
      }
      const rawInputs = Object.freeze(inputs);
      let rawOutputs = edge.conclusions,
        introduces = edge.introduces;
      const fallback = rawInputs.some((claim, role) => key(claim) !== key(source.facts[edge.premises[role]]));
      if (fallback) {
        take('bytes', 64 + 24 * edge.conclusions.length);
        stats.fallbackChecks++;
        const checked = specs.get(edge.rule)!.check(source.snapshot, edge.binding, rawInputs);
        if (
          !checked ||
          checked.outputs.length !== edge.outputs.length ||
          !checked.outputs.length ||
          checked.introduces.length !== edge.introduces.length
        )
          throw Error('Incompatible arithmetic seed checker result');
        take('transitions', checked.outputs.length);
        take('bytes', 32 + 16 * checked.outputs.length);
        for (let output = 0; output < checked.outputs.length; output++) {
          key(checked.outputs[output]);
          if (factKey(checked.outputs[output]) !== factKey(source.facts[edge.outputs[output]]))
            throw Error('Substituted arithmetic seed cooutput');
        }
        if (key(checked.introduces) !== key(edge.introduces)) throw Error('Substituted arithmetic seed introductions');
        key(checked);
        const retained = immutable(checked);
        rawOutputs = retained.outputs;
        introduces = retained.introduces;
      } else {
        stats.fastPaths++;
        take('transitions', rawOutputs.length);
      }
      stats.outputOccurrences += rawOutputs.length;
      stats.maxFullOutputs = Math.max(stats.maxFullOutputs, rawOutputs.length);
      if (!rawOutputs[production.output] || factKey(rawOutputs[production.output]) !== factKey(source.facts[family.fact]))
        throw Error('Invalid arithmetic seed output slot');
      const value = Object.freeze({ occurrence: site, choice, rawInputs, rawOutputs, introduces, fallback });
      cases.push(value);
      return value;
    };
    if (roots.length !== source.roots.length) throw Error('Changed arithmetic seed roots');
    let rootSite: SymbolicOccurrence | undefined;
    for (let i = 0; i < roots.length; i++) {
      take('transitions');
      if (roots[i].family !== source.roots[i] || roots[i].parentRule !== undefined) throw Error('Changed arithmetic seed root family');
      if (literalValue(model, roots[i].active)) {
        if (rootSite) throw Error('Nonfunctional arithmetic seed root');
        rootSite = roots[i];
      }
    }
    if (!rootSite) throw Error('Missing arithmetic seed root');
    const root = visit(rootSite, 1),
      rootRaw = root.rawOutputs[root.choice.production.output];
    valid(true);
    take('bytes', 224 + 8 * cases.length);
    const view = Object.freeze({ compiled, source, root, rootRaw, cases: Object.freeze(cases), stats: snapshotStats() });
    const profile: ArithmeticSeedProfile = Object.freeze({ kind: 'arithmetic-seed-profile-v1' });
    valid(true);
    profiles.set(profile, { view, valid, admitted });
    return { status: 'profiled', profile, stats: view.stats };
  } catch (error) {
    return {
      status: error instanceof SeedLimit || error instanceof SymbolicLimit ? 'inconclusive' : 'unsupported',
      reason: error instanceof Error ? error.message : String(error),
      stats: snapshotStats(),
    };
  }
}
