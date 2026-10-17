import { planeTriple } from '../claim/planes';
import { footOnLine } from '../../geometry/section';
import { RAD_ONE, radDiv, radEq, radFromRat, radIsZero } from '../../math/rad';
import { rat } from '../../math/rational';
import { vCross, vDot, vEq, vIsZero, vSub } from '../../math/vec3';
import { auxiliaryId, compare, factKey, stableKey } from '../claim/identity';
import { resolvePoint, resolvePlane } from '../claim/truth';
import type { Claim, FigureSource, LineRef, PointDefinition, ProofSnapshot, Square, Triple } from '../claim/types';
import type { AnglePlanRecipe, AngleStrategyInput, ClaimDemand } from './types';
import { AngleMetricSpine } from './metricDemands';
import { readsByTangent } from '../rules/angleMetric';

const length = (segment: LineRef): ClaimDemand => ({ kind: 'length-sq', segment });
const on = (point: string, line: LineRef): ClaimDemand => ({ kind: 'on-line', point, line });
const inside = (point: string, plane: string): ClaimDemand => ({ kind: 'in-plane', point, plane });
const ortho = (first: LineRef, second: LineRef): ClaimDemand => ({ kind: 'orthogonal-directions', first, second });
const pair = (a: string, b: string): LineRef => [a, b].sort(compare) as unknown as LineRef;
const samePair = (a: LineRef, b: LineRef) => stableKey(pair(...a)) === stableKey(pair(...b));
const HALF = radFromRat(rat(1, 2));

/** A plane witness comes from its definition, a native face, or admitted affine ancestry. */
function membership(snapshot: ProofSnapshot, point: string, plane: string, active = new Set<string>()): boolean {
  const triple = planeTriple(snapshot, plane);
  if (!triple || active.has(point)) return false;
  if (triple.includes(point)) return true;
  const figure = snapshot.figure;
  const faces: readonly (readonly string[])[] = !figure
    ? []
    : figure.kind === 'box' || figure.kind === 'regular-prism'
      ? [
          figure.bottom,
          figure.top,
          ...figure.bottom.map((p, i) => [
            p,
            figure.bottom[(i + 1) % figure.bottom.length],
            figure.top[(i + 1) % figure.bottom.length],
            figure.top[i],
          ]),
        ]
      : figure.kind === 'regular-pyramid'
        ? [figure.base]
        : figure.kind === 'regular-octahedron'
          ? [figure.equator]
          : [];
  if (faces.some((face) => face.includes(point) && triple.every((p) => face.includes(p)))) return true;
  const d = snapshot.points[point]?.definition;
  if (!d || (d.kind !== 'midpoint' && d.kind !== 'division')) return false;
  const next = new Set([...active, point]);
  const t = d.kind === 'midpoint' ? HALF : d.t;
  return radIsZero(t)
    ? membership(snapshot, d.a, plane, next)
    : radEq(t, RAD_ONE)
      ? membership(snapshot, d.b, plane, next)
      : membership(snapshot, d.a, plane, next) && membership(snapshot, d.b, plane, next);
}
function offEdge(snapshot: ProofSnapshot, point: string, edge: LineRef): boolean {
  const p = resolvePoint(snapshot, point),
    a = resolvePoint(snapshot, edge[0]),
    b = resolvePoint(snapshot, edge[1]);
  return !!p && !!a && !!b && !vIsZero(vCross(vSub(p, a), vSub(b, a)));
}
interface SectionQuestion {
  readonly edge: LineRef;
  readonly first: string;
  readonly second: string;
  readonly planes?: readonly [string, string];
}
function sectionQuestion(input: AngleStrategyInput): SectionQuestion | null {
  const { question, base } = input;
  if (question.kind === 'dihedral-edge')
    return { edge: pair(...question.target.edge), first: question.target.first, second: question.target.second };
  if (question.kind !== 'angle-planes') return null;
  const { first, second } = question.target,
    firstPlane = resolvePlane(base, first),
    secondPlane = resolvePlane(base, second);
  if (!firstPlane || !secondPlane || vIsZero(vCross(firstPlane.normal, secondPlane.normal))) return null;
  const common = Object.keys(base.points)
    .sort(compare)
    .filter((point) => membership(base, point, first) && membership(base, point, second));
  // Only independently admitted common points may name the intersection. No coordinate intersection is admitted.
  for (let i = 0; i < common.length; i++)
    for (let j = i + 1; j < common.length; j++) {
      const edge = pair(common[i], common[j]);
      const a = resolvePoint(base, edge[0]),
        b = resolvePoint(base, edge[1]);
      if (!a || !b || vEq(a, b)) continue;
      const firstSide = [...(planeTriple(base, first) ?? [])].sort(compare).find((p) => offEdge(base, p, edge));
      const secondSide = [...(planeTriple(base, second) ?? [])].sort(compare).find((p) => offEdge(base, p, edge));
      if (firstSide && secondSide) return { edge, first: firstSide, second: secondSide, planes: [first, second] };
    }
  return null;
}

/** Choose a semantic endpoint or midpoint before a new foot; coordinates only select a candidate. */
function footDefinition(base: ProofSnapshot, point: string, edge: LineRef): string | PointDefinition | null {
  const p = resolvePoint(base, point),
    a = resolvePoint(base, edge[0]),
    b = resolvePoint(base, edge[1]);
  if (!p || !a || !b) return null;
  const foot = footOnLine(p, a, b);
  if (!foot || vEq(foot, p)) return null;
  if (vEq(foot, a)) return edge[0];
  if (vEq(foot, b)) return edge[1];
  const definition: PointDefinition = { kind: 'midpoint', a: edge[0], b: edge[1] };
  const candidate = auxiliaryId(definition),
    snapshot = { ...base, points: { ...base.points, [candidate]: { origin: 'auxiliary' as const, definition } } };
  const midpoint = resolvePoint(snapshot, candidate);
  if (midpoint && vEq(foot, midpoint)) {
    const existing = Object.keys(base.points)
      .sort(compare)
      .find((id) => {
        const d = base.points[id].definition;
        return (d.kind === 'midpoint' || (d.kind === 'division' && radEq(d.t, HALF))) && samePair([d.a, d.b], edge);
      });
    return existing ?? definition;
  }
  return { kind: 'foot-line', point, line: edge };
}

function prepareFoot(spine: AngleMetricSpine, side: string, edge: LineRef, selected: string | PointDefinition): string | null {
  const foot = typeof selected === 'string' ? selected : spine.addAux(selected, 'H');
  if (!spine.construct(foot) || !spine.ensureLength(...edge) || !edge.every((point) => spine.ensureLength(side, point))) return null;
  if (edge.includes(foot)) {
    const other = edge.find((point) => point !== foot)!;
    if (!spine.orthogonal([foot, side], edge))
      for (const [a, b] of [
        [side, other],
        [other, side],
      ])
        spine.add({ kind: 'metric.pythagoras-converse', at: foot, a, b }, [length([foot, a]), length([foot, b]), length([a, b])]);
  } else {
    const definition = spine.snapshot.points[foot].definition;
    if (definition.kind === 'foot-line') {
      spine.add({ kind: 'metric.foot-line-lengths', point: side, a: edge[0], b: edge[1], foot }, [
        { kind: 'foot-line', point: side, line: edge, foot },
        length(edge),
        ...edge.map((point) => length([side, point])),
      ]);
      const p = resolvePoint(spine.snapshot, foot),
        a = resolvePoint(spine.snapshot, edge[0]),
        b = resolvePoint(spine.snapshot, edge[1]);
      if (!p || !a || !b) return null;
      const direction = vSub(b, a),
        t = radDiv(vDot(vSub(p, a), direction), vDot(direction, direction));
      if (!t) return null;
      // This requests the output of the measured-foot theorem above, never an admitted coordinate metric.
      spine.registerDivision(foot, edge[0], edge[1], t);
    } else {
      const division = spine.division(foot);
      if (!division || !radEq(division.t, HALF)) return null;
      spine.add({ kind: 'metric.isosceles-altitude', vertex: side, a: division.a, b: division.b, midpoint: foot }, [
        division,
        length([side, division.a]),
        length([side, division.b]),
        length([division.a, division.b]),
      ]);
    }
  }
  if (!spine.membership(foot, { kind: 'line', line: edge })) return null;
  return foot;
}
function transfer(spine: AngleMetricSpine, first: LineRef, second: LineRef, normal: LineRef, relation: ClaimDemand) {
  spine.add({ kind: 'parallel.perpendicular-transfer', first: pair(...first), second: pair(...second), normal: pair(...normal) }, [
    relation,
    ortho(first, normal),
  ]);
}
function translatedTriangle(spine: AngleMetricSpine, edge: LineRef, a: string, b: string, p: string, q: string): string | null {
  const pPosition = resolvePoint(spine.snapshot, p),
    qPosition = resolvePoint(spine.snapshot, q);
  // Distinct semantic feet at one position require a separate equality witness; never alias them.
  if (!pPosition || !qPosition || vEq(pPosition, qPosition)) return null;
  const t = spine.addAux({ kind: 'translation', origin: p, from: q, to: b }, 'K');
  if (!spine.construct(t) || !spine.ensureLength(a, q) || !spine.ensureLength(a, b) || !spine.parallelOnLine([p, q], edge)) return null;
  const direct: ClaimDemand = { kind: 'equal-directed-segments', first: [p, t], second: [q, b] };
  const opposite: ClaimDemand = { kind: 'equal-directed-segments', first: [b, t], second: [q, p] };
  const parallel: ClaimDemand = { kind: 'parallel-directions', first: pair(p, q), second: edge };
  transfer(spine, edge, [p, q], [p, a], parallel);
  spine.add({ kind: 'metric.pythagoras-leg', at: p, a, b: q }, [ortho([p, a], [p, q]), length([p, a]), length([a, q])]);
  spine.add({ kind: 'metric.equal-segment', first: pair(q, p), second: pair(b, t) }, [opposite, length([q, p])]);
  spine.add({ kind: 'metric.equal-segment', first: pair(q, b), second: pair(p, t) }, [direct, length([q, b])]);
  transfer(spine, [q, b], [p, t], edge, direct);
  const section = spine.carrier([p, a, t]);
  if (!spine.noncollinear(p, a, t)) return null;
  for (const carrier of [
    [p, a],
    [p, t],
    [a, t],
  ] as const) {
    if (!spine.contained(carrier, section)) return null;
    // An explicit finite proposal hint requests this declared carrier before its metric is known.
    for (const point of carrier) if (!spine.membership(point, { kind: 'line', line: carrier })) return null;
  }
  const facts: ClaimDemand[] = [
    ortho(edge, [p, a]),
    ortho(edge, [p, t]),
    { kind: 'line-in-plane', line: pair(p, a), plane: section },
    { kind: 'line-in-plane', line: pair(p, t), plane: section },
    on(p, pair(p, a)),
    on(p, pair(p, t)),
  ];
  for (const [first, second] of [
    [pair(p, a), pair(p, t)],
    [pair(p, t), pair(p, a)],
  ] as const)
    spine.add({ kind: 'perpendicular.two-directions', line: edge, first, second, plane: section, intersection: p }, facts);
  spine.add({ kind: 'perpendicular.plane-direction', normal: edge, line: pair(a, t), plane: section }, [
    { kind: 'line-perp-plane', line: edge, plane: section },
    { kind: 'line-in-plane', line: pair(a, t), plane: section },
  ]);
  transfer(spine, edge, [p, q], [a, t], parallel);
  transfer(spine, [q, p], [b, t], [a, t], opposite);
  spine.add({ kind: 'metric.pythagoras-leg', at: t, a: b, b: a }, [ortho([t, b], [t, a]), length([t, b]), length([b, a])]);
  return t;
}

/** Finite transverse triangles keep the requested half-planes and use at most three owned points. */
function planTranslatedDihedral(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.context.method !== 'synthetic' || input.route || !input.base.figure) return [];
  const question = sectionQuestion(input);
  if (!question || !offEdge(input.base, question.first, question.edge) || !offEdge(input.base, question.second, question.edge)) return [];
  const { edge, first, second } = question;
  const firstDefinition = footDefinition(input.base, first, edge),
    secondDefinition = footDefinition(input.base, second, edge);
  if (!firstDefinition || !secondDefinition) return [];
  const spine = new AngleMetricSpine(input.base);
  // Declare both feet before metric helpers choose centres, allowing a shared median construction.
  const firstCandidate = typeof firstDefinition === 'string' ? firstDefinition : spine.addAux(firstDefinition, 'H');
  const secondCandidate = typeof secondDefinition === 'string' ? secondDefinition : spine.addAux(secondDefinition, 'K');
  const firstFoot = prepareFoot(spine, first, edge, firstCandidate),
    secondFoot = prepareFoot(spine, second, edge, secondCandidate);
  if (!firstFoot || !secondFoot) return [];
  const translated = firstFoot === secondFoot ? second : translatedTriangle(spine, edge, first, second, firstFoot, secondFoot);
  if (!translated || !spine.noncollinear(firstFoot, first, translated) || !spine.ensureLength(first, second)) return [];
  const ray: ClaimDemand = { kind: 'angle', target: { kind: 'rays', at: firstFoot, first, second: translated } };
  const sides = [length([firstFoot, first]), length([firstFoot, translated]), length([first, translated])];
  for (const [a, b] of [
    [first, translated],
    [translated, first],
  ]) {
    spine.add({ kind: 'angle.cosine', at: firstFoot, a, b }, sides);
    // A right triangle the figure gives, and an angle the answer writes with arctg: read the tangent from its legs.
    for (const right of [first, translated]) {
      const [u, v] = [firstFoot, first, translated].filter((point) => point !== right);
      if (
        right !== firstFoot &&
        readsByTangent(spine.snapshot, firstFoot, a, b, right) &&
        spine.orthogonal(pair(right, u), pair(right, v)) &&
        spine.ensureLength(right, u) &&
        spine.ensureLength(right, v)
      )
        spine.add({ kind: 'angle.right-tangent', at: firstFoot, a, b, right }, [
          ortho([right, u], [right, v]),
          length([right, u]),
          length([right, v]),
        ]);
    }
  }
  const equality: ClaimDemand = { kind: 'equal-directed-segments', first: [firstFoot, translated], second: [secondFoot, second] };
  spine.add({ kind: 'angle.linear-dihedral', edge, first, second, firstFoot, secondFoot, translated }, [
    on(firstFoot, edge),
    ortho([firstFoot, first], edge),
    on(secondFoot, edge),
    ortho([secondFoot, second], edge),
    ...(firstFoot === secondFoot && translated === second ? [] : [equality]),
    ray,
  ]);
  if (question.planes) {
    const [firstPlane, secondPlane] = question.planes;
    for (const plane of question.planes) for (const point of edge) if (!spine.membership(point, { kind: 'plane', plane })) return [];
    if (!spine.membership(first, { kind: 'plane', plane: firstPlane }) || !spine.membership(second, { kind: 'plane', plane: secondPlane }))
      return [];
    spine.add({ kind: 'angle.planes', first: firstPlane, second: secondPlane, edge, firstSide: first, secondSide: second }, [
      ...edge.map((point) => inside(point, firstPlane)),
      ...edge.map((point) => inside(point, secondPlane)),
      inside(first, firstPlane),
      inside(second, secondPlane),
      { kind: 'angle', target: { kind: 'dihedral', edge, first, second } },
    ]);
  }
  const recipe = spine.finish(firstFoot === secondFoot ? 'dihedral.common-perpendicular' : 'dihedral.translated-perpendicular');
  return recipe ? [recipe] : [];
}

/** The two midpoints realize the original base half-plane by a positive triangle midline. */
function planNativePyramid(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (
    input.context.method !== 'synthetic' ||
    input.route ||
    input.question.kind !== 'dihedral-edge' ||
    f?.kind !== 'regular-pyramid' ||
    f.base.length !== 4 ||
    f.mode !== 'side-height'
  )
    return null;
  const { first, second } = input.question.target,
    edge = pair(...input.question.target.edge);
  const p = first === f.apex ? second : second === f.apex ? first : null;
  if (!p || !f.base.includes(p) || edge.includes(p) || !edge.every((v) => f.base.includes(v))) return null;
  const adjacent = (a: string, b: string) => [1, 3].includes((f.base.indexOf(a) - f.base.indexOf(b) + 4) % 4);
  if (!adjacent(...edge)) return null;
  const foot = edge.find((v) => adjacent(v, p))!,
    opposite = edge.find((v) => v !== foot)!;
  const remainder = f.base.find((v) => !edge.includes(v) && v !== p)!;
  // The radius proposer uses the canonical edge order; the diagonal still follows the original side witness.
  const square: Square = edge[0] === opposite ? [opposite, foot, p, remainder] : [foot, opposite, remainder, p];
  const spine = new AngleMetricSpine(input.base);
  const h = spine.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H');
  const o = spine.addAux({ kind: 'midpoint', a: pair(opposite, p)[0], b: pair(opposite, p)[1] }, 'O');
  if (!spine.construct(h) || !spine.construct(o) || !spine.ensureLength(...edge)) return null;
  const admit = (claim: Claim) => {
    for (const [source, record] of Object.entries(input.base.sources))
      if (factKey(record.claim) === factKey(claim)) spine.add({ kind: 'source.admit', source });
  };
  admit({ kind: 'square', cycle: square });
  admit({ kind: 'orthogonal-directions', first: [foot, p], second: edge });
  const centre: ClaimDemand = { kind: 'centre', point: o, square };
  spine.add({ kind: 'square.centre', square: f.base as Square, centre: o }, [{ kind: 'square', cycle: square }, spine.division(o)!]);
  spine.add({ kind: 'square.midpoint-radius', square, centre: o, midpoint: h }, [
    { kind: 'square', cycle: square },
    centre,
    spine.division(h)!,
    length(edge),
  ]);
  spine.add({ kind: 'section.native-face', cycle: f.base, plane: f.basePlane });
  const triangle = f.base.filter((v) => [opposite, foot, p].includes(v)) as unknown as Triple;
  spine.add({ kind: 'section.noncollinear', cycle: f.base, triangle }, [{ kind: 'convex-polygon', cycle: f.base }]);
  spine.add({ kind: 'section.thales-converse', apex: opposite, first: [foot, p], second: [h, o] }, [
    { kind: 'noncollinear', triangle },
    spine.division(h)!,
    spine.division(o)!,
  ]);
  // Native-face cooutputs supply all four memberships; avoid a second producer for the same givens.
  for (const point of [o, h]) {
    const d = spine.division(point)!;
    spine.add({ kind: 'incidence.affine', point, carrier: { kind: 'plane', plane: f.basePlane } }, [
      d,
      inside(d.a, f.basePlane),
      inside(d.b, f.basePlane),
    ]);
  }
  for (const carrier of [edge, pair(o, h)])
    spine.add({ kind: 'incidence.line-in-plane', line: carrier, plane: f.basePlane }, [
      ...carrier.map((v) => inside(v, f.basePlane)),
      ...spine.evidence(carrier),
      length(carrier),
    ]);
  if (!spine.membership(h, { kind: 'line', line: edge }) || !spine.membership(foot, { kind: 'line', line: edge })) return null;
  spine.add({ kind: 'pyramid.height-direction', apex: f.apex, centre: o, base: f.basePlane }, [centre]);
  spine.add({ kind: 'pyramid.stated-height', apex: f.apex, centre: o, base: f.basePlane }, [centre]);
  spine.add({ kind: 'perpendicular.plane-direction', normal: pair(f.apex, o), line: pair(h, o), plane: f.basePlane }, [
    { kind: 'line-perp-plane', line: pair(f.apex, o), plane: f.basePlane },
    { kind: 'line-in-plane', line: pair(h, o), plane: f.basePlane },
  ]);
  spine.add({ kind: 'projection.foot-plane', point: f.apex, foot: o, plane: f.basePlane }, [
    inside(o, f.basePlane),
    { kind: 'line-perp-plane', line: pair(f.apex, o), plane: f.basePlane },
  ]);
  for (const [point, at] of [
    [p, foot],
    [o, h],
  ])
    spine.add({ kind: 'projection.foot-line', point, foot: at, line: edge }, [on(at, edge), ortho([at, point], edge)]);
  spine.add({ kind: 'perpendicular.three', point: f.apex, projection: o, foot: h, plane: f.basePlane, line: edge }, [
    { kind: 'foot-plane', point: f.apex, plane: f.basePlane, foot: o },
    inside(o, f.basePlane),
    { kind: 'line-in-plane', line: edge, plane: f.basePlane },
    { kind: 'foot-line', point: o, line: edge, foot: h },
  ]);
  for (const [a, b] of [
    [o, f.apex],
    [f.apex, o],
  ])
    spine.add({ kind: readsByTangent(spine.snapshot, h, a, b, o) ? 'angle.right-tangent' : 'angle.right-ratio', at: h, a, b, right: o }, [
      ortho([o, h], [o, f.apex]),
      length([o, h]),
      length([o, f.apex]),
    ]);
  spine.add(
    {
      kind: 'angle.dihedral-realization',
      edge,
      first,
      second,
      firstFoot: first === p ? foot : h,
      secondFoot: second === p ? foot : h,
      at: h,
      firstRay: first === p ? o : f.apex,
      secondRay: second === p ? o : f.apex,
    },
    [
      { kind: 'foot-line', point: p, line: edge, foot },
      { kind: 'foot-line', point: f.apex, line: edge, foot: h },
      on(h, edge),
      { kind: 'directed-scale', first: [h, o], second: [foot, p], scale: HALF },
      { kind: 'angle', target: { kind: 'rays', at: h, first: o, second: f.apex } },
    ],
  );
  return spine.finish('dihedral.native-pyramid-midline');
}

interface BoxFace {
  readonly cycle: Square;
  readonly across: Square;
  readonly square: boolean;
}
/** Six native face frames, with the corresponding vertex on the opposite face. */
function boxFaces(figure: Extract<FigureSource, { kind: 'box' }>): readonly BoxFace[] {
  const b = figure.bottom,
    t = figure.top;
  return [
    { cycle: b, across: t, square: radEq(figure.edges[0], figure.edges[1]) },
    { cycle: t, across: b, square: radEq(figure.edges[0], figure.edges[1]) },
    ...b.map((point, i): BoxFace => ({
      cycle: [point, b[(i + 1) % 4], t[(i + 1) % 4], t[i]],
      across: [b[(i + 3) % 4], b[(i + 2) % 4], t[(i + 2) % 4], t[(i + 3) % 4]],
      square: radEq(figure.edges[i % 2], figure.edges[2]),
    })),
  ];
}

function rightRatio(spine: AngleMetricSpine, at: string, first: string, second: string, right: string) {
  const legs = [at, first, second].filter((point) => point !== right);
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    spine.add({ kind: readsByTangent(spine.snapshot, at, a, b, right) ? 'angle.right-tangent' : 'angle.right-ratio', at, a, b, right }, [
      ortho([right, legs[0]], [right, legs[1]]),
      length([right, legs[0]]),
      length([right, legs[1]]),
    ]);
}

/** A native rectangle supplies a positive directed transport, never a substitute side ID. */
function planNativeBoxDihedral(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (input.question.kind !== 'dihedral-edge' || f?.kind !== 'box') return null;
  const { first, second } = input.question.target,
    edge = pair(...input.question.target.edge);
  for (const { cycle, across } of boxFaces(f))
    for (const [side, raised] of [
      [first, second],
      [second, first],
    ]) {
      const index = cycle.indexOf(side);
      if (index < 0 || edge.includes(side)) continue;
      const foot = cycle[(index + 1) % 4],
        other = cycle[(index + 2) % 4],
        ray = cycle[(index + 3) % 4];
      // Both cyclic directions name the same finite native role pattern.
      const reversedFoot = ray,
        reversedRay = foot;
      for (const [a, c] of [
        [foot, ray],
        [reversedFoot, reversedRay],
      ]) {
        if (!samePair(edge, [a, other]) || across[cycle.indexOf(c)] !== raised) continue;
        const spine = new AngleMetricSpine(input.base),
          face = spine.carrier([other, c, raised]);
        if (!spine.ensureLength(other, c) || !spine.ensureLength(c, raised) || !spine.contained(pair(other, raised), face)) return null;
        for (const point of edge) if (!spine.membership(point, { kind: 'line', line: edge })) return null;
        spine.add({ kind: 'perpendicular.plane-direction', normal: edge, line: pair(other, raised), plane: face }, [
          { kind: 'line-perp-plane', line: edge, plane: face },
          { kind: 'line-in-plane', line: pair(other, raised), plane: face },
        ]);
        for (const [point, at] of [
          [side, a],
          [raised, other],
        ])
          spine.add({ kind: 'projection.foot-line', point, foot: at, line: edge }, [on(at, edge), ortho([at, point], edge)]);
        rightRatio(spine, other, c, raised, c);
        spine.add(
          {
            kind: 'angle.dihedral-realization',
            edge,
            first,
            second,
            firstFoot: first === side ? a : other,
            secondFoot: second === side ? a : other,
            at: other,
            firstRay: first === side ? c : raised,
            secondRay: second === side ? c : raised,
          },
          [
            { kind: 'foot-line', point: side, line: edge, foot: a },
            { kind: 'foot-line', point: raised, line: edge, foot: other },
            on(other, edge),
            { kind: 'equal-directed-segments', first: [other, c], second: [a, side] },
            { kind: 'angle', target: { kind: 'rays', at: other, first: c, second: raised } },
          ],
        );
        return spine.finish('dihedral.native-box-transport');
      }
    }
  return null;
}

/** Only an unsigned plane target may choose the native corner below its other side witness. */
function planNativeBoxPlanes(input: AngleStrategyInput): AnglePlanRecipe | null {
  const f = input.base.figure;
  if (input.question.kind !== 'angle-planes' || f?.kind !== 'box') return null;
  const { first, second } = input.question.target;
  for (const [base, oblique] of [
    [first, second],
    [second, first],
  ]) {
    const baseTriple = planeTriple(input.base, base),
      obliqueTriple = planeTriple(input.base, oblique);
    if (!baseTriple || !obliqueTriple) continue;
    for (const { cycle, across, square } of boxFaces(f)) {
      if (!square || !baseTriple.every((point) => cycle.includes(point))) continue;
      const common = obliqueTriple.filter((point) => cycle.includes(point));
      const raised = obliqueTriple.find((point) => !cycle.includes(point));
      if (common.length !== 2 || !raised || (cycle.indexOf(common[0]) + 2) % 4 !== cycle.indexOf(common[1])) continue;
      const at = across.indexOf(raised),
        side = cycle[at];
      if (at < 0 || common.includes(side)) continue;
      const edge = pair(common[0], common[1]),
        spine = new AngleMetricSpine(input.base);
      const h = spine.addAux({ kind: 'midpoint', a: edge[0], b: edge[1] }, 'H');
      if (
        !spine.construct(h) ||
        !spine.pythagoras(side, ...edge) ||
        !edge.every((point) => spine.pythagoras(side, point, raised)) ||
        !spine.membership(h, { kind: 'line', line: edge }) ||
        !spine.contained(pair(side, h), base)
      )
        return null;
      const division = spine.division(h)!;
      for (const vertex of [side, raised])
        spine.add({ kind: 'metric.isosceles-altitude', vertex, a: division.a, b: division.b, midpoint: h }, [
          division,
          length([vertex, division.a]),
          length([vertex, division.b]),
          length(edge),
        ]);
      spine.add({ kind: 'perpendicular.plane-direction', normal: pair(side, raised), line: pair(side, h), plane: base }, [
        { kind: 'line-perp-plane', line: pair(side, raised), plane: base },
        { kind: 'line-in-plane', line: pair(side, h), plane: base },
      ]);
      rightRatio(spine, h, side, raised, side);
      const firstSide = first === base ? side : raised,
        secondSide = second === base ? side : raised;
      spine.add(
        { kind: 'angle.linear-dihedral', edge, first: firstSide, second: secondSide, firstFoot: h, secondFoot: h, translated: secondSide },
        [
          on(h, edge),
          ortho([h, side], edge),
          ortho([h, raised], edge),
          { kind: 'angle', target: { kind: 'rays', at: h, first: side, second: raised } },
        ],
      );
      for (const plane of [first, second]) for (const point of edge) if (!spine.membership(point, { kind: 'plane', plane })) return null;
      if (!spine.membership(firstSide, { kind: 'plane', plane: first }) || !spine.membership(secondSide, { kind: 'plane', plane: second }))
        return null;
      spine.add({ kind: 'angle.planes', first, second, edge, firstSide, secondSide }, [
        ...edge.map((point) => inside(point, first)),
        ...edge.map((point) => inside(point, second)),
        inside(firstSide, first),
        inside(secondSide, second),
        { kind: 'angle', target: { kind: 'dihedral', edge, first: firstSide, second: secondSide } },
      ]);
      return spine.finish('dihedral.native-box-plane-section');
    }
  }
  return null;
}

/** Both finite arguments compete inside the caller's unchanged two-plan allocation. */
export function planDihedral(input: AngleStrategyInput): readonly AnglePlanRecipe[] {
  if (input.context.method !== 'synthetic' || input.route) return [];
  const native = planNativePyramid(input) ?? planNativeBoxDihedral(input) ?? planNativeBoxPlanes(input);
  return [...(native ? [native] : []), ...planTranslatedDihedral(input)];
}
