import type { ReferenceEvidence } from './references.exact';
import { answer, along, area, dot, draft, length, mid, parallel, perpendicular, type ExpandedReferenceDraft } from './references.fixtures';

const boxDiagonal: ReferenceEvidence = {
  kind: 'section',
  assumptions: ['The box has edges AB=3, AD=4, AA₁=12; the section includes its entire boundary.'],
  section: ['A', 'C', 'C1', 'A1'],
  assertions: [length('A', 'C', 25), length('A', 'A1', 144), perpendicular('A', 'C', 'A', 'A1'), area('A', 'C', 'A1', 900)],
};
const squareTrapezoid: ReferenceEvidence = {
  kind: 'section',
  assumptions: ['The regular square pyramid has base side 6 and altitude 4; M is the midpoint of SC.'],
  constructions: [
    { name: 'L', at: mid('S', 'D') },
    { name: 'E', at: mid('A', 'B') },
    { name: 'F', at: mid('M', 'L') },
  ],
  section: ['A', 'B', 'M', 'L'],
  assertions: [
    parallel('A', 'B', 'L', 'M'),
    length('A', 'B', 36),
    length('L', 'M', 9),
    length('E', 'F', 97, 4),
    perpendicular('E', 'F', 'A', 'B'),
  ],
};
const tetraSquare: ReferenceEvidence = {
  kind: 'section',
  assumptions: ['The tetrahedron is regular of edge 6; M, N, K are midpoints of AB, AC, CD.'],
  constructions: [{ name: 'L', at: mid('B', 'D') }],
  section: ['M', 'N', 'K', 'L'],
  assertions: [
    length('M', 'N', 9),
    length('N', 'K', 9),
    parallel('M', 'N', 'L', 'K'),
    parallel('N', 'K', 'M', 'L'),
    perpendicular('M', 'N', 'N', 'K'),
  ],
};
export const SECTION_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cube-section-triangle',
    'traces',
    [
      'Draw the trace BD on the bottom face, DA₁ on face ADD₁A₁, and A₁B on face ABB₁A₁. The three traces close to triangle BDA₁; each is the full chord of its face, so convexity makes this the entire cut.',
      'Each side is a diagonal of a square of side 4, hence is 4sqrt(2). The equilateral section has area S=(4sqrt(2))²sqrt(3)/4=8sqrt(3).',
    ],
    ['face-traces', 'convex-section', 'equilateral-triangle-area'],
    answer('area', 192, 1, 'S = 8\\sqrt{3}'),
    {
      kind: 'section',
      assumptions: ['The cube edge is 4; the plane passes through B, D, A₁.'],
      section: ['B', 'D', 'A1'],
      assertions: [length('B', 'D', 32), length('D', 'A1', 32), length('A1', 'B', 32)],
    },
  ),
  draft(
    'school-box-diagonal-section',
    'synthetic',
    [
      'AC and A₁C₁ are diagonals of the parallel bases. The verticals AA₁ and CC₁ lie in the cutting plane, so ACC₁A₁ is the complete section, bounded by traces on the bases and lateral faces.',
      'The section is a rectangle because the prism is right. Its sides are AC=sqrt(3²+4²)=5 and AA₁=12, so S=5·12=60.',
    ],
    ['parallel-face-traces', 'rectangle-section', 'pythagoras'],
    answer('area', 3600, 1, 'S = 60'),
    boxDiagonal,
  ),
  draft(
    'school-box-diagonal-section',
    'coordinate',
    [
      'Take A=(0,0,0), B=(3,0,0), D=(0,4,0), A₁=(0,0,12). The plane through A, C=(3,4,0), A₁ is 4x−3y=0.',
      'Intersecting with the twelve edges yields exactly A, C, C₁=(3,4,12), A₁ in cyclic order. No other edge supplies a point, so this quadrilateral is the full section.',
      'Adjacent vectors AC=(3,4,0) and AA₁=(0,0,12) have cross product (48,−36,0). Its length is sqrt(48²+36²)=60, the parallelogram area.',
    ],
    ['plane-equation', 'edge-intersections', 'cross-product-area'],
    answer('area', 3600, 1, 'S = 60'),
    boxDiagonal,
  ),
  draft(
    'school-box-triangular-section',
    'traces',
    [
      'Join B to D in the base, D to A₁ in face ADD₁A₁, and A₁ to B in face ABB₁A₁. These full face chords close the section BDA₁; convexity excludes an additional component.',
      'Pythagoras on the three faces gives BD²=3²+4²=25, DA₁²=4²+12²=160, and A₁B²=12²+3²=153.',
      'For squared side lengths x=25, y=160, z=153, Heron’s identity gives 16S²=2xy+2yz+2zx−x²−y²−z²=14976. Therefore S=6sqrt(26).',
    ],
    ['face-traces', 'pythagoras', 'heron'],
    answer('area', 936, 1, 'S = 6\\sqrt{26}'),
    {
      kind: 'section',
      assumptions: ['The box edges are AB=3, AD=4, AA₁=12.'],
      section: ['B', 'D', 'A1'],
      assertions: [length('B', 'D', 25), length('D', 'A1', 160), length('A1', 'B', 153)],
    },
  ),
  draft(
    'school-pyramid4-parallel-midsection',
    'synthetic',
    [
      'Let L be the midpoint of SD. The midline theorem in faces SAB, SBC, SCD and SDA gives MN parallel to AB, NK parallel to BC, KL parallel to CD and LM parallel to DA. These face traces close the complete section MNKL.',
      'Homothety with centre S and ratio 1/2 maps ABCD onto MNKL. Hence the section is a square of side 3 and its area is S=(1/2)²·6²=9.',
    ],
    ['triangle-midline', 'homothety', 'similar-area'],
    answer('area', 81, 1, 'S = 9'),
    {
      kind: 'section',
      assumptions: ['The regular square pyramid has base side 6; M, N, K are the midpoints of SA, SB, SC.'],
      constructions: [{ name: 'L', at: mid('S', 'D') }],
      section: ['M', 'N', 'K', 'L'],
      assertions: [length('M', 'N', 9), length('N', 'K', 9), perpendicular('M', 'N', 'N', 'K'), parallel('M', 'N', 'A', 'B')],
    },
  ),
  draft(
    'school-pyramid4-trapezoid-section',
    'synthetic',
    [
      'AB is parallel to CD. The cutting plane therefore meets face SCD through M on a line parallel to CD, reaching L, the midpoint of SD. The traces AB, BM, ML and LA form the full trapezoid section.',
      'Let E and F be the midpoints of AB and LM, and let O be the base centre. The midpoint theorem gives LM=3. F is halfway from S to the midpoint of CD, so its height above the base is 2 and its base projection lies 9/2 from E along the perpendicular to AB.',
      'EF is perpendicular to the parallel bases AB and LM. Pythagoras gives EF=sqrt((9/2)²+2²)=sqrt(97)/2.',
      'The trapezoid area is S=(AB+LM)·EF/2=(6+3)sqrt(97)/4=9sqrt(97)/4.',
    ],
    ['parallel-face-traces', 'triangle-midline', 'pythagoras', 'trapezoid-area'],
    answer('area', 7857, 16, 'S = 9\\sqrt{97}/4'),
    squareTrapezoid,
  ),
  draft(
    'school-pyramid4-trapezoid-section',
    'coordinate',
    [
      'Use A=(0,0,0), B=(6,0,0), C=(6,6,0), D=(0,6,0), S=(3,3,4). Since M is the midpoint of SC, M=(9/2,9/2,2). The cutting plane through AB and M is 4y−9z=0.',
      'Its intersections with the pyramid edges are exactly A, B, M and L=(3/2,9/2,2), the midpoint of SD, in that cyclic order.',
      'AB and LM are parallel with lengths 6 and 3. Their perpendicular separation is sqrt((9/2)²+2²)=sqrt(97)/2. Thus S=(6+3)sqrt(97)/4=9sqrt(97)/4.',
    ],
    ['orthonormal-frame', 'plane-equation', 'edge-intersections', 'trapezoid-area'],
    answer('area', 7857, 16, 'S = 9\\sqrt{97}/4'),
    squareTrapezoid,
  ),
  draft(
    'school-tetrahedron-midpoint-square-section',
    'synthetic',
    [
      'Let L be the midpoint of BD. The midline theorem in the four faces gives MN parallel to BC, NK parallel to AD, KL parallel to BC and LM parallel to AD. These face chords close the complete section MNKL.',
      'Opposite edges BC and AD are perpendicular: the medians from A and D to the midpoint of BC are both perpendicular to BC, so BC is perpendicular to their plane. Consequently MN is perpendicular to NK.',
      'Every section side is half an edge, hence has length 3. The parallelogram MNKL is therefore a square with area S=9.',
    ],
    ['triangle-midline', 'perpendicular-line-plane', 'square-area'],
    answer('area', 81, 1, 'S = 9'),
    tetraSquare,
  ),
  draft(
    'school-tetrahedron-midpoint-square-section',
    'coordinate',
    [
      'Choose A=(0,0,0), B=(6,0,0), C=(3,3sqrt(3),0). The equal edges from D put its projection at the base centroid, so D=(3,sqrt(3),2sqrt(6)).',
      'The given midpoints are M=(3,0,0), N=(3/2,3sqrt(3)/2,0), K=(3,2sqrt(3),sqrt(6)). The plane through them intersects the six tetrahedron edges exactly at M,N,K and L=(9/2,sqrt(3)/2,sqrt(6)), the midpoint of BD.',
      'Opposite side vectors of MNKL agree. Adjacent vectors MN=(−3/2,3sqrt(3)/2,0) and NK=(3/2,sqrt(3)/2,sqrt(6)) have squared lengths 9 and scalar product 0. The complete section is a square of area 9.',
    ],
    ['orthonormal-frame', 'edge-intersections', 'scalar-product', 'square-area'],
    answer('area', 81, 1, 'S = 9'),
    tetraSquare,
  ),
  draft(
    'school-octahedron-equatorial-section',
    'synthetic',
    [
      'The plane ABC contains the equatorial square ABCD. The upper and lower apices lie on opposite sides, and every incident edge meets that plane only at an equatorial vertex. Thus the entire section is ABCD.',
      'Its side is the octahedron edge 4, so the square section has area S=4²=16.',
    ],
    ['convex-section', 'square-area'],
    answer('area', 256, 1, 'S = 16'),
    {
      kind: 'section',
      assumptions: ['S and S₁ are the opposite apices of a regular octahedron of edge 4.'],
      section: ['A', 'B', 'C', 'D'],
      assertions: [length('A', 'B', 16), length('B', 'C', 16), perpendicular('A', 'B', 'B', 'C'), parallel('A', 'B', 'D', 'C')],
    },
  ),
  draft(
    'school-prism6-short-diagonal-section',
    'synthetic',
    [
      'The cutting plane contains the vertical AA₁ and base chord AC. Its traces on the parallel bases are AC and A₁C₁; the lateral boundary segments are AA₁ and CC₁. They close the full rectangle ACC₁A₁.',
      'In the regular hexagon, triangle ABC has sides AB=BC=4 and angle ABC=120°. The cosine rule gives AC²=16+16−32cos120°=48.',
      'The rectangle has height 3, so S=AC·AA₁=4sqrt(3)·3=12sqrt(3).',
    ],
    ['parallel-face-traces', 'cosine-rule', 'rectangle-area'],
    answer('area', 432, 1, 'S = 12\\sqrt{3}'),
    {
      kind: 'section',
      assumptions: ['The regular hexagonal prism is right, with base side 4 and lateral edge 3.'],
      section: ['A', 'C', 'C1', 'A1'],
      assertions: [length('A', 'C', 48), length('A', 'A1', 9), perpendicular('A', 'C', 'A', 'A1'), area('A', 'C', 'A1', 108)],
    },
  ),
  draft(
    'school-pyramid6-parallel-section',
    'synthetic',
    [
      'The three given points are midpoints of SA, SB and SC. Their plane is parallel to the base by the midline theorem. It cuts SD, SE and SF at their midpoints L, P and Q, giving the complete section MNKLPQ.',
      'The regular hexagonal base is six equilateral triangles of side 4, so its area is 6·4²sqrt(3)/4=24sqrt(3).',
      'Homothety from S has ratio 1/2; therefore the section area is one quarter of the base area: S=6sqrt(3).',
    ],
    ['triangle-midline', 'homothety', 'similar-area'],
    answer('area', 108, 1, 'S = 6\\sqrt{3}'),
    {
      kind: 'section',
      assumptions: ['The regular hexagonal pyramid has base side 4 and altitude 3; the three given ratios from S are all 1/2.'],
      constructions: [
        { name: 'L', at: mid('S', 'D') },
        { name: 'P', at: mid('S', 'E') },
        { name: 'Q', at: mid('S', 'F') },
      ],
      section: ['M', 'N', 'K', 'L', 'P', 'Q'],
      assertions: [length('M', 'N', 4), length('N', 'K', 4), length('M', 'L', 16), parallel('M', 'N', 'A', 'B')],
    },
  ),
  draft(
    'supplement1-parallelogram-pyramid-abk',
    'traces',
    [
      'AB is parallel to CD, so the cutting plane meets face SCD through K on a line parallel to CD. It reaches L on SD with SL/SD=SK/SC=1/3. The face traces AB, BK, KL, LA close the full trapezoid.',
      'Similarity gives KL=AB/3=2. Let E and F be the midpoints of AB and CD, and O their midpoint, the base centre. The base separation of AB and CD is 4sin60°=2sqrt(3); its oblique horizontal component along AB does not contribute to that separation.',
      'The midpoint T of LK is two thirds of the way from F to S, so its height is 4 and its horizontal separation from AB is 4sqrt(3)/3. Drop TH perpendicular to AB. Then TH²=4²+(4sqrt(3)/3)²=64/3.',
      'Thus the section area is S=(6+2)·TH/2=32sqrt(3)/3.',
    ],
    ['parallel-face-traces', 'similar-triangles', 'pythagoras', 'trapezoid-area'],
    answer('area', 1024, 3, 'S = 32\\sqrt{3}/3'),
    {
      kind: 'section',
      assumptions: ['ABCD is a parallelogram with AB=6, AD=4, angle DAB=60°; the apex has height 6 above the base centre; SK:KC=1:2.'],
      constructions: [
        { name: 'L', at: along('S', 'D', 1, 3) },
        { name: 'T', at: mid('L', 'K') },
        { name: 'H', at: { footLine: ['T', 'A', 'B'] } },
      ],
      section: ['A', 'B', 'K', 'L'],
      assertions: [parallel('L', 'K', 'A', 'B'), length('L', 'K', 4), length('T', 'H', 64, 3), perpendicular('T', 'H', 'A', 'B')],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-parallelepiped-a1d1-midpoint',
    'coordinate',
    [
      'Choose A=(0,0,0), B=(4,0,0), D=(3/2,3sqrt(3)/2,0) and A₁=(0,0,4); the stated foot at A makes the lateral translation vertical. Then D₁=(3/2,3sqrt(3)/2,4) and K=(11/2,3sqrt(3)/2,2).',
      'The plane through A₁,D₁,K cuts BB₁ at L=(4,0,2). Testing all twelve edges gives exactly the cyclic section A₁D₁KL, with opposite sides parallel.',
      'Its adjacent vectors are u=(3/2,3sqrt(3)/2,0) and v=(4,0,−2). Their cross product is (−3sqrt(3),3,−6sqrt(3)), of squared length 144. Thus S=12.',
    ],
    ['orthonormal-frame', 'edge-intersections', 'cross-product-area'],
    answer('area', 144, 1, 'S = 12'),
    {
      kind: 'section',
      assumptions: ['AB=4, AD=3, angle DAB=60°; AA₁ is perpendicular to the base and has length 4; K is the midpoint of CC₁.'],
      constructions: [{ name: 'L', at: mid('B', 'B1') }],
      section: ['A1', 'D1', 'K', 'L'],
      assertions: [
        length('A1', 'D1', 9),
        length('A1', 'L', 20),
        dot('A1', 'D1', 'A1', 'L', 6),
        parallel('A1', 'D1', 'L', 'K'),
        parallel('D1', 'K', 'A1', 'L'),
      ],
    },
    'src/tasks/book/supplement1.ts',
  ),
];
