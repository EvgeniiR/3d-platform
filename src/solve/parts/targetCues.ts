/** Requested body accents follow ordered semantic operands independently of discovery and formatting. */
import type { Cue } from '../types';
import { samePartBody, type PartQuestion } from './types';

export function partTargetCues(question: PartQuestion): Cue[] {
  if (question.kind !== 'solid-volume-ratio') return [{ kind: 'body', id: question.body.id, color: 'result' }];
  return samePartBody(question.numerator, question.denominator)
    ? [{ kind: 'body', id: question.numerator.id, color: 'result' }]
    : [
        { kind: 'body', id: question.numerator.id, color: 'a' },
        { kind: 'body', id: question.denominator.id, color: 'b' },
      ];
}
