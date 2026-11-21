import type { ArchiveImport, SceneOverwriteToken } from '../app/repository';
import { jsonIdentity } from '../app/jsonIdentity';
import { tr } from '../i18n/messages';
import { trRich } from './trRich';
/** The taskbook and the short help. */

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button, Segmented } from './atoms';
import type { ReadDocumentEnvelope as DocumentEnvelope } from '../app/document';
import { chooseShareKind, defaultShareKind, type ShareKind } from '../app/share';
import type { IncomingShareState } from '../app/share';
import './modals.css';

/**
 * The dialog of a wait that is usually over in a fraction of a second (replacing the work on the board).
 * The blocking layer is there from the first frame, transparent, so that no click lands on the board
 * that is about to be replaced; the dialog itself, with its announcement and its focus move, appears
 * only if the wait outlasts `delayMs`. A dialog that flashed for a fast "New problem" was noise.
 */
export function DelayedBusyModal({ title, delayMs = 400, children }: { title: string; delayMs?: number; children: ReactNode }): ReactNode {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShown(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs]);
  if (shown)
    return (
      <Modal title={title} onClose={() => undefined} dismissible={false}>
        {children}
      </Modal>
    );
  return <div className="busy-shield" aria-hidden="true" data-testid="busy-shield" />;
}

export function Modal({
  title,
  onClose,
  children,
  wide = false,
  className = '',
  dismissible = true,
  closeText,
  headerActions,
  initialFocus = 'control',
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  className?: string;
  dismissible?: boolean;
  closeText?: string;
  headerActions?: ReactNode;
  initialFocus?: 'control' | 'dialog';
}): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document === 'undefined' ? null : document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!dialogRef.current?.isConnected) return;
      if (event.key === 'Escape') {
        // The dialog is the top layer, so Escape stops here whether or not it closes
        // anything. The workspace behind it runs an Escape ladder of its own (`App.tsx`)
        // — cancel a construction, drop the selection, return to “Select” — and one
        // press must not climb that ladder underneath a dialog the teacher is still
        // reading. A non-dismissible dialog swallows the key too: refusing to close is
        // not permission to act behind it.
        event.preventDefault();
        event.stopPropagation();
        if (dismissible) closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ),
      ].filter((element) => !element.hidden && element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    requestAnimationFrame(() => {
      const dialog = dialogRef.current;
      if (!dialog?.isConnected || dialog.contains(document.activeElement)) return;
      // The first control is normally the one to work with. An invitation is the
      // exception: its first control is the refusal in the header, and a dialog that
      // opens by itself must not greet the teacher with “Skip” highlighted. The
      // dialog itself is then the focus target — announced as a whole, and Tab still
      // walks the controls from the start.
      const target =
        initialFocus === 'dialog'
          ? dialog
          : (dialog.querySelector<HTMLElement>('[autofocus], button:not(:disabled), input:not(:disabled), select:not(:disabled)') ??
            dialog);
      target.focus();
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      const target = returnFocusRef.current;
      if (target?.isConnected) requestAnimationFrame(() => target.focus());
    };
  }, [dismissible, initialFocus]);

  return (
    <div className="modal-backdrop" onClick={dismissible ? onClose : undefined} role="presentation">
      <div
        ref={dialogRef}
        className={`modal${wide ? ' modal--wide' : ''}${className ? ` ${className}` : ''}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <header className="modal__header">
          <h2>{title}</h2>
          {headerActions ? <div className="modal__header-actions">{headerActions}</div> : null}
          {dismissible ? (
            <button type="button" className="modal__close hit-target" onClick={onClose} aria-label={closeText ?? tr('Закрыть')}>
              {closeText ?? '×'}
            </button>
          ) : null}
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  );
}

/**
 * Asked only when there is something to lose: a rebuild without losses passes silently. The
 * buttons are large and labelled with the result rather than “Yes”/“None” — at the board one
 * chooses with a finger and reads from afar.
 */
export function ConfirmModal({
  undoable = true,
  title,
  lost,
  consequence,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  lost?: string;
  undoable?: boolean;
  consequence?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title={title} onClose={onClose}>
      {consequence ? (
        <p className="confirm__lost">{consequence}</p>
      ) : (
        <p className="confirm__lost">{trRich('Будет удалено: {{0}}.', [<b>{lost}</b>])}</p>
      )}
      {undoable ? <p className="hint">{tr('Если передумаете — «Отменить» в строке под чертежом вернёт всё обратно.')}</p> : null}
      <div className="confirm__actions">
        <Button
          variant="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {confirmLabel}
        </Button>
        <Button variant="ghost" onClick={onClose} autoFocus>
          {tr('Оставить как есть')}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Which of the three occasions is putting the current work aside.
 *
 * The mechanics are one: a document leaves the screen and the current work goes to the
 * draft. The words are not. A teacher who pressed “New problem” opens nothing, and a
 * button promising to open a scene under that question describes an action nobody asked
 * for. So the occasion is a parameter with its own title, explanation and button label,
 * not a third copy of the dialog — the promise that the work can be brought back is the
 * same for all three and therefore stays written once.
 */
export type ReplaceDocumentKind = 'scene' | 'share' | 'new-task';

const REPLACE_DOCUMENT_COPY: Record<ReplaceDocumentKind, { title: string; confirm: string; keep: string }> = {
  scene: { title: tr('Открыть другую задачу?'), confirm: tr('Открыть задачу'), keep: tr('Оставить текущую работу') },
  share: { title: tr('Открыть задачу из ссылки?'), confirm: tr('Открыть'), keep: tr('Оставить текущую') },
  'new-task': { title: tr('Начать новую задачу?'), confirm: tr('Начать новую задачу'), keep: tr('Оставить текущую работу') },
};

export function ReplaceDocumentModal({
  incomingTitle,
  currentTitle,
  kind = 'scene',
  onConfirm,
  onClose,
}: {
  incomingTitle?: string;
  currentTitle?: string;
  kind?: ReplaceDocumentKind;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  const copy = REPLACE_DOCUMENT_COPY[kind];
  // A task from a link cannot simply be «closed»: until it has been answered, the platform
  // holds it in its hands. The other two cases are started by the teacher, who may step back
  // silently.
  const fromShare = kind === 'share';
  return (
    <Modal title={copy.title} onClose={onClose} dismissible={!fromShare}>
      {kind === 'share' ? (
        <p>{trRich('Из ссылки: «{{0}}». Сейчас открыта: «{{1}}».', [<b>{incomingTitle}</b>, <b>{currentTitle}</b>])}</p>
      ) : kind === 'new-task' ? (
        <p>{tr('Текущая работа уйдёт с экрана: заготовка останется прежней, а построенное на ней и условие будут очищены.')}</p>
      ) : (
        <p>{tr('Текущая работа будет заменена на экране.')}</p>
      )}
      {/* Replacement is a destructive action, and this very sentence is what makes it
          undoable. It is true for all three cases: each of them first brings the current work
          to a draft and to “Recent replacements” (`replaceDocument` in `App.tsx`) and only then
          puts another document on the screen. */}
      <p className="hint">
        {tr('Она останется в разделе «Библиотека» → «Мои задачи» → «Недавние замены», поэтому её можно вернуть даже после перезагрузки.')}
      </p>
      <div className="confirm__actions">
        <Button
          variant="primary"
          onClick={() => {
            onConfirm();
            if (!fromShare) onClose();
          }}
        >
          {copy.confirm}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {copy.keep}
        </Button>
      </div>
    </Modal>
  );
}

export function IncomingShareStatusModal({
  state,
  onRetry,
  onClear,
}: {
  state: Exclude<IncomingShareState, { kind: 'idle' | 'ready' }>;
  onRetry: () => void;
  onClear: () => void;
}): ReactNode {
  const content =
    state.kind === 'loading'
      ? tr('Загружаем задачу из ссылки. Текущая работа останется на месте до успешного открытия.')
      : state.kind === 'unavailable-client'
        ? tr('Эта сборка площадки не умеет открывать облачные ссылки: в ней нет облака. Откройте ссылку в веб-версии площадки.')
        : state.kind === 'offline'
          ? tr('Нет сети. Текущая работа не изменена — подключитесь и повторите попытку.')
          : state.kind === 'temporary-error'
            ? tr('Не удалось получить задачу из-за временной ошибки сети. Текущая работа не изменена.')
            : state.kind === 'apply-error'
              ? tr('Не удалось сохранить задачу из ссылки на устройстве. Данные ссылки уже загружены — повторная попытка не требует сети.')
              : state.kind === 'not-found'
                ? tr(
                    'Такой ссылки нет. Опубликованные ссылки не отзываются и не перестают работать, поэтому дело почти наверняка в опечатке или в неполном адресе — попросите прислать его ещё раз.',
                  )
                : tr('Данные по ссылке повреждены или сделаны несовместимой версией площадки.');
  const retryable = state.kind === 'offline' || state.kind === 'temporary-error' || state.kind === 'apply-error';
  return (
    <Modal title={tr('Открытие задачи из ссылки')} onClose={onClear} dismissible={false}>
      <p role="status" aria-live="polite">
        {content}
      </p>
      <div className="confirm__actions">
        {retryable ? (
          <Button variant="primary" onClick={onRetry}>
            {tr('Повторить')}
          </Button>
        ) : null}
        {state.kind === 'loading' ? null : <Button onClick={onClear}>{tr('Убрать ссылку из адреса')}</Button>}
      </div>
    </Modal>
  );
}

/**
 * An unread draft has neither a title nor content that can be opened, so its warning is its
 * own: «scene» would be untrue here, and the exported file is the only thing that will remain
 * after deletion.
 */
export function DeleteSceneModal({
  title,
  unreadable = false,
  onConfirm,
  onClose,
}: {
  title: string;
  unreadable?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title={unreadable ? tr('Удалить черновик?') : tr('Удалить задачу?')} onClose={onClose}>
      <p>
        {unreadable
          ? tr('«{{0}}» будет удалён без возможности восстановления. Если файл ещё не выгружен, содержимое пропадёт совсем.', [title])
          : tr('Задача «{{0}}» будет удалена без возможности восстановления.', [title])}
      </p>
      <div className="confirm__actions">
        <Button
          variant="danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          {unreadable ? tr('Удалить черновик') : tr('Удалить задачу')}
        </Button>
        <Button variant="ghost" onClick={onClose}>
          {tr('Отмена')}
        </Button>
      </div>
    </Modal>
  );
}

export type SaveSceneResult = { kind: 'saved' } | { kind: 'conflict'; scene: DocumentEnvelope } | { kind: 'error'; message: string };

export function SaveSceneModal({
  initialTitle,
  documentId,
  copy,
  rename = false,
  allowOverwrite = false,
  onFindConflict,
  onSave,
  onClose,
}: {
  initialTitle: string;
  documentId: string;
  copy: boolean;
  rename?: boolean;
  allowOverwrite?: boolean;
  onFindConflict: (title: string) => Promise<DocumentEnvelope | null>;
  onSave: (title: string, overwrite?: SceneOverwriteToken) => Promise<SaveSceneResult>;
  onClose: () => void;
}): ReactNode {
  const [title, setTitle] = useState(initialTitle);
  const [conflict, setConflict] = useState<DocumentEnvelope | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const checkSequence = useRef(0);
  const cleaned = title.trim();

  useEffect(() => {
    const sequence = ++checkSequence.current;
    setConflict(null);
    setError(null);
    if (!cleaned) return undefined;
    const timer = window.setTimeout(() => {
      void onFindConflict(cleaned)
        .then((found) => {
          if (sequence === checkSequence.current) {
            setConflict(found?.documentId === documentId ? null : found);
          }
        })
        .catch(() => {
          // The final transaction repeats the check anyway; a transient lookup error must not
          // block entering the title.
        });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [cleaned, documentId, onFindConflict]);

  const submit = async (overwrite?: DocumentEnvelope): Promise<void> => {
    if (!cleaned || busy || (conflict && !overwrite)) return;
    setBusy(true);
    setError(null);
    const result = await onSave(
      cleaned,
      overwrite
        ? {
            documentId: overwrite.documentId,
            revision: overwrite.revision,
            updatedAt: overwrite.updatedAt,
            payloadKey: jsonIdentity(overwrite.payload),
          }
        : undefined,
    );
    if (result.kind === 'conflict') setConflict(result.scene);
    if (result.kind === 'error') setError(result.message);
    setBusy(false);
  };

  return (
    <Modal title={rename ? tr('Переименовать задачу') : copy ? tr('Сохранить копию') : tr('Сохранить задачу')} onClose={onClose}>
      {!rename && !copy ? (
        <p className="modal__lead">{tr('Укажите название, чтобы найти задачу в разделе «Библиотека» → «Мои задачи» → «Сохранённые».')}</p>
      ) : null}
      <label className="save-scene__field">
        <span>{tr('Название задачи')}</span>
        <input
          className="text-input"
          value={title}
          autoFocus
          aria-invalid={!cleaned || conflict !== null || error !== null}
          aria-describedby="save-scene-message"
          onChange={(event) => setTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            }
          }}
        />
      </label>
      <div id="save-scene-message" aria-live="polite">
        {!cleaned ? <p className="field-error">{tr('Введите название задачи.')}</p> : null}
        {conflict ? (
          <p className="save-scene__warning">
            {allowOverwrite
              ? trRich('Задача «{{0}}» уже существует. Перезапись удалит её прежнее содержимое.', [conflict.title])
              : trRich('Задача «{{0}}» уже существует. Введите свободное название.', [conflict.title])}
          </p>
        ) : null}
        {error ? <p className="field-error">{error}</p> : null}
      </div>
      <div className="confirm__actions save-scene__actions">
        <Button variant="primary" disabled={!cleaned || busy || Boolean(conflict)} onClick={() => void submit()}>
          {busy ? tr('Сохраняем…') : rename ? tr('Переименовать') : copy ? tr('Сохранить копию') : tr('Сохранить')}
        </Button>
        {allowOverwrite && conflict ? (
          <Button variant="danger" disabled={busy} onClick={() => void submit(conflict)}>
            {tr('Перезаписать задачу')}
          </Button>
        ) : null}
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {tr('Отмена')}
        </Button>
      </div>
    </Modal>
  );
}

export function ImportArchiveModal({
  archive,
  details,
  onImport,
  onClose,
}: {
  archive: ArchiveImport;
  details: string;
  onImport: () => Promise<string | null>;
  onClose: () => void;
}): ReactNode {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const importFile = async () => {
    setBusy(true);
    setError(await onImport());
    setBusy(false);
  };
  return (
    <Modal title={tr('Импорт архива задач')} onClose={busy ? () => {} : onClose}>
      <p className="modal__lead">
        {tr('В архиве задач: {{0}}. Черновиков: {{1}}. Файлов для восстановления: {{2}}.', [
          archive.scenes.length,
          archive.draft ? 1 : 0,
          archive.unreadable.length,
        ])}
      </p>
      {archive.unreadable.length > 0 ? <p>{tr('Нечитаемые записи можно скачать из раздела «Файлы для восстановления».')}</p> : null}
      {details ? <p>{details}</p> : null}
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="confirm__actions">
        <Button variant="primary" disabled={busy} onClick={() => void importFile()}>
          {tr('Импортировать архив')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {tr('Отмена')}
        </Button>
      </div>
    </Modal>
  );
}

export function ImportCollisionModal({
  title,
  confirmReplace,
  onOpenCopy,
  onAskReplace,
  onReplace,
  onClose,
}: {
  title: string;
  confirmReplace: boolean;
  onOpenCopy: () => void;
  onAskReplace: () => void;
  onReplace: () => Promise<string | null>;
  onClose: () => void;
}): ReactNode {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const replace = async () => {
    setBusy(true);
    setError(await onReplace());
    setBusy(false);
  };
  return (
    <Modal title={confirmReplace ? tr('Заменить сохранённую задачу?') : tr('Открыть задачу из файла')} onClose={busy ? () => {} : onClose}>
      <p className="modal__lead">
        {confirmReplace
          ? tr('Содержимое сохранённой задачи «{{0}}» будет заменено содержимым файла.', [title])
          : tr('В библиотеке уже есть задача «{{0}}» из этого файла.', [title])}
      </p>
      {error ? (
        <p className="field-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="confirm__actions">
        {confirmReplace ? (
          <Button variant="danger" disabled={busy} onClick={() => void replace()}>
            {tr('Заменить сохранённую задачу')}
          </Button>
        ) : (
          <>
            <Button variant="primary" onClick={onOpenCopy}>
              {tr('Открыть копию')}
            </Button>
            <Button onClick={onAskReplace}>{tr('Заменить сохранённую задачу…')}</Button>
          </>
        )}
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {tr('Отмена')}
        </Button>
      </div>
    </Modal>
  );
}

export function ExportModal({
  onCurrent,
  onAll,
  onClose,
}: {
  onCurrent: () => void | Promise<void>;
  onAll: () => void | Promise<void>;
  onClose: () => void;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const choose = async (action: () => void | Promise<void>): Promise<void> => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
      if (mounted.current) onClose();
    } catch {
      if (mounted.current) setError(tr('Не удалось подготовить файл. Повторите экспорт или сохраните текущую задачу отдельно.'));
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  return (
    <Modal title={tr('Экспорт файлом')} onClose={onClose} dismissible={!busy}>
      <div className="export-actions" aria-busy={busy}>
        <Button disabled={busy} onClick={() => void choose(onCurrent)}>
          {tr('Текущая задача')}
        </Button>
        <Button disabled={busy} onClick={() => void choose(onAll)}>
          {tr('Все мои задачи')}
        </Button>
      </div>
      {busy ? <p role="status">{tr('Готовим файл…')}</p> : null}
      {error ? (
        <p role="alert" className="field-error">
          {error}
        </p>
      ) : null}
      <p className="hint">{tr('Чтобы отдать задачу ссылкой, есть отдельное действие «Поделиться».')}</p>
    </Modal>
  );
}

type ShareLink = { kind: ShareKind; url: string };

export type ShareOutcome =
  | { ok: true; link: ShareLink }
  | { ok: false; kind: 'error'; message: string }
  | { ok: false; kind: 'too-long'; length: number; limit: number };

/**
 * “Share” (Share).
 *
 * A link always hands over an independent copy, and this is said outright: the teacher must
 * understand that the recipient's edits will not come back to them, and their own will not
 * travel into a link already handed out. The solution is not part of the document, so the
 * recipient always recomputes it and opens the answer with an explicit action.
 *
 * Online publication is irrevocable (D-026): the issued address cannot be removed by the
 * author or by the platform. The action has no undo, so the other two marks of a destructive
 * action are mandatory — explicitness and confirmation: a separate step states the
 * irreversibility in words and waits for a second press.
 */
export function ShareModal({
  title,
  onlineAvailable,
  onlineUnavailableReason,
  onCreate,
  onExport,
  onClose,
}: {
  title: string;
  /** Publishing is available only to a signed-in user with a network connection. */
  onlineAvailable: boolean;
  onlineUnavailableReason: string | null;
  onCreate: (kind: ShareKind) => Promise<ShareOutcome>;
  onExport: () => void;
  onClose: () => void;
}): ReactNode {
  const [kind, setKind] = useState<ShareKind>(() => defaultShareKind(onlineAvailable));
  const [link, setLink] = useState<ShareLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tooLong, setTooLong] = useState<{ length: number; limit: number } | null>(null);
  const [copied, setCopied] = useState(false);
  /** The second step of online publication: the irreversibility warning and confirmation. */
  const [confirmingPublish, setConfirmingPublish] = useState(false);

  useEffect(() => {
    if (!onlineAvailable) {
      setKind((current) => chooseShareKind(current, false));
      setConfirmingPublish(false);
    }
  }, [onlineAvailable]);

  const selectKind = (next: ShareKind): void => {
    setKind(chooseShareKind(next, onlineAvailable));
    setError(null);
    setTooLong(null);
    setConfirmingPublish(false);
  };

  const create = async (selected: ShareKind): Promise<void> => {
    setKind(selected);
    setBusy(true);
    setError(null);
    setTooLong(null);
    setCopied(false);
    setConfirmingPublish(false);
    const result = await onCreate(selected);
    if (result.ok) {
      setLink(result.link);
    } else if (result.kind === 'too-long') {
      setTooLong({ length: result.length, limit: result.limit });
    } else {
      setError(result.message);
    }
    setBusy(false);
  };

  const copy = async (): Promise<void> => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setError(tr('Браузер не дал скопировать. Выделите адрес в поле и скопируйте вручную.'));
    }
  };

  return (
    <Modal title={tr('Поделиться задачей')} onClose={onClose}>
      <p className="modal__lead">
        {trRich(
          'Ссылка отдаёт {{0}} задачи «{{1}}» на этот момент. Получатель работает со своей копией: ваши дальнейшие правки к нему не попадут, а его — к вам.',
          [<b>{tr('копию')}</b>, title],
        )}
      </p>

      {link ? (
        <>
          <label className="save-scene__field">
            <span>{link.kind === 'id' ? tr('Ссылка на сохранённую задачу') : tr('Ссылка с задачей внутри адреса')}</span>
            <input className="text-input" readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <div className="confirm__actions">
            <Button variant="primary" onClick={() => void copy()}>
              {copied ? tr('Скопировано') : tr('Копировать')}
            </Button>
            <Button disabled={busy} onClick={onExport}>
              {tr('Экспортировать файл')}
            </Button>
            {/* Not “Close”: the window's cross is called the same, and two identical names
                in one window confuse both the screen reader and the eye. */}
            <Button variant="ghost" onClick={onClose}>
              {tr('Готово')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="share-method">
            <Segmented
              value={kind}
              onChange={selectKind}
              ariaLabel={tr('Как передать задачу')}
              options={[
                {
                  value: 'id',
                  label: tr('Онлайн'),
                  title: onlineAvailable ? tr('Короткая ссылка на копию в облаке') : (onlineUnavailableReason ?? undefined),
                  disabled: !onlineAvailable,
                },
                { value: 'embedded', label: tr('Данные в адресе'), title: tr('Длинный адрес без копии в облаке') },
              ]}
            />
            {!onlineAvailable && onlineUnavailableReason ? (
              <p className="share-method__unavailable">{trRich('Короткая ссылка недоступна: {{0}}', [onlineUnavailableReason])}</p>
            ) : null}
            <p className="share-method__description">
              {kind === 'id'
                ? tr(
                    'Короткая ссылка на копию задачи в облаке. Она останется рабочей навсегда: убрать её потом нельзя. Для открытия получателю нужен доступ к сайту и сети.',
                  )
                : tr(
                    'Данные задачи находятся в длинном адресе и не требуют копии в облаке. Адрес не содержит приложение: получателю нужен доступ к сайту или уже открытой площадке.',
                  )}
            </p>
          </div>

          <div aria-live="polite">
            {error ? <p className="field-error">{error}</p> : null}
            {tooLong ? (
              <p className="save-scene__warning">
                {trRich('Адрес получился слишком длинным: знаков — {{0}}, предел — {{1}}. Он не показан как готовая ссылка — ', [
                  tooLong.length,
                  tooLong.limit,
                ])}
                {onlineAvailable ? tr('передайте задачу онлайн или экспортируйте файл.') : tr('экспортируйте задачу файлом.')}
              </p>
            ) : null}
          </div>

          {/* Online publication is irreversible, so it is asked for as a separate step:
              saying so in one line next to the button would mean hoping it gets read. The
              «data in the address» form creates nothing and needs no confirmation. */}
          {confirmingPublish ? (
            <div className="share-publish-confirm" role="group" aria-labelledby="share-publish-confirm-heading">
              <p className="share-publish-confirm__title" id="share-publish-confirm-heading">
                {tr('Ссылка останется рабочей навсегда')}
              </p>
              <p>
                {trRich(
                  'Копия задачи «{{0}}» уйдёт в облако, и адрес будет открываться всегда. Раздавать его классу можно спокойно: посреди урока ссылка не перестанет работать. Ограничений два: убрать её позже не получится ни вам, ни площадке, и ваши дальнейшие правки в неё не попадут. Если задача ещё меняется, опубликуйте её позже — каждая публикация даёт новый адрес.',
                  [title],
                )}
              </p>
              <div className="confirm__actions">
                <Button variant="primary" disabled={busy} onClick={() => void create('id')}>
                  {busy ? tr('Публикуем…') : tr('Опубликовать навсегда')}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirmingPublish(false)}>
                  {tr('Не публиковать')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="confirm__actions">
              {tooLong && onlineAvailable ? (
                <Button variant="primary" disabled={busy} onClick={() => selectKind('id')}>
                  {tr('Выбрать короткую ссылку')}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => {
                    if (kind === 'id') setConfirmingPublish(true);
                    else void create(kind);
                  }}
                >
                  {busy ? tr('Готовим…') : tr('Создать ссылку')}
                </Button>
              )}
              {error && kind === 'id' ? (
                <Button disabled={busy} onClick={() => void create('embedded')}>
                  {tr('Попробовать «Данные в адресе»')}
                </Button>
              ) : null}
              <Button disabled={busy} onClick={onExport}>
                {tr('Экспортировать файл')}
              </Button>
              <Button variant="ghost" disabled={busy} onClick={onClose}>
                {tr('Отмена')}
              </Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export { TasksModal as ScenesModal } from './TasksModal';

export { HelpModal } from './HelpModal';
