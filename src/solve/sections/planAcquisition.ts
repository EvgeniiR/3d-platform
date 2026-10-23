/** Source-bound area acquisition; complete proposal syntax and checked proof-source acquisition are separate phases. */
import { createFiniteMetadataGuard, finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { immutable } from '../claim/identity';
import type { ProofSnapshot } from '../claim/types';
import type { GenerationStage } from '../planning/generationAccounting';
import { routeKey } from '../routes';
import type { SolveInput } from '../types';
import {
  createSectionAreaProposalCursor,
  type AreaAcquisitionLimits,
  type AreaAcquisitionOptions,
  type AreaAcquisitionProgress,
} from './areaProposalCursor';
import type { AreaCompositionHandle, AreaProposalFactors } from './areaProposalPool';
import { sectionConstructionKey } from './goalGeneration';
import {
  createSectionWorldInterner,
  prepareSectionSource,
  SECTION_RETAINED_WORLD_BYTES,
  SectionWorldCacheCapacity,
  type PreparedSectionTask,
  type SectionPreparation,
} from './prepare';
import { validateSectionRecipeInventory } from './recipeAdmission';
import { sourceTraceSectionBoundaries } from './sourceTraceSectionStrategies';
import type { SectionPlanner } from './types';

export interface SectionPlanAcquisitionOptions extends Omit<AreaAcquisitionOptions, 'seedCoverage'> {
  /** Aggregate retained-world input estimate; may only tighten the explicit 64 MiB profile ceiling. */
  readonly retainedWorldBytes?: number;
}
export interface SectionPlanAcquisitionProgress {
  readonly state: AreaAcquisitionProgress['state'] | 'interrupted';
  readonly area: AreaAcquisitionProgress;
  readonly upstream: readonly GenerationStage[];
  readonly constructors: ReturnType<ReturnType<typeof createSectionWorldInterner>['accounting']>;
  readonly constructorRejections: Readonly<Record<string, number>>;
  readonly guard: { readonly scope: 'per-comparison'; readonly work: number; readonly bytes: number };
  readonly admissionWork: 'source-and-seed-admission-unmeasured';
}
export interface SectionAcquisitionSourceFrame {
  readonly input: Readonly<SolveInput>;
  readonly question: PreparedSectionTask['question'];
  readonly context: PreparedSectionTask['context'];
  readonly base: ProofSnapshot;
}
export interface SectionPlanAcquisition {
  advance(supply?: number): SectionPlanAcquisitionProgress;
  grant(allowance: Partial<AreaAcquisitionLimits>): SectionPlanAcquisitionProgress;
  progress(): SectionPlanAcquisitionProgress;
  factors(): AreaProposalFactors;
  /** Materializes exactly one complete proposal/world. This remains a request for original checked source acquisition, never evidence. */
  materialize(
    handle: AreaCompositionHandle,
  ):
    | { readonly status: 'ready'; readonly task: PreparedSectionTask }
    | { readonly status: 'pending'; readonly reason: 'allowance' | 'source' | 'cancelled' }
    | { readonly status: 'rejected'; readonly reason: 'constructor'; readonly limitation: string }
    | { readonly status: 'capacity'; readonly reason: 'world-cache'; readonly requiredBytes: number; readonly ceilingBytes: number };
  assertCurrent(): void;
  cancel(): SectionPlanAcquisitionProgress;
}

interface OwnedAcquisition {
  accounting(): SectionPlanAcquisitionProgress;
  frame(): SectionAcquisitionSourceFrame;
  owns(task: PreparedSectionTask, handle: AreaCompositionHandle): boolean;
}
const ownedAcquisitions = new WeakMap<SectionPlanAcquisition, OwnedAcquisition>();
/** Issuer-authenticated data only; this never calls a supplied acquisition method or grants mathematical source authority. */
export function sectionPlanAcquisitionSourceFrame(acquisition: SectionPlanAcquisition): SectionAcquisitionSourceFrame {
  const owner = ownedAcquisitions.get(acquisition);
  if (!owner) throw Error('Foreign section plan acquisition');
  return owner.frame();
}
/** Issuer-authenticated historical counters only, including failed guard work; this does not validate the source or call a supplied facade. */
export function sectionPlanAcquisitionAccounting(acquisition: SectionPlanAcquisition): SectionPlanAcquisitionProgress | undefined {
  return ownedAcquisitions.get(acquisition)?.accounting();
}
/** Current original task/terminal identity; copied values, serialized IDs and self-attesting facades confer no membership. */
export function ownsSectionPlanMaterialization(
  acquisition: SectionPlanAcquisition,
  task: PreparedSectionTask,
  handle: AreaCompositionHandle,
): boolean {
  return ownedAcquisitions.get(acquisition)?.owns(task, handle) ?? false;
}

export function createSectionPlanAcquisition(
  input: SolveInput,
  planners: SectionPlanner | readonly SectionPlanner[],
  options: SectionPlanAcquisitionOptions,
): { readonly status: 'ready'; readonly acquisition: SectionPlanAcquisition } | Exclude<SectionPreparation, PreparedSectionTask> {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw Error('Expected section acquisition options');
  finiteMetadataEnvelope(options);
  const retainedWorldBytes = options.retainedWorldBytes ?? SECTION_RETAINED_WORLD_BYTES;
  if (!Number.isSafeInteger(retainedWorldBytes) || retainedWorldBytes < 0 || retainedWorldBytes > SECTION_RETAINED_WORLD_BYTES)
    throw Error('Invalid retained world cache ceiling');
  const producerList = typeof planners === 'function' ? [planners] : planners;
  if (!Array.isArray(producerList)) throw Error('Expected section producer vector');
  const frame = createFiniteMetadataGuard({ input, planners: producerList, options });
  if (producerList.some((planner) => typeof planner !== 'function')) throw Error('Invalid section producer');
  const original = immutable(input);
  const source = prepareSectionSource(original, 'section');
  frame.assertUnchanged();
  if (source.status !== 'ready') return source;
  const header: SectionAcquisitionSourceFrame = immutable({
    input: original,
    question: source.question,
    context: source.context,
    base: source.base,
  });
  const planning = immutable({ base: source.base, context: source.context, question: source.question, route: original.route });
  const accelerated = producerList.flatMap((planner) => planner(planning));
  frame.assertUnchanged();
  if (new Set(accelerated.map((recipe) => recipe.id)).size !== accelerated.length)
    throw Error('Section accelerators must supply uniquely named proposals');
  accelerated.forEach((recipe) => validateSectionRecipeInventory(source, recipe));
  const boundaries = sourceTraceSectionBoundaries(planning);
  frame.assertUnchanged();
  const sameRoute = (recipe: (typeof accelerated)[number]) =>
    !original.route || (!!recipe.route && routeKey(recipe.route) === routeKey(original.route));
  const retained = accelerated.filter(sameRoute);
  const seen = new Set<string>();
  const seeds = [...boundaries.plans.filter(sameRoute), ...retained].filter((recipe) => {
    const key = sectionConstructionKey(source.base, recipe, false);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  frame.assertUnchanged();
  if (original.route && !seeds.length && !retained.length) return { status: 'outside-framework', reason: 'route' };
  const upstream: readonly GenerationStage[] = immutable([
    {
      id: 'boundary',
      examined: boundaries.stats.visited,
      generated: boundaries.stats.generated,
      capHit: boundaries.stats.capHit,
      limits: boundaries.stats.limits,
    },
  ]);
  const area = createSectionAreaProposalCursor(
    source.base,
    immutable(seeds),
    { ...options, seedCoverage: boundaries.stats.capHit ? 'prefix' : 'complete' },
    immutable(retained),
  );
  const worlds = createSectionWorldInterner(source, { retainedBytes: retainedWorldBytes }),
    rejections: Record<string, number> = {};
  let interrupted = false,
    cancelled = false;
  let issued = new WeakMap<PreparedSectionTask, AreaCompositionHandle>();
  const progress = (): SectionPlanAcquisitionProgress =>
    immutable({
      state: interrupted ? 'interrupted' : area.progress().state,
      area: area.progress(),
      upstream,
      constructors: worlds.accounting(),
      constructorRejections: rejections,
      guard: { scope: frame.limitScope, ...frame.accounting() },
      admissionWork: 'source-and-seed-admission-unmeasured',
    });
  const assertCurrent = () => {
    if (cancelled) throw Error('Section acquisition cancelled');
    if (interrupted) throw Error('Section acquisition source changed');
    try {
      frame.assertUnchanged();
    } catch (error) {
      interrupted = true;
      issued = new WeakMap();
      area.cancel();
      worlds.release();
      throw error;
    }
  };
  const acquisition: SectionPlanAcquisition = Object.freeze({
    advance(supply = 64) {
      if (!Number.isSafeInteger(supply) || supply < 0 || supply > 65_536) throw Error('Invalid acquisition supply');
      if (cancelled) return progress();
      try {
        assertCurrent();
        area.advance(supply);
        assertCurrent();
      } catch (error) {
        if (!interrupted && !cancelled) {
          cancelled = true;
          issued = new WeakMap();
          area.cancel();
          worlds.release();
          throw error;
        }
      }
      return progress();
    },
    grant(allowance: Partial<AreaAcquisitionLimits>) {
      if (cancelled) return progress();
      assertCurrent();
      area.grant(allowance);
      return progress();
    },
    progress() {
      if (!interrupted && !cancelled) {
        try {
          assertCurrent();
        } catch {
          /* The receipt retains interruption. */
        }
      }
      return progress();
    },
    factors() {
      assertCurrent();
      return area.factors();
    },
    materialize(handle: AreaCompositionHandle): ReturnType<SectionPlanAcquisition['materialize']> {
      if (cancelled) return { status: 'pending', reason: 'cancelled' };
      if (interrupted) return { status: 'pending', reason: 'source' };
      assertCurrent();
      const recipe = area.materialize(handle);
      if (recipe.status === 'pending') return { status: 'pending', reason: 'allowance' };
      let audit: ReturnType<typeof worlds.audit>;
      try {
        audit = worlds.audit(recipe.recipe);
      } catch (error) {
        if (!(error instanceof SectionWorldCacheCapacity)) throw error;
        assertCurrent();
        return { status: 'capacity', reason: 'world-cache', requiredBytes: error.requiredBytes, ceilingBytes: error.ceilingBytes };
      }
      assertCurrent();
      if (!audit.ok) {
        rejections[audit.reason] = (rejections[audit.reason] ?? 0) + 1;
        return { status: 'rejected', reason: 'constructor', limitation: audit.reason };
      }
      let plan: ReturnType<typeof worlds.plan>;
      try {
        plan = worlds.plan(recipe.recipe);
      } catch (error) {
        if (!(error instanceof SectionWorldCacheCapacity)) throw error;
        assertCurrent();
        return { status: 'capacity', reason: 'world-cache', requiredBytes: error.requiredBytes, ceilingBytes: error.ceilingBytes };
      }
      const areaState = area.progress();
      const generation: GenerationStage[] = [
        ...upstream,
        {
          id: 'declared-area-acquisition',
          examined: areaState.paid.inspections + areaState.paid.staging + areaState.paid.materialization,
          generated: areaState.retention.compositions,
          capHit: !areaState.areaExhausted || !!areaState.auxiliaryOmissions,
          limits: { ...areaState.ceilings },
        },
        {
          id: 'constructors',
          examined: worlds.accounting().examined,
          generated: worlds.accounting().worlds,
          capHit: Object.keys(rejections).length > 0 || worlds.accounting().constructorWorlds < areaState.retention.worlds,
          limits: { worlds: areaState.ceilings.worlds },
          reasons: rejections,
        },
      ];
      const task: PreparedSectionTask = immutable({
        status: 'ready',
        input: header.input,
        question: header.question,
        context: header.context,
        capability: source.capability,
        plans: [plan],
        generation,
      });
      assertCurrent();
      issued.set(task, handle);
      return { status: 'ready', task };
    },
    assertCurrent,
    cancel() {
      cancelled = true;
      issued = new WeakMap();
      area.cancel();
      worlds.release();
      return progress();
    },
  });
  ownedAcquisitions.set(
    acquisition,
    Object.freeze({
      accounting: progress,
      frame() {
        assertCurrent();
        return header;
      },
      owns(task: PreparedSectionTask, handle: AreaCompositionHandle) {
        if (cancelled || interrupted) return false;
        try {
          assertCurrent();
        } catch {
          return false;
        }
        return issued.has(task) && issued.get(task) === handle;
      },
    }),
  );
  return { status: 'ready', acquisition };
}
