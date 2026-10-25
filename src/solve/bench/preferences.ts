/**
 * What a teacher expects the solver to print for a library task, one row per task and method
 * (and per chapter when the row is about another chapter than the task's own).
 *
 * The rows are the expected winners: the argument the printed solution stands on, the most
 * steps it may print, and a refusal where the method must not answer. A price of a rule or a
 * route is not calibrated to enforce these rows: a changed mathematical winner requires review
 * of the checked argument. Printed-step ceilings are independent readability requirements, checked at twice their length.
 * `preferences.regression.test.ts` checks every row through the application path (`solve()` on the shared
 * library input); `references.ts` enrolls matching default-chapter success bounds in the ordinary benchmark.
 */
import type { Chapter } from '../claim/types';
import type { SolutionMethod } from '../types';

/** `volume`: the proof derives the distance from an independent volume and explains this purpose in its opening paragraph. */
type PreferredArgument = 'geometric' | 'volume';

/** The refusal kinds of the code: a method that would restate what the figure gives (`bench-refusals.json`), and one a solver reports as unsupported. */
type PreferredRefusal = 'honest-method' | 'unsupported-method';

export type Preference = {
  readonly task: string;
  readonly method: SolutionMethod;
  /** Present only when the row is about a chapter other than the task's own. */
  readonly chapter?: Chapter;
  /** Why the teacher expects it, in one line. */
  readonly why: string;
} & (
  | { readonly refused: PreferredRefusal }
  | {
      readonly argument: PreferredArgument | readonly PreferredArgument[];
      /** Final printed teaching steps, including any separate method introduction; the test allows twice this length. */
      readonly maxSteps: number;
      /** A printed step title the solution contains: the textbook step that names the argument. */
      readonly step?: string;
      /** A fragment of a printed note: the theorem that the argument is named by. */
      readonly theorem?: string;
    }
);

export const PREFERENCES: readonly Preference[] = [
  {
    task: 'cube-face-diagonals',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 5,
    why: 'An existing native parallelogram transports a diagonal without auxiliary points; one Pythagorean calculation and checked right-triangle congruences establish the three sides.',
  },
  {
    task: 'cube-distance-point-line',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 4,
    why: 'The checked foot construction and complete projection arithmetic retain their finite witnesses before the distance conclusion.',
  },
  {
    task: 'cube-planes-angle',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 6,
    why: 'Both triangle areas and every required diagonal are derived before the orthogonal-projection area ratio gives the plane angle.',
  },
  {
    task: 'school-pyramid4-opposite-lateral-lines',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 5,
    why: 'The centre, perpendicular height, base diagonal and lateral sides precede the ray angle and its line-angle reading.',
  },
  {
    task: 'school-pyramid3-base-dihedral',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 6,
    why: 'The base midpoint, centre share and lateral lengths establish both perpendicular rays before their signed linear angle; long source names retain separate construction paragraphs.',
  },
  {
    task: 'cube-distance-skew',
    method: 'volume',
    argument: 'volume',
    maxSteps: 8,
    why: 'The independent tetrahedron volume, base area and point-plane distance retain the complete nonparallel witness and final line-distance reading.',
  },

  {
    task: 'supplement1-box-polyhedron-volume-face-centres',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 10,
    why: 'Unequal box dimensions retain the same complete bipyramid partition, perpendicular diagonal area and both independent heights; regular-octahedron classification is unnecessary.',
  },
  {
    task: 'supplement1-cube-polyhedron-volume-face-centres',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 10,
    why: 'The six source centres establish the middle frame; its diagonal area, complete bipyramid coverage, two heights, two pyramid formulas and total retain their explicit witnesses.',
  },
  {
    task: 'supplement1-prism-plane-bm-parallel-nk',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 5,
    why: 'Two checked trace intersections and their similarities establish the division; each finite triangle remains visible in its own teaching stage.',
  },
  {
    task: 'cube-distance-skew',
    method: 'synthetic',
    argument: 'volume',
    maxSteps: 8,
    why: 'An independent tetrahedron volume and base area give the point-plane distance; positive area certifies nonparallel directions without a numerical angle.',
  },
  {
    task: 'school-tetrahedron-half-edge-height',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 5,
    step: 'Перпендикуляр из M',
    why: 'A point at a share of the height is argued by the textbook perpendicular from it, not by a volume or by lengths.',
  },
  {
    task: 'school-pyramid4-edge-height-ratio',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 3,
    step: 'Перпендикуляр из M',
    why: 'Similarity transfers the apex height by the given lateral-edge share; no independent area or volume calculation is needed.',
  },
  {
    task: 'school-pyramid4-far-vertex-face-distance',
    method: 'synthetic',
    argument: ['geometric', 'volume'],
    maxSteps: 5,
    why: 'The perpendicular section and independent-volume argument have equal checked work: one extra foot and supporting line balance the additional area and volume calculations.',
  },
  {
    task: 'school-pyramid3-vertex-face-distance',
    method: 'synthetic',
    argument: ['geometric', 'volume'],
    maxSteps: 6,
    why: 'The perpendicular section and the independent-volume argument have equal checked mathematical work: the former constructs a foot, while the latter additionally calculates two areas and a volume.',
  },
  {
    task: 'school-prism3-oblique-plane-distance',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 5,
    why: 'The perpendicular section needs fewer distinct calculations than the independent-volume argument; its additional construction burden does not outweigh that saving under the shared proof-quality objective.',
  },
  {
    task: 'school-prism3-oblique-plane-distance',
    method: 'synthetic',
    chapter: 'perpendicularity',
    argument: 'geometric',
    maxSteps: 5,
    why: 'In the perpendicularity chapter a perpendicular section establishes the distance directly; the independent-volume argument additionally requires target-face area arithmetic.',
  },
  {
    task: 'cube-line-plane',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 6,
    why: 'The diagonal midpoint, perpendicular planes, two leg lengths and right-triangle reading form six independently navigable paragraphs; O lies on the intersection line and is not an endpoint projection foot.',
  },
  {
    task: 'cube-line-plane',
    method: 'volume',
    argument: 'volume',
    maxSteps: 9,
    why: 'An independent right-triangle base and tetrahedron volume precede the face diagonals, equilateral target base, height and final angle; the volume idea remains a separate opening.',
  },
  {
    task: 'school-box-vertex-base-line',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 2,
    theorem: 'по теореме о трёх перпендикулярах',
    why: 'The perpendicular to a line of the base is named by the theorem of three perpendiculars, with no lengths derived for it.',
  },
  {
    task: 'school-prism3-distance-side-face',
    method: 'synthetic',
    argument: 'geometric',
    maxSteps: 1,
    why: 'A lateral edge is perpendicular to the base, so the base-triangle altitude is perpendicular to the lateral face and gives the required distance.',
  },
  {
    task: 'school-box-diagonal-base',
    method: 'volume',
    refused: 'honest-method',
    why: 'The distance from the end of the diagonal to the base is the box edge the figure gives; the volume method would derive the height it starts from.',
  },
  {
    task: 'school-pyramid4-edge-base',
    method: 'volume',
    refused: 'honest-method',
    why: 'The distance from the apex to the base is the height the figure gives; the volume method would derive the height it starts from.',
  },
  {
    task: 'school-tetrahedron-height',
    method: 'volume',
    refused: 'unsupported-method',
    why: 'The height of the tetrahedron is the distance asked for; the volume method would start from it.',
  },
];
