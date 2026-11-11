import type { ReactNode } from 'react';
import { tr } from '../../i18n/messages';
import { classVariantsRefusalText, variantsCountText } from '../../tasks/classVariants';
import { Button, Callout } from '../atoms';
import type { ClassVariantDialog } from './useClassVariantDialog';

/** What the dialog says about the list: the note on typed numbers, the search progress, the check, a stale set, the count found, a refusal. */
export function StatusBlocks({ dialog, stored }: { dialog: ClassVariantDialog; stored: boolean }): ReactNode {
  const { manualNumbers, progress, again, status, stale, entries, found, gap, search, settings, stopSearch } = dialog;
  const progressText = progress ? tr('Подбираем варианты: найдено {{0}} из {{1}}', [progress.accepted, progress.target]) : '';

  const summary = (() => {
    if (!entries) return null;
    if (gap === 0)
      return (
        <Callout kind="success" live="polite">
          {variantsCountText(found, settings.count)}
        </Callout>
      );
    return (
      <Callout kind="info" live="polite">
        {found === 0
          ? tr('Поиск не нашёл подходящих вариантов. Это не означает, что их нет. Добавьте свои числа или повторите поиск.')
          : tr('Найдено {{0}} из {{1}}. Можно оставить найденные, добавить свои или повторить найденные на свободных карточках.', [
              found,
              settings.count,
            ])}
        {found === 1 && !settings.repeat ? (
          <> {tr('Для печати нужны хотя бы две карточки: добавьте свой вариант или повторите найденный.')}</>
        ) : null}
        {settings.repeat ? <> {tr('Повторяющихся карточек: {{0}}.', [gap])}</> : null}
      </Callout>
    );
  })();

  return (
    <>
      {dialog.openError ? (
        <Callout kind="error" live="polite">
          {dialog.openError}
        </Callout>
      ) : null}
      {stored && entries?.length && !entries[0].variant.argument ? (
        <Callout kind="info">{tr('Подберите набор заново, чтобы открывать варианты с сохранённым ходом решения.')}</Callout>
      ) : null}
      {(search.phase === 'done' || search.phase === 'few') && search.argumentMisses ? (
        <Callout kind="warning">
          {tr(
            'Наборов размеров, для которых выбранный ход решения не удалось подтвердить: {{0}}; эти числа пропущены. Это не означает, что задача не имеет другого решения.',
            [search.argumentMisses],
          )}
        </Callout>
      ) : null}
      {(search.phase === 'done' || search.phase === 'few') && search.limit ? (
        <Callout kind="warning" live="polite">
          {classVariantsRefusalText(search.limit)}
        </Callout>
      ) : null}
      {dialog.workerError ? (
        <Callout kind="error" live="polite">
          <p>{tr('Не удалось проверить варианты. Повторите попытку.')}</p>
          <Button onClick={dialog.retryWorker}>{tr('Повторить')}</Button>
        </Callout>
      ) : dialog.warningsPending ? (
        <p aria-live="polite">{tr('Проверяем замечания к вариантам…')}</p>
      ) : null}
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
          {!again && progress.accepted > 0 ? <Button onClick={stopSearch}>{tr('Остановить и взять найденные')}</Button> : null}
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
    </>
  );
}
