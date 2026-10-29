/** Shape-only intent checks storage boundaries; mathematical restoration is tested by the real section paths. */
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { parseExact } from '../math/parse';
import { auxiliaryId } from '../solve/claim/identity';
import { valueFreeClaim } from '../solve/claim/valueFree';
import { readablePayload } from '../test/documentPayload';
import { parseDocumentRecord } from '../../server/documents/record';
import { parseShareSubmission } from '../../server/shares/shareRecord';
import { HttpBackend } from '../cloud/httpBackend';
import { DOCUMENT_VERSION, envelopeDocument, type DocumentState } from './document';
import { encodeDocumentEnvelope, encodeDocumentExport, encodeDocumentPayload, encodeReadableEnvelope } from './documentPayload';
import { IndexedDbSceneRepository } from './indexedDbRepository';
import { MemorySceneRepository } from './memoryRepository';
import { parseArchive, parseDocument, readDocumentFile } from './persist';
import { isRecord } from './persistValidation';
import { captureSolutionSource, solutionSourceFingerprint } from './solutionProgress';
import { SOLUTION_PROGRESS_LIMITS, type StoredSchoolProofExplorationChoice, type StoredSolutionProgress } from './solutionProgressTypes';
import { createInitialState, toDocumentState } from './store';
import { readShare, shareRecord, shareUrlEmbedded } from './share';

beforeEach(() => vi.stubGlobal('IDBKeyRange', IDBKeyRange));
afterEach(() => vi.unstubAllGlobals());

function fixture(): DocumentState {
  const state = createInitialState();
  const midpoint = auxiliaryId({ kind: 'midpoint', a: 'A', b: 'B' });
  const first = auxiliaryId({ kind: 'parallel-intersection', through: midpoint, direction: ['A', 'C'], carrier: ['B', 'C'] });
  const point = auxiliaryId({ kind: 'parallel-intersection', through: first, direction: [midpoint, 'D'], carrier: [first, 'C'] });
  const target = { claim: valueFreeClaim({ kind: 'length-sq', segment: [point, 'A'], value: parseExact('1') }) };
  const action = {
    kind: 'school-move' as const,
    rule: 'metric.pythagoras' as const,
    binding: { kind: 'metric.pythagoras' as const, at: 'C', a: point, b: 'A' },
    target,
  };
  const history: StoredSchoolProofExplorationChoice[] = Array.from({ length: 24 }, () => [
    { kind: 'choose-method' as const, target, action, automatic: false },
    { kind: 'perform' as const, target, action, automatic: true },
  ]).flat();
  const progress: StoredSolutionProgress = {
    version: 1,
    basis: solutionSourceFingerprint(state),
    source: captureSolutionSource(state),
    surface: 'exploration',
    exploration: {
      version: 'guided-solution-exploration-v1',
      profile: 'checked-school-proof-v1',
      actions: 'school-proof-moves-v2',
      method: 'synthetic',
      history,
      activeGoal: target,
    },
  };
  // Presenting the same explored proof retains both the editable intent and selected disclosure.
  progress.walkthrough = {
    selection: { kind: 'exploration', exploration: structuredClone(progress.exploration!) },
    proof: 'sp1:00000000000000000000000000000000',
    stepIds: [],
    revealed: 0,
    stage: 'full',
    activeStepId: null,
    stepPlaneId: null,
    hideAnswer: true,
    view: 'card',
  };
  progress.surface = 'walkthrough';
  return toDocumentState({ ...state, scene: { ...state.scene, title: 'A teacher-authored lesson' }, solutionProgress: progress });
}
function normalized(raw: unknown): DocumentState {
  const result = parseDocument(raw);
  if (!result.ok) throw Error(JSON.stringify(result.errors));
  return result.document;
}
async function stored(factory: IDBFactory, store: string, key?: IDBValidKey): Promise<unknown> {
  const opening = factory.open('stereometry-documents-scoped');
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  try {
    const source = db.transaction(store).objectStore(store),
      request = key === undefined ? source.getAll() : source.get(key);
    return await new Promise<unknown>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

it('keeps compact writes idempotent and normalized reads exactly equal under the same progress budget', () => {
  const document = fixture(),
    wire = encodeDocumentPayload(document);
  expect(new TextEncoder().encode(JSON.stringify(document.solutionProgress)).length).toBeGreaterThan(SOLUTION_PROGRESS_LIMITS.bytes);
  expect(new TextEncoder().encode(JSON.stringify(wire.solutionProgress)).length).toBeLessThanOrEqual(SOLUTION_PROGRESS_LIMITS.bytes);
  expect(encodeDocumentPayload(wire)).toEqual(wire);
  expect(normalized(wire).solutionProgress).toEqual(document.solutionProgress);
  expect(wire.scene).toEqual(document.scene);
});

it.each(['memory', 'IndexedDB'] as const)('normalizes draft, scene and outbox reads after compact %s writes', async (backend) => {
  const document = fixture(),
    factory = new IDBFactory(),
    scope = 'account:wire' as const;
  const repository = backend === 'memory' ? new MemorySceneRepository().inScope(scope) : new IndexedDbSceneRepository(scope, factory);
  await repository.saveDraft(document);
  await repository.saveScene(document, null);
  expect(readablePayload(await repository.getDraft()).solutionProgress).toEqual(document.solutionProgress);
  expect(readablePayload(await repository.getScene(document.documentId)).solutionProgress).toEqual(document.solutionProgress);
  const queue = await repository.pendingOperations();
  expect(queue).toHaveLength(2);
  for (const operation of queue)
    if (operation.operation !== 'delete') expect(readablePayload(operation.envelope).solutionProgress).toEqual(document.solutionProgress);
  if (backend === 'IndexedDB') {
    const draft = await stored(factory, 'draft', [scope, 'current']);
    expect(draft).toMatchObject({
      value: {
        payload: {
          version: DOCUMENT_VERSION,
          solutionProgress: {
            exploration: {
              history: expect.arrayContaining([expect.objectContaining({ kind: 'choose-perform', automatic: [false, true] })]),
            },
          },
        },
      },
    });
    const rawQueue = await stored(factory, 'outbox');
    expect(rawQueue).toMatchObject([
      { envelope: { payload: encodeDocumentPayload(document) } },
      { envelope: { payload: encodeDocumentPayload(document) } },
    ]);
  }
});

it('shares one wire representation across file, archive, embedded link and server cloud/share records', async () => {
  const document = fixture(),
    envelope = envelopeDocument(document);
  const file = await readDocumentFile(new File([JSON.stringify(encodeDocumentExport(document))], 'lesson.json'));
  expect(file.kind).toBe('document');
  if (file.kind !== 'document') throw Error('Expected a readable file');
  expect(file.document.solutionProgress).toEqual(document.solutionProgress);
  const archive = {
    format: 'stereometry-archive' as const,
    version: 1 as const,
    exportedAt: '2026-10-26T00:00:00Z',
    draft: envelope,
    scenes: [envelope],
  };
  const decoded = parseArchive(encodeDocumentExport(archive));
  expect(decoded.ok && decoded.archive.draft?.payload.solutionProgress).toEqual(document.solutionProgress);
  vi.stubGlobal('location', { origin: 'https://school.test', pathname: '/board' });
  const link = readShare(new URL(shareUrlEmbedded(document)).hash);
  expect(link?.kind).toBe('embedded');
  if (link?.kind !== 'embedded') throw Error('Expected embedded intent');
  expect(link.document.solutionProgress).toEqual(document.solutionProgress);
  const record = parseDocumentRecord({ ...envelope, payload: encodeDocumentPayload(document) });
  expect(JSON.parse(record.payload)).toEqual(encodeDocumentPayload(document));
  expect(normalized(JSON.parse(record.payload)).solutionProgress).toEqual(document.solutionProgress);
  const share = shareRecord(document, document.scene.title, 'abcdefghijklmnop');
  const published = parseShareSubmission({ ...share, payload: encodeDocumentPayload(document) });
  expect(JSON.parse(published.payload)).toEqual(encodeDocumentPayload(document));
});

it('uses compact payloads in actual HTTP writes and preserves normalized caller records', async () => {
  const document = fixture(),
    envelope = envelopeDocument(document),
    sent: unknown[] = [];
  vi.stubGlobal('fetch', async (_url: unknown, init?: RequestInit) => {
    sent.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ seq: 1 }), { status: 200 });
  });
  const backend = new HttpBackend('teacher');
  await backend.putDraft(envelope, null);
  await backend.putScene(envelope, null);
  await backend.publishShare(shareRecord(document, document.scene.title, 'abcdefghijklmnop'));
  for (const body of sent) {
    if (!isRecord(body)) throw Error('Expected an HTTP record');
    expect(body.payload).toEqual(encodeDocumentPayload(document));
    expect(normalized(body.payload).solutionProgress).toEqual(document.solutionProgress);
  }
  expect(envelope.payload).toEqual(document);
});

it('bypasses incompatible exports and preserves malformed v2 data for unreadable recovery', async () => {
  const document = fixture(),
    envelope = envelopeDocument(document);
  const raw = { ...envelope, incompatible: true as const, payload: { version: 900, teacherText: 'A teacher wrote this verbatim.' } };
  expect(encodeReadableEnvelope(raw)).toBe(raw);
  expect(JSON.stringify(encodeReadableEnvelope(raw))).toBe(JSON.stringify(raw));
  const bad = {
    ...document,
    solutionProgress: {
      ...document.solutionProgress!,
      exploration: {
        ...document.solutionProgress!.exploration!,
        unknownIntent: 'preserve this malformed selector',
      },
    },
  };
  const repository = new MemorySceneRepository();
  await repository.saveDraft(bad);
  const unreadable = await repository.getDraft();
  expect(unreadable?.incompatible).toBe(true);
  expect(unreadable?.payload).toEqual(bad);
  expect(encodeReadableEnvelope(unreadable!)).toEqual(unreadable);
  expect(encodeDocumentEnvelope(envelope).payload).toEqual(encodeDocumentPayload(document));
});
