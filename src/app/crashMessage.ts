import { tr } from '../i18n/messages';

/** The contact address published in `public/legal/privacy.html`. */
export const DEVELOPER_ADDRESS = 'evgromr1@gmail.com';

const MESSAGE_LIMIT = 500;

/** The error in one line for the details and the letter: its kind and its message. */
export function describeError(error: unknown): string {
  try {
    const text = error instanceof Error ? (error.message ? `${error.name}: ${error.message}` : error.name) : String(error);
    return text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT)}…` : text;
  } catch {
    return tr('Неизвестная ошибка');
  }
}

/**
 * A letter to the developer, filled in and left for the teacher to send.
 *
 * It carries the error line and the build and nothing else: no scene, no title, no names.
 * The teacher can add what happened in their own words before sending.
 */
export function developerMailto(error: string, buildId: string): string {
  const subject = tr('Ошибка на площадке «Стереометрия»');
  const body = tr('Ошибка: {{0}}\r\nВерсия площадки: {{1}}\r\n', [error, buildId]);
  return `mailto:${DEVELOPER_ADDRESS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
