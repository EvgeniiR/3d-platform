import { tr } from '../i18n/messages';
import { displayName, radToTex } from '../math/format';
import { RAD_ONE, radAbs, radCmp, radSign, radSub } from '../math/rad';
import { vEq, type V3 } from '../math/vec3';
import { physicalRows, STEP_ROW_LIMIT } from './claim/stepRows';
import { parallelFaceIndices, type FigureReading } from './figureParallels';
import type { PolygonLabel } from './helpers';
import type { ConstructionRatios, ConstructionRoute } from './sectionVertexRatios';
import { texPoint } from './tracePrimitives';
import { claimFailure, type SimilarityClaim } from './traceSimilarity';
import { fitsNote, type Pt, type SolutionStep } from './types';

type Line = readonly [Pt, Pt];
const tex = (points: readonly Pt[]) => points.map(texPoint).join('');
const plain = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const line = (points: Line) => `\\overleftrightarrow{${tex(points)}}`;
const part = (numerator: Line, denominator: Line) => `\\dfrac{${tex(numerator)}}{${tex(denominator)}}`;
const same = (a: Pt, b: Pt) => vEq(a.position, b.position);
const sameLine = (a: Line, b: Line) => a.every((point) => b.some((end) => same(point, end)));

type Landing = ReturnType<typeof retainedLandings>[number];

/** Read only the original walk's placements and their own checked similarities. */
function retainedLandings(route: ConstructionRoute, proof: ConstructionRatios) {
  return route.built.flatMap((built) => {
    const { how } = built;
    if (built.kind === 'vertex' || (how.kind !== 'parallel' && how.kind !== 'join') || how.carrier.kind !== 'face') return [];
    const placed = proof.derived.find(({ point, stepId }) => vEq(point.position, built.at) && stepId === built.stepId);
    const clauses = placed?.claims;
    const similarity = clauses?.find((claim) => claim.kind === 'homothetic');
    if (!placed?.placement || !clauses || !similarity || claimFailure(similarity) || !sameLine(placed.placement.edge, how.on)) return [];
    return [
      {
        built,
        how,
        point: placed.point,
        placement: placed.placement,
        similarity,
        clauses,
        cues: placed.steps.flatMap(({ cues }) => cues),
      },
    ];
  });
}

/** Print the side named in the corresponding triangles and its exact placement on the supporting edge. */
function parallelLandingRows(landing: Landing, start: Pt, reference: Line) {
  const {
    point,
    placement,
    similarity: { first, second, k },
  } = landing;
  const [corner, from, end] = first;
  const [origin, known, counterpart] = second;
  const matchingSide = placement.edge.find((p) => !same(p, corner));
  if (
    !same(start, from) ||
    !same(point, end) ||
    !sameLine(reference, [known, counterpart]) ||
    !placement.edge.some((p) => same(p, corner)) ||
    !matchingSide
  )
    return undefined;
  const share = same(corner, placement.edge[0]) ? placement.t : radSub(RAD_ONE, placement.t);
  const pastCorner = radSign(share) < 0;
  const pastEnd = radCmp(share, RAD_ONE) > 0;
  const beyond = pastCorner ? corner : pastEnd ? matchingSide : undefined;
  const inside = radSign(share) > 0 && radCmp(share, RAD_ONE) < 0;
  if (landing.built.kind === 'aux' ? !beyond : !inside) return undefined;
  const location = beyond
    ? `${texPoint(beyond)}\\in [${tex([pastCorner ? matchingSide : corner, point])}]`
    : `${texPoint(point)}\\in [${tex(placement.edge)}]`;
  return [
    `\\triangle ${tex(first)}\\sim\\triangle ${tex(second)}`,
    `${part([corner, point], [origin, counterpart])}=${part([corner, start], [origin, known])}=${radToTex(radAbs(k))}`,
    `${part([corner, point], [corner, matchingSide])}=${radToTex(radAbs(share))},\\quad ${location}`,
  ];
}

function crossingRows(landing: Landing, source: Line) {
  const {
    point,
    placement,
    similarity: { first, second, k },
    clauses,
  } = landing;
  const crossed = (ends: Line) =>
    clauses.some(
      (claim: SimilarityClaim) =>
        claim.kind === 'inside-segment' && same(claim.point, point) && sameLine(claim.ends, ends) && !claimFailure(claim),
    );
  if (
    !same(first[0], point) ||
    !same(second[0], point) ||
    !sameLine([first[1], second[1]], placement.edge) ||
    !sameLine([first[2], second[2]], source) ||
    !crossed(placement.edge) ||
    !crossed(source)
  )
    return undefined;
  return [
    `${line(source)}\\cap[${tex(placement.edge)}]=${texPoint(point)}`,
    `\\triangle ${tex(first)}\\sim\\triangle ${tex(second)}`,
    `${part([first[1], point], [point, second[1]])}=${part([first[1], first[2]], [second[1], second[2]])}=${radToTex(radAbs(k))}`,
  ];
}

/** A trace that crosses both a face edge and an extension introduces them together.
 * Later faces then use the same proved placements. The closing contour identifies the remaining sides at once. */
export function readProjectedTraceConstruction(
  figure: FigureReading | null,
  route: ConstructionRoute,
  proof: ConstructionRatios,
  polygon: readonly V3[],
  labels: readonly PolygonLabel[],
): SolutionStep[] | undefined {
  if (!figure || proof.missing.length || proof.continuation.length) return undefined;
  const [opening, ...rest] = route.steps;
  const closing = rest.pop();
  if (!opening?.id.startsWith('traces-face-') || closing?.id !== 'traces-close' || rest.some(({ id }) => !id.startsWith('traces-face-')))
    return undefined;
  const landings = retainedLandings(route, proof);
  if (landings.length !== route.built.length || landings.some(({ built }) => !rest.some(({ id }) => id === built.stepId))) return undefined;
  const groups = rest.flatMap((step) => {
    const items = landings.filter(({ built }) => built.stepId === step.id);
    return items.length ? [{ step, items }] : [];
  });
  if (!groups.some(({ items }) => items.some(({ built }) => built.kind === 'aux') && items.some(({ built }) => built.kind === 'corner')))
    return undefined;

  const known = route.known.filter(({ how }) => how.kind === 'given' || how.kind === 'vertex').map(({ point }) => point);
  const available = (point: Pt) => known.some((other) => same(point, other)) || figure.vertices.some((at) => vEq(at, point.position));
  const support = (at: V3) => {
    if (figure.vertices.some((point) => vEq(point, at))) return [at];
    const placement = route.known.find(({ point }) => vEq(point.position, at))?.how;
    return placement && placement.kind !== 'vertex' ? placement.on.map(({ position }) => position) : [];
  };
  const owns = (face: readonly V3[], at: V3) => {
    const anchors = support(at);
    return anchors.length > 0 && anchors.every((point) => face.some((vertex) => vEq(vertex, point)));
  };
  const parallelFaces = parallelFaceIndices(figure.templateId, figure.vertices.length, true).map(
    ([a, b]) => [a.map((i) => figure.vertices[i]), b.map((i) => figure.vertices[i])] as const,
  );
  const replacement: SolutionStep[] = [opening];
  for (const { step, items } of groups) {
    const [{ how }] = items;
    const face = how.carrier.points;
    const facePositions = face.map(({ position }) => position);
    const carrier = `\\alpha\\cap(${tex(face)})=`;
    const first = items.find(({ built }) => built.kind === 'corner');
    if (
      !first ||
      items.some(
        ({ how }) =>
          !sameFace(
            facePositions,
            how.carrier.points.map(({ position }) => position),
          ),
      )
    )
      return undefined;
    let lines: string[];
    let note: string;
    if (how.kind === 'parallel') {
      const { named, through } = how;
      if (!named || ![through, ...named].every(available) || !owns(facePositions, through.position)) return undefined;
      const opposite = parallelFaces.some(
        ([a, b]) =>
          (sameFace(a, facePositions) && named.every((point) => owns(b, point.position))) ||
          (sameFace(b, facePositions) && named.every((point) => owns(a, point.position))),
      );
      if (!opposite) return undefined;
      const ray = line([through, first.point]);
      const reading = items.map((item) => {
        const placed = item.how;
        if (placed.kind !== 'parallel' || !placed.named || !same(through, placed.through) || !sameLine(named, placed.named))
          return undefined;
        return parallelLandingRows(item, through, named);
      });
      if (!reading.every((rows) => rows !== undefined)) return undefined;
      lines = [
        `${carrier}${ray}\\parallel ${tex(named)}`,
        ...items.map(({ point, placement }) => `${ray}\\cap${line(placement.edge)}=${texPoint(point)}`),
        ...reading.flat(),
      ];
      note = tr(
        'След на противоположной грани проводим через {{0}} параллельно {{1}}. Стороны сравниваемых треугольников попарно параллельны. Отношения длин читаем по долям соответствующих равных рёбер. Направление следа указывает, на каком луче лежит каждая точка.',
        [plain([through]), plain(named)],
      );
    } else {
      if (items.length !== 1 || !how.through.every((point) => available(point) && owns(facePositions, point.position))) return undefined;
      const reading = crossingRows(first, how.through);
      if (!reading) return undefined;
      lines = [reading[0], `${carrier}${line(how.through)}`, ...reading.slice(1)];
      note = tr(
        'Две известные точки задают след {{0}} в этой грани. Поскольку отрезки на параллельных рёбрах лежат по разные стороны от пересекаемого ребра, след пересекает его внутри. Треугольники подобны по вертикальным углам и углам при параллельных прямых.',
        [plain(how.through)],
      );
    }
    if (physicalRows(lines) > STEP_ROW_LIMIT || !fitsNote(note)) return undefined;
    replacement.push({
      ...step,
      id: `${step.id}-placement`,
      lines,
      note,
      cues: [...step.cues, ...items.flatMap(({ cues }) => cues)],
      definedPoints: items.map(({ point }) => plain([point])),
    });
    known.push(...items.map(({ point }) => point));
  }

  // For each side, both proved placements must belong to one native face. Those segments close the convex section.
  const faces = parallelFaces.flatMap(([a, b]) => [a, b]);
  const sides = polygon.map((at, i) => {
    const next = (i + 1) % polygon.length;
    return faces.some((face) => owns(face, at) && owns(face, polygon[next])) ? labels[i].display + labels[next].display : undefined;
  });
  if (sides.some((side) => !side)) return undefined;
  const note = tr(
    'Отрезки {{0}} лежат в гранях и в секущей плоскости. Их замкнутый контур ограничивает всё сечение выпуклого многогранника.',
    [sides.join(', ')],
  );
  return fitsNote(note) ? [...replacement, { ...closing, note }] : undefined;
}

function sameFace(first: readonly V3[], second: readonly V3[]) {
  return first.length === second.length && first.every((at) => second.some((other) => vEq(at, other)));
}
