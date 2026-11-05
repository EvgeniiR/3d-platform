import { tr } from '../../i18n/messages';
/** «Показать координатные плоскости»: the one command that builds whichever of Oxy, Oyz, Ozx the scene lacks. */

import type { ReactNode } from 'react';
import { ALL_COORDINATE_PLANES_STAND, planCoordinatePlanes } from '../../app/planeConstructions';
import type { Action } from '../../app/store';
import type { FigureFace } from '../../model/figure';
import type { ResolvedScene, Scene } from '../../model/types';
import { Button } from '../atoms';

/**
 * The button and, when it has nothing to build, the reason in words under it (not behind a tooltip: a board has
 * no hover). It asks `planCoordinatePlanes`, the planner the reducer and the axis' own entry ask too, so the
 * three places cannot disagree about what is missing.
 */
export function ShowCoordinatePlanes({
  scene,
  resolved,
  faces,
  dispatch,
  className,
}: {
  scene: Scene;
  resolved: ResolvedScene;
  faces: readonly FigureFace[];
  dispatch: (action: Action) => void;
  className?: string;
}): ReactNode {
  const plan = planCoordinatePlanes(scene, resolved, faces);
  const refusal = !plan.ok ? plan.reason : plan.missing.length === 0 ? ALL_COORDINATE_PLANES_STAND : null;
  return (
    <div className="show-coordinate-planes" data-testid="show-coordinate-planes">
      <Button className={className} disabled={refusal !== null} onClick={() => dispatch({ type: 'add-coordinate-planes' })}>
        {tr('Показать координатные плоскости')}
      </Button>
      {refusal ? <p className="hint hint--tight">{refusal}</p> : null}
    </div>
  );
}
