import { classVariantsSelectionKey } from './classVariantsProtocol';
import { createVariantDocument } from './classVariantDocument';
import {
  generateClassVariants,
  createClassVariantCommand,
  classVariantCommandWork,
  openClassVariant,
  nextClassVariants,
  classVariantFromParams,
  checkTeacherVariant,
  solveVariant,
  type ClassVariant,
} from '../tasks/classVariants';
import type { ClassVariantsCommand, ClassVariantsResponse, PresentedVariant, VariantAnswer, VariantCheck } from './classVariantsProtocol';

/** One immutable original and one operation own every selected-primary reconstruction in this command. */
export async function executeClassVariantsCommand(command: ClassVariantsCommand, publish: (response: ClassVariantsResponse) => void) {
  const { id, taskToken, selectionKey, locale, operation } = command;
  if (selectionKey !== classVariantsSelectionKey(command.task)) throw Error('Stale class variant selection');
  const task =
    operation.kind === 'generate'
      ? { ...command.task, preservation: undefined, legacyVariants: undefined }
      : operation.kind === 'open' && !operation.variant.argument && !command.task.preservation
        ? { ...command.task, argument: undefined, unsupportedSelection: undefined, legacyVariants: true as const }
        : command.task;
  const context = createClassVariantCommand(task);
  const header = { id, taskToken, selectionKey, locale };
  const respond = (response: ClassVariantsResponse) => publish({ ...response, work: classVariantCommandWork(context) });
  const answers = new WeakMap<ClassVariant['task'], VariantAnswer>();
  const present = (variants: readonly ClassVariant[]): PresentedVariant[] =>
    variants.map((variant) => {
      if (!answers.has(variant.task))
        answers.set(
          variant.task,
          variant.argument
            ? {
                answerTex: variant.answerTex,
                ...(variant.answerText !== undefined ? { answerText: variant.answerText } : {}),
                ...(variant.answerDefinitions ? { answerDefinitions: variant.answerDefinitions } : {}),
              }
            : solveVariant(variant),
        );
      return { variant, answer: answers.get(variant.task)! };
    });
  let previous: readonly ClassVariant[] = [];
  const onCheckpoint: NonNullable<Parameters<typeof generateClassVariants>[1]['onCheckpoint']> = ({
    variants,
    tried,
    stats,
    target,
    preservation,
  }) => {
    const changed =
      variants.length !== previous.length ||
      variants.some((variant, i) => variant.task !== previous[i]?.task || variant.number !== previous[i]?.number);
    const presented = changed ? present(variants) : [];
    previous = variants;
    respond({
      ...header,
      type: 'progress',
      progress: { accepted: variants.length, tried, target },
      stats,
      ...(changed ? { variants: [...variants] } : {}),
      ...(preservation ? { preservation } : {}),
      presented,
    });
  };
  if (operation.kind === 'generate' || operation.kind === 'next') {
    const result =
      operation.kind === 'generate'
        ? await generateClassVariants(task, { count: operation.count, onCheckpoint, command: context })
        : await nextClassVariants(task, {
            count: operation.count,
            setSize: operation.setSize,
            exclude: operation.exclude,
            onCheckpoint,
            command: context,
          });
    respond({ ...header, type: 'result', kind: operation.kind, result, presented: present(result.variants ?? []) });
  } else if (operation.kind === 'validate') {
    const result: VariantCheck[] = [];
    for (const [index, stored] of operation.variants.entries()) {
      const checked: VariantCheck =
        (task.preservation && !stored.argument) || (task.legacyVariants && stored.argument)
          ? { ok: false, code: 'no-variants', reason: 'argument-invalid' }
          : classVariantFromParams(task, stored.params, { command: context, argument: stored.argument });
      result.push(checked);
      respond({ ...header, type: 'checked', index, checked, presented: checked.ok ? present([checked.variant]) : [] });
      if (!checked.ok) break;
    }
    respond({ ...header, type: 'result', kind: operation.kind, result, presented: [] });
  } else if (operation.kind === 'open') {
    const opened = openClassVariant(task, operation.variant.params, operation.variant.argument, context);
    const result = opened.ok ? createVariantDocument(opened.task, opened.publication) : opened;
    respond({ ...header, type: 'result', kind: operation.kind, result, presented: [] });
  } else if (operation.kind === 'teacher') {
    const result = checkTeacherVariant(task, operation.params, operation.existing, operation.known, { command: context });
    respond({ ...header, type: 'result', kind: operation.kind, result, presented: result.ok ? present([result.variant]) : [] });
  } else {
    const result = operation.indexes.flatMap((index) => {
      const entry = operation.entries[index];
      if (entry.source !== 'teacher') return [];
      const others = operation.entries.filter((_, at) => at !== index).map((other) => other.variant);
      const checked = checkTeacherVariant(
        task,
        entry.variant.params,
        others.map((other) => other.params),
        others,
        { command: context },
      );
      return [{ index, warnings: checked.ok ? checked.warnings : [] }];
    });
    respond({ ...header, type: 'result', kind: operation.kind, result, presented: [] });
  }
}
