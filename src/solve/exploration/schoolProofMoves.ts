/** Mathematical move boundaries. Neither rule print mode nor ordinary card layout participates. */
import type { Application, RuleSpec } from '../claim/types';

const SUPPORT = new Set([
  'section.plane-definition',
  'section.native-face',
  'section.noncollinear',
  'section.noncollinear-area',
  'section.noncollinear-transfer',
  'section.nonparallel',
  'section.nonparallel-transfer',
  'section.thales-nonparallel',
  'section.collinear-directions',
  'section.parallel-membership',
  'section.direction-contained',
  'section.direction-transfer',
  'section.plane-direction-transfer',
  'parallel.on-line',
  'position.native-outside',
  'position.division-outside',
  'position.parallel-carrier-outside',
]);

export function isSchoolProofMove(app: Application, rule: RuleSpec, root: string): boolean {
  if (app.introduces.length || app.id === root) return true;
  if (app.rule === 'section.boundary') return true;
  if (app.rule.startsWith('incidence.') || SUPPORT.has(app.rule)) return false;
  // Definitions transport a claim or read a result. Their first mathematical
  // consumer owns the transport, while a final task reading remains its own move.
  return rule.family !== 'definition';
}
