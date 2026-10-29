/** Opaque acquisition accounting for one authentic native source; it conveys no proof or optimization authority. */
import { finiteMetadataEnvelope } from '../claim/finitePlanCatalogue';
import { immutable } from '../claim/identity';
import type { SolveInput } from '../types';
import { prepareOrdinarySection } from './ordinary';
import type { PreparedSectionTask } from './prepare';
import { checkNativeBoxProgramTaskSource } from './nativeBoxProgramFrame';

declare const sourceAcquisitionBrand: unique symbol;
export interface NativeSectionSourceAcquisition {
  readonly [sourceAcquisitionBrand]: true;
}
export interface NativeSectionSourceAcquisitionProgress {
  readonly contract: 'native-source-acquisition-v1';
  readonly state: 'running' | 'naturally-exhausted' | 'interrupted' | 'cancelled';
  readonly inspections: number;
  readonly states: number;
  readonly materializations: number;
  readonly snapshotWorlds: number;
  readonly inputBytes: number;
  readonly snapshotBytes: number;
}
interface Owned {
  readonly input: Readonly<SolveInput>;
  progress: NativeSectionSourceAcquisitionProgress;
  task?: PreparedSectionTask;
}
const issued = new WeakMap<NativeSectionSourceAcquisition, Owned>();
export function nativeSectionSourceAcquisitionAccounting(
  acquisition: NativeSectionSourceAcquisition,
): NativeSectionSourceAcquisitionProgress | undefined {
  const owned = issued.get(acquisition);
  return owned && immutable(owned.progress);
}
export function nativeSectionSourceAcquisitionFrame(acquisition: NativeSectionSourceAcquisition) {
  const owned = issued.get(acquisition);
  if (!owned) throw Error('Foreign native source acquisition');
  if (owned.task) checkNativeBoxProgramTaskSource(owned.task);
  return immutable({
    input: owned.input,
    ...(owned.task ? { question: owned.task.question, context: owned.task.context, base: owned.task.ordinary!.source } : {}),
  });
}
export function createNativeSectionSourceAcquisition(input: SolveInput) {
  const owned: Owned = {
    input: immutable(input),
    progress: immutable({
      contract: 'native-source-acquisition-v1',
      state: 'running',
      inspections: 0,
      states: 0,
      materializations: 0,
      snapshotWorlds: 0,
      inputBytes: 0,
      snapshotBytes: 0,
    }),
  };
  const acquisition = immutable({}) as NativeSectionSourceAcquisition;
  issued.set(acquisition, owned);
  return {
    acquisition,
    materialize(limits: { inspections: number; states: number; materializations: number }) {
      if (owned.progress.state !== 'running') throw Error('Native source acquisition is no longer running');
      const envelope = finiteMetadataEnvelope(owned.input);
      owned.progress = immutable({
        ...owned.progress,
        inspections: envelope.fields,
        inputBytes: envelope.metadataBytes + envelope.borrowedBytes,
      });
      if (envelope.fields > limits.inspections || limits.states < 1 || limits.materializations < 1) {
        owned.progress = immutable({ ...owned.progress, state: 'interrupted' });
        return { status: 'inconclusive' as const, reason: 'Native source acquisition allowance' };
      }
      owned.progress = immutable({ ...owned.progress, states: 1 });
      const task = prepareOrdinarySection(owned.input, 'section');
      if (task.status !== 'ready') {
        owned.progress = immutable({ ...owned.progress, state: 'naturally-exhausted' });
        return { status: 'unsupported' as const, reason: task.reason };
      }
      checkNativeBoxProgramTaskSource(task);
      const frame = finiteMetadataEnvelope(task);
      owned.task = task;
      owned.progress = immutable({
        ...owned.progress,
        state: 'naturally-exhausted',
        materializations: 1,
        snapshotWorlds: 1,
        inspections: owned.progress.inspections + frame.fields,
        snapshotBytes: frame.metadataBytes + frame.borrowedBytes,
      });
      if (owned.progress.inspections > limits.inspections) {
        owned.progress = immutable({ ...owned.progress, state: 'interrupted' });
        return { status: 'inconclusive' as const, reason: 'Native source materialization allowance' };
      }
      return { status: 'ready' as const, task };
    },
    cancel() {
      owned.progress = immutable({ ...owned.progress, state: 'cancelled' });
      return owned.progress;
    },
  };
}
