/**
 * The angle between a line and a plane read in the right triangle of a point, its foot and the point where the line meets the
 * plane (`angle.line-plane.foot-projection`, and the native projection recipes that end the same way): the perpendicular to the
 * plane with its foot comes first, then the lengths of the triangle, then the angle. A step introduces at most one point;
 * adjacent steps join while the rows and the note fit.
 */
import { definePresentation, type PresentationView } from '../presentationView';
import { NOTE_BUDGET } from '../../../types';
import { calibrated, foldBare, joinWhileFits, noteEstimate, splitIntroductions, splitToFit } from './stepFit';

const MAX_STEPS = 5;

function foot(view: PresentationView): string[][] | null {
  const rows = view.rows;
  // A step is joined by its estimated note: a proof with a theorem of unknown length is left to the generic steps.
  if (!rows || !calibrated(view.proof.applications)) return null;
  const perpendicular = view.parentsOf(view.root, (kind) => kind === 'foot-plane' || kind === 'distance-sq');
  const triangle = view.parentsOf(view.root, (kind) => kind === 'length-sq' || kind === 'angle');
  if (!perpendicular.length || !triangle.length) return null;
  // The perpendicular opens the argument, or closes it with the angle when the lengths already carry the construction.
  const parallel = view.parentsOf(view.root, (kind) => kind === 'parallel-directions' || kind === 'equal-directed-segments');
  const stagings = [
    view.stages(perpendicular, triangle, [view.root]),
    view.stages(triangle, [...perpendicular, view.root]),
    // A line replaced by its parallel carrier is told first, then the triangle that reads the angle.
    ...(parallel.length
      ? [view.stages(parallel, triangle, [...perpendicular, view.root]), view.stages(parallel, perpendicular, triangle, [view.root])]
      : []),
  ];
  const told = stagings.map((fine) => joinWhileFits(view, rows, splitToFit(view, splitIntroductions(view, foldBare(view, fine)), 1, rows)));
  // A step the estimate puts over the note budget would be rejected by the render: the generic steps tell such a proof.
  // A longer argument carries theorems whose sentences are not calibrated: the generic steps tell it.
  const fitting = told
    .filter((steps) => steps.length <= MAX_STEPS)
    .filter((steps) => steps.every((step) => noteEstimate(step.map((id) => view.archive.get(id)!)) <= NOTE_BUDGET));
  return fitting.length ? fitting.reduce((best, steps) => (steps.length < best.length ? steps : best)) : null;
}

export const angleLinePlaneFoot = definePresentation({
  id: 'angle.line-plane.foot-projection',
  roots: ['angle.line-plane-projection', 'angle.line-plane-distance'],
  match: foot,
});
