// @vitest-environment happy-dom
import { act, useMemo, useReducer, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { SPACE_TARGET } from '../model/types';
import { objectActions, objectMenuActions } from './objectActions';
import type { SceneController } from '../ui/ScenePanel';
import type { FigureRoute } from '../ui/figure/types';
import { createInitialState, reducer, type Action, type AppState } from './store';
import { useObjectInteraction } from './useObjectInteraction';
import { collectingAction, multiObjectActions } from './multiObjectActions';
import { updateSelections, type SceneObjectSelection } from './selection';
import { useSelectionState } from './useSelectionState';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Probe = {
  selection: ReturnType<typeof useSelectionState>;
  interaction: ReturnType<typeof useObjectInteraction>;
  columnShown: boolean[];
  dispatch: (action: Action) => void;
  state: AppState;
  route: FigureRoute;
};

let root: Root;
let host: HTMLDivElement;
let probe: Probe;

function Harness({ route = 'overview' }: { route?: FigureRoute }) {
  const [state, dispatch] = useReducer(reducer, undefined, createInitialState);
  const selection = useSelectionState(state.solved);
  const sceneController = useRef<SceneController | null>(null);
  // Memoised like the workspace's own figure: the liveness effect runs when the faces change.
  const faces = useMemo(() => computeFigure(state.scene, resolveScene(state.scene)).faces, [state.scene]);
  const interaction = useObjectInteraction({
    state,
    dispatch,
    faces,
    practice: false,
    figureRoute: route,
    selectedObjects: selection.selectedObjects,
    setSelectedObjects: selection.setSelectedObjects,
    setCollectingActionId: selection.setCollectingActionId,
    addingToSelection: selection.addingToSelection,
    setAddingToSelection: selection.setAddingToSelection,
    setHoveredObject: selection.setHoveredObject,
    setSceneHoverPointId: selection.setSceneHoverPointId,
    collecting: selection.collectingActionId
      ? collectingAction({ state, faces, projectionBase: null }, selection.collectingActionId, selection.selectedObjects)
      : null,
    actionContext: { state, faces, projectionBase: null },
    planeFieldWaiting: false,
    crossingsOn: () => undefined,
    sceneController,
    showLeftColumn: (byPress) => probe.columnShown.push(byPress),
    cancelStatementPick: () => {},
  });
  probe = { selection, interaction, dispatch, state, route, columnShown: probe?.columnShown ?? [] };
  return null;
}

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  probe = { columnShown: [] } as unknown as Probe;
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

async function mount(route: FigureRoute = 'overview'): Promise<string> {
  await act(async () => root.render(<Harness route={route} />));
  const state = createInitialState();
  return state.scene.points[0].id;
}

describe('selection and the object menu', () => {
  it('a plain pick replaces the selection and opens the column for it', async () => {
    const first = await mount();
    const second = createInitialState().scene.points[1].id;
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: first }));
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: second }));
    expect(probe.selection.selectedObjects).toEqual([{ kind: 'point', id: second }]);
    expect(probe.columnShown).toEqual([true, true]);
  });

  it('an unrevealed pick (a right click) selects without opening the column', async () => {
    const id = await mount();
    await act(async () => probe.interaction.selectObject({ kind: 'point', id }, false));
    expect(probe.selection.selectedObjects).toHaveLength(1);
    expect(probe.columnShown).toEqual([]);
  });

  it('drops a selected object when the scene no longer has it, and keeps the others', async () => {
    const [a, b] = createInitialState().scene.points;
    await mount();
    await act(async () => probe.dispatch({ type: 'add-derived-point', def: { kind: 'midpoint', a: a.id, b: b.id } }));
    const built = probe.state.scene.points.find((point) => point.def.kind === 'midpoint')!;
    await act(async () =>
      probe.selection.setSelectedObjects([
        { kind: 'point', id: a.id },
        { kind: 'point', id: built.id },
      ]),
    );
    await act(async () => probe.dispatch({ type: 'remove-point', id: built.id }));
    expect(probe.selection.selectedObjects).toEqual([{ kind: 'point', id: a.id }]);
  });

  it('a miss clears the selection, the hover and the request', async () => {
    const id = await mount();
    await act(async () => probe.interaction.selectObject({ kind: 'point', id }));
    await act(async () => probe.selection.setHoveredObject({ kind: 'point', id }));
    await act(async () => probe.interaction.clearSelectionOnMiss());
    expect(probe.selection.selectedObjects).toEqual([]);
    expect(probe.selection.hoveredObject).toBeNull();
  });

  it('a right press selects what it hit, keeps the selection when it hit a member, and the menu closes', async () => {
    const id = await mount();
    const target = { kind: 'point', id } as const;
    await act(async () => probe.interaction.openContextMenu('scene', target, null, 10, 20));
    expect(probe.selection.selectedObjects).toEqual([target]);
    expect(probe.interaction.contextMenu).toMatchObject({ selection: target, source: 'scene', x: 10, y: 20 });
    await act(async () => probe.interaction.setContextMenu(null));
    expect(probe.interaction.contextMenu).toBeNull();
  });
});

describe('«Добавить к выбору» for a hand with no Ctrl', () => {
  const pick = (id: string) => ({ kind: 'point', id }) as const;

  it('makes the next press additive, once, and forms a pair with no key held', async () => {
    const [a, b, c] = createInitialState().scene.points.map((point) => point.id);
    await mount();
    await act(async () => probe.interaction.selectObject(pick(a)));
    await act(async () => probe.selection.setAddingToSelection(true));
    await act(async () => probe.interaction.selectObject(pick(b)));
    expect(probe.selection.selectedObjects).toEqual([pick(a), pick(b)]);
    expect(probe.selection.addingToSelection).toBe(false);
    // The bit fell with the press: the next ordinary press replaces the pair again.
    await act(async () => probe.interaction.selectObject(pick(c)));
    expect(probe.selection.selectedObjects).toEqual([pick(c)]);
  });

  it('goes through the very path Ctrl takes: the same result for every kind of first object and the same toggling', async () => {
    const [a, b] = createInitialState().scene.points.map((point) => point.id);
    const firsts: SceneObjectSelection[] = [
      pick(a),
      { kind: 'segment', id: 'no-such', pointIds: [a, b] },
      { kind: 'axis', axis: 'x' },
      { kind: 'face', ids: [a, b, 'C'] },
    ];
    for (const first of firsts) {
      await mount();
      const expected = updateSelections([first], pick(b), true);
      await act(async () => probe.selection.setSelectedObjects([first]));
      await act(async () => probe.selection.setAddingToSelection(true));
      await act(async () => probe.interaction.selectObject(pick(b), false, false, false));
      expect(probe.selection.selectedObjects, first.kind).toEqual(expected);
      await act(async () => root.unmount());
      root = createRoot(host);
    }
    await mount();
    // A member pressed again leaves the set, as with Ctrl.
    await act(async () => probe.selection.setSelectedObjects([pick(a), pick(b)]));
    await act(async () => probe.selection.setAddingToSelection(true));
    await act(async () => probe.interaction.selectObject(pick(b)));
    expect(probe.selection.selectedObjects).toEqual([pick(a)]);
  });

  it('a press on nothing ends the wait and keeps the chosen objects', async () => {
    const [a] = createInitialState().scene.points.map((point) => point.id);
    await mount();
    await act(async () => probe.interaction.selectObject(pick(a)));
    await act(async () => probe.selection.setAddingToSelection(true));
    await act(async () => probe.interaction.clearSelectionOnMiss());
    expect(probe.selection.addingToSelection).toBe(false);
    expect(probe.selection.selectedObjects).toEqual([pick(a)]);
  });

  it('does not outlive the selection or a request over several objects', async () => {
    const [a] = createInitialState().scene.points.map((point) => point.id);
    await mount();
    await act(async () => probe.interaction.selectObject(pick(a)));
    await act(async () => probe.selection.setAddingToSelection(true));
    await act(async () => probe.interaction.selectObject(null));
    expect(probe.selection.addingToSelection).toBe(false);
    await act(async () => probe.interaction.selectObject(pick(a)));
    await act(async () => probe.selection.setAddingToSelection(true));
    await act(async () => probe.selection.setCollectingActionId('section-points'));
    expect(probe.selection.addingToSelection).toBe(false);
  });
});

it('catalog inspection bypasses operand collection even when cancellation is batched with the pick', async () => {
  const first = await mount();
  await act(async () => probe.interaction.selectObject({ kind: 'point', id: first }));
  const faces = computeFigure(probe.state.scene, resolveScene(probe.state.scene)).faces;
  const section = multiObjectActions({ state: probe.state, faces, projectionBase: null }, probe.selection.selectedObjects).find(
    (action) => action.id === 'section-points',
  )!;
  expect(section.effect.kind).toBe('collect');
  await act(async () => probe.interaction.startCollecting(section));
  const second = probe.state.scene.points[1].id;
  await act(async () => probe.interaction.selectObject({ kind: 'point', id: second }, false));
  const third = probe.state.scene.points[2].id;
  await act(async () => {
    probe.selection.setCollectingActionId(null);
    probe.interaction.selectObject({ kind: 'point', id: third }, false, false, false);
  });
  expect(probe.state.scene.sections).toHaveLength(0);
  expect(probe.selection.collectingActionId).toBeNull();
  expect(probe.selection.selectedObjects).toEqual([{ kind: 'point', id: third }]);
});

describe.each(['add', 'editor'] as const)('created result with retained %s route', (route) => {
  const createPoint = async () => {
    await act(async () => probe.dispatch({ type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '1', z: '1' }, reveal: true }));
    return probe.state.created!;
  };

  it('keeps a visible form in place and never replays creation when inspection returns to it', async () => {
    await mount(route);
    const point = await createPoint();
    expect(point.kind).toBe('point');
    expect(probe.selection.selectedObjects).toEqual([]);
    expect(probe.columnShown).toEqual([]);
    await act(async () => probe.interaction.selectObject(point, false, false, false));
    expect(probe.selection.selectedObjects).toEqual([point]);
    await act(async () => probe.interaction.selectObject(null));
    expect(probe.selection.selectedObjects).toEqual([]);
    expect(probe.state.created).toBe(point);
    expect(probe.route).toBe(route);
    expect(probe.columnShown).toEqual([]);
  });

  it('selects a contextual construction result from its visible inspector and keeps the retained return route', async () => {
    await mount(route);
    const point = await createPoint();
    await act(async () => probe.interaction.selectObject(point, false, false, false));
    const faces = computeFigure(probe.state.scene, resolveScene(probe.state.scene)).faces;
    const section = multiObjectActions({ state: probe.state, faces, projectionBase: null }, probe.selection.selectedObjects).find(
      (action) => action.id === 'section-points',
    )!;
    expect(section.effect.kind).toBe('collect');
    await act(async () => probe.interaction.startCollecting(section));
    await act(async () => probe.interaction.nameCollectedObject({ kind: 'point', id: 'A' }));
    expect(probe.selection.selectedObjects).toHaveLength(2);
    await act(async () => probe.interaction.nameCollectedObject({ kind: 'point', id: 'B' }));
    expect(probe.state.scene.sections).toHaveLength(1);
    expect(probe.state.scene.sections[0].plane).toEqual(['M', 'A', 'B']);
    expect(probe.selection.selectedObjects).toEqual([{ kind: 'section', id: probe.state.scene.sections[0].id }]);
    expect(probe.selection.collectingActionId).toBeNull();
    expect(probe.columnShown).toEqual([true]);
    expect(probe.route).toBe(route);
    await act(async () => probe.interaction.selectObject(null));
    expect(probe.selection.selectedObjects).toEqual([]);
    expect(probe.route).toBe(route);
  });
});

describe('the diagonal of a box collected from one point', () => {
  const idByName = (name: string): string => probe.state.scene.points.find((point) => point.name === name)!.id;
  const start = async (second: [string, string, string]): Promise<void> => {
    await mount();
    await act(async () => {
      probe.dispatch({ type: 'set-template', id: 'coordinate-system' });
      probe.dispatch({ type: 'add-derived-point', def: { kind: 'coords', x: '1', y: '2', z: '3' }, name: 'A' });
      probe.dispatch({ type: 'add-derived-point', def: { kind: 'coords', x: second[0], y: second[1], z: second[2] }, name: 'B' });
      probe.dispatch({ type: 'add-derived-point', def: { kind: 'coords', x: '5', y: '7', z: '9' }, name: 'C' });
    });
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: idByName('A') }));
    const faces = computeFigure(probe.state.scene, resolveScene(probe.state.scene)).faces;
    const box = multiObjectActions({ state: probe.state, faces, projectionBase: null }, probe.selection.selectedObjects).find(
      (action) => action.id === 'coordinate-box-diagonal',
    )!;
    expect(box.effect.kind).toBe('collect');
    await act(async () => probe.interaction.startCollecting(box));
  };

  it('refuses a second end that makes the segment parallel to an axis, says why, and keeps collecting', async () => {
    await start(['4', '2', '3']);
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: idByName('B') }));
    expect(probe.state.message?.text).toBe('Отрезок AB параллелен оси Ox: параллелепипеда нет');
    expect(probe.selection.collectingActionId).toBe('coordinate-box-diagonal');
    expect(probe.selection.selectedObjects).toEqual([{ kind: 'point', id: idByName('A') }]);
    // Another end is still welcome and finishes the construction.
    const before = probe.state.scene.points.length;
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: idByName('C') }));
    expect(probe.selection.collectingActionId).toBeNull();
    expect(probe.state.scene.points.length).toBeGreaterThan(before);
  });

  it('still finishes with a second end that spans a rectangle or a box', async () => {
    await start(['4', '6', '3']);
    await act(async () => probe.interaction.selectObject({ kind: 'point', id: idByName('B') }));
    expect(probe.selection.collectingActionId).toBeNull();
    expect(probe.state.message?.text).toContain('Построен прямоугольник с диагональю AB');
  });
});

describe.each(['face', 'plane'] as const)('face intersection started at the %s', (start) => {
  it('uses the inspector action in the menu and stays open after a miss', async () => {
    await mount();
    await act(async () => {
      probe.dispatch({ type: 'set-template', id: 'cube' });
      probe.dispatch({ type: 'add-derived-point', name: 'M', def: { kind: 'midpoint', a: 'A', b: 'A1' } });
      probe.dispatch({
        type: 'add-section',
        plane: { refs: ['M'], form: 'axis-perpendicular-z' },
        target: SPACE_TARGET,
      });
      probe.dispatch({ type: 'add-derived-point', name: 'P', def: { kind: 'coords', x: '0', y: '0', z: '100' } });
      probe.dispatch({
        type: 'add-section',
        plane: { refs: ['P'], form: 'axis-perpendicular-z' },
        target: SPACE_TARGET,
      });
    });
    const { state } = probe;
    const faces = computeFigure(state.scene, resolveScene(state.scene)).faces;
    const context = { state, faces, projectionBase: null };
    const level = { kind: 'section', id: state.scene.sections[0].id } as const;
    const highPlane = { kind: 'section', id: state.scene.sections[1].id } as const;
    const bottom = { kind: 'face', ids: faces.find(({ ids }) => ids.includes('A') && ids.includes('C'))!.ids } as const;
    const side = { kind: 'face', ids: faces.find(({ ids }) => ids.includes('A') && ids.includes('B1'))!.ids } as const;
    const [anchor, miss, hit] = start === 'plane' ? [level, bottom, side] : [side, highPlane, level];
    const action = objectMenuActions(context, anchor).find(({ id }) => id === 'face-plane-trace');
    expect(action).toEqual(objectActions(context, anchor).find(({ id }) => id === 'face-plane-trace'));
    if (!action) throw new Error('Missing face intersection in the object menu');

    await act(async () => probe.interaction.openContextMenu('scene', anchor, null, 10, 20));
    await act(async () => probe.interaction.runMenuAction(action));
    expect(probe.interaction.contextMenu).toBeNull();
    await act(async () => probe.interaction.selectObject(miss));
    expect(probe.state.message?.text).toMatch(/нет общих точек|no points in common/);
    expect(probe.selection.selectedObjects).toEqual([anchor]);
    expect(probe.selection.collectingActionId).toBe(action.id);
    expect(probe.state.scene).toBe(state.scene);

    await act(async () => probe.interaction.selectObject(hit));
    expect(probe.selection.collectingActionId).toBeNull();
    expect(probe.state.scene.segments).toHaveLength(1);
    expect(probe.state.scene.points).toHaveLength(state.scene.points.length + 1);
    const [segment] = probe.state.scene.segments;
    expect([segment.a, segment.b]).toContain('M');
  });
});
