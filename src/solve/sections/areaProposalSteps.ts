/** Internal proposal checkpoints; false is reserved for the unchanged terminal legacy allowance. */
import type { InspectionCursor } from '../claim/inspectionCursor';
import { polygonFansCursor } from '../claim/polygonFans';
import { polygonChordPartitionsCursor, type PolygonChordPartition } from '../claim/polygonPartitions';
import type { Cycle, ProofSnapshot, Triple } from '../claim/types';
import type { MetricSpine } from '../planning/metricDemands';
import type { SectionPlanRecipe } from './types';

export interface AreaCheckpoint {
  readonly kind: 'inspected';
  readonly construction: boolean;
  /** Conservative cumulative count of MetricSpine/planning-state instances, not literal JavaScript allocations or heap bytes. */
  readonly states: number;
}
export type AreaStep<T> = AreaCheckpoint | { readonly kind: 'value'; readonly value: T };
export type AreaSequence<T> = Generator<AreaStep<T>, void, boolean | undefined>;
export type AreaIterator<T> = Iterator<AreaStep<T>, void, boolean | undefined>;
export interface AreaGenerationEffects {
  auxiliaryOmitted(): void;
  spine(base: ProofSnapshot, recipe: SectionPlanRecipe): MetricSpine;
}
export const AREA_INSPECTION: AreaCheckpoint = Object.freeze({ kind: 'inspected', construction: false, states: 0 });
export const AREA_CONSTRUCTION: AreaCheckpoint = Object.freeze({ kind: 'inspected', construction: true, states: 0 });
export const areaState = (states: number): AreaCheckpoint => Object.freeze({ kind: 'inspected', construction: false, states });

/** A suspended nested branch stays selected until its next complete value or natural end. */
export function* nextAreaValue<T>(iterator: AreaIterator<T>): Generator<AreaCheckpoint, IteratorResult<T, void>, boolean | undefined> {
  let answer: boolean | undefined;
  while (true) {
    const next = iterator.next(answer);
    if (next.done) return { done: true, value: undefined };
    if (next.value.kind === 'value') return { done: false, value: next.value.value };
    answer = yield next.value;
  }
}

function* combinator<T>(cursor: InspectionCursor<T>, legacyConstruction: boolean): AreaSequence<T> {
  while (true) {
    const step = cursor.step();
    if (step.kind === 'done') return;
    if (step.kind === 'value') yield step;
    else if (!(yield legacyConstruction ? AREA_CONSTRUCTION : AREA_INSPECTION)) return;
  }
}
export function areaPolygonFans(cycle: Cycle): AreaSequence<readonly Triple[]> {
  return combinator(polygonFansCursor(cycle), true);
}
export function areaPolygonChords(cycle: Cycle): AreaSequence<PolygonChordPartition> {
  return combinator(polygonChordPartitionsCursor(cycle), false);
}
