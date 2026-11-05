/**
 * What a key press means to the workspace, decided without a DOM listener.
 *
 * The listeners live in `useWorkspaceKeys`; they read the facts (is a field focused, is a dialog
 * open) and ask these functions, so the order of the Escape ladder and the guards every key
 * shares are checked here by plain unit tests.
 */

import type { InteractionMode } from './store';
import type { ObjectAction } from './objectActions';
import type { SceneObjectSelections } from './selection';

/**
 * The key belongs to whoever is typing.
 *
 * A text field is not only `input` and `textarea`: the statement bound to the figure is
 * edited in a contenteditable surface, and Delete there takes a letter away, not the
 * selected vertex. One question for every key of the workspace, so that no key grows an
 * answer of its own and they cannot drift apart.
 */
export function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true;
  return target instanceof HTMLElement && target.isContentEditable;
}

/** Whether a modal dialog is open anywhere on the page. */
export function modalIsOpen(): boolean {
  return document.querySelector('[aria-modal="true"]') !== null;
}

/** The facts that make a drawing key stay silent. */
export interface KeyOwnership {
  /** A text field or the statement editor has the focus. */
  typing: boolean;
  /** A list owns its digits and letters: they are how a row is chosen inside it. */
  listFocused: boolean;
  /** A point is being dragged in the scene. */
  dragging: boolean;
  /** The live notes layer is being edited. */
  notesEditing: boolean;
  menuOpen: boolean;
  modalOpen: boolean;
}

/**
 * A drawing key stays silent wherever the press belongs to something else: a text field
 * or the statement editor, an open modal, an open object menu, a point drag in progress.
 * One question for all of them at once — otherwise every key would grow its own list of
 * exceptions, and they would diverge on the first key added after that.
 */
export function keyBelongsElsewhere(facts: KeyOwnership): boolean {
  return facts.typing || facts.listFocused || facts.dragging || facts.notesEditing || facts.menuOpen || facts.modalOpen;
}

/** Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z; fields keep their native undo and a dialog never edits the lesson behind it. */
export function historyKey(
  event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key: string },
  facts: { typing: boolean; modalOpen: boolean },
): 'undo' | 'redo' | null {
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'z') return null;
  if (facts.typing || facts.modalOpen) return null;
  return event.shiftKey ? 'redo' : 'undo';
}

/** The facts the Escape ladder reads, top rung first. */
export interface EscapeFacts {
  /** The live notes layer takes Escape for itself. */
  notesEditing: boolean;
  menuOpen: boolean;
  statementPicking: boolean;
  /** «Добавить к выбору» waits for one more object. */
  addingToSelection: boolean;
  collecting: boolean;
  sketchRelationPicking: boolean;
  pendingSegment: boolean;
  pendingSketchLine: boolean;
  pendingSketchAngle: boolean;
  /** A point transfer is in progress, in the scene or in the store. */
  pointDrag: boolean;
  activeSlot: boolean;
  typing: boolean;
  sketchSelected: boolean;
  mode: InteractionMode;
}

export type EscapeRung =
  | 'none'
  | 'close-menu'
  | 'cancel-statement-pick'
  | 'cancel-adding'
  | 'cancel-collecting'
  | 'cancel-sketch-relation-pick'
  | 'cancel-segment'
  | 'cancel-sketch-line'
  | 'cancel-sketch-angle'
  | 'clear-active-slot'
  | 'clear-sketch-selection'
  | 'return-to-rest';

/**
 * Escape is one ladder of exit, one rung per press: an open menu, then what has been started
 * (the choice of a reference for the statement, a request over several objects, a relation
 * picker, an unfinished segment, sketch line or angle), then a waiting task field, and only
 * when there is nothing to cancel the workspace returns to rest. A point transfer is
 * cancelled by the scene itself, and in a text field the key belongs to the field; both
 * stop the ladder without a rung of their own.
 */
export function escapeRung(facts: EscapeFacts): EscapeRung {
  if (facts.notesEditing) return 'none';
  if (facts.menuOpen) return 'close-menu';
  if (facts.statementPicking) return 'cancel-statement-pick';
  if (facts.addingToSelection) return 'cancel-adding';
  if (facts.collecting) return 'cancel-collecting';
  if (facts.sketchRelationPicking) return 'cancel-sketch-relation-pick';
  if (facts.pendingSegment) return 'cancel-segment';
  if (facts.pendingSketchLine) return 'cancel-sketch-line';
  if (facts.pendingSketchAngle) return 'cancel-sketch-angle';
  if (facts.pointDrag) return 'none';
  if (facts.activeSlot) return 'clear-active-slot';
  if (facts.typing) return 'none';
  if (facts.sketchSelected) return 'clear-sketch-selection';
  return 'return-to-rest';
}

export type ToolKeyAction = { kind: 'tool'; mode: InteractionMode } | { kind: 'fit' } | null;

/**
 * The digits are the rail's tools, `F` fits the figure into the frame.
 *
 * The order of the digits is the order of the rail, passed in from the rail itself: two lists
 * would diverge on the first rearrangement of the buttons. A key is read by its physical place
 * (`event.code`) first, so the Russian layout does not get in its way, and by the character
 * when the code does not say.
 */
export function toolKeyAction(event: { code: string; key: string }, toolOrder: readonly InteractionMode[]): ToolKeyAction {
  const tool = toolOrder.findIndex((_, at) => event.code === `Digit${at + 1}` || event.key === String(at + 1));
  if (tool >= 0) return { kind: 'tool', mode: toolOrder[tool] };
  if (event.code === 'KeyF') return { kind: 'fit' };
  return null;
}

export type DeleteTarget = { kind: 'sketch' } | { kind: 'object'; action: ObjectAction } | { kind: 'none' };

/**
 * What Delete and Backspace remove.
 *
 * The key decides neither what disappears nor what is asked about it: it takes the object's
 * dangerous action, the very one the inspector's red button and the menu's last entry run. An
 * object without such an action (a face or an edge of the polyhedron) is not deleted by the
 * key. A set of objects has no visually distinguished deletion target — every member is drawn
 * with the same highlight — so deleting only the first would be a hidden destructive choice.
 */
export function deleteTarget(input: {
  sketchPage: boolean;
  sketchSelectionCount: number;
  selectedObjects: SceneObjectSelections;
  actionsOf: (selection: SceneObjectSelections[number]) => readonly ObjectAction[];
}): DeleteTarget {
  if (input.sketchPage && input.sketchSelectionCount > 0) return { kind: 'sketch' };
  const [only, second] = input.selectedObjects;
  if (!only || second) return { kind: 'none' };
  const action = input.actionsOf(only).find((candidate) => candidate.danger && !candidate.disabled);
  return action ? { kind: 'object', action } : { kind: 'none' };
}
