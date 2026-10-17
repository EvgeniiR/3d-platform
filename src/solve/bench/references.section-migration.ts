/** Independently drafted section yardsticks. These migration probes deliberately stay outside
 * TEACHER_REFERENCES and offered-pair scoring until the coordinator integrates each product slice.
 * No solver output or task-book expected string supplies any assertion or teaching paragraph. */
import type { LibraryTask } from '../../tasks/library';
import { TEACHER_REFERENCES } from './references';
import { along, answer, dot, foot, length, mid, parallel, perpendicular, q } from './references.fixtures';
import type { ReferencePoint } from './references.exact';
import type { DirectedShare, SectionMigrationReference, SectionWitness } from './references.section-validation';

export const SECTION_MIGRATION_STATUS = {
  integration: 'pending-product-integration',
  truth: 'exact-independent-checks',
  scope: 'answer-and-selected-intermediates',
  proofReplay: 'not-implemented',
  pedagogy: 'unreviewed',
  basis: 'task-definitions',
} as const;

/** Preserve existing area pairs and equilateral classification pairs without copying their drafts. */
export const REUSED_SECTION_REFERENCES = TEACHER_REFERENCES.filter(
  (r) => r.evidence?.kind === 'section' || r.task === 'supplement1-cube-kind-a1bc1',
);
const corner = (point: ReferencePoint, a: string, b: string, n: number, d = 1): DirectedShare => ({ point, edge: [a, b], share: q(n, d) });
const similarity = (
  configuration: 'thales' | 'sides' | 'moved' | 'hourglass' | 'apex',
  first: readonly [ReferencePoint, ReferencePoint, ReferencePoint],
  second: readonly [ReferencePoint, ReferencePoint, ReferencePoint],
  n: number,
  d = 1,
): SectionWitness => ({ kind: 'similarity', configuration, first, second, scale: q(n, d) });

const headline: Omit<SectionMigrationReference, 'method'> = {
  task: 'supplement1-cube-parallel-a1bc1',
  teacherSteps: [
    'Parallel planes have parallel traces on each face. Since AK=2, the face diagonal direction A₁B places P on AB with AP=2. In the base, PQ is parallel to A₁C₁ and therefore to AC; it reaches Q on BC with BQ=4.',
    'Following the same face parallels gives R on CC₁ with CR=2, U on D₁C₁ with D₁U=2, and V on A₁D₁ with A₁V=4. The full section is KPQRUV; all six face chords lie in the given plane and exhaust its convex boundary.',
    'Project orthogonally onto ABCD. The ordered feet are A,P,Q,C,U₀,V₀, where DU₀=2 and AV₀=4. They leave exactly the disjoint right triangles BPQ and DU₀V₀ outside the projected polygon. Thus Sproj=6²−4²/2−2²/2=26.',
    'Let H be the perpendicular foot of A on the supporting line PQ. Since PQ is parallel to AC, its angle with AB is 45°, so AH=AP/sqrt(2)=sqrt(2). Both AH and AK are perpendicular to PQ, hence KH is also perpendicular to PQ and lies in the cutting plane.',
    'The normal-section angle KHA is the inclination to the base. Triangle KAH is right at A, so KH²=AK²+AH²=6 and cos²(KHA)=AH²/KH²=1/3.',
    'Orthogonal projection gives S=Sproj/cos(KHA)=26sqrt(3), hence S²=2028.',
  ],
  keyRules: ['parallel-face-traces', 'directed-divisions', 'rectangle-minus-corners', 'pythagoras', 'projection-area'],
  expected: answer('area', 2028, 1, 'S = 26\\sqrt{3}'),
  constructions: [
    { name: 'P', at: along('A', 'B', 1, 3) },
    { name: 'Q', at: along('B', 'C', 2, 3) },
    { name: 'R', at: along('C', 'C1', 1, 3) },
    { name: 'U', at: along('D1', 'C1', 1, 3) },
    { name: 'V', at: along('A1', 'D1', 2, 3) },
    { name: 'U0', at: along('D', 'C', 1, 3) },
    { name: 'V0', at: along('A', 'D', 2, 3) },
    { name: 'H', at: foot('A', 'P', 'Q') },
  ],
  boundary: ['K', 'P', 'Q', 'R', 'U', 'V'],
  corners: [
    corner('K', 'A', 'A1', 1, 3),
    corner('P', 'A', 'B', 1, 3),
    corner('Q', 'B', 'C', 2, 3),
    corner('R', 'C', 'C1', 1, 3),
    corner('U', 'D1', 'C1', 1, 3),
    corner('V', 'A1', 'D1', 2, 3),
  ],
  assertions: [
    length('A', 'H', 2),
    length('K', 'H', 6),
    perpendicular('A', 'H', 'P', 'Q'),
    perpendicular('K', 'H', 'P', 'Q'),
    parallel('P', 'Q', 'A', 'C'),
  ],
  witnesses: [
    similarity('thales', ['A', 'K', 'P'], ['A', 'A1', 'B'], 1, 3),
    {
      kind: 'rectangle-minus-corners',
      rectangle: ['A', 'B', 'C', 'D'],
      outline: ['A', 'P', 'Q', 'C', 'U0', 'V0'],
      cuts: [
        { corner: 1, incoming: 'P', outgoing: 'Q' },
        { corner: 3, incoming: 'U0', outgoing: 'V0' },
      ],
      area: q(26),
    },
    {
      kind: 'projection',
      plane: ['A', 'B', 'D'],
      feet: ['A', 'P', 'Q', 'C', 'U0', 'V0'],
      inclination: { origin: 'H', sectionPoint: 'K', planePoint: 'A', cosineSquared: q(1, 3) },
    },
  ],
};

const pyramid: SectionMigrationReference = {
  task: 'supplement1-pyramid-mc-parallel-bd',
  method: 'traces',
  teacherSteps: [
    'In diagonal plane SBD draw MN through M parallel to BD. The midpoint theorem gives N as the midpoint of SD. If O is the base centre and T the midpoint of MN, then T is the midpoint of SO.',
    'The second diagonal plane SAC meets the cutting plane along CT. Let P be the intersection of CT with SA and E the midpoint of SA. In triangle SAO, ET is parallel to AO and ET=AC/4. Triangles PET and PAC are similar with PE/PA=PT/PC=1/4. Since AE=PA−PE=SA/2, PA=2SA/3 and SP/SA=1/3. The face chords MC,CN,NP,PM close the entire section.',
    'BD is perpendicular to AC and SO, hence perpendicular to plane SAC. Thus CT and PT are both perpendicular to MN. Since MN=BD/2=3sqrt(2), OC=3sqrt(2), OT=3, Pythagoras in COT gives CT=3sqrt(3).',
    'The proved ratios place P,T,C in that order. Since PT/PC=1/4, CT=PC−PT=3PT and therefore PT=CT/3=sqrt(3). Thus P and C lie on opposite sides of MN, whose midpoint is T.',
    'The nonoverlapping triangles MCN and MNP have common base MN and altitudes CT and PT on opposite sides. S=MN·(CT+PT)/2=3sqrt(2)·4sqrt(3)/2=6sqrt(6), so S²=216.',
  ],
  keyRules: ['triangle-midline', 'directed-divisions', 'perpendicular-line-plane', 'pythagoras', 'triangle-partition'],
  expected: answer('area', 216, 1, 'S = 6\\sqrt{6}'),
  constructions: [
    { name: 'N', at: mid('S', 'D') },
    { name: 'P', at: along('S', 'A', 1, 3) },
    { name: 'O', at: mid('B', 'D') },
    { name: 'T', at: mid('M', 'N') },
    { name: 'E', at: mid('S', 'A') },
  ],
  boundary: ['M', 'C', 'N', 'P'],
  corners: [corner('M', 'S', 'B', 1, 2), corner('C', 'C', 'S', 0), corner('N', 'S', 'D', 1, 2), corner('P', 'S', 'A', 1, 3)],
  assertions: [
    length('M', 'N', 18),
    length('C', 'T', 27),
    length('P', 'T', 3),
    perpendicular('M', 'N', 'C', 'P'),
    parallel('M', 'N', 'B', 'D'),
  ],
  witnesses: [
    similarity('thales', ['P', 'E', 'T'], ['P', 'A', 'C'], 1, 4),
    { kind: 'on-line', point: 'P', line: ['C', 'T'] },
    {
      kind: 'fan',
      triangles: [
        ['M', 'C', 'N'],
        ['M', 'N', 'P'],
      ],
    },
  ],
};

const traceReferences: SectionMigrationReference[] = [
  {
    task: 'supplement1-cube-klm',
    method: 'traces',
    teacherSteps: [
      'KL is the top-face trace. The parallel bottom-face trace through M reaches P on AD. In the parallel face triangles DMP and D₁LK, DM/D₁L=3/4, so DP/D₁K=3/4 and AP/AD=3/4.',
      'Join P to K on ADD₁A₁ and L to M on CDD₁C₁. K,L,M,P are all the edge intersections; these four face chords form the full section.',
      'KL and PM are parallel, with lengths 2sqrt(5) and 3sqrt(5)/2. Let K₀ be the vertical projection of K onto AD. Then PK₀=AP−AK₀=9/2−4=1/2. In the right triangle DMP, sin(angle DPM)=DM/PM=2/sqrt(5), so the distance from K₀ to PM is 1/sqrt(5). The section height therefore satisfies h²=6²+1/5=181/5.',
      'The trapezoid area is S=(2sqrt(5)+3sqrt(5)/2)·sqrt(181/5)/2=7sqrt(181)/4.',
    ],
    keyRules: ['corresponding-parallel-sides', 'parallel-face-traces', 'trapezoid-area'],
    expected: answer('area', 8869, 16, 'S = 7\\sqrt{181}/4'),
    constructions: [
      { name: 'P', at: along('A', 'D', 3, 4) },
      { name: 'H', at: foot('K', 'M', 'P') },
    ],
    boundary: ['K', 'L', 'M', 'P'],
    corners: [corner('K', 'A1', 'D1', 2, 3), corner('L', 'D1', 'C1', 2, 3), corner('M', 'C', 'D', 1, 2), corner('P', 'A', 'D', 3, 4)],
    assertions: [length('K', 'L', 20), length('M', 'P', 45, 4), length('K', 'H', 181, 5), perpendicular('K', 'H', 'M', 'P')],
    witnesses: [similarity('sides', ['D', 'M', 'P'], ['D1', 'L', 'K'], 3, 4)],
  },
  {
    task: 'supplement1-cube-parallel-bc1',
    method: 'traces',
    teacherSteps: [
      'Through A₁ draw the parallel to BC₁ in ADD₁A₁, meeting the continuation of DD₁ at X. The equal parallel-edge triangles D₁A₁X and CBC₁ give D₁X=4, so DX/DD₁=2.',
      'On the opposite face join X to M. D₁X and CC₁ are parallel, equally directed and both have length 4, so D₁XC₁C is a parallelogram. Its diagonals D₁C₁ and XC bisect each other. Since M is the midpoint of D₁C₁, X,M,C are collinear. The trace therefore reaches C itself, with CC/CC₁=0; triangles MXD₁ and MCC₁ now have directed hourglass scale −1.',
      'The base trace through C parallel to A₁M reaches P, the midpoint of AB. Triangles BCP and D₁A₁M have directed scale −1. The full section is A₁PCM.',
      'All four sides have length 2sqrt(5), and opposite sides are parallel, so A₁PCM is a rhombus. Repeated Pythagoras in the cube gives A₁C²=48 and PM²=32. The rhombus diagonals are perpendicular, so S²=A₁C²·PM²/4=384 and S=8sqrt(6).',
    ],
    keyRules: ['corresponding-parallel-sides', 'hourglass', 'reached-vertex', 'rhombus-diagonal-area'],
    expected: answer('area', 384, 1, 'S = 8\\sqrt{6}'),
    constructions: [
      { name: 'X', at: along('D', 'D1', 2) },
      { name: 'P', at: mid('A', 'B') },
    ],
    boundary: ['A1', 'P', 'C', 'M'],
    corners: [corner('A1', 'A', 'A1', 1), corner('P', 'A', 'B', 1, 2), corner('C', 'C', 'C1', 0), corner('M', 'D1', 'C1', 1, 2)],
    continuations: [corner('X', 'D', 'D1', 2)],
    assertions: [
      length('A1', 'M', 20),
      length('A1', 'P', 20),
      length('A1', 'C', 48),
      length('P', 'M', 32),
      perpendicular('A1', 'C', 'P', 'M'),
    ],
    witnesses: [
      similarity('sides', ['D1', 'A1', 'X'], ['C', 'B', 'C1'], 1),
      similarity('hourglass', ['M', 'X', 'D1'], ['M', 'C', 'C1'], -1),
      similarity('sides', ['B', 'C', 'P'], ['D1', 'A1', 'M'], -1),
      { kind: 'on-line', point: 'C', line: ['X', 'M'] },
    ],
  },
  {
    task: 'supplement1-prism-parallel-a1n-mb',
    method: 'traces',
    teacherSteps: [
      'In face BCC₁B₁ draw through N the parallel to BC₁. In triangle CC₁B the midpoint theorem gives P as the midpoint of CB.',
      'In triangle ABC, the midpoint P of BC corresponds by vertical translation to M on B₁C₁, so AP is parallel and equal to A₁M. The required second trace through P therefore reaches A, not a new point on an edge. Join A to N to close the full triangular section APN.',
      'AP is an altitude of the equilateral base, hence AP=3sqrt(3). Let H be the foot of N on AP. Since the horizontal projection of N is C and CP=3 is perpendicular to AP, while CN=3 is vertical, NH²=3²+3²=18 and H=P.',
      'The right triangle APN has area S=AP·PN/2=3sqrt(3)·3sqrt(2)/2=9sqrt(6)/2.',
    ],
    keyRules: ['triangle-midline', 'corresponding-parallel-sides', 'reached-vertex', 'right-triangle-area'],
    expected: answer('area', 243, 2, 'S = 9\\sqrt{6}/2'),
    constructions: [{ name: 'P', at: mid('B', 'C') }],
    boundary: ['A', 'P', 'N'],
    corners: [corner('A', 'A', 'A1', 0), corner('P', 'B', 'C', 1, 2), corner('N', 'C', 'C1', 1, 2)],
    assertions: [length('A', 'P', 27), length('P', 'N', 18), perpendicular('A', 'P', 'P', 'N'), parallel('A', 'P', 'A1', 'M')],
    witnesses: [similarity('thales', ['C', 'P', 'N'], ['C', 'B', 'C1'], 1, 2)],
  },
  {
    task: 'supplement1-cube-parallel-d1cek',
    method: 'traces',
    teacherSteps: [
      'On CDD₁C₁ draw through D₁ the parallel to CK, reaching R on CC₁. KCRD₁ is a parallelogram, so CR=KD₁=2 and CR/CC₁=1/2.',
      'On the top face draw through D₁ the parallel to CE, reaching X on the continuation of B₁C₁. Triangles C₁D₁X and BEC have directed scale 2, hence C₁X=8 and B₁X=12; the directed B₁C₁ share of X is 3.',
      'Join X to R on BCC₁B₁ and let P be its meeting with BB₁. Triangles XC₁R and XB₁P have directed scale 2/3, so B₁P=3 and BP/BB₁=1/4.',
      'Translate the edge DC to TP in ABB₁A₁, with T on AA₁ at AT=BP=1. Through P draw the parallel to CK, reaching Q on AA₁. The translated triangles TPQ and DCK are equal, so TQ=DK=2 and AQ/AA₁=3/4. The complete section is D₁RPQ.',
      'RP and QD₁ are parallel with length sqrt(17), while PQ and D₁R are parallel with length 2sqrt(5). Repeated Pythagoras gives D₁P²=4²+4²+3²=41. The cosine rule in triangle D₁RP gives cos(angle D₁RP)=−2/sqrt(340). Thus S²=17·20·(1−4/340)=336 and S=4sqrt(21).',
    ],
    keyRules: ['parallelogram', 'corresponding-parallel-sides', 'apex', 'translated-triangle', 'parallelogram-area'],
    expected: answer('area', 336, 1, 'S = 4\\sqrt{21}'),
    constructions: [
      { name: 'R', at: mid('C', 'C1') },
      { name: 'X', at: along('B1', 'C1', 3) },
      { name: 'P', at: along('B', 'B1', 1, 4) },
      { name: 'T', at: along('A', 'A1', 1, 4) },
      { name: 'Q', at: along('A', 'A1', 3, 4) },
    ],
    boundary: ['D1', 'R', 'P', 'Q'],
    corners: [corner('D1', 'D', 'D1', 1), corner('R', 'C', 'C1', 1, 2), corner('P', 'B', 'B1', 1, 4), corner('Q', 'A', 'A1', 3, 4)],
    continuations: [corner('X', 'B1', 'C1', 3)],
    assertions: [length('D1', 'R', 20), length('R', 'P', 17), length('D1', 'P', 41), dot('R', 'P', 'R', 'D1', -2)],
    witnesses: [
      { kind: 'parallelogram', configuration: 'parallelogram', cycle: ['K', 'C', 'R', 'D1'] },
      similarity('sides', ['C1', 'D1', 'X'], ['B', 'E', 'C'], 2),
      similarity('apex', ['X', 'C1', 'R'], ['X', 'B1', 'P'], 2, 3),
      { kind: 'parallelogram', configuration: 'parallelogram', cycle: ['A', 'B', 'P', 'T'] },
      similarity('moved', ['T', 'P', 'Q'], ['D', 'C', 'K'], 1),
    ],
  },
];

const shape = (
  task: string,
  boundary: readonly ReferencePoint[],
  kind:
    | 'isosceles-triangle'
    | 'isosceles-trapezoid'
    | 'rectangle'
    | 'regular-polygon'
    | 'parallelogram'
    | 'rhombus'
    | 'trapezoid'
    | 'right-trapezoid',
  corners: readonly DirectedShare[],
  constructions: SectionMigrationReference['constructions'],
  teacherSteps: readonly string[],
  assertions: SectionMigrationReference['assertions'],
  source?: LibraryTask,
): SectionMigrationReference => ({
  task,
  method: 'synthetic',
  source,
  boundary,
  corners,
  constructions,
  teacherSteps,
  assertions,
  witnesses: [],
  keyRules: ['parallel-face-traces', 'shape-invariants'],
  expected: { quantity: 'polygon-kind', kind, boundary, tex: kind },
});
const probe = (id: string, template: LibraryTask['template'], extras: LibraryTask['extras'], plane: string[]): LibraryTask => ({
  id,
  title: 'Independent section migration probe',
  statement: 'Determine the section of {figure} by {field:plane}.',
  template,
  extras,
  kind: 'section-kind',
  slots: { plane },
  methods: [],
});
const rhombusProbe = probe(
  'migration-rhombus-horizontal',
  { id: 'parallelepiped', params: { a: '4', b: '4', angle: '60', h: '3', foot: 'A' } },
  [
    { name: 'K', def: { kind: 'midpoint', a: 'A', b: 'A1' } },
    { name: 'L', def: { kind: 'midpoint', a: 'B', b: 'B1' } },
    { name: 'M', def: { kind: 'midpoint', a: 'C', b: 'C1' } },
  ],
  ['K', 'L', 'M'],
);
const rightTrapezoidProbe = probe(
  'migration-right-trapezoid',
  { id: 'parallelogram-pyramid', params: { a: '6', b: '4', angle: '90', h: '6', foot: 'A' } },
  [{ name: 'K', def: { kind: 'ratio', a: 'S', b: 'C', m: '1', n: '2' } }],
  ['A', 'B', 'K'],
);
// Reuse the geometry of existing area references for new kind obligations, with distinct
// probe identities: these are not new answers to those area tasks or new product offers.
const parallelogramProbe = probe(
  'migration-nonrectangular-parallelogram',
  { id: 'parallelepiped', params: { a: '4', b: '3', angle: '60', h: '4', foot: 'A' } },
  [{ name: 'K', def: { kind: 'midpoint', a: 'C', b: 'C1' } }],
  ['A1', 'D1', 'K'],
);
const generalTrapezoidProbe = probe(
  'migration-general-trapezoid',
  { id: 'parallelogram-pyramid', params: { a: '6', b: '4', angle: '60', h: '6', foot: 'center' } },
  [{ name: 'K', def: { kind: 'ratio', a: 'S', b: 'C', m: '1', n: '2' } }],
  ['A', 'B', 'K'],
);

const shapeReferences: SectionMigrationReference[] = [
  shape(
    'supplement1-cube-kind-bdm',
    ['B', 'D', 'M'],
    'isosceles-triangle',
    [corner('B', 'A', 'B', 1), corner('D', 'A', 'D', 1), corner('M', 'C', 'C1', 1, 2)],
    [],
    [
      'The face traces BD,DM,MB close the complete triangular section.',
      'Pythagoras gives DM²=MB²=4²+2²=20 and BD²=32. Thus the triangle is isosceles, with unequal base and legs; 20+20≠32 excludes a right angle.',
    ],
    [length('D', 'M', 20), length('B', 'M', 20), length('B', 'D', 32)],
  ),
  shape(
    'supplement1-pyramid-kind-abk',
    ['A', 'B', 'K', 'L'],
    'isosceles-trapezoid',
    [corner('A', 'A', 'B', 0), corner('B', 'A', 'B', 1), corner('K', 'S', 'C', 1, 3), corner('L', 'S', 'D', 1, 3)],
    [{ name: 'L', at: along('S', 'D', 1, 3) }],
    [
      'Since AB is parallel to CD, the trace through K on SCD is parallel to CD and meets SD at SL/SD=1/3. The complete section is ABKL.',
      'Similarity gives KL=AB/3=2, so the parallel bases have unequal lengths and the legs are not parallel. Reflection in the plane through S and the midpoints of AB,CD exchanges A,B and L,K; the legs are equal. Hence the section is an isosceles trapezoid.',
    ],
    [parallel('A', 'B', 'L', 'K'), length('A', 'B', 36), length('K', 'L', 4), length('A', 'L', 36), length('B', 'K', 36)],
  ),
  shape(
    'supplement1-cube-kind-klm',
    ['K', 'L', 'M', 'P', 'Q', 'R'],
    'regular-polygon',
    [
      corner('K', 'A', 'B', 1, 2),
      corner('L', 'B', 'C', 1, 2),
      corner('M', 'C', 'C1', 1, 2),
      corner('P', 'C1', 'D1', 1, 2),
      corner('Q', 'D1', 'A1', 1, 2),
      corner('R', 'A1', 'A', 1, 2),
    ],
    [
      { name: 'P', at: mid('C1', 'D1') },
      { name: 'Q', at: mid('D1', 'A1') },
      { name: 'R', at: mid('A1', 'A') },
    ],
    [
      'Face midlines propagate all six midpoint locations, closing K,L,M,P,Q,R.',
      'Each side is half a face diagonal and has squared length 18. Repeated Pythagoras gives each short diagonal squared length 54: for example KC²=3²+6²=45 and KM²=KC²+CM²=54. The cosine rule then gives every interior angle cosine (18+18−54)/36=−1/2. Thus every angle is 120° and the hexagon is regular.',
    ],
    [length('K', 'L', 18), length('L', 'M', 18), length('K', 'M', 54)],
  ),
  shape(
    'supplement1-box-kind-a1d1k',
    ['A1', 'D1', 'K', 'L'],
    'rectangle',
    [corner('A1', 'A', 'A1', 1), corner('D1', 'D', 'D1', 1), corner('K', 'C', 'C1', 1, 2), corner('L', 'B', 'B1', 1, 2)],
    [{ name: 'L', at: mid('B', 'B1') }],
    [
      'Parallel faces put the remaining corner at the midpoint L of BB₁. The full boundary is A₁D₁KL, with both opposite side pairs parallel.',
      'AD is perpendicular to AB and AA₁, hence to the face ABB₁A₁ containing A₁L. Thus the parallelogram has a right angle. Its adjacent squared lengths are 9 and 25, so its most specific kind is rectangle.',
    ],
    [length('A1', 'D1', 9), length('A1', 'L', 25), perpendicular('A1', 'D1', 'A1', 'L')],
  ),
  shape(
    parallelogramProbe.id,
    ['A1', 'D1', 'K', 'L'],
    'parallelogram',
    [corner('A1', 'A', 'A1', 1), corner('D1', 'D', 'D1', 1), corner('K', 'C', 'C1', 1, 2), corner('L', 'B', 'B1', 1, 2)],
    [{ name: 'L', at: mid('B', 'B1') }],
    [
      'Parallel opposite faces give the complete parallelogram A₁D₁KL.',
      'Its adjacent squared lengths are 9 and 20, excluding a rhombus. If A₁L were perpendicular to A₁D₁, its orthogonal projection AB onto the base would be perpendicular to AD, contradicting angle DAB=60°. Thus the section has no right angle and its most specific name is parallelogram.',
    ],
    [length('A1', 'D1', 9), length('A1', 'L', 20), dot('A1', 'D1', 'A1', 'L', 6)],
    parallelogramProbe,
  ),
  shape(
    rhombusProbe.id,
    ['K', 'L', 'M', 'N'],
    'rhombus',
    [corner('K', 'A', 'A1', 1, 2), corner('L', 'B', 'B1', 1, 2), corner('M', 'C', 'C1', 1, 2), corner('N', 'D', 'D1', 1, 2)],
    [{ name: 'N', at: mid('D', 'D1') }],
    [
      'The plane through three lateral-edge midpoints is parallel to the base and reaches the fourth midpoint N. Its full section is a translate of ABCD.',
      'The base has four sides of length 4 and an angle of 60°. Translation preserves them, so KLMN is a nonsquare rhombus.',
    ],
    [length('K', 'L', 16), length('L', 'M', 16), dot('K', 'L', 'L', 'M', 8)],
    rhombusProbe,
  ),
  shape(
    generalTrapezoidProbe.id,
    ['A', 'B', 'K', 'L'],
    'trapezoid',
    [corner('A', 'A', 'B', 0), corner('B', 'A', 'B', 1), corner('K', 'S', 'C', 1, 3), corner('L', 'S', 'D', 1, 3)],
    [{ name: 'L', at: along('S', 'D', 1, 3) }],
    [
      'Parallel traces on SCD give SL/SD=SK/SC=1/3 and KL=2. The full section is ABKL. Since AB=6 differs from KL, the legs are not parallel.',
      'Let O be the base centre and L₀,K₀ the orthogonal projections of L,K onto the base. Projecting AD onto AB gives AD cos60°=2 and transverse distance AD sin60°=2sqrt(3). Since O is the midpoint of AC, its corresponding distances are 4 and sqrt(3). L₀,K₀ lie one third of the way from O to D,C, respectively, so their signed displacements along AB from A,B are 4+(2−4)/3=10/3 and 4+(8−4)/3−6=−2/3. Both have transverse distance sqrt(3)+(2sqrt(3)−sqrt(3))/3=4sqrt(3)/3.',
      'The points L,K have height 6·(1−1/3)=4. Repeated Pythagoras gives AL²=(100+48+144)/9=292/9 and BK²=(4+48+144)/9=196/9. The unequal legs exclude an isosceles trapezoid. Their nonzero projections along AB exclude either leg being perpendicular to AB, so the trapezoid is not right.',
    ],
    [length('A', 'L', 292, 9), length('B', 'K', 196, 9), dot('A', 'B', 'A', 'L', 20), dot('A', 'B', 'B', 'K', -4)],
    generalTrapezoidProbe,
  ),
  shape(
    rightTrapezoidProbe.id,
    ['A', 'B', 'K', 'L'],
    'right-trapezoid',
    [corner('A', 'A', 'B', 0), corner('B', 'A', 'B', 1), corner('K', 'S', 'C', 1, 3), corner('L', 'S', 'D', 1, 3)],
    [{ name: 'L', at: along('S', 'D', 1, 3) }],
    [
      'The rectangular base has AB=6,AD=4 and SA=6 perpendicular to the base. A trace parallel to AB reaches L on SD with SL/SD=1/3; ABKL is the complete section.',
      'The bases have lengths 6 and 2, so the legs are not parallel. AB is perpendicular to plane SAD, hence to AL. The unequal legs exclude an isosceles trapezoid, so the section is a right trapezoid.',
    ],
    [length('A', 'L', 160, 9), length('B', 'K', 304, 9), perpendicular('A', 'B', 'A', 'L')],
    rightTrapezoidProbe,
  ),
];

export const SECTION_MIGRATION_REFERENCES: readonly SectionMigrationReference[] = [
  { ...headline, method: 'synthetic' },
  { ...headline, method: 'traces' },
  pyramid,
  ...traceReferences,
  ...shapeReferences,
];
