/** Export the shown document independently of the debounced local draft write. */
import { envelopeDocument, type DocumentState, type DocumentEnvelope } from './document';
import type { DocumentArchive } from './persist';
import type { SceneRepository } from './repository';

export async function createDocumentArchive(
  current: DocumentState,
  repository: Pick<SceneRepository, 'listAllScenes'> & Partial<Pick<SceneRepository, 'listUnreadableDrafts'>>,
  now = new Date().toISOString(),
): Promise<DocumentArchive & { draft: DocumentEnvelope }> {
  // A single scoped read avoids page boundaries shifting while the library changes.
  const [scenes, unreadable] = await Promise.all([repository.listAllScenes(), repository.listUnreadableDrafts?.() ?? []]);
  const previous = scenes.find((scene) => scene.documentId === current.documentId);
  return {
    format: 'stereometry-archive',
    version: 1,
    exportedAt: now,
    draft: envelopeDocument(current, previous, now),
    // The current draft does not become another named scene. An older named revision
    // stays separate: exporting must not silently overwrite a teacher's saved task.
    scenes: [...scenes, ...unreadable],
  };
}
