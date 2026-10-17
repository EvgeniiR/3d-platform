/** Relation drafts from source incidences and school geometry; no cached answer/step text. */
import type { ReferenceExpected } from './references.expected';
import type { ReferenceEvidence } from './references.exact';
import { draft, length, mean, mid, parallel, perpendicular, q, volume, type ExpandedReferenceDraft } from './references.fixtures';

function pair(
  task: string,
  expected: ReferenceExpected,
  evidence: ReferenceEvidence,
  synthetic: readonly string[],
  coordinate: readonly string[],
  rules: readonly string[],
): ExpandedReferenceDraft[] {
  return [
    draft(task, 'synthetic', synthetic, rules, expected, evidence, 'src/tasks/book/supplement1.ts'),
    draft(task, 'coordinate', coordinate, ['orthonormal-frame', 'exact-incidence'], expected, evidence, 'src/tasks/book/supplement1.ts'),
  ];
}
export const RELATION_REFERENCES: readonly ExpandedReferenceDraft[] = [
  ...pair(
    'supplement1-pyramid-proof-mn-cd',
    { quantity: 'verdict', predicate: 'prove-lines-parallel', holds: true, tex: 'MN \\parallel CD' },
    {
      kind: 'prove-lines-parallel',
      assumptions: [
        'The regular square pyramid has base side 6 and height 6; M and N are midpoints of SA and SB; parallel lines are distinct.',
      ],
      assertions: [length('M', 'N', 9), length('C', 'D', 36), parallel('M', 'N', 'A', 'B'), parallel('A', 'B', 'C', 'D')],
    },
    [
      'MN is the midline of triangle SAB, so MN is parallel to AB. In the square base, AB is parallel to CD.',
      'Therefore MN and CD have parallel directions. MN lies halfway up the pyramid while CD lies in the base, so they are distinct parallel lines.',
    ],
    [
      'Choose A=(0,0,0), B=(6,0,0), C=(6,6,0), D=(0,6,0), S=(3,3,6). The midpoints are M=(3/2,3/2,3) and N=(9/2,3/2,3).',
      'MN=(3,0,0) and CD=(−6,0,0) are proportional, and their lines have different z-coordinates 3 and 0. Thus MN is strictly parallel to CD.',
    ],
    ['triangle-midline', 'parallel-transitivity', 'distinct-parallels'],
  ),
  ...pair(
    'supplement1-box-proof-aa1-dd1c1',
    { quantity: 'verdict', predicate: 'prove-line-plane-parallel', holds: true, tex: 'AA_1 \\parallel (DD_1C_1)' },
    {
      kind: 'prove-line-plane-parallel',
      assumptions: ['The box edges AB, AD, AA₁ are 4,3,5; line–plane parallelism excludes containment.'],
      assertions: [length('A', 'D', 9), length('A', 'A1', 25), parallel('A', 'A1', 'D', 'D1'), perpendicular('A', 'D', 'A', 'A1')],
    },
    [
      'The box has AA₁ parallel to DD₁, which lies in plane DD₁C₁.',
      'A does not lie in that opposite face plane: AD is a nonzero perpendicular to it. Thus AA₁ is not contained in the plane, and the line–plane parallel criterion proves AA₁ parallel to (DD₁C₁).',
    ],
    [
      'Use orthonormal axes along AB, AD, AA₁ with origin A. Then AA₁ has direction (0,0,5), and the plane DD₁C₁ is y=3.',
      'Every point of AA₁ has y=0, so the line is disjoint from that plane. Its direction has zero dot product with the plane normal (0,1,0), proving strict parallelism.',
    ],
    ['box-parallel-edges', 'line-plane-parallel-criterion'],
  ),
  ...pair(
    'supplement1-cube-proof-planes-add1-bcc1',
    { quantity: 'verdict', predicate: 'prove-planes-parallel', holds: true, tex: '(ADD_1) \\parallel (BCC_1)' },
    {
      kind: 'prove-planes-parallel',
      assumptions: ['The cube edge is 4; parallel planes are distinct.'],
      assertions: [parallel('A', 'D', 'B', 'C'), parallel('D', 'D1', 'C', 'C1'), perpendicular('A', 'B', 'A', 'D'), length('A', 'B', 16)],
    },
    [
      'The intersecting lines AD and DD₁ in the first plane are respectively parallel to BC and CC₁ in the second.',
      'The two planes are distinct opposite face planes of the cube. By the two-intersecting-lines criterion, (ADD₁) is parallel to (BCC₁).',
    ],
    [
      'Take A as origin and the edges AB, AD, AA₁ as orthonormal axes. The first plane is x=0 and the second is x=4.',
      'They have proportional nonzero normals and different constants, hence they are distinct parallel planes.',
    ],
    ['box-parallel-edges', 'planes-parallel-criterion'],
  ),
  ...pair(
    'supplement1-tetrahedron-proof-skew-an-dm',
    { quantity: 'verdict', predicate: 'prove-lines-skew', holds: true, tex: 'AN,DM: \\text{skew}' },
    {
      kind: 'prove-lines-skew',
      assumptions: ['ABCD is a regular tetrahedron of edge 6; N and M are midpoints of BD and BC.'],
      assertions: [length('A', 'N', 27), length('D', 'M', 27), volume('A', 'B', 'C', 'D', 648), volume('A', 'N', 'D', 'M', 81, 2)],
    },
    [
      'DM lies in face plane BCD. Since A is outside that plane, AN meets it only at N.',
      'DM intersects line BD at D, whereas N is an interior point of BD, so N is not on DM. A line meeting the plane of another line away from that line cannot meet it or be parallel to it. Therefore AN and DM are skew.',
    ],
    [
      'Take A=(0,0,0), B=(6,0,0), C=(3,3sqrt(3),0), D=(3,sqrt(3),2sqrt(6)). Then N=(9/2,sqrt(3)/2,sqrt(6)) and M=(9/2,3sqrt(3)/2,0).',
      'For u=AN and v=DM, the scalar triple product AD·(u×v)=27sqrt(2), which is nonzero. The two lines are therefore noncoplanar and skew.',
    ],
    ['line-plane-intersection', 'skew-lines-criterion'],
  ),
  ...pair(
    'supplement1-tetrahedron-proof-face-centre-cevians',
    { quantity: 'concurrency', point: mean('A', 'B', 'C', 'D'), shares: [q(3, 4), q(3, 4), q(3, 4)], tex: 'AG:GM_1=BG:GM_2=CG:GM_3=3:1' },
    {
      kind: 'prove-segments-concurrent',
      assumptions: [
        'The regular tetrahedron has edge 6; M₁,M₂,M₃ are the centroids of the opposite faces; ratios are measured from A,B,C.',
      ],
      constructions: [
        { name: 'G', at: mean('A', 'B', 'C', 'D') },
        { name: 'E', at: mid('C', 'D') },
      ],
      assertions: [
        length('A', 'M1', 24),
        length('A', 'G', 27, 2),
        length('G', 'M1', 3, 2),
        length('M1', 'M2', 4),
        parallel('M1', 'M2', 'A', 'B'),
      ],
    },
    [
      'Let E be the midpoint of CD. The face centroids satisfy EM₁/EB=EM₂/EA=1/3, hence M₁M₂ is parallel to AB and has one third its length.',
      'In the plane ABE, let G be the intersection of AM₁ and BM₂. The similar triangles GAB and GM₁M₂ give AG:GM₁=BG:GM₂=3:1.',
      'Applying the same argument to A and C and the midpoint of BD shows that CM₃ meets AM₁ at its unique point of division 3:1, namely G. Thus all three segments concur, with the requested ratios.',
    ],
    [
      'Write the position vectors of A,B,C,D as a,b,c,d in an orthonormal frame. The face centres have vectors m₁=(b+c+d)/3, m₂=(a+c+d)/3 and m₃=(a+b+d)/3.',
      'The point g=(a+b+c+d)/4 equals a+(3/4)(m₁−a), b+(3/4)(m₂−b) and c+(3/4)(m₃−c). Thus it lies on all three segments and divides each in ratio 3:1 from its stated vertex.',
    ],
    ['triangle-centroid', 'similar-triangles', 'unique-segment-division'],
  ),
  ...pair(
    'supplement1-cube-diagonals-meet',
    { quantity: 'line-position', position: 'intersecting', intersection: mid('A', 'C1'), tex: 'AC_1\\cap BD_1=\\{O\\}' },
    {
      kind: 'lines-position',
      assumptions: ['The cube edge is 4; the objects are complete lines.'],
      constructions: [{ name: 'O', at: mid('A', 'C1') }],
      assertions: [length('A', 'C1', 48), length('B', 'D1', 48), length('A', 'O', 12), length('B', 'O', 12)],
    },
    [
      'AB and D₁C₁ are parallel equal edges, while AD₁ and BC₁ are equal parallel face diagonals. Thus ABC₁D₁ is a parallelogram.',
      'Its diagonals AC₁ and BD₁ intersect at their common midpoint O, the cube centre. Therefore the requested lines intersect at O.',
    ],
    [
      'With orthonormal edge axes at A, parametrize AC₁ by (4t,4t,4t) and BD₁ by (4−4s,4s,4s).',
      'Equality of coordinates gives t=s and t=1−s, so t=s=1/2. The lines intersect uniquely at O=(2,2,2).',
    ],
    ['parallelogram-criterion', 'diagonals-bisect'],
  ),
  draft(
    'cube-plane-equation',
    'coordinate',
    [
      'In the stated orthonormal frame, A=(0,0,0), B=(4,0,0), D=(0,4,0), C₁=(4,4,4).',
      'BD=(−4,4,0) and BC₁=(0,4,4). Their cross product is (16,16,−16), so (1,1,−1) is a nonzero normal to the plane.',
      'Using point B gives (x−4)+y−z=0. Hence the equation is x+y−z−4=0.',
    ],
    ['orthonormal-frame', 'cross-product-normal', 'point-normal-equation'],
    {
      quantity: 'plane',
      frame: {
        origin: 'A',
        axes: [
          ['A', 'B'],
          ['A', 'D'],
          ['A', 'A1'],
        ],
      },
      coefficients: [q(1), q(1), q(-1), q(-4)],
      tex: 'x+y-z-4=0',
    },
    {
      kind: 'plane-equation',
      assumptions: ['The cube has edge 4; the statement fixes origin A and positive axes AB,AD,AA₁.'],
      assertions: [length('B', 'D', 32), length('B', 'C1', 32), perpendicular('A', 'B', 'A', 'D'), perpendicular('A', 'B', 'A', 'A1')],
    },
    'src/tasks/book/core.ts',
  ),
];
