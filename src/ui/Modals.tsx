/** Задачник и краткая справка. */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LIBRARY, libraryStatementText, type LibraryTask } from '../tasks/library';
import { TASK_GROUPS, getTaskSpec } from '../solve/types';
import { Button, Segmented } from './atoms';
import type { DocumentEnvelope, DocumentState, SceneSyncState } from '../app/document';
import { sceneDisplayTitle } from '../model/scene';
import { downloadJson } from '../app/persist';
import type { SceneOverwriteToken } from '../app/repository';
import { chooseShareKind, defaultShareKind, type ShareKind } from '../app/share';
import type { IncomingShareState } from '../app/share';

export function Modal({
  title,
  onClose,
  children,
  wide = false,
  dismissible = true,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  dismissible?: boolean;
}): ReactNode {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const returnFocusRef = useRef<HTMLElement | null>(
    typeof document === 'undefined' ? null : document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismissible) {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = [...dialog.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      )].filter((element) => !element.hidden && element.getClientRects().length > 0);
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
      if (!dialog || dialog.contains(document.activeElement)) return;
      (dialog.querySelector<HTMLElement>('[autofocus], button:not(:disabled), input:not(:disabled), select:not(:disabled)') ?? dialog).focus();
    });
    return () => {
      document.removeEventListener('keydown', onKey);
      const target = returnFocusRef.current;
      if (target?.isConnected) requestAnimationFrame(() => target.focus());
    };
  }, [dismissible]);

  return (
    <div className="modal-backdrop" onClick={dismissible ? onClose : undefined} role="presentation">
      <div
        ref={dialogRef}
        className={`modal${wide ? ' modal--wide' : ''}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <header className="modal__header">
          <h2>{title}</h2>
          {dismissible ? (
            <button type="button" className="modal__close hit-target" onClick={onClose} aria-label="Закрыть">
              ×
            </button>
          ) : null}
        </header>
        <div className="modal__body">{children}</div>
      </div>
    </div>
  );
}

/**
 * Спрашивают только тогда, когда есть что терять: пересборка без потерь проходит молча.
 * Кнопки крупные и подписаны результатом, а не «Да»/«Нет» — у доски выбирают пальцем
 * и читают издалека.
 */
export function ConfirmModal({
  title,
  lost,
  consequence,
  confirmLabel,
  onConfirm,
  onClose,
}: {
  title: string;
  lost?: string;
  consequence?: string;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title={title} onClose={onClose}>
      {consequence ? <p className="confirm__lost">{consequence}</p> : (
        <p className="confirm__lost">Будет удалено: <b>{lost}</b>.</p>
      )}
      <p className="hint">Если передумаете — «↶ Отменить» над сценой вернёт всё обратно.</p>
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
          Оставить как есть
        </Button>
      </div>
    </Modal>
  );
}

export function ReplaceDocumentModal({
  incomingTitle,
  currentTitle,
  fromShare = false,
  onConfirm,
  onClose,
}: {
  incomingTitle?: string;
  currentTitle?: string;
  fromShare?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title={fromShare ? 'Открыть задачу из ссылки?' : 'Открыть другую сцену?'} onClose={onClose} dismissible={!fromShare}>
      {fromShare ? (
        <p>Из ссылки: <b>«{incomingTitle}»</b>. Сейчас открыта: <b>«{currentTitle}»</b>.</p>
      ) : <p>Текущая работа будет заменена на экране.</p>}
      <p className="hint">Она останется в черновике и разделе «Недавние замены», поэтому её можно вернуть даже после перезагрузки.</p>
      <div className="confirm__actions">
        <Button variant="primary" onClick={() => { onConfirm(); if (!fromShare) onClose(); }}>{fromShare ? 'Открыть' : 'Открыть сцену'}</Button>
        <Button variant="ghost" onClick={onClose}>{fromShare ? 'Оставить текущую' : 'Оставить текущую работу'}</Button>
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
  const content = state.kind === 'loading'
    ? 'Загружаем задачу из ссылки. Текущая работа останется на месте до успешного открытия.'
    : state.kind === 'unavailable-client'
      ? 'Эта сборка площадки не умеет открывать облачные ссылки: в ней нет облака. Откройте ссылку в веб-версии площадки.'
      : state.kind === 'offline'
        ? 'Нет сети. Текущая работа не изменена — подключитесь и повторите попытку.'
        : state.kind === 'temporary-error'
          ? 'Не удалось получить задачу из-за временной ошибки сети. Текущая работа не изменена.'
          : state.kind === 'apply-error'
            ? 'Не удалось сохранить задачу из ссылки на устройстве. Данные ссылки уже загружены — повторная попытка не требует сети.'
          : state.kind === 'not-found'
            ? 'Такой ссылки нет. Опубликованные ссылки не отзываются и не перестают работать, поэтому дело почти наверняка в опечатке или в неполном адресе — попросите прислать его ещё раз.'
            : 'Данные по ссылке повреждены или сделаны несовместимой версией площадки.';
  const retryable = state.kind === 'offline' || state.kind === 'temporary-error' || state.kind === 'apply-error';
  return (
    <Modal title="Открытие задачи из ссылки" onClose={onClear} dismissible={false}>
      <p role="status" aria-live="polite">{content}</p>
      <div className="confirm__actions">
        {retryable ? <Button variant="primary" onClick={onRetry}>Повторить</Button> : null}
        {state.kind === 'loading' ? null : <Button onClick={onClear}>Убрать ссылку из адреса</Button>}
      </div>
    </Modal>
  );
}

export function DeleteSceneModal({
  title,
  onConfirm,
  onClose,
}: {
  title: string;
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title="Удалить сцену?" onClose={onClose}>
      <p>Сцена «{title}» будет удалена без возможности восстановления.</p>
      <div className="confirm__actions">
        <Button variant="danger" onClick={() => { onConfirm(); onClose(); }}>Удалить сцену</Button>
        <Button variant="ghost" onClick={onClose}>Отмена</Button>
      </div>
    </Modal>
  );
}

export type SaveSceneResult =
  | { kind: 'saved' }
  | { kind: 'conflict'; scene: DocumentEnvelope }
  | { kind: 'error'; message: string };

export function SaveSceneModal({
  initialTitle,
  documentId,
  copy,
  onFindConflict,
  onSave,
  onClose,
}: {
  initialTitle: string;
  documentId: string;
  copy: boolean;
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
      void onFindConflict(cleaned).then((found) => {
        if (sequence === checkSequence.current) {
          setConflict(found?.documentId === documentId ? null : found);
        }
      }).catch(() => {
        // Финальная транзакция всё равно повторит проверку; временная ошибка поиска
        // не должна блокировать ввод названия.
      });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [cleaned, documentId, onFindConflict]);

  const submit = async (): Promise<void> => {
    if (!cleaned || busy) return;
    setBusy(true);
    setError(null);
    const result = await onSave(
      cleaned,
      conflict ? { documentId: conflict.documentId, revision: conflict.revision } : undefined,
    );
    if (result.kind === 'conflict') setConflict(result.scene);
    if (result.kind === 'error') setError(result.message);
    setBusy(false);
  };

  return (
    <Modal title={copy ? 'Сохранить копию' : 'Добавить в мои задачи'} onClose={onClose}>
      <p className="modal__lead">
        Текущая работа уже сохраняется как черновик. После добавления она появится среди «Моих задач»,
        а следующие изменения будут сохраняться одним нажатием.
      </p>
      <label className="save-scene__field">
        <span>Название сцены</span>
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
        {!cleaned ? <p className="field-error">Введите название сцены.</p> : null}
        {conflict ? (
          <p className="save-scene__warning">
            Сцена «{conflict.title}» уже существует. Перезапись удалит её прежнее содержимое.
          </p>
        ) : null}
        {error ? <p className="field-error">{error}</p> : null}
      </div>
      <div className="confirm__actions">
        <Button
          variant={conflict ? 'danger' : 'primary'}
          disabled={!cleaned || busy}
          onClick={() => void submit()}
        >
          {busy ? 'Сохраняем…' : conflict ? 'Перезаписать задачу' : copy ? 'Сохранить копию' : 'Добавить в мои задачи'}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>Отмена</Button>
      </div>
    </Modal>
  );
}

export function ExportModal({
  onCurrent,
  onAll,
  onClose,
}: {
  onCurrent: () => void;
  onAll: () => void;
  onClose: () => void;
}): ReactNode {
  const choose = (action: () => void) => { action(); onClose(); };
  return (
    <Modal title="Экспорт файлом" onClose={onClose}>
      <div className="export-actions">
        <Button onClick={() => choose(onCurrent)}>Текущая сцена</Button>
        <Button onClick={() => choose(onAll)}>Все пользовательские сцены</Button>
      </div>
      <p className="hint">Чтобы отдать сцену ссылкой, есть отдельное действие «Поделиться».</p>
    </Modal>
  );
}

export type ShareLink = { kind: ShareKind; url: string };

export type ShareOutcome =
  | { ok: true; link: ShareLink }
  | { ok: false; kind: 'error'; message: string }
  | { ok: false; kind: 'too-long'; length: number; limit: number };

/**
 * «Поделиться».
 *
 * Ссылка всегда отдаёт независимую копию, и об этом сказано прямо: учитель должен
 * понимать, что правки получателя к нему не вернутся, а его собственные — не уедут
 * в уже отданную ссылку. Решение не входит в документ, поэтому получатель всегда
 * рассчитывает его заново и открывает ответ явным действием.
 *
 * Онлайн-публикация неотзываема (D-026): убрать выданный адрес нельзя ни автору, ни
 * площадке. Отменяемости у действия нет, поэтому обязательны два остальных признака
 * разрушительного действия — явность и подтверждение: отдельный шаг говорит о
 * необратимости словами и ждёт второго нажатия.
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
  /** Публикация доступна только вошедшему пользователю при наличии сети. */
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
  /** Второй шаг онлайн-публикации: предупреждение о необратимости и подтверждение. */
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
      setError('Браузер не дал скопировать. Выделите адрес в поле и скопируйте вручную.');
    }
  };

  return (
    <Modal title="Поделиться сценой" onClose={onClose}>
      <p className="modal__lead">
        Ссылка отдаёт <b>копию</b> сцены «{title}» на этот момент. Получатель работает со своей копией:
        ваши дальнейшие правки к нему не попадут, а его — к вам.
      </p>

      {link ? (
        <>
          <label className="save-scene__field">
            <span>{link.kind === 'id' ? 'Ссылка на сохранённую сцену' : 'Ссылка со сценой внутри адреса'}</span>
            <input className="text-input" readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <div className="confirm__actions">
            <Button variant="primary" onClick={() => void copy()}>{copied ? 'Скопировано' : 'Копировать'}</Button>
            <Button disabled={busy} onClick={onExport}>Экспортировать файл</Button>
            {/* Не «Закрыть»: крестик окна называется так же, и два одинаковых имени
                в одном окне сбивают и чтение с экрана, и глаз. */}
            <Button variant="ghost" onClick={onClose}>Готово</Button>
          </div>
        </>
      ) : (
        <>
          <div className="share-method">
            <Segmented
              value={kind}
              onChange={selectKind}
              ariaLabel="Как передать задачу"
              options={[
                {
                  value: 'id',
                  label: 'Онлайн',
                  title: onlineAvailable ? 'Короткая ссылка на облачный снимок' : onlineUnavailableReason ?? undefined,
                  disabled: !onlineAvailable,
                },
                { value: 'embedded', label: 'Данные в адресе', title: 'Длинный адрес без облачного снимка' },
              ]}
            />
            {!onlineAvailable && onlineUnavailableReason ? (
              <p className="share-method__unavailable">Онлайн недоступен: {onlineUnavailableReason}</p>
            ) : null}
            <p className="share-method__description">
              {kind === 'id'
                ? 'Короткая ссылка на копию задачи в облаке. Она останется рабочей навсегда: убрать её потом нельзя. Для открытия получателю нужен доступ к сайту и сети.'
                : 'Данные задачи находятся в длинном адресе и не требуют облачного снимка. Адрес не содержит приложение: получателю нужен доступ к сайту или уже открытой площадке.'}
            </p>
          </div>

          <div aria-live="polite">
            {error ? <p className="field-error">{error}</p> : null}
            {tooLong ? (
              <p className="save-scene__warning">
                Адрес получился слишком длинным: {tooLong.length} знаков при пределе {tooLong.limit}.
                Он не показан как готовая ссылка — {onlineAvailable
                  ? 'передайте задачу онлайн или экспортируйте файл.'
                  : 'экспортируйте задачу файлом.'}
              </p>
            ) : null}
          </div>

          {/* Онлайн-публикация необратима, поэтому спрашивается отдельным шагом: сказать
              об этом одной строкой рядом с кнопкой значило бы понадеяться, что её
              прочитают. Форма «данные в адресе» ничего не создаёт и подтверждения не
              требует. */}
          {confirmingPublish ? (
            <div className="share-publish-confirm" role="group" aria-labelledby="share-publish-confirm-heading">
              <p className="share-publish-confirm__title" id="share-publish-confirm-heading">
                Ссылка останется рабочей навсегда
              </p>
              <p>
                Копия задачи «{title}» уйдёт в облако, и адрес будет открываться всегда. Раздавать его классу
                можно спокойно: посреди урока ссылка не перестанет работать. Обратной стороны две:
                убрать её позже не получится ни вам, ни площадке, и ваши дальнейшие правки в неё не попадут.
                Если задача ещё меняется, опубликуйте её позже — каждая публикация даёт новый адрес.
              </p>
              <div className="confirm__actions">
                <Button variant="primary" disabled={busy} onClick={() => void create('id')}>
                  {busy ? 'Публикуем…' : 'Опубликовать навсегда'}
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => setConfirmingPublish(false)}>
                  Не публиковать
                </Button>
              </div>
            </div>
          ) : (
            <div className="confirm__actions">
              {tooLong && onlineAvailable ? (
                <Button variant="primary" disabled={busy} onClick={() => selectKind('id')}>Выбрать онлайн</Button>
              ) : (
                <Button
                  variant="primary"
                  disabled={busy}
                  onClick={() => {
                    if (kind === 'id') setConfirmingPublish(true);
                    else void create(kind);
                  }}
                >
                  {busy ? 'Готовим…' : 'Создать ссылку'}
                </Button>
              )}
              {error && kind === 'id' ? (
                <Button disabled={busy} onClick={() => void create('embedded')}>Попробовать «Данные в адресе»</Button>
              ) : null}
              <Button disabled={busy} onClick={onExport}>Экспортировать файл</Button>
              <Button variant="ghost" disabled={busy} onClick={onClose}>Отмена</Button>
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

export function LibraryModal({
  onClose,
  onPick,
  currentId,
}: {
  onClose: () => void;
  onPick: (task: LibraryTask) => void;
  currentId: string | null;
}): ReactNode {
  return (
    <Modal title="Задачник" onClose={onClose} wide>
      <p className="modal__lead">
        Готовые задачи в стиле задания №14. Щелчок по задаче строит фигуру, расставляет точки и заполняет условие —
        остаётся нажать «Решить».
      </p>
      {TASK_GROUPS.map((group) => {
        const tasks = LIBRARY.filter((task) => getTaskSpec(task.kind).group === group.id);
        if (tasks.length === 0) return null;
        return (
          <div key={group.id} className="library-group">
            <h3>{group.title}</h3>
            <ul className="library-list">
              {tasks.map((task) => (
                <li key={task.id} className={task.id === currentId ? 'is-current' : undefined}>
                  <button
                    type="button"
                    className="library-item"
                    onClick={() => {
                      onPick(task);
                      onClose();
                    }}
                  >
                    <span className="library-item__title">{task.title}</span>
                    <span className="library-item__statement">{libraryStatementText(task)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </Modal>
  );
}

const SYNC_LABELS: Record<SceneSyncState, { text: string; title: string }> = {
  local: { text: 'Только на устройстве', title: 'Задача хранится на этом устройстве' },
  pending: { text: 'Сохранено на устройстве — ждёт сеть', title: 'Изменения стоят в очереди аккаунта' },
  synced: { text: 'Сохранено в облаке', title: 'Эта версия доступна в аккаунте' },
  failed: { text: 'Не удалось отправить', title: 'Работа сохранена на устройстве; повторите обмен' },
};

function SyncBadge({ state }: { state?: SceneSyncState }): ReactNode {
  if (!state) return null;
  const label = SYNC_LABELS[state];
  return (
    <span className={`sync-badge sync-badge--${state}`} title={label.title}>
      {label.text}
    </span>
  );
}

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function ScenesModal({
  current,
  currentNamed,
  currentStatus,
  scenes,
  recovery,
  deviceDraft,
  deviceScenes,
  hasMore,
  onLoadMore,
  onClose,
  onOpen,
  onCopy,
  onSaveCurrent,
  onAddDevice,
  onDelete,
  onPickTask,
  onImport,
  onExport,
}: {
  current: DocumentState;
  currentNamed: boolean;
  currentStatus: string;
  scenes: readonly DocumentEnvelope[];
  recovery: readonly DocumentEnvelope[];
  deviceDraft: DocumentEnvelope | null;
  deviceScenes: readonly DocumentEnvelope[];
  hasMore: boolean;
  onLoadMore: () => void;
  onClose: () => void;
  onOpen: (document: DocumentState) => void;
  onCopy: (document: DocumentState) => void;
  onSaveCurrent: () => void;
  onAddDevice: (envelope: DocumentEnvelope) => void;
  onDelete: (envelope: DocumentEnvelope) => void;
  onPickTask: (task: LibraryTask) => void;
  onImport: () => void;
  onExport: () => void;
}): ReactNode {
  const [query, setQuery] = useState('');
  const [section, setSection] = useState<'mine' | 'library'>('mine');
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const normalized = query.trim().toLocaleLowerCase('ru');
  const shownScenes = useMemo(
    () => scenes.filter((item) => !normalized || item.title.toLocaleLowerCase('ru').includes(normalized)),
    [normalized, scenes],
  );
  const shownTasks = useMemo(
    () => LIBRARY.filter((task) => {
      const haystack = `${task.title} ${libraryStatementText(task)}`.toLocaleLowerCase('ru');
      return !normalized || haystack.includes(normalized);
    }),
    [normalized],
  );

  const card = (item: DocumentEnvelope, recoveryItem = false, deviceItem = false, keyKind = 'scene') => (
    <li className="scene-card" key={`${deviceItem ? 'device' : recoveryItem ? 'recovery' : 'account'}:${keyKind}:${item.documentId}:${item.updatedAt}`}>
      <div className="scene-card__body">
        <strong>{item.title || sceneDisplayTitle(item.payload.scene)}</strong>
        <span>{dateLabel(item.updatedAt)}</span>
        {recoveryItem ? null : <SyncBadge state={deviceItem ? 'local' : item.sync} />}
        {/* Запись прежнего формата не открывается, но остаётся видимой: это работа
            пользователя, и потерять её молча нельзя. */}
        {item.incompatible ? (
          <span className="scene-card__note">Прежний формат — можно только выгрузить файлом</span>
        ) : null}
        {/* Черновик попадает сюда, только когда именованная сцена его не представляет:
            работа без имени вовсе либо правка поверх сохранённой. Подпись верна в обоих
            случаях и не даёт спутать эту строку с сохранённой задачей. */}
        {deviceItem && keyKind === 'draft' ? (
          <span className="scene-card__note">Не сохранена в задачи</span>
        ) : null}
      </div>
      <div className="scene-card__actions">
        {deviceItem ? (
          item.incompatible
            ? <Button onClick={() => downloadJson(item.payload, item.title || 'scene')}>Выгрузить файл</Button>
            : <Button variant="primary" onClick={() => onAddDevice(item)}>Добавить в аккаунт</Button>
        ) : (
          <>
            <Button disabled={item.incompatible} onClick={() => onOpen(item.payload)}>
              {recoveryItem ? 'Вернуть предыдущую работу' : 'Открыть'}
            </Button>
            {item.incompatible ? (
              <Button onClick={() => downloadJson(item.payload, item.title || 'scene')}>Выгрузить файл</Button>
            ) : (
              <Button onClick={() => onCopy(item.payload)}>Сохранить копию</Button>
            )}
            {recoveryItem ? null : <Button variant="danger" onClick={() => onDelete(item)}>Удалить</Button>}
          </>
        )}
      </div>
    </li>
  );

  return (
    <Modal title="Задачи" onClose={onClose} wide>
      <div className="library-tabs" role="tablist" aria-label="Раздел задач">
        <button type="button" role="tab" aria-selected={section === 'mine'} className={section === 'mine' ? 'is-active' : ''} onClick={() => setSection('mine')}>
          Мои задачи
        </button>
        <button type="button" role="tab" aria-selected={section === 'library'} className={section === 'library' ? 'is-active' : ''} onClick={() => setSection('library')}>
          Задачник
        </button>
      </div>
      <div className="scenes-modal__tools">
        <Button onClick={onImport}>Импорт</Button>
        <Button onClick={onExport}>Экспорт</Button>
        <input
          className="text-input scenes-modal__search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={section === 'mine' ? 'Поиск по моим задачам' : 'Поиск по задачнику'}
          aria-label="Поиск сцен и задач"
        />
      </div>

      {section === 'mine' ? <section className="scenes-section" aria-labelledby="my-scenes-title">
        <h3 id="my-scenes-title">Текущая работа</h3>
        <div className="current-work">
          <div>
            <strong>{currentNamed ? 'Открытая задача' : 'Черновик'}</strong>
            <span>{sceneDisplayTitle(current.scene)}</span>
            <span>{currentStatus}</span>
          </div>
          <div className="scene-card__actions">
            <Button variant="primary" onClick={onSaveCurrent}>{currentNamed ? 'Сохранить изменения' : 'Добавить в мои задачи'}</Button>
            <Button onClick={() => onCopy(current)}>Сохранить копию</Button>
          </div>
        </div>
        <h3>Именованные задачи</h3>
        {shownScenes.length > 0 ? <ul className="scene-cards">{shownScenes.map((item) => card(item))}</ul> : <p className="empty">Сохранённых задач нет.</p>}
        {hasMore ? <Button onClick={onLoadMore}>Показать ещё</Button> : null}
        {recovery.length > 0 ? (
          <div className="recovery-list">
            <button type="button" className="segment-group__toggle" onClick={() => setRecoveryOpen(!recoveryOpen)} aria-expanded={recoveryOpen}>
              <span>Недавние замены</span><span>{recovery.length}</span>
            </button>
            {recoveryOpen ? <ul className="scene-cards">{recovery.map((item) => card(item, true))}</ul> : null}
          </div>
        ) : null}
        {deviceDraft || deviceScenes.length > 0 ? (
          <section className="device-library" aria-labelledby="device-library-title">
            <h3 id="device-library-title">На этом устройстве</h3>
            <p className="modal__lead">Эти задачи не отправляются при входе автоматически. Добавьте нужные в аккаунт явно; исходники останутся на устройстве.</p>
            <ul className="scene-cards">
              {deviceDraft ? card(deviceDraft, false, true, 'draft') : null}
              {deviceScenes.map((item) => card(item, false, true, 'scene'))}
            </ul>
          </section>
        ) : null}
      </section> : null}

      {section === 'library' ? <section className="scenes-section" aria-labelledby="library-title">
        <h3 id="library-title">Задачник</h3>
        <p className="modal__lead">Задачи неизменяемы; открытие создаёт независимый новый документ.</p>
        <ul className="library-list">
          {shownTasks.map((task) => (
            <li key={task.id}>
              <button type="button" className="library-item" onClick={() => onPickTask(task)}>
                <span className="library-item__title">{task.title}</span>
                <span className="library-item__statement">{libraryStatementText(task)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section> : null}
    </Modal>
  );
}

const HELP_TOPICS: { id: string; title: string }[] = [
  { id: 'start', title: 'Начало работы' },
  { id: 'points-segments', title: 'Точки и отрезки' },
  { id: 'flat', title: 'Развёртка и проекция' },
  { id: 'style', title: 'Оформление' },
  { id: 'task', title: 'История и задача' },
  { id: 'save', title: 'Сохранение' },
];

export function HelpModal({ onClose }: { onClose: () => void }): ReactNode {
  const sectionRefs = useRef(new Map<string, HTMLElement>());
  const goTo = (id: string) => sectionRefs.current.get(id)?.scrollIntoView({ block: 'start' });
  return (
    <Modal title="Как работать с площадкой" onClose={onClose}>
      {/* Не обычные якоря: адрес вкладки уже несёт share-ссылку задачи в hash,
          и href="#..." увёл бы его в сторону. Прокрутка — программная, внутри
          прокручиваемого тела модалки. */}
      <nav className="help-topics" aria-label="Темы справки">
        {HELP_TOPICS.map((topic) => (
          <button key={topic.id} type="button" className="help-topics__item" onClick={() => goTo(topic.id)}>
            {topic.title}
          </button>
        ))}
      </nav>

      <section ref={(el) => { if (el) sectionRefs.current.set('start', el); }} aria-labelledby="help-h-start">
        <h3 id="help-h-start">Начало работы</h3>
      <ol className="help-list" start={1}>
        <li>
          <b>Постройте фигуру.</b> Выберите заготовку в левой колонке (куб, призма, пирамида, тетраэдр, октаэдр)
          и задайте размеры — фигура перестраивается сразу, нажимать ничего не нужно. Размеры можно менять и посреди
          разбора: всё построенное поверх — дополнительные точки, отрезки, условие — остаётся на месте и переезжает
          вместе с вершинами. Если новая заготовка держаться уже не на чем (другая фигура, другое число сторон
          основания), площадка сначала спросит и перечислит, что пропадёт. Любую координату можно поправить прямо
          в таблице. На ноутбуке боковые панели открываются по одной кнопками «Фигура» и «Задача и решение»,
          чтобы не отнимать ширину у чертежа. «Режим показа» в верхней строке убирает её же и оставляет
          максимум места для урока; выйти из него можно кнопкой «Завершить показ» над сценой. Грани фигуры площадка
          считает сама — как выпуклую оболочку вершин, — поэтому вершину можно свободно двигать: фигура
          перестроится за ней. Если вершина оказалась внутри тела или внутри грани, полоса под чертежом скажет
          об этом и вернёт всё как было. Вернуть вершины к заготовке можно кнопкой «Вернуть заготовку».
          Для произвольного выпуклого многогранника возьмите «Пустую сцену» и добавляйте вершины. «Новая задача»
          наверху очищает построенное и условие.
        </li>
        <li>
          <b>Пишите точные значения.</b> В полях понимаются дроби и корни: <code>5/2</code>, <code>√3</code>,{' '}
          <code>2√3</code>, <code>(1+√5)/2</code>, <code>4cos(30)</code>. Ответ тоже получится точным: не «0,4714», а
          arccos(√2⁄3). Список «Единица длины» задаёт, в чём записаны размеры. «см» и другие
          единицы просто подписывают ответ: расстояние получит см, площадь — см², объём — см³.
          «Масштаб a» — для задач без чисел: все размеры становятся коэффициентами при одном
          <i> a &gt; 0</i>, и решение начинается с шага нормировки. Углы не зависят ни от того,
          ни от другого. Несколько независимых буквенных размеров площадка намеренно не вводит.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('points-segments', el); }} aria-labelledby="help-h-points-segments">
        <h3 id="help-h-points-segments">Точки и отрезки</h3>
      <ol className="help-list" start={3}>
        <li>
          <b>Добавьте точки.</b> В разделе «Дополнительные точки» задаются середины рёбер, точки деления в отношении,
          центры граней и точка по координатам. Точку можно и поставить прямо в сцене: выберите в рельсе
          «Поставить точку» и щёлкните по грани. Пока вы ведёте курсор, кружок показывает, где именно окажется точка, а подпись рядом — чем она станет.
          Щёлкнули рядом с ребром — получится точка на ребре: «на ребре AB, 1 : 3 от A», как в условии задачи.
          Щёлкнули внутри грани — точка на грани, и её место задают две доли вдоль рёбер: «1/4 по AB, 3/4 по AA1».
          Вершина и середина ребра узнаются отдельно. Центр создаётся только для настоящей грани многогранника:
          как пересечение медиан треугольника, диагоналей параллелограмма или центр симметрии точно распознанного
          правильного многоугольника. Для остальных граней площадка объясняет, почему центр не определён. Переключатель
          «К характерным точкам» поверх сцены всё это отключает и ставит точку ровно под курсором. Если в этом месте точка уже
          есть, площадка возьмёт её, а не поставит вторую поверх. Если выключить «грани», сцена станет каркасной:
          по скрытой поверхности точки больше не ставятся, зато можно выбрать дальнее ребро прямо сквозь фигуру.
          То же правило действует при построении отрезка.
          Цилиндр, конус и шар тоже кликабельны: щелчок создаёт точку на выбранном
          основании, боковой поверхности или сфере. Такая точка остаётся на теле при
          изменении его размеров и может быть концом отрезка.
        </li>
        <li>
          <b>Ставьте точки на отрезках.</b> Щелчок в режиме «Поставить точку» работает не только по грани: по ребру,
          по проведённой диагонали, по любому отрезку внутри фигуры. Если два отрезка пересекаются, щелчок рядом с
          пересечением даёт именно точку пересечения — она останется в нём, как бы вы потом ни двигали вершины.
          Выберите строку отрезка в левой колонке и включите в инспекторе «Продолжить как прямую»: пунктир пойдёт
          за оба конца. По нему тоже можно щёлкать, и так находят точку за пределами фигуры — приём, без которого
          не построить сечение.
        </li>
        <li>
          <b>Постройте отрезки.</b> В режиме «Построить отрезок» щёлкните по двум точкам. Начать отрезок можно и щелчком
          по грани — точка появится сама. После первого щелчка за курсором тянется пунктир: видно, куда ляжет отрезок,
          ещё до того, как вы его проведёте. Передумали — кнопка «отменить» под сценой или клавиша <kbd>Esc</kbd>. Если второго конца в сцене ещё нет, задайте его координатами в строке под
          сценой: так строится отрезок от точки на грани до произвольной точки пространства. Команда
          «убрать построенные» удаляет отрезки вместе с точками, которые появились именно при их построении;
          заранее поставленные и используемые в других местах точки остаются.
        </li>
        <li>
          <b>Двигайте точки мышью или пальцем.</b> В режиме «Перенести точку» те точки, которые можно взять, обведены
          голубым кружком. Точка на грани едет по своей грани, точка на круглом теле — по той же части его поверхности,
          точка на отрезке — вдоль него, а свободная точка и
          вершина ходят туда, куда указано переключателем «Переносить точку»: по горизонтали или вверх и вниз. Тем,
          кто работает с клавиатурой, то же самое даёт <kbd>Shift</kbd>, пока он зажат. Значения ложатся на узлы
          сетки — половинки у координат и четверти у параметров грани, — так что фигура остаётся точной. Середину и
          центр перетащить нельзя: их место задают другие точки.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('flat', el); }} aria-labelledby="help-h-flat">
        <h3 id="help-h-flat">Развёртка и проекция</h3>
      <ol className="help-list" start={7}>
        <li>
          <b>Разверните фигуру на плоскость.</b> Лента «Фигура | Развёртка | Проекция» над сценой выбирает, на что
          смотреть, а переключатель «фигура рядом» — держать ли объёмную фигуру рядом с плоским чертежом. Режим
          включён сразу и выключается этим переключателем: видно, где на развёртке лежит то, что вы построили на
          фигуре; чертежи при этом можно менять
          одним щелчком по ленте, сцена никуда не денется. Кнопка «Разложить» в рельсе показывает переход между ними движением: грани
          расходятся по сгибам и ложатся в плоскость, а буквы едут вместе с ними — вершина A разъезжается
          на три и при складывании съезжается обратно в одну точку. Ползунок рядом позволяет остановиться
          на полпути. Пока фигура раскрыта, точки по ней не ставятся: показана её копия в движении, а не
          сама модель, — но достаточно нажать любой режим работы, и фигура сложится сама.
          Если рядом построено круглое тело, в этой анимации оно остаётся на месте как
          пространственный контекст: гранями раскладывается многогранник, а выкройка
          цилиндра или конуса уже показана рядом на общем листе.
          Сгибы нарисованы пунктиром, разрезы — сплошной линией, а переключатель «длины»
          подписывает каждое ребро: по ним считают площадь поверхности и кратчайший путь. Развёртка не только
          картинка — на ней работают те же режимы: щёлкните по грани или по выкройке круглого тела в режиме «Поставить точку», и точка появится
          сразу и на развёртке, и на фигуре. Вершина попадает на развёртку по нескольку раз — так и должно быть,
          это её суть. Отрезок виден на развёртке настолько, насколько он лежит на поверхности: стороны сечения
          видны целиком, а диагональ внутри куба не показывается вовсе — её на поверхности нет.
        </li>
        <li>
          <b>Посмотрите вдоль нужного направления.</b> Вкладка «Проекция» строит выносной чертёж — то, с чего
          начинают половину задач на расстояния и углы: «спроецируем на плоскость основания», «посмотрим вдоль
          ребра». Список над чертежом выбирает, относительно чего смотреть. <b>Относительно грани</b> — взгляд
          перпендикулярно ей: грань видна в истинную величину, а вся фигура падает на её плоскость; у пирамиды
          так сразу видно, что вершина проецируется в центр основания. <b>Относительно вершины</b> — взгляд из
          неё в центр фигуры: у куба взгляд из <i>A</i> вдоль диагонали <i>AC</i>₁ даёт правильный шестиугольник,
          и становится понятно, откуда в кубе берётся шестиугольное сечение. Рёбра, закрытые телом, идут
          пунктиром; точка, лежащая в плоскости чертежа, закрашена, а спроецированная обведена кружком и
          подписана расстоянием до плоскости; если оно не выражается поддерживаемыми радикалами, перед числом стоит ≈. Две точки, попавшие в одно место, подписаны как на
          настоящем чертеже — <i>A</i>(<i>A</i>₁): сперва ближняя, за ней в скобках закрытая ею. Подписывается
          только то, что чертёж не сократил: длина — у линий, параллельных плоскости чертежа, прямой угол —
          уголком. У круглого тела переключатель «длины» подписывает точные радиус и высоту.
          Щёлкать по чертежу можно так же, как по развёртке: щелчок пускает луч и ставит точку на
          ближней грани или поверхности круглого тела. «Фигура рядом» включена сразу: в сцене видны сама плоскость чертежа и пунктирные лучи,
          по которым фигура на неё падает; переключатель позволяет убрать объёмную фигуру.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('style', el); }} aria-labelledby="help-h-style">
        <h3 id="help-h-style">Оформление</h3>
      <ol className="help-list" start={9}>
        <li>
          <b>Сделайте из фигуры чертёж.</b> Откройте «Оформление» под сценой. Там есть готовые виды «По умолчанию»,
          «Чистый чертёж», «Координатный» и «Каркас», а ниже — отдельные переключатели подписей, граней, невидимых линий, осей и сетки.
          Невидимые линии сразу рисуются пунктиром.
          Линии, закрытые телом, идут штриховыми — как их рисуют в учебнике. У куба штриховыми становятся три ребра при дальней вершине,
          а если повернуть камеру, штриховка сама переезжает на те рёбра, что ушли за фигуру. Проведённые
          отрезки тоже: диагональ внутри куба закрыта телом целиком, а лежащая в передней грани — видна
          вместе с ней. Линия, которая уходит за силуэт только частью, разделяется на сплошные и штриховые
          участки точно в местах смены видимости.
        </li>
        <li>
          <b>Размечайте построения цветом.</b> Щёлкните по полноразмерной строке отрезка слева: выбранная линия
          подсветится в сцене, а сверху откроется инспектор с продолжением, шестью цветами, толщиной и выбором
          «отрезок или вектор». У вектора явно показано направление <i>A → B</i>, а команда «Обратить вектор»
          меняет его на <i>B → A</i>, поэтому перестраивать линию не нужно. Рёбра фигуры и проведённые построения
          разделены на две группы: это происхождение линии, а не редактируемое оформление.
          Оформление одинаково видно в сцене, на развёртке и на выносном чертеже, сохраняется вместе с задачей
          и отменяется по Ctrl+Z.
        </li>
        <li>
          <b>Смотрите координаты.</b> Переключатель «Координаты» в меню «Оформление» подписывает каждую точку её координатами.
          Координаты одной точки видно и без него: наведите на неё курсор или коснитесь её — они появятся в углу
          сцены и будут меняться прямо во время переноса.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('task', el); }} aria-labelledby="help-h-task">
        <h3 id="help-h-task">История и задача</h3>
      <ol className="help-list" start={12}>
        <li>
          <b>Отменяйте смело.</b> Кнопки «Отменить» и «Вернуть» в верхней строке возвращают фигуру на шаг назад и
          вперёд; то же делают <kbd>Ctrl</kbd>+<kbd>Z</kbd> и <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>. Целое
          перетаскивание отменяется одним нажатием.
        </li>
        <li>
          <b>Соберите постановку.</b> Справа выберите, что найти: система подготовит редактируемый шаблон условия и
          нужные поля «Данных задачи». В режиме «Связанное с фигурой» точки, прямые, настоящие грани, параметры и
          поля задачи вставляются в цельный текст кнопкой «Вставить объект», через поиск, клавишу <kbd>@</kbd> или
          прямым выбором на сцене, развёртке или проекции. Они обновляются при переименовании и изменении размеров; недоступную ссылку
          можно заменить или удалить. Режим «Обычный текст» не синхронизируется со сценой. Вычисление в обоих
          режимах использует только карточки «Данные задачи», поэтому ошибка ссылки в тексте его не блокирует.
          Для цилиндра, конуса и шара можно отдельно выбрать объём или площадь полной
          поверхности и указать нужное тело списком. Вписанное и описанное тело не требуют
          особого типа задачи: решатель читает их точный радиус и высоту из самой сцены.
        </li>
        <li>
          <b>Разбирайте решение по шагам.</b> После расчёта ответ, шаги и подсказки на чертеже остаются скрыты.
          «Показать первый шаг» открывает выкладки по одной; щелчок по шагу подсвечивает в сцене именно то, о чём
          идёт речь — векторы, нормаль, дугу угла, перпендикуляр, сечение. Ответ открывается независимо, а
          кнопка «Показать ответ» в готовом решении открывает его отдельным явным действием. Новый расчёт всегда
          снова начинает со скрытого ответа; это состояние урока не сохраняется и не передаётся по ссылке.
          Выбранный чертёж и выключатели сцены сохраняются вместе с задачей, поэтому подготовленный урок открывается
          на другом компьютере с тем же оформлением. Если изменить фигуру или данные,
          прежнее решение исчезнет и площадка предложит решить задачу заново; переключение единицы длины <i>a</i> —
          не изменение задачи, решение просто пересчитывается на месте.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('save', el); }} aria-labelledby="help-h-save">
        <h3 id="help-h-save">Сохранение</h3>
      <ol className="help-list" start={15}>
        <li>
          <b>Сохраняйте.</b> Текущая работа автоматически записывается как черновик. Первый раз нажмите
          «Добавить в мои задачи» и введите имя. Открытая именованная задача затем обновляется одним нажатием
          «Сохранить изменения» или <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>S</kbd>, без окна. «Сохранить копию»
          остаётся отдельным действием, спрашивает имя и создаёт новую задачу. Имена уникальны без учёта регистра,
          а совпадение можно перезаписать только после предупреждения. Окно задач разделено вкладками «Мои задачи»
          и «Задачник»; в первой видны текущая работа, именованные задачи и пять недавних замен.
          При отказе хранилища появляется постоянное «Автосохранение недоступно» и действие «Экспортировать».
        </li>
        <li>
          <b>Читайте статус текущей задачи.</b> Верхняя строка относится только к открытой версии:
          «Только на устройстве», «Сохранено на устройстве — ждёт сеть» или «Сохранено в облаке».
          Ошибка отправки нажимается и запускает повтор, а общая очередь других задач показывается в аккаунте.
          Вход в аккаунт (кнопка справа вверху) не обязателен: без него площадка работает
          полностью, просто задачи остаются на этом устройстве. С аккаунтом они открываются и на
          другом; записывается всё равно сначала сюда, поэтому отсутствие сети работе не мешает.
          Пароля нет: вход подтверждает Google, VK ID или Яндекс ID — любой из трёх на выбор.
          Device-работы не отправляются при входе: они видны отдельно как «На этом устройстве», а
          «Добавить в аккаунт» копирует выбранную задачу, сохраняя оригинал.
          Там же раздел «Опубликованные ссылки» показывает онлайн-снимки с названием и датой,
          и адрес любого из них можно скопировать заново.
          Если облако отказалось принять изменение навсегда — например, кончилось место, — оно
          уходит из очереди в список «Не отправлено в облако» с причиной; работа на устройстве цела,
          а кнопка «Отправить заново» возвращает её в очередь, когда причина устранена.
          Если одна и та же сцена изменилась в двух местах, сохранятся обе — вторая появится
          рядом со свободным названием, а верхняя строка первой скажет «В облако не отправлено»:
          эту версию нужно сохранить заново, чтобы она уехала.
        </li>
        <li>
          <b>Делитесь ссылкой.</b> Кнопка «Поделиться» отдаёт <b>копию</b> сцены на текущий момент:
          получатель работает со своей, ваши дальнейшие правки к нему не попадут. До создания
          выберите способ. «Онлайн» даёт короткий облачный снимок, когда вы вошли в аккаунт и
          есть сеть; получателю для открытия нужны сайт и сеть. Такая ссылка работает всегда:
          отозвать её потом нельзя, поэтому площадка спрашивает подтверждение до публикации,
          а раздавать адрес классу можно спокойно — посреди урока он не перестанет открываться.
          «Данные в адресе» не требуют
          облачного снимка, но URL получается длинным и не содержит само приложение. Если он
          превышает безопасный предел, площадка предложит онлайн-вариант или экспорт файла,
          не выдавая такой адрес как готовую ссылку. Повторная онлайн-публикация всегда создаёт
          новый адрес и не меняет старый, а все выданные адреса перечислены в окне аккаунта.
          На чистой стартовой задаче копия открывается
          сразу. Если здесь уже есть работа или подготовленное оформление, площадка показывает
          названия обеих задач и ждёт выбора; заменённую работу можно вернуть из «Недавних замен».
          После «Открыть» или «Оставить текущую» ссылка убирается из адреса и не срабатывает снова
          при перезагрузке. При ошибке адрес остаётся для повтора; уже загруженная задача при
          сбое локального сохранения повторно не скачивается. Адрес можно убрать явной кнопкой.
        </li>
      </ol>
      </section>
      <p className="modal__lead">
        Мышь: левая кнопка — поворот, колесо — масштаб, правая кнопка или два пальца — перенос. На интерактивной доске
        всё то же делается пальцами, а клавиатура нигде не обязательна. Кнопки «сверху», «спереди», «сбоку» ставят
        камеру вдоль осей.
      </p>
      <div className="modal__footer">
        <Button variant="primary" onClick={onClose}>
          Понятно
        </Button>
      </div>
    </Modal>
  );
}
