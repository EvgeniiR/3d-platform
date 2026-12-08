/**
 * Which synthetic domains rank complete rivals by the shared teaching objective (D-100). Enrollment is explicit and per
 * domain: a domain not listed as `teaching` keeps the base control objective, and one competition never mixes the two.
 * A domain is promoted only after complete substantive measurement of its declared candidate domain and a cross-family
 * evaluation of the changed winners; the reason for every `control` entry stays here, beside the table.
 */
import { teachingObjective, type TeachingObjectiveSetup } from './teachingObjective';
import { SECTION_TEACHING_WEIGHTS, TEACHING_WEIGHTS, type TeachingWeights } from './teachingQuality';
import type { CompleteProofObjective } from './types';

export const TEACHING_DOMAINS = [
  'section',
  'section-right-corner-area',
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
const GATE_MEASURED =
  'Measured on the whole task book by the optimality gate (npm run solve:optimality --enroll-all): enrolling the domains changes one winner of 198 in-scope entries, a tetrahedron-volume proof that drops a duplicated construction at equal printed steps.';
const NO_COMPETITION =
  'The domain publishes without a ranked competition of complete rivals, so the objective has nothing to rate and enrolling it would be unmeasurable.';
const LIBRARY_REVIEWED =
  'Every searched rival of the library tasks has complete teaching features, and each changed winner is equal or simpler.';
export const TEACHING_ENROLLMENT: Readonly<Record<TeachingDomain, TeachingEnrollment>> = Object.freeze({
  section: { activation: 'teaching', reason: 'Fitted and reviewed on the polyhedral section library.' },
  'section-right-corner-area': {
    activation: 'teaching',
    reason:
      'Reviewed vertex triangles with three stated perpendicular edges have a direct altitude argument and share the general-tool price.',
  },
  'section-kind': { activation: 'teaching', reason: 'Fitted and reviewed on the polyhedral section library.' },
  'angle-lines': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'angle-line-plane': { activation: 'teaching', reason: GATE_MEASURED },
  'angle-planes': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'dihedral-edge': { activation: 'teaching', reason: LIBRARY_REVIEWED },
  'distance-point-line': { activation: 'teaching', reason: GATE_MEASURED },
  'distance-point-plane': { activation: 'teaching', reason: GATE_MEASURED },
  'distance-skew-lines': { activation: 'teaching', reason: GATE_MEASURED },
  position: { activation: 'teaching', reason: GATE_MEASURED },
  perpendicular: {
    activation: 'teaching',
    reason: 'No rival is unpriced in the grid or the library, and no library winner changes.',
  },
  'segment-length': { activation: 'teaching', reason: GATE_MEASURED },
  'segment-ratio': {
    activation: 'control',
    reason: 'The section division solver has arithmetic the ledger cannot yet describe; the domain is not completely measured.',
  },
  'triangle-area': {
    activation: 'teaching',
    reason:
      'No rival is unpriced in the grid or the library; the two changed library winners keep their step counts and every pinned expectation holds.',
  },
  'tetrahedron-volume': { activation: 'teaching', reason: GATE_MEASURED },
  'solid-volume': { activation: 'teaching', reason: GATE_MEASURED },
  'solid-surface-area': { activation: 'teaching', reason: GATE_MEASURED },
  'selected-volume': { activation: 'teaching', reason: GATE_MEASURED },
  'inverse-volume': {
    activation: 'control',
    reason: NO_COMPETITION,
  },
  'trace-measure': {
    activation: 'control',
    reason: 'Complete classroom measurement of the retained trace candidates is pending. Their competition uses checked mathematical work.',
  },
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
const teachingActivation = (domain: TeachingDomain): TeachingActivation => (scoped ?? ((d) => TEACHING_ENROLLMENT[d].activation))(domain);

const RIGHT_CORNER_SECTION_WEIGHTS: TeachingWeights = Object.freeze({ ...SECTION_TEACHING_WEIGHTS, general: TEACHING_WEIGHTS.general });

/** The weights a domain ranks by when its caller names none (D-100). */
export function domainWeights(domain: TeachingDomain): TeachingWeights | undefined {
  if (domain === 'section-right-corner-area') return RIGHT_CORNER_SECTION_WEIGHTS;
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
