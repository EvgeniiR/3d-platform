/** Independent inverse-given source references, fixed before tuning the search or presentation. */
import type { LibraryTask } from '../../tasks/library';
import type { ReferenceYardstick } from './scorer';
import type { MetricReferenceExpected } from './references.expected';
import { q } from './references.fixtures';

export interface InverseDimensionReference extends ReferenceYardstick {
  readonly source: LibraryTask;
  readonly expected: MetricReferenceExpected;
  readonly pedagogy: 'agent-drafted/unreviewed';
  readonly acceptance: {
    readonly basis: 'engineering-milestone';
    readonly membership: 'calibration' | 'held-out';
    readonly maxSteps: number;
  };
}
const cubeProof = [
  'A cube has equal edges. Pythagoras on a face gives d_face²=2s²; Pythagoras on a diagonal rectangle gives d_space²=3s². Recover the positive edge length from the stated diagonal.',
  'A lateral edge is perpendicular to the base, so its length is the height.',
  'For B and plane ADC1, use a perpendicular section or the independently obtained tetrahedron volume and base area; d²=s²/2.',
];
const boxProof = [
  'The native edges are pairwise perpendicular. For a space diagonal, c²=d²-a²-b². For three face diagonals, add two squared Pythagorean equalities and subtract the third to recover twice each squared edge.',
  'Opposite native edges are equal. The lateral edge gives the height.',
  'For B and plane ADC1, triangle ADC1 has area b·sqrt(a²+c²)/2. Tetrahedron BADC1 has volume abc/6; hence d=ac/sqrt(a²+c²).',
];
function pair(
  id: string,
  template: LibraryTask['template'],
  height: number,
  square: ReturnType<typeof q>,
  membership: 'calibration' | 'held-out',
  cube = false,
): InverseDimensionReference[] {
  return (['height', 'oblique'] as const).map((target) => {
    const task: LibraryTask = {
      id: `${id}-${target}`,
      title: 'Inverse dimension source reference',
      statement: 'Use the given solid and task fields.',
      template,
      kind: 'distance-point-plane',
      slots: { point: target === 'height' ? ['A1'] : ['B'], plane: target === 'height' ? ['A', 'B', 'D'] : ['A', 'D', 'C1'] },
      method: 'synthetic',
      methods: ['synthetic'],
    };
    return {
      task: task.id,
      source: task,
      method: 'synthetic',
      teacherSteps: cube ? cubeProof : boxProof,
      keyRules: ['inverse.box-edge'],
      expected: {
        quantity: 'distance',
        squared: target === 'height' ? q(height * height) : square,
        tex: target === 'height' ? `d = ${height}` : 'd = ac/\\sqrt{a^2+c^2}',
      },
      pedagogy: 'agent-drafted/unreviewed',
      acceptance: { basis: 'engineering-milestone', membership, maxSteps: target === 'height' ? 5 : 9 },
    };
  });
}
export const INVERSE_DIMENSION_REFERENCES: readonly InverseDimensionReference[] = [
  ...pair(
    'inverse-cube-face',
    { id: 'cube', params: { definition: 'face-diagonal', faceDiagonal: '4*sqrt(2)' } },
    4,
    q(8),
    'calibration',
    true,
  ),
  ...pair(
    'inverse-cube-space',
    { id: 'cube', params: { definition: 'space-diagonal', spaceDiagonal: '4*sqrt(3)' } },
    4,
    q(8),
    'calibration',
    true,
  ),
  ...pair(
    'inverse-box-space',
    { id: 'box', params: { definition: 'space-diagonal', a: '3', b: '4', spaceDiagonal: '13' } },
    12,
    q(144, 17),
    'calibration',
  ),
  ...pair(
    'inverse-box-faces',
    { id: 'box', params: { definition: 'face-diagonals', baseDiagonal: '5', faceDiagonalAB: 'sqrt(153)', faceDiagonalAD: 'sqrt(160)' } },
    12,
    q(144, 17),
    'calibration',
  ),
  ...pair(
    'inverse-held-cube-face',
    { id: 'cube', params: { definition: 'face-diagonal', faceDiagonal: '7*sqrt(2)' } },
    7,
    q(49, 2),
    'held-out',
    true,
  ),
  ...pair(
    'inverse-held-cube-space',
    { id: 'cube', params: { definition: 'space-diagonal', spaceDiagonal: '7*sqrt(3)' } },
    7,
    q(49, 2),
    'held-out',
    true,
  ),
  ...pair(
    'inverse-held-box-space',
    { id: 'box', params: { definition: 'space-diagonal', a: '2', b: '3', spaceDiagonal: '7' } },
    6,
    q(18, 5),
    'held-out',
  ),
  ...pair(
    'inverse-held-box-faces',
    {
      id: 'box',
      params: { definition: 'face-diagonals', baseDiagonal: 'sqrt(13)', faceDiagonalAB: 'sqrt(40)', faceDiagonalAD: 'sqrt(45)' },
    },
    6,
    q(18, 5),
    'held-out',
  ),
];

/** A separate reviewer assigns these source tasks before seeing their printed output. */
export const INVERSE_DIMENSION_COMPOSITION_REFERENCES: readonly InverseDimensionReference[] = [
  ...(['face-diagonal', 'space-diagonal'] as const).map((mode): InverseDimensionReference => ({
    task: `inverse-fractional-cube-${mode}`,
    method: 'synthetic' as const,
    source: {
      id: `inverse-fractional-cube-${mode}`,
      title: 'Fractional inverse cube source',
      statement: 'Use the given solid and task fields.',
      template: {
        id: 'cube',
        params:
          mode === 'face-diagonal'
            ? { definition: mode, faceDiagonal: '11*sqrt(2)/2' }
            : { definition: mode, spaceDiagonal: '11*sqrt(3)/2' },
      },
      kind: 'distance-point-plane' as const,
      slots: { point: ['A'], plane: ['B', 'D', 'C1'] },
      method: 'synthetic' as const,
      methods: ['synthetic' as const],
    },
    teacherSteps: [
      'Recover the positive cube edge 11/2 from the stated face or space diagonal by Pythagoras.',
      'Triangle BDC1 has three equal face diagonals as sides, hence area sqrt(3)s²/2. Tetrahedron ABDC1 has volume s³/6; its altitude is s/sqrt(3), hence squared distance 121/12.',
    ],
    keyRules: ['inverse.box-edge'],
    expected: { quantity: 'distance' as const, squared: q(121, 12), tex: 'd = 11\\sqrt{3}/6' },
    pedagogy: 'agent-drafted/unreviewed' as const,
    acceptance: { basis: 'engineering-milestone' as const, membership: 'held-out' as const, maxSteps: 9 },
  })),
  ...(
    [
      ['space', { definition: 'space-diagonal', a: '5', b: '12', spaceDiagonal: '15' }, q(18, 25)],
      ['faces', { definition: 'face-diagonals', baseDiagonal: '13', faceDiagonalAB: 'sqrt(61)', faceDiagonalAD: '6*sqrt(5)' }, q(4, 5)],
    ] as const
  ).map(([id, params, value]): InverseDimensionReference => ({
    task: `inverse-box-${id}-plane-angle`,
    method: 'synthetic' as const,
    source: {
      id: `inverse-box-${id}-plane-angle`,
      title: 'Inverse box plane angle source',
      statement: 'Use the given solid and task fields.',
      template: { id: 'box', params },
      kind: 'angle-planes' as const,
      slots: { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'D'] },
      method: 'synthetic' as const,
      methods: ['synthetic' as const],
    },
    teacherSteps: [
      'Recover each needed edge from the stated space or three face diagonals using Pythagorean equalities.',
      'The planes intersect along DC because A1B1 is parallel to DC and A1 is outside the base.',
      'DC is perpendicular to plane DAA1, so DA and DA1 give the non-obtuse plane angle. Triangle DAA1 is right at A.',
      'The cosine squared is AD² divided by AD²+AA1²: 144/(144+56)=18/25 or 144/(144+36)=4/5.',
    ],
    keyRules: ['inverse.box-edge'],
    expected: { quantity: 'cosine-angle' as const, squared: value, tex: 'cos²φ = AD²/(AD²+AA1²)' },
    pedagogy: 'agent-drafted/unreviewed' as const,
    acceptance: { basis: 'engineering-milestone' as const, membership: 'held-out' as const, maxSteps: 9 },
  })),
];
