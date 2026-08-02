/** Сохранение работы: автосохранение в браузере, файл JSON и ссылка на задачу. */

import { TASK_SPECS, type TaskKind } from '../solve/types';
import type { PointDef, Scene, ScenePoint, Segment } from '../model/types';
import { isSegmentColor } from '../scene/palette';
import type { SavedState } from './store';

const STORAGE_KEY = 'coordinate-vector-platform:last';

export function saveLocal(state: SavedState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Приватный режим браузера или переполненное хранилище — молча пропускаем.
  }
}

export function loadLocal(): SavedState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return validateSavedState(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function clearLocal(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

// ─────────────────────────────── файл ───────────────────────────────

export function downloadJson(state: SavedState, filename: string): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.json') ? filename : `${filename}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export async function readSavedStateFile(file: File): Promise<SavedState> {
  const text = await file.text();
  const parsed = validateSavedState(JSON.parse(text));
  if (!parsed) throw new Error('Файл не похож на сохранённую задачу');
  return parsed;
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

export function encodeStateToUrl(state: SavedState): string {
  const encoded = toBase64Url(JSON.stringify(state));
  const base = `${location.origin}${location.pathname}`;
  return `${base}#s=${encoded}`;
}

export function decodeStateFromHash(hash: string): SavedState | null {
  const match = /[#&]s=([A-Za-z0-9_-]+)/.exec(hash);
  if (!match) return null;
  try {
    return validateSavedState(JSON.parse(fromBase64Url(match[1])));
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
    case 'centroid':
      if (!Array.isArray(value.refs) || value.refs.some((r) => typeof r !== 'string')) return null;
      return { kind: 'centroid', refs: value.refs as string[] };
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

function validateScene(value: unknown): Scene | null {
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
    segments.push({
      id: raw.id,
      a: raw.a,
      b: raw.b,
      kind: raw.kind === 'edge' ? 'edge' : 'drawn',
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

export function validateSavedState(value: unknown): SavedState | null {
  if (!isRecord(value)) return null;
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

  return {
    version: 1,
    scene,
    taskKind,
    slots,
    statement: typeof value.statement === 'string' ? value.statement : null,
    symbolicScale: value.symbolicScale === true,
  };
}
