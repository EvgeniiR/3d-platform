// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { act, useEffect, useReducer, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AuthState } from '../auth/useAuth';
import type { CatalogBackend, CatalogDetail } from './catalog';
import { copyDocument, type DocumentState } from './document';
import { createSceneRepository } from './indexedDbRepository';
import { createShareId } from './share';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord } from './store';
import { useDocumentSession, type DocumentApplication, type PersistenceModal } from './useDocumentSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNAVAILABLE: AuthState = { user: null, status: 'unavailable' };

type Session = ReturnType<typeof useDocumentSession>;

interface Probe {
  session: Session;
  documentId: string;
  /** The address at every commit that changed the document on screen. */
  addressAtDocument: { documentId: string; hash: string }[];
  applications: DocumentApplication[];
}

let root: Root;
let host: HTMLDivElement;
let probe: Probe;

function Harness({ catalog }: { catalog: CatalogBackend | null }) {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const [persistenceModal, setPersistenceModal] = useState<PersistenceModal>(null);
  const session = useDocumentSession({
    scope: 'device',
    auth: UNAVAILABLE,
    practice: false,
    state,
    dispatch,
    catalog,
    persistenceModal,
    setPersistenceModal,
    onDocumentApplied: (application) => probe.applications.push(application),
  });
  probe.session = session;
  probe.documentId = state.documentId;
  useEffect(() => {
    probe.addressAtDocument.push({ documentId: state.documentId, hash: location.hash });
  }, [state.documentId]);
  return null;
}

async function mount(catalog: CatalogBackend | null = null): Promise<void> {
  probe = { addressAtDocument: [], applications: [] } as unknown as Probe;
  await act(async () => {
    root.render(<Harness catalog={catalog} />);
  });
  await settle();
}

/** Lets the storage reads of a hydration pass and the library refresh after it finish. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 5));
    });
  }
}

function publicationOf(payload: DocumentState): CatalogDetail {
  return {
    publicationId: createShareId(),
    title: 'Published section',
    description: '',
    authorName: null,
    publishedAt: '2026-01-01T00:00:00Z',
    taskKind: payload.taskKind,
    templateId: null,
    views: 0,
    status: 'published',
    payload,
  };
}

beforeEach(() => {
  // One world of storage per test: a database deleted under an open connection never finishes.
  (globalThis as { indexedDB: IDBFactory }).indexedDB = new IDBFactory();
  location.hash = '';
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  location.hash = '';
});

describe('useDocumentSession', () => {
  it('opens the stored draft as the work on screen', async () => {
    const work = reducer(createInitialState(), { type: 'set-scene-title', title: 'Kept draft' });
    const stored = toDocumentState(work);
    const repository = createSceneRepository('device');
    await repository.saveDraft(stored);
    await repository.saveDraftHistory(toDraftHistoryRecord(work));
    await mount();
    expect(probe.session.hydrated).toBe(true);
    expect(probe.documentId).toBe(stored.documentId);
    expect(probe.applications).toContain('hydration');
  });

  it('consumes the address of a publication in the commit that shows its copy', async () => {
    await mount();
    const detail = publicationOf(toDocumentState(createInitialState()));
    location.hash = `#p=${detail.publicationId}`;
    const before = probe.documentId;
    await act(async () => {
      await probe.session.applyPublication(detail, false);
    });
    const shown = probe.addressAtDocument.find((entry) => entry.documentId !== before && entry.documentId === probe.documentId);
    expect(shown).toBeDefined();
    // A link left in the address bar would make following the same link again no navigation at all.
    expect(shown?.hash).toBe('');
    expect(probe.applications).toContain('replacement');
  });

  it('consumes the address of a scene link in the commit that shows its copy', async () => {
    await mount();
    const incoming = copyDocument(toDocumentState(reducer(createInitialState(), { type: 'set-scene-title', title: 'Shared' })), 'share');
    const hash = `#i=${createShareId()}`;
    location.hash = hash;
    const before = probe.documentId;
    await act(async () => {
      await probe.session.acceptIncomingShare(incoming, 'Shared', false);
    });
    const shown = probe.addressAtDocument.find((entry) => entry.documentId !== before && entry.documentId === probe.documentId);
    expect(shown?.hash).toBe('');
  });
});
