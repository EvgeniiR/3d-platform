/** The windows of the document session: replacing work, saving, sharing, publications and the account. */

import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { tr } from '../i18n/messages';
import type { AuthState } from '../auth/useAuth';
import { Button } from '../ui/atoms';
import { PublicationPreviewModal, PublishCatalogModal } from '../ui/Catalog';
import {
  DelayedBusyModal,
  DeleteSceneModal,
  ExportModal,
  IncomingShareStatusModal,
  ImportCollisionModal,
  ImportArchiveModal,
  Modal,
  ReplaceDocumentModal,
  SaveSceneModal,
  ShareModal,
} from '../ui/Modals';
import { AccountModal, PasswordResetModal, RegistrationConfirmModal } from '../ui/Account';
import { initialTasksView, unreadableDraftTitle, type TasksViewState } from '../ui/TasksModal';
import type { CatalogBackend } from './catalog';
import { documentDisplayTitle } from './displayTitle';
import { downloadJson } from './persist';
import { canPublishOnline } from './share';
import { toDocumentState, type Action, type AppState } from './store';
import type { DocumentSession, PersistenceModal } from './useDocumentSession';

/** Tokens and marks the address carried into this visit; the workspace reads them once at start. */
export interface AddressVisit {
  resetToken: string | null;
  confirmToken: string | null;
  authOutcome: string | null;
  clearResetToken: () => void;
  clearConfirmToken: () => void;
  clearAuthOutcome: () => void;
}

export function DocumentDialogs({
  session,
  state,
  dispatch,
  auth,
  catalog,
  persistenceModal,
  setPersistenceModal,
  setTasksView,
  visit,
}: {
  session: DocumentSession;
  state: AppState;
  dispatch: (action: Action) => void;
  auth: AuthState;
  catalog: CatalogBackend | null;
  persistenceModal: PersistenceModal;
  setPersistenceModal: Dispatch<SetStateAction<PersistenceModal>>;
  setTasksView: Dispatch<SetStateAction<TasksViewState | undefined>>;
  visit: AddressVisit;
}): ReactNode {
  const {
    cloud,
    incomingShareState,
    replacementBusy,
    retryIncomingShare,
    finishIncomingShare,
    pendingDocument,
    setPendingDocument,
    applyPublication,
    acceptIncomingShare,
    replaceDocument,
    deleteStoredScene,
    findTitleConflict,
    saveFromDialog,
    importArchive,
    openImportedCopy,
    replaceImportedScene,
    exportArchive,
    publicationPreview,
    signInFromPublicationPreview,
    requestPublication,
    closePublicationPreview,
    openPublicationPreview,
    createShareLink,
    listRejectedOperations,
    retryRejectedOperation,
  } = session;
  const shareStatus = incomingShareState.kind === 'idle' || incomingShareState.kind === 'ready' ? null : incomingShareState;
  const onlineShareAvailable = canPublishOnline(cloud.publishShare !== null, cloud.online);
  const onlineShareUnavailableReason = onlineShareAvailable
    ? null
    : !cloud.available
      ? tr('в этой сборке нет облака; нужна веб-версия с входом в аккаунт')
      : auth.status !== 'signed-in'
        ? tr('войдите в аккаунт')
        : !cloud.online
          ? tr('нет сети')
          : tr('публикация задач сейчас недоступна');
  const { resetToken, confirmToken, authOutcome } = visit;
  return (
    <>
      {shareStatus && !replacementBusy ? (
        <IncomingShareStatusModal
          state={shareStatus}
          onRetry={() => retryIncomingShare(shareStatus)}
          onClear={() => finishIncomingShare()}
        />
      ) : null}
      {pendingDocument && !replacementBusy ? (
        <ReplaceDocumentModal
          kind={pendingDocument.kind}
          incomingTitle={pendingDocument.incomingTitle}
          currentTitle={pendingDocument.currentTitle}
          onConfirm={() => {
            if (pendingDocument.publication) {
              void applyPublication(pendingDocument.publication, true);
            } else if (pendingDocument.kind === 'share') {
              void acceptIncomingShare(
                pendingDocument.document,
                pendingDocument.incomingTitle ?? documentDisplayTitle(pendingDocument.document),
                true,
              );
            } else void replaceDocument(pendingDocument.document, pendingDocument.named, true, pendingDocument.onCommitted);
          }}
          onClose={() => {
            if (pendingDocument.kind === 'share') finishIncomingShare();
            else setPendingDocument(null);
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'delete' ? (
        <DeleteSceneModal
          title={persistenceModal.unreadable ? unreadableDraftTitle(persistenceModal.scene) : persistenceModal.scene.title}
          unreadable={persistenceModal.unreadable}
          onConfirm={() => {
            deleteStoredScene(persistenceModal.scene, Boolean(persistenceModal.unreadable)).catch((error: unknown) => {
              dispatch({ type: 'set-message', message: error instanceof Error ? error.message : tr('Не удалось удалить задачу') });
            });
          }}
          onClose={() => setPersistenceModal({ kind: 'scenes' })}
        />
      ) : null}
      {persistenceModal?.kind === 'import-archive' ? (
        <ImportArchiveModal
          archive={persistenceModal.archive}
          details={persistenceModal.details}
          onImport={() => importArchive(persistenceModal.archive)}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {persistenceModal?.kind === 'import-file' ? (
        <ImportCollisionModal
          title={persistenceModal.existing.title || documentDisplayTitle(persistenceModal.document)}
          confirmReplace={persistenceModal.confirmReplace}
          onOpenCopy={() => openImportedCopy(persistenceModal.document)}
          onAskReplace={() => setPersistenceModal({ ...persistenceModal, confirmReplace: true })}
          onReplace={() => replaceImportedScene(persistenceModal.document, persistenceModal.existing)}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {persistenceModal?.kind === 'save' ? (
        <SaveSceneModal
          key={persistenceModal.request.document.documentId}
          initialTitle={persistenceModal.request.initialTitle}
          documentId={persistenceModal.request.document.documentId}
          copy={persistenceModal.request.copy}
          rename={persistenceModal.request.mode === 'rename'}
          allowOverwrite={persistenceModal.request.mode === 'save' && persistenceModal.request.expectedRevision === null}
          onFindConflict={findTitleConflict}
          onSave={(title, overwrite) => saveFromDialog(persistenceModal.request, title, overwrite)}
          onClose={() => setPersistenceModal(persistenceModal.request.returnToScenes ? { kind: 'scenes' } : null)}
        />
      ) : null}
      {persistenceModal?.kind === 'export' ? (
        <ExportModal
          onCurrent={() => downloadJson(toDocumentState(state), documentDisplayTitle(state))}
          onAll={exportArchive}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {publicationPreview && !replacementBusy ? (
        publicationPreview.detail ? (
          <PublicationPreviewModal
            publication={publicationPreview.detail}
            openError={publicationPreview.error}
            catalog={catalog}
            signedIn={auth.status === 'signed-in'}
            online={cloud.online}
            onSignIn={() => signInFromPublicationPreview(publicationPreview.id)}
            onOpen={() => requestPublication(publicationPreview.detail!)}
            onClose={closePublicationPreview}
          />
        ) : (
          <Modal title={tr('Задача из задачника')} onClose={closePublicationPreview}>
            <p role={publicationPreview.error ? 'alert' : 'status'}>{publicationPreview.error ?? tr('Загружаем публикацию…')}</p>
            {!publicationPreview.loading && catalog ? (
              <Button onClick={() => void openPublicationPreview(publicationPreview.id)}>{tr('Повторить')}</Button>
            ) : null}
          </Modal>
        )
      ) : null}
      {replacementBusy ? (
        <DelayedBusyModal title={tr('Открываем задачу')}>
          <p role="status">{tr('Сохраняем текущую работу и открываем выбранную задачу…')}</p>
        </DelayedBusyModal>
      ) : null}
      {persistenceModal?.kind === 'publish' && catalog ? (
        <PublishCatalogModal
          document={persistenceModal.document}
          catalog={catalog}
          onClose={() => setPersistenceModal({ kind: 'scenes' })}
          onPublished={() => {
            setTasksView({ ...initialTasksView(true), section: 'publications' });
            setPersistenceModal({ kind: 'scenes' });
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'share' ? (
        <ShareModal
          title={documentDisplayTitle(state)}
          onlineAvailable={onlineShareAvailable}
          onlineUnavailableReason={onlineShareUnavailableReason}
          onCreate={createShareLink}
          onExport={() => downloadJson(toDocumentState(state), documentDisplayTitle(state))}
          onClose={() => setPersistenceModal(null)}
        />
      ) : null}
      {/* The link from the recovery email: the window opens by itself, with no press at all. */}
      {resetToken ? (
        <PasswordResetModal
          token={resetToken}
          onClose={() => {
            visit.clearResetToken();
            // The token leaves the address: it is one-time, and there is no need to leave it
            // in the browser history and in bookmarks.
            history.replaceState(null, '', `${location.pathname}${location.search}`);
          }}
        />
      ) : null}
      {/* The link from the registration letter: confirms the address at once, with no press. */}
      {confirmToken ? (
        <RegistrationConfirmModal
          token={confirmToken}
          onClose={() => {
            visit.clearConfirmToken();
            // Spent or useless: either way it does not belong in history and bookmarks.
            history.replaceState(null, '', `${location.pathname}${location.search}`);
          }}
        />
      ) : null}
      {persistenceModal?.kind === 'account' ? (
        <AccountModal
          auth={cloud.auth}
          catalog={catalog}
          onPublications={() => {
            setTasksView({ ...initialTasksView(true), section: 'publications' });
            setPersistenceModal({ kind: 'scenes' });
          }}
          notice={authOutcome}
          cloudStatus={cloud.status}
          online={cloud.online}
          onSync={cloud.refresh}
          listPublishedShares={cloud.listPublishedShares}
          listRejectedOperations={listRejectedOperations}
          retryRejectedOperation={retryRejectedOperation}
          onClose={() => {
            setPersistenceModal(null);
            visit.clearAuthOutcome();
          }}
        />
      ) : null}
    </>
  );
}
