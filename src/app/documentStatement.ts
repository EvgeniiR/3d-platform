import type { DocumentState } from './document';
import { applyDocumentState } from './store/document';
import { createInitialState } from './store/initial';
import { statementText } from '../tasks/statement';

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
