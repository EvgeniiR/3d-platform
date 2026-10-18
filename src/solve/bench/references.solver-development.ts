/** New source-family drafts extend the existing corpus; pedagogy remains explicitly unreviewed. */
import { along, answer, area, draft, length, mid, parallel, perpendicular, type ExpandedReferenceDraft } from './references.fixtures';
import type { ReferenceEvidence } from './references.exact';

const prism: ReferenceEvidence = {
  kind: 'segment-plane-ratio',
  assumptions: [
    'The right triangular prism has base side 6 and height 8. M and N bisect AA₁ and BC; BK/BB₁=1/4. The plane contains BM and is strictly parallel to NK. The directed target is AL/LC on AC.',
    'In the parameter family m=AM/AA₁, n=BN/BC, k=BK/BB₁, parallel projection gives AL/LC=mn/k. All three shares are positive and the stated plane is unique.',
  ],
  constructions: [
    { name: 'T', at: along('B', 'B1', 1, 2) },
    { name: 'X', at: mid('A', 'T') },
    { name: 'L', at: mid('A', 'C') },
  ],
  assertions: [
    parallel('C', 'T', 'N', 'K'),
    parallel('L', 'X', 'N', 'K'),
    parallel('A', 'M', 'B', 'T'),
    parallel('B', 'X', 'B', 'M'),
    length('A', 'M', 16),
    length('B', 'T', 16),
    length('A', 'X', 13),
    length('X', 'T', 13),
    length('A', 'L', 9),
    length('L', 'C', 9),
  ],
};

const equator = ['O3', 'O4', 'O5', 'O6'] as const;
const solidFaces = ['O1', 'O2'].flatMap((pole) => equator.map((a, i) => [pole, a, equator[(i + 1) % equator.length]]));
export function centreBodyDraft(task: string, a: number, b: number, c: number): ExpandedReferenceDraft {
  const total = (a * b * c) / 6,
    half = total / 2;
  return draft(
    task,
    'synthetic',
    [
      'Let G be the midpoint of the two centres O₁ and O₂ of the horizontal faces. Every lateral face centre O₃,O₄,O₅,O₆ lies in the plane halfway between the horizontal faces: join the corresponding midpoints in the native rectangles.',
      `The opposite lateral centres give O₃O₅ parallel and equal to AD=${b}, and O₄O₆ parallel and equal to AB=${a}. Both diagonals meet at G and bisect each other, so their cyclic contour O₃O₄O₅O₆ is a convex parallelogram.`,
      'AB is perpendicular to AD. Thus the equator diagonals are perpendicular. The line O₁O₂ is parallel to AA₁ and perpendicular to each diagonal, so it is perpendicular to the equator plane.',
      `The perpendicular-diagonal area formula gives S(O₃O₄O₅O₆)=O₃O₅·O₄O₆/2=${(a * b) / 2}. No regular-octahedron premise is required.`,
      'G lies inside the equator and strictly between O₁ and O₂. The convex hull of the six authored centres is exactly the union of the pyramids O₁O₃O₄O₅O₆ and O₂O₃O₄O₅O₆; each cross-equator segment meets their common base. Their interiors lie in opposite open half-spaces and are disjoint.',
      `The pole segment is parallel and equal to AA₁=${c}; G bisects it. Both pyramid heights are therefore O₁G=O₂G=${c / 2}.`,
      `Using the common base and the first perpendicular height gives V(O₁O₃O₄O₅O₆)=S·O₁G/3=${half}.`,
      `The other pyramid uses the same base and height O₂G, so V(O₂O₃O₄O₅O₆)=${half}.`,
      `The proved partition has full body coverage and disjoint interiors. Hence the requested volume is ${half}+${half}=${total}=abc/6.`,
    ],
    [
      'authored-face-centres',
      'middle-plane-frame',
      'perpendicular-diagonal-area',
      'bipyramid-partition',
      'pyramid-volume',
      'volume-additivity',
    ],
    answer('volume', (a * b * c) ** 2, 36, `V=${total}`),
    {
      kind: 'solid-volume',
      assumptions: [
        `The source is a rectangular box with AB=${a}, AD=${b}, AA₁=${c}. O₁,…,O₆ are its six authored face centres, and the body field selects their convex hull.`,
        'The argument uses only rectangular-box incidence, midpoint and perpendicular relations; no equal-edge or regular-octahedron classification is assumed.',
      ],
      constructions: [{ name: 'G', at: mid('O1', 'O2') }],
      assertions: [
        length('O3', 'O5', b * b),
        length('O4', 'O6', a * a),
        length('O1', 'G', c * c, 4),
        length('O2', 'G', c * c, 4),
        perpendicular('O3', 'O5', 'O4', 'O6'),
        perpendicular('O1', 'O2', 'O3', 'O5'),
        perpendicular('O1', 'O2', 'O4', 'O6'),
        area('O3', 'O4', 'O5', a * a * b * b, 16),
        area('O3', 'O5', 'O6', a * a * b * b, 16),
      ],
      solidFaces,
    },
    'src/tasks/book/supplement1.ts',
  );
}

export const SOLVER_DEVELOPMENT_REFERENCES = [
  ...(['synthetic', 'traces'] as const).map((method) =>
    draft(
      'supplement1-prism-plane-bm-parallel-nk',
      method,
      [
        'Project parallel to NK onto the lateral face AA₁B₁B. Let T be the image of C, and X the image of the cutting point L on AC. The cutting plane contains BM and is parallel to the projection direction, so X lies on BM as well as AT.',
        'In triangle BCT, N lies on BC and NK is parallel to CT. Similarity gives BK/BT=BN/BC=1/2. Hence BT=2BK=4. Since AM=4, AM=BT.',
        'AM and BT are parallel lateral-edge segments. The triangles AMX and TBX are similar, so AX/XT=AM/BT=1; thus X is the midpoint of AT.',
        'Parallel projection preserves the directed division of a segment. Because A maps to A, C to T and L to X, AL/LC=AX/XT=1.',
        'The original plane is uniquely defined by BM and the direction NK, and meets AC at this interior point L. Therefore the requested ordered ratio is AL:LC=1:1.',
      ],
      ['parallel-projection', 'similar-triangles', 'directed-division', 'unique-segment-plane-meeting'],
      answer('ratio', 1, 1, 'AL:LC=1:1'),
      prism,
      'src/tasks/book/supplement1.ts',
    ),
  ),
  centreBodyDraft('supplement1-cube-polyhedron-volume-face-centres', 6, 6, 6),
  centreBodyDraft('supplement1-box-polyhedron-volume-face-centres', 4, 6, 8),
].map((reference) => ({ ...reference, date: '2026-10-19' as const }));
