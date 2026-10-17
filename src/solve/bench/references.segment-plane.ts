/** Segment–plane drafts use source planes and directed intersections, never task answer strings. */
import { along, answer, draft, length, parallel, type ExpandedReferenceDraft } from './references.fixtures';
import type { ReferenceEvidence } from './references.exact';

const ratioEvidence: ReferenceEvidence = {
  kind: 'segment-plane-ratio',
  assumptions: [
    'The square pyramid has side 6 and height 6. SN:NC=2:1; the cutting plane contains BN and is parallel to AC. The requested ratio is SH:HA from S.',
  ],
  constructions: [{ name: 'H', at: along('S', 'A', 2, 3) }],
  assertions: [parallel('N', 'H', 'A', 'C'), length('S', 'A', 54), length('S', 'H', 24), length('H', 'A', 6), length('S', 'N', 24)],
};
const lengthEvidence: ReferenceEvidence = {
  kind: 'segment-plane-length',
  assumptions: [
    'The box edges AB,AD,AA₁ are 3,4,6. AM:MD=4:1; the plane contains CM and is parallel to B₁D. The requested length is BH along BB₁.',
  ],
  constructions: [
    { name: 'H', at: along('B', 'B1', 5, 6) },
    { name: 'T', at: along('B', 'D', 5, 6) },
  ],
  assertions: [
    length('D', 'M', 16, 25),
    length('B', 'C', 16),
    length('B', 'T', 625, 36),
    length('T', 'D', 25, 36),
    length('B', 'H', 25),
    parallel('T', 'H', 'D', 'B1'),
    parallel('C', 'M', 'M', 'T'),
  ],
};
export const SEGMENT_PLANE_REFERENCES: readonly ExpandedReferenceDraft[] = [
  draft(
    'supplement1-pyramid-plane-bn-ac',
    'synthetic',
    [
      'Intersect the cutting plane with diagonal plane SAC. Their common line passes through N and is parallel to AC: a plane parallel to AC cuts any other plane containing AC in a parallel line.',
      'Let this trace meet SA at H. In triangle SAC, NH parallel to AC gives SH/SA=SN/SC=2/3 by similarity.',
      'Consequently HA=SA/3 and the directed division ratio from S is SH:HA=2:1.',
    ],
    ['plane-parallel-trace', 'similar-triangles'],
    answer('ratio', 4, 1, 'SH:HA=2:1'),
    ratioEvidence,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-pyramid-plane-bn-ac',
    'traces',
    [
      'Use the diagonal section SAC as an auxiliary plane. Through N draw its trace NH parallel to AC, and mark H on SA.',
      'Since the cutting plane contains B and N, joining B to H completes its trace on SAB. The constructed H is therefore the cutting point on SA.',
      'The parallel trace gives similar triangles SHN and SAC. Since SN/SC=2/3, SH/SA=2/3 and SH:HA=2:1.',
    ],
    ['auxiliary-section', 'parallel-trace', 'similar-triangles'],
    answer('ratio', 4, 1, 'SH:HA=2:1'),
    ratioEvidence,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-pyramid-plane-bn-ac',
    'coordinate',
    [
      'Use A=(0,0,0), B=(6,0,0), C=(6,6,0), S=(3,3,6). The given division gives N=(5,5,2).',
      'The cutting plane contains BN and direction AC=(6,6,0). A normal is (−1,1,−3), so its equation is −x+y−3z+6=0.',
      'On SA, a point is S+t(A−S)=(3−3t,3−3t,6−6t). Substitution gives t=2/3, an interior edge point. Thus SH:HA=t:(1−t)=2:1.',
    ],
    ['plane-normal', 'directed-intersection'],
    answer('ratio', 4, 1, 'SH:HA=2:1'),
    ratioEvidence,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-box-plane-cm-b1d',
    'synthetic',
    [
      'Let T be the intersection of CM and BD in the base. Triangles DMT and BCT are similar because DM is parallel to BC, with DT/TB=DM/BC=(4/5)/4=1/5. Hence BT/BD=5/6.',
      'In diagonal plane BDD₁B₁ the cutting plane has trace TH parallel to DB₁, where H lies on BB₁.',
      'Triangles BTH and BDB₁ are similar, so BH/BB₁=BT/BD=5/6. Since BB₁=6, the requested length BH is 5.',
    ],
    ['base-trace-similarity', 'parallel-plane-trace', 'similar-triangles'],
    answer('length', 25, 1, 'BH=5'),
    lengthEvidence,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-box-plane-cm-b1d',
    'traces',
    [
      'Draw the base trace CM and find T=CM∩BD. In the diagonal rectangle BDD₁B₁ draw TH parallel to DB₁ until it meets BB₁. This is the trace of the cutting plane, so H is the required intersection.',
      'Because DM is parallel to BC, the base triangles DMT and BCT give DT:TB=DM:BC=1:5. Thus BT/BD=5/6.',
      'The parallel trace TH gives BH/BB₁=BT/BD=5/6 by similarity in triangle BDB₁. Therefore BH=5.',
    ],
    ['base-trace', 'auxiliary-diagonal-plane', 'similar-triangles'],
    answer('length', 25, 1, 'BH=5'),
    lengthEvidence,
    'src/tasks/book/supplement1.ts',
  ),
  draft(
    'supplement1-box-plane-cm-b1d',
    'coordinate',
    [
      'Choose A=(0,0,0), B=(3,0,0), C=(3,4,0), D=(0,4,0), B₁=(3,0,6). The ratio AM:MD=4:1 gives M=(0,16/5,0).',
      'The plane contains CM=(−3,−4/5,0) and direction B₁D=(−3,4,−6). Their cross product is proportional to (4,−15,−12). Through C its equation is 4x−15y−12z+48=0.',
      'On BB₁, x=3 and y=0, so z=5. This lies between 0 and 6, and its distance from B is BH=5.',
    ],
    ['orthonormal-frame', 'plane-normal', 'directed-intersection'],
    answer('length', 25, 1, 'BH=5'),
    lengthEvidence,
    'src/tasks/book/supplement1.ts',
  ),
];
