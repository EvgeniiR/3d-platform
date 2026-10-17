/** Independent selected-body tables; the parent W is a tetrahedron inside the box, not the box. */
import { q } from './references.geometry';
import {
  FUTURE_REFERENCE_METADATA,
  futureCost,
  type PartReference,
  type PartReferenceQuestion,
  type ReferenceProducer,
} from './references.future';

// Frozen proposed application metadata, not measured engine cost. Zero-cost packaging still
// attracts the current policy's per-application surcharge in an earlier chapter.
const producer = (id: string, rule: string, cost: number): ReferenceProducer => ({
  id,
  rule,
  chapter: 'volumes',
  cost,
  introducedPoints: [],
});
const box: ReferenceProducer = { id: 'box-definition', rule: 'definition.box', chapter: 'foundations', cost: 0, introducedPoints: [] };
const readings = (ids: readonly string[]): ReferenceProducer[] =>
  ids.map((id) => ({
    id,
    rule: 'source.admit',
    chapter: 'foundations',
    cost: 0,
    introducedPoints: [],
  }));
const divisions = readings(['division-P', 'division-Q', 'division-R']);
const lengths = readings(['length-AB', 'length-AD', 'length-AA1']);
const whole = producer('whole-volume', 'volume.trirectangular', 3);
const pack = producer('selected-whole', 'volume.selected-tetrahedron', 0);
const cut = producer('cut', 'volume.tetrahedron-cut', 3);
const complement = producer('requested-quotient', 'volume.partition-ratio', 1);
const scale = producer('scaled-volume', 'volume.part-scale', 0);
const identity = producer('equal-targets', 'volume.ratio-identity', 0);

interface Table {
  readonly fixture: string;
  readonly shares: PartReference['partition']['shares'];
  readonly wholeSquared: PartReference['partition']['wholeSquared'];
  readonly ratioDenominator: number;
  readonly wholeStep: string;
  readonly shareStep: string;
  readonly smallText: string;
  readonly remainderText: string;
  readonly smallSquared: PartReference['expected']['squared'];
  readonly remainderSquared: PartReference['expected']['squared'];
}
const tables: readonly Table[] = [
  {
    fixture: 'parts-box',
    shares: [q(1, 2), q(1, 3), q(1, 4)],
    wholeSquared: q(6400),
    ratioDenominator: 24,
    wholeStep:
      'At A the three edges AB, AD and AA1 are pairwise perpendicular. Triangle ABD has area 6·8/2 = 24 and AA1 = 10 is its perpendicular height, so V(W) = 24·10/3 = 80.',
    shareStep:
      'Replacing B, D and A1 successively by P, Q and R scales the tetrahedron volume by AP/AB, AQ/AD and AR/AA1: each replacement keeps a base and scales its altitude. Thus r = V(S)/V(W) = (1/2)·(1/3)·(1/4) = 1/24.',
    smallText: '10/3',
    remainderText: '230/3',
    smallSquared: q(100, 9),
    remainderSquared: q(52900, 9),
  },
  {
    fixture: 'parts-cube',
    shares: [q(1, 2), q(1, 2), q(1, 2)],
    wholeSquared: q(1296),
    ratioDenominator: 8,
    wholeStep:
      'At A the three cube edges are pairwise perpendicular. Triangle ABD has area 6·6/2 = 18 and AA1 = 6 is its perpendicular height, so V(W) = 18·6/3 = 36.',
    shareStep:
      'Replacing B, D and A1 successively by their midpoints P, Q and R halves the volume at each replacement, by the common-base altitude formula. Hence r = V(S)/V(W) = (1/2)³ = 1/8.',
    smallText: '9/2',
    remainderText: '63/2',
    smallSquared: q(81, 4),
    remainderSquared: q(3969, 4),
  },
];

// Strict edge interiors ensure the plane meets exactly AP, AQ, AR's parent edges.
// Its intersection with the convex tetrahedron is triangle PQR; the two closed
// half-space intersections are S and H and have disjoint interiors.
const partitionStep =
  'Since P, Q and R lie strictly inside AB, AD and AA1, plane PQR cuts off vertex A and separates it from B, D and A1. The two convex parts are S = APQR and H = BDA1PQR, sharing only face PQR, so V(H) = V(W) − V(S).';
function reference(
  table: Table,
  suffix: string,
  question: PartReferenceQuestion,
  squared: PartReference['expected']['squared'],
  tex: string,
  steps: readonly string[],
  producers: readonly ReferenceProducer[],
  ceiling: number,
  publicCeiling: number,
  scalePower: 0 | 3 = 0,
): PartReference {
  return {
    ...FUTURE_REFERENCE_METADATA,
    task: `${table.fixture}-${suffix}`,
    fixture: table.fixture,
    question,
    expected: { quantity: question.kind === 'solid-volume' ? 'volume' : 'ratio', squared, tex },
    scalePower,
    teacherSteps: steps,
    keyRules: producers.map((p) => p.rule),
    cost: futureCost(producers, ceiling, steps.length, publicCeiling),
    partition: {
      tetra: ['A', 'B', 'D', 'A1'],
      cut: ['P', 'Q', 'R'],
      shares: table.shares,
      whole: 'W',
      small: 'S',
      remainder: 'H',
      wholeSquared: table.wholeSquared,
      smallWholeRatio: q(1, table.ratioDenominator),
    },
  };
}
function fullTable(t: Table): PartReference[] {
  const d = t.ratioDenominator;
  return [
    reference(
      t,
      'whole',
      { kind: 'solid-volume', body: 'W' },
      t.wholeSquared,
      t.fixture === 'parts-box' ? '80' : '36',
      [t.wholeStep],
      [box, ...lengths, whole, pack],
      3,
      5,
    ),
    reference(
      t,
      'small-whole',
      { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'W' },
      q(1, d * d),
      `1/${d}`,
      [t.shareStep],
      [...divisions, cut],
      3,
      4,
    ),
    reference(
      t,
      'small',
      { kind: 'solid-volume', body: 'S' },
      t.smallSquared,
      t.smallText,
      [t.wholeStep, `${t.shareStep} Multiplying the whole volume by r gives V(S) = ${t.smallText}.`],
      [box, ...lengths, whole, ...divisions, cut, scale],
      6,
      9,
    ),
    reference(
      t,
      'remainder',
      { kind: 'solid-volume', body: 'H' },
      t.remainderSquared,
      t.remainderText,
      [t.wholeStep, t.shareStep, `${partitionStep} Thus V(H) = (1 − 1/${d})·V(W) = ${t.remainderText}.`],
      [box, ...lengths, whole, ...divisions, cut, complement, scale],
      7,
      11,
    ),
    reference(
      t,
      'small-remainder',
      { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'H' },
      q(1, (d - 1) * (d - 1)),
      `1/${d - 1}`,
      [t.shareStep, `${partitionStep} Therefore V(S)/V(H) = r/(1 − r) = 1/${d - 1}.`],
      [...divisions, cut, complement],
      4,
      6,
    ),
    reference(
      t,
      'remainder-small',
      { kind: 'solid-volume-ratio', numerator: 'H', denominator: 'S' },
      q((d - 1) * (d - 1)),
      `${d - 1}`,
      [t.shareStep, `${partitionStep} In the requested order, V(H)/V(S) = (1 − r)/r = ${d - 1}.`],
      [...divisions, cut, complement],
      4,
      6,
    ),
    reference(
      t,
      'equal',
      { kind: 'solid-volume-ratio', numerator: 'S', denominator: 'S' },
      q(1),
      '1',
      ['Both selections name the same nondegenerate tetrahedron S, so its positive volume divided by itself is 1.'],
      [identity],
      0,
      1,
    ),
  ];
}
const base = tables.flatMap(fullTable);
function variant(
  original: PartReference,
  fixture: string,
  suffix: string,
  values: Pick<PartReference, 'expected' | 'partition' | 'teacherSteps' | 'scalePower'>,
): PartReference {
  return {
    ...original,
    ...values,
    task: `${fixture}-${suffix}`,
    fixture,
    cost: {
      ...original.cost,
      teacherParagraphs: values.teacherSteps.length,
      visibleBlockEnvelope: Math.max(values.teacherSteps.length + 1, 1.25 * values.teacherSteps.length),
    },
  };
}
const boxSmall = base[2],
  boxRatio = base[4],
  cubeRemainder = base[10],
  cubeRatio = base[12];

/** All variants remain unadvertised until product task integration; none enters the book aggregator. */
export const PART_REFERENCES: readonly PartReference[] = [
  ...base,
  variant(boxSmall, 'parts-box-double', 'small', {
    expected: { quantity: 'volume', squared: q(6400, 9), tex: '80/3' },
    partition: { ...boxSmall.partition, wholeSquared: q(409600) },
    scalePower: 0,
    teacherSteps: [
      'The box edges are 12, 16 and 20. Their pairwise perpendicularity gives V(W) = 12·16·20/6 = 640.',
      `${tables[0].shareStep} Hence V(S) = 640/24 = 80/3. Doubling all lengths multiplies each volume by 2³.`,
    ],
  }),
  variant(boxRatio, 'parts-box-double', 'ratio', { ...boxRatio, partition: { ...boxRatio.partition, wholeSquared: q(409600) } }),
  variant(cubeRemainder, 'parts-cube-triple', 'remainder', {
    expected: { quantity: 'volume', squared: q(2893401, 4), tex: '1701/2' },
    partition: { ...cubeRemainder.partition, wholeSquared: q(944784) },
    scalePower: 0,
    teacherSteps: [
      'The cube edges are 18. Their pairwise perpendicularity gives V(W) = 18³/6 = 972.',
      tables[1].shareStep,
      `${partitionStep} Thus V(H) = 972·7/8 = 1701/2. Tripling lengths multiplies volumes by 3³.`,
    ],
  }),
  variant(cubeRatio, 'parts-cube-triple', 'ratio', { ...cubeRatio, partition: { ...cubeRatio.partition, wholeSquared: q(944784) } }),
  variant(boxRatio, 'parts-box-reversed', 'ratio', {
    ...boxRatio,
    teacherSteps: [
      'The authored shares from B, D and A1 toward A are 1/2, 2/3 and 3/4. Therefore the shares from A are 1/2, 1/3 and 1/4. Three successive common-base altitude scalings give r = V(S)/V(W) = 1/24.',
      boxRatio.teacherSteps[1],
    ],
  }),
  variant(base[3], 'parts-box-symbolic', 'remainder', {
    ...base[3],
    scalePower: 3,
    expected: { ...base[3].expected, tex: '\\frac{230}{3}a^3' },
    teacherSteps: [
      'For a > 0 the orthogonal edges are 6a, 8a and 10a. Thus V(W) = (6a)·(8a)·(10a)/6 = 80a³.',
      tables[0].shareStep,
      `${partitionStep} Thus V(H) = (23/24)·80a³ = (230/3)a³.`,
    ],
  }),
  variant(boxRatio, 'parts-box-symbolic', 'ratio', {
    ...boxRatio,
    teacherSteps: [tables[0].shareStep, `${boxRatio.teacherSteps[1]} The common positive scale cancels from this quotient.`],
  }),
];
