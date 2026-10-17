/** A product task-book recipe stays valid only while its mathematical premises stay true. */
import { samePlaneRef } from '../model/planeRef';
import { bodyDefinitionKey, sameDefinition } from '../model/definitions';
import { getTemplate } from '../model/templates';
import { templateNativeSlots } from '../model/templateNativeSlots';
import type { SceneBody, ScenePoint } from '../model/types';
import { findLibraryTask, loadLibraryTask } from '../tasks/library';
import { getTaskSpec, isPlaneSlotValue, sameSlotValue, slotIds, slotPlaneRef, type TaskKind } from '../solve/types';
import { targetFieldValue, taskIsReady } from './taskReadiness';
import type { AppState } from './store';

type PremiseState = Pick<AppState, 'scene' | 'taskKind' | 'slots'>;
interface RecipePremises {
  source: PremiseState;
  points: ScenePoint[];
  bodies: SceneBody[];
}
const recipes = new Map<string, RecipePremises | null>();

function recipePremises(taskId: string): RecipePremises | null {
  if (recipes.has(taskId)) return recipes.get(taskId)!;
  const task = findLibraryTask(taskId);
  const loaded = task ? loadLibraryTask(task) : null;
  let recipe: RecipePremises | null = null;
  if (task && loaded?.ok) {
    const { scene, slots } = loaded.loaded;
    const template = scene.template ? getTemplate(scene.template.id) : undefined;
    const native = template ? templateNativeSlots(template, scene) : null;
    const pointIds = new Set(native?.points.flatMap((point) => (point ? [point.id] : [])) ?? []);
    const bodyIds = new Set(native?.bodies.flatMap((body) => (body ? [body.id] : [])) ?? []);
    recipe = {
      source: { scene, slots, taskKind: task.kind },
      points: scene.points.filter((point) => !pointIds.has(point.id)),
      bodies: scene.bodies.filter((body) => !bodyIds.has(body.id)),
    };
  }
  // Only ids and definitions are consumed; localized recipe wording is never compared.
  recipes.set(taskId, recipe);
  return recipe;
}

// Only these declared school objects ignore the order of their defining points.
// New field kinds remain ordered until their mathematical semantics are explicit.
const UNORDERED_FIELDS: Partial<Record<TaskKind, readonly string[]>> = {
  'angle-lines': ['l1', 'l2'],
  'angle-line-plane': ['line'],
  'dihedral-edge': ['edge'],
  'distance-point-line': ['line'],
  'distance-skew-lines': ['l1', 'l2'],
  'segment-length': ['segment'],
  'segment-ratio': ['s1', 's2'],
  'lines-position': ['l1', 'l2'],
  'prove-lines-perpendicular': ['l1', 'l2'],
  'prove-line-plane-perpendicular': ['line'],
  'prove-lines-parallel': ['l1', 'l2'],
  'prove-line-plane-parallel': ['line'],
  'prove-lines-skew': ['l1', 'l2'],
  'prove-segments-concurrent': ['s1', 's2', 's3'],
  'triangle-area': ['tri'],
  'tetrahedron-volume': ['tetra'],
  'construct-parallel-sections': ['l1', 'l2'],
  'construct-parallel-line': ['line'],
  'construct-projection': ['direction'],
};

/** Endpoint order and a plane's equivalent stored traversal do not change the question. */
function sameSelectedTask(a: PremiseState, b: PremiseState): boolean {
  if (a.taskKind !== b.taskKind) return false;
  return getTaskSpec(a.taskKind).slots.every((field) => {
    if (field.target) return targetFieldValue(a, field) === targetFieldValue(b, field);
    const one = a.slots[field.key],
      two = b.slots[field.key];
    if (field.plane) {
      const first = slotPlaneRef(one),
        second = slotPlaneRef(two);
      return first !== null && second !== null && samePlaneRef(first, second);
    }
    if (!isPlaneSlotValue(one) && !isPlaneSlotValue(two) && UNORDERED_FIELDS[a.taskKind]?.includes(field.key)) {
      const first = [...slotIds(one)].sort(),
        second = [...slotIds(two)].sort();
      return first.length === second.length && first.every((id, index) => id === second[index]);
    }
    return sameSlotValue(one, two);
  });
}

export function libraryPremisesChanged(taskId: string, before: PremiseState, after: PremiseState): boolean {
  const recipe = recipePremises(taskId);
  if (!recipe) return false;
  const beforePoints = new Map(before.scene.points.map((point) => [point.id, point]));
  const afterPoints = new Map(after.scene.points.map((point) => [point.id, point]));
  const beforeBodies = new Map(before.scene.bodies.map((body) => [body.id, body]));
  const afterBodies = new Map(after.scene.bodies.map((body) => [body.id, body]));
  // Keep existing broken source references visible after deletion. A generated closure
  // built from cleaned task slots must not silently omit a missing original premise.
  if (recipe.points.some((point) => !afterPoints.has(point.id)) || recipe.bodies.some((body) => !afterBodies.has(body.id))) return false;
  if (
    recipe.points.some((source) => {
      const previous = beforePoints.get(source.id),
        current = afterPoints.get(source.id)!;
      return (
        previous !== undefined &&
        (!sameDefinition(previous.def, current.def) || previous.role !== current.role) &&
        (!sameDefinition(source.def, current.def) || source.role !== current.role)
      );
    })
  )
    return true;
  if (
    recipe.bodies.some((source) => {
      const previous = beforeBodies.get(source.id),
        current = afterBodies.get(source.id)!;
      return (
        previous !== undefined &&
        bodyDefinitionKey(previous) !== bodyDefinitionKey(current) &&
        bodyDefinitionKey(source) !== bodyDefinitionKey(current)
      );
    })
  )
    return true;
  // A partial field is still being entered. Once complete, a different mathematical
  // object cannot keep recipe adjectives such as "skew face diagonals" attached to it.
  return taskIsReady(after) && !sameSelectedTask(before, after) && !sameSelectedTask(recipe.source, after);
}
