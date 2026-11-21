/** The workspace's keyboard: undo, save, the Escape ladder, Delete, the rail's digits and F. */

import { useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { SceneController } from '../ui/ScenePanel';
import type { FigureRoute } from '../ui/figure/FigurePanel';
import { toolOrderFor } from '../ui/ToolRail';
import { objectActions, runObjectAction, type ObjectAction, type ObjectActionContext } from './objectActions';
import type { SceneObjectSelection, SceneObjectSelections } from './selection';
import type { SketchSelections } from './sketchSelection';
import type { Action, AppState, CenterView } from './store';
import {
  deleteTarget,
  escapeRung,
  historyKey,
  isTyping,
  keyBelongsElsewhere,
  modalIsOpen,
  toolKeyAction,
  type KeyOwnership,
} from './workspaceKeys';

export interface WorkspaceKeysInput {
  /** The ordinary and the practice workspace are mounted side by side; only the shown one listens. */
  active: boolean;
  /** The practice workspace refuses the keys that would leave the lesson. */
  practice: boolean;
  state: AppState;
  dispatch: (action: Action) => void;
  faces: ObjectActionContext['faces'];
  sceneController: MutableRefObject<SceneController | null>;
  /** The scene reports a point transfer in progress. */
  sceneDragging: boolean;
  /** Live notes over the scene: they own Escape while being edited. */
  notesEditing: boolean;
  /** Ends the note editing; false when the editor refused (unsaved stroke) or is not mounted. */
  tryCloseNotes: () => boolean;
  contextMenuSource: 'scene' | 'net' | 'projection' | null;
  closeContextMenu: () => void;
  statementPicking: boolean;
  cancelStatementPick: () => void;
  selectedObjects: SceneObjectSelections;
  setSelectedObjects: Dispatch<SetStateAction<SceneObjectSelections>>;
  collectingActionId: string | null;
  setCollectingActionId: (id: string | null) => void;
  addingToSelection: boolean;
  setAddingToSelection: (adding: boolean) => void;
  setHoveredObject: (selection: SceneObjectSelection | null) => void;
  setFigureRoute: (route: FigureRoute) => void;
  sketchRelationPicking: boolean;
  cancelSketchRelationPick: (focusAfterClose: 'trigger' | 'canvas' | 'none') => void;
  sketchSelections: SketchSelections;
  setSketchSelections: (selections: SketchSelections) => void;
  /** Hands a destructive action that asks first to the confirmation dialog. */
  confirmAction: (action: ObjectAction) => void;
  focusView: CenterView;
  /** "Move" is not offered on the flat drawings without the figure. */
  moveDisabled: boolean;
  saveCurrent: (forceCopy?: boolean) => Promise<void>;
  /** A persistence dialog is open: the save key does nothing behind it. */
  saveBlocked: boolean;
}

/**
 * Registers the listeners once and reads the latest values through a ref, so a listener never
 * runs with the state of an earlier render and the order in which the keys are tried does not
 * depend on which dependency changed last.
 */
export function useWorkspaceKeys(input: WorkspaceKeysInput): void {
  const latest = useRef(input);
  latest.current = input;

  useEffect(() => {
    if (!input.practice) return undefined;
    const guard = (event: KeyboardEvent) => {
      if (!latest.current.active) return;
      if (modalIsOpen()) return;
      if (
        event.key === 'F10' ||
        event.key === 'Delete' ||
        ((event.ctrlKey || event.metaKey) && ['s', 'z', 'y'].includes(event.key.toLowerCase())) ||
        (!event.ctrlKey && !event.metaKey && /^[1-9]$/.test(event.key) && !(event.target instanceof HTMLSelectElement))
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener('keydown', guard, true);
    return () => window.removeEventListener('keydown', guard, true);
  }, [input.practice]);

  useEffect(() => {
    const ownership = (target: EventTarget | null): KeyOwnership => {
      const now = latest.current;
      return {
        typing: isTyping(target),
        listFocused: target instanceof HTMLSelectElement,
        dragging: now.sceneDragging,
        notesEditing: now.notesEditing,
        menuOpen: now.contextMenuSource !== null,
        modalOpen: modalIsOpen(),
      };
    };

    // Fields keep native undo, and an open dialog never edits the lesson behind it.
    const onUndo = (event: KeyboardEvent) => {
      const now = latest.current;
      if (!now.active) return;
      const key = historyKey(event, { typing: isTyping(event.target), modalOpen: modalIsOpen() });
      if (!key) return;
      event.preventDefault();
      now.dispatch({ type: key === 'redo' ? 'redo' : 'undo' });
    };

    const onSave = (event: KeyboardEvent) => {
      const now = latest.current;
      if (!now.active || now.practice) return;
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
      event.preventDefault();
      if (now.notesEditing && !now.tryCloseNotes()) return;
      if (!now.saveBlocked && !event.repeat) void now.saveCurrent(event.shiftKey);
    };

    const onEscape = (event: KeyboardEvent) => {
      const now = latest.current;
      if (!now.active || event.key !== 'Escape') return;
      const { state } = now;
      const rung = escapeRung({
        notesEditing: now.notesEditing,
        menuOpen: now.contextMenuSource !== null,
        statementPicking: now.statementPicking,
        addingToSelection: now.addingToSelection,
        collecting: now.collectingActionId !== null,
        sketchRelationPicking: now.sketchRelationPicking,
        pendingSegment: state.pendingSegmentStart !== null,
        pendingSketchLine: state.pendingSketchLineStart !== null,
        pendingSketchAngle: state.pendingSketchAnglePointIds.length > 0,
        pointDrag: now.sceneDragging || state.dragging,
        activeSlot: state.activeSlot !== null,
        typing: isTyping(event.target),
        sketchSelected: now.sketchSelections.length > 0,
        mode: state.mode,
      });
      switch (rung) {
        case 'none':
          return;
        case 'close-menu':
          // The keys go back to the drawing: otherwise the next press goes nowhere, and the
          // menu was opened without a mouse.
          now.closeContextMenu();
          if (now.contextMenuSource === 'scene') now.sceneController.current?.focusCanvas();
          return;
        case 'cancel-statement-pick':
          event.preventDefault();
          now.cancelStatementPick();
          return;
        case 'cancel-adding':
          now.setAddingToSelection(false);
          return;
        case 'cancel-collecting':
          now.setCollectingActionId(null);
          return;
        case 'cancel-sketch-relation-pick':
          now.cancelSketchRelationPick('trigger');
          return;
        case 'cancel-segment':
          now.dispatch({ type: 'cancel-segment' });
          return;
        case 'cancel-sketch-line':
          now.dispatch({ type: 'cancel-sketch-line' });
          return;
        case 'cancel-sketch-angle':
          now.dispatch({ type: 'cancel-sketch-angle' });
          return;
        case 'clear-active-slot':
          now.dispatch({ type: 'set-active-slot', key: null });
          return;
        case 'clear-sketch-selection':
          now.setSketchSelections([]);
          return;
        case 'return-to-rest':
          if (state.mode !== 'select') now.dispatch({ type: 'set-mode', mode: 'select' });
          now.setSelectedObjects([]);
          now.setCollectingActionId(null);
          now.setAddingToSelection(false);
          now.setHoveredObject(null);
          now.setFigureRoute('overview');
          return;
      }
    };

    // Delete and Backspace take the object's dangerous action, so the question comes in the
    // same words as from the inspector and the menu.
    const onDelete = (event: KeyboardEvent) => {
      const now = latest.current;
      if (!now.active) return;
      if (event.key !== 'Delete' && event.key !== 'Backspace') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      // One question for both drawings, asked before either of them acts: a press that
      // belongs to a dialog must not delete what is selected on the paper behind it.
      if (keyBelongsElsewhere(ownership(event.target))) return;
      const target = deleteTarget({
        sketchPage: now.state.presentation.centerView === 'sketch',
        sketchSelectionCount: now.sketchSelections.length,
        selectedObjects: now.selectedObjects,
        actionsOf: (selection) => objectActions({ state: now.state, faces: now.faces }, selection),
      });
      if (target.kind === 'none') return;
      event.preventDefault();
      if (target.kind === 'sketch') {
        if (now.state.dragging) now.dispatch({ type: 'sketch-drag-cancel' });
        now.dispatch({ type: 'remove-sketch-objects', refs: now.sketchSelections });
        now.setSketchSelections([]);
        return;
      }
      if (target.action.confirm) {
        now.confirmAction(target.action);
        return;
      }
      runObjectAction(target.action.effect, now.dispatch);
    };

    const onTool = (event: KeyboardEvent) => {
      const now = latest.current;
      if (!now.active) return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const insideRelationPicker =
        event.target instanceof Element && event.target.closest('[data-testid="sketch-relation-picker"]') !== null;
      if (keyBelongsElsewhere(ownership(event.target)) && !(now.sketchRelationPicking && insideRelationPicker)) return;
      const action = toolKeyAction(event, toolOrderFor(now.focusView));
      if (!action) return;
      if (action.kind === 'tool') {
        if (action.mode === 'move' && now.moveDisabled) return;
        event.preventDefault();
        if (now.sketchRelationPicking) now.cancelSketchRelationPick('canvas');
        now.dispatch({ type: 'set-mode', mode: action.mode });
        return;
      }
      event.preventDefault();
      now.sceneController.current?.fitView();
    };

    const listeners = [onUndo, onSave, onEscape, onDelete, onTool];
    for (const listener of listeners) window.addEventListener('keydown', listener);
    return () => {
      for (const listener of listeners) window.removeEventListener('keydown', listener);
    };
  }, []);
}
