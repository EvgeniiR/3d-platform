import { solveVariant, variantGivens, variantStatementParts, type ClassVariant } from '../../tasks/classVariants';
import type { SheetEntry } from '../ClassVariantSheets';
import { sceneFigureProjection } from '../TaskFigurePreview';

/** What a card and the key show of a variant. Solving costs up to a tenth of a second a method, so it is done once per built task. */
type Resolved = Omit<SheetEntry, 'variant'>;
const resolvedByTask = new WeakMap<object, Resolved>();

export function resolveVariant(variant: ClassVariant): Resolved {
  let resolved = resolvedByTask.get(variant.task);
  if (!resolved) {
    resolved = {
      parts: variantStatementParts(variant),
      drawing: sceneFigureProjection(variant.task.scene),
      givens: variantGivens(variant),
      answer: solveVariant(variant),
    };
    resolvedByTask.set(variant.task, resolved);
  }
  return resolved;
}
