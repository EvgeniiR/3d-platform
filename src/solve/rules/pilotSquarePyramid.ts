import { compare, factKey } from '../claim/identity';
import { holds } from '../claim/truth';
import type { Claim, Square } from '../claim/types';
import { parseExact } from '../../math/parse';
import { radEq, radMul, radMulRat } from '../../math/rad';
import { rat } from '../../math/rational';
import { boundExistence, boundPremises, existence, findClaim, line, makeRule, orthogonal, result } from './pilotIncidence';
import { validateFigureSource } from './figureSources';
import { constructionDefinitionMatches, definitionIntroduces, definitionOutputs } from '../definitions/declarations';

const HALF = parseExact('1/2');
const squareClaim = (cycle: Square): Claim => ({ kind: 'square', cycle });
function midpoint(facts: readonly Claim[], point: string, a: string, b: string) {
  return findClaim(
    facts,
    'division',
    (claim) => claim.point === point && ((claim.a === a && claim.b === b) || (claim.a === b && claim.b === a)) && radEq(claim.t, HALF),
  );
}
export const constructionMidpoint = makeRule({
  id: 'construction.midpoint',
  family: 'construction',
  chapter: 'foundations',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [point, record] of Object.entries(view.snapshot.points).sort(([a], [b]) => compare(a, b)))
      if (record.definition.kind === 'midpoint')
        yield { kind: 'construction.midpoint', point, a: record.definition.a, b: record.definition.b };
  },
  bound: {
    domain(view, binding) {
      const record = view.snapshot.points[binding.point],
        definition = record?.definition;
      return (
        !!definition &&
        binding.a !== binding.b &&
        constructionDefinitionMatches(view.snapshot, binding.point, { kind: 'midpoint', a: binding.a, b: binding.b })
      );
    },
    select: (view, binding) => boundExistence(view, [binding.a, binding.b]),
  },
  hypotheses: (snapshot, binding, facts) => existence(snapshot, [binding.a, binding.b], facts),
  conclude(snapshot, binding) {
    const record = snapshot.points[binding.point],
      definition = record?.definition;
    if (
      !definition ||
      binding.a === binding.b ||
      !constructionDefinitionMatches(snapshot, binding.point, { kind: 'midpoint', a: binding.a, b: binding.b })
    )
      return null;
    return {
      outputs: definitionOutputs(binding.point, { kind: 'midpoint', a: binding.a, b: binding.b }),
      introduces: definitionIntroduces(record, binding.point),
    };
  },
});
export const squareCentre = makeRule({
  id: 'square.centre',
  theorem: { forwardFacts: true, outputKinds: ['centre'], reads: ['square', 'division'] },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'square')
        for (const { claim: division } of view.facts) {
          if (!view.spend()) return;
          if (division.kind === 'division') yield { kind: 'square.centre', square: claim.cycle, centre: division.point };
        }
  },
  bound: {
    domain: () => true,
    *select(view, binding) {
      const square = boundPremises(view, [squareClaim(binding.square)]);
      if (!square) return;
      const [a, b, c, d] = binding.square;
      for (const division of view.matching(
        'division',
        (claim) =>
          claim.point === binding.centre &&
          radEq(claim.t, HALF) &&
          ((claim.a === a && claim.b === c) ||
            (claim.a === c && claim.b === a) ||
            (claim.a === b && claim.b === d) ||
            (claim.a === d && claim.b === b)),
      )) {
        if (!view.spend()) return;
        yield [...square, division];
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const [a, b, c, d] = binding.square;
    const division = midpoint(facts, binding.centre, a, c) ?? midpoint(facts, binding.centre, b, d);
    return division ? [squareClaim(binding.square), division] : null;
  },
  conclude: (_snapshot, binding) => result({ kind: 'centre', point: binding.centre, square: binding.square }),
});
/** The centre claim of a square, from either of its two producers: the midpoint of a diagonal or the regular centre. */
const centreClaims = (binding: { readonly square: Square; readonly centre: string }): Claim[] => [
  { kind: 'centre', point: binding.centre, square: binding.square },
  { kind: 'polygon-centre', point: binding.centre, cycle: binding.square },
];
/** The full diagonals need only the square premise, without constructing its centre. */
export const squareDiagonalDirections = makeRule({
  id: 'square.diagonal-directions',
  theorem: { forwardFacts: true, outputKinds: ['orthogonal-directions'], reads: ['square'] },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'square') yield { kind: 'square.diagonal-directions', square: claim.cycle };
    }
  },
  bound: {
    domain: () => true,
    *select(view, binding) {
      const premises = boundPremises(view, [squareClaim(binding.square)]);
      if (premises) yield premises;
    },
  },
  hypotheses: (_snapshot, binding) => [squareClaim(binding.square)],
  conclude(_snapshot, binding) {
    const [a, b, c, d] = binding.square;
    return result(orthogonal(line(a, c), line(b, d)));
  },
});
/** The diagonals of a square are perpendicular; through its centre this holds for every pair of half-diagonals. */
export const squareDiagonals = makeRule({
  id: 'square.diagonals',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'centre') yield { kind: 'square.diagonals', square: claim.square, centre: claim.point };
      else if (claim.kind === 'polygon-centre' && claim.cycle.length === 4)
        yield { kind: 'square.diagonals', square: claim.cycle as Square, centre: claim.point };
    }
  },
  bound: {
    domain: () => true,
    *select(view, binding) {
      const square = boundPremises(view, [squareClaim(binding.square)]);
      if (!square) return;
      for (const centre of centreClaims(binding)) {
        if (!view.spend()) return;
        const found = view.lookup(centre);
        if (found) yield [...square, found];
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const square = facts.find((claim) => factKey(claim) === factKey(squareClaim(binding.square)));
    const centre = centreClaims(binding)
      .map((wanted) => facts.find((claim) => factKey(claim) === factKey(wanted)))
      .find((claim) => claim);
    return square && centre ? [square, centre] : null;
  },
  conclude(_snapshot, binding) {
    const [a, b, c, d] = binding.square,
      o = binding.centre;
    return result(orthogonal(line(a, c), line(b, d)), ...[a, c].flatMap((p) => [b, d].map((q) => orthogonal(line(o, p), line(o, q)))));
  },
});
export const squareMidpointRadius = makeRule({
  id: 'square.midpoint-radius',
  theorem: {
    forwardFacts: true,
    reads: ['square', 'centre', 'division', 'length-sq'],
    outputKinds: ['orthogonal-directions', 'length-sq'],
    outputs: (binding) => [
      orthogonal(line(binding.centre, binding.midpoint), line(binding.square[0], binding.square[1])),
      { kind: 'length-sq', segment: line(binding.centre, binding.midpoint) },
    ],
    dependencies: (binding) => ({ points: [...binding.square, binding.centre, binding.midpoint], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const { claim } of view.facts)
      if (claim.kind === 'centre')
        for (const { claim: division } of view.facts) {
          if (!view.spend()) return;
          if (division.kind !== 'division') continue;
          for (let at = 0; at < 4; at++)
            for (const direction of [1, -1]) {
              const square = [0, 1, 2, 3].map((i) => claim.square[(at + direction * i + 4) % 4]) as unknown as Square;
              if (square[0] < square[1] && midpoint([division], division.point, square[0], square[1]))
                yield { kind: 'square.midpoint-radius', square, centre: claim.point, midpoint: division.point };
            }
        }
  },
  bound: {
    domain: (_view, binding) => binding.square[0] < binding.square[1],
    *select(view, binding) {
      const fixed = boundPremises(view, [squareClaim(binding.square), { kind: 'centre', point: binding.centre, square: binding.square }]);
      if (!fixed) return;
      const [a, b] = binding.square;
      for (const division of view.matching(
        'division',
        (claim) =>
          claim.point === binding.midpoint &&
          radEq(claim.t, HALF) &&
          ((claim.a === a && claim.b === b) || (claim.a === b && claim.b === a)),
      )) {
        for (const side of view.matching('length-sq', (claim) => factKey({ ...claim, segment: line(a, b) }) === factKey(claim))) {
          if (!view.spend()) return;
          yield [...fixed, division, side];
        }
      }
    },
  },
  hypotheses(_snapshot, binding, facts) {
    const [a, b] = binding.square;
    const division = midpoint(facts, binding.midpoint, a, b);
    const side = findClaim(facts, 'length-sq', (claim) => factKey({ ...claim, segment: line(a, b) }) === factKey(claim));
    return division && side
      ? [squareClaim(binding.square), { kind: 'centre', point: binding.centre, square: binding.square }, division, side]
      : null;
  },
  conclude(_snapshot, binding, premises) {
    const side = premises[3];
    if (side.kind !== 'length-sq') return null;
    return result(orthogonal(line(binding.centre, binding.midpoint), line(binding.square[0], binding.square[1])), {
      kind: 'length-sq',
      segment: line(binding.centre, binding.midpoint),
      value: radMulRat(side.value, rat(1n, 4n)),
    });
  },
});
// Fallback: the legacy hypothesis selector performs full figure admission;
// its variable snapshot/source scans need a shared paid admission helper.
export const pyramidStatedHeight = makeRule({
  id: 'pyramid.stated-height',
  theorem: {
    outputKinds: ['length-sq'],
    backwardEarly: true,
    forwardFacts: true,
    outputs: (binding) => [{ kind: 'length-sq', segment: line(binding.apex, binding.centre) }],
    dependencies: (binding) => ({ points: [binding.apex, binding.centre], planes: [binding.base] }),
    reads: ['centre', 'polygon-centre'],
    *inverse(view) {
      const snapshot = view.snapshot(),
        f = snapshot.figure,
        goal = view.goal;
      if (goal.kind !== 'length-sq' || f?.kind !== 'regular-pyramid' || f.mode !== 'side-height' || !goal.segment.includes(f.apex)) return;
      const centre = goal.segment.find((point) => point !== f.apex);
      if (!centre || !holds(snapshot, { kind: 'polygon-centre', point: centre, cycle: f.base })) return;
      const binding = { kind: 'pyramid.stated-height' as const, apex: f.apex, centre, base: f.basePlane };
      const centres: Claim[] = [
        { kind: 'polygon-centre', point: centre, cycle: f.base },
        ...(f.base.length === 4 ? [{ kind: 'centre' as const, point: centre, square: f.base as Square }] : []),
      ];
      for (const premise of centres) {
        while (!view.spend()) yield { kind: 'checkpoint' };
        yield { kind: 'row', obligation: { binding, premises: [premise], conditions: [] } };
      }
    },
  },
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const template = view.snapshot.figure;
    if (template?.kind !== 'regular-pyramid' || template.mode !== 'side-height') return;
    for (const { claim } of view.facts) {
      if (!view.spend()) return;
      if (claim.kind === 'centre' || claim.kind === 'polygon-centre')
        yield { kind: 'pyramid.stated-height', apex: template.apex, centre: claim.point, base: template.basePlane };
    }
  },
  hypotheses(snapshot, binding, facts) {
    const template = validateFigureSource(snapshot);
    if (
      template?.kind !== 'regular-pyramid' ||
      template.mode !== 'side-height' ||
      binding.apex !== template.apex ||
      binding.base !== template.basePlane
    )
      return null;
    const legacy =
      template.base.length === 4
        ? findClaim(
            facts,
            'centre',
            (claim) =>
              claim.point === binding.centre &&
              factKey({ kind: 'square', cycle: claim.square }) === factKey({ kind: 'square', cycle: template.base as Square }),
          )
        : undefined;
    return legacy ? [legacy] : [{ kind: 'polygon-centre', point: binding.centre, cycle: template.base }];
  },
  conclude(snapshot, binding) {
    const template = validateFigureSource(snapshot);
    return template?.kind === 'regular-pyramid' && template.mode === 'side-height'
      ? result({ kind: 'length-sq', segment: line(binding.apex, binding.centre), value: radMul(template.height, template.height) })
      : null;
  },
});
