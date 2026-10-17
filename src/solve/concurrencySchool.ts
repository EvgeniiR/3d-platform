import { tr } from '../i18n/messages';
/**
 * “Prove that the segments … meet at one point” in the geometric method (J).
 *
 * The textbook's argument for the medians of a tetrahedron, made general: two of the segments
 * meet in a point K, and the ratio in which K divides the first of them is found in a plane;
 * the third segment meets that same first segment — the hub — in a point K₁ that divides it in
 * the same ratio from the same end, so K₁ = K and all three pass through K. The ratio on every
 * segment is read off the same two arguments, and the answer is the coordinate method's.
 *
 * Two segments meet by one of two arguments:
 * - they lie in one face, one diagonal section or, in a tetrahedron, the plane through an edge
 *   and the midpoint of the opposite edge (`meetingPlanes`, F1): the ratio engine derives both
 *   divisions there — the medians of a tetrahedron, 3 : 1 from the vertex;
 * - both join the midpoints of opposite edges of a tetrahedron (bimedians): the four midpoints
 *   are a parallelogram whose sides are midlines of the faces (Varignon), and its diagonals
 *   bisect each other (L4′ of `planarRatio.ts`).
 *
 * Coordinates only choose and certify (D-091, D-069): the claim itself was decided exactly
 * before any method ran (`claims.ts`), every printed parallel and ratio is checked against the
 * exact model, and anything the two arguments do not reach is refused, naming the other method.
 */

import { displayName, radToTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ONE, type Rad, radDiv, radEq, radSign, radSub } from '../math/rad';
import { type V3, vCross, vDot, vEq, vIsZero, vParallel, vSub } from '../math/vec3';
import type { PointDef } from '../model/types';
import { concurrency, concurrencyAnswer, concurrencyPointName } from './claims';
import { freshPointName, MEETING_POINT_NAMES } from './helpers';
import { certifyDivision, closingStep, meetingPlanes, type ExtraPoint } from './meetingRatioSchool';
import { otherMethodsTail } from './methodSupport';
import { planeLabel } from './planeNames';
import {
  carrierName,
  carrierNormal,
  carrierView,
  planarRatio,
  type CarrierRef,
  type KnownPoint,
  type PlanarRatioInput,
} from './planarRatio';
import { type SchoolProof } from './schoolProof';
import { segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import { type Cue, type Pt, type Solution, type SolutionStep, type SolveInput, fitNote } from './types';
import { Candidates } from './schoolChoose';

type Seg = readonly [Pt, Pt];

/** A side of the parallelogram of midpoints: a midline of the face `triangle`, parallel to its side `parallel`. */
interface Side {
  from: Pt;
  to: Pt;
  triangle: [Pt, Pt, Pt];
  parallel: [Pt, Pt];
}

/** Two segments shown to meet: the steps, and the ratio the meeting divides each in, from its first end. */
interface Meeting {
  steps: SolutionStep[];
  values: [Rad, Rad];
  /** Every point the argument names — the meeting, a midpoint, an auxiliary point — for the next one to avoid. */
  names: Pt[];
}

const HALF = parseExact('1/2');
const label = (points: readonly Pt[]): string => points.map((p) => displayName(p.name)).join('');

function refuse(reason: string): never {
  throw new SchoolProofError(`${reason} ${otherMethodsTail('prove-segments-concurrent', 'synthetic')}`);
}

export function concurrencySolution(proof: SchoolProof, input: SolveInput): Solution {
  const found = concurrency(input);
  const ends = (['s1', 's2', 's3'] as const).map((key): Seg => [proof.point(input.slots[key][0].id), proof.point(input.slots[key][1].id)]);
  const labels = ends.map(label);
  if (!found) refuse(tr('Отрезки {{0}} не пересекаются в одной точке.', [labels.join(', ')]));
  const { name, fromScene } = concurrencyPointName(input, found.point);
  const exact = found.ts.map((t) => radDiv(t, radSub(RAD_ONE, t)));
  // A point of the task at the meeting is that point only by its definition: the crossing of the lines of two of the segments.
  const given = fromScene ? givenMeeting(input, ends, found.point) : null;
  if (fromScene && !given) {
    refuse(
      tr(
        'Общая точка отрезков — точка {{0}} задачи, заданная не как пересечение двух из них: что это одна и та же точка, геометрический метод не доказывает.',
        [displayName(name)],
      ),
    );
  }

  // Each segment in turn is the hub the other two are shown to meet; each is argued on a fork of the proof and the shortest printed (D-100).
  const attempts = new Candidates<{ steps: SolutionStep[]; values: Rad[] }>(proof);
  for (const hub of [0, 1, 2]) {
    if (given && !given.pair.includes(hub)) continue;
    const a = given ? given.pair.find((i) => i !== hub)! : [0, 1, 2].find((i) => i !== hub)!;
    const b = [0, 1, 2].find((i) => i !== hub && i !== a)!;
    attempts.attempt((fork) => {
      const k: ExtraPoint = given?.meeting ?? {
        def: crossing(ends[hub], ends[a]),
        point: { id: 'concurrency-meeting', name, position: found.point },
      };
      const first = meetingOf(fork, input, ends[hub], ends[a], k, [], given !== null);
      if (!first) return null;
      const taken = [...(input.allPoints ?? []), ...fork.points, ...first.names];
      // «K₁» after K; after a name that has an index already, the next free letter reads better than «F₃₁».
      const again = /\d$/.test(name) ? freshPointName(taken, MEETING_POINT_NAMES) : indexedName(name, taken);
      const k1: Pt = { id: 'concurrency-meeting-again', name: again, position: found.point };
      const second = meetingOf(fork, input, ends[hub], ends[b], { def: crossing(ends[hub], ends[b]), point: k1 }, first.names, false);
      if (!second) return null;
      // Both arguments certified their ratios against the exact point, so the two hub ratios agree.
      if (!radEq(first.values[0], second.values[0])) return null;
      const values: Rad[] = [];
      values[hub] = first.values[0];
      values[a] = first.values[1];
      values[b] = second.values[1];
      if (values.some((value, i) => exact[i] === null || !radEq(value, exact[i]!))) return null;
      return { steps: [...first.steps, ...second.steps, commonPoint(fork, ends, hub, b, k.point, k1, values)], values };
    });
  }
  const best = attempts.best();
  if (!best) {
    refuse(
      tr(
        'Геометрический метод не нашёл, как доказать, что отрезки {{0}} и {{1}} пересекаются в одной точке. Он сводит это к двум парам отрезков с общим отрезком, где отрезки каждой пары лежат в одной грани, диагональном сечении или сечении через ребро и середину противоположного ребра либо соединяют середины противоположных рёбер тетраэдра; таких пар здесь нет.',
        [labels.slice(0, 2).join(', '), labels[2]],
      ),
    );
  }
  const cues: Cue[] = [
    ...ends.map(([from, to], i) => segmentCue(from, to, (['a', 'b', 'aux'] as const)[i])),
    { kind: 'point', at: found.point, label: displayName(name), color: 'result' },
  ];
  return {
    question: tr('Доказательство: отрезки {{0}} пересекаются в одной точке', [labels.join(', ')]),
    steps: best.steps,
    ...concurrencyAnswer(ends, name, best.values),
    cues,
    warnings: [],
  };
}

/** `K` → `K₁`, the first index no point in play carries. */
function indexedName(name: string, taken: readonly Pt[]): string {
  const names = new Set(taken.map((p) => p.name));
  let index = 1;
  while (names.has(`${name}${index}`)) index += 1;
  return `${name}${index}`;
}

/** The crossing of the lines of two segments, as the scene would define it. */
function crossing(hub: Seg, other: Seg): PointDef {
  return { kind: 'cross-lines', a: other[0].id, b: other[1].id, c: hub[0].id, d: hub[1].id };
}

/**
 * The task's own point at the meeting, when the task defines it as the crossing of the lines of
 * two of the segments, and which two; null for a point defined otherwise.
 */
function givenMeeting(input: SolveInput, ends: readonly Seg[], at: V3): { meeting: ExtraPoint; pair: [number, number] } | null {
  const point = (input.allPoints ?? []).find((p) => vEq(p.position, at));
  const def = point && input.scene?.points.find((p) => p.id === point.id)?.def;
  if (!point || def?.kind !== 'cross-lines' || def.b === undefined) return null;
  const position = (id: string) => (input.allPoints ?? []).find((p) => p.id === id)?.position;
  const carries = (seg: Seg, ids: string[]): boolean =>
    ids.every((id) => {
      const x = position(id);
      return x !== undefined && vParallel(vSub(x, seg[0].position), vSub(seg[1].position, seg[0].position));
    });
  for (let i = 0; i < 3; i += 1) {
    for (let j = 0; j < 3; j += 1) {
      if (i !== j && carries(ends[i], [def.a, def.b]) && carries(ends[j], [def.c, def.d])) return { meeting: { def, point }, pair: [i, j] };
    }
  }
  return null;
}

/** The meeting `point` of the segments `hub` and `other`, argued in a plane or in the parallelogram of midpoints. */
function meetingOf(
  proof: SchoolProof,
  input: SolveInput,
  hub: Seg,
  other: Seg,
  meeting: ExtraPoint,
  reserved: readonly Pt[],
  given: boolean,
): Meeting | null {
  return inPlane(proof, input, hub, other, meeting, reserved, given) ?? bimedians(proof, input, hub, other, meeting.point, reserved, given);
}

/** The step that names the meeting point in the plane the argument draws in. */
function meetingStep(proof: SchoolProof, carrier: CarrierRef, hub: Seg, other: Seg, point: Pt, why: string, given: boolean): SolutionStep {
  const name = displayName(point.name);
  const which = given
    ? tr('{{0}} — точка пересечения их прямых по условию', [name])
    : tr('Обозначим точку пересечения их прямых {{0}}', [name]);
  return {
    ...proof.step(
      tr('Точка пересечения {{0}} и {{1}}', [label(hub), label(other)]),
      [`${texPoint(point)}=${texSegment(...hub)}\\cap ${texSegment(...other)}`],
      fitNote(tr('{{0}} {{1}}; отношения ниже покажут, что {{2}} лежит внутри обоих отрезков.', [why, which, name])),
      [
        { kind: 'polygon', points: carrier.points.map((p) => p.position), color: 'aux' },
        segmentCue(hub[0], hub[1], 'a'),
        segmentCue(other[0], other[1], 'b'),
        { kind: 'point', at: point.position, label: name, color: 'result' },
      ],
      given ? {} : { defines: point },
    ),
    view: carrierView(carrier),
  };
}

/** Whether `x` lies strictly between the ends of the segment `p`–`q`. */
const strictlyBetween = (x: V3, p: V3, q: V3): boolean =>
  vIsZero(vCross(vSub(x, p), vSub(q, p))) && radSign(vDot(vSub(x, p), vSub(x, q))) < 0;

/** The side of the line `p`–`q` that `x` is on, in the plane with the normal `n`: its sign. */
const sideOf = (x: V3, p: V3, q: V3, n: V3): number => radSign(vDot(vCross(vSub(q, p), vSub(x, p)), n));

/**
 * Why two segments in a plane, with no parallelism to show, meet: in the words a teacher uses
 * for the triangle and the quadrilateral the plane is, else by the sides of their lines.
 */
function crossReason(hub: Seg, other: Seg, carrier: CarrierRef): string {
  const names = [label(hub), label(other)] as const;
  const plane = carrierName(carrier);
  const corners = carrier.points;
  const vertexAt = (p: Pt): number => corners.findIndex((c) => vEq(c.position, p.position));
  if (corners.length === 3) {
    // Each segment joins a vertex to a point inside the opposite side, and the vertices differ.
    const cevian = (seg: Seg): { vertex: Pt } | null => {
      for (const [from, to] of [seg, [seg[1], seg[0]] as const]) {
        const i = vertexAt(from);
        if (i >= 0 && strictlyBetween(to.position, corners[(i + 1) % 3].position, corners[(i + 2) % 3].position)) return { vertex: from };
      }
      return null;
    };
    const one = cevian(hub),
      two = cevian(other);
    if (one && two && !vEq(one.vertex.position, two.vertex.position)) {
      return tr(
        'Отрезки {{0}} и {{1}} соединяют вершины {{2}} и {{3}} треугольника {{4}} с точками противоположных сторон, поэтому они пересекаются.',
        [...names, displayName(one.vertex.name), displayName(two.vertex.name), plane],
      );
    }
  }
  const normal = carrierNormal(carrier);
  if (normal) {
    const opposite = (seg: Seg, line: Seg): boolean =>
      sideOf(seg[0].position, line[0].position, line[1].position, normal) *
        sideOf(seg[1].position, line[0].position, line[1].position, normal) <
      0;
    if (opposite(hub, other) && opposite(other, hub)) {
      return tr(
        'Отрезки {{0}} и {{1}} лежат в плоскости {{2}}, и концы каждого из них лежат по разные стороны от прямой другого, поэтому они пересекаются.',
        [...names, plane],
      );
    }
  }
  return tr('Отрезки {{0}} и {{1}} лежат в плоскости {{2}} и не параллельны, поэтому их прямые пересекаются.', [...names, plane]);
}

/** Both divisions from one plane, in one derivation of the ratio engine. */
function inPlane(
  proof: SchoolProof,
  input: SolveInput,
  hub: Seg,
  other: Seg,
  meeting: ExtraPoint,
  reserved: readonly Pt[],
  given: boolean,
): Meeting | null {
  const point = meeting.point;
  let planes: ReturnType<typeof meetingPlanes> = [];
  try {
    planes = meetingPlanes(proof, input, [...hub, ...other, point], [meeting], reserved);
  } catch (error) {
    if (!(error instanceof SchoolProofError)) throw error;
  }
  for (const plane of planes) {
    const derivation = both(proof, { carrier: plane.carrier, figure: null, points: plane.known, names: plane.names }, hub, other, point);
    if (!derivation) continue;
    const why = crossReason(hub, other, plane.carrier);
    return {
      steps: [
        ...(plane.opening ? [plane.opening()] : []),
        meetingStep(proof, plane.carrier, hub, other, point, why, given),
        ...derivation.steps,
      ],
      values: derivation.values,
      names: [...reserved, point, ...plane.names.filter((p) => !proof.points.some((q) => q.id === p.id)), ...derivation.aux],
    };
  }
  return null;
}

/**
 * The divisions of `hub` and `other` by their meeting `point` in one derivation, certified
 * against the exact model, with a closing step for a ratio no lemma line states; null when the
 * engine derives neither.
 */
function both(
  proof: SchoolProof,
  input: Omit<PlanarRatioInput, 'target' | 'also'>,
  hub: Seg,
  other: Seg,
  point: Pt,
): { steps: SolutionStep[]; values: [Rad, Rad]; aux: Pt[] } | null {
  const result = planarRatio({
    ...input,
    target: { kind: 'division', from: hub[0], point, to: hub[1] },
    also: { kind: 'division', from: other[0], point, to: other[1] },
  });
  if (!result.ok) return null;
  const derivation = result.derivations[0];
  const also = derivation.also!;
  try {
    certifyDivision(hub[0], point, hub[1], derivation.value);
    certifyDivision(other[0], point, other[1], also.value);
  } catch (error) {
    if (error instanceof SchoolProofError) return null;
    throw error;
  }
  const said = derivation.steps.flatMap((step) => step.lines);
  const cues = (seg: Seg): Cue[] => [segmentCue(seg[0], point, 'a'), segmentCue(point, seg[1], 'b')];
  const closings = [
    closingStep(proof, input.carrier, derivation.closing, said, [hub[0], point, hub[1]], cues(hub), `concurrency-ratio-${point.id}-hub`),
    closingStep(proof, input.carrier, also.closing, said, [other[0], point, other[1]], cues(other), `concurrency-ratio-${point.id}-other`),
  ].filter((step): step is SolutionStep => step !== null);
  return { steps: [...derivation.steps, ...closings], values: [derivation.value, also.value], aux: derivation.aux };
}

/** A midpoint of an edge of the figure, by the two vertices, or null. */
function edgeMidpoint(proof: SchoolProof, input: SolveInput, point: Pt): [Pt, Pt] | null {
  const def = input.scene?.points.find((p) => p.id === point.id)?.def;
  if (!def || def.kind !== 'midpoint') return null;
  const [a, b] = [proof.point(def.a), proof.point(def.b)];
  return proof.isNative(a) && proof.isNative(b) ? [a, b] : null;
}

/**
 * The segments joining the midpoints of two pairs of opposite edges of a tetrahedron: the four
 * midpoints are a parallelogram — each side is a midline of a face, parallel to one of the
 * two remaining opposite edges — and its diagonals, the two segments, bisect each other.
 */
function bimedians(
  proof: SchoolProof,
  input: SolveInput,
  hub: Seg,
  other: Seg,
  point: Pt,
  reserved: readonly Pt[],
  given: boolean,
): Meeting | null {
  if (proof.vertices.length !== 4) return null;
  const [k, l] = hub,
    [m, n] = other;
  const edges = [k, l, m, n].map((p) => edgeMidpoint(proof, input, p));
  if (edges.some((edge) => edge === null)) return null;
  const [ek, el, em, en] = edges as [Pt, Pt][];
  const shares = (e: [Pt, Pt], f: [Pt, Pt]) => e.filter((p) => f.some((q) => q.id === p.id));
  // Opposite edges share no vertex; the two pairs are different pairs.
  if (shares(ek, el).length > 0 || shares(em, en).length > 0 || shares(ek, em).length !== 1) return null;
  const cycle: { point: Pt; edge: [Pt, Pt] }[] = [
    { point: k, edge: ek },
    { point: m, edge: em },
    { point: l, edge: el },
    { point: n, edge: en },
  ];
  // Each side joins the midpoints of two edges with a common vertex: a midline of the face they bound.
  const sides = cycle.map(({ point: p, edge: e }, i) => {
    const { point: q, edge: f } = cycle[(i + 1) % 4];
    const common = shares(e, f);
    if (common.length !== 1) return null;
    const [v] = common;
    const x = e.find((p2) => p2.id !== v.id)!,
      y = f.find((p2) => p2.id !== v.id)!;
    if (!vParallel(vSub(q.position, p.position), vSub(y.position, x.position)))
      throw new SchoolProofError(tr('Средняя линия не подтвердилась в точной модели.'));
    return { from: p, to: q, triangle: [v, x, y], parallel: [x, y] } as Side;
  });
  if (sides.some((side) => side === null)) return null;
  const [s0, s1, s2, s3] = sides as Side[];
  const quad = [k, m, l, n];
  const quadName = label(quad);
  const carrier: CarrierRef = { kind: 'section', points: quad };
  // Written as the lines read them: KM ∥ BC ∥ NL, ML ∥ AD ∥ KN.
  const shown = [s0, reverse(s2), s1, reverse(s3)];
  const list = (items: readonly string[]): string => items.join(', ').replace(/, ([^,]*)$/, tr(' и $1'));
  const midlines: SolutionStep = proof.step(
    tr('Стороны {{0}} — средние линии граней', [quadName]),
    [
      `${texSegment(s0.from, s0.to)}\\parallel ${texSegment(...s0.parallel)}\\parallel ${texSegment(shown[1].from, shown[1].to)}`,
      `${texSegment(s1.from, s1.to)}\\parallel ${texSegment(...s1.parallel)}\\parallel ${texSegment(shown[3].from, shown[3].to)}`,
    ],
    fitNote(
      tr(
        '{{0}} — средние линии треугольников {{1}}: каждая параллельна третьей стороне своего треугольника. Две прямые, параллельные третьей, параллельны.',
        [
          list(shown.map((s) => label([s.from, s.to]))),
          list(
            shown.map(
              (s) =>
                planeLabel(
                  s.triangle.map((p) => p.position),
                  input,
                )?.display ?? label(s.triangle),
            ),
          ),
        ],
      ),
    ),
    [
      ...shown.map((s) => segmentCue(s.from, s.to, 'a')),
      segmentCue(s0.parallel[0], s0.parallel[1], 'b'),
      segmentCue(s1.parallel[0], s1.parallel[1], 'b'),
    ],
  );
  const known: KnownPoint[] = [
    ...proof.vertices.map((p): KnownPoint => ({ point: p, how: { kind: 'vertex' } })),
    ...cycle.map(({ point: p, edge }): KnownPoint => ({ point: p, how: { kind: 'given', on: edge, share: HALF } })),
    { point, how: { kind: 'join', through: [m, n], on: [k, l], carrier } },
  ];
  const parallels = [
    {
      first: [s0.from, s0.to] as [Pt, Pt],
      second: [s2.to, s2.from] as [Pt, Pt],
      reason: tr('обе параллельны {{0}}', [label(s0.parallel)]),
    },
    {
      first: [s1.from, s1.to] as [Pt, Pt],
      second: [s3.to, s3.from] as [Pt, Pt],
      reason: tr('обе параллельны {{0}}', [label(s1.parallel)]),
    },
  ];
  const names = [...proof.points, ...reserved, point];
  const derivation = both(proof, { carrier, figure: null, points: known, parallels, names }, hub, other, point);
  if (!derivation) return null;
  const why = tr('Отрезки {{0}} и {{1}} — диагонали параллелограмма {{2}}, поэтому их прямые пересекаются.', [
    label(hub),
    label(other),
    quadName,
  ]);
  return {
    steps: [midlines, meetingStep(proof, carrier, hub, other, point, why, given), ...derivation.steps],
    values: derivation.values,
    names: [...reserved, point, ...derivation.aux],
  };
}

/** A midline read from its other end: the triangle is named from the common vertex along it. */
function reverse(side: Side): Side {
  const [v, x, y] = side.triangle;
  return { from: side.to, to: side.from, triangle: [v, y, x], parallel: [side.parallel[1], side.parallel[0]] };
}

/** The closing step: K₁ divides the hub in K's ratio, so K₁ = K, and the three ratios at K. */
function commonPoint(
  proof: SchoolProof,
  ends: readonly Seg[],
  hub: number,
  third: number,
  k: Pt,
  k1: Pt,
  values: readonly Rad[],
): SolutionStep {
  const [from, to] = ends[hub];
  const part = (seg: Seg, at: Pt) => `\\dfrac{${texSegment(seg[0], at)}}{${texSegment(at, seg[1])}}`;
  const name = displayName(k.name),
    again = displayName(k1.name);
  const lines = [
    `${part(ends[hub], k)}=${part(ends[hub], k1)}=${radToTex(values[hub])}`,
    `${texPoint(k1)}=${texPoint(k)}`,
    ends.map((seg, i) => `${part(seg, k)}=${radToTex(values[i])}`).join(',\\quad '),
  ];
  const others = ends
    .filter((_, i) => i !== hub)
    .map(label)
    .join(tr(' и '));
  const note = fitNote(
    tr(
      'Точки {{0}} и {{1}} лежат на отрезке {{2}} и делят его в одном и том же отношении, считая от {{3}}, — значит, совпадают. Поэтому {{4}} проходят через {{5}}: все три отрезка пересекаются в одной точке. Отрезок {{6}} делится ею так же, как точкой {{7}}.',
      [name, again, label([from, to]), displayName(from.name), others, name, label(ends[third]), again],
    ),
  );
  return proof.step(tr('Три отрезка проходят через точку {{0}}', [name]), lines, note, [
    ...ends.map(([p, q], i) => segmentCue(p, q, (['a', 'b', 'aux'] as const)[i])),
    { kind: 'point', at: k.position, label: name, color: 'result' },
  ]);
}
