/** The two step-card commands that reach into the drawing: look along the step, and lay out its plane. */

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { vApprox } from '../../math/vec3';
import type { SceneController } from '../../ui/ScenePanel';
import type { SolutionStep, StepView } from '../../solve/types';
import type { Action, AppState } from '../store';

export function useStepViewActions({
  state,
  dispatch,
  withFigure,
  sceneController,
}: {
  state: AppState;
  dispatch: (action: Action) => void;
  withFigure: boolean;
  sceneController: RefObject<SceneController | null>;
}) {
  /**
   * «Взглянуть …» on a step card: the step becomes the active one and the camera flies to
   * its viewpoint. Where no figure is on screen, the figure is put beside the flat drawing
   * first — the saved presentation choice «фигура рядом», as if the teacher had pressed it —
   * and the flight starts once the scene is there. The flight itself is the teacher's
   * camera, never document state.
   */
  const pendingFlight = useRef<StepView | null>(null);
  const flyTo = useCallback(
    (view: StepView) => {
      sceneController.current?.flyAlong(vApprox(view.direction), {
        up: view.up ? vApprox(view.up) : null,
        aim: view.aim ? vApprox(view.aim) : null,
      });
    },
    [sceneController],
  );
  const lookAlong = (step: SolutionStep) => {
    if (!step.view) return;
    dispatch({ type: 'set-active-step', id: step.id });
    if (withFigure) {
      flyTo(step.view);
      return;
    }
    pendingFlight.current = step.view;
    dispatch({ type: 'set-presentation', key: 'withFigure', value: true });
  };
  useEffect(() => {
    const view = pendingFlight.current;
    if (!withFigure || !view) return;
    pendingFlight.current = null;
    flyTo(view);
  }, [flyTo, withFigure]);

  /**
   * «Вынести на плоскость»: the orthographic drawing stands on the step's own plane, beside
   * the figure, so the class sees where the flat triangle comes from. Which tab is open and
   * whether the figure stands beside it are the lesson's saved presentation choices and go
   * through their ordinary actions; the step's plane itself is transient (`stepPlaneId`).
   */
  const flatten = (step: SolutionStep) => {
    if (!step.view?.trueShape) return;
    dispatch({ type: 'show-step-plane', stepId: step.id });
    if (state.presentation.centerView !== 'projection') dispatch({ type: 'set-presentation', key: 'centerView', value: 'projection' });
    if (!state.presentation.withFigure) dispatch({ type: 'set-presentation', key: 'withFigure', value: true });
  };
  return { lookAlong, flatten };
}
