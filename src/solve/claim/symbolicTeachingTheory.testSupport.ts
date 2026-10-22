/** Source-pinned arithmetic observation theory, owned by one authenticated finite arena. */
import { checkedTeachingArithmeticWork, scalarValue, type TeachingArithmeticWork } from './arithmeticWork';
import { compoundWork, needsLengthEvaluation } from './compoundWork';
import { factKey, immutable, stableKey } from './identity';
import { finiteSupportArenaView } from './finiteSupportArena';
import { replay } from './replay';
import { teachingRuleCoverage, TEACHING_WEIGHTS } from './teachingQuality';
import type { InferenceWorkspace } from './inferenceWorkspace';
import type { Application, Claim, ReplayedProof, RuleBinding, RuleId, SearchLimits, SourceAuthority } from './types';
import {
  decodeSymbolicAssignment,
  literalValue,
  type CompiledSymbolicArena,
  type SymbolicAssignment,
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
export interface ArithmeticTapeClass {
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
export interface TapeStats {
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
    noWork && app.rule === 'source.admit' && app.binding.kind === 'source.admit' &&
    declaredPremises === 0 && !app.introduces.length && app.outputs.length === 1 &&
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
    premises: Object.freeze(edge.premises.map((fact) => compiled.source.facts[fact])),
    outputs: edge.conclusions,
    needed,
    lengthReading: needsLengthEvaluation(app, {
      applications: parentRule ? [app, consumer] : [app],
      root: parentRule ? { ...ref, app: consumer.id } : ref,
    }),
  });
}

function observedKey(compiled: CompiledSymbolicArena, proof: ReplayedProof): string {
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
    compiled.cnf.reserve(128 + 16 * app.premises.length + 8 * slots.length);
    instructions.push({
      rule: app.rule,
      binding: app.binding,
      premises: app.premises.map((ref) => byId.get(ref.app)!.outputs[ref.output]),
      outputs: app.outputs,
      needed: slots,
      lengthReading: needsLengthEvaluation(app, proof),
    });
  }
  return keyOf(compiled, [Object.entries(compiled.source.snapshot.sources), instructions, byId.get(proof.root.app)!.outputs[proof.root.output]]);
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

/**
 * Complete class guards for a deliberately conservative profile. Fixed raw outputs and unique
 * effectful instances determine needed masks. At most one effectful child path fixes the order
 * after no-op erasure, regardless of digest-sorted sibling traversal. Unsupported is explicit.
 */
export function compileArithmeticTapeTheory(compiled: CompiledSymbolicArena, overrides: Partial<{ states: number; transitions: number }> = {}):
  | { readonly status: 'compiled'; readonly theory: ArithmeticTapeTheory }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: string } {
  const stats = { states: 0, transitions: 0, measurements: 0, materializations: 0, replays: 0 };
  try {
    const limits = { states: 4096, transitions: 16_384, ...overrides };
    for (const [name, value] of Object.entries(limits))
      if (!Number.isSafeInteger(value) || value < 0 || value > (name === 'states' ? 4096 : 16_384) || !['states', 'transitions'].includes(name)) throw new TheoryUnsupported('Invalid theory capacity');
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
          keyOf(compiled, compiled.source.facts[compiled.source.families[occurrence.family].fact])
        ) throw new TheoryUnsupported('Noncanonical raw producer output');
        const item = instruction(compiled, choice, occurrence.parentRule);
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
      return Object.freeze([...grouped].map(([key, word]) => Object.freeze({ key, instructions: word.instructions, guard: compiled.cnf.or(word.guards) })));
    };
    const classes: ArithmeticTapeClass[] = [];
    for (const root of compiled.roots) {
      const rawRoot = compiled.source.facts[compiled.source.families[root.family].fact];
      for (const word of words(root)) {
        compiled.cnf.reserve(96);
        classes.push(Object.freeze({
          key: keyOf(compiled, [Object.entries(compiled.source.snapshot.sources), word.instructions, rawRoot]),
          guard: compiled.cnf.and([root.active, word.guard]),
          instructions: word.instructions,
          root: rawRoot,
        }));
      }
    }
    const retained = new Map<ArithmeticTapeClass, { arithmetic: TeachingArithmeticWork; representativeProof: ReplayedProof }>();
    const valid = () => {
      if (finiteSupportArenaView(compiled.arena) !== compiled.source) throw Error('Changed tape source');
    };
    return {
      status: 'compiled',
      theory: {
        classes: Object.freeze(classes),
        statistics: () => ({ ...stats }),
        measure(member, assignment, workspace, authority, limits = {}) {
          valid();
          if (!compiled.cnf.acceptsAssignment(assignment)) throw Error('Unsatisfied theory assignment');
          if (!classes.includes(member) || !literalValue(assignment, member.guard)) throw Error('Foreign or false tape guard');
          if (
            workspace.namespace !== compiled.source.namespace || workspace.facts !== compiled.source.facts ||
            workspace.edges !== compiled.source.sourceEdges || !workspace.matches(compiled.source.snapshot, compiled.source.context, compiled.source.registry, authority)
          ) throw Error('Foreign tape workspace/authority');
          const cached = retained.get(member);
          if (cached) return cached;
          const decoded = decodeSymbolicAssignment(compiled, assignment).decoded;
          if (decoded.status !== 'decoded') throw Error(`Tape decode ${decoded.status}`);
          stats.materializations++;
          const materialized = workspace.materialize(decoded.support);
          stats.replays++;
          const checked = replay(compiled.source.snapshot, materialized.candidate, materialized.store, compiled.source.registry, limits, authority, { context: compiled.source.context });
          if (!checked.ok) throw Error(`Tape representative replay: ${checked.error}`);
          if (observedKey(compiled, checked.proof) !== member.key) throw Error('Unsound arithmetic observation compiler');
          stats.measurements++;
          // The existing evaluator owns ALL expression/alias/node writes and partial rollback.
          // No state transaction or arithmetic rule implementation is reproduced here.
          const arithmetic = immutable(checkedTeachingArithmeticWork(compiled.source.snapshot, checked.proof.applications, checked.proof.root));
          if (!Number.isSafeInteger(arithmetic.work * TEACHING_WEIGHTS.arithmetic) || arithmetic.work < 0) throw Error('Unsafe arithmetic measurement');
          keyOf(compiled, { arithmetic, proof: checked.proof });
          compiled.cnf.reserve(128 + 8 * arithmetic.unknown.length);
          const result = Object.freeze({ arithmetic, representativeProof: checked.proof });
          retained.set(member, result);
          return result;
        },
        measuredCurrentLowerBounds() {
          valid();
          compiled.cnf.reserve(32 + 64 * retained.size);
          return [...retained].filter(([, value]) => !value.arithmetic.unknown.length).map(([member, value]) => ({
            literal: member.guard,
            weight: value.arithmetic.work * TEACHING_WEIGHTS.arithmetic,
          }));
        },
      },
    };
  } catch (error) {
    return { status: error instanceof TheoryUnsupported ? 'unsupported' : 'inconclusive', reason: String(error) };
  }
}

/** One known root teaching event is a positive LB even if later motifs merge. */
export function rootIdeaLowerBounds(compiled: CompiledSymbolicArena): readonly { readonly literal: number; readonly weight: number }[] {
  const maximum = compiled.roots.reduce((sum, root) => sum + root.choices.length, 0);
  compiled.cnf.reserve(32 + 32 * maximum);
  const terms: { literal: number; weight: number }[] = [];
  for (const root of compiled.roots) for (const choice of root.choices) {
    const edge = choice.production.edge;
    const app: Application = { id: 'root-observation', snapshot: compiled.source.snapshot.id, rule: edge.rule, revision: edge.revision, binding: edge.binding, outputs: edge.conclusions, introduces: edge.introduces, premises: [] };
    const work = compoundWork(compiled.source.snapshot, app, [edge.conclusions[choice.production.output]]),
      techniques = app.binding.kind === 'section.area-fan' && app.binding.triangles.length === 1 ? [] : work.techniques ?? [app.rule];
    const event = techniques.some((technique) => {
      const primitive = compiled.source.registry.find((rule) => rule.id === technique);
      if (!primitive) return false;
      const coverage = teachingRuleCoverage(primitive);
      return coverage !== 'definition' && coverage !== 'identity' && coverage !== 'unmapped';
    });
    if (event) terms.push({ literal: choice.literal, weight: TEACHING_WEIGHTS.ideas });
  }
  return Object.freeze(terms);
}
