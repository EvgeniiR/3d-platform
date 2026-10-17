/** Additional method coverage, derived from the task geometry. */
import { answer, area, draft, length, perpendicular, volume, type ExpandedReferenceDraft } from './references.fixtures';

export const METRIC_COMPLETION_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cube-line-plane',
    'coordinate',
    [
      'Use orthonormal edge axes at A. Plane BDC₁ contains B=(4,0,0), D=(0,4,0), C₁=(4,4,4), so its equation is x+y−z=4 with normal n=(1,1,−1).',
      'The line AA₁ has direction u=(0,0,4). For the non-obtuse line–plane angle φ, sin φ=|u·n|/(|u||n|)=4/(4sqrt(3))=1/sqrt(3). Thus φ=arcsin(1/sqrt(3)).',
    ],
    ['orthonormal-frame', 'normal-angle-complement'],
    answer('sine-angle', 1, 3, '\\sin\\varphi=\\frac1{\\sqrt3}'),
    {
      kind: 'angle-line-plane',
      assumptions: ['The cube edge is 4; the line–plane angle belongs to [0,π/2].'],
      assertions: [length('A', 'A1', 16), length('B', 'D', 32), length('B', 'C1', 32), length('D', 'C1', 32)],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'cube-line-plane',
    'volume',
    [
      'Replace AA₁ by its parallel CC₁, which meets plane BDC₁ at C₁. Triangle CBD has area 8, and C₁ has height 4 above its plane, so V(CBDC₁)=8·4/3=32/3.',
      'Triangle BDC₁ is equilateral of side 4sqrt(2), hence has area 8sqrt(3). Using it as base of the same tetrahedron gives the perpendicular distance d(C,BDC₁)=3V/S=4/sqrt(3).',
      'Drop CH perpendicular to plane BDC₁. In right triangle CHC₁, sin φ=CH/CC₁=(4/sqrt(3))/4=1/sqrt(3). Therefore the required angle is arcsin(1/sqrt(3)).',
    ],
    ['parallel-line-angle', 'tetrahedron-two-bases', 'line-plane-angle'],
    answer('sine-angle', 1, 3, '\\sin\\varphi=\\frac1{\\sqrt3}'),
    {
      kind: 'angle-line-plane',
      assumptions: [
        'The cube edge is 4; the same nonzero tetrahedron is measured with bases CBD and BDC₁; the line–plane angle is non-obtuse.',
      ],
      assertions: [area('C', 'B', 'D', 64), length('C', 'C1', 16), volume('C', 'B', 'D', 'C1', 1024, 9), area('B', 'D', 'C1', 192)],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'cube-distance-point-plane',
    'coordinate',
    [
      'In orthonormal edge axes at A, B=(4,0,0), D=(0,4,0), C₁=(4,4,4). The vectors BD and BC₁ are perpendicular to n=(1,1,−1), so the target plane is x+y−z−4=0.',
      'The distance from A=(0,0,0) to this plane is |−4|/sqrt(1²+1²+(−1)²)=4/sqrt(3). Its perpendicular foot is H=(4/3,4/3,−4/3), on the complete plane even though it lies outside the cube.',
    ],
    ['orthonormal-frame', 'point-plane-distance'],
    answer('distance', 16, 3, 'd=\\frac4{\\sqrt3}'),
    {
      kind: 'distance-point-plane',
      assumptions: ['The cube edge is 4; distance is to the complete plane, not only its triangular section.'],
      assertions: [length('B', 'D', 32), length('B', 'C1', 32), area('B', 'D', 'C1', 192), volume('A', 'B', 'D', 'C1', 1024, 9)],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'supplement1-tetrahedron-mn',
    'coordinate',
    [
      'Place the regular tetrahedron at A=(0,0,0), B=(6,0,0), C=(3,3sqrt(3),0), D=(3,sqrt(3),2sqrt(6)). These coordinates give all six edges length 6.',
      'The opposite-edge midpoints are M=(3,0,0) and N=(3,2sqrt(3),sqrt(6)). Hence MN²=(2sqrt(3))²+(sqrt(6))²=18, so MN=3sqrt(2).',
    ],
    ['orthonormal-frame', 'midpoint', 'vector-length'],
    answer('length', 18, 1, 'MN=3\\sqrt2'),
    {
      kind: 'segment-length',
      assumptions: ['ABCD is a regular tetrahedron of edge 6; M and N bisect AB and CD.'],
      assertions: [length('A', 'M', 9), length('C', 'N', 9), length('M', 'C', 27), length('M', 'D', 27)],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-tetrahedron-midline',
    'coordinate',
    [
      'In the face plane choose A=(0,0), B=(6,0), C=(3,3sqrt(3)). The midpoints are K=(3,0) and L=(3/2,3sqrt(3)/2).',
      'KL=(−3/2,3sqrt(3)/2) is half of BC=(−3,3sqrt(3)). Thus |KL|=3, |BC|=6 and the requested ratio is 1:2.',
    ],
    ['face-coordinate-frame', 'midpoint', 'proportional-vectors'],
    answer('ratio', 1, 4, 'KL:BC=1:2'),
    {
      kind: 'segment-ratio',
      assumptions: ['The regular tetrahedron has edge 6; K,L are midpoints of AB,AC; the ratio follows the source order KL:BC.'],
      assertions: [length('A', 'K', 9), length('A', 'L', 9), length('K', 'L', 9), length('B', 'C', 36)],
    },
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'school-box-oblique-triangle-area',
    'coordinate',
    [
      'Choose orthonormal axes along the box edges at A: B=(3,0,0), C₁=(3,4,12). The edge vectors of triangle ABC₁ are AB=(3,0,0) and AC₁=(3,4,12).',
      'Their cross product is (0,−36,12), with squared norm 1440. Therefore the triangle area is half its norm, sqrt(1440)/2=6sqrt(10).',
    ],
    ['orthonormal-frame', 'cross-product-area'],
    answer('area', 360, 1, 'S=6\\sqrt{10}'),
    {
      kind: 'triangle-area',
      assumptions: ['The box has mutually perpendicular edges AB=3,AD=4,AA₁=12.'],
      assertions: [length('A', 'B', 9), length('B', 'C1', 160), length('A', 'C1', 169), perpendicular('A', 'B', 'B', 'C1')],
    },
    'src/tasks/book/schoolCorpus.ts',
  ),
];
