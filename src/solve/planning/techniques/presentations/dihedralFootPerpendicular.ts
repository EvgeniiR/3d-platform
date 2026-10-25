/**
 * The dihedral angle read at the foot of a perpendicular (`dihedral.foot-perpendicular`): the height or centre, the planar
 * perpendicular to the common line, the theorem of three perpendiculars (or the median of an isosceles face), and the right
 * triangle that gives the angle. Two readings of the argument are told here: the section of a square-based pyramid through the
 * midpoints of a base side and a diagonal, and the general one, where a step introduces at most one point and adjacent steps
 * join while the rows and the note fit.
 */
import { definePresentation, type PresentationView } from '../presentationView';
import type { Application } from '../../../claim/types';
import { NOTE_BUDGET } from '../../../types';
import { joinWhileFits, noteEstimate, splitIntroductions, splitToFit } from './stepFit';

/** The section of a square-based pyramid through the midpoints of a base side and a diagonal, and its signed dihedral. */
function midpointSection(view: PresentationView): string[][] | null {
  const root = view.root;
  if (root.binding.kind !== 'angle.dihedral-realization') return null;
  const sides = [root.binding.first, root.binding.second];
  const [centre] = view.apps('square.centre');
  const [radius] = view.apps('square.midpoint-radius');
  const [midline] = view.apps('section.thales-converse');
  const [height] = view.apps('perpendicular.plane-direction');
  const [lateral] = view.bound('perpendicular.three');
  if (!centre || !radius || !midline || !height || !lateral) return null;
  const feet = view.bound('projection.foot-line').filter(({ binding }) => binding.point !== lateral.binding.point);
  const native = feet.filter(({ binding }) => sides.includes(binding.point)).map(({ app }) => app);
  const projected = feet.map(({ app }) => app).filter((app) => !native.includes(app));
  return view.stages([centre], [radius, ...native], [midline], [height, ...projected], [lateral.app]);
}

/**
 * The general reading, in the order a teacher writes it: the perpendicular PF to the plane (the height and its centre, or the
 * vertical edge) · the foot H on the common line with FH ⟂ line (a planar fact) · PH ⟂ line by the theorem of three
 * perpendiculars · the right triangle PFH, which gives the linear angle and the angle between the planes. Lengths and side
 * facts join the step that first reads them.
 */
function footPerpendicular(view: PresentationView): string[][] | null {
  const rows = view.rows;
  if (!rows) return null;
  // The estimate is conservative (a note repeats sentences): a step above the budget by a quarter is still tried.
  const noteFits = (ids: readonly string[]) => noteEstimate(ids.map((id) => view.archive.get(id)!)) <= NOTE_BUDGET * 1.25;
  // Whole sentences first (lengths with the step that reads them, then each length apart); only then a step is cut where it overflows.
  for (const cut of [false, true])
    for (const separate of [false, true]) {
      const result = steps(view, rows, separate, cut);
      if (result && result.every(noteFits)) return result;
    }
  return steps(view, rows, true, true);
}

/** The four steps of the argument; `separateLengths` makes each length the right triangle needs a step before it. */
function steps(
  view: PresentationView,
  rows: (applications: readonly Application[]) => number,
  separateLengths: boolean,
  cut: boolean,
): string[][] | null {
  const apps = view.proof.applications;
  const three = view.apps('perpendicular.three')[0];
  const triangles = apps.filter((app) => app.rule === 'angle.right-ratio' || app.rule === 'angle.right-tangent');
  // The slant line is perpendicular to the edge by the theorem of three perpendiculars, or in a pyramid by the median of its isosceles face.
  const isosceles =
    apps.some((app) => app.rule === 'metric.isosceles-altitude') && apps.some((app) => app.rule === 'pyramid.height-direction');
  if (
    !triangles.length ||
    !(three || isosceles) ||
    apps.some((app) => app.rule === 'angle.cosine' || app.rule === 'construction.translation')
  )
    return null;
  const [foot] = view.bound('projection.foot-plane');
  const height = apps.filter((app) => ['pyramid.height-direction', 'pyramid.stated-height'].includes(app.rule));
  const feet = view.apps('projection.foot-line');
  // The planar perpendicular FH to the common line is the premise of the foot of F on the line.
  const planar = feet.flatMap((app) => view.parentsOf(app, 'orthogonal-directions'));
  const lengths = separateLengths ? triangles.flatMap((triangle) => view.parentsOf(triangle, (kind) => kind.startsWith('length'))) : [];
  const fine = view.stages(
    foot ? [foot.app, ...height] : height,
    planar,
    [...feet, ...(three ? [three] : [])],
    ...lengths.map((length) => [length]),
    triangles,
    [view.root],
  );
  return joinWhileFits(
    view,
    rows,
    cut ? splitToFit(view, splitIntroductions(view, fine), 1.25, rows) : splitIntroductions(view, fine),
    three?.id,
  );
}

export const dihedralFootPerpendicular = definePresentation({
  id: 'dihedral.foot-perpendicular',
  roots: ['angle.planes', 'angle.linear-dihedral', 'angle.dihedral-realization'],
  match: (view) => midpointSection(view) ?? footPerpendicular(view),
});
