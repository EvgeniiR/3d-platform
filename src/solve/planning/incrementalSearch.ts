/** Tabled backward obligations and checked semantic inferences over one growing definition arena. */
import { planeAnchors } from '../claim/planes';
import { factShape } from '../claim/factShape';
import { auxiliaryId, canonicalLine, factKey, freezeSnapshot, immutable, planeId, stableKey } from '../claim/identity';
import { isOwnedInferenceWorkspace, type InferenceWorkspace } from '../claim/inferenceWorkspace';
import type {
  BackwardObligation,
  BackwardView,
  Claim,
  ClaimPattern,
  FactEntry,
  ProofContext,
  ProofSnapshot,
  RuleRegistry,
  RuleBinding,
  RuleProposal,
  RuleSpec,
  SourceAuthority,
} from '../claim/types';
import { ruleAllowed } from '../claim/policy';
import { definitionParents, resolvePlane } from '../claim/truth';
import { observationEnabled, observePhase } from '../observation';
import { constructionCandidates, admitConstructionWorld, admitConstructionContext, type ConstructionRequest } from './constructionRequests';
import { constructorPrerequisites } from './constructorPrerequisites';
import { metricSourcePrerequisites } from './metricSourcePrerequisites';
import type {
  IncrementalGeometryEvent,
  IncrementalGeometryView,
  IncrementalSourceCursor,
  IncrementalSourceEvent,
} from '../rules/incrementalGeometry';
import { incrementalGeometry } from '../rules/incrementalGeometry';
import { claimDependencies, obligationDependencies } from '../claim/objectDependencies';
import {
  definitionDomainIdentity,
  eligibleDefinition,
  activateFigureDefinition,
  figureDefinitionArena,
} from '../rules/figureDefinitionArena';
import { definitionDeclarations } from '../definitions/declarations';
import { definitionExistence } from '../rules/definitionExistence';
import { sourceDeclarationBindings } from './structure/metricSourceCapabilities';
import { tetrahedronEdges } from '../claim/sectionTruth';
import { tetrahedronRegularityPremises } from '../rules/figureCapabilities';
import { congruentRepresentative, nativeCongruentFaceObligations } from '../rules/solidObligations';
import { modelScreen } from './modelScreen';
import { DEFERRED_TOOL_RULES } from '../claim/toolClasses';

export interface IncrementalSearchLimits {
  readonly work: number;
  readonly goals: number;
  readonly rows: number;
  readonly facts: number;
  readonly applications: number;
  readonly depth: number;
  readonly auxiliaries: number;
  readonly constructionDepth: number;
  readonly goalCorners: number;
}
export const INCREMENTAL_SEARCH_LIMITS: IncrementalSearchLimits = Object.freeze({
  work: 32768,
  goals: 1024,
  rows: 2048,
  facts: 512,
  applications: 2048,
  depth: 10,
  auxiliaries: 3,
  constructionDepth: 3,
  goalCorners: 0,
});
/**
 * Structure first: a goal considers the obligations of a general-purpose tool (`claim/toolClasses.ts`) only after this much
 * work has passed since it first met one, or when nothing else is left to do. The work is the structural alternatives' head
 * start, in the units of `spend`.
 */
export const STRUCTURE_FIRST_WORK = 2048;
/**
 * Goals that state a relation between objects and carry no number: once one holds a checked fact, its other derivations are
 * not opened. A second proof of an incidence, direction or perpendicularity would only open more such goals around the
 * figure's parallel edges, and a derivation that is cheaper to teach shares the facts the goals already hold.
 */
const QUANTITY_GOALS: ReadonlySet<ClaimPattern['kind']> = new Set([
  'length-sq',
  'length-ratio-sq',
  'angle',
  'distance-sq',
  'distance-to-line-sq',
  'distance-between-lines-sq',
  'triangle-area-sq',
  'polygon-area-sq',
  'section-area-sq',
  'tetra-volume-sq',
  'solid-volume-sq',
  'solid-surface-area',
]);
/** Measures that stay in queue order: the leaves every metric row requests, and the distances that angle and distance rows reach on their own. */
const ELEMENTARY_MEASURES: ReadonlySet<ClaimPattern['kind']> = new Set([
  'length-sq',
  'length-ratio-sq',
  'angle',
  'distance-sq',
  'distance-to-line-sq',
  'distance-between-lines-sq',
]);
type Cursor = Generator<IncrementalGeometryEvent, void, string | null>;
type FactKind = Claim['kind'];
type Inverse = NonNullable<NonNullable<RuleSpec['theorem']>['inverse']>;
type FactReader = {
  readonly inverse?: Inverse;
  readonly backward?: RuleSpec;
  reads: Set<FactKind> | undefined;
};
interface Forward {
  readonly rule: RuleSpec;
  readonly binding?: RuleBinding;
  readonly hints?: readonly Goal[];
  directTried?: boolean;
  readonly reads: readonly FactKind[] | undefined;
  readonly checked: Set<string>;
  readonly failed: Map<string, number>;
  readonly versions: Map<FactKind, number>;
  work: number;
  dispatches: number;
  checks: number;
  reuses: number;
  active: boolean;
  dirty: boolean;
  cursor?: Iterator<RuleProposal>;
  domainRevision?: number;
  /** The unresolved output goals a demand-scoped proposer last ran against. */
  demandKey?: string;
  pending?: RuleProposal;
  /** The facts of its declared read kinds, rebuilt only when one of those kinds has grown. */
  slice?: { readonly stamp: number } & FactSlice;
}
interface Goal {
  readonly id: number;
  /** The newest root request whose expansion reached this goal; see `rootEpoch`. */
  epoch: number;
  readonly pattern: ClaimPattern;
  readonly shape: string;
  depth: number;
  readonly facts: number[];
  readonly consumers: Set<Row>;
  readonly alternatives: Set<Row>;
  readonly cursors: Cursor[];
  readonly receipts: Map<string, string | null>;
  readonly activated: Set<string>;
  deltaQueued: boolean;
  refreshAll: boolean;
  opened: boolean;
  passive: boolean;
  cursor: number;
  receipt: string | null;
  pending?: ConstructionRequest;
  pendingEvent?: { readonly cursor: Cursor; readonly event: IncrementalGeometryEvent };
  chainAcquired: boolean;
  readonly factReaders: Map<object, FactReader>;
  readonly factVersions: Map<FactKind, number>;
  readonly changedKinds: Set<FactKind>;
  factQueued: boolean;
  factCursor?: Cursor;
  factPriority: boolean;
  /** General-purpose tool obligations are admitted: the goal's structural head start is over, or it serves a tool's premise. */
  general: boolean;
  /** Tool obligations held back, by key, and the work at which the first was held. */
  held?: Map<string, BackwardObligation>;
  heldAt: number;
  /** Structural alternatives the goal has produced: a goal with none has nothing to wait for. */
  structural: number;
}
/** The facts a forward proposer sees; the shape and kind buckets are built on first use by a requested-binding dispatch. */
interface FactSlice {
  readonly facts: readonly FactEntry[];
  readonly byKey: ReadonlyMap<string, FactEntry>;
  byShape?: ReadonlyMap<string, readonly FactEntry[]>;
  byKind?: ReadonlyMap<Claim['kind'], readonly FactEntry[]>;
}
interface Row {
  readonly id: number;
  epoch: number;
  readonly obligation: BackwardObligation;
  readonly targets: Set<Goal>;
  readonly premises: Goal[];
  readonly checked: Set<string>;
  readonly failed: Map<string, number>;
  iterator?: Generator<readonly number[]>;
  dirty: boolean;
}
interface DiscoveryProducer {
  readonly id: string;
  readonly progress?: () => { readonly state: 'running' | 'closed' | 'resource'; readonly caps?: readonly string[] };
  readonly cursor: IncrementalSourceCursor;
  receipt: string | null;
  pending?: IncrementalSourceEvent;
  done: boolean;
}
type Job =
  | { readonly kind: 'discovery'; readonly producer: DiscoveryProducer }
  | { readonly kind: 'goal'; readonly goal: Goal }
  | { readonly kind: 'row'; readonly row: Row }
  | { readonly kind: 'construct'; readonly goal: Goal }
  | { readonly kind: 'forward'; readonly forward: Forward }
  | { readonly kind: 'forward-demand' }
  | { readonly kind: 'source' };
export interface GrowingInferenceArena extends InferenceWorkspace {
  extend(snapshot: ProofSnapshot): { readonly ok: boolean; readonly reason?: string };
}
export interface IncrementalSearchRequest {
  readonly workspace: GrowingInferenceArena;
  readonly roots: readonly ClaimPattern[];
  readonly authority: SourceAuthority;
  readonly registry: RuleRegistry;
  readonly context: ProofContext;
  readonly limits?: Partial<IncrementalSearchLimits>;
  /** Engineering language comparison: definitions may be admitted before opening the identical obligations. */
  readonly acquire?: false;
  /** The head start of structural alternatives over general-purpose tools; zero admits the tools at once. */
  readonly structureFirst?: number;
  /** A search without general-purpose tools lets a point the figure's structure proposes wait for no other independent branch. */
  readonly structuralBranches?: true;
  /**
   * A search that wants any proof soon, for a question the ordinary order did not reach: a goal that holds a fact waits while a root
   * has none. The ordinary order keeps the alternatives of every goal in play, which is what makes its first proof a good one, so it
   * stays the default.
   */
  readonly focused?: true;
  /** A deep repair of a first proof: every goal opens with the `repairRoles` of its theorems. */
  readonly repair?: true;
  /** Discovery hooks propose bindings only and hold no mathematical or source authority. */
  readonly discover?: (view: IncrementalGeometryView) => Cursor;
  /** A closed engineering package can replace proposer discovery, never original checkers. */
  readonly inheritedDiscovery?: false;
}
export interface IncrementalSearchDiagnostics {
  readonly route: 'incremental-tabled-v1';
  readonly state: 'running' | 'closed' | 'bounded';
  readonly caps: readonly (keyof IncrementalSearchLimits)[];
  readonly work: number;
  readonly goals: number;
  readonly rows: number;
  readonly checkedTuples: number;
  readonly checkedReuses: number;
  readonly suspended: number;
  readonly wakeups: number;
  readonly deliveries: number;
  readonly sourceIndexes: number;
  readonly sourceWork: number;
  /** Rows dropped for a premise, and goals never opened, because the exact model refutes them. */
  readonly prunedRows: number;
  readonly prunedGoals: number;
  readonly prunedConstructions: number;
  readonly providerCaps: readonly string[];
  readonly exhaustedConsumers: number;
  readonly reopenedConsumers: number;
  readonly deltaRows: number;
  readonly factWakeups: number;
  readonly factDispatches: number;
  readonly forwardWakeups: number;
  readonly forwardDispatches: number;
  readonly forwardRules: readonly {
    readonly rule: string;
    readonly work: number;
    readonly dispatches: number;
    readonly checks: number;
    readonly reuses: number;
    readonly pending: boolean;
    readonly active: boolean;
    readonly dirty: boolean;
    readonly enabled: boolean;
  }[];
  readonly deferredAcquisitions: number;
  /** General-purpose tool obligations held back for structure, and how the holds ended. */
  readonly toolHolds: { readonly held: number; readonly stalled: number; readonly drained: number };
  readonly acquisitions: readonly {
    readonly consumer: number;
    readonly request: ConstructionRequest;
    readonly point: string | null;
    readonly checkedBefore: number;
    readonly checkedAfter: number;
  }[];
  readonly pending: readonly { readonly consumer: number; readonly goal: ClaimPattern; readonly request: ConstructionRequest }[];
  readonly unresolved: readonly ClaimPattern[];
}

export function createIncrementalSearch(request: IncrementalSearchRequest) {
  const workspace = request.workspace;
  if (
    !isOwnedInferenceWorkspace(workspace) ||
    !workspace.matches(workspace.snapshot, request.context, request.registry, request.authority) ||
    typeof workspace.extend !== 'function'
  )
    throw Error('Incremental search requires an owned matching source arena');
  let limits = Object.freeze({ ...INCREMENTAL_SEARCH_LIMITS, ...request.limits });
  for (const value of Object.values(limits)) if (!Number.isSafeInteger(value) || value < 0) throw Error('Invalid incremental search limit');
  const registry = request.registry.filter((rule) => ruleAllowed(rule, request.context));
  const allowed = new Set(registry.map((rule) => rule.id));
  const deferredRules = new Set(registry.filter((rule) => rule.theorem?.deferred).map((rule) => rule.id));
  const goals = new Map<string, Goal>(),
    rows = new Map<string, Row>();
  const jobs = new Map<object, Job>();
  const discoveryProducers = new Map<string, DiscoveryProducer>();
  const urgent = new Set<object>();
  const acquisitionBacklog = new Map<Goal, Job>();
  const structureFirst = request.structureFirst ?? STRUCTURE_FIRST_WORK;
  const heldGoals = new Set<Goal>();
  // Focused search: a goal that holds a fact derives it again only for a better proof, while a root waits for its first one, so it
  // waits here until the rest of the queue has run. It is deferred, not dropped: the next one resumes whenever the queue drains.
  const answeredGoals = new Set<Goal>();
  const passiveForwardGoals = new Set<Goal>();
  const deferredDefinitionGoals = new Map<Goal, Inverse>();
  const toolHolds = { held: 0, stalled: 0, drained: 0 };
  let independentAcquisitionIssued = false,
    releaseIndependentAcquisition = false;
  let urgentTurns = 0,
    rootTurns = 0;
  // A root added to a resident agenda is served before the leftover work of the roots already answered: every goal and row
  // carries the newest root request that reached it, and while some root is open, the work of strictly older requests waits.
  // That work is deferred, not dropped: it runs whenever no work of a current request is queued.
  // Every ROOT_SHARE-th turn serves an open root of a later request, whatever the queue holds, so that its own scan of rows
  // does not wait for the whole queue of the goals that the answered requests left behind.
  const ROOT_SHARE = 16;
  let epoch = 0,
    currentEpoch = 0;
  const rootEpochs = new Map<Goal, number>();
  const factsByShape = new Map<string, number[]>();
  const factsByKind = new Map<FactKind, number[]>();
  const factSubscribers = new Map<FactKind, Set<Goal>>();
  const unknownFactSubscribers = new Set<Goal>();
  const pendingFactKinds = new Set<FactKind>();
  const forwards: Forward[] = registry.flatMap((rule) => {
    const trigger = rule.theorem?.forwardFacts;
    return trigger
      ? [
          {
            rule,
            reads: trigger === true ? rule.theorem?.reads : trigger,
            checked: new Set<string>(),
            failed: new Map<string, number>(),
            versions: new Map<FactKind, number>(),
            work: 0,
            dispatches: 0,
            checks: 0,
            reuses: 0,
            active: false,
            dirty: false,
          },
        ]
      : [];
  });
  const forwardSubscribers = new Map<FactKind, Set<Forward>>();
  const unknownForwardSubscribers = new Set<Forward>();
  const requestedBindings = new Map<string, Forward>();
  type ForwardDemand = FactKind | '*';
  const forwardDemanded = new Set<ForwardDemand>();
  const forwardDemands = new Map<ForwardDemand, number>();
  const forwardDemandOwner = {};
  const forwardEntries: FactEntry[] = [];
  let forwardSlice: ({ readonly count: number } & FactSlice) | undefined;
  for (const item of forwards) {
    if (!item.reads) unknownForwardSubscribers.add(item);
    else
      for (const kind of item.reads) {
        const subscribers = forwardSubscribers.get(kind) ?? new Set<Forward>();
        subscribers.add(item);
        forwardSubscribers.set(kind, subscribers);
      }
  }
  let factFlushDispatches = 0;
  const sourceIndexes = new Map<ProofSnapshot, { indexed: ReturnType<typeof metricSourcePrerequisites>; charged: number }>();
  const caps = new Set<keyof IncrementalSearchLimits>();
  const providerCaps = new Set<string>();
  const acquisitions: IncrementalSearchDiagnostics['acquisitions'][number][] = [];
  let work = 0,
    checkedTuples = 0,
    checkedReuses = 0,
    suspended = 0,
    wakeups = 0,
    deliveries = 0,
    sourceIndexCount = 0,
    sourceWork = 0,
    prunedRows = 0,
    prunedGoals = 0,
    prunedConstructions = 0,
    reopenedConsumers = 0,
    deltaRows = 0,
    factWakeups = 0,
    factDispatches = 0,
    forwardWakeups = 0,
    forwardDispatches = 0;
  let state: IncrementalSearchDiagnostics['state'] = 'running';
  let domainRevision = 0;
  let domainIdentity = definitionDomainIdentity(workspace.snapshot);
  const chargedInventories = new WeakSet<object>();
  const cap = (key: keyof IncrementalSearchLimits) => {
    caps.add(key);
    state = 'bounded';
    return false;
  };
  /** A construction past its limit is refused alone: the agenda keeps working over the objects it has and ends bounded, not closed. */
  const refuse = (key: keyof IncrementalSearchLimits) => {
    caps.add(key);
    return false;
  };
  const spend = () => {
    if (work >= limits.work) return cap('work');
    return (++work, true);
  };
  // A fact the figure or the statement gives is the cheapest way to hold it: no other derivation of the goal is worth opening.
  const given = (goal: Goal) =>
    goal.facts.some((fact) =>
      workspace.producers(fact).some(({ inference }) => {
        const edge = workspace.edgeAt(inference);
        return edge.rule === 'source.admit' && !edge.premises.length;
      }),
    );
  // The snapshot models the admitted givens, so a relation false in it is unprovable; see modelScreen.ts.
  const refuted = (pattern: ClaimPattern) => modelScreen(workspace.snapshot, spend).refutes(pattern);
  const chargeInventory = () => {
    const inventory = figureDefinitionArena(workspace.snapshot);
    if (chargedInventories.has(inventory)) return state === 'running';
    chargedInventories.add(inventory);
    sourceWork += inventory.examined;
    if (inventory.examined > limits.work - work) return cap('work');
    work += inventory.examined;
    if (!inventory.complete) {
      providerCaps.add('eligible-definition-inventory');
      state = 'bounded';
      return false;
    }
    return true;
  };
  const enqueue = (key: object, job: Job) => {
    if (!jobs.has(key)) jobs.set(key, job);
  };
  const enqueueGoal = (goal: Goal, priority = false) => {
    enqueue(goal, { kind: 'goal', goal });
    if (priority) urgent.add(goal);
  };
  const enqueueRow = (row: Row) => {
    row.dirty = true;
    enqueue(row, { kind: 'row', row });
    if (row.premises.every((goal) => goal.facts.length)) urgent.add(row);
  };
  /**
   * A row one premise short of firing, and that premise an area or a volume: the number fires the
   * row, so its goal runs next. Lengths, angles and distances are the leaves every metric row asks for and stay in queue order,
   * as does a missing relation: the order of structural goals shapes which proof is found first. Tools keep their stall wait,
   * and the closing starts once the structural pass has had its work.
   */
  const closeLastPremise = (row: Row) => {
    if (work < 2 * structureFirst || DEFERRED_TOOL_RULES.has(row.obligation.binding.kind)) return;
    let last: Goal | undefined;
    for (const premise of row.premises)
      if (!premise.facts.length) {
        if (last && last !== premise) return;
        last = premise;
      }
    if (
      last &&
      QUANTITY_GOALS.has(last.pattern.kind) &&
      !ELEMENTARY_MEASURES.has(last.pattern.kind) &&
      !last.passive &&
      last.opened &&
      last.depth < limits.depth
    )
      enqueueGoal(last, true);
  };
  const enqueueForward = (item: Forward) => {
    enqueue(item, { kind: 'forward', forward: item });
    if (item.binding || item.rule.theorem?.outputKinds?.some((kind) => !QUANTITY_GOALS.has(kind))) urgent.add(item);
  };
  const scheduleForward = (item: Forward, kind?: FactKind) => {
    if (!item.active || item.hints?.some((goal) => !goal.facts.length)) return;
    if (item.binding && item.hints && !item.directTried && !item.pending) {
      item.directTried = true;
      item.pending = { binding: item.binding, premises: item.hints.map((goal) => factKey(workspace.factAt(goal.facts[0]))) };
    }
    if (kind && (item.versions.get(kind) ?? 0) >= (factsByKind.get(kind)?.length ?? 0)) return;
    if (!item.dirty) forwardWakeups++;
    item.dirty = true;
    enqueueForward(item);
    if (state === 'closed') state = 'running';
  };
  function demandForwardKind(kind: ForwardDemand) {
    if (!forwards.length || forwardDemanded.has(kind)) return;
    forwardDemanded.add(kind);
    forwardDemands.set(kind, 0);
    enqueue(forwardDemandOwner, { kind: 'forward-demand' });
    urgent.add(forwardDemandOwner);
    if (state === 'closed') state = 'running';
  }
  /** A new open goal re-wakes the demand-scoped proposers whose outputs can settle it. */
  function wakeDemandScoped(kind: FactKind) {
    for (const item of forwards) {
      const theorem = item.rule.theorem;
      if (
        theorem?.demandScoped &&
        item.active &&
        (!theorem.outputKinds || theorem.outputKinds.includes(kind) || theorem.demandedBy?.includes(kind))
      )
        scheduleForward(item);
    }
  }
  const forwardSpend = (item: Forward) => {
    if (!spend()) return false;
    item.work++;
    return true;
  };
  /** A goal that the current request reaches joins it. An open goal brings its rows and their premises: its cursor may be spent, so nothing else would reach them. */
  function promote(goal: Goal) {
    goal.epoch = currentEpoch;
    if (goal.facts.length) return;
    for (const alternative of goal.alternatives)
      if (alternative.epoch < currentEpoch) {
        alternative.epoch = currentEpoch;
        for (const premise of alternative.premises) if (premise.epoch < currentEpoch) promote(premise);
      }
  }
  /** The oldest request with an open root; work of earlier requests is deferred while it is open. */
  const liveEpoch = () => {
    let oldest = Infinity;
    for (const [goal, at] of rootEpochs) if (!goal.facts.length && at < oldest) oldest = at;
    return oldest;
  };
  const rootOpen = () => rootGoals.some((goal) => goal && !goal.facts.length);
  const jobEpoch = (job: Job) => (job.kind === 'goal' ? job.goal.epoch : job.kind === 'row' ? job.row.epoch : Infinity);
  const addGoal = (pattern: ClaimPattern, depth: number, general = false, passive = false): Goal | undefined => {
    const shape = factShape(pattern),
      known = goals.get(shape);
    if (!known && refuted(pattern)) {
      prunedGoals++;
      return;
    }
    if (known) {
      if (known.passive && !known.facts.length && !QUANTITY_GOALS.has(pattern.kind)) {
        passiveForwardGoals.add(known);
        if (state === 'closed') state = 'running';
      }
      if (!passive && known.passive) {
        known.passive = false;
        passiveForwardGoals.delete(known);
        demandForwardKind(known.pattern.kind);
        if (known.depth < limits.depth) enqueueGoal(known, true);
      }
      // A tool's step takes its premises' other steps without waiting, also when another alternative met the goal first.
      if (general && !known.general) {
        known.general = true;
        if (known.held) release(known, 'drained');
      }
      if (known.epoch < currentEpoch) promote(known);
      if (depth < known.depth) {
        const unopened = known.depth >= limits.depth;
        known.depth = depth;
        for (const alternative of known.alternatives) {
          if (!spend()) break;
          for (const premise of alternative.premises) {
            if (!spend()) break;
            addGoal(premise.pattern, depth + 1);
          }
        }
        if (unopened) enqueueGoal(known, true);
      }
      return known;
    }
    if (goals.size >= limits.goals) {
      cap('goals');
      return;
    }
    const goal: Goal = {
      id: goals.size,
      epoch: currentEpoch,
      pattern: immutable(pattern),
      shape,
      depth,
      facts: [...(factsByShape.get(shape) ?? [])],
      consumers: new Set(),
      alternatives: new Set(),
      cursors: [],
      receipts: new Map(),
      activated: new Set(),
      deltaQueued: false,
      refreshAll: false,
      opened: false,
      passive,
      cursor: 0,
      receipt: null,
      chainAcquired: false,
      factReaders: new Map(),
      factVersions: new Map(),
      changedKinds: new Set(),
      factQueued: false,
      factPriority: false,
      general: general || structureFirst === 0,
      heldAt: 0,
      structural: 0,
    };
    goals.set(shape, goal);
    if (!goal.facts.length) wakeDemandScoped(pattern.kind);
    if (!passive) demandForwardKind(pattern.kind);
    else if (!goal.facts.length && !QUANTITY_GOALS.has(pattern.kind)) {
      passiveForwardGoals.add(goal);
      if (state === 'closed') state = 'running';
    }
    if (!passive && depth < limits.depth) enqueueGoal(goal, true);
    return goal;
  };
  const rootGoals = request.roots.map((root) => addGoal(root, 0));
  for (const goal of rootGoals) if (goal) rootEpochs.set(goal, 0);
  let publishedFacts = 0;
  const deliver = () => {
    while (publishedFacts < workspace.factCount) {
      const fact = publishedFacts++;
      const claim = workspace.factAt(fact);
      const shape = factShape(claim);
      const kind = claim.kind,
        kindFacts = factsByKind.get(kind) ?? [];
      kindFacts.push(fact);
      factsByKind.set(kind, kindFacts);
      pendingFactKinds.add(kind);
      const matching = factsByShape.get(shape) ?? [];
      matching.push(fact);
      factsByShape.set(shape, matching);
      const goal = goals.get(shape);
      if (!goal) continue;
      goal.facts.push(fact);
      passiveForwardGoals.delete(goal);
      deliveries++;
      for (const consumer of goal.consumers) {
        enqueueRow(consumer);
        wakeJointDefinitionPremises(consumer);
        closeLastPremise(consumer);
      }
    }
    // A finite pass can also acquire new premises over its existing objects.
    // Keep resource stops distinct: their cumulative allowance remains spent.
    if (state === 'closed' && (jobs.size || pendingFactKinds.size)) state = 'running';
  };
  const registerFactReader = (
    goal: Goal,
    key: object,
    reader: Omit<FactReader, 'reads'>,
    kinds: readonly FactKind[] | undefined,
    activate = true,
  ) => {
    let known = goal.factReaders.get(key);
    if (!known) {
      known = { ...reader, reads: kinds ? new Set(kinds) : undefined };
      goal.factReaders.set(key, known);
    } else if (!kinds) known.reads = undefined;
    else if (known.reads) kinds.forEach((kind) => known!.reads!.add(kind));
    if (!known.reads) {
      if (activate) demandForwardKind('*');
      unknownFactSubscribers.add(goal);
      for (const [kind, facts] of factsByKind) if (!goal.factVersions.has(kind)) goal.factVersions.set(kind, facts.length);
    } else
      for (const kind of known.reads) {
        if (activate) demandForwardKind(kind);
        const subscribers = factSubscribers.get(kind) ?? new Set<Goal>();
        subscribers.add(goal);
        factSubscribers.set(kind, subscribers);
        if (!goal.factVersions.has(kind)) goal.factVersions.set(kind, factsByKind.get(kind)?.length ?? 0);
      }
  };
  const observeInverseFacts = (goal: Goal, inverse: Inverse, kinds?: readonly FactKind[]) => {
    if (kinds) {
      registerFactReader(goal, inverse, { inverse }, kinds);
      return;
    }
    const declarations = registry.flatMap((rule) => (rule.theorem?.inverse === inverse ? [rule.theorem] : []));
    if (declarations.length) for (const theorem of declarations) registerFactReader(goal, inverse, { inverse }, theorem.reads);
    else registerFactReader(goal, inverse, { inverse }, undefined);
  };
  // Defining members requested by one criterion form a joint routine demand: neither
  // endpoint membership waits for its sibling. Every resulting row still checks independently.
  const definitionTupleReady = (row: Row, goal: Goal) =>
    row.premises.every((premise) => {
      if (premise === goal || premise.facts.length) return true;
      const target = goal.pattern,
        sibling = premise.pattern;
      if (target.kind === 'on-line' && sibling.kind === 'on-line')
        return (
          sibling.line.includes(sibling.point) &&
          (sibling.point === target.point || stableKey(canonicalLine(sibling.line)) === stableKey(canonicalLine(target.line)))
        );
      return (
        target.kind === 'in-plane' &&
        sibling.kind === 'in-plane' &&
        sibling.plane === target.plane &&
        planeAnchors(workspace.snapshot, sibling.plane).includes(sibling.point)
      );
    });
  const inverseView = (
    goal: Goal,
    changed?: readonly Claim[],
    inverse: Inverse = request.discover ?? incrementalGeometry,
  ): IncrementalGeometryView => ({
    context: request.context,
    rules: registry,
    snapshot: () => workspace.snapshot,
    points: () => Object.keys(workspace.snapshot.points),
    goal: goal.pattern,
    requestedGoals: () => rootGoals.flatMap((root) => (root ? [root.pattern] : [])),
    forInverse: (callback) => inverseView(goal, changed, callback),
    definitionDemandReady() {
      if (rootGoals.includes(goal) || [...goal.consumers].some((consumer) => definitionTupleReady(consumer, goal))) {
        deferredDefinitionGoals.delete(goal);
        return true;
      }
      deferredDefinitionGoals.set(goal, inverse);
      const kinds = [...new Set([...goal.consumers].flatMap((consumer) => consumer.premises.map((premise) => premise.pattern.kind)))];
      // Observe the existing tuple; this wait does not request a new forward fact domain.
      registerFactReader(goal, inverse, { inverse }, kinds, false);
      return false;
    },
    spend,
    facts() {
      observeInverseFacts(goal, inverse);
      return workspace.facts;
    },
    factsOfKinds(...kinds) {
      observeInverseFacts(goal, inverse, kinds);
      return kinds.flatMap((kind) => (factsByKind.get(kind) ?? []).map(workspace.factAt));
    },
    changedFacts() {
      observeInverseFacts(goal, inverse);
      return changed ?? workspace.facts;
    },
    ...(changed ? { delta: true as const } : {}),
  });
  const backwardView = (goal: Goal, rule: RuleSpec, early?: true): BackwardView => ({
    early,
    snapshot: workspace.snapshot,
    geometricScreening: true,
    goal: goal.pattern,
    requestedGoals: () => rootGoals.flatMap((root) => (root ? [root.pattern] : [])),
    points: Object.keys(workspace.snapshot.points),
    spend,
    get facts() {
      registerFactReader(goal, rule, { backward: rule }, backwardReads(rule));
      return workspace.facts;
    },
    factsOfKind(kind) {
      registerFactReader(goal, rule, { backward: rule }, backwardReads(rule));
      return (factsByKind.get(kind) ?? []).map(workspace.factAt);
    },
  });
  function backwardReads(rule: RuleSpec) {
    const declaration = rule.theorem;
    return declaration?.backwardFacts && declaration.backwardFacts !== true ? declaration.backwardFacts : declaration?.reads;
  }
  const row = (owner: Goal | undefined, obligation: BackwardObligation, eager = false) => {
    if (!allowed.has(obligation.binding.kind)) return;
    const tool = DEFERRED_TOOL_RULES.has(obligation.binding.kind) || deferredRules.has(obligation.binding.kind);
    if (tool && owner && !owner.general && !eager) {
      // The goal tries its structural alternatives first; the tool waits for a stall (`release`).
      const key = stableKey(obligation);
      if (!owner.held) {
        owner.held = new Map();
        owner.heldAt = work;
        heldGoals.add(owner);
      }
      if (!owner.held.has(key)) {
        owner.held.set(key, obligation);
        toolHolds.held++;
      }
      return;
    }
    // Exact screens prune impossible proposers, never create evidence or reject a replayed program.
    if (obligation.premises.some(refuted)) {
      prunedRows++;
      return;
    }
    const key = stableKey(obligation);
    const existing = rows.get(key);
    if (existing) {
      if (existing.epoch < currentEpoch) existing.epoch = currentEpoch;
      if (owner) {
        if (!tool) owner.structural++;
        existing.targets.add(owner);
        owner.alternatives.add(existing);
      }
      obligation.premises.forEach((pattern) => addGoal(pattern, (owner?.depth ?? -1) + 1, false, !owner));
      return;
    }
    if (rows.size + requestedBindings.size >= limits.rows) {
      cap('rows');
      return;
    }
    // The premises of a tool's step belong to the tool's argument and take its other steps without waiting.
    if (!tool && owner) owner.structural++;
    const premises = obligation.premises.map((pattern) => addGoal(pattern, (owner?.depth ?? -1) + 1, tool, !owner));
    if (premises.some((goal) => !goal)) return;
    const item: Row = {
      id: rows.size,
      epoch: currentEpoch,
      obligation: immutable(obligation),
      targets: new Set(owner ? [owner] : []),
      premises: premises as Goal[],
      checked: new Set(),
      failed: new Map(),
      dirty: true,
    };
    rows.set(key, item);
    owner?.alternatives.add(item);
    for (const goal of item.premises) {
      goal.consumers.add(item);
      if (deferredDefinitionGoals.has(goal)) scheduleDelta(goal, true);
    }
    enqueueRow(item);
  };
  function wakeJointDefinitionPremises(row: Row) {
    const missing = row.premises.filter((premise) => !premise.facts.length);
    if (missing.length < 2 || !missing.every((goal) => deferredDefinitionGoals.has(goal) && definitionTupleReady(row, goal))) return;
    // Repeated original premise roles share one deferred consumer, which resumes only once.
    for (const goal of new Set(missing)) {
      const inverse = deferredDefinitionGoals.get(goal)!;
      deferredDefinitionGoals.delete(goal);
      const cursor = inverse(inverseView(goal, undefined, inverse));
      // The cursor that acquired an object owns its pending event and receipt.
      if (!goal.pendingEvent && !goal.pending && goal.receipt === null) goal.cursors.splice(goal.cursor, 0, cursor);
      else goal.cursors.push(cursor);
      if (!goal.pending) enqueueGoal(goal, true);
    }
  }
  function* sourceClosure(): Generator<BackwardObligation> {
    const snapshot = workspace.snapshot;
    for (const source of Object.keys(snapshot.sources)) {
      if (!spend()) return;
      yield { binding: { kind: 'source.admit', source }, premises: [], conditions: [] };
    }
    for (const binding of sourceDeclarationBindings(snapshot)) {
      if (!spend()) return;
      const premises: readonly ClaimPattern[] =
        binding.kind === 'recognition.regular-tetrahedron'
          ? tetrahedronEdges(binding.vertices).map((segment) => ({ kind: 'length-sq', segment }))
          : binding.kind === 'definition.regular-base'
            ? tetrahedronRegularityPremises(snapshot)
            : binding.kind === 'definition.general-height'
              ? [{ kind: 'in-plane', point: binding.foot, plane: binding.base }]
              : [];
      yield { binding, premises, conditions: [] };
    }
    for (const point of Object.keys(snapshot.points)) {
      if (!spend()) return;
      for (const declaration of definitionDeclarations(snapshot, point)) {
        if (!spend()) return;
        for (const existence of definitionExistence(snapshot, declaration.existenceParents, spend))
          yield { binding: declaration.binding, premises: [...declaration.prerequisites, ...existence], conditions: [] };
      }
    }
  }
  const sourceOwner = {};
  let sourceCursor: ReturnType<typeof sourceClosure> | undefined;
  const scheduleSourceClosure = () => {
    if (request.inheritedDiscovery === false) return;
    sourceCursor = undefined;
    enqueue(sourceOwner, { kind: 'source' });
    urgent.add(sourceOwner);
  };
  const requestBinding = (binding: RuleBinding, prerequisites: readonly ClaimPattern[]) => {
    const rule = registry.find((rule) => rule.id === binding.kind);
    if (!rule) return;
    const hints = prerequisites.map((prerequisite) => addGoal(prerequisite, 0, false, !QUANTITY_GOALS.has(prerequisite.kind)));
    if (hints.some((goal) => !goal)) return;
    const key = stableKey(binding);
    let item = requestedBindings.get(key);
    if (!item) {
      if (requestedBindings.size + rows.size >= limits.rows) {
        cap('rows');
        return;
      }
      item = {
        rule,
        binding: immutable(binding),
        hints: hints as Goal[],
        reads: undefined,
        checked: new Set(),
        failed: new Map(),
        versions: new Map(),
        work: 0,
        dispatches: 0,
        checks: 0,
        reuses: 0,
        active: true,
        dirty: false,
      };
      requestedBindings.set(key, item);
      forwards.push(item);
      unknownForwardSubscribers.add(item);
    }
    if (item.active) scheduleForward(item);
  };
  const release = (goal: Goal, how: 'stalled' | 'drained') => {
    heldGoals.delete(goal);
    currentEpoch = goal.epoch;
    goal.general = true;
    const held = goal.held;
    goal.held = undefined;
    toolHolds[how]++;
    if (held) for (const obligation of held.values()) row(goal, obligation);
  };
  const chargeSource = () => {
    for (const record of sourceIndexes.values()) {
      const indexed = record.indexed;
      const stages = [indexed.generation, indexed.program?.generation, indexed.program?.sourceGeneration].filter(
        (stage) => stage !== undefined,
      );
      const total = stages.reduce((sum, stage) => sum + stage!.examined, 0);
      const debit = total - record.charged;
      record.charged = total;
      sourceWork += debit;
      // Provider preparation is one independently bounded atomic observation; its actual
      // debit stays visible even when the remaining agenda allowance cannot reserve it.
      if (debit > limits.work - work) cap('work');
      else work += debit;
      for (const stage of stages)
        if (stage!.capHit) {
          providerCaps.add(stage!.id);
        }
    }
  };
  const source = () => {
    let record = sourceIndexes.get(workspace.snapshot);
    if (!record) {
      record = { indexed: metricSourcePrerequisites(workspace.snapshot, request.context, registry), charged: 0 };
      sourceIndexes.set(workspace.snapshot, record);
      sourceIndexCount++;
      chargeSource();
    }
    return record.indexed;
  };
  let sourceRows: Map<string, BackwardObligation[]> | undefined;
  const sourceRowsFor = (shape: string) => {
    if (!sourceRows) {
      sourceRows = new Map();
      for (const [id, record] of Object.entries(workspace.snapshot.sources)) {
        if (!spend()) break;
        const key = factShape(record.claim),
          entries = sourceRows.get(key) ?? [];
        entries.push({ binding: { kind: 'source.admit', source: id }, premises: [], conditions: [] });
        sourceRows.set(key, entries);
      }
    }
    return sourceRows.get(shape) ?? [];
  };
  function* earlyTheorems(goal: Goal): Cursor {
    if (request.inheritedDiscovery === false) return;
    // Constructor-free original rows precede acquisition-capable inverse generators.
    for (const rule of registry) {
      if (!rule.theorem?.backwardEarly || !rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind)))
        continue;
      for (const obligation of rule.backward(backwardView(goal, rule, true))) yield { kind: 'row', obligation };
    }
    if (request.repair)
      for (const rule of registry) {
        const roles = rule.theorem?.repairRoles;
        if (roles) yield* roles(inverseView(goal, undefined, roles));
      }
    const earlyInverses = new Set<Inverse>();
    for (const rule of registry) {
      const theorem = rule.theorem;
      if (
        !theorem?.backwardEarly ||
        !theorem.inverse ||
        earlyInverses.has(theorem.inverse) ||
        (theorem.outputKinds && !theorem.outputKinds.includes(goal.pattern.kind))
      )
        continue;
      earlyInverses.add(theorem.inverse);
      yield* theorem.inverse(inverseView(goal, undefined, theorem.inverse));
    }
  }
  /**
   * A relation opens through the shared source closure and its original theorem joins. When the question is a tetrahedron
   * volume, the perpendicularity of a height that a volume row asks for opens like a quantity: the native height of the
   * figure is stated only by the source metric program.
   */
  const relationalOpen = (goal: Goal) =>
    !QUANTITY_GOALS.has(goal.pattern.kind) &&
    !(
      goal.pattern.kind === 'line-perp-plane' &&
      request.roots.some((root) => root.kind === 'tetra-volume-sq') &&
      [...goal.consumers].some((consumer) => [...consumer.targets].some((target) => target.pattern.kind === 'tetra-volume-sq'))
    );
  function* open(goal: Goal): Cursor {
    yield* requestedAuthored(goal);
    // Relational consumers share the source closure. They request geometric roles and original
    // theorem joins, never compile another source/metric prerequisite programme for this relation.
    if (relationalOpen(goal)) {
      for (const obligation of constructorPrerequisites({
        snapshot: workspace.snapshot,
        goal: goal.pattern,
        points: Object.keys(workspace.snapshot.points),
        spend,
      }))
        yield { kind: 'row', obligation };
      yield* earlyTheorems(goal);
      if (request.inheritedDiscovery !== false)
        for (const rule of registry) {
          if (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind))) continue;
          for (const obligation of rule.backward(backwardView(goal, rule))) yield { kind: 'row', obligation };
        }
      yield* (request.discover ?? incrementalGeometry)(inverseView(goal));
      return;
    }
    // The area of a face congruent to an earlier face of its orbit comes from that face; a derived root, and a family without that
    // transfer, open like any goal.
    const first =
      allowed.has('area.native-congruent-faces') && goal.depth > 0 && goal.pattern.kind === 'polygon-area-sq'
        ? congruentRepresentative(workspace.snapshot, goal.pattern.cycle)
        : null;
    if (first && goal.pattern.kind === 'polygon-area-sq') {
      for (const obligation of nativeCongruentFaceObligations(workspace.snapshot, goal.pattern.cycle, spend))
        if (obligation.binding.kind === 'area.native-congruent-faces' && obligation.binding.representative.join() === first.join())
          yield { kind: 'row', obligation };
      return;
    }
    // Admitted definitions have checked introductions even in a fixed-domain comparison.
    for (const obligation of constructorPrerequisites({
      snapshot: workspace.snapshot,
      goal: goal.pattern,
      points: Object.keys(workspace.snapshot.points),
      spend,
    }))
      yield { kind: 'row', obligation };
    if (request.inheritedDiscovery !== false) {
      // Original source admissions are indexed by shape and still checked by the source rule.
      for (const obligation of sourceRowsFor(goal.shape)) yield { kind: 'row', obligation };
      // Closed structural joins run before fact-driven general enumerators can preempt this cursor.
      yield* earlyTheorems(goal);
      // Explicit checked-fact joins subscribe before the broad source catalogue;
      // ordinary geometric backward scans retain their existing ordering.
      for (const rule of registry) {
        if (!rule.theorem?.backwardFacts || !rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind)))
          continue;
        const kinds = backwardReads(rule);
        registerFactReader(goal, rule, { backward: rule }, kinds);
        if (!kinds || kinds.some((kind) => factsByKind.get(kind)?.length))
          for (const obligation of rule.backward(backwardView(goal, rule))) yield { kind: 'row', obligation };
      }
      const indexed = source();
      if (state !== 'running') return;
      if (indexed.program) {
        const view = { snapshot: workspace.snapshot, goal: goal.pattern, points: Object.keys(workspace.snapshot.points), spend };
        for (const obligation of indexed.program.expand(view)) yield { kind: 'row', obligation };
      }
      for (const rule of registry) {
        if (rule.theorem?.backwardFacts) continue;
        if (
          goal.pattern.kind === 'length-sq' &&
          indexed.program?.measuredLengths.some((segment) => factShape({ kind: 'length-sq', segment }) === goal.shape) &&
          (rule.id === 'metric.pythagoras' || rule.id === 'metric.pythagoras-leg')
        )
          continue;
        if (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind))) continue;
        for (const obligation of rule.backward(backwardView(goal, rule))) yield { kind: 'row', obligation };
      }
    }
    // Acquisition-capable inverse roles follow constructor-free original source and theorem obligations.
    yield* (request.discover ?? incrementalGeometry)(inverseView(goal));
  }
  function* requestedAuthored(goal: Goal): Cursor {
    if (!chargeInventory()) return;
    const inventory = figureDefinitionArena(workspace.snapshot);
    for (const point of claimDependencies(workspace.snapshot, goal.pattern).points) {
      if (!spend()) return;
      if (!workspace.snapshot.points[point] && inventory.entries[point])
        yield { kind: 'acquire', request: { kind: 'authored-point', point } };
    }
  }
  function* delta(goal: Goal): Cursor {
    const activated = [...goal.activated];
    goal.activated.clear();
    const refreshAll = goal.refreshAll;
    goal.refreshAll = false;
    const relevant = (row: BackwardObligation) => {
      const dependencies = obligationDependencies(workspace.snapshot, row, registry);
      return (
        refreshAll ||
        !dependencies.complete ||
        activated.some((object) => dependencies.points.includes(object) || dependencies.planes.includes(object))
      );
    };
    try {
      yield* requestedAuthored(goal);
      for (const obligation of constructorPrerequisites({
        snapshot: workspace.snapshot,
        goal: goal.pattern,
        points: Object.keys(workspace.snapshot.points),
        spend,
      }))
        if (relevant(obligation)) yield { kind: 'row', obligation };
      for (const obligation of sourceRowsFor(goal.shape)) yield { kind: 'row', obligation };
      // Exhausted package consumers are still subscribers. Reopen just the new-object
      // join and retain only rows using that object; old rows/checked tuples are untouched.
      const cursor = (request.discover ?? incrementalGeometry)(inverseView(goal));
      let next = cursor.next(null);
      while (!next.done) {
        if (next.value.kind !== 'row') next = cursor.next(yield next.value);
        else {
          if (relevant(next.value.obligation)) {
            deltaRows++;
            yield next.value;
          }
          next = cursor.next(null);
        }
      }
      if (request.inheritedDiscovery === false) return;
      if (relationalOpen(goal)) {
        for (const rule of registry) {
          if (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind))) continue;
          for (const obligation of rule.backward(backwardView(goal, rule))) if (relevant(obligation)) yield { kind: 'row', obligation };
        }
        return;
      }
      const indexed = source();
      if (state !== 'running') return;
      if (indexed.program)
        for (const obligation of indexed.program.expand({
          snapshot: workspace.snapshot,
          goal: goal.pattern,
          points: Object.keys(workspace.snapshot.points),
          spend,
        }))
          if (relevant(obligation)) {
            deltaRows++;
            yield { kind: 'row', obligation };
          }
      for (const rule of registry) {
        if (!rule.backward || (rule.backwardKinds && !rule.backwardKinds.includes(goal.pattern.kind))) continue;
        for (const obligation of rule.backward(backwardView(goal, rule)))
          if (relevant(obligation)) {
            deltaRows++;
            yield { kind: 'row', obligation };
          }
      }
    } finally {
      goal.deltaQueued = false;
      if (goal.activated.size || goal.refreshAll) scheduleDelta(goal);
    }
  }
  function scheduleDelta(goal: Goal, fullRefresh = false) {
    goal.refreshAll ||= fullRefresh;
    if (goal.deltaQueued) return;
    goal.deltaQueued = true;
    goal.cursors.push(delta(goal));
    reopenedConsumers++;
    if (!goal.pending) enqueueGoal(goal);
  }
  function* factDelta(goal: Goal): Cursor {
    const kinds = new Set(goal.changedKinds);
    goal.changedKinds.clear();
    const changed: Claim[] = [];
    const previous = new Map([...kinds].map((kind) => [kind, goal.factVersions.get(kind)]));
    let completed = false;
    try {
      for (const kind of kinds) {
        const facts = factsByKind.get(kind) ?? [];
        for (let at = goal.factVersions.get(kind) ?? 0; at < facts.length; at++) {
          if (!spend()) return;
          changed.push(workspace.factAt(facts[at]));
        }
        goal.factVersions.set(kind, facts.length);
      }
      if (!changed.length) {
        completed = true;
        return;
      }
      // Only callbacks which actually inspected checked conclusions subscribe. Source
      // indexes and unrelated geometry consumers keep their existing cursors.
      for (const reader of [...goal.factReaders.values()]) {
        if (reader.reads && !changed.some((fact) => reader.reads!.has(fact.kind))) continue;
        if (!spend()) return;
        factDispatches++;
        if (reader.backward)
          for (const obligation of reader.backward.backward!(backwardView(goal, reader.backward))) yield { kind: 'row', obligation };
        if (reader.inverse) yield* reader.inverse(inverseView(goal, changed, reader.inverse));
      }
      completed = state === 'running';
    } finally {
      if (!completed) {
        // A capped callback can return without producing its remaining rows. Retry that delta
        // from its old revision; checked row/tuple identities keep already completed work shared.
        for (const kind of kinds) {
          goal.changedKinds.add(kind);
          const version = previous.get(kind);
          if (version === undefined) goal.factVersions.delete(kind);
          else goal.factVersions.set(kind, version);
        }
      }
      goal.factQueued = false;
      if (goal.changedKinds.size) scheduleFactDelta(goal);
    }
  }
  function scheduleFactDelta(goal: Goal) {
    if (goal.factQueued || goal.depth >= limits.depth) return;
    goal.factQueued = true;
    goal.factCursor = factDelta(goal);
    goal.factPriority = true;
    goal.cursors.push(goal.factCursor);
    factWakeups++;
    if (!goal.pending) enqueueGoal(goal, true);
  }
  const flushFactNotifications = () => {
    for (const kind of pendingFactKinds) {
      if (!spend()) return;
      for (const item of new Set([...(forwardSubscribers.get(kind) ?? []), ...unknownForwardSubscribers])) {
        if (!item.active) continue;
        if (!spend()) return;
        scheduleForward(item, kind);
      }
      const subscribers = new Set([...(factSubscribers.get(kind) ?? []), ...unknownFactSubscribers]);
      for (const goal of subscribers) {
        // A goal that has already seen every fact of this kind has nothing to wake for, so it is not charged.
        if ((goal.factVersions.get(kind) ?? 0) >= (factsByKind.get(kind)?.length ?? 0)) continue;
        if (!spend()) return;
        goal.changedKinds.add(kind);
        scheduleFactDelta(goal);
      }
      pendingFactKinds.delete(kind);
    }
    factFlushDispatches = 0;
  };
  const activate = (point: string) => {
    domainRevision++;
    scheduleSourceClosure();
    for (const item of forwards) scheduleForward(item);
    retryFailedRows();
    sourceRows = undefined;
    for (const goal of goals.values()) {
      if (goal.passive || !goal.opened || goal.depth >= limits.depth) continue;
      goal.activated.add(point);
      scheduleDelta(goal);
    }
  };
  function retryFailedRows() {
    for (const row of rows.values())
      if (row.failed.size) {
        row.iterator = undefined;
        enqueueRow(row);
      }
  }
  function* tuples(premises: readonly Goal[], at = 0, selected: readonly number[] = []): Generator<readonly number[]> {
    if (at === premises.length) {
      yield selected;
      return;
    }
    for (const fact of [...premises[at].facts]) yield* tuples(premises, at + 1, [...selected, fact]);
  }
  const structuralConstruction = (construction: ConstructionRequest | undefined) =>
    (construction?.kind === 'midpoint' || construction?.kind === 'definition') && !!construction.structural;
  const acquisitionReady = (construction: ConstructionRequest, owner: Goal) => {
    if (construction.kind === 'plane' || construction.kind === 'definition-context') return true;
    if ((construction.kind === 'midpoint' || construction.kind === 'definition') && construction.continuation) return true;
    if (request.structuralBranches && structuralConstruction(construction)) return true;
    if (owner.chainAcquired) return true;
    const definition =
      construction.kind === 'definition'
        ? construction.definition
        : construction.kind === 'midpoint'
          ? { kind: 'midpoint' as const, a: construction.a, b: construction.b }
          : construction.kind === 'foot-line'
            ? { kind: 'foot-line' as const, point: construction.point, line: canonicalLine(construction.line) }
            : undefined;
    if (definition) {
      try {
        if (workspace.snapshot.points[auxiliaryId(definition)]) return true;
      } catch {
        /* An unsupported definition remains a provider refusal. */
      }
      const independent = construction.kind === 'definition' && construction.independent;
      if (!independent && definitionParents(definition).some((point) => workspace.snapshot.points[point]?.origin === 'auxiliary'))
        return true;
    }
    return !independentAcquisitionIssued;
  };
  const acquireConstruction = (construction: ConstructionRequest): string | null => {
    let point: string | null = null;
    chargeInventory();
    const admitAuthored = (id: string) => {
      if (!spend()) return false;
      const admitted = activateFigureDefinition(workspace.snapshot, id);
      if (!admitted) return false;
      const previous = new Set(Object.keys(workspace.snapshot.points));
      const extension = workspace.extend(admitted);
      if (!extension.ok) throw Error(`Incremental arena rejected an authenticated authored definition: ${extension.reason}`);
      point = id;
      for (const point of Object.keys(admitted.points))
        if (!previous.has(point)) {
          activate(point);
        }
      return true;
    };
    if (state === 'running' && construction.kind === 'definition-context') {
      if (!spend()) return null;
      if (
        new Set(
          [...(workspace.snapshot.section?.goalCorners ?? []), ...(construction.goalCorners ?? [])].map((placement) => placement.point),
        ).size > limits.goalCorners
      ) {
        cap('goalCorners');
        return null;
      }
      const beforePoints = new Set(Object.keys(workspace.snapshot.points));
      const beforePlanes = new Set(Object.keys(workspace.snapshot.planes));
      const admitted = admitConstructionContext(
        workspace.snapshot,
        construction,
        workspace.snapshot.constructors?.limits ?? {
          auxiliaries: limits.auxiliaries,
          depth: limits.constructionDepth,
          enumeration: limits.work,
        },
      );
      if (
        admitted.ok &&
        Object.entries(admitted.snapshot.points).filter(
          ([id, record]) => record.origin === 'auxiliary' && !request.authority.goalCorner?.(admitted.snapshot, id),
        ).length > limits.auxiliaries
      )
        refuse('auxiliaries');
      else if (admitted.ok && admitted.depth > limits.constructionDepth) refuse('constructionDepth');
      else if (admitted.ok && request.authority.validate(admitted.snapshot)) {
        const extension = workspace.extend(admitted.snapshot);
        if (extension.ok) {
          for (const id of Object.keys(admitted.snapshot.points)) if (!beforePoints.has(id)) activate(id);
          for (const id of Object.keys(admitted.snapshot.planes)) if (!beforePlanes.has(id)) activate(id);
          point = 'admitted';
        }
      }
    } else if (state === 'running' && construction.kind === 'plane') {
      if (spend()) {
        const id = planeId(construction.triple);
        if (workspace.snapshot.planes[id]) point = id;
        else if (new Set(construction.triple).size === 3 && construction.triple.every((parent) => workspace.snapshot.points[parent])) {
          const { id: _id, ...data } = workspace.snapshot;
          const next = freezeSnapshot({ ...data, planes: { ...data.planes, [id]: { triple: construction.triple } } });
          if (spend() && resolvePlane(next, id) && request.authority.validate(next)) {
            const admitted = workspace.extend(next);
            if (!admitted.ok) throw Error(`Incremental arena rejected an authenticated carrier: ${admitted.reason}`);
            point = id;
            activate(id);
          }
        }
      }
    } else if (state === 'running' && construction.kind === 'authored-point') admitAuthored(construction.point);
    else if (state === 'running' && request.acquire !== false)
      for (const candidate of constructionCandidates(workspace.snapshot, construction, { spend, pruned: () => prunedConstructions++ })) {
        if (!spend()) break;
        if (workspace.snapshot.points[candidate.point]) {
          point = candidate.point;
          break;
        }
        const authored = eligibleDefinition(workspace.snapshot, candidate.definition, spend);
        if (authored && admitAuthored(authored)) break;
        const newObject = !workspace.snapshot.points[candidate.point];
        if (
          newObject &&
          Object.entries(workspace.snapshot.points).filter(
            ([id, record]) => record.origin === 'auxiliary' && !request.authority.goalCorner?.(workspace.snapshot, id),
          ).length >= limits.auxiliaries
        ) {
          refuse('auxiliaries');
          break;
        }
        const admitted = admitConstructionWorld(
          workspace.snapshot,
          { [candidate.point]: { origin: 'auxiliary', definition: candidate.definition, preferredName: candidate.preferredName } },
          workspace.snapshot.constructors?.limits ?? {
            auxiliaries: limits.auxiliaries,
            depth: limits.constructionDepth,
            enumeration: limits.work,
          },
        );
        if (admitted.ok && admitted.depth > limits.constructionDepth) {
          refuse('constructionDepth');
          break;
        }
        if (!admitted.ok) {
          if (admitted.reason === 'auxiliaries') refuse('auxiliaries');
          if (admitted.reason === 'depth') refuse('constructionDepth');
          continue;
        }
        const extension = workspace.extend(admitted.snapshot);
        if (!extension.ok) throw Error(`Incremental arena rejected a definition extension: ${extension.reason}`);
        point = candidate.point;
        if (newObject) activate(point);
        break;
      }
    return point;
  };
  const acquire = (construction: ConstructionRequest) =>
    observationEnabled()
      ? observePhase('construction-acquisition', () => acquireConstruction(construction))
      : acquireConstruction(construction);
  const advance = () => {
    // Batch checked cooutputs and short stretches of agenda work into one typed
    // notification. Quiescence always flushes, including an already exhausted root.
    if (pendingFactKinds.size && (!jobs.size || ++factFlushDispatches >= 64)) flushFactNotifications();
    if (state !== 'running') return;
    // Source hints first consume their explicit original rows. Only a stalled arena
    // asks forward closure for missing passive relations; backward geometry remains asleep.
    while (!jobs.size && passiveForwardGoals.size) {
      const goal = passiveForwardGoals.values().next().value!;
      if (!spend()) return;
      passiveForwardGoals.delete(goal);
      if (!goal.facts.length) demandForwardKind(goal.pattern.kind);
    }
    // Only one independent branch is in flight at a time, so that dependent objects follow their parents. The next one opens
    // when the queue drains or a research tranche asks for it; a branch is never released on a work timer, because opening
    // one re-expands every goal and a blind candidate released early can exhaust the fact capacity of a search that was
    // about to close.
    if ((!jobs.size || releaseIndependentAcquisition) && acquisitionBacklog.size) {
      releaseIndependentAcquisition = false;
      // Each active finite theorem agenda gets its dependent objects before a new
      // independent constructor branch opens. Quiescence or an explicit later research
      // tranche rotates branches; a resource stop never calls them exhausted. A point the figure's structure places goes before the
      // blind candidates, which it may answer without them.
      const waiting = [...acquisitionBacklog];
      const [goal, job] = waiting.find(([candidate]) => structuralConstruction(candidate.pending)) ?? waiting[0];
      acquisitionBacklog.delete(goal);
      const pending = { goal };
      enqueue(pending, job);
      urgent.add(pending);
    }
    if (!jobs.size && answeredGoals.size) {
      const open = rootOpen();
      for (const goal of [...answeredGoals]) {
        answeredGoals.delete(goal);
        enqueueGoal(goal);
        if (open) break;
      }
    }
    // Nothing structural is left: the tools of the oldest holds run. A hold that outlives its head start runs beside the rest.
    while (heldGoals.size && !jobs.size) release(heldGoals.values().next().value!, 'drained');
    if (heldGoals.size) {
      const oldest = heldGoals.values().next().value!;
      if (work - oldest.heldAt >= structureFirst) release(oldest, 'stalled');
    }
    let priority = urgent.size > 0 && urgentTurns < 3;
    const live = epoch ? liveEpoch() : 0;
    const current = (pool: Iterable<object>) => {
      for (const candidate of pool) if (live === 0 || live === Infinity || jobEpoch(jobs.get(candidate)!) >= live) return candidate;
    };
    let key: object | undefined;
    if (priority) {
      key = current(urgent);
      if (key === undefined) priority = false;
    }
    if (!priority) key = current(jobs.keys()) ?? jobs.keys().next().value;
    if (epoch && ++rootTurns % ROOT_SHARE === 0) {
      for (const [root, at] of rootEpochs)
        if (at > 0 && !root.facts.length && jobs.has(root) && (live === 0 || live === Infinity || root.epoch >= live)) {
          key = root;
          break;
        }
    }
    if (priority) urgentTurns++;
    else urgentTurns = 0;
    if (key) urgent.delete(key);
    if (!key) {
      state = providerCaps.size || caps.size ? 'bounded' : 'closed';
      return;
    }
    const job = jobs.get(key)!;
    jobs.delete(key);
    if (request.focused && job.kind === 'goal' && job.goal.opened && job.goal.facts.length && !job.goal.pending && rootOpen()) {
      answeredGoals.add(job.goal);
      return;
    }
    currentEpoch = job.kind === 'goal' ? job.goal.epoch : job.kind === 'row' ? job.row.epoch : epoch;
    if (!spend()) return;
    if (job.kind === 'forward') job.forward.work++;
    if (job.kind === 'discovery') {
      const producer = job.producer;
      const next = producer.pending ? { done: false as const, value: producer.pending } : producer.cursor.next(producer.receipt);
      producer.receipt = null;
      if (next.done) {
        producer.done = true;
        const progress = producer.progress?.();
        if (progress?.state === 'resource') {
          for (const reason of progress.caps ?? ['discovery']) providerCaps.add(`${producer.id}:${reason}`);
        }
      } else {
        producer.pending = next.value;
        if (next.value.kind === 'row') row(undefined, next.value.obligation);
        else if (next.value.kind === 'binding') requestBinding(next.value.binding, next.value.prerequisites);
        else if (next.value.kind === 'acquire') producer.receipt = acquire(next.value.request);
        if ((state as IncrementalSearchDiagnostics['state']) === 'bounded') return;
        producer.pending = undefined;
        enqueue(producer, job);
        urgent.add(producer);
      }
    } else if (job.kind === 'source') {
      sourceCursor ??= sourceClosure();
      const next = sourceCursor.next();
      if (!next.done) {
        row(undefined, next.value);
        enqueue(sourceOwner, job);
        urgent.add(sourceOwner);
      }
    } else if (job.kind === 'goal') {
      const goal = job.goal;
      // A relation that is already established needs no other derivation, and the alternatives of its goal would only open more goals.
      if (goal.opened && goal.facts.length && (!QUANTITY_GOALS.has(goal.pattern.kind) || given(goal))) return;
      if (!goal.opened) {
        goal.opened = true;
        goal.cursors.push(open(goal));
      }
      // A ready checked-fact join can interrupt an unfinished broad source cursor.
      // First deliver any acquired object's receipt to the cursor which requested it.
      if (!goal.pendingEvent && goal.factPriority && goal.receipt === null && goal.factCursor) {
        const at = goal.cursors.indexOf(goal.factCursor, goal.cursor);
        if (at >= 0) {
          goal.cursors.splice(at, 1);
          goal.cursors.splice(goal.cursor, 0, goal.factCursor);
        }
        goal.factPriority = false;
      }
      const cursor = goal.pendingEvent?.cursor ?? goal.cursors[goal.cursor];
      if (!cursor) return;
      const next = goal.pendingEvent
        ? { done: false as const, value: goal.pendingEvent.event }
        : observationEnabled()
          ? observePhase('theorem-proposal', () => cursor.next(goal.receipt))
          : cursor.next(goal.receipt);
      goal.receipt = null;
      if (!next.done) goal.pendingEvent = { cursor, event: next.value };
      chargeSource();
      if (state !== 'running') {
        enqueueGoal(goal, true);
        return;
      }
      if (next.done) {
        // The goal's first scan found no structural alternative: its tools have nothing to wait for.
        if (goal.cursor === 0 && goal.held && !goal.structural) release(goal, 'drained');
        goal.chainAcquired = false;
        goal.cursor++;
        if (goal.cursors[goal.cursor]) enqueueGoal(goal);
      } else if (next.value.kind === 'checkpoint') {
        goal.pendingEvent = undefined;
        enqueueGoal(goal);
      } else if (next.value.kind === 'row') {
        goal.chainAcquired = false;
        const screened = prunedRows;
        row(goal, next.value.obligation, next.value.eager);
        if (state === 'running') goal.pendingEvent = undefined;
        // In the focused order a row the exact model refuted opened nothing, so it does not use up the goal's turn.
        enqueueGoal(goal, !!request.focused && prunedRows !== screened);
      } else {
        goal.pendingEvent = undefined;
        const requestKey = stableKey(next.value.request);
        if (goal.receipts.has(requestKey)) {
          goal.receipt = goal.receipts.get(requestKey)!;
          if (goal.receipt && next.value.request.kind !== 'plane') goal.chainAcquired = true;
          enqueueGoal(goal);
          return;
        }
        goal.pending = immutable(next.value.request);
        suspended++;
        const job: Job = { kind: 'construct', goal };
        if (!acquisitionReady(goal.pending, goal)) acquisitionBacklog.set(goal, job);
        else {
          if (goal.pending.kind !== 'plane') {
            independentAcquisitionIssued = true;
          }
          const pending = { goal };
          enqueue(pending, job);
          urgent.add(pending);
        }
      }
    } else if (job.kind === 'construct') {
      const goal = job.goal,
        construction = goal.pending!;
      const before = checkedTuples;
      const point = acquire(construction);
      acquisitions.push(immutable({ consumer: goal.id, request: construction, point, checkedBefore: before, checkedAfter: checkedTuples }));
      goal.receipts.set(stableKey(construction), point);
      if (point && construction.kind !== 'plane') goal.chainAcquired = true;
      goal.pending = undefined;
      goal.receipt = point;
      wakeups++;
      enqueueGoal(goal, true);
      // The goals waiting for the same object open no new branch: they read it now.
      const admitted = stableKey(construction);
      if (point)
        for (const [waiting, waitingJob] of [...acquisitionBacklog])
          if (stableKey(waiting.pending!) === admitted) {
            acquisitionBacklog.delete(waiting);
            const pending = { goal: waiting };
            enqueue(pending, waitingJob);
            urgent.add(pending);
          }
    } else if (job.kind === 'forward-demand') {
      const [kind, at] = forwardDemands.entries().next().value!;
      const item = forwards[at];
      const outputs = item.rule.theorem?.outputKinds;
      if (!item.active && (kind === '*' || !outputs || outputs.includes(kind))) {
        item.active = true;
        const reads = item.rule.theorem?.reads;
        if (!reads) demandForwardKind('*');
        else for (const dependency of reads) demandForwardKind(dependency);
        if (!item.reads?.length || item.reads.some((read) => factsByKind.get(read)?.length)) scheduleForward(item);
      }
      if (at + 1 < forwards.length) forwardDemands.set(kind, at + 1);
      else forwardDemands.delete(kind);
      if (forwardDemands.size) {
        enqueue(forwardDemandOwner, { kind: 'forward-demand' });
        urgent.add(forwardDemandOwner);
      }
    } else if (job.kind === 'forward') {
      const item = job.forward;
      if (!item.cursor && !item.pending) {
        if (!item.dirty) return;
        // Each fact is paid for once when its entry is built. A rule that declares its reads sees only those kinds.
        while (forwardEntries.length < workspace.factCount) {
          if (!spend()) return;
          const claim = workspace.factAt(forwardEntries.length);
          forwardEntries.push(Object.freeze({ key: factKey(claim), claim }));
        }
        let view: FactSlice;
        if (item.reads) {
          const stamp = item.reads.reduce((total, kind) => total + (factsByKind.get(kind)?.length ?? 0), 0);
          if (item.slice?.stamp !== stamp) {
            const facts = Object.freeze(
              item.reads
                .flatMap((kind) => factsByKind.get(kind) ?? [])
                .sort((a, b) => a - b)
                .map((fact) => forwardEntries[fact]),
            );
            item.slice = { stamp, facts, byKey: new Map(facts.map((entry) => [entry.key, entry])) };
          }
          view = item.slice;
        } else {
          if (forwardSlice?.count !== forwardEntries.length) {
            const facts = Object.freeze(forwardEntries.slice());
            forwardSlice = { count: facts.length, facts, byKey: new Map(facts.map((entry) => [entry.key, entry])) };
          }
          view = forwardSlice;
        }
        // A demand-scoped proposer sees only the unresolved goals of its output kinds; a changed demand restarts its join.
        let demandedOutputs: ClaimPattern[] | undefined, demandKey: string | undefined;
        if (item.rule.theorem?.demandScoped && !item.binding) {
          const kinds = item.rule.theorem.outputKinds;
          const consumers = item.rule.theorem.demandedBy;
          const open = [...goals.values()].filter(
            (goal) => !goal.facts.length && (!kinds || kinds.includes(goal.pattern.kind) || consumers?.includes(goal.pattern.kind)),
          );
          if (!open.length) {
            item.dirty = false;
            item.demandKey = '';
            return;
          }
          demandedOutputs = open.map((goal) => goal.pattern);
          demandKey = open.map((goal) => goal.shape).join('\n');
        }
        const changedFacts =
          item.domainRevision === domainRevision && item.demandKey === demandKey
            ? (item.reads ?? [...factsByKind.keys()]).flatMap((kind) =>
                (factsByKind.get(kind) ?? []).slice(item.versions.get(kind) ?? 0).map((fact) => forwardEntries[fact]),
              )
            : undefined;
        item.domainRevision = domainRevision;
        item.demandKey = demandKey;
        item.dirty = false;
        for (const [kind, facts] of factsByKind) item.versions.set(kind, facts.length);
        if (item.binding && !view.byShape) {
          const shaped = new Map<string, FactEntry[]>(),
            kinded = new Map<Claim['kind'], FactEntry[]>();
          for (const entry of view.facts) {
            const shape = factShape(entry.claim);
            const shapeEntries = shaped.get(shape);
            const kindEntries = kinded.get(entry.claim.kind);
            if (shapeEntries) shapeEntries.push(entry);
            else shaped.set(shape, [entry]);
            if (kindEntries) kindEntries.push(entry);
            else kinded.set(entry.claim.kind, [entry]);
          }
          view.byShape = shaped;
          view.byKind = kinded;
        }
        const proposerView = {
          snapshot: workspace.snapshot,
          facts: view.facts,
          changedFacts,
          byKey: view.byKey,
          ...(item.binding && view.byShape ? { byShape: view.byShape, byKind: view.byKind } : {}),
          ...(demandedOutputs ? { demandedOutputs } : {}),
          ...(item.binding ? { requestedBindings: [item.binding] } : {}),
          spend: () => forwardSpend(item),
        };
        item.cursor = (
          item.binding && item.rule.boundDiscovery
            ? item.rule.boundDiscovery.propose(proposerView, item.binding)
            : item.rule.propose(proposerView)
        )[Symbol.iterator]();
        forwardDispatches++;
        item.dispatches++;
      }
      if (!item.pending) {
        const cursor = item.cursor!;
        const next = observationEnabled() ? observePhase('theorem-proposal', () => cursor.next()) : cursor.next();
        if (next.done) {
          item.cursor = undefined;
          if (state !== 'running') {
            item.dirty = true;
            item.domainRevision = undefined;
          }
          if (item.dirty) enqueueForward(item);
          return;
        }
        item.pending = next.value;
        if (state !== 'running') {
          item.dirty = true;
          return;
        }
      }
      const proposal = item.pending;
      if (proposal.binding.kind !== item.rule.id || (item.binding && stableKey(proposal.binding) !== stableKey(item.binding))) {
        item.pending = undefined;
        enqueueForward(item);
        return;
      }
      const premises: number[] = [];
      for (const key of proposal.premises) {
        if (!forwardSpend(item)) return;
        const fact = workspace.fact(key);
        if (fact === undefined) {
          item.pending = undefined;
          enqueueForward(item);
          return;
        }
        premises.push(fact);
      }
      const key = stableKey([proposal.binding, premises]);
      if (item.checked.has(key) || item.failed.get(key) === domainRevision) {
        checkedReuses++;
        item.reuses++;
      } else {
        checkedTuples++;
        item.checks++;
        try {
          const checked = admitInference(proposal.binding, premises);
          if (checked) {
            item.checked.add(key);
            item.failed.delete(key);
            if (item.binding) {
              item.active = false;
              unknownForwardSubscribers.delete(item);
            }
          } else item.failed.set(key, domainRevision);
        } catch (error) {
          if (String(error).includes('facts capacity')) cap('facts');
          else if (String(error).includes('applications capacity')) cap('applications');
          else throw error;
          // Keep the exact proposal and ordered tuple for explicit wider research.
          return;
        }
        deliver();
      }
      item.pending = undefined;
      if (item.active) enqueueForward(item);
    } else {
      const item = job.row;
      if (!item.iterator) {
        item.iterator = tuples(item.premises);
        item.dirty = false;
      }
      const iterator = item.iterator;
      const next = observationEnabled() ? observePhase('premise-combinations', () => iterator.next()) : iterator.next();
      if (next.done) {
        item.iterator = undefined;
        if (item.dirty) enqueueRow(item);
        return;
      }
      const tuple = stableKey(next.value);
      if (item.checked.has(tuple) || item.failed.get(tuple) === domainRevision) checkedReuses++;
      else {
        checkedTuples++;
        try {
          const checked = admitInference(item.obligation.binding, next.value);
          if (checked) {
            item.checked.add(tuple);
            item.failed.delete(tuple);
          } else item.failed.set(tuple, domainRevision);
        } catch (error) {
          if (String(error).includes('facts capacity')) cap('facts');
          else if (String(error).includes('applications capacity')) cap('applications');
          else throw error;
        }
        deliver();
      }
      enqueue(item, { kind: 'row', row: item });
    }
  };
  const admitInference = (binding: RuleBinding, premises: readonly number[]) =>
    observationEnabled()
      ? observePhase('inference-admission', () => workspace.intern(binding, premises, limits))
      : workspace.intern(binding, premises, limits);
  // A retained arena can already contain checked worksheet ports when its first
  // consumer opens. Index them before source scans can spend this tranche.
  deliver();
  scheduleSourceClosure();
  return Object.freeze({
    workspace,
    /** Source discovery proposes ordinary rows and atomic constructions before a concrete root exists. */
    addProducer(
      id: string,
      acquire: (view: Omit<IncrementalGeometryView, 'goal'>) => IncrementalSourceCursor,
      progress?: DiscoveryProducer['progress'],
    ) {
      if (discoveryProducers.has(id)) throw Error('Duplicate source discovery producer');
      const producer: DiscoveryProducer = {
        id,
        progress,
        receipt: null,
        done: false,
        cursor: acquire({
          context: request.context,
          rules: registry,
          snapshot: () => workspace.snapshot,
          points: () => Object.keys(workspace.snapshot.points),
          facts: () => workspace.facts,
          factsOfKinds: (...kinds) => kinds.flatMap((kind) => (factsByKind.get(kind) ?? []).map(workspace.factAt)),
          spend,
        }),
      };
      discoveryProducers.set(id, producer);
      enqueue(producer, { kind: 'discovery', producer });
      urgent.add(producer);
      if (state === 'closed') state = 'running';
    },
    /** A checked specialized boundary can expose additional target roles without restarting its consumers. */
    addRoot(pattern: ClaimPattern) {
      if (!spend()) return false;
      currentEpoch = epoch + 1;
      const goal = addGoal(pattern, 0);
      if (!goal) return false;
      epoch = currentEpoch;
      if (!rootEpochs.has(goal)) rootEpochs.set(goal, epoch);
      if (!rootGoals.includes(goal)) rootGoals.push(goal);
      if (state === 'closed' && jobs.size) state = 'running';
      return true;
    },
    /** Source-owned certificate producers share the same cumulative automatic-work allowance. */
    spendSourceWork() {
      if (state === 'bounded' || !spend()) return false;
      sourceWork++;
      return true;
    },
    /** An explicit wider research request keeps cumulative work and all previously checked rows. */
    widenLimits(wider: Partial<IncrementalSearchLimits>) {
      const next = { ...limits };
      let changed = false;
      for (const [name, value] of Object.entries(wider)) {
        if (!Object.hasOwn(limits, name) || !Number.isSafeInteger(value) || value! < 0) throw Error('Invalid incremental search limit');
        const key = name as keyof IncrementalSearchLimits;
        if (value! > next[key]) {
          next[key] = value!;
          changed = true;
        }
      }
      if (!changed) return;
      limits = Object.freeze(next);
      const counts: Record<keyof IncrementalSearchLimits, number> = {
        work,
        goals: goals.size,
        rows: rows.size,
        facts: workspace.factCount,
        applications: workspace.edgeCount,
        depth: 0,
        auxiliaries: Object.entries(workspace.snapshot.points).filter(
          ([id, point]) => point.origin === 'auxiliary' && !request.authority.goalCorner?.(workspace.snapshot, id),
        ).length,
        constructionDepth: 0,
        goalCorners: workspace.snapshot.section?.goalCorners.length ?? 0,
      };
      for (const key of caps) if (counts[key] < limits[key]) caps.delete(key);
      // A producer's own cap only says what the search will not reach: it ends bounded when it quiesces, not before the agenda has drained.
      if (!caps.size) {
        state = 'running';
        for (const producer of discoveryProducers.values()) if (!producer.done) enqueue(producer, { kind: 'discovery', producer });
        scheduleSourceClosure();
        for (const item of forwards) scheduleForward(item);
        if (forwardDemands.size) enqueue(forwardDemandOwner, { kind: 'forward-demand' });
        for (const goal of goals.values()) {
          for (const [key, point] of goal.receipts) if (point === null) goal.receipts.delete(key);
          if (!goal.passive && goal.depth < limits.depth) {
            if (goal.opened) scheduleDelta(goal, true);
            else enqueueGoal(goal);
          }
          if (
            goal.pending &&
            !acquisitionBacklog.has(goal) &&
            ![...jobs.values()].some((job) => job.kind === 'construct' && job.goal === goal)
          )
            enqueue({ goal }, { kind: 'construct', goal });
        }
        for (const row of rows.values()) {
          row.iterator = undefined;
          enqueueRow(row);
        }
      }
    },
    /** Authenticated definition unions activate their new definitions in this retained agenda. */
    admitSnapshot(snapshot: ProofSnapshot) {
      const previous = new Set(Object.keys(workspace.snapshot.points));
      const previousPlanes = new Set(Object.keys(workspace.snapshot.planes));
      const previousIdentity = workspace.snapshot.id;
      const admitted = workspace.extend(snapshot);
      if (!admitted.ok) return admitted;
      const additions = Object.keys(snapshot.points).filter((point) => !previous.has(point));
      const addedPlanes = Object.keys(snapshot.planes).filter((plane) => !previousPlanes.has(plane));
      const nextDomain = definitionDomainIdentity(snapshot),
        changedInventory = nextDomain !== domainIdentity;
      domainIdentity = nextDomain;
      if (snapshot.id !== previousIdentity) {
        domainRevision++;
        for (const item of forwards) scheduleForward(item);
        retryFailedRows();
      }
      sourceRows = undefined;
      scheduleSourceClosure();
      // Exhaustion closes the currently acquired domain, not all future checked
      // evidence. A resource cap remains spent and blocks automatic discovery.
      if ((additions.length || addedPlanes.length || changedInventory || jobs.size) && state === 'closed') state = 'running';
      for (const point of additions) activate(point);
      for (const plane of addedPlanes) activate(plane);
      if (changedInventory)
        for (const goal of goals.values()) {
          for (const [key, point] of goal.receipts) if (point === null) goal.receipts.delete(key);
          if (goal.opened && goal.depth < limits.depth) scheduleDelta(goal, true);
        }
      deliver();
      return admitted;
    },
    /** Imported theorem records still enter through the original workspace checker. */
    observeCheckedFacts() {
      deliver();
    },
    resume(supply = 64) {
      this.step(supply);
      return this.diagnostics();
    },
    /** `resume` without the diagnostic copy, for a caller that reads `state`/`progress` itself. */
    step(supply = 64) {
      if (!Number.isSafeInteger(supply) || supply < 1) throw Error('Invalid incremental supply');
      for (let i = 0; i < supply && state === 'running'; i++) advance();
    },
    /** Untrusted syntax for controlled same-language comparisons; carries no compiler/source authority. */
    obligations: () =>
      immutable([...rows.values()].map((row) => ({ targets: [...row.targets].map((goal) => goal.pattern), obligation: row.obligation }))),
    /** Cheap lifecycle read for per-turn scheduling; `diagnostics` copies every goal and acquisition. */
    state: (): IncrementalSearchDiagnostics['state'] => state,
    /** Cheap scheduling counters of `diagnostics`, without copying goals or rows. */
    progress: () => ({ state, work, checkedTuples, held: toolHolds.held }),
    roots: () => rootGoals.flatMap((goal) => goal?.facts ?? []),
    diagnostics(): IncrementalSearchDiagnostics {
      return immutable({
        route: 'incremental-tabled-v1',
        state,
        caps: [...caps],
        work,
        goals: goals.size,
        rows: rows.size,
        checkedTuples,
        checkedReuses,
        suspended,
        wakeups,
        deliveries,
        sourceIndexes: sourceIndexCount,
        sourceWork,
        prunedRows,
        prunedGoals,
        prunedConstructions,
        providerCaps: [...providerCaps],
        exhaustedConsumers: [...goals.values()].filter((goal) => goal.opened && !goal.pending && goal.cursor >= goal.cursors.length).length,
        reopenedConsumers,
        deltaRows,
        factWakeups,
        factDispatches,
        forwardWakeups,
        forwardDispatches,
        forwardRules: forwards.map((item) => ({
          rule: item.rule.id,
          work: item.work,
          dispatches: item.dispatches,
          checks: item.checks,
          reuses: item.reuses,
          pending: !!item.pending,
          active: !!item.cursor,
          dirty: item.dirty,
          enabled: item.active,
        })),
        deferredAcquisitions: acquisitionBacklog.size,
        toolHolds: { ...toolHolds },
        acquisitions,
        pending: [...goals.values()].flatMap((goal) =>
          goal.pending ? [{ consumer: goal.id, goal: goal.pattern, request: goal.pending }] : [],
        ),
        unresolved: [...goals.values()].filter((goal) => !goal.facts.length).map((goal) => goal.pattern),
      });
    },
  });
}
