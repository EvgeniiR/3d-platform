/** Independent publication locators, not task-book provenance or human acceptance. */
export const PUBLISHED_SCHOOL_REFERENCES = [
  {
    id: 'yakovlev-box-volume',
    url: 'https://mathus.ru/math/sm.pdf',
    author: 'I. V. Yakovlev',
    title: 'Stereometry at the Unified State Exam: Polyhedra in Problem 16',
    edition: 'not established in inspected front matter',
    locator: 'Section 13.1, Problem 2, Figure 75, printed page 54',
    conditions: { solid: 'box', a: '1', b: 'sqrt(3)', c: 'sqrt(6)', point: 'B', plane: ['A', 'B1', 'C'] },
    squaredAnswer: '2/3',
    workComparison: { status: 'complete-source-chain', computations: 7, auxiliaryPoints: 0, requiredRule: 'area.heron' },
    argument: [
      'independent tetrahedron base and stated height',
      'three face diagonals',
      'Heron area',
      'same volume with the requested height',
    ],
  },
  {
    id: 'yakovlev-prism-section',
    url: 'https://mathus.ru/math/sm.pdf',
    author: 'I. V. Yakovlev',
    title: 'Stereometry at the Unified State Exam: Polyhedra in Problem 16',
    edition: 'not established in inspected front matter',
    locator: 'Section 11.1, Problem 2, Figure 63, printed page 44',
    conditions: { solid: 'prism', n: '3', a: '2', h: '1', origin: 'vertex', point: 'B1', plane: ['A', 'B', 'C1'] },
    squaredAnswer: '3/4',
    workComparison: {
      status: 'complete-source-chain',
      computations: 3,
      auxiliaryPoints: 3,
      requiredRule: 'metric.right-triangle-altitude',
    },
    argument: [
      'parallel-line distance transfer to upper midpoint',
      'two midpoints and a perpendicular foot',
      'normal criterion in the perpendicular section',
      'right-triangle altitude',
    ],
  },
  {
    id: 'potoskuev-zvavich-cube',
    url: 'https://rosuchebnik.ru/upload/iblock/467/467d1f6a31555c52fa48611b749ead47.pdf',
    author: 'E. V. Potoskuev and L. I. Zvavich',
    title: 'Advanced grade 10 geometry teaching complex: teacher manual',
    edition: 'not established in inspected publisher file',
    locator: 'Problem 3.145(b), Figure 52, printed pages 70-71 (PDF indices 67-68)',
    conditions: { solid: 'cube', a: '1', point: 'B', plane: ['A', 'C', 'B1'] },
    squaredAnswer: '1/3',
    workComparison: {
      status: 'incomplete-source-prerequisite',
      prerequisite: 'The asserted diagonal trisection is not derived in the inspected passage.',
    },
    argument: [
      'two face projections of the space diagonal',
      'three-perpendiculars and normal criterion',
      'diagonal trisection by parallel planes (asserted in publication; prerequisite still requires proof)',
    ],
  },
] as const;

export const PUBLISHED_SCHOOL_REFERENCE_STATUS = {
  accessed: '2026-10-20',
  publication: 'independent published worked solution',
  transcription: 'agent-authored from indexed primary-host text',
  pageImages: 'unavailable; formula layout is not visually verified',
  replay: 'solver certificates checked separately; publication prose is not a replay certificate',
  pedagogy: 'no project human review recorded',
} as const;
