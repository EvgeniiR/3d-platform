import type { AppLocale } from '../../src/i18n/locale';
import { APP_PATH } from '../appPath';
import { ApiError } from '../errors';

const subjectPaths = {
  stereometry: APP_PATH,
  motion: '/motion/',
} as const;

export type AuthSubject = keyof typeof subjectPaths;

export const authSubjects: readonly AuthSubject[] = Object.keys(subjectPaths) as AuthSubject[];

export function readAuthSubject(value: unknown): AuthSubject {
  if (value === undefined) return 'stereometry';
  if (typeof value === 'string' && Object.hasOwn(subjectPaths, value)) return value as AuthSubject;
  throw new ApiError(400, 'unknown-auth-subject', 'Вход с этой страницы не поддерживается.');
}

export function authSubjectPath(subject: AuthSubject, locale: AppLocale): string {
  return `${subjectPaths[subject]}${locale === 'en' ? '?lang=en' : ''}`;
}
