import type { ReferenceEvidence } from './references.exact';
import { answer, dot, draft, length, mean, mid, parallel, perpendicular, type ExpandedReferenceDraft } from './references.fixtures';

const faceDiagonals: ReferenceEvidence = {
  kind: 'angle-lines',
  assumptions: ['The cube edge is 4; angles between complete lines are non-obtuse.'],
  assertions: [
    parallel('B', 'C1', 'A', 'D1'),
    length('A', 'B1', 32),
    length('A', 'D1', 32),
    length('B1', 'D1', 32),
    dot('A', 'B1', 'B', 'C1', 16),
  ],
};
const cubePlanes: ReferenceEvidence = {
  kind: 'angle-planes',
  assumptions: ['The cube edge is 4; the angle between planes is the non-obtuse one.'],
  constructions: [{ name: 'O', at: mid('B', 'D') }],
  assertions: [
    length('O', 'C', 8),
    length('O', 'C1', 24),
    perpendicular('B', 'D', 'O', 'C'),
    perpendicular('B', 'D', 'O', 'C1'),
    dot('O', 'C', 'O', 'C1', 8),
  ],
};
const octahedralAngle: ReferenceEvidence = {
  kind: 'dihedral-edge',
  assumptions: ['The regular octahedron has edge 4; the half-planes contain S and S₁, so the angle is obtuse, not its acute supplement.'],
  constructions: [{ name: 'M', at: mid('A', 'B') }],
  assertions: [
    length('M', 'S', 12),
    length('M', 'S1', 12),
    length('S', 'S1', 32),
    perpendicular('M', 'S', 'A', 'B'),
    perpendicular('M', 'S1', 'A', 'B'),
    dot('M', 'S', 'M', 'S1', -4),
  ],
};
export const ANGLE_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cube-face-diagonals',
    'synthetic',
    [
      'BC₁ is parallel to AD₁, so move the second line to AD₁ through A. The three sides of triangle AB₁D₁ are diagonals of square faces of the cube, all of length 4sqrt(2).',
      'Triangle AB₁D₁ is equilateral, hence angle B₁AD₁=60°. This angle is non-obtuse and is the required angle between the lines.',
    ],
    ['parallel-line-angle', 'equilateral-triangle'],
    answer('cosine-angle', 1, 4, '\\varphi = 60^\\circ'),
    faceDiagonals,
  ),
  draft(
    'cube-face-diagonals',
    'coordinate',
    [
      'Take the three edges at A as positive orthonormal axes. Then AB₁=(4,0,4) and BC₁=(0,4,4).',
      'Their scalar product is 16 and both squared lengths are 32. Thus cos φ=|16|/sqrt(32·32)=1/2, giving the non-obtuse line angle φ=60°.',
    ],
    ['orthonormal-frame', 'scalar-product-angle'],
    answer('cosine-angle', 1, 4, '\\varphi = 60^\\circ'),
    faceDiagonals,
  ),
  draft(
    'cube-midpoint-angle',
    'synthetic',
    [
      'Since BB₁ is parallel to CM, the line angle is the acute angle AMC. The cube gives AC=4sqrt(2), and M is the midpoint of CC₁, so CM=2.',
      'Triangle ACM is right at C. Hence AM²=32+4=36 and cos(angle AMC)=CM/AM=2/6=1/3. The required angle is arccos(1/3).',
    ],
    ['parallel-line-angle', 'pythagoras', 'right-triangle-cosine'],
    answer('cosine-angle', 1, 9, '\\varphi = \\arccos(1/3)'),
    {
      kind: 'angle-lines',
      assumptions: ['M is the midpoint of CC₁ in a cube of edge 4; the smaller line angle is requested.'],
      assertions: [
        length('C', 'M', 4),
        length('A', 'C', 32),
        length('A', 'M', 36),
        perpendicular('A', 'C', 'C', 'M'),
        parallel('B', 'B1', 'C', 'M'),
      ],
    },
  ),
  draft(
    'cube-planes-angle',
    'synthetic',
    [
      'The planes meet along BD. Let O be the midpoint of BD and AC. In the base, OC is perpendicular to BD. Since CC₁ is perpendicular to the base, BD is also perpendicular to plane OCC₁ and therefore to OC₁.',
      'Thus angle COC₁ is a linear angle between the planes. In right triangle OCC₁, OC=2sqrt(2), CC₁=4 and OC₁=2sqrt(6).',
      'The chosen angle is acute and has cosine OC/OC₁=sqrt(3)/3. Therefore φ=arccos(sqrt(3)/3).',
    ],
    ['linear-angle', 'perpendicular-line-plane', 'pythagoras'],
    answer('cosine-angle', 1, 3, '\\varphi = \\arccos(\\sqrt{3}/3)'),
    cubePlanes,
  ),
  draft(
    'cube-planes-angle',
    'coordinate',
    [
      'Take A as origin, with axes along AB, AD and AA₁. The base has normal n₁=(0,0,1). B=(4,0,0), D=(0,4,0), C₁=(4,4,4) give the second plane x+y−z=4 and normal n₂=(1,1,−1).',
      'For the non-obtuse plane angle take the absolute scalar product: cos φ=|n₁·n₂|/(|n₁||n₂|)=1/sqrt(3). Thus φ=arccos(sqrt(3)/3).',
    ],
    ['plane-normal', 'scalar-product-angle'],
    answer('cosine-angle', 1, 3, '\\varphi = \\arccos(\\sqrt{3}/3)'),
    cubePlanes,
  ),
  draft(
    'school-box-diagonal-base',
    'synthetic',
    [
      'The orthogonal projection of AC₁ onto the base is AC because CC₁ is perpendicular to the base. Thus the line–plane angle is angle C₁AC.',
      'In the base AC²=3²+4²=25. Right triangle ACC₁ gives AC₁²=25+12²=169, hence sin φ=CC₁/AC₁=12/13 and φ=arcsin(12/13).',
    ],
    ['orthogonal-projection-angle', 'pythagoras'],
    answer('sine-angle', 144, 169, '\\varphi = \\arcsin(12/13)'),
    {
      kind: 'angle-line-plane',
      assumptions: ['The box edges are AB=3, AD=4, AA₁=12.'],
      assertions: [
        length('A', 'C', 25),
        length('A', 'C1', 169),
        length('C', 'C1', 144),
        perpendicular('C', 'C1', 'A', 'B'),
        perpendicular('C', 'C1', 'A', 'D'),
      ],
    },
  ),
  draft(
    'school-box-diagonal-edge',
    'coordinate',
    [
      'Choose A as origin with orthonormal axes along AB, AD and AA₁. The edge dimensions give AC₁=(3,4,12) and AB=(3,0,0).',
      'Their scalar product is 9; the lengths are 13 and 3. Thus the smaller line angle satisfies cos φ=9/(13·3)=3/13, so φ=arccos(3/13).',
    ],
    ['orthonormal-frame', 'scalar-product-angle'],
    answer('cosine-angle', 9, 169, '\\varphi = \\arccos(3/13)'),
    {
      kind: 'angle-lines',
      assumptions: ['The box edges are AB=3, AD=4, AA₁=12; the line angle is non-obtuse.'],
      assertions: [length('A', 'C1', 169), length('A', 'B', 9), dot('A', 'C1', 'A', 'B', 9)],
    },
  ),
  draft(
    'school-pyramid4-opposite-lateral-lines',
    'synthetic',
    [
      'Let O be the centre of the square base. Its diagonal AC=6sqrt(2), so AO=3sqrt(2). Since SO=4 is perpendicular to the base, SA²=SC²=18+16=34.',
      'The cosine rule in triangle ASC gives cos(angle ASC)=(34+34−72)/(2·34)=−1/17. This triangle angle is obtuse.',
      'The angle between complete lines SA and SC is its supplement, whose cosine is 1/17. Therefore φ=arccos(1/17).',
    ],
    ['pythagoras', 'cosine-rule', 'non-obtuse-line-angle'],
    answer('cosine-angle', 1, 289, '\\varphi = \\arccos(1/17)'),
    {
      kind: 'angle-lines',
      assumptions: [
        'The regular square pyramid has base side 6 and altitude 4; line angles are non-obtuse even if the displayed rays form an obtuse angle.',
      ],
      assertions: [length('S', 'A', 34), length('S', 'C', 34), length('A', 'C', 72), dot('S', 'A', 'S', 'C', -2)],
    },
  ),
  draft(
    'school-octahedron-obtuse-dihedral',
    'synthetic',
    [
      'Let M be the midpoint of AB and O the centre of square ABCD. The equilateral faces SAB and S₁AB give SM=S₁M=2sqrt(3), both perpendicular to AB. Thus angle SMS₁ is the linear angle of the specified half-planes.',
      'Since OA=2sqrt(2) and SA=4, right triangle SOA gives SO=2sqrt(2). The apices lie on opposite sides of the square, hence SS₁=4sqrt(2).',
      'The cosine rule gives cos(angle SMS₁)=(12+12−32)/(2·12)=−1/3. Keep this obtuse angle: φ=arccos(−1/3).',
    ],
    ['linear-angle', 'pythagoras', 'cosine-rule'],
    answer('cosine-angle', 1, 9, '\\varphi = \\arccos(-1/3)', -1),
    octahedralAngle,
  ),
  draft(
    'school-octahedron-obtuse-dihedral',
    'coordinate',
    [
      'Put the centre of equatorial ABCD at the origin, with A=(2sqrt(2),0,0), B=(0,2sqrt(2),0), S=(0,0,2sqrt(2)) and S₁=(0,0,−2sqrt(2)). These give all octahedron edges length 4.',
      'The foot of both apices onto AB is M=(sqrt(2),sqrt(2),0). The rays MS and MS₁ point into the specified half-planes and both are perpendicular to AB.',
      'Their scalar product is −4 and their squared lengths are 12. Thus the signed cosine is −1/3, giving φ=arccos(−1/3); taking an absolute value would select the wrong half-planes.',
    ],
    ['orthonormal-frame', 'orthogonal-projection', 'oriented-linear-angle'],
    answer('cosine-angle', 1, 9, '\\varphi = \\arccos(-1/3)', -1),
    octahedralAngle,
  ),
  draft(
    'school-pyramid3-base-dihedral',
    'synthetic',
    [
      'Let M be the midpoint of AB and O the centre of equilateral ABC. Both MC and MS are perpendicular to AB, and the ray MC contains O. Therefore the specified linear angle is OMS.',
      'The base altitude is 3sqrt(3), so OM=sqrt(3). With SO=6 perpendicular to the base, SM²=3+36=39.',
      'In right triangle OMS, cos(angle OMS)=OM/SM=1/sqrt(13). The required angle is arccos(sqrt(13)/13).',
    ],
    ['linear-angle', 'centroid', 'pythagoras'],
    answer('cosine-angle', 1, 13, '\\varphi = \\arccos(\\sqrt{13}/13)', 1),
    {
      kind: 'dihedral-edge',
      assumptions: ['The regular triangular pyramid has base side 6 and altitude 6; the half-planes contain C and S.'],
      constructions: [
        { name: 'M', at: mid('A', 'B') },
        { name: 'O', at: mean('A', 'B', 'C') },
      ],
      assertions: [
        length('M', 'O', 3),
        length('S', 'M', 39),
        perpendicular('M', 'C', 'A', 'B'),
        perpendicular('M', 'S', 'A', 'B'),
        dot('M', 'C', 'M', 'S', 9),
      ],
    },
  ),
  draft(
    'school-prism3-face-diagonal-inclination',
    'synthetic',
    [
      'A₁ projects onto A in the base of the right prism, so BA is the projection of BA₁. The required angle is A₁BA.',
      'In right triangle ABA₁, AB=6 and AA₁=8, giving BA₁=10. Thus sin φ=8/10=4/5 and φ=arcsin(4/5).',
    ],
    ['orthogonal-projection-angle', 'pythagoras'],
    answer('sine-angle', 16, 25, '\\varphi = \\arcsin(4/5)'),
    {
      kind: 'angle-line-plane',
      assumptions: ['The right equilateral triangular prism has base side 6 and lateral edge 8.'],
      assertions: [
        length('A', 'B', 36),
        length('A', 'A1', 64),
        length('B', 'A1', 100),
        perpendicular('A', 'A1', 'A', 'B'),
        perpendicular('A', 'A1', 'A', 'C'),
      ],
    },
  ),
];
