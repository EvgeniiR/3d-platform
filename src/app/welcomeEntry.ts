/**
 * Whether the page was opened the way a first-time visitor opens it, so that the welcome
 * dialog may appear.
 *
 * A link or an account return carries a hash or a query and has its own purpose; the
 * dialog would only stand in the way. The language is the exception: `?lang=ru|en` is the
 * address a search result points at (`src/i18n/sitePage.ts`), and its visitor is exactly
 * the newcomer the welcome is for. Any other parameter still blocks it.
 */
export function mayShowWelcome(hash: string, search: string): boolean {
  if (hash) return false;
  const params = new URLSearchParams(search);
  params.delete('lang');
  return [...params].length === 0;
}
