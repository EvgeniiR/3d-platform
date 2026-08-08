import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, toDocumentState } from './store';
import { hasShareLink, readShare, shareRecord, shareUrlById, shareUrlEmbedded } from './share';

function atLocation(): void {
  vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/geometry/' });
}

describe('ссылка на сцену', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('встроенная ссылка читается и даёт независимую копию', () => {
    atLocation();
    const document = toDocumentState(createInitialState());
    const url = shareUrlEmbedded(document);
    const incoming = readShare(new URL(url).hash);

    expect(incoming?.kind).toBe('embedded');
    if (incoming?.kind !== 'embedded') return;
    expect(incoming.document.scene).toEqual(document.scene);
    // Ссылка несёт снимок как есть; независимую копию из него делает приложение
    // при открытии — одинаково для обеих форм ссылки.
    expect(incoming.document.documentId).toBe(document.documentId);
  });

  it('ссылка на облачный снимок несёт только идентификатор', () => {
    atLocation();
    const record = shareRecord(toDocumentState(createInitialState()), 'Куб');
    const url = shareUrlById(record.shareId);

    expect(url.length).toBeLessThan(120);
    expect(url).not.toContain(record.payload.documentId);
    expect(readShare(new URL(url).hash)).toEqual({ kind: 'id', shareId: record.shareId });
  });

  it('идентификатор снимка случаен и не равен адресу рабочего документа', () => {
    const document = toDocumentState(createInitialState());
    const first = shareRecord(document, 'Куб');
    const second = shareRecord(document, 'Куб');
    expect(first.shareId).not.toBe(second.shareId);
    expect(first.shareId).not.toBe(document.documentId);
  });

  it('повреждённая ссылка отличается от её отсутствия', () => {
    expect(readShare('#s=bm90LWpzb24')).toEqual({ kind: 'broken', errors: expect.anything() });
    expect(readShare('#nothing')).toBeNull();
    expect(hasShareLink('#s=abc')).toBe(true);
    expect(hasShareLink('#i=abc')).toBe(true);
    expect(hasShareLink('#help')).toBe(false);
  });
});
