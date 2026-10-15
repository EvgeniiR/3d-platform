import type { ReactNode } from 'react';
import type { Action } from '../../../app/store';
import type { SketchRelationPick, SketchSelection } from '../../../app/sketchSelection';
import type { Sketch } from '../../../model/types';

export interface SketchInspectorProps {
  sketch: Sketch;
  selection: SketchSelection | null;
  onSelect: (selection: SketchSelection | null) => void;
  selections?: readonly SketchSelection[];
  onSelectionsChange?: (selections: SketchSelection[]) => void;
  brand: ReactNode;
  onStartRelationPick?: (pick: SketchRelationPick) => void;
  /** Closing the all-objects keyboard route hands navigation back to the drawing. */
  onObjectPickerDone?: () => void;
  dispatch: (action: Action) => void;
}

/** What every per-object route body receives from the dispatcher besides its own object. */
export interface ObjectRouteProps {
  sketch: Sketch;
  dispatch: (action: Action) => void;
  /** Selecting `null` returns to the overview (after a delete, or by the back button). */
  onSelect: (selection: SketchSelection | null) => void;
  /** Duplicates this object and selects the copy. */
  onDuplicate: () => void;
}
