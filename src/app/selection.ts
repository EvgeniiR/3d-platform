/**
 * The object currently selected in the drawing.
 *
 * Selection is transient workspace state. It is deliberately absent from the saved
 * document and from undo history: choosing an object must not change the lesson.
 * There is exactly one such state — the drawings, the object catalogue, and the
 * inspector all speak about this value and never keep a second copy of it.
 */

import type { MeasureScale } from '../math/dimension';
import type { V3 } from '../math/vec3';
import { faceBoundaryEdges, type FigureFace } from '../model/figure';
import { faceMeasures, segmentMeasures, type Measurement } from '../model/measures';
import { faceRefsForDisplay } from '../model/scene';
import type { Scene } from '../model/types';
import type { TaskKind } from '../solve/types';

export type SceneObjectSelection =
  | { kind: 'point'; id: string }
  | { kind: 'segment'; id: string; pointIds: [string, string] }
  | { kind: 'edge'; key: string; pointIds: [string, string] }
  | { kind: 'face'; ids: string[] }
  | { kind: 'circle'; id: string }
  | { kind: 'body'; id: string };

/**
 * The one transient selection shared by every drawing and the object inspector.
 * Operations below keep it at no more than two members; the array form makes stale
 * member compaction explicit after deletion, rebuild, and undo.
 */
export type SceneObjectSelections = readonly SceneObjectSelection[];

export interface PairTask {
  kind: Extract<TaskKind, 'angle-lines' | 'distance-point-plane'>;
  label: 'Найти угол между прямыми' | 'Найти расстояние до плоскости';
  /** The direct next step shown under the drawing; it is not inferred from `label`. */
  nextStep: 'можно найти угол между прямыми' | 'можно найти расстояние до плоскости';
  slots: Record<string, string[]>;
}

const faceKey = (ids: readonly string[]): string => [...ids].sort().join('|');

const samePointPair = (one: readonly [string, string], two: readonly [string, string]): boolean => (
  (one[0] === two[0] && one[1] === two[1])
  || (one[0] === two[1] && one[1] === two[0])
);

/** Semantic equality is independent of face traversal and line direction. */
export function sameSelection(one: SceneObjectSelection, two: SceneObjectSelection): boolean {
  if (one.kind !== two.kind) return false;
  switch (one.kind) {
    case 'point':
    case 'segment':
    case 'circle':
    case 'body':
      return one.id === (two as typeof one).id;
    case 'edge':
      return one.key === (two as typeof one).key;
    case 'face':
      return faceKey(one.ids) === faceKey((two as typeof one).ids);
  }
}

/**
 * Ordinary selection replaces the pair. Additive selection toggles an existing member,
 * appends a second member, or replaces the secondary member while preserving the first.
 */
export function updateSelections(
  current: SceneObjectSelections,
  selection: SceneObjectSelection,
  additive: boolean,
): SceneObjectSelections {
  if (!additive) return [selection];
  const existing = current.findIndex((candidate) => sameSelection(candidate, selection));
  if (existing >= 0) return current.filter((_, index) => index !== existing);
  if (current.length === 0) return [selection];
  return [current[0], selection];
}

/**
 * Выделение, у которого ещё есть предмет. Удаление, пересборка по заготовке и Ctrl+Z
 * убирают объекты, а выделение — не ссылка на объект, а лишь его имя: оставленное без
 * присмотра, оно открыло бы инспектор того, чего в сцене больше нет.
 */
export function liveSelection(
  selection: SceneObjectSelection | null,
  scene: Scene,
  faces: readonly FigureFace[],
): SceneObjectSelection | null {
  if (!selection) return null;
  switch (selection.kind) {
    case 'point':
      return scene.points.some((point) => point.id === selection.id) ? selection : null;
    case 'segment': {
      const segment = scene.segments.find((candidate) => candidate.id === selection.id);
      if (!segment) return null;
      const pointIds: [string, string] = [segment.a, segment.b];
      return samePointPair(selection.pointIds, pointIds)
        ? selection
        : { kind: 'segment', id: segment.id, pointIds };
    }
    case 'edge': {
      const endpoints = faceBoundaryEdges(faces).find(([a, b]) => (
        (a < b ? `${a}|${b}` : `${b}|${a}`) === selection.key
      ));
      if (!endpoints) return null;
      return samePointPair(selection.pointIds, endpoints)
        ? selection
        : { kind: 'edge', key: selection.key, pointIds: endpoints };
    }
    case 'circle':
      return scene.circles.some((circle) => circle.id === selection.id) ? selection : null;
    case 'body':
      return scene.bodies.some((body) => body.id === selection.id) ? selection : null;
    case 'face': {
      const key = faceKey(selection.ids);
      const face = faces.find((candidate) => faceKey(candidate.ids) === key);
      if (!face) return null;
      return selection.ids.length === face.ids.length
        && selection.ids.every((id, index) => id === face.ids[index])
        ? selection
        : { kind: 'face', ids: [...face.ids] };
    }
  }
}

/** Apply the one liveness rule to both members, compacting and de-duplicating the pair. */
export function liveSelections(
  selections: SceneObjectSelections,
  scene: Scene,
  faces: readonly FigureFace[],
): SceneObjectSelections {
  const live: SceneObjectSelection[] = [];
  for (const selection of selections) {
    const current = liveSelection(selection, scene, faces);
    if (current && !live.some((candidate) => sameSelection(candidate, current))) live.push(current);
  }
  return live.slice(0, 2);
}

const isLine = (
  selection: SceneObjectSelection,
): selection is Extract<SceneObjectSelection, { kind: 'segment' | 'edge' }> =>
  selection.kind === 'segment' || selection.kind === 'edge';

const canonicalLine = (scene: Scene, selection: Extract<SceneObjectSelection, { kind: 'segment' | 'edge' }>): string[] =>
  faceRefsForDisplay(scene, selection.pointIds);

/**
 * The only rule that turns a selected pair into a supported school question. The result
 * uses the canonical task slot keys and canonical endpoint/face traversals expected by the
 * existing solvers and statement builder.
 */
export function pairTask(
  selections: SceneObjectSelections,
  scene: Scene,
): PairTask | null {
  if (selections.length !== 2) return null;
  const [first, second] = selections;
  if (isLine(first) && isLine(second)) {
    const lines = [canonicalLine(scene, first), canonicalLine(scene, second)]
      .sort((one, two) => {
        const oneKey = one.join('|');
        const twoKey = two.join('|');
        return oneKey < twoKey ? -1 : oneKey > twoKey ? 1 : 0;
      });
    return {
      kind: 'angle-lines',
      label: 'Найти угол между прямыми',
      nextStep: 'можно найти угол между прямыми',
      slots: { l1: lines[0], l2: lines[1] },
    };
  }
  const point = first.kind === 'point' ? first : second.kind === 'point' ? second : null;
  const face = first.kind === 'face' ? first : second.kind === 'face' ? second : null;
  if (!point || !face) return null;
  return {
    kind: 'distance-point-plane',
    label: 'Найти расстояние до плоскости',
    nextStep: 'можно найти расстояние до плоскости',
    slots: { point: [point.id], plane: faceRefsForDisplay(scene, face.ids) },
  };
}

/**
 * The number the drawing writes beside the selected object itself: the length of a
 * segment or an edge, the area of a face.
 *
 * Nothing is computed here. This is the same `segmentMeasures` / `faceMeasures` call
 * that stands as the first line of the inspector, and it takes the first quantity of
 * it. The label at the line and the row in the column therefore cannot drift apart:
 * the notation, the unit of length and the scale `a` all arrive from one place, and
 * the project gains no second way to write a length down.
 */
export function selectionMeasure(
  selection: SceneObjectSelection | null,
  faces: readonly FigureFace[],
  positionOf: (id: string) => V3 | null,
  scale: MeasureScale,
): Measurement | null {
  if (!selection) return null;
  if (selection.kind === 'segment' || selection.kind === 'edge') {
    const from = positionOf(selection.pointIds[0]);
    const to = positionOf(selection.pointIds[1]);
    if (!from || !to) return null;
    return segmentMeasures(from, to, scale)[0] ?? null;
  }
  if (selection.kind === 'face') {
    const key = faceKey(selection.ids);
    const face = faces.find((candidate) => faceKey(candidate.ids) === key);
    if (!face) return null;
    return faceMeasures(face.positions, scale)[0] ?? null;
  }
  // A point, a circle and a solid are named by their own measurements in the inspector.
  // None of them has a single leading quantity worth carrying to the object itself:
  // coordinates are already written by the «Координаты» switch, and a volume does not
  // live at a drawing.
  return null;
}
