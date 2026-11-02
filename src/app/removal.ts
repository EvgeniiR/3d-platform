/**
 * Everything an action removes, as one record: scene objects, the task data they stood in,
 * and the statement's reference to the figure.
 *
 * A confirmation, the line under the drawing after the press, and the reducer all read this
 * record, so the dialog cannot promise less than the toast reports (D-047, D-072). A reducer
 * that removes a new kind of dependant is covered without touching the wording, because the
 * record is the difference between the scene before and after, not a list kept beside it.
 */
import { tr } from '../i18n/messages';
import { describeSceneRemoval } from '../model/sceneWording';
import { sceneRemoval, sceneRemovalCount, type SceneRemoval } from '../model/removal';
import type { Scene } from '../model/types';
import { getTaskSpec, isPlaneSlotValue, slotIds, targetObjectOf, targetTakes, type SlotValue, type TaskKind } from '../solve/types';

export interface Removal {
  /** The scene the removal was read from: the letters in the words are its points'. */
  before: Scene;
  scene: SceneRemoval;
  /** How many objects the task's fields held that are gone, so that the fields are emptied. */
  taskFields: number;
  /** The statement names the figure itself, and the figure goes with the replacement. */
  figureReference: boolean;
  /** Authored statement references removed when the source figure changes identity. */
  statementReferences?: number;
}

/** The part of the state a removal is read against. */
export interface RemovalBasis {
  scene: Scene;
  taskKind: TaskKind;
  slots: Record<string, SlotValue>;
}

/**
 * The task fields with what the scene no longer holds taken out of them.
 *
 * A plane given by a construction without one of its points is no plane at all — not a partly
 * named one to finish by clicks — so the field is emptied as a whole.
 */
export function dropMissingFromSlots(state: Pick<RemovalBasis, 'taskKind' | 'slots'>, scene: Scene): Record<string, SlotValue> {
  const points = new Set(scene.points.map((point) => point.id));
  const bodies = new Set(scene.bodies.map((body) => body.id));
  const polyhedra = new Set(scene.polyhedra.map((polyhedron) => polyhedron.id));
  const slots: Record<string, SlotValue> = {};
  for (const spec of getTaskSpec(state.taskKind).slots) {
    const values = state.slots[spec.key] ?? [];
    if (isPlaneSlotValue(values)) {
      slots[spec.key] = values.refs.every((id) => points.has(id)) ? values : [];
      continue;
    }
    slots[spec.key] = spec.target
      ? values.filter((value) => {
          const object = targetObjectOf(value);
          return targetTakes(spec.target, object) && (object === 'figure' || (object === 'body' ? bodies : polyhedra).has(value));
        })
      : values.filter((id) => points.has(id));
  }
  return slots;
}

/** How many objects the fields held in `before` that `after` no longer holds. */
export function lostFieldObjects(before: Record<string, SlotValue>, after: Record<string, SlotValue | undefined>): number {
  let lost = 0;
  for (const [key, value] of Object.entries(before)) {
    const kept = after[key];
    // A plane that was emptied as a whole is one object lost, as it was one field held.
    lost += isPlaneSlotValue(value)
      ? kept !== undefined && isPlaneSlotValue(kept)
        ? 0
        : 1
      : Math.max(0, slotIds(value).length - (kept === undefined ? 0 : slotIds(kept).length));
  }
  return lost;
}

/** What it takes to turn `state` into a state whose scene is `after`, by one reducer's own scene change. */
export function removalOf(
  state: RemovalBasis,
  after: Scene,
  options: {
    targets?: Iterable<string>;
    figure?: { points: ReadonlySet<string>; bodies: ReadonlySet<string> };
    figureReference?: boolean;
  } = {},
): Removal {
  const slots = dropMissingFromSlots(state, after);
  return {
    before: state.scene,
    scene: sceneRemoval(state.scene, after, options),
    taskFields: lostFieldObjects(state.slots, slots),
    figureReference: options.figureReference ?? false,
  };
}

/** How many things the removal names: every object, plus the task data and the statement's reference when they go too. */
export function removalCount(removal: Removal): number {
  return (
    sceneRemovalCount(removal.scene) +
    (removal.taskFields > 0 ? 1 : 0) +
    (removal.figureReference ? 1 : 0) +
    (removal.statementReferences ?? 0)
  );
}

/** The words for a removal — one string for the dialog and the toast; `null` when nothing goes. */
export function describeRemovalOf(removal: Removal): string | null {
  const parts: string[] = [];
  const scene = describeSceneRemoval(removal.before, removal.scene);
  if (scene) parts.push(scene);
  if (removal.figureReference) parts.push(tr('упоминание фигуры в условии'));
  if (removal.taskFields > 0) parts.push(tr('данные задачи'));
  if (removal.statementReferences) parts.push(tr('ссылки в условии: {{0}}', [removal.statementReferences]));
  return parts.length > 0 ? parts.join(', ') : null;
}

/** What a state change took away, read from the two states themselves: the reducer decided, this only looks. */
export function removalBetween(before: RemovalBasis, after: RemovalBasis, targets: Iterable<string>): Removal {
  return {
    before: before.scene,
    scene: sceneRemoval(before.scene, after.scene, { targets }),
    taskFields: before.taskKind === after.taskKind ? lostFieldObjects(before.slots, after.slots) : 0,
    figureReference: false,
  };
}
