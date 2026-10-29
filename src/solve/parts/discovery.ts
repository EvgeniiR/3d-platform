/** Selected-body target roles are independent of theorem discovery and prepared plans. */
import type { ClaimPattern } from '../claim/types';
import type { PartConfiguration, PartQuestion } from './types';
/** A durable root names the requested mathematics and body, never its discovery route. */
export function partGoalPattern(question: PartQuestion, configuration: PartConfiguration): ClaimPattern {
  if (question.kind === 'solid-volume') return { kind: 'polyhedron-volume-sq', vertices: question.body.vertices };
  if (question.kind === 'solid-volume-ratio')
    return { kind: 'volume-ratio', numerator: question.numerator.vertices, denominator: question.denominator.vertices };
  if (question.kind === 'solid-surface-area') return { kind: 'solid-surface-area', vertices: question.body.vertices };
  if (question.named.family === 'regular-tetrahedron')
    return { kind: 'polyhedron-kind', vertices: question.body.vertices, value: 'regular-tetrahedron' };
  if (configuration.family !== 'selected-shape') throw Error('Missing authenticated selected shape');
  const shape = configuration.shapes.find((shape) => shape.family === question.named.family && shape.base.length === question.named.n);
  if (!shape) throw Error('Missing requested selected-body role');
  return shape.family === 'prism'
    ? { kind: 'prism-body', base: shape.base, top: shape.top }
    : { kind: 'pyramid-body', base: shape.base, apex: shape.apex };
}
