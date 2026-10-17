/** Twelve pre-activation school references. Direction perpendicularity includes skew lines. */
import { FUTURE_REFERENCE_METADATA, futureCost, type PerpendicularReference, type ReferenceProducer } from './references.future';
import { PERPENDICULAR_FIXTURES } from './references.phase4-fixtures';

const source: ReferenceProducer = { id: 'box-definition', rule: 'definition.box', chapter: 'foundations', cost: 0, introducedPoints: [] };
type Draft = Pick<PerpendicularReference, 'question' | 'teacherSteps' | 'witnesses'> & { readonly suffix: string; readonly rule?: string };
const questions: readonly Draft[] = [
  {
    suffix: 'adjacent-edges',
    question: { kind: 'prove-lines-perpendicular', first: ['A', 'B'], second: ['A', 'A1'] },
    teacherSteps: ['AB and AA1 are adjacent edges of rectangular face ABB1A1, so their directions are perpendicular.'],
    witnesses: [{ kind: 'orthogonal', first: ['A', 'B'], second: ['A', 'A1'] }],
  },
  {
    suffix: 'skew-edges',
    question: { kind: 'prove-lines-perpendicular', first: ['A', 'B'], second: ['C', 'C1'] },
    teacherSteps: [
      'The parallel lateral edges give CC1 parallel to AA1. In rectangular face ABB1A1, AA1 is perpendicular to AB. Transferring the perpendicular direction along parallel lines gives AB perpendicular to CC1, although the two lines are skew.',
    ],
    rule: 'parallel.perpendicular-transfer',
    witnesses: [
      { kind: 'parallel', first: ['C', 'C1'], second: ['A', 'A1'] },
      { kind: 'orthogonal', first: ['A', 'A1'], second: ['A', 'B'] },
      { kind: 'skew', first: ['A', 'B'], second: ['C', 'C1'] },
    ],
  },
  {
    suffix: 'lateral-base',
    question: { kind: 'prove-line-plane-perpendicular', line: ['A', 'A1'], plane: ['A', 'B', 'C'] },
    teacherSteps: ['A lateral edge of a rectangular box is perpendicular to its base, so AA1 is perpendicular to plane ABC.'],
    witnesses: [
      { kind: 'orthogonal', first: ['A', 'A1'], second: ['A', 'B'] },
      { kind: 'orthogonal', first: ['A', 'A1'], second: ['A', 'D'] },
    ],
  },
  {
    suffix: 'edge-adjacent-face',
    question: { kind: 'prove-line-plane-perpendicular', line: ['A', 'B'], plane: ['A', 'D', 'D1'] },
    teacherSteps: [
      'In a rectangular box, an edge is perpendicular to the face through its endpoint spanned by the other two edge directions. Hence AB is perpendicular to plane ADD1.',
    ],
    witnesses: [
      { kind: 'orthogonal', first: ['A', 'B'], second: ['A', 'D'] },
      { kind: 'orthogonal', first: ['A', 'B'], second: ['A', 'A1'] },
    ],
  },
  {
    suffix: 'front-base',
    question: { kind: 'prove-planes-perpendicular', first: ['A', 'B', 'B1'], second: ['A', 'B', 'C'] },
    teacherSteps: [
      'Plane ABB1 contains the lateral edge AA1, which is perpendicular to the base plane ABC. A plane containing a normal to another plane is perpendicular to that plane; therefore (ABB1) is perpendicular to (ABC).',
    ],
    rule: 'perpendicular.planes',
    witnesses: [
      { kind: 'contained', line: ['A', 'A1'], plane: ['A', 'B', 'B1'] },
      { kind: 'normal', line: ['A', 'A1'], plane: ['A', 'B', 'C'] },
    ],
  },
  {
    suffix: 'side-base',
    question: { kind: 'prove-planes-perpendicular', first: ['A', 'D', 'D1'], second: ['A', 'B', 'C'] },
    teacherSteps: [
      'Plane ADD1 contains the lateral edge AA1, which is perpendicular to the base plane ABC. By the contained-normal criterion, (ADD1) is perpendicular to (ABC).',
    ],
    rule: 'perpendicular.planes',
    witnesses: [
      { kind: 'contained', line: ['A', 'A1'], plane: ['A', 'D', 'D1'] },
      { kind: 'normal', line: ['A', 'A1'], plane: ['A', 'B', 'C'] },
    ],
  },
];

// definition.box supplies the fourth face vertex A1; the anchor A and the
// resulting contained line have separate zero-cost incidence producers.
const planeIncidence: readonly ReferenceProducer[] = [
  { id: 'face-anchor-A', rule: 'incidence.definition', chapter: 'foundations', cost: 0, introducedPoints: [] },
  { id: 'contained-AA1', rule: 'incidence.line-in-plane', chapter: 'foundations', cost: 0, introducedPoints: [] },
];

/** Kept out of TEACHER_REFERENCES until the corresponding public task fixtures are integrated. */
export const PERPENDICULAR_REFERENCES: readonly PerpendicularReference[] = PERPENDICULAR_FIXTURES.flatMap((fixture) =>
  questions.map((draft) => ({
    ...FUTURE_REFERENCE_METADATA,
    task: `${fixture.id}-${draft.suffix}`,
    fixture: fixture.id,
    question: draft.question,
    teacherSteps: draft.teacherSteps,
    witnesses: draft.witnesses,
    expected: { quantity: 'verdict', predicate: draft.question.kind, holds: true, tex: '\\perp' },
    keyRules: ['definition.box', ...(draft.rule ? [draft.rule] : [])],
    cost: futureCost(
      [
        source,
        ...(draft.question.kind === 'prove-planes-perpendicular' ? planeIncidence : []),
        ...(draft.rule ? [{ id: 'criterion', rule: draft.rule, chapter: 'perpendicularity' as const, cost: 1, introducedPoints: [] }] : []),
      ],
      draft.rule ? 1 : 0,
      1,
    ),
  })),
);
