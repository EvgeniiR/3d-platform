import { createPublicationId, type CatalogBackend } from './catalog';

const PREFIX = 'stereometry:publication-view:';
const tokens = new Map<string, string>();

/** A token is local to one publication and day; it is not a cross-task visitor identity. */
export function publicationViewToken(publicationId: string, now = new Date()): string {
  const key = `${PREFIX}${now.toISOString().slice(0, 10)}:${publicationId}`;
  let token = tokens.get(key);
  try {
    token ??= localStorage.getItem(key) ?? undefined;
  } catch {
    /* Memory remains sufficient for repeated attempts in this page. */
  }
  if (!token) token = createPublicationId();
  tokens.set(key, token);
  try {
    localStorage.setItem(key, token);
    const oldest = new Date(now.getTime() - 86_400_000).toISOString().slice(0, 10);
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const stored = localStorage.key(index);
      if (stored?.startsWith(PREFIX) && stored.slice(PREFIX.length, PREFIX.length + 10) < oldest) localStorage.removeItem(stored);
    }
  } catch {
    /* Statistics must never block opening a lesson. */
  }
  return token;
}

/** Called only after a public copy is durably applied, with no document outbox entry. */
export async function recordAcceptedPublication(backend: CatalogBackend, id: string): Promise<void> {
  const token = publicationViewToken(id);
  try {
    await backend.recordView(id, token);
  } catch (error) {
    const status = error && typeof error === 'object' && 'status' in error ? error.status : 0;
    if (status !== 0 && !(typeof status === 'number' && status >= 500)) return;
    try {
      await backend.recordView(id, token);
    } catch {
      /* A failed metric can undercount; the lesson is already safe. */
    }
  }
}
