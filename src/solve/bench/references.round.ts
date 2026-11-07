/** Round-body references keep π symbolic and use exact radius/axis geometry. */
import { along, answer, draft, length, mid, perpendicular, q, type ExpandedReferenceDraft } from './references.fixtures';
import type { ReferenceAssertion } from './references.exact';
const radius = (n: number): ReferenceAssertion => ({
  kind: 'body-radius2',
  body: 'body-1',
  value: q(n),
  claim: `The squared body radius is ${n}`,
});
export const ROUND_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'cylinder-volume',
    'coordinate',
    [
      'Take the cylinder axis as the vertical coordinate axis, from O at height 0 to O₁ at height 5. Every perpendicular section between these levels is a disk of radius 2 and area 4π.',
      'By the cylinder volume formula, base area times height gives V=πr²h=4π·5=20π.',
    ],
    ['axis-frame', 'cylinder-volume'],
    { ...answer('volume', 400, 1, 'V=20\\pi'), piPower: 1 },
    {
      kind: 'solid-volume',
      assumptions: ['The selected body is the closed right circular cylinder of radius 2 and height 5. π remains symbolic.'],
      assertions: [radius(4), length('O', 'O1', 25)],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'school-frustum-cone-volume',
    'coordinate',
    [
      'Take the axis OO₁ as vertical, with the lower base centre O at height 0 and the upper centre O₁ at height 4; the radii are 5 and 2. The generators meet at the apex of the completed cone, whose height H satisfies (H−4)/H=2/5, so H=20/3.',
      'The completed cone has volume π·25·(20/3)/3 and the cone cut off at the top has radius 2 and height 8/3, so its volume is π·4·(8/3)/3. The frustum is their difference: V=(500π−32π)/9=52π.',
    ],
    ['axis-frame', 'similar-triangles', 'cone-volume', 'volume-difference'],
    { ...answer('volume', 2704, 1, 'V=52\\pi'), piPower: 1 },
    {
      kind: 'solid-volume',
      assumptions: ['The selected body is the frustum of a right circular cone with base radii 5 and 2 and height 4. π remains symbolic.'],
      assertions: [radius(25), length('O', 'O1', 16)],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'school-frustum-cone-surface',
    'coordinate',
    [
      'In an axial section the generator is the leg of a right triangle whose other legs are the height 4 and the difference of the radii 5−2=3, so l=sqrt(4²+3²)=5.',
      'The lateral area is π(5+2)·5=35π, and the two bases add π·25+π·4=29π. The full surface area is S=64π.',
    ],
    ['axis-frame', 'pythagorean-theorem', 'frustum-total-surface'],
    { ...answer('area', 4096, 1, 'S=64\\pi'), piPower: 1 },
    {
      kind: 'solid-surface-area',
      assumptions: [
        'The selected body is the frustum of a right circular cone with base radii 5 and 2 and height 4; the full area includes both base disks.',
      ],
      assertions: [radius(25), length('O', 'O1', 16)],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'cone-surface-area',
    'coordinate',
    [
      'Take the axis OS as vertical, with base centre O at height 0 and apex S at height 4. A generator joins S to a base point at horizontal distance 3, so its length is l=sqrt(3²+4²)=5.',
      'The lateral area is πrl=15π and the base area is πr²=9π. The requested full surface area includes both, giving S=24π.',
    ],
    ['axis-frame', 'pythagorean-theorem', 'cone-total-surface'],
    { ...answer('area', 576, 1, 'S=24\\pi'), piPower: 1 },
    {
      kind: 'solid-surface-area',
      assumptions: ['The selected body is the closed right circular cone of radius 3 and height 4; full area includes its base disk.'],
      assertions: [
        radius(9),
        length('O', 'S', 16),
        { kind: 'body-slant2', body: 'body-1', value: q(25), claim: 'The squared generator length r²+h² is 25' },
      ],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'sphere-volume',
    'coordinate',
    [
      'Place the centre O at the origin. The sphere of radius 3 bounds the ball x²+y²+z²≤9.',
      'The volume formula gives V=(4/3)πr³=(4/3)π·27=36π.',
    ],
    ['centre-frame', 'sphere-volume'],
    { ...answer('volume', 1296, 1, 'V=36\\pi'), piPower: 1 },
    {
      kind: 'solid-volume',
      assumptions: ['The requested volume is the volume of the closed ball of radius 3, not a surface measure.'],
      assertions: [
        radius(9),
        { kind: 'body-radius6', body: 'body-1', value: q(729), claim: 'The square of r³ is 729, so r³=27 for positive radius' },
      ],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'cylinder-transverse-section',
    'coordinate',
    [
      'Set the cylinder axis as the z-axis, with O=(0,0,0), O₁=(0,0,5). The three points are midpoints of different generators, so each has z=5/2.',
      'They are noncollinear points on the radius-2 circle at this level and determine plane z=5/2. The full solid section is the disk x²+y²≤4, with area 4π.',
    ],
    ['axis-frame', 'equal-level-plane', 'disk-area'],
    { ...answer('area', 16, 1, 'S=4\\pi'), piPower: 1 },
    {
      kind: 'section',
      assumptions: ['The selected cylinder has radius 2 and height 5; the section of the solid includes the disk interior.'],
      constructions: [{ name: 'H', at: mid('O', 'O1') }],
      assertions: [
        radius(4),
        length('O', 'H', 25, 4),
        length('H', 'M', 4),
        length('H', 'N', 4),
        length('H', 'K', 4),
        perpendicular('O', 'O1', 'M', 'N'),
        perpendicular('O', 'O1', 'M', 'K'),
      ],
    },
    'src/tasks/book/core.ts',
  ),
  draft(
    'school-cone-axial-section',
    'coordinate',
    [
      'Choose the cone axis as z-axis and OM as x-axis: O=(0,0,0), S=(0,0,4), M=(3,0,0). The axial cutting plane is y=0.',
      'Its intersection with the base disk is diameter MR, where R=(−3,0,0). The full cone section is triangle MSR, with base 6 and altitude 4. Its area is 6·4/2=12.',
    ],
    ['axis-frame', 'axial-section', 'triangle-area'],
    answer('area', 144, 1, 'S=12'),
    {
      kind: 'section',
      assumptions: [
        'The right circular cone has radius 3 and height 4; the stated cutting plane contains its entire axis and a base rim point.',
      ],
      constructions: [{ name: 'R', at: along('M', 'O', 2) }],
      assertions: [radius(9), length('M', 'R', 36), length('O', 'S', 16), length('S', 'M', 25), perpendicular('M', 'R', 'O', 'S')],
    },
    'src/tasks/book/solidPractice.ts',
  ),
  draft(
    'school-sphere-latitude-section',
    'coordinate',
    [
      'Use the sphere centre O as origin and the polar axis as z-axis. Latitude 30° on a radius-4 sphere gives z=4sin30°=2 and horizontal radius 4cos30°=2sqrt(3).',
      'The three longitudes give M=(2sqrt(3),0,2), N=(0,2sqrt(3),2), K=(−2sqrt(3),0,2), hence the cutting plane is z=2.',
      'Its centre is H=(0,0,2), and the section radius squared is 4²−2²=12. The complete disk therefore has area 12π.',
    ],
    ['latitude-frame', 'plane-incidence', 'sphere-section-radius'],
    { ...answer('area', 144, 1, 'S=12\\pi'), piPower: 1 },
    {
      kind: 'section',
      assumptions: [
        'The selected sphere has radius 4. Latitudes are 30° with longitudes 0°,90°,180° in its source frame; the requested area is the disk area.',
      ],
      constructions: [{ name: 'H', at: mid('M', 'K') }],
      assertions: [
        radius(16),
        length('O', 'M', 16),
        length('O', 'H', 4),
        length('H', 'M', 12),
        length('H', 'N', 12),
        perpendicular('O', 'H', 'M', 'K'),
        perpendicular('O', 'H', 'M', 'N'),
      ],
    },
    'src/tasks/book/solidPractice.ts',
  ),
];
