import { describe, expect, it } from 'vitest';
import type { DocumentDurability } from './repository';
import { describeSaveState, workKey, type SaveInput } from './saveState';

const base: SaveInput = { local: 'saved', durability: null, queued: false, documentId: 'doc', revision: 7, namedRevision: null };
function durable(location: DocumentDurability['location'], kind: DocumentDurability['kind'] = 'draft'): DocumentDurability {
  return { kind, documentId: 'doc', revision: 7, location, error: location === 'failed' ? 'Сеть недоступна.' : null };
}

describe('work state and current revision durability', () => {
  it('keeps new drafts, edited scenes and saved scenes distinct at every destination', () => {
    for (const location of ['device', 'queued', 'synced', 'failed'] as const) {
      for (const namedRevision of [null, 6, 7]) {
        const view = describeSaveState({
          ...base,
          namedRevision,
          durability: durable(location, namedRevision === 7 ? 'scene' : 'draft'),
          queued: true,
        });
        expect(view.label).toBe(
          namedRevision === null ? 'Черновик' : namedRevision === 6 ? 'Изменения в черновике' : 'Сохранено в библиотеке',
        );
        expect(view.namedSaved).toBe(namedRevision === 7);
        expect(view.detail).toContain(location === 'synced' ? 'в облаке' : 'на устройстве');
      }
    }
  });
  it('never borrows a location or named confirmation from another document, revision or record kind', () => {
    for (const mismatch of [{ documentId: 'another' }, { revision: 6 }, { kind: 'draft' as const }]) {
      const view = describeSaveState({ ...base, namedRevision: 7, durability: { ...durable('synced', 'scene'), ...mismatch } });
      expect(view).toMatchObject({ label: 'Сохранение задачи', detail: 'сохраняем на устройстве…', namedSaved: false });
    }
    expect(describeSaveState({ ...base, namedRevision: 6, durability: { ...durable('synced', 'scene'), revision: 6 } })).toMatchObject({
      label: 'Изменения в черновике',
      namedSaved: false,
    });
  });
  it('requires a new save for a revision outside the queue', () => {
    const view = describeSaveState({ ...base, durability: durable('queued') });
    expect(view).toMatchObject({ label: 'Черновик', detail: 'на устройстве', tone: 'warn', retryable: false });
    expect(view.issue).toContain('сохраните задачу заново');
  });
  it('preserves the full cloud error and offers retry for this revision', () => {
    expect(describeSaveState({ ...base, durability: durable('failed'), queued: true })).toMatchObject({
      label: 'Черновик',
      issue: 'Не удалось сохранить в облаке. Сеть недоступна.',
      retryable: true,
      tone: 'danger',
    });
  });
  it('routes rejected operations to account recovery instead of retrying an empty queue', () => {
    expect(describeSaveState({ ...base, durability: durable('failed'), queued: false })).toMatchObject({
      retryable: false,
      offerAccount: true,
    });
  });
  it('does not claim previous durability while saving or when storage is blocked', () => {
    for (const local of ['saving', 'unavailable'] as const) {
      const view = describeSaveState({ ...base, local, namedRevision: 7, durability: durable('synced', 'scene') });
      expect(view.namedSaved).toBe(false);
      expect(view.detail).not.toContain('в облаке');
      expect(view.offerExport).toBe(local === 'unavailable');
    }
  });
});

describe('which work a write is about', () => {
  /**
   * The case the key exists for: a task opened from the library replaces the board a
   * session started with, and both stand at revision 1. Autosave watching the revision
   * alone saw no change, kept the debounced write of the previous document, and put the
   * old work back into the draft.
   */
  it('separates two documents standing at the same revision', () => {
    expect(workKey({ documentId: 'board', revision: 1 })).not.toBe(workKey({ documentId: 'library-task', revision: 1 }));
  });

  it('separates two revisions of one document', () => {
    expect(workKey({ documentId: 'board', revision: 1 })).not.toBe(workKey({ documentId: 'board', revision: 2 }));
  });

  /** An unchanged screen must not rearm the debounce on every render. */
  it('says the same thing about the same work', () => {
    expect(workKey({ documentId: 'board', revision: 4 })).toBe(workKey({ documentId: 'board', revision: 4 }));
  });
});
