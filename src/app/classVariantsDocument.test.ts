import { describe, expect, it, vi } from 'vitest';
import { parseCatalogSubmission } from '../../server/catalog/record';
import { createPublicationId } from './catalog';
import { CLASS_VARIANTS_LIMITS, DOCUMENT_VERSION, publicationPayload, type ClassVariantsSet } from './document';
import { parseDocument, readDocumentFile } from './persist';
import { readShare, shareUrlEmbedded } from './share';
import {
  applyDocumentState,
  createInitialState,
  reducer,
  restoreDraftHistory,
  toDocumentState,
  toDraftHistoryRecord,
  type Action,
  type AppState,
} from './store';

const SET: ClassVariantsSet = {
  basis: 'cv1:0123456789abcd',
  count: 24,
  perPage: 4,
  drawing: false,
  nameLine: false,
  repeat: true,
  print: 'answers',
  variants: [
    { params: { a: '3', b: '4', c: '6' }, source: 'generated' },
    { params: { a: '5/2', b: '4', c: '7' }, source: 'teacher' },
  ],
  excluded: [{ a: '2', b: '3', c: '5' }],
};

const store = (set: ClassVariantsSet | null, settings = false): Action => ({
  type: 'set-class-variants',
  set,
  ...(settings ? { settings: true as const } : {}),
});

function withSet(set: ClassVariantsSet | null = SET): AppState {
  return reducer(createInitialState(), store(set));
}

describe('the stored set of problem variants in the document', () => {
  it('is written by the state, read back unchanged, and kept out of a document that has none', () => {
    const document = toDocumentState(withSet());
    expect(document.classVariants).toEqual(SET);
    expect(document.version).toBe(DOCUMENT_VERSION);
    expect('classVariants' in toDocumentState(createInitialState())).toBe(false);

    const parsed = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(parsed.ok && parsed.document.classVariants).toEqual(SET);
    expect(parsed.ok && parsed.warnings).toEqual([]);
    expect(applyDocumentState(createInitialState(), document).classVariants).toEqual(SET);
  });

  it('reads a document without the field, and an explicit null, as none', () => {
    const plain = JSON.parse(JSON.stringify(toDocumentState(createInitialState())));
    const none = parseDocument(plain);
    expect(none.ok && none.document.classVariants).toBeUndefined();
    expect(none.ok && applyDocumentState(createInitialState(), none.document).classVariants).toBeNull();
    const nulled = parseDocument({ ...plain, classVariants: null });
    expect(nulled.ok && 'classVariants' in nulled.document).toBe(false);
    expect(nulled.ok && nulled.warnings).toEqual([]);
  });

  it('reads a set stored without the name line as having it', () => {
    const plain = JSON.parse(JSON.stringify(toDocumentState(createInitialState())));
    const { nameLine: _omitted, ...older } = SET;
    const parsed = parseDocument({ ...plain, classVariants: older });
    expect(parsed.ok && parsed.document.classVariants).toEqual({ ...SET, nameLine: true });
    expect(parsed.ok && parsed.warnings).toEqual([]);
  });

  it('opens a document of the previous version unchanged: the step to this one is the identity', () => {
    const previous = { ...JSON.parse(JSON.stringify(toDocumentState(createInitialState()))), version: 20 };
    const parsed = parseDocument(previous);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.document.version).toBe(DOCUMENT_VERSION);
    // A newer version than this build knows is refused, not read field by field.
    expect(parseDocument({ ...previous, version: DOCUMENT_VERSION + 1 }).ok).toBe(false);
  });

  it('keeps the document openable when the set does not read, and says that the set was dropped', () => {
    const plain = JSON.parse(JSON.stringify(toDocumentState(createInitialState())));
    const tooMany = Array.from({ length: CLASS_VARIANTS_LIMITS.variants + 1 }, () => ({ params: { a: '3' }, source: 'generated' }));
    const longValue = 'x'.repeat(CLASS_VARIANTS_LIMITS.valueLength + 1);
    const broken: unknown[] = [
      { ...SET, variants: tooMany },
      { ...SET, excluded: Array.from({ length: CLASS_VARIANTS_LIMITS.excluded + 1 }, () => ({ a: '3' })) },
      { ...SET, count: 1 },
      { ...SET, count: 41 },
      { ...SET, count: 12.5 },
      { ...SET, count: undefined },
      { ...SET, perPage: 3 },
      { ...SET, drawing: 'yes' },
      { ...SET, nameLine: 'yes' },
      { ...SET, repeat: 'yes' },
      { ...SET, repeat: undefined },
      { ...SET, print: 'nothing' },
      { ...SET, basis: '' },
      { ...SET, variants: [{ params: { a: longValue }, source: 'generated' }] },
      { ...SET, variants: [{ params: { 'a b': '3' }, source: 'generated' }] },
      { ...SET, variants: [{ params: { a: 3 }, source: 'generated' }] },
      { ...SET, variants: [{ params: { a: '3' }, source: 'friend' }] },
      { ...SET, variants: [{ params: { a: 'line\nbreak' }, source: 'generated' }] },
      { ...SET, excluded: [{ a: '' }] },
      { ...SET, variants: 'many' },
      'a set',
    ];
    for (const classVariants of broken) {
      const parsed = parseDocument({ ...plain, classVariants });
      expect(parsed.ok, JSON.stringify(classVariants).slice(0, 80)).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.document.classVariants).toBeUndefined();
      expect(parsed.warnings.map((issue) => issue.path)).toEqual(['classVariants']);
    }
    // Every variant is printed, so a set whose count is below the number of its variants is read with the count raised to it.
    const crowded = JSON.parse(
      JSON.stringify({ ...SET, count: 2, variants: [...SET.variants, { params: { a: '6', b: '7', c: '8' }, source: 'generated' }] }),
    );
    const raised = parseDocument({ ...plain, classVariants: crowded });
    expect(raised.ok && raised.document.classVariants?.count).toBe(3);
    // The limits themselves are allowed.
    const edge = { ...SET, variants: Array.from({ length: CLASS_VARIANTS_LIMITS.variants }, () => SET.variants[0]), count: 40 };
    const parsed = parseDocument({ ...plain, classVariants: edge });
    expect(parsed.ok && parsed.document.classVariants).toEqual(edge);
  });

  it('travels through a file and a share link and stays out of a publication', async () => {
    const document = toDocumentState(withSet());
    const file = await readDocumentFile(new File([JSON.stringify(document)], 'task.json', { type: 'application/json' }));
    expect(file.kind === 'document' && file.document.classVariants).toEqual(SET);
    vi.stubGlobal('location', { origin: 'https://example.test', pathname: '/stereometry/' });
    const link = shareUrlEmbedded(document);
    vi.unstubAllGlobals();
    const shared = readShare(link.slice(link.indexOf('#')));
    expect(shared?.kind === 'embedded' && shared.document.classVariants).toEqual(SET);
    expect(publicationPayload(document).classVariants).toBeUndefined();
    expect(publicationPayload(document)).toEqual({ ...document, classVariants: undefined });
    expect('classVariants' in publicationPayload(document)).toBe(false);
  });

  it('is dropped by the server on publication, whichever client sends it, and kept by the cloud copy', () => {
    const document = toDocumentState(withSet());
    const submission = parseCatalogSubmission({
      publicationId: createPublicationId(),
      title: 'Параллелепипед',
      description: 'Найдите диагональ.',
      payload: document,
    });
    expect(JSON.parse(submission.payload)).not.toHaveProperty('classVariants');
    // The document the server stores for the account is the parsed one and keeps it.
    const stored = parseDocument(JSON.parse(JSON.stringify(document)));
    expect(stored.ok && JSON.parse(JSON.stringify(stored.document)).classVariants).toEqual(SET);
  });
});

describe('editing the stored set', () => {
  it('is an ordinary document edit: it moves the revision, is undone and redone, and does not touch the solution', () => {
    const start = createInitialState();
    const stored = reducer(start, store(SET));
    expect(stored.classVariants).toEqual(SET);
    expect(stored.revision).toBe(start.revision + 1);
    expect(stored.pristineRevision).toBeNull();
    expect(stored.history.past).toHaveLength(1);

    const edited = reducer(stored, store({ ...SET, variants: SET.variants.slice(0, 1) }));
    expect(edited.history.past).toHaveLength(2);
    const undone = reducer(edited, { type: 'undo' });
    expect(undone.classVariants).toEqual(SET);
    expect(undone.revision).toBeGreaterThan(edited.revision);
    const undoneTwice = reducer(undone, { type: 'undo' });
    expect(undoneTwice.classVariants).toBeNull();
    const redone = reducer(reducer(undoneTwice, { type: 'redo' }), { type: 'redo' });
    expect(redone.classVariants).toEqual({ ...SET, variants: SET.variants.slice(0, 1) });
  });

  it('writes the same set twice as one edit, and clears it with null', () => {
    const stored = withSet();
    expect(reducer(stored, store(JSON.parse(JSON.stringify(SET)) as ClassVariantsSet))).toBe(stored);
    const cleared = reducer(stored, store(null));
    expect(cleared.classVariants).toBeNull();
    expect('classVariants' in toDocumentState(cleared)).toBe(false);
  });

  it('folds a run of print choices into one undo step', () => {
    let state = withSet();
    const before = state.history.past.length;
    for (const print of ['cards', 'both', 'answers'] as const) state = reducer(state, store({ ...SET, print }, true));
    expect(state.history.past).toHaveLength(before + 1);
    const undone = reducer(state, { type: 'undo' });
    expect(undone.classVariants).toEqual(SET);
  });

  it('is forgotten by every action that starts another document', () => {
    const stored = withSet();
    const another = reducer(stored, { type: 'reset-figure' });
    expect(another.classVariants).toBeNull();
    expect(another.documentId).not.toBe(stored.documentId);
  });

  it('survives the draft history that restores a reload, and an old record that never heard of it', () => {
    const stored = reducer(withSet(), { type: 'set-scene-title', title: 'Урок' });
    const record = toDraftHistoryRecord(stored);
    const document = toDocumentState(stored);
    const history = restoreDraftHistory(document, JSON.parse(JSON.stringify(record)));
    expect(history.past).toHaveLength(stored.history.past.length);
    // The first step back is the state before the title: the set was already there.
    expect(history.past.at(-1)?.classVariants).toEqual(SET);
    expect(history.past[0].classVariants).toBeNull();

    // A record written before the field existed leaves the set as it is when undone.
    const old = JSON.parse(JSON.stringify(record));
    for (const entry of old.history.past) delete entry.classVariants;
    const restored = restoreDraftHistory(document, old);
    expect(restored.past.every((entry) => entry.classVariants === undefined)).toBe(true);
    const reopened = { ...applyDocumentState(createInitialState(), document), history: restored };
    expect(reducer(reopened, { type: 'undo' }).classVariants).toEqual(SET);
  });
});
