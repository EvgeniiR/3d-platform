/** Construction and classification drafts from incidences, face traces and elementary geometry. */
import type { SolutionMethod } from '../types';
import type { ReferenceExpected } from './references.expected';
import type { ReferenceEvidence } from './references.exact';
import { along, draft, length, mean, mid, parallel, volume, type ExpandedReferenceDraft } from './references.fixtures';

function methods(
  task: string,
  expected: ReferenceExpected,
  evidence: ReferenceEvidence,
  steps: Partial<Record<SolutionMethod, readonly string[]>>,
): ExpandedReferenceDraft[] {
  return (Object.entries(steps) as [SolutionMethod, readonly string[]][]).map(([method, teacherSteps]) =>
    draft(
      task,
      method,
      teacherSteps,
      method === 'coordinate' ? ['orthonormal-frame', 'exact-incidence'] : ['face-traces', 'parallelism', 'similarity'],
      expected,
      evidence,
      'src/tasks/book/supplement1.ts',
    ),
  );
}
export const CONSTRUCTION_REFERENCES: readonly ExpandedReferenceDraft[] = [
  ...methods(
    'supplement1-cube-construct-parallel-bc1',
    {
      quantity: 'construction',
      object: { kind: 'line', through: 'K', direction: ['B', 'C1'], chord: ['K', mid('A1', 'D1')] },
      tex: 'KL \\parallel BC_1,\\quad L=\\operatorname{mid}(A_1D_1)',
    },
    {
      kind: 'construct-parallel-line',
      assumptions: [
        'The cube edge is 4; K is the midpoint of AA₁. The requested object is a complete line with its full chord in the cube.',
      ],
      constructions: [{ name: 'L', at: mid('A1', 'D1') }],
      assertions: [length('K', 'L', 8), length('K', 'A1', 4), length('L', 'A1', 4), parallel('K', 'L', 'B', 'C1')],
    },
    {
      traces: [
        'BC₁ is parallel to AD₁. Work in face ADD₁A₁, which contains K and AD₁.',
        'Through K draw the parallel to AD₁. In triangle A₁AD₁ the midline theorem places its intersection L with A₁D₁ at that edge midpoint.',
        'The line KL is the required parallel. Its part inside the cube is exactly KL: beyond K it leaves the face across AA₁, and beyond L it leaves across A₁D₁.',
      ],
      coordinate: [
        'In orthonormal edge axes at A, K=(0,0,2) and BC₁=(0,4,4). Parametrize the line by (0,4t,2+4t).',
        'The cube inequalities 0≤x,y,z≤4 give 0≤t≤1/2. At t=1/2 the exit is L=(0,2,4), the midpoint of A₁D₁. Thus KL is the full chord and its supporting line is the required line.',
      ],
    },
  ),
  ...methods(
    'supplement1-cube-construct-projection-centre',
    { quantity: 'construction', object: { kind: 'point', point: mean('B', 'C', 'C1', 'B1') }, tex: 'H=\\operatorname{centre}(BCC_1B_1)' },
    {
      kind: 'construct-projection',
      assumptions: ['The cube edge is 4; O is its centre. Projection is parallel to AB onto the complete plane BCC₁.'],
      constructions: [{ name: 'H', at: mean('B', 'C', 'C1', 'B1') }],
      assertions: [length('O', 'H', 4), length('B', 'H', 8), parallel('O', 'H', 'A', 'B')],
    },
    {
      traces: [
        'In the diagonal rectangle ABC₁D₁, O is the intersection of AC₁ and BD₁. Let H be the midpoint of BC₁, constructed in face BCC₁B₁.',
        'In triangle ABC₁, O and H are midpoints of AC₁ and BC₁, so OH is parallel to AB. Since H lies in the target face plane, it is the required projection.',
        'AB is not parallel to the target plane, so the projecting line has exactly one intersection with it.',
      ],
      coordinate: [
        'Use edge axes at A. Then O=(2,2,2), the direction AB is (4,0,0), and the target plane is x=4.',
        'The line O+t(4,0,0) meets it at t=1/2, giving H=(4,2,2). This is the centre of face BCC₁B₁ and the unique parallel projection.',
      ],
    },
  ),
  ...methods(
    'supplement1-cube-construct-parallel-sections',
    {
      quantity: 'construction',
      object: {
        kind: 'sections',
        sections: [
          { plane: ['A', 'C', 'D1'], boundary: ['A', 'C', 'D1'] },
          { plane: ['B', 'A1', 'C1'], boundary: ['B', 'A1', 'C1'] },
        ],
      },
      tex: '(ACD_1) \\parallel (BA_1C_1)',
    },
    {
      kind: 'construct-parallel-sections',
      assumptions: ['The cube edge is 4. The two distinct planes must contain AC and BC₁ respectively.'],
      assertions: [
        parallel('A', 'C', 'A1', 'C1'),
        parallel('A', 'D1', 'B', 'C1'),
        length('A', 'C', 32),
        length('A', 'D1', 32),
        length('C', 'D1', 32),
      ],
    },
    {
      traces: [
        'Through A draw AD₁ parallel to BC₁. Together with AC it fixes plane ACD₁. Join C to D₁ on face CDD₁C₁ to close the first triangular section.',
        'Through C₁ draw C₁A₁ parallel to AC. Together with C₁B it fixes plane BA₁C₁. Join B to A₁ on face ABB₁A₁ to close the second section.',
        'The two intersecting directions in each plane are pairwise parallel, so the planes are parallel. They are distinct since B is outside plane ACD₁. The three face traces of each triangle bound its entire intersection with the convex cube.',
      ],
      coordinate: [
        'Use orthonormal edge axes at A. The directions AC=(4,4,0) and BC₁=(0,4,4) have common normal (1,−1,1).',
        'The two plane equations are x−y+z=0 through A and x−y+z=4 through B. They are distinct and parallel.',
        'Intersecting each equation with the twelve cube edges gives respectively A,C,D₁ and B,A₁,C₁. Joining these in face order gives the complete triangular sections.',
      ],
    },
  ),
  ...methods(
    'supplement1-pyramid-construct-section-pentagon',
    {
      quantity: 'construction',
      object: {
        kind: 'sections',
        sections: [{ plane: ['K', 'L', 'M'], boundary: ['K', along('S', 'B', 3, 4), 'L', 'M', along('S', 'D', 3, 4)] }],
      },
      tex: 'KPLMQ',
    },
    {
      kind: 'construct-section',
      assumptions: [
        'The regular square pyramid has base side 6 and height 6. K,L,M are the midpoints of SA,BC,CD. Face traces may be extended outside the solid.',
      ],
      constructions: [
        { name: 'P', at: along('S', 'B', 3, 4) },
        { name: 'Q', at: along('S', 'D', 3, 4) },
        { name: 'E', at: along('A', 'B', 3, 2) },
        { name: 'F', at: along('A', 'D', 3, 2) },
      ],
      assertions: [
        length('L', 'M', 18),
        length('S', 'K', 27, 2),
        length('S', 'P', 243, 8),
        length('P', 'L', 63, 8),
        parallel('E', 'K', 'K', 'P'),
        parallel('F', 'K', 'K', 'Q'),
        parallel('E', 'F', 'L', 'M'),
      ],
    },
    {
      traces: [
        'The base trace is LM. Extend it to E on line AB beyond B and F on line AD beyond D; the midpoint theorem in triangle BCD gives AE=AF=9.',
        'In face plane SAB draw EK, meeting SB at P. In face plane SAD draw FK, meeting SD at Q. These lines are the corresponding traces because both defining points lie in the cutting plane.',
        'The remaining traces are PL on SBC, LM on the base and MQ on SCD. Thus the cyclic section is KPLMQ. Each of these five sides lies in a supporting face and the corners lie on the stated edges, so this closed convex polygon is the complete section.',
      ],
      coordinate: [
        'Set A=(0,0,0), B=(6,0,0), C=(6,6,0), D=(0,6,0), S=(3,3,6). Then K=(3/2,3/2,3), L=(6,3,0), M=(3,6,0). Their plane is x+y+2z=9.',
        'On SB and SD, substituting S+t(B−S) or S+t(D−S) gives t=3/4. Hence P=(21/4,3/4,3/2) and Q=(3/4,21/4,3/2).',
        'The plane cuts SA at K and the base at segment LM; its intersection with line SC has parameter 3/2, outside the edge. There are no other edge crossings. The complete boundary in face order is K,P,L,M,Q.',
      ],
    },
  ),
  ...methods(
    'supplement1-cube-kind-a1bc1',
    { quantity: 'polygon-kind', kind: 'equilateral-triangle', boundary: ['A1', 'B', 'C1'], tex: '\\text{equilateral triangle }A_1BC_1' },
    {
      kind: 'section-kind',
      assumptions: ['The cube edge is 4; the classification refers to the complete section polygon.'],
      assertions: [length('A1', 'B', 32), length('B', 'C1', 32), length('C1', 'A1', 32)],
    },
    {
      synthetic: [
        'A₁B, BC₁ and C₁A₁ are diagonals of three cube faces. Their containing face planes bound the triangular intersection of the cutting plane with the cube.',
        'Each of these diagonals has length sqrt(4²+4²)=4sqrt(2). Therefore the section A₁BC₁ is an equilateral triangle.',
      ],
      traces: [
        'In faces ABB₁A₁, BCC₁B₁ and A₁B₁C₁D₁ draw the traces A₁B, BC₁ and C₁A₁. They close and exhaust the intersection with the cube.',
        'All three traces are diagonals of equal square faces, so all have length 4sqrt(2). The section is an equilateral triangle.',
      ],
      coordinate: [
        'In edge axes at A, the plane through A₁=(0,0,4), B=(4,0,0), C₁=(4,4,4) is x−y+z=4. Edge intersections give exactly these three vertices.',
        'The squared lengths of all three sides are 32. The nondegenerate triangular section is therefore equilateral.',
      ],
    },
  ),
  ...methods(
    'supplement1-cube-polyhedron-kind-diagonal-tetrahedron',
    {
      quantity: 'polyhedron-kind',
      kind: 'regular-tetrahedron',
      vertices: ['A', 'C', 'B1', 'D1'],
      faces: [
        [0, 1, 2],
        [0, 1, 3],
        [0, 2, 3],
        [1, 2, 3],
      ],
      tex: '\\text{regular tetrahedron }ACB_1D_1',
    },
    {
      kind: 'polyhedron-kind',
      assumptions: ['The cube edge is 4; the selected body is the convex hull of A,C,B₁,D₁.'],
      assertions: [
        length('A', 'C', 32),
        length('A', 'B1', 32),
        length('A', 'D1', 32),
        length('C', 'B1', 32),
        length('C', 'D1', 32),
        length('B1', 'D1', 32),
        volume('A', 'C', 'B1', 'D1', 4096, 9),
      ],
    },
    {
      synthetic: [
        'AC and B₁D₁ lie in distinct parallel base planes, so they do not intersect. Their projections onto the base are its perpendicular diagonals, so they are not parallel either. They are skew, and their four endpoints form a nondegenerate tetrahedron.',
        'Every one of its six edges is a diagonal of a cube face, hence has length 4sqrt(2). All four faces are equilateral triangles, so the body is a regular tetrahedron.',
      ],
      coordinate: [
        'In edge axes at A, the other vertices are C=(4,4,0), B₁=(4,0,4), D₁=(0,4,4). The determinant of these vectors is −128, so the four points are not coplanar.',
        'Every pairwise squared distance is 32. The nondegenerate four-vertex convex hull has four triangular faces, all equilateral; it is a regular tetrahedron.',
      ],
    },
  ),
];
