import { appLocale } from '../i18n/locale';
import type { ReadDocumentEnvelope as DocumentEnvelope, DocumentState } from '../app/document';
import { applyDocumentState, createInitialState } from '../app/store';
import { statementText } from '../tasks/statement';
import { documentDisplayTitle } from '../app/displayTitle';

const statements = new WeakMap<DocumentState, string>();

/** Render references through the same domain renderer used on the board. */
export function documentStatement(document: DocumentState): string {
  const cached = statements.get(document);
  if (cached !== undefined) return cached;
  const value =
    document.statement.mode === 'plain' && !document.statement.parts
      ? document.statement.text
      : statementText(applyDocumentState(createInitialState(), document));
  statements.set(document, value);
  return value;
}

export function searchKey(value: string): string {
  return value.normalize('NFC').trim().replace(/\s+/gu, ' ').toLocaleLowerCase(appLocale());
}

/** Match familiar mathematical synonyms without changing displayed or saved wording. */
export function collectionSearchMatches(text: string, query: string): boolean {
  const normalize = (value: string) => {
    const key = searchKey(value);
    return appLocale() === 'en' ? key.replace(/\b(?:rectangular (?:prisms?|cuboids?|box(?:es)?)|cuboids?)\b/gu, 'rectangular box') : key;
  };
  return normalize(text).includes(normalize(query));
}

export function filterSceneCollection(items: readonly DocumentEnvelope[], query: string, sort: 'newest' | 'title'): DocumentEnvelope[] {
  return items
    .filter((item) => collectionSearchMatches(`${item.title} ${item.incompatible ? '' : documentStatement(item.payload)}`, query))
    .sort((a, b) =>
      sort === 'title'
        ? (a.title || (a.incompatible ? '' : documentDisplayTitle(a.payload))).localeCompare(
            b.title || (b.incompatible ? '' : documentDisplayTitle(b.payload)),
            appLocale(),
          ) || a.documentId.localeCompare(b.documentId)
        : b.updatedAt.localeCompare(a.updatedAt) || a.documentId.localeCompare(b.documentId),
    );
}
