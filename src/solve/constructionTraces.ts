import { tr } from '../i18n/messages';
/**
 * The trace method for the construction tasks “Construct a line through a point parallel to a line” and “Construct the projection of a point in a line's direction”: the school construction of the
 * textbook's “standard section”.
 *
 * A point K and a line AB fix one auxiliary plane. The parallel to AB through K lies in it, so
 * everything is drawn inside that plane: it cuts the figure in a polygon (a face, when the
 * definition of K puts it in a face through A and B; otherwise the section built by traces,
 * `traceConstruction`), the parallel meets the polygon's boundary in the ends of the segment,
 * and — for a projection — the trace of that plane on the plane of projection, met by the
 * parallel, is the image. The answer is the planner's, so it is the coordinate method's word
 * for word (`answerKey`); where the school construction does not apply — the plane of
 * projection is not a face, the auxiliary section is not a polygon — the method says so and
 * points to the coordinate one (D-091).
 */

import { displayName, escapeName, plainName, valueInContextTex } from '../math/format';
import { parseExact } from '../math/parse';
import { RAD_ONE, radAdd, radEq, radIsZero, radSign, radSub } from '../math/rad';
import { beyondEdge, type V3, vAdd, vCross, vDot, vEq, vIsZero, vMid, vScale, vSub } from '../math/vec3';
import { planeFromPoints, type Plane } from '../geometry/section';
import type { FigureFace } from '../model/figure';
import { faceName } from '../model/sceneNames';
import type { PointDef } from '../model/types';
import {
  constructionContext,
  lineConstruction,
  lineCues,
  planeTex,
  projectionConstruction,
  projectionCues,
  type LineConstruction,
  type ProjectionConstruction,
} from './constructionTasks';
import { edgesOf, readFigure } from './figureParallels';
import { planeOfSlot } from './givenPlane';
import { nameLabel, sectionLabels, type PolygonLabel } from './helpers';
import { planeLabel } from './planeNames';
import { standardSections, type StandardSection } from './standardSections';
import { faceView, lookAcross } from './stepViews';
import { pointNamesIn } from './tracePrimitives';
import { withVertexProofs } from './sectionVertexRatios';
import { TRACE_VERTEX_UNSUPPORTED } from './traceTypes';
import { traceConstruction } from './traces';
import { wordRefusal } from './methodSupport';

import {
  getTaskSpec,
  type Cue,
  type GivenPlane,
  type Pt,
  type SolutionStep,
  type SolveOutcome,
  type TaskKind,
  type SolveInput,
  fitNote,
} from './types';

/** The two points are neighbours on the face's boundary: the line through them is an edge of the face. */
function isSide(face: FigureFace, a: Pt, b: Pt): boolean {
  const n = face.ids.length;
  return face.ids.some((id, i) => (id === a.id && face.ids[(i + 1) % n] === b.id) || (id === b.id && face.ids[(i + 1) % n] === a.id));
}

const CHOOSE_COORDINATE = tr('Выберите координатно-векторный метод.');

interface SectionCorner {
  position: V3;
  label: PolygonLabel;
}

type SectionChord = readonly [SectionCorner, SectionCorner];

const chordCue = ([from, to]: SectionChord): Cue => ({
  kind: 'segment',
  from: from.position,
  to: to.position,
  color: 'b',
  label: from.label.display + to.label.display,
});

/** The auxiliary plane's polygon: a face of the figure or the section of the figure by that plane. */
interface AuxPlane {
  face?: FigureFace;
  standardSection?: true;
  midpointOf?: SectionChord;
  search?: SolveOutcome['search'];
  steps: SolutionStep[];
  polygon: V3[];
  labels: PolygonLabel[];
  plane: Plane;
  /** «BCC₁B₁» for a face; the polygon's own name for a section. */
  name: PolygonLabel;
  /** How the plane is written in a formula and in a sentence: the face's own name, or α (β) for a section. */
  how: { tex: string; display: string };
}

const joined = (labels: readonly PolygonLabel[]): PolygonLabel => ({
  display: labels.map((label) => label.display).join(''),
  tex: labels.map((label) => label.tex).join(''),
});

/** Orient the reference direction from the given point toward the checked exit. */
function directionToward(built: LineConstruction, exit: Pt): readonly [Pt, Pt] {
  const [first, second] = built.line;
  return radSign(vDot(vSub(second.position, first.position), vSub(exit.position, built.point.position))) > 0
    ? [first, second]
    : [second, first];
}

/**
 * Why the point stands in this face by its own definition, without coordinates: it is a vertex
 * of the face, a point of a line through two vertices of the face (midpoint, ratio, on-line),
 * or a point given on that very face. `null` when the definition does not say so.
 */
function facePremise(input: SolveInput, face: FigureFace, point: Pt, faceName: string): { reason: string } | null {
  const own = point.name;
  if (face.ids.includes(point.id)) return { reason: tr('{{0}} — вершина грани {{1}}', [displayName(own), faceName]) };
  const def: PointDef | undefined = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def) return null;
  const nameOf = (id: string) => displayName(input.allPoints?.find((candidate) => candidate.id === id)?.name ?? id);
  // Frame references never reach the solver: solverFrameView (D-069).
  if (
    (def.kind === 'midpoint' || def.kind === 'ratio' || (def.kind === 'on-line' && def.axis === undefined)) &&
    face.ids.includes(def.a) &&
    face.ids.includes(def.b)
  ) {
    return { reason: tr('{{0}} лежит на прямой {{1}}{{2}} грани {{3}}', [displayName(own), nameOf(def.a), nameOf(def.b), faceName]) };
  }
  if (def.kind === 'on-face' && def.refs.length === face.ids.length && def.refs.every((id) => face.ids.includes(id))) {
    return { reason: tr('{{0}} лежит в плоскости грани {{1}}', [displayName(own), faceName]) };
  }
  return null;
}

/** What the definitions say about a point of a diagonal section, in the words of the step. */
interface SectionPremise {
  /** The fact the step states, TeX: «K\in SB», «B\in(SBD)». */
  tex: string;
  /** The first clause of the note. */
  reason: string;
  /** The clause that finishes the note, after the line has been named. */
  plane: string;
  chord?: SectionChord;
  bisectsChord?: boolean;
}

/**
 * Why the point stands in the diagonal section by its own definition, without coordinates: it is
 * a corner of the section, a point of a line through two corners of it (midpoint, ratio, on-line),
 * or the centre of a parallelepiped or of an even regular prism that the section holds a diagonal of. `null` when the
 * definition does not say so. `ids` and `labels` are the figure's corners by vertex index.
 */
function sectionPremise(
  input: SolveInput,
  section: StandardSection,
  ids: readonly string[],
  labels: readonly PolygonLabel[],
  templateId: string,
  point: Pt,
  lineName: string,
): SectionPremise | null {
  const own = displayName(point.name);
  const ownTex = escapeName(point.name);
  const at = section.indices.map((index, i) => ({ id: ids[index], label: labels[index], index, position: section.vertices[i] }));
  const corner = at.find((entry) => entry.id === point.id);
  if (corner) {
    return {
      tex: `${ownTex}\\in(${section.name.tex})`,
      reason: tr('{{0}} — вершина сечения {{1}}', [own, section.name.display]),
      plane: tr(
        'прямая {{0}} лежит в нём; через прямую и не лежащую на ней точку проходит единственная плоскость — плоскость диагонального сечения {{1}}.',
        [lineName, section.name.display],
      ),
    };
  }
  const def: PointDef | undefined = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def) return null;
  if (def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') {
    const from = at.find((entry) => entry.id === def.a);
    const to = at.find((entry) => entry.id === def.b);
    if (!from || !to) return null;
    const ends = [from, to] as const;
    const chord = `${from.label.display}${to.label.display}`;
    const midpoint = def.kind === 'midpoint' && vEq(vMid(from.position, to.position), point.position);
    const figure = input.scene && input.faces ? readFigure(input.scene, input.faces) : null;
    const isEdge = figure
      ? edgesOf(figure).some(([p, q]) => (p === from.index && q === to.index) || (p === to.index && q === from.index))
      : false;
    return {
      tex: `${ownTex}\\in ${from.label.tex}${to.label.tex}`,
      reason: midpoint
        ? tr('{{0}} — середина отрезка {{1}}', [own, chord])
        : tr('{{0}} лежит на {{1}} {{2}}', [own, isEdge ? tr('ребре') : tr('прямой'), chord]),
      chord: ends,
      bisectsChord: midpoint,
      plane: tr(
        'прямые {{0}} и {{1}} задают плоскость диагонального сечения {{2}}, а через прямую и не лежащую на ней точку проходит единственная плоскость.',
        [chord, lineName, section.name.display],
      ),
    };
  }
  // The centre of a parallelepiped halves each of its four diagonals, and the centre of a regular prism
  // with an even base (the centre of symmetry: it swaps the opposite vertices of a base with the
  // vertices of the other base) halves each diagonal between such vertices; a section through two
  // opposite lateral edges holds two of them.
  const evenPrism = templateId === 'prism' && ids.length % 4 === 0;
  if (def.kind === 'polyhedron-center' && (templateId === 'cube' || templateId === 'box' || templateId === 'parallelepiped' || evenPrism)) {
    const pairs = at.flatMap((first, i) => at.slice(i + 1).map((second) => [first, second] as const));
    const diagonal = pairs.find(([p, q]) => vEq(vMid(p.position, q.position), point.position));
    if (!diagonal) return null;
    const [first, second] = [...diagonal].sort((p, q) => p.index - q.index);
    const chord = `${first.label.display}${second.label.display}`;
    return {
      tex: `${ownTex}\\in ${first.label.tex}${second.label.tex}`,
      reason: evenPrism
        ? tr(
            'Центр правильной призмы с чётным числом сторон основания — её центр симметрии: он переводит вершину {{0}} в противоположную {{1}}, то есть является серединой диагонали {{2}}',
            [first.label.display, second.label.display, chord],
          )
        : tr('{{0}} — середина диагонали {{1}} (диагонали параллелепипеда делятся точкой пересечения пополам)', [
            templateId === 'cube' ? tr('Центр куба') : tr('Центр параллелепипеда'),
            chord,
          ]),
      plane: tr('{{0}} и {{1}} лежат в диагональном сечении {{2}}.', [chord, lineName, section.name.display]),
      chord: [first, second],
      bisectsChord: true,
    };
  }
  return null;
}

/**
 * The plane through the point and the line when it is one of the figure's diagonal sections and
 * the definitions say so: the line's ends are corners of the section, and the point is justified
 * by `sectionPremise`. One step names the section; the polygon is the catalogue's, so no
 * construction by traces is needed. `null` otherwise — the caller builds the section as before.
 */
function diagonalSectionPlane(
  input: SolveInput,
  faces: readonly FigureFace[],
  point: Pt,
  line: readonly [Pt, Pt],
  given: GivenPlane,
  cues: { point: Cue; line: Cue },
): AuxPlane | null {
  const figure = input.scene && input.faces ? readFigure(input.scene, input.faces) : null;
  if (!figure || !input.scene) return null;
  const scene = input.scene;
  // The figure's corners as points of the scene, by position; the statement's names are theirs.
  const corners = figure.vertices.map((at) =>
    input.allPoints?.find(
      (candidate) => vEq(candidate.position, at) && scene.points.find((own) => own.id === candidate.id)?.role === 'vertex',
    ),
  );
  if (corners.some((corner) => !corner)) return null;
  const ids = corners.map((corner) => (corner as Pt).id);
  const labels = corners.map((corner) => nameLabel((corner as Pt).name));
  const [a, b] = line;
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const lineTex = `${escapeName(a.name)}${escapeName(b.name)}`;
  const onPlane = (at: V3): boolean => radIsZero(vDot(given.plane.normal, vSub(at, given.plane.point)));
  for (const section of standardSections(
    figure,
    faces.map((face) => face.positions),
    (index) => labels[index],
  )) {
    if (!section.indices.some((index) => ids[index] === a.id) || !section.indices.some((index) => ids[index] === b.id)) continue;
    if (!section.vertices.every(onPlane) || !onPlane(point.position)) continue;
    const premise = sectionPremise(input, section, ids, labels, figure.templateId, point, lineName);
    if (!premise) continue;
    const planeName = `(${section.name.tex})`;
    const note = `${premise.reason}; ${premise.plane}`;
    const withReason = `${note} ${section.reason}`;
    return {
      steps: [
        {
          id: 'aux-plane',
          title: tr('Диагональное сечение {{0}}', [section.name.display]),
          lines: [`${premise.tex},\\quad ${lineTex}\\subset${planeName}`],
          note: fitNote(withReason, note),
          cues: [
            { kind: 'plane', plane: given.plane, outline: [...section.vertices], color: 'aux' },
            { kind: 'polygon', points: [...section.vertices], color: 'aux' },
            cues.point,
            cues.line,
            ...(premise.chord ? [chordCue(premise.chord)] : []),
          ],
          view: lookAcross(given.plane.normal, tr('на плоскость сечения {{0}}', [section.name.display]), section.vertices[0], {
            full: tr('диагональное сечение {{0}}', [section.name.display]),
            short: section.name.display,
          }),
        },
      ],
      standardSection: true,
      midpointOf: premise.bisectsChord ? premise.chord : undefined,
      polygon: [...section.vertices],
      labels: section.indices.map((index) => labels[index]),
      plane: given.plane,
      name: section.name,
      how: { tex: planeName, display: section.name.display },
    };
  }
  return null;
}

/**
 * The plane through the point and the line, with its polygon: the face where the definitions
 * put all three (K, A and B are in it), else the section by that plane built by traces. The
 * section's steps name the plane α; `symbol` renames it where α is already the plane of projection.
 */
function auxiliaryPlane(
  input: SolveInput,
  faces: readonly FigureFace[],
  point: Pt,
  line: readonly [Pt, Pt],
  known: readonly Pt[],
  symbol: 'α' | 'β',
): AuxPlane | { error: string; search?: SolveOutcome['search'] } {
  const [a, b] = line;
  const allPoints = [...(input.allPoints ?? []), ...known];
  const givenInput: SolveInput = { ...input, slots: { ...input.slots, plane: [point, a, b] }, planes: undefined };
  const given = planeOfSlot(givenInput, 'plane');
  if (typeof given === 'string') return { error: given };
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const lineTex = `${escapeName(a.name)}${escapeName(b.name)}`;
  const title = tr('Плоскость через {{0}} и прямую {{1}}', [displayName(point.name), lineName]);
  const pointCue: Cue = { kind: 'point', at: point.position, label: displayName(point.name), color: 'b' };
  const lineCue: Cue = { kind: 'line', through: a.position, direction: vSub(b.position, a.position), color: 'a', label: lineName };

  for (const face of faces) {
    if (!face.ids.includes(a.id) || !face.ids.includes(b.id)) continue;
    const labels = sectionLabels(face.positions, allPoints);
    const name = planeLabel(face.positions, input) ?? joined(labels);
    const premise = facePremise(input, face, point, name.display);
    if (!premise) continue;
    return {
      face,
      steps: [
        {
          id: 'aux-plane',
          title: tr('Плоскость грани {{0}}', [name.display]),
          lines: [`${escapeName(point.name)}\\in(${name.tex}),\\quad ${lineTex}\\subset(${name.tex})`],
          note: tr('{{0}}. {{1}} — {{2}} этой грани, поэтому параллель к {{1}} через {{3}} строим в её плоскости.', [
            premise.reason,
            lineName,
            isSide(face, a, b) ? tr('ребро') : tr('диагональ'),
            displayName(point.name),
          ]),
          cues: [
            { kind: 'plane', plane: given.plane, outline: [...face.positions], color: 'aux' },
            { kind: 'polygon', points: [...face.positions], color: 'aux' },
            pointCue,
            lineCue,
          ],
          view: faceView(given.plane.normal, name.display, face.positions[0]),
        },
      ],
      polygon: [...face.positions],
      labels,
      plane: given.plane,
      name,
      how: { tex: `(${name.tex})`, display: name.display },
    };
  }

  const diagonal = diagonalSectionPlane(input, faces, point, line, given, { point: pointCue, line: lineCue });
  if (diagonal) return diagonal;

  const built = traceConstruction({ ...givenInput, allPoints, planes: { plane: given } });
  if (!built.ok)
    return {
      search: built.search,
      error: wordRefusal(built.error, null).replace(/(?:\s*Для объяснения[^.]*\.)?\s*Выберите [^.]*\.$/, ` ${CHOOSE_COORDINATE}`),
    };
  const rename = (text: string, from: string, to: string): string => (symbol === 'α' ? text : text.replaceAll(from, to));
  const name = joined(built.labels);
  const head: SolutionStep = {
    id: 'aux-plane',
    title,
    lines: [
      `${symbol === 'α' ? '\\alpha' : '\\beta'}\\ni ${escapeName(point.name)},\\quad ${symbol === 'α' ? '\\alpha' : '\\beta'}\\supset ${lineTex}`,
    ],
    note: tr(
      'Через точку {{0}} и прямую {{1}} проходит единственная плоскость {{2}}: точка не лежит на прямой. Построим сечение фигуры этой плоскостью методом следов.',
      [displayName(point.name), lineName, symbol],
    ),
    cues: [{ kind: 'plane', plane: given.plane, outline: [...built.polygon], color: 'aux' }, pointCue, lineCue],
  };
  const proved = withVertexProofs(
    { ...givenInput, allPoints, planes: { plane: given } },
    { steps: built.steps, known: built.known, built: built.built },
  );
  if (!proved) return { error: `${TRACE_VERTEX_UNSUPPORTED} ${CHOOSE_COORDINATE}`, search: built.search };
  return {
    search: built.search,
    steps: [
      head,
      ...proved.map((step) =>
        symbol === 'α'
          ? step
          : {
              ...step,
              title: rename(step.title, 'α', 'β'),
              lines: step.lines.map((text) => rename(text, '\\alpha', '\\beta')),
              ...(step.note === undefined ? {} : { note: rename(step.note, 'α', 'β') }),
            },
      ),
    ],
    polygon: built.polygon,
    labels: built.labels,
    plane: given.plane,
    name,
    how: { tex: symbol === 'α' ? '\\alpha' : '\\beta', display: symbol },
  };
}

/** The point is on the closed boundary of the convex polygon. */
function onBoundary(polygon: readonly V3[], at: V3): boolean {
  return polygon.some((from, index) => {
    const to = polygon[(index + 1) % polygon.length];
    if (!vIsZero(vCross(vSub(at, from), vSub(to, from)))) return false;
    const leg = vSub(to, from);
    return radSign(vDot(vSub(at, from), leg)) >= 0 && radSign(vDot(vSub(at, to), leg)) <= 0;
  });
}

const MISMATCH = tr('Построение методом следов не совпало с точным ответом. {{0}}', [CHOOSE_COORDINATE]);

/* ─────────────────────────────── a line through a point ─────────────────────────────── */

function solveLineTraces(input: SolveInput): SolveOutcome {
  const built = lineConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const context = built.context;
  const aux = auxiliaryPlane(input, context.faces, built.point, built.line, built.ends, 'α');
  if ('error' in aux) return { ok: false, error: aux.error, search: aux.search };
  if (!built.ends.every((end) => onBoundary(aux.polygon, end.position))) return { ok: false, error: MISMATCH, search: aux.search };
  const steps = endsAreSide(built, aux.polygon) ? stepsOfTheLine(aux.steps, built) : aux.steps;
  const located = withParallelSideLanding(input, built, [...steps, parallelInLine(built, aux)]);
  return {
    ok: true,
    search: aux.search,
    solution: {
      question: getTaskSpec('construct-parallel-line').title,
      steps: located,
      answerText: built.answerText,
      answerTex: built.answerTex,
      cues: lineCues(built),
      warnings: [],
    },
  };
}

/** A parallel to a face diagonal through an interior point meets the opposite side inside its triangle. */
function withParallelSideLanding(input: SolveInput, built: LineConstruction, steps: SolutionStep[]): SolutionStep[] {
  const { point, context, ends, line } = built;
  const end = ends.find((candidate) => !vEq(candidate.position, point.position));
  const def = input.scene?.points.find(({ id }) => id === point.id)?.def;
  if (!end || !def || (def.kind !== 'midpoint' && def.kind !== 'ratio')) return steps;
  if (!ends.some((candidate) => vEq(candidate.position, point.position))) return steps;
  const figure = readFigure(input.scene, input.faces ?? []);
  if (!figure || !['cube', 'box', 'parallelepiped'].includes(figure.templateId)) return steps;
  const [a, b] = line;
  const otherFace = context.faces.find(
    (face) => face.ids.length === 4 && face.ids.includes(a.id) && face.ids.includes(b.id) && !isSide(face, a, b),
  );
  if (!otherFace) return steps;
  const reference = planeFromPoints(otherFace.positions[0], otherFace.positions[1], otherFace.positions[2]);
  if (!reference) return steps;
  const points = new Map((input.allPoints ?? []).map((candidate) => [candidate.id, candidate]));
  for (const face of context.faces) {
    const indexA = face.ids.indexOf(def.a);
    const indexB = face.ids.indexOf(def.b);
    if (face === otherFace || face.ids.length !== 4 || indexA < 0 || indexB < 0 || (indexA - indexB) % 2 === 0) continue;
    const support = planeFromPoints(face.positions[0], face.positions[1], face.positions[2]);
    if (!support || !vIsZero(vCross(support.normal, reference.normal))) continue;
    for (const [first, middle] of [
      [indexA, indexB],
      [indexB, indexA],
    ]) {
      const last = (first + 2) % 4;
      const x = points.get(face.ids[first]);
      const y = points.get(face.ids[middle]);
      const z = points.get(face.ids[last]);
      if (!x || !y || !z || !vIsZero(vCross(vSub(z.position, x.position), vSub(b.position, a.position)))) continue;
      if (!onBoundary([y.position, z.position], end.position) || vEq(end.position, y.position) || vEq(end.position, z.position)) continue;
      const [firstName, middleName, lastName, pointName, endName] = [x, y, z, point, end].map(({ name }) => nameLabel(name));
      const traceTex = pointName.tex + endName.tex;
      const edgeTex = middleName.tex + lastName.tex;
      const diagonal = firstName.tex + lastName.tex;
      const landing = `${traceTex}\\cap ${edgeTex}=${endName.tex}`;
      const shownStep = steps.findIndex(({ lines }) => lines.includes(landing));
      const shown = steps[shownStep];
      const referenceName = planeLabel(otherFace.positions, input) ?? joined(sectionLabels(otherFace.positions, input.allPoints ?? []));
      const supportName = planeLabel(face.positions, input) ?? joined(sectionLabels(face.positions, input.allPoints ?? []));
      const sourcePrefix = `\\alpha\\cap(${referenceName.tex})=`;
      const referenceStep = steps.findIndex(({ lines }) => lines.some((line) => line.startsWith(sourcePrefix)));
      return steps.map((step, index) => {
        if (index === referenceStep && index < shownStep)
          return {
            ...step,
            note: tr(
              'Плоскость α отличается от плоскости грани {{0}}: она содержит {{1}} на противоположной параллельной грани {{2}}. Поэтому общая для этих плоскостей прямая {{3}} и есть след.',
              [referenceName.display, pointName.display, supportName.display, displayName(a.name) + displayName(b.name)],
            ),
          };
        if (step.id === 'parallel-in-plane')
          return {
            ...step,
            lines: [...step.lines, `${endName.tex}=\\ell\\cap ${edgeTex}`],
            note: tr(
              'Через {{0}} проходит единственная прямая, параллельная {{1}}. Она содержит сторону {{2}} сечения. При движении от {{0}} в направлении от {{5}} к {{6}} прямая выходит из фигуры в точке {{3}} на ребре {{4}}.',
              [
                pointName.display,
                displayName(a.name) + displayName(b.name),
                pointName.display + endName.display,
                endName.display,
                middleName.display + lastName.display,
                ...directionToward(built, end).map(({ name }) => displayName(name)),
              ],
            ),
          };
        if (index !== shownStep || !shown) return step;
        return {
          ...shown,
          lines: [
            ...shown.lines.map((line) =>
              line === landing ? `${traceTex}\\parallel ${diagonal},\\quad ${endName.tex}\\in[${edgeTex}]` : line,
            ),
          ],
          note: tr(
            'Следы на параллельных гранях параллельны. Диагонали {{0}} и {{1}} соответствуют друг другу, поэтому след через {{2}} параллелен {{1}}. В треугольнике {{3}} эта параллель из внутренней точки стороны {{4}} пересекает сторону {{5}} внутри отрезка.',
            [
              displayName(a.name) + displayName(b.name),
              firstName.display + lastName.display,
              pointName.display,
              firstName.display + middleName.display + lastName.display,
              firstName.display + middleName.display,
              middleName.display + lastName.display,
            ],
          ),
          cues: [
            ...shown.cues,
            { kind: 'segment', from: x.position, to: z.position, label: firstName.display + lastName.display, color: 'b', dashed: true },
            { kind: 'segment', from: y.position, to: z.position, label: middleName.display + lastName.display, color: 'a' },
          ],
        };
      });
    }
  }
  return steps;
}

/**
 * What the line needs of the section's construction: the plane, the trace that draws the line through the point parallel to the given
 * one, and the traces that trace cites. The rest of the section (the other sides and the closing of the polygon) draws nothing the line
 * is built from.
 */
function stepsOfTheLine(steps: SolutionStep[], built: LineConstruction): SolutionStep[] {
  if (steps.length < 4) return steps;
  const ends = built.ends.map((end) => plainName(end.name));
  const mentions = (step: SolutionStep, names: readonly string[]) =>
    step.lines.some((line) => names.every((name) => pointNamesIn(line).includes(name)));
  const root = steps.findIndex((step) => step.lines.some((line) => /\\alpha\\cap.*=.*\\parallel/.test(line)) && mentions(step, ends));
  if (root < 0) return steps;
  const keep = new Set<number>([0, root]);
  for (let again = true; again;) {
    again = false;
    for (const at of [...keep]) {
      const step = steps[at];
      for (let before = 0; before < at; before += 1) {
        if (keep.has(before)) continue;
        const earlier = steps[before];
        const cited = step.lines.some((line) => line.startsWith('\\alpha\\cap') && earlier.lines.includes(line));
        const defined =
          earlier.defines !== undefined && step.lines.some((line) => pointNamesIn(line).includes(plainName(earlier.defines!)));
        if (cited || defined) {
          keep.add(before);
          again = true;
        }
      }
    }
  }
  return steps.filter((_, at) => keep.has(at));
}

/** The boundary of the section as the union of its sides, `SB\\cup BD\\cup DS`. */
function sidesUnion(aux: AuxPlane): string {
  const corners = aux.labels.map((label) => label.tex);
  return corners.map((corner, index) => `${corner}${corners[(index + 1) % corners.length]}`).join('\\cup ');
}

/** The two ends are neighbouring vertices of the polygon: the line contains one of its sides instead of crossing its boundary. */
function endsAreSide(built: LineConstruction, polygon: readonly V3[]): boolean {
  const at = built.ends.map((end) => polygon.findIndex((corner) => vEq(corner, end.position)));
  if (at.some((index) => index < 0)) return false;
  const gap = Math.abs(at[0] - at[1]);
  return gap === 1 || gap === polygon.length - 1;
}

/** An exit strictly inside one side of the checked section is its intersection with that side's line. */
function exitSide(aux: AuxPlane, exit: Pt): SectionChord | undefined {
  if (aux.polygon.some((at) => vEq(at, exit.position))) return;
  for (const [i, position] of aux.polygon.entries()) {
    const next = (i + 1) % aux.polygon.length;
    if (onBoundary([position, aux.polygon[next]], exit.position))
      return [
        { position, label: aux.labels[i] },
        { position: aux.polygon[next], label: aux.labels[next] },
      ];
  }
}

function parallelInLine(built: LineConstruction, aux: AuxPlane): SolutionStep {
  const [a, b] = built.line;
  const k = escapeName(built.point.name);
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const lineTex = `${escapeName(a.name)}${escapeName(b.name)}`;
  const given = `\\ell\\ni ${k},\\quad \\ell\\parallel ${lineTex},\\quad \\ell\\subset${aux.how.tex}`;
  const cues: Cue[] = [{ kind: 'plane', plane: aux.plane, outline: [...aux.polygon], color: 'aux' }, ...lineCues(built)];
  const title = tr('Прямая через {{0}} параллельно {{1}}', [displayName(built.point.name), lineName]);
  const endNames = built.ends.map((end) => displayName(end.name));
  if (endsAreSide(built, aux.polygon)) {
    // The line holds a whole side of the polygon, so its common part with the boundary is that side, not two points.
    const side = endNames.join('');
    return {
      id: 'parallel-in-plane',
      title,
      lines: [given, `\\ell=${built.ends.map((end) => escapeName(end.name)).join('')}`],
      note: built.edge
        ? tr(
            'В плоскости {{0}} через {{1}} есть ровно одна прямая, параллельная {{2}}. Она содержит сторону {{3}} сечения; это ребро {{4}} фигуры.',
            [aux.how.display, displayName(built.point.name), lineName, side, built.segment.display],
          )
        : tr('В плоскости {{0}} через {{1}} есть ровно одна прямая, параллельная {{2}}. Она содержит сторону {{3}} сечения: {{4}}.', [
            aux.how.display,
            displayName(built.point.name),
            lineName,
            side,
            built.places,
          ]),
      cues,
    };
  }
  const exit = built.pointIsEnd ? built.ends.find((end) => end.id !== built.point.id) : undefined;
  const side = exit && exitSide(aux, exit);
  if (exit && side) {
    const edge = joined(side.map(({ label }) => label));
    const [from, to] = directionToward(built, exit).map(({ name }) => displayName(name));
    const name = displayName(exit.name);
    return {
      id: 'parallel-in-plane',
      title,
      lines: [given, `${escapeName(exit.name)}=\\ell\\cap ${edge.tex}`],
      note: tr(
        'В плоскости {{0}} проводим через {{1}} параллель к {{2}}. От {{1}} в направлении от {{3}} к {{4}} она выходит из сечения в точке {{5}} на стороне {{6}}. Часть прямой внутри фигуры — отрезок {{7}}.',
        [aux.how.display, displayName(built.point.name), lineName, from, to, name, edge.display, built.segment.display],
      ),
      cues: [...cues, chordCue(side)],
    };
  }
  const found = built.edge
    ? tr('Это ребро {{0}} фигуры.', [built.segment.display])
    : tr('Она пересекает границу многоугольника {{0}} в точках {{1}}: {{2}}.', [aux.name.display, endNames.join(tr(' и ')), built.places]);
  return {
    id: 'parallel-in-plane',
    title,
    lines: [given, `\\ell\\cap(${sidesUnion(aux)})=\\{${built.ends.map((end) => escapeName(end.name)).join(',\\ ')}\\}`],
    note: tr('В плоскости {{0}} через {{1}} есть ровно одна прямая, параллельная {{2}}. {{3}}', [
      aux.how.display,
      displayName(built.point.name),
      lineName,
      found,
    ]),
    cues,
  };
}

/* ─────────────────────────────── the projection of a point ─────────────────────────────── */

/** The face whose plane is the plane of projection, if it is one. */
function faceOfPlane(faces: readonly FigureFace[], plane: Plane): FigureFace | null {
  return faces.find((face) => face.positions.every((corner) => radIsZero(vDot(plane.normal, vSub(corner, plane.point))))) ?? null;
}

/** On a rectangular face the parallel preserves distance to the direction edge.
 * Read that distance from the given face parameters, counted from their own corner. */
function rectangularFaceHeight(input: SolveInput, built: ProjectionConstruction, aux: AuxPlane, sideIndex: number) {
  const face = aux.face;
  const def = input.scene?.points.find((entry) => entry.id === built.point.id)?.def;
  if (!face || def?.kind !== 'on-face' || new Set(def.refs).size !== 4 || face.ids.length !== 4 || !input.scene || !input.faces)
    return null;
  const [a, b] = built.direction;
  const along = def.refs.findIndex((id, i) => {
    const next = def.refs[(i + 1) % 4];
    return (id === a.id && next === b.id) || (id === b.id && next === a.id);
  });
  const side = [sideIndex, (sideIndex + 1) % 4];
  const near = side.find((index) => face.ids[index] === a.id || face.ids[index] === b.id);
  if (along < 0 || near === undefined || !isSide(face, a, b)) return null;
  const figure = readFigure(input.scene, input.faces);
  if (figure?.templateId !== 'cube' && figure?.templateId !== 'box') return null;
  // The defining cycle must follow this face boundary in either orientation.
  if (
    !def.refs.every((id, i) => {
      const at = face.ids.indexOf(id);
      return at >= 0 && [face.ids[(at + 1) % 4], face.ids[(at + 3) % 4]].includes(def.refs[(i + 1) % 4]);
    })
  )
    return null;
  const far = side.find((index) => index !== near)!;
  const parameter = parseExact(along % 2 === 0 ? def.v : def.u);
  const share = along === 0 || along === 3 ? parameter : radSub(RAD_ONE, parameter);
  if (radSign(share) <= 0 || radSign(radSub(RAD_ONE, share)) <= 0) return null;
  const end = face.positions[near];
  if (!vEq(vAdd(end, vScale(vSub(face.positions[far], end), share)), built.image.position)) return null;
  const start = aux.labels[near],
    finish = aux.labels[far];
  const half = radEq(radAdd(share, share), RAD_ONE);
  const image = nameLabel(built.image.name);
  const part = start.tex + image.tex;
  const whole = start.tex + finish.tex;
  return {
    line: half ? `${part}=${image.tex}${finish.tex}=\\dfrac{${whole}}{2}` : `${part}=${valueInContextTex(share, 'factor')}\\cdot ${whole}`,
    reason: half
      ? tr(
          'Расстояние до {{0}} постоянно вдоль {{1}} и равно {{2}}, так как {{3}} ⟂ {{0}}. По условию это половина {{3}}, значит, {{4}} — середина {{3}}.',
          [
            displayName(a.name) + displayName(b.name),
            displayName(built.point.name) + image.display,
            start.display + image.display,
            start.display + finish.display,
            image.display,
          ],
        )
      : tr(
          'Точки {{0}} и {{1}} одинаково удалены от {{2}}. На прямоугольной грани это расстояние откладывается от {{3}} вдоль ребра {{4}}.',
          [
            displayName(built.point.name),
            displayName(built.image.name),
            displayName(a.name) + displayName(b.name),
            start.display,
            start.display + finish.display,
          ],
        ),
  };
}

/** Translate a diagonal of a standard parallelogram to the opposite vertex. */
function diagonalProjectionExtension(aux: AuxPlane, built: ProjectionConstruction, sideIndex: number, beyond: 'from' | 'to' | null) {
  if (!aux.standardSection || aux.polygon.length !== 4 || !beyond) return null;
  const [near, far, across, translated] = [0, 1, 2, 3].map((i) => (beyond === 'from' ? (sideIndex + i) % 4 : (sideIndex + 5 - i) % 4));
  const [u, v, w, z] = [near, far, across, translated].map((i) => aux.polygon[i]);
  const [a, b] = built.direction;
  if (
    !vEq(z, built.point.position) ||
    !((vEq(u, a.position) && vEq(w, b.position)) || (vEq(u, b.position) && vEq(w, a.position))) ||
    !vEq(vSub(w, z), vSub(v, u)) ||
    !vEq(built.image.position, vAdd(u, vSub(z, w)))
  )
    return null;

  const from = aux.labels[near],
    to = aux.labels[far],
    opposite = aux.labels[across];
  const point = nameLabel(built.point.name),
    image = nameLabel(built.image.name);
  const extended = joined([image, from, opposite, point]);
  return {
    line: `${from.tex}${image.tex}=${from.tex}${to.tex}=${point.tex}${opposite.tex},\\quad ${from.tex}\\in[${image.tex}${to.tex}]`,
    note: tr(
      'Продлим {{0}} за {{1}} и отложим {{1}}{{2}} = {{0}}. В параллелограмме {{4}} сторона {{3}} параллельна {{0}} и равна ей. Значит, {{5}} — параллелограмм и прямая {{6}} через {{9}} параллельна {{7}}. Точка {{2}} лежит в плоскости {{8}} и является искомой проекцией.',
      [
        from.display + to.display,
        from.display,
        image.display,
        point.display + opposite.display,
        aux.name.display,
        extended.display,
        point.display + image.display,
        from.display + opposite.display,
        built.given.name.display,
        point.display,
      ],
    ),
  };
}

/**
 * The known midpoint and the two given lines can be sides of one triangle. Its other midpoint
 * then constructs the image on the finite trace segment.
 */
function midpointProjection(aux: AuxPlane, built: ProjectionConstruction, trace: SectionChord, face: FigureFace, input: SolveInput) {
  const chord = aux.midpointOf;
  if (!chord) return null;
  const tip = chord.find((corner) => trace.some(({ position }) => vEq(corner.position, position)));
  if (!tip) return null;
  const first = chord[0] === tip ? chord[1] : chord[0];
  const last = vEq(tip.position, trace[0].position) ? trace[1] : trace[0];
  const [a, b] = built.direction;
  if (
    !(
      (vEq(first.position, a.position) && vEq(last.position, b.position)) ||
      (vEq(first.position, b.position) && vEq(last.position, a.position))
    ) ||
    !vEq(vMid(tip.position, last.position), built.image.position)
  )
    return null;

  const point = nameLabel(built.point.name);
  const image = nameLabel(built.image.name);
  const side = joined(trace.map(({ label }) => label));
  const source = joined(chord.map(({ label }) => label));
  const triangle = joined([last.label, first.label, tip.label]);
  const parallel = joined([nameLabel(a.name), nameLabel(b.name)]);
  const targetFace = planeLabel(face.positions, input)?.display ?? faceName(built.scene, face.ids);
  return {
    line: `${tip.label.tex}${image.tex}=${image.tex}${last.label.tex},\\quad ${image.tex}\\in[${side.tex}]`,
    note: tr(
      'В треугольнике {{0}} возьмём середину {{1}} стороны {{2}}. Точка {{3}} — середина {{4}}, поэтому {{3}}{{1}} — средняя линия, параллельная {{5}}. Значит, {{1}} лежит на прямой проектирования и на отрезке {{2}} грани {{6}}.',
      [triangle.display, image.display, side.display, point.display, source.display, parallel.display, targetFace],
    ),
    cue: chordCue(chord),
  };
}

/** In a native parallelogram face, the opposite side gives the parallel through the source vertex. */
function oppositeProjectionEdge(input: SolveInput, aux: AuxPlane, built: ProjectionConstruction, trace: SectionChord) {
  const {
    point,
    image,
    direction: [a, b],
  } = built;
  const face = aux.face;
  if (
    !face ||
    face.ids.length !== 4 ||
    built.surface?.kind !== 'vertex' ||
    !trace.some(({ position }) => vEq(position, image.position)) ||
    new Set([a.id, b.id, point.id, image.id]).size !== 4 ||
    !isSide(face, a, b) ||
    !isSide(face, point, image) ||
    !input.faces
  )
    return null;
  const figure = readFigure(input.scene, input.faces);
  if (figure?.templateId !== 'cube' && figure?.templateId !== 'box' && figure?.templateId !== 'parallelepiped') return null;

  const edge = joined([nameLabel(point.name), nameLabel(image.name)]);
  const parallel = joined([nameLabel(a.name), nameLabel(b.name)]);
  return {
    line: `${edge.tex}\\parallel ${parallel.tex},\\quad \\ell=\\overleftrightarrow{${edge.tex}}`,
    note:
      (figure.templateId === 'cube'
        ? tr('В квадрате {{0}} противоположные стороны {{1}} и {{2}} параллельны.', [aux.name.display, edge.display, parallel.display])
        : tr('Грань {{0}} — параллелограмм. Её противоположные стороны {{1}} и {{2}} параллельны.', [
            aux.name.display,
            edge.display,
            parallel.display,
          ])) +
      ' ' +
      tr('Поэтому прямая проектирования — {{0}}. Она встречает след {{1}} в вершине {{2}}, искомой проекции.', [
        edge.display,
        joined(trace.map(({ label }) => label)).display,
        displayName(image.name),
      ]),
  };
}

function solveProjectionTraces(input: SolveInput): SolveOutcome {
  const built = projectionConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const question = getTaskSpec('construct-projection').title;
  const done = (steps: SolutionStep[], search?: SolveOutcome['search']): SolveOutcome => ({
    ok: true,
    search,
    solution: { question, steps, answerText: built.answerText, answerTex: built.answerTex, cues: projectionCues(built), warnings: [] },
  });
  const { point, given, image } = built;
  const p = escapeName(point.name);
  const planeName = given.name.display;
  if (built.inPlane) {
    return done([
      {
        id: 'point-in-plane',
        title: tr('Точка лежит в плоскости'),
        lines: [`${p}\\in${planeTex(given)}`],
        note: tr('Точка {{0}} лежит в плоскости {{1}}, поэтому её проекция — она сама.', [displayName(point.name), planeName]),
        cues: [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }],
      },
    ]);
  }
  const face = faceOfPlane(built.context.faces, given.plane);
  if (!face)
    return {
      ok: false,
      error: tr('Метод следов не проектирует на плоскость {{0}}: он умеет это только для грани фигуры. {{1}}', [
        planeName,
        CHOOSE_COORDINATE,
      ]),
    };
  const [a, b] = built.direction;
  if (vIsZero(vCross(vSub(point.position, a.position), vSub(b.position, a.position)))) {
    return {
      ok: false,
      error: tr('Метод следов не проектирует эту точку: она лежит на прямой проектирования. {{0}}', [CHOOSE_COORDINATE]),
    };
  }
  const aux = auxiliaryPlane(input, built.context.faces, point, built.direction, [image], 'β');
  if ('error' in aux) return { ok: false, error: aux.error, search: aux.search };

  // The trace of the auxiliary plane on the plane of projection: the side of its polygon lying in it.
  const inProjection = (at: V3): boolean => radIsZero(vDot(given.plane.normal, vSub(at, given.plane.point)));
  const sideIndex = aux.polygon.findIndex(
    (from, index) => inProjection(from) && inProjection(aux.polygon[(index + 1) % aux.polygon.length]),
  );
  if (sideIndex < 0) {
    return {
      ok: false,
      search: aux.search,
      error: tr(
        'Методу следов нужен отрезок пересечения плоскости через {{0}} и прямую {{1}}{{2}} с гранью {{3}}. На самой грани такого отрезка нет. {{4}}',
        [displayName(point.name), displayName(a.name), displayName(b.name), planeName, CHOOSE_COORDINATE],
      ),
    };
  }
  const from = aux.polygon[sideIndex];
  const to = aux.polygon[(sideIndex + 1) % aux.polygon.length];
  if (!vIsZero(vCross(vSub(image.position, from), vSub(to, from)))) return { ok: false, error: MISMATCH, search: aux.search };
  const trace = joined([aux.labels[sideIndex], aux.labels[(sideIndex + 1) % aux.polygon.length]]);
  const beyond = beyondEdge({ from, to }, image.position);
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const imageName = displayName(image.name);
  const projectionCue: Cue = { kind: 'plane', plane: given.plane, outline: [...face.positions], color: 'aux' };
  const traceCue: Cue = { kind: 'segment', from, to, color: 'aux', label: trace.display };
  const auxCue: Cue = { kind: 'plane', plane: aux.plane, outline: [...aux.polygon], color: 'aux' };
  const height = rectangularFaceHeight(input, built, aux, sideIndex);
  if (height) {
    const imageTex = escapeName(image.name);
    return done([
      {
        id: 'parallel-in-plane',
        title: tr('Проекция точки {{0}} лежит на ребре {{1}}', [displayName(point.name), trace.display]),
        lines: [
          `${aux.how.tex}\\cap${planeTex(given)}=${trace.tex},\\quad ${imageTex}\\in ${trace.tex}`,
          `${p}${imageTex}\\parallel ${escapeName(a.name)}${escapeName(b.name)},\\quad ${height.line}`,
        ],
        note: fitNote(
          tr(
            'В плоскости грани {{0}} проведём через {{1}} параллель к {{2}} до пересечения с ребром {{3}}. Точка пересечения {{4}} лежит в плоскости {{5}}, поэтому это искомая проекция.',
            [aux.how.display, displayName(point.name), lineName, trace.display, imageName, planeName],
          ) +
            ' ' +
            height.reason,
          tr(
            'Параллель через данную точку встречает общее ребро двух граней в искомой проекции. На прямоугольной грани расстояние до стороны вдоль параллельной ей прямой постоянно, поэтому на общем ребре откладываем заданную долю его длины.',
          ),
        ),
        cues: [auxCue, projectionCue, traceCue, ...projectionCues(built)],
        view: aux.steps[0].view,
      },
    ]);
  }

  const outside = inProjection(a.position) ? b : a;
  if (inProjection(outside.position)) return { ok: false, error: MISMATCH, search: aux.search };
  const outsideTex = escapeName(outside.name);
  const traceEnds: SectionChord = [
    { position: from, label: aux.labels[sideIndex] },
    { position: to, label: aux.labels[(sideIndex + 1) % aux.polygon.length] },
  ];
  const traceStep: SolutionStep = {
    id: 'trace-on-plane',
    title: tr('След на плоскости проекции'),
    lines: [
      `${outsideTex}\\in${aux.how.tex},\\quad ${outsideTex}\\notin${planeTex(given)}`,
      `${aux.how.tex}\\cap${planeTex(given)}=${trace.tex}`,
    ],
    note: tr(
      'Точка {{0}} лежит в плоскости {{1}} и вне плоскости {{2}}, поэтому плоскости различны. Точки {{3}} и {{4}} общие, значит, прямая {{5}} — их пересечение.',
      [displayName(outside.name), aux.how.display, planeName, traceEnds[0].label.display, traceEnds[1].label.display, trace.display],
    ),
    cues: [auxCue, projectionCue, traceCue, { kind: 'point', at: outside.position, color: 'b', label: displayName(outside.name) }],
  };
  const midpoint = midpointProjection(aux, built, traceEnds, face, input);
  const edge = oppositeProjectionEdge(input, aux, built, traceEnds);
  const extension = diagonalProjectionExtension(aux, built, sideIndex, beyond);
  const traceLine = midpoint ? `[${trace.tex}]` : `\\overleftrightarrow{${trace.tex}}`;
  const parallelStep: SolutionStep = {
    id: 'parallel-in-plane',
    title: tr('Прямая через {{0}} параллельно {{1}}', [displayName(point.name), lineName]),
    lines: [
      `\\ell\\ni ${p},\\quad \\ell\\parallel ${escapeName(a.name)}${escapeName(b.name)},\\quad \\ell\\subset${aux.how.tex}`,
      ...(edge ? [edge.line] : midpoint ? [midpoint.line] : []),
      `${escapeName(image.name)}=\\ell\\cap ${traceLine}`,
      ...(extension ? [extension.line] : []),
    ],
    note:
      midpoint?.note ??
      edge?.note ??
      extension?.note ??
      tr(
        'В плоскости {{0}} проведём через {{1}} параллель к {{2}}. Её пересечение с прямой {{3}} лежит в плоскости {{4}}, поэтому {{5}} — искомая проекция.',
        [aux.how.display, displayName(point.name), lineName, trace.display, planeName, imageName],
      ) + (beyond ? ' ' + tr('Для построения продлим сторону {{0}} до точки {{1}}.', [trace.display, imageName]) : ''),
    cues: [
      auxCue,
      traceCue,
      ...(midpoint ? [midpoint.cue] : []),
      ...(beyond
        ? [{ kind: 'segment' as const, from: beyond === 'from' ? from : to, to: image.position, dashed: true, color: 'aux' as const }]
        : []),
      ...projectionCues(built),
    ],
  };
  return done([...aux.steps, traceStep, parallelStep], aux.search);
}

/** The trace method for the two construction tasks. */
export function solveConstructionTraces(kind: TaskKind, input: SolveInput): SolveOutcome {
  const context = constructionContext(input);
  if (typeof context === 'string') return { ok: false, error: context };
  return kind === 'construct-projection' ? solveProjectionTraces(input) : solveLineTraces(input);
}
