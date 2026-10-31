import { argumentSelectionKey } from '../solve/argumentSelection/codec';
import type { PinnedClassVariant, ClassVariantsPreservation } from './document';
import type { VariantDocumentResult } from './classVariantDocument';
import type { AppLocale } from '../i18n/locale';
import type {
  ClassVariant,
  ClassVariantCheckFailure,
  ClassVariantsProgress,
  ClassVariantsResult,
  ClassVariantsTask,
  NextClassVariantsResult,
  TeacherVariantCheck,
  TeacherVariantWarning,
} from '../tasks/classVariants';

export type VariantAnswer = Pick<ClassVariant, 'answerTex' | 'answerText' | 'answerDefinitions'> | null;
export interface PresentedVariant {
  variant: ClassVariant;
  answer: VariantAnswer;
}
export type VariantCheck = { ok: true; variant: ClassVariant } | ClassVariantCheckFailure;
export type VariantOperation =
  | { kind: 'generate'; count: number }
  | { kind: 'next'; count: number; setSize: number; exclude: readonly Record<string, string>[] }
  | { kind: 'validate'; variants: readonly PinnedClassVariant[] }
  | { kind: 'open'; variant: PinnedClassVariant }
  | { kind: 'teacher'; params: Record<string, string>; existing: readonly Record<string, string>[]; known: readonly ClassVariant[] }
  | { kind: 'warnings'; indexes: readonly number[]; entries: readonly { variant: ClassVariant; source: 'generated' | 'teacher' }[] };
export interface VariantResults {
  generate: ClassVariantsResult;
  next: NextClassVariantsResult;
  validate: VariantCheck[];
  open: VariantDocumentResult | import('../tasks/classVariants').ClassVariantCheckFailure;
  teacher: TeacherVariantCheck;
  warnings: { index: number; warnings: TeacherVariantWarning[] }[];
}
export interface ClassVariantsCommand {
  id: number;
  taskToken: number;
  selectionKey: string;
  locale: AppLocale;
  task: ClassVariantsTask;
  operation: VariantOperation;
}
export type ClassVariantsResponse = Pick<ClassVariantsCommand, 'id' | 'taskToken' | 'selectionKey' | 'locale'> & {
  readonly work?: import('../tasks/classVariants').VariantArgumentWork;
} & (
    | {
        type: 'progress';
        progress: ClassVariantsProgress;
        stats: ClassVariantsResult['stats'];
        variants?: ClassVariant[];
        preservation?: ClassVariantsPreservation;
        presented: PresentedVariant[];
      }
    | { type: 'checked'; index: number; checked: VariantCheck; presented: PresentedVariant[] }
    | { type: 'result'; kind: VariantOperation['kind']; result: VariantResults[keyof VariantResults]; presented: PresentedVariant[] }
    | { type: 'error'; error: string }
  );

/** Exact selector and document epoch join the existing numeric task token and locale guards. */
export function classVariantsSelectionKey(task: ClassVariantsTask): string {
  return JSON.stringify([
    task.documentToken ?? null,
    task.argument ? argumentSelectionKey(task.argument) : null,
    task.preservation ? [task.preservation.profile, argumentSelectionKey(task.preservation.original)] : null,
    Boolean(task.unsupportedSelection),
    Boolean(task.legacyVariants),
  ]);
}
