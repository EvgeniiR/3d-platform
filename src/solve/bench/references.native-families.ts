/** Independent source-task yardsticks, fixed before reading the generated proofs.
 * These probes are engineering acceptance, not task-book offers or human pedagogy approval. */
import type { LibraryTask } from '../../tasks/library';
import type { ReferenceExpected } from './references.expected';
import { q } from './references.fixtures';
import type { ReferenceYardstick } from './scorer';

export interface NativeFamilyReference extends ReferenceYardstick {
  readonly family: 'angle' | 'skew' | 'section-kind';
  readonly source: LibraryTask;
  readonly expected: ReferenceExpected;
  readonly pedagogy: 'agent-drafted/unreviewed';
  readonly acceptance: {
    readonly basis: 'engineering-milestone';
    readonly membership: 'held-out';
    readonly maxSteps: number;
  };
}

function source(id: string, template: LibraryTask['template'], kind: LibraryTask['kind'], slots: LibraryTask['slots']): LibraryTask {
  return {
    id,
    template,
    kind,
    slots,
    title: 'Independent native solid source probe',
    statement: 'Use the given solid and task fields.',
    method: 'synthetic',
    methods: ['synthetic'],
  };
}
function reference(
  family: NativeFamilyReference['family'],
  task: LibraryTask,
  teacherSteps: readonly string[],
  expected: ReferenceExpected,
  maxSteps: number,
): NativeFamilyReference {
  return {
    family,
    source: task,
    task: task.id,
    method: 'synthetic',
    teacherSteps,
    expected,
    keyRules: [],
    pedagogy: 'agent-drafted/unreviewed',
    acceptance: { basis: 'engineering-milestone', membership: 'held-out', maxSteps },
  };
}

const pyramidSteps = [
  'Let O be the base centre, M the midpoint of CD and N the midpoint of AB. Square geometry gives MN perpendicular to AB, MN = a, OM = a/2; SO = h is perpendicular to the base.',
  'AB is perpendicular to plane SMN. The orthogonal projection of CS onto that plane is SM. The perpendicular from N to the complete line SM can be translated parallel to AB to join AB to CS, perpendicular to both lines; hence their distance equals dist(N,SM).',
  'In right triangle SOM, SM² = h² + a²/4.',
  'Triangle NSM has area MN·SO/2 = ah/2. Its altitude to the complete line SM is the required distance d, including when its foot lies beyond S.',
  'Equating the area expressions gives d = ah/SM = 2ah/sqrt(a²+4h²).',
];
const rectangleSteps = [
  'The cutting plane contains AC and AA1. Since CC1 is parallel to AA1, it contains C1 as well. Its full face chords AC, CC1, C1A1 and A1A close the entire convex section.',
  'Opposite section sides are parallel. AA1 is perpendicular to the base and hence to AC, so ACC1A1 is a rectangle.',
  'Pythagoras gives AC² = AB² + AD². The rectangle is a square exactly when this equals AA1²; otherwise its most specific name is rectangle.',
];

export const NATIVE_FAMILY_REFERENCES: readonly NativeFamilyReference[] = [
  reference(
    'angle',
    source('native-angle-11-7-3', { id: 'box', params: { a: '11', b: '7', c: '3' } }, 'angle-planes', {
      plane1: ['A', 'B', 'C'],
      plane2: ['A1', 'B1', 'D'],
    }),
    [
      'A1B1 is parallel to DC. The plane A1B1D therefore contains DC; its intersection with the base plane is exactly DC, since A1 is outside the base.',
      'DA and DA1 are perpendicular to DC: DC is perpendicular to both AD and AA1, hence to their plane. Thus the non-obtuse plane angle is angle ADA1.',
      'Triangle DAA1 is right at A, with AD = 7 and AA1 = 3; DA1² = 58.',
      'Therefore tan(angle ADA1) = 3/7 and the required angle is arctan(3/7).',
    ],
    { quantity: 'cosine-angle', squared: q(49, 58), tex: '\\varphi = \\arctan(3/7)' },
    6,
  ),
  reference(
    'skew',
    source('native-skew-box-11-7-3', { id: 'box', params: { a: '11', b: '7', c: '3' } }, 'distance-skew-lines', {
      l1: ['A', 'B'],
      l2: ['C', 'C1'],
    }),
    [
      'B lies on AB and C lies on CC1. In the rectangular box, BC is perpendicular to AB and to CC1.',
      'Thus BC is a common perpendicular of the two complete lines; they are skew and their distance is BC = AD = 7.',
    ],
    { quantity: 'distance', squared: q(49), tex: 'd = 7' },
    4,
  ),
  ...(
    [
      ['native-skew-pyramid-14-9', '14', '9', 7938, 65],
      ['native-skew-pyramid-shallow', '10', '2', 400, 29],
      ['native-skew-pyramid-apex-foot', '10', '5', 50, 1],
    ] as const
  ).map(([id, a, h, numerator, denominator]) =>
    reference(
      'skew',
      source(id, { id: 'pyramid', params: { n: '4', a, h } }, 'distance-skew-lines', { l1: ['A', 'B'], l2: ['C', 'S'] }),
      pyramidSteps,
      { quantity: 'distance', squared: q(numerator, denominator), tex: 'd = 2ah/\\sqrt{a^2+4h^2}' },
      7,
    ),
  ),
  reference(
    'section-kind',
    source('native-kind-cube-7', { id: 'cube', params: { a: '7' } }, 'section-kind', { plane: ['B', 'D', 'A1'] }),
    [
      'The face chords BD, DA1 and A1B close the full triangular section: each chord is the complete trace on its face, and the solid is convex.',
      'Each side is a diagonal of a square face of side 7, so all three squared lengths equal 98. The section is an equilateral triangle.',
    ],
    { quantity: 'polygon-kind', kind: 'equilateral-triangle', boundary: ['B', 'D', 'A1'], tex: 'equilateral triangle' },
    6,
  ),
  ...(
    [
      ['native-kind-box-square', '25', 'square'],
      ['native-kind-box-below', '24', 'rectangle'],
      ['native-kind-box-above', '26', 'rectangle'],
    ] as const
  ).map(([id, c, kind]) =>
    reference(
      'section-kind',
      source(id, { id: 'box', params: { a: '7', b: '24', c } }, 'section-kind', { plane: ['A', 'C', 'A1'] }),
      rectangleSteps,
      { quantity: 'polygon-kind', kind, boundary: ['A', 'C', 'C1', 'A1'], tex: kind },
      6,
    ),
  ),
];
