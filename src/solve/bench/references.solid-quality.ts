/** Independent S1 teaching drafts. Kept outside global references/scoring pending parent review. */
import type { Rad } from '../../math/rad';
import { rat, type Rat } from '../../math/rational';
import type { TeacherReference } from './references';
import type { MetricReferenceExpected } from './references.expected';
import type { ReferenceAssertion, ReferencePoint } from './references.exact';
import { area, length, mid, perpendicular, q, radicalSum } from './references.fixtures';
import type { SolidQualityId } from './references.solid-quality-fixtures';

export interface SolidRootTerm {
  readonly coefficient: Rat;
  readonly radicand: Rad;
}
export interface SolidFaceOrbit {
  readonly representative: readonly string[];
  readonly faces: readonly (readonly string[])[];
  readonly areaSquared: Rad;
}
export interface SolidQualityReference extends Omit<TeacherReference, 'expected' | 'evidence'> {
  readonly task: SolidQualityId;
  readonly expected:
    MetricReferenceExpected | { readonly quantity: 'area-root-sum'; readonly terms: readonly SolidRootTerm[]; readonly tex: string };
  readonly evidence: {
    readonly constructions: readonly { readonly name: string; readonly at: ReferencePoint }[];
    readonly assertions: readonly ReferenceAssertion[];
    readonly coincidences?: readonly { readonly point: string; readonly at: ReferencePoint }[];
    readonly polygons: readonly { readonly cycle: readonly string[]; readonly areaSquared: Rad; readonly shape?: 'rectangle' | 'square' }[];
    readonly faceOrbits?: readonly SolidFaceOrbit[];
  };
}
const base6 = ['A', 'B', 'C', 'D', 'E', 'F'];
const base8 = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const lateralPrism = (cycle: readonly string[]) =>
  cycle.map((a, i) => {
    const b = cycle[(i + 1) % cycle.length];
    return [a, b, b + '1', a + '1'];
  });
const boxFaces = [['A', 'B', 'C', 'D'], ['A1', 'B1', 'C1', 'D1'], ...lateralPrism(['A', 'B', 'C', 'D'])];
const orbit = (faces: readonly (readonly string[])[], areaSquared: Rad): SolidFaceOrbit => ({
  representative: faces[0],
  faces,
  areaSquared,
});
function draft(
  data: Omit<SolidQualityReference, 'validation' | 'provenance'>,
  source: TeacherReference['provenance']['source'] = 'src/solve/bench/references.solid-quality-fixtures.ts',
): SolidQualityReference {
  return {
    ...data,
    validation: {
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
    },
    provenance: { status: 'agent-drafted/unreviewed', source, basis: 'task-definitions', date: '2026-10-16' },
  };
}
export const SOLID_QUALITY_REFERENCES: readonly SolidQualityReference[] = [
  draft({
    task: 'box-surface',
    method: 'synthetic',
    teacherSteps: [
      'Every native face is a rectangle. AB=2, BC=3 and AA1=5 give representative areas S(ABCD)=6, S(ABB1A1)=10 and S(BCC1B1)=15. Each representative is congruent to its opposite face; these are three separate pairs.',
      'The three pairs partition the complete boundary. Thus S=2*6+2*10, followed by +2*15=62; each face occurs exactly once.',
    ],
    keyRules: ['native-rectangle', 'opposite-face-congruence', 'complete-boundary-sum'],
    expected: { quantity: 'area', squared: q(3844), tex: 'S = 62' },
    evidence: {
      constructions: [],
      assertions: [length('A', 'B', 4), length('B', 'C', 9), length('A', 'A1', 25)],
      polygons: [
        { cycle: boxFaces[0], areaSquared: q(36), shape: 'rectangle' },
        { cycle: boxFaces[2], areaSquared: q(100), shape: 'rectangle' },
        { cycle: boxFaces[3], areaSquared: q(225), shape: 'rectangle' },
      ],
      faceOrbits: [
        orbit([boxFaces[0], boxFaces[1]], q(36)),
        orbit([boxFaces[2], boxFaces[4]], q(100)),
        orbit([boxFaces[3], boxFaces[5]], q(225)),
      ],
    },
  }),
  draft({
    task: 'cube-surface',
    method: 'synthetic',
    teacherSteps: [
      'The source states AB=AD=AA1=2. Native faces are rectangles, and these three equal axial dimensions make all six faces congruent squares. One face has area S(ABCD)=2*2=4; the equality evidence is required for the six-face family.',
      'These six faces are the complete boundary, so S=6*4=24.',
    ],
    keyRules: ['native-rectangle', 'three-equal-axial-dimensions', 'complete-boundary-sum'],
    expected: { quantity: 'area', squared: q(576), tex: 'S = 24' },
    evidence: {
      constructions: [],
      assertions: [length('A', 'B', 4), length('A', 'D', 4), length('A', 'A1', 4)],
      polygons: [{ cycle: boxFaces[0], areaSquared: q(16), shape: 'square' }],
      faceOrbits: [orbit(boxFaces, q(16))],
    },
  }),
  draft(
    {
      task: 'prism6-volume',
      method: 'synthetic',
      teacherSteps: [
        'Let O be the midpoint of opposite base vertices A,D, hence the regular hexagon centre. Equal radii OA,OB subtend the central angle 360/6=60 degrees, so OAB is equilateral with OA=OB=AB=3.',
        'The central triangle has area 9*sqrt(3)/4. Six congruent central triangles partition the base, giving S(base)=27*sqrt(3)/2.',
        'The prism is right and its stated height is AA1=4. Therefore V=S(base)*AA1=54*sqrt(3).',
      ],
      keyRules: ['regular-centre', 'equilateral-central-triangle', 'regular-fan', 'prism-volume'],
      expected: { quantity: 'volume', squared: q(8748), tex: 'V = 54\\sqrt{3}' },
      evidence: {
        constructions: [{ name: 'O', at: mid('A', 'D') }],
        assertions: [
          length('O', 'A', 9),
          length('O', 'B', 9),
          length('A', 'B', 9),
          area('O', 'A', 'B', 243, 16),
          length('A', 'A1', 16),
          perpendicular('A', 'A1', 'A', 'B'),
          perpendicular('A', 'A1', 'A', 'F'),
        ],
        polygons: [{ cycle: base6, areaSquared: q(2187, 4) }],
      },
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    {
      task: 'prism6-surface-area',
      method: 'synthetic',
      teacherSteps: [
        'Let O be the midpoint of opposite base vertices A,D, hence the regular hexagon centre. Triangle OAB has equal radii and central angle 60 degrees, so it is equilateral of side 2 and area sqrt(3).',
        'Six such triangles partition the base: S(base)=6*sqrt(3). The two bases are congruent.',
        'Each native lateral face is a rectangle of sides 2 and 5. The six congruent lateral rectangles each have area 10, hence total area 60.',
        'The two bases and six lateral rectangles form the entire boundary without overlap: S=60+12*sqrt(3).',
      ],
      keyRules: ['equilateral-central-triangle', 'regular-fan', 'native-rectangle', 'complete-boundary-sum'],
      expected: { quantity: 'area', squared: radicalSum(4032, 1440, 3), tex: 'S = 60+12\\sqrt{3}' },
      evidence: {
        constructions: [{ name: 'O', at: mid('A', 'D') }],
        assertions: [length('O', 'A', 4), length('O', 'B', 4), length('A', 'B', 4), area('O', 'A', 'B', 3), length('B', 'B1', 25)],
        polygons: [
          { cycle: base6, areaSquared: q(108) },
          { cycle: lateralPrism(base6)[0], areaSquared: q(100), shape: 'rectangle' },
        ],
        faceOrbits: [orbit([base6, base6.map((p) => p + '1')], q(108)), orbit(lateralPrism(base6), q(100))],
      },
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    {
      task: 'school-octahedron-volume',
      method: 'synthetic',
      teacherSteps: [
        'The native equator ABCD and central quadrilaterals SAS1C and SBS1D are squares. Let O be the midpoint of AC. Square diagonals bisect each other: the first central square makes O the midpoint of SS1; the second makes it the midpoint of BD as well. SS1 is perpendicular to both intersecting equatorial diagonals AC and BD, hence to the equator.',
        'In square SAS1C of side 3, each half-diagonal has squared length 9/2. Thus the two pole heights OS and OS1 are separately justified as 3/sqrt(2).',
        'The equator is a square of side 3, so its area is 9.',
        'The equator partitions the octahedron into two square pyramids with disjoint interiors. Their volumes sum to 9*(OS+OS1)/3=9*sqrt(2).',
      ],
      keyRules: ['central-square-diagonals', 'line-plane-perpendicularity', 'square-half-diagonal', 'two-pyramid-volume'],
      expected: { quantity: 'volume', squared: q(162), tex: 'V = 9\\sqrt{2}' },
      evidence: {
        constructions: [{ name: 'O', at: mid('A', 'C') }],
        coincidences: [
          { point: 'O', at: mid('B', 'D') },
          { point: 'O', at: mid('S', 'S1') },
        ],
        assertions: [
          length('O', 'S', 9, 2),
          length('O', 'S1', 9, 2),
          perpendicular('S', 'S1', 'A', 'C'),
          perpendicular('S', 'S1', 'B', 'D'),
        ],
        polygons: [
          ['A', 'B', 'C', 'D'],
          ['S', 'A', 'S1', 'C'],
          ['S', 'B', 'S1', 'D'],
        ].map((cycle) => ({ cycle, areaSquared: q(81), shape: 'square' as const })),
      },
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft({
    task: 'pyramid8-surface',
    method: 'synthetic',
    teacherSteps: [
      'Let O be the midpoint of opposite vertices A,E, hence the centre of the regular octagonal base.',
      'Separately introduce M as the midpoint of AB. The half central angle AOM is 22.5 degrees and AM=1. Thus OM=1/tan(22.5 degrees)=1+sqrt(2), OM squared=3+2*sqrt(2), and OM is perpendicular to AB.',
      'The stated height SO=3 is perpendicular to the base and hence to OM. Pythagoras gives SM squared=9+(3+2*sqrt(2))=12+2*sqrt(2). O is the plane foot of S and M is the line foot of O on AB; since AB lies in the base, the three-perpendicular theorem gives SM perpendicular to AB.',
      'The positive altitude SM gives S(SAB)=AB*SM/2=sqrt(12+2*sqrt(2)). The eight lateral triangles are congruent by the regular pyramid structure.',
      'The base is eight triangles of base 2 and altitude OM, so its area is 8(1+sqrt(2)). Adding the base and all eight lateral triangles gives S=8+8*sqrt(2), followed by +8*sqrt(12+2*sqrt(2)). This retains the positive roots without squaring the complete answer.',
    ],
    keyRules: ['regular-apothem', 'pythagoras', 'three-perpendiculars', 'base-altitude-area', 'complete-boundary-sum'],
    expected: {
      quantity: 'area-root-sum',
      terms: [
        { coefficient: rat(1), radicand: radicalSum(192, 128, 2) },
        { coefficient: rat(8), radicand: radicalSum(12, 2, 2) },
      ],
      tex: 'S = 8+8\\sqrt{2}+8\\sqrt{12+2\\sqrt{2}}',
    },
    evidence: {
      constructions: [
        { name: 'O', at: mid('A', 'E') },
        { name: 'M', at: mid('A', 'B') },
      ],
      assertions: [
        length('A', 'M', 1),
        length('S', 'O', 9),
        { claim: 'Squared apothem OM is 3+2sqrt(2)', kind: 'length2', points: ['O', 'M'], value: radicalSum(3, 2, 2) },
        { claim: 'Squared lateral altitude SM is 12+2sqrt(2)', kind: 'length2', points: ['S', 'M'], value: radicalSum(12, 2, 2) },
        perpendicular('O', 'M', 'A', 'B'),
        perpendicular('S', 'O', 'O', 'M'),
        perpendicular('S', 'O', 'A', 'B'),
        perpendicular('S', 'O', 'A', 'H'),
        perpendicular('S', 'M', 'A', 'B'),
      ],
      polygons: [
        { cycle: base8, areaSquared: radicalSum(192, 128, 2) },
        { cycle: ['S', 'A', 'B'], areaSquared: radicalSum(12, 2, 2) },
      ],
      faceOrbits: [
        orbit([base8], radicalSum(192, 128, 2)),
        orbit(
          base8.map((a, i) => [a, base8[(i + 1) % 8], 'S']),
          radicalSum(12, 2, 2),
        ),
      ],
    },
  }),
];
