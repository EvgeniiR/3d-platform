import { isPublicationId } from './catalog';
import { LIBRARY } from '../tasks/library';

const KEY = 'stereometry:taskbook-return';
let pending: string | null = null;
function valid(target: unknown): target is string {
  if (target === 'publications') return true;
  if (typeof target !== 'string') return false;
  return target.startsWith('publication:')
    ? isPublicationId(target.slice(12))
    : target.startsWith('builtin:') && LIBRARY.some((task) => task.id === target.slice(8));
}

/** Only public task identity crosses sign-in; personal list filters and scenes never do. */
export function rememberTaskbookReturn(target: string): void {
  if (!valid(target)) return;
  pending = target;
  try {
    sessionStorage.setItem(KEY, target);
  } catch {
    /* Same-page sign-in can use memory. */
  }
}
export function consumeTaskbookReturn(): string | null {
  let target = pending;
  pending = null;
  try {
    target ??= sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    /* No storage is required to work locally. */
  }
  return valid(target) ? target : null;
}
