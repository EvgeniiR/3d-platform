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
      if (event.key === 'Escape') {
        // The dialog is the top layer, so Escape stops here whether or not it closes
        // anything. The workspace behind it runs an Escape ladder of its own (`App.tsx`)
        // — cancel a construction, drop the selection, return to «Выбрать» — and one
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
      <p className="hint">Если передумаете — «Отменить» в строке под чертежом вернёт всё обратно.</p>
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

/**
 * Which of the three occasions is putting the current work aside.
 *
 * The mechanics are one: a document leaves the screen and the current work goes to the
 * draft. The words are not. A teacher who pressed «Новая задача» opens nothing, and a
 * button promising to open a scene under that question describes an action nobody asked
 * for. So the occasion is a parameter with its own title, explanation and button label,
 * not a third copy of the dialog — the promise that the work can be brought back is the
 * same for all three and therefore stays written once.
 */
export type ReplaceDocumentKind = 'scene' | 'share' | 'new-task';

const REPLACE_DOCUMENT_COPY: Record<ReplaceDocumentKind, { title: string; confirm: string; keep: string }> = {
  scene: { title: 'Открыть другую сцену?', confirm: 'Открыть сцену', keep: 'Оставить текущую работу' },
  share: { title: 'Открыть задачу из ссылки?', confirm: 'Открыть', keep: 'Оставить текущую' },
  'new-task': { title: 'Начать новую задачу?', confirm: 'Начать новую задачу', keep: 'Оставить текущую работу' },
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
  // Задачу из ссылки нельзя «просто закрыть»: пока на неё не ответили, площадка держит
  // её в руках. Остальные два случая начинает сам учитель, и отступить он вправе молча.
  const fromShare = kind === 'share';
  return (
    <Modal title={copy.title} onClose={onClose} dismissible={!fromShare}>
      {kind === 'share' ? (
        <p>Из ссылки: <b>«{incomingTitle}»</b>. Сейчас открыта: <b>«{currentTitle}»</b>.</p>
      ) : kind === 'new-task' ? (
        <p>Текущая работа уйдёт с экрана: заготовка останется прежней, а построенное на ней и условие будут очищены.</p>
      ) : <p>Текущая работа будет заменена на экране.</p>}
      {/* Замена — разрушительное действие, и отменяемым его делает именно эта фраза.
          Она верна для всех трёх случаев: любой из них сначала доводит текущую работу
          до черновика и до «Недавних замен» (`replaceDocument` в `App.tsx`) и только
          потом кладёт на экран другой документ. */}
      <p className="hint">Она останется в черновике и разделе «Недавние замены», поэтому её можно вернуть даже после перезагрузки.</p>
      <div className="confirm__actions">
        <Button variant="primary" onClick={() => { onConfirm(); if (!fromShare) onClose(); }}>{copy.confirm}</Button>
        <Button variant="ghost" onClick={onClose}>{copy.keep}</Button>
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
  /**
   * A teacher who has saved nothing yet has nothing to meet on «Мои задачи»: the tab can
   * only answer «Сохранённых задач нет.», while the ready-made task library sits behind a
   * neighbouring tab that says nothing about itself. So the dialog opens on whichever tab
   * actually has something in it — the library until this device holds the teacher's own
   * work, «Мои задачи» from then on. The check counts every kind of own work the tab
   * shows, not just named tasks: recent replacements and the device-only list are the
   * teacher's work too, and a tab holding them must not be skipped past.
   */
  const hasOwnWork = scenes.length > 0 || recovery.length > 0
    || deviceScenes.length > 0 || deviceDraft !== null;
  const [section, setSection] = useState<'mine' | 'library'>(hasOwnWork ? 'mine' : 'library');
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
  { id: 'sketch', title: 'Набросок' },
  { id: 'style', title: 'Оформление' },
  { id: 'task', title: 'История и задача' },
  { id: 'save', title: 'Сохранение' },
];

/**
 * Один раздел за раз.
 *
 * Раньше окно выкладывало все семь тем одним свитком — около сорока тысяч знаков, — а чипы
 * вверху были не переключателем, а закладкой: они прокручивали к заголовку, оставляя весь
 * остальной текст под ним. Читать такое некогда ни за столом, ни тем более у доски. Теперь
 * чипы — настоящая лента вкладок, и в разметке живёт ровно выбранный раздел, а не все
 * сразу: страница, которой не видно конца, не помогает, а отпугивает.
 *
 * Внутри раздела текст разобран на подзаголовки, короткие абзацы и списки. Ни один факт при
 * этом не выброшен — справка описывает поведение площадки, и «покороче» здесь означает
 * «читаемыми кусками», а не «меньше сказано».
 */
export function HelpModal({ onClose }: { onClose: () => void }): ReactNode {
  const [topic, setTopic] = useState<string>(HELP_TOPICS[0].id);
  const tabsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const current = HELP_TOPICS.find((item) => item.id === topic) ?? HELP_TOPICS[0];

  // Смена раздела возвращает тело окна к его началу. Иначе короткий раздел открывается
  // прокрученным вниз — на пустом месте под собственным текстом, — и выглядит пустым.
  useEffect(() => {
    const body = panelRef.current?.closest('.modal__body');
    if (body) body.scrollTop = 0;
  }, [topic]);

  return (
    <Modal title="Как работать с площадкой" onClose={onClose}>
      {/* Не обычные якоря: адрес вкладки уже несёт share-ссылку задачи в hash,
          и href="#..." увёл бы его в сторону. */}
      <div
        ref={tabsRef}
        className="help-topics"
        role="tablist"
        aria-label="Темы справки"
        onKeyDown={(event) => {
          // Лента вкладок слушается стрелок, Home и End — так её ждут с клавиатуры.
          // Фокус переезжает на выбранную вкладку сам: у ленты один вход по Tab, и
          // без переноса фокуса стрелки перестали бы работать после первого же шага.
          const index = HELP_TOPICS.findIndex((item) => item.id === topic);
          const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
          const next = step !== 0 ? (index + step + HELP_TOPICS.length) % HELP_TOPICS.length
            : event.key === 'Home' ? 0
              : event.key === 'End' ? HELP_TOPICS.length - 1 : -1;
          if (next < 0) return;
          event.preventDefault();
          event.stopPropagation();
          const id = HELP_TOPICS[next].id;
          setTopic(id);
          tabsRef.current?.querySelector<HTMLButtonElement>(`#help-tab-${id}`)?.focus();
        }}
      >
        {HELP_TOPICS.map((item) => {
          const active = item.id === current.id;
          return (
            <button
              key={item.id}
              id={`help-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`help-panel-${item.id}`}
              tabIndex={active ? 0 : -1}
              className={`help-topics__item${active ? ' is-active' : ''}`}
              onClick={() => setTopic(item.id)}
            >
              {item.title}
            </button>
          );
        })}
      </div>

      {/* Название раздела не повторяется заголовком: нажатая вкладка стоит прямо над
          панелью и никуда не уезжает, а `aria-labelledby` уже отдаёт ей имя панели.
          Заголовки внутри — `h3` под `h2` самого окна, без пропуска уровня. */}
      <div
        ref={panelRef}
        className="help-panel"
        role="tabpanel"
        id={`help-panel-${current.id}`}
        aria-labelledby={`help-tab-${current.id}`}
        tabIndex={0}
      >
        <HelpTopicBody id={current.id} />
      </div>

      {/* Общая для всех разделов памятка об управлении: она не про одну тему, поэтому
          стоит под лентой разделов, а не внутри какого-то одного из них. */}
      <p className="modal__lead help-note">
        Мышь: левая кнопка — поворот, колесо — масштаб, правая кнопка с протяжкой или два пальца — перенос;
        неподвижный правый щелчок выбирает объект и открывает меню его действий. На интерактивной доске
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

/** Текст одного раздела справки. Строится только выбранный — остальные шести не существует. */
function HelpTopicBody({ id }: { id: string }): ReactNode {
  switch (id) {
    case 'start':
      return (
        <>
          <h3>Постройте фигуру</h3>
          <ol className="help-list">
            <li>
              Левая колонка сначала показывает короткий обзор фигуры и построений. Нажмите
              «Изменить», чтобы выбрать заготовку (куб, призма, пирамида, тетраэдр, октаэдр), задать
              размеры или открыть координаты.
            </li>
            <li>«+ Добавить» создаёт точку, окружность или круглое тело.</li>
            <li>
              «Все объекты» открывает список с поиском: построенное в нём стоит впереди, а вершины,
              рёбра и грани самой фигуры — отдельными группами.
            </li>
          </ol>
          <p>
            Фигура перестраивается сразу, нажимать ничего не нужно. Любую координату можно поправить
            прямо в таблице.
          </p>
          <p>
            Размеры можно менять и посреди разбора: всё построенное поверх — дополнительные точки,
            отрезки, условие — остаётся на месте и переезжает вместе с вершинами. Если новая
            заготовка держаться уже не на чем (другая фигура, другое число сторон основания),
            площадка сначала спросит и перечислит, что пропадёт.
          </p>
          <p>
            Грани фигуры площадка считает сама — как выпуклую оболочку вершин, — поэтому вершину
            можно свободно двигать: фигура перестроится за ней. Если вершина оказалась внутри тела
            или внутри грани, полоса под чертежом скажет об этом и вернёт всё как было. Вернуть
            вершины к заготовке можно кнопкой «Вернуть заготовку».
          </p>
          <p>
            Для произвольного выпуклого многогранника возьмите «Пустую сцену» и добавляйте вершины.
            Команда «Новая задача» в верхней строке очищает построенное и условие.
          </p>

          <h3>Цилиндр, конус и шар в редакторе фигуры</h3>
          <p>
            У цилиндра, конуса и шара вершин нет. Их редактор предлагает «Начать отдельный
            многогранник» только как явное действие: такие вершины строят вторую фигуру рядом с
            телом и не изменяют само тело; обычную точку создаёт «+ Добавить».
          </p>

          <h3>Инспектор объекта</h3>
          <p>
            Щелчок по объекту на любом чертеже открывает его инспектор: там его точные размеры —
            длина ребра, площадь и периметр грани, объём и поверхность тела, — оформление и действия
            над ним.
          </p>
          <p>
            Построения в инспекторе — переключатели: если центр грани, окружность, ось цилиндра или
            полюс шара уже построены, та же кнопка предлагает их убрать.
          </p>
          <p>
            Центр грани и точка на грани — разные построения: центр однозначен и определён формой
            грани, а точка задана долями по двум рёбрам, её можно перенести, и таких точек бывает
            много.
          </p>

          <h3>Место для чертежа и режим показа</h3>
          <p>
            На ноутбуке боковые панели открываются по одной кнопками «Построение» и «Задача и
            решение», чтобы не отнимать ширину у чертежа.
          </p>
          <p>
            «Режим показа» в верхней строке убирает её же и оставляет максимум места для урока;
            левая панель показывает только обзор, правая — готовое условие и решение, а изменить
            фигуру или данные нельзя. Выйти можно кнопкой «Завершить показ» над сценой.
          </p>
          <p>
            Рельс инструментов в показе оставляет только «Разложить»: построения там запрещены, а
            кнопки, которые ничего не могут, показывать классу незачем. Ширину рельса показ не
            меняет, поэтому чертёж не съезжает ни при входе, ни при выходе.
          </p>

          <h3>Пишите точные значения</h3>
          <p>
            В полях понимаются дроби и корни: <code>5/2</code>, <code>√3</code>, <code>2√3</code>,{' '}
            <code>(1+√5)/2</code>, <code>4cos(30)</code>. Ответ тоже получится точным: не «0,4714», а
            arccos(√2⁄3).
          </p>
          <p>
            Список «Единица длины» в обзоре левой колонки задаёт, в чём записаны размеры всего
            документа. «см» и другие единицы просто подписывают ответ: расстояние получит см,
            площадь — см², объём — см³.
          </p>
          <p>
            «Масштаб a» — для задач без чисел: все размеры становятся коэффициентами при одном
            <i> a &gt; 0</i>, и решение начинается с шага нормировки. Углы не зависят ни от того, ни
            от другого. Несколько независимых буквенных размеров площадка намеренно не вводит.
          </p>
        </>
      );

    case 'points-segments':
      return (
        <>
          <h3>Добавьте точки построением</h3>
          <p>В «Добавить объект → Точка» задаются:</p>
          <ul className="help-list">
            <li>середины рёбер, точки деления в отношении, центры граней, точка по координатам;</li>
            <li>проекция точки на плоскость грани и на прямую;</li>
            <li>точка, симметричная данной относительно точки или относительно плоскости грани;</li>
            <li>
              для цилиндра с конусом — точка окружности основания под углом и точка боковой
              поверхности по углу и доле высоты;
            </li>
            <li>
              у шара — точка по широте и долготе (углы кратны 15°: только для таких углов косинус
              записывается точно).
            </li>
          </ul>
          <p>
            У поставленной точки эти величины правятся числом прямо в её строке. Все они остаются
            верными при изменении размеров, потому что заданы построением, а не координатами.
          </p>
          <p>
            Отсюда берутся основание высоты пирамиды и точка касания вписанного шара с гранью — это
            проекция его центра на грань; у точки на сфере в её инспекторе есть кнопка «Добавить
            диаметрально противоположную».
          </p>
          <p>
            Отдельный способ «центр многогранника» доступен для объёмной центрально-симметричной
            фигуры и правильного тетраэдра. Для остальных фигур площадка не выдаёт среднее вершин за
            несуществующий общий центр и предлагает выбрать конкретный центр грани или центроид.
          </p>

          <h3>Ставьте точки щелчком по фигуре</h3>
          <p>
            Точку можно и поставить прямо в сцене: выберите в рельсе «Поставить точку» и щёлкните по
            грани. Пока вы ведёте курсор, кружок показывает, где именно окажется точка, а подпись
            рядом — чем она станет.
          </p>
          <ul className="help-list">
            <li>
              Щёлкнули рядом с ребром — получится точка на ребре: «на ребре AB, 1 : 3 от A», как в
              условии задачи.
            </li>
            <li>
              Щёлкнули внутри грани — точка на грани, и её место задают две доли вдоль рёбер: «1/4 по
              AB, 3/4 по AA₁».
            </li>
            <li>Вершина и середина ребра узнаются отдельно.</li>
          </ul>
          <p>
            Центр создаётся только для настоящей грани многогранника: как пересечение медиан
            треугольника, диагоналей параллелограмма или центр симметрии точно распознанного
            правильного многоугольника. Для остальных граней площадка объясняет, почему центр не
            определён.
          </p>
          <p>
            Переключатель «К характерным точкам» поверх сцены всё это отключает и ставит точку ровно
            под курсором. Если в этом месте точка уже есть, площадка возьмёт её, а не поставит вторую
            поверх.
          </p>
          <p>
            Если выключить «Заливка поверхностей», сцена станет каркасной: по незалитой поверхности —
            и грани, и круглого тела — точки больше не ставятся, зато можно выбрать дальнее ребро
            прямо сквозь фигуру, а тело выбирается его очерком. То же правило действует при
            построении отрезка.
          </p>

          <h3>Точки на цилиндре, конусе и шаре</h3>
          <p>
            Цилиндр, конус и шар тоже кликабельны: щелчок создаёт точку на выбранном основании,
            боковой поверхности или сфере. Такая точка остаётся на теле при изменении его размеров и
            может быть концом отрезка. До щелчка выбранная часть поверхности подсвечивается, кружок
            показывает место будущей точки, а подпись — её точные координаты.
          </p>
          <p>
            Привязка работает и здесь, но по углам, а не по долям: щелчок ложится на лестницу в 15°,
            и точка получает имя, которое можно прочесть в условии.
          </p>
          <ul className="help-list">
            <li>
              На шаре порознь округляются широта и долгота: «на экваторе», «на широте 45°, долгота
              30° от оси Ox», а у полюса — «верхняя точка».
            </li>
            <li>
              На боковой поверхности это угол вокруг оси и доля высоты: щелчок на трети высоты даёт
              точку, делящую образующую 1 : 2.
            </li>
            <li>
              Щелчок у самого края основания садится на нарисованную окружность, а не съезжает внутрь
              круга.
            </li>
          </ul>
          <p>
            Углы, кратные 15°, взяты потому, что только для них косинус записывается радикалами
            точно; вписанный пятиугольник с его 72° площадка честно не умеет.
          </p>
          <p>
            Те же характерные точки ставит инспектор тела кнопками, вместе с осью цилиндра и конуса.
            Там же команда «Построить осевое сечение» сразу проводит прямоугольник цилиндра или
            треугольник конуса. Команда «Подготовить поперечное сечение» ставит три точные точки,
            выбирает тело и заполняет секущую плоскость. У шара таких команд нет, потому что у него
            не выбрана единственная ось.
          </p>

          <h3>Выбирайте объект прямо на чертеже</h3>
          <p>
            В режиме «Выбрать» щёлкните вершину, ребро, грань, окружность или круглое тело — слева
            откроются только свойства выбранного объекта, а он подсветится одновременно на фигуре,
            развёртке и проекции. У грани уже построенная вписанная или описанная окружность
            показывается кнопкой «Убрать окружность».
          </p>
          <p>
            Крупные кнопки инспектора и «Выбрать на чертеже» в правой колонке остаются вторым путём к
            тому же самому — на интерактивной доске к ним прибавляется меню объекта под пальцем.
          </p>
          <p>
            Чтобы задать вопрос сразу по двум объектам, удерживайте <kbd>Ctrl</kbd> или{' '}
            <kbd>Cmd</kbd> при втором щелчке либо нажмите крупную кнопку «Выбрать второй объект» в
            инспекторе. Две прямые предлагают «Найти угол между прямыми», а точка с гранью — «Найти
            расстояние до плоскости». Оба объекта подсвечиваются на всех чертежах; промах во время
            выбора второго не снимает первый.
          </p>
          <p>
            Строка под чертежом называет выбранное математически — например, «грань AA₁B₁B» — и
            подсказывает ровно одно следующее построение. После его выполнения строка переходит к
            следующему доступному действию. Начатый инструмент, выбор данных или ошибка всегда важнее
            этой подсказки.
          </p>

          <h3>Меню объекта — тот же инспектор, только под рукой</h3>
          <p>Его открывают тремя способами, и меню получается одно и то же:</p>
          <ul className="help-list">
            <li>правый щелчок мышью;</li>
            <li>долгое нажатие пальцем — полсекунды на объекте, не сдвигая палец;</li>
            <li>
              клавиша Menu либо <kbd>Shift</kbd>+<kbd>F10</kbd> для выделенного объекта.
            </li>
          </ul>
          <p>
            С клавиатуры меню встаёт у самой подсветки объекта, а если ничего не выделено — посреди
            холста и говорит о чертеже. <kbd>Esc</kbd> закрывает меню и возвращает клавиши чертежу,
            ничего больше не сбрасывая. Меню выбирает объект так же, как левый щелчок, и подписано
            его именем: «Вершина B₁», «Грань AA₁B₁B», «Шар».
          </p>
          <p>
            Первыми идут поля условия, которые этот объект заполняет: «В условие: Первая прямая
            (0/2)». Их ровно столько, сколько незаполненных полей его принимают, и поле, которое ждёт
            выбора сейчас, стоит первым и так и подписано. Вершина ложится в поле одной точкой,
            счётчик в подписи показывает набранное; ребро и отрезок заполняют поле прямой сразу
            обоими концами; грань предлагается только там, где ждут плоскость, круглое тело — только
            там, где ждут тело. Когда поле наберёт своё, очередь сама перейдёт к следующему
            незаполненному.
          </p>
          <p>
            Если перед этим вы построили, например, середину или центр грани, а новый объект
            поддерживает то же построение, самым первым пунктом появляется «Повторить: середину» или
            «Повторить: центр грани». Пункт выполняет обычное действие именно для нового объекта и
            отделён от полного списка чертой. Когда построение уже есть, недоступно или к объекту не
            относится, повтора нет. Новый документ очищает эту короткую память; вход и выход из
            режима показа её сохраняет, чтобы продолжить тот же урок.
          </p>
          <p>
            Дальше в меню — первые действия инспектора того же объекта, теми же словами и в том же
            порядке: начало отрезка, перенос, середина ребра или отрезка, «Сделать жирным»,
            построения грани, ось тела.
          </p>
          <p>
            Вдобавок меню действует там, куда нажали: у грани, у поверхности круглого тела и у линии
            есть пункт «Поставить точку здесь». Точка встаёт ровно под курсором — с той же привязкой
            к характерным точкам, что и обычный щелчок, — а инструмент остаётся прежним:
            переключаться и целиться заново не нужно. Одно нажатие <kbd>Ctrl</kbd>+<kbd>Z</kbd> её
            убирает. У меню, открытого с клавиатуры, точки нажатия нет, поэтому нет и этого пункта.
          </p>
          <p>
            У грани и у вершины меню умеет ещё одно: «Смотреть на эту грань» и «Смотреть из этой
            вершины» открывают вкладку «Проекция» и строят выносной чертёж по этому самому объекту.
            Когда чертёж уже так и построен, а вкладка открыта, пункта нет — менять нечего.
          </p>
          <p>
            Последним обычным пунктом стоит «Свойства…» — этот пункт открывает инспектор объекта
            целиком; удаление отделено чертой и стоит внизу, а удаление с зависимостями всё равно
            сначала спросит. Меню не предлагает перейти в режим, в котором уже работают.
          </p>
          <p>
            Щелчок мимо фигуры даёт меню самого чертежа: «Отменить последнее», «Вписать фигуру»,
            «Изометрия», «Разложить». Пункты меню рассчитаны на палец: при грубом указателе их высота
            вырастает вместе со всеми целями площадки. Долгое нажатие не мешает остальным жестам:
            палец, сошедший с места, поворачивает сцену, а в режиме «Двигать точки» нажатие на самой
            точке по-прежнему её переносит.
          </p>

          <h3>Ставьте точки на отрезках</h3>
          <p>
            Щелчок в режиме «Поставить точку» работает не только по грани: по ребру, по проведённой
            диагонали, по любому отрезку внутри фигуры — в том числе внутри шара или за гранью: линия
            нарисована, значит по ней и щёлкают.
          </p>
          <p>
            Если два отрезка пересекаются, щелчок рядом с пересечением даёт именно точку пересечения
            — она останется в нём, как бы вы потом ни двигали вершины.
          </p>
          <p>
            Выберите строку отрезка в левой колонке и включите в инспекторе «Продолжить как прямую»:
            пунктир пойдёт за оба конца. По нему тоже можно щёлкать, и так находят точку за пределами
            фигуры — приём, без которого не построить сечение.
          </p>

          <h3>Постройте отрезки</h3>
          <p>
            В режиме «Построить отрезок» щёлкните по двум точкам. Начать отрезок можно и щелчком по
            грани — точка появится сама. После первого щелчка за курсором тянется пунктир: видно,
            куда ляжет отрезок, ещё до того, как вы его проведёте. Передумали — кнопка «отменить» под
            сценой или клавиша <kbd>Esc</kbd>.
          </p>
          <p>
            Если второго конца в сцене ещё нет, задайте его координатами в строке под сценой: так
            строится отрезок от точки на грани до произвольной точки пространства.
          </p>
          <p>
            Команда «убрать построенные» удаляет отрезки вместе с точками, которые появились именно
            при их построении; заранее поставленные и используемые в других местах точки остаются.
          </p>

          <h3>Двигайте точки мышью или пальцем</h3>
          <p>
            В режиме «Перенести точку» те точки, которые можно взять, обведены голубым кружком. Точка
            на грани едет по своей грани, точка на круглом теле — по той же части его поверхности,
            точка на отрезке — вдоль него, а свободная точка и вершина ходят туда, куда указано
            переключателем «Переносить точку»: по горизонтали или вверх и вниз. Тем, кто работает с
            клавиатурой, то же самое даёт <kbd>Shift</kbd>, пока он зажат.
          </p>
          <p>
            Значения ложатся на узлы сетки — половинки у координат и четверти у параметров грани, —
            так что фигура остаётся точной. Середину и центр перетащить нельзя: их место задают
            другие точки.
          </p>
        </>
      );

    case 'flat':
      return (
        <>
          <h3>Разверните фигуру на плоскость</h3>
          <p>
            Лента «Фигура | Развёртка | Проекция» над сценой выбирает, на что смотреть, а
            переключатель «фигура рядом» — держать ли объёмную фигуру рядом с плоским чертежом. Режим
            включён сразу и выключается этим переключателем: видно, где на развёртке лежит то, что вы
            построили на фигуре; чертежи при этом можно менять одним щелчком по ленте, сцена никуда
            не денется.
          </p>
          <p>
            Кнопка «Разложить» в рельсе инструментов слева показывает переход между ними движением:
            грани расходятся по сгибам и ложатся в плоскость, а буквы едут вместе с ними — вершина A
            разъезжается на три и при складывании съезжается обратно в одну точку. Ползунок рядом
            позволяет остановиться на полпути.
          </p>
          <p>
            Пока фигура раскрыта, точки по ней не ставятся: показана её копия в движении, а не сама
            модель, — но достаточно нажать любой режим работы, и фигура сложится сама. В полностью
            раскрытом положении весь лист автоматически помещается в кадр, оси и сетка скрываются;
            после складывания возвращается ровно прежний ракурс камеры.
          </p>
          <p>
            Для конуса та же кнопка изометрически раскрывает боковую поверхность в сектор, а круг
            основания переносит как жёсткую деталь; в конце они точно совпадают с выкройкой на
            вкладке «Развёртка». Если рядом есть многогранник, его грани и все видимые конусы
            движутся одной командой на общий лист. Цилиндр и шар во время такого показа остаются
            пространственным контекстом: у цилиндра пока доступна статическая выкройка, а сферу
            нельзя развернуть без искажений.
          </p>
          <p>
            Сгибы нарисованы пунктиром, разрезы — сплошной линией, а переключатель «длины»
            подписывает каждое ребро и каждый видимый проведённый по поверхности отрезок. Если один
            отрезок попал на несколько частей выкройки, его длина написана один раз.
          </p>
          <p>
            Развёртка не только картинка — на ней работают те же режимы: щёлкните по грани или по
            выкройке круглого тела в режиме «Поставить точку», и точка появится сразу и на развёртке,
            и на фигуре. Вершина попадает на развёртку по нескольку раз — так и должно быть, это её
            суть. Отрезок виден на развёртке настолько, насколько он лежит на поверхности: стороны
            сечения видны целиком, а диагональ внутри куба не показывается вовсе — её на поверхности
            нет.
          </p>

          <h3>Посмотрите вдоль нужного направления</h3>
          <p>
            Вкладка «Проекция» строит выносной чертёж — то, с чего начинают половину задач на
            расстояния и углы: «спроецируем на плоскость основания», «посмотрим вдоль ребра».
          </p>
          <p>
            Основание задаётся двумя путями: списком над чертежом или прямо с фигуры — правый щелчок
            по грани даёт пункт «Смотреть на эту грань», по вершине — «Смотреть из этой вершины»,
            вкладка открывается сама, а список показывает выбранное.
          </p>
          <ul className="help-list">
            <li>
              <b>Относительно грани</b> — взгляд перпендикулярно ей: грань видна в истинную величину,
              а вся фигура падает на её плоскость; у пирамиды так сразу видно, что вершина
              проецируется в центр основания.
            </li>
            <li>
              <b>Относительно вершины</b> — взгляд из неё в центр фигуры: у куба взгляд из <i>A</i>{' '}
              вдоль диагонали <i>AC</i>₁ даёт правильный шестиугольник, и становится понятно, откуда
              в кубе берётся шестиугольное сечение.
            </li>
          </ul>
          <p>
            Рёбра, закрытые телом, идут пунктиром; точка, лежащая в плоскости чертежа, закрашена, а
            спроецированная обведена кружком и подписана расстоянием до плоскости; если оно не
            выражается поддерживаемыми радикалами, перед числом стоит ≈.
          </p>
          <p>
            Две точки, попавшие в одно место, подписаны как на настоящем чертеже — <i>A</i>(<i>A</i>₁):
            сперва ближняя, за ней в скобках закрытая ею. Подписывается только то, что чертёж не
            сократил: длина — у линий, параллельных плоскости чертежа, прямой угол — уголком. У
            круглого тела переключатель «длины» подписывает точные радиус и высоту.
          </p>
          <p>
            Щёлкать по чертежу можно так же, как по развёртке: щелчок пускает луч и ставит точку на
            ближней грани или поверхности круглого тела. «Фигура рядом» включена сразу: в сцене видны
            сама плоскость чертежа и пунктирные лучи, по которым фигура на неё падает; переключатель
            позволяет убрать объёмную фигуру.
          </p>
        </>
      );

    case 'sketch':
      return (
        <>
          <h3>Нарисуйте условный чертёж, как в задачнике</h3>
          <p>
            Вкладка «Набросок» — отдельная плоская страница документа, а не ещё один вид фигуры: она
            не вращается и работает даже в пустом документе, без единой точной фигуры, — так учитель
            обычно и начинает работу прямо с текста задачника.
          </p>
          <p>
            Она работает независимо от объёмной фигуры и не использует её точки: если фигура в
            документе есть, набросок всё равно остаётся своим, отдельным рисунком, а не ещё одним
            видом фигуры.
          </p>
          <p>
            Если в документе есть фигура, переключатель «фигура рядом» ставит её вторым чертежом
            прямо здесь — размечать уже построенное, глядя на него, а не по памяти. Пока обе панели
            показаны, над левой колонкой стоит ещё один переключатель, «Набросок / Построение»: он
            решает, чья это колонка и чей рельс инструментов прямо сейчас, — на «Построении» рельс
            и колонка снова фигуры, вплоть до «Перенести» и её каталога объектов, а щёлкнуть на
            наброске в это время нечем, кроме общих с фигурой инструментов.
          </p>
          <p>
            Обзор колонки «Набросок» держит два действия сразу над готовой схемой и пустым чертежом:
            «Готовые схемы» вставляет одну из шести заготовок; «Очистить набросок» стоит следом, за
            чертой, — она стирает, поэтому отделена от вставки. Она видна, пока на чертеже есть хоть
            один объект, и спрашивает подтверждения, если есть что терять — этим стирается сам
            набросок, а не фигура.
          </p>
          <p>
            Начать документ вовсе без объёмной фигуры можно из списка заготовок многогранника
            («Изменить → Шаблон многогранника → Пустая сцена») — оттуда же, откуда выбирают куб или
            призму.
          </p>

          <h3>Инструменты в рельсе слева</h3>
          <ul className="help-list">
            <li>
              «Поставить точку» и «Линия / ломаная» ставят точки наброска и соединяют их — в своём,
              отдельном от фигуры пространстве имён, снова с буквы A.
            </li>
            <li>
              «Облако плоскости» одним движением от одного угла до другого рисует неровное
              подписываемое буквой облако — условное обозначение плоскости, а не многоугольник с
              вершинами. Щелчок по месту, где облака накладываются друг на друга, всегда выбирает
              наименьшее из них по площади, поэтому маленькое облако внутри большого не теряется
              навсегда.
            </li>
            <li>
              «Надпись» сразу ставит и выбирает надпись, и курсор становится в её текстовое поле
              слева — печатать можно немедленно, без отдельного щелчка в режиме «Выбрать».
            </li>
          </ul>
          <p>
            После второй точки линия не заканчивает работу: её новый конец становится началом
            следующего звена. Так ломаная или многоугольник строятся последовательными щелчками;
            видимая кнопка «Завершить ломаную», повторный щелчок по последнему концу или Escape
            останавливают цепочку.
          </p>

          <h3>Выбор, группа и перенос</h3>
          <p>
            В режиме «Выбрать» объект можно сразу тянуть, без отдельного перехода в «Перенести».
            Протяжка по пустому месту выбирает рамкой; если фон занят большим объектом, начните рамку
            с зажатым <kbd>Shift</kbd> или включите «Несколько».
          </p>
          <p>
            Shift/Ctrl/⌘ и этот переключатель также добавляют объекты тапами; выбранная группа
            двигается, дублируется и удаляется вместе.
          </p>
          <p>
            «Объекты наброска» открывает доступный с клавиатуры список всего чертежа: там можно
            выбрать невидимый под пальцем объект или собрать группу. Стрелки клавиатуры двигают
            выбранное, Shift+стрелка — крупным шагом.
          </p>

          <h3>Размеры, подписи и области</h3>
          <p>
            У окружности и облака после выбора появляются ручки размера и поворота, а в свойствах —
            точные поля ширины, высоты и угла. Ручки остаются одного экранного размера при любом
            масштабе.
          </p>
          <p>
            В свойствах точки, линии, угла и облака можно скрыть принадлежащую объекту подпись или
            точно сместить её по X/Y; «Сбросить положение» возвращает автоматическое место. Подпись
            продолжает двигаться вместе со своим объектом.
          </p>
          <p>
            Из трёх и более выбранных точек можно создать лёгкую заливку или штриховку области —
            грань либо сечение. У карандашного штриха включается стрелка на конце, превращая его в
            кривую выноску.
          </p>

          <h3>Свойства линии и её удаление</h3>
          <p>
            Штрих, засечки равенства и стрелки параллельности — не отдельные инструменты, а явные
            варианты на уже выбранной линии: щёлкните её в режиме «Выбрать», и под холстом появится
            быстрая панель, а слева откроются все свойства с этими вариантами и кнопкой «Удалить
            линию» — тем же способом, что и свойства объектов фигуры.
          </p>
          <p>
            «Удалить линию» убирает и её концы, если они появились именно из-за неё — щелчком по
            пустому месту в инструменте «Линия / ломаная» — и больше ни одна линия их не держит;
            заранее поставленные инструментом «Поставить точку» точки, как и концы, ещё нужные другой
            линии, остаются — та же логика, что и у команды «убрать построенные» на отрезках фигуры.
          </p>
          <p>Набросок входит в отмену и автосохранение на общих основаниях с фигурой.</p>

          <h3>Стройте по опорным направлениям</h3>
          <p>
            Пока линия наброска ещё рисуется, чертёж сам подсказывает чистый угол: указатель тянется
            к горизонтали, вертикали или диагонали от начальной точки, к направлению уже нарисованной
            линии — тогда новая линия выходит по-настоящему параллельной ей — или к её прямому
            продолжению.
          </p>
          <p>
            Указатель так же тянется к уровню другой точки чертежа — по строке или по столбцу, как
            «умные направляющие» в графических редакторах; ловятся только точки не дальше четырёх
            пятых видимого листа, иначе подсказку не на что было бы посмотреть.
          </p>
          <p>
            Если построение при этом ещё и попадает в чистый угол, обе подсказки складываются, а не
            спорят: линия выходит и по нужному направлению, и её свободный конец — ровно на уровне
            выбранной точки, за один и тот же жест.
          </p>
          <p>
            Пока подсказка действует, видна направляющая, а для параллели, продолжения и выравнивания
            ещё и сама линия или точка, на которую она опирается, подсвечена отдельно; если сработали
            сразу обе подсказки, видно две направляющие и подсвечены оба источника, чтобы было
            понятно, что объясняет положение. Захваченный конец рисуется сплошной точкой,
            непойманный — пунктирной, поэтому видно ещё до тапа, сработала ли подсказка.
          </p>
          <p>
            Указатель так же тянется к уже поставленной точке — вторая точка рядом с существующей не
            заведёт безымянного двойника, а возьмёт саму точку. Можно привязаться к центру и контуру
            окружности или эллипса, к пересечению линии с окружностью и двух окружностей.
          </p>
          <p>Оба переключателя стоят рядом, одной плашкой прямо над чертежом.</p>
          <ul className="help-list">
            <li>
              «К опорным направлениям» видно в инструментах «Поставить точку» и «Линия / ломаная» и
              включено по умолчанию: чертёж из задачника почти весь состоит из прямых углов,
              параллелей и линий на одном уровне.
            </li>
            <li>
              «Привязка к сетке» решает, встаёт ли новая точка на линии сетки, которые видно под
              чертежом; шаг сетки меняется с приближением, и на кадре, которым страница открывается,
              он равен шагу перетаскивания точки фигуры.
            </li>
          </ul>
          <p>
            Переключатели отвечают за разное, но работают вместе: направление или уровень решает,
            куда идёт линия, а сетка — насколько далеко, сдвигая точку вдоль пойманной прямой до
            ближайшей линии сетки. Поэтому линия, проведённая ровно горизонтально, кончается на узле
            сетки так же, как и проведённая под произвольным углом.
          </p>
          <p>
            «Привязка к сетке» видна ещё и в «Надписи»: у надписи нет направления, но есть место, и
            оно тоже квантуется.
          </p>

          <h3>Покажите тип линии, глубину и отношения явно</h3>
          <p>
            У выбранной линии можно выбрать «отрезок», «луч», «прямая» или «вектор» ещё до
            построения; выбранный вид сохраняется для следующих линий. У луча и вектора можно
            развернуть направление. Знак перпендикулярности и его конец задаются в свойствах линии.
          </p>
          <p>
            Полностью скрытая линия остаётся обычным штриховым стилем. Для частичного перекрытия
            нажмите «Выбрать плоскости на чертеже», отметьте подсвеченные облака прямо на холсте и
            подтвердите «Готово»; Escape отменит выбор. Для перпендикуляра плоскость выбирается там
            же, одним тапом.
          </p>
          <p>
            Только часть внутри контура облака станет пунктирной, снаружи линия останется сплошной и
            будет обновляться при переносе или изменении размера. Одно визуальное пересечение этого
            не включает: линия может лежать в плоскости и должна остаться сплошной.
          </p>

          <h3>Навигация по листу</h3>
          <p>
            Навигация не зависит от инструмента: колесо масштабирует, средняя кнопка с протяжкой
            двигает лист, двумя пальцами лист одновременно двигается и масштабируется.
          </p>
          <p>
            У масштаба есть предел в обе стороны: лист отдаляется, пока виден весь чертёж и запас
            вокруг него, и приближается до самого мелкого шага сетки — на пределе кнопка «+» или «−»
            гаснет.
          </p>
          <p>
            Тем же занят отдельный инструмент «Обзор» в самом верху рельса: в нём протяжка мышью или
            пальцем двигает лист и ничего не строит, а начатая ломаная его переживает — вернувшись к
            «Линии», её можно дорисовать.
          </p>

          <h3>Начните с готовой схемы</h3>
          <p>
            Кнопка «Готовые схемы» в обзоре колонки «Набросок» открывает библиотеку из шести типовых
            конфигураций задачника: два перпендикуляра к плоскости, треугольник, разрезанный линией,
            параллельной стороне, прямая и плоскость с параллельной парой, квадрат и трапеция вне
            одной плоскости, три параллельных отрезка через плоскость, средние линии четырёхугольника.
          </p>
          <p>
            У каждой — своё превью, поэтому видно, что это за схема, ещё до вставки. Вставка заменяет
            набросок целиком одним нажатием и одним шагом отмены; если на чертеже уже что-то
            нарисовано, площадка спросит подтверждения, прежде чем заменить его.
          </p>

          <h3>Набросок — иллюстрация, а не измерение</h3>
          <p>
            У его точек нет координат, которые можно было бы использовать в решателе, а сам он
            никогда не предлагается в «Выбрать на чертеже» при заполнении условия задачи: это разные
            вещи — то, что доказывает решение, и то, что иллюстрирует условие.
          </p>
          <p>
            Поэтому и нарисован он нарочно иначе, чем точная фигура: тёплые карандашные тона и
            рукописная кривая у облака, а не заливка и материалы объёмной сцены, — чтобы условную
            картинку нельзя было принять за посчитанную модель.
          </p>
          <p>
            Экспорт наброска в изображение стоит в плане, но ещё не входит в эту версию площадки.
          </p>
        </>
      );

    case 'style':
      return (
        <>
          <h3>Сделайте из фигуры чертёж</h3>
          <p>
            Откройте «Оформление» под сценой. Там есть готовые виды «По умолчанию», «Чистый чертёж»,
            «Координатный» и «Каркас», а ниже — отдельные переключатели подписей, заливки
            поверхностей, невидимых линий, осей и сетки.
          </p>
          <p>
            Невидимые линии сразу рисуются пунктиром. Оси остаются сплошной системой отсчёта, а не
            становятся невидимыми рёбрами. Круглые тела по умолчанию окрашены отдельно от оранжевых
            построений; у вписанного шара внешний очерк остаётся сплошным, а экватор по-прежнему
            делится на видимую и скрытую половины.
          </p>
          <p>
            Линии, закрытые телом, идут штриховыми — как их рисуют в учебнике. У куба штриховыми
            становятся три ребра при дальней вершине, а если повернуть камеру, штриховка сама
            переезжает на те рёбра, что ушли за фигуру.
          </p>
          <p>
            Проведённые отрезки тоже: диагональ внутри куба закрыта телом целиком, а лежащая в
            передней грани — видна вместе с ней. Линия, которая уходит за силуэт только частью,
            разделяется на сплошные и штриховые участки точно в местах смены видимости.
          </p>

          <h3>Размечайте построения цветом</h3>
          <p>
            Щёлкните по полноразмерной строке отрезка слева: выбранная линия подсветится в сцене, а
            сверху откроется инспектор с продолжением, шестью цветами и выбором «отрезок или вектор».
          </p>
          <p>
            Середина и толщина стоят там же действиями: «Добавить середину» и «Сделать отрезок
            жирным» — то же самое даёт правая кнопка, не отрывая глаз от чертежа. Толщина — действие
            у всего, у чего она есть: у ребра, у отрезка, у окружности грани и у круглого тела; цвет
            всюду остаётся палитрой в инспекторе.
          </p>
          <p>
            У вектора явно показано направление <i>A → B</i>, а команда «Обратить вектор» меняет его
            на <i>B → A</i>, поэтому перестраивать линию не нужно. Линия называется тем, что она
            есть: обычная — «отрезок <i>AB</i>», продолженная — «прямая <i>AB</i>», со стрелкой —
            «вектор <i>AB</i>», и буквы вектора идут по стрелке, поэтому обращение переименовывает
            его в «вектор <i>BA</i>». Условие задачи говорит о прямой и остаётся при неориентированном
            имени: подставленный в поле вектор — это прямая, на которой он лежит. Рёбра фигуры и проведённые
            построения разделены на две группы: это происхождение линии, а не редактируемое
            оформление.
          </p>
          <p>
            Оформление одинаково видно в сцене, на развёртке и на выносном чертеже, сохраняется
            вместе с задачей и отменяется по Ctrl+Z.
          </p>

          <h3>Убирайте лишнее, ничего не удаляя</h3>
          <p>
            У построения есть «Скрыть»: у точки, у проведённого отрезка, у окружности грани и у
            круглого тела. Пункт стоит и в инспекторе объекта, и под правой кнопкой, а в каталоге
            объектов у каждого построения есть глаз.
          </p>
          <p>
            Скрытое уходит со всех трёх чертежей целиком — вместе с подписью — и щелчок его больше не
            находит, но в каталоге оно остаётся с пометкой «не на чертеже», и глаз возвращает его
            обратно. Вершину, ребро и грань многогранника скрыть нельзя: фигура задана своими
            вершинами.
          </p>
          <p>
            Скрытие ничего за собой не тянет — отрезок, у которого скрыт конец, и тело, у которого
            скрыт центр, остаются на чертеже; а то, что названо в условии задачи или стоит в её поле,
            чертёж показывает всегда, иначе подсказка решения указывала бы в пустоту.
          </p>
          <p>
            «Показать всё скрытое» под правой кнопкой на пустом месте возвращает всё разом, Ctrl+Z
            отменяет скрытие по шагам, а сама скрытость сохраняется вместе с задачей: получатель
            ссылки видит чертёж таким, каким вы его собрали.
          </p>

          <h3>Смотрите координаты</h3>
          <p>
            Переключатель «Координаты» в меню «Оформление» подписывает каждую точку её координатами.
            Координаты одной точки видно и без него: наведите на неё курсор или коснитесь её — они
            появятся в углу сцены и будут меняться прямо во время переноса.
          </p>

          <h3>Размер показываете вы, а не щелчок</h3>
          <p>
            Длину, площадь, радиус и объём инспектор держит под кнопкой «Показать размеры»: чаще
            всего это и есть ответ задачи, а по фигуре щёлкают при всём классе. Выбор следующего
            объекта снова закрывает их — каждый показ остаётся вашим решением.
          </p>
          <p>
            Второй, намеренный путь — переключатель «Длины и площади» в меню «Оформление»: он
            подписывает выбранный объект прямо в сцене — длина стоит у середины отрезка или ребра,
            площадь у центра грани, — и по умолчанию выключен.
          </p>
          <p>
            Это та же запись, что и в инспекторе, вместе с единицей длины и масштабом <i>a</i>: у
            куба с ребром 4 диагональ грани подписана <i>4√2 ≈ 5,6569</i>, а не округлением. Подписан
            только выбранный объект — щёлкните мимо фигуры, и чертёж снова чист.
          </p>
          <p>
            Длину на развёртке и на выносном чертеже считает та же самая запись, только короче: там
            подписаны сразу все рёбра и видимые проведённые по поверхности отрезки, и стоит{' '}
            <i>4√2</i> без приближения, чтобы чертёж не тонул в цифрах.
          </p>
        </>
      );

    case 'task':
      return (
        <>
          <h3>Отменяйте смело</h3>
          <p>
            Кнопки «Отменить» и «Вернуть» в верхней строке возвращают фигуру на шаг назад и вперёд;
            то же делают <kbd>Ctrl</kbd>+<kbd>Z</kbd> и <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>.
            Целое перетаскивание отменяется одним нажатием.
          </p>
          <p>
            Последние 30 шагов сохраняются на этом устройстве вместе с текущим черновиком и доступны
            после перезагрузки; в ссылку, экспорт и облако эта личная история не попадает.
          </p>

          <h3>Выходите клавишей <kbd>Esc</kbd></h3>
          <p>
            Она работает лестницей: пока есть начатое — выбор объекта для условия, выбор второго
            объекта, недоведённый отрезок, начатый перенос, ожидание данных задачи, — нажатие
            отменяет только его и инструмент не трогает.
          </p>
          <p>
            Когда отменять нечего, то же нажатие возвращает рабочее место в исходное положение:
            инструмент «Выбрать», снятое выделение и обзор в левой колонке. В поле ввода{' '}
            <kbd>Esc</kbd> остаётся полю.
          </p>

          <h3>Снимайте выделение щелчком мимо, убирайте выделенное клавишей</h3>
          <p>
            Щелчок по пустому месту чертежа снимает выделение и закрывает инспектор — Escape для
            этого не нужен. Начатое таким щелчком не отменяется: ждущее поле задачи, недоведённый
            отрезок и выбор ссылки для условия остаются на месте.
          </p>
          <p>
            <kbd>Delete</kbd> и <kbd>Backspace</kbd> убирают выделенный объект — это то же самое
            действие, что красная кнопка инспектора и нижний пункт меню, и о зависимостях площадка
            спрашивает теми же словами. Грань и ребро многогранника клавишей не удаляются: их не
            удаляет и кнопка.
          </p>

          <h3>Отвлекайтесь на условие, не теряя отрезок</h3>
          <p>
            Если между двумя щелчками вставить в условие объект с фигуры, начатая точная линия или
            линия наброска и её временная точка останутся на месте. Выберите объект — и затем укажите
            второй конец. В истории ссылка и готовая линия останутся двумя отдельными шагами.
          </p>

          <h3>«Отменить» стоит рядом с тем, что пропало</h3>
          <p>
            После удаления строка под чертежом называет удалённое — «Точка M удалена» — и предлагает
            вернуть его одним нажатием; через несколько секунд сообщение уходит само. Откуда удалили,
            неважно: из меню объекта, из инспектора или клавишей.
          </p>
          <p>
            У интерактивной доски <kbd>Ctrl</kbd>+<kbd>Z</kbd> нет, а кнопка «Отменить» в верхней
            панели далеко от того места, где объект только что исчез.
          </p>

          <h3>Переключайте инструменты клавишами</h3>
          <p>
            <kbd>1</kbd> — «Выбрать», <kbd>2</kbd> — «Поставить точку», <kbd>3</kbd> — «Построить
            отрезок», <kbd>4</kbd> — «Перенести точку»; <kbd>F</kbd> вписывает фигуру в кадр.
          </p>
          <p>
            На странице «Набросок» отдельного «Перенести» нет: выбранное уже тянется инструментом
            «Выбрать», а клавиши <kbd>4</kbd>–<kbd>8</kbd> включают собственные инструменты наброска
            в порядке рельса. Клавиша названа в подсказке самой кнопки рельса. Читаются они по месту
            на клавиатуре, поэтому русская раскладка им не мешает. Пока рядом с наброском показана
            фигура, переключатель «Набросок / Построение» над левой колонкой на время отдаёт рельс
            фигуре — там «Перенести» и цифры снова её собственные.
          </p>
          <p>
            Молчат клавиши там же, где и <kbd>Delete</kbd>: в поле ввода и в редакторе условия,
            поверх открытого окна, в открытом меню объекта и во время переноса точки. В режиме показа
            построения отключены — значит, и клавиши инструментов, кроме «Выбрать»; сами инструменты
            из рельса там убраны.
          </p>

          <h3>Соберите постановку</h3>
          <p>
            Справа выберите, что найти: система подготовит редактируемый шаблон условия и нужные поля
            «Данных задачи». Поле заполняется тремя равноправными путями:
          </p>
          <ol className="help-list">
            <li>нажать «Выбрать на чертеже» и указывать объекты щелчками, пока поле не наберёт своё;</li>
            <li>
              щёлкнуть по объекту правой кнопкой и выбрать поле прямо в меню — не отрывая глаз от
              фигуры;
            </li>
            <li>
              щёлкнуть по месту этого поля прямо в тексте условия — чертёж сразу ждёт объект, а
              список рядом показывает только то, что это поле принимает.
            </li>
          </ol>
          <p>
            Крестик у места поля сначала стирает выбранное и лишь у пустого поля предлагает перестать
            называть поле в тексте; поле при этом остаётся, и «Данные задачи» вернут упоминание одной
            кнопкой.
          </p>
          <p>
            Пока связанное условие называет все поля, блок «Данные задачи» свёрнут: те же поля уже
            стоят в тексте, и щёлкают по ним прямо там. Кнопка «Показать поля» возвращает строки, а
            вместе с ними и «Очистить данные». Неназванное поле оставляет блок раскрытым, а в режиме
            «Обычный текст» он раскрыт всегда.
          </p>
          <p>
            В режиме «Связанное с фигурой» точки, прямые, настоящие грани, параметры и поля задачи
            вставляются в цельный текст кнопкой «Вставить объект», через поиск, клавишу <kbd>@</kbd>{' '}
            или прямым выбором на сцене, развёртке или проекции. Они обновляются при переименовании и
            изменении размеров; недоступную ссылку можно заменить или удалить.
          </p>
          <p>
            Режим «Обычный текст» не синхронизируется со сценой. Вычисление в обоих режимах использует
            только карточки «Данные задачи», поэтому ошибка ссылки в тексте его не блокирует.
          </p>
          <p>
            Для цилиндра, конуса и шара можно отдельно выбрать объём или площадь полной поверхности и
            указать нужное тело списком. Вписанное и описанное тело не требуют особого типа задачи:
            решатель читает их точный радиус и высоту из самой сцены. В выкладках сначала явно
            появляются <i>r²</i> и обычный <i>r</i>, а уже затем квадрат радиуса подставляется в
            формулу площади или объёма.
          </p>
          <p>
            Задача «Сечение» сначала строит и называет само сечение, затем в том же решении вычисляет
            его площадь — отдельного дублирующего типа «площадь сечения» нет.
          </p>
          <p>
            Если в сцене только одно круглое тело, оно подставляется автоматически. Для цилиндра и
            конуса поперечное сечение целиком готовит одноимённая команда в инспекторе тела; плоскость
            сечения шара задаётся тремя точками вручную.
          </p>

          <h3>Разбирайте решение по шагам</h3>
          <p>
            После расчёта ответ, шаги и подсказки на чертеже остаются скрыты. «Показать первый шаг»
            открывает выкладки по одной; щелчок по шагу подсвечивает в сцене именно то, о чём идёт
            речь — векторы, нормаль, дугу угла, перпендикуляр, сечение.
          </p>
          <p>
            Ответ открывается независимо, а кнопка «Показать ответ» в готовом решении открывает его
            отдельным явным действием. Новый расчёт всегда снова начинает со скрытого ответа; это
            состояние урока не сохраняется и не передаётся по ссылке.
          </p>
          <p>
            Выбранный чертёж и выключатели сцены сохраняются вместе с задачей, поэтому подготовленный
            урок открывается на другом компьютере с тем же оформлением.
          </p>
          <p>
            Если изменить фигуру или данные, прежнее решение исчезнет и площадка предложит решить
            задачу заново; переключение единицы длины <i>a</i> — не изменение задачи, решение просто
            пересчитывается на месте.
          </p>
        </>
      );

    case 'save':
      return (
        <>
          <h3>Сохраняйте</h3>
          <p>
            Текущая работа автоматически записывается как черновик. Первый раз нажмите «Добавить в
            мои задачи» и введите имя. Открытая именованная задача затем обновляется одним нажатием
            «Сохранить изменения» или <kbd>Ctrl</kbd>/<kbd>Cmd</kbd>+<kbd>S</kbd>, без окна.
          </p>
          <p>
            «Сохранить копию» остаётся отдельным действием, спрашивает имя и создаёт новую задачу.
            Имена уникальны без учёта регистра, а совпадение можно перезаписать только после
            предупреждения.
          </p>
          <p>
            Окно задач разделено вкладками «Мои задачи» и «Задачник»; в первой видны текущая работа,
            именованные задачи и пять недавних замен. Пока своих задач нет, окно открывается сразу на
            «Задачнике» — на пустую вкладку смотреть незачем.
          </p>
          <p>
            При отказе хранилища появляется постоянное «Автосохранение недоступно» и действие
            «Экспортировать».
          </p>

          <h3>Читайте статус текущей задачи</h3>
          <p>
            Верхняя строка относится только к открытой версии: «Только на устройстве», «Сохранено на
            устройстве — ждёт сеть» или «Сохранено в облаке». Ошибка отправки нажимается и запускает
            повтор, а общая очередь других задач показывается в аккаунте.
          </p>
          <p>
            Вход в аккаунт (кнопка справа вверху) не обязателен: без него площадка работает
            полностью, просто задачи остаются на этом устройстве. С аккаунтом они открываются и на
            другом; записывается всё равно сначала сюда, поэтому отсутствие сети работе не мешает.
          </p>
          <p>
            Войти можно паролем по адресу почты либо через Google или Яндекс ID: способы равноправны
            и ведут в один аккаунт, если адрес совпадает. Пароль задаётся по ссылке из письма.
          </p>
          <p>
            Device-работы не отправляются при входе: они видны отдельно как «На этом устройстве», а
            «Добавить в аккаунт» копирует выбранную задачу, сохраняя оригинал. Там же раздел
            «Опубликованные ссылки» показывает онлайн-снимки с названием и датой, и адрес любого из
            них можно скопировать заново.
          </p>
          <p>
            Если облако отказалось принять изменение навсегда — например, кончилось место, — оно
            уходит из очереди в список «Не отправлено в облако» с причиной; работа на устройстве цела,
            а кнопка «Отправить заново» возвращает её в очередь, когда причина устранена.
          </p>
          <p>
            Если одна и та же сцена изменилась в двух местах, сохранятся обе — вторая появится рядом
            со свободным названием, а верхняя строка первой скажет «В облако не отправлено»: эту
            версию нужно сохранить заново, чтобы она уехала.
          </p>

          <h3>Делитесь ссылкой</h3>
          <p>
            Кнопка «Поделиться» отдаёт <b>копию</b> сцены на текущий момент: получатель работает со
            своей, ваши дальнейшие правки к нему не попадут. До создания выберите способ.
          </p>
          <ul className="help-list">
            <li>
              «Онлайн» даёт короткий облачный снимок, когда вы вошли в аккаунт и есть сеть;
              получателю для открытия нужны сайт и сеть. Такая ссылка работает всегда: отозвать её
              потом нельзя, поэтому площадка спрашивает подтверждение до публикации, а раздавать
              адрес классу можно спокойно — посреди урока он не перестанет открываться.
            </li>
            <li>
              «Данные в адресе» не требуют облачного снимка, но URL получается длинным и не содержит
              само приложение. Если он превышает безопасный предел, площадка предложит онлайн-вариант
              или экспорт файла, не выдавая такой адрес как готовую ссылку.
            </li>
          </ul>
          <p>
            Повторная онлайн-публикация всегда создаёт новый адрес и не меняет старый, а все выданные
            адреса перечислены в окне аккаунта.
          </p>
          <p>
            На чистой стартовой задаче копия открывается сразу. Если здесь уже есть работа или
            подготовленное оформление, площадка показывает названия обеих задач и ждёт выбора;
            заменённую работу можно вернуть из «Недавних замен».
          </p>
          <p>
            После «Открыть» или «Оставить текущую» ссылка убирается из адреса и не срабатывает снова
            при перезагрузке. При ошибке адрес остаётся для повтора; уже загруженная задача при сбое
            локального сохранения повторно не скачивается. Адрес можно убрать явной кнопкой.
          </p>
        </>
      );

    default:
      return null;
  }
}