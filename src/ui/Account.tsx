import { storedErrorMessage } from '../i18n/storedErrors';
import { appLocale } from '../i18n/locale';
import { tr } from '../i18n/messages';
/**
 * Account sign-in.
 *
 * Without signing in, the owner of the library is the device. After signing in the owner
 * becomes the account, and the local IndexedDB serves as its offline cache and queue (D-022).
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
    ? tr("Аккаунт")
    : auth.status === 'loading'
      ? tr("Аккаунт…")
      : tr("Войти");
  return (
    <Button variant="ghost" onClick={onOpen} title={auth.status === 'signed-in' ? tr("Аккаунт и синхронизация") : tr("Войти в облачную библиотеку аккаунта")}>
      {label}
    </Button>
  );
}

function messageOf(error: unknown): string {
  // Messages arrive from the server as ready-made Russian text and are shown verbatim.
  return error instanceof Error ? error.message : tr("Не удалось войти");
}

/**
 * The providers are equals and stand side by side. Yandex ID is not a fallback for when
 * Google fails but the main route for networks where Google is unreachable (D-029), so it
 * is not hidden under «other ways».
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
      ? tr("Идёт обмен с аккаунтом")
      : cloudStatus.state === 'error'
        ? tr("Обмен не удался")
        : cloudStatus.pending > 0
          ? online ? tr("Ждут отправки: {{0}}", [cloudStatus.pending]) : tr("Нет сети — отправим позже")
          : tr("Все очереди отправлены");
    const cloudDetail = cloudStatus.state === 'error'
      ? cloudStatus.error ?? tr("Облако недоступно")
      : cloudStatus.lastSyncedAt
        ? tr("Последний обмен: {{0}}", [new Date(cloudStatus.lastSyncedAt).toLocaleTimeString(appLocale())])
        : tr("Обмен запускается при сохранении, входе и возврате сети.");
    return (
      <div className="account">
        <p className="modal__lead">{tr("Вы вошли как ")}<b>{auth.user?.email ?? tr("пользователь")}</b>{tr(". Эта библиотека принадлежит аккаунту; на устройстве хранится устойчивый офлайн-кэш. Работать можно без сети, а изменения уезжают в аккаунт, как только она появится.")}</p>
        <p className={`account__status${cloudStatus.pending > 0 ? ' account__status--pending' : ''}`} aria-live="polite">
          {cloudLabel} — {cloudDetail}
        </p>
        <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
        <div className="confirm__actions">
          <Button onClick={onSync} disabled={busy}>{tr("Синхронизировать сейчас")}</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void run(signOutUser).then(onClose)}>{tr("Выйти")}</Button>
        </div>
        <p className="hint">{tr("Выход не удаляет кэш аккаунта с устройства: он снова станет виден только после входа в этот аккаунт.")}</p>
        {catalog ? <ProfilePanel catalog={catalog} online={online} /> : null}
        {onPublications ? <Button onClick={onPublications}>{tr("Мои публикации в задачнике")}</Button> : null}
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
 * The sign-in screen: a pair of fields and two equal buttons under them.
 *
 * There is deliberately no separate registration page. «Create an account» and «Forgot the
 * password» are almost the same action on the server (`POST /api/auth/send-link`), and the
 * question «who are you here, new or returning» is of no interest to the platform, while
 * getting it wrong is easy: a teacher who forgot that they registered a year ago would pick
 * «create an account». So there is one choice: if they know the password, they type it and
 * press «Войти»; if they do not (including because there is no account yet), they press
 * «Прислать ссылку на почту».
 *
 * The two buttons stand side by side and are the same size. The second used to be an
 * underlined link inside a hint — a teacher seeing this window for the first time did not
 * notice it and tried to guess a password that does not exist (AGENTS.md forbids hiding an
 * important action behind text that does not look clickable and requires at least 40 px for
 * a primary element — this link had neither).
 *
 * The password in the form is needed only for signing in: creating an account does not
 * accept it at all, because the password must be set by the owner of the mailbox, not by
 * whoever filled in the form (D-065).
 *
 * The «letter sent» screen is the same for a new and an existing address — the answer has
 * to be the same, otherwise the form becomes a way to find out whether a person has an
 * account here.
 */
function SignInPanel({
  busy,
  error,
  notice,
  run,
}: {
  busy: boolean;
  error: string | null;
  /** How the return from the provider ended. Not a form failure: cancelling sign-in is not an error. */
  notice: string | null;
  run: (action: () => Promise<unknown>) => Promise<void>;
}): ReactNode {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [sent, setSent] = useState(false);

  if (sent) {
    return (
      <div className="account">
        <p className="modal__lead">{tr("Письмо ушло на ")}<b>{email}</b>{tr(". Перейдите по ссылке из него и задайте пароль — после этого вы сразу окажетесь в аккаунте.")}</p>
        <p className="hint">{tr("Письма нет через несколько минут — загляните в «Спам»: площадка пишет редко, и почтовые службы иногда принимают такие письма за незнакомые.")}</p>
        <div className="confirm__actions">
          <Button variant="ghost" onClick={() => setSent(false)}>{tr("Вернуться ко входу")}</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="account">
      <p className="modal__lead">{tr("Без входа библиотека принадлежит этому устройству, и площадка работает полностью локально. После входа основной библиотекой станет аккаунт, а это устройство будет хранить её офлайн-кэш; задачи откроются и на других компьютерах. Локальные задачи переносятся в аккаунт только явно.")}</p>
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
          <span className="field__label">{tr("Почта")}</span>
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
          <span className="field__label">{tr("Пароль")}</span>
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
          <Button type="submit" variant="primary" disabled={busy}>{tr("Войти")}</Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy || email === ''}
            onClick={() => void run(async () => {
              await requestSignInLink(email);
              setSent(true);
            })}
          >{tr("Прислать ссылку на почту")}</Button>
        </div>
      </form>

      <p className="hint">{tr("Ещё нет аккаунта или забыли пароль — введите почту и нажмите «Прислать ссылку на почту»: по ней вы зададите пароль и сразу окажетесь внутри. Поле пароля при этом можно оставить пустым.")}</p>

      <div className="account__providers">
        {SIGN_IN_PROVIDERS.map((provider) => (
          <Button
            key={provider}
            variant="ghost"
            disabled={busy}
            onClick={() => void run(() => signInWithProvider(provider))}
          >{tr("Через ")}{AUTH_PROVIDER_TITLES[provider]}
          </Button>
        ))}
      </div>
      <p className="hint">{tr("Вход через сервис и вход паролем ведут в один и тот же аккаунт, если адрес почты совпадает.")}</p>
      <p className="hint">
        <a href={appLocale() === 'en' ? '/privacy/en' : '/privacy'} target="_blank" rel="noreferrer">{tr("Политика конфиденциальности")}</a>
        {' · '}
        <a href={appLocale() === 'en' ? '/terms/en' : '/terms'} target="_blank" rel="noreferrer">{tr("Условия использования")}</a>
      </p>
    </div>
  );
}

/**
 * Ways to sign in to this account.
 *
 * A provider that does not confirm the mailbox address can be linked **only** from inside an
 * open session — such a sign-in to an existing account from outside is forbidden (D-065).
 * Without this button a teacher who created an account with a password could never use
 * «Через Google».
 *
 * Unlinking is here for the same reason linking is needed at all: without it, linking is
 * irreversible, and a person who pressed «link» in the wrong account would have redirected
 * their button to someone else's library for good. The server will not unlink the last way
 * to sign in.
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
              {isLinked ? tr("отвязать") : tr("привязать")}
            </button>
          </span>
        );
      })}
    </p>
  );
}

/**
 * The password in the account window.
 *
 * Collapsed by default: a password is changed once in several years, while the account
 * window is opened to look at the queue and the published links. It expands with one button.
 *
 * An account created through Google or Yandex ID has no password — here this is setting the
 * first one, and there is no «previous password» field at all: asking for something that
 * does not exist leaves the person at a dead end.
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
          {hasPassword ? tr("Изменить пароль") : tr("Завести пароль для входа")}
        </button>
        {hasPassword ? null : tr(" — тогда войти можно будет и без внешнего сервиса.")}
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
        {done ? <p className="hint">{tr("Пароль сохранён.")}</p> : null}
      </div>
      {hasPassword ? (
        <label className="field">
          <span className="field__label">{tr("Прежний пароль")}</span>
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
        <span className="field__label">{tr("Новый пароль")}</span>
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
        <Button type="submit" variant="primary" disabled={busy}>{tr("Сохранить")}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}>{tr("Отмена")}</Button>
      </div>
    </form>
  );
}

function publishedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return tr("Дата публикации неизвестна");
  return new Intl.DateTimeFormat(appLocale(), {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

/**
 * What the cloud refused to accept for good.
 *
 * Such an operation is taken off the queue — otherwise nothing behind it would go out — but
 * the work on the device is intact. The teacher sees the title and the reason and can send
 * it again once the reason is removed: the scene has not changed since, so a new operation
 * will not appear by itself. An empty list draws no section: the platform's normal state is
 * silence.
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
      setLoadError(failure instanceof Error ? failure.message : tr("Не удалось прочитать список"));
    }
  }, [listRejectedOperations]);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = async (id: number): Promise<void> => {
    setRetrying(id);
    setActionError(null);
    try {
      if (!retryRejectedOperation) throw new Error(tr("Повторная отправка в этой сборке недоступна"));
      await retryRejectedOperation(id);
      await load();
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : tr("Не удалось поставить в очередь"));
    } finally {
      setRetrying(null);
    }
  };

  if (!loadError && (items === null || items.length === 0)) return null;

  return (
    <section className="rejected-operations" aria-labelledby="rejected-operations-heading">
      <h3 id="rejected-operations-heading">{tr("Не отправлено в облако")}</h3>
      <p className="hint">{tr("Облако не приняло эти изменения, и они убраны из очереди, чтобы не задерживать остальные задачи. На устройстве работа цела. Устраните причину — например, освободите место — и нажмите «Отправить заново».")}</p>
      {loadError ? (
        <div className="published-shares__error" role="alert">
          <p>{loadError}</p>
          <Button onClick={() => void load()}>{tr("Повторить")}</Button>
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
                    ? tr("Удаление задачи")
                    : item.title || (item.operation === 'put-draft' ? tr("Текущая работа") : tr("Без названия"))}
                </strong>
                <span className="rejected-operation__reason">{storedErrorMessage(item)}</span>
                <span>{publishedAt(item.rejectedAt)}</span>
              </div>
              <div className="rejected-operation__actions">
                <Button
                  variant="primary"
                  disabled={retrying === item.id}
                  onClick={() => void retry(item.id)}
                >
                  {retrying === item.id ? tr("Ставим в очередь…") : tr("Отправить заново")}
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
 * What the owner has published.
 *
 * Read-only: publication is irrevocable (D-026), and a link handed to a class cannot stop
 * working. The row's only action is to copy the address again.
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
      if (!listPublishedShares) throw new Error(tr("Список ссылок в этой сборке недоступен"));
      setShares(await listPublishedShares());
    } catch (failure) {
      setShares([]);
      setLoadError(failure instanceof Error ? failure.message : tr("Не удалось загрузить ссылки"));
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
      if (!navigator.clipboard) throw new Error(tr("Буфер обмена недоступен"));
      await navigator.clipboard.writeText(shareUrlById(share.shareId));
      setCopied(share.shareId);
    } catch {
      setManualLink(shareUrlById(share.shareId));
      setActionError(tr("Браузер не дал скопировать ссылку. Выделите адрес и скопируйте вручную."));
    }
  };

  return (
    <section className="published-shares" aria-labelledby="published-shares-heading">
      <h3 id="published-shares-heading">{tr("Ссылки на сцены")}</h3>
      <p className="hint">{tr("Ссылки из «Поделиться сценой» дают отдельную копию и не добавляют задачу в общий задачник. Выданный адрес продолжает работать и не меняется от ваших правок. Здесь можно найти ссылку и скопировать её заново.")}</p>
      {shares === null ? <p role="status" aria-live="polite">{tr("Загружаем ссылки…")}</p> : null}
      {loadError ? (
        <div className="published-shares__error" role="alert">
          <p>{loadError}</p>
          <Button onClick={() => void load()}>{tr("Повторить")}</Button>
        </div>
      ) : null}
      {actionError ? <p className="field-error" role="alert">{actionError}</p> : null}
      {manualLink ? <label>{tr("Адрес сцены")}<input className="text-input" readOnly value={manualLink} onFocus={(event) => event.currentTarget.select()} /></label> : null}
      {shares?.length === 0 && !loadError ? <p className="hint">{tr("Опубликованных онлайн-ссылок пока нет.")}</p> : null}
      {shares && shares.length > 0 ? (
        <ul className="published-shares__list">
          {shares.map((share) => (
            <li key={share.shareId} className="published-share">
              <div className="published-share__body">
                <strong>{share.title || tr("Без названия")}</strong>
                <span>{publishedAt(share.createdAt)}</span>
              </div>
              <div className="published-share__actions">
                <Button onClick={() => void copy(share)}>
                  {copied === share.shareId ? tr("Ссылка скопирована") : tr("Копировать ссылку")}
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
 * How the return from the provider ended: `?auth=` in the page address.
 *
 * Without this parsing a failed sign-in looks like nothing happened: the person pressed
 * «Через Google», went to the consent page, came back — and finds themselves not signed in
 * without a single word about why. They press again, and the same thing happens again.
 */
export function readAuthOutcome(search: string): string | null {
  const outcome = new URLSearchParams(search).get('auth');
  if (outcome === 'failed') {
    return tr("Войти этим способом не получилось. Если у вас уже есть аккаунт с этим адресом почты, войдите паролем.");
  }
  if (outcome === 'cancelled') return tr("Вход отменён.");
  return null;
}

/** The token from the link in the recovery letter: `#reset=...` in the page address. */
export function readResetToken(hash: string): string | null {
  const found = /[#&]reset=([^&]+)/.exec(hash);
  return found ? decodeURIComponent(found[1]) : null;
}

/**
 * The «set a new password» window, shown by the link from the letter.
 *
 * It lives apart from the account window and opens by itself: the teacher arrives here by
 * the link from their mail rather than through the interface, and demanding that they first
 * find the right button would be a mockery. After success the session has already been
 * issued by the server, so the window simply closes — the person finds themselves inside
 * their account.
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
    <Modal title={tr("Задайте пароль")} onClose={onClose}>
      {done ? (
        <div className="account">
          <p className="modal__lead">{tr("Пароль сохранён, и вы уже вошли. Прежние сессии на других устройствах закрыты.")}</p>
          <div className="confirm__actions">
            <Button variant="primary" onClick={onClose}>{tr("Продолжить")}</Button>
          </div>
        </div>
      ) : (
        <div className="account">
          <p className="modal__lead">{tr("Придумайте пароль. Длина важнее сложности: несколько слов подряд надёжнее короткого набора знаков.")}</p>
          <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
          <form
            className="account__form"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label className="field">
              <span className="field__label">{tr("Пароль")}</span>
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
              <Button type="submit" variant="primary" disabled={busy}>{tr("Сохранить и войти")}</Button>
              <Button variant="ghost" disabled={busy} onClick={onClose}>{tr("Отмена")}</Button>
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
  /** How the return from the provider ended; shown on the sign-in screen. */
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
    <Modal title={props.auth.status === 'signed-in' ? tr("Аккаунт") : tr("Вход в аккаунт")} onClose={props.onClose} wide={props.auth.status === 'signed-in'}>
      <AccountPanel {...props} />
    </Modal>
  );
}
