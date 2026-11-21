/** One explicit wire boundary for compact intent; parsed documents remain normalized in memory. */
import type { DocumentArchive } from './persist';
import type { NewOutboxOperation } from './repositoryPolicy';
import type { OutboxOperation } from './repository';
import { DOCUMENT_VERSION, type DocumentEnvelope, type DocumentState, type ReadDocumentEnvelope } from './document';
import { encodeSolutionProgress, type SolutionProgressPayload } from './solutionProgressWire';

export type DocumentPayload = Omit<DocumentState, 'solutionProgress'> & { solutionProgress?: SolutionProgressPayload };
export function encodeDocumentPayload(document: DocumentState): DocumentPayload;
export function encodeDocumentPayload(document: unknown): unknown;
export function encodeDocumentPayload(document: unknown): unknown {
  if (
    typeof document !== 'object' ||
    document === null ||
    Array.isArray(document) ||
    !('format' in document) ||
    document.format !== 'stereometry-document' ||
    !('version' in document) ||
    document.version !== DOCUMENT_VERSION
  )
    return document;
  return {
    ...document,
    ...('solutionProgress' in document ? { solutionProgress: encodeSolutionProgress(document.solutionProgress) } : {}),
  };
}
export function encodeDocumentEnvelope(envelope: DocumentEnvelope): DocumentEnvelope<DocumentPayload> {
  return { ...envelope, payload: encodeDocumentPayload(envelope.payload) };
}
/** Invalid stored work is exported verbatim rather than rewritten through a current codec. */
export function encodeReadableEnvelope(envelope: ReadDocumentEnvelope): DocumentEnvelope<unknown> {
  return envelope.incompatible ? envelope : encodeDocumentEnvelope(envelope);
}

/** Queue rows use the same document codec as the draft they accompany. */
type EncodedOperation = OutboxOperation<DocumentEnvelope<unknown>>;
type EncodedNewOperation = EncodedOperation extends infer O
  ? O extends unknown
    ? Omit<O, 'id' | 'lastError' | 'lastErrorCode'>
    : never
  : never;
export function encodeOutboxOperation(operation: OutboxOperation): EncodedOperation;
export function encodeOutboxOperation(operation: NewOutboxOperation): EncodedNewOperation;
export function encodeOutboxOperation(operation: OutboxOperation | NewOutboxOperation): EncodedOperation | EncodedNewOperation {
  return operation.operation === 'delete' ? operation : { ...operation, envelope: encodeReadableEnvelope(operation.envelope) };
}

export function encodeDocumentExport(value: DocumentState | DocumentArchive) {
  return value.format === 'stereometry-archive'
    ? { ...value, draft: value.draft ? encodeReadableEnvelope(value.draft) : null, scenes: value.scenes.map(encodeReadableEnvelope) }
    : encodeDocumentPayload(value);
}
