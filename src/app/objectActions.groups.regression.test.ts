import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { canonicalEdgeKey } from '../model/sceneObjects';
import { resolveScene } from '../model/resolveScene';
import { LIBRARY } from '../tasks/library';
import { actionGroup, objectActions, type ActionGroup, type ObjectAction } from './objectActions';
import type { SceneObjectSelection } from './selection';
import { createInitialState, reducer, type Action, type AppState } from './store';

const GROUPS: readonly ActionGroup[] = [
  'construct',
  'points',
  'coordinates',
  'lines',
  'triangle',
  'marks',
  'sections',
  'planes',
  'bodies',
  'view',
  'find',
  'appearance',
  'remove',
];

/** Every object of the state the inspector can be opened on. */
function selectionsOf(state: AppState): { selection: SceneObjectSelection; faces: ReturnType<typeof computeFigure>['faces'] }[] {
  const { scene } = state;
  const faces = computeFigure(scene, resolveScene(scene)).faces;
  const edges = new Map<string, [string, string]>();
  for (const face of faces) {
    face.ids.forEach((a, index) => {
      const b = face.ids[(index + 1) % face.ids.length];
      edges.set(canonicalEdgeKey(a, b), [a, b]);
    });
  }
  const selections: SceneObjectSelection[] = [
    ...scene.points.map((point): SceneObjectSelection => ({ kind: 'point', id: point.id })),
    ...scene.segments.map((segment): SceneObjectSelection => ({ kind: 'segment', id: segment.id, pointIds: [segment.a, segment.b] })),
    ...[...edges].map(([key, pointIds]): SceneObjectSelection => ({ kind: 'edge', key, pointIds })),
    ...faces.map((face): SceneObjectSelection => ({ kind: 'face', ids: [...face.ids] })),
    ...scene.circles.map((circle): SceneObjectSelection => ({ kind: 'circle', id: circle.id })),
    ...scene.polyhedra.map((polyhedron): SceneObjectSelection => ({ kind: 'polyhedron', id: polyhedron.id })),
    ...scene.sections.map((section): SceneObjectSelection => ({ kind: 'section', id: section.id })),
    ...scene.bodies.map((body): SceneObjectSelection => ({ kind: 'body', id: body.id })),
  ];
  return selections.map((selection) => ({ selection, faces }));
}

const dispatchedKinds = (action: ObjectAction): string[] =>
  action.effect.kind === 'dispatch' ? action.effect.actions.map((item: Action) => item.type) : [];

/** The scenes of every library task, plus one that has a section, a polyhedron, a drawn line and a vector. */
function statesUnderTest(): { name: string; state: AppState }[] {
  const states = LIBRARY.map((task) => ({ name: task.title, state: reducer(createInitialState(), { type: 'load-library-task', task }) }));
  const cube = createInitialState();
  const ids = cube.scene.points.filter((point) => point.role === 'vertex').map((point) => point.id);
  let built = reducer(cube, { type: 'add-segment', a: ids[0], b: ids[2] });
  built = reducer(built, { type: 'add-section', plane: { refs: [ids[0], ids[2], ids[5]] } });
  built = reducer(built, { type: 'add-polyhedron', refs: [ids[0], ids[1], ids[2], ids[4]] });
  built = reducer(built, { type: 'add-derived-point', def: { kind: 'midpoint', a: ids[1], b: ids[6] } });
  const drawn = built.scene.segments.find((segment) => segment.kind === 'drawn');
  if (drawn) built = reducer(built, { type: 'toggle-segment-arrow', id: drawn.id });
  states.push({ name: 'built scene', state: built });
  return states;
}

describe('the inspector groups every action of every object', () => {
  const states = statesUnderTest();

  it('gives each action exactly one known group, by the rules the inspector draws by', () => {
    const seen = new Set<ActionGroup>();
    for (const { name, state } of states) {
      for (const { selection, faces } of selectionsOf(state)) {
        const actions = objectActions({ state, faces, sceneShown: true }, selection);
        for (const action of actions) {
          const group = actionGroup(action);
          seen.add(group);
          const where = `${name}: ${selection.kind} ${action.id}`;
          expect(GROUPS, where).toContain(group);
          // Removals remain separate; multi-object requests have a mathematical category.
          expect(group === 'remove', `${where}: remove ⇔ danger`).toBe(Boolean(action.danger));
          if (action.several)
            expect(['points', 'coordinates', 'lines', 'triangle', 'marks', 'planes', 'sections', 'bodies', 'find'], where).toContain(group);
          // «Find» is every action that replaces the task with a question about this object.
          const asksTask =
            dispatchedKinds(action).some((type) => type.startsWith('set-task-')) ||
            ['task-angle-lines', 'task-distance-point-plane'].includes(action.id);
          expect(group === 'find', `${where}: find ⇔ asks a task`).toBe(asksTask && !action.danger);
        }
      }
    }
    // The sweep proves something only if the scenes reach every section of the inspector.
    expect([...seen].sort()).toEqual([...GROUPS].sort());
  });

  it('leaves the list itself, which the context menu reads, in one order with unique ids', () => {
    for (const { name, state } of states) {
      for (const { selection, faces } of selectionsOf(state)) {
        const ids = objectActions({ state, faces, sceneShown: true }, selection).map((action) => action.id);
        expect(new Set(ids).size, `${name}: ${selection.kind}`).toBe(ids.length);
        // Removals stay last, as before the grouping existed.
        const actions = objectActions({ state, faces, sceneShown: true }, selection);
        const firstRemoval = actions.findIndex((action) => action.danger);
        if (firstRemoval >= 0)
          expect(
            actions.slice(firstRemoval).every((action) => action.danger),
            `${name}: ${selection.kind} removals last`,
          ).toBe(true);
      }
    }
  });
});
