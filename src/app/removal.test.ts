import { describe, expect, it } from 'vitest';
import { computeFigure } from '../model/figure';
import { resolveScene } from '../model/resolveScene';
import { sceneFromTemplate } from '../model/sceneTemplate';
import { describeSceneRemoval } from '../model/sceneWording';
import type { Scene } from '../model/types';
import { getTemplate, defaultParams, TEMPLATES } from '../model/templates';
import { slotIds } from '../solve/types';
import { SKETCH_PRESETS } from '../model/sketchPresets';
import { LIBRARY } from '../tasks/library';
import { objectActions, type ObjectAction } from './objectActions';
import { describeRemovalOf, removalCount } from './removal';
import type { SceneObjectSelection } from './selection';
import { canUndo, createInitialState, describeLoss, isLossless, rebuildLoss, reducer, type AppState } from './store';
import { run } from '../test/storeHarness';

/**
 * «What the dialog lists is what the reducer removes, and the line afterwards counts the same»,
 * swept over every library task and every object a teacher could delete rather than over a few
 * examples (AGENTS.md: check a property over the space, not over a lucky case).
 *
 * The ground truth here is not the production record: it is the difference of the object ids
 * of the two scenes, read by this test on its own and worded by the model's own sentence.
 */

function contextOf(state: AppState) {
  return { state, faces: computeFigure(state.scene, resolveScene(state.scene)).faces, hit: null, projectionBase: null };
}

type Ids = { points: string[]; segments: string[]; circles: string[]; polyhedra: string[]; sections: string[]; bodies: string[] };

function idsOf(scene: Scene): Ids {
  return {
    points: scene.points.map((item) => item.id),
    segments: scene.segments.map((item) => item.id),
    circles: scene.circles.map((item) => item.id),
    polyhedra: scene.polyhedra.map((item) => item.id),
    sections: scene.sections.map((item) => item.id),
    bodies: scene.bodies.map((item) => item.id),
  };
}

/** What the scene lost, by ids alone; `skip` are the objects the action named itself or the figure's own. */
function lostIds(before: Scene, after: Scene, skip: ReadonlySet<string>): Ids {
  const now = idsOf(after);
  const was = idsOf(before);
  const gone = (key: keyof Ids) => was[key].filter((id) => !now[key].includes(id) && !skip.has(id));
  return {
    points: gone('points'),
    segments: gone('segments'),
    circles: gone('circles'),
    polyhedra: gone('polyhedra'),
    sections: gone('sections'),
    bodies: gone('bodies'),
  };
}

function total(lost: Ids): number {
  return Object.values(lost).reduce((sum, list) => sum + list.length, 0);
}

/** The same sentence, built from the ids this test found. */
function worded(before: Scene, lost: Ids): string | null {
  return describeSceneRemoval(before, {
    points: before.points.filter((item) => lost.points.includes(item.id)),
    segments: before.segments.filter((item) => lost.segments.includes(item.id)),
    circles: before.circles.filter((item) => lost.circles.includes(item.id)),
    polyhedra: before.polyhedra.filter((item) => lost.polyhedra.includes(item.id)),
    sections: before.sections.filter((item) => lost.sections.includes(item.id)),
    bodies: before.bodies.filter((item) => lost.bodies.includes(item.id)),
  });
}

function fieldObjects(state: AppState): number {
  return Object.values(state.slots).reduce((sum, value) => sum + slotIds(value as never).length, 0);
}

function stateOf(taskIndex: number): AppState {
  return reducer(createInitialState(), { type: 'load-library-task', task: LIBRARY[taskIndex] });
}

/** The library task opened, and the same with a cut and a circle on it where the figure takes them. */
function variants(taskIndex: number): AppState[] {
  const base = stateOf(taskIndex);
  const out = [base];
  const vertices = base.scene.points.filter((point) => point.role === 'vertex');
  let cut = base;
  if (base.scene.bodies.length > 0) {
    cut = reducer(cut, { type: 'add-axial-section', bodyId: base.scene.bodies[0].id });
  } else if (vertices.length >= 4) {
    cut = reducer(cut, { type: 'add-section', plane: { refs: vertices.slice(0, 3).map((point) => point.id) } });
  }
  if (cut !== base) out.push(cut);
  return out;
}

function removalsOf(state: AppState): { selection: SceneObjectSelection; action: ObjectAction }[] {
  const { scene } = state;
  const selections: SceneObjectSelection[] = [
    ...scene.points.map((point) => ({ kind: 'point', id: point.id }) as const),
    ...scene.circles.map((item) => ({ kind: 'circle', id: item.id }) as const),
    ...scene.bodies.map((item) => ({ kind: 'body', id: item.id }) as const),
    ...scene.polyhedra.map((item) => ({ kind: 'polyhedron', id: item.id }) as const),
  ];
  const found: { selection: SceneObjectSelection; action: ObjectAction }[] = [];
  for (const selection of selections) {
    for (const action of objectActions(contextOf(state), selection)) {
      if (action.id.startsWith('remove-') && action.effect.kind === 'dispatch') found.push({ selection, action });
    }
  }
  return found;
}

describe('what a removal says it removes', () => {
  it('the dialog, the reducer and the line under the drawing agree for every library task and every deletable object', () => {
    let checked = 0;
    let asked = 0;
    const seen = new Set<string>();
    for (let index = 0; index < LIBRARY.length; index += 1) {
      for (const state of variants(index)) {
        for (const { selection, action } of removalsOf(state)) {
          const steps = action.effect.kind === 'dispatch' ? action.effect.actions : [];
          const after = run(state, ...steps);
          const named = new Set(steps.flatMap((step) => ('id' in step && typeof step.id === 'string' ? [step.id] : [])));
          const label = `${LIBRARY[index].id} / ${action.id} / ${JSON.stringify(selection)}`;
          const lost = lostIds(state.scene, after.scene, named);
          const tail = fieldObjects(state) - fieldObjects(after);
          const expected = [worded(state.scene, lost), tail > 0 ? 'данные задачи' : null].filter(Boolean).join(', ') || null;

          // The dialog: asked whenever something other than the target goes (a vertex always asks), and then it lists exactly that.
          if (expected) {
            expect(action.confirm, label).toBeDefined();
            expect(action.confirm?.consequence, label).toContain(expected);
            asked += 1;
            for (const word of ['сечение', 'данные задачи', 'отрез', 'точк', 'цилиндр', 'конус', 'шар', 'многогранник'])
              if (expected.includes(word)) seen.add(word);
          } else if (action.confirm) {
            expect(
              selection.kind === 'point' && state.scene.points.find((p) => p.id === (selection as { id: string }).id)?.role === 'vertex',
              label,
            ).toBe(true);
          }

          // The line: the same sentence, undoable, so that the way back is on the screen.
          if (expected) {
            expect(after.message?.text, label).toContain(expected);
            expect(after.message?.undo, label).toBe(true);
            expect(canUndo(after), label).toBe(true);
          }
          // The count the two share.
          expect(total(lost) > 0 || tail > 0, label).toBe(expected !== null);
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(200);
    expect(asked).toBeGreaterThan(50);
    // The sweep reaches every kind of dependant, not only points.
    for (const word of ['сечение', 'данные задачи', 'отрез', 'точк', 'цилиндр']) expect(seen.has(word), word).toBe(true);
  }, 600_000);

  it('a figure replacement lists everything it takes, says it afterwards, and the fields it empties', () => {
    let checked = 0;
    let named = 0;
    const targets = TEMPLATES.map((template) => template.id);
    for (let index = 0; index < LIBRARY.length; index += 1) {
      for (const state of variants(index)) {
        const template = state.scene.template;
        // The figure's own vertices and solids are replaced by definition: a loss is what stood on them.
        const owned = template ? sceneFromTemplate(template.id, template.params) : null;
        const ownedPoints = owned?.ok ? owned.scene.points.length : 0;
        const ownedBodies = owned?.ok ? owned.scene.bodies.length : 0;
        for (const id of targets) {
          const next = getTemplate(id);
          if (!next) continue;
          const loss = rebuildLoss(state, id, defaultParams(next));
          const after = reducer(state, { type: 'set-template', id });
          if (after === state || loss === null) continue;
          const label = `${LIBRARY[index].id} -> ${id}`;
          const skip = new Set([
            ...state.scene.points.slice(0, ownedPoints).map((p) => p.id),
            ...state.scene.bodies.slice(0, ownedBodies).map((b) => b.id),
          ]);
          const lost = lostIds(state.scene, after.scene, skip);
          // Another figure starts from empty fields; the same figure keeps what it still holds.
          const same =
            after.scene.template?.id === template?.id &&
            state.scene.points.slice(0, ownedPoints).every((p, i) => after.scene.points[i]?.id === p.id);
          const emptied = same ? 0 : fieldObjects(state);
          const expected = [worded(state.scene, lost), emptied > 0 ? 'данные задачи' : null].filter(Boolean).join(', ');
          expect(describeLoss(loss).replace(/, упоминание фигуры в условии/, ''), label).toBe(expected);
          expect(removalCount(loss) > 0, label).toBe(expected !== '' || loss.figureReference);
          expect(isLossless(loss), label).toBe(expected === '' && !loss.figureReference);
          if (expected !== '' || loss.figureReference) {
            // The line under the drawing says the same words and carries the way back.
            expect(after.message?.text, label).toContain(describeRemovalOf(loss) as string);
            expect(after.message?.undo, label).toBe(true);
            expect(canUndo(after), label).toBe(true);
            named += 1;
          } else {
            expect(after.message, label).toBeNull();
          }
          checked += 1;
        }
      }
    }
    expect(checked).toBeGreaterThan(500);
    expect(named).toBeGreaterThan(100);
  }, 600_000);
});

describe('a dialog that promises «Отменить» under the drawing leaves one', () => {
  it('a task set over prepared work', () => {
    const prepared = stateOf(0);
    const replaced = reducer(prepared, { type: 'set-task-kind', kind: prepared.taskKind === 'section' ? 'angle-lines' : 'section' });
    expect(replaced.message?.undo).toBe(true);
    expect(canUndo(replaced)).toBe(true);
    // Over nothing there is nothing to take back, and nothing is announced.
    const blank = reducer(createInitialState(), { type: 'set-task-kind', kind: 'section' });
    expect(blank.message).toBeNull();
  });

  it('a scheme put over a sketch that is not empty', () => {
    const withLine = reducer(createInitialState(), { type: 'add-sketch-point', x: 1, y: 1 });
    const replaced = reducer(withLine, { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id });
    expect(replaced.message?.undo).toBe(true);
    expect(reducer(createInitialState(), { type: 'insert-sketch-preset', id: SKETCH_PRESETS[0].id }).message).toBeNull();
  });
});

describe('taking back a replacement of the figure', () => {
  it('returns the template chooser and its sizes with the scene, and redo takes them forward again', () => {
    const cylinder = run(createInitialState(), { type: 'set-template', id: 'cylinder' });
    const replaced = reducer(cylinder, { type: 'set-template', id: 'cone' });
    expect(replaced.templateId).toBe('cone');

    const undone = reducer(replaced, { type: 'undo' });
    expect(undone.scene.template?.id).toBe('cylinder');
    expect(undone.templateId).toBe('cylinder');
    expect(undone.templateParams).toEqual(cylinder.scene.template?.params);

    const redone = reducer(undone, { type: 'redo' });
    expect(redone.templateId).toBe('cone');
    expect(redone.templateParams).toEqual(replaced.scene.template?.params);
  });
});
