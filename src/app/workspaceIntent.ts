import type { Action } from './store';
/** Focusing a real editing field begins an intent; catalog search remains navigation. */
export function isAuthoringField(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.matches('input, select, textarea, [contenteditable="true"]') &&
    // Method activation cancels captures through its command, after the pointer completes.
    // Cancelling on focus first can collapse the active field and move the radio under it.
    !target.matches('.method-option input[type="radio"]') &&
    !target.closest(
      '.construction-navigator, .statement-picker, .question-operand-picker, .question-target-input, .construction-operand-picker, .construction-object-search',
    )
  );
}

/** These commands continue the explicitly armed question field rather than replacing its intent. */
export function isQuestionOperandAction(action: Action): boolean {
  return [
    'set-active-slot',
    'slot-add-point',
    'slot-remove-point',
    'restart-slot',
    'set-slot-target',
    'pick-point',
    'pick-segment',
    'pick-face',
    'pick-section',
    'pick-body',
  ].includes(action.type);
}
