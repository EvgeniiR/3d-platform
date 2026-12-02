import { describe, expect, it } from 'vitest';
import { resolveScene } from '../model/resolveScene';
import { segmentId } from '../model/sceneObjects';
import { run, objectContext } from '../test/storeHarness';
import { idOf, lesson } from './coordinateBox.testSupport';
import { frameActions } from './coordinateActions';
import { planRadiusVector } from './coordinateConstructions';
import { computeFigure } from '../model/figure';
import { createInitialState, type AppState } from './store';

const press = (state: AppState, name = 'M', unitVectors = true) =>
  run(state, { type: 'decompose-radius-vector', point: idOf(state, name), ...(unitVectors ? { unitVectors: true as const } : {}) });

const endsOf = (state: AppState, segment: AppState['scene']['segments'][number]) => {
  const nameOf = (id: string) => state.scene.points.find((point) => point.id === id)!.name;
  return `${nameOf(segment.a)}${nameOf(segment.b)}`;
};

describe('the decomposition of the radius vector', () => {
  it('draws O→Mx→Mxy→M and OM as vectors in the direction of travel, none dashed', () => {
    const state = press(lesson([['M', ['3', '4', '5']]]));
    const vectors = state.scene.segments;
    expect(vectors.map((segment) => endsOf(state, segment)).sort()).toEqual(['M1M4', 'M4M', 'OM', 'OM1'].sort());
    expect(vectors.every((segment) => segment.arrow === true && segment.dashed === undefined)).toBe(true);
    // The names say what each is: O → M₁ (on Ox) → M₄ (in Oxy) → M, and OM.
    expect(state.scene.points.map((point) => point.name)).toEqual(['M', 'O', 'M1', 'M4']);
    expect(state.message?.text).toContain('OM');
  });

  it('builds on the points of the box when it stands, and turns its dashed edges into vectors without a twin', () => {
    const m = lesson([['M', ['3', '4', '5']]]);
    const withBox = run(m, { type: 'complete-coordinate-box', box: { kind: 'point', point: idOf(m, 'M') } });
    const after = press(withBox);
    expect(after.scene.points).toHaveLength(withBox.scene.points.length);
    expect(after.scene.segments).toHaveLength(withBox.scene.segments.length + 1);
    const arrows = after.scene.segments.filter((segment) => segment.arrow);
    expect(arrows).toHaveLength(4);
    expect(arrows.some((segment) => segment.dashed)).toBe(false);
    expect(after.scene.segments.filter((segment) => !segment.arrow).every((segment) => segment.dashed === true)).toBe(true);
  });

  it('turns a segment stored backwards the right way round and keeps its look', () => {
    const start = lesson([
      ['M', ['3', '0', '0']],
      ['N', ['1', '0', '0']],
    ]);
    // M is on Ox: the decomposition is the vector OM only. Draw it backwards first, with a colour.
    const origin = run(start, { type: 'add-derived-point', def: { kind: 'origin' }, name: 'O' });
    const backwards = run(
      origin,
      { type: 'add-segment', a: idOf(origin, 'M'), b: idOf(origin, 'O') },
      { type: 'set-segment-color', id: segmentId(idOf(origin, 'M'), idOf(origin, 'O')), color: 'red' },
    );
    const after = press(backwards);
    const om = after.scene.segments.find((segment) => segment.id === segmentId(idOf(after, 'M'), idOf(after, 'O')))!;
    expect(om).toMatchObject({ a: idOf(after, 'O'), b: idOf(after, 'M'), arrow: true, color: 'red' });
  });

  it('is the single vector OM for M on an axis and says so', () => {
    const state = press(lesson([['M', ['0', '0', '-2']]]));
    expect(state.scene.segments).toHaveLength(1);
    expect(state.scene.segments[0]).toMatchObject({ arrow: true });
    expect(state.message?.text).toContain('лежит на оси');
  });

  it('skips the leg of no length for M in a coordinate plane', () => {
    const state = press(lesson([['M', ['3', '4', '0']]]));
    expect(state.scene.segments).toHaveLength(3);
  });

  it('says the sides of the rectangle when M lies in a coordinate plane, and the edges of the box otherwise', () => {
    for (const plane of [
      ['3', '4', '0'],
      ['0', '4', '5'],
      ['3', '0', '5'],
    ] as const) {
      expect(press(lesson([['M', plane]])).message?.text, plane.join()).toContain('вдоль сторон прямоугольника');
    }
    expect(press(lesson([['M', ['3', '4', '5']]])).message?.text).toContain('вдоль рёбер параллелепипеда');
  });

  it('names the corner of a point in a plane by its axis projection, as the box does: M(0; 3; 4) gives OM₂, M₂M', () => {
    const state = press(lesson([['M', ['0', '3', '4']]]));
    expect(state.message?.text).toContain('Радиус-вектор OM разложен вдоль сторон прямоугольника: OM₂, M₂M');
    const corner = state.scene.points.find((point) => point.name === 'M2')!;
    expect(corner.def).toEqual({ kind: 'foot-line', point: idOf(state, 'M'), axis: 'y' });
    expect(state.scene.points.some((point) => point.def.kind === 'foot-plane')).toBe(false);
  });

  it('is refused for the origin', () => {
    const before = lesson([['M', ['0', '0', '0']]]);
    const plan = planRadiusVector(
      before.scene,
      resolveScene(before.scene),
      computeFigure(before.scene, resolveScene(before.scene)).faces,
      idOf(before, 'M'),
    );
    expect(plan).toEqual({ ok: false, reason: 'Точка совпадает с началом координат' });
  });

  it('is one undo step for the scene and leaves the view switch on: preparation', () => {
    const before = lesson([['M', ['3', '4', '5']]]);
    expect(before.presentation.flags.unitVectors).toBe(false);
    const after = press(before);
    expect(after.presentation.flags.unitVectors).toBe(true);
    expect(after.message?.text).toContain('i, j, k');
    const undone = run(after, { type: 'undo' });
    expect(undone.scene).toBe(before.scene);
    expect(undone.presentation.flags.unitVectors).toBe(true);
  });

  it('shows i, j, k only where they can be drawn: axes on and a numeric scale', () => {
    const base = lesson([['M', ['3', '4', '5']]]);
    const noAxes = press(run(base, { type: 'set-flag', key: 'axes', value: false }));
    expect(noAxes.presentation.flags.unitVectors).toBe(false);
    const symbolic = press(run(base, { type: 'set-scale', scale: { kind: 'symbol', symbol: 'a' } }));
    expect(symbolic.presentation.flags.unitVectors).toBe(false);
    expect(press(base, 'M', false).presentation.flags.unitVectors).toBe(false);
  });

  it('is done the second time: the entry is disabled and says so, and nothing changes', () => {
    const after = press(lesson([['M', ['3', '4', '5']]]));
    const entry = frameActions(objectContext(after), idOf(after, 'M')).find((action) => action.id === 'radius-vector')!;
    expect(entry.disabled).toBe(true);
    expect(entry.hint).toBe('Радиус-вектор уже разложен');
    expect(entry.label).toBe('Разложить радиус-вектор OM');
    expect(press(after).scene).toBe(after.scene);
  });

  it('is offered second in the coordinate group, with the dispatch that asks for i, j, k', () => {
    const state = lesson([['M', ['3', '4', '5']]]);
    const entries = frameActions(objectContext(state), idOf(state, 'M'));
    expect(entries.slice(0, 2).map((entry) => entry.id)).toEqual(['coordinate-box', 'radius-vector']);
    expect(entries[1].effect).toEqual({
      kind: 'dispatch',
      actions: [{ type: 'decompose-radius-vector', point: idOf(state, 'M'), unitVectors: true }],
    });
  });

  it('keeps the cube: a leg along a figure edge gets the arrow on the edge, not a segment', () => {
    const cube = run(createInitialState(), { type: 'add-derived-point', def: { kind: 'coords', x: '4', y: '4', z: '9' }, name: 'M' });
    const after = press(cube);
    const a = idOf(after, 'A');
    const b = idOf(after, 'B');
    const key = [a, b].sort().join('|');
    expect(after.scene.edgeStyles.find((style) => style.key === key)?.arrowTo).toBe(b);
  });
});
