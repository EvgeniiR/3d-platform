/**
 * Вход в аккаунт.
 *
 * Аккаунт здесь — не пропуск в приложение, а способ носить сцены между компьютерами:
 * без него всё работает как раньше, локально. Поэтому кнопка неяркая и стоит с краю,
 * а окно прямо говорит, что даёт вход и что происходит без него.
 */

import { type ReactNode, useState } from 'react';
import type { AuthState } from '../auth/useAuth';
import { registerWithEmail, signInWithEmail, signInWithGoogle, signOutUser } from '../auth/authService';
import { Button } from './atoms';
import { Modal } from './Modals';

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
    <Button variant="ghost" onClick={onOpen} title={auth.status === 'signed-in' ? 'Аккаунт и синхронизация' : 'Войти, чтобы сцены открывались на другом компьютере'}>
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
  cloudLabel,
  cloudDetail,
  pending,
  onSync,
  onClose,
}: {
  auth: AuthState;
  cloudLabel: string | null;
  cloudDetail: string;
  pending: number;
  onSync: () => void;
  onClose: () => void;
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
    return (
      <div className="account">
        <p className="modal__lead">
          Вы вошли как <b>{auth.user?.email ?? auth.user?.displayName ?? 'пользователь'}</b>. Именованные сцены
          хранятся и здесь, и в аккаунте: работать можно без сети, а изменения уезжают, как только она появится.
        </p>
        <p className={`account__status${pending > 0 ? ' account__status--pending' : ''}`} aria-live="polite">
          {cloudLabel ?? 'Синхронизация выключена'} — {cloudDetail}
        </p>
        <div className="confirm__actions">
          <Button onClick={onSync} disabled={busy}>Синхронизировать сейчас</Button>
          <Button variant="ghost" disabled={busy} onClick={() => void run(signOutUser).then(onClose)}>
            Выйти
          </Button>
        </div>
        <p className="hint">
          Выход не удаляет сцены из этого браузера: локальная работа остаётся на месте.
        </p>
      </div>
    );
  }

  return (
    <div className="account">
      <p className="modal__lead">
        Вход нужен только для того, чтобы сцены открывались на другом компьютере. Без него площадка
        работает полностью: сцены сохраняются в этом браузере, ссылки и файлы работают как обычно.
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

export function AccountModal(props: {
  auth: AuthState;
  cloudLabel: string | null;
  cloudDetail: string;
  pending: number;
  onSync: () => void;
  onClose: () => void;
}): ReactNode {
  return (
    <Modal title={props.auth.status === 'signed-in' ? 'Аккаунт' : 'Вход в аккаунт'} onClose={props.onClose}>
      <AccountPanel {...props} />
    </Modal>
  );
}
