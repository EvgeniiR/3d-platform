import { tr } from '../i18n/messages';
/**
 * Trace-local ratio derivations from construction provenance and planar similarity.
 * Exact coordinates identify the edge and certify every derived share; an unsupported
 * corner is listed as missing rather than supplied by another proof engine (D-069).
 */

import { displayName, plainName, radToPlain } from '../math/format';
import { parseExact } from '../math/parse';
import { type Rad, radAdd, radDiv, radEq, radFromInt, radSub } from '../math/rad';
import { type V3, vDot, vEq, vParallel, vSub } from '../math/vec3';
import { readFigure, parallelSegmentsPremise, type FigureReading } from './figureParallels';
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
import { lettersBeforeIntroduction } from './tracePrimitives';
import { combineSteps, segmentCue, segmentTitle, texPoint } from './tracePrimitives';
const SEARCHABLE_FACES = 6;

import { placeByTrace, type Placement, type SimilarityClaim, type SimilarityContext } from './traceSimilarity';
interface RecordedSimilarity {
  first: [V3, V3];
  second: [V3, V3];
  k: Rad;
  step: SolutionStep;
  triangles: [string, string];
  shared: boolean;
}
import { type BuiltPoint } from './traceTypes';
import { type Cue, type Pt, type SolutionStep, type SolveInput, fitsNote } from './types';

interface CornerRatio {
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
  /** Starts whose share of the whole edge is already shown before the final part-to-part conversion. */
  closing?: { id: string; shareStarts: Pt[] };
  /** For a classification whose construction needs the landing and its supporting relations. */
  placement?: { step: SolutionStep; replaces?: string[] };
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
  /** The derivation's signed edge share, including on an extension of the edge. */
  placement?: Placement;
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

/** The corners of a face or a section in the order of its boundary: consecutive pairs are its sides. */
function sides(carrier: CarrierRef): [Pt, Pt][] {
  return carrier.points.map((point, index) => [point, carrier.points[(index + 1) % carrier.points.length]] as [Pt, Pt]);
}

/**
 * The ratios in which the corners of the construction divide the edges they lie on.
 *
 * `route` is the trace construction the section is drawn by. `options.names` are the points whose
 * letters the caller has already settled;
 * `options.figure` is the template reading the planar engine takes its equal and parallel edges from.
 * `options.quick` keeps to similarities that need no auxiliary line
 * in the planar engine and no segment–plane argument, whose search over the planes and projections of a figure costs seconds a corner on a hexagonal prism. With `options.stopAtMissing` the walk ends at
 * the first corner nothing derives: a caller that needs every corner (`deriveSectionCorners`) does not pay
 * for the search on the rest.
 */
export function constructionRatios(
  input: SolveInput,
  route: ConstructionRoute,
  options: { figure: FigureReading | null; names: Pt[]; stopAtMissing?: boolean; quick?: boolean },
): ConstructionRatios {
  const { figure } = options;
  /** Scene vertices that belong to a face of the current figure. */
  const sceneVertices = new Set((input.scene?.points ?? []).filter((point) => point.role === 'vertex').map((point) => point.id));
  const vertices: readonly Pt[] = (input.allPoints ?? []).filter(
    (point) => sceneVertices.has(point.id) && (input.faces ?? []).some((face) => face.some((at) => vEq(at, point.position))),
  );
  // One point per place: the figure's vertices first, then the scene's points, then what the construction named.
  const pool: Pt[] = [...vertices, ...options.names, ...(input.allPoints ?? []), ...route.known.map((entry) => entry.point)];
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
  const continuation: { point: Pt; steps: SolutionStep[] }[] = [];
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
    if (built.vertexIncidenceProved) continue;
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
      vertices.findIndex((vertex) => vertex.id === edgeEnds[0]!.id) <= vertices.findIndex((vertex) => vertex.id === edgeEnds[1]!.id);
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
          placement: { edge: ends, t },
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
      closing?: CornerRatio['closing'],
      placement?: CornerRatio['placement'],
    ): void => {
      placed.set(key(corner), { edge: ends, t });
      stepOf.set(key(corner), steps.at(-1)!.id);
      ratios.push({ corner, edge: ends, t, steps, shape, ...(closing ? { closing } : {}), ...(placement ? { placement } : {}) });
      derived.push({ point: corner, steps, placement: { edge: ends, t }, ...records, ...(built.stepId ? { stepId: built.stepId } : {}) });
    };

    // 0. One lemma about the trace that drew the corner: the triangle it cuts off and the one of the segment it was drawn parallel to.
    const similar = lemmaFor(corner, ends, t, how, false);
    if (similar) {
      const placement = similar.placementLines ? { step: { ...similar.step, lines: similar.placementLines } } : undefined;
      accept([similar.step], similar.shape, recordsOf(similar, built, how), undefined, placement);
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
      const closing = closingStep(corner, ends, derivation.closing, [
        ...route.steps.slice(0, Math.max(firstMention(route.steps, corner), 0) + 1),
        ...derivation.steps,
      ]);
      const isSegment = (pair: [Pt, Pt], a: Pt, b: Pt) =>
        (pair[0].id === a.id && pair[1].id === b.id) || (pair[0].id === b.id && pair[1].id === a.id);
      const shareStarts = ends.filter((start, index) =>
        derivation.stepClaims.some(
          (claim) =>
            claim.kind === 'ratio' &&
            isSegment(claim.first, start, corner) &&
            isSegment(claim.second, ...ends) &&
            radEq(claim.value, index === 0 ? t : radSub(ONE, t)),
        ),
      );
      const landing = derivation.symmetricLandings.find(
        ({ point, edge }) => vEq(point.position, corner.position) && isSegment(edge, ...ends),
      );
      const symmetry = landing && derivation.steps.find((step) => step.id === landing.stepId);
      const placement =
        landing && symmetry ? { step: { ...symmetry, title: landing.title, lines: landing.lines }, replaces: [closing.id] } : undefined;
      accept([...derivation.steps, closing], [...derivation.shape, 'closing'], undefined, { id: closing.id, shareStarts }, placement);
      continue;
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
function closingStep(corner: Pt, ends: [Pt, Pt], lines: string[], dependsOn: SolutionStep[]): SolutionStep {
  const note = tr('Из подобия и параллельности прямых находим, в каком отношении вершина {{0}} делит ребро {{1}}.', [
    displayName(corner.name),
    segmentTitle(ends[0], ends[1]),
  ]);
  const cues: Cue[] = [
    segmentCue(ends[0], ends[1]),
    { kind: 'point', at: corner.position, label: displayName(corner.name), color: 'result' },
  ];
  const title = tr('Отношение на ребре {{0}}', [segmentTitle(ends[0], ends[1])]);
  const dependencies = { dependsOn: dependsOn.map((step) => step.id) };
  return { id: `section-ratio-${plainName(corner.name)}`, title, lines, note, cues, ...dependencies };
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
      const hint = tr(' Почему след проходит через {{0}}, — на следующем шаге.', [name]);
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
 * A measurement that uses trace ratios to locate its corners can place those derivations at their trace steps too.
 */
export function withTraceVertexProofs(
  route: ConstructionRoute,
  result: ConstructionRatios,
  placeEdgeRatios = false,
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
  const earlyRatios = placeEdgeRatios && result.continuation.length === 0;
  for (const item of result.derived) {
    if (earlyRatios || item.steps[0]?.id.startsWith('trace-vertex-')) need(item);
  }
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

/** Incidence already follows from the defining point's established membership in a parallel native edge. */
function directVertexIncidence(input: SolveInput, route: ConstructionRoute, built: BuiltPoint): boolean {
  const via = built.via;
  if (!via || built.vertexIncidenceProved) return true;
  if (via.kind === 'join') {
    if (via.through.some((point) => vEq(point.position, built.at))) return true;
    // Two established points of the same edge define that edge's line, including its endpoints.
    return sides(via.carrier).some(
      (ends) =>
        ends.some((point) => vEq(point.position, built.at)) &&
        via.through.every((point) => {
          if (ends.some((end) => vEq(end.position, point.position))) return true;
          const known = route.known.find((entry) => vEq(entry.point.position, point.position));
          return (
            known && known.how.kind !== 'vertex' && known.how.on.every((end) => ends.some((vertex) => vEq(vertex.position, end.position)))
          );
        }),
    );
  }
  if (vEq(via.through.position, built.at)) return true;
  const known = route.known.find((entry) => vEq(entry.point.position, via.through.position));
  if (!known) return false;
  const on =
    known.how.kind === 'vertex'
      ? sides(via.carrier).find(
          (ends) => ends.some((point) => vEq(point.position, via.through.position)) && ends.some((point) => vEq(point.position, built.at)),
        )
      : known.how.on;
  if (!on) return false;
  if (!on.some((point) => vEq(point.position, built.at))) return false;
  const figure = readFigure(input.scene, input.faces ?? []);
  if (!figure) return false;
  const indices = (ends: readonly Pt[]) => ends.map((point) => figure.vertices.findIndex((at) => vEq(at, point.position)));
  const edge = indices(on),
    along = indices(via.along);
  if ([...edge, ...along].some((index) => index < 0)) return false;
  const same = edge.every((index) => along.includes(index));
  return (
    same ||
    parallelSegmentsPremise(
      figure,
      edge as [number, number],
      along as [number, number],
      (index) => input.allPoints?.find((point) => vEq(point.position, figure.vertices[index]))?.name ?? '',
    ) !== null
  );
}

/** A trace may claim a vertex incidence only after its definition or a printable lemma establishes it. */
export function withVertexProofs(input: SolveInput, route: ConstructionRoute): SolutionStep[] | null {
  const figure = readFigure(input.scene, input.faces ?? []);
  const result = constructionRatios(input, route, { figure, names: [], quick: true });
  const proved = withTraceVertexProofs(route, result);
  const vertices = route.built.filter((built) => built.kind === 'vertex' && built.via);
  if (
    vertices.some(
      (built) =>
        !directVertexIncidence(input, route, built) &&
        !result.derived.some(
          (item) =>
            vEq(item.point.position, built.at) &&
            item.steps[0]?.id.startsWith('trace-vertex-') &&
            item.steps.every((step) => proved.steps.some((printed) => printed.id === step.id)),
        ),
    )
  )
    return null;
  return proved.steps;
}
