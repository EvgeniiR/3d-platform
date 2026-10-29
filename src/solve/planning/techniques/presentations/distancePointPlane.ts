/**
 * The distance of a point to a plane through a perpendicular (`distance.point-plane`): first what makes a line perpendicular to
 * a plane of the figure (a plane perpendicular to a plane through a line of it, or a line perpendicular to two lines of a
 * plane), then why the dropped line is perpendicular to the target plane, then its length and the distance. The centres, the
 * midpoints and the lengths a step reads fold into the step that first uses them.
 */
import { definePresentation } from '../presentationView';
import { medianPlaneDistance } from '../medianPlaneDistance';
import { fitting, joinWhileFits } from './stepFit';

const GROUNDS = ['perpendicular.planes', 'perpendicular.two-directions', 'perpendicular.three'] as const;
const FEET = ['perpendicular.plane-section', 'perpendicular.parallel-normal', 'projection.foot-plane'] as const;

export const distancePointPlane = definePresentation({
  id: 'distance.point-plane',
  roots: ['distance.from-foot'],
  match(view) {
    const rows = view.rows,
      feet = view.apps(...FEET);
    if (!rows || !feet.length || !view.apps(...GROUNDS).length) return null;
    // A single checked median and normal criterion have one shared bounded mathematical paragraph in both distance renderers.
    if (medianPlaneDistance(view.proof) && rows(view.proof.applications) <= 9) return [view.proof.applications.map((app) => app.id)];
    // What the perpendicularity of the dropped line stands on (an isosceles median, a regular side's altitude) is stated before it.
    const ancestors = new Set<string>(),
      queue = [...feet];
    for (let at = 0; at < queue.length; at++)
      for (const parent of view.parents(queue[at])) if (!ancestors.has(parent.id)) (ancestors.add(parent.id), queue.push(parent));
    const metric = (app: { readonly rule: string }) => /^(metric|regular|area)\./.test(app.rule);
    const applications = view.proof.applications;
    // Adjacent events join while a step introduces at most one point and its rows and note fit.
    const events = [
      ...applications.filter((app) => app.introduces.length).map((app) => [app]),
      view.apps('perpendicular.plane-direction', 'pyramid.height-direction'),
      view.apps('perpendicular.two-directions', 'perpendicular.three'),
      ...applications.filter((app) => metric(app) && ancestors.has(app.id)).map((app) => [app]),
      view.apps('perpendicular.planes'),
      feet,
      ...applications.filter(metric).map((app) => [app]),
    ];
    return fitting(view, rows, joinWhileFits(view, rows, view.stages(...events)));
  },
});
