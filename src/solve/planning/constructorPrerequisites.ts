/** Open declaration properties; original construction rules authenticate every proposed application. */
import { factShape } from '../claim/factShape';
import { claimPoints } from '../claim/truth';
import { definitionDeclarations, CONSTRUCTOR_DECLARATION_RULES } from '../definitions/declarations';
import { definitionExistence } from '../rules/definitionExistence';
import type { BackwardObligation, BackwardView } from '../claim/types';

export const CONSTRUCTOR_PREREQUISITE_RULES = CONSTRUCTOR_DECLARATION_RULES;
export function* constructorPrerequisites(view: BackwardView): Iterable<BackwardObligation> {
  for (const point of new Set(claimPoints(view.snapshot, view.goal))) {
    if (!view.spend()) return;
    for (const declaration of definitionDeclarations(view.snapshot, point)) {
      if (!view.spend()) return;
      if (!declaration.outputs.some((output) => factShape(output) === factShape(view.goal))) continue;
      for (const existence of definitionExistence(view.snapshot, declaration.existenceParents, view.spend)) {
        const premises = [
          ...new Map([...declaration.prerequisites, ...existence].map((pattern) => [factShape(pattern), pattern])).values(),
        ];
        yield { binding: declaration.binding, premises, conditions: [] };
      }
    }
  }
}
