import { describe, expect, it } from 'vitest';
import { computeFigure, faceBoundaryEdges } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { canonicalEdgeKey } from '../model/sceneObjects';
import type { ScenePoint } from '../model/types';
import { continueLineActions, pointOffFace, unreachedLinePhrase, unreachedLines } from './lineReach';
import { createInitialState, reducer, type AppState } from './store';
import { run } from '../test/storeHarness';

function idOf(state: AppState, name: string): string {
  const point = state.scene.points.find((candidate) => candidate.name === name);
  if (!point) throw new Error(`No point named ${name}`);
  return point.id;
}

function edgesOf(state: AppState): ReadonlySet<string> {
  const geometry = computeFigure(state.scene, resolveScene(state.scene));
  return new Set(faceBoundaryEdges(geometry.faces).map(([a, b]) => canonicalEdgeKey(a, b)));
}

function lastPoint(state: AppState): ScenePoint {
  const point = state.scene.points.at(-1);
  if (!point) throw new Error('The scene has no points');
  return point;
}

function ask(state: AppState, point = lastPoint(state)) {
  return unreachedLines(state.scene, edgesOf(state), resolveScene(state.scene), point);
}

/**
 * What the drawing reaches, and what it does not.
 *
 * The state under test is one the platform makes by itself: a point built beyond the end
 * of a line, and then the line's continuation taken away — by «Убрать продолжение», or by
 * the arrow, which removes it because a vector ends at its arrowhead.
 */
describe('a point beyond the ends of a line', () => {
  const cube = createInitialState();

  /** A drawn line AC, continued past both ends, with a point standing beyond C. */
  function beyondC(): AppState {
    const a = idOf(cube, 'A');
    const c = idOf(cube, 'C');
    const withLine = run(cube, { type: 'add-segment', a, b: c });
    const segment = withLine.scene.segments.find((item) => item.kind === 'drawn');
    if (!segment) throw new Error('The segment was not drawn');
    return run(
      withLine,
      { type: 'toggle-segment-extend', id: segment.id },
      { type: 'add-derived-point', def: { kind: 'on-line', a, b: c, t: '5/4' } },
    );
  }

  it('says nothing while the line is continued to it', () => {
    expect(ask(beyondC())).toEqual([]);
  });

  it('says nothing about a point between the ends', () => {
    const a = idOf(cube, 'A');
    const c = idOf(cube, 'C');
    const state = run(cube, { type: 'add-derived-point', def: { kind: 'on-line', a, b: c, t: '1/4' } });
    expect(ask(state)).toEqual([]);
  });

  it('names the line once the continuation is taken away', () => {
    const state = beyondC();
    const segment = state.scene.segments.find((item) => item.kind === 'drawn');
    const shortened = run(state, { type: 'toggle-segment-extend', id: segment?.id as string });

    const [line, ...rest] = ask(shortened, lastPoint(shortened));
    expect(rest).toEqual([]);
    expect(unreachedLinePhrase(shortened.scene, line)).toBe('отрезка AC');
  });

  it('names it after the arrow removes the continuation, in the vector’s own word', () => {
    const state = beyondC();
    const segment = state.scene.segments.find((item) => item.kind === 'drawn');
    const vector = run(state, { type: 'toggle-segment-arrow', id: segment?.id as string });

    const [line] = ask(vector, lastPoint(vector));
    expect(unreachedLinePhrase(vector.scene, line)).toBe('вектора AC');
  });

  it('calls a continued edge’s own line by the word the edge carries', () => {
    const a = idOf(cube, 'A');
    const b = idOf(cube, 'B');
    const key = canonicalEdgeKey(a, b);
    const beyond = run(cube, { type: 'toggle-edge-extend', key }, { type: 'add-derived-point', def: { kind: 'on-line', a, b, t: '3/2' } });
    expect(ask(beyond)).toEqual([]);

    const plain = run(beyond, { type: 'toggle-edge-extend', key });
    const [line] = ask(plain, lastPoint(plain));
    expect(unreachedLinePhrase(plain.scene, line)).toBe('ребра AB');
  });

  it('reports both lines of a crossing neither of them reaches', () => {
    const a = idOf(cube, 'A');
    const b = idOf(cube, 'B');
    const c = idOf(cube, 'C');
    const d = idOf(cube, 'D');
    // The lines DM (M being the midpoint of AB) and BC meet beyond both segments: outside
    // the square of the base, which is exactly where the trace method sends the teacher.
    // No line DM is drawn at all, and the word for it is the one the platform gives every
    // line it does not draw.
    const withMiddle = run(cube, { type: 'add-derived-point', def: { kind: 'midpoint', a, b } });
    const middle = lastPoint(withMiddle).id;
    const state = run(withMiddle, {
      type: 'add-derived-point',
      def: { kind: 'cross-lines', a: d, b: middle, c: b, d: c },
    });

    const lines = ask(state, lastPoint(state));
    expect(lines).toHaveLength(2);
    expect(lines.map((line) => unreachedLinePhrase(state.scene, line))).toEqual(['отрезка DM', 'ребра BC']);
  });
});

/** A line «through A, parallel to BC» is not drawn, so it has no ends the point could pass. */
describe('a point on a line given by a direction', () => {
  const cube = createInitialState();

  it('names no line for a projection along a direction', () => {
    const id = (name: string) => idOf(cube, name);
    const state = run(cube, {
      type: 'add-derived-point',
      def: { kind: 'cross-plane', a: id('A'), along: [id('B'), id('C1')], refs: [id('A1'), id('B1'), id('C1')] },
    });
    expect(ask(state)).toEqual([]);
  });

  it('names only the drawn second line of a crossing', () => {
    const id = (name: string) => idOf(cube, name);
    const state = run(cube, {
      type: 'add-derived-point',
      def: { kind: 'cross-lines', a: id('A'), along: [id('B'), id('C1')], c: id('D'), d: id('D1') },
    });
    for (const line of ask(state)) expect([line.a, line.b].sort()).toEqual([id('D'), id('D1')].sort());
  });
});

describe('a point that has gone past the edge of its face', () => {
  function withFacePoint(u: string, v: string) {
    const initial = createInitialState();
    const face = computeFigure(initial.scene, resolveScene(initial.scene)).faces[0];
    const state = reducer(initial, { type: 'add-derived-point', def: { kind: 'on-face', refs: [...face.ids], u, v } });
    return { state, point: lastPoint(state) };
  }

  it('is off the face exactly when its shares leave the polygon', () => {
    for (const [u, v, off] of [
      ['1/2', '1/2', false],
      ['0', '1', false],
      ['2', '1/2', true],
      ['1/2', '-1/2', true],
    ] as const) {
      const { state, point } = withFacePoint(u, v);
      expect(pointOffFace(point.def, resolveScene(state.scene)), `${u}, ${v}`).toBe(off);
    }
  });

  it('is never off the face for a definition that is not on a face or not yet a number', () => {
    const { state, point } = withFacePoint('1/2', '1/2');
    const resolved = resolveScene(state.scene);
    expect(pointOffFace({ kind: 'coords', x: '0', y: '0', z: '0' }, resolved)).toBe(false);
    expect(pointOffFace({ ...point.def, u: 'not a number' } as typeof point.def, resolved)).toBe(false);
  });
});

describe('the button that continues the line a warning speaks of', () => {
  const cube = createInitialState();

  it('leaves the point reached whether the line is a drawn segment, an edge or no line at all', () => {
    const a = idOf(cube, 'A');
    const c = idOf(cube, 'C');
    const b = idOf(cube, 'B');
    const withPoint = (state: AppState, from: string, to: string) =>
      run(state, { type: 'add-derived-point', def: { kind: 'on-line', a: from, b: to, t: '5/4' } });
    const press = (state: AppState) => {
      const [line] = ask(state);
      expect(line).toBeDefined();
      return run(state, ...continueLineActions(state.scene, edgesOf(state), line));
    };
    // No line stands on AC: pressing draws it, continued.
    const bare = withPoint(cube, a, c);
    expect(ask(press(bare))).toEqual([]);
    // A drawn segment that is not continued.
    const drawn = withPoint(run(cube, { type: 'add-segment', a, b: c }), a, c);
    expect(ask(drawn)).toHaveLength(1);
    expect(ask(press(drawn))).toEqual([]);
    // An edge of the cube whose dashes were never turned on.
    const edge = withPoint(cube, a, b);
    expect(ask(edge)).toHaveLength(1);
    expect(ask(press(edge))).toEqual([]);
  });
});
