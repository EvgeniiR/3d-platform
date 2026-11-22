import { selectionAppearsAtStep } from './visibility';
/**
 * The workspace's selection and the object menu: what a click on a drawing selects, how a request
 * over several objects collects its operands, and what the right-click menu and the confirmation
 * dialog do. The selection itself is the workspace's own state (`useSelectionState`, D-082);
 * this hook is the part that needs the figure and the derived actions.
 */

import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { tr } from '../i18n/messages';
import { placeMenu, type MenuPlacement } from '../ui/menuPlacement';
import type { SceneController } from '../ui/ScenePanel';
import type { ScenePickHit } from '../scene/renderFigure';
import type { Action, AppState } from './store';
import { acceptsOperand, runObjectAction, type ObjectAction, type ObjectActionContext } from './objectActions';
import { multiObjectActions, type collectingAction } from './multiObjectActions';
import {
  liveSelections,
  sameSelection,
  updateSelections,
  withoutHiddenAxes,
  type SceneObjectSelection,
  type SceneObjectSelections,
} from './selection';
import type { SegmentCrossing } from '../model/onSegment';
import type { FigureRoute } from '../ui/figure/FigurePanel';

export interface ContextMenuState {
  selection: SceneObjectSelection | null;
  /** The click location: without it the «here» items do not exist. */
  hit: ScenePickHit | null;
  source: 'scene' | 'net' | 'projection';
  fitView?: () => void;
  x: number;
  y: number;
}

export interface ObjectInteractionInput {
  state: AppState;
  dispatch: (action: Action) => void;
  faces: ObjectActionContext['faces'];
  /** The fixed introduction lays out its own columns and never hands the drawer over. */
  practice: boolean;
  figureRoute: FigureRoute;
  selectedObjects: SceneObjectSelections;
  setSelectedObjects: Dispatch<SetStateAction<SceneObjectSelections>>;
  setCollectingActionId: (id: string | null) => void;
  /** «Добавить к выбору» is armed: the next object chosen joins the selection (`useSelectionState`). */
  addingToSelection: boolean;
  setAddingToSelection: (adding: boolean) => void;
  setHoveredObject: Dispatch<SetStateAction<SceneObjectSelection | null>>;
  setSceneHoverPointId: (id: string | null) => void;
  /** The request that is collecting objects, with its prompt and operand rule (`collectingAction`). */
  collecting: ReturnType<typeof collectingAction> | null;
  formOperandRequest?: import('./formOperand').FormOperandRequest | null;
  pickFormOperand?: (selection: SceneObjectSelection) => boolean;
  actionContext: ObjectActionContext;
  planeFieldWaiting: boolean;
  crossingsOn: (pointIds: readonly string[]) => readonly SegmentCrossing[] | undefined;
  sceneController: MutableRefObject<SceneController | null>;
  /** Opens the construction column for a picked or built object; `byPress` keeps the camera still. */
  showLeftColumn: (byPress: boolean) => void;
  /** A request over several objects replaces a running statement reference capture (D-042). */
  cancelStatementPick: () => void;
  /** «Пройти по прямой»: play the point along its line (`usePointPlayback`). */
  playPoint?: (pointId: string) => void;
}

export function useObjectInteraction({
  state,
  dispatch,
  faces,
  practice,
  figureRoute,
  selectedObjects,
  setSelectedObjects,
  setCollectingActionId,
  addingToSelection,
  setAddingToSelection,
  setHoveredObject,
  setSceneHoverPointId,
  collecting,
  formOperandRequest,
  pickFormOperand,
  actionContext,
  planeFieldWaiting,
  crossingsOn,
  sceneController,
  showLeftColumn,
  cancelStatementPick,
  playPoint,
}: ObjectInteractionInput) {
  const selectedObject = selectedObjects[0] ?? null;
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [actionConfirm, setActionConfirm] = useState<ObjectAction | null>(null);
  const [polygonTransformId, setPolygonTransformId] = useState<string | null>(null);
  const openPolygonTransform = (id: string) => {
    if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
    if (state.mode !== 'select') dispatch({ type: 'set-mode', mode: 'select' });
    cancelStatementPick();
    setCollectingActionId(null);
    setAddingToSelection(false);
    setSelectedObjects([{ kind: 'polygon', id }]);
    setPolygonTransformId(id);
    showLeftColumn(true);
  };
  useEffect(() => {
    if (
      polygonTransformId !== null &&
      (selectedObjects.length !== 1 || selectedObject?.kind !== 'polygon' || selectedObject.id !== polygonTransformId)
    ) {
      setPolygonTransformId(null);
    }
  }, [polygonTransformId, selectedObject, selectedObjects.length]);
  /**
   * Where the menu ended up standing. The click point is only its anchor: whether the menu
   * opens below or above it, right or left of it (`placeMenu`), is known only once it has
   * been measured with its real entries.
   */
  const [menuPlacement, setMenuPlacement] = useState<MenuPlacement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);

  /**
   * The menu is measured before it is painted and placed beside its anchor, inside the
   * window (`placeMenu`). Counting entries would not do: «Убрать диаметрально
   * противоположную (M)» («Remove the diametrically opposite one (M)») wraps onto two lines, and
   * near the bottom edge the menu would fall off screen by exactly that line.
   */
  useLayoutEffect(() => {
    if (!contextMenu) {
      setMenuPlacement(null);
      return;
    }
    const node = contextMenuRef.current;
    if (!node) return;
    const { width, height } = node.getBoundingClientRect();
    setMenuPlacement(
      placeMenu({ x: contextMenu.x, y: contextMenu.y }, { width, height }, { width: window.innerWidth, height: window.innerHeight }),
    );
  }, [contextMenu]);

  useEffect(() => {
    if (!contextMenu) return undefined;
    const focusFrame = requestAnimationFrame(() => {
      contextMenuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    });
    // Escape closes the menu too, but not here: it is one ladder of exit, and the menu stands
    // on its first rung. A separate listener would go through the rung and at the same time
    // reset the tool.
    const close = () => setContextMenu(null);
    window.addEventListener('pointerdown', close);
    return () => {
      cancelAnimationFrame(focusFrame);
      window.removeEventListener('pointerdown', close);
    };
  }, [contextMenu]);

  // A selected object is workspace state, but it must not outlive the model object it
  // points to after deletion, a template rebuild, or undo.
  useEffect(() => {
    const axes = state.presentation.flags.axes;
    setSelectedObjects((current) => withoutHiddenAxes(liveSelections(current, state.scene, faces), axes));
    setHoveredObject((current) => withoutHiddenAxes(liveSelections(current ? [current] : [], state.scene, faces), axes)[0] ?? null);
  }, [faces, state.scene, state.presentation.flags.axes]);

  useEffect(() => {
    if (selectedObjects.length === 0) setCollectingActionId(null);
  }, [selectedObjects.length]);

  /**
   * A finished construction hands the drawing over to what it built.
   *
   * Until it did, a teacher who named three vertices went on looking at those three
   * vertices: the section stood on the drawing unselected, its own actions — «Построить
   * вершины и стороны», «Найти площадь этого сечения», its colour — were nowhere on
   * screen, and the list recomputed for the operands answered the finished press with
   * «Такое сечение уже построено», the words of a refusal at the moment of success
   * (D-093).
   *
   * The reducer names the object (`AppState.created`) and the choice is made here, where
   * selection lives (D-082). A fresh marker per construction means this fires once and
   * never fights the teacher for the selection afterwards.
   */
  useEffect(() => {
    if (!state.created) return;
    // A retained Add/editor route can sit behind an inspector. Only the visible form
    // keeps completion in place; an inspector construction hands over to its result.
    if ((figureRoute === 'add' || figureRoute === 'editor') && selectedObjects.length === 0) return;
    const live = liveSelections([state.created], state.scene, faces);
    if (live.length === 0) return;
    setSelectedObjects(live);
    setCollectingActionId(null);
    // In the fixed introduction the column belongs to the chapter: a step answered by a
    // button in the object's properties pulls the drawer out and the next step puts it
    // back. Opening it here as well made it slide twice after every construction.
    // Where the two drawers cannot stand side by side the new object's column takes the
    // screen, as it does when the object is picked on the drawing (`selectObject`): both
    // open at once left the drawing a strip of about four hundred pixels at 1366.
    if (!practice) showLeftColumn(true);
  }, [state.created]);

  const selectObject = (selection: SceneObjectSelection | null, revealInspector = true, additive = false, collectOperand = true): void => {
    if (formOperandRequest && collectOperand) {
      if (selection && !pickFormOperand?.(selection))
        dispatch({ type: 'set-message', message: tr('Этот объект не подходит. Выберите один из объектов, доступных в форме.') });
      return;
    }
    if (!selection) {
      setSelectedObjects([]);
      setCollectingActionId(null);
    } else if (collecting && collectOperand) {
      if (!nameCollectedObject(selection)) return;
    } else {
      // An armed «Добавить к выбору» makes this one press additive, whatever the pointer or the list was.
      setSelectedObjects((current) => updateSelections(current, selection, additive || addingToSelection));
      if (addingToSelection) setAddingToSelection(false);
    }
    if (!selection || !revealInspector) return;
    showLeftColumn(true);
  };
  const selectFlatObject = (selection: SceneObjectSelection, additive = false): void => {
    if (state.activeSlot === null) selectObject(selection, true, additive);
    if (selection.kind === 'section') {
      if (planeFieldWaiting) dispatch({ type: 'pick-section', id: selection.id });
      return;
    }
    if (selection.kind === 'point') {
      dispatch({ type: 'pick-point', id: selection.id });
      return;
    }
    if (selection.kind === 'segment' || selection.kind === 'edge') {
      dispatch({
        type: 'pick-segment',
        ids: selection.pointIds,
        crossings: crossingsOn(selection.pointIds),
      });
    }
  };
  /**
   * Start an action that needs more objects than are chosen: from here on a click on a
   * drawing names one of them instead of selecting.
   *
   * The capture is the teacher's own doing and replaces whatever other capture was
   * running (D-042), the tool goes back to «Выбрать» because a click has to mean
   * «вот этот объект», and a visible cancel stands in the request bar above the drawing.
   */
  const startCollecting = (action: ObjectAction, anchor?: SceneObjectSelection): void => {
    if (action.effect.kind !== 'collect' || !(anchor ?? selectedObject)) return;
    if (anchor) setSelectedObjects([anchor]);
    if (state.activeSlot !== null) dispatch({ type: 'set-active-slot', key: null });
    if (state.mode !== 'select') dispatch({ type: 'set-mode', mode: 'select' });
    cancelStatementPick();
    dispatch({ type: 'set-message', message: null });
    setCollectingActionId(action.id);
  };
  /**
   * One more object for the action that is waiting — named, refused, or the last one.
   *
   * A started request survives a wrong click (D-042): an object the step cannot take is
   * answered in words and changes nothing, because at a board a slip of the finger is the
   * ordinary case and starting the whole construction again costs the class's attention.
   * The answer to «все объекты названы, а построение всё равно невозможно» is the refusal
   * the action itself carries, said out loud, with the objects left chosen so that the
   * inspector shows the very same sentence beside the very same button (D-069).
   *
   * Returns false when nothing was named, so the caller leaves the selection alone.
   */
  const nameCollectedObject = (selection: SceneObjectSelection): boolean => {
    if (!collecting) return false;
    if (selectedObjects.some((candidate) => sameSelection(candidate, selection))) {
      dispatch({ type: 'set-message', message: tr('Этот объект уже выбран — укажите другой') });
      return false;
    }
    const appears = selectionAppearsAtStep(state, selection);
    if (appears !== null) {
      dispatch({ type: 'set-message', message: tr('Появится на шаге {{0}} решения учителя: до него объекта нет на чертеже.', [appears]) });
      return false;
    }
    if (!acceptsOperand(collecting.request, selection, state.scene)) {
      dispatch({ type: 'set-message', message: collecting.request.refusal });
      return false;
    }
    const named = [...selectedObjects, selection];
    const ready =
      named.length < collecting.request.total
        ? undefined
        : multiObjectActions(actionContext, named).find((candidate) => candidate.id === collecting.action.id);
    // The last object can never make this construction: say why and keep waiting for another (D-042).
    if (ready?.refusesOperands) {
      dispatch({ type: 'set-message', message: ready.hint ?? tr('Это построение здесь невозможно') });
      return false;
    }
    setSelectedObjects(named);
    if (named.length < collecting.request.total) return true;
    setCollectingActionId(null);
    if (!ready) return true;
    runReadyAction(ready);
    return true;
  };
  /**
   * A press on a body's surface while a request waits for a point on it (a tangent plane starts from the
   * body): the point is placed and the action built in one step. A refusal leaves the request open (D-042).
   */
  const captureSurfacePoint = (bodyId: string, at: [number, number, number]): boolean => {
    const first = selectedObjects[0];
    if (!collecting?.request.placesPoint || selectedObjects.length !== 1 || first.kind !== 'body' || first.id !== bodyId) return false;
    dispatch({ type: 'add-tangent-plane-at', bodyId, hit: { kind: 'body', id: bodyId, at } });
    return true;
  };
  /**
   * Carry out the action a request has collected everything for: a document action goes to
   * the store, a refusal is said out loud, a deletion asks first, and an object that already
   * stands on these very objects is chosen instead of being built twice.
   */
  const runReadyAction = (ready: ObjectAction): void => {
    if (ready.disabled) {
      dispatch({ type: 'set-message', message: ready.hint ?? tr('Это построение здесь невозможно') });
      return;
    }
    if (ready.effect.kind === 'select') {
      setSelectedObjects([ready.effect.selection]);
      return;
    }
    if (ready.effect.kind !== 'dispatch') return;
    if (ready.confirm) {
      setActionConfirm(ready);
      return;
    }
    runObjectAction(ready.effect, dispatch, ready.repeatable);
  };
  /**
   * «Готово» of an open-ended request. A refusal keeps the request open: the points named so
   * far are still there to be added to, and a request that closed on a flat set would throw
   * away the teacher's choice for a mistake one more point would mend.
   */
  const finishCollecting = (): void => {
    if (!collecting || collecting.request.atLeast === undefined) return;
    if (selectedObjects.length < collecting.request.atLeast || collecting.action.effect.kind === 'collect') return;
    if (collecting.action.disabled) {
      dispatch({ type: 'set-message', message: collecting.action.hint ?? tr('Это построение здесь невозможно') });
      return;
    }
    setCollectingActionId(null);
    runReadyAction(collecting.action);
  };
  const clearSelectionOnMiss = (): void => {
    if (formOperandRequest) {
      dispatch({ type: 'set-message', message: tr('Укажите объект на чертеже или выберите его по имени в форме.') });
      return;
    }
    if (collecting) {
      dispatch({ type: 'set-message', message: tr('Объект не выбран. Нажмите на объект на чертеже или остановите выбор.') });
      return;
    }
    // A press that names nothing ends the wait for one more object and leaves the chosen ones as they are.
    if (addingToSelection) {
      setAddingToSelection(false);
      return;
    }
    selectObject(null);
    setHoveredObject(null);
    setSceneHoverPointId(null);
  };
  /**
   * A right click does what a left click does: it selects the object. The menu and the
   * inspector then speak about the same thing — otherwise the object is highlighted in 3D
   * while the left column stays on the overview, and closing the menu leaves no trace.
   *
   * The column is deliberately not revealed underneath: on a narrow workspace it would
   * cover what was clicked. An already open column shows the same object by itself.
   */
  const openContextMenu = (
    source: 'scene' | 'net' | 'projection',
    selection: SceneObjectSelection | null,
    hit: ScenePickHit | null,
    clientX: number,
    clientY: number,
    fitView?: () => void,
  ): void => {
    const target = selection;
    /*
     * While an action is collecting objects, every press on a drawing means «вот этот
     * объект» — a right press included. Opening a menu over a half-finished request would
     * offer a second thing to start before the first one has been answered, and at a board
     * there is no right button at all: the capture must behave the same for both.
     */
    if (collecting || formOperandRequest) {
      // A press past everything answers the same way whichever button made it: silence
      // after a right press would read as «попал, но ничего не произошло».
      if (target) selectObject(target, false);
      else clearSelectionOnMiss();
      return;
    }
    if (!target || !selectedObjects.some((candidate) => sameSelection(candidate, target))) {
      selectObject(target, false);
    }
    setContextMenu({ selection: target, hit: target ? hit : null, source, fitView, x: clientX, y: clientY });
  };
  /**
   * A menu entry is carried out here: a document action goes to the store, a command goes
   * to the workspace, and a deletion that takes other constructions with it asks first, in
   * the same words the inspector uses.
   */
  const runMenuAction = (action: ObjectAction): void => {
    setContextMenu(null);
    if (action.confirm) {
      setActionConfirm(action);
      return;
    }
    if (action.effect.kind === 'dispatch') {
      runObjectAction(action.effect, dispatch, action.repeatable);
      return;
    }
    if (action.effect.kind === 'collect') {
      startCollecting(action);
      return;
    }
    if (action.effect.kind === 'select') {
      selectObject(action.effect.selection);
      return;
    }
    if (action.effect.kind === 'turn') {
      sceneController.current?.turnToFace(action.effect.face);
      return;
    }
    if (action.effect.kind !== 'command') return;
    switch (action.effect.command) {
      case 'properties':
        if (contextMenu?.selection) {
          selectObject(contextMenu.selection, false);
          showLeftColumn(false);
        }
        return;
      case 'fit-view':
        sceneController.current?.fitView();
        return;
      case 'iso-view':
        sceneController.current?.setStandardView('iso');
        return;
      case 'toggle-fold':
        sceneController.current?.toggleFold();
        return;
      case 'play-point':
        if (contextMenu?.selection?.kind === 'point') playPoint?.(contextMenu.selection.id);
        return;
      case 'transform-polygon':
        if (contextMenu?.selection?.kind === 'polygon') openPolygonTransform(contextMenu.selection.id);
        return;
      case 'fit-flat':
        contextMenu?.fitView?.();
        return;
    }
  };

  return {
    contextMenu,
    setContextMenu,
    contextMenuRef,
    menuPlacement,
    actionConfirm,
    setActionConfirm,
    selectObject,
    selectFlatObject,
    startCollecting,
    finishCollecting,
    nameCollectedObject,
    captureSurfacePoint,
    clearSelectionOnMiss,
    openContextMenu,
    runMenuAction,
    polygonTransformId,
    openPolygonTransform,
    closePolygonTransform: () => setPolygonTransformId(null),
  };
}
