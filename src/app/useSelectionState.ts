/** The workspace's selection state: the chosen objects, the request collecting more, and hover. */

import { useEffect, useState } from 'react';
import type { SceneObjectSelection, SceneObjectSelections } from './selection';

/**
 * Selection is transient workspace state, never part of the document, history or autosave (D-082).
 * The rules that act on it need the figure and live in `useObjectInteraction`.
 *
 * @param solved a finished solution answers the status strip: an object picked before the press
 * is no longer what the teacher is working with, and "Edge … is selected" under a solution read
 * as stale.
 */
export function useSelectionState(solved: boolean) {
  const [sceneHoverPointId, setSceneHoverPointId] = useState<string | null>(null);
  const [selectedObjects, setSelectedObjects] = useState<SceneObjectSelections>([]);
  useEffect(() => {
    if (solved) setSelectedObjects((current) => (current.length === 0 ? current : []));
  }, [solved]);
  /**
   * The action over several objects that is waiting for the rest of them.
   *
   * Only the action's id is kept. What the request bar says, what a click may fill it
   * with and whether the set is complete are all recomputed from that id and the objects
   * currently chosen (`collectingAction`), so a deletion or an undo underneath a
   * half-finished request cannot leave a stale sentence on the screen. The objects
   * themselves are the ordinary selection and not a second copy of it (D-082).
   */
  const [collectingActionId, setCollectingActionId] = useState<string | null>(null);
  /**
   * «Добавить к выбору» is armed: the next object pressed on a drawing or named in the list joins
   * the selection as it would with Ctrl/Cmd held. One bit and no second selection: the object goes
   * through the same additive path (`updateSelections`) and the bit falls with it. A board has no
   * Ctrl, so this is how a pair of objects is formed there.
   */
  const [addingToSelection, setAddingToSelection] = useState(false);
  useEffect(() => {
    // Nothing is chosen, or a request over several objects took over: there is nothing to add to.
    if (selectedObjects.length === 0 || collectingActionId !== null) setAddingToSelection(false);
  }, [selectedObjects.length, collectingActionId]);
  // Hover in the object list: not a choice but the question «which one is this on the drawing».
  const [hoveredObject, setHoveredObject] = useState<SceneObjectSelection | null>(null);
  return {
    sceneHoverPointId,
    setSceneHoverPointId,
    selectedObjects,
    setSelectedObjects,
    selectedObject: selectedObjects[0] ?? null,
    collectingActionId,
    setCollectingActionId,
    addingToSelection,
    setAddingToSelection,
    hoveredObject,
    setHoveredObject,
  };
}
