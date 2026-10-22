/** Canonical section issuer and single-use lease; generic L1 origin alone is insufficient authority. */
import { SECTION_AUTHORITY } from '../rules/sectionSources';
import { immutable, stableKey } from '../claim/identity';
import type { Claim, GoalProofPolicy, ObjectivePlan, RenderPolicy } from '../claim/types';
import type { CompiledGoalGraph } from '../planning/goalGraph';
import { completedGoalGraphOrigin, createGoalGraphSession, type GoalGroundingDiagnostics } from '../planning/goalGraphSession';
import { ownCompleteGoalRules, OwnedGoalStop, type OwnedGoalDiagnostics } from '../planning/ownedGoalRules';
import { createSectionAreaGoalGraphProgram, type SectionAreaGoalGraphRequest } from './areaGoalGraph';
import { createSectionFinalizer } from './finalize';
import { sectionAreaValue } from './goalValue';
import { sectionGoalPolicy } from './goalPolicy';
import type { PreparedSectionTask } from './prepare';
import { SECTION_RULES } from './registry';
import { createSectionRenderPolicy } from './renderPolicy';

export const OWNED_AREA_GROUNDING_LIMITS = Object.freeze({ work: 15143, goals: 512, alternatives: 1024 });
export interface OwnedAreaDiagnostics {
  readonly accounting: 'owned-program-phases-v1';
  readonly state: 'grounding-stopped' | 'lowering-stopped' | 'ready' | 'running' | 'finished' | 'execution-stopped';
  readonly grounding: GoalGroundingDiagnostics;
  readonly sourceFrame: Readonly<{ capturedRules: number; recheckedRules: number; checkedFactories: number }>;
  readonly lowering?: OwnedGoalDiagnostics;
  readonly stop?: string;
  readonly stoppedCounters?: Readonly<Record<string, number>>;
}
type Finalizer = ReturnType<typeof createSectionFinalizer>;
interface Consumer {
  readonly task: PreparedSectionTask;
  readonly policy: RenderPolicy;
  readonly goalPolicy: GoalProofPolicy;
  readonly projectValue: typeof sectionAreaValue;
  readonly readValue: (plan: ObjectivePlan, claim: Claim) => ReturnType<typeof sectionAreaValue>;
  readonly finalize: Finalizer;
  readonly lowered: ReturnType<typeof ownCompleteGoalRules>;
  acquired: boolean;
  closed: boolean;
}
interface Owner {
  readonly source: SectionAreaGoalGraphRequest;
  readonly policy: RenderPolicy;
  readonly goalPolicy: GoalProofPolicy;
  readonly grounding: GoalGroundingDiagnostics;
  readonly lowered?: ReturnType<typeof ownCompleteGoalRules>;
  stop?: string;
  readonly stoppedCounters?: Readonly<Record<string, number>>;
  readonly validate: typeof SECTION_AUTHORITY.validate;
  readonly goalCorner: typeof SECTION_AUTHORITY.goalCorner;
  readonly callbacks: readonly ReturnType<typeof callbackFrame>[];
  readonly sourceFrame: { capturedRules: number; recheckedRules: number; checkedFactories: number };
  task?: PreparedSectionTask;
  consumer?: Consumer;
  state: OwnedAreaDiagnostics['state'];
}
function callbackFrame(rule: (typeof SECTION_RULES)[number]) {
  return Object.freeze({
    check: rule.check,
    propose: rule.propose,
    backward: rule.backward,
    bound: rule.boundDiscovery?.propose,
    deferred: rule.deferredDiscovery,
    discover: rule.discovery?.propose,
    data: stableKey([
      rule.id,
      rule.revision,
      rule.family,
      rule.chapter,
      rule.cost,
      rule.print,
      rule.backwardKinds,
      rule.boundDiscovery?.version,
      rule.discovery?.kind,
      rule.discovery?.kind === 'finite-demands' ? rule.discovery.demands : rule.discovery?.shapes,
    ]),
  });
}
const owners = new WeakMap<CompiledGoalGraph, Owner>();
const boundPrograms = new WeakMap<PreparedSectionTask, CompiledGoalGraph>();

export function createOwnedSectionAreaProgram(
  request: Omit<SectionAreaGoalGraphRequest, 'registry' | 'publisher' | 'limits'>,
): CompiledGoalGraph {
  const policy = createSectionRenderPolicy([request.snapshot]);
  const goalPolicy = sectionGoalPolicy(request.snapshot, request.context);
  const source = {
    ...request,
    registry: SECTION_RULES,
    publisher: {
      id: 'section-area-goal-graph-v1',
      goalPolicy: goalPolicy.id,
      presentation: policy.id,
      requiredChapters: [],
    },
    limits: OWNED_AREA_GROUNDING_LIMITS,
  };
  const admission = {
    validate: SECTION_AUTHORITY.validate,
    goalCorner: SECTION_AUTHORITY.goalCorner,
    callbacks: Object.freeze(SECTION_RULES.map(callbackFrame)),
    sourceFrame: { capturedRules: SECTION_RULES.length, recheckedRules: 0, checkedFactories: 0 },
  };
  const program = createSectionAreaGoalGraphProgram(source);
  const session = createGoalGraphSession(program);
  while (session.advance().kind === 'advanced') {
    /* One cumulative original compiler ledger; no supplied facts. */
  }
  const grounding = session.diagnostics();
  const compiled = session.freeze('grounding-terminal');
  const origin = completedGoalGraphOrigin(compiled);
  if (compiled.graph.enumeration === 'bounded') {
    owners.set(compiled, { ...admission, source, policy, goalPolicy, grounding, state: 'grounding-stopped', stop: 'compiler-budget' });
    return compiled;
  }
  if (
    !origin ||
    origin.session !== session ||
    origin.factories.length !== program.factories.length ||
    origin.factories.some(
      (factory, i) => (
        ++admission.sourceFrame.checkedFactories,
        factory.open !== program.factories[i].open ||
          stableKey(factory.configuration) !== stableKey(program.factories[i].configuration) ||
          factory.source.kind !== program.factories[i].source.kind ||
          (factory.source.kind === 'backward' &&
            (program.factories[i].source.kind !== 'backward' || factory.source.callback !== program.factories[i].source.callback))
      ),
    )
  )
    throw Error('Foreign section compiler origin');
  try {
    owners.set(compiled, { ...admission, source, policy, goalPolicy, grounding, lowered: ownCompleteGoalRules(compiled), state: 'ready' });
  } catch (error) {
    if (!(error instanceof OwnedGoalStop)) throw error;
    owners.set(compiled, {
      ...admission,
      source,
      policy,
      goalPolicy,
      grounding,
      state: 'lowering-stopped',
      stop: error.message,
      stoppedCounters: error.counters,
    });
  }
  return compiled;
}

/** Called once by the same preparation owner, before its prepared task can escape. */
export function bindOwnedSectionAreaTask(compiled: CompiledGoalGraph, task: PreparedSectionTask): void {
  const owner = owners.get(compiled);
  if (!owner || owner.task) throw Error('Foreign or bound section owner');
  const only = task.plans[0];
  if (task.plans.length !== 1 || only.snapshot !== owner.source.snapshot || stableKey(task.context) !== stableKey(owner.source.context))
    throw Error('Changed owned section task');
  owner.task = task;
  boundPrograms.set(task, compiled);
  if (!owner.lowered) return;
  owner.consumer = {
    task,
    policy: owner.policy,
    goalPolicy: owner.goalPolicy,
    projectValue: sectionAreaValue,
    readValue: (plan, claim) => sectionAreaValue(task.plans.find((p) => p.recipe.id === plan.id)!.recipe, claim),
    finalize: createSectionFinalizer(task, SECTION_RULES, owner.policy),
    lowered: owner.lowered,
    acquired: false,
    closed: false,
  };
}

/** A cloned graph, foreign L1 session or caller-created task has no consumer lease. */
export function ownedSectionAreaConsumer(compiled: CompiledGoalGraph | undefined, task: PreparedSectionTask) {
  const expected = boundPrograms.get(task);
  if (expected && expected !== compiled) throw new OwnedGoalStop('execution', 'compiled-lease');
  if (!compiled) return undefined;
  const owner = owners.get(compiled);
  if (!owner) return undefined;
  const consumer = owner.consumer;
  if (!consumer || consumer.task !== task || consumer.closed || consumer.acquired) throw new OwnedGoalStop('execution', 'consumer-lease');
  if (
    owner.validate !== SECTION_AUTHORITY.validate ||
    owner.goalCorner !== SECTION_AUTHORITY.goalCorner ||
    SECTION_RULES.some((rule, i) => {
      owner.sourceFrame.recheckedRules++;
      const expected = owner.callbacks[i],
        actual = callbackFrame(rule);
      return !expected || Object.keys(actual).some((key) => actual[key as keyof typeof actual] !== expected[key as keyof typeof expected]);
    })
  )
    throw new OwnedGoalStop('execution', 'changed-canonical-frame');
  return Object.freeze({
    policy: consumer.policy,
    goalPolicy: consumer.goalPolicy,
    projectValue: consumer.projectValue,
    readValue: consumer.readValue,
    finalize: consumer.finalize,
    run<T>(run: () => T): T {
      if (consumer.acquired || consumer.closed) throw new OwnedGoalStop('execution', 'consumer-lease');
      try {
        return run();
      } catch (error) {
        owner.stop = String(error);
        throw error;
      } finally {
        consumer.closed = true;
        consumer.lowered.close();
        owner.state = owner.stop ? 'execution-stopped' : 'finished';
      }
    },
    acquire() {
      if (consumer.acquired || consumer.closed) throw new OwnedGoalStop('execution', 'consumer-lease');
      consumer.acquired = true;
      owner.state = 'running';
      return consumer.lowered.acquire();
    },
  });
}
export function ownedSectionAreaDiagnostics(compiled: CompiledGoalGraph): OwnedAreaDiagnostics | undefined {
  const owner = owners.get(compiled);
  return (
    owner &&
    immutable({
      accounting: 'owned-program-phases-v1',
      state: owner.state,
      grounding: owner.grounding,
      sourceFrame: owner.sourceFrame,
      ...(owner.lowered ? { lowering: owner.lowered.diagnostics() } : {}),
      ...(owner.stop ? { stop: owner.stop } : {}),
      ...(owner.stoppedCounters ? { stoppedCounters: owner.stoppedCounters } : {}),
    })
  );
}
export function closeOwnedSectionAreaProgram(compiled: CompiledGoalGraph, stop?: string): void {
  const owner = owners.get(compiled);
  if (!owner?.consumer) return;
  owner.consumer.closed = true;
  owner.consumer.lowered.close();
  owner.state = stop ? 'execution-stopped' : 'finished';
  owner.stop = stop;
}
