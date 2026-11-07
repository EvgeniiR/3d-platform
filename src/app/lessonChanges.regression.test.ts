import { describe, expect, it } from 'vitest';
import { vApprox } from '../math/vec3';
import { isDraggable } from '../model/drag';
import { resolveScene } from '../model/resolveScene';
import type { PointDef, Scene } from '../model/types';
import { LIBRARY } from '../tasks/library';
import type { DraftSnapshot } from './history';
import { describeLessonChanges, lessonChangesInline, lessonChangesText, sameLessonDocument, type LessonChanges } from './lessonChanges';
import { statementTextNode } from './document';
import type { Action, AppState } from './store';
import { onBoard, run } from './walkthrough.testSupport';

/**
 * The words the card says what changed with are checked over the whole library: each kind of
 * edit lands in its own category and in no other, and the same drawing says nothing.
 */

function snap(state: AppState): DraftSnapshot {
  return {
    scene: state.scene,
    taskKind: state.taskKind,
    slots: state.slots,
    statement: state.statement,
    scale: state.scale,
    figureEdited: state.figureEdited,
    classVariants: state.classVariants,
  };
}

function boards(): { id: string; state: AppState }[] {
  return LIBRARY.map((task) => ({ id: task.id, state: onBoard(task) })).filter(({ state }) => state.scene.points.length > 0);
}

const NONE: LessonChanges = { added: [], removed: [], moved: [], changed: [], restyled: [], problem: [] };

/** Only these categories hold anything. */
function only(changes: LessonChanges | null, ...filled: (keyof LessonChanges)[]): void {
  expect(changes).not.toBeNull();
  for (const key of Object.keys(NONE) as (keyof LessonChanges)[]) {
    expect(changes![key].length > 0, key).toBe(filled.includes(key));
  }
}

function valuesMoved(def: PointDef): PointDef | null {
  switch (def.kind) {
    case 'coords':
      return { ...def, x: `${def.x}+1` };
    case 'ratio':
      return { ...def, m: `${def.m}+1` };
    case 'on-line':
      return { ...def, t: `${def.t}+1` };
    case 'on-face':
      return { ...def, u: `${def.u}/2` };
    default:
      return null;
  }
}

describe('describing what differs from the start of the walkthrough', () => {
  it('says nothing about the same drawing, a new title or a set of class variants', () => {
    for (const { id, state } of boards()) {
      expect(describeLessonChanges(snap(state), snap(state)), id).toBeNull();
      const titled = run(state, { type: 'set-scene-title', title: 'Другое имя' });
      expect(sameLessonDocument(snap(state), snap(titled)), id).toBe(true);
      expect(describeLessonChanges(snap(state), snap(titled)), id).toBeNull();
      expect(describeLessonChanges(snap(state), { ...snap(state), classVariants: undefined }), id).toBeNull();
    }
  });

  it('names every built object that was removed, and nothing as added', () => {
    let removed = 0;
    for (const { id, state } of boards()) {
      const scene = state.scene;
      const removals: Action[] = [
        ...scene.points.filter((point) => point.role === 'aux').map((point): Action => ({ type: 'remove-point', id: point.id })),
        ...scene.segments
          .filter((segment) => segment.kind === 'drawn')
          .map((segment): Action => ({ type: 'remove-segment', id: segment.id })),
        ...scene.circles.map((circle): Action => ({ type: 'remove-circle', id: circle.id })),
        ...scene.polyhedra.map((polyhedron): Action => ({ type: 'remove-polyhedron', id: polyhedron.id })),
        ...scene.sections.map((section): Action => ({ type: 'remove-section', id: section.id })),
        ...scene.bodies.map((body): Action => ({ type: 'remove-body', id: body.id })),
      ];
      for (const action of removals) {
        const after = run(state, action);
        if (after.scene === scene) continue;
        removed += 1;
        const changes = describeLessonChanges(snap(state), snap(after));
        expect(changes, `${id}: ${action.type}`).not.toBeNull();
        expect(changes!.removed.length, `${id}: ${action.type}`).toBeGreaterThan(0);
        expect(changes!.added, `${id}: ${action.type}`).toEqual([]);
        // The other way round, the same objects are what was added.
        const undone = describeLessonChanges(snap(after), snap(state));
        expect(undone!.added.sort(), `${id}: ${action.type} undone`).toEqual(changes!.removed.sort());
      }
    }
    expect(removed).toBeGreaterThan(100);
  });

  it('calls a point carried along what it is attached to moved, and nothing else', () => {
    let moved = 0;
    for (const { id, state } of boards()) {
      for (const point of state.scene.points.filter((one) => one.role === 'aux')) {
        const def = valuesMoved(point.def);
        if (!def) continue;
        const scene: Scene = { ...state.scene, points: state.scene.points.map((one) => (one.id === point.id ? { ...one, def } : one)) };
        const changes = describeLessonChanges(snap(state), { ...snap(state), scene });
        only(changes, 'moved');
        expect(changes!.moved, id).toHaveLength(1);
        moved += 1;
      }
    }
    expect(moved).toBeGreaterThan(30);
  });

  it('describes a dragged point by its snapped step: moved for a construction, the figure for a vertex', () => {
    let dragged = 0;
    for (const { id, state } of boards()) {
      for (const point of state.scene.points) {
        if (!isDraggable(point.def)) continue;
        const origin = resolveScene(state.scene).byId.get(point.id)?.position;
        if (!origin) continue;
        const at = vApprox(origin);
        const started = run(state, { type: 'drag-start', id: point.id });
        const ended = run(started, { type: 'drag-move', id: point.id, at: [at[0] + 0.5, at[1] + 0.25, at[2] + 0.5] }, { type: 'drag-end' });
        if (ended.scene === state.scene) continue;
        dragged += 1;
        const changes = describeLessonChanges(snap(state), snap(ended));
        if (point.role === 'vertex') {
          // A template's vertices are its dimensions; vertices typed by hand are points like any other.
          if (state.scene.template) {
            expect(changes!.moved, `${id}: ${point.name}`).toEqual([]);
            expect(changes!.changed, `${id}: ${point.name}`).toEqual(['размеры фигуры']);
          } else {
            expect(changes!.moved, `${id}: ${point.name}`).toContain(`вершина ${point.name}`);
          }
          expect(changes!.removed.concat(changes!.added), `${id}: ${point.name}`).toEqual([]);
        } else {
          // A moved library premise can also replace product wording so the condition stays true.
          expect(changes!.problem, `${id}: ${point.name}`).toEqual(ended.statement === state.statement ? [] : ['условие']);
          expect(changes!.added.concat(changes!.removed, changes!.restyled), `${id}: ${point.name}`).toEqual([]);
        }
      }
    }
    expect(dragged).toBeGreaterThan(50);
  });

  it('calls a colour, a weight or a hidden construction restyled, and nothing else', () => {
    let restyled = 0;
    for (const { state } of boards()) {
      const bold = state.scene.segments.find((segment) => segment.kind === 'drawn');
      const hidden = state.scene.points.find((point) => point.role === 'aux');
      const edit: Action[] = [
        ...(bold ? [{ type: 'toggle-segment-bold', id: bold.id } satisfies Action] : []),
        ...(hidden ? [{ type: 'set-object-hidden', object: { kind: 'point', id: hidden.id }, hidden: true } satisfies Action] : []),
        { type: 'set-edge-color', key: 'A|B', color: 'red' },
      ];
      for (const action of edit) {
        const after = run(state, action);
        if (after.scene === state.scene) continue;
        restyled += 1;
        only(describeLessonChanges(snap(state), snap(after)), 'restyled');
      }
    }
    expect(restyled).toBeGreaterThan(50);
  });

  it('puts the task, its data, the statement and the unit among the problem', () => {
    let seen = 0;
    for (const { id, state } of boards()) {
      const slot = Object.keys(state.slots).find((key) => Array.isArray(state.slots[key]) && (state.slots[key] as string[]).length > 0);
      if (slot) {
        const after = run(state, { type: 'slot-remove-point', key: slot, index: 0 });
        only(describeLessonChanges(snap(state), snap(after)), 'problem');
        expect(describeLessonChanges(snap(state), snap(after))!.problem, id).toEqual(
          after.statement === state.statement ? ['данные задачи'] : ['данные задачи', 'условие'],
        );
        seen += 1;
      }
      if (state.statement.mode === 'scene') {
        const after = run(state, { type: 'set-scene-statement', nodes: [...state.statement.nodes, statementTextNode(' Дополнено.')] });
        only(describeLessonChanges(snap(state), snap(after)), 'problem');
        expect(describeLessonChanges(snap(state), snap(after))!.problem, id).toEqual(['условие']);
      }
      const rescaled = run(state, { type: 'set-scale', scale: { kind: 'unit', unit: 'cm' } as AppState['scale'] });
      if (rescaled.scale !== state.scale)
        expect(describeLessonChanges(snap(state), snap(rescaled))!.problem, id).toEqual(['единица длины']);
    }
    expect(seen).toBeGreaterThan(50);
  });

  it('reports a moved library premise and its corrected condition together, and restores both on undo', () => {
    const state = onBoard(LIBRARY.find((task) => task.id === 'school-prism3-quarter-edge')!);
    const point = state.scene.points.find((candidate) => candidate.name === 'M')!;
    const changed = run(state, { type: 'set-point-param', id: point.id, key: 'm', value: '2' });
    const changes = describeLessonChanges(snap(state), snap(changed))!;
    only(changes, 'moved', 'problem');
    expect(changes.moved).toEqual(['точка M']);
    expect(changes.problem).toEqual(['условие']);
    expect(describeLessonChanges(snap(state), snap(run(changed, { type: 'undo' })))).toBeNull();
  });

  it('says the size of the figure once, not by its vertices', () => {
    const cube = boards().find(({ id }) => id === 'cube-midpoint-angle')!.state;
    const resized = run(cube, { type: 'set-template-param', key: 'a', value: '9' });
    const changes = describeLessonChanges(snap(cube), snap(resized))!;
    expect(changes.changed).toEqual(['размеры фигуры']);
    expect(changes.moved).toEqual([]);
  });
});

describe('putting it into words', () => {
  it('lists the categories in order, with a few names each', () => {
    const changes: LessonChanges = {
      added: ['точка M', 'отрезок AC'],
      removed: ['точка K'],
      moved: [],
      changed: ['фигура'],
      restyled: ['точка N'],
      problem: ['условие'],
    };
    expect(lessonChangesText(changes)).toBe(
      'Добавлено: точка M, отрезок AC. Изменено: фигура. Изменено оформление: точка N. Удалено: точка K. В задаче изменено: условие',
    );
  });

  it('continues a sentence without labels: added objects as they are, mixed changes in lower-case clauses', () => {
    expect(lessonChangesInline({ ...NONE, added: ['точка N', 'отрезок A₁B'] })).toBe('точка N, отрезок A₁B');
    expect(lessonChangesInline({ ...NONE, added: ['точка N'], moved: ['точка K'] })).toBe('добавлено — точка N; сдвинуто — точка K');
  });

  it('counts the names beyond the fourth instead of listing them', () => {
    const many: LessonChanges = { ...NONE, added: ['a', 'b', 'c', 'd', 'e', 'f', 'g'] };
    expect(lessonChangesText(many)).toBe('Добавлено: a, b, c, d и ещё 3');
  });
});
