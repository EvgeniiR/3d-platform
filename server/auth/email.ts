/**
 * Адрес почты: нормализация и проверка.
 *
 * Проверка намеренно грубая — наличие одного `@`, непустые части, точка в домене и предел
 * длины. Полная проверка по RFC 5322 не нужна и вредна: она принимает адреса, которых не
 * бывает у людей, отвергает те, что бывают, и всё равно ничего не доказывает. Единственное
 * настоящее доказательство — письмо, которое дошло, и оно у нас есть (`email_verified`).
 */

/** Предел из схемы (`users.email`): столько же разрешает и почтовый протокол. */
export const EMAIL_MAX_LENGTH = 254;

/**
 * Вид для хранения и сравнения. Регистр снимается целиком, включая локальную часть: по
 * стандарту она чувствительна к регистру, но ни один почтовый провайдер этим не
 * пользуется, а вот учитель, набравший адрес с заглавной буквы, встречается постоянно.
 */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isEmail(value: string): boolean {
  if (value.length < 3 || value.length > EMAIL_MAX_LENGTH) return false;
  if (/[\s<>,;"\\]/.test(value)) return false;
  const parts = value.split('@');
  if (parts.length !== 2) return false;
  const [local, domain] = parts;
  if (local.length === 0 || domain.length < 3) return false;
  // Домен без точки — это внутреннее имя сети, а не адрес, куда дойдёт письмо снаружи.
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
}
