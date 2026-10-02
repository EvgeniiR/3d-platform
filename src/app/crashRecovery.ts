import { tr } from '../i18n/messages';
/**
 * What the crash screen carries across a reload, and the letter it offers to send.
 *
 * Both notes live in `sessionStorage`: they belong to this tab and to the minutes after a
 * crash, not to the device. A storage the browser blocks makes every function here quietly
 * answer «nothing recorded» — the crash screen must stand without it.
 */

export type SessionStore = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const CRASH_KEY = 'stereometry:crash';
const CLEAN_START_KEY = 'stereometry:clean-start';

/**
 * How soon after the reload a second crash counts as the same failure coming back.
 *
 * A board that breaks while opening the draft breaks within seconds of the reload; two
 * minutes leave room for a slow school machine and a teacher who repeats the last action,
 * while a failure after a stretch of ordinary work is a new one, answered by a new reload.
 */
export const REPEAT_WINDOW_MS = 2 * 60_000;

/** The contact address published in `public/legal/privacy.html`. */
export const DEVELOPER_ADDRESS = 'evgromr1@gmail.com';

const MESSAGE_LIMIT = 500;

/** The tab's session storage, or `null` where the browser refuses it. */
export function sessionStore(): SessionStore | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

interface CrashRecord {
  crashedAt: number;
  /** When the first page after that crash started; absent until that page loads. */
  reloadedAt?: number;
}

function readRecord(storage: SessionStore | null): CrashRecord | null {
  try {
    const raw = storage?.getItem(CRASH_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== 'object' || !('crashedAt' in value) || typeof value.crashedAt !== 'number') return null;
    const reloadedAt = 'reloadedAt' in value && typeof value.reloadedAt === 'number' ? value.reloadedAt : undefined;
    return { crashedAt: value.crashedAt, reloadedAt };
  } catch {
    return null;
  }
}

/**
 * Called once as the page starts, before anything renders.
 *
 * The first page after a crash is the reload a second crash is measured from, whether the
 * teacher pressed the button on the crash screen or the browser's own. Any later page
 * means the board has since worked, so the record has nothing left to say.
 */
export function notePageStart(storage: SessionStore | null, now: number): void {
  const record = readRecord(storage);
  if (!record || !storage) return;
  try {
    if (record.reloadedAt === undefined) storage.setItem(CRASH_KEY, JSON.stringify({ ...record, reloadedAt: now }));
    else storage.removeItem(CRASH_KEY);
  } catch {
    // Without the record a repeated failure reads as a first one; reload stays on offer.
  }
}

/** Whether a crash now comes shortly after this page was reloaded because of a crash. */
export function crashRepeats(storage: SessionStore | null, now: number): boolean {
  const reloadedAt = readRecord(storage)?.reloadedAt;
  return reloadedAt !== undefined && now >= reloadedAt && now - reloadedAt <= REPEAT_WINDOW_MS;
}

export function recordCrash(storage: SessionStore | null, now: number): void {
  try {
    storage?.setItem(CRASH_KEY, JSON.stringify({ crashedAt: now } satisfies CrashRecord));
  } catch {
    // See `notePageStart`.
  }
}

/**
 * Ask the next page to open a clean board. `false` when the request could not be written:
 * a reload would then bring back the same draft, and the screen has to say so instead.
 */
export function requestCleanStart(storage: SessionStore | null): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CLEAN_START_KEY, '1');
    return storage.getItem(CLEAN_START_KEY) === '1';
  } catch {
    return false;
  }
}

/**
 * Take the request, once. A request that cannot be removed is not acted on: it would be
 * found again on every later load and move each new draft away in its turn.
 */
export function consumeCleanStart(storage: SessionStore | null): boolean {
  if (!storage) return false;
  try {
    const requested = storage.getItem(CLEAN_START_KEY) === '1';
    storage.removeItem(CLEAN_START_KEY);
    return requested;
  } catch {
    return false;
  }
}

/** The error in one line for the details and the letter: its kind and its message. */
export function describeError(error: unknown): string {
  try {
    const text = error instanceof Error
      ? (error.message ? `${error.name}: ${error.message}` : error.name)
      : String(error);
    return text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT)}…` : text;
  } catch {
    return tr("Неизвестная ошибка");
  }
}

/**
 * A letter to the developer, filled in and left for the teacher to send.
 *
 * It carries the error line and the build and nothing else: no scene, no title, no names.
 * The teacher can add what happened in their own words before sending.
 */
export function developerMailto(error: string, buildId: string): string {
  const subject = tr("Ошибка на площадке «Стереометрия»");
  const body = tr("Ошибка: {{0}}\r\nВерсия площадки: {{1}}\r\n", [error, buildId]);
  return `mailto:${DEVELOPER_ADDRESS}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
