import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialState, reducer, toDocumentState } from './store';
import {
  assessEmbeddedLink,
  canPublishOnline,
  chooseShareKind,
  consumeShareHash,
  defaultShareKind,
  hasShareLink,
  initialIncomingShareState,
  isMeaningfulDocument,
  isShareId,
  readShare,
  shareRecord,
  shareUrlById,
  shareUrlEmbedded,
  sortPublishedShares,
  stateFromShareApplyFailure,
  stateFromShareFetch,
} from './share';

function atLocation(): void {
  vi.stubGlobal('location', { origin: 'https://school.example', pathname: '/geometry/' });
}

describe('scene link', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('an embedded link is read and gives an independent copy', () => {
    atLocation();
    const document = toDocumentState(createInitialState());
    const url = shareUrlEmbedded(document);
    const incoming = readShare(new URL(url).hash);

    expect(incoming?.kind).toBe('embedded');
    if (incoming?.kind !== 'embedded') return;
    expect(incoming.document.scene).toEqual(document.scene);
    // The link carries the snapshot as is; the application makes an independent copy from it
    // when opening — in the same way for both link forms.
    expect(incoming.document.documentId).toBe(document.documentId);
  });

  it('preserves hidden constructions in an embedded link', () => {
    atLocation();
    const start = createInitialState();
    const a = start.scene.points.find((point) => point.name === 'A');
    const c = start.scene.points.find((point) => point.name === 'C');
    if (!a || !c) throw new Error('The cube endpoints are missing');
    const withPoint = reducer(start, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: a.id, b: c.id },
    });
    const point = withPoint.scene.points.at(-1);
    if (!point) throw new Error('The midpoint was not created');
    const hidden = reducer(withPoint, {
      type: 'set-object-hidden',
      object: { kind: 'point', id: point.id },
      hidden: true,
    });

    const incoming = readShare(new URL(shareUrlEmbedded(toDocumentState(hidden))).hash);
    expect(incoming?.kind).toBe('embedded');
    if (incoming?.kind !== 'embedded') return;
    expect(incoming.document.scene.points.find((candidate) => candidate.id === point.id)?.hidden).toBe(true);
  });

  it('carries a section and points given by parallelism unchanged', () => {
    atLocation();
    const start = createInitialState();
    const id = (name: string) => start.scene.points.find((point) => point.name === name)?.id ?? '';
    const withMids = [['A', 'B'], ['B', 'C']].reduce((state, [a, b]) => reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'midpoint', a: id(a), b: id(b) },
    }), start);
    const [k, l] = withMids.scene.points.slice(-2).map((point) => point.id);
    const plane = { refs: [k, l, id('B'), id('B1')], form: 'parallel-line' as const };
    const cut = reducer(withMids, { type: 'add-section', plane });
    const built = reducer(reducer(cut, { type: 'add-section-parts', id: cut.scene.sections[0].id }), {
      type: 'add-derived-point',
      def: { kind: 'reflect-plane', point: k, refs: [id('D1'), id('A'), id('B'), id('C')], form: 'parallel-plane' },
    });
    expect(built.scene.sections[0].form).toBe('parallel-line');
    expect(built.scene.points.filter((point) => 'form' in point.def)).toHaveLength(3);

    const document = toDocumentState(built);
    const incoming = readShare(new URL(shareUrlEmbedded(document)).hash);
    expect(incoming?.kind).toBe('embedded');
    if (incoming?.kind !== 'embedded') return;
    expect(incoming.document.scene.sections).toStrictEqual(document.scene.sections);
    expect(incoming.document.scene.points).toStrictEqual(document.scene.points);
    expect(incoming.document.scene).toEqual(document.scene);
  });

  it('a cloud snapshot link carries only an identifier', () => {
    atLocation();
    const record = shareRecord(toDocumentState(createInitialState()), 'Куб');
    const url = shareUrlById(record.shareId);

    expect(url.length).toBeLessThan(120);
    expect(url).not.toContain(record.payload.documentId);
    expect(readShare(new URL(url).hash)).toEqual({ kind: 'id', shareId: record.shareId });
  });

  it('the snapshot identifier is random and not equal to the working document address', () => {
    const document = toDocumentState(createInitialState());
    const ids = new Set(Array.from({ length: 20 }, () => shareRecord(document, 'Куб').shareId));
    expect(ids.size).toBe(20);
    expect(ids.has(document.documentId)).toBe(false);
    expect([...ids].every(isShareId)).toBe(true);
  });

  it('the publication list is sorted by date without changing the backend array', () => {
    const source = [
      { shareId: 'old', title: 'Старая', createdAt: '2026-01-01T00:00:00.000Z' },
      { shareId: 'new', title: 'Новая', createdAt: '2026-02-01T00:00:00.000Z' },
    ];
    expect(sortPublishedShares(source).map((item) => item.shareId)).toEqual(['new', 'old']);
    expect(source.map((item) => item.shareId)).toEqual(['old', 'new']);
  });

  it('a corrupted link is distinguished from a missing one', () => {
    expect(readShare('#s=bm90LWpzb24')).toEqual({ kind: 'broken', errors: expect.anything() });
    expect(readShare('#i=abc')).toEqual({ kind: 'broken', errors: [expect.objectContaining({ path: 'shareId' })] });
    expect(readShare('#i=AbCdEfGhIjKlMnOp!')).toEqual({ kind: 'broken', errors: [expect.objectContaining({ path: 'shareId' })] });
    expect(readShare('#nothing')).toBeNull();
    expect(hasShareLink('#s=abc')).toBe(true);
    expect(hasShareLink('#i=abc')).toBe(true);
    expect(hasShareLink('#help')).toBe(false);
  });

  it('meaningful work is decided by the document and its pristine revision, not by the autosave envelope', () => {
    const fresh = createInitialState();
    const clean = toDocumentState(fresh);
    expect(isMeaningfulDocument(clean, fresh.pristineRevision)).toBe(false);
    // The first revision is the document as created, with or without the marker.
    expect(isMeaningfulDocument(clean, null)).toBe(false);
    const looked = reducer(fresh, { type: 'set-center-view', view: 'projection' });
    expect(isMeaningfulDocument(toDocumentState(looked), looked.pristineRevision)).toBe(false);
    // Past the first revision, no word about it means work: the question guards replacements.
    expect(isMeaningfulDocument(toDocumentState(looked), null)).toBe(true);
    expect(isMeaningfulDocument({ ...clean, provenance: { ...clean.provenance, source: 'share' } }, 1)).toBe(true);
  });

  it('the state machine distinguishes embedded, corruption and cloud fetch outcomes', () => {
    const document = toDocumentState(createInitialState());
    expect(initialIncomingShareState({ kind: 'id', shareId: 'one' })).toEqual({ kind: 'loading', shareId: 'one' });
    expect(initialIncomingShareState({ kind: 'embedded', document })).toMatchObject({ kind: 'ready', document });
    expect(initialIncomingShareState({ kind: 'broken', errors: [] })).toEqual({ kind: 'invalid', errors: [] });
    expect(stateFromShareFetch('one', { kind: 'not-found' })).toEqual({ kind: 'not-found', shareId: 'one' });
    expect(stateFromShareFetch('one', { kind: 'invalid' })).toEqual({ kind: 'invalid', shareId: 'one' });
    expect(stateFromShareFetch('one', { kind: 'ready', record: shareRecord(document, 'Из облака', 'one') }))
      .toMatchObject({ kind: 'ready', title: 'Из облака', document });
    expect(stateFromShareApplyFailure(document, 'Из ссылки')).toEqual({
      kind: 'apply-error',
      document,
      title: 'Из ссылки',
    });
  });

  it('consuming the share hash keeps pathname and search', () => {
    const replaceState = vi.fn();
    consumeShareHash(
      { pathname: '/geometry/', search: '?class=11' } as Location,
      { replaceState } as unknown as History,
    );
    expect(replaceState).toHaveBeenCalledWith(null, '', '/geometry/?class=11');
  });

  it('online is the default only when the publisher and the network are available', () => {
    expect(canPublishOnline(true, true)).toBe(true);
    expect(defaultShareKind(canPublishOnline(true, true))).toBe('id');

    expect(canPublishOnline(false, true)).toBe(false);
    expect(canPublishOnline(true, false)).toBe(false);
    expect(defaultShareKind(canPublishOnline(false, true))).toBe('embedded');
    expect(defaultShareKind(canPublishOnline(true, false))).toBe('embedded');
  });

  it('an explicit choice determines the kind, but an unavailable online option is not chosen', () => {
    expect(chooseShareKind('embedded', true)).toBe('embedded');
    expect(chooseShareKind('id', true)).toBe('id');
    expect(chooseShareKind('id', false)).toBe('embedded');
  });

  it('an embedded address is blocked only after the limit is exceeded', () => {
    expect(assessEmbeddedLink('12345', 5)).toEqual({ kind: 'ready', length: 5, limit: 5 });
    expect(assessEmbeddedLink('123456', 5)).toEqual({ kind: 'too-long', length: 6, limit: 5 });
  });
});
