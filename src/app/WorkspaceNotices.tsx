/** What the workspace says about the state of storage and the document, above the board. */

import type { ReactNode } from 'react';
import { tr } from '../i18n/messages';
import { Button } from '../ui/atoms';
import { SiteUpdateNotice } from '../ui/SiteUpdateNotice';
import { unreadableDraftTitle } from '../ui/TasksModal';
import { downloadRawJson } from './persist';
import type { AppState } from './store';
import type { DocumentSession } from './useDocumentSession';

export function WorkspaceNotices({
  session,
  state,
  practice,
  departureFailed,
  openRecovery,
  solutionProgressNotice,
}: {
  session: DocumentSession;
  state: AppState;
  practice: boolean;
  departureFailed: boolean;
  /** Opens My problems at Recent replacements. */
  openRecovery: () => void;
  solutionProgressNotice?: string | null;
}): ReactNode {
  const {
    publicationSource,
    openPublicationPreview,
    incompatibleDraft,
    dismissIncompatibleDraft,
    cleanStartBoard,
    dismissCleanStartBoard,
    cloudDraftOffer,
    dismissCloudDraftOffer,
    restoreFromRecovery,
    workStored,
    saveStatus,
    quotaWarning,
  } = session;
  return (
    <>
      {solutionProgressNotice && !practice ? (
        <div className="storage-warning" role="status" aria-live="polite" data-testid="solution-progress-notice">
          {solutionProgressNotice}
        </div>
      ) : null}
      {publicationSource?.documentId === state.documentId ? (
        <div className="catalog-source" role="status">
          {tr('Открыта копия задачи «{{0}}». Автор: {{1}}.', [
            publicationSource.detail.title,
            publicationSource.detail.authorName ?? tr('не указан'),
          ])}
          <Button variant="ghost" onClick={() => void openPublicationPreview(publicationSource.detail.publicationId)}>
            {tr('Публикация и обсуждение')}
          </Button>
        </div>
      ) : null}

      {/*
        The badge at the top speaks about the workspace: a file opened, a scene saved, a
        name taken. A message about a construction that vanished does not come here — its
        place is under the drawing, beside the loss, and so is its «Отменить» button.
      */}
      {state.message && !state.message.undo ? (
        <div className="toast" role="status" aria-live="polite">
          {state.message.text}
        </div>
      ) : null}
      {incompatibleDraft ? (
        <div className="storage-warning storage-warning--actions" role="status" aria-live="polite">
          <span className="storage-warning__text">
            {tr(
              'Черновик записан более новой версией площадки и здесь не открывается. Он отложен — заберите его файлом. Позже он ждёт в «Библиотеке» → «Мои задачи» → «Файлы для восстановления».',
            )}
          </span>
          <span className="storage-warning__actions">
            <Button onClick={() => downloadRawJson(incompatibleDraft.payload, unreadableDraftTitle(incompatibleDraft))}>
              {tr('Выгрузить файл')}
            </Button>
            <Button variant="ghost" onClick={dismissIncompatibleDraft}>
              {tr('Скрыть')}
            </Button>
          </span>
        </div>
      ) : null}
      {cleanStartBoard === state.documentId ? (
        <div className="storage-warning storage-warning--actions storage-warning--note" role="status" aria-live="polite">
          <span className="storage-warning__text">
            {tr(
              'Доска открыта чистой. Прежняя работа сохранена в «Библиотека» → «Мои задачи» → «Недавние замены», оттуда её можно открыть.',
            )}
          </span>
          <span className="storage-warning__actions">
            <Button onClick={openRecovery}>{tr('Открыть «Недавние замены»')}</Button>
            <Button variant="ghost" onClick={dismissCleanStartBoard}>
              {tr('Скрыть')}
            </Button>
          </span>
        </div>
      ) : null}
      {cloudDraftOffer ? (
        <div className="storage-warning storage-warning--actions storage-warning--note" role="status" aria-live="polite">
          <span className="storage-warning__text">
            {tr(
              'Черновик изменён на другом устройстве. Открытая работа осталась на месте, а другая версия сохранена в «Библиотека» → «Мои задачи» → «Недавние замены».',
            )}
          </span>
          <span className="storage-warning__actions">
            <Button variant="primary" onClick={() => restoreFromRecovery(cloudDraftOffer.payload, true)}>
              {tr('Открыть другую версию')}
            </Button>
            <Button variant="ghost" onClick={dismissCloudDraftOffer}>
              {tr('Скрыть')}
            </Button>
          </span>
        </div>
      ) : null}
      {!practice ? <SiteUpdateNotice canReload={workStored} storageUnavailable={saveStatus === 'unavailable'} /> : null}
      {departureFailed ? (
        <div className="storage-warning" role="alert">
          {tr(
            'Не удалось сохранить работу перед сменой аккаунта. Вернитесь в прежний аккаунт (или выйдите из аккаунта, если работали без входа), чтобы скачать её как файл.',
          )}
        </div>
      ) : null}
      {quotaWarning ? (
        <div className="storage-warning" role="status" aria-live="polite">
          {tr('Хранилище заполнено примерно на 80%. Экспортируйте важные задачи.')}
        </div>
      ) : null}
    </>
  );
}
