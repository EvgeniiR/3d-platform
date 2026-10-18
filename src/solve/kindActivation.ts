/**
 * Task kinds whose public family is built but not yet activated.
 *
 * A family behind a false activation flag refuses every request for its kinds, so teachers are not
 * offered an answer to them. The checks that every kind has a coordinate derivation, an authored
 * library example or a statement-focus default apply to a kind from the moment its flag turns true;
 * they read this list instead of carrying exemptions of their own, and it shrinks by itself then.
 */

import { PARTS_ACTIVATION_ENABLED } from './partsPublic';
import { PERPENDICULAR_ACTIVATION_ENABLED } from './perpendicularPublic';
import { TASK_SPECS, type TaskKind, type TaskSpec } from './types';

const PERPENDICULAR_KINDS: readonly TaskKind[] = [
  'prove-lines-perpendicular',
  'prove-line-plane-perpendicular',
  'prove-planes-perpendicular',
];

export function kindsAwaitingActivation(): readonly TaskKind[] {
  return [
    ...(PERPENDICULAR_ACTIVATION_ENABLED ? [] : PERPENDICULAR_KINDS),
    ...(PARTS_ACTIVATION_ENABLED ? [] : (['volume-ratio'] as const)),
  ];
}

/** The task kinds a teacher can choose: every kind but those awaiting activation, plus `current` when a document already holds it. */
export function offeredTaskSpecs(current?: TaskKind): TaskSpec[] {
  const awaiting = kindsAwaitingActivation();
  return TASK_SPECS.filter((spec) => spec.kind === current || !awaiting.includes(spec.kind));
}
