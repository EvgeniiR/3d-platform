import type { DocumentProvenance } from './document';
import type { Scene } from '../model/types';
import { sceneDisplayTitle } from '../model/sceneWording';
import { findLibraryTask } from '../tasks/library';
import { tr } from '../i18n/messages';

/** Authored names stay verbatim; an untouched task-book name is chosen from its stable id. */
export function documentDisplayTitle(document: { scene: Scene; provenance: DocumentProvenance }): string {
  if (document.scene.title.trim()) return document.scene.title;
  const task = document.provenance.libraryTaskId ? findLibraryTask(document.provenance.libraryTaskId) : undefined;
  return task ? tr(task.title) : sceneDisplayTitle(document.scene);
}
