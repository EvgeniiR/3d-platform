/** Fresh selected-argument progress joins the existing document replacement transaction. */
import type { ArgumentPublication } from '../solve/argumentSelection';
import type { ClassVariantsTask } from '../tasks/classVariants';
import {
  createDocumentId,
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  storedStatement,
  type DocumentState,
  type ClassVariantsSet,
} from './document';
import {
  captureSolutionSource,
  captureWalkthroughProgress,
  solutionSourceFingerprint,
  validateSolutionProgressCapture,
  SOLUTION_PROGRESS_VERSION,
} from './solutionProgress';
import { parseDocument } from './persist';
import { utf8ByteSize, CLOUD_PAYLOAD_MAX_BYTES } from './cloudLimits';

export function variantArgumentProgress(task: ClassVariantsTask, publication: ArgumentPublication) {
  const source = { ...task, walkthrough: null, lessonCheckpoint: null };
  const progress = {
    version: SOLUTION_PROGRESS_VERSION,
    basis: solutionSourceFingerprint(source),
    source: captureSolutionSource(source),
    surface: 'walkthrough' as const,
    walkthrough: captureWalkthroughProgress(
      { revealed: 0, revealedStage: 'full', activeStepId: null, stepPlaneId: null, hideAnswer: true, walkthrough: 'card' },
      publication.solution,
      { kind: 'argument', argument: publication.intent },
      publication.diagnostics,
    ),
  };
  return validateSolutionProgressCapture(progress, source);
}

export type VariantDocumentResult =
  { ok: true; document: DocumentState; payloadBytes: number } | { ok: false; reason: 'capacity' | 'invalid' | 'stale' };
export function createVariantDocument(task: ClassVariantsTask, publication?: ArgumentPublication): VariantDocumentResult {
  const progress = publication ? variantArgumentProgress(task, publication) : null;
  if (progress && progress.status !== 'ready') return { ok: false, reason: progress.reason };
  const document: DocumentState = {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId: createDocumentId(),
    revision: 1,
    scene: task.scene,
    taskKind: task.taskKind,
    ...(task.solidMeasure ? { solidMeasure: task.solidMeasure } : {}),
    slots: task.slots,
    scale: task.scale,
    solutionMethod: task.solutionMethod,
    ...(task.solutionRoute ? { solutionRoute: task.solutionRoute } : {}),
    statement: storedStatement(task.statement),
    figureEdited: false,
    provenance: { source: 'user', templateId: task.scene.template?.id ?? null, libraryTaskId: null },
    presentation: DEFAULT_PRESENTATION,
    ...(progress?.status === 'ready' ? { solutionProgress: progress.progress } : {}),
  };
  // No parent variant set, disclosure, native prefix, checkpoint or computed proof travels.
  const parsed = parseDocument(document);
  if (!parsed.ok) return { ok: false, reason: 'invalid' };
  return { ok: true, document: parsed.document, payloadBytes: utf8ByteSize(JSON.stringify(parsed.document)) };
}

/** Exact whole-payload preflight; the established local-first/cloud recovery policy stays unchanged. */
export function variantSetPayloadSize(document: DocumentState, set: ClassVariantsSet | null): { payloadBytes: number; cloudFits: boolean } {
  const { classVariants: _old, ...base } = document;
  const payload = { ...base, revision: base.revision + 1, ...(set ? { classVariants: set } : {}) };
  const payloadBytes = utf8ByteSize(JSON.stringify(payload));
  return { payloadBytes, cloudFits: payloadBytes <= CLOUD_PAYLOAD_MAX_BYTES };
}
