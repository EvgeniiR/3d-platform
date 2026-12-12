import { tr } from '../i18n/messages';
import { trRich } from './trRich';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { publicationPayload, type DocumentState } from '../app/document';
import {
  createPublicationId,
  normalizePublicName,
  publicationUrl,
  TASKBOOK_COMMENT_MAX_LENGTH,
  type CatalogBackend,
  type CatalogDetail,
  type CatalogSubmission,
  type TaskbookDiscussion,
  type TaskbookTarget,
  type TaskbookVote,
} from '../app/catalog';
import { documentDisplayTitle } from '../app/displayTitle';
import { appLocale } from '../i18n/locale';
import { getTaskSpec } from '../solve/types';
import { Button } from './atoms';
import { Modal } from './Modals';
import { documentStatement } from './taskCollection';

export function catalogError(error: unknown): string {
  return error instanceof Error ? error.message : tr('Не удалось связаться с задачником. Попробуйте ещё раз.');
}

export function catalogDate(value: string, withTime = false): string {
  const date = new Date(value);
  return Number.isFinite(date.getTime())
    ? new Intl.DateTimeFormat(appLocale(), { dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' as const } : {}) }).format(date)
    : tr('Дата не указана');
}

export function ProfilePanel({
  catalog,
  online,
  onSaved,
}: {
  catalog: CatalogBackend | null;
  online: boolean;
  onSaved?: (name: string) => void;
}): ReactNode {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);
  useEffect(() => {
    const epoch = ++generation.current;
    setLoading(true);
    setBusy(false);
    setError(null);
    setSaved(false);
    if (!catalog || !online) {
      setLoading(false);
      return;
    }
    void catalog
      .getProfile()
      .then((profile) => {
        if (epoch === generation.current) setName(profile.publicName ?? '');
      })
      .catch((failure: unknown) => {
        if (epoch === generation.current) setError(catalogError(failure));
      })
      .finally(() => {
        if (epoch === generation.current) setLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [catalog, online, attempt]);
  const save = async () => {
    if (!catalog) return;
    const normalized = normalizePublicName(name);
    if (!normalized) {
      setError(tr('Введите публичное имя: от 2 до 80 символов, без управляющих знаков.'));
      return;
    }
    const epoch = generation.current;
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const profile = await catalog.updateProfile(normalized);
      if (epoch !== generation.current) return;
      setName(profile.publicName ?? normalized);
      setSaved(true);
      onSaved?.(profile.publicName ?? normalized);
    } catch (failure) {
      if (epoch === generation.current) setError(catalogError(failure));
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  };
  return (
    <section className="catalog-profile" aria-label={tr('Публичное имя')}>
      <h3>{tr('Публичное имя')}</h3>
      <p className="hint">
        {tr('Так вас видят в задачнике и комментариях. Изменение имени обновит все подписи; адрес почты не публикуется.')}
      </p>
      {loading ? (
        <p role="status">{tr('Загружаем профиль…')}</p>
      ) : (
        <div className="catalog-profile__form">
          <label>
            {tr('Имя или псевдоним')}
            <input
              className="text-input"
              value={name}
              disabled={busy || !online || !catalog}
              onChange={(e) => {
                setName(e.target.value);
                setSaved(false);
              }}
            />
          </label>
          <Button onClick={() => void save()} disabled={busy || !online || !catalog}>
            {busy ? tr('Сохраняем…') : tr('Сохранить публичное имя')}
          </Button>
        </div>
      )}
      {!online ? <p className="hint">{tr('Для изменения имени нужно подключение к сети.')}</p> : null}
      {saved ? <p role="status">{tr('Публичное имя сохранено.')}</p> : null}
      {error ? (
        <div role="alert">
          <p className="field-error">{error}</p>
          <Button onClick={() => setAttempt(attempt + 1)}>{tr('Загрузить профиль заново')}</Button>
        </div>
      ) : null}
    </section>
  );
}

export function CopyPublicationLink({ publicationId }: { publicationId: string }): ReactNode {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const url = publicationUrl(publicationId);
  return (
    <div className="catalog-copy">
      <Button
        onClick={() => {
          setCopied(false);
          void navigator.clipboard
            ?.writeText(url)
            .then(() => setCopied(true))
            .catch(() => setManual(true));
          if (!navigator.clipboard) setManual(true);
        }}
      >
        {copied ? tr('Ссылка скопирована') : tr('Копировать ссылку')}
      </Button>
      {manual ? (
        <label className="catalog-copy__manual">
          {tr('Скопируйте адрес из поля')}
          <input className="text-input" readOnly value={url} onFocus={(event) => event.target.select()} />
        </label>
      ) : null}
    </div>
  );
}

export function TaskDiscussion({
  target,
  catalog,
  signedIn,
  online,
  onSignIn,
}: {
  target: TaskbookTarget;
  catalog: CatalogBackend | null;
  signedIn: boolean;
  online: boolean;
  onSignIn: () => void;
}): ReactNode {
  const [discussion, setDiscussion] = useState<TaskbookDiscussion | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [profileRequired, setProfileRequired] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const epoch = useRef(0);
  const commentAttempt = useRef<{ commentId: string; text: string } | null>(null);
  useEffect(() => {
    const current = ++epoch.current;
    setDiscussion(null);
    setError(null);
    setLoading(true);
    setProfileRequired(false);
    setBusy(false);
    if (!catalog || !online) {
      setLoading(false);
      return;
    }
    void catalog
      .getDiscussion(target)
      .then((value) => {
        if (current === epoch.current) setDiscussion(value);
      })
      .catch((failure: unknown) => {
        if (current === epoch.current) setError(catalogError(failure));
      })
      .finally(() => {
        if (current === epoch.current) setLoading(false);
      });
    return () => {
      epoch.current += 1;
    };
  }, [catalog, online, signedIn, target.id, target.source, attempt]);
  const fail = (failure: unknown) => {
    setError(catalogError(failure));
    if ((failure as { code?: string })?.code === 'profile-required' || /публичн.*им|им.*профил/i.test(catalogError(failure)))
      setProfileRequired(true);
  };
  const act = async (operation: () => Promise<void>) => {
    const current = epoch.current;
    setBusy(true);
    setError(null);
    try {
      await operation();
    } catch (failure) {
      if (current === epoch.current) fail(failure);
    } finally {
      if (current === epoch.current) setBusy(false);
    }
  };
  const vote = (value: TaskbookVote) => {
    if (!catalog || !discussion) return;
    const current = epoch.current;
    void act(async () => {
      const summary = await catalog.vote(target, discussion.summary.myVote === value ? 0 : value);
      if (current === epoch.current) setDiscussion((prior) => (prior ? { ...prior, summary } : prior));
    });
  };
  const addComment = () => {
    if (!catalog || !text.trim()) return;
    const current = epoch.current;
    const submitted =
      commentAttempt.current?.text === text.trim() ? commentAttempt.current : { commentId: createPublicationId(), text: text.trim() };
    commentAttempt.current = submitted;
    void act(async () => {
      const comment = await catalog.addComment(target, submitted);
      if (current !== epoch.current) return;
      setDiscussion((prior) =>
        prior
          ? {
              ...prior,
              summary: {
                ...prior.summary,
                commentCount: prior.summary.commentCount + (prior.comments.some((item) => item.commentId === comment.commentId) ? 0 : 1),
              },
              comments: [comment, ...prior.comments.filter((item) => item.commentId !== comment.commentId)],
            }
          : prior,
      );
      setText('');
      commentAttempt.current = null;
    });
  };
  return (
    <section className="task-discussion" aria-label={tr('Оценки и обсуждение')}>
      <h3>{tr('Оценки и обсуждение')}</h3>
      {!catalog ? (
        <p className="hint">{tr('Оценки и комментарии доступны на сайте с подключённым задачником.')}</p>
      ) : !online ? (
        <p className="hint">{tr('Для обсуждения нужно подключение к сети. Задачу можно открыть и без него, если она уже загружена.')}</p>
      ) : (
        <>
          {loading ? <p role="status">{tr('Загружаем обсуждение…')}</p> : null}
          {discussion ? (
            <>
              <div className="task-votes" aria-label={tr('Оценка задачи')}>
                <Button disabled={!signedIn || busy} active={discussion.summary.myVote === 1} onClick={() => vote(1)}>
                  {trRich('Нравится · {{0}}', [discussion.summary.likes])}
                </Button>
                <Button disabled={!signedIn || busy} active={discussion.summary.myVote === -1} onClick={() => vote(-1)}>
                  {trRich('Не нравится · {{0}}', [discussion.summary.dislikes])}
                </Button>
              </div>
              <h4>{trRich('Комментарии · {{0}}', [discussion.summary.commentCount])}</h4>
              {discussion.comments.length === 0 ? (
                <p className="hint">{tr('Комментариев пока нет. Можно обсудить условие или предложить другой способ решения.')}</p>
              ) : (
                <ul className="task-comments">
                  {discussion.comments.map((comment) => (
                    <li key={comment.commentId}>
                      <div className="task-comment__byline">
                        <strong>{comment.authorName ?? tr('Автор не указан')}</strong>
                        <span>{catalogDate(comment.createdAt)}</span>
                      </div>
                      <p className="task-comment__text">{comment.text}</p>
                      {comment.canDelete ? (
                        deleting === comment.commentId ? (
                          <div className="task-comment__delete">
                            <span>{tr('Удалить этот комментарий?')}</span>
                            <Button
                              disabled={busy}
                              variant="danger"
                              onClick={() => {
                                const current = epoch.current;
                                void act(async () => {
                                  await catalog.deleteComment(target, comment.commentId);
                                  if (current !== epoch.current) return;
                                  setDiscussion((prior) =>
                                    prior
                                      ? {
                                          ...prior,
                                          comments: prior.comments.filter((item) => item.commentId !== comment.commentId),
                                          summary: { ...prior.summary, commentCount: Math.max(0, prior.summary.commentCount - 1) },
                                        }
                                      : prior,
                                  );
                                  setDeleting(null);
                                });
                              }}
                            >
                              {tr('Удалить комментарий')}
                            </Button>
                            <Button disabled={busy} onClick={() => setDeleting(null)}>
                              {tr('Отмена')}
                            </Button>
                          </div>
                        ) : (
                          <Button onClick={() => setDeleting(comment.commentId)}>{tr('Удалить свой комментарий')}</Button>
                        )
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
              {discussion.nextCursor ? (
                <Button
                  disabled={busy}
                  onClick={() => {
                    const current = epoch.current;
                    const cursor = discussion.nextCursor!;
                    void act(async () => {
                      const next = await catalog.getDiscussion(target, cursor);
                      if (current === epoch.current)
                        setDiscussion((prior) =>
                          prior
                            ? {
                                ...next,
                                comments: [
                                  ...prior.comments,
                                  ...next.comments.filter((item) => !prior.comments.some((old) => old.commentId === item.commentId)),
                                ],
                              }
                            : next,
                        );
                    });
                  }}
                >
                  {tr('Ещё комментарии')}
                </Button>
              ) : null}
            </>
          ) : null}
          {!signedIn ? (
            <div className="catalog-callout">
              <p>{tr('Войдите, чтобы оценить задачу или оставить комментарий.')}</p>
              <Button onClick={onSignIn}>{tr('Войти')}</Button>
            </div>
          ) : (
            <div className="task-comment-form">
              <label>
                {tr('Ваш комментарий')}
                <textarea className="text-input" rows={3} value={text} onChange={(event) => setText(event.target.value)} disabled={busy} />
              </label>
              <span className="hint">
                {trRich('До {{0}} символов. Комментарий и публичное имя будут видны всем.', [TASKBOOK_COMMENT_MAX_LENGTH])}
              </span>
              <Button
                variant="primary"
                disabled={busy || !discussion || !text.trim() || [...text.trim()].length > TASKBOOK_COMMENT_MAX_LENGTH}
                onClick={addComment}
              >
                {busy ? tr('Отправляем…') : tr('Отправить комментарий')}
              </Button>
            </div>
          )}
          {profileRequired ? (
            <ProfilePanel
              catalog={catalog}
              online={online}
              onSaved={() => {
                setProfileRequired(false);
                setError(null);
              }}
            />
          ) : null}
          {error ? (
            <div role="alert">
              <p className="field-error">{error}</p>
              {!discussion ? <Button onClick={() => setAttempt(attempt + 1)}>{tr('Повторить загрузку')}</Button> : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

export function PublicationDetails({
  publication,
  catalog,
  signedIn,
  online,
  onSignIn,
  onOpen,
  favorite,
  discussionOnDemand = false,
}: {
  publication: CatalogDetail;
  catalog: CatalogBackend | null;
  signedIn: boolean;
  online: boolean;
  onSignIn: () => void;
  onOpen: () => void;
  /** The private mark on this task, supplied by the window that owns the teacher's list. */
  favorite?: ReactNode;
  discussionOnDemand?: boolean;
}): ReactNode {
  const [discussionOpen, setDiscussionOpen] = useState(!discussionOnDemand);
  return (
    <article className="catalog-detail">
      <div className="tasks-eyebrow">{trRich('Задача учителя · {{0}}', [getTaskSpec(publication.taskKind).title])}</div>
      <h3>{publication.title}</h3>
      <p className="catalog-byline">
        {publication.authorName ?? tr('Автор не указан')} · {catalogDate(publication.publishedAt)}
      </p>
      {publication.status === 'withdrawn' ? (
        <p className="catalog-callout">{tr('Снята с публикации в задачнике. По этой ссылке задача по-прежнему доступна.')}</p>
      ) : null}
      <p className="catalog-statement">{publication.description || tr('Задача откроется как отдельная копия.')}</p>
      {documentStatement(publication.payload).trim() && documentStatement(publication.payload).trim() !== publication.description.trim() ? (
        <div className="catalog-condition">
          <h4>{tr('Условие на доске')}</h4>
          <p className="catalog-statement">{documentStatement(publication.payload)}</p>
        </div>
      ) : null}
      <div className="catalog-open-actions">
        <Button variant="primary" onClick={onOpen}>
          {tr('Открыть копию')}
        </Button>
        {favorite}
        <CopyPublicationLink publicationId={publication.publicationId} />
      </div>
      <p className="hint">{tr('Правки в вашей копии не меняют задачу автора.')}</p>
      <p className="catalog-views">
        {trRich('Открытия: {{0}}{{1}}', [
          publication.views.toLocaleString(appLocale()),
          <span>{tr('Открытия задачи; повторные открытия в одном браузере за день не добавляются.')}</span>,
        ])}
      </p>
      {discussionOnDemand ? (
        <Button ariaExpanded={discussionOpen} onClick={() => setDiscussionOpen(!discussionOpen)}>
          {tr('Оценки и обсуждение')}
        </Button>
      ) : null}
      {discussionOpen ? (
        <TaskDiscussion
          key={`publication:${publication.publicationId}`}
          target={{ source: 'publication', id: publication.publicationId }}
          catalog={catalog}
          signedIn={signedIn}
          online={online}
          onSignIn={onSignIn}
        />
      ) : null}
    </article>
  );
}

export function PublicationPreviewModal(props: {
  publication: CatalogDetail;
  catalog: CatalogBackend | null;
  signedIn: boolean;
  online: boolean;
  onSignIn: () => void;
  onOpen: () => void;
  onClose: () => void;
  openError?: string;
}): ReactNode {
  return (
    <Modal title={tr('Задача из задачника')} onClose={props.onClose} wide>
      {props.openError ? (
        <p className="field-error" role="alert">
          {props.openError}
        </p>
      ) : null}
      <PublicationDetails {...props} />
    </Modal>
  );
}

export function PublishCatalogModal({
  document,
  catalog,
  onClose,
  onPublished,
}: {
  document: DocumentState;
  catalog: CatalogBackend;
  onClose: () => void;
  onPublished: (detail: CatalogDetail) => void;
}): ReactNode {
  const [title, setTitle] = useState(documentDisplayTitle(document));
  const [description, setDescription] = useState(() => documentStatement(document));
  const [publicName, setPublicName] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CatalogDetail | null>(null);
  const submission = useRef<CatalogSubmission | null>(null);
  const generation = useRef(0);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [profileFailed, setProfileFailed] = useState(false);
  useEffect(() => {
    const epoch = ++generation.current;
    setLoading(true);
    setBusy(false);
    setProfileFailed(false);
    setError(null);
    void catalog
      .getProfile()
      .then((profile) => {
        if (epoch === generation.current) {
          setPublicName(profile.publicName);
          setNameInput(profile.publicName ?? '');
        }
      })
      .catch((failure: unknown) => {
        if (epoch === generation.current) {
          setError(catalogError(failure));
          setProfileFailed(true);
        }
      })
      .finally(() => {
        if (epoch === generation.current) setLoading(false);
      });
    return () => {
      generation.current += 1;
    };
  }, [catalog, profileAttempt]);
  const publish = async () => {
    const epoch = generation.current;
    setBusy(true);
    setError(null);
    try {
      if (!publicName) {
        const name = normalizePublicName(nameInput);
        if (!name) throw new Error(tr('Укажите публичное имя: от 2 до 80 символов.'));
        const profile = await catalog.updateProfile(name);
        if (epoch !== generation.current) return;
        setPublicName(profile.publicName);
      }
      submission.current ??= {
        publicationId: createPublicationId(),
        title: title.trim(),
        description: description.trim(),
        payload: publicationPayload(document),
      };
      const detail = await catalog.publish(submission.current);
      if (epoch === generation.current) setResult(detail);
    } catch (failure) {
      if (epoch === generation.current) setError(catalogError(failure));
    } finally {
      if (epoch === generation.current) setBusy(false);
    }
  };
  return (
    <Modal title={tr('Опубликовать в задачнике')} onClose={onClose} wide>
      {result ? (
        <div className="catalog-publish-success">
          <div className="tasks-eyebrow">{tr('Готово')}</div>
          <h3>{tr('Задача появилась в задачнике')}</h3>
          <p>{result.title}</p>
          <label>
            {tr('Адрес задачи')}
            <input
              className="text-input"
              readOnly
              value={publicationUrl(result.publicationId)}
              onFocus={(event) => event.target.select()}
            />
          </label>
          <CopyPublicationLink publicationId={result.publicationId} />
          <Button variant="primary" onClick={() => onPublished(result)}>
            {tr('К моим публикациям')}
          </Button>
        </div>
      ) : (
        <div className="catalog-publish-form">
          <p className="modal__lead">{tr('Вашу задачу смогут найти другие учителя, открыть свою копию, оценить и обсудить.')}</p>
          {loading ? (
            <p role="status">{tr('Загружаем публичный профиль…')}</p>
          ) : profileFailed ? (
            <Button onClick={() => setProfileAttempt(profileAttempt + 1)}>{tr('Повторить загрузку профиля')}</Button>
          ) : (
            <>
              {publicName ? (
                <p className="catalog-byline">{trRich('Автор: {{0}}', [publicName])}</p>
              ) : (
                <label>
                  {tr('Ваше публичное имя')}
                  <input
                    className="text-input"
                    value={nameInput}
                    disabled={busy || reviewing}
                    onChange={(event) => setNameInput(event.target.value)}
                  />
                  <span className="hint">
                    {tr('Имя или псевдоним будет общим для публикаций и комментариев. Почта останется скрытой.')}
                  </span>
                </label>
              )}
              <label>
                {tr('Название в задачнике')}
                <input
                  className="text-input"
                  value={title}
                  disabled={busy || reviewing}
                  onChange={(event) => {
                    setTitle(event.target.value);
                    submission.current = null;
                  }}
                />
                <span className="hint">{tr('До 160 символов. Название публикации может отличаться от названия задачи на доске.')}</span>
              </label>
              <label>
                {tr('Условие или описание')}
                <textarea
                  className="text-input"
                  rows={5}
                  value={description}
                  disabled={busy || reviewing}
                  onChange={(event) => {
                    setDescription(event.target.value);
                    submission.current = null;
                  }}
                />
                <span className="hint">{tr('До 1200 символов. Опишите, что можно построить или найти в этой задаче.')}</span>
              </label>
              <div className="catalog-callout">
                <p>
                  {tr(
                    'Задача и публичное имя могут появиться в поисковых системах. После снятия публикации результаты поиска обновятся не сразу.',
                  )}
                </p>
                <p>{tr('Публикация сохранит эту версию задачи. Последующие правки на доске не изменят её.')}</p>
                <p>{tr('Задачу можно убрать из общего списка и вернуть обратно. Выданная ссылка продолжит работать.')}</p>
                <p>{tr('«Поделиться задачей» создаёт отдельную ссылку и не добавляет задачу в задачник.')}</p>
              </div>
              {reviewing ? (
                <div className="catalog-open-actions">
                  <Button disabled={busy} variant="primary" onClick={() => void publish()}>
                    {busy ? tr('Публикуем…') : error ? tr('Повторить публикацию') : tr('Подтвердить публикацию')}
                  </Button>
                  <Button
                    disabled={busy}
                    onClick={() => {
                      setReviewing(false);
                      submission.current = null;
                    }}
                  >
                    {tr('Изменить описание')}
                  </Button>
                </div>
              ) : (
                <Button
                  variant="primary"
                  disabled={
                    !title.trim() ||
                    [...title.trim()].length > 160 ||
                    [...description.trim()].length > 1200 ||
                    (!publicName && !normalizePublicName(nameInput))
                  }
                  onClick={() => setReviewing(true)}
                >
                  {tr('Проверить и опубликовать')}
                </Button>
              )}
            </>
          )}
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
