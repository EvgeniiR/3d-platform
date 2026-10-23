import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import { appLocale, type AppLocale } from '../i18n/locale';
import type { ClassVariant } from '../tasks/classVariants';
import type { PresentedVariant, VariantAnswer } from './classVariantsProtocol';

// Public, locale-bound answers only. The worker's structured clone preserves the
// task reference shared by a result and its presentation envelope.
const answers = new WeakMap<ClassVariant['task'], { locale: AppLocale; selection: string; answer: VariantAnswer }>();
export function retainVariantAnswers(presented: readonly PresentedVariant[], locale: AppLocale = appLocale()): void {
  for (const { variant, answer } of presented)
    answers.set(variant.task, { locale, selection: variant.argument ? argumentSelectionKey(variant.argument) : 'legacy', answer });
}
export function preparedVariantAnswer(variant: ClassVariant): VariantAnswer {
  const prepared = answers.get(variant.task);
  return prepared?.locale === appLocale() && prepared.selection === (variant.argument ? argumentSelectionKey(variant.argument) : 'legacy')
    ? prepared.answer
    : null;
}
