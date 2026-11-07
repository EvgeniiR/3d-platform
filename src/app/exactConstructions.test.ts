import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { Segment } from '../model/types';
import { facesOf } from '../test/scenes';
import { objectContext, run } from '../test/storeHarness';
import { multiObjectActions } from './multiObjectActions';
import { canonicalDocument, parseDocument } from './persist';
import { createInitialState, reducer, toDocumentState, type AppState } from './store';
import type { SceneObjectSelection } from './selection';
import { planVectorSum, vectorEnds } from './exactConstructions';

const cube = (): AppState => run(createInitialState(), { type: 'set-template', id: 'cube' });

function id(state: AppState, name: string): string {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`there is no point ${name}`);
  return point.id;
}

const position = (state: AppState, pointId: string): [number, number, number] =>
  vApprox(resolveScene(state.scene).byId.get(pointId)!.position!);

const point = (state: AppState, name: string): SceneObjectSelection => ({ kind: 'point', id: id(state, name) });

describe('a centre of a triangle on three points of the scene', () => {
  const state = cube();
  const refs = (names: string[]): [string, string, string] => [id(state, names[0]), id(state, names[1]), id(state, names[2])];

  it('is built under its customary letter, once, and a second press names the point that stands', () => {
    const built = reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'centroid', refs: refs(['A', 'B', 'D']) },
    });
    const g = built.scene.points.find((candidate) => candidate.name === 'G');
    expect(g).toBeDefined();
    const [a, b, d] = ['A', 'B', 'D'].map((name) => position(state, id(state, name)));
    const at = position(built, g!.id);
    for (let axis = 0; axis < 3; axis += 1) expect(at[axis]).toBeCloseTo((a[axis] + b[axis] + d[axis]) / 3, 9);
    const again = reducer(built, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'centroid', refs: refs(['D', 'A', 'B']) },
    });
    expect(again.scene.points).toHaveLength(built.scene.points.length);
    expect(again.message?.text).toContain('G');
  });

  it('takes the next letter when the customary one is taken', () => {
    const first = reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'centroid', refs: refs(['A', 'B', 'D']) },
    });
    const second = reducer(first, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'centroid', refs: refs(['A', 'B', 'C']) },
    });
    const names = second.scene.points.map((candidate) => candidate.name);
    expect(names.filter((name) => name === 'G')).toHaveLength(1);
    expect(second.scene.points).toHaveLength(first.scene.points.length + 1);
  });

  it('refuses a triangle that is not one, in words, and adds nothing', () => {
    const collinear = reducer(state, { type: 'add-derived-point', def: { kind: 'midpoint', a: id(state, 'A'), b: id(state, 'C') } });
    const middle = collinear.scene.points[collinear.scene.points.length - 1].id;
    const refused = reducer(collinear, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'incentre', refs: [id(state, 'A'), middle, id(state, 'C')] },
    });
    expect(refused.scene.points).toHaveLength(collinear.scene.points.length);
    expect(refused.message?.text).toContain('на одной прямой');
  });

  it('survives a save and a reload as the same definition, and a damaged one is refused', () => {
    const built = reducer(state, {
      type: 'add-derived-point',
      def: { kind: 'triangle-point', centre: 'orthocentre', refs: refs(['A', 'C', 'B1']) },
    });
    const written = JSON.parse(JSON.stringify(canonicalDocument(toDocumentState(built))));
    const parsed = parseDocument(written);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const defs = (points: { role: string; def: unknown }[]) => points.filter((p) => p.role === 'aux').map((p) => p.def);
    expect(defs(parsed.document.scene.points)).toEqual(defs(built.scene.points));
    const damaged = (patch: Record<string, unknown>) => {
      const copy = JSON.parse(JSON.stringify(written));
      const extra = copy.scene.points.find((item: { def?: { kind: string } }) => item.def?.kind === 'triangle-point');
      Object.assign(extra.def, patch);
      return parseDocument(copy).ok;
    };
    expect(damaged({ centre: 'nonsense' })).toBe(false);
    expect(damaged({ refs: [refs(['A', 'C', 'B1'])[0], refs(['A', 'C', 'B1'])[1]] })).toBe(false);
  });

  it('is offered from any point as three points collected, and completed by the third', () => {
    const started = multiObjectActions(objectContext(state), [point(state, 'A')]);
    const centroid = started.find((action) => action.id === 'triangle-centroid');
    expect(centroid?.effect.kind).toBe('collect');
    expect(centroid?.group).toBe('triangle');
    const done = multiObjectActions(objectContext(state), [point(state, 'A'), point(state, 'B'), point(state, 'C')]);
    // The orthocentre of a right triangle is its vertex at the right angle, which stands there already: named, not rebuilt.
    const right = done.find((candidate) => candidate.id === 'triangle-orthocentre');
    expect(right?.disabled).toBe(true);
    expect(right?.hint).toContain('совпадает с уже стоящей точкой B');
    const equilateral = multiObjectActions(objectContext(state), [point(state, 'A'), point(state, 'C'), point(state, 'B1')]);
    for (const centre of ['centroid', 'incentre', 'circumcentre', 'orthocentre']) {
      const action = equilateral.find((candidate) => candidate.id === `triangle-${centre}`);
      expect(action?.disabled, centre).toBe(false);
      expect(action?.effect.kind).toBe('dispatch');
    }
  });
});

describe('the foot of a bisector', () => {
  const state = cube();

  it('lands on the opposite side in the ratio of the adjacent sides and draws the bisector, in one undo step', () => {
    const built = reducer(state, { type: 'add-bisector-foot', at: id(state, 'A'), a: id(state, 'B'), b: id(state, 'C1') });
    expect(built.scene.points).toHaveLength(state.scene.points.length + 1);
    const foot = built.scene.points[built.scene.points.length - 1];
    expect(foot.def.kind).toBe('bisector-foot');
    const [a, b, c1] = ['A', 'B', 'C1'].map((name) => position(state, id(state, name)));
    const f = position(built, foot.id);
    const dist = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    expect(dist(f, b) / dist(f, c1)).toBeCloseTo(dist(a, b) / dist(a, c1), 9);
    expect(built.scene.segments.some((segment) => segment.id.includes(foot.id))).toBe(true);
    expect(reducer(built, { type: 'undo' }).scene).toEqual(state.scene);
  });

  it('refuses a vertex on the line of its own sides, in words', () => {
    const refused = reducer(state, { type: 'add-bisector-foot', at: id(state, 'A'), a: id(state, 'B'), b: id(state, 'A') });
    expect(refused.scene).toBe(state.scene);
    expect(refused.message?.text).toBeTruthy();
  });
});

describe('the common perpendicular of two skew lines', () => {
  const start = cube();
  // The diagonal AC of the base is not an edge: drawn, it is a line the cube does not have.
  const withDiagonal = reducer(start, { type: 'add-segment', a: id(start, 'A'), b: id(start, 'C') });

  it('draws both feet and the segment between them, in one undo step', () => {
    const built = reducer(withDiagonal, {
      type: 'add-common-perpendicular',
      first: [id(start, 'A'), id(start, 'C')],
      second: [id(start, 'B'), id(start, 'B1')],
    });
    // The foot on BB₁ is B itself; the foot on AC is the centre of the base: one new point and its segment to B.
    expect(built.scene.points).toHaveLength(withDiagonal.scene.points.length + 1);
    const centre = built.scene.points[built.scene.points.length - 1];
    expect(centre.def).toEqual({
      kind: 'common-perpendicular',
      on: [id(start, 'A'), id(start, 'C')],
      other: [id(start, 'B'), id(start, 'B1')],
    });
    const [a, c] = ['A', 'C'].map((name) => position(start, id(start, name)));
    const at = position(built, centre.id);
    for (let axis = 0; axis < 3; axis += 1) expect(at[axis]).toBeCloseTo((a[axis] + c[axis]) / 2, 9);
    expect(built.scene.segments.length).toBe(withDiagonal.scene.segments.length + 1);
    expect(reducer(built, { type: 'undo' }).scene).toEqual(withDiagonal.scene);
  });

  it('refuses parallel lines and intersecting lines in words', () => {
    const parallel = reducer(withDiagonal, {
      type: 'add-common-perpendicular',
      first: [id(start, 'A'), id(start, 'B')],
      second: [id(start, 'D'), id(start, 'C')],
    });
    expect(parallel.scene).toBe(withDiagonal.scene);
    expect(parallel.message?.text).toContain('параллельны');
    const meeting = reducer(withDiagonal, {
      type: 'add-common-perpendicular',
      first: [id(start, 'A'), id(start, 'B')],
      second: [id(start, 'A'), id(start, 'D')],
    });
    expect(meeting.message?.text).toContain('пересекаются');
  });

  it('is offered on a line and completed by a second one', () => {
    const ab: SceneObjectSelection = {
      kind: 'edge',
      key: canonicalEdgeKey(id(start, 'A'), id(start, 'B')),
      pointIds: [id(start, 'A'), id(start, 'B')],
    };
    const bb1: SceneObjectSelection = {
      kind: 'edge',
      key: canonicalEdgeKey(id(start, 'B'), id(start, 'B1')),
      pointIds: [id(start, 'B'), id(start, 'B1')],
    };
    expect(multiObjectActions(objectContext(start), [ab]).find((action) => action.id === 'common-perpendicular')?.effect.kind).toBe(
      'collect',
    );
    const second = multiObjectActions(objectContext(start), [ab, bb1]).find((action) => action.id === 'common-perpendicular');
    // AB and BB₁ meet at B: refused with the reason.
    expect(second?.disabled).toBe(true);
    expect(second?.hint).toContain('пересекаются');
  });
});

describe('the sum and the difference of vectors', () => {
  const start = cube();
  const [a, b, d, c] = ['A', 'B', 'D', 'C'].map((name) => id(start, name));
  /** AB and AD as vectors, drawn from the edges' own presentation. */
  const vectors = run(
    start,
    { type: 'set-edge-arrow', key: canonicalEdgeKey(a, b), to: b },
    { type: 'set-edge-arrow', key: canonicalEdgeKey(a, d), to: d },
  );

  it('reads the direction of a vector from its arrowhead and nothing else from a plain line', () => {
    expect(vectorEnds(vectors.scene, b, a)).toEqual([a, b]);
    expect(vectorEnds(vectors.scene, c, d)).toBeNull();
  });

  it('puts the sum AB + AD on the vertex C, which already stands there, and the difference on a new point', () => {
    const resolved = resolveScene(vectors.scene);
    const faces = facesOf(vectors);
    const sum = planVectorSum(vectors.scene, resolved, faces, [a, b], [a, d], false);
    expect(sum.ok).toBe(true);
    if (!sum.ok) return;
    // AB + AD ends at B + (D − A) = C: no new point, the arrow of the sum is the diagonal AC.
    expect(sum.scene.points).toHaveLength(vectors.scene.points.length);
    expect(sum.select).toEqual({ kind: 'point', id: c });
    const arrow = sum.scene.segments.find((segment: Segment) => segment.a === a && segment.b === c);
    expect(arrow?.arrow).toBe(true);
    // The shifted copy of AD lies along the edge BC, which now carries the arrowhead.
    expect(sum.scene.edgeStyles.some((style) => style.key === canonicalEdgeKey(b, c) && style.arrowTo === c)).toBe(true);
    const difference = planVectorSum(vectors.scene, resolved, faces, [a, b], [a, d], true);
    expect(difference.ok).toBe(true);
    if (!difference.ok) return;
    // AB − AD ends at B − (D − A): outside the cube, a new point.
    expect(difference.scene.points).toHaveLength(vectors.scene.points.length + 1);
    const tip = difference.scene.points[difference.scene.points.length - 1];
    expect(tip.def).toEqual({ kind: 'translate', point: b, a: d, b: a });
  });

  it('is offered on a vector only, and refused with the reason when the second line is not one', () => {
    const ab: SceneObjectSelection = { kind: 'edge', key: canonicalEdgeKey(a, b), pointIds: [a, b] };
    const bc: SceneObjectSelection = { kind: 'edge', key: canonicalEdgeKey(b, c), pointIds: [b, c] };
    const context = objectContext(vectors);
    expect(multiObjectActions(context, [ab]).find((action) => action.id === 'vector-sum')?.effect.kind).toBe('collect');
    // On a line that is no vector the entry stands refused, with the way to make one, instead of being absent.
    const notVector = multiObjectActions(objectContext(start), [ab]).find((action) => action.id === 'vector-sum');
    expect(notVector?.disabled).toBe(true);
    expect(notVector?.hint).toContain('вектором');
    const refused = multiObjectActions(context, [ab, bc]).find((action) => action.id === 'vector-sum');
    expect(refused?.disabled).toBe(true);
    expect(refused?.hint).toContain('стрелки');
  });

  it('does not offer the triangle group on a line', () => {
    const ab: SceneObjectSelection = { kind: 'edge', key: canonicalEdgeKey(a, b), pointIds: [a, b] };
    expect(multiObjectActions(objectContext(start), [ab]).some((action) => action.group === 'triangle')).toBe(false);
  });
});
