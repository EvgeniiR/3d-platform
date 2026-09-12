import type { DocumentEnvelope, DocumentState } from '../app/document';
import { applyDocumentState, createInitialState } from '../app/store';
import { statementText } from '../tasks/statement';
import { sceneDisplayTitle } from '../model/scene';

const statements = new WeakMap<DocumentState, string>();

/** Render references through the same domain renderer used on the board. */
export function documentStatement(document: DocumentState): string {
  const cached = statements.get(document);
  if (cached !== undefined) return cached;
  const value = document.statement.mode === 'plain' ? document.statement.text
    : statementText(applyDocumentState(createInitialState(), document));
  statements.set(document, value);
  return value;
}

export function searchKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase('ru-RU');
}

export function filterSceneCollection(
  items: readonly DocumentEnvelope[], query: string, sort: 'newest' | 'title',
): DocumentEnvelope[] {
  const needle = searchKey(query);
  return items.filter((item) => !needle || searchKey(`${item.title} ${item.incompatible ? '' : documentStatement(item.payload)}`).includes(needle))
    .sort((a, b) => sort === 'title'
      ? (a.title || sceneDisplayTitle(a.payload.scene)).localeCompare(b.title || sceneDisplayTitle(b.payload.scene), 'ru') || a.documentId.localeCompare(b.documentId)
      : b.updatedAt.localeCompare(a.updatedAt) || a.documentId.localeCompare(b.documentId));
}
