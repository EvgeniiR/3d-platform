/** Scale finishing changes only independently checked dimensional labels in semantic steps. */
import { expect } from 'vitest';
import type { MeasureScale } from '../math/dimension';
import { radIsReadable, rootValue } from '../math/format';
import { vLenSq, vSub } from '../math/vec3';
import { segmentLength } from '../model/measures';
import type { Cue } from './types';

type Phase = 'raw' | MeasureScale;
type DrawingStep = { cues: readonly Cue[] };

function checkedLabels(steps: readonly DrawingStep[], phase: Phase) {
  return steps.map((step) => ({
    ...step,
    cues: step.cues.map((cue) => {
      if ((cue.kind !== 'segment' && cue.kind !== 'vector') || !cue.measurementName) return cue;
      if (phase === 'raw') {
        expect(cue.label).toBe(cue.measurementName);
        expect(cue.labelKind).toBe('measurement');
      } else {
        const root = rootValue(vLenSq(vSub(cue.to, cue.from))).exact;
        const length = root && radIsReadable(root) ? segmentLength(cue.from, cue.to, phase, 'exact') : null;
        expect(cue.label).toBe(length ? `${cue.measurementName} = ${length}` : cue.measurementName);
        expect(cue.labelKind).toBe(length ? 'measurement' : undefined);
      }
      // Geometry, disclosure metadata, names and every other cue/step field still compare exactly.
      return { ...cue, label: cue.measurementName, labelKind: 'measurement' as const };
    }),
  }));
}

export function expectMeasurementStepsEqual(
  actual: readonly DrawingStep[],
  actualPhase: Phase,
  expected: readonly DrawingStep[],
  expectedPhase: Phase,
): void {
  expect(checkedLabels(actual, actualPhase)).toEqual(checkedLabels(expected, expectedPhase));
}
