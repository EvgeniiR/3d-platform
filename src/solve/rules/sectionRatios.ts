import { incrementalMeasures } from './incrementalMeasures';
/** Signed school ratios over a finite list of theorem schemas; no coordinate-derived shares. */
import { factKey, stableKey } from '../claim/identity';
import type { BoundRuleView, Claim, DivisionRef, LineRef, ProofSnapshot, RuleView, Triple } from '../claim/types';
import { RAD_ONE, RAD_ZERO, radAdd, radDiv, radEq, radIsZero, radMul, radNeg, radSign, radSquare, radSub, type Rad } from '../../math/rad';
import { boundPremises, direction, findClaim, makeRule, result, sameLine } from './pilotIncidence';
import { sectionFacts, sectionUnique } from './sectionIncidence';

type Division = Extract<Claim, { kind: 'division' }>;
type Scale = Extract<Claim, { kind: 'directed-scale' | 'equal-directed-segments' }>;
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const sidePairs = (a: Triple, b: Triple): readonly (readonly [LineRef, LineRef])[] => [
  [
    [a[0], a[1]],
    [b[0], b[1]],
  ],
  [
    [a[0], a[2]],
    [b[0], b[2]],
  ],
  [
    [a[1], a[2]],
    [b[1], b[2]],
  ],
];
const withoutPremises = (outputs: readonly Claim[], premises: readonly Claim[]) =>
  result(...sectionUnique(outputs).filter((c) => !premises.some((p) => factKey(p) === factKey(c))));
const divisionRef = (d: Division): DivisionRef => ({ point: d.point, a: d.a, b: d.b });
function division(facts: readonly Claim[], r: DivisionRef): { claim: Division; t: Rad } | null {
  const claim = findClaim(facts, 'division', (c) => c.point === r.point && sameLine([c.a, c.b], [r.a, r.b]));
  return claim ? { claim, t: claim.a === r.a ? claim.t : radSub(RAD_ONE, claim.t) } : null;
}
/** Paid alternatives retain the actual stored orientation and its interpreted signed share. */
function* boundDivisions(view: BoundRuleView, ref: DivisionRef): Iterable<{ claim: Division; t: Rad }> {
  for (const claim of view.matching('division', (c) => c.point === ref.point && sameLine([c.a, c.b], [ref.a, ref.b])))
    yield { claim, t: claim.a === ref.a ? claim.t : radSub(RAD_ONE, claim.t) };
}
const orientations = (d: Division): readonly Division[] => [d, { ...d, a: d.b, b: d.a, t: radSub(RAD_ONE, d.t) }];
const reversed = (l: LineRef): LineRef => [l[1], l[0]];
export function directedScaleValue(c: Scale, first: LineRef, second: LineRef): Rad | null {
  const raw = c.kind === 'directed-scale' ? c.scale : RAD_ONE;
  if (radIsZero(raw)) return null;
  if (sameLine(c.first, first) && sameLine(c.second, second))
    return (c.first[0] === first[0]) === (c.second[0] === second[0]) ? raw : radNeg(raw);
  if (sameLine(c.first, second) && sameLine(c.second, first)) {
    const inverse = radDiv(RAD_ONE, raw);
    return inverse && ((c.first[0] === second[0]) === (c.second[0] === first[0]) ? inverse : radNeg(inverse));
  }
  return null;
}
function scale(facts: readonly Claim[], first: LineRef, second: LineRef): { claim: Scale; value: Rad } | null {
  for (const c of facts)
    if (c.kind === 'directed-scale' || c.kind === 'equal-directed-segments') {
      const value = directedScaleValue(c, first, second);
      if (value) return { claim: c, value };
    }
  return null;
}
function* boundScales(view: BoundRuleView, first: LineRef, second: LineRef): Iterable<{ claim: Scale; value: Rad }> {
  for (const kind of ['directed-scale', 'equal-directed-segments'] as const)
    for (const claim of view.matching(kind)) {
      const value = directedScaleValue(claim, first, second);
      if (value) yield { claim, value };
    }
}
function* scales(view: RuleView, onlyChanged = false): Iterable<Scale> {
  for (const { claim } of (onlyChanged && view.changedFacts) || view.facts) {
    if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
    if (!view.spend()) return;
    yield claim;
  }
}
const directed = (first: LineRef, second: LineRef, value: Rad): Claim => ({ kind: 'directed-scale', first, second, scale: value });

type DirectionEvidence = Extract<Claim, { kind: 'parallel-directions' | 'directed-scale' | 'equal-directed-segments' }>;
const isDirectionEvidence = (claim: Claim): claim is DirectionEvidence =>
  claim.kind === 'parallel-directions' ||
  claim.kind === 'equal-directed-segments' ||
  (claim.kind === 'directed-scale' && !radIsZero(claim.scale));
function* directionEvidence(view: RuleView): Iterable<DirectionEvidence> {
  for (const { claim } of view.facts) {
    if (!isDirectionEvidence(claim)) continue;
    if (!view.spend()) return;
    yield claim;
  }
}
const lineKey = (line: LineRef) => [...new Set(line)].sort().join('|');
/** Pairs `(other, line)` of each fact line with its opposite, keyed by the point set of `line`, in fact order. */
function indexByLine<T extends { readonly first: LineRef; readonly second: LineRef }>(claims: Iterable<T>) {
  const index = new Map<string, LineRef[]>();
  for (const claim of claims)
    for (const [other, line] of [
      [claim.first, claim.second],
      [claim.second, claim.first],
    ] as const) {
      const key = lineKey(line);
      index.set(key, [...(index.get(key) ?? []), other]);
    }
  return index;
}
function correspondingDirection(facts: readonly Claim[], first: LineRef, second: LineRef): DirectionEvidence | undefined {
  const matches = (claim: Claim): claim is DirectionEvidence =>
    isDirectionEvidence(claim) &&
    ((sameLine(claim.first, first) && sameLine(claim.second, second)) || (sameLine(claim.first, second) && sameLine(claim.second, first)));
  // Preserve the original parallel-premise schema when it is supplied. A nonzero
  // scale/equality is itself directional evidence; no redundant co-output is needed.
  return facts.find((claim): claim is DirectionEvidence => claim.kind === 'parallel-directions' && matches(claim)) ?? facts.find(matches);
}

export const sectionTriangleScale = makeRule({
  id: 'section.triangle-scale',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    // Both fact families are read once and keyed by the line they pair with, so that only facts about the triangle's own
    // sides are charged and enumerated for each triangle.
    const known = indexByLine(scales(view)),
      evidence = indexByLine(directionEvidence(view));
    for (const { triangle } of sectionFacts(view, 'noncollinear'))
      for (let i = 0; i < 3; i++)
        for (const reverse of [false, true]) {
          const second: Triple = [triangle[i], triangle[(i + (reverse ? 2 : 1)) % 3], triangle[(i + (reverse ? 1 : 2)) % 3]];
          for (const edge of known.get(lineKey([second[0], second[1]])) ?? []) {
            if (!view.spend()) return;
            for (const knownFirst of [edge, reversed(edge)])
              for (const other of evidence.get(lineKey([second[0], second[2]])) ?? []) {
                if (!view.spend()) return;
                if (!other.includes(knownFirst[0])) continue;
                const third = other.find((p) => p !== knownFirst[0]);
                if (third)
                  yield {
                    kind: 'section.triangle-scale',
                    first: [knownFirst[0], knownFirst[1], third],
                    second,
                    knownFirst,
                    knownSecond: [second[0], second[1]],
                  };
              }
          }
        }
  },
  bound: {
    domain(_view, b) {
      return sidePairs(b.first, b.second).some(
        ([a, c]) =>
          (a[0] === b.knownFirst[0] && a[1] === b.knownFirst[1] && c[0] === b.knownSecond[0] && c[1] === b.knownSecond[1]) ||
          (a[1] === b.knownFirst[0] && a[0] === b.knownFirst[1] && c[1] === b.knownSecond[0] && c[0] === b.knownSecond[1]),
      );
    },
    *select(view, b) {
      const nc = view.lookup({ kind: 'noncollinear', triangle: b.second });
      if (!nc) return;
      const pairs = sidePairs(b.first, b.second);
      function* witnesses(first: LineRef, second: LineRef): Iterable<DirectionEvidence> {
        for (const kind of ['parallel-directions', 'directed-scale', 'equal-directed-segments'] as const)
          yield* view.matching(
            kind,
            (c) =>
              isDirectionEvidence(c) &&
              ((sameLine(c.first, first) && sameLine(c.second, second)) || (sameLine(c.first, second) && sameLine(c.second, first))),
          );
      }
      // The witnesses of each side pair are read, and charged, once rather than once per outer candidate.
      const [firstWitnesses, secondWitnesses, thirdWitnesses] = pairs.map(([first, second]) => [...witnesses(first, second)]);
      for (const known of boundScales(view, b.knownFirst, b.knownSecond))
        for (const a of firstWitnesses)
          for (const c of secondWitnesses)
            for (const d of thirdWitnesses) {
              if (!view.spend()) return;
              const selected = sectionUnique([nc, a, c, d, known.claim]);
              // At most five claims: shared witnesses must select themselves in the literal replay order.
              const chosen = pairs.map(([first, second]) => correspondingDirection(selected, first, second));
              if (
                chosen.every((claim, i) => claim && factKey(claim) === factKey([a, c, d][i])) &&
                factKey(scale(selected, b.knownFirst, b.knownSecond)!.claim) === factKey(known.claim)
              )
                yield selected;
            }
    },
  },
  hypotheses(_s, b, facts) {
    const pairs = sidePairs(b.first, b.second);
    if (
      !pairs.some(
        ([a, c]) =>
          (a[0] === b.knownFirst[0] && a[1] === b.knownFirst[1] && c[0] === b.knownSecond[0] && c[1] === b.knownSecond[1]) ||
          (a[1] === b.knownFirst[0] && a[0] === b.knownFirst[1] && c[1] === b.knownSecond[0] && c[0] === b.knownSecond[1]),
      )
    )
      return null;
    const known = scale(facts, b.knownFirst, b.knownSecond);
    const directions = pairs.map(([a, c]) => correspondingDirection(facts, a, c));
    return known && directions.every((claim) => claim !== undefined)
      ? sectionUnique([{ kind: 'noncollinear', triangle: b.second }, ...(directions as DirectionEvidence[]), known.claim])
      : null;
  },
  conclude(_s, b, premises) {
    const k = scale(premises, b.knownFirst, b.knownSecond)!.value;
    return withoutPremises(
      [
        { kind: 'parallel-triangles', first: b.first, second: b.second, scale: k },
        { kind: 'noncollinear', triangle: b.first },
        ...sidePairs(b.first, b.second).map(([a, c]) => directed(a, c, k)),
      ],
      premises,
    );
  },
});
function* thalesBindings(view: RuleView, includeOnLine = true): Iterable<{ apex: string; first: LineRef; second: LineRef }> {
  const divisions: { claim: Division; key: string }[] = [],
    points: { claim: Extract<Claim, { kind: 'on-line' }>; key: string }[] = [],
    triangles = new Set<string>();
  const changed = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
  let triangleChanged = false;
  // Only the facts this join reads are examined; the others of the slice are not part of it.
  for (const { claim, key } of view.facts) {
    if (claim.kind !== 'division' && claim.kind !== 'noncollinear' && !(includeOnLine && claim.kind === 'on-line')) continue;
    // The joins below look every fact up by its apex; only the facts added since the last run are charged for being read.
    if ((!changed || changed.has(key)) && !view.spend()) return;
    if (claim.kind === 'division') divisions.push({ claim, key });
    else if (claim.kind === 'on-line') points.push({ claim, key });
    else {
      triangles.add(factKey(claim));
      if (changed?.has(key)) triangleChanged = true;
    }
  }
  if (!triangles.size) return;
  const seen = new Set<string>();
  const offer = (apex: string, first: LineRef, second: LineRef) => {
    if (first[0] === first[1] || !triangles.has(factKey({ kind: 'noncollinear', triangle: [apex, ...first] }))) return null;
    const binding = { apex, first, second },
      key = stableKey(binding);
    if (seen.has(key)) return null;
    seen.add(key);
    return binding;
  };
  // A pair whose facts are all old and that the triangles did not newly admit was offered, or rejected, by an earlier run.
  const fresh = (...keys: string[]) => !changed || triangleChanged || keys.some((key) => changed.has(key));
  // Both joins need the same apex, so each candidate is looked up by it instead of being scanned for among all facts.
  const pointsAt = new Map<string, typeof points>();
  for (const q of points) for (const end of q.claim.line) pointsAt.set(end, [...(pointsAt.get(end) ?? []), q]);
  const oriented = divisions.flatMap(({ claim, key }) => [...orientations(claim)].map((d) => ({ d, key })));
  const orientedAt = new Map<string, typeof oriented>();
  for (const q of oriented) orientedAt.set(q.d.a, [...(orientedAt.get(q.d.a) ?? []), q]);
  for (const { d, key: dKey } of oriented) {
    for (const { claim: q, key: qKey } of pointsAt.get(d.a) ?? []) {
      const b = q.line.find((point) => point !== d.a);
      if (!b) continue;
      const binding = offer(d.a, [d.b, b], [d.point, q.point]);
      if (!binding && !fresh(dKey, qKey)) continue;
      if (!view.spend()) return;
      if (binding) yield binding;
    }
    for (const { d: q, key: qKey } of orientedAt.get(d.a) ?? []) {
      const binding = offer(d.a, [d.b, q.b], [d.point, q.point]);
      if (!binding && !fresh(dKey, qKey)) continue;
      if (!view.spend()) return;
      if (binding) yield binding;
    }
  }
}
export const sectionThales = makeRule({
  id: 'section.thales',
  theorem: {
    forwardFacts: true,
    reads: ['division', 'noncollinear', 'on-line', 'parallel-directions'],
    outputKinds: ['division', 'directed-scale'],
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of thalesBindings(view)) yield { kind: 'section.thales', ...b };
  },
  bound: {
    domain: (_view, b) => b.first[0] !== b.first[1],
    *select(view, b) {
      const fixed = boundPremises(view, [
        { kind: 'noncollinear', triangle: [b.apex, ...b.first] },
        { kind: 'on-line', point: b.second[0], line: [b.apex, b.first[0]] },
        { kind: 'on-line', point: b.second[1], line: [b.apex, b.first[1]] },
        parallel(b.second, b.first),
      ]);
      if (!fixed) return;
      for (const d of boundDivisions(view, { point: b.second[0], a: b.apex, b: b.first[0] })) {
        if (!view.spend()) return;
        if (!radIsZero(d.t)) yield sectionUnique([...fixed, d.claim]);
      }
    },
  },
  hypotheses(_s, b, facts) {
    const d = division(facts, { point: b.second[0], a: b.apex, b: b.first[0] });
    return d && !radIsZero(d.t)
      ? sectionUnique([
          { kind: 'noncollinear', triangle: [b.apex, ...b.first] },
          { kind: 'on-line', point: b.second[0], line: [b.apex, b.first[0]] },
          { kind: 'on-line', point: b.second[1], line: [b.apex, b.first[1]] },
          parallel(b.second, b.first),
          d.claim,
        ])
      : null;
  },
  conclude(_s, b, p) {
    const t = division(p, { point: b.second[0], a: b.apex, b: b.first[0] })!.t;
    return withoutPremises(
      [
        { kind: 'division', point: b.second[1], a: b.apex, b: b.first[1], t },
        { kind: 'parallel-triangles', first: [b.apex, ...b.second], second: [b.apex, ...b.first], scale: t },
        directed(b.second, b.first, t),
      ],
      p,
    );
  },
});
export const sectionThalesConverse = makeRule({
  id: 'section.thales-converse',
  theorem: {
    forwardFacts: true,
    reads: ['division', 'noncollinear'],
    outputKinds: ['directed-scale', 'parallel-directions', 'parallel-triangles'],
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  print: 'step',
  *bindings(view) {
    for (const b of thalesBindings(view, false)) yield { kind: 'section.thales-converse', ...b };
  },
  bound: {
    domain: (_view, b) => b.first[0] !== b.first[1],
    *select(view, b) {
      const nc = view.lookup({ kind: 'noncollinear', triangle: [b.apex, ...b.first] });
      if (!nc) return;
      for (const p of boundDivisions(view, { point: b.second[0], a: b.apex, b: b.first[0] }))
        for (const q of boundDivisions(view, { point: b.second[1], a: b.apex, b: b.first[1] })) {
          if (!view.spend()) return;
          if (!radIsZero(p.t) && radEq(p.t, q.t)) yield [nc, p.claim, q.claim];
        }
    },
  },
  hypotheses(_s, b, facts) {
    const p = division(facts, { point: b.second[0], a: b.apex, b: b.first[0] }),
      q = division(facts, { point: b.second[1], a: b.apex, b: b.first[1] });
    return p && q && !radIsZero(p.t) && radEq(p.t, q.t)
      ? [{ kind: 'noncollinear', triangle: [b.apex, ...b.first] }, p.claim, q.claim]
      : null;
  },
  conclude(_s, b, p) {
    const t = division(p, { point: b.second[0], a: b.apex, b: b.first[0] })!.t;
    return result(
      parallel(b.second, b.first),
      { kind: 'parallel-triangles', first: [b.apex, ...b.second], second: [b.apex, ...b.first], scale: t },
      directed(b.second, b.first, t),
    );
  },
});
export const sectionThalesNonparallel = makeRule({
  id: 'section.thales-nonparallel',
  theorem: {
    forwardFacts: true,
    reads: ['division', 'noncollinear'],
    outputKinds: ['not-parallel-directions'],
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const b of thalesBindings(view, false)) yield { kind: 'section.thales-nonparallel', ...b };
  },
  bound: {
    domain: (_view, b) => b.first[0] !== b.first[1],
    *select(view, b) {
      const nc = view.lookup({ kind: 'noncollinear', triangle: [b.apex, ...b.first] });
      if (!nc) return;
      for (const p of boundDivisions(view, { point: b.second[0], a: b.apex, b: b.first[0] }))
        for (const q of boundDivisions(view, { point: b.second[1], a: b.apex, b: b.first[1] })) {
          if (!view.spend()) return;
          if (!radIsZero(p.t) && !radIsZero(q.t) && !radEq(p.t, q.t)) yield [nc, p.claim, q.claim];
        }
    },
  },
  hypotheses(_s, b, facts) {
    const p = division(facts, { point: b.second[0], a: b.apex, b: b.first[0] }),
      q = division(facts, { point: b.second[1], a: b.apex, b: b.first[1] });
    return p && q && !radIsZero(p.t) && !radIsZero(q.t) && !radEq(p.t, q.t)
      ? [{ kind: 'noncollinear', triangle: [b.apex, ...b.first] }, p.claim, q.claim]
      : null;
  },
  conclude: (_s, b) => result({ kind: 'not-parallel-directions', first: b.second, second: b.first }),
});
export const sectionMidlineMedian = makeRule({
  id: 'section.midline-median',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const c of sectionFacts(view, 'parallel-triangles')) {
      if (c.first[0] !== c.second[0]) continue;
      for (const p of sectionFacts(view, 'division')) {
        if (!view.spend()) return;
        if (!sameLine([p.a, p.b], [c.second[1], c.second[2]])) continue;
        for (const q of sectionFacts(view, 'division')) {
          if (!view.spend()) return;
          if (sameLine([q.a, q.b], [c.first[1], c.first[2]]))
            yield {
              kind: 'section.midline-median',
              apex: c.first[0],
              outer: [c.second[1], c.second[2]],
              inner: [c.first[1], c.first[2]],
              outerPoint: p.point,
              innerPoint: q.point,
            };
        }
      }
    }
  },
  bound: {
    domain: () => true,
    *select(view, b) {
      const first: Triple = [b.apex, ...b.inner],
        second: Triple = [b.apex, ...b.outer];
      for (const c of view.matching(
        'parallel-triangles',
        (c) => c.first.every((point, i) => point === first[i]) && c.second.every((point, i) => point === second[i]),
      ))
        for (const p of boundDivisions(view, { point: b.outerPoint, a: b.outer[0], b: b.outer[1] }))
          for (const q of boundDivisions(view, { point: b.innerPoint, a: b.inner[0], b: b.inner[1] })) {
            if (!view.spend()) return;
            if (radEq(p.t, q.t)) yield [c, p.claim, q.claim];
          }
    },
  },
  hypotheses(_s, b, facts) {
    const first: Triple = [b.apex, ...b.inner],
      second: Triple = [b.apex, ...b.outer];
    const c = findClaim(
      facts,
      'parallel-triangles',
      (c) => c.first.every((p, i) => p === first[i]) && c.second.every((p, i) => p === second[i]),
    );
    const p = division(facts, { point: b.outerPoint, a: b.outer[0], b: b.outer[1] }),
      q = division(facts, { point: b.innerPoint, a: b.inner[0], b: b.inner[1] });
    return c && p && q && radEq(p.t, q.t) ? [c, p.claim, q.claim] : null;
  },
  conclude(_s, b, p) {
    const c = p[0];
    return c.kind === 'parallel-triangles'
      ? result({ kind: 'division', point: b.innerPoint, a: b.apex, b: b.outerPoint, t: c.scale })
      : null;
  },
});
export const sectionDivisionScale = makeRule({
  id: 'section.division-scale',
  theorem: {
    forwardFacts: true,
    reads: ['division'],
    outputKinds: ['directed-scale'],
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    // A binding reads one division: those added since the last run are the only ones not offered before.
    for (const { claim: c } of view.changedFacts ?? view.facts) {
      if (c.kind !== 'division') continue;
      if (!view.spend()) return;
      for (const d of orientations(c)) yield { kind: 'section.division-scale', division: divisionRef(d) };
    }
  },
  bound: {
    domain: (_view, b) => b.division.a !== b.division.b,
    *select(view, b) {
      for (const d of boundDivisions(view, b.division)) {
        if (!view.spend()) return;
        yield [d.claim];
      }
    },
  },
  hypotheses(_s, b, f) {
    const d = division(f, b.division);
    return d ? [d.claim] : null;
  },
  conclude(_s, { division: b }, p) {
    const t = division(p, b)!.t,
      rest = radSub(RAD_ONE, t),
      claims: Claim[] = [];
    if (!radIsZero(t)) claims.push(directed([b.a, b.point], [b.a, b.b], t));
    if (!radIsZero(rest)) claims.push(directed([b.point, b.b], [b.a, b.b], rest));
    return result(...claims);
  },
});
export const sectionScaleAsDivision = makeRule({
  id: 'section.scale-as-division',
  theorem: {
    forwardFacts: true,
    reads: ['directed-scale', 'equal-directed-segments', 'on-line'],
    outputKinds: ['division'],
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    // A point whose division on a line is already held gains nothing from the same share as a scale: the scales a division
    // yields (section.division-scale) are not read back into it.
    const lineOf = (point: string, ends: LineRef) => `${point}|${[...ends].sort().join('\0')}`;
    const held = new Set<string>();
    for (const { claim } of view.facts) if (claim.kind === 'division') held.add(lineOf(claim.point, [claim.a, claim.b]));
    // A binding reads one scale: the scales added since the last run are the only ones with bindings not offered before.
    for (const c of scales(view, true))
      for (const [first, second] of [
        [c.first, c.second],
        [c.second, c.first],
      ] as const)
        for (const a of first) {
          // Only a shared end is a division; a pair of lines with none has no binding to pay for.
          if (!second.includes(a)) continue;
          const point = first.find((p) => p !== a)!,
            b = second.find((p) => p !== a)!;
          if (held.has(lineOf(point, [a, b]))) continue;
          if (!view.spend()) return;
          yield { kind: 'section.scale-as-division', point, a, b };
        }
  },
  bound: {
    domain: (_view, b) => b.a !== b.point && b.a !== b.b,
    *select(view, b) {
      for (const c of boundScales(view, [b.a, b.point], [b.a, b.b])) {
        if (!view.spend()) return;
        yield [c.claim];
      }
    },
  },
  hypotheses(_s, b, f) {
    const c = scale(f, [b.a, b.point], [b.a, b.b]);
    return c ? [c.claim] : null;
  },
  conclude: (_s, b, p) => result({ kind: 'division', point: b.point, a: b.a, b: b.b, t: scale(p, [b.a, b.point], [b.a, b.b])!.value }),
});
export const sectionScaleCompose = makeRule({
  id: 'section.scale-compose',
  theorem: {
    backwardFacts: ['directed-scale', 'equal-directed-segments'],
    *inverse(view) {
      const goal = view.goal;
      if (goal.kind !== 'directed-scale' || sameLine(goal.first, goal.second)) return;
      const facts = view.factsOfKinds?.('directed-scale', 'equal-directed-segments') ?? view.facts?.() ?? [];
      const seen = new Set<string>();
      // Each row rests on one checked relation, so a wake reads only the facts that are new.
      for (const claim of view.delta ? view.changedFacts!() : facts) {
        if (!view.spend()) return;
        if (claim.kind !== 'directed-scale' && claim.kind !== 'equal-directed-segments') continue;
        for (const via of [claim.first, claim.second]) {
          if (!view.spend()) return;
          if (sameLine(via, goal.first) || sameLine(via, goal.second)) continue;
          const before = directedScaleValue(claim, goal.first, via);
          const after = directedScaleValue(claim, via, goal.second);
          if (!before && !after) continue;
          const binding = { kind: 'section.scale-compose' as const, first: goal.first, via, second: goal.second };
          const key = stableKey(binding);
          if (seen.has(key)) continue;
          seen.add(key);
          yield {
            kind: 'row' as const,
            obligation: {
              binding,
              conditions: [],
              premises: before
                ? [
                    claim,
                    scale(facts, via, goal.second)?.claim ?? {
                      kind: 'directed-scale' as const,
                      first: via,
                      second: goal.second,
                      scale: radDiv(goal.scale, before!)!,
                    },
                  ]
                : [
                    scale(facts, goal.first, via)?.claim ?? {
                      kind: 'directed-scale' as const,
                      first: goal.first,
                      second: via,
                      scale: radDiv(goal.scale, after!)!,
                    },
                    claim,
                  ],
            },
          };
        }
      }
    },
    forwardFacts: true,
    reads: ['directed-scale', 'equal-directed-segments'],
    outputKinds: ['directed-scale'],
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    // Index the oriented pairs by their first line: a composition needs only the pairs that share the middle line, and a pair of
    // lines that one fact already relates gains nothing from a second route. A composition joins two facts: when the proposer
    // resumes, only those with a scale added since its last run are new, and only the new scales are charged.
    const lineKey = (ends: LineRef) => [...ends].sort().join('\0');
    const added = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    const byMiddle = new Map<string, { first: LineRef; second: LineRef; fresh: boolean }[]>(),
      related = new Set<string>();
    const all: { c: Scale; fresh: boolean }[] = [];
    for (const { claim: c, key } of view.facts) {
      if (c.kind !== 'directed-scale' && c.kind !== 'equal-directed-segments') continue;
      const fresh = !added || added.has(key);
      if (fresh && !view.spend()) return;
      all.push({ c, fresh });
      related.add(`${lineKey(c.first)}|${lineKey(c.second)}`);
      related.add(`${lineKey(c.second)}|${lineKey(c.first)}`);
    }
    for (const { c, fresh } of all)
      for (const [first, second] of [
        [c.first, c.second],
        [c.second, c.first],
      ] as const) {
        const group = byMiddle.get(lineKey(first)) ?? [];
        group.push({ first, second, fresh });
        byMiddle.set(lineKey(first), group);
      }
    for (const { c, fresh } of all)
      for (const [first, via] of [
        [c.first, c.second],
        [c.second, c.first],
      ] as const)
        for (const { second, fresh: partner } of byMiddle.get(lineKey(via)) ?? []) {
          if (!fresh && !partner) continue;
          if (sameLine(first, second) || related.has(`${lineKey(first)}|${lineKey(second)}`)) continue;
          if (!view.spend()) return;
          yield { kind: 'section.scale-compose', first, via, second };
        }
  },
  bound: {
    domain: (_view, b) => !sameLine(b.first, b.second),
    *select(view, b) {
      for (const c of boundScales(view, b.first, b.via))
        for (const d of boundScales(view, b.via, b.second)) {
          if (!view.spend()) return;
          if (factKey(c.claim) !== factKey(d.claim)) yield [c.claim, d.claim];
        }
    },
  },
  hypotheses(_s, b, f) {
    const c = scale(f, b.first, b.via),
      d = scale(f, b.via, b.second);
    return c && d && factKey(c.claim) !== factKey(d.claim) ? [c.claim, d.claim] : null;
  },
  conclude: (_s, b, p) => result(directed(b.first, b.second, radMul(scale(p, b.first, b.via)!.value, scale(p, b.via, b.second)!.value))),
});

const divisionTerms = (division: Division): readonly (readonly [string, Rad])[] => [
  [division.point, RAD_ONE],
  [division.a, radSub(division.t, RAD_ONE)],
  [division.b, radNeg(division.t)],
];

/** At most two affine equations on one carrier. Eliminate their point coefficients, not coordinates. */
function solveDivisions(s: ProofSnapshot, equations: readonly Division[], target: DivisionRef): Rad | null {
  if (equations.length < 1 || equations.length > 2 || !direction(s, [target.a, target.b])) return null;
  const ids = [...new Set(equations.flatMap((d) => [d.point, d.a, d.b]))].sort();
  if (ids.length > 4 || ![target.point, target.a, target.b].every((p) => ids.includes(p))) return null;
  if (equations.length === 2) {
    const shared = [equations[0].point, equations[0].a, equations[0].b].filter((p) =>
      [equations[1].point, equations[1].a, equations[1].b].includes(p),
    );
    // Each division certifies a nonzero base. Its typed share proves which shared
    // points are distinct, hence that the two equations have the same carrier.
    const separated = (p: string, q: string) =>
      equations.some((d) => {
        const parameters = new Map([
          [d.a, RAD_ZERO],
          [d.b, RAD_ONE],
          [d.point, d.t],
        ]);
        return parameters.has(p) && parameters.has(q) && !radEq(parameters.get(p)!, parameters.get(q)!);
      });
    if (new Set(shared).size < 2 || !shared.some((p, i) => shared.slice(i + 1).some((q) => separated(p, q)))) return null;
  }
  const vector = (terms: readonly (readonly [string, Rad])[]) =>
    ids.map((id) => terms.reduce((sum, [p, value]) => (p === id ? radAdd(sum, value) : sum), RAD_ZERO));
  const rows: { pivot: number; row: Rad[] }[] = [];
  const reduce = (input: Rad[]): Rad[] => {
    let output = input;
    for (const { pivot, row } of rows) output = output.map((v, i) => radSub(v, radMul(output[pivot], row[i])));
    return output;
  };
  for (const d of equations) {
    const row = reduce(vector(divisionTerms(d)));
    const pivot = row.findIndex((v) => !radIsZero(v));
    if (pivot < 0) return null; // No redundant equation masquerading as a second premise.
    const normalized = row.map((v) => radDiv(v, row[pivot]));
    if (normalized.some((v) => !v)) return null;
    rows.push({ pivot, row: normalized as Rad[] });
  }
  const constant = reduce(
    vector([
      [target.point, RAD_ONE],
      [target.a, radNeg(RAD_ONE)],
    ]),
  );
  const coefficient = reduce(
    vector([
      [target.a, RAD_ONE],
      [target.b, radNeg(RAD_ONE)],
    ]),
  );
  const pivot = coefficient.findIndex((v) => !radIsZero(v));
  if (pivot < 0) return null;
  const t = radDiv(radNeg(constant[pivot]), coefficient[pivot]);
  return t && constant.every((v, i) => radIsZero(radAdd(v, radMul(t, coefficient[i])))) ? t : null;
}
/** Reorienting a checked division does not create a new affine equation for discovery. */
function divisionEquationKey(division: Division): string {
  const coefficients = new Map<string, Rad>();
  for (const [point, value] of divisionTerms(division)) coefficients.set(point, radAdd(coefficients.get(point) ?? RAD_ZERO, value));
  const entries = [...coefficients].filter(([, value]) => !radIsZero(value)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (!entries.length) return factKey(division);
  const normalized = entries.map(([point, value]) => [point, radDiv(value, entries[0][1])] as const);
  return normalized.some(([, value]) => !value) ? factKey(division) : stableKey(normalized);
}

export const sectionDivisionSolve = makeRule({
  id: 'section.division-solve',
  backwardKinds: ['division'],
  // A requested division is composed from at most two held divisions that already contain its three points; the
  // bindings are a subset of those the forward enumeration proposes, and the original check decides each one.
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'division' || new Set([goal.point, goal.a, goal.b]).size !== 3) return;
    const target: DivisionRef = { point: goal.point, a: goal.a, b: goal.b };
    const wanted = new Set([goal.point, goal.a, goal.b]);
    const idsOf = (d: Division) => [d.point, d.a, d.b];
    // Only divisions that share at least two of the requested points can take part in a two-equation composition.
    const near = new Map<string, Division>();
    for (const claim of view.factsOfKind?.('division') ?? view.facts ?? []) {
      if (claim.kind !== 'division' || (claim.point === target.point && sameLine([claim.a, claim.b], [target.a, target.b]))) continue;
      if (idsOf(claim).filter((id) => wanted.has(id)).length < 2) continue;
      if (!view.spend()) return;
      const key = divisionEquationKey(claim);
      if (!near.has(key)) near.set(key, claim);
    }
    const held = [...near.values()];
    for (let i = 0; i < held.length; i++)
      for (let j = i; j < held.length; j++) {
        const pair = i === j ? [held[i]] : [held[i], held[j]];
        if (new Set(pair.flatMap(idsOf)).size > 4) continue;
        if (!view.spend()) return;
        const oriented = pair.map((d): Division => ({ kind: 'division', ...divisionRef(d), t: d.t }));
        const t = solveDivisions(view.snapshot, oriented, target);
        if (!t || !radEq(t, goal.t)) continue;
        yield {
          binding: {
            kind: 'section.division-solve',
            equations: pair.length === 1 ? [divisionRef(pair[0])] : [divisionRef(pair[0]), divisionRef(pair[1])],
            target,
          },
          premises: pair,
          conditions: [],
        };
      }
  },
  theorem: {
    forwardFacts: true,
    backwardFacts: ['division'],
    reads: ['division'],
    outputKinds: ['division'],
    // Every pair of equations solves for every target on its points: only the targets of an open division goal are offered.
    demandScoped: true,
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const demanded = view.demandedOutputs?.flatMap((goal) => (goal.kind === 'division' ? [goal] : []));
    const wanted = (point: string, a: string, b: string) =>
      !demanded || demanded.some((goal) => goal.point === point && sameLine([goal.a, goal.b], [a, b]));
    // The equations are the divisions with one representative per affine equation, in the order of the facts. A representative
    // is new when its fact was added since the last run; a pair of old representatives was offered before. Two equations on
    // different carriers (fewer than two shared points) or on more than four points have no solution and no binding.
    const added = view.changedFacts && new Set(view.changedFacts.map((entry) => entry.key));
    const equations = new Map<string, { division: Division; fresh: boolean }>();
    for (const { claim: division, key } of view.facts) {
      if (division.kind !== 'division') continue;
      const fresh = !added || added.has(key);
      if (fresh && !view.spend()) return;
      const equation = divisionEquationKey(division);
      if (!equations.has(equation)) equations.set(equation, { division, fresh });
    }
    const divisions = [...equations.values()];
    for (let i = 0; i < divisions.length; i++)
      for (let j = i; j < divisions.length; j++) {
        if (!divisions[i].fresh && !divisions[j].fresh) continue;
        const pair = i === j ? [divisions[i].division] : [divisions[i].division, divisions[j].division];
        const points = pair.map((d) => new Set([d.point, d.a, d.b]));
        if (new Set(points.flatMap((p) => [...p])).size > 4) continue;
        if (i !== j && [...points[0]].filter((p) => points[1].has(p)).length < 2) continue;
        const ids = [...new Set(pair.flatMap((d) => [d.point, d.a, d.b]))].sort();
        if (demanded && !demanded.some((goal) => [goal.point, goal.a, goal.b].every((id) => ids.includes(id)))) continue;
        if (!view.spend()) return;
        const equations: readonly [DivisionRef] | readonly [DivisionRef, DivisionRef] =
          i === j ? [divisionRef(pair[0])] : [divisionRef(pair[0]), divisionRef(pair[1])];
        for (const point of ids)
          for (const a of ids)
            for (const b of ids) {
              if (new Set([point, a, b]).size !== 3 || !wanted(point, a, b)) continue;
              if (!view.spend()) return;
              yield { kind: 'section.division-solve', equations, target: { point, a, b } };
            }
      }
  },
  bound: {
    domain(_view, b) {
      if (b.equations.length < 1 || b.equations.length > 2 || new Set([b.target.point, b.target.a, b.target.b]).size !== 3) return false;
      const ids = new Set(b.equations.flatMap((d) => [d.point, d.a, d.b]));
      return ids.size <= 4 && [b.target.point, b.target.a, b.target.b].every((id) => ids.has(id));
    },
    *select(view, b) {
      function* choose(at: number, actual: readonly Division[], oriented: readonly Division[]): Iterable<readonly Claim[]> {
        if (at === b.equations.length) {
          if (!view.spend()) return;
          if (
            new Set(actual.map(factKey)).size !== actual.length ||
            actual.some((c) => c.point === b.target.point && sameLine([c.a, c.b], [b.target.a, b.target.b]))
          )
            return;
          if (
            b.equations.every((ref, i) => factKey(division(actual, ref)!.claim) === factKey(actual[i])) &&
            solveDivisions(view.snapshot, oriented, b.target)
          )
            yield actual;
          return;
        }
        for (const d of boundDivisions(view, b.equations[at])) {
          if (!view.spend()) return;
          yield* choose(at + 1, [...actual, d.claim], [...oriented, { kind: 'division', ...b.equations[at], t: d.t }]);
        }
      }
      yield* choose(0, [], []);
    },
  },
  hypotheses(s, b, f) {
    if (b.equations.length < 1 || b.equations.length > 2) return null;
    const ds = b.equations.map((r) => division(f, r));
    if (ds.some((d) => !d)) return null;
    const originals = ds.map((d) => d!.claim);
    if (
      new Set(originals.map(factKey)).size !== originals.length ||
      originals.some((c) => c.point === b.target.point && sameLine([c.a, c.b], [b.target.a, b.target.b]))
    )
      return null;
    const oriented = b.equations.map((r, i): Division => ({ kind: 'division', ...r, t: ds[i]!.t }));
    return solveDivisions(s, oriented, b.target) ? originals : null;
  },
  conclude(s, b, p) {
    const ds = b.equations.map((r): Division => ({ kind: 'division', ...r, t: division(p, r)!.t }));
    const t = solveDivisions(s, ds, b.target);
    return t ? result({ kind: 'division', ...b.target, t }) : null;
  },
});
export const sectionParallelDivisionTransfer = makeRule({
  id: 'section.parallel-division-transfer',
  theorem: {
    forwardFacts: true,
    reads: ['division', 'equal-directed-segments'],
    outputKinds: ['equal-directed-segments', 'parallel-directions'],
  },
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    // One pass over the facts; divisions are then looked up by their carrier line.
    const equalities: Extract<Claim, { kind: 'equal-directed-segments' }>[] = [];
    const divisionsOnLine = new Map<string, Division[]>();
    for (const { claim } of view.facts) {
      if (claim.kind !== 'equal-directed-segments' && claim.kind !== 'division') continue;
      if (!view.spend()) return;
      if (claim.kind === 'equal-directed-segments') equalities.push(claim);
      if (claim.kind === 'division' && claim.a !== claim.b) {
        const key = [claim.a, claim.b].sort().join('\0');
        divisionsOnLine.set(key, [...(divisionsOnLine.get(key) ?? []), claim]);
      }
    }
    const onLine = (line: LineRef) => (line[0] === line[1] ? undefined : divisionsOnLine.get([...line].sort().join('\0'))) ?? [];
    for (const c of equalities)
      for (const [first, second] of [
        [c.first, c.second],
        [c.second, c.first],
      ] as const)
        for (const h of onLine(first)) {
          if (!view.spend()) return;
          for (const m of onLine(second)) {
            if (!view.spend()) return;
            yield {
              kind: 'section.parallel-division-transfer',
              a: first[0],
              b: first[1],
              p: second[0],
              q: second[1],
              h: h.point,
              m: m.point,
            };
          }
        }
  },
  bound: {
    domain: (view, b) => direction(view.snapshot, [b.a, b.p]) !== null,
    *select(view, b) {
      const equality = view.lookup({ kind: 'equal-directed-segments', first: [b.a, b.b], second: [b.p, b.q] });
      if (!equality) return;
      for (const h of boundDivisions(view, { point: b.h, a: b.a, b: b.b }))
        for (const m of boundDivisions(view, { point: b.m, a: b.p, b: b.q })) {
          if (!view.spend()) return;
          if (radEq(h.t, m.t) && !radEq(radAdd(h.t, h.t), RAD_ONE)) yield [equality, h.claim, m.claim];
        }
    },
  },
  hypotheses(s, b, f) {
    const h = division(f, { point: b.h, a: b.a, b: b.b }),
      m = division(f, { point: b.m, a: b.p, b: b.q });
    // The existing parallel.midpoint-transfer owns the midpoint case.
    return h && m && radEq(h.t, m.t) && !radEq(radAdd(h.t, h.t), RAD_ONE) && direction(s, [b.a, b.p])
      ? [{ kind: 'equal-directed-segments', first: [b.a, b.b], second: [b.p, b.q] }, h.claim, m.claim]
      : null;
  },
  conclude: (_s, b) => result({ kind: 'equal-directed-segments', first: [b.h, b.m], second: [b.a, b.p] }, parallel([b.h, b.m], [b.a, b.p])),
});
export const sectionScaleLength = makeRule({
  id: 'section.scale-length',
  theorem: {
    inverse: incrementalMeasures,
    backwardEarly: true,
    outputKinds: ['length-sq'],
    reads: ['directed-scale', 'equal-directed-segments', 'length-sq', 'division'],
    outputs: (binding) => {
      return [{ kind: 'length-sq', segment: binding.first }];
    },
    dependencies: (binding) => ({ points: [...binding.first, ...binding.second], planes: [] }),
  },
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 1,
  *bindings(view) {
    for (const c of scales(view))
      for (const [first, second] of [
        [c.first, c.second],
        [c.second, c.first],
      ] as const) {
        if (!view.spend()) return;
        yield { kind: 'section.scale-length', first, second };
      }
  },
  bound: {
    domain: () => true,
    *select(view, b) {
      for (const k of boundScales(view, b.first, b.second))
        for (const length of view.matching('length-sq', (c) => sameLine(c.segment, b.second) && radSign(c.value) > 0)) {
          if (!view.spend()) return;
          yield [k.claim, length];
        }
    },
  },
  hypotheses(_s, b, f) {
    const k = scale(f, b.first, b.second),
      l = findClaim(f, 'length-sq', (c) => sameLine(c.segment, b.second) && radSign(c.value) > 0);
    return k && l ? [k.claim, l] : null;
  },
  conclude(_s, b, p) {
    const l = p[1];
    return l.kind === 'length-sq'
      ? result({ kind: 'length-sq', segment: b.first, value: radMul(radSquare(scale(p, b.first, b.second)!.value), l.value) })
      : null;
  },
});
export const SECTION_RATIO_RULES = [
  sectionTriangleScale,
  sectionThales,
  sectionThalesConverse,
  sectionThalesNonparallel,
  sectionMidlineMedian,
  sectionDivisionScale,
  sectionScaleAsDivision,
  sectionScaleCompose,
  sectionDivisionSolve,
  sectionParallelDivisionTransfer,
  sectionScaleLength,
] as const;
