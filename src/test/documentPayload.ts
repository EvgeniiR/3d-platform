/** Tests that expect current readable work must not inspect opaque recovery payloads. */
import type { DocumentState, ReadDocumentEnvelope } from '../app/document';

export function readablePayload(envelope: ReadDocumentEnvelope | null | undefined): DocumentState {
  if (!envelope || envelope.incompatible) throw Error('Expected a readable current document');
  return envelope.payload;
}
