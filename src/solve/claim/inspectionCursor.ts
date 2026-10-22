/** Explicit inspection boundaries shared by legacy eager enumeration and cooperative cursors. */
export type InspectionStep<T> = { readonly kind: 'inspected' } | { readonly kind: 'value'; readonly value: T } | { readonly kind: 'done' };
export interface InspectionCursor<T> {
  step(): InspectionStep<T>;
}
export type InspectionSequence<T> = Generator<Exclude<InspectionStep<T>, { readonly kind: 'done' }>, void, void>;
export const INSPECTED = Object.freeze({ kind: 'inspected' as const });
const DONE = Object.freeze({ kind: 'done' as const });

/** The sequence itself must yield at every elementary loop inspection, including rejected choices. */
export function inspectionCursor<T>(sequence: InspectionSequence<T>): InspectionCursor<T> {
  let done = false;
  return {
    step() {
      if (done) return DONE;
      const next = sequence.next();
      if (next.done) {
        done = true;
        return DONE;
      }
      return next.value;
    },
  };
}

/** False is the legacy terminal stop; it is never used to suspend a cooperative cursor. */
export function* drainInspectionCursor<T>(cursor: InspectionCursor<T>, spend: () => boolean): Iterable<T> {
  while (true) {
    const step = cursor.step();
    if (step.kind === 'done') return;
    if (step.kind === 'inspected') {
      if (!spend()) return;
    } else yield step.value;
  }
}

/** Delegate nested explicit cursors without hiding any inspection boundary. */
export function* inspectionSteps<T>(cursor: InspectionCursor<T>): InspectionSequence<T> {
  while (true) {
    const step = cursor.step();
    if (step.kind === 'done') return;
    yield step;
  }
}
