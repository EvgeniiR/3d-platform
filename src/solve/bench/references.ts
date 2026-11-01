/**
 * Verification fixtures, drafted from task-book definitions without reading solver output.
 * Each paragraph is one proposed teaching step, including its constructions and reasons.
 * Exact checks certify selected geometric assertions, not the prose or its pedagogical grouping.
 */
import { radFromRat, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import type { SolutionMethod } from '../types';
import type { ReferenceExpected } from './references.expected';
import type { ReferenceEvidence } from './references.exact';
import { EXPANDED_REFERENCES } from './references.expanded';
import { SOLVER_DEVELOPMENT_REFERENCES } from './references.solver-development';
import { PREFERENCES } from './preferences';
import refusalsJson from './bench-refusals.json' with { type: 'json' };
import { parseRefusals } from './refusals';
import type { ReferenceYardstick } from './scorer';

export interface TeacherReference {
  readonly task: string;
  readonly method: SolutionMethod;
  readonly teacherSteps: readonly string[];
  /** Diagnostic vocabulary only; another valid argument need not use these rules. */
  readonly keyRules: readonly string[];
  readonly expected: ReferenceExpected;
  readonly evidence?: ReferenceEvidence;
  readonly validation: {
    readonly truth: 'exact-independent-checks';
    readonly scope: 'answer-and-selected-intermediates';
    readonly proofReplay: 'not-implemented';
    readonly pedagogy: 'unreviewed';
  };
  readonly provenance: {
    readonly status: 'agent-drafted/unreviewed';
    readonly source:
      | 'src/tasks/book/core.ts'
      | 'src/tasks/book/schoolCorpus.ts'
      | 'src/tasks/book/supplement1.ts'
      | 'src/tasks/book/solidPractice.ts'
      | 'src/solve/bench/references.general-source-fixtures.ts'
      | 'src/solve/bench/references.phase4-fixtures.ts'
      | 'src/solve/bench/references.coordinate-c2-fixtures.ts'
      | 'src/solve/bench/references.solid-quality-fixtures.ts'
      | 'src/solve/bench/references.solver-development.regression.test.ts';
    readonly basis: 'task-definitions';
    readonly date: '2026-10-16' | '2026-10-19';
  };
}

/** The proposed pedagogical count follows the actual paragraph grouping, never a stored budget. */
export function referenceSteps(reference: Pick<TeacherReference, 'teacherSteps'>): number {
  return reference.teacherSteps.length;
}

const squared = (n: number, d = 1): Rad => radFromRat(rat(n, d));

export type ReferenceDraft = Omit<TeacherReference, 'validation' | 'provenance'> & {
  readonly source?: TeacherReference['provenance']['source'];
  readonly date?: TeacherReference['provenance']['date'];
};

function reference({ source, date, ...data }: ReferenceDraft): TeacherReference {
  return {
    ...data,
    validation: {
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
    },
    provenance: {
      status: 'agent-drafted/unreviewed',
      source: source ?? (data.task.startsWith('school-') ? 'src/tasks/book/schoolCorpus.ts' : 'src/tasks/book/core.ts'),
      basis: 'task-definitions',
      date: date ?? '2026-10-16',
    },
  };
}

export const TEACHER_REFERENCES: readonly TeacherReference[] = [
  reference({
    task: 'school-pyramid4-far-vertex-face-distance',
    method: 'synthetic',
    teacherSteps: [
      'Let O be the intersection of the diagonals of square ABCD and M the midpoint of AB. Then O is the midpoint of AC, SO is perpendicular to the base, SO = 4, and OM = AB/2 = 3.',
      'Since OM is perpendicular to AB and SO is perpendicular to the base, AB is perpendicular to plane SOM. In the right triangle SOM, SM = sqrt(SO² + OM²) = sqrt(16 + 9) = 5.',
      'In plane SOM, draw OH perpendicular to SM, with H on SM. Both SM and the line through H parallel to AB lie in plane SAB; OH is perpendicular to both. Thus OH is perpendicular to plane SAB.',
      'Expressing the area of triangle SOM in two ways gives SM·OH = SO·OM. Hence dist(O,(SAB)) = OH = 4·3/5 = 12/5.',
      'A lies in plane SAB and O is the midpoint of AC. Orthogonal projections of A, O and C onto the plane preserve this midpoint relation, so dist(C,(SAB)) = 2·dist(O,(SAB)) = 24/5.',
    ],
    keyRules: ['perpendicular-line-plane', 'pythagoras', 'altitude-via-area', 'distance-scales-along-line'],
    expected: { quantity: 'distance', squared: squared(576, 25), tex: 'd = \\frac{24}{5}' },
  }),
  reference({
    task: 'school-pyramid4-far-vertex-face-distance',
    method: 'volume',
    teacherSteps: [
      'Let O be the centre of square ABCD and M the midpoint of AB. The height SO = 4 is perpendicular to the base. Triangle CAB is half the square, so S(CAB) = 6²/2 = 18 and V(SCAB) = S(CAB)·SO/3 = 24.',
      'Since OM = 3 and SO is perpendicular to OM, SM = sqrt(4² + 3²) = 5. The lateral triangle SAB is isosceles, so its median SM is also an altitude.',
      'Use SAB as the base of the same tetrahedron: S(SAB) = AB·SM/2 = 6·5/2 = 15. Its height from C is the required distance d.',
      'The volume formula gives d = 3V(SCAB)/S(SAB) = 3·24/15 = 24/5.',
    ],
    keyRules: ['pyramid-volume', 'pythagoras', 'isosceles-median-altitude', 'change-tetrahedron-base'],
    expected: { quantity: 'distance', squared: squared(576, 25), tex: 'd = \\frac{24}{5}' },
  }),
  reference({
    task: 'school-prism3-oblique-plane-distance',
    method: 'synthetic',
    teacherSteps: [
      'Let M and N be the midpoints of AB and A₁B₁. Since the prism is right and its base is equilateral, MNC₁C is a rectangle with MN = 8 and MC = NC₁ = sqrt(6² - 3²) = 3sqrt(3).',
      'AB is perpendicular to MC and MN, hence to plane MNC₁. In that plane draw NH perpendicular to MC₁, with H on MC₁. NH is perpendicular to MC₁ and to the line through H parallel to AB, so NH is perpendicular to plane ABC₁.',
      'A₁N is parallel to AB, a line in plane ABC₁. Distances to that plane are therefore equal along A₁N, so dist(A₁,(ABC₁)) = NH.',
      'Triangle MNC₁ is right at N, so MC₁ = sqrt(8² + (3sqrt(3))²) = sqrt(91). Its area gives MC₁·NH = MN·NC₁, hence d = 24sqrt(3)/sqrt(91) = 24sqrt(273)/91.',
    ],
    keyRules: ['perpendicular-line-plane', 'distance-along-parallel-line', 'pythagoras', 'altitude-via-area'],
    expected: { quantity: 'distance', squared: squared(1728, 91), tex: 'd = \\frac{24\\sqrt{273}}{91}' },
  }),
  reference({
    task: 'school-prism3-oblique-plane-distance',
    method: 'volume',
    teacherSteps: [
      'Let M be the midpoint of AB and N the midpoint of A₁B₁. The equilateral base gives CM = 3sqrt(3). Since CM is perpendicular to AB and to the vertical through M, it is perpendicular to plane ABB₁.',
      'C₁N is parallel and equal to CM, hence is perpendicular to plane ABB₁. Triangle AA₁B has area 6·8/2 = 24; using it as the base gives V(A₁ABC₁) = 24·3sqrt(3)/3 = 24sqrt(3).',
      'The rectangle MNC₁C gives MC₁ = sqrt(8² + (3sqrt(3))²) = sqrt(91). Because AB is perpendicular to both MC and MN, it is perpendicular to MC₁. Thus S(ABC₁) = AB·MC₁/2 = 3sqrt(91).',
      'Use ABC₁ as the base of the same tetrahedron. Its height from A₁ is d = 3V/S(ABC₁) = 3·24sqrt(3)/(3sqrt(91)) = 24sqrt(273)/91.',
    ],
    keyRules: ['perpendicular-line-plane', 'pyramid-volume', 'pythagoras', 'change-tetrahedron-base'],
    expected: { quantity: 'distance', squared: squared(1728, 91), tex: 'd = \\frac{24\\sqrt{273}}{91}' },
  }),
  reference({
    task: 'cube-distance-point-plane',
    method: 'synthetic',
    teacherSteps: [
      'Let M be the midpoint of BD. The square diagonals meet at M, so A, M, C are collinear and AM = MC = 2sqrt(2). Since BD is perpendicular to AC and to the vertical through M, BD is perpendicular to plane ACC₁.',
      'In plane ACC₁, draw AH perpendicular to the line MC₁; extend that line beyond M away from C₁ to reach H. Since AH is also perpendicular to the line through H parallel to BD, AH is perpendicular to plane BDC₁ and is the required distance.',
      'In the right triangle MCC₁, MC₁ = sqrt((2sqrt(2))² + 4²) = 2sqrt(6). Triangle AMC₁ has altitude CC₁ = 4 to the line AM, so its area is AM·CC₁/2 = 4sqrt(2).',
      'Using MC₁ as the base of triangle AMC₁ gives AH = 2S(AMC₁)/MC₁ = 8sqrt(2)/(2sqrt(6)) = 4sqrt(3)/3.',
    ],
    keyRules: ['perpendicular-line-plane', 'pythagoras', 'altitude-via-area'],
    expected: { quantity: 'distance', squared: squared(16, 3), tex: 'd = \\frac{4\\sqrt{3}}{3}' },
  }),
  reference({
    task: 'cube-distance-point-plane',
    method: 'volume',
    teacherSteps: [
      'Triangle ABD is half the square base, so S(ABD) = 4²/2 = 8. C₁ has height C₁C = 4 above its plane; thus V(ABDC₁) = 8·4/3 = 32/3.',
      'BD, BC₁ and DC₁ are diagonals of square faces, each of length 4sqrt(2). Therefore triangle BDC₁ is equilateral and S(BDC₁) = (4sqrt(2))²·sqrt(3)/4 = 8sqrt(3).',
      'Take BDC₁ as the base of this tetrahedron. Its height from A is d = 3V/S(BDC₁) = 32/(8sqrt(3)) = 4sqrt(3)/3.',
    ],
    keyRules: ['pyramid-volume', 'equilateral-triangle-area', 'change-tetrahedron-base'],
    expected: { quantity: 'distance', squared: squared(16, 3), tex: 'd = \\frac{4\\sqrt{3}}{3}' },
  }),
  reference({
    task: 'school-box-distance-diagonal-plane',
    method: 'synthetic',
    teacherSteps: [
      'In the box, AB₁ is parallel to DC₁, so B₁ lies in plane ADC₁. AD is perpendicular to AB and AA₁, hence to the face plane ABB₁.',
      'In that face, draw BH perpendicular to AB₁, with H on AB₁. BH is also perpendicular to the line through H parallel to AD. These two intersecting lines lie in plane ADC₁, so BH is perpendicular to that plane.',
      'Triangle ABB₁ is right at B. Its legs are AB = 3 and BB₁ = 12, hence AB₁ = sqrt(3² + 12²) = 3sqrt(17).',
      'Equating its two area formulas gives d = BH = AB·BB₁/AB₁ = 36/(3sqrt(17)) = 12sqrt(17)/17.',
    ],
    keyRules: ['perpendicular-line-plane', 'pythagoras', 'altitude-via-area'],
    expected: { quantity: 'distance', squared: squared(144, 17), tex: 'd = \\frac{12\\sqrt{17}}{17}' },
  }),
  reference({
    task: 'school-box-distance-intercepts',
    method: 'volume',
    teacherSteps: [
      'The three box edges at A are pairwise perpendicular, with AB = 3, AD = 4 and AA₁ = 12. Thus S(ABD) = 3·4/2 = 6 and V(ABDA₁) = 6·12/3 = 24.',
      'The face diagonals forming triangle BDA₁ satisfy BD² = 3² + 4² = 25, BA₁² = 3² + 12² = 153 and DA₁² = 4² + 12² = 160.',
      'Write u = BD, v = BA₁ and w = DA₁. Heron’s identity gives 16S(BDA₁)² = 2(u²v² + v²w² + w²u²) - (u⁴ + v⁴ + w⁴) = 2(25·153 + 153·160 + 160·25) - (25² + 153² + 160²) = 14976. Hence S(BDA₁) = 6sqrt(26).',
      'Using BDA₁ as the base of the same tetrahedron gives d = 3V/S(BDA₁) = 72/(6sqrt(26)) = 6sqrt(26)/13.',
    ],
    keyRules: ['pyramid-volume', 'pythagoras', 'heron', 'change-tetrahedron-base'],
    expected: { quantity: 'distance', squared: squared(72, 13), tex: 'd = \\frac{6\\sqrt{26}}{13}' },
  }),
  reference({
    task: 'school-pyramid4-centre-face-distance',
    method: 'synthetic',
    teacherSteps: [
      'The given midpoint O of AC is the centre of square ABCD. Let M be the midpoint of AB. Then OM = AB/2 = 3, SO = 4, and SO is perpendicular to the base.',
      'AB is perpendicular to OM and to SO, hence to plane SOM. Draw OH perpendicular to SM in plane SOM, with H on SM. OH is perpendicular to SM and to the line through H parallel to AB, so OH is perpendicular to plane SAB.',
      'The right triangle SOM gives SM = sqrt(SO² + OM²) = sqrt(16 + 9) = 5.',
      'Its area satisfies SM·OH = SO·OM. Therefore dist(O,(SAB)) = OH = 4·3/5 = 12/5.',
    ],
    keyRules: ['perpendicular-line-plane', 'pythagoras', 'altitude-via-area'],
    expected: { quantity: 'distance', squared: squared(144, 25), tex: 'd = \\frac{12}{5}' },
  }),
  reference({
    task: 'school-prism3-distance-side-face',
    method: 'synthetic',
    teacherSteps: [
      'Let M be the midpoint of AB. Since ABC is equilateral with side 6, CM is an altitude, so CM is perpendicular to AB and AM = 3.',
      'The line through M parallel to BB₁ lies in plane ABB₁ and is perpendicular to the base. CM is perpendicular to this line as well as AB, so CM is perpendicular to plane ABB₁.',
      'In right triangle AMC, CM = sqrt(AC² - AM²) = sqrt(36 - 9) = 3sqrt(3). Thus dist(C,(ABB₁)) = 3sqrt(3).',
    ],
    keyRules: ['isosceles-median-altitude', 'perpendicular-line-plane', 'pythagoras'],
    expected: { quantity: 'distance', squared: squared(27), tex: 'd = 3\\sqrt{3}' },
  }),
  reference({
    task: 'cube-line-plane',
    method: 'synthetic',
    teacherSteps: [
      'Let O be the intersection of the diagonals of square ABCD. The diagonals bisect each other, so O is the midpoint of AC and BD.',
      'The square diagonals give BD perpendicular to AC. The vertical through O is perpendicular to the base, hence to BD. Therefore BD is perpendicular to plane ACC₁.',
      'Since BD lies in BDC₁, the planes ACC₁ and BDC₁ are perpendicular. Their common line is C₁O, because O lies on BD and AC.',
      'AA₁ is parallel to CC₁, so their angles with BDC₁ are equal. The perpendicular-plane projection theorem reduces the angle of CC₁ with BDC₁ to its angle with C₁O. This identifies a projection line; O is not the perpendicular foot from C.',
      'Triangle CC₁O is right at C. The square gives CO = AC/2 = 2sqrt(2), while CC₁ = 4.',
      'Thus tan φ = CO/CC₁ = 1/sqrt(2), so φ = arctan(1/sqrt(2)); equivalently sin²φ = 1/3.',
    ],
    keyRules: [
      'diagonal-midpoint',
      'square-diagonals-perpendicular',
      'perpendicular-line-plane',
      'perpendicular-planes',
      'angle.line-plane-section',
    ],
    expected: { quantity: 'sine-angle', squared: squared(1, 3), tex: '\\varphi = \\arcsin(\\sqrt{3}/3)' },
  }),
  reference({
    task: 'cube-section-triangle',
    method: 'synthetic',
    teacherSteps: [
      'Join B to D in face ABCD, D to A₁ in face ADD₁A₁, and A₁ to B in face ABB₁A₁. Each segment is the intersection of the cutting plane with its face. They form the closed boundary BDA₁; convexity of the cube makes triangle BDA₁ the complete section.',
      'The three sides are diagonals of square faces of side 4, so BD = DA₁ = A₁B = sqrt(4² + 4²) = 4sqrt(2). Thus the section is equilateral.',
      'The equilateral triangle area formula gives S = (4sqrt(2))²·sqrt(3)/4 = 8sqrt(3).',
    ],
    keyRules: ['face-traces', 'convex-section', 'pythagoras', 'equilateral-triangle-area'],
    expected: { quantity: 'area', squared: squared(192), tex: 'S = 8\\sqrt{3}' },
  }),
  ...EXPANDED_REFERENCES.map(reference),
  ...SOLVER_DEVELOPMENT_REFERENCES.map(reference),
];

/** Already migrated point-to-plane source references; enrollment never follows a solver result. */
const POINT_PLANE_REFERENCE_TASKS = new Set([
  'school-pyramid4-far-vertex-face-distance',
  'school-prism3-oblique-plane-distance',
  'cube-distance-point-plane',
  'school-box-distance-diagonal-plane',
  'school-box-distance-intercepts',
  'school-pyramid4-centre-face-distance',
  'school-prism3-distance-side-face',
  'school-tetrahedron-height',
  'school-pyramid3-vertex-face-distance',
  'school-pyramid6-centre-side-face',
  'school-pyramid4-edge-height-ratio',
  'school-tetrahedron-half-edge-height',
]);

/** Public typed distance/angle domains; disabled families retain their separate activation gates. */
const OTHER_PUBLIC_TYPED_REFERENCE_TASKS = new Set([
  'cube-distance-point-line',
  'school-box-altitude-space-triangle',
  'cube-face-diagonals',
  'cube-midpoint-angle',
  'cube-planes-angle',
  'school-box-diagonal-base',
  'school-pyramid4-opposite-lateral-lines',
  'school-octahedron-obtuse-dihedral',
  'school-pyramid3-base-dihedral',
  'school-prism3-face-diagonal-inclination',
]);

/** The opposite edges of the regular tetrahedron: a skew-line distance with a source reference for both methods. */
const SKEW_DISTANCE_REFERENCE_TASKS = new Set(['school-tetrahedron-skew-distance']);

const DEVELOPMENT_REFERENCE_TASKS = new Set(SOLVER_DEVELOPMENT_REFERENCES.map((reference) => reference.task));

const DECLARED_REFUSALS = new Set(parseRefusals(refusalsJson).map(({ task, method }) => `${task}/${method}`));

/**
 * Existing preference bounds take precedence; other enrolled references retain their independent draft ceiling.
 * A pair the solver declares refused has no acceptance gate: the reference stays as a teacher's text, and the refusal is recorded.
 */
export const BENCHMARK_REFERENCES = TEACHER_REFERENCES.map<TeacherReference & ReferenceYardstick>((reference) => {
  if (DECLARED_REFUSALS.has(`${reference.task}/${reference.method}`)) return reference;
  const preference = PREFERENCES.find(
    (row) => row.task === reference.task && row.method === reference.method && row.chapter === undefined && !('refused' in row),
  );
  return preference && 'maxSteps' in preference
    ? {
        ...reference,
        acceptance: { basis: 'engineering-milestone', membership: 'calibration', maxSteps: preference.maxSteps },
      }
    : ((POINT_PLANE_REFERENCE_TASKS.has(reference.task) || SKEW_DISTANCE_REFERENCE_TASKS.has(reference.task)) &&
          (reference.method === 'synthetic' || reference.method === 'volume')) ||
        (OTHER_PUBLIC_TYPED_REFERENCE_TASKS.has(reference.task) && reference.method === 'synthetic') ||
        (DEVELOPMENT_REFERENCE_TASKS.has(reference.task) && reference.method === 'traces')
      ? { ...reference, acceptance: { basis: 'engineering-milestone', membership: 'calibration' } }
      : reference;
});

export const POINT_PLANE_ACCEPTANCE_REFERENCES = BENCHMARK_REFERENCES.filter(
  (reference) => POINT_PLANE_REFERENCE_TASKS.has(reference.task) && (reference.method === 'synthetic' || reference.method === 'volume'),
);

/** These source families use trace-continuation or selected-body replay, outside the ordinary angle/distance adapter. */
export const SOLVER_DEVELOPMENT_ACCEPTANCE_REFERENCES = BENCHMARK_REFERENCES.filter(
  (reference) => DEVELOPMENT_REFERENCE_TASKS.has(reference.task) && reference.acceptance,
);

export const ORDINARY_TYPED_ACCEPTANCE_REFERENCES = BENCHMARK_REFERENCES.filter(
  (reference) =>
    reference.acceptance &&
    !DEVELOPMENT_REFERENCE_TASKS.has(reference.task) &&
    (reference.method === 'synthetic' || reference.method === 'volume'),
);
