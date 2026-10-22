/**
 * Which synthetic domains rank complete rivals by the shared teaching objective (D-100). Enrollment is explicit and per
 * domain: a domain not listed as `teaching` keeps the base control objective, and one competition never mixes the two.
 * A domain is promoted only after complete substantive measurement of its declared candidate domain and a cross-family
 * evaluation of the changed winners; the reason for every `control` entry stays here, beside the table.
 */
import { teachingObjective, type TeachingObjectiveSetup } from './teachingObjective';
import type { TeachingWeights } from './teachingQuality';
import type { CompleteProofObjective } from './types';

export const TEACHING_DOMAINS = [
  'section',
  'section-kind',
  'angle-lines',
  'angle-line-plane',
  'angle-planes',
  'dihedral-edge',
  'distance-point-line',
  'distance-point-plane',
  'distance-skew-lines',
  'position',
  'perpendicular',
  'segment-length',
  'segment-ratio',
  'triangle-area',
  'tetrahedron-volume',
  'solid-volume',
  'solid-surface-area',
  'selected-volume',
  'inverse-volume',
  'trace-measure',
] as const;
export type TeachingDomain = (typeof TEACHING_DOMAINS)[number];
export type TeachingActivation = 'teaching' | 'control';
export interface TeachingEnrollment {
  readonly activation: TeachingActivation;
  readonly reason: string;
}
const CONTROL = 'Not yet evaluated across families; the control objective stays in force.';
const LIBRARY_REVIEWED =
  'Every searched rival of the library tasks has complete teaching features, and each changed winner is equal or simpler.';
export const TEACHING_ENROLLMENT: Readonly<Record<TeachingDomain, TeachingEnrollment>> = Object.freeze({
  section: { activation: 'teaching', reason: 'Fitted and reviewed on the polyhedral section library.' },
  'section-kind': { activation: 'teaching', reason: 'Fitted and reviewed on the polyhedral section library.' },
  'angle-lines': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'angle-line-plane': {
    activation: 'control',
    reason: 'The teaching winner is the simpler computation but prints more cards in some tasks; decided with presentation grouping.',
  },
  'angle-planes': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'dihedral-edge': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'distance-point-line': { activation: 'control', reason: CONTROL },
  'distance-point-plane': { activation: 'control', reason: CONTROL },
  'distance-skew-lines': { activation: 'control', reason: CONTROL },
  position: { activation: 'control', reason: CONTROL },
  perpendicular: { activation: 'control', reason: CONTROL },
  'segment-length': { activation: 'control', reason: CONTROL },
  'segment-ratio': {
    activation: 'control',
    reason: 'The section division solver has arithmetic the ledger cannot yet describe; the domain is not completely measured.',
  },
  'triangle-area': { activation: 'control', reason: CONTROL },
  'tetrahedron-volume': { activation: 'control', reason: CONTROL },
  'solid-volume': { activation: 'control', reason: CONTROL },
  'solid-surface-area': { activation: 'control', reason: CONTROL },
  'selected-volume': { activation: 'control', reason: CONTROL },
  'inverse-volume': { activation: 'control', reason: CONTROL },
  'trace-measure': { activation: 'control', reason: CONTROL },
});

/** Engineering seam for offline measurement: a scoped activation that replaces the table, never a production input. */
let scoped: ((domain: TeachingDomain) => TeachingActivation) | undefined;
export function withTeachingActivation<T>(activation: (domain: TeachingDomain) => TeachingActivation, run: () => T): T {
  const outer = scoped;
  scoped = activation;
  try {
    return run();
  } finally {
    scoped = outer;
  }
}
export const teachingActivation = (domain: TeachingDomain): TeachingActivation =>
  (scoped ?? ((d) => TEACHING_ENROLLMENT[d].activation))(domain);

/**
 * The one entry through which an adapter declares its objective. `explicit` is the caller's override: null forces the
 * control objective, weights force the teaching objective with them, absent follows the enrollment table.
 */
export function enrolledObjective(
  domain: TeachingDomain,
  setup: TeachingObjectiveSetup,
  explicit?: TeachingWeights | null,
): CompleteProofObjective | undefined {
  if (explicit === null) return undefined;
  if (explicit === undefined && teachingActivation(domain) !== 'teaching') return undefined;
  return teachingObjective({ ...setup, ...(explicit ? { weights: explicit } : {}) });
}
