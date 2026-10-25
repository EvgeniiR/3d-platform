/**
 * The distance between skew lines through a common perpendicular (`distance.skew`): the perpendicular dropped inside a plane of
 * one line, why it is perpendicular to the other, its length, and the reading. The lengths a step reads fold into the step that
 * first uses them.
 */
import { definePresentation } from '../presentationView';
import { fitting, joinWhileFits } from './stepFit';

const metric = (app: { readonly rule: string }) => /^(metric|regular|area)\./.test(app.rule);

export const distanceSkew = definePresentation({
  id: 'distance.skew',
  roots: ['distance.lines-common-perpendicular'],
  match(view) {
    const rows = view.rows;
    // A prism has a reviewed teaching of its own.
    if (!rows || !view.apps('perpendicular.plane-direction').length || view.apps('definition.prism').length) return null;
    const applications = view.proof.applications;
    const events = [
      ...applications.filter((app) => app.introduces.length).map((app) => [app]),
      view.apps('perpendicular.plane-direction', 'perpendicular.two-directions', 'perpendicular.three'),
      ...applications.filter(metric).map((app) => [app]),
      [view.root],
    ];
    return fitting(view, rows, joinWhileFits(view, rows, view.stages(...events)));
  },
});
