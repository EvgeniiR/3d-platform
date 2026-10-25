import { canonicalEdgeKey, segmentId } from '../model/sceneObjects';
import type { ScenePoint } from '../model/types';
import { createInitialState, toDocumentState } from './store';

/**
 * A plausible heavy scene within the supported product boundary: 40 vertices, a construction
 * and styling for each of the 780 pairs, and an extended linked statement.
 * This is a measuring reference point, not a formal maximum of the open JSON format.
 */
export function heavySupportedDocument(idSuffix = '') {
  // The coordinate method answers a figure of this size; the geometric default refuses it.
  const base = { ...toDocumentState(createInitialState()), solutionMethod: 'coordinate' as const };
  const points: ScenePoint[] = Array.from({ length: 40 }, (_, index) => {
    const polygonIndex = index % 20;
    return {
      id: `P${index.toString().padStart(2, '0')}${idSuffix}`,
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
    slots: { l1: [points[0].id, points[1].id], l2: [points[2].id, points[3].id] },
    statement: { mode: 'scene' as const, nodes: statementNodes, edited: true },
    provenance: { source: 'user' as const, templateId: null, libraryTaskId: null },
    figureEdited: true,
  };
}
