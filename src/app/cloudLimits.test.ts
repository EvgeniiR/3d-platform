import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { canonicalEdgeKey, segmentId } from '../model/sceneObjects';
import type { ScenePoint } from '../model/types';
import { parseDocument } from './persist';
import { createInitialState, toDocumentState } from './store';
import {
  checkedCloudPayload,
  checkedCloudRevision,
  checkedCloudTimestamp,
  CLOUD_PAYLOAD_MAX_BYTES,
  CLOUD_REVISION_MAX,
  CLOUD_TIMESTAMP_MAX_BYTES,
  isCloudRevision,
  isCloudTimestamp,
  utf8ByteSize,
} from './cloudLimits';

/**
 * A plausible heavy scene within the supported product boundary: 40 vertices, a construction
 * and styling for each of the 780 pairs, and an extended linked statement.
 * This is a measuring reference point, not a formal maximum of the open JSON format.
 */
function heavySupportedDocument() {
  const base = toDocumentState(createInitialState());
  const points: ScenePoint[] = Array.from({ length: 40 }, (_, index) => {
    const polygonIndex = index % 20;
    return {
      id: `P${index.toString().padStart(2, '0')}`,
      name: `P${index + 1}`,
      role: 'vertex',
      def: {
        kind: 'coords',
        x: String(polygonIndex),
        y: String(polygonIndex * polygonIndex),
        z: index < 20 ? '0' : '1',
      },
    };
  });
  const lower = points.slice(0, 20).map((point) => point.id);
  const upper = points.slice(20).map((point) => point.id);
  const faces = [
    [...lower].reverse(),
    upper,
    ...lower.map((id, index) => {
      const next = (index + 1) % lower.length;
      return [id, lower[next], upper[next], upper[index]];
    }),
  ];
  const pairs = points.flatMap((left, index) => points.slice(index + 1).map((right) => [left.id, right.id] as const));
  const statementNodes = points.flatMap((point, index) => [
    {
      id: `heavy-text-${index}`,
      kind: 'text' as const,
      text: `Подробное пояснение для вершины ${point.name}: ${'геометрическое построение; '.repeat(18)}`,
    },
    {
      id: `heavy-ref-${index}`,
      kind: 'reference' as const,
      reference: { kind: 'point' as const, pointId: point.id },
    },
  ]);
  return {
    ...base,
    documentId: '00000000-0000-4000-8000-000000000000',
    revision: 2_147_483_647,
    scene: {
      title: 'Тяжёлая учебная сцена с полным набором построений',
      template: null,
      points,
      faces,
      segments: pairs.map(([a, b]) => ({ id: segmentId(a, b), a, b, kind: 'drawn' as const, bold: true, color: 'red' as const })),
      edgeStyles: pairs.map(([a, b]) => ({ key: canonicalEdgeKey(a, b), bold: true, color: 'blue' as const })),
    },
    slots: { l1: ['P00', 'P01'], l2: ['P02', 'P03'] },
    statement: { mode: 'scene' as const, nodes: statementNodes, edited: true },
    provenance: { source: 'user' as const, templateId: null, libraryTaskId: null },
    figureEdited: true,
  };
}

describe('Cloud payload budget', () => {
  it('leaves a measured margin above the heavy supported scene', () => {
    const document = heavySupportedDocument();
    const parsed = parseDocument(document);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(computeFigure(parsed.document.scene, resolveScene(parsed.document.scene)).analysis.status).toBe('valid');
    const bytes = utf8ByteSize(JSON.stringify(document));
    // The exact fixture size exposes format changes, including the saved method code and
    // the way solution steps open and the projection.
    expect(bytes).toBe(147_435);
    // The 1 MiB limit holds such a scene seven times over: a heavy document within the product
    // scope is no longer close to the boundary, and only work outside it can now run into it.
    expect(CLOUD_PAYLOAD_MAX_BYTES / bytes).toBeGreaterThan(7.1);
    expect(CLOUD_PAYLOAD_MAX_BYTES / bytes).toBeLessThan(7.15);
    expect(checkedCloudPayload(document)).toBe(JSON.stringify(document));
  });

  it('stops an oversized UTF-8 payload before the network call', () => {
    expect(() => checkedCloudPayload({ text: 'я'.repeat(CLOUD_PAYLOAD_MAX_BYTES) })).toThrow(/облачный предел/);
  });

  it('holds the revision bounds that the server and the database must repeat', () => {
    expect(checkedCloudRevision(1)).toBe(1);
    expect(checkedCloudRevision(CLOUD_REVISION_MAX)).toBe(CLOUD_REVISION_MAX);
    expect(isCloudRevision(0)).toBe(false);
    expect(isCloudRevision(CLOUD_REVISION_MAX + 1)).toBe(false);
    expect(isCloudRevision(1.5)).toBe(false);
    expect(() => checkedCloudRevision(CLOUD_REVISION_MAX + 1)).toThrow(/Ревизия/);
  });

  it('limits a timestamp by length only: a string up to 64 UTF-8 bytes with no date parsing', () => {
    expect(checkedCloudTimestamp('', 'createdAt')).toBe('');
    expect(checkedCloudTimestamp('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2), 'updatedAt')).toBe('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2));
    expect(isCloudTimestamp('не дата, но предел это разрешает')).toBe(true);
    expect(isCloudTimestamp(`${'я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES / 2)}я`)).toBe(false);
    expect(isCloudTimestamp(123)).toBe(false);
    expect(() => checkedCloudTimestamp('я'.repeat(CLOUD_TIMESTAMP_MAX_BYTES), 'createdAt')).toThrow(/64 байт UTF-8/);
  });
});
