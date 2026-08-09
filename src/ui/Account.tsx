/**
 * Вход в аккаунт.
 *
 * Без входа владелец библиотеки — это устройство. После входа владельцем становится
 * аккаунт, а локальная IndexedDB служит его офлайн-кэшем и очередью (D-022).
 */

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import {
  refreshEmailVerification,
  registerWithEmail,
  resendVerificationEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutUser,
} from '../auth/authService';
import { shareUrlById, type PublishedShare } from '../app/share';
import { Button } from './atoms';
import { Modal } from './Modals';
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
    ? auth.user?.email ?? auth.user?.displayName ?? 'Аккаунт'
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
  if (!(error instanceof Error)) return 'Не удалось войти';
  // Коды Firebase пользователю ничего не говорят; переводим только то, что он может исправить.
  const code = (error as { code?: string }).code ?? '';
  if (code === 'auth/invalid-email') return 'Неверный адрес почты';
  if (code === 'auth/missing-password' || code === 'auth/weak-password') return 'Пароль слишком короткий — не меньше шести знаков';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password') return 'Неверная почта или пароль';
  if (code === 'auth/email-already-in-use') return 'Такая почта уже зарегистрирована — войдите';
  if (code === 'auth/network-request-failed') return 'Нет связи с сервером входа';
  if (code === 'auth/popup-closed-by-user') return 'Окно входа закрыто';
  return error.message;
}

function AccountPanel({
  auth,
  cloudStatus,
  online,
  onSync,
  onClose,
  listPublishedShares,
  deletePublishedShare,
}: {
  auth: AuthState;
  cloudStatus: CloudStatus;
  online: boolean;
  onSync: () => void;
  onClose: () => void;
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  deletePublishedShare: ((shareId: string) => Promise<void>) | null;
}): ReactNode {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    if (auth.user?.emailVerified === false) {
      return (
        <div className="account">
          <p className="modal__lead">
            Вы вошли как <b>{auth.user.email ?? 'пользователь'}</b>, но адрес почты ещё не подтверждён.
            Проверьте письмо от Firebase и подтвердите адрес. До этого работа сохраняется в локальном кэше
            аккаунта, но чтение и отправка изменений в облако не запускаются.
          </p>
          <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
          <div className="confirm__actions">
            <Button disabled={busy} onClick={() => void run(resendVerificationEmail)}>
              Отправить письмо ещё раз
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void run(refreshEmailVerification)}>
              Я подтвердил — проверить
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => void run(signOutUser).then(onClose)}>
              Выйти
            </Button>
          </div>
          <p className="hint">
            Вход через Google обычно уже содержит подтверждённый адрес. Для регистрации по почте подтверждение обязательно.
          </p>
        </div>
      );
    }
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
          Вы вошли как <b>{auth.user?.email ?? auth.user?.displayName ?? 'пользователь'}</b>. Эта библиотека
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
        <PublishedSharesPanel
          listPublishedShares={listPublishedShares}
          deletePublishedShare={deletePublishedShare}
        />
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
      <label className="save-scene__field">
        <span>Почта</span>
        <input
          className="text-input"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label className="save-scene__field">
        <span>Пароль</span>
        <input
          className="text-input"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void run(() => signInWithEmail(email, password));
          }}
        />
      </label>
      <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
      <div className="confirm__actions">
        <Button variant="primary" disabled={busy} onClick={() => void run(() => signInWithEmail(email, password))}>
          Войти
        </Button>
        <Button disabled={busy} onClick={() => void run(() => registerWithEmail(email, password))}>
          Зарегистрироваться
        </Button>
        <Button disabled={busy} onClick={() => void run(signInWithGoogle)}>
          Через Google
        </Button>
      </div>
    </div>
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

function PublishedSharesPanel({
  listPublishedShares,
  deletePublishedShare,
}: {
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  deletePublishedShare: ((shareId: string) => Promise<void>) | null;
}): ReactNode {
  const [shares, setShares] = useState<PublishedShare[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const load = useCallback(async (): Promise<void> => {
    setShares(null);
    setLoadError(null);
    try {
      if (!listPublishedShares) throw new Error('Список публикаций в этой сборке недоступен');
      setShares(await listPublishedShares());
    } catch (failure) {
      setShares([]);
      setLoadError(failure instanceof Error ? failure.message : 'Не удалось загрузить публикации');
    }
  }, [listPublishedShares]);

  useEffect(() => {
    void load();
  }, [load]);

  const copy = async (share: PublishedShare): Promise<void> => {
    setActionError(null);
    setCopied(null);
    try {
      if (!navigator.clipboard) throw new Error('Буфер обмена недоступен');
      await navigator.clipboard.writeText(shareUrlById(share.shareId));
      setCopied(share.shareId);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Не удалось скопировать ссылку');
    }
  };

  const revoke = async (shareId: string): Promise<void> => {
    setDeleting(shareId);
    setActionError(null);
    try {
      if (!deletePublishedShare) throw new Error('Отключение ссылок в этой сборке недоступно');
      await deletePublishedShare(shareId);
      setShares((current) => current?.filter((share) => share.shareId !== shareId) ?? []);
      setConfirming(null);
      setCopied((current) => current === shareId ? null : current);
    } catch (failure) {
      setActionError(failure instanceof Error ? failure.message : 'Не удалось отключить ссылку');
    } finally {
      setDeleting(null);
    }
  };

  return (
    <section className="published-shares" aria-labelledby="published-shares-heading">
      <h3 id="published-shares-heading">Опубликованные ссылки</h3>
      <p className="hint">
        Каждая онлайн-ссылка — отдельный неизменяемый снимок. Отключение удалит снимок, и адрес перестанет открываться.
      </p>
      {shares === null ? <p role="status" aria-live="polite">Загружаем публикации…</p> : null}
      {loadError ? (
        <div className="published-shares__error" role="alert">
          <p>{loadError}</p>
          <Button onClick={() => void load()}>Повторить</Button>
        </div>
      ) : null}
      {actionError ? <p className="field-error" role="alert">{actionError}</p> : null}
      {shares?.length === 0 && !loadError ? <p className="hint">Опубликованных онлайн-ссылок пока нет.</p> : null}
      {shares && shares.length > 0 ? (
        <ul className="published-shares__list">
          {shares.map((share) => (
            <li key={share.shareId} className="published-share">
              <div className="published-share__body">
                <strong>{share.title || 'Без названия'}</strong>
                <span>{publishedAt(share.createdAt)}</span>
              </div>
              {confirming === share.shareId ? (
                <div className="published-share__confirm">
                  <span>Отключить эту ссылку без возможности восстановления?</span>
                  <div className="published-share__actions">
                    <Button
                      variant="danger"
                      disabled={deleting === share.shareId}
                      onClick={() => void revoke(share.shareId)}
                    >
                      {deleting === share.shareId ? 'Отключаем…' : 'Подтвердить отключение'}
                    </Button>
                    <Button variant="ghost" disabled={deleting === share.shareId} onClick={() => setConfirming(null)}>
                      Отмена
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="published-share__actions">
                  <Button onClick={() => void copy(share)}>
                    {copied === share.shareId ? 'Ссылка скопирована' : 'Копировать ссылку'}
                  </Button>
                  <Button variant="danger" onClick={() => setConfirming(share.shareId)}>Отключить ссылку</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

export function AccountModal(props: {
  auth: AuthState;
  cloudStatus: CloudStatus;
  online: boolean;
  onSync: () => void;
  onClose: () => void;
  listPublishedShares: (() => Promise<PublishedShare[]>) | null;
  deletePublishedShare: ((shareId: string) => Promise<void>) | null;
}): ReactNode {
  return (
    <Modal title={props.auth.status === 'signed-in' ? 'Аккаунт' : 'Вход в аккаунт'} onClose={props.onClose} wide={props.auth.status === 'signed-in'}>
      <AccountPanel {...props} />
    </Modal>
  );
}
