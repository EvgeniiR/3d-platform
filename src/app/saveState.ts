/** Work identity and durability of exactly the open document revision. */
import type { DocumentDurability } from './repository';

export type LocalStage = 'saving' | 'saved' | 'unavailable';
export type Tone = 'normal' | 'warn' | 'danger';
export interface SaveView {
  label: string;
  detail: string;
  tone: Tone;
  issue: string | null;
  offerExport: boolean;
  retryable: boolean;
  namedSaved: boolean;
  offerAccount: boolean;
  offerSave: boolean;
}
export interface SaveInput {
  local: LocalStage;
  durability: DocumentDurability | null;
  queued: boolean;
  documentId: string;
  revision: number;
  namedRevision: number | null;
}

/**
 * Which work a write is about.
 *
 * A revision number alone does not say: the board a session opens with and a task taken
 * from the library both stand at revision 1 the moment they appear, so the number is the
 * same across a document that was replaced wholesale. Autosave watches this key instead,
 * and the difference between the two is a defect that was real. A debounced write of the
 * previous document landed after the newly opened task had already been stored, put the
 * old work back into the draft, and never rearmed — nothing had changed for a watcher of
 * revisions. The board then said «сохраняем на устройстве…» for as long as it was left
 * alone, and a reload brought back the board the teacher had just left.
 */
export function workKey(work: { documentId: string; revision: number }): string {
  return `${work.documentId}@${work.revision}`;
}

export function describeSaveState(input: SaveInput): SaveView {
  const { local, queued, documentId, revision, namedRevision } = input;
  const expectedKind = namedRevision === revision ? 'scene' : 'draft';
  // Asynchronous repository reads can still describe the previous screen revision.
  const durability = local === 'saved' && input.durability?.documentId === documentId
    && input.durability.revision === revision && input.durability.kind === expectedKind
    ? input.durability : null;
  const namedSaved = expectedKind === 'scene' && durability !== null;
  const label = namedSaved ? 'Сохранено в библиотеке'
    : namedRevision === null ? 'Черновик'
      : namedRevision !== revision ? 'Изменения в черновике' : 'Сохранение сцены';
  const base: SaveView = { label, detail: '', tone: 'normal', issue: null, offerExport: false, retryable: false, namedSaved, offerAccount: false, offerSave: false };
  if (local === 'unavailable') return { ...base, detail: 'не записано на устройстве', tone: 'danger',
    issue: 'Автосохранение недоступно. Экспортируйте задачу файлом, чтобы не потерять работу.', offerExport: true };
  if (!durability) return { ...base, detail: 'сохраняем на устройстве…' };
  if (durability.location === 'device') return { ...base, detail: 'на устройстве' };
  if (durability.location === 'queued') return queued
    ? { ...base, detail: 'на устройстве · ждёт сеть', tone: 'warn' }
    : { ...base, detail: 'на устройстве', tone: 'warn', offerSave: true,
      issue: 'В облако не отправлено. Эта версия не стоит в очереди и сама в облако не уедет: сохраните задачу заново.' };
  if (durability.location === 'failed') return { ...base, detail: 'на устройстве · ошибка облака', tone: 'danger',
    issue: `Не удалось сохранить в облаке. ${durability.error ?? 'Облако не ответило.'}${queued ? '' : ' Откройте «Не отправлено в облако» в аккаунте, чтобы отправить эту версию заново.'}`, retryable: queued, offerAccount: !queued };
  return { ...base, detail: 'в облаке' };
}
