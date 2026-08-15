/**
 * Вход в аккаунт.
 *
 * Без входа владелец библиотеки — это устройство. После входа владельцем становится
 * аккаунт, а локальная IndexedDB служит его офлайн-кэшем и очередью (D-022).
 */

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import { AUTH_PROVIDER_TITLES, signInWithProvider, signOutUser, type AuthProvider } from '../auth/authService';
import { shareUrlById, type PublishedShare } from '../app/share';
import type { RejectedOperation } from '../app/repository';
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
  // Сообщения приходят с сервера готовым русским текстом и показываются дословно.
  return error instanceof Error ? error.message : 'Не удалось войти';
}

/**
 * Три провайдера равноправны и стоят рядом. VK ID и Яндекс ID — не запасной путь на
 * случай отказа Google, а основной для сетей, где Google недоступен (D-029), поэтому ни
 * один из них не спрятан под «другие способы».
 */
const SIGN_IN_PROVIDERS: readonly AuthProvider[] = ['google', 'vk', 'yandex'];

function AccountPanel({
  auth,
  cloudStatus,
  online,
  onSync,
  onClose,
  listPublishedShares,
  listRejectedOperations,
  retryRejectedOperation,
}: {
  auth: AuthState;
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
        <RejectedOperationsPanel
          listRejectedOperations={listRejectedOperations}
          retryRejectedOperation={retryRejectedOperation}
        />
        <PublishedSharesPanel listPublishedShares={listPublishedShares} />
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
      <div aria-live="polite">{error ? <p className="field-error">{error}</p> : null}</div>
      {/* Паролей нет: вход только через внешнего провайдера (D-029). */}
      <div className="account__providers">
        {SIGN_IN_PROVIDERS.map((provider) => (
          <Button
            key={provider}
            variant="primary"
            disabled={busy}
            onClick={() => void run(() => signInWithProvider(provider))}
          >
            Через {AUTH_PROVIDER_TITLES[provider]}
          </Button>
        ))}
      </div>
      <p className="hint">
        Пароля здесь нет: вход подтверждает выбранный сервис, и он же восстанавливает доступ.
        Любой из трёх подходит одинаково — выбирайте тот, которым уже пользуетесь.
      </p>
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

  return (
    <section className="published-shares" aria-labelledby="published-shares-heading">
      <h3 id="published-shares-heading">Опубликованные ссылки</h3>
      <p className="hint">
        Каждая онлайн-ссылка — отдельный снимок задачи на момент публикации. Такой адрес
        работает всегда: он не меняется от ваших правок и его нельзя убрать. Здесь можно найти
        нужную публикацию и скопировать адрес заново.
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

export function AccountModal(props: {
  auth: AuthState;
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
