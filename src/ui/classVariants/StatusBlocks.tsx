import type { ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import { classVariantsRefusalText, MIN_VARIANTS, variantsCountText, variantsFewReasonText } from '../../tasks/classVariants';
import { Button, Callout } from '../atoms';
import type { ClassVariantDialog } from './useClassVariantDialog';

/** What the dialog says about the list: the note on typed numbers, the search progress, the check, a stale set, the count found, a refusal. */
export function StatusBlocks({ dialog, stored }: { dialog: ClassVariantDialog; stored: boolean }): ReactNode {
  const { manualNumbers, progress, again, status, stale, entries, found, gap, search, settings, stopSearch } = dialog;
  const progressText = progress ? tr('Подбираем варианты: найдено {{0}} из {{1}}', [progress.accepted, progress.target]) : '';

  const summary = (() => {
    if (!entries) return null;
    if (found < MIN_VARIANTS) {
      return (
        <Callout kind="warning" live="polite">
          {tr('Найдено вариантов: {{0}}. Добавьте свои, чтобы набралось хотя бы два.', [found])}
          {!stored && search.phase === 'few' ? <> {classVariantsRefusalText('too-few')}</> : null}
        </Callout>
      );
    }
    if (gap === 0)
      return (
        <Callout kind="success" live="polite">
          {variantsCountText(found, settings.count)}
        </Callout>
      );
    return (
      <Callout kind="info" live="polite">
        {variantsCountText(found, settings.count)} {variantsFewReasonText()}
        {settings.repeat ? <> {tr('Повторяющихся карточек: {{0}}.', [gap])}</> : null}
      </Callout>
    );
  })();

  return (
    <>
      {manualNumbers ? (
        <div className="class-variants__notice">
          <Callout kind="warning">
            {tr('В условии есть числа, набранные вручную: в вариантах они не меняются. Проверьте карточки.')}
          </Callout>
        </div>
      ) : null}

      {progress ? (
        <div className="class-variants__status">
          <div
            className="class-variants__progress"
            role="progressbar"
            aria-label={progressText}
            aria-valuemin={0}
            aria-valuemax={progress.target}
            aria-valuenow={progress.accepted}
            aria-valuetext={progressText}
          >
            <span
              className="class-variants__progress-bar"
              style={{ width: `${Math.round((100 * progress.accepted) / Math.max(1, progress.target))}%` }}
            />
          </div>
          <p aria-live="polite">{progressText}</p>
          {!again && progress.accepted >= MIN_VARIANTS ? <Button onClick={stopSearch}>{tr('Остановить и взять найденные')}</Button> : null}
        </div>
      ) : null}

      {stored && status?.kind === 'checking' ? (
        <div className="class-variants__status">
          <p aria-live="polite">{tr('Проверяем сохранённый набор…')}</p>
        </div>
      ) : null}
      {stale ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">
            {tr(
              'Задача изменилась с тех пор, как был подобран этот набор: условие, размеры или вопрос уже другие. Сохранённый набор напечатать нельзя: его карточки и ответы относились бы к прежней задаче. Подберите варианты заново.',
            )}
          </Callout>
        </div>
      ) : null}
      {entries ? <div className="class-variants__status">{summary}</div> : null}
      {!stored && search.phase === 'refused' ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">
            {classVariantsRefusalText(search.code)}
          </Callout>
        </div>
      ) : null}
      {!stored && search.phase === 'few' && found === 0 ? (
        <div className="class-variants__status">
          <Callout kind="warning" live="polite">
            {classVariantsRefusalText('too-few')}
          </Callout>
        </div>
      ) : null}
    </>
  );
}
