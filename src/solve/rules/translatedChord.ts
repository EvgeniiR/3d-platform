/** In parallel faces, chords with the same direction have proportional rises and runs. */
import { RAD_ONE, radDiv, radEq, radSub } from '../../math/rad';
import type { Claim, LineRef, RuleBinding, RuleRegistry, TranslatedChord } from '../claim/types';
import { boundPremises, findClaim, makeRule, result, sameLine } from './pilotIncidence';

type Binding = Extract<RuleBinding, { kind: 'section.translated-chord-direction' | 'section.translated-chord-intercept' }>;
type Division = Extract<Claim, { kind: 'division' }>;

export function translatedChordFrame(b: TranslatedChord): Claim[] {
  return [
    { kind: 'equal-directed-segments', first: b.firstEdge, second: b.secondEdge },
    { kind: 'equal-directed-segments', first: b.firstEdge, second: b.thirdEdge },
    { kind: 'equal-directed-segments', first: [b.firstEdge[0], b.secondEdge[0]], second: [b.thirdEdge[0], b.end] },
    { kind: 'noncollinear', triangle: [...b.thirdEdge, b.end] },
  ];
}

function divisionAt(point: string, edge: LineRef): (claim: Division) => boolean {
  return (claim) => claim.point === point && sameLine([claim.a, claim.b], edge);
}

function oriented(claim: Division, edge: LineRef) {
  return claim.a === edge[0] ? claim.t : radSub(RAD_ONE, claim.t);
}

function support(b: Binding, facts: readonly Claim[]): Claim[] | null {
  const first = findClaim(facts, 'division', divisionAt(b.first, b.firstEdge));
  const second = findClaim(facts, 'division', divisionAt(b.second, b.secondEdge));
  if (!first || !second || radEq(oriented(first, b.firstEdge), oriented(second, b.secondEdge))) return null;
  const common = [...translatedChordFrame(b), first, second];
  if (b.kind === 'section.translated-chord-direction') {
    return [...common, ...[...b.thirdEdge, b.end].map((point) => ({ kind: 'in-plane' as const, point, plane: b.plane }))];
  }
  const through = findClaim(facts, 'division', divisionAt(b.through, b.thirdEdge));
  return through && b.point !== b.through
    ? [
        ...common,
        through,
        { kind: 'on-line', point: b.point, line: [b.thirdEdge[0], b.end] },
        { kind: 'parallel-directions', first: [b.through, b.point], second: [b.first, b.second] },
      ]
    : null;
}

function schema(id: Binding['kind']) {
  return makeRule({
    id,
    family: 'planimetry',
    chapter: 'parallelism',
    cost: 1,
    print: id === 'section.translated-chord-direction' ? 'inline' : 'step',
    theorem: {
      reads:
        id === 'section.translated-chord-direction'
          ? ['equal-directed-segments', 'noncollinear', 'division', 'in-plane']
          : ['equal-directed-segments', 'noncollinear', 'division', 'parallel-directions', 'on-line'],
      outputKinds: id === 'section.translated-chord-direction' ? ['direction-in-plane', 'not-parallel-directions'] : ['division'],
      dependencies: (b) => ({
        points: [
          ...b.firstEdge,
          ...b.secondEdge,
          ...b.thirdEdge,
          b.end,
          b.first,
          b.second,
          ...(b.kind === 'section.translated-chord-intercept' ? [b.through, b.point] : []),
        ],
        planes: b.kind === 'section.translated-chord-direction' ? [b.plane] : [],
      }),
    },
    *bindings(view) {
      for (const binding of view.requestedBindings ?? []) {
        if (!view.spend()) return;
        if (binding.kind === id) yield binding as Binding;
      }
    },
    bound: {
      domain: (_view, b) => b.first !== b.second,
      *select(view, b) {
        const first = view.find('division', divisionAt(b.first, b.firstEdge));
        const second = view.find('division', divisionAt(b.second, b.secondEdge));
        if (!first || !second) return;
        const shares = [first, second];
        if (b.kind === 'section.translated-chord-intercept') {
          const through = view.find('division', divisionAt(b.through, b.thirdEdge));
          if (!through) return;
          shares.push(through);
        }
        const expected = support(b, shares);
        const actual = expected && boundPremises(view, expected);
        if (actual) yield actual;
      },
    },
    hypotheses: (_snapshot, b, facts) => (b.first !== b.second ? support(b, facts) : null),
    conclude(_snapshot, b, premises) {
      const target: LineRef = [b.thirdEdge[0], b.end];
      if (b.kind === 'section.translated-chord-direction') {
        return result(
          { kind: 'direction-in-plane', line: [b.first, b.second], plane: b.plane },
          { kind: 'not-parallel-directions', first: [b.first, b.second], second: target },
        );
      }
      const [first, second, through] = premises.slice(4);
      if (first.kind !== 'division' || second.kind !== 'division' || through.kind !== 'division') return null;
      // Across one transverse edge the drop is h1 − h2 in units of a common parallel edge.
      // Across the unknown fraction of the opposite edge the drop is h3 in those same units.
      const fraction = radDiv(oriented(through, b.thirdEdge), radSub(oriented(first, b.firstEdge), oriented(second, b.secondEdge)));
      return fraction && result({ kind: 'division', point: b.point, a: target[0], b: target[1], t: fraction });
    },
  });
}

export const TRANSLATED_CHORD_RULES: RuleRegistry = [
  schema('section.translated-chord-direction'),
  schema('section.translated-chord-intercept'),
];
