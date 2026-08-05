import type { Scene } from '../model/types';
import type { TaskKind } from '../solve/types';

export const DOCUMENT_FORMAT = 'stereometry-document' as const;
export const DOCUMENT_VERSION = 3 as const;

export type DocumentSource = 'new' | 'library' | 'import' | 'share' | 'user' | 'recovery';

export type StatementState =
  | {
      mode: 'plain';
      /** Обычный авторский текст, который не синхронизируется со сценой. */
      text: string;
      /** Менял ли учитель стартовый шаблон выбранного типа задачи. */
      edited: boolean;
    }
  | {
      mode: 'scene';
      /** Текст и предметные ссылки образуют одно редактируемое условие. */
      nodes: StatementNode[];
      /** Менял ли учитель стартовый шаблон выбранного типа задачи. */
      edited: boolean;
    };

export type StatementReference =
  | { kind: 'figure' }
  | { kind: 'point'; pointId: string }
  | { kind: 'line'; a: string; b: string }
  | { kind: 'face'; refs: string[] }
  | { kind: 'parameter'; key: string }
  | { kind: 'taskField'; key: string };

export type StatementNode =
  | { id: string; kind: 'text'; text: string }
  | { id: string; kind: 'reference'; reference: StatementReference };

let statementNodeSequence = 0;

export function createStatementNodeId(): string {
  statementNodeSequence += 1;
  return `statement-${Date.now().toString(36)}-${statementNodeSequence.toString(36)}`;
}

export function statementTextNode(text: string): StatementNode {
  return { id: createStatementNodeId(), kind: 'text', text };
}

export function statementReferenceNode(reference: StatementReference): StatementNode {
  return { id: createStatementNodeId(), kind: 'reference', reference };
}

export interface DocumentProvenance {
  source: DocumentSource;
  templateId: string | null;
  libraryTaskId: string | null;
}

/** Сохраняется только предметное состояние; hover, выбор, камера и раскрытие решения сюда не входят. */
export interface DocumentState {
  format: typeof DOCUMENT_FORMAT;
  version: typeof DOCUMENT_VERSION;
  documentId: string;
  revision: number;
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, string[]>;
  statement: StatementState;
  symbolicScale: boolean;
  provenance: DocumentProvenance;
  figureEdited: boolean;
}

/** Одинаковая оболочка для IndexedDB и будущего HTTP/ETag-адаптера. */
export interface DocumentEnvelope {
  envelope: 'stereometry-envelope';
  version: 1;
  documentId: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: DocumentSource;
  title: string;
  payload: DocumentState;
}

export function createDocumentId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    // file:// и некоторые встроенные webview не дают randomUUID вне secure context.
  }
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function envelopeDocument(
  payload: DocumentState,
  previous?: Pick<DocumentEnvelope, 'createdAt'>,
  now = new Date().toISOString(),
): DocumentEnvelope {
  return {
    envelope: 'stereometry-envelope',
    version: 1,
    documentId: payload.documentId,
    revision: payload.revision,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    source: payload.provenance.source,
    title: payload.scene.title || 'Без названия',
    payload,
  };
}

export function copyDocument(document: DocumentState, source: DocumentSource = 'user'): DocumentState {
  return {
    ...document,
    documentId: createDocumentId(),
    revision: 1,
    provenance: { ...document.provenance, source },
  };
}
