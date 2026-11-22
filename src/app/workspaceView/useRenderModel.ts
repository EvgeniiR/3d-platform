import { useMemo } from 'react';
import type { MeasureScale } from '../../math/dimension';
import type { ResolvedBody } from '../../model/bodies';
import type { ResolvedCircle } from '../../model/circles';
import type { FigureGeometry } from '../../model/figure';
import { resolvePolygons } from '../../model/polygons';
import type { ResolvedPolyhedron } from '../../model/polyhedra';
import type { ResolvedSection } from '../../model/sections';
import type { ResolvedScene, Scene } from '../../model/types';
import type { Theme } from '../theme';
import { hiddenObjects, type VisibilityInput } from '../visibility';
import { buildFoldPlan, buildNetBodyPoints, buildSolidNetSheet, buildUnfolding, projectionBodyLabelsOf } from './netSheet';
import { buildRenderFigure } from './renderFigure';

/**
 * Everything the three drawings are given about the figure: what is hidden, the render model,
 * the net with the patterns of round bodies and the moving fold. Each part is rebuilt only when
 * what it is made of changes.
 */
export function useRenderModel(input: {
  visibility: VisibilityInput;
  scene: Scene;
  scale: MeasureScale;
  resolved: ResolvedScene;
  geometry: FigureGeometry;
  polyhedra: readonly ResolvedPolyhedron[];
  sections: readonly ResolvedSection[];
  circles: readonly ResolvedCircle[];
  bodies: readonly ResolvedBody[];
  theme: Theme;
  /** The step of the drawing's size scale: marks grow with it. */
  markScale?: number;
}) {
  const { visibility, scene, scale, resolved, geometry, polyhedra, sections, circles, bodies, theme, markScale } = input;
  // What is not drawn now: one answer for all three drawings and for the ray hit. A hidden
  // object leaves the drawing entirely and so stops being an active area (`visibility.ts`).
  const hidden = useMemo(
    () => hiddenObjects(visibility),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the fields of the input that visibility reads
    [visibility.scene, visibility.slots, visibility.statement, visibility.walkthrough, visibility.walkthroughSource, visibility.revealed],
  );

  const polygons = useMemo(() => resolvePolygons(scene, resolved), [scene, resolved]);
  const figure = useMemo(
    () => buildRenderFigure({ scene, scale, resolved, geometry, hidden, polyhedra, polygons, sections, circles, bodies, markScale }),
    // `theme` changes nothing here by itself; it only forces this one place, where a colour
    // name already turns into a number, to run again once `setPaletteTheme` has repainted
    // `PALETTE` — so the scene and both flat drawings pick up the new theme through the same
    // figure every other recolouring already goes through.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bodies, circles, polyhedra, polygons, sections, geometry, hidden, scene, scale, theme, markScale],
  );
  const unfolding = useMemo(() => buildUnfolding(geometry, scene.bodies.length), [geometry.faces, geometry.analysis, scene.bodies]);
  const solidNetSheet = useMemo(
    () => buildSolidNetSheet({ scene, scale, bodies, hidden, faceCount: geometry.faces.length, unfolding }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the face count is the part of the geometry that is read
    [bodies, geometry.faces.length, hidden, scale, scene, unfolding],
  );
  const projectionBodyLabels = useMemo(() => projectionBodyLabelsOf(bodies, scale), [bodies, scale]);
  const netBodyPoints = useMemo(() => buildNetBodyPoints(scene, hidden), [hidden, scene.points]);
  const foldPlan = useMemo(
    () => buildFoldPlan({ scene, figure, unfolding, sheet: solidNetSheet, netBodyPoints }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the bodies of the scene are read
    [figure, netBodyPoints, solidNetSheet.nets, scene.bodies, unfolding],
  );
  return { hidden, figure, polygons, unfolding, solidNetSheet, projectionBodyLabels, netBodyPoints, foldPlan };
}
