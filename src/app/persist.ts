/** Проверка нового document format, импорт/экспорт и immutable share-ссылки. */

import type { ProjectionBase } from '../geometry/project';
import { TASK_SPECS, type TaskKind } from '../solve/types';
import type { PointDef, Scene, ScenePoint, Segment } from '../model/types';
import { isSegmentColor } from '../scene/palette';
import type { ViewportFlags } from '../scene/view';
import {
  DEFAULT_PRESENTATION,
  DOCUMENT_FORMAT,
  DOCUMENT_VERSION,
  copyDocument,
  envelopeDocument,
  type CenterView,
  type DocumentEnvelope,
  type DocumentState,
  type PresentationState,
  type StatementNode,
  type StatementReference,
} from './document';

// ─────────────────────────────── файл ───────────────────────────────

export interface DocumentArchive {
  format: 'stereometry-archive';
  version: 1;
  exportedAt: string;
  draft: DocumentEnvelope | null;
  scenes: DocumentEnvelope[];
}

export function downloadJson(value: DocumentState | DocumentArchive, filename: string): void {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export type ImportedFile = { kind: 'document'; document: DocumentState } | { kind: 'archive'; archive: DocumentArchive };

export async function readDocumentFile(file: File): Promise<ImportedFile> {
  const text = await file.text();
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error('Файл не является корректным JSON'); }
  const document = validateDocumentState(raw);
  if (document) return { kind: 'document', document: copyDocument(document, 'import') };
  const archive = validateArchive(raw);
  if (archive) return { kind: 'archive', archive };
  throw new Error('Несовместимый файл: нужен документ v4 или архив сцен v1');
}

// ─────────────────────────────── ссылка ───────────────────────────────

function toBase64Url(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(value: string): string {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

export function encodeDocumentToUrl(document: DocumentState): string {
  const encoded = toBase64Url(JSON.stringify(document));
  const base = `${location.origin}${location.pathname}`;
  return `${base}#s=${encoded}`;
}

export function decodeDocumentFromHash(hash: string): DocumentState | null {
  const match = /[#&]s=([A-Za-z0-9_-]+)/.exec(hash);
  if (!match) return null;
  try {
    const parsed = validateDocumentState(JSON.parse(fromBase64Url(match[1])));
    return parsed ? copyDocument(parsed, 'share') : null;
  } catch {
    return null;
  }
}

// ───────────────────────────── проверка данных ─────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function validatePointDef(value: unknown): PointDef | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'coords':
      if (typeof value.x !== 'string' || typeof value.y !== 'string' || typeof value.z !== 'string') return null;
      return { kind: 'coords', x: value.x, y: value.y, z: value.z };
    case 'midpoint':
      if (typeof value.a !== 'string' || typeof value.b !== 'string') return null;
      return { kind: 'midpoint', a: value.a, b: value.b };
    case 'ratio':
      if (
        typeof value.a !== 'string' ||
        typeof value.b !== 'string' ||
        typeof value.m !== 'string' ||
        typeof value.n !== 'string'
      ) {
        return null;
      }
      return { kind: 'ratio', a: value.a, b: value.b, m: value.m, n: value.n };
    case 'face-center':
      if (!Array.isArray(value.refs) || value.refs.some((r) => typeof r !== 'string')) return null;
      if (
        value.definition !== 'triangle-medians' &&
        value.definition !== 'parallelogram-diagonals' &&
        value.definition !== 'regular-polygon-symmetry'
      ) return null;
      return { kind: 'face-center', refs: value.refs as string[], definition: value.definition };
    case 'on-face':
      if (!Array.isArray(value.refs) || value.refs.some((r) => typeof r !== 'string')) return null;
      if (typeof value.u !== 'string' || typeof value.v !== 'string') return null;
      return { kind: 'on-face', refs: value.refs as string[], u: value.u, v: value.v };
    case 'on-line':
      if (!isString(value.a) || !isString(value.b) || !isString(value.t)) return null;
      return { kind: 'on-line', a: value.a, b: value.b, t: value.t };
    case 'cross-lines':
      if (!isString(value.a) || !isString(value.b) || !isString(value.c) || !isString(value.d)) return null;
      return { kind: 'cross-lines', a: value.a, b: value.b, c: value.c, d: value.d };
    case 'cross-plane':
      if (!isString(value.a) || !isString(value.b)) return null;
      if (!Array.isArray(value.refs) || !value.refs.every(isString) || value.refs.length < 3) return null;
      return { kind: 'cross-plane', a: value.a, b: value.b, refs: value.refs as string[] };
    default:
      return null;
  }
}

export function validateScene(value: unknown): Scene | null {
  if (!isRecord(value)) return null;
  if (!Array.isArray(value.points) || !Array.isArray(value.segments)) return null;

  const points: ScenePoint[] = [];
  for (const raw of value.points) {
    if (!isRecord(raw)) return null;
    const def = validatePointDef(raw.def);
    if (typeof raw.id !== 'string' || typeof raw.name !== 'string' || !def) return null;
    const role = raw.role === 'aux' ? 'aux' : 'vertex';
    points.push({
      id: raw.id,
      name: raw.name,
      role,
      def,
      ...(role === 'aux' && raw.origin === 'segment' ? { origin: 'segment' as const } : {}),
    });
  }
  const ids = new Set(points.map((p) => p.id));

  const segments: Segment[] = [];
  for (const raw of value.segments) {
    if (!isRecord(raw)) return null;
    if (typeof raw.id !== 'string' || typeof raw.a !== 'string' || typeof raw.b !== 'string') return null;
    if (!ids.has(raw.a) || !ids.has(raw.b)) continue;
    if (raw.kind !== 'drawn') continue;
    segments.push({
      id: raw.id,
      a: raw.a,
      b: raw.b,
      kind: 'drawn',
      ...(raw.extend === true ? { extend: true } : {}),
      ...(raw.arrow === true ? { arrow: true } : {}),
      ...(raw.bold === true ? { bold: true } : {}),
      // Незнакомое имя цвета отбрасываем: линия будет обычной, а задача откроется.
      ...(isSegmentColor(raw.color) ? { color: raw.color } : {}),
    });
  }

  let faces: string[][] | null = null;
  if (Array.isArray(value.faces)) {
    faces = [];
    for (const face of value.faces) {
      if (!Array.isArray(face) || face.some((id) => typeof id !== 'string')) continue;
      if ((face as string[]).every((id) => ids.has(id))) faces.push([...(face as string[])]);
    }
    if (faces.length === 0) faces = null;
  }

  const template =
    isRecord(value.template) && typeof value.template.id === 'string' && isRecord(value.template.params)
      ? { id: value.template.id, params: sanitizeParams(value.template.params) }
      : null;

  return {
    title: typeof value.title === 'string' ? value.title : 'Задача',
    template,
    points,
    segments,
    edgeStyles: Array.isArray(value.edgeStyles)
      ? value.edgeStyles.flatMap((raw) =>
          isRecord(raw) && typeof raw.key === 'string'
            ? [{ key: raw.key, ...(isSegmentColor(raw.color) ? { color: raw.color } : {}), ...(raw.bold === true ? { bold: true } : {}) }]
            : [],
        )
      : [],
    faces,
  };
}

function sanitizeParams(raw: Record<string, unknown>): Record<string, string> {
  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === 'string') params[key] = value;
  }
  return params;
}

export function validateDocumentState(value: unknown): DocumentState | null {
  if (!isRecord(value)) return null;
  if (value.format !== DOCUMENT_FORMAT || value.version !== DOCUMENT_VERSION) return null;
  if (typeof value.documentId !== 'string' || value.documentId === '') return null;
  if (typeof value.revision !== 'number' || !Number.isInteger(value.revision) || value.revision < 1) return null;
  const scene = validateScene(value.scene);
  if (!scene) return null;
  const kinds = new Set<string>(TASK_SPECS.map((spec) => spec.kind));
  const taskKind = (typeof value.taskKind === 'string' && kinds.has(value.taskKind)
    ? value.taskKind
    : 'angle-lines') as TaskKind;

  const slots: Record<string, string[]> = {};
  if (isRecord(value.slots)) {
    for (const [key, ids] of Object.entries(value.slots)) {
      if (Array.isArray(ids)) slots[key] = ids.filter((id): id is string => typeof id === 'string');
    }
  }

  if (!isRecord(value.statement) || typeof value.statement.edited !== 'boolean') return null;
  let statement: DocumentState['statement'];
  if (value.statement.mode === 'plain' && typeof value.statement.text === 'string') {
    statement = { mode: 'plain', text: value.statement.text, edited: value.statement.edited };
  } else if (value.statement.mode === 'scene') {
    const nodes = validateStatementNodes(value.statement.nodes);
    if (!nodes || nodes.length === 0) return null;
    statement = { mode: 'scene', nodes, edited: value.statement.edited };
  } else {
    return null;
  }
  if (!isRecord(value.provenance)) return null;
  const sources = new Set(['new', 'library', 'import', 'share', 'user', 'recovery']);
  if (typeof value.provenance.source !== 'string' || !sources.has(value.provenance.source)) return null;

  return {
    format: DOCUMENT_FORMAT,
    version: DOCUMENT_VERSION,
    documentId: value.documentId,
    revision: value.revision as number,
    scene,
    taskKind,
    slots,
    statement,
    symbolicScale: value.symbolicScale === true,
    provenance: {
      source: value.provenance.source as DocumentState['provenance']['source'],
      templateId: typeof value.provenance.templateId === 'string' ? value.provenance.templateId : null,
      libraryTaskId: typeof value.provenance.libraryTaskId === 'string' ? value.provenance.libraryTaskId : null,
    },
    figureEdited: value.figureEdited === true,
    presentation: validatePresentation(value.presentation),
  };
}

/**
 * Подготовка показа проверяется по полям и каждое портится по отдельности.
 *
 * Здесь это уместнее, чем отказ от всего документа: испорченный переключатель «сетка»
 * не повод потерять задачу, а отсутствие всего блока — обычное дело для файла,
 * написанного руками.
 */
function validatePresentation(value: unknown): PresentationState {
  if (!isRecord(value)) return DEFAULT_PRESENTATION;
  const views = new Set<CenterView>(['figure', 'net', 'projection']);
  const raw = isRecord(value.flags) ? value.flags : {};
  const flag = (key: keyof ViewportFlags): boolean =>
    typeof raw[key] === 'boolean' ? (raw[key] as boolean) : DEFAULT_PRESENTATION.flags[key];
  const boolean = (key: keyof PresentationState, fallback: boolean): boolean =>
    typeof value[key] === 'boolean' ? (value[key] as boolean) : fallback;

  return {
    centerView: views.has(value.centerView as CenterView)
      ? (value.centerView as CenterView)
      : DEFAULT_PRESENTATION.centerView,
    withFigure: boolean('withFigure', DEFAULT_PRESENTATION.withFigure),
    projectionBase: validateProjectionBase(value.projectionBase),
    flags: {
      labels: flag('labels'),
      axes: flag('axes'),
      grid: flag('grid'),
      faces: flag('faces'),
      coords: flag('coords'),
      dashed: flag('dashed'),
    },
    netLengths: boolean('netLengths', DEFAULT_PRESENTATION.netLengths),
    projectionLengths: boolean('projectionLengths', DEFAULT_PRESENTATION.projectionLengths),
    projectionHeights: boolean('projectionHeights', DEFAULT_PRESENTATION.projectionHeights),
    answerHidden: boolean('answerHidden', DEFAULT_PRESENTATION.answerHidden),
  };
}

function validateProjectionBase(value: unknown): ProjectionBase | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'vertex') return isString(value.id) && value.id !== '' ? { kind: 'vertex', id: value.id } : null;
  if (value.kind === 'face') {
    const ids = Array.isArray(value.ids) ? value.ids.filter(isString) : [];
    return ids.length >= 3 && new Set(ids).size === ids.length ? { kind: 'face', ids } : null;
  }
  return null;
}

function validateStatementReference(value: unknown): StatementReference | null {
  if (!isRecord(value)) return null;
  switch (value.kind) {
    case 'figure':
      return { kind: 'figure' };
    case 'point':
      return isString(value.pointId) && value.pointId !== '' ? { kind: 'point', pointId: value.pointId } : null;
    case 'line':
      return isString(value.a) && isString(value.b) && value.a !== '' && value.b !== '' && value.a !== value.b
        ? { kind: 'line', a: value.a, b: value.b }
        : null;
    case 'face':
      return Array.isArray(value.refs) && value.refs.length >= 3 && value.refs.every(isString) && new Set(value.refs).size === value.refs.length
        ? { kind: 'face', refs: [...value.refs] }
        : null;
    case 'parameter':
      return isString(value.key) && value.key !== '' ? { kind: 'parameter', key: value.key } : null;
    case 'taskField':
      return isString(value.key) && value.key !== '' ? { kind: 'taskField', key: value.key } : null;
    default:
      return null;
  }
}

function validateStatementNodes(value: unknown): StatementNode[] | null {
  if (!Array.isArray(value)) return null;
  const nodes: StatementNode[] = [];
  const ids = new Set<string>();
  for (const raw of value) {
    if (!isRecord(raw) || !isString(raw.id) || raw.id === '' || ids.has(raw.id)) return null;
    ids.add(raw.id);
    if (raw.kind === 'text' && isString(raw.text)) {
      nodes.push({ id: raw.id, kind: 'text', text: raw.text });
      continue;
    }
    if (raw.kind === 'reference') {
      const reference = validateStatementReference(raw.reference);
      if (reference) {
        nodes.push({ id: raw.id, kind: 'reference', reference });
        continue;
      }
    }
    return null;
  }
  return nodes;
}

function validateEnvelope(value: unknown): DocumentEnvelope | null {
  if (!isRecord(value) || value.envelope !== 'stereometry-envelope' || value.version !== 1) return null;
  const payload = validateDocumentState(value.payload);
  if (!payload || value.documentId !== payload.documentId || value.revision !== payload.revision) return null;
  if (typeof value.createdAt !== 'string' || typeof value.updatedAt !== 'string' || typeof value.title !== 'string') return null;
  return envelopeDocument(payload, { createdAt: value.createdAt }, value.updatedAt);
}

export function validateArchive(value: unknown): DocumentArchive | null {
  if (!isRecord(value) || value.format !== 'stereometry-archive' || value.version !== 1) return null;
  if (typeof value.exportedAt !== 'string' || !Array.isArray(value.scenes)) return null;
  const scenes = value.scenes.map(validateEnvelope);
  if (scenes.some((item) => item === null)) return null;
  const draft = value.draft === null ? null : validateEnvelope(value.draft);
  if (value.draft !== null && !draft) return null;
  return { format: 'stereometry-archive', version: 1, exportedAt: value.exportedAt, draft, scenes: scenes as DocumentEnvelope[] };
}
