// @vitest-environment happy-dom
import type { Action } from './store';
import { describe, expect, it } from 'vitest';
import { isAuthoringField, isQuestionOperandAction } from './workspaceIntent';
describe('capture handoff on authoring intent', () => {
  it('keeps catalog search compatible with a drawing request', () => {
    const navigator = document.createElement('section');
    navigator.className = 'construction-navigator';
    const search = document.createElement('input');
    search.type = 'search';
    navigator.append(search);
    expect(isAuthoringField(search)).toBe(false);
  });
  it('keeps the active statement operand picker compatible with its own autofocus and search', () => {
    const picker = document.createElement('div');
    picker.className = 'statement-picker statement-picker--slot';
    const search = document.createElement('input');
    search.className = 'statement-picker__search';
    picker.append(search);
    expect(isAuthoringField(search)).toBe(false);
  });
  it.each(['question-operand-picker', 'question-target-input', 'construction-operand-picker', 'construction-object-search'])(
    'keeps %s search compatible with its request',
    (className) => {
      const picker = document.createElement('div');
      picker.className = className;
      const search = document.createElement('input');
      search.type = 'search';
      picker.append(search);
      expect(isAuthoringField(search)).toBe(false);
    },
  );
  it('leaves method radio focus stable until the method-change command owns capture handoff', () => {
    const row = document.createElement('div');
    row.className = 'method-option';
    const label = document.createElement('label');
    const method = document.createElement('input');
    method.type = 'radio';
    label.append(method);
    row.append(label);
    expect(isAuthoringField(method)).toBe(false);
    // Only the method choice has this command-owned handoff; other edits still cancel.
    for (const type of ['number', 'text', 'checkbox']) {
      const input = document.createElement('input');
      input.type = type;
      row.append(input);
      expect(isAuthoringField(input)).toBe(true);
    }
    const otherRadio = document.createElement('input');
    otherRadio.type = 'radio';
    expect(isAuthoringField(otherRadio)).toBe(true);
    expect(isAuthoringField(document.createElement('select'))).toBe(true);
  });
  it('recognizes numeric, selected and authored-text edits while ignoring navigation buttons', () => {
    for (const tag of ['input', 'select', 'textarea']) expect(isAuthoringField(document.createElement(tag))).toBe(true);
    const wording = document.createElement('div');
    wording.contentEditable = 'true';
    expect(isAuthoringField(wording)).toBe(true);
    expect(isAuthoringField(document.createElement('button'))).toBe(false);
    expect(isAuthoringField(null)).toBe(false);
  });
});

it('preserves the active question field through each name-picker and drawing operand', () => {
  for (const action of [
    { type: 'set-active-slot', key: 'l1' },
    { type: 'pick-point', id: 'A' },
    { type: 'pick-segment', ids: ['A', 'B'] },
    { type: 'pick-face', ids: ['A', 'B', 'C'] },
    { type: 'slot-add-point', key: 'l1', id: 'B' },
    { type: 'restart-slot', key: 'l1' },
    { type: 'set-slot-target', key: 'body', value: 'figure' },
  ] as Action[])
    expect(isQuestionOperandAction(action), action.type).toBe(true);
  expect(isQuestionOperandAction({ type: 'set-plain-statement', text: 'New words' })).toBe(false);
  expect(isQuestionOperandAction({ type: 'set-task-kind', kind: 'angle-lines' })).toBe(false);
});
