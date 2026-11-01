/**
 * What an object of a statement means to a field of the task, and the actions that put it
 * there.
 *
 * There are three surfaces that fill a task field — the click that lands on the drawing
 * while a field is waiting, the entry “Into the statement: …” of an object menu, and the list that
 * opens at the field's own placeholder in the statement. They must not grow three rules of
 * their own: a vertex has to be refused by a plane field in exactly the same words wherever
 * the refusal comes from, and a field has to end up holding exactly the same value whichever
 * road the object travelled.
 *
 * So the acceptance question is answered by `slotTakes` alone (`src/solve/types.ts`), and
 * the filling itself is performed by the very actions the drawing sends. Nothing here
 * writes into `state.slots` directly.
 */

import type { StatementReference } from './document';
import type { Action } from './store';
import { FIGURE_TARGET, slotTakes, targetTakes, type SlotSpec, type StatementRole } from '../solve/types';

/**
 * What the reference is in the language of a task field. A parameter of a template and a
 * field of the task itself stand for no drawing object at all: neither can fill a field.
 */
export function referenceRole(reference: StatementReference): StatementRole | null {
  switch (reference.kind) {
    case 'point':
      return 'point';
    case 'line':
      return 'line';
    case 'face':
      return 'plane';
    case 'body':
    // The figure is chosen where a solid is chosen; `slotAcceptsReference` tells the two apart.
    case 'figure':
      return 'body';
    case 'polyhedron':
      return 'polyhedron';
    case 'parameter':
    case 'taskField':
      return null;
  }
}

/** The field takes this object. */
export function slotAcceptsReference(spec: SlotSpec, reference: StatementReference): boolean {
  const role = referenceRole(reference);
  if (role === null) return false;
  // A field of a round solid is not filled by the figure: «volume of a round solid» has no
  // answer for a cube. Only a field that offers the figure accepts it (`targetTakes`).
  if (reference.kind === 'figure') return targetTakes(spec.target, 'figure');
  return slotTakes(spec, role);
}

/**
 * The actions that put the object into the field — the same ones the drawing sends, with
 * the field made the waiting one first, exactly as a click does it.
 */
export function fillSlotActions(spec: SlotSpec, reference: StatementReference): Action[] | null {
  if (!slotAcceptsReference(spec, reference)) return null;
  switch (reference.kind) {
    case 'point':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'pick-point', id: reference.pointId },
      ];
    case 'line':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'pick-segment', ids: [reference.a, reference.b] },
      ];
    case 'face':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'pick-face', ids: [...reference.refs] },
      ];
    case 'body':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'set-slot-target', key: spec.key, value: reference.bodyId },
      ];
    case 'polyhedron':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'set-slot-target', key: spec.key, value: reference.polyhedronId },
      ];
    case 'figure':
      return [
        { type: 'set-active-slot', key: spec.key },
        { type: 'set-slot-target', key: spec.key, value: FIGURE_TARGET },
      ];
    case 'parameter':
    case 'taskField':
      return null;
  }
}
