// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import type { ObjectAction } from './objectActions';
import type { SceneObjectSelection } from './selection';
import type { InteractionMode } from './store';
import {
  deleteTarget,
  escapeRung,
  historyKey,
  isTyping,
  keyBelongsElsewhere,
  toolKeyAction,
  type EscapeFacts,
  type EscapeRung,
  type KeyOwnership,
} from './workspaceKeys';

const IDLE: EscapeFacts = {
  notesEditing: false,
  menuOpen: false,
  statementPicking: false,
  addingToSelection: false,
  collecting: false,
  sketchRelationPicking: false,
  pendingSegment: false,
  pendingSketchLine: false,
  pendingSketchAngle: false,
  pointDrag: false,
  activeSlot: false,
  typing: false,
  sketchSelected: false,
  mode: 'select',
};

describe('the Escape ladder', () => {
  // Top rung first. Each fact alone gives its rung; with all lower facts also true it still wins.
  const LADDER: [keyof EscapeFacts, EscapeRung][] = [
    ['menuOpen', 'close-menu'],
    ['statementPicking', 'cancel-statement-pick'],
    ['addingToSelection', 'cancel-adding'],
    ['collecting', 'cancel-collecting'],
    ['sketchRelationPicking', 'cancel-sketch-relation-pick'],
    ['pendingSegment', 'cancel-segment'],
    ['pendingSketchLine', 'cancel-sketch-line'],
    ['pendingSketchAngle', 'cancel-sketch-angle'],
    ['pointDrag', 'none'],
    ['activeSlot', 'clear-active-slot'],
    ['typing', 'none'],
    ['sketchSelected', 'clear-sketch-selection'],
  ];

  it('returns the workspace to rest only when nothing was started', () => {
    expect(escapeRung(IDLE)).toBe('return-to-rest');
    expect(escapeRung({ ...IDLE, mode: 'draw' })).toBe('return-to-rest');
  });

  it('takes one rung per press, the highest one first', () => {
    LADDER.forEach(([fact, rung], at) => {
      const below = Object.fromEntries(LADDER.slice(at).map(([name]) => [name, true]));
      expect(escapeRung({ ...IDLE, [fact]: true }), `${fact} alone`).toBe(rung);
      expect(escapeRung({ ...IDLE, ...below }), `${fact} over everything below it`).toBe(rung);
    });
  });

  it('leaves Escape to the notes layer while it is being edited, whatever else is going on', () => {
    const everything = Object.fromEntries(LADDER.map(([name]) => [name, true]));
    expect(escapeRung({ ...IDLE, ...everything, notesEditing: true })).toBe('none');
  });

  it('does not touch the sketch selection or the tool while a field or a drag owns the key', () => {
    expect(escapeRung({ ...IDLE, typing: true, sketchSelected: true, mode: 'draw' })).toBe('none');
    expect(escapeRung({ ...IDLE, pointDrag: true, activeSlot: true })).toBe('none');
  });
});

describe('keys that belong elsewhere', () => {
  const FREE: KeyOwnership = {
    typing: false,
    listFocused: false,
    dragging: false,
    notesEditing: false,
    menuOpen: false,
    modalOpen: false,
  };

  it('is silent for each owner alone and free when there is none', () => {
    expect(keyBelongsElsewhere(FREE)).toBe(false);
    for (const owner of Object.keys(FREE) as (keyof KeyOwnership)[]) {
      expect(keyBelongsElsewhere({ ...FREE, [owner]: true }), owner).toBe(true);
    }
  });

  it('recognises inputs, text areas and editable surfaces as typing', () => {
    expect(isTyping(document.createElement('input'))).toBe(true);
    expect(isTyping(document.createElement('textarea'))).toBe(true);
    expect(isTyping(document.createElement('button'))).toBe(false);
    expect(isTyping(null)).toBe(false);
    const editable = document.createElement('div');
    Object.defineProperty(editable, 'isContentEditable', { value: true });
    expect(isTyping(editable)).toBe(true);
  });
});

describe('the history keys', () => {
  const press = (key: string, extra: Partial<Parameters<typeof historyKey>[0]> = {}) => ({
    ctrlKey: true,
    metaKey: false,
    shiftKey: false,
    key,
    ...extra,
  });
  const free = { typing: false, modalOpen: false };

  it('undoes on Ctrl or Cmd Z and redoes with Shift', () => {
    expect(historyKey(press('z'), free)).toBe('undo');
    expect(historyKey(press('Z', { shiftKey: true }), free)).toBe('redo');
    expect(historyKey(press('z', { ctrlKey: false, metaKey: true }), free)).toBe('undo');
  });

  it('ignores other keys, a bare Z, a field and an open dialog', () => {
    expect(historyKey(press('y'), free)).toBeNull();
    expect(historyKey(press('z', { ctrlKey: false }), free)).toBeNull();
    expect(historyKey(press('z'), { ...free, typing: true })).toBeNull();
    expect(historyKey(press('z'), { ...free, modalOpen: true })).toBeNull();
  });
});

describe('the rail digits and F', () => {
  const ORDER: InteractionMode[] = ['pan', 'select', 'points', 'draw', 'move'];

  it('maps every digit to the tool at that place of the rail, by position or by character', () => {
    ORDER.forEach((mode, at) => {
      expect(toolKeyAction({ code: `Digit${at + 1}`, key: 'x' }, ORDER)).toEqual({ kind: 'tool', mode });
      expect(toolKeyAction({ code: 'Unidentified', key: String(at + 1) }, ORDER)).toEqual({ kind: 'tool', mode });
    });
  });

  it('has no tool beyond the rail', () => {
    expect(toolKeyAction({ code: `Digit${ORDER.length + 1}`, key: String(ORDER.length + 1) }, ORDER)).toBeNull();
    expect(toolKeyAction({ code: 'Digit0', key: '0' }, ORDER)).toBeNull();
  });

  it('fits on the physical F key whatever the layout prints', () => {
    expect(toolKeyAction({ code: 'KeyF', key: 'а' }, ORDER)).toEqual({ kind: 'fit' });
    expect(toolKeyAction({ code: 'KeyG', key: 'f' }, ORDER)).toBeNull();
  });
});

describe('what Delete removes', () => {
  const point = (id: string): SceneObjectSelection => ({ kind: 'point', id });
  const action = (patch: Partial<ObjectAction>): ObjectAction =>
    ({ id: 'a', label: 'a', effect: { kind: 'command', command: 'fit-view' }, ...patch }) as ObjectAction;
  const remove = action({ id: 'remove', danger: true });
  const base = { sketchPage: false, sketchSelectionCount: 0 };

  it('takes the first dangerous action that is available', () => {
    const target = deleteTarget({
      ...base,
      selectedObjects: [point('A')],
      actionsOf: () => [action({ id: 'hide' }), action({ id: 'blocked', danger: true, disabled: true }), remove],
    });
    expect(target).toEqual({ kind: 'object', action: remove });
  });

  it('deletes nothing for an object without a removal, for no selection and for a set', () => {
    expect(deleteTarget({ ...base, selectedObjects: [point('A')], actionsOf: () => [action({})] })).toEqual({ kind: 'none' });
    expect(deleteTarget({ ...base, selectedObjects: [], actionsOf: () => [remove] })).toEqual({ kind: 'none' });
    expect(deleteTarget({ ...base, selectedObjects: [point('A'), point('B')], actionsOf: () => [remove] })).toEqual({ kind: 'none' });
  });

  it('prefers the paper on the sketch page and falls back to the figure when nothing is chosen there', () => {
    const chosen = { selectedObjects: [point('A')], actionsOf: () => [remove] };
    expect(deleteTarget({ sketchPage: true, sketchSelectionCount: 2, ...chosen })).toEqual({ kind: 'sketch' });
    expect(deleteTarget({ sketchPage: true, sketchSelectionCount: 0, ...chosen })).toEqual({ kind: 'object', action: remove });
    expect(deleteTarget({ sketchPage: false, sketchSelectionCount: 2, ...chosen })).toEqual({ kind: 'object', action: remove });
  });
});
