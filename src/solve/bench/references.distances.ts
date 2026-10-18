import type { ReferenceEvidence } from './references.exact';
import {
  answer,
  along,
  area,
  draft,
  foot,
  length,
  mean,
  mid,
  parallel,
  perpendicular,
  volume,
  type ExpandedReferenceDraft,
} from './references.fixtures';

const cubeFoot: ReferenceEvidence = {
  kind: 'distance-point-line',
  assumptions: ['A cube has edge 4; distances are to complete lines, not finite segments.'],
  constructions: [{ name: 'O', at: mid('B', 'D') }],
  assertions: [length('A', 'O', 8), length('A1', 'O', 24), perpendicular('A1', 'O', 'B', 'D')],
};
const cubeSkew: ReferenceEvidence = {
  kind: 'distance-skew-lines',
  assumptions: ['The cube has edge 4; the two requested lines are complete lines.'],
  constructions: [
    { name: 'P', at: along('A', 'B1', 2, 3) },
    { name: 'Q', at: along('B', 'C1', 1, 3) },
  ],
  assertions: [
    perpendicular('P', 'Q', 'A', 'B1'),
    perpendicular('P', 'Q', 'B', 'C1'),
    length('P', 'Q', 16, 3),
    volume('A', 'B1', 'B', 'C1', 1024, 9),
    length('A', 'P', 128, 9),
    length('B', 'Q', 32, 9),
    length('A', 'Q', 176, 9),
    length('B', 'P', 80, 9),
  ],
};
const tetraSkew: ReferenceEvidence = {
  kind: 'distance-skew-lines',
  assumptions: ['ABCD is a regular tetrahedron of edge 6.'],
  constructions: [
    { name: 'M', at: mid('A', 'B') },
    { name: 'N', at: mid('C', 'D') },
  ],
  assertions: [
    length('C', 'M', 27),
    length('C', 'N', 9),
    length('M', 'N', 18),
    perpendicular('M', 'N', 'A', 'B'),
    perpendicular('M', 'N', 'C', 'D'),
    volume('A', 'B', 'C', 'D', 648),
  ],
};
export const DISTANCE_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cube-distance-point-line',
    'synthetic',
    [
      'Let O be the intersection of AC and BD. The square gives AO = 2sqrt(2) and AO perpendicular to BD. AA₁ is perpendicular to the base, so BD is perpendicular to plane AA₁O and hence to A₁O.',
      'O lies on BD, so the distance is A₁O. In right triangle AA₁O, A₁O² = AA₁² + AO² = 16 + 8 = 24; thus d = 2sqrt(6).',
    ],
    ['perpendicular-line-plane', 'pythagoras'],
    answer('distance', 24, 1, 'd = 2\\sqrt{6}'),
    cubeFoot,
  ),
  draft(
    'cube-distance-point-line',
    'coordinate',
    [
      'Take A as origin and orthonormal axes along AB, AD, AA₁. Then A₁=(0,0,4), B=(4,0,0), D=(0,4,0).',
      'Write H=B+t(D−B). The foot condition (A₁−H)·(D−B)=0 gives 16−32t=0, hence t=1/2 and H=(2,2,0).',
      'The distance is |A₁H|=sqrt(2²+2²+4²)=2sqrt(6).',
    ],
    ['orthonormal-frame', 'orthogonal-projection'],
    answer('distance', 24, 1, 'd = 2\\sqrt{6}'),
    cubeFoot,
  ),
  draft(
    'cube-distance-skew',
    'synthetic',
    [
      'In face ABB₁A₁ take P on AB₁ with AP:PB₁=2:1; in face BCC₁B₁ take Q on BC₁ with BQ:QC₁=1:2. We will prove PQ is the common perpendicular.',
      'Let E and F be the projections of P and Q onto the base. Then AE=8/3, BF=4/3, EP=8/3 and FQ=4/3. In the base EF²=(4/3)²+(4/3)²; Pythagoras gives PQ²=EF²+(EP−FQ)²=16/3.',
      'The same right-triangle decompositions give AQ²=176/9, B₁Q²=80/9, BP²=80/9 and C₁P²=176/9. Since AP²=128/9, PB₁²=32/9, BQ²=32/9 and QC₁²=128/9, the converse of Pythagoras in APQ and BQP proves PQ perpendicular to both lines.',
      'Both feet lie on the specified lines, so their common perpendicular has length d=PQ=4sqrt(3)/3.',
    ],
    ['division-of-segment', 'pythagoras', 'converse-pythagoras', 'common-perpendicular'],
    answer('distance', 16, 3, 'd = 4\\sqrt{3}/3'),
    cubeSkew,
  ),
  draft(
    'cube-distance-skew',
    'volume',
    [
      'Use triangle ABB₁ in the front face as the base of tetrahedron ABB₁C₁. Its area is 4·4/2=8 and its height from C₁ is 4, so V=32/3 independently of the requested distance.',
      'The edge directions AB₁ and BC₁ have angle 60°: translating BC₁ to AD₁ gives triangle AB₁D₁ with three face diagonals of length 4sqrt(2).',
      'For opposite edges of a tetrahedron, 6V=|AB₁|·|BC₁|·d·sin φ. Substitution gives d=64/(32·sqrt(3)/2)=4sqrt(3)/3.',
    ],
    ['pyramid-volume', 'parallel-line-angle', 'skew-distance-volume'],
    answer('distance', 16, 3, 'd = 4\\sqrt{3}/3'),
    cubeSkew,
  ),
  draft(
    'cube-distance-skew',
    'coordinate',
    [
      'Take A=(0,0,0), B=(4,0,0), B₁=(4,0,4), C₁=(4,4,4) in the orthonormal frame along the three edges at A.',
      'For u=AB₁=(4,0,4) and v=BC₁=(0,4,4), n=u×v=(−16,−16,16) is perpendicular to both lines; |n|²=768 and AB·n=−64.',
      'The nonzero scalar triple product proves the lines skew. Their distance is |AB·n|/|n|=64/(16sqrt(3))=4sqrt(3)/3.',
    ],
    ['orthonormal-frame', 'cross-product', 'scalar-triple-distance'],
    answer('distance', 16, 3, 'd = 4\\sqrt{3}/3'),
    cubeSkew,
  ),
  draft(
    'school-tetrahedron-height',
    'synthetic',
    [
      'Let O be the centre of equilateral ABC. Equal edges DA=DB=DC put the foot of the altitude from D at O. A median of ABC has length 3sqrt(3), so AO=(2/3)·3sqrt(3)=2sqrt(3).',
      'In right triangle DAO, DO²=DA²−AO²=36−12=24. Thus dist(D,(ABC))=2sqrt(6).',
    ],
    ['equidistant-projection', 'centroid', 'pythagoras'],
    answer('distance', 24, 1, 'd = 2\\sqrt{6}'),
    {
      kind: 'distance-point-plane',
      assumptions: ['All six edges of ABCD equal 6.'],
      constructions: [{ name: 'O', at: mean('A', 'B', 'C') }],
      assertions: [length('A', 'O', 12), length('D', 'O', 24), perpendicular('D', 'O', 'A', 'B'), perpendicular('D', 'O', 'A', 'C')],
    },
  ),
  draft(
    'school-tetrahedron-skew-distance',
    'synthetic',
    [
      'Let M and N be the midpoints of AB and CD. The equalities CA=CB and DA=DB make CM and DM perpendicular to AB. Thus AB is perpendicular to plane CMD and to MN. Similarly CD is perpendicular to MN.',
      'The equilateral face ABC gives CM=3sqrt(3). Since CM=DM, MN is the altitude of triangle CMD, and CN=3. Therefore MN²=27−9=18.',
      'MN joins the two lines and is perpendicular to both, so d=3sqrt(2).',
    ],
    ['isosceles-median-altitude', 'perpendicular-line-plane', 'common-perpendicular'],
    answer('distance', 18, 1, 'd = 3\\sqrt{2}'),
    tetraSkew,
  ),
  draft(
    'school-tetrahedron-skew-distance',
    'volume',
    [
      'The base ABC has area 9sqrt(3). Its centre O has AO=2sqrt(3); the altitude DO=sqrt(36−12)=2sqrt(6). Hence V(ABCD)=9sqrt(3)·2sqrt(6)/3=18sqrt(2).',
      'Let M be the midpoint of AB. Both CM and DM are perpendicular to AB because the faces are equilateral; hence CD is perpendicular to AB, as a line in plane CMD.',
      'For the opposite edges AB and CD, 6V=AB·CD·d·sin 90°. Thus d=6·18sqrt(2)/36=3sqrt(2).',
    ],
    ['pyramid-volume', 'perpendicular-line-plane', 'skew-distance-volume'],
    answer('distance', 18, 1, 'd = 3\\sqrt{2}'),
    tetraSkew,
  ),
  draft(
    'school-pyramid3-vertex-face-distance',
    'volume',
    [
      'The equilateral base ABC of side 6 has area 9sqrt(3). The given altitude SO=6 therefore gives V(SABC)=18sqrt(3).',
      'Let M be the midpoint of BC. In the equilateral base OM is its inradius sqrt(3). Since SO is perpendicular to the base, SM²=36+3=39. Also SM is the altitude of isosceles face SBC, so S(SBC)=3sqrt(39).',
      'Using SBC as the base of the same tetrahedron yields d(A,(SBC))=3V/S(SBC)=18sqrt(13)/13.',
    ],
    ['pyramid-volume', 'pythagoras', 'change-tetrahedron-base'],
    answer('distance', 324, 13, 'd = 18\\sqrt{13}/13'),
    {
      kind: 'distance-point-plane',
      assumptions: ['The regular triangular pyramid has base side 6 and altitude 6.'],
      constructions: [
        { name: 'O', at: mean('A', 'B', 'C') },
        { name: 'M', at: mid('B', 'C') },
      ],
      assertions: [length('O', 'M', 3), length('S', 'M', 39), area('S', 'B', 'C', 351), volume('S', 'A', 'B', 'C', 972)],
    },
  ),
  draft(
    'school-pyramid6-centre-side-face',
    'synthetic',
    [
      'The given O is the centre of regular hexagon ABCDEF. Let M be the midpoint of AB. The base inradius is OM=2sqrt(3) and SO=3; thus SM=sqrt(12+9)=sqrt(21).',
      'AB is perpendicular to OM and SO, hence to plane SOM. Draw OH perpendicular to SM in that plane. OH is also perpendicular to the line through H parallel to AB, so OH is perpendicular to plane SAB.',
      'The two area formulas for right triangle SOM give OH=SO·OM/SM=6sqrt(7)/7, the required distance.',
    ],
    ['regular-polygon-inradius', 'perpendicular-line-plane', 'altitude-via-area'],
    answer('distance', 36, 7, 'd = 6\\sqrt{7}/7'),
    {
      kind: 'distance-point-plane',
      assumptions: ['The regular hexagonal pyramid has base side 4, altitude 3, and O is the midpoint of AD.'],
      constructions: [
        { name: 'M', at: mid('A', 'B') },
        { name: 'H', at: foot('O', 'S', 'M') },
      ],
      assertions: [
        length('O', 'M', 12),
        length('S', 'M', 21),
        length('O', 'H', 36, 7),
        perpendicular('O', 'H', 'S', 'M'),
        perpendicular('O', 'H', 'A', 'B'),
      ],
    },
  ),
  draft(
    'school-box-altitude-space-triangle',
    'synthetic',
    [
      'In the box AB is perpendicular to face BCC₁B₁, hence to BC₁. The face diagonal satisfies BC₁²=4²+12²=160, so AC₁²=3²+160=169.',
      'Draw BH perpendicular to AC₁ in right triangle ABC₁. Its area gives AC₁·BH=AB·BC₁, so d=BH=3·4sqrt(10)/13=12sqrt(10)/13.',
    ],
    ['perpendicular-line-plane', 'pythagoras', 'altitude-via-area'],
    answer('distance', 1440, 169, 'd = 12\\sqrt{10}/13'),
    {
      kind: 'distance-point-line',
      assumptions: ['The box edges AB, AD, AA₁ equal 3, 4, 12 respectively; the target is the complete diagonal line.'],
      constructions: [{ name: 'H', at: foot('B', 'A', 'C1') }],
      assertions: [length('B', 'C1', 160), length('A', 'C1', 169), perpendicular('A', 'B', 'B', 'C1'), perpendicular('B', 'H', 'A', 'C1')],
    },
  ),
  draft(
    'school-pyramid4-edge-height-ratio',
    'synthetic',
    [
      'Let O be the centre of ABCD, so SO=4 is perpendicular to the base. Since SM:MB=1:2, BM/BS=2/3.',
      'Through M draw MH parallel to SO with H on BO. Similar triangles BMH and BSO give MH/SO=BM/BS=2/3. As MH is perpendicular to the base, the required distance is MH=8/3.',
    ],
    ['similar-triangles', 'parallel-perpendicular-transfer'],
    answer('distance', 64, 9, 'd = 8/3'),
    {
      kind: 'distance-point-plane',
      assumptions: ['SM:MB=1:2 is measured from S; the altitude of the regular square pyramid is 4.'],
      constructions: [
        { name: 'O', at: mid('A', 'C') },
        { name: 'H', at: along('B', mid('A', 'C'), 2, 3) },
      ],
      assertions: [length('S', 'O', 16), length('M', 'H', 64, 9), perpendicular('M', 'H', 'A', 'B'), perpendicular('M', 'H', 'A', 'D')],
    },
  ),
];

/** Additional task-definition drafts; appended separately to preserve the foundation's order. */
export const DISTANCE_COMPLETION_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'school-box-vertex-base-line',
    'synthetic',
    [
      'In the rectangular box, BC is perpendicular to BA and BB₁, hence to plane ABB₁A₁. Therefore BC is perpendicular to A₁B. Since B lies on BC, A₁B is the required perpendicular.',
      'Right triangle ABA₁ gives A₁B² = AB² + AA₁² = 3² + 12² = 153. Thus dist(A₁,BC) = 3sqrt(17).',
    ],
    ['perpendicular-line-plane', 'pythagoras'],
    answer('distance', 153, 1, 'd = 3\\sqrt{17}'),
    {
      kind: 'distance-point-line',
      assumptions: ['The box edges AB, AD, AA₁ equal 3, 4, 12 respectively; BC denotes the complete line.'],
      assertions: [
        perpendicular('B', 'C', 'B', 'A'),
        perpendicular('B', 'C', 'B', 'B1'),
        perpendicular('A1', 'B', 'B', 'C'),
        length('A', 'B', 9),
        length('A', 'A1', 144),
        length('A1', 'B', 153),
      ],
    },
  ),
  draft(
    'school-tetrahedron-half-edge-height',
    'synthetic',
    [
      'Let O be the centre of equilateral ABC. Since DA = DB = DC, the altitude from D meets the base at O. The base median has length 3sqrt(3), so AO = (2/3)·3sqrt(3) = 2sqrt(3).',
      'Right triangle DAO gives DO² = DA² − AO² = 36 − 12 = 24, hence DO = 2sqrt(6).',
      'M is the given midpoint of AD. Let N be the midpoint of AO. The midline of triangle ADO gives MN parallel to DO and MN = DO/2. Thus MN is perpendicular to plane ABC, N lies in that plane, and dist(M,(ABC)) = MN = sqrt(6).',
    ],
    ['equidistant-projection', 'centroid', 'pythagoras', 'triangle-midline', 'parallel-perpendicular-transfer'],
    answer('distance', 6, 1, 'd = \\sqrt{6}'),
    {
      kind: 'distance-point-plane',
      assumptions: ['All six edges of ABCD equal 6; M is the given midpoint of AD.'],
      constructions: [
        { name: 'O', at: mean('A', 'B', 'C') },
        { name: 'M', at: mid('A', 'D') },
        { name: 'N', at: mid('A', 'O') },
      ],
      assertions: [
        length('A', 'O', 12),
        length('D', 'O', 24),
        perpendicular('D', 'O', 'A', 'B'),
        perpendicular('D', 'O', 'A', 'C'),
        parallel('M', 'N', 'D', 'O'),
        perpendicular('M', 'N', 'A', 'B'),
        perpendicular('M', 'N', 'A', 'C'),
        length('M', 'N', 6),
      ],
    },
  ),
  draft(
    'school-pyramid3-vertex-face-distance',
    'synthetic',
    [
      'Let M be the midpoint of BC and O the centre of equilateral ABC. Its median AM = sqrt(6² − 3²) = 3sqrt(3), and OM = AM/3 = sqrt(3). The given altitude SO = 6 gives SM² = SO² + OM² = 36 + 3 = 39.',
      'BC is perpendicular to AM and to the line through M parallel to SO, hence to plane SAM. In that plane draw AH perpendicular to SM, with H on SM. AH is also perpendicular to the line through H parallel to BC; this line and SM lie in plane SBC, so AH is perpendicular to plane SBC.',
      'Since O lies on AM, the area of triangle SAM is AM·SO/2 = 9sqrt(3). Using SM as its base gives AH = 2S(SAM)/SM = 18sqrt(3)/sqrt(39) = 18/sqrt(13). Thus dist(A,(SBC)) = AH = 18sqrt(13)/13.',
    ],
    ['centroid', 'pythagoras', 'perpendicular-line-plane', 'altitude-via-area'],
    answer('distance', 324, 13, 'd = 18\\sqrt{13}/13'),
    {
      kind: 'distance-point-plane',
      assumptions: ['The regular triangular pyramid has base side 6 and altitude 6.'],
      constructions: [
        { name: 'O', at: mean('A', 'B', 'C') },
        { name: 'M', at: mid('B', 'C') },
        { name: 'H', at: foot('A', 'S', 'M') },
      ],
      assertions: [
        length('A', 'M', 27),
        length('O', 'M', 3),
        length('S', 'O', 36),
        length('S', 'M', 39),
        perpendicular('B', 'C', 'A', 'M'),
        perpendicular('B', 'C', 'S', 'O'),
        perpendicular('A', 'H', 'S', 'M'),
        perpendicular('A', 'H', 'B', 'C'),
        area('S', 'A', 'M', 243),
        length('A', 'H', 324, 13),
      ],
    },
  ),
];
