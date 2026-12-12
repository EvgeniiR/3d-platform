/** The props of the construction column and the route it shows. */

import type { ReactNode } from 'react';
import type { ResolvedBody } from '../../model/bodies';
import type { ResolvedCircle } from '../../model/circles';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import type { ResolvedSection } from '../../model/sections';
import type { FigureAnalysis, FigureFace } from '../../model/figure';
import type { ProjectionBase } from '../../geometry/project';
import type { ResolvedScene } from '../../model/types';
import type { Action, AppState } from '../../app/store';
import type { SceneObjectSelection, SceneObjectSelections } from '../../app/selection';
import type { Cue } from '../../solve/types';
import type { ObjectAction } from '../../app/objectActions';

export interface FigurePanelProps {
  state: AppState;
  resolved: ResolvedScene;
  /** The scene's resolved circles: App computes them, the panel only shows them. */
  circles: readonly ResolvedCircle[];
  /** Polyhedra on points: the faces are already found from the current coordinates, a failed one has its reason. */
  polyhedra: readonly ResolvedPolyhedron[];
  /** The same for sections: the polygon and the area are already computed for the current figure. */
  sections: readonly ResolvedSection[];
  /** The same for round bodies. */
  bodies: readonly ResolvedBody[];
  figureAnalysis: FigureAnalysis;
  faces: readonly FigureFace[];
  /**
   * What the detached drawing is built on right now. Needed by one item only — «Смотреть на эту
   * грань» (Look at this face): it disappears once the drawing is already built on this object.
   */
  projectionBase: ProjectionBase | null;
  /**
   * The 3D scene is on screen. «Сделать эту грань передней» turns the camera of that scene
   * and is not offered without it.
   */
  sceneShown?: boolean;
  /** The active construction form can preview exact points and sides on the 3D drawing. */
  onLengthPreview?: (cues: readonly Cue[]) => void;
  /** Turn the camera of the 3D scene to the school view of a face (its ids as displayed). */
  onTurnToFace?: (ids: readonly string[]) => void;
  /** Play a point along its line (a workspace command, not a document change). */
  onPlayPoint?: (pointId: string) => void;
  polygonTransformId?: string | null;
  onOpenPolygonTransform?: (id: string) => void;
  onClosePolygonTransform?: () => void;
  /** The polyhedron's edges: the labels use them to tell an edge from a drawn segment. */
  edges: ReadonlySet<string>;
  /**
   * The objects chosen on the drawing, in the order they were chosen. The first is the
   * one an action over several objects starts from; the rest are what it collected or
   * what Ctrl/Cmd-click added.
   */
  selections: SceneObjectSelections;
  onSelect: (selection: SceneObjectSelection | null) => void;
  /**
   * «Добавить к выбору»: the next object pressed on a drawing or chosen in the list joins the selection
   * as it would with Ctrl/Cmd held, for a hand with no key to hold (an interactive board).
   */
  addingToSelection?: boolean;
  onAddToSelection?: (adding: boolean) => void;
  /**
   * The action over several objects that is collecting them right now, and how to start
   * one. The active request owns this column's operand list and name input; the drawing
   * bar owns its instruction, and either surface or Escape can cancel it.
   */
  collectingActionId?: string | null;
  /** Form drafts stay local; App owns only this explicit, scoped operand capture. */
  formOperand?: import('../../app/formOperand').FormOperandRequest | null;
  onStartFormOperand?: (request: import('../../app/formOperand').FormOperandRequest) => void;
  onCancelFormOperand?: (owner?: string) => void;
  onCorrectCollect?: (index: number) => void;
  onCollect?: (action: ObjectAction, anchor?: SceneObjectSelection) => void;
  onCollectOperand?: (selection: SceneObjectSelection) => void;
  onCancelCollect?: () => void;
  onFinishCollect?: () => void;
  /**
   * The object under the cursor in the list. Hovering is not selecting: it opens nothing and
   * changes nothing, it only shows on the drawing what the row is about.
   */
  onHover: (selection: SceneObjectSelection | null) => void;
  /**
   * The column's route lives in App next to the selection: Esc and entering the walkthrough must be
   * able to return the column to the overview, and state hidden inside the panel is unreachable
   * from outside.
   */
  route: FigureRoute;
  onRoute: (route: FigureRoute) => void;
  /**
   * The template a guided lesson teaches, while that step lasts. The field needs it to
   * mark that value in a list a system popup would have left unmarked.
   */
  taughtTemplate?: string;
  /** The guided lesson opens the mathematical group containing its current action. */
  taughtAction?: string | null;
  /** A separate reading window leaves the current lesson intact. */
  problemBankLink?: ReactNode;
  dispatch: (action: Action) => void;
}

/** Where the column leads when nothing is selected in the drawing. */
export type FigureRoute = 'overview' | 'editor' | 'add';
