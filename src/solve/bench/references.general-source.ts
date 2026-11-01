/** Independent G0/G1 drafts. Deliberately not composed into TEACHER_REFERENCES or scoring. */
import type { LibraryTask } from '../../tasks/library';
import type { TeacherReference } from './references';
import type { SectionMigrationReference, DirectedShare } from './references.section-validation';
import { along, answer, area, dot, foot, length, mean, mid, parallel, perpendicular, q, volume } from './references.fixtures';
import { GENERAL_BOOK_FIXTURES, generalMeasureFixture } from './references.general-source-fixtures';

export interface GeneralSourceReference extends TeacherReference {
  readonly id: string;
  readonly fixture: LibraryTask;
  readonly context: 'advertised-book-method' | 'synthetic-migration-probe' | 'independent-measure-probe';
  /** Active original input obligations, not generated SourceFacts or a replay certificate. */
  readonly premises: Readonly<Record<string, string>>;
  readonly section?: Pick<
    SectionMigrationReference,
    'constructions' | 'boundary' | 'corners' | 'continuations' | 'assertions' | 'witnesses'
  >;
  readonly centroidHomothety?: true;
  readonly teacherManifest: readonly { readonly step: number; readonly rule: string; readonly cost: number | null }[];
  /** No total ceiling is certified before every source/construction/theorem application is mapped. */
  readonly costCeiling: null;
  readonly pending: readonly string[];
}

export const GENERAL_SOURCE_REFERENCE_STATUS = {
  integration: 'pending-product-integration',
  provenance: 'agent-drafted/unreviewed',
  truth: 'exact-independent-checks',
  scope: 'answer-and-selected-intermediates',
  proofReplay: 'not-implemented',
  pedagogy: 'unreviewed',
} as const;

type Draft = Omit<GeneralSourceReference, 'id' | 'task' | 'validation' | 'provenance' | 'premises' | 'costCeiling'>;
function draft(data: Draft): GeneralSourceReference {
  const params = data.fixture.template.params;
  const mode = params.baseMode ?? 'sas';
  const keys = ['a', 'b', mode === 'sss' ? 'c' : 'angle', 'h', 'foot'];
  return {
    ...data,
    id: `${data.fixture.id}/${data.context}/${data.method}`,
    task: data.fixture.id,
    premises: { baseMode: mode, verticalMode: params.verticalMode ?? 'height', ...Object.fromEntries(keys.map((k) => [k, params[k]])) },
    costCeiling: null,
    validation: {
      truth: 'exact-independent-checks',
      scope: 'answer-and-selected-intermediates',
      proofReplay: 'not-implemented',
      pedagogy: 'unreviewed',
    },
    provenance: {
      status: 'agent-drafted/unreviewed',
      basis: 'task-definitions',
      date: '2026-10-16',
      source:
        data.context === 'independent-measure-probe'
          ? 'src/solve/bench/references.general-source-fixtures.ts'
          : 'src/tasks/book/supplement1.ts',
    },
  };
}
const corner = (point: string, a: string, b: string, n: number, d = 1): DirectedShare => ({ point, edge: [a, b], share: q(n, d) });
type SectionDraft = {
  readonly school: readonly string[];
  readonly coordinate: readonly string[];
  readonly expected: TeacherReference['expected'];
  readonly geometry: NonNullable<GeneralSourceReference['section']>;
};
const sections: readonly SectionDraft[] = [
  {
    school: [
      'The trace through K in SCD is parallel to AB and CD. Similar triangles SKL and SCD give SL/SD=SK/SC=1/3 and KL=AB/3=2. The four face chords close ABKL, with no further boundary corners.',
      'Let O be the intersection of the base diagonals, so O is the midpoint of AC and BD and SO=6 is perpendicular to the base. The transverse separation of AB and CD is AD sin60°=2sqrt(3); O has half this separation. Since SL/SD=1/3, parallel projection and the intercept theorem give L height 4 and transverse separation (2/3)sqrt(3)+(1/3)2sqrt(3)=4sqrt(3)/3 from AB.',
      'Drop LH perpendicular to the supporting line AB. Its horizontal transverse part and vertical part are perpendicular, so LH²=(4sqrt(3)/3)²+4²=64/3. This is the distance between the parallel bases AB and KL in their section plane.',
      'The trapezoid area is (AB+KL)LH/2=(6+2)(8sqrt(3)/3)/2=32sqrt(3)/3.',
    ],
    coordinate: [
      'Choose A=(0,0,0), B=(6,0,0). AD=4 and angle BAD=60° give D=(2,2sqrt(3),0), C=(8,2sqrt(3),0). The diagonal midpoint O=(4,sqrt(3),0) and stated height give S=(4,sqrt(3),6).',
      'K=S+(C−S)/3=(16/3,4sqrt(3)/3,4). Plane ABK has equation z=sqrt(3)y; its intersection with SD is L=(10/3,4sqrt(3)/3,4). Checking all native edges gives cycle ABKL.',
      'AB and KL are parallel, of lengths 6 and 2. Their separation is sqrt((4sqrt(3)/3)²+4²)=8sqrt(3)/3, hence area 32sqrt(3)/3.',
    ],
    expected: answer('area', 1024, 3, 'S = \\frac{32\\sqrt{3}}{3}'),
    geometry: {
      constructions: [
        { name: 'L', at: along('S', 'D', 1, 3) },
        { name: 'O', at: mid('A', 'C') },
        { name: 'H', at: foot('L', 'A', 'B') },
      ],
      boundary: ['A', 'B', 'K', 'L'],
      corners: [corner('A', 'A', 'B', 0), corner('B', 'A', 'B', 1), corner('K', 'S', 'C', 1, 3), corner('L', 'S', 'D', 1, 3)],
      assertions: [
        length('S', 'O', 36),
        length('K', 'L', 4),
        length('L', 'H', 64, 3),
        perpendicular('L', 'H', 'A', 'B'),
        parallel('A', 'B', 'L', 'K'),
      ],
      witnesses: [{ kind: 'similarity', configuration: 'thales', first: ['S', 'K', 'L'], second: ['S', 'C', 'D'], scale: q(1, 3) }],
    },
  },
  {
    school: [
      'Opposite parallel faces give the section parallelogram A₁D₁KL. Translation by DA carries D₁K to A₁L and the midpoint K of CC₁ to the midpoint L of BB₁. Thus BL=2 and A₁L²=AB²+(AA₁−BL)²=20.',
      'The transverse separation of the base lines AD and BC is AB sin60°=2sqrt(3). The vertical difference between A₁D₁ and KL is 2. A cross-section perpendicular to AD therefore gives separation sqrt(12+4)=4; equivalently drop LH to the supporting line A₁D₁.',
      'The section is a parallelogram, not a rectangle: its area is A₁D₁·LH=3·4=12. Multiplying its side lengths would be incorrect.',
    ],
    coordinate: [
      'Use A=(0,0,0), B=(4,0,0), D=(3/2,3sqrt(3)/2,0), C=B+D. Every top vertex is its base vertex plus (0,0,4); K=(11/2,3sqrt(3)/2,2).',
      'The section plane through A₁,D₁,K meets BB₁ at L=(4,0,2). Parallel opposite faces close cycle A₁D₁KL.',
      'Adjacent section vectors are (3/2,3sqrt(3)/2,0) and (4,0,−2). Their squared cross-product length is 144, so the area is 12.',
    ],
    expected: answer('area', 144, 1, 'S = 12'),
    geometry: {
      constructions: [
        { name: 'L', at: mid('B', 'B1') },
        { name: 'H', at: foot('L', 'A1', 'D1') },
      ],
      boundary: ['A1', 'D1', 'K', 'L'],
      corners: [corner('A1', 'A', 'A1', 1), corner('D1', 'D', 'D1', 1), corner('K', 'C', 'C1', 1, 2), corner('L', 'B', 'B1', 1, 2)],
      assertions: [
        length('A1', 'L', 20),
        length('L', 'H', 16),
        length('A1', 'D1', 9),
        perpendicular('L', 'H', 'A1', 'D1'),
        dot('A1', 'D1', 'A1', 'L', 6),
      ],
      witnesses: [{ kind: 'parallelogram', configuration: 'parallelogram', cycle: ['A1', 'D1', 'K', 'L'] }],
    },
  },
  {
    school: [
      'Parallel base planes give KL parallel to B₁C₁ and BC. Similar triangles AKL and ABC yield AL/AC=AK/AB=2/5. The full section cycle is K,B₁,C₁,L.',
      'The cosine theorem gives BC²=5²+10²−2·5·10 cos60°=75, hence BC=5sqrt(3) and KL=2sqrt(3). The base area is AB·AC sin60°/2=25sqrt(3)/2, so its altitude from A to BC is 2S/BC=5.',
      'Since AB²+BC²=25+75=100=AC², AB is perpendicular to BC. Also BB₁ is perpendicular to BC, so BC is perpendicular to plane ABB₁ and hence to KB₁. The altitude of ABC is therefore AB itself. KB=3 and BB₁=4 give KB₁=5 by Pythagoras.',
      'The trapezoid area is (KL+B₁C₁)·KB₁/2=(2sqrt(3)+5sqrt(3))·5/2=35sqrt(3)/2.',
    ],
    coordinate: [
      'Choose A=(0,0,0), B=(5,0,0), C=(5,5sqrt(3),0), using the stated 60° angle. Top vertices add (0,0,4), and K=(2,0,0).',
      'The section plane has equation 4x−3z=8; on AC it gives L=(2,2sqrt(3),0), with AL/AC=2/5. The full boundary is K,B₁,C₁,L.',
      'The parallel vertical-in-y bases have lengths 2sqrt(3),5sqrt(3); their separation in the xz plane is sqrt(3²+4²)=5. Thus S=35sqrt(3)/2.',
    ],
    expected: answer('area', 3675, 4, 'S = \\frac{35\\sqrt{3}}{2}'),
    geometry: {
      constructions: [{ name: 'L', at: along('A', 'C', 2, 5) }],
      boundary: ['K', 'B1', 'C1', 'L'],
      corners: [corner('K', 'A', 'B', 2, 5), corner('B1', 'B', 'B1', 1), corner('C1', 'C', 'C1', 1), corner('L', 'A', 'C', 2, 5)],
      assertions: [
        length('B', 'C', 75),
        length('K', 'L', 12),
        area('A', 'B', 'C', 1875, 4),
        length('A', 'B', 25),
        length('K', 'B1', 25),
        perpendicular('A', 'B', 'B', 'C'),
        perpendicular('K', 'B1', 'B1', 'C1'),
      ],
      witnesses: [{ kind: 'similarity', configuration: 'thales', first: ['A', 'K', 'L'], second: ['A', 'B', 'C'], scale: q(2, 5) }],
    },
  },
  {
    school: [
      'Extend MN to X on AC beyond A. Menelaus in ABC gives AX/XC=(AM/MB)(BN/NC)=1/2, so AX=AC. The line XK in face ACD reaches AD at P. Menelaus in ACD gives (AX/XC)(CK/KD)(DP/PA)=1, hence DP/PA=2 and AP/AD=1/3. The full section is MNKP.',
      'Let U be the foot of N on AB and V the midpoint of AC. Similar right triangles BUN and BAC give BU=2, UN=4/3, AU=4. The midpoint theorem in ACD gives VK parallel to AD and VK=9/2; VK is perpendicular to the base. Thus MN²=(AU−AM)²+UN²=1+16/9=25/9, while NV²=AU²+(AV−UN)²=16+4/9.',
      'Pythagoras gives NK²=NV²+VK²=148/9+81/4=1321/36. Also MV²=AM²+AV²=13 and MK²=MV²+VK²=133/4; MP²=AM²+AP²=18. In the perpendicular plane ACD, KP²=AV²+(VK−AP)²=4+9/4=25/4.',
      'Apply Heron separately to triangles MNK and MKP along their common diagonal MK. Substituting the three proved squared sides in 16S²=2(u²v²+v²w²+w²u²)−u⁴−v⁴−w⁴ gives S²=369/16 for each. Equal numerical areas do not by themselves assert congruence.',
      'The diagonal partitions the convex section without overlap. Therefore S=2·3sqrt(41)/4=3sqrt(41)/2.',
    ],
    coordinate: [
      'Choose A=(0,0,0), B=(6,0,0), C=(0,4,0), D=(0,0,9), justified by the three perpendicular native edges. The definitions give M=(3,0,0), N=(4,4/3,0), K=(0,2,9/2).',
      'Plane MNK has equation 4x−3y+4z=12. Its AD intersection is P=(0,0,3); checking native edges closes MNKP.',
      'The cross products for triangles MNK and MKP both equal (6,−9/2,6). Each area is 3sqrt(41)/4; their ordered nonoverlapping fan has total area 3sqrt(41)/2.',
    ],
    expected: answer('area', 369, 4, 'S = \\frac{3\\sqrt{41}}{2}'),
    geometry: {
      constructions: [
        { name: 'P', at: along('A', 'D', 1, 3) },
        { name: 'X', at: along('A', 'C', -1) },
        { name: 'U', at: foot('N', 'A', 'B') },
        { name: 'V', at: mid('A', 'C') },
      ],
      continuations: [corner('X', 'A', 'C', -1)],
      boundary: ['M', 'N', 'K', 'P'],
      corners: [corner('M', 'A', 'B', 1, 2), corner('N', 'B', 'C', 1, 3), corner('K', 'C', 'D', 1, 2), corner('P', 'A', 'D', 1, 3)],
      assertions: [
        length('B', 'U', 4),
        length('N', 'U', 16, 9),
        length('K', 'V', 81, 4),
        perpendicular('N', 'U', 'A', 'B'),
        length('M', 'N', 25, 9),
        length('N', 'K', 1321, 36),
        length('M', 'K', 133, 4),
        length('M', 'P', 18),
        length('K', 'P', 25, 4),
        area('M', 'N', 'K', 369, 16),
        area('M', 'K', 'P', 369, 16),
      ],
      witnesses: [
        { kind: 'on-line', point: 'X', line: ['M', 'N'] },
        { kind: 'on-line', point: 'P', line: ['X', 'K'] },
        {
          kind: 'fan',
          triangles: [
            ['M', 'N', 'K'],
            ['M', 'K', 'P'],
          ],
        },
      ],
    },
  },
];

const sectionReferences = sections.flatMap((s, i) =>
  (['traces', 'coordinate', 'synthetic'] as const).map((method) =>
    draft({
      fixture: GENERAL_BOOK_FIXTURES[i],
      method,
      context: method === 'synthetic' ? 'synthetic-migration-probe' : 'advertised-book-method',
      teacherSteps: method === 'coordinate' ? s.coordinate : s.school,
      keyRules: ['parallel-face-traces', 'directed-divisions', 'section-area'],
      expected: s.expected,
      section: s.geometry,
      teacherManifest: (method === 'coordinate' ? s.coordinate : s.school).map((_, step) => ({
        step: step + 1,
        rule: 'unmapped-complete-section-stage',
        cost: null,
      })),
      pending: [
        'Full typed construction and metric rule manifest; no total cost ceiling yet',
        ...(i === 3 ? ['Menelaus or an equivalent typed directed-division chain must prove both external X and corner P'] : []),
      ],
    }),
  ),
);

const centroidReferences = (['synthetic', 'coordinate'] as const).map((method) =>
  draft({
    fixture: GENERAL_BOOK_FIXTURES[4],
    method,
    context: method === 'synthetic' ? 'synthetic-migration-probe' : 'advertised-book-method',
    centroidHomothety: true,
    teacherSteps:
      method === 'synthetic'
        ? [
            'DA is perpendicular to the right base ABC, so V(ABCD)=AB·AC·AD/6=6·4·9/6=36.',
            'Let E,F be the midpoints of AB,CD and G the midpoint of EF. The midpoints of AC,BD together with E,F form a parallelogram by the triangle midpoint theorem, so the midpoint of every bimedian is this same G.',
            'To locate the opposite-face centroid K on line AG, take J as the midpoint of BK. The median property BK=2KF gives FK=KJ, so K is the midpoint of FJ. Since G is the midpoint of FE, the midpoint theorem in FEJ gives GK parallel to EJ and GK=EJ/2. In triangle BAK, the midpoint theorem gives EJ parallel to AK and EJ=AK/2. The two lines through K therefore coincide; their corresponding directions give KG=KA/4, placing G between K and A. Thus AG=3GK. The same argument for B,L and for C,M and D,N uses the common bimedian midpoint G.',
            'Consequently the homothety with centre G and signed ratio −1/3 sends A,B,C,D to K,L,M,N. Its volume factor is 1/27, hence V(KLMN)=36/27=4/3. This complete school argument still needs its typed centroid-homothety rule before activation.',
          ]
        : [
            'The base ABC is right at A and DA is perpendicular to it. Thus V(ABCD)=(AB·AC/2)·AD/3=6·4·9/6=36.',
            'The median-intersection definitions give K=(B+C+D)/3, L=(A+C+D)/3, M=(A+B+D)/3, N=(A+B+C)/3 as affine barycentres. For G=(A+B+C+D)/4 these identities give GK=−GA/3, GL=−GB/3, GM=−GC/3, GN=−GD/3. Thus the four centres form the homothetic image of ABCD with centre G and signed ratio −1/3.',
            'Homothety multiplies volume by the absolute cube of its ratio. Therefore V(KLMN)=36/27=4/3. Individual median divisions alone do not prove this three-dimensional step.',
          ],
    keyRules: ['volume.trirectangular', 'centroid-homothety', 'similar-solid-volume'],
    expected: answer('volume', 16, 9, 'V = \\frac{4}{3}'),
    evidence: {
      kind: 'tetrahedron-volume',
      assumptions: ['Four authored median-intersection definitions; perpendicular native edges 6,4,9'],
      constructions: [{ name: 'G', at: mean('A', 'B', 'C', 'D') }],
      assertions: [volume('A', 'B', 'C', 'D', 1296), volume('K', 'L', 'M', 'N', 16, 9)],
    },
    teacherManifest: [
      { step: 1, rule: 'volume.trirectangular', cost: 3 },
      ...(method === 'synthetic' ? [{ step: 2, rule: 'common-bimedian-midpoint (unmapped)', cost: null }] : []),
      { step: method === 'synthetic' ? 3 : 2, rule: 'centroid-homothety (missing)', cost: null },
      { step: method === 'synthetic' ? 4 : 3, rule: 'similar-solid-volume (unmapped)', cost: null },
    ],
    pending: [
      'Missing typed centroid-tetrahedron homothety/volume derivation; outside activation',
      'E,F,G,J and the other bimedian midpoints need explicit construction/cost mapping; this is not a three-auxiliary recipe',
    ],
  }),
);

const cosineReferences = (['triangle', 'parallelogram'] as const).flatMap((shape) =>
  ([60, 90] as const).flatMap((angle) => {
    const triangular = shape === 'triangle',
      a = triangular ? 5 : 6,
      b = triangular ? 10 : 4;
    const endpoints = triangular
      ? [['B', 'C']]
      : [
          ['B', 'D'],
          ['A', 'C'],
        ];
    return endpoints.map((segment) => {
      const diagonalSum = segment[0] === 'A';
      const square = a * a + b * b + (angle === 90 ? 0 : (diagonalSum ? 1 : -1) * a * b);
      const fixture = generalMeasureFixture(
        `sas-${shape}-${angle}-${segment.join('')}`,
        {
          id: triangular ? 'general-prism' : 'parallelogram-pyramid',
          params: { a: String(a), b: String(b), angle: String(angle), h: '6', foot: triangular ? 'A' : 'center' },
        },
        'segment-length',
        { segment },
      );
      return draft({
        fixture,
        method: 'synthetic',
        context: 'independent-measure-probe',
        teacherSteps: [
          diagonalSum
            ? `The parallelogram gives BC=AD=${b} and angle ABC=180°−${angle}°. Apply the cosine theorem in ABC: AC²=${a}²+${b}²−2·${a}·${b} cos(${180 - angle}°)=${square}. The supplementary angle reverses the cosine sign.`
            : `Use the stated included angle ${angle}° and adjacent lengths ${a},${b}. The ${angle === 90 ? 'Pythagorean' : 'cosine'} theorem gives ${segment.join('')}²=${a}²+${b}²${angle === 90 ? '' : `−2·${a}·${b} cos60°`}=${square}; take its positive square root.`,
        ],
        keyRules: [angle === 90 ? 'pythagoras' : 'cosine-theorem'],
        expected: answer('length', square, 1, `l = \\sqrt{${square}}`),
        evidence: {
          kind: 'segment-length',
          assumptions: ['Only the two original adjacent lengths and included angle are given; the target diagonal is derived.'],
          assertions: [
            length(...(segment as [string, string]), square),
            dot('A', 'B', 'A', triangular ? 'C' : 'D', angle === 90 ? 0 : (a * b) / 2),
          ],
        },
        teacherManifest: [
          { step: 1, rule: angle === 90 ? 'metric.pythagoras' : 'length.cosine (pending G0)', cost: angle === 90 ? 1 : null },
        ],
        pending: ['Source/definition ancestry and complete cost mapping pending; scalar witness is not a rule replay'],
      });
    });
  }),
);

const sssReferences = (['general-tetrahedron', 'general-prism'] as const).flatMap((template) =>
  (
    [
      { a: 3, b: 4, c: 5, h: 6, area2: 36, tetra2: 144, prism2: 1296, areaTex: '6', tetraTex: '12', prismTex: '36' },
      {
        a: 4,
        b: 5,
        c: 6,
        h: 3,
        area2: 1575 / 16,
        tetra2: 1575 / 16,
        prism2: 14175 / 16,
        areaTex: '\\frac{15\\sqrt{7}}{4}',
        tetraTex: '\\frac{15\\sqrt{7}}{4}',
        prismTex: '\\frac{45\\sqrt{7}}{4}',
      },
    ] as const
  ).flatMap((data) =>
    (template === 'general-prism' ? (['area', 'tetrahedron', 'volume'] as const) : (['area', 'volume'] as const)).flatMap((quantity) =>
      (data.c === 5 ? (['sss', 'sas'] as const) : (['sss'] as const)).map((mode) => {
        const prism = template === 'general-prism' && quantity === 'volume',
          isArea = quantity === 'area';
        const apex = template === 'general-prism' ? 'A1' : 'D';
        const fixture = generalMeasureFixture(
          `${mode}-${template}-${data.a}-${data.b}-${data.c}-${quantity}`,
          {
            id: template,
            params: {
              baseMode: mode,
              verticalMode: 'height',
              a: String(data.a),
              b: String(data.b),
              ...(mode === 'sss' ? { c: String(data.c) } : { angle: '90' }),
              h: String(data.h),
              foot: 'A',
            },
          },
          isArea ? 'triangle-area' : prism ? 'solid-volume' : 'tetrahedron-volume',
          isArea ? { tri: ['A', 'B', 'C'] } : prism ? {} : { tetra: ['A', 'B', 'C', apex] },
        );
        const value = isArea ? data.area2 : prism ? data.prism2 : data.tetra2;
        const tex = isArea ? data.areaTex : prism ? data.prismTex : data.tetraTex;
        return draft({
          fixture,
          context: 'independent-measure-probe',
          method: 'synthetic',
          teacherSteps: [
            mode === 'sss'
              ? `The three stated sides are ${data.a},${data.b},${data.c}; no angle is given. With semiperimeter s=(${data.a}+${data.b}+${data.c})/2, Heron gives S²=s(s−${data.a})(s−${data.b})(s−${data.c})=${data.area2}. Use the positive area.`
              : 'The stated 90° angle gives S=AB·AC/2=3·4/2=6. BC²=3²+4²=25 is a theorem conclusion, not a given.',
            ...(isArea
              ? []
              : [
                  prism
                    ? `The prism has stated perpendicular height ${data.h}. Its volume is S·${data.h}, with squared value ${value}; this whole-solid consumer remains a separate activation obligation.`
                    : `${apex}A=${data.h} is the stated perpendicular height to ABC. Thus V=S·${data.h}/3, with squared value ${value}.`,
                ]),
          ],
          keyRules: [
            mode === 'sss' ? 'area.heron' : 'area.right-triangle',
            ...(isArea ? [] : [prism ? 'prism-volume' : 'volume.base-height']),
          ],
          expected: answer(isArea ? 'area' : 'volume', value * 16, 16, `${isArea ? 'S' : 'V'} = ${tex}`),
          evidence: {
            kind: fixture.kind,
            assumptions: [
              mode === 'sss'
                ? 'AB,AC,BC are original side givens; angle BAC is derived.'
                : 'AB,AC and angle BAC are original givens; BC is derived.',
            ],
            assertions: [
              length('A', 'B', data.a ** 2),
              length('A', 'C', data.b ** 2),
              length('B', 'C', data.c ** 2),
              area('A', 'B', 'C', data.area2 * 16, 16),
            ],
          },
          teacherManifest: [
            { step: 1, rule: mode === 'sss' ? 'area.heron' : 'area.right-triangle', cost: mode === 'sss' ? 2 : 1 },
            ...(isArea
              ? []
              : [{ step: 2, rule: prism ? 'prism-volume (consumer pending)' : 'volume.base-height', cost: prism ? null : 3 }]),
          ],
          pending: ['Complete source/height ancestry is not replayed; metric rule costs are partial, not a certified proof ceiling'],
        });
      }),
    ),
  ),
);

export const GENERAL_SOURCE_REFERENCES: readonly GeneralSourceReference[] = [
  ...sectionReferences,
  ...centroidReferences,
  ...cosineReferences,
  ...sssReferences,
];
