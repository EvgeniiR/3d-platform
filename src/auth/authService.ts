/**
 * Тонкая обёртка над Firebase Auth — единственное место в приложении, которое
 * знает про firebase/auth напрямую. Всё остальное (UI, хук useAuth) работает
 * через эти функции и тип AuthUser, поэтому смена провайдера аутентификации в
 * будущем локализована здесь, а не размазана по коду (см. план: снижение лок-ина).
 *
 * Когда Firebase не сконфигурирован (офлайн-сборка, нет ключей) — auth равен null,
 * и любая попытка входа осмысленно падает понятной ошибкой, а не «cannot read of null».
 */
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getIdToken,
  onIdTokenChanged,
  reload,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase/config';
import {
  cloudE2eEnabled,
  cloudE2eRefreshVerification,
  cloudE2eRegister,
  cloudE2eResendVerification,
  cloudE2eSignIn,
  cloudE2eSignInWithGoogle,
  cloudE2eSignOut,
} from '../testing/cloudE2e';

/** Наш «плоский» пользователь — UI не должен зависеть от формы firebase User. */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  /** Firestore writes require this Auth token claim. */
  emailVerified: boolean;
}

export class AuthUnavailableError extends Error {
  constructor() {
    super('Вход недоступен: приложение открыто без подключения к Firebase (офлайн-режим).');
    this.name = 'AuthUnavailableError';
  }
}

export function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    emailVerified: user.emailVerified,
  };
}

function requireAuth() {
  if (!auth) throw new AuthUnavailableError();
  return auth;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  if (cloudE2eEnabled) return cloudE2eSignIn(email, password);
  const credential = await signInWithEmailAndPassword(requireAuth(), email, password);
  return toAuthUser(credential.user);
}

export async function registerWithEmail(email: string, password: string): Promise<AuthUser> {
  if (cloudE2eEnabled) return cloudE2eRegister(email, password);
  const credential = await createUserWithEmailAndPassword(requireAuth(), email, password);
  await sendEmailVerification(credential.user);
  return toAuthUser(credential.user);
}

export async function signInWithGoogle(): Promise<AuthUser> {
  if (cloudE2eEnabled) return cloudE2eSignInWithGoogle();
  const provider = new GoogleAuthProvider();
  const credential = await signInWithPopup(requireAuth(), provider);
  return toAuthUser(credential.user);
}

export async function signOutUser(): Promise<void> {
  if (cloudE2eEnabled) return cloudE2eSignOut();
  await signOut(requireAuth());
}

export async function resendVerificationEmail(): Promise<void> {
  if (cloudE2eEnabled) return cloudE2eResendVerification();
  const user = requireAuth().currentUser;
  if (!user) throw new Error('Сначала войдите в аккаунт');
  if (!user.emailVerified) await sendEmailVerification(user);
}

/** Обновляет и профиль, и ID token с claim email_verified для Firestore Rules. */
export async function refreshEmailVerification(): Promise<AuthUser> {
  if (cloudE2eEnabled) return cloudE2eRefreshVerification();
  const user = requireAuth().currentUser;
  if (!user) throw new Error('Сначала войдите в аккаунт');
  await reload(user);
  await getIdToken(user, true);
  return toAuthUser(user);
}

/** Реэкспорт для useAuth — хук реагирует и на принудительное обновление token claims. */
export { onIdTokenChanged };
