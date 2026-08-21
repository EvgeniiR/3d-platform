/**
 * What an object of a statement means to a field of the task, and the actions that put it
 * there.
 *
 * There are three surfaces that fill a task field — the click that lands on the drawing
 * while a field is waiting, the entry «В условие: …» of an object menu, and the list that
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
import { FIGURE_TARGET, slotTakes, type SlotSpec, type StatementRole } from '../solve/types';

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
    // The polyhedron is chosen where a solid is chosen — «что сечём» takes either.
    case 'figure':
      return 'body';
    case 'parameter':
    case 'taskField':
      return null;
  }
}

/** The field takes this object. */
export function slotAcceptsReference(spec: SlotSpec, reference: StatementReference): boolean {
  const role = referenceRole(reference);
  if (role === null) return false;
  // A field of a round solid is not filled by the polyhedron: «объём круглого тела» has no
  // answer for a cube. Only the field that offers both alternatives accepts the figure.
  if (reference.kind === 'figure') return spec.target === 'figure-or-body';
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
      return [{ type: 'set-active-slot', key: spec.key }, { type: 'pick-point', id: reference.pointId }];
    case 'line':
      return [{ type: 'set-active-slot', key: spec.key }, { type: 'pick-segment', ids: [reference.a, reference.b] }];
    case 'face':
      return [{ type: 'set-active-slot', key: spec.key }, { type: 'pick-face', ids: [...reference.refs] }];
    case 'body':
      return [{ type: 'set-slot-target', key: spec.key, value: reference.bodyId }];
    case 'figure':
      return [{ type: 'set-slot-target', key: spec.key, value: FIGURE_TARGET }];
    case 'parameter':
    case 'taskField':
      return null;
  }
}

/**
 * The field holds a value the teacher chose.
 *
 * This is not `slotFilled`: a field of three points holding one is not full, but it is not
 * untouched either. And it is not the resolved display of the placeholder: «что сечём»
 * shows the polyhedron by default, with the vertices of the figure behind the label, while
 * the field itself is still empty.
 */
export function slotHasValue(ids: readonly string[] | undefined): boolean {
  return (ids?.length ?? 0) > 0;
}
