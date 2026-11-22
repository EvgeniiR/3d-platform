/**
 * The box, the grid's cell and the snap step of the figure as it is drawn, from a `RenderFigure` alone.
 *
 * The viewport draws the grid from this box, and the panel names the cell and the step beside the drawing
 * from the same answer, so the number a teacher reads is the grid they see.
 */

import { boxRadius, figureBox, isFigureless, type Box3Like } from '../geometry/extent';
import { gridStep, snapStep } from '../geometry/gridScale';
import type { Vec } from '../geometry/vec';
import type { RenderFigure } from './renderFigure';

type Drawn = Pick<RenderFigure, 'points' | 'polygons' | 'bodies'>;

/** The scene holds no figure: no polyhedron vertex and no round body (`isFigureless`). */
const drawnFigureless = (figure: Drawn): boolean => isFigureless(figure.points, figure.bodies.length);

/** The box of the points and round bodies drawn, always holding the origin (and the lesson's room when there is no figure). */
export function renderedBox(figure: Drawn): Box3Like {
  return figureBox(
    [...figure.points.map((point) => point.xyz as Vec), ...(figure.polygons ?? []).flatMap((polygon) => polygon.corners)],
    figure.bodies.map((body) => body.solid),
    drawnFigureless(figure),
  );
}

/** The cell of the grid, and so the step of the marks on the axes. */
export const renderedGridCell = (figure: Drawn): number => gridStep(boxRadius(renderedBox(figure)), drawnFigureless(figure));

/** The step a free point snaps to in this drawing. */
export const renderedSnapStep = (figure: Drawn): number => snapStep(renderedGridCell(figure), drawnFigureless(figure));
