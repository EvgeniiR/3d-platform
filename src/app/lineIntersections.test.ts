import { describe, expect, it } from 'vitest';
import { computeFigure, topologyEdgeKeys } from '../model/figure';
import { vApprox } from '../math/vec3';
import { addPoint, canonicalEdgeKey, resolveScene, sceneFromTemplate, withSegment } from '../model/scene';
import type { Scene } from '../model/types';
import { planLineIntersection } from './lineIntersections';
import type { LineSelection } from './selection';

function cube(): Scene {
  const built = sceneFromTemplate('cube', { a: '4' });
  if (!built.ok) throw new Error(built.error);
  return built.scene;
}

function named(scene: Scene, name: string): string {
  const point = scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`there is no point ${name}`);
  return point.id;
}

function edgesOf(scene: Scene): Set<string> {
  return topologyEdgeKeys(computeFigure(scene, resolveScene(scene)).faces);
}

function edge(scene: Scene, one: string, two: string): Extract<LineSelection, { kind: 'edge' }> {
  const ids: [string, string] = [named(scene, one), named(scene, two)];
  return { kind: 'edge', key: canonicalEdgeKey(ids[0], ids[1]), pointIds: ids };
}

function drawn(scene: Scene, a: string, b: string): LineSelection {
  const segment = scene.segments.find((candidate) => (
    (candidate.a === a && candidate.b === b) || (candidate.a === b && candidate.b === a)
  ));
  if (!segment) throw new Error('the segment has not been drawn');
  return { kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] };
}

function plan(scene: Scene, first: LineSelection, second: LineSelection) {
  return planLineIntersection(scene, resolveScene(scene), [first, second]);
}

function positionOf(scene: Scene, id: string): [number, number, number] {
  const at = resolveScene(scene).byId.get(id)?.position;
  if (!at) throw new Error('the point has no position');
  return vApprox(at);
}

/**
 * The cube with an auxiliary point Q in the face ABB₁A₁ and the segment AQ drawn. The line
 * AQ meets the line of edge A₁B₁ at (34/5; 0; 4) — beyond the drawn end of both, which is
 * exactly the configuration the trace method starts from.
 */
function traceScene(): Scene {
  const base = cube();
  const q = addPoint(base, { name: 'Q', role: 'aux', def: { kind: 'coords', x: '17/5', y: '0', z: '2' } });
  return withSegment(q.scene, edgesOf(q.scene), named(base, 'A'), q.id);
}

describe('building the intersection of two selected lines', () => {
  it('builds the point where two drawn diagonals cross inside the drawing', () => {
    const base = cube();
    const edges = edgesOf(base);
    const scene = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'B'),
      named(base, 'A1'),
    );
    const outcome = plan(
      scene,
      drawn(scene, named(base, 'A'), named(base, 'B1')),
      drawn(scene, named(base, 'B'), named(base, 'A1')),
    );

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.label).toBe('Построить точку пересечения');
    expect(outcome.done).toBe(false);
    expect(outcome.scene.points).toHaveLength(scene.points.length + 1);
    // The centre of the face: nothing had to be continued to reach it.
    expect(positionOf(outcome.scene, outcome.pointId)).toEqual([2, 0, 2]);
    expect(outcome.scene.segments.every((segment) => !segment.extend)).toBe(true);
    expect(outcome.message).toMatch(/^Точка пересечения: /);
  });

  it('builds the point where an edge and a segment cross inside the drawing', () => {
    const base = cube();
    const over = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x: '2', y: '-1', z: '-1' } });
    const under = addPoint(over.scene, { name: 'R', role: 'aux', def: { kind: 'coords', x: '2', y: '1', z: '1' } });
    const scene = withSegment(under.scene, edgesOf(under.scene), over.id, under.id);

    const outcome = plan(scene, edge(base, 'A', 'B'), drawn(scene, over.id, under.id));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.label).toBe('Построить точку пересечения');
    expect(positionOf(outcome.scene, outcome.pointId)).toEqual([2, 0, 0]);
    expect(outcome.scene.edgeStyles).toEqual([]);
  });

  /**
   * The trace-method gesture: one press continues both lines and builds the point they meet
   * at, and the whole of it is one step for the reducer to record.
   */
  it('continues both lines and builds the point when they meet beyond the ends', () => {
    const scene = traceScene();
    const q = named(scene, 'Q');
    const a1b1 = edge(scene, 'A1', 'B1');
    const outcome = plan(scene, a1b1, drawn(scene, named(scene, 'A'), q));

    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.label).toBe('Продолжить прямые и построить точку пересечения');
    expect(positionOf(outcome.scene, outcome.pointId)).toEqual([34 / 5, 0, 4]);
    // Both lines are continued, each where its own presentation is kept.
    expect(outcome.scene.edgeStyles).toEqual([{ key: a1b1.key, extend: true }]);
    expect(outcome.scene.segments.find((segment) => segment.b === q)?.extend).toBe(true);
    expect(outcome.message).toMatch(/^Прямые продолжены; точка пересечения: /);
    // Nothing else moved: one press, one new point, the same figure.
    expect(outcome.scene.points).toHaveLength(scene.points.length + 1);
    expect(outcome.scene.segments).toHaveLength(scene.segments.length);
  });

  it('continues only the line that has to be continued, and says so in the singular', () => {
    const base = cube();
    // A segment standing outside the cube, in the plane of the face ABB₁A₁: it crosses the
    // line of edge A₁B₁ halfway along itself, but two units past the vertex B₁.
    const low = addPoint(base, { name: 'P', role: 'aux', def: { kind: 'coords', x: '6', y: '0', z: '2' } });
    const high = addPoint(low.scene, { name: 'R', role: 'aux', def: { kind: 'coords', x: '6', y: '0', z: '6' } });
    const scene = withSegment(high.scene, edgesOf(high.scene), low.id, high.id);

    const a1b1 = edge(base, 'A1', 'B1');
    const outcome = plan(scene, a1b1, drawn(scene, low.id, high.id));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(positionOf(outcome.scene, outcome.pointId)).toEqual([6, 0, 4]);
    expect(outcome.label).toBe('Продолжить прямую и построить точку пересечения');
    expect(outcome.message).toMatch(/^Прямая продолжена; точка пересечения: /);
    // Only the edge is continued; the drawn segment already reaches the point.
    expect(outcome.scene.edgeStyles).toEqual([{ key: a1b1.key, extend: true }]);
    expect(outcome.scene.segments.every((segment) => !segment.extend)).toBe(true);
  });

  it('reuses the construction it already made instead of building a twin', () => {
    const scene = traceScene();
    const first = plan(scene, edge(scene, 'A1', 'B1'), drawn(scene, named(scene, 'A'), named(scene, 'Q')));
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    const again = plan(first.scene, edge(scene, 'A1', 'B1'), drawn(scene, named(scene, 'A'), named(scene, 'Q')));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.done).toBe(true);
    expect(again.scene).toBe(first.scene);
    expect(again.pointId).toBe(first.pointId);
    expect(again.message).toBe('Эта точка уже построена: M');
  });

  it('recognises the same crossing whichever line is named first', () => {
    const scene = traceScene();
    const built = plan(scene, edge(scene, 'A1', 'B1'), drawn(scene, named(scene, 'A'), named(scene, 'Q')));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const reversed = plan(built.scene, drawn(scene, named(scene, 'A'), named(scene, 'Q')), edge(scene, 'A1', 'B1'));
    expect(reversed.ok).toBe(true);
    if (!reversed.ok) return;
    expect(reversed.done).toBe(true);
    expect(reversed.pointId).toBe(built.pointId);
  });

  it('brings a hidden intersection point back rather than building a second one', () => {
    const scene = traceScene();
    const built = plan(scene, edge(scene, 'A1', 'B1'), drawn(scene, named(scene, 'A'), named(scene, 'Q')));
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    const hidden: Scene = {
      ...built.scene,
      points: built.scene.points.map((point) => (
        point.id === built.pointId ? { ...point, hidden: true as const } : point
      )),
    };

    const outcome = plan(hidden, edge(scene, 'A1', 'B1'), drawn(scene, named(scene, 'A'), named(scene, 'Q')));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.done).toBe(false);
    expect(outcome.pointId).toBe(built.pointId);
    expect(outcome.scene.points).toHaveLength(hidden.points.length);
    expect(outcome.scene.points.find((point) => point.id === built.pointId)?.hidden).toBeUndefined();
    expect(outcome.message).toBe('Точка пересечения M снова на чертеже');
  });

  it('names the point already standing where the lines meet, and builds no twin', () => {
    const base = cube();
    const edges = edgesOf(base);
    const scene = withSegment(
      withSegment(base, edges, named(base, 'A'), named(base, 'B1')),
      edges,
      named(base, 'B'),
      named(base, 'A1'),
    );
    // The centre of the face is where the two diagonals cross; a point built as the centre
    // of that face is a different assertion about the same place (D-039).
    const centre = addPoint(scene, {
      name: 'M',
      role: 'aux',
      def: { kind: 'on-face', refs: [named(base, 'A'), named(base, 'B'), named(base, 'B1'), named(base, 'A1')], u: '1/2', v: '1/2' },
    });

    const outcome = plan(
      centre.scene,
      drawn(scene, named(base, 'A'), named(base, 'B1')),
      drawn(scene, named(base, 'B'), named(base, 'A1')),
    );
    expect(outcome).toEqual({ ok: false, reason: 'Прямые пересекаются в точке M' });
  });

  /**
   * Two edges of the figure meet at their shared vertex, and that is an answer rather than
   * a refusal of a place: the sentence says where they meet and calls the point by the noun
   * the figure gives it.
   */
  it('names the vertex two edges meet at, and builds no second point on it', () => {
    const base = cube();
    const outcome = plan(base, edge(base, 'A', 'B'), edge(base, 'B', 'C'));
    expect(outcome).toEqual({ ok: false, reason: 'Прямые пересекаются в вершине B' });
  });

  it('calls a vertex with an index by the name the drawing shows', () => {
    const base = cube();
    const outcome = plan(base, edge(base, 'A', 'A1'), edge(base, 'A1', 'B1'));
    expect(outcome).toEqual({ ok: false, reason: 'Прямые пересекаются в вершине A₁' });
  });

  it('refuses skew lines in the words the platform already has', () => {
    const base = cube();
    const outcome = plan(base, edge(base, 'A', 'B'), edge(base, 'C', 'C1'));
    expect(outcome).toEqual({ ok: false, reason: 'Пересечения нет: прямые скрещиваются и не пересекаются' });
  });

  it('refuses parallel lines in the words the platform already has', () => {
    const base = cube();
    const outcome = plan(base, edge(base, 'A', 'B'), edge(base, 'D', 'C'));
    expect(outcome).toEqual({ ok: false, reason: 'Пересечения нет: прямые параллельны или совпадают' });
  });

  /**
   * A refusal to compute is not a statement about the drawing: the platform says it could
   * not express the point, and says nothing about whether the lines meet (D-069).
   */
  it('refuses a crossing it cannot express exactly, without claiming there is none', () => {
    const points: [string, string, string, string][] = [
      ['P1', '0', '0', '0'],
      ['P2', '√2+√3', '√2+√3', '1'],
      ['P3', '1', '0', '1'],
      ['P4', '√5+√7', '1', '√11+√13'],
    ];
    let scene: Scene = { ...cube(), points: [], segments: [], template: null };
    const ids: string[] = [];
    for (const [name, x, y, z] of points) {
      const added = addPoint(scene, { name, role: 'aux', def: { kind: 'coords', x, y, z } });
      scene = added.scene;
      ids.push(added.id);
    }
    scene = withSegment(withSegment(scene, new Set(), ids[0], ids[1]), new Set(), ids[2], ids[3]);

    const outcome = plan(scene, drawn(scene, ids[0], ids[1]), drawn(scene, ids[2], ids[3]));
    expect(outcome).toEqual({ ok: false, reason: 'Точку пересечения не удалось выразить точно' });
  });

  it('refuses a line chosen twice', () => {
    const base = cube();
    const outcome = plan(base, edge(base, 'A', 'B'), edge(base, 'B', 'A'));
    expect(outcome).toEqual({ ok: false, reason: 'Выберите две разные прямые' });
  });
});
