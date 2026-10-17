import { tr } from '../i18n/messages';
/**
 * Where a corner of a section lies on its edge, derived from the construction (stage 7, D3).
 *
 * The trace method draws the section by its own construction: every corner inside an edge is the
 * meeting of that edge with a trace drawn through known points (or parallel to a known line). The
 * geometric method does not need to guess the share in which the corner divides the edge and then
 * check it — the construction is the premise, and similar triangles give the share:
 *
 * 1. the planar ratio engine on the construction's own provenance (`planarRatio.ts`);
 * 2. else the central symmetry of the figure, which maps a derived corner to the opposite one;
 * 3. else the segment–plane argument for that edge (`segmentPlaneSchool.ts`).
 *
 * Coordinates only name the edge and certify (D-069): a share the argument derives is compared with
 * the exact one, and a disagreement is `missing`, never a printed claim. A corner none of the three
 * reaches is `missing` too, and the caller falls back to its own search.
 */

import { displayName, plainName, radToPlain } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radAdd, radDiv, radEq, radFromInt, radSub } from '../math/rad';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vMid, vParallel, vScale, vSub } from '../math/vec3';
import { readFigure, type FigureReading } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import {
  carrierName,
  inPlaneOf,
  planarRatio,
  relevantKnown,
  type CarrierRef,
  type KnownPoint,
  type ParallelPremise,
  type PointHow,
} from './planarRatio';
import type { StepKind } from './routes';
import { lettersBeforeIntroduction } from './schoolFinish';
import { type SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, segmentTitle, texPoint, texSegment } from './schoolText';
import { edgeMeetingArgument, SEARCHABLE_FACES } from './segmentPlaneSchool';

import { placeByTrace, type Placement, type SimilarityClaim, type SimilarityContext } from './traceSimilarity';
import type { RecordedSimilarity } from './schoolProofState';
import { traceConstruction } from './traces';
import { type BuiltPoint } from './traceTypes';
import { type Cue, type Pt, type SolutionStep, type SolveInput, fitsNote } from './types';

export interface CornerRatio {
  /** The corner, under the letter the construction gave it. */
  corner: Pt;
  /** The edge it lies on, by its ends (vertices of the figure). */
  edge: [Pt, Pt];
  /** The exact share `edge[0]corner / edge[0]edge[1]`. */
  t: Rad;
  /** The derivation and the step that closes it; the construction's own steps are not in it. */
  steps: SolutionStep[];
  /** The kinds of the steps, for the route's cost. */
  shape: StepKind[];
}

interface MissingCorner {
  corner: Pt;
  edge: [Pt, Pt];
  reason: string;
}

/** Steps the walk derived about a point, with the step of the route that introduced it (the steps stand right after it). */
interface DerivedItem {
  point: Pt;
  steps: SolutionStep[];
  stepId?: string;
  /** What the item's lemma proved, for the lengths that follow from it. */
  similarities?: RecordedSimilarity[];
  constructed?: { ends: [V3, V3, V3, V3]; step: SolutionStep }[];
  /** The facts the item's lemma printed, structured, when a lemma about the trace derived it (tests check them against the positions). */
  claims?: SimilarityClaim[];
}

export interface ConstructionRatios {
  ratios: CornerRatio[];
  missing: MissingCorner[];
  /**
   * Everything the walk derived, in the order it derived it: each corner's ratio, the lemma that places an
   * auxiliary point a later lemma reads, and the proof that a trace passes through a vertex.
   */
  derived: DerivedItem[];
  /** What the derived steps proved that a later length may cite instead of proving it again, and the parallels the traces were drawn by. */
  similarities: RecordedSimilarity[];
  constructed: { ends: [V3, V3, V3, V3]; step: SolutionStep }[];
  /** Steps that place a point beyond a side of a regular hexagon, by the point; the ratios of the corners rest on them. */
  continuation: { point: Pt; steps: SolutionStep[] }[];
}

/** The first step of the construction that writes the point in one of its lines, or -1. */
function firstMention(steps: readonly SolutionStep[], point: Pt): number {
  return steps.findIndex((step) => mentions(step, point));
}

function mentions(step: SolutionStep, point: Pt): boolean {
  const tex = texPoint(point).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(?<![A-Za-z\\\\])${tex}(?![A-Za-z0-9_])`);
  return step.lines.some((line) => pattern.test(line));
}

export interface ConstructionRoute {
  steps: SolutionStep[];
  known: KnownPoint[];
  built: BuiltPoint[];
}

const ONE = radFromInt(1);
const TWO = radFromInt(2);

const sameLine = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => {
  const direction = vSub(b.position, a.position);
  return vParallel(direction, vSub(d.position, c.position)) && vIsZero(vCross(direction, vSub(c.position, a.position)));
};

/** An exterior triangle of a regular hexagon fixes the ratio on an extended side. */
function hexagonContinuation(proof: SchoolProof, point: Pt): { how: PointHow; steps: SolutionStep[] } | null {
  const base = proof.regularBase;
  if (!base || base.vertices.length !== 6) return null;
  // Both bases of a prism are regular hexagons: a trace drawn on the upper one meets the continuation of its side the same way.
  const rings = proof.templateId === 'prism' ? [base.vertices, proof.vertices.slice(6, 12) as Pt[]] : [base.vertices];
  for (const hexagon of rings) {
    for (let start = 0; start < 6; start++) {
      for (const direction of [1, -1]) {
        const ring = Array.from({ length: 4 }, (_, index) => hexagon[(start + index * direction + 12) % 6]);
        const [a, b, c, d] = ring;
        if (!vEq(point.position, vAdd(a.position, vScale(vSub(b.position, a.position), TWO))) || !sameLine(c, d, c, point)) continue;
        const triangle: Cue = { kind: 'polygon', points: [b, c, point].map((p) => p.position), color: 'aux' };
        const step = proof.step(
          tr('Равносторонний треугольник за стороной основания'),
          [
            `\\angle ${texPoint(c)}${texPoint(b)}${texPoint(point)}=\\angle ${texPoint(b)}${texPoint(c)}${texPoint(point)}=180^\\circ-120^\\circ=60^\\circ`,
            `${texSegment(b, point)}=${texSegment(b, c)}=${texSegment(a, b)},\\qquad ${texSegment(a, point)}=2${texSegment(a, b)}`,
          ],
          tr(
            'Внутренние углы правильного шестиугольника равны 120°. Продолжения двух сторон образуют с промежуточной стороной треугольник с двумя углами по 60°, поэтому он равносторонний. Точка на продолжении отсекает ещё одну сторону основания.',
          ),
          [triangle, segmentCue(a, point)],
        );
        return { how: { kind: 'given', on: [a, b], share: TWO }, steps: [step] };
      }
    }
  }
  return null;
}

/** The corners of a face or a section in the order of its boundary: consecutive pairs are its sides. */
function sides(carrier: CarrierRef): [Pt, Pt][] {
  return carrier.points.map((point, index) => [point, carrier.points[(index + 1) % carrier.points.length]] as [Pt, Pt]);
}

/**
 * The ratios in which the corners of the construction divide the edges they lie on.
 *
 * `route` is the trace construction the section is drawn by. `options.names` are the points whose
 * letters the caller has already settled (the figure's vertices come from `options.proof`);
 * `options.figure` is the template reading the planar engine takes its equal and parallel edges from.
 * Without `options.proof` only the first derivation is tried. `options.quick` keeps to the similarities that need no search: no auxiliary line
 * in the planar engine and no segment–plane argument, whose search over the planes and projections of a figure costs seconds a corner on a hexagonal prism. With `options.stopAtMissing` the walk ends at
 * the first corner nothing derives: a caller that needs every corner (`deriveSectionCorners`) does not pay
 * for the search on the rest.
 */
export function constructionRatios(
  input: SolveInput,
  route: ConstructionRoute,
  options: { figure: FigureReading | null; names: Pt[]; proof?: SchoolProof; stopAtMissing?: boolean; quick?: boolean },
): ConstructionRatios {
  const { proof, figure } = options;
  const field = planeOfSlot(input, 'plane');
  /** The figure's vertices: the proof's own, or — for a figure the school proof does not cover — the scene's vertex points. */
  const sceneVertices = new Set((input.scene?.points ?? []).filter((point) => point.role === 'vertex').map((point) => point.id));
  const vertices: readonly Pt[] =
    proof?.vertices ??
    (input.allPoints ?? []).filter(
      (point) => sceneVertices.has(point.id) && (input.faces ?? []).some((face) => face.some((at) => vEq(at, point.position))),
    );
  // One point per place: the figure's vertices first, then the scene's points, then what the construction named.
  const pool: Pt[] = [
    ...vertices,
    ...(proof?.points ?? []),
    ...options.names,
    ...(input.allPoints ?? []),
    ...route.known.map((entry) => entry.point),
  ];
  const canon = (point: Pt): Pt => pool.find((other) => vEq(other.position, point.position)) ?? point;
  const canonicalHow = (how: PointHow): PointHow => {
    const carrier = (value: CarrierRef): CarrierRef => ({ ...value, points: value.points.map(canon) });
    if (how.kind === 'vertex') return how;
    if (how.kind === 'given') return { ...how, on: how.on.map(canon) as [Pt, Pt] };
    if (how.kind === 'join')
      return { ...how, through: how.through.map(canon) as [Pt, Pt], on: how.on.map(canon) as [Pt, Pt], carrier: carrier(how.carrier) };
    return {
      ...how,
      through: canon(how.through),
      along: how.along.map(canon) as [Pt, Pt],
      on: how.on.map(canon) as [Pt, Pt],
      carrier: carrier(how.carrier),
      ...(how.named ? { named: how.named.map(canon) as [Pt, Pt] } : {}),
    };
  };
  const known = new Map<string, KnownPoint>();
  /** When the walk put the point on the board; what the figure and the statement give is there from the start. */
  const rank = new Map<string, number>();
  for (const vertex of vertices) {
    known.set(vertex.id, { point: vertex, how: { kind: 'vertex' } });
    rank.set(vertex.id, -1);
  }
  route.known.forEach((entry, index) => {
    const point = canon(entry.point);
    if (!known.has(point.id)) {
      known.set(point.id, { point, how: canonicalHow(entry.how) });
      rank.set(point.id, index);
    }
  });
  // The statement's own points (a midpoint, a point cut in a ratio) are premises of the construction, defined by their division.
  for (const point of proof?.points ?? []) {
    const at = canon(point);
    const division = proof?.divisionOf(point);
    if (known.has(at.id) || !division || proof?.isNative(point)) continue;
    known.set(at.id, { point: at, how: { kind: 'given', on: [canon(division.a), canon(division.b)], share: division.t } });
    rank.set(at.id, -1);
  }
  const continuation: { point: Pt; steps: SolutionStep[] }[] = [];
  if (proof) {
    for (const entry of known.values()) {
      if (entry.how.kind === 'vertex' || proof.isNative(entry.point)) continue;
      const extension = hexagonContinuation(proof, entry.point);
      if (extension) {
        entry.how = extension.how;
        continuation.push({ point: entry.point, steps: extension.steps });
      }
    }
  }
  /**
   * What a corner's derivation may rest on: the points on the board when the walk reached it, and
   * only those whose provenance is on the board too. A derivation that used a point drawn later
   * would be printed before the step that draws it.
   */
  const boardAt = (limit: number): KnownPoint[] => {
    const onBoard = new Map([...known].filter(([id]) => (rank.get(id) ?? limit + 1) <= limit));
    for (let shrunk = true; shrunk;) {
      shrunk = false;
      for (const [id, entry] of onBoard) {
        const how = entry.how;
        const named =
          how.kind === 'vertex'
            ? []
            : [...how.on, ...(how.kind === 'join' ? how.through : how.kind === 'parallel' ? [how.through, ...how.along] : [])];
        if (named.some((point) => !onBoard.has(point.id))) {
          onBoard.delete(id);
          shrunk = true;
        }
      }
    }
    return [...onBoard.values()];
  };
  const names = [...new Map([...pool, ...[...known.values()].map((entry) => entry.point)].map((point) => [point.id, point])).values()];

  /**
   * Where the points the derivations read stand on their edges: the statement's own, and what earlier
   * lemmas placed. Keyed by position, since one place has one point.
   */
  const placed = new Map<string, Placement>();
  const key = (point: Pt): string => `${radToPlain(point.position.x)}|${radToPlain(point.position.y)}|${radToPlain(point.position.z)}`;
  for (const entry of known.values())
    if (entry.how.kind === 'given') placed.set(key(entry.point), { edge: entry.how.on, t: entry.how.share });
  // The statement's points that the construction only refers to (the end of a segment a plane is parallel to) divide a segment as their definition says.
  for (const point of input.allPoints ?? []) {
    const def = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
    if (placed.has(key(point)) || !def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && def.kind !== 'on-line')) continue;
    const ends = [def.a, def.b]
      .map((id) => (input.allPoints ?? []).find((candidate) => candidate.id === id))
      .map((end) => (end ? canon(end) : undefined));
    if (!ends[0] || !ends[1]) continue;
    try {
      const share =
        def.kind === 'midpoint'
          ? radDiv(ONE, TWO)
          : def.kind === 'on-line'
            ? parseExact(def.t)
            : radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
      if (share) placed.set(key(point), { edge: [ends[0], ends[1]], t: share });
    } catch {
      /* a definition with no exact share places nothing */
    }
  }
  /** The figure's vertices in the order of the figure's own reading, which the lemma tier counts edges in. */
  const aligned = figure ? figure.vertices.map((at) => vertices.find((vertex) => vEq(vertex.position, at))) : [];
  const traceTier: SimilarityContext | null =
    figure && aligned.every((vertex) => vertex !== undefined)
      ? { figure, vertices: aligned as Pt[], placement: (point) => placed.get(key(point)) ?? null }
      : null;

  const ratios: CornerRatio[] = [];
  const missing: MissingCorner[] = [];
  /** The letters the drawing already uses beyond the figure's own: the construction's points and what earlier corners drew. */
  const taken = [...known.values()]
    .filter((entry) => entry.how.kind !== 'vertex')
    .map((entry) => ({ at: entry.point.position, name: entry.point.name }));
  /** The id of the step that placed each point a lemma placed: what the next lemma that reads it depends on. */
  const stepOf = new Map<string, string>();
  /** What the walk derived, in the order it derived it, each item with the step of the route it stands after. */
  const derived: DerivedItem[] = [];
  /** An auxiliary point is derived when a later lemma reads it, so its lemma waits here until one does. */
  const waiting = new Map<string, DerivedItem>();
  const lemmaFor = (point: Pt, ends: [Pt, Pt], t: Rad, how: Extract<PointHow, { kind: 'join' | 'parallel' }>, vertex: boolean) => {
    if (!traceTier) return null;
    const found = placeByTrace(
      traceTier,
      { point, edge: ends, t, how, ...(vertex ? { vertex: true } : {}) },
      `${vertex ? 'trace-vertex' : 'trace-similarity'}-${plainName(point.name)}`,
    );
    if (!found) return null;
    const after = found.reads.flatMap((read) => stepOf.get(key(read)) ?? []);
    if (after.length > 0) found.step.dependsOn = [...new Set([...(found.step.dependsOn ?? []), ...after])];
    for (const read of found.reads) {
      const pending = waiting.get(key(read));
      if (pending) {
        derived.push(pending);
        waiting.delete(key(read));
      }
    }
    return found;
  };
  /** The parallel a trace was drawn by: the trace's own step is the proof of it. */
  const constructedOf = (
    built: BuiltPoint,
    how: Extract<PointHow, { kind: 'join' | 'parallel' }>,
  ): NonNullable<DerivedItem['constructed']> => {
    const own = built.stepId ? route.steps.find((step) => step.id === built.stepId) : undefined;
    return how.kind === 'parallel' && how.named && own
      ? [{ ends: [how.through.position, built.at, how.named[0].position, how.named[1].position] as [V3, V3, V3, V3], step: own }]
      : [];
  };
  /** The similarity a lemma proved and the parallel the trace was drawn by, as the proof records them. */
  const recordsOf = (
    found: NonNullable<ReturnType<typeof lemmaFor>>,
    built: BuiltPoint,
    how: Extract<PointHow, { kind: 'join' | 'parallel' }>,
  ): Pick<DerivedItem, 'similarities' | 'constructed' | 'claims'> => {
    const similarities: RecordedSimilarity[] = [];
    if (found.similar) {
      const { first, second, k, triangles, shared } = found.similar;
      for (const [i, j] of [[1, 2]])
        similarities.push({
          first: [first[i].position, first[j].position],
          second: [second[i].position, second[j].position],
          k,
          step: found.step,
          triangles,
          shared,
        });
    }
    const constructed = constructedOf(built, how);
    return { similarities, constructed, claims: found.claims };
  };
  /** The names the figure and the statement give; every other letter a derivation writes must be introduced by a step. */
  const sceneNames = new Set([...(input.allPoints ?? []), ...vertices].map((point) => plainName(point.name)));
  /**
   * A fallback derivation is printed only if it stays consistent with the construction it stands in: no step
   * of it replaces a step of the route under the same id with other lines (it would silently drop the route's
   * version and the points that version introduced), and it writes no letter before a step introduces it.
   */
  const consistent = (steps: readonly SolutionStep[], stepId: string | undefined): boolean => {
    for (const step of steps) {
      const own = route.steps.find((candidate) => candidate.id === step.id);
      if (own && own.lines.join('\n') !== step.lines.join('\n')) return false;
    }
    const at = stepId ? route.steps.findIndex((step) => step.id === stepId) : -1;
    // The steps that put a point beyond a side of a regular hexagon introduce their letters where the point is first met.
    const standing = [...(at >= 0 ? route.steps.slice(0, at + 1) : route.steps), ...continuation.flatMap((group) => group.steps)];
    const earlier = derived
      .filter((item) => !stepId || route.steps.findIndex((step) => step.id === item.stepId) <= at)
      .flatMap((item) => item.steps);
    const base = lettersBeforeIntroduction([...standing, ...earlier], sceneNames);
    return lettersBeforeIntroduction([...standing, ...earlier, ...steps], sceneNames).every((letter) => base.includes(letter));
  };
  for (const built of route.built) {
    const via = built.kind === 'vertex' ? built.via : built.how;
    if (!via || (via.kind !== 'join' && via.kind !== 'parallel')) continue;
    /** An auxiliary point or a vertex the trace reaches: only the lemma about the trace, never the other tiers. */
    const lemmaOnly = built.kind !== 'corner';
    const corner = canon({ id: `trace-${plainName(built.label.display)}`, name: plainName(built.label.display), position: built.at });
    const edgeEnds = built.edge.map(
      (at) => vertices.find((vertex) => vEq(vertex.position, at)) ?? pool.find((other) => vEq(other.position, at)),
    );
    if (!edgeEnds[0] || !edgeEnds[1]) {
      if (!lemmaOnly) missing.push({ corner, edge: [corner, corner], reason: 'the edge has no vertices' });
      continue;
    }
    // The end that comes first among the figure's vertices is the start of the share, as in the figure's own edge list.
    const ordered =
      (proof?.vertices ?? []).findIndex((vertex) => vertex.id === edgeEnds[0]!.id) <=
      (proof?.vertices ?? []).findIndex((vertex) => vertex.id === edgeEnds[1]!.id);
    const ends: [Pt, Pt] = ordered ? [edgeEnds[0], edgeEnds[1]] : [edgeEnds[1], edgeEnds[0]];
    const along = vSub(ends[1].position, ends[0].position);
    const t = radDiv(vDot(vSub(corner.position, ends[0].position), along), vDot(along, along));
    if (lemmaOnly) {
      const lemma = t
        ? lemmaFor(corner, ends, t, canonicalHow(via) as Extract<PointHow, { kind: 'join' | 'parallel' }>, built.kind === 'vertex')
        : null;
      if (!lemma || !t) continue;
      if (built.kind === 'aux') {
        placed.set(key(corner), { edge: ends, t });
        stepOf.set(key(corner), lemma.step.id);
        waiting.set(key(corner), {
          point: corner,
          steps: [lemma.step],
          ...recordsOf(lemma, built, canonicalHow(via) as Extract<PointHow, { kind: 'join' | 'parallel' }>),
          ...(built.stepId ? { stepId: built.stepId } : {}),
        });
      } else {
        derived.push({
          point: corner,
          steps: [lemma.step],
          ...recordsOf(lemma, built, canonicalHow(via) as Extract<PointHow, { kind: 'join' | 'parallel' }>),
          ...(built.stepId ? { stepId: built.stepId } : {}),
        });
      }
      continue;
    }
    const rest = t && radSub(ONE, t);
    const expected = t && rest ? radDiv(t, rest) : null;
    const entry = known.get(corner.id);
    if (!t || !expected) {
      missing.push({ corner, edge: ends, reason: 'the share is not exact' });
      continue;
    }
    if (!entry || (entry.how.kind !== 'join' && entry.how.kind !== 'parallel')) {
      missing.push({ corner, edge: ends, reason: 'the construction does not name the corner' });
      continue;
    }
    const how = entry.how;
    /** A corner derived: the ratio, its place for the lemmas that read it, and the step it stands after. */
    const accept = (
      steps: SolutionStep[],
      shape: StepKind[],
      records: Pick<DerivedItem, 'similarities' | 'constructed' | 'claims'> = { constructed: constructedOf(built, how) },
    ): void => {
      placed.set(key(corner), { edge: ends, t });
      stepOf.set(key(corner), steps.at(-1)!.id);
      ratios.push({ corner, edge: ends, t, steps, shape });
      derived.push({ point: corner, steps, ...records, ...(built.stepId ? { stepId: built.stepId } : {}) });
    };

    // 0. One lemma about the trace that drew the corner: the triangle it cuts off and the one of the segment it was drawn parallel to.
    const similar = lemmaFor(corner, ends, t, how, false);
    if (similar) {
      accept([similar.step], similar.shape, recordsOf(similar, built, how));
      continue;
    }

    // 1. The planar ratio engine on the construction's own provenance.
    const parallels: ParallelPremise[] = [];
    if (how.kind === 'parallel') {
      if (!how.along.every((point) => inPlaneOf(how.carrier, point.position))) {
        const edge = sides(how.carrier).find(([a, b]) =>
          vParallel(vSub(b.position, a.position), vSub(how.along[1].position, how.along[0].position)),
        );
        // The trace step states it: the cutting plane meets the face in a line parallel to the edge of the face that is parallel to the line it was drawn parallel to.
        if (edge)
          parallels.push({
            first: [how.through, corner],
            second: edge,
            reason: tr('след секущей плоскости на грани {{0}} параллелен {{1}}', [
              carrierName(how.carrier),
              segmentTitle(edge[0], edge[1]),
            ]),
          });
      }
    }
    const everything = boardAt(rank.get(corner.id) ?? Infinity);
    const result = planarRatio({
      carrier: how.carrier,
      points: relevantKnown(everything, how.carrier),
      figure,
      names,
      ...(parallels.length > 0 ? { parallels } : {}),
      ...((input.faces?.length ?? 0) > SEARCHABLE_FACES || options.quick ? { auxiliaryLine: false } : {}),
      target: { kind: 'division', from: ends[0], point: corner, to: ends[1] },
    });
    const derivation = result.ok
      ? result.derivations.find((candidate) => radEq(candidate.value, expected) && consistent(candidate.steps, built.stepId))
      : undefined;
    if (derivation) {
      const closing = closingStep(proof, corner, ends, derivation.closing, [
        ...route.steps.slice(0, Math.max(firstMention(route.steps, corner), 0) + 1),
        ...derivation.steps,
      ]);
      accept([...derivation.steps, closing], [...derivation.shape, 'closing']);
      continue;
    }

    // 2. Central symmetry of the figure, from a corner already derived: one step, shorter than any argument of its own.
    const mirrored = proof && typeof field !== 'string' ? symmetricRatio(proof, field.through, corner, ends, t, ratios) : null;
    if (mirrored && consistent(mirrored, built.stepId)) {
      accept(mirrored, ['lemma']);
      continue;
    }
    // 3. The segment–plane argument for this edge.
    if (proof && !options.quick) {
      const meeting = edgeMeetingArgument(proof, input, ends[0], ends[1], corner.name, taken);
      if (typeof meeting !== 'string' && radEq(meeting.value, expected) && consistent(meeting.steps, built.stepId)) {
        taken.push(...meeting.introduced);
        // Each corner closes with its own step: the ids of the segment–plane steps name the segment, not the corner.
        const own = meeting.steps.map((step) =>
          step.id === 'segment-plane-ratio' ? { ...step, id: `segment-plane-ratio-${plainName(corner.name)}` } : step,
        );
        accept(own, [...meeting.shape]);
        continue;
      }
    }

    missing.push({ corner, edge: ends, reason: result.ok ? 'no derivation gives the exact share' : result.error });
    if (options.stopAtMissing) break;
  }
  return {
    ratios,
    missing,
    derived,
    similarities: derived.flatMap((item) => item.similarities ?? []),
    constructed: derived.flatMap((item) => item.constructed ?? []),
    continuation,
  };
}

/**
 * The step that ends a corner's derivation: the ratio the engine's lemmas produced, said as the
 * place of the corner on its edge. The proof's step id keeps it unique per corner.
 */
function closingStep(proof: SchoolProof | undefined, corner: Pt, ends: [Pt, Pt], lines: string[], dependsOn: SolutionStep[]): SolutionStep {
  const note = tr('Из подобия и доказанных параллельностей находим, в каком отношении вершина {{0}} делит ребро {{1}}.', [
    displayName(corner.name),
    segmentTitle(ends[0], ends[1]),
  ]);
  const cues: Cue[] = [
    segmentCue(ends[0], ends[1]),
    { kind: 'point', at: corner.position, label: displayName(corner.name), color: 'result' },
  ];
  const title = tr('Отношение на ребре {{0}}', [segmentTitle(ends[0], ends[1])]);
  const dependencies = { dependsOn: dependsOn.map((step) => step.id) };
  if (proof) return proof.step(title, lines, note, cues, dependencies);
  return { id: `section-ratio-${plainName(corner.name)}`, title, lines, note, cues, ...dependencies };
}

/**
 * The corner opposite to a derived one through the centre of the figure divides the opposite edge
 * in the mirrored share. Needs the centre in the cutting plane (it is the midpoint of two given
 * points), which the step states.
 */
function symmetricRatio(
  proof: SchoolProof,
  selected: Pt[],
  corner: Pt,
  ends: [Pt, Pt],
  t: Rad,
  ratios: CornerRatio[],
): SolutionStep[] | null {
  const symmetry = proof.centerOfSymmetry();
  if (!symmetry) return null;
  const pair = selected.flatMap((a, index) =>
    selected
      .slice(index + 1)
      .filter((b) => vEq(vMid(a.position, b.position), symmetry.point.position))
      .map((b) => [a, b] as [Pt, Pt]),
  )[0];
  const opposite = ratios.find((previous) => vEq(vMid(previous.corner.position, corner.position), symmetry.point.position));
  if (!pair || !opposite) return null;
  const [firstA, firstB] = opposite.edge;
  const reversed =
    vEq(vMid(firstA.position, ends[1].position), symmetry.point.position) &&
    vEq(vMid(firstB.position, ends[0].position), symmetry.point.position) &&
    radEq(t, radSub(ONE, opposite.t));
  const same =
    vEq(vMid(firstA.position, ends[0].position), symmetry.point.position) &&
    vEq(vMid(firstB.position, ends[1].position), symmetry.point.position) &&
    radEq(t, opposite.t);
  if (!reversed && !same) return null;
  const step = proof.step(
    tr('Противоположные вершины сечения'),
    [
      `${texPoint(symmetry.point)}\\in ${texSegment(pair[0], pair[1])}\\subset\\alpha`,
      `${texSegment(ends[0], corner)}=${texSegment(reversed ? firstB : firstA, opposite.corner)},\\qquad ${texSegment(corner, ends[1])}=${texSegment(opposite.corner, reversed ? firstA : firstB)}`,
    ],
    tr(
      'Центр фигуры — середина отрезка между заданными противоположными вершинами, поэтому лежит в секущей плоскости. Центральная симметрия сохраняет эту плоскость, переводит одно боковое ребро в противоположное и сохраняет отношения его частей.',
    ),
    [
      segmentCue(pair[0], symmetry.point),
      segmentCue(symmetry.point, pair[1]),
      segmentCue(opposite.corner, symmetry.point, 'result'),
      segmentCue(symmetry.point, corner, 'result'),
      { kind: 'point', at: symmetry.point.position, label: displayName(symmetry.point.name), color: 'aux' },
    ],
    { dependsOn: opposite.steps.map((previous) => previous.id) },
  );
  return combineSteps(symmetry.steps, [step]);
}

/**
 * The corners of a section as points of the proof: the proof's own point where there is one
 * (`existing`), else the point that divides the corner's edge in the derived ratio, certified by the
 * derivation. 'incomplete' when a corner has neither; 'renamed' when the proof already had a point
 * there under another letter than the one the construction's steps use.
 */
export function certifiedCorners(
  proof: SchoolProof,
  polygon: readonly V3[],
  labels: readonly string[],
  existing: readonly (Pt | null)[],
  ratios: readonly CornerRatio[],
): (Pt | null)[] | 'incomplete' | 'renamed' {
  const at = polygon.map((corner, index) =>
    existing[index] ? null : (ratios.find((ratio) => vEq(ratio.corner.position, corner)) ?? undefined),
  );
  if (at.some((ratio) => ratio === undefined)) return 'incomplete';
  const points = polygon.map((_, index): Pt | null => {
    const ratio = at[index];
    if (!ratio) return existing[index];
    const point = proof.divide(ratio.edge[0], ratio.edge[1], ratio.t, labels[index]);
    proof.certifyDivision(point, ratio.edge[0], ratio.edge[1], ratio.t, ratio.steps, ratio.steps.at(-1));
    return point;
  });
  return points.some((point, index) => point && at[index] && plainName(point.name) !== labels[index]) ? 'renamed' : points;
}

/**
 * The route's steps with what was derived about each point set right after the step of the route that introduced it
 * (`firstMention` for a point the route's steps never reached), and before any later step that draws through it.
 */
function interleave(route: ConstructionRoute, result: ConstructionRatios): SolutionStep[] {
  const placed = route.steps.map((step): SolutionStep[] => [step]);
  const place = (point: Pt, group: SolutionStep[], stepId?: string): void => {
    const own = stepId ? route.steps.findIndex((step) => step.id === stepId) : -1;
    const index = own >= 0 ? own : firstMention(route.steps, point);
    placed[index >= 0 ? index : placed.length - 1].push(...group);
  };
  for (const item of result.derived) place(item.point, item.steps, item.stepId);
  for (const group of result.continuation) place(group.point, group.steps);
  // A trace step does not claim «C ∈ MX» for a vertex the proof that follows it places on the trace: it points at that proof,
  // where the sentence fits.
  const proved = route.steps.map((step, index) =>
    result.derived
      .filter((item) => item.stepId === step.id && item.steps[0]?.id.startsWith('trace-vertex-'))
      .map((item) => ({ index, point: item.point, name: displayName(item.point.name) })),
  );
  proved.forEach((items, index) => {
    for (const { point, name } of items) {
      const claim = new RegExp(`^${texPoint(point).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\\\in (?:[A-Z](?:_\\{\\d\\})?'?){2}$`);
      const hint = tr(' Почему след проходит через {{0}}, — в следующем шаге.', [name]);
      const own = placed[index][0];
      placed[index][0] = { ...own, lines: own.lines.filter((line) => !claim.test(line)) };
      if (own.note !== undefined && fitsNote(own.note + hint)) placed[index][0] = { ...placed[index][0], note: own.note + hint };
    }
  });
  return combineSteps(...placed);
}

/**
 * The route's steps with the proof that each trace passes through a vertex set right after the trace step that claims it
 * (with the lemmas that proof reads), and the rest of the derivation left for the caller to place after the construction.
 */
export function withTraceVertexProofs(
  route: ConstructionRoute,
  result: ConstructionRatios,
): { steps: SolutionStep[]; rest: ConstructionRatios } {
  const at = (item: DerivedItem) => route.steps.findIndex((step) => step.id === item.stepId);
  /** The items set early, each with the trace step it stands after: the lemmas a proof reads stand with it, where the trace has met the line they place. */
  const early = new Map<DerivedItem, string | undefined>();
  const need = (item: DerivedItem, after: string | undefined = item.stepId): boolean => {
    if (early.has(item)) return true;
    const wanted = item.steps.flatMap((step) => step.dependsOn ?? []);
    const before = result.derived.filter((other) => other !== item && other.steps.some((step) => wanted.includes(step.id)));
    // A lemma that reads a point derived after the trace step stays with the rest of the derivation.
    if (at(item) < 0 || before.some((other) => at(other) < 0 || at(other) > at(item) || !need(other, after))) return false;
    early.set(item, after);
    return true;
  };
  for (const item of result.derived) if (item.steps[0]?.id.startsWith('trace-vertex-')) need(item);
  const placed = {
    ...result,
    continuation: [],
    derived: result.derived.filter((item) => early.has(item)).map((item) => ({ ...item, stepId: early.get(item) })),
  };
  return {
    steps: interleave(route, placed),
    rest: { ...result, derived: result.derived.filter((item) => !early.has(item)) },
  };
}

/**
 * A construction task draws its auxiliary section by traces and measures nothing, so it carries no ratios. A trace that
 * the steps say passes through a vertex still gets its proof where the givens alone give it (a midpoint, a vertex): the
 * proof stands right after the step that claims it. A claim that would need the place of a corner derived first stays a claim.
 */
export function withVertexProofs(input: SolveInput, route: ConstructionRoute): SolutionStep[] {
  const figure = readFigure(input.scene, input.faces ?? []);
  const result = constructionRatios(input, route, { figure, names: [], quick: true });
  const vertices = route.built.filter((built) => built.kind === 'vertex' && built.via);
  const onlyProofs: ConstructionRatios = {
    ...result,
    continuation: [],
    derived: result.derived.filter(
      (item) => vertices.some((built) => vEq(built.at, item.point.position)) && item.steps.every((step) => !step.dependsOn?.length),
    ),
  };
  return interleave(route, onlyProofs);
}

/**
 * The corners of a section located by the construction: the construction's steps, with a ratio
 * derived for every corner no point of the proof stands on, and those corners as points of the proof.
 *
 * `polygon` is the section in the order the argument names it, `labels` the plain letters it gives
 * the corners, `existing` the proof's own point at each corner, or null. All or nothing: a section
 * with one corner the derivations do not reach is not drawn half by construction and half by search —
 * the caller finds every corner its own way then. Of the routes the trace method has, the first that
 * reaches every corner wins (the cheapest first).
 */
export function deriveSectionCorners(
  proof: SchoolProof,
  input: SolveInput,
  polygon: readonly V3[],
  labels: readonly string[],
  existing: readonly (Pt | null)[],
): { points: (Pt | null)[]; steps: SolutionStep[] } | null {
  const constructed = traceConstruction(
    input,
    polygon.map((at, index) => ({ at, name: labels[index] })),
  );
  if (!constructed.ok) return null;
  const figure = readFigure(input.scene, input.faces ?? []);
  const routes: ConstructionRoute[] = [
    { steps: constructed.steps, known: constructed.known, built: constructed.built },
    ...constructed.routes.filter((route) => route.steps !== constructed.steps),
  ];
  for (const route of routes) {
    const result = constructionRatios(input, route, { figure, names: proof.points, proof, stopAtMissing: true });
    if (result.missing.length > 0) continue;
    const points = certifiedCorners(proof, polygon, labels, existing, result.ratios);
    if (points === 'incomplete') continue;
    // The steps speak of each corner by the letter the construction gave it: the proof's point has to wear the same one.
    if (points === 'renamed') return null;
    // Each derived step stands right after the step of the route that introduced its point, and before any later step that draws through it:
    // a trace that reaches a vertex only because the corner is a midpoint must come after the proof that it is.
    const steps = interleave(route, result);
    // What the construction proved stays citable by the lengths and parallels that follow.
    for (const similarity of result.similarities) proof.recordSimilarity(similarity);
    for (const drawn of result.constructed) proof.recordConstructionParallel(...drawn.ends, drawn.step);
    return { points, steps };
  }
  return null;
}
