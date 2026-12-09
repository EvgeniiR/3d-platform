import { definitionOutputs, definitionPrerequisites, definitionWitnesses } from '../definitions/declarations';
import { figureFaces } from '../claim/sectionTruth';
/** Bounded section incidence theorems. Realizations reject errors; they never supply premises. */
import { auxiliaryDefinitionMatches, compare, factKey, stableKey } from '../claim/identity';
import { planeAnchors, planeDependencies, planeTriple } from '../claim/planes';
import type { Claim, Cycle, FigureSource, LineRef, Placement, ProofSnapshot, RuleBinding, RuleView, Triple } from '../claim/types';
import { RAD_ONE, radCmp, radIsZero, radSign } from '../../math/rad';
import {
  boundExistence,
  boundPremises,
  direction,
  existence,
  findClaim,
  makeRule,
  planeNormal,
  position,
  result,
  sameLine,
} from './pilotIncidence';
import { vCross, vIsZero } from '../../math/vec3';
import { validateFigureSource } from './figureSources';

type Of<K extends Claim['kind']> = Extract<Claim, { kind: K }>;
export function* sectionFacts<K extends Claim['kind']>(view: RuleView, kind: K): Iterable<Of<K>> {
  for (const { claim } of view.facts) {
    if (claim.kind !== kind) continue;
    if (!view.spend()) return;
    yield claim as Of<K>;
  }
}
export const sectionUnique = (claims: readonly Claim[]): Claim[] => [...new Map(claims.map((c) => [factKey(c), c])).values()];
const parallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'parallel-directions', first, second });
const nonparallel = (first: LineRef, second: LineRef): Claim => ({ kind: 'not-parallel-directions', first, second });
const contained = (line: LineRef, plane: string): Claim => ({ kind: 'line-in-plane', line, plane });
const member = (point: string, plane: string): Claim => ({ kind: 'in-plane', point, plane });
const inDirection = (line: LineRef, plane: string): Claim => ({ kind: 'direction-in-plane', line, plane });
const sides = (t: Triple): readonly LineRef[] => [
  [t[0], t[1]],
  [t[0], t[2]],
  [t[1], t[2]],
];

/** Native topology follows the revalidated semantic template, never a coordinate hull. */
export function sectionNativeFaces(figure: FigureSource): readonly Cycle[] {
  if (figure.kind === 'general-prism' || figure.kind === 'general-pyramid' || figure.kind === 'parallelogram-base')
    return figureFaces(figure);
  if (figure.kind === 'box' || figure.kind === 'regular-prism') {
    const b = figure.bottom,
      t = figure.top;
    return [b, t, ...b.map((a, i) => [a, b[(i + 1) % b.length], t[(i + 1) % b.length], t[i]])];
  }
  if (figure.kind === 'regular-pyramid')
    return [figure.base, ...figure.base.map((a, i) => [a, figure.base[(i + 1) % figure.base.length], figure.apex])];
  if (figure.kind === 'regular-octahedron')
    return figure.poles.flatMap((p) => figure.equator.map((a, i) => [a, figure.equator[(i + 1) % 4], p]));
  return figure.vertices.map((_p, i) => figure.vertices.filter((_q, j) => j !== i));
}
const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
const edgeOf = (edge: LineRef, face: Cycle) => face.some((p, i) => sameLine(edge, [p, face[(i + 1) % face.length]]));

export const sectionPlaneDefinition = makeRule({
  id: 'section.plane-definition',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    for (const plane of Object.keys(view.snapshot.planes).sort()) {
      if (!view.spend()) return;
      yield { kind: 'section.plane-definition', plane };
    }
  },
  hypotheses: (s, b, facts) => (planeNormal(s, b.plane) ? existence(s, planeDependencies(s, b.plane), facts) : null),
  bound: {
    domain: (v, b) => Boolean(planeNormal(v.snapshot, b.plane)),
    select: function* (v, b) {
      yield* boundExistence(v, planeDependencies(v.snapshot, b.plane));
    },
  },
  conclude(s, { plane }) {
    const record = s.planes[plane];
    if (!record) return null;
    const claims: Claim[] = planeAnchors(s, plane).map((p) => member(p, plane));
    if ('definition' in record) {
      const d = record.definition;
      if (d.form === 'parallel-line') claims.push(inDirection(d.line, plane), contained(d.points, plane));
      if (d.form === 'parallel-lines') claims.push(...d.lines.map((l) => inDirection(l, plane)));
      if (d.form === 'parallel-plane') {
        claims.push(...sides(d.reference).map((l) => inDirection(l, plane)));
        for (const ref of Object.keys(s.planes).sort()) {
          const t = planeTriple(s, ref);
          if (t && stableKey([...t].sort()) === stableKey([...d.reference].sort()))
            claims.push({ kind: 'parallel-plane-directions', first: plane, second: ref });
        }
      }
    }
    return result(...sectionUnique(claims));
  },
});
export const sectionNativeFace = makeRule({
  id: 'section.native-face',
  family: 'definition',
  chapter: 'polyhedra',
  cost: 0,
  *bindings(view) {
    const figure = view.snapshot.figure;
    if (!figure) return;
    // Only a plane whose triple lies on the face is a binding; a pair that cannot match is not charged.
    const planes = Object.keys(view.snapshot.planes).sort();
    for (const cycle of sectionNativeFaces(figure))
      for (const plane of planes) {
        const t = planeTriple(view.snapshot, plane);
        if (!t?.every((p) => cycle.includes(p))) continue;
        if (!view.spend()) return;
        yield { kind: 'section.native-face', cycle, plane };
      }
  },
  hypotheses(s, b) {
    const figure = validateFigureSource(s),
      t = planeTriple(s, b.plane);
    return figure &&
      t &&
      new Set(t).size === 3 &&
      t.every((p) => b.cycle.includes(p)) &&
      sectionNativeFaces(figure).some((c) => cycleKey(c) === cycleKey(b.cycle))
      ? []
      : null;
  },
  conclude: (_s, b) => result({ kind: 'convex-polygon', cycle: b.cycle }, ...b.cycle.map((p) => member(p, b.plane))),
});
/** Routine nondegeneracy checks retain construction existence, without searching for unrelated lengths or areas. */
export const incidenceNoncollinear = makeRule({
  id: 'incidence.noncollinear',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  print: 'inline',
  backwardKinds: ['noncollinear'],
  *backward(view) {
    const goal = view.goal;
    if (goal.kind !== 'noncollinear' || !view.spend()) return;
    const premises = goal.triangle.flatMap((point) => {
      const record = view.snapshot.points[point];
      return record?.origin === 'auxiliary' ? definitionWitnesses(point, record.definition).slice(0, 1) : [];
    });
    yield { binding: { kind: 'incidence.noncollinear', triangle: goal.triangle }, premises, conditions: [] };
  },
  theorem: {
    backwardEarly: true,
    outputKinds: ['noncollinear'],
    outputs: (binding) => [{ kind: 'noncollinear', triangle: binding.triangle }],
    dependencies: (binding) => ({ points: [...binding.triangle], planes: [] }),
  },
  *bindings(view) {
    for (const binding of view.requestedBindings ?? []) {
      if (!view.spend()) return;
      if (binding.kind === 'incidence.noncollinear') yield binding;
    }
  },
  hypotheses(snapshot, { triangle }, facts) {
    const first = direction(snapshot, [triangle[0], triangle[1]]),
      second = direction(snapshot, [triangle[0], triangle[2]]);
    return new Set(triangle).size === 3 && first && second && !vIsZero(vCross(first, second)) ? existence(snapshot, triangle, facts) : null;
  },
  conclude: (_snapshot, { triangle }) => result({ kind: 'noncollinear', triangle }),
});

export const sectionNoncollinear = makeRule({
  id: 'section.noncollinear',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    for (const { cycle } of sectionFacts(view, 'convex-polygon'))
      for (let i = 0; i < cycle.length; i++)
        for (let j = i + 1; j < cycle.length; j++)
          for (let k = j + 1; k < cycle.length; k++) {
            if (!view.spend()) return;
            yield { kind: 'section.noncollinear', cycle, triangle: [cycle[i], cycle[j], cycle[k]] };
          }
  },
  hypotheses: (_s, b) =>
    new Set(b.triangle).size === 3 && b.triangle.every((p) => b.cycle.includes(p)) ? [{ kind: 'convex-polygon', cycle: b.cycle }] : null,
  bound: {
    domain: (v, b) => {
      if (new Set(b.triangle).size !== 3) return false;
      const members = new Set<string>();
      for (const point of b.cycle) {
        if (!v.spend()) return false;
        members.add(point);
      }
      return b.triangle.every((point) => members.has(point));
    },
    select: function* (v, b) {
      const p = boundPremises(v, [{ kind: 'convex-polygon', cycle: b.cycle }]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: b.triangle }),
});
export const sectionNoncollinearArea = makeRule({
  id: 'section.noncollinear-area',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    for (const c of sectionFacts(view, 'triangle-area-sq')) yield { kind: 'section.noncollinear-area', triangle: c.triangle };
  },
  hypotheses(_s, b, facts) {
    const c = findClaim(
      facts,
      'triangle-area-sq',
      (c) => stableKey([...c.triangle].sort()) === stableKey([...b.triangle].sort()) && radSign(c.value) > 0,
    );
    return c ? [c] : null;
  },
  bound: {
    domain: (_v, b) => new Set(b.triangle).size === 3,
    select: function* (v, b) {
      for (const c of v.matching(
        'triangle-area-sq',
        (c) => stableKey([...c.triangle].sort()) === stableKey([...b.triangle].sort()) && radSign(c.value) > 0,
      ))
        yield [c];
    },
  },
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: b.triangle }),
});
type DirectionRelation = Extract<Claim, { kind: 'parallel-directions' | 'directed-scale' | 'equal-directed-segments' }>;
const noncollinearRelation = (claim: Claim): claim is DirectionRelation =>
  claim.kind === 'parallel-directions' ||
  claim.kind === 'equal-directed-segments' ||
  (claim.kind === 'directed-scale' && !radIsZero(claim.scale));
function* noncollinearRelations(view: RuleView): Iterable<DirectionRelation> {
  for (const { claim } of view.facts) {
    if (!view.spend()) return;
    if (noncollinearRelation(claim)) yield claim;
  }
}
/** A scale/equality premise itself certifies parallel direction, preserving its original producer. */
export const sectionNoncollinearTransfer = makeRule({
  id: 'section.noncollinear-transfer',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const { triangle: reference } of sectionFacts(view, 'noncollinear')) {
      for (let i = 0; i < 3; i++) {
        const r: Triple = [reference[i], reference[(i + 1) % 3], reference[(i + 2) % 3]];
        for (const p of noncollinearRelations(view))
          for (const [first, ref] of [
            [p.first, p.second],
            [p.second, p.first],
          ] as const) {
            if (!view.spend()) return;
            if (!sameLine(ref, [r[0], r[1]])) continue;
            for (const q of noncollinearRelations(view))
              for (const [second, ref2] of [
                [q.first, q.second],
                [q.second, q.first],
              ] as const) {
                if (!view.spend()) return;
                if (!sameLine(ref2, [r[0], r[2]])) continue;
                for (const common of first)
                  if (second.includes(common))
                    yield {
                      kind: 'section.noncollinear-transfer',
                      triangle: [common, first.find((p) => p !== common)!, second.find((p) => p !== common)!],
                      reference: r,
                    };
              }
          }
      }
    }
  },
  hypotheses(_s, b, facts) {
    if (new Set(b.triangle).size !== 3) return null;
    const corresponding = (at: 1 | 2) =>
      facts.find(
        (c) =>
          noncollinearRelation(c) &&
          ((sameLine(c.first, [b.triangle[0], b.triangle[at]]) && sameLine(c.second, [b.reference[0], b.reference[at]])) ||
            (sameLine(c.second, [b.triangle[0], b.triangle[at]]) && sameLine(c.first, [b.reference[0], b.reference[at]]))),
      );
    const first = corresponding(1),
      second = corresponding(2);
    return first && second ? [{ kind: 'noncollinear', triangle: b.reference }, first, second] : null;
  },
  bound: {
    domain: (_v, b) => new Set(b.triangle).size === 3 && new Set(b.reference).size === 3,
    select: function* (v, b) {
      const c = boundPremises(v, [{ kind: 'noncollinear', triangle: b.reference }]);
      if (!c) return;
      const matching = function* (at: 1 | 2): Iterable<DirectionRelation> {
        const corresponds = (claim: DirectionRelation) =>
          (sameLine(claim.first, [b.triangle[0], b.triangle[at]]) && sameLine(claim.second, [b.reference[0], b.reference[at]])) ||
          (sameLine(claim.second, [b.triangle[0], b.triangle[at]]) && sameLine(claim.first, [b.reference[0], b.reference[at]]));
        yield* v.matching('parallel-directions', corresponds);
        yield* v.matching('equal-directed-segments', corresponds);
        yield* v.matching('directed-scale', (claim) => !radIsZero(claim.scale) && corresponds(claim));
      };
      for (const first of matching(1)) {
        if (!v.spend()) return;
        for (const second of matching(2)) {
          if (!v.spend()) return;
          yield [c[0], first, second];
        }
      }
    },
  },
  conclude: (_s, b) => result({ kind: 'noncollinear', triangle: b.triangle }),
});
export const sectionNonparallel = makeRule({
  id: 'section.nonparallel',
  family: 'planimetry',
  chapter: 'planimetry',
  cost: 0,
  *bindings(view) {
    for (const { triangle } of sectionFacts(view, 'noncollinear')) {
      const edges = sides(triangle);
      for (let i = 0; i < 3; i++)
        for (let j = i + 1; j < 3; j++) {
          if (!view.spend()) return;
          yield { kind: 'section.nonparallel', first: edges[i], second: edges[j], triangle };
        }
    }
  },
  hypotheses: (_s, b) =>
    !sameLine(b.first, b.second) && [b.first, b.second].every((l) => l[0] !== l[1] && l.every((p) => b.triangle.includes(p)))
      ? [{ kind: 'noncollinear', triangle: b.triangle }]
      : null,
  bound: {
    domain: (_v, b) =>
      b.first[0] !== b.first[1] &&
      b.second[0] !== b.second[1] &&
      !sameLine(b.first, b.second) &&
      b.first.every((p) => b.triangle.includes(p)) &&
      b.second.every((p) => b.triangle.includes(p)),
    select: function* (v, b) {
      const p = boundPremises(v, [{ kind: 'noncollinear', triangle: b.triangle }]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(nonparallel(b.first, b.second)),
});
export const sectionDirectionContained = makeRule({
  id: 'section.direction-contained',
  family: 'definition',
  chapter: 'parallelism',
  cost: 0,
  *bindings(view) {
    for (const c of sectionFacts(view, 'line-in-plane')) yield { kind: 'section.direction-contained', line: c.line, plane: c.plane };
  },
  hypotheses: (_s, b) => [contained(b.line, b.plane)],
  bound: {
    domain: (_v, _b) => true,
    select: function* (v, b) {
      const p = boundPremises(v, [contained(b.line, b.plane)]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(inDirection(b.line, b.plane)),
});
export const sectionDirectionTransfer = makeRule({
  id: 'section.direction-transfer',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const c of sectionFacts(view, 'direction-in-plane'))
      for (const p of sectionFacts(view, 'parallel-directions'))
        for (const [line, reference] of [
          [p.first, p.second],
          [p.second, p.first],
        ] as const) {
          if (!view.spend()) return;
          if (sameLine(reference, c.line)) yield { kind: 'section.direction-transfer', line, reference, plane: c.plane };
        }
  },
  hypotheses: (_s, b) => [parallel(b.line, b.reference), inDirection(b.reference, b.plane)],
  bound: {
    domain: (_v, _b) => true,
    select: function* (v, b) {
      const p = boundPremises(v, [parallel(b.line, b.reference), inDirection(b.reference, b.plane)]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(inDirection(b.line, b.plane)),
});
export const sectionPlaneDirectionTransfer = makeRule({
  id: 'section.plane-direction-transfer',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const c of sectionFacts(view, 'direction-in-plane'))
      for (const p of sectionFacts(view, 'parallel-plane-directions'))
        for (const [first, second] of [
          [p.first, p.second],
          [p.second, p.first],
        ] as const) {
          if (!view.spend()) return;
          if (c.plane === first) yield { kind: 'section.plane-direction-transfer', line: c.line, first, second };
        }
  },
  hypotheses: (_s, b) => [{ kind: 'parallel-plane-directions', first: b.first, second: b.second }, inDirection(b.line, b.first)],
  bound: {
    domain: (_v, _b) => true,
    select: function* (v, b) {
      const p = boundPremises(v, [{ kind: 'parallel-plane-directions', first: b.first, second: b.second }, inDirection(b.line, b.first)]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(inDirection(b.line, b.second)),
});
export const sectionNonparallelTransfer = makeRule({
  id: 'section.nonparallel-transfer',
  family: 'planimetry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const c of sectionFacts(view, 'not-parallel-directions'))
      for (const p of sectionFacts(view, 'parallel-directions'))
        for (const [first, referenceFirst] of [
          [p.first, p.second],
          [p.second, p.first],
        ] as const) {
          if (!view.spend()) return;
          if (!sameLine(referenceFirst, c.first)) continue;
          for (const q of sectionFacts(view, 'parallel-directions'))
            for (const [second, referenceSecond] of [
              [q.first, q.second],
              [q.second, q.first],
            ] as const) {
              if (!view.spend()) return;
              if (sameLine(referenceSecond, c.second))
                yield { kind: 'section.nonparallel-transfer', first, second, referenceFirst, referenceSecond };
            }
        }
  },
  hypotheses: (_s, b) => [
    nonparallel(b.referenceFirst, b.referenceSecond),
    parallel(b.first, b.referenceFirst),
    parallel(b.second, b.referenceSecond),
  ],
  bound: {
    domain: (_v, b) => [b.first, b.second, b.referenceFirst, b.referenceSecond].every((l) => sameLine(l, l)),
    select: function* (v, b) {
      const p = boundPremises(v, [
        nonparallel(b.referenceFirst, b.referenceSecond),
        parallel(b.first, b.referenceFirst),
        parallel(b.second, b.referenceSecond),
      ]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(nonparallel(b.first, b.second)),
});
export const constructionLineIntersection = makeRule({
  id: 'construction.line-intersection',
  family: 'construction',
  chapter: 'parallelism',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [point, r] of Object.entries(view.snapshot.points)) {
      if (!view.spend()) return;
      if (r.origin !== 'auxiliary' || r.definition.kind !== 'line-intersection') continue;
      for (const plane of Object.keys(view.snapshot.planes).sort()) {
        if (!view.spend()) return;
        yield { kind: 'construction.line-intersection', point, first: r.definition.first, second: r.definition.second, plane };
      }
    }
  },
  hypotheses(s, b) {
    const d = { kind: 'line-intersection', first: b.first, second: b.second } as const;
    return s.points[b.point]?.origin === 'auxiliary' &&
      s.points[b.point].definition.kind === 'line-intersection' &&
      auxiliaryDefinitionMatches(b.point, s.points[b.point].definition, d) &&
      position(s, b.point)
      ? definitionPrerequisites(d, b.plane)
      : null;
  },
  bound: {
    domain: (v, b) => {
      const r = v.snapshot.points[b.point],
        d = { kind: 'line-intersection', first: b.first, second: b.second } as const;
      return Boolean(
        r?.origin === 'auxiliary' &&
        r.definition.kind === 'line-intersection' &&
        auxiliaryDefinitionMatches(b.point, r.definition, d) &&
        position(v.snapshot, b.point) &&
        planeNormal(v.snapshot, b.plane),
      );
    },
    select: function* (v, b) {
      const p = boundPremises(v, definitionPrerequisites({ kind: 'line-intersection', first: b.first, second: b.second }, b.plane));
      if (p) yield p;
    },
  },
  conclude: (_s, b) => ({
    introduces: [b.point],
    outputs: definitionOutputs(b.point, { kind: 'line-intersection', first: b.first, second: b.second }, b.plane),
  }),
});
export const constructionParallelIntersection = makeRule({
  id: 'construction.parallel-intersection',
  family: 'construction',
  chapter: 'parallelism',
  cost: 0,
  print: 'step',
  *bindings(view) {
    for (const [point, r] of Object.entries(view.snapshot.points)) {
      if (!view.spend()) return;
      const d = r.definition;
      if (r.origin !== 'auxiliary' || d.kind !== 'parallel-intersection') continue;
      for (const plane of Object.keys(view.snapshot.planes).sort()) {
        if (!view.spend()) return;
        yield { kind: 'construction.parallel-intersection', point, through: d.through, direction: d.direction, carrier: d.carrier, plane };
      }
    }
  },
  hypotheses(s, b) {
    const d = { kind: 'parallel-intersection', through: b.through, direction: b.direction, carrier: b.carrier } as const;
    return s.points[b.point]?.origin === 'auxiliary' &&
      s.points[b.point].definition.kind === 'parallel-intersection' &&
      auxiliaryDefinitionMatches(b.point, s.points[b.point].definition, d) &&
      direction(s, [b.through, b.point])
      ? definitionPrerequisites(d, b.plane)
      : null;
  },
  bound: {
    domain: (v, b) => {
      const r = v.snapshot.points[b.point],
        d = { kind: 'parallel-intersection', through: b.through, direction: b.direction, carrier: b.carrier } as const;
      return Boolean(
        r?.origin === 'auxiliary' &&
        r.definition.kind === 'parallel-intersection' &&
        auxiliaryDefinitionMatches(b.point, r.definition, d) &&
        direction(v.snapshot, [b.through, b.point]) &&
        planeNormal(v.snapshot, b.plane),
      );
    },
    select: function* (v, b) {
      const p = boundPremises(
        v,
        definitionPrerequisites({ kind: 'parallel-intersection', through: b.through, direction: b.direction, carrier: b.carrier }, b.plane),
      );
      if (p) yield p;
    },
  },
  conclude: (_s, b) => ({
    introduces: [b.point],
    outputs: definitionOutputs(
      b.point,
      { kind: 'parallel-intersection', through: b.through, direction: b.direction, carrier: b.carrier },
      b.plane,
    ),
  }),
});
export const sectionParallelMembership = makeRule({
  id: 'section.parallel-membership',
  family: 'stereometry',
  chapter: 'parallelism',
  cost: 1,
  *bindings(view) {
    for (const c of sectionFacts(view, 'direction-in-plane'))
      for (const p of sectionFacts(view, 'parallel-directions'))
        for (const [l, d] of [
          [p.first, p.second],
          [p.second, p.first],
        ] as const) {
          if (!view.spend()) return;
          if (!sameLine(d, c.line)) continue;
          for (const [through, point] of [l, [l[1], l[0]]] as const)
            yield { kind: 'section.parallel-membership', point, through, direction: d, plane: c.plane };
        }
  },
  hypotheses: (_s, b) => [member(b.through, b.plane), parallel([b.through, b.point], b.direction), inDirection(b.direction, b.plane)],
  bound: {
    domain: (_v, b) => b.through !== b.point && sameLine([b.through, b.point], [b.through, b.point]) && sameLine(b.direction, b.direction),
    select: function* (v, b) {
      const p = boundPremises(v, [
        member(b.through, b.plane),
        parallel([b.through, b.point], b.direction),
        inDirection(b.direction, b.plane),
      ]);
      if (p) yield p;
    },
  },
  conclude: (_s, b) => result(member(b.point, b.plane), contained([b.through, b.point], b.plane)),
});

/** Two nonzero segments with every endpoint proved on one carrier have parallel directions. */
export const sectionCollinearDirections = makeRule({
  bound: {
    domain: (v, b) => [b.first, b.second, b.carrier].every((l) => !!direction(v.snapshot, l)),
    select: function* (v, b) {
      const p = boundPremises(
        v,
        [...new Set([...b.first, ...b.second])].map((point) => ({ kind: 'on-line', point, line: b.carrier })),
      );
      if (p) yield p;
    },
  },
  id: 'section.collinear-directions',
  family: 'definition',
  chapter: 'foundations',
  cost: 0,
  *bindings(view) {
    const groups = new Map<string, { carrier: LineRef; points: Set<string> }>();
    for (const c of sectionFacts(view, 'on-line')) {
      const key = stableKey([...c.line].sort());
      const group = groups.get(key) ?? { carrier: c.line, points: new Set<string>() };
      group.points.add(c.point);
      groups.set(key, group);
    }
    // Only requested carriers and subsegments of retained incidence witnesses.
    // A recipe may request PE explicitly; do not enumerate all pairs of known points.
    for (const { carrier, points } of groups.values()) {
      const lines = new Map<string, LineRef>();
      for (const l of [carrier, ...(view.requestedLines ?? [])]) {
        if (!view.spend()) return;
        if (l[0] !== l[1] && l.every((p) => points.has(p))) lines.set(stableKey([...l].sort()), l);
      }
      for (const point of points)
        for (const endpoint of carrier) {
          if (!view.spend()) return;
          if (point !== endpoint && points.has(endpoint)) {
            const l: LineRef = [point, endpoint];
            lines.set(stableKey([...l].sort()), l);
          }
        }
      const ordered = [...lines].sort(([a], [b]) => compare(a, b)).map(([, l]) => l);
      for (let i = 0; i < ordered.length; i++)
        for (let j = i; j < ordered.length; j++) {
          if (!view.spend()) return;
          yield { kind: 'section.collinear-directions', first: ordered[i], second: ordered[j], carrier };
        }
    }
  },
  hypotheses(s, b) {
    return [b.first, b.second, b.carrier].every((l) => direction(s, l))
      ? [...new Set([...b.first, ...b.second])].map((point): Claim => ({ kind: 'on-line', point, line: b.carrier }))
      : null;
  },
  conclude: (_s, b) => result(parallel(b.first, b.second)),
});

type Boundary = Extract<RuleBinding, { kind: 'section.boundary' }>;
/** A full native edge belongs to both incident faces, represented by the first native face. */
function nativeEdgeFace(native: readonly Cycle[], edge: LineRef): Cycle | undefined {
  const incident = native.filter((face) => edgeOf(edge, face));
  return incident.length === 2 ? incident[0] : undefined;
}

/** Every touched face contributes its complete chord, including both copies of a native edge. */
function boundaryPremises(s: ProofSnapshot, b: Boundary, facts: readonly Claim[]): Claim[] | null {
  const figure = validateFigureSource(s),
    n = b.cycle.length;
  if (!figure || n < 3 || n > 40 || new Set(b.cycle).size !== n || b.placements.length !== n || b.faces.length !== n) return null;
  const native = sectionNativeFaces(figure),
    vertices = new Set(native.flat());
  if (new Set(b.faces.map(cycleKey)).size !== n || !b.faces.every((f) => native.some((g) => cycleKey(f) === cycleKey(g)))) return null;
  const placements = new Map(b.placements.map((p) => [p.point, p]));
  if (placements.size !== n || b.cycle.some((p) => !placements.has(p))) return null;
  const claims: Claim[] = b.cycle.map((p) => member(p, b.plane));
  const endpoints = new Map<string, string>();
  for (const p of b.cycle) {
    const { edge } = placements.get(p)!;
    if (!native.some((f) => edgeOf(edge, f))) return null;
    if (vertices.has(p)) {
      if (!edge.includes(p)) return null;
    } else {
      const division = findClaim(facts, 'division', (c) => c.point === p && sameLine([c.a, c.b], edge));
      // A replayed directed share identifies an endpoint role without replacing the authored point identity.
      if (!division || radSign(division.t) < 0 || radCmp(division.t, RAD_ONE) > 0) return null;
      if (radIsZero(division.t)) endpoints.set(p, division.a);
      else if (radCmp(division.t, RAD_ONE) === 0) endpoints.set(p, division.b);
      claims.push(division);
      if (s.section?.goalCorners.some((goal) => goal.point === p && sameLine(goal.edge, edge)))
        claims.push({ kind: 'on-line', point: p, line: edge });
    }
  }
  const nativePoint = (p: string) => endpoints.get(p) ?? p;
  if (new Set(b.cycle.map(nativePoint)).size !== n) return null;
  const onFace = (p: string, f: Cycle) => (vertices.has(nativePoint(p)) ? f.includes(nativePoint(p)) : edgeOf(placements.get(p)!.edge, f));
  const onEdge = (p: string, e: LineRef) =>
    vertices.has(nativePoint(p)) ? e.includes(nativePoint(p)) : sameLine(placements.get(p)!.edge, e);
  // A plane through a complete native face meets the convex body in that face.
  // Its coplanar face contributes a polygon, while adjacent faces contribute the
  // complete edges; it is not a transverse collection of two-point chords.
  const nativeCycle = b.cycle.map(nativePoint);
  if (native.some((face) => cycleKey(face) === cycleKey(nativeCycle))) {
    if (
      !nativeCycle.every((point) => vertices.has(point)) ||
      !b.faces.every((face, i) => edgeOf([nativeCycle[i], nativeCycle[(i + 1) % n]], face))
    )
      return null;
    return [
      ...claims,
      { kind: 'convex-polygon', cycle: nativeCycle },
      { kind: 'noncollinear', triangle: [b.cycle[0], b.cycle[1], b.cycle[2]] },
    ];
  }
  for (let i = 0; i < n; i++) {
    const a = b.cycle[i],
      c = b.cycle[(i + 1) % n],
      f = b.faces[i];
    if (!onFace(a, f) || !onFace(c, f)) return null;
    // Distinct boundary edges/vertices make the segment the whole chord of a convex face.
    const coincident = f.find((v, j) => {
      const e: LineRef = [v, f[(j + 1) % f.length]];
      return onEdge(a, e) && onEdge(c, e);
    });
    if (coincident !== undefined) {
      // The whole edge requires its two native endpoint roles, backed above by original division premises.
      const canonical = nativeEdgeFace(native, [nativePoint(a), nativePoint(c)]);
      if (!vertices.has(nativePoint(a)) || !vertices.has(nativePoint(c)) || !canonical || cycleKey(f) !== cycleKey(canonical)) return null;
    }
  }
  for (const f of native) {
    const touched = b.cycle.filter((p) => onFace(p, f));
    if (touched.length > 2) return null;
    if (
      touched.length === 2 &&
      !b.faces.some((g, i) => {
        const edge: LineRef = [b.cycle[i], b.cycle[(i + 1) % n]],
          nativeEdge: LineRef = [nativePoint(edge[0]), nativePoint(edge[1])];
        return (
          sameLine(edge, [touched[0], touched[1]]) &&
          (cycleKey(g) === cycleKey(f) || (edgeOf(nativeEdge, f) && !!nativeEdgeFace(native, nativeEdge)))
        );
      })
    )
      return null;
  }
  claims.push({ kind: 'noncollinear', triangle: [b.cycle[0], b.cycle[1], b.cycle[2]] });
  return claims;
}
export const sectionBoundary = makeRule({
  id: 'section.boundary',
  bound: {
    domain: (_view, binding) =>
      binding.cycle.length >= 3 &&
      binding.cycle.length <= 40 &&
      new Set(binding.cycle).size === binding.cycle.length &&
      binding.placements.length === binding.cycle.length &&
      binding.faces.length === binding.cycle.length,
    *select(view, binding) {
      // One pass over the facts serves every placement; the divisions keep the placement order of the premises.
      const byPlacement = binding.placements.map(() => [] as Claim[]);
      for (const _placement of binding.placements) if (!view.spend()) return;
      for (const claim of view.matching('division', (claim) =>
        binding.placements.some((placement) => claim.point === placement.point && sameLine([claim.a, claim.b], placement.edge)),
      ))
        binding.placements.forEach((placement, at) => {
          if (claim.point === placement.point && sameLine([claim.a, claim.b], placement.edge)) byPlacement[at].push(claim);
        });
      const divisions = byPlacement.flat();
      const required = boundaryPremises(view.snapshot, binding, divisions);
      const premises = required && boundPremises(view, required);
      if (premises) yield premises;
    },
  },
  family: 'stereometry',
  chapter: 'polyhedra',
  cost: 1,
  print: 'step',
  *bindings(view) {
    const request = view.snapshot.section,
      figure = view.snapshot.figure;
    if (!request || !figure) return;
    const native = sectionNativeFaces(figure),
      vertices = new Set(native.flat());
    const placements: Placement[] = [];
    for (const c of sectionFacts(view, 'in-plane')) {
      if (c.plane !== request.plane || placements.some((p) => p.point === c.point)) continue;
      const declared = request.goalCorners.find((p) => p.point === c.point);
      if (declared) placements.push(declared);
      else if (vertices.has(c.point)) {
        const f = native.find((f) => f.includes(c.point))!,
          i = f.indexOf(c.point);
        placements.push({ point: c.point, edge: [c.point, f[(i + 1) % f.length]] });
      }
    }
    // Also retain authored edge divisions; declarations are hints, not certificates.
    for (const c of sectionFacts(view, 'division')) {
      if (placements.some((p) => p.point === c.point)) continue;
      if (native.some((f) => edgeOf([c.a, c.b], f))) placements.push({ point: c.point, edge: [c.a, c.b] });
    }
    const members = new Set([...sectionFacts(view, 'in-plane')].filter((c) => c.plane === request.plane).map((c) => c.point));
    const active = placements.filter((p) => members.has(p.point));
    if (active.length < 3 || active.length > 40) return;
    const supporting = native.find((face) => face.length === active.length && active.every((p) => face.includes(p.point)));
    if (supporting) {
      const faces = supporting.map((point, i) =>
        native.find((face) => face !== supporting && edgeOf([point, supporting[(i + 1) % supporting.length]], face))!,
      );
      if (faces.every(Boolean)) yield { kind: 'section.boundary', plane: request.plane, cycle: supporting, placements: active, faces };
      return;
    }
    const chords: { a: string; b: string; face: Cycle }[] = [];
    for (const face of native) {
      if (!view.spend()) return;
      const touched = active.filter((p) => (vertices.has(p.point) ? face.includes(p.point) : edgeOf(p.edge, face)));
      if (touched.length > 2) return;
      if (touched.length === 2) {
        const [a, b] = touched.map((p) => p.point),
          duplicate = chords.find((c) => sameLine([c.a, c.b], [a, b]));
        if (duplicate) {
          const canonical = nativeEdgeFace(native, [a, b]);
          if (!canonical || cycleKey(duplicate.face) !== cycleKey(canonical)) return;
        } else chords.push({ a, b, face });
      }
    }
    const cycle: string[] = [],
      faces: Cycle[] = [];
    let current = active.map((p) => p.point).sort()[0],
      previous: string | undefined;
    while (cycle.length < active.length) {
      if (!view.spend()) return;
      if (cycle.includes(current)) return;
      cycle.push(current);
      const incident = chords.filter((c) => c.a === current || c.b === current);
      if (incident.length !== 2) return;
      const next = incident.find((c) => (c.a === current ? c.b : c.a) !== previous)!;
      faces.push(next.face);
      previous = current;
      current = next.a === current ? next.b : next.a;
    }
    if (current === cycle[0]) yield { kind: 'section.boundary', plane: request.plane, cycle, placements: active, faces };
  },
  hypotheses: boundaryPremises,
  conclude: (_s, b, premises) => {
    const convex: Claim = { kind: 'convex-polygon', cycle: b.cycle };
    const boundary: Claim = { kind: 'section-boundary', plane: b.plane, cycle: b.cycle };
    return premises.some((claim) => factKey(claim) === factKey(convex)) ? result(boundary) : result(boundary, convex);
  },
});

export const SECTION_INCIDENCE_RULES = [
  sectionPlaneDefinition,
  sectionNativeFace,
  sectionNoncollinear,
  incidenceNoncollinear,
  sectionNoncollinearArea,
  sectionNoncollinearTransfer,
  sectionNonparallel,
  sectionDirectionContained,
  sectionDirectionTransfer,
  sectionPlaneDirectionTransfer,
  sectionNonparallelTransfer,
  constructionLineIntersection,
  constructionParallelIntersection,
  sectionParallelMembership,
  sectionCollinearDirections,
  sectionBoundary,
] as const;
