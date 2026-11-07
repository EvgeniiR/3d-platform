import type { ReferenceEvidence } from './references.exact';
import {
  answer,
  area,
  draft,
  length,
  mean,
  mid,
  parallel,
  perpendicular,
  radicalSum,
  volume,
  type ExpandedReferenceDraft,
} from './references.fixtures';

const faceCentres: ReferenceEvidence = {
  kind: 'tetrahedron-volume',
  assumptions: ['AB=6 and AC=4 meet at 90°; D has height 9 with foot A; K,L,M,N are the centroids of BCD, ACD, ABD, ABC.'],
  constructions: [
    { name: 'K', at: mean('B', 'C', 'D') },
    { name: 'L', at: mean('A', 'C', 'D') },
    { name: 'M', at: mean('A', 'B', 'D') },
    { name: 'N', at: mean('A', 'B', 'C') },
  ],
  assertions: [
    volume('A', 'B', 'C', 'D', 1296),
    length('K', 'L', 4),
    length('K', 'M', 16, 9),
    length('K', 'N', 9),
    perpendicular('K', 'L', 'K', 'M'),
    perpendicular('K', 'N', 'K', 'L'),
    perpendicular('K', 'N', 'K', 'M'),
  ],
};
export const MEASURE_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cube-tetra-volume',
    'synthetic',
    [
      'Triangle ABD is half the square base of the cube, so S(ABD)=4²/2=8. The altitude from A₁ to its plane is the cube edge A₁A=4.',
      'The tetrahedron volume is V=S(ABD)·A₁A/3=8·4/3=32/3.',
    ],
    ['triangle-area', 'pyramid-volume'],
    answer('volume', 1024, 9, 'V = 32/3'),
    {
      kind: 'tetrahedron-volume',
      assumptions: ['The cube edge is 4.'],
      assertions: [area('A', 'B', 'D', 64), length('A', 'A1', 16), perpendicular('A', 'A1', 'A', 'B'), perpendicular('A', 'A1', 'A', 'D')],
    },
  ),
  draft(
    'school-box-oblique-triangle-area',
    'synthetic',
    [
      'AB is perpendicular to the face BCC₁B₁ and therefore to BC₁. The face diagonal is BC₁=sqrt(4²+12²)=4sqrt(10).',
      'Triangle ABC₁ is right at B, so its area is S=AB·BC₁/2=3·4sqrt(10)/2=6sqrt(10).',
    ],
    ['perpendicular-line-plane', 'pythagoras', 'triangle-area'],
    answer('area', 360, 1, 'S = 6\\sqrt{10}'),
    {
      kind: 'triangle-area',
      assumptions: ['The box edges AB, AD, AA₁ equal 3,4,12 respectively.'],
      assertions: [length('A', 'B', 9), length('B', 'C1', 160), perpendicular('A', 'B', 'B', 'C1')],
    },
  ),
  draft(
    'supplement1-tetrahedron-face-centres-volume',
    'synthetic',
    [
      'The base ABC is a right triangle of area 6·4/2=12 and the altitude DA is 9. Hence V(ABCD)=12·9/3=36.',
      'Let G be the common intersection of the four vertex-to-opposite-face-centroid segments. The centroid theorem for a tetrahedron gives AG:GK=BG:GL=CG:GM=DG:GN=3:1. Thus homothety of centre G and ratio −1/3 sends A,B,C,D to K,L,M,N.',
      'Volumes scale by the cube of the absolute ratio. Therefore V(KLMN)=36/27=4/3.',
    ],
    ['pyramid-volume', 'tetrahedron-centroid', 'similar-volume'],
    answer('volume', 16, 9, 'V = 4/3'),
    faceCentres,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-tetrahedron-face-centres-volume',
    'coordinate',
    [
      'Use A=(0,0,0), B=(6,0,0), C=(0,4,0), D=(0,0,9), justified by the right base angle and the altitude foot A.',
      'Averaging the three vertices of each face gives K=(2,4/3,3), L=(0,4/3,3), M=(2,0,3), N=(2,4/3,0).',
      'The vectors KL=(−2,0,0), KM=(0,−4/3,0), KN=(0,0,−3) have scalar triple product −8. Thus V(KLMN)=|−8|/6=4/3.',
    ],
    ['orthonormal-frame', 'centroid-coordinates', 'scalar-triple-volume'],
    answer('volume', 16, 9, 'V = 4/3'),
    faceCentres,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-prism-face-centres-triangle',
    'synthetic',
    [
      'Let E,F,G be the midpoints of AB, BC, CA. Every lateral face is a parallelogram, so its centre K,L,M is halfway from E,F,G respectively along an equal parallel lateral edge. Thus triangle KLM is a translate of EFG, even though the prism is oblique.',
      'The midpoint triangle EFG has one quarter the area of ABC. The given base sides and angle give S(ABC)=6·4·sin60°/2=6sqrt(3).',
      'Translation preserves area, so S(KLM)=S(ABC)/4=3sqrt(3)/2.',
    ],
    ['parallelogram-centre', 'translation', 'triangle-midline', 'similar-area'],
    answer('area', 27, 4, 'S = 3\\sqrt{3}/2'),
    {
      kind: 'triangle-area',
      assumptions: [
        'The oblique triangular prism has AB=6, AC=4, angle BAC=60°, height 5 and altitude foot at the midpoint of AB; K,L,M are lateral face centres.',
      ],
      assertions: [
        area('A', 'B', 'C', 108),
        length('K', 'L', 4),
        length('L', 'M', 9),
        length('M', 'K', 7),
        parallel('K', 'L', 'A', 'C'),
        parallel('L', 'M', 'B', 'A'),
      ],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'school-trapezoid-prism-volume',
    'synthetic',
    [
      'Drop a perpendicular from D to AB at H. In the isosceles trapezoid the horizontal offset AH=(8−2)/2=3, so its altitude DH=sqrt(5²−3²)=4.',
      'The base area is S(ABCD)=(8+2)·4/2=20. The prism is right and has height 6, hence V=S(ABCD)·6=120.',
    ],
    ['isosceles-trapezoid', 'pythagoras', 'prism-volume'],
    answer('volume', 14400, 1, 'V = 120'),
    {
      kind: 'solid-volume',
      assumptions: [
        'AB and CD are the parallel bases of the isosceles trapezoid, of lengths 8 and 2; both legs are 5 and the prism height is 6.',
      ],
      constructions: [{ name: 'H', at: { footLine: ['D', 'A', 'B'] } }],
      assertions: [length('A', 'H', 9), length('D', 'H', 16), length('A', 'A1', 36), area('A', 'B', 'D', 256), area('A', 'C', 'D', 16)],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'school-general-triangular-pyramid-volume',
    'coordinate',
    [
      'Put A=(0,0,0), B=(3,0,0), C=(0,4,0). Since the altitude foot is the centroid of ABC, O=(1,4/3,0) and the apex S=(1,4/3,6).',
      'The scalar triple product AB·(AC×AS)=3·4·6=72. The horizontal displacement of S does not change it.',
      'The pyramid is a tetrahedron, so its volume is |72|/6=12.',
    ],
    ['orthonormal-frame', 'centroid-coordinates', 'scalar-triple-volume'],
    answer('volume', 144, 1, 'V = 12'),
    {
      kind: 'solid-volume',
      assumptions: ['AB=3, AC=4, angle BAC=90°; S has height 6 above the centroid of ABC.'],
      constructions: [{ name: 'O', at: mean('A', 'B', 'C') }],
      assertions: [area('A', 'B', 'C', 36), length('S', 'O', 36), perpendicular('S', 'O', 'A', 'B'), perpendicular('S', 'O', 'A', 'C')],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'supplement1-tetrahedron-mn',
    'synthetic',
    [
      'M is the midpoint of AB, so the equilateral faces ABC and ABD give CM=DM=3sqrt(3). N is the midpoint of CD, so MN is the altitude of isosceles triangle CMD.',
      'Since CN=3, Pythagoras gives MN²=CM²−CN²=27−9=18. Thus MN=3sqrt(2).',
    ],
    ['isosceles-median-altitude', 'pythagoras'],
    answer('length', 18, 1, 'MN = 3\\sqrt{2}'),
    {
      kind: 'segment-length',
      assumptions: ['ABCD is a regular tetrahedron of edge 6; M and N are midpoints of AB and CD.'],
      assertions: [length('C', 'M', 27), length('D', 'M', 27), length('C', 'N', 9), perpendicular('M', 'N', 'C', 'D')],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-tetrahedron-midline',
    'synthetic',
    [
      'K and L are the midpoints of AB and AC. By the triangle midline theorem in ABC, KL is parallel to BC and KL=BC/2.',
      'Therefore the requested length ratio KL/BC is 1/2.',
    ],
    ['triangle-midline'],
    answer('ratio', 1, 4, 'KL/BC = 1/2'),
    {
      kind: 'segment-ratio',
      assumptions: ['Both points are midpoints measured in the same face ABC; the ratio is of positive lengths.'],
      assertions: [length('K', 'L', 9), length('B', 'C', 36), parallel('K', 'L', 'B', 'C')],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-tetrahedron-centroids',
    'synthetic',
    [
      'Let E be the midpoint of CD. The face centroids K and L lie on BE and AE, with EK/EB=EL/EA=1/3 by the triangle centroid theorem.',
      'Similarity in triangle EAB gives KL parallel to AB and KL/AB=1/3, the requested positive length ratio.',
    ],
    ['centroid', 'similar-triangles'],
    answer('ratio', 1, 9, 'KL/AB = 1/3'),
    {
      kind: 'segment-ratio',
      assumptions: ['ABCD is regular of edge 6; K and L are the centroids of BCD and ACD, respectively.'],
      constructions: [{ name: 'E', at: mid('C', 'D') }],
      assertions: [length('K', 'L', 4), length('A', 'B', 36), length('E', 'K', 3), length('E', 'B', 27), parallel('K', 'L', 'A', 'B')],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'pyramid4-volume',
    'synthetic',
    [
      'The base is a square of side 6, so its area is 36. The given height SO is 4, where O is the base centre.',
      'The pyramid formula gives V=S(base)·SO/3=36·4/3=48.',
    ],
    ['square-area', 'pyramid-volume'],
    answer('volume', 2304, 1, 'V = 48'),
    {
      kind: 'solid-volume',
      assumptions: ['The regular square pyramid has base side 6 and altitude 4.'],
      constructions: [{ name: 'O', at: mid('A', 'C') }],
      assertions: [area('A', 'B', 'C', 324), length('S', 'O', 16), perpendicular('S', 'O', 'A', 'B'), perpendicular('S', 'O', 'A', 'D')],
    },
  ),
  draft(
    'school-octahedron-surface-area',
    'synthetic',
    [
      'A regular octahedron has eight congruent equilateral triangular faces, each of side 4. Each face therefore has area 4²sqrt(3)/4=4sqrt(3).',
      'Adding all eight face areas gives the total surface area S=8·4sqrt(3)=32sqrt(3).',
    ],
    ['equilateral-triangle-area', 'surface-additivity'],
    answer('area', 3072, 1, 'S = 32\\sqrt{3}'),
    {
      kind: 'solid-surface-area',
      assumptions: ['The total surface includes all eight faces of a regular octahedron of edge 4.'],
      assertions: [length('A', 'B', 16), length('S', 'A', 16), length('S1', 'A', 16), area('S', 'A', 'B', 48), area('S1', 'A', 'B', 48)],
    },
  ),
  draft(
    'school-prism8-volume',
    'synthetic',
    [
      'Let O be the centre of a regular octagonal base and T the midpoint of side AB. The right triangle OTA has AT=1 and angle AOT=22.5°. The half-angle identity tan22.5°=sqrt(2)−1 gives the apothem OT=1/(sqrt(2)−1)=1+sqrt(2).',
      'The base is eight triangles of base 2 and altitude OT, so its area is 8(1+sqrt(2)). The prism height is 3, hence V=24(1+sqrt(2)).',
    ],
    ['regular-polygon-apothem', 'half-angle', 'prism-volume'],
    { quantity: 'volume', squared: radicalSum(1728, 1152, 2), tex: 'V = 24(1+\\sqrt{2})' },
    {
      kind: 'solid-volume',
      assumptions: ['The prism is right with a regular octagonal base of side 2 and height 3.'],
      constructions: [
        { name: 'O', at: mean('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H') },
        { name: 'T', at: mid('A', 'B') },
      ],
      assertions: [
        length('A', 'B', 4),
        length('A', 'A1', 9),
        { claim: 'The squared base apothem is 3+2sqrt(2)', kind: 'length2', points: ['O', 'T'], value: radicalSum(3, 2, 2) },
        perpendicular('O', 'T', 'A', 'B'),
      ],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'school-prism12-volume',
    'synthetic',
    [
      'Let O be the base centre and T the midpoint of AB. The regular dodecagon gives AT=1 and angle AOT=15°. Since tan15°=2−sqrt(3), the apothem OT=1/(2−sqrt(3))=2+sqrt(3).',
      'Twelve triangles of base 2 and altitude OT give S(base)=12(2+sqrt(3)). Multiplying by the prism height 3 gives V=36(2+sqrt(3)).',
    ],
    ['regular-polygon-apothem', 'angle-difference', 'prism-volume'],
    { quantity: 'volume', squared: radicalSum(9072, 5184, 3), tex: 'V = 36(2+\\sqrt{3})' },
    {
      kind: 'solid-volume',
      assumptions: ['The prism is right with a regular twelve-sided base of side 2 and height 3; base letters skip I and J.'],
      constructions: [
        { name: 'O', at: mean('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'K', 'L', 'M', 'N') },
        { name: 'T', at: mid('A', 'B') },
      ],
      assertions: [
        length('A', 'B', 4),
        length('A', 'A1', 9),
        { claim: 'The squared base apothem is 7+4sqrt(3)', kind: 'length2', points: ['O', 'T'], value: radicalSum(7, 4, 3) },
        perpendicular('O', 'T', 'A', 'B'),
      ],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'school-frustum-pyramid-volume',
    'coordinate',
    [
      'Place the centre of the bases on the vertical axis: the lower square has vertices (±2,±2,0) and the upper one (±1,±1,3). The lateral edges meet at S=(0,0,6), because the half-sides 2 and 1 halve between the levels 0 and 3.',
      'The pyramid on the lower base has volume 16·6/3=32, and the pyramid cut off at the top has volume 4·3/3=4. The truncated pyramid is their difference: V=32−4=28.',
    ],
    ['axis-frame', 'similar-triangles', 'pyramid-volume', 'volume-difference'],
    answer('volume', 784, 1, 'V = 28'),
    {
      kind: 'solid-volume',
      assumptions: ['The regular truncated pyramid has square bases of sides 4 and 2 and height 3.'],
      assertions: [
        length('A', 'B', 16),
        length('A1', 'B1', 4),
        length('A', 'A1', 11),
        parallel('A', 'B', 'A1', 'B1'),
        perpendicular('A', 'B', 'B', 'C'),
      ],
    },
    'src/tasks/book/solidPractice.ts',
  ),
];
