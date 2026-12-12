// @vitest-environment happy-dom
import { IDBFactory } from 'fake-indexeddb';
import { act, useEffect, useReducer, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthState } from '../auth/useAuth';
import type { CatalogBackend, CatalogDetail } from './catalog';
import { copyDocument, type DocumentState } from './document';
import { createSceneRepository, IndexedDbSceneRepository } from './indexedDbRepository';
import { createShareId } from './share';
import * as telemetry from './telemetry';
import { createInitialState, reducer, toDocumentState, toDraftHistoryRecord, type Action } from './store';
import { useDocumentSession, type DocumentApplication, type PersistenceModal } from './useDocumentSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const UNAVAILABLE: AuthState = { user: null, status: 'unavailable' };

type Session = ReturnType<typeof useDocumentSession>;

interface Probe {
  session: Session;
  modal: PersistenceModal;
  documentId: string;
  document: DocumentState;
  dispatch: (action: Action) => void;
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
  probe.modal = persistenceModal;
  probe.documentId = state.documentId;
  probe.document = toDocumentState(state);
  probe.dispatch = dispatch;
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
  sessionStorage.clear();
  vi.restoreAllMocks();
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

  it('does not rewrite an unchanged hydrated draft and treats a failed quota estimate as advisory', async () => {
    const initial = reducer(createInitialState(), { type: 'set-scene-title', title: 'Saved at startup' });
    const original = toDocumentState(initial);
    const repository = createSceneRepository('device');
    await repository.saveDraft(original);
    await repository.saveDraftHistory(toDraftHistoryRecord(initial));
    const commit = vi.spyOn(IndexedDbSceneRepository.prototype, 'commitDraft');
    await mount();
    await act(async () => probe.session.retryDraftSave());
    expect(commit).not.toHaveBeenCalled();
    expect(probe.session.workStored).toBe(true);

    const estimate = vi.spyOn(probe.session.repository, 'storageUsage').mockRejectedValueOnce(new Error('Estimate failed'));
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'Written despite estimate' }));
    await act(async () => probe.session.retryDraftSave());
    expect(estimate).toHaveBeenCalled();
    expect(probe.session.workStored).toBe(true);
    expect(probe.session.saveStatus).toBe('saved');
    expect((await repository.getDraft())?.title).toBe('Written despite estimate');
  });

  it('keeps typing in memory after a failed read and shelves the unseen draft before the retry writes', async () => {
    const initial = reducer(createInitialState(), { type: 'set-scene-title', title: 'Existing unseen draft' });
    const repository = createSceneRepository('device');
    await repository.saveDraft(toDocumentState(initial));
    vi.spyOn(IndexedDbSceneRepository.prototype, 'readDraft').mockRejectedValueOnce(new Error('Disk read failed'));
    await mount();
    expect(probe.session.saveStatus).toBe('unavailable');
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'New work in memory' }));
    expect((await repository.getDraft())?.title).toBe('Existing unseen draft');
    await act(async () => probe.session.retryDraftSave());
    expect(probe.session.workStored).toBe(true);
    expect((await repository.getDraft())?.title).toBe('New work in memory');
    expect((await repository.listRecovery()).map((item) => item.title)).toContain('Existing unseen draft');
  });

  it('counts the taskbook replacement only when the teacher accepts it and the draft is committed', async () => {
    await mount();
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'Previous work' }));
    const incoming = toDocumentState(createInitialState());
    const committed = vi.fn();
    const request = () => probe.session.requestDocument(incoming, null, 'scene', committed);
    await act(request);
    expect(probe.session.pendingDocument?.document).toBe(incoming);
    await act(() => probe.session.setPendingDocument(null));
    expect(committed).not.toHaveBeenCalled();
    await act(request);
    const pending = probe.session.pendingDocument!;
    expect(committed).not.toHaveBeenCalled();
    await act(async () => {
      await probe.session.replaceDocument(pending.document, pending.named, true, pending.onCommitted);
    });
    expect(probe.documentId).toBe(incoming.documentId);
    expect(committed).toHaveBeenCalledOnce();
  });

  it('excludes autosaves, rejected saves and library renames from manual save counts', async () => {
    const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
    await mount();
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'Lesson' }));
    await act(async () => {
      await probe.session.retryDraftSave();
    });
    await act(() => probe.session.saveCurrent());
    const request = () => {
      if (probe.modal?.kind !== 'save') throw new Error('Expected the save dialog');
      return probe.modal.request;
    };
    await act(async () => {
      expect((await probe.session.saveFromDialog(request(), '   ')).kind).toBe('error');
      vi.spyOn(probe.session.repository, 'saveScene').mockRejectedValueOnce(new Error('storage full'));
      expect((await probe.session.saveFromDialog(request(), 'Lesson')).kind).toBe('error');
    });
    expect(report).not.toHaveBeenCalled();
    await act(async () => {
      expect((await probe.session.saveFromDialog(request(), 'Lesson')).kind).toBe('saved');
    });
    const stored = await probe.session.repository.findSceneByTitle('Lesson');
    await act(() => probe.session.renameStoredScene(stored!));
    await act(async () => {
      expect((await probe.session.saveFromDialog(request(), 'Renamed')).kind).toBe('saved');
    });
    expect(report.mock.calls).toEqual([['lesson-saved']]);
  });

  it('opens a copy on save after a title edit, even while the teacher continues editing', async () => {
    const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
    const repository = createSceneRepository('device');
    const source = await repository.saveScene(
      toDocumentState(
        reducer(createInitialState(), {
          type: 'set-scene-title',
          title: 'Original title',
        }),
      ),
      null,
    );
    await repository.saveDraft(source.payload);
    await mount();
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'Copy title' }));
    expect(probe.session.saveAsCopy).toBe(true);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const save = probe.session.repository.saveScene.bind(probe.session.repository);
    vi.spyOn(probe.session.repository, 'saveScene').mockImplementationOnce(async (...args) => {
      await gate;
      return save(...args);
    });
    let saving!: Promise<void>;
    await act(async () => {
      saving = probe.session.saveCurrent();
    });
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: 'Later edit during save' }));
    expect(report).not.toHaveBeenCalled();
    await act(async () => {
      release();
      await saving;
    });
    const copy = await repository.findSceneByTitle('Copy title');
    expect(report.mock.calls).toEqual([['lesson-saved']]);
    expect(copy?.documentId).toBe(probe.documentId);
    expect(probe.document.scene.title).toBe('Later edit during save');
    expect(probe.session.saveAsCopy).toBe(true);
    expect((await repository.getScene(source.documentId))?.payload).toEqual(source.payload);
    await act(async () => probe.dispatch({ type: 'set-scene-title', title: ' Copy   title ' }));
    expect(probe.session.saveAsCopy).toBe(false);
  });

  it('consumes the address of a publication in the commit that shows its copy', async () => {
    const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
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
    expect(report.mock.calls).toEqual([['published-task-opened']]);
  });

  it('consumes the address of a scene link in the commit that shows its copy', async () => {
    const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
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
    expect(report.mock.calls).toEqual([['share-opened']]);
  });

  it('reports neither an unsuccessful share request nor a copy that never reached the board', async () => {
    const report = vi.spyOn(telemetry, 'reportTelemetry').mockImplementation(() => {});
    await mount();
    const draft = probe.session.draftSession;
    vi.spyOn(draft, 'replace').mockRejectedValue(new Error('storage full'));
    await act(async () => {
      await probe.session.acceptIncomingShare(copyDocument(probe.document, 'share'), 'Copy', false);
      await probe.session.applyPublication(publicationOf(probe.document), false);
      expect((await probe.session.createShareLink('id')).ok).toBe(false);
    });
    expect(report).not.toHaveBeenCalled();
    expect((await probe.session.createShareLink('embedded')).ok).toBe(true);
    expect(report.mock.calls).toEqual([['share-created']]);
  });
});
