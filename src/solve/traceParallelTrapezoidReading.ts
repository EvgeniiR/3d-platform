import { tr } from '../i18n/messages';
import { displayName, radToTex } from '../math/format';
import { RAD_ONE, radCmp, radDiv, radEq, radFromInt, radSign, radSub, type Rad } from '../math/rad';
import { vAdd, vEq, vLen, vScale, vSub, type V3 } from '../math/vec3';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { parallelFaceIndices, parallelSegmentsPremise, type FigureReading } from './figureParallels';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import { segmentCue, texPoint } from './tracePrimitives';
import type { BuiltPoint } from './traceTypes';
import { fitsNote, type Cue, type GivenPlane, type Pt, type SolutionStep, type SolveInput } from './types';

type Line = readonly [Pt, Pt];
const same = (a: Pt, b: Pt) => vEq(a.position, b.position);
const sameLine = ([a, b]: Line, [c, d]: Line) => (same(a, c) && same(b, d)) || (same(a, d) && same(b, c));
const labelledLine = (points: readonly Pt[]) => points.map(texPoint).join('');
const plain = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const atShare = ([a, b]: Line, t: Rad) => vAdd(a.position, vScale(vSub(b.position, a.position), t));
const length = ([a, b]: Line) => vLen(vSub(b.position, a.position));
const ratio = (part: Line, full: Line) => `\\dfrac{${labelledLine(part)}}{${labelledLine(full)}}`;
const line = (points: Line) => `\\overleftrightarrow{${labelledLine(points)}}`;
const half = radDiv(RAD_ONE, radFromInt(2))!;

function placedShare(point: Pt, edge: Line, source: { readonly on: Line; readonly share: Rad }): Rad | undefined {
  if (!sameLine(edge, source.on)) return;
  const share = same(edge[0], source.on[0]) ? source.share : radSub(RAD_ONE, source.share);
  if (radSign(share) > 0 && radCmp(share, RAD_ONE) < 0 && vEq(point.position, atShare(edge, share))) return share;
}

function builtPoint(route: ConstructionRoute, built: BuiltPoint) {
  return route.known.find(({ point }) => vEq(point.position, built.at))?.point;
}

function derivedShare(proof: ConstructionRatios, point: Pt, edge: Line) {
  const read = proof.ratios.find(({ corner }) => same(corner, point));
  return read && placedShare(point, edge, { on: read.edge, share: read.t });
}

function pointCue(point: Pt): Cue {
  return { kind: 'point', label: plain([point]), at: point.position, color: 'result' };
}

function faceCue(points: readonly Pt[]): Cue {
  return { kind: 'polygon', label: plain(points), points: points.map(({ position }) => position), color: 'aux' };
}

function inside(cycle: readonly V3[], points: readonly Pt[]) {
  return points.every(({ position }) => cycle.some((at) => vEq(at, position)));
}

function matches(from: V3, to: V3, [a, b]: Line) {
  return (vEq(from, a.position) && vEq(to, b.position)) || (vEq(from, b.position) && vEq(to, a.position));
}

/** Name the native face that supports each side using the same edge provenance as the walk. */
function contourChords(input: SolveInput, route: ConstructionRoute, polygon: readonly V3[], closing: SolutionStep) {
  const placed = polygon.map((at) => route.known.find(({ point }) => vEq(point.position, at)));
  if (placed.some((entry) => !entry || entry.how.kind === 'vertex')) return;
  const chords = placed.flatMap((first, index) => {
    const second = placed[(index + 1) % placed.length];
    if (!first || !second || first.how.kind === 'vertex' || second.how.kind === 'vertex') return [];
    const ends = [...first.how.on, ...second.how.on];
    const cycle = input.faces?.find((face) => inside(face, ends));
    const names = cycle?.map((at) => input.allPoints?.find((point) => vEq(point.position, at)));
    if (!names || !names.every((point): point is Pt => !!point)) return [];
    const chord: Line = [first.point, second.point];
    return [{ line: `[${labelledLine(chord)}]\\subset(${labelledLine(names)})`, cue: segmentCue(...chord, 'result') }];
  });
  if (chords.length !== polygon.length) return;
  return {
    ...closing,
    lines: [
      chords
        .slice(0, 2)
        .map(({ line }) => line)
        .join(',\\quad '),
      chords
        .slice(2)
        .map(({ line }) => line)
        .join(',\\quad '),
      ...closing.lines,
    ],
    cues: [...closing.cues, ...chords.map(({ cue }) => cue)],
  };
}

/** A midsegment reaches the centre of a native face; reflection and a parallel face carry the trace to the remaining edges. */
function reflectedFaceTrace(
  figure: FigureReading,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  through: Line,
  direction: Line,
  polygon: readonly V3[],
): SolutionStep[] | undefined {
  const diagonallyReached = route.built.find(
    ({ kind, how }) => kind === 'aux' && how.kind === 'parallel' && how.carrier.kind === 'section',
  );
  const reflected = route.built.find(({ kind, how }) => kind === 'corner' && how.kind === 'join' && how.carrier.kind === 'face');
  const transverse = route.built.find(({ kind, how }) => kind === 'corner' && how.kind === 'parallel' && how.carrier.kind === 'face');
  if (!diagonallyReached || !reflected || !transverse || route.built.length !== 3) return;
  const diagonal = diagonallyReached.how,
    top = reflected.how,
    side = transverse.how;
  if (diagonal.kind !== 'parallel' || top.kind !== 'join' || side.kind !== 'parallel' || !diagonal.named || !side.named) return;
  if (!sameLine(direction, diagonal.named) || !sameLine(through, [diagonal.through, side.through])) return;
  const x = builtPoint(route, diagonallyReached),
    p = builtPoint(route, reflected),
    q = builtPoint(route, transverse);
  if (!x || !p || !q || !top.through.some((point) => same(point, x)) || !top.through.some((point) => same(point, side.through))) return;
  if (!sameLine(side.named, [diagonal.through, p]) || !inside(polygon, [diagonal.through, side.through, p, q])) return;

  const K = diagonal.through,
    L = side.through;
  const k = route.known.find(({ point }) => same(point, K))?.how;
  const l = route.known.find(({ point }) => same(point, L))?.how;
  if (k?.kind !== 'given' || l?.kind !== 'given') return;
  const common = diagonal.on.find((point) => k.on.some((end) => same(point, end)));
  if (!common) return;
  const d = diagonal.on.find((point) => !same(point, common));
  const b = k.on.find((point) => !same(point, common));
  const opposite = l.on.find((point) => !d || !same(point, d));
  const left = top.on.find((point) => !same(point, common));
  if (!d || !b || !left || !opposite || !sameLine(l.on, [d, opposite]) || !sameLine(direction, [b, d]) || !sameLine(top.on, [common, left]))
    return;
  const other = side.on.find((point) => !same(point, opposite));
  if (!other || !sameLine(side.on, [opposite, other])) return;
  const kShare = placedShare(K, [common, b], k),
    lShare = placedShare(L, [d, opposite], l);
  const pShare = derivedShare(proof, p, [common, left]),
    qShare = derivedShare(proof, q, [opposite, other]);
  if (!kShare || !lShare || !pShare || !qShare || !radEq(kShare, half) || !radEq(lShare, pShare)) return;

  const matchedFaces = parallelFaceIndices(figure.templateId, figure.vertices.length, true).some((pair) =>
    pair.some(
      (face, i) =>
        inside(
          face.map((index) => figure.vertices[index]),
          [common, b, left],
        ) &&
        inside(
          pair[1 - i].map((index) => figure.vertices[index]),
          [opposite, other, d],
        ),
    ),
  );
  const face = top.carrier.points;
  const native = (point: Pt) => figure.vertices.findIndex((at) => vEq(at, point.position));
  const declaredParallel = (a: Pt, b: Pt, c: Pt, d: Pt) => {
    const indices = [native(a), native(b), native(c), native(d)];
    return (
      indices.every((index) => index >= 0) && parallelSegmentsPremise(figure, [indices[0], indices[1]], [indices[2], indices[3]], () => '')
    );
  };
  if (
    !matchedFaces ||
    face.length !== 4 ||
    !inside(
      face.map(({ position }) => position),
      [common, d, left, opposite],
    ) ||
    !declaredParallel(common, left, d, opposite) ||
    !declaredParallel(common, b, opposite, other) ||
    !vEq(vSub(left.position, common.position), vSub(d.position, opposite.position)) ||
    !vEq(x.position, atShare([common, d], half)) ||
    !vEq(x.position, atShare([left, opposite], half)) ||
    !vEq(x.position, atShare([L, p], half))
  )
    return;
  const scale = radDiv(radSub(RAD_ONE, lShare), lShare);
  if (
    !scale ||
    radEq(scale, RAD_ONE) ||
    !proof.similarities.some(
      ({ first: [a, b], second: [c, d], k }) =>
        (matches(a, b, [L, q]) && matches(c, d, [K, p]) && radEq(k, scale)) ||
        (matches(c, d, [L, q]) && matches(a, b, [K, p]) && radEq(k, radDiv(RAD_ONE, scale)!)),
    )
  )
    return;
  if (
    !vEq(vSub(q.position, opposite.position), vScale(vSub(K.position, common.position), scale)) ||
    !vEq(vSub(q.position, L.position), vScale(vSub(K.position, p.position), scale))
  )
    return;

  const from = (a: Pt, b: Pt) => labelledLine([a, b]);
  const exactLength = (segment: Line) => {
    const value = length(segment);
    return value ? `=${radToTex(value)}` : '';
  };
  return [
    {
      id: 'traces-section-face-centre',
      title: tr('Центр грани в секущей плоскости'),
      lines: [
        `\\alpha=(${texPoint(K)},${texPoint(L)}\\parallel ${from(b, d)})`,
        `${from(common, d)}\\cap ${from(left, opposite)}=${texPoint(x)}`,
        `${from(common, K)}=\\dfrac{${from(common, b)}}2,\\quad ${from(common, x)}=\\dfrac{${from(common, d)}}2`,
        `${from(K, x)}\\parallel ${from(b, d)},\\quad ${texPoint(x)}\\in\\alpha`,
      ],
      note: tr(
        'Пусть {{0}} — центр параллелограмма {{1}}, середина его диагоналей. В треугольнике {{2}} точки {{3}} и {{0}} — середины сторон. Средняя линия {{4}} параллельна {{5}}, поэтому лежит в секущей плоскости.',
        [plain([x]), plain(face), plain([common, b, d]), plain([K]), plain([K, x]), plain([b, d])],
      ),
      cues: [
        faceCue(face),
        segmentCue(common, b),
        segmentCue(common, d),
        segmentCue(left, opposite),
        segmentCue(b, d),
        segmentCue(K, x, 'result'),
        pointCue(K),
        pointCue(x),
      ],
      defines: plain([x]),
    },
    {
      id: 'traces-section-reflected-trace',
      title: tr('Симметрия относительно точки {{0}}', [plain([x])]),
      lines: [`${line([L, x])}\\cap[${from(left, common)}]=${texPoint(p)}`, `${from(common, p)}=${from(d, L)}${exactLength([d, L])}`],
      note: tr(
        'Отразим {{0}} относительно центра {{1}}. Противоположное ребро {{2}} содержит образ {{3}}, а прямая {{4}} — след секущей плоскости на грани {{5}}.',
        [plain([L]), plain([x]), plain([left, common]), plain([p]), plain([L, p]), plain(face)],
      ),
      cues: [
        faceCue(face),
        segmentCue(d, opposite),
        segmentCue(left, common),
        segmentCue(L, p, 'result'),
        pointCue(L),
        pointCue(x),
        pointCue(p),
      ],
      defines: plain([p]),
      dependsOn: ['traces-section-face-centre'],
    },
    {
      id: 'traces-section-opposite-face-similarity',
      title: tr('След на параллельной грани'),
      lines: [
        `(${labelledLine([left, common, b])})\\parallel(${labelledLine([d, opposite, other])})`,
        `${from(L, q)}\\parallel ${from(K, p)},\\quad ${line([L, q])}\\cap[${from(opposite, other)}]=${texPoint(q)}`,
        `\\triangle ${labelledLine([opposite, L, q])}\\sim\\triangle ${labelledLine([common, p, K])}`,
        `${from(opposite, L)}=${from(d, opposite)}-${from(d, L)}${exactLength([opposite, L])},\\quad ${from(common, K)}=\\dfrac{${from(common, b)}}{2}${exactLength([common, K])}`,
        `${ratio([opposite, q], [common, K])}=${ratio([opposite, L], [common, p])}=${radToTex(scale)}`,
        `${from(opposite, q)}=${radToTex(scale)}\\cdot ${from(common, K)}${exactLength([opposite, q])}`,
      ],
      note: tr(
        'На противоположной грани через {{0}} проводим след параллельно {{1}} до ребра {{2}}, получаем {{3}}. Стороны двух треугольников попарно параллельны, поэтому они подобны, и по известным длинам находим {{4}}.',
        [plain([L]), plain([K, p]), plain([opposite, other]), plain([q]), plain([opposite, q])],
      ),
      cues: [
        faceCue(side.carrier.points),
        segmentCue(K, p, 'a'),
        segmentCue(L, q, 'a'),
        segmentCue(opposite, L),
        segmentCue(opposite, q),
        segmentCue(common, p),
        segmentCue(common, K),
        pointCue(L),
        pointCue(q),
        pointCue(K),
        pointCue(p),
      ],
      defines: plain([q]),
      dependsOn: ['traces-section-reflected-trace'],
    },
  ];
}

/** Both sides of the cut are traces parallel to a shared side of native triangles. */
function triangularFaceTraces(route: ConstructionRoute, proof: ConstructionRatios, through: Line, direction: Line, polygon: readonly V3[]) {
  if (route.built.length !== 2) return;
  const land = (start: Pt, built: BuiltPoint) => {
    const how = built.how;
    if (
      built.kind !== 'corner' ||
      how.kind !== 'parallel' ||
      how.carrier.kind !== 'face' ||
      how.carrier.points.length !== 3 ||
      !how.named ||
      !sameLine(how.named, direction) ||
      !same(start, how.through)
    )
      return;
    const p = builtPoint(route, built);
    const source = route.known.find(({ point }) => same(point, start))?.how;
    if (!p || source?.kind !== 'given') return;
    const corner = how.carrier.points.find((point) => !direction.some((vertex) => same(vertex, point)));
    if (!corner || !direction.every((end) => how.carrier.points.some((point) => same(point, end)))) return;
    const a = direction.find((end) => sameLine(source.on, [corner, end]));
    const b = direction.find((end) => !a || !same(a, end));
    if (!a || !b || !sameLine(how.on, [corner, b])) return;
    const share = placedShare(start, [corner, a], source),
      pShare = derivedShare(proof, p, [corner, b]);
    if (!share || !pShare || !radEq(share, pShare)) return;
    const vectorScale = vScale(vSub(b.position, a.position), share);
    if (!vEq(vSub(p.position, start.position), vectorScale)) return;
    return { start, p, a, b, corner, share, face: how.carrier.points };
  };
  const first = route.built.flatMap((built) => land(through[0], built) ?? [])[0];
  const second = route.built.flatMap((built) => land(through[1], built) ?? [])[0];
  if (
    !first ||
    !second ||
    same(first.corner, second.corner) ||
    radEq(first.share, second.share) ||
    !inside(polygon, [first.start, first.p, second.start, second.p])
  )
    return;
  const steps: SolutionStep[] = [
    {
      id: 'traces-section-paired-triangles',
      title: tr('Параллельные следы в двух гранях'),
      lines: [
        `\\alpha=(${texPoint(first.start)},${texPoint(second.start)}\\parallel ${labelledLine(direction)})`,
        ...[first, second].flatMap(({ start, p, a, b, corner, share }) => [
          `${labelledLine([start, p])}\\parallel ${labelledLine(direction)},\\quad ${texPoint(p)}\\in[${labelledLine([corner, b])}]`,
          `\\triangle ${labelledLine([corner, start, p])}\\sim\\triangle ${labelledLine([corner, a, b])}`,
          `${ratio([corner, p], [corner, b])}=${ratio([start, p], [a, b])}=${ratio([corner, start], [corner, a])}=${radToTex(share)}`,
        ]),
      ],
      note: tr(
        'В гранях {{0}} и {{1}} проводим через {{2}} и {{3}} параллели к {{4}}. Они пересекают рёбра {{5}} и {{6}} в точках {{7}} и {{8}} соответственно. В каждой грани подобие даёт и долю ребра, и длину основания сечения в долях {{4}}.',
        [
          plain(first.face),
          plain(second.face),
          plain([first.start]),
          plain([second.start]),
          plain(direction),
          plain([first.corner, first.b]),
          plain([second.corner, second.b]),
          plain([first.p]),
          plain([second.p]),
        ],
      ),
      cues: [
        segmentCue(...direction),
        ...[first, second].flatMap(({ face, start, p, corner, a, b }) => [
          faceCue(face),
          segmentCue(corner, a),
          segmentCue(corner, b),
          segmentCue(start, p, 'result'),
          pointCue(start),
          pointCue(p),
        ]),
      ],
      definedPoints: [plain([first.p]), plain([second.p])],
    },
  ];
  return steps;
}

/** Replace only the fully accounted construction prefix; measurement still reads the original exact shares. */
export function readParallelTrapezoidConstruction(
  input: SolveInput,
  given: GivenPlane,
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  steps: SolutionStep[],
): SolutionStep[] {
  if (given.form !== 'parallel-line' || polygon.length !== 4 || proof.missing.length || proof.continuation.length) return steps;
  const closedAt = steps.findIndex(({ id }) => id === 'traces-close');
  if (closedAt < 1) return steps;
  const constructionIds = new Set([...route.steps, ...proof.derived.flatMap(({ steps }) => steps)].map(({ id }) => id));
  if (
    steps.slice(0, closedAt).some(({ id }) => !constructionIds.has(id)) ||
    steps.slice(closedAt + 1).some(({ id }) => constructionIds.has(id))
  )
    return steps;
  const [a, b] = given.through;
  if (!a || !b || !given.lines[0]) return steps;
  const compact =
    (figure && reflectedFaceTrace(figure, route, proof, [a, b], given.lines[0], polygon)) ??
    triangularFaceTraces(route, proof, [a, b], given.lines[0], polygon);
  if (!compact || compact.some(({ note, lines }) => !note || !fitsNote(note) || physicalRows(lines) > STEP_ROW_LIMIT)) return steps;
  const close = contourChords(input, route, polygon, steps[closedAt]);
  if (!close) return steps;
  const removed = new Set(steps.slice(0, closedAt).map(({ id }) => id));
  return [
    ...compact,
    { ...close, dependsOn: [compact.at(-1)!.id] },
    ...steps
      .slice(closedAt + 1)
      .map((step) =>
        step.dependsOn?.some((id) => removed.has(id))
          ? { ...step, dependsOn: [...new Set(step.dependsOn.map((id) => (removed.has(id) ? close.id : id)))] }
          : step,
      ),
  ];
}
