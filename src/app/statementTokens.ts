/**
 * The placeholder of a task field inside the statement, and what the cross beside it does.
 *
 * The statement and the block of task data are two views of one state, so a placeholder is
 * the field itself, not a copy of it: it is filled and cleared by the very actions the
 * block sends. The cross therefore has two meanings, and which one it has is decided here,
 * once, by the value of the field:
 *
 * - the field holds something — the cross clears the value, and the placeholder stays in
 *   the text; the sentence keeps saying what the task looks for;
 * - the field is empty — nothing is there to clear, so the cross offers to stop naming the
 *   field in the text at all. The field itself survives in the task data, and the checklist
 *   says the statement no longer names it.
 *
 * The rule is read from the field's value and never from the resolved label of the token:
 * “what to cut” draws the polyhedron and its vertices while the field itself is untouched.
 */

import type { StatementReference } from './document';
import type { AppState } from './store';
import { statementQuestionReferences } from '../tasks/statement';
import { FIGURE_TARGET, getTaskSpec, isPlaneSlotValue, slotHasValue, slotIds, targetTakes, type SlotSpec } from '../solve/types';

export type StatementNodeRemoval = { kind: 'reset-slot'; slot: SlotSpec } | { kind: 'remove-node'; id: string };

/** The field this reference stands for, if the current task still has it. */
export function referencedSlot(state: AppState, reference: StatementReference): SlotSpec | null {
  if (reference.kind !== 'taskField') return null;
  return getTaskSpec(state.taskKind).slots.find((slot) => slot.key === reference.key) ?? null;
}

/** What the cross beside this token does. */
export function statementNodeRemoval(state: AppState, nodeId: string, reference: StatementReference): StatementNodeRemoval {
  const slot = referencedSlot(state, reference);
  // A placeholder of a field the task no longer has is an ordinary broken token: there is
  // no value behind it to clear, and only removal repairs the sentence.
  if (slot && slotHasValue(state.slots[slot.key])) return { kind: 'reset-slot', slot };
  return { kind: 'remove-node', id: nodeId };
}

const sameIds = (one: readonly string[], two: readonly string[]): boolean =>
  one.length === two.length && [...one].sort().join('|') === [...two].sort().join('|');

/**
 * “divides edge BC, counting from vertex B”: one segment reference names both ends of the
 * segment a task's “First endpoint” and “Second endpoint” fields hold. A textbook sentence names the segment
 * once, and the field it cuts from is the only one it writes out as a placeholder; the other
 * end is stated by the segment itself, so it is not a field the statement has dropped.
 */
function namesSegmentEnds(state: AppState, slot: SlotSpec, reference: { a: string; b: string }): boolean {
  if (slot.key !== 'from' && slot.key !== 'to') return false;
  const ends = [...slotIds(state.slots.from), ...slotIds(state.slots.to)];
  return ends.length === 2 && sameIds([reference.a, reference.b], ends);
}

/**
 * The statement names this field — either by its placeholder, or by naming the very object
 * the field holds.
 *
 * The second half matters: “Given a cylinder OO₁ … construct the section by plane MNK” names what
 * is being cut by the solid itself, and a lesson written that way is not out of step with
 * anything. What the checklist has to catch is the other case — the text saying one thing
 * while the solution takes another — so the comparison is with the field's current value.
 */
export function statementNamesTaskField(state: AppState, key: string): boolean {
  if (state.statement.mode !== 'scene') return false;
  const slot = getTaskSpec(state.taskKind).slots.find((candidate) => candidate.key === key);
  const value = state.slots[key];
  const ids = slotIds(value);
  const target = slot?.target ? (ids[0] ?? (targetTakes(slot.target, 'figure') ? FIGURE_TARGET : null)) : null;
  const references = state.statement.nodes.flatMap((node) => (node.kind === 'reference' ? [node.reference] : []));
  return [...references, ...statementQuestionReferences(state)].some((reference) => {
    if (reference.kind === 'taskField') return reference.key === key;
    if (!slot) return false;
    if (slot.target) {
      if (reference.kind === 'body') return reference.bodyId === target;
      if (reference.kind === 'polyhedron') return reference.polyhedronId === target;
      if (reference.kind === 'figure') return target === FIGURE_TARGET;
      return false;
    }
    // An empty field cannot be named by a value: there is nothing to name. A plane given by
    // parallelism has no drawing object of its own to name it by — only its placeholder names it.
    if (ids.length === 0 || isPlaneSlotValue(value)) return false;
    if (reference.kind === 'point') return ids.length === 1 && reference.pointId === ids[0];
    if (reference.kind === 'line') return sameIds([reference.a, reference.b], ids) || namesSegmentEnds(state, slot, reference);
    if (reference.kind === 'face') return sameIds(reference.refs, ids);
    return false;
  });
}

/**
 * Fields the statement does not name.
 *
 * This is the one place where the two views can part ways at all: the teacher is free to
 * word a linked statement without a given placeholder (D-012 — the text is not the input of
 * the solver), and the checklist then says so and offers the placeholder back. A plain-text
 * statement is written by a person and is not analysed, so it is never questioned.
 */
export function taskFieldsMissingFromStatement(state: AppState): SlotSpec[] {
  if (state.statement.mode !== 'scene') return [];
  return getTaskSpec(state.taskKind).slots.filter((slot) => !statementNamesTaskField(state, slot.key));
}
