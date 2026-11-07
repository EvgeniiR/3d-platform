/**
 * Steps that only restate premises. A midpoint, the foot of a perpendicular or the membership of a point
 * in a plane says what the figure and the steps before it already say; it is a step of its own only when it
 * has something to prove. Such a block joins the first block that uses it, and the joined step defines the
 * point it introduces.
 */
import type { Application } from '../claim/types';

/** Applications that carry no calculation: they name a premise, a definition or a membership. */
const trivial = (app: Application): boolean =>
  app.rule === 'source.admit' || app.rule.startsWith('incidence.') || app.rule.startsWith('definition.');

/** Applications that restate a construction or a membership the consumer relies on. */
const RESTATING = new Set([
  'construction.midpoint',
  'construction.foot-line',
  'projection.foot-line',
  'projection.foot-plane',
  'perpendicular.plane-direction',
]);

/** Whether the application only restates: a premise, a definition or one of the restating constructions. */
const restates = (app: Application): boolean => trivial(app) || RESTATING.has(app.rule);

/** Whether a step made of these applications has nothing to prove. */
export const premiseOnly = (applications: readonly Application[]): boolean =>
  applications.every(restates) && applications.some((app) => RESTATING.has(app.rule));

/** Whether joining groups leaves the dependencies between the remaining groups acyclic. */
