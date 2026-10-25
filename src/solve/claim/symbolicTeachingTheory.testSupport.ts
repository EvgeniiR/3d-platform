/** Source-pinned arithmetic observation theory, owned by one authenticated finite arena. */
import {
  arithmeticSeedProfileAdmitsEdge,
  arithmeticSeedProfileView,
  deriveArithmeticSeedProfile,
  type ArithmeticSeedCase,
} from './arithmeticSeedProfile.testSupport';
import { checkedTeachingArithmeticWork, scalarValue, type TeachingArithmeticWork } from './arithmeticWork';
import { compoundWork, needsLengthEvaluation } from './compoundWork';
import { factKey, immutable, stableKey } from './identity';
import { createQualitativeArithmeticProjection, type QualitativeArithmeticProjection } from './qualitativeArithmeticProjection.testSupport';
import { replay } from './replay';
import { sectionGoalPolicy } from '../sections/goalPolicy';
import { teachingRuleCoverage, SECTION_TEACHING_WEIGHTS } from './teachingQuality';
import type { InferenceWorkspace } from './inferenceWorkspace';
import type { Application, Claim, ReplayedProof, RuleBinding, RuleId, SearchLimits, SourceAuthority } from './types';
import { SymbolicLimit, literalValue, type SymbolicAssignment } from './boundedCnf';
import {
  symbolicArenaSource,
  decodeSymbolicAssignment,
  type CompiledSymbolicArena,
  type SymbolicChoice,
  type SymbolicOccurrence,
} from './symbolicTeachingPrototype.testSupport';

interface Instruction {
  readonly rule: RuleId;
  readonly binding: RuleBinding;
  readonly premises: readonly Claim[];
  readonly outputs: readonly Claim[];
  readonly needed: readonly number[];
  readonly lengthReading: boolean;
}
interface ArithmeticTapeClass {
  readonly key: string;
  readonly guard: number;
  readonly instructions: readonly Instruction[];
  readonly root: Claim;
}
interface Word {
  readonly key: string;
  readonly guard: number;
  readonly instructions: readonly Instruction[];
}
interface TapeStats {
  readonly states: number;
  readonly transitions: number;
  readonly measurements: number;
  readonly materializations: number;
  readonly replays: number;
}
class TheoryUnsupported extends Error {}
class TheoryLimit extends Error {}

/** Conservative source-dataflow certificate for the existing early continue, never a rule evaluator. */
function arithmeticNoop(compiled: CompiledSymbolicArena, app: Application, needed: readonly number[], declaredPremises: number): boolean {
  const snapshot = compiled.source.snapshot;
  const outputs = app.outputs.filter((claim, i) => needed.includes(i) && (scalarValue(claim) || claim.kind === 'solid-surface-area'));
  const work = compoundWork(snapshot, app, app.outputs);
  const noWork = !work.techniques && !work.lengths.length && !work.angles?.length && !work.ratios?.length;
  // Every scalar snapshot source is initialized in known OR ordinary; membership never shrinks.
  // This exact raw source event therefore performs no write, even after failed instructions.
  if (
    noWork &&
    app.rule === 'source.admit' &&
    app.binding.kind === 'source.admit' &&
    declaredPremises === 0 &&
    !app.introduces.length &&
    app.outputs.length === 1 &&
    Object.hasOwn(snapshot.sources, app.binding.source)
  ) {
    const source = snapshot.sources[app.binding.source].claim;
    if (scalarValue(source) && keyOf(compiled, app.outputs[0]) === keyOf(compiled, source)) return true;
  }
  return (
    !outputs.length &&
    !work.techniques &&
    !work.lengths.length &&
    !work.angles?.length &&
    !work.ratios?.length &&
    app.rule !== 'relation.pythagoras-exclusion'
  );
}

/** Bound key serialization before retention; larger raw records are unsupported by this prototype. */
function keyOf(compiled: CompiledSymbolicArena, value: unknown): string {
  let bytes = 16;
  const size = (item: unknown, depth: number): void => {
    if (depth > 64) throw new TheoryUnsupported('Observation nesting exceeds prototype profile');
    if (typeof item === 'string') {
      if (item.length > 4096) throw new TheoryUnsupported('Observation string exceeds prototype profile');
      bytes += 12 * item.length + 8;
    } else if (typeof item === 'bigint') {
      if (item <= -(1n << 1024n) || item >= 1n << 1024n) throw new TheoryUnsupported('Observation integer exceeds prototype profile');
      bytes += 624;
    } else if (item && typeof item === 'object') {
      if (Array.isArray(item)) {
        if (item.length > 512) throw new TheoryUnsupported('Observation vector exceeds prototype profile');
        bytes += 8 + 4 * item.length;
        for (const child of item) size(child, depth + 1);
      } else {
        let fields = 0;
        for (const name in item) {
          if (!Object.hasOwn(item, name)) continue;
          if (++fields > 64) throw new TheoryUnsupported('Observation record exceeds prototype profile');
          bytes += 12 * name.length + 8;
          size((item as Record<string, unknown>)[name], depth + 1);
        }
      }
    } else if (item === undefined || item === null || typeof item === 'number' || typeof item === 'boolean') bytes += 64;
    else throw new TheoryUnsupported('Nondata observation');
  };
  size(value, 0);
  compiled.cnf.reserve(bytes);
  return stableKey(value);
}

function instruction(
  compiled: CompiledSymbolicArena,
  choice: SymbolicChoice,
  parentRule: string | undefined,
  projection: QualitativeArithmeticProjection,
): Instruction | undefined {
  const edge = choice.production.edge,
    id = 'observation:producer',
    claim = edge.conclusions[choice.production.output],
    ref = { app: id, output: choice.production.output, fact: factKey(claim) };
  compiled.cnf.reserve(256 + 16 * (edge.outputs.length + edge.premises.length));
  const app: Application = {
    id,
    snapshot: compiled.source.snapshot.id,
    rule: edge.rule,
    revision: edge.revision,
    binding: edge.binding,
    outputs: edge.conclusions,
    introduces: edge.introduces,
    premises: [],
  };
  const needed = Object.freeze([choice.production.output]);
  if (arithmeticNoop(compiled, app, needed, edge.premises.length)) return undefined;
  // The unique-effectful-occurrence guard below proves this is its sole consumer/root.
  const consumer: Application = { ...app, id: 'observation:consumer', rule: parentRule as RuleId, premises: [ref] };
  return Object.freeze({
    rule: edge.rule,
    binding: edge.binding,
    premises: projection.projectPremises(
      app,
      edge.premises.map((fact) => compiled.source.facts[fact]),
    ),
    outputs: edge.conclusions,
    needed,
    lengthReading: needsLengthEvaluation(app, {
      applications: parentRule ? [app, consumer] : [app],
      root: parentRule ? { ...ref, app: consumer.id } : ref,
    }),
  });
}

function observedKey(compiled: CompiledSymbolicArena, proof: ReplayedProof, projection?: QualitativeArithmeticProjection): string {
  const byId = new Map(proof.applications.map((app) => [app.id, app]));
  const needed = new Map<string, Set<number>>();
  const need = (app: string, output: number) => needed.set(app, (needed.get(app) ?? new Set<number>()).add(output));
  need(proof.root.app, proof.root.output);
  for (const app of proof.applications) for (const ref of app.premises) need(ref.app, ref.output);
  compiled.cnf.reserve(128 + 64 * proof.applications.length);
  const instructions: Instruction[] = [];
  for (const app of proof.applications) {
    const slots = [...(needed.get(app.id) ?? [])].sort((a, b) => a - b);
    if (arithmeticNoop(compiled, app, slots, app.premises.length)) continue;
    compiled.cnf.reserve(160 + 64 * app.premises.length + 8 * slots.length);
    instructions.push({
      rule: app.rule,
      binding: app.binding,
      premises: projection
        ? projection.projectPremises(
            app,
            app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]),
            app.premises.map((ref) => ({ producer: byId.get(ref.app)!, output: ref.output })),
          )
        : app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]),
      outputs: app.outputs,
      needed: slots,
      lengthReading: needsLengthEvaluation(app, proof),
    });
  }
  return keyOf(compiled, [
    Object.entries(compiled.source.snapshot.sources),
    instructions,
    byId.get(proof.root.app)!.outputs[proof.root.output],
  ]);
}

export interface ArithmeticTapeTheory {
  readonly classes: readonly ArithmeticTapeClass[];
  statistics(): TapeStats;
  measure(
    member: ArithmeticTapeClass,
    assignment: SymbolicAssignment,
    workspace: InferenceWorkspace,
    authority: SourceAuthority,
    limits?: Partial<SearchLimits>,
  ): { readonly arithmetic: TeachingArithmeticWork; readonly representativeProof: ReplayedProof };
  /** Valid only for the measured current teaching C, never base/control fallback. */
  measuredCurrentLowerBounds(): readonly { readonly literal: number; readonly weight: number }[];
}

/** One original materialization/replay/evaluator path for complete and conditional classes. */
function tapeMeasurements(
  compiled: CompiledSymbolicArena,
  classes: () => readonly ArithmeticTapeClass[],
  stats: { states: number; transitions: number; measurements: number; materializations: number; replays: number },
  projection?: QualitativeArithmeticProjection,
): ArithmeticTapeTheory {
  const retained = new Map<string, { arithmetic: TeachingArithmeticWork; representativeProof: ReplayedProof }>();
  const valid = () => {
    if (symbolicArenaSource(compiled) !== compiled.source) throw Error('Changed tape source');
  };
  return {
    get classes() {
      return Object.freeze([...classes()]);
    },
    statistics: () => ({ ...stats }),
    measure(member, assignment, workspace, authority, limits = {}) {
      valid();
      if (!compiled.cnf.acceptsAssignment(assignment)) throw Error('Unsatisfied theory assignment');
      if (!classes().includes(member) || !literalValue(assignment, member.guard)) throw Error('Foreign or false tape guard');
      if (
        workspace.namespace !== compiled.source.namespace ||
        workspace.facts !== compiled.source.facts ||
        workspace.edges !== compiled.source.sourceEdges ||
        !workspace.matches(compiled.source.snapshot, compiled.source.context, compiled.source.registry, authority)
      )
        throw Error('Foreign tape workspace/authority');
      const cached = retained.get(member.key);
      if (cached) {
        valid();
        return cached;
      }
      const decoded = decodeSymbolicAssignment(compiled, assignment).decoded;
      if (decoded.status !== 'decoded') throw Error(`Tape decode ${decoded.status}`);
      stats.materializations++;
      const materialized = workspace.materialize(decoded.support);
      stats.replays++;
      const checked = replay(
        compiled.source.snapshot,
        materialized.candidate,
        materialized.store,
        compiled.source.registry,
        limits,
        authority,
        {
          context: compiled.source.context,
          goalPolicy: compiled.source.snapshot.section ? sectionGoalPolicy(compiled.source.snapshot, compiled.source.context) : undefined,
        },
      );
      if (!checked.ok) throw Error(`Tape representative replay: ${checked.error}`);
      if (observedKey(compiled, checked.proof, projection) !== member.key) throw Error('Unsound arithmetic observation compiler');
      stats.measurements++;
      // The existing evaluator owns ALL expression/alias/node writes and partial rollback.
      // No state transaction or arithmetic rule implementation is reproduced here.
      const arithmetic = immutable(checkedTeachingArithmeticWork(compiled.source.snapshot, checked.proof.applications, checked.proof.root));
      if (!Number.isSafeInteger(arithmetic.work * SECTION_TEACHING_WEIGHTS.arithmetic) || arithmetic.work < 0)
        throw Error('Unsafe arithmetic measurement');
      keyOf(compiled, { arithmetic, proof: checked.proof });
      compiled.cnf.reserve(128 + 8 * arithmetic.unknown.length);
      const result = Object.freeze({ arithmetic, representativeProof: checked.proof });
      valid();
      retained.set(member.key, result);
      return result;
    },
    measuredCurrentLowerBounds() {
      valid();
      compiled.cnf.reserve(32 + 64 * retained.size);
      valid();
      return classes().flatMap((member) => {
        const value = retained.get(member.key);
        return value && !value.arithmetic.unknown.length
          ? [{ literal: member.guard, weight: value.arithmetic.work * SECTION_TEACHING_WEIGHTS.arithmetic }]
          : [];
      });
    },
  };
}

/**
 * Complete class guards for a deliberately conservative profile. Fixed raw outputs and unique
 * effectful instances determine needed masks. At most one effectful child path fixes the order
 * after no-op erasure, regardless of digest-sorted sibling traversal. Unsupported is explicit.
 */
export function compileArithmeticTapeTheory(
  compiled: CompiledSymbolicArena,
  overrides: Partial<{ states: number; transitions: number }> = {},
):
  | { readonly status: 'compiled'; readonly theory: ArithmeticTapeTheory }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string } {
  const stats = { states: 0, transitions: 0, measurements: 0, materializations: 0, replays: 0 };
  try {
    const limits = { states: 4096, transitions: 16_384, ...overrides };
    for (const [name, value] of Object.entries(limits))
      if (
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > (name === 'states' ? 4096 : 16_384) ||
        !['states', 'transitions'].includes(name)
      )
        throw new TheoryUnsupported('Invalid theory capacity');
    let projection: QualitativeArithmeticProjection;
    try {
      projection = createQualitativeArithmeticProjection(compiled.arena, {
        key: (data) => keyOf(compiled, data),
        reserve: (bytes) => compiled.cnf.reserve(bytes),
      });
    } catch (error) {
      if (error instanceof SymbolicLimit || error instanceof TheoryLimit) throw error;
      throw new TheoryUnsupported(String(error));
    }
    compiled.cnf.reserve(256);
    const sites = new Map<number, Set<SymbolicOccurrence>>(),
      effectful = new Set<number>(),
      observations = new Map<SymbolicChoice, Instruction | undefined>();
    const inspect = (occurrence: SymbolicOccurrence): void => {
      for (const choice of occurrence.choices) {
        if (stats.transitions >= limits.transitions) throw new TheoryLimit('Theory transition capacity');
        stats.transitions++;
        compiled.cnf.reserve(96);
        const edge = choice.production.edge;
        const occurrences = sites.get(edge.id) ?? new Set<SymbolicOccurrence>();
        occurrences.add(occurrence);
        sites.set(edge.id, occurrences);
        // With canonical selected child outputs every materializer call takes its retained
        // raw-output fast path. No unchecked raw representation variant enters the class.
        if (
          keyOf(compiled, edge.conclusions[choice.production.output]) !==
            keyOf(compiled, compiled.source.facts[compiled.source.families[occurrence.family].fact]) &&
          !projection.acceptsSelectedOutput(edge, choice.production.output)
        )
          throw new TheoryUnsupported('Noncanonical raw producer output');
        const item = instruction(compiled, choice, occurrence.parentRule, projection);
        observations.set(choice, item);
        if (item) effectful.add(edge.id);
        for (const child of choice.children) inspect(child);
      }
    };
    for (const root of compiled.roots) inspect(root);
    if ([...effectful].some((edge) => sites.get(edge)!.size !== 1)) throw new TheoryUnsupported('Shared/branching effectful instance');
    const words = (occurrence: SymbolicOccurrence): readonly Word[] => {
      const grouped = new Map<string, { instructions: readonly Instruction[]; guards: number[] }>();
      for (const choice of occurrence.choices) {
        const children = choice.children.map(words);
        if (children.some((child) => !child.length)) continue;
        const nonempty = children.map((child, at) => (child.some((word) => word.instructions.length) ? at : -1)).filter((at) => at >= 0);
        if (nonempty.length > 1) throw new TheoryUnsupported('Unproved digest order between effectful children');
        const varying = nonempty[0],
          alternatives = varying === undefined ? [{ key: '', guard: compiled.cnf.truth, instructions: [] }] : children[varying];
        const otherGuards = children.filter((_, at) => at !== varying).map((child) => compiled.cnf.or(child.map((word) => word.guard)));
        for (const alternative of alternatives) {
          const own = observations.get(choice),
            length = alternative.instructions.length + (own ? 1 : 0);
          compiled.cnf.reserve(80 + 8 * length + 8 * otherGuards.length);
          const instructions = Object.freeze(own ? [...alternative.instructions, own] : [...alternative.instructions]),
            key = keyOf(compiled, instructions),
            guard = compiled.cnf.and([choice.literal, alternative.guard, ...otherGuards]);
          const before = grouped.get(key);
          if (before) before.guards.push(guard);
          else {
            if (stats.states >= limits.states) throw new TheoryLimit('Theory state capacity');
            stats.states++;
            grouped.set(key, { instructions, guards: [guard] });
          }
        }
      }
      compiled.cnf.reserve(32 + 40 * grouped.size);
      return Object.freeze(
        [...grouped].map(([key, word]) => Object.freeze({ key, instructions: word.instructions, guard: compiled.cnf.or(word.guards) })),
      );
    };
    const classes: ArithmeticTapeClass[] = [];
    for (const root of compiled.roots) {
      const rawRoot = compiled.source.facts[compiled.source.families[root.family].fact];
      for (const word of words(root)) {
        compiled.cnf.reserve(96);
        classes.push(
          Object.freeze({
            key: keyOf(compiled, [Object.entries(compiled.source.snapshot.sources), word.instructions, rawRoot]),
            guard: compiled.cnf.and([root.active, word.guard]),
            instructions: word.instructions,
            root: rawRoot,
          }),
        );
      }
    }
    return { status: 'compiled', theory: tapeMeasurements(compiled, () => classes, stats, projection) };
  } catch (error) {
    return { status: error instanceof TheoryUnsupported ? 'unsupported' : 'inconclusive', reason: String(error) };
  }
}

/** One known root teaching event is a positive LB even if later motifs merge. */
export function rootIdeaLowerBounds(compiled: CompiledSymbolicArena): readonly { readonly literal: number; readonly weight: number }[] {
  const maximum = compiled.roots.reduce((sum, root) => sum + root.choices.length, 0);
  compiled.cnf.reserve(32 + 32 * maximum);
  const terms: { literal: number; weight: number }[] = [];
  for (const root of compiled.roots)
    for (const choice of root.choices) {
      const edge = choice.production.edge;
      const app: Application = {
        id: 'root-observation',
        snapshot: compiled.source.snapshot.id,
        rule: edge.rule,
        revision: edge.revision,
        binding: edge.binding,
        outputs: edge.conclusions,
        introduces: edge.introduces,
        premises: [],
      };
      const work = compoundWork(compiled.source.snapshot, app, [edge.conclusions[choice.production.output]]),
        techniques = app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1 ? [] : (work.techniques ?? [app.rule]);
      const event = techniques.some((technique) => {
        const primitive = compiled.source.registry.find((rule) => rule.id === technique);
        if (!primitive) return false;
        const coverage = teachingRuleCoverage(primitive);
        return coverage !== 'definition' && coverage !== 'identity' && coverage !== 'unmapped';
      });
      if (event) terms.push({ literal: choice.literal, weight: SECTION_TEACHING_WEIGHTS.ideas });
    }
  return Object.freeze(terms);
}

export interface LazyArithmeticTapeTheory extends ArithmeticTapeTheory {
  /** Adds only definitional gates. Unsupported models keep their original semantic choices open. */
  certify(
    assignment: SymbolicAssignment,
  ):
    | { readonly status: 'certified'; readonly member: ArithmeticTapeClass }
    | { readonly status: 'unsupported' | 'inconclusive'; readonly reason: string };
}

/**
 * A conditional transcript theorem, not a catalogue of proofs. Only the selected effectful
 * dependency chain is fixed. Off-chain producers vary through exact raw-demand predicates whose
 * complete output bundles are state-neutral for every needed-slot union. Therefore normalization
 * can merge neutral applications without changing the arithmetic state or the order of real effects.
 * Every protected edge has exactly one active occurrence under the guard, including cooutput sites.
 * Different transcript keys are disjoint on satisfying assignments; equal keys OR guards once.
 */
export function createLazyArithmeticTapeTheory(
  compiled: CompiledSymbolicArena,
  overrides: Partial<{ states: number; transitions: number }> = {},
): LazyArithmeticTapeTheory {
  const source = symbolicArenaSource(compiled),
    cnf = compiled.cnf,
    truth = cnf.truth;
  const limits = { states: 4096, transitions: 16_384, ...overrides };
  for (const [name, value] of Object.entries(limits))
    if (
      !['states', 'transitions'].includes(name) ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > (name === 'states' ? 4096 : 16_384)
    )
      throw Error('Invalid lazy theory capacity');
  const stats = { states: 0, transitions: 0, measurements: 0, materializations: 0, replays: 0 };
  const members = new Map<string, ArithmeticTapeClass>();
  const measurements = tapeMeasurements(compiled, () => [...members.values()], stats);
  const take = (kind: 'states' | 'transitions', bytes = 0): void => {
    if (stats[kind] >= limits[kind]) throw new TheoryLimit(`Lazy theory ${kind} capacity`);
    cnf.reserve(bytes);
    stats[kind]++;
  };
  return {
    get classes() {
      return measurements.classes;
    },
    statistics: measurements.statistics,
    measure: measurements.measure,
    measuredCurrentLowerBounds: measurements.measuredCurrentLowerBounds,
    certify(assignment) {
      try {
        if (symbolicArenaSource(compiled) !== source) throw new TheoryUnsupported('Changed lazy source');
        // The seed helper validates every current clause and reconstructs raw checker results without
        // decoding or materializing a certificate. It accepts only the audited stock checker profile.
        const derived = deriveArithmeticSeedProfile(compiled, assignment, {
          key: (value) => keyOf(compiled, value),
          reserve: (bytes) => cnf.reserve(bytes),
        });
        if (derived.status !== 'profiled') return derived;
        const seed = arithmeticSeedProfileView(derived.profile);
        cnf.reserve(192 + 96 * seed.cases.length);
        const selected = new Map(seed.cases.map((item) => [item.occurrence, item]));
        const rawKeys = new WeakMap<object, string>();
        const rawKey = (raw: object): string => {
          const before = rawKeys.get(raw);
          if (before !== undefined) return before;
          cnf.reserve(48);
          const key = keyOf(compiled, raw);
          rawKeys.set(raw, key);
          return key;
        };
        type RawCase = Pick<ArithmeticSeedCase, 'rawInputs' | 'rawOutputs' | 'introduces'>;
        const application = (choice: SymbolicChoice, value: RawCase): Application => ({
          id: 'observation:producer',
          snapshot: source.snapshot.id,
          rule: choice.production.edge.rule,
          revision: choice.production.edge.revision,
          binding: choice.production.edge.binding,
          outputs: value.rawOutputs,
          introduces: value.introduces,
          premises: [],
        });
        const allNeutral = new WeakMap<RawCase, boolean>();
        const neutralCase = (choice: SymbolicChoice, value: RawCase): boolean => {
          const before = allNeutral.get(value);
          if (before !== undefined) return before;
          cnf.reserve(160 + 8 * value.rawOutputs.length);
          const answer = arithmeticNoop(
            compiled,
            application(choice, value),
            value.rawOutputs.map((_, output) => output),
            value.rawInputs.length,
          );
          allNeutral.set(value, answer);
          return answer;
        };
        const hasEffect = new Map<SymbolicOccurrence, boolean>();
        const protectedSites = new Map<number, SymbolicOccurrence>();
        for (const item of seed.cases) {
          take('states', 80);
          const effectful = !neutralCase(item.choice, item);
          const children = item.choice.children.filter((child) => hasEffect.get(child));
          if (children.length > 1) throw new TheoryUnsupported('Selected arithmetic branches');
          hasEffect.set(item.occurrence, effectful || children.length === 1);
          if (effectful) {
            const edge = item.choice.production.edge.id;
            if (protectedSites.has(edge)) throw new TheoryUnsupported('Selected arithmetic edge has multiple active sites');
            protectedSites.set(edge, item.occurrence);
          }
        }
        // Build a bounded inventory of all potential sites, including selected-slot no-ops on an
        // otherwise effectful bundle. Negations stay inside the class guard, never global clauses.
        const exclusions: number[] = [];
        const inspect = (site: SymbolicOccurrence): void => {
          for (const choice of site.choices) {
            take('transitions', 16);
            const protectedSite = protectedSites.get(choice.production.edge.id);
            if (protectedSite && site !== protectedSite) exclusions.push(-choice.literal);
            for (const child of choice.children) inspect(child);
          }
        };
        for (const root of compiled.roots) inspect(root);
        // Excluding the OTHER choice of an active site is sufficient: only selection of the same
        // original edge can normalize with the protected application. Unrelated choices stay live.
        if (exclusions.some((literal) => !literalValue(assignment, literal)))
          throw new TheoryUnsupported('Selected protected edge has another active cooutput site');
        const cases = new Map<number, RawCase[]>();
        const candidates = (choice: SymbolicChoice): readonly RawCase[] => {
          const edge = choice.production.edge,
            before = cases.get(edge.id);
          if (before) return before;
          take('states', 128 + 8 * edge.premises.length);
          // With canonical inputs materialization takes the authenticated retained-output path.
          const canonical: RawCase = Object.freeze({
            rawInputs: Object.freeze(edge.premises.map((fact) => source.facts[fact])),
            rawOutputs: edge.conclusions,
            introduces: edge.introduces,
          });
          const variants: RawCase[] = [canonical];
          const keys = new Set([rawKey(canonical.rawInputs)]);
          for (const item of seed.cases) {
            if (item.choice.production.edge !== edge) continue;
            take('transitions', 24);
            const key = rawKey(item.rawInputs);
            if (!keys.has(key)) {
              keys.add(key);
              variants.push(item);
            }
          }
          cases.set(edge.id, variants);
          return variants;
        };
        const memo = new Map<SymbolicOccurrence, Map<string, number>>();
        const neutral = (site: SymbolicOccurrence, expected: Claim): number => {
          const key = rawKey(expected),
            cached = memo.get(site)?.get(key);
          if (cached !== undefined) return cached;
          take('states', 144);
          const alternatives: number[] = [];
          for (const choice of site.choices) {
            take('transitions', 24);
            if (!arithmeticSeedProfileAdmitsEdge(derived.profile, choice.production.edge)) continue;
            for (const value of candidates(choice)) {
              take('transitions', 32 + 8 * choice.children.length);
              if (rawKey(value.rawOutputs[choice.production.output]) !== key || !neutralCase(choice, value)) continue;
              const guards = choice.children.map((child, role) => neutral(child, value.rawInputs[role]));
              alternatives.push(cnf.and([choice.literal, ...guards]));
            }
          }
          const guard = cnf.or(alternatives),
            row = memo.get(site) ?? new Map<string, number>();
          row.set(key, guard);
          memo.set(site, row);
          return guard;
        };
        const instructions: Instruction[] = [];
        const chain = (item: ArithmeticSeedCase): number => {
          if (!hasEffect.get(item.occurrence)) return neutral(item.occurrence, item.rawOutputs[item.choice.production.output]);
          take('transitions', 80 + 8 * item.choice.children.length);
          const guards = item.choice.children.map((child, role) =>
            hasEffect.get(child) ? chain(selected.get(child)!) : neutral(child, item.rawInputs[role]),
          );
          const app = application(item.choice, item),
            needed = Object.freeze([item.choice.production.output]);
          if (!arithmeticNoop(compiled, app, needed, item.rawInputs.length)) {
            const ref = {
              app: app.id,
              output: item.choice.production.output,
              fact: factKey(item.rawOutputs[item.choice.production.output]),
            };
            const consumer: Application = {
              ...app,
              id: 'observation:consumer',
              rule: item.occurrence.parentRule as RuleId,
              premises: [ref],
            };
            cnf.reserve(160);
            instructions.push(
              Object.freeze({
                rule: app.rule,
                binding: app.binding,
                premises: item.rawInputs,
                outputs: item.rawOutputs,
                needed,
                lengthReading: needsLengthEvaluation(app, {
                  applications: item.occurrence.parentRule ? [app, consumer] : [app],
                  root: item.occurrence.parentRule ? { ...ref, app: consumer.id } : ref,
                }),
              }),
            );
          }
          return cnf.and([item.choice.literal, ...guards]);
        };
        const guard = cnf.and([seed.root.occurrence.active, chain(seed.root), ...exclusions, truth]);
        const key = keyOf(compiled, [Object.entries(source.snapshot.sources), instructions, seed.rootRaw]);
        const before = members.get(key);
        cnf.reserve(96 + 8 * instructions.length);
        const member = Object.freeze({
          key,
          guard: before ? cnf.or([before.guard, guard]) : guard,
          instructions: Object.freeze(instructions),
          root: seed.rootRaw,
        });
        arithmeticSeedProfileView(derived.profile);
        members.set(key, member);
        return { status: 'certified', member };
      } catch (error) {
        return {
          status: error instanceof SymbolicLimit || error instanceof TheoryLimit ? 'inconclusive' : 'unsupported',
          reason: String(error),
        };
      }
    },
  };
}
