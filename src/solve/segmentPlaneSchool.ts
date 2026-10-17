import { tr } from '../i18n/messages';
/**
 * “In what ratio the plane divides the segment” and “length to the intersection point” in the
 * geometric method (stage 7, D and E).
 *
 * The textbook argues it in a plane π — the plane of the segment, or a face it is projected onto
 * (§7, example 5, §8, example 4): the trace of the cutting plane α on π is drawn, and the ratio is found
 * there by similarity.
 * - The trace is the trace method's own (`tracesOnPlane`): its steps are printed as they are, not
 *   walked a second time.
 * - The meeting K of that trace with the segment is a point on two lines of π, and the planar
 *   ratio engine (`planarRatio.ts`, which owns the lemmas) derives `SK : KA` from it.
 *
 * Every way of arguing is a route (`routes.ts`), and the cheapest is the default:
 * - `plane`: a face or diagonal section that holds the segment, once per way the trace method
 *   reaches it (§7, example 5 draws through ABC₁D₁ to a point beyond B, then argues in the base);
 * - `projection` (§8, M2): the segment and α projected onto a face along a line parallel to α —
 *   α becomes its trace, and the ratio on the segment is the ratio on its image (§8, example 4, §9, example 4);
 * - `parallel-plane` (§10, example 1): the plane through the premise line parallel to α.
 * Coordinates only pick the carriers and certify (D-069): the printed ratio is compared with the
 * exact meeting of the segment and the plane, and a disagreement is a refusal.
 */

import { displayName, escapeName, lengthAnswer, plainName, radToTex, rootValue } from '../math/format';
import { RAD_ONE, type Rad, radAbs, radAdd, radAsRat, radDiv, radEq, radIsZero, radToNumber } from '../math/rad';
import { parseExact } from '../math/parse';
import { type V3, insideConvex, vAdd, vCross, vDot, vEq, vIsZero, vParallel, vScale, vSub } from '../math/vec3';
import { crossLines } from '../geometry/cross';
import { parallelSegmentsReason, readFigure, type FigureReading } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import { freshPointName, productSubstitutionTex, ratioAnswerTex, type ExactOrApprox } from './helpers';
import { otherMethodsTail } from './methodSupport';
import { planesOf } from './meetingRatioSchool';
import {
  carrierName,
  carrierView,
  inPlaneOf,
  planarRatio,
  relevantKnown,
  type CarrierRef,
  type KnownPoint,
  type PlanarDerivation,
} from './planarRatio';
import { chooseRoute, compareRoutes, pickRoute, routeCost, routeKey, routeLabels, type RouteOption, type StepKind } from './routes';
import { type SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint } from './schoolText';
import { SchoolProofError } from './schoolProofError';
import { divisionRatio, meetingDistance, meetingPointName, segmentMeetsPlane, type SegmentPlaneKind } from './segmentPlane';

import { tracesOnPlane } from './traces';
import { type PlaneTrace } from './traceTypes';
import { getTaskSpec, type Cue, type GivenPlane, type Pt, type Solution, type SolutionStep, type SolveInput, fitNote } from './types';

/** The Russian prepositional-case phrase after «в» (“in”): «грани ABCD» or «диагональном сечении BDD₁B₁». */
const inCarrier = (carrier: CarrierRef): string =>
  carrier.kind === 'section' ? tr('диагональном сечении {{0}}', [carrierName(carrier)]) : tr('грани {{0}}', [carrierName(carrier)]);

/**
 * The school solution of the ratio or the length, or a `SchoolProofError` naming what the
 * argument lacked. `proof` names the figure's vertices and measures the segment.
 */
export function solveSegmentPlaneSchool(kind: SegmentPlaneKind, proof: SchoolProof, input: SolveInput): Solution {
  const refuse = (reason: string): never => {
    throw new SchoolProofError(`${reason} ${otherMethodsTail(kind, 'synthetic')}`);
  };
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') return refuse(field);
  const scene = input.scene;
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const label = `${displayName(a.name)}${displayName(b.name)}`;
  const meeting = segmentMeetsPlane(a.position, b.position, field.plane);
  if (!meeting.ok || meeting.where !== 'inside') {
    return refuse(
      tr(
        'Геометрический метод выводит точку пересечения только внутри отрезка {{0}}: плоскость проходит через его конец или пересекает его продолжение.',
        [label],
      ),
    );
  }
  const exactRatio = divisionRatio(meeting.t);
  if (!scene || !exactRatio?.exact) return refuse(tr('Отношение, в котором плоскость делит отрезок, не удаётся записать точно.'));

  const { options, planes } = meetingRoutes({ kind, proof, input, field, a, b, meeting, exact: exactRatio.exact });
  if (options.length === 0) {
    if (planes === 0)
      return refuse(
        tr(
          'Отрезок {{0}} не лежит ни в грани, ни в диагональном сечении фигуры, а параллельное проектирование на грань не дало вывода отношения.',
          [label],
        ),
      );
    // The engine's own reason (a missing pair of parallel lines, a step limit) is a detail of the search, not of the mathematics: the refusal states the platform's limit only.
    return refuse(
      tr(
        'Отношение, в котором плоскость делит отрезок {{0}}, геометрическое решение площадки пока не выводит: в плоскостях граней и диагональных сечений, где лежит отрезок, нет подобных треугольников, которые его дают, и параллельное проектирование на грань его тоже не даёт.',
        [label],
      ),
    );
  }
  const distinct = distinctArguments(options);
  // One route and no choice to honour: the solution carries no route field, as before routes existed.
  return distinct.length === 1 && !input.route ? distinct[0].solution : chooseRoute(distinct, input.route);
}

/** The most faces a figure may have for the planes and projections to be searched for a derivation once per corner of a section. */
export const SEARCHABLE_FACES = 10;

/** What the routes of one segment and one cutting plane need: the segment's ends, where the plane meets it, and the exact ratio the routes are checked against. */
interface MeetingTask {
  kind: SegmentPlaneKind;
  proof: SchoolProof;
  input: SolveInput;
  field: GivenPlane;
  a: Pt;
  b: Pt;
  meeting: Extract<ReturnType<typeof segmentMeetsPlane>, { ok: true }>;
  exact: Rad;
  /** The letter of the meeting point, when the caller has already named it (a corner of a section); else the letter every method gives it. */
  name?: string;
  /** Points the caller's own drawing already has, with their letters: a trace drawn here takes no auxiliary letter from them. */
  reserved?: readonly { at: V3; name: string }[];
  /** Only the planes of the figure that hold the segment: no projection and no plane through the premise. They are searched over every face and direction, which a figure of many faces cannot afford for each corner of a section. */
  planesOnly?: boolean;
}

/** A route with the points its trace and its lemmas put on the drawing, so that a caller drawing more can avoid their letters. */
type MeetingOption = RouteOption & { introduced?: { at: V3; name: string }[] };

/** Every route that argues the ratio (or the length) on the segment, and how many planes of the figure hold the segment. */
function meetingRoutes(task: MeetingTask): { options: MeetingOption[]; planes: number } {
  const { kind, proof, input, field, a, b, meeting, name } = task;
  const scene = input.scene;
  // The planes of the figure that hold the whole segment: faces first, then the diagonal sections.
  // A point of the scene standing on a vertex (an unrelated one, the same place under another name) does not rename a corner of the plane.
  const corner = (p: Pt): Pt => proof.vertices.find((vertex) => vEq(vertex.position, p.position)) ?? p;
  const figurePlanes = planesOf(proof, input, proof.vertices, null).map(({ carrier, why }) => ({
    carrier: { ...carrier, points: carrier.points.map(corner) },
    why,
  }));
  const planes = figurePlanes.filter(({ carrier }) => inPlaneOf(carrier, a.position) && inPlaneOf(carrier, b.position));

  // A point of the scene standing on a vertex is that vertex under a second name: the argument knows the vertex only.
  const allPoints = (input.allPoints ?? []).filter(
    (p) => proof.vertices.some((v) => v.id === p.id) || !proof.vertices.some((v) => vEq(v.position, p.position)),
  );
  const traceInput: SolveInput = { ...input, allPoints };
  // The letter every method gives the meeting point (`meetingPointName`), so that the answers agree word for word.
  const letter = name ?? meetingPointName([...allPoints, ...Object.values(input.slots).flat()], meeting).name;
  const figure = readFigure(scene, input.faces ?? []);
  // Two points of the scene on one place are one point for the argument: the one the statement speaks of, else the first.
  const spoken = new Set([a, b, ...field.through, ...field.lines.flat(), ...(field.parallelTo ?? [])].map((p) => p.id));
  const given = givenPoints(input, (id) => allPoints.find((p) => p.id === id))
    .sort((x, y) => Number(spoken.has(y.point.id)) - Number(spoken.has(x.point.id)))
    .filter((entry, index, all) => all.findIndex((other) => vEq(other.point.position, entry.point.position)) === index);

  const context: Context = { proof, allPoints, given, figure };
  const options: MeetingOption[] = [];
  for (const plane of planes) {
    const traces = tracesOnPlane(traceInput, plane.carrier, [{ at: meeting.point, name: letter }, ...(task.reserved ?? [])]);
    if (!traces.ok) continue;
    // The cheapest trace is argued in full; another way to the same plane only without an auxiliary line — a
    // detour through more sections that then needs a line of its own is never the simpler argument, and
    // searching for that line is most of the time a refusal takes.
    const cheapest = traces.traces.reduce((best, trace) => (compareRoutes(traceOption(trace), traceOption(best)) < 0 ? trace : best));
    for (const trace of traces.traces) {
      const argued = argue(context, trace, a, b, { at: meeting.point, name: letter }, [], undefined, trace === cheapest);
      if (typeof argued === 'string') continue;
      const { carrier, derivation, meetingPoint } = argued;
      // The exact geometry has the last word (D-069).
      if (!radEq(derivation.value, task.exact)) throw new SchoolProofError(tr('Школьный вывод отношения не подтвердился в точной модели.'));
      const steps: SolutionStep[] = [...trace.steps];
      const shape: StepKind[] = [...trace.shape];
      // A section the trace did not draw in has to be introduced before the argument goes on in it.
      if (
        carrier.kind === 'section' &&
        !trace.steps.some((step) => step.id.startsWith(`traces-section-${plainName(carrierName(carrier))}`))
      ) {
        steps.push(sectionStep(carrier, plane.why, a, b));
        shape.push('diagonal-section');
      }
      steps.push(...derivation.steps);
      shape.push(...derivation.shape);
      const tail = closing(
        kind,
        proof,
        carrier,
        meetingPoint,
        a,
        b,
        derivation.value,
        derivation.closing,
        undefined,
        lemmaWords(derivation.steps),
      );
      steps.push(...tail.steps);
      shape.push('closing');
      const name = carrierName(carrier);
      const own = carrier.kind === 'section' ? routeLabels.section(name) : routeLabels.face(name);
      // The sections the trace passes through on its way, other than the carrier itself.
      const ids = carrier.points.map((p) => p.id);
      const via = trace.route.kind === 'traces' ? trace.route.sections.filter((section) => !sameIds(section, ids)) : [];
      const viaNames = via.map((section) => section.map((id) => displayName(proof.point(id).name)).join(''));
      options.push({
        introduced: [...trace.points.filter((entry) => entry.how.kind !== 'vertex'), ...derivation.aux.map((point) => ({ point }))].map(
          (entry) => ({ at: entry.point.position, name: entry.point.name }),
        ),
        code: { kind: 'plane', points: ids, ...(via.length > 0 ? { via } : {}) },
        label: via.length > 0 ? routeLabels.via(own, viaNames) : own,
        cost: routeCost(shape),
        shape,
        solution: {
          question: getTaskSpec(kind).title,
          steps: combineSteps(steps),
          answerTex: tail.answerTex,
          cues: tail.cues,
          warnings: [],
        },
      });
    }
  }
  // The plane through the premise parallel to α (§10 пр. 1), for a segment in a plane of the figure.
  if (!task.planesOnly)
    options.push(
      ...parallelPlaneRoutes(
        {
          kind,
          proof,
          input: traceInput,
          field,
          a,
          b,
          meeting: { at: meeting.point, name: letter },
          exact: task.exact,
          planes: figurePlanes,
          context,
          reserved: task.reserved,
        },
        planes.map((plane) => plane.carrier),
      ),
    );
  // The parallel projection (§8) onto a face, whether or not the segment lies in a plane of the figure.
  if (!task.planesOnly)
    options.push(
      ...projectionRoutes({
        kind,
        proof,
        input: traceInput,
        field,
        a,
        b,
        meeting: { at: meeting.point, name: letter },
        exact: task.exact,
        planes: figurePlanes,
        context,
        reserved: task.reserved,
      }),
    );
  return { options, planes: planes.length };
}

/**
 * The ratio in which the cutting plane divides the edge `from to`, argued as the segment–plane
 * ratio task is (`solveSegmentPlaneSchool`), with the meeting point called `name`: the steps that
 * draw the trace and derive the ratio, the exact value, and the cheapest route's shape. A string is
 * the reason no route derives it. The section of a polyhedron uses it for a corner no other
 * derivation reaches (`sectionVertexRatios.ts`).
 */
export function edgeMeetingArgument(
  proof: SchoolProof,
  input: SolveInput,
  from: Pt,
  to: Pt,
  name: string,
  reserved: readonly { at: V3; name: string }[] = [],
): { steps: SolutionStep[]; value: Rad; shape: StepKind[]; introduced: { at: V3; name: string }[] } | string {
  const field = planeOfSlot(input, 'plane');
  if (typeof field === 'string') return field;
  const meeting = segmentMeetsPlane(from.position, to.position, field.plane);
  if (!meeting.ok || meeting.where !== 'inside')
    return tr(
      'Геометрический метод выводит точку пересечения только внутри отрезка {{0}}: плоскость проходит через его конец или пересекает его продолжение.',
      [`${displayName(from.name)}${displayName(to.name)}`],
    );
  const exact = divisionRatio(meeting.t)?.exact;
  if (!exact) return tr('Отношение, в котором плоскость делит отрезок, не удаётся записать точно.');
  try {
    // Searching the planes of a figure for a derivation, and the projections after them, is paid once per corner of a section and
    // grows with the faces; a figure of many faces (a prism on a dozen-gon) leaves the corner to the caller's other derivations.
    if ((input.faces?.length ?? 0) > SEARCHABLE_FACES)
      return tr('У фигуры слишком много граней, чтобы искать подобие для каждого ребра сечения.');
    // The planes that hold the edge first; the projections and the plane through the premise only when they give nothing.
    const planesOnly = meetingRoutes({
      kind: 'segment-plane-ratio',
      proof,
      input,
      field,
      a: from,
      b: to,
      meeting,
      exact,
      name,
      reserved,
      planesOnly: true,
    });
    const { options } =
      planesOnly.options.length > 0
        ? planesOnly
        : meetingRoutes({ kind: 'segment-plane-ratio', proof, input, field, a: from, b: to, meeting, exact, name, reserved });
    if (options.length === 0)
      return tr(
        'Отношение, в котором плоскость делит отрезок {{0}}, геометрическое решение площадки пока не выводит: в плоскостях граней и диагональных сечений, где лежит отрезок, нет подобных треугольников, которые его дают, и параллельное проектирование на грань его тоже не даёт.',
        [`${displayName(from.name)}${displayName(to.name)}`],
      );
    const best = pickRoute(distinctArguments(options)) as MeetingOption;
    return { steps: best.solution.steps, value: exact, shape: best.shape, introduced: best.introduced ?? [] };
  } catch (error) {
    if (error instanceof SchoolProofError) return error.message;
    throw error;
  }
}

/** A trace as a route of its own, for the route order. */
const traceOption = (trace: Trace): RouteOption => ({
  code: trace.route,
  label: trace.label,
  cost: routeCost(trace.shape),
  shape: trace.shape,
  solution: { question: '', answerTex: '', cues: [], warnings: [], steps: trace.steps },
});

const sameIds = (x: readonly string[], y: readonly string[]): boolean => x.length === y.length && x.every((id) => y.includes(id));

/**
 * One argument, one route. Two routes whose similarity steps are the same lemmas about the same
 * points are one argument: the dearer one only draws a trace on one more plane before it (the
 * base after the section that already held the ratio). The cheaper stays; a teacher choosing
 * between them would be choosing a line of the drawing, not an argument.
 */
function distinctArguments(options: readonly RouteOption[]): RouteOption[] {
  const byArgument = new Map<string, RouteOption>();
  for (const option of [...options].sort(compareRoutes)) {
    const key = option.solution.steps
      .filter((step) => step.id.startsWith('planar-'))
      .map((step) => step.id)
      .join('|');
    if (key === '' || !byArgument.has(key)) byArgument.set(key || routeKey(option.code), option);
  }
  return [...byArgument.values()];
}

/** What every route's planar argument knows before it starts. */
interface Context {
  proof: SchoolProof;
  allPoints: Pt[];
  given: KnownPoint[];
  figure: FigureReading | null;
}

type Trace = Extract<PlaneTrace, { ok: true }>;

/**
 * The planar argument on the trace's carrier: the meeting of the trace with the segment `from to`,
 * a known point, and the planar engine's ratio `from K : K to`. `extra` are points the route
 * built before (a projection's images); `meeting` the place and letter of K.
 */
function argue(
  context: Context,
  trace: Trace,
  from: Pt,
  to: Pt,
  meeting: { at: V3; name: string; id?: string },
  extra: readonly KnownPoint[] = [],
  maxLemmas?: number,
  auxiliaryLine?: boolean,
): { carrier: CarrierRef; derivation: PlanarDerivation; meetingPoint: Pt } | string {
  const carrier = trace.carrier;
  // Where the trace itself ends on the segment — a segment on an edge — K is a point it found, with its provenance; else K is named here.
  const found = trace.points.find((entry) => vEq(entry.point.position, meeting.at));
  const meetingPoint: Pt = found?.point ?? sceneOrNew(context.allPoints, meeting.at, meeting.name, meeting.id);
  // Known by provenance: the figure's vertices, the statement's points, what the trace found; K is where the trace meets the segment.
  const byId = new Map<string, KnownPoint>();
  for (const point of context.proof.vertices) byId.set(point.id, { point, how: { kind: 'vertex' } });
  for (const entry of context.given) byId.set(entry.point.id, entry);
  for (const entry of trace.points) byId.set(entry.point.id, entry);
  for (const entry of extra)
    if (![...byId.values()].some((known) => vEq(known.point.position, entry.point.position))) byId.set(entry.point.id, entry);
  if (!found) byId.set(meetingPoint.id, { point: meetingPoint, how: { kind: 'join', through: trace.line, on: [from, to], carrier } });
  const points = relevantKnown([...byId.values()], carrier);
  const names = [...new Map([...context.allPoints, ...[...byId.values()].map((entry) => entry.point)].map((p) => [p.id, p])).values()];
  const result = planarRatio({
    carrier,
    figure: context.figure,
    points,
    names,
    target: { kind: 'division', from, point: meetingPoint, to },
    ...(maxLemmas !== undefined ? { maxLemmas } : {}),
    ...(auxiliaryLine === false ? { auxiliaryLine } : {}),
  });
  if (!result.ok) return result.error;
  return { carrier, derivation: result.derivations[0], meetingPoint };
}

/** The meeting point as a point of the argument: the scene's own when one stands there, else a new one with the shared letter. */
function sceneOrNew(known: readonly Pt[], at: V3, name: string, id = 'segment-plane-meeting'): Pt {
  return known.find((p) => vEq(p.position, at)) ?? { id, name, position: at };
}

/** The statement's own points as known points: a midpoint, a point cut in a ratio, a point of a line. */
function givenPoints(input: SolveInput, at: (id: string) => Pt | undefined): KnownPoint[] {
  const out: KnownPoint[] = [];
  for (const scenePoint of input.scene?.points ?? []) {
    const def = scenePoint.def;
    const point = at(scenePoint.id);
    if (!point || scenePoint.role === 'vertex') continue;
    const ends = def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line' ? [at(def.a), at(def.b)] : [];
    if (ends.some((end) => !end)) continue;
    const on = ends as [Pt, Pt];
    switch (def.kind) {
      case 'midpoint':
        out.push({ point, how: { kind: 'given', on, share: parseExact('1/2') } });
        break;
      case 'ratio': {
        const share = radDiv(parseExact(def.m), radAdd(parseExact(def.m), parseExact(def.n)));
        if (share) out.push({ point, how: { kind: 'given', on, share } });
        break;
      }
      case 'on-line':
        out.push({ point, how: { kind: 'given', on, share: parseExact(def.t) } });
        break;
      default:
        break;
    }
  }
  return out;
}

/** «Диагональное сечение BDD₁B₁»: the plane the segment lies in, when no trace step has named it. */
function sectionStep(carrier: CarrierRef, why: string | null, a: Pt, b: Pt): SolutionStep {
  const name = carrierName(carrier);
  const tex = carrier.points.map(texPoint).join('');
  return {
    id: `segment-plane-section-${plainName(name)}`,
    title: tr('Диагональное сечение {{0}}', [name]),
    lines: [`${texPoint(a)},\\ ${texPoint(b)}\\in(${tex})`],
    note: fitNote(
      tr('{{0}} Отрезок {{1}}{{2}} лежит в этой плоскости: оба его конца — её точки.', [
        why ?? tr('{{0}} — диагональное сечение фигуры.', [name]),
        displayName(a.name),
        displayName(b.name),
      ]),
    ),
    cues: [{ kind: 'polygon', points: carrier.points.map((p) => p.position), color: 'aux' }, segmentCue(a, b, 'b')],
    view: carrierView(carrier),
  };
}

/** What the lemmas of a derivation were: read from the ids of its steps, never from their words. */
type LemmaWords = 'similar' | 'parallelogram' | 'both' | null;
function lemmaWords(steps: readonly SolutionStep[]): LemmaWords {
  const similar = steps.some((step) => step.id.startsWith('planar-similar-'));
  const quad = steps.some((step) => step.id.startsWith('planar-parallelogram-') || step.id.startsWith('planar-bisect-'));
  return similar && quad ? 'both' : quad ? 'parallelogram' : similar ? 'similar' : steps.length > 0 ? 'similar' : null;
}

/**
 * The closing step, the answer and the cues of a route; the ratio or the length of `aK`. With
 * `transfer` the ratio was found on the projection `from image to` of the segment, and the step
 * carries it back: parallel projection keeps the ratio of segments of one line.
 */
function closing(
  kind: SegmentPlaneKind,
  proof: SchoolProof,
  carrier: CarrierRef,
  meetingPoint: Pt,
  a: Pt,
  b: Pt,
  value: Rad,
  chain: readonly string[],
  transfer?: { from: Pt; image: Pt; to: Pt },
  /** What found the ratio: similar triangles, a parallelogram, both; null when the meeting point is one the statement gives. */
  byLemmas: LemmaWords = 'similar',
): { steps: SolutionStep[]; answerTex: string; cues: SolutionStep['cues'] } {
  const point = displayName(meetingPoint.name);
  const first = `${escapeName(a.name)}${escapeName(point)}`;
  const second = `${escapeName(point)}${escapeName(b.name)}`;
  const whole = `${escapeName(a.name)}${escapeName(b.name)}`;
  const display = (x: string, y: string): string => `${x}${y}`;
  const start = displayName(a.name);
  const end = displayName(b.name);
  const where = inCarrier(carrier);
  const base = { view: carrierView(carrier) };
  const pointCue: SolutionStep['cues'][number] = { kind: 'point', at: meetingPoint.position, label: point, color: 'result' };
  // The plane the step is looked at across is drawn in it, so the step holds a figure of its own and not only a line (D-060).
  const plane: SolutionStep['cues'][number] = { kind: 'polygon', points: carrier.points.map((p) => p.position), color: 'aux' };
  const moved = transfer && {
    tex: `\\dfrac{${first}}{${second}}=\\dfrac{${texPoint(transfer.from)}${texPoint(transfer.image)}}{${texPoint(transfer.image)}${texPoint(transfer.to)}}`,
    words: tr(
      'При проектировании {{0}} переходит в {{1}} — точку следа α в {{2}} на отрезке {{3}}{{4}}, а отношение отрезков одной прямой сохраняется',
      [point, displayName(transfer.image.name), where, displayName(transfer.from.name), displayName(transfer.to.name)],
    ),
    cues: [
      segmentCue(transfer.from, transfer.to, 'aux'),
      { kind: 'point', at: transfer.image.position, label: displayName(transfer.image.name), color: 'aux' } as SolutionStep['cues'][number],
    ],
  };
  if (kind === 'segment-plane-ratio') {
    const tex = radToTex(value);
    const exact: ExactOrApprox = { exact: value, tex, approx: radToNumber(value) };
    const cues = [segmentCue(a, meetingPoint, 'a'), segmentCue(meetingPoint, b, 'b'), pointCue];
    return {
      steps: [
        {
          ...base,
          id: 'segment-plane-ratio',
          title: tr('Отношение {{0}} : {{1}}', [display(start, point), display(point, end)]),
          lines: moved
            ? [`${texPoint(meetingPoint)}=\\alpha\\cap ${whole}`, ...chain, `${moved.tex}=${tex}`]
            : [`${texPoint(meetingPoint)}=\\alpha\\cap ${whole}`, ...(chain.length > 0 ? chain : [`\\dfrac{${first}}{${second}}=${tex}`])],
          note: fitNote(
            moved
              ? `${moved.words}: ${start}${point} : ${point}${end} = ${displayName(transfer!.from.name)}${displayName(transfer!.image.name)} : ${displayName(transfer!.image.name)}${displayName(transfer!.to.name)}.`
              : byLemmas
                ? byLemmas === 'similar'
                  ? tr('{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}; отношение найдено из подобия треугольников.', [
                      point,
                      where,
                      start,
                      end,
                    ])
                  : byLemmas === 'parallelogram'
                    ? tr('{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}; отношение найдено из параллелограмма.', [
                        point,
                        where,
                        start,
                        end,
                      ])
                    : tr(
                        '{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}; отношение найдено из подобия треугольников и параллелограмма.',
                        [point, where, start, end],
                      )
                : tr('{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}; она задана условием, поэтому отношение известно.', [
                    point,
                    where,
                    start,
                    end,
                  ]),
          ),
          cues: [plane, ...(moved?.cues ?? []), ...cues],
        },
      ],
      answerTex: ratioAnswerTex(first, second, exact),
      cues,
    };
  }
  // The length: `aK = aK/ab · ab`, the ratio `aK : Kb = n : d` giving the share n/(n+d).
  const length = proof.length(a, b);
  const total = rootValue(length.sq);
  // The share `aK / ab` is `t` of the exact meeting, which the ratio was certified against.
  const exactShare = radDiv(value, radAdd(value, RAD_ONE)) ?? value;
  const ratio = radAsRat(value);
  const shareTex = radToTex(exactShare);
  const distance = meetingDistance(exactShare, length.sq);
  const cues = [segmentCue(a, meetingPoint, 'result'), segmentCue(meetingPoint, b, 'b'), pointCue];
  return {
    steps: [
      ...length.steps,
      {
        ...base,
        id: 'segment-plane-length',
        title: tr('Длина {{0}}', [display(start, point)]),
        lines: [
          ...(moved ? [`${moved.tex}=${radToTex(value)}`] : []),
          ratio !== null && ratio.n > 0n
            ? `${first}:${second}=${ratio.n}:${ratio.d},\\quad ${first}=\\dfrac{${ratio.n}}{${ratio.n + ratio.d}}\\,${whole}`
            : `${first}=${shareTex}\\,${whole}`,
          `${first}=${productSubstitutionTex([exactShare, total])}=${distance.tex}`,
        ],
        note: fitNote(
          moved
            ? tr('{{0}}; {{1}}{{2}} известно, поэтому {{3}}{{4}} — его часть.', [moved.words, start, end, start, point])
            : byLemmas
              ? byLemmas === 'similar'
                ? tr(
                    '{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}: {{4}}{{5}} : {{6}}{{7}} найдено из подобия треугольников, а {{8}}{{9}} известно, поэтому {{10}}{{11}} — его часть.',
                    [point, where, start, end, start, point, point, end, start, end, start, point],
                  )
                : byLemmas === 'parallelogram'
                  ? tr(
                      '{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}: {{4}}{{5}} : {{6}}{{7}} найдено из параллелограмма, а {{8}}{{9}} известно, поэтому {{10}}{{11}} — его часть.',
                      [point, where, start, end, start, point, point, end, start, end, start, point],
                    )
                  : tr(
                      '{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}: {{4}}{{5}} : {{6}}{{7}} найдено из подобия треугольников и параллелограмма, а {{8}}{{9}} известно, поэтому {{10}}{{11}} — его часть.',
                      [point, where, start, end, start, point, point, end, start, end, start, point],
                    )
              : tr(
                  '{{0}} — точка пересечения следа α в {{1}} с отрезком {{2}}{{3}}: она задана условием, поэтому отношение {{4}}{{5}} : {{6}}{{7}} известно. Длина {{8}}{{9}} найдена, и {{10}}{{11}} — её часть.',
                  [point, where, start, end, start, point, point, end, start, end, start, point],
                ),
        ),
        cues: [plane, ...(moved?.cues ?? []), ...cues],
      },
    ],
    answerTex: `${first} = ${lengthAnswer(distance)}`,
    cues,
  };
}

// ─────────────────────────────── the parallel projection (§8, M2) ───────────────────────────────

interface ProjectionInput {
  kind: SegmentPlaneKind;
  proof: SchoolProof;
  input: SolveInput;
  field: GivenPlane;
  a: Pt;
  b: Pt;
  meeting: { at: V3; name: string };
  exact: Rad;
  /** The figure's faces and diagonal sections: π is a face, the carrier of an image any of them. */
  planes: readonly { carrier: CarrierRef; why: string | null }[];
  context: Context;
  /** Letters the caller's drawing already uses (see `MeetingTask`). */
  reserved?: readonly { at: V3; name: string }[];
}

/** A direction parallel to α that the statement makes known: a line of α or a line α is parallel to. */
interface Direction {
  line: [Pt, Pt];
  tex: string;
}

/** An end of the segment on the face π: itself, or the point a parallel to the direction reaches. */
interface Image {
  point: Pt;
  known: KnownPoint | null;
  step: SolutionStep;
  shape: StepKind[];
}

const PROJECTION_LETTERS = ['E', 'F', 'G', 'H', 'P', 'Q', 'R', 'T'];
const PROJECTED_MEETING_LETTERS = ['O', 'P', 'Q', 'R', 'S', 'T'];

/**
 * The directions a projection may take: the lines of α through two of its given points, the
 * lines α is drawn parallel to, and the sides of the plane it is parallel to. Each is parallel
 * to α by the statement, so the projection along it takes α to a line.
 */
function projectionDirections(field: GivenPlane): Direction[] {
  const out: Direction[] = [];
  const add = (p: Pt, q: Pt, tex: string) => {
    const d = vSub(q.position, p.position);
    if (vIsZero(d) || out.some((known) => vParallel(vSub(known.line[1].position, known.line[0].position), d))) return;
    out.push({ line: [p, q], tex });
  };
  const alphaTex = field.form === 'points' ? `(${field.name.tex})` : '\\alpha';
  for (const [p, q] of field.lines) add(p, q, `${texPoint(p)}${texPoint(q)}\\parallel\\alpha`);
  const refs = field.parallelTo ?? [];
  for (const [index, p] of refs.entries()) {
    const q = refs[(index + 1) % refs.length];
    add(p, q, `${texPoint(p)}${texPoint(q)}\\parallel\\alpha`);
  }
  for (let i = 0; i < field.through.length; i += 1) {
    for (let j = i + 1; j < field.through.length; j += 1)
      add(field.through[i], field.through[j], `${texPoint(field.through[i])}${texPoint(field.through[j])}\\subset${alphaTex}`);
  }
  return out;
}

/** One way to argue a projection: the face, the direction, the images of the ends, and the trace of α on the face. */
interface ProjectionCandidate {
  face: CarrierRef;
  direction: Direction;
  images: Image[];
  trace: Trace;
  before: SolutionStep[];
  shape: StepKind[];
  extra: KnownPoint[];
  /** The cost of everything before the planar argument: a lower bound of the route's cost. */
  prefix: number;
}

/**
 * The projection routes that answer: onto each face π, along each direction parallel to α and
 * not to π. The cheapest per face is kept — two directions onto one face are the same idea drawn
 * twice — and of those only the ones of the least cost, so the teacher's list stays short.
 *
 * The planar argument is the expensive part, so the candidates are argued cheapest set-up first
 * and a candidate whose set-up alone already costs more than the best route found is not argued
 * at all; the lemma bound of the others is what the best cost leaves them. A lemma costs 1, so
 * neither cut can drop a route of the least cost.
 */
function projectionRoutes(task: ProjectionInput): MeetingOption[] {
  const { field, a, b, planes } = task;
  const faces = planes.filter(
    ({ carrier }) => carrier.kind === 'face' && !(inPlaneOf(carrier, a.position) && inPlaneOf(carrier, b.position)),
  );
  const directions = projectionDirections(field);
  const candidates: ProjectionCandidate[] = [];
  for (const { carrier: face } of faces) {
    const normal = planeNormal(face);
    const across = directions.filter((direction) => !radIsZero(vDot(normal, vSub(direction.line[1].position, direction.line[0].position))));
    if (across.length === 0) continue;
    // The trace method's traces of α on the face, once for all directions; the images take letters it left free.
    const drawn = tracesOnPlane(task.input, face, [task.meeting]);
    const traces = drawn.ok ? drawn.traces : [];
    for (const direction of across) {
      const d = vSub(direction.line[1].position, direction.line[0].position);
      const taken: Pt[] = [
        ...task.context.allPoints,
        { id: 'segment-plane-meeting', name: task.meeting.name, position: task.meeting.at },
        ...reservedPoints(task),
        ...traces.flatMap((trace) => trace.points.map((entry) => entry.point)),
      ];
      const images: Image[] = [];
      for (const end of [a, b]) {
        const image = projectEnd(task, face, direction, d, end, taken);
        if (!image) break;
        images.push(image);
        if (!taken.some((p) => p.id === image.point.id)) taken.push(image.point);
      }
      if (images.length < 2 || vEq(images[0].point.position, images[1].point.position)) continue;
      const imagesCost = routeCost(['projection', ...images.flatMap((image) => image.shape)]);
      const add = (candidate: Omit<ProjectionCandidate, 'face' | 'direction' | 'images' | 'prefix'>) => {
        candidates.push({
          ...candidate,
          face,
          direction,
          images,
          prefix: imagesCost + routeCost([...candidate.shape, ...candidate.trace.shape]),
        });
      };
      for (const trace of traces) {
        // A trace point on an image's place would name one point twice.
        if (trace.points.some((entry) => images.some((image) => image.known && vEq(image.point.position, entry.point.position)))) continue;
        add({ trace, before: [], shape: [], extra: [] });
      }
      for (const own of imageTraces(task, face, direction, d, [...taken])) add(own);
    }
  }
  candidates.sort((x, y) => x.prefix - y.prefix);
  const best = new Map<string, RouteOption>();
  let least = Infinity;
  for (const candidate of candidates) {
    if (candidate.prefix > least) break;
    const option = projectionRoute(task, candidate, least === Infinity ? undefined : Math.min(4, least - candidate.prefix));
    if (!option) continue;
    const key = candidate.face.points.map((p) => p.id).join();
    if (!best.has(key) || compareRoutes(option, best.get(key)!) < 0) best.set(key, option);
    least = Math.min(least, option.cost);
  }
  // Dearer projections are the same idea with a longer argument: only the cheapest are offered.
  return [...best.values()].filter((option) => option.cost === least);
}

/** The caller's letters as points, so that an image or an auxiliary point drawn here takes none of them. */
function reservedPoints(task: { reserved?: readonly { at: V3; name: string }[] }): Pt[] {
  return (task.reserved ?? []).map((entry) => ({ id: `reserved-${plainName(entry.name)}`, name: entry.name, position: entry.at }));
}

function planeNormal(carrier: CarrierRef): V3 {
  const [p, q, r] = carrier.points.map((point) => point.position);
  return vCross(vSub(q, p), vSub(r, p));
}

/** The route of one candidate, or null when the planar argument fails within the lemma bound. */
function projectionRoute(task: ProjectionInput, candidate: ProjectionCandidate, maxLemmas?: number): MeetingOption | null {
  const { kind, proof, a, b, context } = task;
  const { face, direction, images, trace } = candidate;
  if (maxLemmas !== undefined && maxLemmas < 0) return null;
  const [from, to] = images.map((image) => image.point);
  const crossing = crossLines(
    from.position,
    vSub(to.position, from.position),
    trace.line[0].position,
    vSub(trace.line[1].position, trace.line[0].position),
  );
  if (!crossing.ok) return null;
  const known = [
    ...context.allPoints,
    ...images.map((image) => image.point),
    ...trace.points.map((entry) => entry.point),
    { id: 'segment-plane-meeting', name: task.meeting.name, position: task.meeting.at },
  ];
  const extra = [...images.flatMap((image) => (image.known ? [image.known] : [])), ...candidate.extra];
  // No auxiliary line: a projection already adds a direction and images, and a projection that needs a
  // line on top of them is never the simpler argument; trying it on every face and direction is most of
  // the search time of a ratio no projection gives.
  const argued = argue(
    context,
    trace,
    from,
    to,
    { at: crossing.at, name: freshPointName(known, PROJECTED_MEETING_LETTERS), id: 'segment-plane-projected-meeting' },
    extra,
    maxLemmas,
    false,
  );
  if (typeof argued === 'string') return null;
  const { derivation, meetingPoint: projected } = argued;
  // Parallel projection keeps the ratio; the exact geometry still has the last word (D-069).
  if (!radEq(derivation.value, task.exact)) throw new SchoolProofError(tr('Школьный вывод отношения не подтвердился в точной модели.'));

  const faceName = carrierName(face);
  const lineName = `${displayName(direction.line[0].name)}${displayName(direction.line[1].name)}`;
  const setup: SolutionStep = {
    id: `segment-plane-projection-${plainName(faceName)}`,
    title: tr('Проектируем на грань {{0}} вдоль {{1}}', [faceName, lineName]),
    lines: [
      `\\alpha=${task.field.form === 'points' ? `(${task.field.name.tex})` : task.field.name.tex}`,
      direction.tex,
      `${texPoint(direction.line[0])}${texPoint(direction.line[1])}\\not\\parallel(${face.points.map(texPoint).join('')})`,
    ],
    note: fitNote(
      tr(
        'Направление {{0}} параллельно плоскости α и не параллельно грани {{1}}, поэтому α проектируется на грань в прямую — свой след, а отношение отрезков одной прямой при проектировании сохраняется.',
        [lineName, faceName],
      ),
    ),
    cues: [
      { kind: 'polygon', points: face.points.map((p) => p.position), color: 'aux' },
      segmentCue(direction.line[0], direction.line[1], 'a'),
      segmentCue(a, b, 'b'),
    ],
    view: carrierView(face),
  };
  // The planar argument may use this intersection as a triangle vertex immediately.
  // Define it before the lemmas, independently of the closing transfer back to the solid.
  // A projected meeting may be a given vertex or a point the trace already built.
  // Redeclaring it would make that earlier trace depend on its own intersection.
  const introducesPoint = !known.some((point) => point.id === projected.id);
  const intersection: SolutionStep = {
    id: 'segment-plane-projected-intersection',
    title: tr('Пересечение проекции отрезка со следом — {{0}}', [displayName(projected.name)]),
    ...(introducesPoint ? { defines: displayName(projected.name) } : {}),
    lines: [`${texPoint(projected)}=${texPoint(from)}${texPoint(to)}\\cap ${trace.line.map(texPoint).join('')}`],
    note: introducesPoint
      ? tr(
          'Обозначим {{0}} точку пересечения прямой {{1}}{{2}} со следом плоскости α на грани {{3}}. В этой точке встречаются прямые, на которых будем сравнивать отрезки.',
          [displayName(projected.name), displayName(from.name), displayName(to.name), faceName],
        )
      : tr('Точка {{0}} принадлежит и прямой {{1}}{{2}}, и следу плоскости α на грани {{3}}, поэтому является их точкой пересечения.', [
          displayName(projected.name),
          displayName(from.name),
          displayName(to.name),
          faceName,
        ]),
    cues: [
      { kind: 'polygon', points: face.points.map((point) => point.position), color: 'aux' },
      segmentCue(from, to, 'a'),
      segmentCue(trace.line[0], trace.line[1], 'b'),
      { kind: 'point', at: projected.position, label: displayName(projected.name), color: 'result' },
    ],
    view: carrierView(face),
    dependsOn: [...images.map((image) => image.step.id), ...candidate.before.map((step) => step.id), ...trace.steps.map((step) => step.id)],
  };
  const argument = derivation.steps.map((step) => ({ ...step, dependsOn: [...(step.dependsOn ?? []), intersection.id] }));
  const steps: SolutionStep[] = [
    setup,
    ...images.map((image) => image.step),
    ...candidate.before,
    ...trace.steps,
    intersection,
    ...argument,
  ];
  // Naming an intersection of already drawn lines adds no construction or theorem.
  const shape: StepKind[] = [
    'projection',
    ...images.flatMap((image) => image.shape),
    ...candidate.shape,
    ...trace.shape,
    'listing',
    ...derivation.shape,
  ];
  const meetingPoint = sceneOrNew(context.allPoints, task.meeting.at, task.meeting.name);
  const tail = closing(
    kind,
    proof,
    face,
    meetingPoint,
    a,
    b,
    derivation.value,
    derivation.closing,
    { from, image: projected, to },
    lemmaWords(derivation.steps),
  );
  steps.push(...tail.steps);
  shape.push('closing');
  return {
    introduced: [
      ...images.map((image) => image.point),
      projected,
      ...candidate.extra.map((entry) => entry.point),
      ...trace.line,
      ...trace.points.filter((entry) => entry.how.kind !== 'vertex').map((entry) => entry.point),
    ].map((point) => ({ at: point.position, name: point.name })),
    code: { kind: 'projection', points: face.points.map((p) => p.id), along: [direction.line[0].id, direction.line[1].id] },
    label: routeLabels.projection(faceName, lineName),
    cost: routeCost(shape),
    shape,
    solution: { question: getTaskSpec(kind).title, steps: combineSteps(steps), answerTex: tail.answerTex, cues: tail.cues, warnings: [] },
  };
}

/**
 * The trace of α on the face drawn through the projection itself (§9 пр. 4): the image of a
 * point of α lies in α, since the line of projection through it is parallel to α. Two such
 * points of the face fix the trace; one fixes it together with a line of the face that α is
 * parallel to — a premise lying in the face, or a side of the plane α is parallel to. Each way
 * the trace can be cut on a side line of the face is a candidate for the planar argument.
 */
function imageTraces(
  task: ProjectionInput,
  face: CarrierRef,
  direction: Direction,
  d: V3,
  taken: Pt[],
): { trace: Trace; before: SolutionStep[]; shape: StepKind[]; extra: KnownPoint[] }[] {
  const faceName = carrierName(face);
  const faceTex = `(${face.points.map(texPoint).join('')})`;
  const own: { point: Pt; image: Image | null }[] = [];
  for (const point of task.field.through) {
    if (inPlaneOf(face, point.position)) {
      own.push({ point, image: null });
      continue;
    }
    const image = projectEnd(task, face, direction, d, point, taken);
    if (!image) continue;
    if (!taken.some((p) => p.id === image.point.id)) taken.push(image.point);
    own.push({ point: image.point, image });
  }
  const distinct = own.filter((entry, index) => own.findIndex((other) => vEq(other.point.position, entry.point.position)) === index);
  const before = distinct.flatMap((entry) => (entry.image ? [entry.image.step] : []));
  const beforeShape = distinct.flatMap((entry) => (entry.image ? entry.image.shape : []));
  const extra = distinct.flatMap((entry) => (entry.image?.known ? [entry.image.known] : []));
  const whyIn = (entry: (typeof distinct)[number]): string => `${texPoint(entry.point)}\\in\\alpha`;
  const out: { trace: Trace; before: SolutionStep[]; shape: StepKind[]; extra: KnownPoint[] }[] = [];
  const carrierCue: Cue = { kind: 'polygon', points: face.points.map((p) => p.position), color: 'aux' };
  if (distinct.length >= 2) {
    const [p, q] = distinct;
    const trace: Trace = {
      ok: true,
      carrier: face,
      line: [p.point, q.point],
      points: [],
      shape: ['trace'],
      route: { kind: 'traces', sections: [] },
      label: '',
      steps: [
        {
          id: `segment-plane-projection-trace-${plainName(faceName)}`,
          title: tr('След на грани {{0}}', [faceName]),
          lines: [`${whyIn(p)},\\ ${whyIn(q)}`, `\\alpha\\cap${faceTex}=${texPoint(p.point)}${texPoint(q.point)}`],
          note: fitNote(
            tr(
              '{{0}} и {{1}} — точки α в плоскости грани {{2}} (проекция точки α лежит в α: прямая проектирования параллельна α), поэтому прямая {{3}}{{4}} — след α на этой грани.',
              [displayName(p.point.name), displayName(q.point.name), faceName, displayName(p.point.name), displayName(q.point.name)],
            ),
          ),
          cues: [carrierCue, segmentCue(p.point, q.point, 'result')],
          view: carrierView(face),
        },
      ],
    };
    out.push({ trace, before, shape: beforeShape, extra });
    return out;
  }
  if (distinct.length !== 1) return out;
  const [start] = distinct;
  // A line of the face that α is parallel to: a premise lying in it, or a side of the plane α is parallel to.
  const parallels: [Pt, Pt][] = [...task.field.lines];
  const refs = task.field.parallelTo ?? [];
  for (const [index, p] of refs.entries()) parallels.push([p, refs[(index + 1) % refs.length]]);
  const corners = face.points;
  for (const [u, v] of parallels) {
    if (!inPlaneOf(face, u.position) || !inPlaneOf(face, v.position)) continue;
    const along = vSub(v.position, u.position);
    const reason =
      task.field.parallelTo && refs.some((r) => r.id === u.id) && refs.some((r) => r.id === v.id)
        ? `${faceTex}\\cap(${refs.map(texPoint).join('')})=${texPoint(u)}${texPoint(v)},\\ \\alpha\\parallel(${refs.map(texPoint).join('')})`
        : `${texPoint(u)}${texPoint(v)}\\subset${faceTex},\\ ${texPoint(u)}${texPoint(v)}\\parallel\\alpha`;
    const words = task.field.parallelTo
      ? tr('α ∥ ({{0}}), а эта плоскость пересекает грань по {{1}}{{2}}, поэтому след α на грани параллелен {{3}}{{4}}', [
          refs.map((r) => displayName(r.name)).join(''),
          displayName(u.name),
          displayName(v.name),
          displayName(u.name),
          displayName(v.name),
        ])
      : tr('α ∥ {{0}}{{1}}, а эта прямая лежит в плоскости грани, поэтому след α на плоскости грани ей параллелен', [
          displayName(u.name),
          displayName(v.name),
        ]);
    for (let i = 0; i < corners.length; i += 1) {
      const [c, e] = [corners[i], corners[(i + 1) % corners.length]];
      const cut = crossLines(start.point.position, along, c.position, vSub(e.position, c.position));
      if (!cut.ok || vEq(cut.at, start.point.position)) continue;
      const cutPoint: Pt = {
        id: `segment-plane-projection-trace-${c.id}-${e.id}`,
        name: freshPointName(taken, PROJECTION_LETTERS),
        position: cut.at,
      };
      const cutName = displayName(cutPoint.name);
      const trace: Trace = {
        ok: true,
        carrier: face,
        line: [start.point, cutPoint],
        shape: ['trace', ...(insideFace(face, cut.at) ? [] : ['outside-point' as const])],
        route: { kind: 'traces', sections: [] },
        label: '',
        points: [{ point: cutPoint, how: { kind: 'parallel', through: start.point, along: [u, v], on: [c, e], carrier: face } }],
        steps: [
          {
            id: `segment-plane-projection-trace-${plainName(faceName)}`,
            title: tr('След на грани {{0}} параллелен {{1}}{{2}}', [faceName, displayName(u.name), displayName(v.name)]),
            lines: [
              whyIn(start),
              reason,
              `\\alpha\\cap${faceTex}=${texPoint(start.point)}${texPoint(cutPoint)}\\parallel ${texPoint(u)}${texPoint(v)}`,
              `${texPoint(cutPoint)}\\in ${texPoint(c)}${texPoint(e)}`,
            ],
            note: fitNote(
              tr('{{0}} — точка α в плоскости грани {{1}}. {{2}}; проводим его через {{3}} до прямой {{4}}{{5}} — точка {{6}}.', [
                displayName(start.point.name),
                faceName,
                words,
                displayName(start.point.name),
                displayName(c.name),
                displayName(e.name),
                cutName,
              ]),
            ),
            cues: [carrierCue, segmentCue(start.point, cutPoint, 'result'), { kind: 'point', at: cut.at, label: cutName, color: 'result' }],
            view: carrierView(face),
          },
        ],
      };
      out.push({ trace, before, shape: beforeShape, extra });
    }
  }
  return out;
}

/**
 * The image of an end X of the segment on the face π along d. A point of π is its own image.
 * Otherwise the line through X parallel to d is drawn in a plane σ of the figure through X that
 * holds a known segment PQ ∥ d, and it meets π on the line σ ∩ π, which two known points fix:
 * the image is a point the planar engine knows by that construction.
 */
function projectEnd(task: ProjectionInput, face: CarrierRef, direction: Direction, d: V3, end: Pt, taken: readonly Pt[]): Image | null {
  const faceName = carrierName(face);
  const faceCue: Cue = { kind: 'polygon', points: face.points.map((p) => p.position), color: 'aux' };
  if (inPlaneOf(face, end.position)) {
    return {
      point: end,
      known: null,
      shape: ['given'],
      step: {
        id: `segment-plane-projection-image-${plainName(end.name)}`,
        title: tr('Проекция точки {{0}} — она сама', [displayName(end.name)]),
        lines: [`${texPoint(end)}\\in(${face.points.map(texPoint).join('')})`],
        note: tr('{{0}} лежит в плоскости грани {{1}}, поэтому при проектировании на эту плоскость остаётся на месте.', [
          displayName(end.name),
          faceName,
        ]),
        cues: [faceCue, { kind: 'point', at: end.position, label: displayName(end.name), color: 'a' }],
        view: carrierView(face),
      },
    };
  }
  const normal = planeNormal(face);
  const t = radDiv(vDot(normal, vSub(face.points[0].position, end.position)), vDot(normal, d));
  if (!t) return null;
  const at = vAdd(end.position, vScale(d, t));
  const known = [...task.context.proof.vertices, ...task.context.given.map((entry) => entry.point)];
  const [p, q] = direction.line;
  const reasonFor = (x: Pt, y: Pt): string | null => {
    if ((x.id === p.id && y.id === q.id) || (x.id === q.id && y.id === p.id)) return '';
    return parallelReason(task, [x, y], [p, q]);
  };
  // An image on a known point: only the direction's own line reaches it without a further fact.
  const there = known.find((point) => vEq(point.position, at));
  if (there) {
    if (reasonFor(end, there) !== '') return null;
    return {
      point: there,
      known: null,
      shape: ['trace'],
      step: {
        id: `segment-plane-projection-image-${plainName(end.name)}`,
        title: tr('Проекция точки {{0}} — точка {{1}}', [displayName(end.name), displayName(there.name)]),
        lines: [
          `${texPoint(end)}${texPoint(there)}\\parallel ${texPoint(p)}${texPoint(q)},\\ ${texPoint(there)}\\in(${face.points.map(texPoint).join('')})`,
        ],
        note: tr('Прямая {{0}}{{1}} и есть направление проектирования, а {{2}} лежит в плоскости грани {{3}}.', [
          displayName(end.name),
          displayName(there.name),
          displayName(there.name),
          faceName,
        ]),
        cues: [faceCue, segmentCue(end, there, 'a')],
        view: carrierView(face),
      },
    };
  }
  for (const { carrier: sigma } of task.planes) {
    if (sigma.points.every((point) => inPlaneOf(face, point.position)) || !inPlaneOf(sigma, end.position)) continue;
    if (!radIsZero(vDot(planeNormal(sigma), d))) continue;
    const inSigma = known.filter((point) => inPlaneOf(sigma, point.position));
    // The line σ ∩ π, by two known points; vertices first, so that it reads as an edge.
    const onBoth = inSigma.filter((point) => inPlaneOf(face, point.position));
    if (onBoth.length < 2) continue;
    const on: [Pt, Pt] = [onBoth[0], onBoth.find((point) => !vEq(point.position, onBoth[0].position))!];
    if (!on[1]) continue;
    // A known segment of σ parallel to d: the direction itself when it lies in σ, else a parallel the figure states.
    let along: [Pt, Pt] | null = null;
    let reason = '';
    for (let i = 0; i < inSigma.length && !along; i += 1) {
      for (let j = i + 1; j < inSigma.length && !along; j += 1) {
        const [x, y] = [inSigma[i], inSigma[j]];
        if (!vParallel(vSub(y.position, x.position), d)) continue;
        const why = reasonFor(x, y);
        if (why === null) continue;
        along = [x, y];
        reason = why;
      }
    }
    if (!along) continue;
    const point: Pt = { id: `segment-plane-projection-${end.id}`, name: freshPointName(taken, PROJECTION_LETTERS), position: at };
    const name = displayName(point.name);
    const sigmaName = carrierName(sigma);
    const alongName = `${displayName(along[0].name)}${displayName(along[1].name)}`;
    const lineName = `${displayName(p.name)}${displayName(q.name)}`;
    const outside = !insideFace(face, at);
    const parallelLine =
      reason === ''
        ? `${texPoint(end)}${texPoint(point)}\\parallel ${texPoint(p)}${texPoint(q)}`
        : `${texPoint(end)}${texPoint(point)}\\parallel ${texPoint(along[0])}${texPoint(along[1])}\\parallel ${texPoint(p)}${texPoint(q)}`;
    const note = tr(
      'Через {{0}} в плоскости {{1}} {{2}} проводим прямую, параллельную {{3}}{{4}}. Она пересекает прямую {{5}}{{6}}, общую с гранью {{7}}, в точке {{8}}{{9}}.',
      [
        displayName(end.name),
        sigma.kind === 'section' ? tr('сечения') : tr('грани'),
        sigmaName,
        lineName,
        reason === '' ? '' : `: ${alongName} ∥ ${lineName} — ${reason}`,
        displayName(on[0].name),
        displayName(on[1].name),
        faceName,
        name,
        '',
      ],
    );
    return {
      point,
      known: { point, how: { kind: 'parallel', through: end, along, on, carrier: sigma } },
      shape: outside ? ['trace', 'outside-point'] : ['trace'],
      step: {
        id: `segment-plane-projection-image-${plainName(end.name)}`,
        title: tr('Проекция точки {{0}} — точка {{1}}', [displayName(end.name), name]),
        lines: [parallelLine, `${texPoint(point)}=${texPoint(end)}${texPoint(point)}\\cap ${texPoint(on[0])}${texPoint(on[1])}`],
        note: fitNote(note),
        cues: [
          { kind: 'polygon', points: sigma.points.map((c) => c.position), color: 'aux' },
          { kind: 'line', through: on[0].position, direction: vSub(on[1].position, on[0].position), color: 'aux' },
          segmentCue(end, point, 'a'),
          { kind: 'point', at, label: name, color: 'result' },
        ],
        view: carrierView(sigma),
      },
    };
  }
  return similarImage(task, face, direction, d, end, at, taken);
}

/**
 * The image of X when no plane through X holds a segment parallel to d, but a face σ through X
 * is parallel to the face σ′ of the direction's line PQ (§9 пр. 4, the textbook's «замощение»):
 * the line through X parallel to PQ lies in σ and meets the line σ ∩ π at X′ beyond the figure.
 * The triangles XYX′ and PRQ have their sides parallel in pairs — angles with codirected sides are
 * equal — so they are similar, and YX′ follows from the edges. Y is a vertex on σ ∩ π with XY an
 * edge; R the vertex of σ′ with PR ∥ XY and RQ ∥ YX′. X′ is handed on as a point of the edge line
 * YZ with its share, which is what the planar engine knows of a point the statement divides.
 */
function similarImage(
  task: ProjectionInput,
  face: CarrierRef,
  direction: Direction,
  d: V3,
  end: Pt,
  at: V3,
  taken: readonly Pt[],
): Image | null {
  const figure = task.context.figure;
  const vertices = task.context.proof.vertices;
  if (!figure || !vertices.some((v) => v.id === end.id)) return null;
  const faces = task.planes.filter(({ carrier }) => carrier.kind === 'face').map(({ carrier }) => carrier);
  const isEdge = (x: Pt, y: Pt): boolean =>
    (task.input.faces ?? []).some((corners) =>
      corners.some((c, i) => {
        const next = corners[(i + 1) % corners.length];
        return (vEq(c, x.position) && vEq(next, y.position)) || (vEq(c, y.position) && vEq(next, x.position));
      }),
    );
  const given = new Map(task.context.given.map((entry) => [entry.point.id, entry]));
  const equalEdges = (x: [Pt, Pt], y: [Pt, Pt]): string | null => {
    if (
      !radEq(
        vDot(vSub(x[1].position, x[0].position), vSub(x[1].position, x[0].position)),
        vDot(vSub(y[1].position, y[0].position), vSub(y[1].position, y[0].position)),
      )
    )
      return null;
    if ((x[0].id === y[0].id && x[1].id === y[1].id) || (x[0].id === y[1].id && x[1].id === y[0].id)) return '';
    return parallelReason(task, x, y);
  };
  for (const sigma of faces) {
    if (
      !inPlaneOf(sigma, end.position) ||
      !radIsZero(vDot(planeNormal(sigma), d)) ||
      sigma.points.every((c) => inPlaneOf(face, c.position))
    )
      continue;
    for (const [p, q] of [direction.line, [direction.line[1], direction.line[0]]] as [Pt, Pt][]) {
      // σ′: a face of the figure parallel to σ holding PQ.
      const other = faces.find(
        (f) => f !== sigma && vParallel(planeNormal(f), planeNormal(sigma)) && inPlaneOf(f, p.position) && inPlaneOf(f, q.position),
      );
      if (!other) continue;
      for (const y of vertices) {
        if (y.id === end.id || !inPlaneOf(face, y.position) || !inPlaneOf(sigma, y.position) || !isEdge(end, y)) continue;
        const line = vSub(at, y.position);
        if (vIsZero(line)) continue;
        const z = vertices.find(
          (v) =>
            v.id !== y.id &&
            inPlaneOf(face, v.position) &&
            inPlaneOf(sigma, v.position) &&
            isEdge(y, v) &&
            vParallel(vSub(v.position, y.position), line),
        );
        if (!z) continue;
        for (const r of vertices) {
          if (
            !inPlaneOf(other, r.position) ||
            r.id === q.id ||
            !vParallel(vSub(r.position, p.position), vSub(y.position, end.position)) ||
            !vParallel(vSub(q.position, r.position), line)
          )
            continue;
          if (!isEdge(r, q)) continue;
          // PR on the edge line through R parallel to XY: P a vertex (an edge) or a point the statement puts on that edge.
          const pr = vSub(r.position, p.position);
          if (vIsZero(pr)) continue;
          const pGiven = given.get(p.id);
          const edgeOfP =
            pGiven && pGiven.how.kind === 'given' && pGiven.how.on.some((e) => e.id === r.id)
              ? pGiven.how.on
              : isEdge(p, r)
                ? ([p, r] as [Pt, Pt])
                : null;
          if (!edgeOfP) continue;
          const edgeP = edgeOfP as [Pt, Pt];
          const xyEqual = equalEdges([end, y], edgeP);
          const rqEqual = equalEdges([r, q], [y, z]);
          if (xyEqual === null || rqEqual === null) continue;
          // YX′ = μ·RQ with μ = XY : PR, certified exactly; the share on YZ follows, since YZ = RQ.
          const xy = vSub(y.position, end.position);
          const mu = radDiv(vDot(xy, pr), vDot(pr, pr));
          const share = radDiv(
            vDot(vSub(at, y.position), vSub(z.position, y.position)),
            vDot(vSub(z.position, y.position), vSub(z.position, y.position)),
          );
          if (!mu || !share || !vEq(vScale(pr, mu), xy) || !vEq(vScale(vSub(q.position, r.position), mu), vSub(at, y.position))) continue;
          const point: Pt = { id: `segment-plane-projection-${end.id}`, name: freshPointName(taken, PROJECTION_LETTERS), position: at };
          const name = displayName(point.name);
          const t = (x: Pt) => texPoint(x);
          const nm = (x: Pt) => displayName(x.name);
          const muTex = radToTex(radAbs(mu));
          const prShare =
            edgeP[0].id === p.id && edgeP[1].id === r.id
              ? null
              : radToTex(
                  radAbs(
                    radDiv(
                      vDot(pr, vSub(edgeP[1].position, edgeP[0].position)),
                      vDot(vSub(edgeP[1].position, edgeP[0].position), vSub(edgeP[1].position, edgeP[0].position)),
                    )!,
                  ),
                );
          const lines = [
            `${t(end)}${t(point)}\\parallel ${t(p)}${t(q)},\\ ${t(end)}${t(y)}\\parallel ${t(p)}${t(r)},\\ ${t(y)}${t(point)}\\parallel ${t(r)}${t(q)}`,
            `\\triangle ${t(end)}${t(y)}${t(point)}\\sim\\triangle ${t(p)}${t(r)}${t(q)}`,
            ...(prShare ? [`${t(p)}${t(r)}=${prShare}\\,${t(edgeP[0])}${t(edgeP[1])}`] : []),
            `${t(y)}${t(point)}=${t(r)}${t(q)}\\cdot\\dfrac{${t(end)}${t(y)}}{${t(p)}${t(r)}}=${muTex === '1' ? '' : `${muTex}\\,`}${t(y)}${t(z)}`,
          ];
          const sigmaName = carrierName(sigma);
          const note = tr(
            'Грани {{0}} и {{1}} параллельны, поэтому прямая через {{2}}, параллельная {{3}}{{4}}, лежит в плоскости грани {{5}} и пересекает прямую {{6}}{{7}} в точке {{8}}. Стороны треугольников {{9}}{{10}}{{11}} и {{12}}{{13}}{{14}} попарно параллельны, углы с сонаправленными сторонами равны — треугольники подобны{{15}}.',
            [
              sigmaName,
              carrierName(other),
              nm(end),
              nm(p),
              nm(q),
              sigmaName,
              nm(y),
              nm(z),
              name,
              nm(end),
              nm(y),
              name,
              nm(p),
              nm(r),
              nm(q),
              '',
            ],
          );
          return {
            point,
            known: { point, how: { kind: 'given', on: [y, z], share } },
            shape: insideFace(face, at) ? ['trace', 'lemma'] : ['trace', 'lemma', 'outside-point'],
            step: {
              id: `segment-plane-projection-image-${plainName(end.name)}`,
              title: tr('Проекция точки {{0}} — точка {{1}}', [nm(end), name]),
              lines,
              note: fitNote(note),
              cues: [
                { kind: 'polygon', points: sigma.points.map((c) => c.position), color: 'aux' },
                segmentCue(end, point, 'a'),
                segmentCue(y, point, 'a'),
                segmentCue(p, q, 'b'),
                segmentCue(p, r, 'b'),
                segmentCue(r, q, 'b'),
                { kind: 'point', at, label: name, color: 'result' },
              ],
              view: carrierView(sigma),
            },
          };
        }
      }
    }
  }
  return null;
}

/** Why two known segments are parallel: an edge pair the figure states, or opposite sides of a section that is a parallelogram by definition. */
function parallelReason(task: ProjectionInput, first: [Pt, Pt], second: [Pt, Pt]): string | null {
  const figure = task.context.figure;
  if (figure) {
    const index = (p: Pt) => figure.vertices.findIndex((v) => vEq(v, p.position));
    const [i, j, k, l] = [...first, ...second].map(index);
    if (i >= 0 && j >= 0 && k >= 0 && l >= 0) {
      const names = (at: number) => displayName(task.proof.vertices.find((v) => vEq(v.position, figure.vertices[at]))?.name ?? '');
      const reason = parallelSegmentsReason(figure, [i, j], [k, l], names);
      if (reason) return reason;
    }
  }
  const same = (x: [Pt, Pt], y: [Pt, Pt]) => (x[0].id === y[0].id && x[1].id === y[1].id) || (x[0].id === y[1].id && x[1].id === y[0].id);
  for (const { carrier } of task.planes) {
    if (!carrier.parallelogram || carrier.points.length !== 4) continue;
    const [p0, p1, p2, p3] = carrier.points;
    for (const [x, y] of [
      [
        [p0, p1],
        [p3, p2],
      ],
      [
        [p1, p2],
        [p0, p3],
      ],
    ] as [[Pt, Pt], [Pt, Pt]][]) {
      if ((same(x, first) && same(y, second)) || (same(x, second) && same(y, first)))
        return tr('противоположные стороны параллелограмма {{0}} ({{1}})', [carrierName(carrier), carrier.parallelogram]);
    }
  }
  return null;
}

/** Inside the face or on its border: a point outside is read off the drawing beyond the figure. */
const insideFace = (face: CarrierRef, at: V3): boolean =>
  insideConvex(
    face.points.map((p) => p.position),
    planeNormal(face),
    at,
  );

// ─────────────────────────────── the parallel plane (§10 пр. 1) ───────────────────────────────

/**
 * The route of §10 пр. 1 for a plane α drawn through a line p₁p₂ parallel to a skew line uv:
 * the plane β through uv parallel to p₁p₂ is parallel to α, its traces are drawn first — in a
 * face holding p₁p₂ and a point of uv, then in the carrier π of the segment — and α's trace on π
 * is the parallel to β's through a point of α in π. The cheapest way per carrier is kept.
 */
function parallelPlaneRoutes(task: ProjectionInput, carriers: readonly CarrierRef[]): RouteOption[] {
  const { kind, proof, field, a, b, context } = task;
  if (field.form !== 'parallel-line' || field.through.length !== 2 || field.lines.length !== 1) return [];
  const [p1, p2] = field.through;
  const [u, v] = field.lines[0];
  const along = vSub(p2.position, p1.position);
  // Skew lines only: a premise meeting or parallel to the defining line spans α itself.
  if (radIsZero(vDot(vSub(u.position, p1.position), vCross(along, vSub(v.position, u.position))))) return [];
  const betaNormal = vCross(vSub(v.position, u.position), along);
  const inBeta = (at: V3): boolean => radIsZero(vDot(betaNormal, vSub(at, u.position)));
  const faces = task.planes.filter(({ carrier }) => carrier.kind === 'face').map(({ carrier }) => carrier);
  const taken: Pt[] = [
    ...context.allPoints,
    { id: 'segment-plane-meeting', name: task.meeting.name, position: task.meeting.at },
    ...reservedPoints(task),
  ];
  const t = (x: Pt) => texPoint(x);
  const nm = (x: Pt) => displayName(x.name);
  const lineName = `${nm(u)}${nm(v)}`;
  const definingName = `${nm(p1)}${nm(p2)}`;
  const best = new Map<string, RouteOption>();
  for (const pi of carriers) {
    // α's own point in π: exactly one, else α's trace there is the defining line and the plane route draws it.
    const own = [p1, p2].filter((point) => inPlaneOf(pi, point.position));
    if (own.length !== 1) continue;
    const [start] = own;
    for (const sigma of faces) {
      if (!inPlaneOf(sigma, p1.position) || !inPlaneOf(sigma, p2.position)) continue;
      for (const w of [u, v]) {
        if (!inPlaneOf(sigma, w.position) || vParallel(vSub(w.position, p1.position), along)) continue;
        for (let i = 0; i < sigma.points.length; i += 1) {
          const [c, e] = [sigma.points[i], sigma.points[(i + 1) % sigma.points.length]];
          const cut = crossLines(w.position, along, c.position, vSub(e.position, c.position));
          if (!cut.ok || vEq(cut.at, w.position)) continue;
          const q: Pt = context.allPoints.find((point) => vEq(point.position, cut.at)) ?? {
            id: `segment-plane-parallel-${c.id}-${e.id}`,
            name: freshPointName(taken, ['P', 'Q', 'R', 'T']),
            position: cut.at,
          };
          // β's trace on π: two of its points there.
          const inPi = [u, v, q].filter(
            (point, index, all) => inPlaneOf(pi, point.position) && all.findIndex((other) => vEq(other.position, point.position)) === index,
          );
          if (inPi.length < 2) continue;
          const [g1, g2] = inPi;
          const direction = vSub(g2.position, g1.position);
          const crossing = crossLines(start.position, direction, a.position, vSub(b.position, a.position));
          if (!crossing.ok || !vEq(crossing.at, task.meeting.at) || !inBeta(q.position)) continue;
          const meetingPoint = sceneOrNew(context.allPoints, task.meeting.at, task.meeting.name);
          const qKnown: KnownPoint[] = context.allPoints.some((point) => point.id === q.id)
            ? []
            : [{ point: q, how: { kind: 'parallel', through: w, along: [p1, p2], on: [c, e], carrier: sigma } }];
          const trace: Trace = {
            ok: true,
            carrier: pi,
            line: [start, meetingPoint],
            shape: [],
            steps: [],
            route: { kind: 'traces', sections: [] },
            label: '',
            points: [
              ...qKnown,
              { point: meetingPoint, how: { kind: 'parallel', through: start, along: [g1, g2], on: [a, b], carrier: pi } },
            ],
          };
          const argued = argue(context, trace, a, b, task.meeting);
          if (typeof argued === 'string') continue;
          const { derivation } = argued;
          if (!radEq(derivation.value, task.exact))
            throw new SchoolProofError(tr('Школьный вывод отношения не подтвердился в точной модели.'));
          const sigmaName = carrierName(sigma);
          const piName = carrierName(pi);
          const piTex = `(${pi.points.map(t).join('')})`;
          const sigmaTex = `(${sigma.points.map(t).join('')})`;
          const qName = nm(q);
          const where = pi.kind === 'section' ? tr('диагональное сечение {{0}}', [piName]) : tr('грань {{0}}', [piName]);
          const steps: SolutionStep[] = [
            {
              id: 'segment-plane-parallel-plane',
              title: tr('Плоскость через {{0}} параллельно {{1}}', [lineName, definingName]),
              lines: [
                `\\alpha=${field.name.tex}`,
                `${t(u)}${t(v)}\\subset\\beta,\\ \\beta\\parallel ${t(p1)}${t(p2)}`,
                `\\beta\\parallel\\alpha`,
              ],
              note: fitNote(
                tr(
                  'Прямые {{0}} и {{1}} скрещиваются, поэтому через {{2}} проходит плоскость β, параллельная {{3}}. Две пересекающиеся прямые β — {{4}} и прямая через {{5}}, параллельная {{6}}, — параллельны α, поэтому β ∥ α.',
                  [lineName, definingName, lineName, definingName, lineName, nm(u), definingName],
                ),
              ),
              cues: [segmentCue(u, v, 'a'), segmentCue(p1, p2, 'b')],
              view: carrierView(sigma),
            },
            {
              id: `segment-plane-parallel-trace-${plainName(sigmaName)}`,
              title: tr('След β на грани {{0}} параллелен {{1}}', [sigmaName, definingName]),
              lines: [
                `${t(w)}\\in\\beta,\\ ${t(p1)}${t(p2)}\\subset${sigmaTex}`,
                `\\beta\\cap${sigmaTex}=${t(w)}${t(q)}\\parallel ${t(p1)}${t(p2)}`,
                `${t(q)}\\in ${t(c)}${t(e)}`,
              ],
              note: fitNote(
                tr(
                  'β ∥ {{0}}, а {{1}} лежит в плоскости грани {{2}}, поэтому β пересекает её по прямой, параллельной {{3}}; проводим её через {{4}} до прямой {{5}}{{6}} — точка {{7}}.',
                  [definingName, definingName, sigmaName, definingName, nm(w), nm(c), nm(e), qName],
                ),
              ),
              cues: [
                { kind: 'polygon', points: sigma.points.map((x) => x.position), color: 'aux' },
                segmentCue(p1, p2, 'b'),
                segmentCue(w, q, 'a'),
                { kind: 'point', at: q.position, label: qName, color: 'a' },
              ],
              view: carrierView(sigma),
            },
            {
              id: `segment-plane-parallel-trace-beta-${plainName(piName)}`,
              title: tr('След β на {{0}} {{1}}', [pi.kind === 'section' ? tr('диагональном сечении') : tr('грани'), piName]),
              lines: [`${t(g1)},\\ ${t(g2)}\\in\\beta`, `\\beta\\cap${piTex}=${t(g1)}${t(g2)}`],
              note: fitNote(
                tr('{{0}} и {{1}} лежат в β и в плоскости {{2}} {{3}}, поэтому прямая {{4}}{{5}} — след β на ней.', [
                  nm(g1),
                  nm(g2),
                  pi.kind === 'section' ? tr('сечения') : tr('грани'),
                  piName,
                  nm(g1),
                  nm(g2),
                ]),
              ),
              cues: [{ kind: 'polygon', points: pi.points.map((x) => x.position), color: 'aux' }, segmentCue(g1, g2, 'a')],
              view: carrierView(pi),
            },
            {
              id: `segment-plane-parallel-trace-alpha-${plainName(piName)}`,
              title: tr('След α на {{0}} {{1}} параллелен {{2}}{{3}}', [
                pi.kind === 'section' ? tr('диагональном сечении') : tr('грани'),
                piName,
                nm(g1),
                nm(g2),
              ]),
              lines: [
                `${t(start)}\\in\\alpha,\\ \\alpha\\parallel\\beta`,
                `\\alpha\\cap${piTex}=${t(start)}${t(meetingPoint)}\\parallel ${t(g1)}${t(g2)}`,
                `${t(meetingPoint)}\\in ${t(a)}${t(b)}`,
              ],
              note: fitNote(
                tr(
                  'Параллельные плоскости α и β {{0}} пересекает по параллельным прямым; проводим через {{1}} прямую, параллельную {{2}}{{3}}, до {{4}}{{5}} — точка {{6}}.',
                  [where, nm(start), nm(g1), nm(g2), nm(a), nm(b), nm(meetingPoint)],
                ),
              ),
              cues: [
                { kind: 'polygon', points: pi.points.map((x) => x.position), color: 'aux' },
                segmentCue(g1, g2, 'a'),
                segmentCue(start, meetingPoint, 'result'),
              ],
              view: carrierView(pi),
            },
            ...derivation.steps,
          ];
          const shape: StepKind[] = [
            'aux-plane',
            'trace',
            ...(insideFace(sigma, q.position) ? [] : ['outside-point' as const]),
            'trace',
            'trace',
            ...derivation.shape,
          ];
          const tail = closing(
            kind,
            proof,
            pi,
            meetingPoint,
            a,
            b,
            derivation.value,
            derivation.closing,
            undefined,
            lemmaWords(derivation.steps),
          );
          steps.push(...tail.steps);
          shape.push('closing');
          const option: RouteOption = {
            code: { kind: 'parallel-plane', along: [u.id, v.id] },
            label: routeLabels.parallelPlane(lineName),
            cost: routeCost(shape),
            shape,
            solution: {
              question: getTaskSpec(kind).title,
              steps: combineSteps(steps),
              answerTex: tail.answerTex,
              cues: tail.cues,
              warnings: [],
            },
          };
          const key = 'parallel-plane';
          if (!best.has(key) || compareRoutes(option, best.get(key)!) < 0) best.set(key, option);
        }
      }
    }
  }
  return [...best.values()];
}
