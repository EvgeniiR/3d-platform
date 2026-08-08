/** Задачник и краткая справка. */

import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { LIBRARY, libraryStatementText, type LibraryTask } from '../tasks/library';
import { TASK_GROUPS, getTaskSpec } from '../solve/types';
import { Button, Switch } from './atoms';
import type { DocumentEnvelope, DocumentState, SceneSyncState } from '../app/document';
import { sceneDisplayTitle } from '../model/scene';
import { downloadJson } from '../app/persist';
import type { SceneOverwriteToken } from '../app/repository';

export function Modal({
  title,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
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
  }, []);

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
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
          <button type="button" className="modal__close hit-target" onClick={onClose} aria-label="Закрыть">
            ×
          </button>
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
  onConfirm,
  onClose,
}: {
  onConfirm: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title="Открыть другую сцену?" onClose={onClose}>
      <p>Текущая работа будет заменена на экране.</p>
      <p className="hint">Она останется в черновике и разделе «Недавние замены», поэтому её можно вернуть даже после перезагрузки.</p>
      <div className="confirm__actions">
        <Button variant="primary" onClick={() => { onConfirm(); onClose(); }}>Открыть сцену</Button>
        <Button variant="ghost" onClick={onClose}>Оставить текущую работу</Button>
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
    <Modal title={copy ? 'Сохранить копию' : 'Сохранить сцену'} onClose={onClose}>
      <p className="modal__lead">
        Текущая работа уже сохраняется как локальный черновик в этом браузере. Именованная сцена появляется
        в разделе «Мои сцены» только после подтверждения здесь и дальше обновляется вручную.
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
          {busy ? 'Сохраняем…' : conflict ? 'Перезаписать сцену' : copy ? 'Сохранить копию' : 'Сохранить сцену'}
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

export type ShareLink = { kind: 'id' | 'embedded'; url: string };

export type ShareOutcome = { ok: true; link: ShareLink } | { ok: false; message: string };

/**
 * «Поделиться».
 *
 * Ссылка всегда отдаёт независимую копию, и об этом сказано прямо: учитель должен
 * понимать, что правки получателя к нему не вернутся, а его собственные — не уедут
 * в уже отданную ссылку. Скрытость ответа — единственный выбор, который здесь
 * действительно нужен: одну и ту же задачу отдают и классу, и коллеге.
 */
export function ShareModal({
  title,
  answerHidden,
  cloudReady,
  longLinkLimit,
  onCreate,
  onClose,
}: {
  title: string;
  answerHidden: boolean;
  /** Есть ли аккаунт: без него доступна только длинная ссылка со сценой внутри. */
  cloudReady: boolean;
  longLinkLimit: number;
  onCreate: (options: { hideAnswer: boolean; embedded: boolean }) => Promise<ShareOutcome>;
  onClose: () => void;
}): ReactNode {
  const [hideAnswer, setHideAnswer] = useState(answerHidden);
  const [link, setLink] = useState<ShareLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const create = async (embedded: boolean): Promise<void> => {
    setBusy(true);
    setError(null);
    setCopied(false);
    const result = await onCreate({ hideAnswer, embedded });
    if (result.ok) setLink(result.link);
    else setError(result.message);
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

  const long = link !== null && link.url.length > longLinkLimit;

  return (
    <Modal title="Поделиться сценой" onClose={onClose}>
      <p className="modal__lead">
        Ссылка отдаёт <b>копию</b> сцены «{title}» на этот момент. Получатель работает со своей копией:
        ваши дальнейшие правки к нему не попадут, а его — к вам.
      </p>
      <Switch
        checked={hideAnswer}
        onChange={(value) => { setHideAnswer(value); setLink(null); }}
        label="Ответ скрыт у получателя"
        title="Открывший ссылку увидит задачу и чертёж, но не готовый ответ"
      />

      {link ? (
        <>
          <label className="save-scene__field">
            <span>{link.kind === 'id' ? 'Ссылка на сохранённую сцену' : 'Ссылка со сценой внутри адреса'}</span>
            <input className="text-input" readOnly value={link.url} onFocus={(event) => event.currentTarget.select()} />
          </label>
          {long ? (
            <p className="save-scene__warning">
              Адрес длинный ({link.url.length} знаков) — некоторые мессенджеры такие обрезают.
              {cloudReady ? ' Короткую ссылку даёт кнопка ниже.' : ' Войдите в аккаунт, чтобы получить короткую ссылку.'}
            </p>
          ) : null}
          <div className="confirm__actions">
            <Button variant="primary" onClick={() => void copy()}>{copied ? 'Скопировано' : 'Копировать'}</Button>
            {link.kind === 'embedded' && cloudReady ? (
              <Button disabled={busy} onClick={() => void create(false)}>Сделать короткую</Button>
            ) : null}
            {link.kind === 'id' ? (
              <Button disabled={busy} onClick={() => void create(true)} title="Работает без сети и без аккаунта">
                Ссылка без облака
              </Button>
            ) : null}
            {/* Не «Закрыть»: крестик окна называется так же, и два одинаковых имени
                в одном окне сбивают и чтение с экрана, и глаз. */}
            <Button variant="ghost" onClick={onClose}>Готово</Button>
          </div>
        </>
      ) : (
        <>
          <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
          <div className="confirm__actions">
            <Button variant="primary" disabled={busy} onClick={() => void create(!cloudReady)}>
              {busy ? 'Готовим…' : 'Создать ссылку'}
            </Button>
            {/* Облако не ответило — но отдать сцену всё равно есть чем, и повторять
                неудачное действие пользователю предлагать незачем. */}
            {error && cloudReady ? (
              <Button disabled={busy} onClick={() => void create(true)}>Сделать ссылку без облака</Button>
            ) : null}
            <Button variant="ghost" disabled={busy} onClick={onClose}>Отмена</Button>
          </div>
          <p className="hint">
            {cloudReady
              ? 'Снимок сцены сохранится в вашем аккаунте, а ссылка будет короткой.'
              : 'Без аккаунта сцена помещается прямо в адрес: ссылка длинная, зато работает и без сети.'}
          </p>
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
  local: { text: 'только здесь', title: 'Сцена хранится в этом браузере. Войдите в аккаунт, чтобы открыть её на другом компьютере' },
  pending: { text: 'ждёт отправки', title: 'Сцена сохранена здесь; изменения уедут в аккаунт при первой возможности' },
  synced: { text: 'в аккаунте', title: 'Сцена сохранена и здесь, и в аккаунте' },
  failed: { text: 'не отправлена', title: 'Последняя попытка отправки не удалась; работа сохранена здесь и будет отправлена снова' },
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
  scenes,
  recovery,
  hasMore,
  onLoadMore,
  onClose,
  onOpen,
  onCopy,
  onDelete,
  onPickTask,
  onImport,
  onExport,
}: {
  current: DocumentState;
  scenes: readonly DocumentEnvelope[];
  recovery: readonly DocumentEnvelope[];
  hasMore: boolean;
  onLoadMore: () => void;
  onClose: () => void;
  onOpen: (document: DocumentState) => void;
  onCopy: (document: DocumentState) => void;
  onDelete: (envelope: DocumentEnvelope) => void;
  onPickTask: (task: LibraryTask) => void;
  onImport: () => void;
  onExport: () => void;
}): ReactNode {
  const [query, setQuery] = useState('');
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

  const card = (item: DocumentEnvelope, recoveryItem = false) => (
    <li className="scene-card" key={`${recoveryItem ? 'recovery' : 'scene'}:${item.documentId}:${item.updatedAt}`}>
      <div className="scene-card__body">
        <strong>{item.title || sceneDisplayTitle(item.payload.scene)}</strong>
        <span>{dateLabel(item.updatedAt)}</span>
        {recoveryItem ? null : <SyncBadge state={item.sync} />}
        {/* Запись прежнего формата не открывается, но остаётся видимой: это работа
            пользователя, и потерять её молча нельзя. */}
        {item.incompatible ? (
          <span className="scene-card__note">Прежний формат — можно только выгрузить файлом</span>
        ) : null}
      </div>
      <div className="scene-card__actions">
        <Button disabled={item.incompatible} onClick={() => onOpen(item.payload)}>
          {recoveryItem ? 'Вернуть предыдущую работу' : 'Открыть'}
        </Button>
        {item.incompatible ? (
          <Button onClick={() => downloadJson(item.payload, item.title || 'scene')}>Выгрузить файл</Button>
        ) : (
          <Button onClick={() => onCopy(item.payload)}>Сохранить копию</Button>
        )}
        {recoveryItem ? null : (
          <Button variant="danger" onClick={() => onDelete(item)}>Удалить</Button>
        )}
      </div>
    </li>
  );

  return (
    <Modal title="Сцены" onClose={onClose} wide>
      <div className="scenes-modal__tools">
        <Button onClick={onImport}>Импорт</Button>
        <Button onClick={onExport}>Экспорт</Button>
        <input
          className="text-input scenes-modal__search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Поиск по моим сценам и задачнику"
          aria-label="Поиск сцен и задач"
        />
      </div>

      <section className="scenes-section" aria-labelledby="my-scenes-title">
        <h3 id="my-scenes-title">Мои сцены</h3>
        <div className="current-work">
          <div>
            <strong>Автосохранённый черновик</strong>
            <span>{sceneDisplayTitle(current.scene)}</span>
            <span>Восстановится в этом браузере; именованные сцены автоматически не обновляются.</span>
          </div>
          <Button onClick={() => onCopy(current)}>Сохранить копию</Button>
        </div>
        {shownScenes.length > 0 ? <ul className="scene-cards">{shownScenes.map((item) => card(item))}</ul> : <p className="empty">Сохранённых сцен нет.</p>}
        {hasMore ? <Button onClick={onLoadMore}>Показать ещё</Button> : null}
        {recovery.length > 0 ? (
          <div className="recovery-list">
            <button type="button" className="segment-group__toggle" onClick={() => setRecoveryOpen(!recoveryOpen)} aria-expanded={recoveryOpen}>
              <span>Недавние замены</span><span>{recovery.length}</span>
            </button>
            {recoveryOpen ? <ul className="scene-cards">{recovery.map((item) => card(item, true))}</ul> : null}
          </div>
        ) : null}
      </section>

      <section className="scenes-section" aria-labelledby="library-title">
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
      </section>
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
          максимум места для урока; выйти из него можно кнопкой «Завершить показ» над сценой. Явно заданные грани площадка проверяет: они должны образовывать замкнутый выпуклый многогранник;
          при ошибке сечение, развёртка, проекция и пунктир блокируются с объяснением, а не считают неверную поверхность.
          Вернуть вершины к заготовке можно кнопкой «Вернуть заготовку». Для произвольного выпуклого многогранника
          возьмите «Пустую сцену» и добавляйте вершины — грани будут построены как их выпуклая оболочка. «Новая задача»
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
          Вершина и середина ребра узнаются отдельно. Центр создаётся только для настоящей валидированной грани:
          как пересечение медиан треугольника, диагоналей параллелограмма или центр симметрии точно распознанного
          правильного многоугольника. Для остальных граней площадка объясняет, почему центр не определён. Переключатель
          «К характерным точкам» поверх сцены всё это отключает и ставит точку ровно под курсором. Если в этом месте точка уже
          есть, площадка возьмёт её, а не поставит вторую поверх. Если выключить «грани», сцена станет каркасной:
          по скрытой поверхности точки больше не ставятся, зато можно выбрать дальнее ребро прямо сквозь фигуру.
          То же правило действует при построении отрезка.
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
          голубым кружком. Точка на грани едет по своей грани, точка на отрезке — вдоль него, а свободная точка и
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
          Сгибы нарисованы пунктиром, разрезы — сплошной линией, а переключатель «длины»
          подписывает каждое ребро: по ним считают площадь поверхности и кратчайший путь. Развёртка не только
          картинка — на ней работают те же режимы: щёлкните по грани в режиме «Поставить точку», и точка появится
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
          уголком. Щёлкать по чертежу можно так же, как по развёртке: щелчок пускает луч и ставит точку на
          ближней грани. «Фигура рядом» включена сразу: в сцене видны сама плоскость чертежа и пунктирные лучи,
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
        </li>
        <li>
          <b>Разбирайте решение по шагам.</b> После расчёта ответ, шаги и подсказки на чертеже остаются скрыты.
          «Показать первый шаг» открывает выкладки по одной; щелчок по шагу подсвечивает в сцене именно то, о чём
          идёт речь — векторы, нормаль, дугу угла, перпендикуляр, сечение. Ответ открывается независимо, а
          переключатель «скрыть ответ» рядом с кнопкой «Решить» позволяет решить это заранее: расчёт приготовленную
          видимость не отменяет. Выбранный чертёж, выключатели сцены и скрытый ответ сохраняются вместе с задачей,
          поэтому подготовленный урок открывается на другом компьютере таким же. Если изменить фигуру или данные,
          прежнее решение исчезнет и площадка предложит решить задачу заново; переключение единицы длины <i>a</i> —
          не изменение задачи, решение просто пересчитывается на месте.
        </li>
      </ol>
      </section>

      <section ref={(el) => { if (el) sectionRefs.current.set('save', el); }} aria-labelledby="help-h-save">
        <h3 id="help-h-save">Сохранение</h3>
      <ol className="help-list" start={15}>
        <li>
          <b>Сохраняйте.</b> Текущая работа автоматически записывается как локальный черновик и
          восстанавливается в этом браузере. Он не обновляет именованные сцены: для этого нажмите «Сохранить» и
          подтвердите название. Имена уникальны без учёта регистра, а совпадение можно перезаписать только после
          предупреждения. «Сохранить копию» открывает тот же диалог и предлагает свободное имя. В окне «Сцены»
          находятся ваши работы, неизменяемый задачник и пять недавних замен; там же доступны импорт и экспорт.
          При отказе хранилища появляется постоянное «Автосохранение недоступно» и действие «Экспортировать».
        </li>
        <li>
          <b>Читайте две строки состояния.</b> Верхняя говорит, что сохранено: «Черновик сохранён»,
          «Сцена сохранена», «Есть несохранённые изменения». Нижняя — докуда работа доехала:
          «Только в этом браузере», «Ждут отправки», «Нет сети — отправим позже», «В аккаунте».
          Вход в аккаунт (кнопка справа вверху) не обязателен: без него площадка работает
          полностью, просто сцены остаются на этом компьютере. С аккаунтом они открываются и на
          другом; записывается всё равно сначала сюда, поэтому отсутствие сети работе не мешает.
          Если одна и та же сцена изменилась в двух местах, сохранятся обе — вторая появится
          рядом со свободным названием.
        </li>
        <li>
          <b>Делитесь ссылкой.</b> Кнопка «Поделиться» отдаёт <b>копию</b> сцены на текущий момент:
          получатель работает со своей, ваши дальнейшие правки к нему не попадут. Тут же
          выбирается, будет ли у него скрыт ответ, — задачу отдают и классу, и коллеге. С
          аккаунтом ссылка короткая, без него сцена помещается прямо в адрес: ссылка длинная,
          зато работает и без сети. Адрес этой вкладки ссылка не меняет, а при открытии
          подтверждается как импорт.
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
