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
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth } from '../firebase/config';

/** Наш «плоский» пользователь — UI не должен зависеть от формы firebase User. */
export interface AuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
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
  };
}

function requireAuth() {
  if (!auth) throw new AuthUnavailableError();
  return auth;
}

export async function signInWithEmail(email: string, password: string): Promise<AuthUser> {
  const credential = await signInWithEmailAndPassword(requireAuth(), email, password);
  return toAuthUser(credential.user);
}

export async function registerWithEmail(email: string, password: string): Promise<AuthUser> {
  const credential = await createUserWithEmailAndPassword(requireAuth(), email, password);
  return toAuthUser(credential.user);
}

export async function signInWithGoogle(): Promise<AuthUser> {
  const provider = new GoogleAuthProvider();
  const credential = await signInWithPopup(requireAuth(), provider);
  return toAuthUser(credential.user);
}

export async function signOutUser(): Promise<void> {
  await signOut(requireAuth());
}

/** Реэкспорт для useAuth — чтобы хук тоже не импортировал firebase/auth напрямую. */
export { onAuthStateChanged };
