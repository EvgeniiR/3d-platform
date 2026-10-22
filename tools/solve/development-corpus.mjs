/** Fixed engineering corpus; membership is authored here before any measurements. No acceptance claims. */
import { createHash } from 'node:crypto';
const probe = (id, kind, template, slots, extra = {}) => ({
  id,
  title: 'Solver development probe',
  statement: 'Determine the requested geometric property of {figure}.',
  kind,
  template,
  slots,
  ...extra,
});
const publicCase = (
  task,
  method,
  membership = 'calibration',
  obligation = 'Retain the public answer, proof provenance and execution evidence.',
) => ({
  id: `${typeof task === 'string' ? task : task.id}/${method}`,
  scope: 'public-solve',
  ...(typeof task === 'string' ? { task } : { fixture: task }),
  method,
  membership,
  holdoutScope: membership === 'held-out' ? 'parameter-or-definition-only' : 'not-held-out',
  obligation,
});
export const BOX_DIMENSIONS = [2, 3, 4, 6];
export const DEVELOPMENT_CASES = [
  ...BOX_DIMENSIONS.flatMap((a) =>
    BOX_DIMENSIONS.flatMap((b) =>
      BOX_DIMENSIONS.flatMap((c) =>
        ['synthetic', 'volume'].map((method) =>
          publicCase(
            probe(
              `development/box/${a}-${b}-${c}/A-BDC1`,
              'distance-point-plane',
              { id: 'box', params: { a: String(a), b: String(b), c: String(c) } },
              { point: ['A'], plane: ['B', 'D', 'C1'] },
            ),
            method,
            a === 6 ? 'held-out' : 'calibration',
            'Distance squared = a²b²c²/(a²b²+a²c²+b²c²); school derivation remains independently replayed.',
          ),
        ),
      ),
    ),
  ),
  ...[
    'lines-position',
    'prove-lines-parallel',
    'prove-lines-perpendicular',
    'prove-lines-skew',
    'prove-line-plane-perpendicular',
    'prove-line-plane-parallel',
    'prove-planes-parallel',
  ].map((kind) =>
    publicCase(
      probe(
        `development/relation/${kind}`,
        kind,
        { id: 'cube', params: { a: '6' } },
        kind === 'prove-line-plane-parallel'
          ? { line: ['A1', 'B1'], plane: ['A', 'B', 'C'] }
          : kind === 'prove-line-plane-perpendicular'
            ? { line: ['A', 'A1'], plane: ['A', 'B', 'C'] }
            : kind === 'prove-planes-parallel'
              ? { plane1: ['A', 'B', 'C'], plane2: ['A1', 'B1', 'C1'] }
              : {
                  l1: ['A', 'B'],
                  l2: kind === 'prove-lines-skew' ? ['C', 'C1'] : kind === 'prove-lines-perpendicular' ? ['A', 'D'] : ['D', 'C'],
                },
      ),
      'synthetic',
      'calibration',
      'Observe public admission separately from the standalone positions engine; do not activate it.',
    ),
  ),
  publicCase(
    'supplement1-tetrahedron-proof-bimedians',
    'synthetic',
    'calibration',
    'Observe public concurrency admission and retain all three segment identities.',
  ),
  ...['synthetic', 'traces', 'coordinate'].map((method) =>
    publicCase(
      'supplement1-pyramid-kind-kl-parallel-sc',
      method,
      'calibration',
      'Most-specific exact classification is an ordinary trapezoid, neither isosceles nor right; compare the complete classification including exclusions.',
    ),
  ),
  ...['tetrahedron', 'general-tetrahedron'].flatMap((id) =>
    ['synthetic', 'coordinate'].map((method) =>
      publicCase(
        probe(
          `development/equivalent/${id}`,
          'distance-point-plane',
          { id, params: id === 'tetrahedron' ? { a: '6' } : { baseMode: 'six-edges', a: '6', b: '6', c: '6', d: '6', e: '6', f: '6' } },
          { point: ['D'], plane: ['A', 'B', 'C'] },
        ),
        method,
        id === 'general-tetrahedron' ? 'held-out' : 'calibration',
        'Equivalent exact tetrahedra have squared altitude 24; admission and proof quality may differ.',
      ),
    ),
  ),
  ...['synthetic', 'traces', 'coordinate'].map((method) =>
    publicCase(
      probe(
        'development/off-edge-segment-plane',
        'segment-plane-ratio',
        { id: 'cube', params: { a: '6' } },
        { from: ['A'], to: ['C1'], plane: ['K', 'L', 'M'] },
        {
          extras: [
            ['K', 'A', 'A1'],
            ['L', 'B', 'B1'],
            ['M', 'C', 'C1'],
          ].map(([name, a, b]) => ({ name, def: { kind: 'midpoint', a, b } })),
        },
      ),
      method,
      'calibration',
      'The body diagonal AC₁ is not a hull edge; its ordered division by the middle plane is 1:1.',
    ),
  ),
  ...['synthetic', 'coordinate'].map((method) =>
    publicCase(
      'school-prism3-oblique-plane-distance',
      method,
      'calibration',
      'Retain the known prism perpendicular-section derivation of the point-plane distance and independent proof provenance.',
    ),
  ),
];
export const DEVELOPMENT_CORPUS = {
  version: 1,
  membership:
    'Explicit case assignment independent of outcomes; engineering probes, not teacher-reviewed acceptance. Held-out membership covers parameter and equivalent-definition probes only, not unseen structural families.',
  boxGrid: { dimensions: BOX_DIMENSIONS, configurations: 64, methods: ['synthetic', 'volume'] },
  cases: DEVELOPMENT_CASES,
};
export const DEVELOPMENT_CORPUS_ID = createHash('sha256').update(JSON.stringify(DEVELOPMENT_CORPUS)).digest('hex');
export const FOCUSED_DEVELOPMENT_IDS = [
  'development/box/2-3-4/A-BDC1/synthetic',
  'development/box/2-3-4/A-BDC1/volume',
  'cube-face-diagonals/synthetic',
  'development/relation/lines-position/synthetic',
  'supplement1-pyramid-kind-kl-parallel-sc/coordinate',
  'development/equivalent/general-tetrahedron/coordinate',
  'development/off-edge-segment-plane/traces',
];
