/** Independent application inventory estimates, not replayed proofs or claims of optimality. */
import type { Chapter, ProofContext, RuleFamily } from '../claim/types';
import type { SolidQualityId } from './references.solid-quality-fixtures';

interface Price {
  readonly cost: number;
  readonly chapter: Chapter;
  readonly family: RuleFamily;
  readonly status: 'existing' | 'contractual';
}
const price = (cost: number, chapter: Chapter, family: RuleFamily, status: Price['status'] = 'existing'): Price => ({
  cost,
  chapter,
  family,
  status,
});
/** Metadata is retained here, never copied from a winning proof or the live registry at evaluation. */
export const SOLID_QUALITY_COST_MANIFEST = {
  'source.admit': price(0, 'foundations', 'definition'),
  'definition.regular-base': price(0, 'foundations', 'definition'),
  'definition.octahedron': price(0, 'foundations', 'definition'),
  'definition.prism': price(0, 'foundations', 'definition'),
  'pyramid.stated-height': price(0, 'foundations', 'definition'),
  'definition.native-rectangle': price(0, 'polyhedra', 'definition', 'contractual'),
  'octahedron.central-axes': price(2, 'perpendicularity', 'stereometry', 'contractual'),
  'construction.division': price(0, 'foundations', 'construction'),
  'regular.centre': price(1, 'planimetry', 'planimetry'),
  'regular.central-angle': price(1, 'planimetry', 'planimetry'),
  'regular.radius': price(1, 'planimetry', 'planimetry'),
  'area.equilateral': price(1, 'planimetry', 'planimetry'),
  'area.base-altitude': price(1, 'planimetry', 'planimetry'),
  'area.triangle-polygon': price(0, 'planimetry', 'planimetry'),
  'area.regular-fan': price(1, 'planimetry', 'planimetry'),
  'section.area-rectangle': price(1, 'planimetry', 'planimetry'),
  'area.native-congruent-faces': price(1, 'polyhedra', 'stereometry'),
  'solid.surface-sum': price(1, 'polyhedra', 'formula'),
  'solid.prism-volume': price(3, 'volumes', 'formula'),
  'solid.octahedron-volume': price(3, 'volumes', 'formula'),
  'perpendicular.plane-direction': price(1, 'perpendicularity', 'stereometry'),
  'perpendicular.three': price(1, 'perpendicularity', 'stereometry'),
  'metric.pythagoras': price(1, 'planimetry', 'planimetry'),
  'pyramid.height-direction': price(0, 'foundations', 'definition'),
} as const;
export interface SolidCostItem {
  /** Semantic application identity: repeated uses of a result do not create another item. */
  readonly binding: string;
  readonly rule: keyof typeof SOLID_QUALITY_COST_MANIFEST;
  readonly introduces: readonly string[];
}
const item = (rule: SolidCostItem['rule'], binding: string, ...introduces: string[]): SolidCostItem => ({ rule, binding, introduces });
const given = (...claims: string[]): SolidCostItem[] => claims.map((claim) => item('source.admit', claim));
const hex = (): SolidCostItem[] => [
  item('definition.regular-base', 'ABCDEF'),
  ...given('AB squared'),
  item('construction.division', 'O midpoint AD', 'O'),
  item('regular.centre', 'O centre ABCDEF'),
  item('regular.radius', 'OA from AB'),
  item('regular.radius', 'OB from AB'),
  item('area.equilateral', 'OAB from OA OB AB'),
  item('area.regular-fan', 'ABCDEF from OAB'),
];
export const SOLID_QUALITY_COST_ITEMS: Readonly<Record<SolidQualityId, readonly SolidCostItem[]>> = {
  'box-surface': [
    ...given('AB squared', 'BC squared', 'BB1 squared', 'CC1 squared', 'AA1 squared'),
    ...['ABCD', 'ABB1A1', 'BCC1B1'].flatMap((face) => [
      item('definition.native-rectangle', face),
      item('section.area-rectangle', face),
      item('area.native-congruent-faces', face + ' and its opposite'),
    ]),
    item('solid.surface-sum', 'all six box faces'),
  ],
  'cube-surface': [
    ...given('AB squared', 'AD squared', 'AA1 squared', 'BC squared'),
    item('definition.native-rectangle', 'ABCD'),
    item('section.area-rectangle', 'ABCD'),
    item('area.native-congruent-faces', 'six cube faces with AB AD AA1 equality evidence'),
    item('solid.surface-sum', 'all six cube faces'),
  ],
  'prism6-volume': [
    ...hex(),
    ...given('AA1 squared'),
    item('definition.prism', 'native right-prism height direction'),
    item('solid.prism-volume', 'ABCDEF times AA1'),
  ],
  'prism6-surface-area': [
    ...hex(),
    ...given('BB1 squared'),
    item('definition.native-rectangle', 'ABB1A1'),
    item('section.area-rectangle', 'ABB1A1'),
    item('area.native-congruent-faces', 'two hexagonal bases'),
    item('area.native-congruent-faces', 'six lateral rectangles'),
    item('solid.surface-sum', 'all eight prism faces'),
  ],
  'school-octahedron-volume': [
    item('definition.octahedron', 'native three central squares and their regular polygons'),
    ...given('AB squared', 'BC squared', 'SA squared'),
    item('construction.division', 'O midpoint AC', 'O'),
    item('octahedron.central-axes', 'ABCD; S S1; O; equator plane'),
    item('regular.radius', 'OS in square SAS1C'),
    item('regular.radius', 'OS1 in square SAS1C'),
    item('section.area-rectangle', 'ABCD'),
    item('solid.octahedron-volume', 'equator ABCD and both pole heights'),
  ],
  'pyramid8-surface': [
    item('definition.regular-base', 'ABCDEFGH'),
    ...given('AB squared'),
    item('construction.division', 'O midpoint AE', 'O'),
    item('regular.centre', 'O centre ABCDEFGH'),
    item('pyramid.stated-height', 'SO from proved base centre O'),
    item('construction.division', 'M midpoint AB', 'M'),
    item('regular.central-angle', 'AOB'),
    item('regular.radius', 'OM with side midpoint M'),
    item('pyramid.height-direction', 'SO normal to base'),
    item('perpendicular.plane-direction', 'SO perpendicular OM'),
    item('metric.pythagoras', 'SOM gives SM'),
    item('perpendicular.three', 'S O M; base ABC; AB; both typed feet'),
    item('area.base-altitude', 'OAB with altitude OM'),
    item('area.regular-fan', 'ABCDEFGH from OAB'),
    item('area.base-altitude', 'SAB with altitude SM'),
    item('area.triangle-polygon', 'SAB'),
    item('area.native-congruent-faces', 'eight lateral triangles'),
    item('solid.surface-sum', 'base and eight lateral triangles'),
  ],
};
/** Zero-cost incidence/foot readings are necessary obligations, not invented paid theorems.
 * This list is not an ApplicationStore: theorem premises and reachability are not replay-certified. */
export const SOLID_QUALITY_COST_SCOPE = {
  status: 'static-estimate/unreviewed',
  accounting: 'unique retained paid applications plus explicit introductions and chapter surcharges',
  zeroCostObligations: [
    'Semantic plane definitions, native point/line incidence and construction memberships must be retained when consumed.',
    'Pyramid8: O,M and AB lie in the base; projection.foot-plane(S,O,base) and projection.foot-line(O,M,AB) are required by perpendicular.three.',
    'Octahedron: the three central squares, midpoint division and equator incidence precede the contractual central-axes lemma.',
  ],
  proofReplay: 'not-implemented',
  optimality: 'not-claimed',
} as const;
const CHAPTERS: readonly Chapter[] = ['foundations', 'planimetry', 'parallelism', 'perpendicularity', 'polyhedra', 'volumes'];
export function solidReferenceCost(items: readonly SolidCostItem[], context: ProofContext) {
  if (!CHAPTERS.includes(context.chapter) || context.method !== 'synthetic' || context.allowBeyondSyllabus !== false)
    throw Error('Invalid reference curriculum context');
  const seen = new Set<string>(),
    introduced = new Set<string>();
  let base = 0,
    auxiliaries = 0,
    curriculum = 0;
  for (const entry of items) {
    const identity = entry.rule + ':' + entry.binding;
    if (seen.has(identity) || !entry.binding.trim()) throw Error('Repeated or empty reference application');
    seen.add(identity);
    const metadata = SOLID_QUALITY_COST_MANIFEST[entry.rule];
    if (!metadata) throw Error('Unknown retained rule');
    if (entry.introduces.length > 1 || (entry.introduces.length && entry.rule !== 'construction.division'))
      throw Error('Invalid reference introduction');
    for (const point of entry.introduces) {
      if (!point.trim() || introduced.has(point)) throw Error('Repeated reference auxiliary');
      introduced.add(point);
    }
    base += metadata.cost;
    auxiliaries += 2 * entry.introduces.length;
    curriculum += Number(CHAPTERS.indexOf(metadata.chapter) > CHAPTERS.indexOf(context.chapter));
  }
  return { base, auxiliaries, curriculum, total: base + auxiliaries + curriculum };
}

/** Future leaf contracts are declarations for review, not implemented or replay-certified rules. */
export const SOLID_QUALITY_FUTURE_CONTRACTS = {
  'definition.native-rectangle': {
    binding: { cycle: ['A', 'B', 'C', 'D'] },
    domain: 'cyclic native box face or native lateral face of a right regular prism',
    outputs: ['shape(rectangle)'],
    introduces: [],
    excluded: ['diagonal section', 'bow-tie cycle', 'nonquadrilateral prism base', 'stale source'],
  },
  'octahedron.central-axes': {
    binding: { equator: ['A', 'B', 'C', 'D'], poles: ['S', 'S1'], centre: 'O', plane: 'equator' },
    premises: ['three native central squares', 'midpoint division on AC', 'semantic equator incidence'],
    outputs: ['central-square polygon centres', 'O on pole line', 'O in equator', 'SO perpendicular equator', 'S1O perpendicular equator'],
    introduces: [],
    excluded: ['metric values', 'area', 'volume', 'nonmidpoint', 'mismatched antipodes', 'stale source'],
  },
} as const;
