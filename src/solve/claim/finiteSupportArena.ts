/** Checked-graph structural families for symbolic backends; no objective, publication or default search. */
import { isImmutableData } from './identity';
import { captureFiniteSupportSource, FiniteSupportSourceInvalid } from './finiteSupportSource';
import type { InferenceSupport, InferenceSupportRef } from './inferenceExtraction';
import { createSupportInterner, supportInterningStats } from './inferenceSupportInterner';
import {
  captureFiniteSupportModel,
  FINITE_SUPPORT_DECODE_LIMITS,
  FiniteSupportModelInvalid,
  FiniteSupportModelLimit,
  type FiniteSupportModel,
  type FiniteSupportDecodeLimits,
} from './finiteSupportModel';
import type { InferenceTemplate, InferenceWorkspace } from './inferenceWorkspace';
import type { Claim, ProofContext, ProofSnapshot, RuleRegistry, SourceAuthority } from './types';

export interface FiniteSupportCoverage {
  readonly archive: 'captured-complete';
  readonly discovery: 'complete' | 'prefix' | 'unknown';
  readonly generation: 'complete' | 'prefix' | 'unknown';
}
type FiniteSupportSource = Pick<
  InferenceWorkspace,
  'snapshot' | 'context' | 'registry' | 'namespace' | 'facts' | 'edges' | 'authorized' | 'matches'
>;
export interface FiniteSupportArenaRequest {
  readonly workspace: FiniteSupportSource;
  readonly authority: SourceAuthority;
  /** Stable deterministic predicate of the original plan, applied to every captured fact. */
  readonly goal: (claim: Claim) => boolean;
  readonly depth: number;
  readonly coverage: FiniteSupportCoverage;
  readonly discoveryRuleIds: readonly string[];
  readonly stop: { readonly reason: string; readonly pendingRules: number; readonly caps: readonly string[] };
}
export interface FiniteSupportArenaLimits {
  readonly work: number;
  readonly states: number;
  readonly productions: number;
  readonly references: number;
  /** Cumulative structural/content reservations; borrowed input, telemetry and VM overhead are excluded. */
  readonly bytes: number;
}
export const FINITE_SUPPORT_ARENA_LIMITS: FiniteSupportArenaLimits = Object.freeze({
  work: 2_000_000,
  states: 16_384,
  productions: 65_536,
  references: 262_144,
  bytes: 32 * 1024 * 1024,
});
export interface FiniteSupportArenaStats extends FiniteSupportArenaLimits {
  readonly sourceSlots: number;
  readonly activeTemplates: number;
  readonly activeOutputs: number;
  readonly activePremises: number;
  readonly roots: number;
  readonly masks: number;
  readonly supplyYields: number;
  readonly cycleExcluded: number;
}
interface FiniteSupportFamily {
  readonly id: number;
  readonly fact: number;
  readonly remainingDepth: number;
  readonly productions: readonly number[];
}
export interface FiniteSupportProduction {
  readonly id: number;
  readonly family: number;
  readonly inference: number;
  readonly edge: InferenceTemplate;
  readonly output: number;
  /** Each role independently chooses a member, even when family IDs repeat. */
  readonly children: readonly number[];
}
export interface FiniteSupportArena {
  readonly profile: 'finite-support-arena-v2';
}
export interface FiniteSupportArenaView {
  readonly namespace: object;
  readonly snapshot: ProofSnapshot;
  readonly context: ProofContext;
  readonly registry: RuleRegistry;
  readonly facts: readonly Claim[];
  readonly sourceEdges: readonly InferenceTemplate[];
  readonly depth: number;
  readonly coverage: FiniteSupportCoverage;
  readonly discoveryRuleIds: readonly string[];
  readonly stop: FiniteSupportArenaRequest['stop'];
  readonly activeEdgeIds: readonly number[];
  readonly excludedEdgeIds: readonly number[];
  /** Complete producer lists for every root/premise demand in this captured archive. */
  readonly demands: readonly {
    readonly fact: number;
    readonly producers: readonly { readonly inference: number; readonly output: number }[];
  }[];
  readonly roots: readonly number[];
  readonly families: readonly FiniteSupportFamily[];
  readonly productions: readonly FiniteSupportProduction[];
}
type FiniteSupportArenaCompletion = { readonly stats: FiniteSupportArenaStats } & (
  | { readonly status: 'running' }
  | { readonly status: 'compiled'; readonly arena: FiniteSupportArena }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: keyof FiniteSupportArenaLimits | 'cancelled' }
);
export interface FiniteSupportArenaCompiler {
  advance(supply?: number): FiniteSupportArenaCompletion;
  completion(): FiniteSupportArenaCompletion;
  cancel(): FiniteSupportArenaCompletion;
}
class ArenaLimit {
  constructor(readonly reason: string) {}
}
class ArenaInvalid {
  constructor(readonly reason: string) {}
}
const natural = (n: number) => Number.isSafeInteger(n) && n >= 0;
function tighten<T extends object>(maximum: T, overrides: Partial<T>): T {
  const result = Object.freeze({ ...maximum, ...overrides });
  for (const key of Object.keys(result) as (keyof T)[])
    if (!Object.hasOwn(maximum, key) || !natural(result[key] as number) || (result[key] as number) > (maximum[key] as number))
      throw Error('Invalid finite arena limit');
  return result;
}
interface PrivateArena {
  readonly view: FiniteSupportArenaView;
  readonly valid: () => boolean;
}
const arenas = new WeakMap<FiniteSupportArena, PrivateArena>();
/** Authenticated in-process view; transport admission necessarily creates a new namespace elsewhere. */
export function finiteSupportArenaView(arena: FiniteSupportArena): FiniteSupportArenaView {
  const owned = arenas.get(arena);
  if (!owned || !owned.valid()) throw Error('Unknown or changed finite support arena');
  return owned.view;
}

/** Every selected edge keeps its full original bundle; only unreachable producers are excluded. */
export function createFiniteSupportArenaCompiler(
  request: FiniteSupportArenaRequest,
  overrides: Partial<FiniteSupportArenaLimits> = {},
): FiniteSupportArenaCompiler {
  const limits = tighten(FINITE_SUPPORT_ARENA_LIMITS, overrides);
  const stats = {
    work: 0,
    states: 0,
    productions: 0,
    references: 0,
    bytes: 0,
    sourceSlots: 0,
    activeTemplates: 0,
    activeOutputs: 0,
    activePremises: 0,
    roots: 0,
    masks: 0,
    supplyYields: 0,
    cycleExcluded: 0,
  };
  const workspace = request.workspace,
    authority = request.authority;
  const facts = workspace.facts,
    edges = workspace.edges,
    namespace = workspace.namespace;
  const snapshot = workspace.snapshot,
    context = workspace.context,
    registry = workspace.registry,
    authorized = workspace.authorized,
    matches = workspace.matches;
  const validate = authority.validate,
    goalCorner = authority.goalCorner,
    goal = request.goal,
    depth = request.depth;
  let terminal: Exclude<FiniteSupportArenaCompletion, { readonly status: 'running' }> | undefined;
  const valid = () =>
    workspace.facts === facts &&
    workspace.edges === edges &&
    workspace.namespace === namespace &&
    workspace.snapshot === snapshot &&
    workspace.context === context &&
    workspace.registry === registry &&
    workspace.authorized === authorized &&
    workspace.matches === matches &&
    authority.validate === validate &&
    authority.goalCorner === goalCorner;
  const take = (kind: keyof FiniteSupportArenaLimits, amount = 1) => {
    if (amount > limits[kind] - stats[kind]) throw new ArenaLimit(kind);
    stats[kind] += amount;
  };
  const unsupported = (reason: string) => {
    terminal = { status: 'unsupported', reason, stats: { ...stats } };
  };
  const completion = (): FiniteSupportArenaCompletion => {
    if (!valid()) unsupported('Captured source/context/graph identity changed');
    return { ...(terminal ?? { status: 'running' as const }), stats: { ...stats } };
  };
  let capturedCoverage: FiniteSupportCoverage = Object.freeze({
    archive: 'captured-complete',
    discovery: 'unknown',
    generation: 'unknown',
  });
  let capturedRules: readonly string[] = Object.freeze([]);
  let capturedStop: FiniteSupportArenaRequest['stop'] = Object.freeze({ reason: 'unknown', pendingRules: 0, caps: Object.freeze([]) });
  try {
    const coverage = request.coverage,
      stop = request.stop,
      rules = request.discoveryRuleIds;
    if (
      coverage.archive !== 'captured-complete' ||
      !['complete', 'prefix', 'unknown'].includes(coverage.discovery) ||
      !['complete', 'prefix', 'unknown'].includes(coverage.generation) ||
      rules.length > 512 ||
      stop.caps.length > 64 ||
      !natural(stop.pendingRules) ||
      stop.reason.length > 128 ||
      rules.some((id) => id.length > 128 || !registry.some((rule) => rule.id === id)) ||
      stop.caps.some((cap) => cap.length > 128)
    )
      throw new ArenaInvalid('Invalid capture/discovery evidence');
    take(
      'bytes',
      160 +
        32 * rules.length +
        32 * stop.caps.length +
        2 * (stop.reason.length + rules.reduce((n, id) => n + id.length, 0) + stop.caps.reduce((n, id) => n + id.length, 0)),
    );
    capturedCoverage = Object.freeze({ archive: coverage.archive, discovery: coverage.discovery, generation: coverage.generation });
    capturedRules = Object.freeze([...rules]);
    capturedStop = Object.freeze({ reason: stop.reason, pendingRules: stop.pendingRules, caps: Object.freeze([...stop.caps]) });
  } catch (error) {
    if (error instanceof ArenaLimit)
      terminal = { status: 'inconclusive', reason: error.reason as keyof FiniteSupportArenaLimits, stats: { ...stats } };
    else unsupported(error instanceof ArenaInvalid ? error.reason : String(error));
  }
  function* run(): Generator<void> {
    try {
      if (!authorized || !matches.call(workspace, snapshot, context, registry, authority))
        throw new ArenaInvalid('Original source/checker authority rejected');
      if (
        !natural(depth) ||
        depth < 1 ||
        depth > 32 ||
        edges.length > 2048 ||
        facts.length > 512 ||
        !Object.isFrozen(edges) ||
        !Object.isFrozen(facts) ||
        !isImmutableData(namespace)
      )
        throw new ArenaInvalid('Outside finite arena source/depth envelope');
      const { producers, rootFacts, demanded, active } = yield* captureFiniteSupportSource(facts, edges, goal, take, stats);
      const words = Math.ceil(facts.length / 32);
      take('bytes', 48 + 8 * edges.length);
      const edgeMasks: (readonly number[] | undefined)[] = new Array(edges.length);
      for (const id of active) {
        take('bytes', 24 + 8 * words);
        const mask = new Array<number>(words).fill(0);
        for (const fact of edges[id].outputs) {
          take('work');
          yield;
          mask[fact >>> 5] = (mask[fact >>> 5] | (1 << (fact & 31))) >>> 0;
        }
        edgeMasks[id] = Object.freeze(mask);
      }
      const masks: (readonly number[])[] = [],
        maskKeys = new Map<string, number>();
      const internMask = (mask: readonly number[]): number => {
        take('work');
        take('bytes', 32 + 24 * words);
        const key = mask.join(',');
        const previous = maskKeys.get(key);
        if (previous !== undefined) return previous;
        take('bytes', 48);
        const id = masks.length;
        masks.push(mask);
        maskKeys.set(key, id);
        stats.masks++;
        return id;
      };
      take('bytes', 24 + 8 * words);
      const empty = internMask(Object.freeze(new Array<number>(words).fill(0)));
      const families: { id: number; fact: number; remainingDepth: number; productions: number[] }[] = [];
      const productions: FiniteSupportProduction[] = [],
        familyMasks: number[] = [],
        familyKeys = new Map<string, number>();
      const family = (fact: number, remainingDepth: number, mask: number): number => {
        take('work');
        take('bytes', 64);
        const key = `${fact}:${remainingDepth}:${mask}`;
        const previous = familyKeys.get(key);
        if (previous !== undefined) return previous;
        take('states');
        take('bytes', 112);
        const id = families.length;
        families.push({ id, fact, remainingDepth, productions: [] });
        familyMasks.push(mask);
        familyKeys.set(key, id);
        return id;
      };
      take('bytes', 24 + 8 * rootFacts.length);
      const roots: number[] = [];
      for (const fact of rootFacts) {
        take('work');
        yield;
        roots.push(family(fact, depth, empty));
      }
      for (let id = 0; id < families.length; id++) {
        take('work');
        yield;
        const state = families[id];
        if (!state.remainingDepth) continue;
        const forbidden = masks[familyMasks[id]];
        for (const ref of producers[state.fact]) {
          take('work');
          yield;
          const edge = edges[ref.inference],
            mask = edgeMasks[ref.inference]!;
          let intersects = false;
          for (let word = 0; word < words; word++) {
            take('work');
            yield;
            if (mask[word] & forbidden[word]) intersects = true;
          }
          if (intersects) {
            stats.cycleExcluded++;
            continue;
          }
          take('bytes', 24 + 8 * words);
          const union = new Array<number>(words);
          for (let word = 0; word < words; word++) {
            take('work');
            yield;
            union[word] = (mask[word] | forbidden[word]) >>> 0;
          }
          const nextMask = internMask(Object.freeze(union));
          take('productions');
          take('references', edge.premises.length);
          take('bytes', 104 + 8 * edge.premises.length);
          const children: number[] = [];
          for (const fact of edge.premises) {
            take('work');
            yield;
            children.push(family(fact, state.remainingDepth - 1, nextMask));
          }
          const production = Object.freeze({
            id: productions.length,
            family: id,
            inference: ref.inference,
            edge,
            output: ref.output,
            children: Object.freeze(children),
          });
          productions.push(production);
          state.productions.push(production.id);
        }
      }
      take('bytes', 96 + 16 * edges.length + 48 * demanded.size);
      const activeEdgeIds: number[] = [],
        excludedEdgeIds: number[] = [];
      for (let id = 0; id < edges.length; id++) {
        take('work');
        yield;
        (active.has(id) ? activeEdgeIds : excludedEdgeIds).push(id);
      }
      const demands: { fact: number; producers: readonly { inference: number; output: number }[] }[] = [];
      for (const fact of demanded) {
        take('work');
        yield;
        for (const ref of producers[fact]) Object.freeze(ref);
        demands.push(Object.freeze({ fact, producers: Object.freeze(producers[fact]) }));
      }
      for (const state of families) {
        take('work');
        yield;
        Object.freeze(state.productions);
        Object.freeze(state);
      }
      const view = Object.freeze({
        namespace,
        snapshot,
        context,
        registry,
        facts,
        sourceEdges: edges,
        depth,
        coverage: capturedCoverage,
        discoveryRuleIds: capturedRules,
        stop: capturedStop,
        activeEdgeIds: Object.freeze(activeEdgeIds),
        excludedEdgeIds: Object.freeze(excludedEdgeIds),
        demands: Object.freeze(demands),
        roots: Object.freeze(roots),
        families: Object.freeze(families),
        productions: Object.freeze(productions),
      });
      const arena = Object.freeze({ profile: 'finite-support-arena-v2' as const });
      arenas.set(arena, { view, valid });
      terminal = { status: 'compiled', arena, stats: { ...stats } };
    } catch (error) {
      if (error instanceof ArenaLimit)
        terminal = { status: 'inconclusive', reason: error.reason as keyof FiniteSupportArenaLimits, stats: { ...stats } };
      else
        unsupported(
          error instanceof ArenaInvalid || error instanceof FiniteSupportSourceInvalid
            ? error.reason
            : `Compiler callback/configuration failed: ${error instanceof Error ? error.message : String(error)}`,
        );
    }
  }
  const iterator = run();
  return {
    advance(supply = 64) {
      if (!natural(supply) || supply < 1 || supply > 1_000_000) throw Error('Invalid finite arena supply');
      if (completion().status !== 'running') return completion();
      for (let i = 0; i < supply; i++) if (iterator.next().done) return completion();
      if (!terminal) stats.supplyYields++;
      return completion();
    },
    completion,
    cancel() {
      if (!terminal) {
        terminal = { status: 'inconclusive', reason: 'cancelled', stats: { ...stats } };
        iterator.return(undefined);
      }
      return completion();
    },
  };
}

export type { FiniteSupportModel, FiniteSupportDecodeLimits } from './finiteSupportModel';
export { FINITE_SUPPORT_DECODE_LIMITS } from './finiteSupportModel';
export type FiniteSupportDecoded = { readonly stats: FiniteSupportDecodeLimits } & (
  | { readonly status: 'decoded'; readonly admission: 'structural-only'; readonly support: InferenceSupportRef }
  | { readonly status: 'unsupported'; readonly reason: string }
  | { readonly status: 'inconclusive'; readonly reason: keyof FiniteSupportDecodeLimits | 'cancelled' }
);
/** No tree enumeration. A synchronous model check under explicit caps and checkpoint cancellation. */
export function decodeFiniteSupportModel(
  arena: FiniteSupportArena,
  model: FiniteSupportModel,
  options: { readonly limits?: Partial<FiniteSupportDecodeLimits>; readonly cancelled?: () => boolean } = {},
): FiniteSupportDecoded {
  const limits = tighten(FINITE_SUPPORT_DECODE_LIMITS, options.limits ?? {});
  const stats = { work: 0, nodes: 0, references: 0, pairs: 0, bytes: 0 };
  const take = (kind: keyof FiniteSupportDecodeLimits, amount = 1) => {
    if (kind === 'work' && options.cancelled?.()) throw new ArenaLimit('cancelled');
    if (amount > limits[kind] - stats[kind]) throw new ArenaLimit(kind);
    stats[kind] += amount;
  };
  try {
    const view = finiteSupportArenaView(arena);
    const { rows, root, inputNodes, count } = captureFiniteSupportModel(model, view.sourceEdges, limits, take);
    const wanted = view.sourceEdges[rows[root.node].inference].outputs[root.output];
    const rootFamily = view.roots.find((id) => view.families[id].fact === wanted);
    if (rootFamily === undefined) throw new ArenaInvalid('Root is not an original goal fact');
    take('bytes', 96);
    const pending = [{ node: root.node, family: rootFamily, output: root.output }],
      pairs = new Set<string>(),
      reached = new Set<number>();
    while (pending.length) {
      take('work');
      const ref = pending.pop()!;
      take('bytes', 64);
      const key = `${ref.node}:${ref.family}`;
      if (pairs.has(key)) continue;
      take('pairs');
      take('bytes', 48);
      pairs.add(key);
      reached.add(ref.node);
      const row = rows[ref.node],
        family = view.families[ref.family];
      let selected: FiniteSupportProduction | undefined;
      for (const id of family.productions) {
        take('work');
        const production = view.productions[id];
        if (production.inference === row.inference && production.output === ref.output) {
          selected = production;
          break;
        }
      }
      if (!selected) throw new ArenaInvalid('Model path is outside packed family');
      take('bytes', 32 * row.premises.length);
      for (let role = 0; role < row.premises.length; role++) pending.push({ ...row.premises[role], family: selected.children[role] });
    }
    if (reached.size !== rows.length) throw new ArenaInvalid('Disconnected model padding');
    take('bytes', 24 + 8 * rows.length);
    const built: InferenceSupport[] = [],
      interner = createSupportInterner(view.namespace, supportInterningStats());
    for (const row of rows) {
      take('work');
      take('bytes', 320 + 160 * row.premises.length);
      built.push(
        interner.intern(
          view.sourceEdges[row.inference],
          row.premises.map((ref) => ({ node: built[ref.node], output: ref.output })),
        ),
      );
    }
    if (model.nodes !== inputNodes || inputNodes.length !== count) throw new ArenaInvalid('Borrowed model row view changed');
    finiteSupportArenaView(arena); // A cancellation predicate may have changed the original live view.
    return {
      status: 'decoded',
      admission: 'structural-only',
      support: Object.freeze({ node: built[root.node], output: root.output }),
      stats: { ...stats },
    };
  } catch (error) {
    if (error instanceof ArenaLimit || error instanceof FiniteSupportModelLimit)
      return { status: 'inconclusive', reason: error.reason as keyof FiniteSupportDecodeLimits | 'cancelled', stats: { ...stats } };
    return {
      status: 'unsupported',
      reason: error instanceof ArenaInvalid || error instanceof FiniteSupportModelInvalid ? error.reason : String(error),
      stats: { ...stats },
    };
  }
}
