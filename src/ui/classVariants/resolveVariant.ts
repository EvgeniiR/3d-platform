import { argumentSelectionKey } from '../../solve/argumentSelection/codec';
import { variantGivens, variantStatementParts, type ClassVariant } from '../../tasks/classVariants';
import { appLocale } from '../../i18n/locale';
import { preparedVariantAnswer } from '../../app/classVariantsPresentation';
import type { SheetEntry } from '../ClassVariantSheets';
import { sceneFigureProjection } from '../TaskFigurePreview';

/** The card and answer key share rendering of an already checked, locale-bound worker answer. */
type Resolved = Omit<SheetEntry, 'variant'>;
const resolvedByTask = new WeakMap<object, { locale: ReturnType<typeof appLocale>; selection: string; value: Resolved }>();

export function resolveVariant(variant: ClassVariant): Resolved {
  const held = resolvedByTask.get(variant.task);
  const selection = variant.argument ? argumentSelectionKey(variant.argument) : 'legacy';
  let resolved = held?.locale === appLocale() && held.selection === selection ? held.value : undefined;
  if (!resolved) {
    resolved = {
      parts: variantStatementParts(variant),
      drawing: sceneFigureProjection(variant.task.scene),
      givens: variantGivens(variant),
      answer: preparedVariantAnswer(variant),
    };
    resolvedByTask.set(variant.task, { locale: appLocale(), selection, value: resolved });
  }
  return resolved;
}
