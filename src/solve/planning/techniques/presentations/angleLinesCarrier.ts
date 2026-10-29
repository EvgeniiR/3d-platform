/**
 * The angle between lines read in a triangle through a parallel carrier (`angle.lines.parallel-carrier`): the carriers (a
 * parallel side, a midline) come first, then the triangle with its lengths and its right angle, then the angle between the
 * lines. A step introduces at most one point; adjacent steps join while the rows and the note fit.
 */
import { definePresentation, type PresentationView } from '../presentationView';
import { foldBare, joinWhileFits, splitIntroductions, splitToFit } from './stepFit';

function carrier(view: PresentationView): string[][] | null {
  const rows = view.rows;
  // A carrier is a line of the figure; a point translated off the figure is told by the generic steps.
  if (!rows || view.root.binding.kind !== 'angle.lines' || view.proof.applications.some((app) => app.rule === 'metric.translation-length'))
    return null;
  const carriers = view.parentsOf(view.root, (kind) => kind === 'parallel-directions' || kind === 'equal-directed-segments');
  const triangle = view.parentsOf(view.root, 'angle');
  // Without a carrier the rays lie on the lines themselves, and the generic steps tell that shortly.
  if (!carriers.length || !triangle.length) return null;
  const carrierAncestors = new Set<string>();
  const visit = (id: string) => {
    if (carrierAncestors.has(id)) return;
    carrierAncestors.add(id);
    view.parents(view.archive.get(id)!).forEach((app) => visit(app.id));
  };
  carriers.forEach((app) => visit(app.id));
  // The same checked polygon supplies the parallel carrier and its right
  // inscribed angle; establish these planar facts before the spatial triangle.
  const planarAngles = view
    .apps('regular.inscribed-right-angle')
    .filter((app) =>
      app.premises.some(
        (ref) => carrierAncestors.has(ref.app) && view.archive.get(ref.app)!.outputs[ref.output].kind === 'regular-polygon',
      ),
    );
  const fine = foldBare(view, view.stages([...carriers, ...planarAngles], triangle, [view.root]));
  return joinWhileFits(view, rows, splitToFit(view, splitIntroductions(view, fine), 1, rows));
}

export const angleLinesCarrier = definePresentation({
  id: 'angle.lines.parallel-carrier',
  roots: ['angle.lines'],
  match: carrier,
});
