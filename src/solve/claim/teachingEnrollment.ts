/**
 * Which synthetic domains rank complete rivals by the shared teaching objective (D-100). Enrollment is explicit and per
 * domain: a domain not listed as `teaching` keeps the base control objective, and one competition never mixes the two.
 * A domain is promoted only after complete substantive measurement of its declared candidate domain and a cross-family
 * evaluation of the changed winners; the reason for every `control` entry stays here, beside the table.
 */
import { teachingObjective, type TeachingObjectiveSetup } from './teachingObjective';
import { SECTION_TEACHING_WEIGHTS, type TeachingWeights } from './teachingQuality';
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
    reason:
      'Fully priced, but the teaching winner prints one more step in three library tasks (pyramid-lateral-edge-angle 4 to 5, school-box-diagonal-base 2 to 3, school-prism6-ratio-diagonal 4 to 5); decided with presentation grouping.',
  },
  'angle-planes': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'dihedral-edge': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'distance-point-line': {
    activation: 'control',
    reason:
      'Fully priced, but the teaching winner replaces the three-perpendiculars proof of school-box-vertex-base-line by the metric foot and worsens cube-distance-point-line in mathematical quality (12 to 13); both are pinned expectations.',
  },
  'distance-point-plane': {
    activation: 'control',
    reason:
      'Fully priced, but the teaching winner prints more steps in four library tasks (cube-distance-point-plane 4 to 7, school-pyramid4-edge-height-ratio 3 to 4, school-tetrahedron-half-edge-height 5 to 6) and moves the height-share and source sweeps and three pinned preferences.',
  },
  'distance-skew-lines': {
    activation: 'control',
    reason:
      'Fully priced, but the teaching winner prints cube-distance-skew in 8 steps instead of 7, worsens the quality ceilings of two acceptance tasks and moves the qualitative-plane witness tests.',
  },
  position: {
    activation: 'control',
    reason: 'Fully priced, but the teaching winner takes 13 steps for D1C/AB1 in the prism skew-diagonal sweep, over its pinned ceiling.',
  },
  perpendicular: {
    activation: 'teaching',
    reason: 'No rival is unpriced in the grid or the library, and no library winner changes.',
  },
  'segment-length': { activation: 'control', reason: CONTROL },
  'segment-ratio': {
    activation: 'control',
    reason: 'The section division solver has arithmetic the ledger cannot yet describe; the domain is not completely measured.',
  },
  'triangle-area': {
    activation: 'teaching',
    reason:
      'No rival is unpriced in the grid or the library; the two changed library winners keep their step counts and every pinned expectation holds.',
  },
  'tetrahedron-volume': {
    activation: 'control',
    reason:
      'Fully priced, but the teaching winner prints cube-tetra-volume in 3 steps instead of 2 (mathematical quality 5 to 8) and moves the pinned cube tetrahedron-volume root test.',
  },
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

/** The weights a domain ranks by when its caller names none: sections keep their family profile (D-100). */
export function domainWeights(domain: TeachingDomain): TeachingWeights | undefined {
  return domain === 'section' || domain === 'section-kind' ? SECTION_TEACHING_WEIGHTS : undefined;
}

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
  const weights = explicit ?? domainWeights(domain);
  return teachingObjective({ ...setup, ...(weights ? { weights } : {}) });
}
