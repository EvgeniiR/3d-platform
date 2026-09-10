/**
 * Вход в аккаунт.
 *
 * Без входа владелец библиотеки — это устройство. После входа владельцем становится
 * аккаунт, а локальная IndexedDB служит его офлайн-кэшем и очередью (D-022).
 */

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import {
  AUTH_PROVIDER_TITLES,
  changePassword,
  requestSignInLink,
  resetPassword,
  signInWithPassword,
  signInWithProvider,
  signOutUser,
  unlinkProvider,
  type AuthProvider,
} from '../auth/authService';
import { shareUrlById, type PublishedShare } from '../app/share';
import type { RejectedOperation } from '../app/repository';
import { Button } from './atoms';
import { Modal } from './Modals';
import { ProfilePanel } from './Catalog';
import type { CatalogBackend } from '../app/catalog';
import type { CloudStatus } from '../app/cloud';

export function AccountButton({
  auth,
  onOpen,
}: {
  auth: AuthState;
  onOpen: () => void;
}): ReactNode {
  if (auth.status === 'unavailable') return null;
  const label = auth.status === 'signed-in'
    ? 'Аккаунт'
    : auth.status === 'loading'
      ? 'Аккаунт…'
      : 'Войти';
  return (
    <Button variant="ghost" onClick={onOpen} title={auth.status === 'signed-in' ? 'Аккаунт и синхронизация' : 'Войти в облачную библиотеку аккаунта'}>
      {label}
    </Button>
  );
}

function messageOf(error: unknown): string {
  // Сообщения приходят с сервера готовым русским текстом и показываются дословно.
  return error instanceof Error ? error.message : 'Не удалось войти';
}

/**
 * Провайдеры равноправны и стоят рядом. Яндекс ID — не запасной путь на случай отказа
 * Google, а основной для сетей, где Google недоступен (D-029), поэтому он не спрятан под
 * «другие способы».
 */
const SIGN_IN_PROVIDERS: readonly AuthProvider[] = ['google', 'yandex'];

function AccountPanel({
  auth,
  notice,
  cloudStatus,
  online,
  onSync,
  onClose,
  listPublishedShares,
  listRejectedOperations,
  retryRejectedOperation,
  catalog,
  onPublications,
}: {
  auth: AuthState;
  catalog?: CatalogBackend | null;
  onPublications?: () => void;
  notice?: string | null;
  cloudStatus: CloudStatus;
  online: boolean;
  onSync: () => void;
  onClose: () => void;
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  listRejectedOperations: (() => Promise<RejectedOperation[]>) | null;
  retryRejectedOperation: ((id: number) => Promise<void>) | null;
}): ReactNode {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  if (auth.status === 'signed-in') {
    const cloudLabel = cloudStatus.state === 'syncing'
      ? 'Идёт обмен с аккаунтом'
      : cloudStatus.state === 'error'
        ? 'Обмен не удался'
        : cloudStatus.pending > 0
          ? online ? `Ждут отправки: ${cloudStatus.pending}` : 'Нет сети — отправим позже'
          : 'Все очереди отправлены';
    const cloudDetail = cloudStatus.state === 'error'
      ? cloudStatus.error ?? 'Облако недоступно'
      : cloudStatus.lastSyncedAt
        ? `Последний обмен: ${new Date(cloudStatus.lastSyncedAt).toLocaleTimeString('ru-RU')}`
        : 'Обмен запускается при сохранении, входе и возврате сети.';
    return (
      <div className="account">
        <p className="modal__lead">
          Вы вошли как <b>{auth.user?.email ?? 'пользователь'}</b>. Эта библиотека
          принадлежит аккаунту; на устройстве хранится устойчивый офлайн-кэш. Работать можно без сети,
          а изменения уезжают в аккаунт, как только она появится.
        </p>
        <p className={`account__status${cloudStatus.pending > 0 ? ' account__status--pending' : ''}`} aria-live="polite">
          {cloudLabel} — {cloudDetail}
        </p>
        <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
        <div className="confirm__actions">
          <Button onClick={onSync} disabled={busy}>Синхронизировать сейчас</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void run(signOutUser).then(onClose)}>
            Выйти
          </Button>
        </div>
        <p className="hint">
          Выход не удаляет кэш аккаунта с устройства: он снова станет виден только после входа в этот аккаунт.
        </p>
        {catalog ? <ProfilePanel catalog={catalog} online={online} /> : null}
        {onPublications ? <Button onClick={onPublications}>Мои публикации в задачнике</Button> : null}
        <LinkedProviders linked={auth.user?.providers ?? []} busy={busy} run={run} />
        <PasswordSection hasPassword={auth.user?.hasPassword ?? false} />
        <RejectedOperationsPanel
          listRejectedOperations={listRejectedOperations}
          retryRejectedOperation={retryRejectedOperation}
        />
        <PublishedSharesPanel listPublishedShares={listPublishedShares} />
      </div>
    );
  }

  return <SignInPanel busy={busy} error={error} notice={notice ?? null} run={run} />;
}

/**
 * Экран входа: пара полей и две равные кнопки под ними.
 *
 * Отдельной страницы регистрации нет намеренно. «Завести аккаунт» и «Забыли пароль» — на
 * сервере почти одно и то же действие (`POST /api/auth/send-link`), и вопрос «кто вы здесь,
 * новый или уже бывавший» площадке безразличен, а ошибиться в нём легко: учитель, забывший,
 * что регистрировался год назад, выбрал бы «завести аккаунт». Поэтому выбор у него один:
 * знает пароль — вводит его и жмёт «Войти», не знает (в том числе потому, что аккаунта ещё
 * нет) — жмёт «Прислать ссылку на почту».
 *
 * Обе кнопки стоят рядом и одного размера. Раньше вторая была подчёркнутой ссылкой внутри
 * подсказки — учитель, впервые видящий это окно, её не замечал и пытался угадать пароль,
 * которого не существует (AGENTS.md запрещает прятать важное действие за некликабельным на
 * вид текстом и требует не меньше 40 px на основной элемент — этой ссылке не хватало ни того,
 * ни другого).
 *
 * Пароль в форме нужен только для входа: заведение аккаунта его не принимает вовсе, потому
 * что задать пароль должен владелец ящика, а не тот, кто заполнил форму (D-065).
 *
 * Экран «письмо ушло» одинаков для нового и существующего адреса — ответ обязан быть
 * одинаковым, иначе форма превращается в способ узнать, есть ли у человека здесь аккаунт.
 */
function SignInPanel({
  busy,
  error,
  notice,
  run,
}: {
  busy: boolean;
  error: string | null;
  /** Чем закончился возврат от провайдера. Не отказ формы: отмена входа — не ошибка. */
  notice: string | null;
  run: (action: () => Promise<unknown>) => Promise<void>;
}): ReactNode {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div className="account">
        <p className="modal__lead">
          Письмо ушло на <b>{email}</b>. Перейдите по ссылке из него и задайте пароль — после этого
          вы сразу окажетесь в аккаунте.
        </p>
        <p className="hint">
          Письма нет через несколько минут — загляните в «Спам»: площадка пишет редко, и почтовые
          службы иногда принимают такие письма за незнакомые.
        </p>
        <div className="confirm__actions">
          <Button variant="ghost" onClick={() => setSent(false)}>Вернуться ко входу</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="account">
      <p className="modal__lead">
        Без входа библиотека принадлежит этому устройству, и площадка работает полностью локально.
        После входа основной библиотекой станет аккаунт, а это устройство будет хранить её офлайн-кэш;
        задачи откроются и на других компьютерах. Локальные задачи переносятся в аккаунт только явно.
      </p>
      <div aria-live="polite">
        {error ? <p className="field-error">{error}</p> : null}
        {!error && notice ? <p className="hint">{notice}</p> : null}
      </div>

      <form
        className="account__form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(() => signInWithPassword(email, password));
        }}
      >
        <label className="field">
          <span className="field__label">Почта</span>
          <input
            className="text-input"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="field">
          <span className="field__label">Пароль</span>
          <input
            className="text-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <div className="confirm__actions">
          <Button type="submit" variant="primary" disabled={busy}>Войти</Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy || email === ''}
            onClick={() => void run(async () => {
              await requestSignInLink(email);
              setSent(true);
            })}
          >
            Прислать ссылку на почту
          </Button>
        </div>
      </form>

      <p className="hint">
        Ещё нет аккаунта или забыли пароль — введите почту и нажмите «Прислать ссылку на почту»:
        по ней вы зададите пароль и сразу окажетесь внутри. Поле пароля при этом можно оставить
        пустым.
      </p>

      <div className="account__providers">
        {SIGN_IN_PROVIDERS.map((provider) => (
          <Button
            key={provider}
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => signInWithProvider(provider))}
          >
            Через {AUTH_PROVIDER_TITLES[provider]}
          </Button>
        ))}
      </div>
      <p className="hint">
        Вход через сервис и вход паролем ведут в один и тот же аккаунт, если адрес почты совпадает.
      </p>
      <p className="hint">
        <a href="/privacy" target="_blank" rel="noreferrer">Политика конфиденциальности</a>
        {' · '}
        <a href="/terms" target="_blank" rel="noreferrer">Условия использования</a>
      </p>
    </div>
  );
}

/**
 * Способы входа в этот аккаунт.
 *
 * Привязать провайдера, который не подтверждает адрес почты, можно **только** изнутри
 * открытой сессии — снаружи такой вход в существующий аккаунт запрещён (D-065). Без этой
 * кнопки учитель, заведший аккаунт паролем, не смог бы пользоваться «Через Google» никогда.
 *
 * Отвязка здесь по той же причине, по какой вообще нужна: без неё привязка необратима, и
 * человек, нажавший «привязать» не в том аккаунте, навсегда переадресовал бы свою кнопку в
 * чужую библиотеку. Последний способ входа сервер отвязать не даст.
 */
function LinkedProviders({
  linked,
  busy,
  run,
}: {
  linked: readonly AuthProvider[];
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}): ReactNode {
  return (
    <p className="hint">
      {SIGN_IN_PROVIDERS.map((provider) => {
        const isLinked = linked.includes(provider);
        return (
          <span key={provider} className="account__way-in">
            {AUTH_PROVIDER_TITLES[provider]}:{' '}
            <button
              type="button"
              className="link-button"
              disabled={busy}
              onClick={() => void run(() => (isLinked ? unlinkProvider(provider) : signInWithProvider(provider)))}
            >
              {isLinked ? 'отвязать' : 'привязать'}
            </button>
          </span>
        );
      })}
    </p>
  );
}

/**
 * Пароль в окне аккаунта.
 *
 * Свёрнут по умолчанию: пароль меняют раз в несколько лет, а окно аккаунта открывают, чтобы
 * посмотреть очередь и опубликованные ссылки. Разворачивается одной кнопкой.
 *
 * У аккаунта, заведённого через Google или Яндекс ID, пароля нет — там это заведение
 * первого, и поля «прежний пароль» нет вовсе: спрашивать то, чего не существует, значит
 * ставить человека в тупик.
 */
function PasswordSection({ hasPassword }: { hasPassword: boolean }): ReactNode {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (!open) {
    return (
      <p className="hint">
        <button type="button" className="link-button" onClick={() => setOpen(true)}>
          {hasPassword ? 'Изменить пароль' : 'Завести пароль для входа'}
        </button>
        {hasPassword ? null : ' — тогда войти можно будет и без внешнего сервиса.'}
      </p>
    );
  }

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setDone(true);
      setCurrent('');
      setNext('');
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="account__form"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <div aria-live="polite">
        {error ? <p className="field-error">{error}</p> : null}
        {done ? <p className="hint">Пароль сохранён.</p> : null}
      </div>
      {hasPassword ? (
        <label className="field">
          <span className="field__label">Прежний пароль</span>
          <input
            className="text-input"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            required
          />
        </label>
      ) : null}
      <label className="field">
        <span className="field__label">Новый пароль</span>
        <input
          className="text-input"
          type="password"
          autoComplete="new-password"
          value={next}
          onChange={(event) => setNext(event.target.value)}
          required
        />
      </label>
      <div className="confirm__actions">
        <Button type="submit" variant="primary" disabled={busy}>Сохранить</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>Отмена</Button>
      </div>
    </form>
  );
}

function publishedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Дата публикации неизвестна';
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * Что облако отказалось принять навсегда.
 *
 * Такая операция снята с очереди — иначе за ней не уехало бы ничего, — но работа на
 * устройстве цела. Учитель видит название и причину и может отправить заново, когда
 * причина устранена: сцена с тех пор не менялась, новой операции сама собой не возникнет.
 * Пустой список раздела не рисует: обычное состояние площадки — молчание.
 */
function RejectedOperationsPanel({
  listRejectedOperations,
  retryRejectedOperation,
}: {
  listRejectedOperations: (() => Promise<RejectedOperation[]>) | null;
  retryRejectedOperation: ((id: number) => Promise<void>) | null;
}): ReactNode {
  const [items, setItems] = useState<RejectedOperation[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState<number | null>(null);

  const load = useCallback(async (): Promise<void> => {
    if (!listRejectedOperations) {
      setItems([]);
      return;
    }
    setLoadError(null);
    try {
      setItems(await listRejectedOperations());
    } catch (failure) {
      setItems([]);
      setLoadError(failure instanceof Error ? failure.message : 'Не удалось прочитать список');
    }
  }, [listRejectedOperations]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = async (id: number): Promise<void> => {
    setRetrying(id);
    setActionError(null);
    try {
      if (!retryRejectedOperation) throw new Error('Повторная отправка в этой сборке недоступна');
      await retryRejectedOperation(id);
      await load();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Не удалось поставить в очередь');
    } finally {
      setRetrying(null);
    }
  };

  if (!loadError && (items === null || items.length === 0)) return null;

  return (
    <section className="rejected-operations" aria-labelledby="rejected-operations-heading">
      <h3 id="rejected-operations-heading">Не отправлено в облако</h3>
      <p className="hint">
        Облако не приняло эти изменения, и они убраны из очереди, чтобы не задерживать остальные задачи.
        На устройстве работа цела. Устраните причину — например, освободите место — и нажмите
        «Отправить заново».
      </p>
      {loadError ? (
        <div className="published-shares__error" role="alert">
          <p>{loadError}</p>
          <Button onClick={() => void load()}>Повторить</Button>
        </div>
      ) : null}
      {actionError ? <p className="field-error" role="alert">{actionError}</p> : null}
      {items && items.length > 0 ? (
        <ul className="rejected-operations__list">
          {items.map((item) => (
            <li key={item.id} className="rejected-operation">
              <div className="rejected-operation__body">
                <strong>
                  {item.operation === 'delete'
                    ? 'Удаление задачи'
                    : item.title || (item.operation === 'put-draft' ? 'Текущая работа' : 'Без названия')}
                </strong>
                <span className="rejected-operation__reason">{item.reason}</span>
                <span>{publishedAt(item.rejectedAt)}</span>
              </div>
              <div className="rejected-operation__actions">
                <Button
                  variant="primary"
                  disabled={retrying === item.id}
                  onClick={() => void retry(item.id)}
                >
                  {retrying === item.id ? 'Ставим в очередь…' : 'Отправить заново'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Что владелец опубликовал.
 *
 * Только чтение: публикация неотзываема (D-026), ссылка, отданная классу, не может
 * перестать работать. Единственное действие строки — снова скопировать адрес.
 */
function PublishedSharesPanel({
  listPublishedShares,
}: {
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
}): ReactNode {
  const [shares, setShares] = useState<PublishedShare[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [manualLink, setManualLink] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setShares(null);
    setLoadError(null);
    try {
      if (!listPublishedShares) throw new Error('Список ссылок в этой сборке недоступен');
      setShares(await listPublishedShares());
    } catch (failure) {
      setShares([]);
      setLoadError(failure instanceof Error ? failure.message : 'Не удалось загрузить ссылки');
    }
  }, [listPublishedShares]);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async (share: PublishedShare): Promise<void> => {
    setActionError(null);
    setCopied(null);
    setManualLink(null);
    try {
      if (!navigator.clipboard) throw new Error('Буфер обмена недоступен');
      await navigator.clipboard.writeText(shareUrlById(share.shareId));
      setCopied(share.shareId);
    } catch {
      setManualLink(shareUrlById(share.shareId));
      setActionError('Браузер не дал скопировать ссылку. Выделите адрес и скопируйте вручную.');
    }
  };

  return (
    <section className="published-shares" aria-labelledby="published-shares-heading">
      <h3 id="published-shares-heading">Ссылки на сцены</h3>
      <p className="hint">
        Ссылки из «Поделиться сценой» дают отдельную копию и не добавляют задачу в общий
        задачник. Выданный адрес продолжает работать и не меняется от ваших правок.
        Здесь можно найти ссылку и скопировать её заново.
      </p>
      {shares === null ? <p role="status" aria-live="polite">Загружаем ссылки…</p> : null}
      {loadError ? (
        <div className="published-shares__error" role="alert">
          <p>{loadError}</p>
          <Button onClick={() => void load()}>Повторить</Button>
        </div>
      ) : null}
      {actionError ? <p className="field-error" role="alert">{actionError}</p> : null}
      {manualLink ? <label>Адрес сцены<input className="text-input" readOnly value={manualLink} onFocus={(event) => event.currentTarget.select()} /></label> : null}
      {shares?.length === 0 && !loadError ? <p className="hint">Опубликованных онлайн-ссылок пока нет.</p> : null}
      {shares && shares.length > 0 ? (
        <ul className="published-shares__list">
          {shares.map((share) => (
            <li key={share.shareId} className="published-share">
              <div className="published-share__body">
                <strong>{share.title || 'Без названия'}</strong>
                <span>{publishedAt(share.createdAt)}</span>
              </div>
              <div className="published-share__actions">
                <Button onClick={() => void copy(share)}>
                  {copied === share.shareId ? 'Ссылка скопирована' : 'Копировать ссылку'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Чем закончился возврат от провайдера: `?auth=` в адресе страницы.
 *
 * Без этого разбора неудачный вход выглядит как ничего не произошедшее: человек нажал
 * «Через Google», сходил на страницу согласия, вернулся — и видит себя невошедшим без
 * единого слова о причине. Нажимает снова, и снова то же самое.
 */
export function readAuthOutcome(search: string): string | null {
  const outcome = new URLSearchParams(search).get('auth');
  if (outcome === 'failed') {
    return 'Войти этим способом не получилось. Если у вас уже есть аккаунт с этим адресом почты, войдите паролем.';
  }
  if (outcome === 'cancelled') return 'Вход отменён.';
  return null;
}

/** Токен из ссылки письма о восстановлении: `#reset=...` в адресе страницы. */
export function readResetToken(hash: string): string | null {
  const found = /[#&]reset=([^&]+)/.exec(hash);
  return found ? decodeURIComponent(found[1]) : null;
}

/**
 * Окно «задайте новый пароль», которое показывается по ссылке из письма.
 *
 * Живёт отдельно от окна аккаунта и открывается само: учитель приходит сюда по ссылке из
 * почты, а не через интерфейс, и требовать от него сначала найти нужную кнопку было бы
 * издевательством. После успеха сессия уже выдана сервером, поэтому окно просто
 * закрывается — человек оказывается внутри своего аккаунта.
 */
export function PasswordResetModal({ token, onClose }: { token: string; onClose: () => void }): ReactNode {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await resetPassword(token, password);
      setDone(true);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Задайте пароль" onClose={onClose}>
      {done ? (
        <div className="account">
          <p className="modal__lead">Пароль сохранён, и вы уже вошли. Прежние сессии на других устройствах закрыты.</p>
          <div className="confirm__actions">
            <Button variant="primary" onClick={onClose}>Продолжить</Button>
          </div>
        </div>
      ) : (
        <div className="account">
          <p className="modal__lead">Придумайте пароль. Длина важнее сложности: несколько слов подряд надёжнее короткого набора знаков.</p>
          <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
          <form
            className="account__form"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="field">
              <span className="field__label">Пароль</span>
              <input
                className="text-input"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <div className="confirm__actions">
              <Button type="submit" variant="primary" disabled={busy}>Сохранить и войти</Button>
              <Button variant="ghost" disabled={busy} onClick={onClose}>Отмена</Button>
            </div>
          </form>
        </div>
      )}
    </Modal>
  );
}

export function AccountModal(props: {
  auth: AuthState;
  catalog?: CatalogBackend | null;
  onPublications?: () => void;
  /** Чем закончился возврат от провайдера; показывается на экране входа. */
  notice?: string | null;
  cloudStatus: CloudStatus;
  online: boolean;
  onSync: () => void;
  onClose: () => void;
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  listRejectedOperations: (() => Promise<RejectedOperation[]>) | null;
  retryRejectedOperation: ((id: number) => Promise<void>) | null;
}): ReactNode {
  return (
    <Modal title={props.auth.status === 'signed-in' ? 'Аккаунт' : 'Вход в аккаунт'} onClose={props.onClose} wide={props.auth.status === 'signed-in'}>
      <AccountPanel {...props} />
    </Modal>
  );
}
