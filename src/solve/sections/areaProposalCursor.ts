/** Cooperative acquisition of all continuations of one frozen declared seed inventory. */
import { finiteMetadataEnvelope, finiteMetadataInventory } from '../claim/finitePlanCatalogue';
import { immutable, isImmutableData } from '../claim/identity';
import type { ProofSnapshot } from '../claim/types';
import { createSectionAreaStepGroups, normalizeSectionBoundaryObligations } from './goalGeneration';
import {
  AREA_FACTOR_LIMITS,
  createAreaProposalPool,
  type AreaCompositionHandle,
  type AreaFactorAppend,
  type AreaFactorLimits,
  type AreaProposalFactors,
} from './areaProposalPool';
import { AREA_INSPECTION, type AreaStep } from './areaProposalSteps';
import type { SectionPlanRecipe } from './types';

export interface AreaAcquisitionLimits extends AreaFactorLimits {
  readonly inspections: number;
  readonly constructionsPerFamily: number;
  readonly states: number;
}
export const AREA_ACQUISITION_LIMITS: Readonly<AreaAcquisitionLimits> = Object.freeze({
  ...AREA_FACTOR_LIMITS,
  inspections: 262_144,
  constructionsPerFamily: 16_384,
  states: 65_536,
});
export interface AreaAcquisitionOptions {
  readonly profile: 'section-area-cooperative-factors-v1';
  readonly ceilings?: Partial<AreaAcquisitionLimits>;
  readonly allowance?: Partial<AreaAcquisitionLimits>;
  /** Boundary/accelerator acquisition is a separate upstream claim, never upgraded by area exhaustion. */
  readonly seedCoverage: 'complete' | 'prefix' | 'unknown';
}
export interface AreaAcquisitionProgress {
  readonly profile: AreaAcquisitionOptions['profile'];
  readonly scope: 'area-continuations-of-declared-seeds';
  readonly source: string;
  readonly state: 'running' | 'allowance-paused' | 'ceiling-bounded' | 'naturally-exhausted' | 'cancelled';
  readonly pending?: keyof AreaAcquisitionLimits | 'proposal-metadata';
  readonly seedCoverage: AreaAcquisitionOptions['seedCoverage'];
  readonly generation: 'complete' | 'prefix' | 'unknown';
  readonly areaExhausted: boolean;
  readonly auxiliaryOmissions: number;
  readonly paid: {
    readonly inspections: number;
    readonly materialization: number;
    readonly staging: number;
    readonly statesAllocatedUpperBound: number;
    readonly constructions: readonly (readonly number[])[];
  };
  readonly retention: Readonly<AreaFactorLimits>;
  readonly ceilings: Readonly<AreaAcquisitionLimits>;
  readonly allowance: Readonly<AreaAcquisitionLimits>;
  /** Active mutable state is bounded separately; encoded proposal data is not a JavaScript heap measurement. */
  readonly workingState: {
    readonly currentSeed: number;
    readonly currentFamily: number;
    readonly geometryEntriesCeiling: number;
    readonly residentFamilySlots: number;
    readonly residentStreams: number;
    /** Paid loop/function checkpoints bound continuation creation; this is not a heap-size claim. */
    readonly continuationBound: 'source-depth-and-paid-inspections';
    readonly pendingRecipeAdmission: 'none' | 'unadmitted' | 'checked';
    readonly pendingRecipeBytesEstimate: number;
    readonly pendingRecipeAdmissionCeiling: number;
    readonly retainedPeakBytes: number;
    readonly pendingFactorBytes: number;
  };
}
export interface SectionAreaProposalCursor {
  advance(supply?: number): AreaAcquisitionProgress;
  grant(allowance: Partial<AreaAcquisitionLimits>): AreaAcquisitionProgress;
  progress(): AreaAcquisitionProgress;
  factors(): AreaProposalFactors;
  materialize(
    handle: AreaCompositionHandle,
  ): { readonly status: 'ready'; readonly recipe: SectionPlanRecipe } | { readonly status: 'pending'; readonly reason: 'inspections' };
  cancel(): AreaAcquisitionProgress;
}

function limits(
  maximum: Readonly<AreaAcquisitionLimits>,
  value: Partial<AreaAcquisitionLimits> = {},
  minimum?: Readonly<AreaAcquisitionLimits>,
): Readonly<AreaAcquisitionLimits> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Expected acquisition allowance data');
  finiteMetadataEnvelope(value);
  const result = { ...(minimum ?? maximum) };
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !Object.hasOwn(maximum, key)) throw Error('Unknown acquisition allowance');
    const n = Reflect.get(value, key) as number;
    if (
      !Number.isSafeInteger(n) ||
      n < (minimum?.[key as keyof AreaAcquisitionLimits] ?? 0) ||
      n > maximum[key as keyof AreaAcquisitionLimits]
    )
      throw Error('Invalid cumulative acquisition allowance');
    result[key as keyof AreaAcquisitionLimits] = n;
  }
  return Object.freeze(result);
}

export function createSectionAreaProposalCursor(
  base: ProofSnapshot,
  seeds: readonly SectionPlanRecipe[],
  options: AreaAcquisitionOptions,
  initialPrograms: readonly SectionPlanRecipe[] = [],
): SectionAreaProposalCursor {
  if (!options || typeof options !== 'object' || Array.isArray(options)) throw Error('Expected area acquisition options');
  finiteMetadataEnvelope(options);
  if (options.profile !== 'section-area-cooperative-factors-v1' || !['complete', 'prefix', 'unknown'].includes(options.seedCoverage))
    throw Error('Unknown area acquisition profile or seed coverage');
  if (!isImmutableData(base) || !Array.isArray(seeds)) throw Error('Area acquisition requires an owned source and seed vector');
  finiteMetadataInventory({ base, seeds, initialPrograms }, 'seeds');
  if (!Array.isArray(initialPrograms) || initialPrograms.length > 256 || initialPrograms.some((recipe) => !isImmutableData(recipe)))
    throw Error('Invalid initial area proposals');
  if (seeds.some((seed) => !isImmutableData(seed) || seed.question.kind !== 'section'))
    throw Error('Area acquisition requires owned immutable complete section seeds');
  const acquiredSeeds: readonly SectionPlanRecipe[] = Object.freeze(seeds.slice());
  const initial: readonly SectionPlanRecipe[] = Object.freeze(initialPrograms.slice());
  const ceiling = limits(AREA_ACQUISITION_LIMITS, options.ceilings);
  let allowance = limits(ceiling, options.allowance),
    state: AreaAcquisitionProgress['state'] = 'running';
  const profile = options.profile,
    seedCoverage = options.seedCoverage;
  const pool = createAreaProposalPool(),
    constructions = acquiredSeeds.map(() => [0, 0, 0, 0, 0]);
  let exhausted = false,
    initialIndex = 0,
    fromInitial = false;
  let seed = 0,
    family = 0,
    inspections = 0,
    materialization = 0,
    staging = 0,
    allocatedStates = 0,
    auxiliaryOmissions = 0,
    peakBytes = 0,
    pendingRecipeBytesEstimate = 0;
  let stream: ReturnType<typeof createSectionAreaStepGroups> | undefined,
    done = [false, false, false, false, false];
  let pending: AreaStep<SectionPlanRecipe> | undefined,
    staged: AreaFactorAppend | undefined,
    paused: keyof AreaAcquisitionLimits | 'proposal-metadata' | undefined;
  const memoEntries = 256;
  const progress = (): AreaAcquisitionProgress =>
    immutable({
      profile,
      scope: 'area-continuations-of-declared-seeds',
      source: base.id,
      state,
      ...(paused ? { pending: paused } : {}),
      seedCoverage,
      generation:
        seedCoverage === 'unknown' ? 'unknown' : seedCoverage === 'complete' && exhausted && !auxiliaryOmissions ? 'complete' : 'prefix',
      areaExhausted: exhausted,
      auxiliaryOmissions,
      paid: { inspections, staging, materialization, statesAllocatedUpperBound: allocatedStates, constructions },
      retention: pool.accounting(),
      ceilings: ceiling,
      allowance,
      workingState: {
        currentSeed: seed,
        currentFamily: family,
        geometryEntriesCeiling: memoEntries,
        residentFamilySlots: stream?.groups.length ?? 0,
        residentStreams: Number(!!stream),
        continuationBound: 'source-depth-and-paid-inspections',
        pendingRecipeAdmission: pending?.kind !== 'value' ? 'none' : staged ? 'checked' : 'unadmitted',
        pendingRecipeBytesEstimate,
        pendingRecipeAdmissionCeiling: pending?.kind === 'value' ? 16 * 1024 * 1024 : 0,
        retainedPeakBytes: peakBytes,
        pendingFactorBytes: staged ? staged.required.encodedBytes - pool.accounting().encodedBytes : 0,
      },
    });
  const releaseContinuations = () => {
    stream?.release();
    stream = undefined;
    staged = undefined;
    pending = undefined;
    pendingRecipeBytesEstimate = 0;
  };
  const pause = (key: keyof AreaAcquisitionLimits, required: number) => {
    paused = key;
    state = required > ceiling[key] ? 'ceiling-bounded' : 'allowance-paused';
    if (state === 'ceiling-bounded') releaseContinuations();
  };
  const closed = () => state === 'cancelled' || state === 'naturally-exhausted' || state === 'ceiling-bounded';
  return Object.freeze({
    advance(supply = 64) {
      if (!Number.isSafeInteger(supply) || supply < 0 || supply > 65_536) throw Error('Invalid acquisition supply');
      if (closed()) return progress();
      state = 'running';
      paused = undefined;
      let remaining = supply;
      while (true) {
        if (!pending && initialIndex < initial.length) {
          if (!remaining) break;
          pending = AREA_INSPECTION;
          fromInitial = true;
        }
        if (!fromInitial && seed >= acquiredSeeds.length) {
          state = 'naturally-exhausted';
          exhausted = true;
          stream?.release();
          stream = undefined;
          break;
        }
        if (!fromInitial && !stream && !remaining) break;
        if (!fromInitial && !stream)
          stream = createSectionAreaStepGroups(
            base,
            acquiredSeeds[seed],
            () => {
              auxiliaryOmissions++;
            },
            memoEntries,
          );
        if (!pending) {
          if (!remaining) break;
          if (done.every(Boolean)) {
            stream!.release();
            stream = undefined;
            seed++;
            family = 0;
            done = [false, false, false, false, false];
            continue;
          }
          while (done[family]) family = (family + 1) % 5;
          const next = stream!.groups[family].next();
          if (next.done) {
            done[family] = true;
            family = (family + 1) % 5;
            continue;
          }
          pending = next.value;
        }
        if (pending.kind === 'inspected') {
          if (!remaining) break;
          const required = {
            inspections: inspections + staging + materialization + 1,
            states: allocatedStates + pending.states,
            constructionsPerFamily: (constructions[seed]?.[family] ?? 0) + Number(pending.construction),
          };
          const blocked = (Object.keys(required) as (keyof typeof required)[]).find((key) => required[key] > allowance[key]);
          if (blocked) {
            pause(blocked, required[blocked]);
            break;
          }
          inspections++;
          allocatedStates += pending.states;
          if (pending.construction) constructions[seed][family]++;
          remaining--;
          if (fromInitial) {
            pending = { kind: 'value', value: initial[initialIndex] };
            continue;
          }
          const next = stream!.groups[family].next(true);
          if (next.done) {
            pending = undefined;
            done[family] = true;
            family = (family + 1) % 5;
          } else pending = next.value;
          continue;
        }
        // Reserve four bounded whole-recipe passes and two units per demand (hash and prefix).
        // Each complete recipe is subject to the independent finite metadata envelope; these are logical
        // traversal units, not a claim that all metadata fields or CPU instructions cost one operation.
        if (!remaining) break;
        if (!staged) {
          const work = 4 + 2 * pending.value.demands.length;
          if (inspections + staging + materialization + work > allowance.inspections) {
            pause('inspections', inspections + staging + materialization + work);
            break;
          }
          staging += work;
        }
        try {
          if (!staged) {
            const normalized = normalizeSectionBoundaryObligations(pending.value);
            pendingRecipeBytesEstimate = finiteMetadataEnvelope(normalized).borrowedBytes;
            staged = pool.stage(normalized);
          }
        } catch (error) {
          if (!(error instanceof Error) || !error.message.startsWith('Outside finite metadata')) throw error;
          state = 'ceiling-bounded';
          paused = 'proposal-metadata';
          releaseContinuations();
          break;
        }
        const blocked = (Object.keys(staged.required) as (keyof AreaFactorLimits)[]).find((key) => staged!.required[key] > allowance[key]);
        if (blocked) {
          pause(blocked, staged.required[blocked]);
          break;
        }
        remaining--;
        staged.commit();
        peakBytes = Math.max(peakBytes, pool.accounting().encodedBytes);
        staged = undefined;
        pending = undefined;
        pendingRecipeBytesEstimate = 0;
        if (fromInitial) {
          initialIndex++;
          fromInitial = false;
        } else family = (family + 1) % 5;
      }
      return progress();
    },
    grant(value: Partial<AreaAcquisitionLimits>) {
      if (state === 'cancelled') return progress();
      allowance = limits(ceiling, value, allowance);
      if (state !== 'naturally-exhausted' && state !== 'ceiling-bounded') state = 'running';
      if (state !== 'ceiling-bounded') paused = undefined;
      return progress();
    },
    progress,
    factors: () => pool.snapshot(),
    materialize(handle: AreaCompositionHandle): ReturnType<SectionAreaProposalCursor['materialize']> {
      const work = pool.materializationWork(handle);
      if (inspections + staging + materialization + work > allowance.inspections)
        return { status: 'pending', reason: 'inspections' } as const;
      materialization += work;
      return { status: 'ready', recipe: pool.materialize(handle) } as const;
    },
    cancel() {
      releaseContinuations();
      pool.cancel();
      state = 'cancelled';
      paused = undefined;
      return progress();
    },
  });
}
