/** Engineering-only finite outer execution. Residency/scheduling never splits the global policy pool. */
import type { CandidateAccounting, CompetitionRequest, CompetitionResult } from './competition';
import { aggregate, createCompetitionObjective, finalizeCompetition } from './competitionPolicy';
import { candidateSchedule } from './competitionSchedule';
import {
  createFiniteCollector,
  createFiniteCompetitionAccounting,
  memoizeFiniteObjective,
  resolveFiniteObjective,
  FiniteCompetitionInterruption,
  type FiniteCompetitionCompletion,
  type FiniteCompetitionManifest,
} from './finiteCompetition';
import { finiteCatalogueData, FINITE_CATALOGUE_LIMITS, type FinitePlanCatalogue } from './finitePlanCatalogue';
import { EXACT_EXTRACTION_LIMITS, type ExactExtractionLimits } from './inferenceExtraction';
import { searchLimits } from './replay';
import type { SchoolContinuationPolicy, SchoolRenderPlan } from './schoolRenderPlanTypes';

const AGGREGATE_EXTRACTION = Object.freeze(
  Object.fromEntries(Object.entries(EXACT_EXTRACTION_LIMITS).map(([key, n]) => [key, 24 * n])),
) as Readonly<ExactExtractionLimits>;
const FINITE_SESSION_PROFILES = Object.freeze({
  'conservative-v1': Object.freeze({ openings: 24, schedule: 24 }),
  'wide-plans-experiment-v1': Object.freeze({ openings: 256, schedule: 256 }),
});
type FiniteSessionProfile = keyof typeof FINITE_SESSION_PROFILES;
export interface FiniteSessionOptions {
  readonly profile: FiniteSessionProfile;
  /** Resident diagnostic view only, at most 24. The canonical schedule is independent of pages. */
  readonly pageSize?: number;
  readonly limits?: Partial<{ readonly evaluations: number; readonly retained: number; readonly encodedBytes: number }>;
  readonly extractionLimits?: Partial<ExactExtractionLimits>;
  readonly aggregateExtractionLimits?: Partial<ExactExtractionLimits>;
}
interface FiniteSessionCoverage {
  readonly ordinal: number;
  readonly id: string;
  readonly contextGroup: number;
  readonly status:
    | 'unopened'
    | 'missing-source'
    | 'unsupported-source'
    | 'curriculum-excluded'
    | 'running'
    | 'complete'
    | 'exhausted'
    | 'inconclusive'
    | 'unsupported';
  readonly reason?: string;
}
interface FiniteSessionProgress {
  readonly state: 'running' | 'collected' | 'cancelled' | 'interrupted' | 'finalized';
  readonly profile: FiniteSessionProfile;
  readonly inventory: number;
  readonly scheduled: number;
  readonly openings: number;
  readonly openingLimit: number;
  readonly scheduleAllowance: number;
  readonly pageSize: number;
  readonly page: number;
  readonly evaluated: number;
  readonly retained: number;
  readonly encodedBytes: number;
  readonly limits: Readonly<{ evaluations: number; retained: number; encodedBytes: number }>;
  readonly extraction: Readonly<ExactExtractionLimits>;
  readonly coverage: readonly FiniteSessionCoverage[];
  readonly stops: readonly string[];
}
interface FiniteSessionCompletion {
  readonly manifest: 'finite-outer-current-policy-v1';
  readonly domain: string;
  readonly scope: 'declared-catalogue';
  readonly profile: FiniteSessionProfile;
  readonly verdict:
    'exact-optimum-in-declared-catalogue' | 'exhausted-no-admissible-proof-in-declared-catalogue' | 'bounded-best-found' | 'inconclusive';
  readonly generation: 'complete' | 'incomplete';
  readonly source: 'complete' | 'incomplete';
  readonly grammar: FiniteCompetitionCompletion['grammar'];
  readonly extraction: FiniteCompetitionCompletion['extraction'];
  readonly checking: FiniteCompetitionCompletion['checking'];
  readonly policy: FiniteCompetitionCompletion['policy'];
  readonly publication: FiniteCompetitionCompletion['publication'];
  readonly valueAgreement: 'complete' | 'inconsistent' | 'incomplete' | 'not-observed';
  readonly progress: FiniteSessionProgress;
  readonly phases: {
    readonly acquisition: FinitePlanCatalogue['frame']['acquisition'];
    readonly admission: FinitePlanCatalogue['admission'];
    readonly guards: { readonly work: number; readonly bytes: number };
    readonly aggregateExtractionLimits: Readonly<ExactExtractionLimits>;
    readonly childExtractionLimits: Readonly<ExactExtractionLimits>;
    readonly checking: { readonly evaluated: number };
    readonly objective: { readonly authority: FiniteCompetitionCompletion['policy']['authority']; readonly rated: number | 'unavailable' };
    readonly retainedSerialization: { readonly encodedBytes: number; readonly limit: number };
    readonly publication: { readonly attempted: number | 'unavailable'; readonly freshReplay: 'passed' | 'unavailable' };
  };
  /** Every opened child retains its own source/graph/roots and exact completion; these are not plan counts. */
  readonly plans: FiniteCompetitionCompletion['plans'];
}
type FiniteSessionResult<Value> = CompetitionResult<Value, SchoolRenderPlan> & { readonly outerCompletion: FiniteSessionCompletion };
export interface FiniteCompetitionSession<Value> {
  advance(supply?: number): FiniteSessionProgress;
  progress(): FiniteSessionProgress;
  cancel(): FiniteSessionProgress;
  /** Closes once. A prefix may publish a checked bounded witness through the same finalizer. */
  finish(): FiniteSessionResult<Value>;
}

function lowered<T extends object>(maximum: T, overrides: Partial<T> = {}): Readonly<T> {
  const keys = Reflect.ownKeys(overrides);
  for (const key of keys) if (typeof key !== 'string' || !Object.hasOwn(maximum, key)) throw Error('Unknown finite session limit');
  const limits = { ...maximum };
  for (const key of keys) Reflect.set(limits, key, Reflect.get(overrides, key));
  for (const key of Object.keys(maximum) as (keyof T)[]) {
    const n = limits[key] as number;
    if (!Number.isSafeInteger(n) || n < 0 || n > (maximum[key] as number)) throw Error('Invalid finite session limit');
  }
  return Object.freeze(limits);
}

export function createFiniteCompetitionSession<Value>(
  request: CompetitionRequest<Value, SchoolContinuationPolicy | undefined>,
  catalogue: FinitePlanCatalogue,
  options: FiniteSessionOptions,
): FiniteCompetitionSession<Value> {
  const data = finiteCatalogueData(catalogue, request);
  data.assertUnchanged();
  if (
    !Object.hasOwn(options, 'profile') ||
    (Object.getPrototypeOf(options) !== Object.prototype && Object.getPrototypeOf(options) !== null)
  )
    throw Error('Invalid finite session option shape');
  if (
    Reflect.ownKeys(options).some(
      (key) =>
        typeof key !== 'string' ||
        !['profile', 'pageSize', 'limits', 'extractionLimits', 'aggregateExtractionLimits'].includes(key) ||
        !('value' in Object.getOwnPropertyDescriptor(options, key)!),
    )
  )
    throw Error('Invalid finite session option shape');
  for (const key of ['limits', 'extractionLimits', 'aggregateExtractionLimits'] as const) {
    const value = options[key];
    if (
      value !== undefined &&
      (!value ||
        typeof value !== 'object' ||
        (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) ||
        Reflect.ownKeys(value).some((field) => typeof field !== 'string' || !('value' in Object.getOwnPropertyDescriptor(value, field)!)))
    )
      throw Error('Invalid finite session limit shape');
  }
  const profile = options.profile;
  if (typeof profile !== 'string' || !Object.hasOwn(FINITE_SESSION_PROFILES, profile)) throw Error('Invalid finite session profile');
  const selected = FINITE_SESSION_PROFILES[profile];
  const pageSize = options.pageSize ?? FINITE_CATALOGUE_LIMITS.page;
  const scheduleAllowance = request.candidateBudget ?? selected?.schedule;
  if (
    !selected ||
    !Number.isSafeInteger(pageSize) ||
    pageSize < 1 ||
    pageSize > FINITE_CATALOGUE_LIMITS.page ||
    !Number.isSafeInteger(scheduleAllowance) ||
    scheduleAllowance < 0 ||
    scheduleAllowance > selected.schedule
  )
    throw Error('Invalid finite session profile or schedule');
  const limits = lowered({ evaluations: 256, retained: 256, encodedBytes: 16 * 1024 * 1024 }, options.limits);
  const extractionLimits = lowered(EXACT_EXTRACTION_LIMITS, options.extractionLimits);
  const aggregateExtractionLimits = lowered(AGGREGATE_EXTRACTION, options.aggregateExtractionLimits);
  const eligible = request.plans.filter(
    (plan) => !data.context.curriculum || (plan.requiredChapters ?? []).every((c) => data.context.curriculum!.chapters.includes(c)),
  );
  const excluded = request.plans.filter((plan) => !eligible.includes(plan));
  const scheduled = candidateSchedule(eligible);
  const sources = data.bindings.flatMap((binding) => ('source' in binding ? [binding.source] : []));
  const runnable = scheduled.slice(0, scheduleAllowance).filter((plan) => sources.some(({ id }) => id === plan.id));
  const manifest: FiniteCompetitionManifest = Object.freeze({ id: catalogue.id, plans: Object.freeze(sources), extractionLimits });
  const accounting = createFiniteCompetitionAccounting(data.request, manifest, Object.freeze({ plans: selected.openings, ...limits }));
  const optionFrames = [options, options.limits, options.extractionLimits, options.aggregateExtractionLimits].flatMap((object) =>
    object ? [{ object, prototype: Object.getPrototypeOf(object), descriptors: Object.getOwnPropertyDescriptors(object) }] : [],
  );
  let optionGuardWork = 0,
    optionGuardBytes = 0;
  const guardAccounting = () => {
    const source = data.guardAccounting();
    return Object.freeze({ work: source.work + optionGuardWork, bytes: source.bytes + optionGuardBytes });
  };
  accounting.assertUnchanged = () => {
    data.assertUnchanged();
    for (const frame of optionFrames) {
      const keys = Reflect.ownKeys(frame.descriptors);
      optionGuardWork += 1 + keys.length;
      optionGuardBytes += 24 + 16 * keys.length;
      const charged = guardAccounting();
      if (charged.work > FINITE_CATALOGUE_LIMITS.guardWork || charged.bytes > FINITE_CATALOGUE_LIMITS.guardBytes)
        throw new FiniteCompetitionInterruption('Finite session policy guard budget');
      // Check descriptors before reading policy values; a substituted getter cannot authenticate itself.
      const current = Object.getOwnPropertyDescriptors(frame.object);
      if (
        Object.getPrototypeOf(frame.object) !== frame.prototype ||
        Reflect.ownKeys(current).length !== keys.length ||
        keys.some((key) => {
          const before = Reflect.get(frame.descriptors, key) as PropertyDescriptor;
          const after = Reflect.get(current, key) as PropertyDescriptor | undefined;
          return (
            !after ||
            ['value', 'get', 'set', 'writable', 'enumerable', 'configurable'].some(
              (field) => Reflect.get(before, field) !== Reflect.get(after, field),
            )
          );
        })
      )
        throw new FiniteCompetitionInterruption('Finite session resource policy changed');
    }
  };
  for (const plan of excluded) accounting.plans.set(plan.id, { structural: 'curriculum-excluded', checked: 'curriculum-excluded' });
  // Exactly the ordinary factory, once, with all metadata, common context and full registry.
  const declared = createCompetitionObjective(request, request.plans, data.context);
  resolveFiniteObjective(accounting, data.request, declared);
  const completeObjective = memoizeFiniteObjective(declared);
  const collector = createFiniteCollector(
    data.request,
    runnable,
    searchLimits(request.limits),
    completeObjective,
    accounting,
    aggregateExtractionLimits,
  );
  let lifecycle: FiniteSessionProgress['state'] = 'running';
  let result: FiniteSessionResult<Value> | undefined;
  const guard = () => {
    try {
      accounting.assertUnchanged();
    } catch (error) {
      collector.cancel(String(error));
      lifecycle = 'interrupted';
    }
  };
  const coverage = (): readonly FiniteSessionCoverage[] =>
    catalogue.descriptors.map((descriptor) => {
      const known = accounting.plans.get(descriptor.id);
      const attempted = collector.attempts.some(({ id }) => id === descriptor.id);
      const active = collector.opened > collector.attempts.length && runnable[collector.attempts.length]?.id === descriptor.id;
      return Object.freeze({
        ordinal: descriptor.ordinal,
        id: descriptor.id,
        contextGroup: descriptor.contextGroup,
        status: excluded.some(({ id }) => id === descriptor.id)
          ? 'curriculum-excluded'
          : descriptor.binding !== 'owned-source'
            ? descriptor.binding
            : known
              ? (known.checked as FiniteSessionCoverage['status'])
              : active
                ? 'running'
                : 'unopened',
        ...(descriptor.reason
          ? { reason: descriptor.reason }
          : !attempted && !active && !excluded.some(({ id }) => id === descriptor.id)
            ? {
                reason:
                  descriptor.binding !== 'owned-source'
                    ? descriptor.binding
                    : scheduled.findIndex(({ id }) => id === descriptor.id) >= scheduleAllowance
                      ? 'schedule-allowance'
                      : 'unopened',
              }
            : known?.completion?.reason
              ? { reason: known.completion.reason }
              : {}),
      });
    });
  const progress = (): FiniteSessionProgress =>
    Object.freeze({
      state: lifecycle === 'running' && collector.done ? 'collected' : lifecycle,
      profile: profile,
      inventory: catalogue.descriptors.length,
      scheduled: scheduled.length,
      openings: collector.opened,
      openingLimit: selected.openings,
      scheduleAllowance,
      pageSize,
      page: Math.floor(Math.min(collector.opened, Math.max(0, scheduled.length - 1)) / pageSize),
      evaluated: accounting.evaluated,
      retained: accounting.retained,
      encodedBytes: accounting.encodedBytes,
      limits,
      extraction: collector.extraction,
      coverage: Object.freeze(coverage()),
      stops: Object.freeze([...accounting.stops]),
    });
  return {
    advance(supply = 64) {
      if (lifecycle !== 'running') throw new FiniteCompetitionInterruption('Finite session is closed');
      guard();
      if (lifecycle === 'running') {
        try {
          collector.advance(supply);
        } catch (error) {
          collector.cancel(String(error));
          lifecycle = 'interrupted';
        }
        guard();
      }
      return progress();
    },
    progress() {
      if (!result) guard();
      return progress();
    },
    cancel() {
      if (result) throw new FiniteCompetitionInterruption('Finite session is finalized');
      collector.cancel();
      lifecycle = 'cancelled';
      return progress();
    },
    finish() {
      if (result) return result;
      guard();
      if (!collector.done) collector.cancel('finished-prefix');
      let reduced: CompetitionResult<Value, SchoolRenderPlan>;
      const candidates: CandidateAccounting = Object.freeze({
        available: eligible.length,
        attempted: collector.opened,
        completed: collector.attempts.length,
        batchSize: pageSize,
        budget: scheduleAllowance,
        capHit: collector.opened < eligible.length,
        unsearchedPlanIds: Object.freeze(
          scheduled.filter((plan) => !collector.attempts.some(({ id }) => id === plan.id)).map(({ id }) => id),
        ),
        ...(excluded.length ? { curriculumExcludedPlanIds: excluded.map(({ id }) => id) } : {}),
      });
      try {
        reduced = finalizeCompetition(request, {
          plans: request.plans,
          context: data.context,
          attempts: collector.attempts,
          candidates,
          completeObjective,
          finite: accounting,
        });
        accounting.assertUnchanged();
      } catch (error) {
        accounting.stops.add(String(error));
        reduced = {
          status: 'invalid-input',
          reason: 'plans',
          attempts: collector.attempts,
          stats: aggregate(collector.attempts),
          candidates,
        };
      }
      const child = accounting.finish(reduced);
      const rows = coverage();
      const allClosed = rows.every(({ status }) => ['complete', 'exhausted', 'curriculum-excluded'].includes(status));
      const source = rows.some(({ status }) => status === 'missing-source' || status === 'unsupported-source') ? 'incomplete' : 'complete';
      const generation = catalogue.frame.generation === 'complete' && child.generation === 'complete' ? 'complete' : 'incomplete';
      const exact =
        allClosed &&
        source === 'complete' &&
        generation === 'complete' &&
        child.verdict !== 'bounded-best-found' &&
        child.verdict !== 'inconclusive';
      lifecycle = 'finalized';
      const outerCompletion: FiniteSessionCompletion = Object.freeze({
        manifest: 'finite-outer-current-policy-v1',
        domain: catalogue.id,
        scope: 'declared-catalogue',
        profile: profile,
        verdict: exact
          ? reduced.status === 'proved'
            ? 'exact-optimum-in-declared-catalogue'
            : 'exhausted-no-admissible-proof-in-declared-catalogue'
          : reduced.status === 'proved'
            ? 'bounded-best-found'
            : 'inconclusive',
        generation,
        source,
        valueAgreement:
          reduced.status === 'invalid-input'
            ? reduced.reason === 'inconsistent-plans'
              ? 'inconsistent'
              : 'incomplete'
            : accounting.retained
              ? 'complete'
              : 'not-observed',
        grammar: child.grammar,
        extraction: child.extraction === 'unsupported' ? 'unsupported' : allClosed ? child.extraction : 'incomplete',
        checking: child.checking === 'unsupported' ? 'unsupported' : allClosed ? child.checking : 'incomplete',
        policy: allClosed || child.policy.status === 'unsupported' ? child.policy : { ...child.policy, status: 'incomplete' as const },
        publication: allClosed ? child.publication : request.finalize ? 'incomplete' : 'not-requested',
        progress: progress(),
        phases: Object.freeze<FiniteSessionCompletion['phases']>({
          acquisition: catalogue.frame.acquisition,
          admission: catalogue.admission,
          guards: guardAccounting(),
          aggregateExtractionLimits,
          childExtractionLimits: extractionLimits,
          checking: { evaluated: accounting.evaluated },
          objective: {
            authority: child.policy.authority,
            rated: reduced.status === 'proved' ? (reduced.selection?.measurement?.rated ?? 'unavailable') : 'unavailable',
          },
          retainedSerialization: { encodedBytes: accounting.encodedBytes, limit: limits.encodedBytes },
          publication: {
            attempted: reduced.status === 'proved' ? (reduced.selection?.finalization?.attempted ?? 'unavailable') : 'unavailable',
            freshReplay: reduced.status === 'proved' ? 'passed' : 'unavailable',
          },
        }),
        plans: child.plans,
      });
      result = Object.freeze({
        ...reduced,
        ...(reduced.status === 'proved' && !exact ? { search: 'bounded' as const } : {}),
        outerCompletion,
      });
      return result;
    },
  };
}
