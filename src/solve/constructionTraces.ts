/**
 * The trace method for the construction tasks «Построить прямую через точку параллельно
 * прямой» and «Построить проекцию точки вдоль прямой»: the school construction of the
 * textbook's «стандартное сечение».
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

import { displayName, escapeName } from '../math/format';
import { radIsZero, radSign } from '../math/rad';
import { type V3, vCross, vDot, vIsZero, vSub } from '../math/vec3';
import type { Plane } from '../geometry/section';
import type { FigureFace } from '../model/figure';
import type { PointDef } from '../model/types';
import {
  constructionContext,
  lineConstruction,
  lineCues,
  planeTex,
  projectionConstruction,
  projectionCues,
  type LineConstruction,
} from './constructionTasks';
import { planeOfSlot } from './givenPlane';
import { sectionLabels, type PolygonLabel } from './helpers';
import { faceView } from './stepViews';
import { traceConstruction } from './traces';
import type { SolveInput } from './solvers';
import { getTaskSpec, type Cue, type Pt, type SolutionStep, type SolveOutcome, type TaskKind } from './types';

const CHOOSE_COORDINATE = 'Выберите координатно-векторный метод.';

/** The auxiliary plane's polygon: a face of the figure or the section of the figure by that plane. */
interface AuxPlane {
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

/**
 * Why the point stands in this face by its own definition, without coordinates: it is a vertex
 * of the face, a point of a line through two vertices of the face (midpoint, ratio, on-line),
 * or a point given on that very face. `null` when the definition does not say so.
 */
function facePremise(input: SolveInput, face: FigureFace, point: Pt, faceName: string): { reason: string } | null {
  const own = point.name;
  if (face.ids.includes(point.id)) return { reason: `${displayName(own)} — вершина грани ${faceName}` };
  const def: PointDef | undefined = input.scene?.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def) return null;
  const nameOf = (id: string) => displayName(input.allPoints?.find((candidate) => candidate.id === id)?.name ?? id);
  if ((def.kind === 'midpoint' || def.kind === 'ratio' || def.kind === 'on-line') && face.ids.includes(def.a) && face.ids.includes(def.b)) {
    return { reason: `${displayName(own)} лежит на прямой ${nameOf(def.a)}${nameOf(def.b)} грани ${faceName}` };
  }
  if (def.kind === 'on-face' && def.refs.length === face.ids.length && def.refs.every((id) => face.ids.includes(id))) {
    return { reason: `${displayName(own)} задана на грани ${faceName}` };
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
): AuxPlane | { error: string } {
  const [a, b] = line;
  const allPoints = [...(input.allPoints ?? []), ...known];
  const givenInput: SolveInput = { ...input, slots: { ...input.slots, plane: [point, a, b] }, planes: undefined };
  const given = planeOfSlot(givenInput, 'plane');
  if (typeof given === 'string') return { error: given };
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const lineTex = `${escapeName(a.name)}${escapeName(b.name)}`;
  const title = `Плоскость через ${displayName(point.name)} и прямую ${lineName}`;
  const pointCue: Cue = { kind: 'point', at: point.position, label: displayName(point.name), color: 'b' };
  const lineCue: Cue = { kind: 'line', through: a.position, direction: vSub(b.position, a.position), color: 'a', label: lineName };

  for (const face of faces) {
    if (!face.ids.includes(a.id) || !face.ids.includes(b.id)) continue;
    const labels = sectionLabels(face.positions, allPoints);
    const name = joined(labels);
    const premise = facePremise(input, face, point, name.display);
    if (!premise) continue;
    return {
      steps: [{
        id: 'aux-plane',
        title,
        lines: [`${escapeName(point.name)}\\in(${name.tex}),\\quad ${lineTex}\\subset(${name.tex})`],
        note: `${premise.reason}; прямая ${lineName} тоже лежит в этой грани. Через точку и прямую проходит одна плоскость — плоскость грани ${name.display}.`,
        cues: [{ kind: 'plane', plane: given.plane, outline: [...face.positions], color: 'aux' }, { kind: 'polygon', points: [...face.positions], color: 'aux' }, pointCue, lineCue],
        view: faceView(given.plane.normal, name.display, face.positions[0]),
      }],
      polygon: [...face.positions],
      labels,
      plane: given.plane,
      name,
      how: { tex: `(${name.tex})`, display: name.display },
    };
  }

  const built = traceConstruction({ ...givenInput, allPoints, planes: { plane: given } });
  if (!built.ok) return { error: built.error.replace(/(?:\s*Для объяснения[^.]*\.)?\s*Выберите [^.]*\.$/, ` ${CHOOSE_COORDINATE}`) };
  const rename = (text: string, from: string, to: string): string => (symbol === 'α' ? text : text.replaceAll(from, to));
  const name = joined(built.labels);
  const head: SolutionStep = {
    id: 'aux-plane',
    title,
    lines: [`${symbol === 'α' ? '\\alpha' : '\\beta'}\\ni ${escapeName(point.name)},\\quad ${symbol === 'α' ? '\\alpha' : '\\beta'}\\supset ${lineTex}`],
    note: `Через точку ${displayName(point.name)} и прямую ${lineName} проходит единственная плоскость ${symbol}: точка не лежит на прямой. Построим сечение фигуры этой плоскостью следами.`,
    cues: [{ kind: 'plane', plane: given.plane, outline: [...built.polygon], color: 'aux' }, pointCue, lineCue],
  };
  return {
    steps: [head, ...built.steps.map((step) => (symbol === 'α' ? step : {
      ...step,
      title: rename(step.title, 'α', 'β'),
      lines: step.lines.map((text) => rename(text, '\\alpha', '\\beta')),
      ...(step.note === undefined ? {} : { note: rename(step.note, 'α', 'β') }),
    }))],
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

const MISMATCH = `Построение методом следов не совпало с точным ответом. ${CHOOSE_COORDINATE}`;

/* ─────────────────────────────── a line through a point ─────────────────────────────── */

function solveLineTraces(input: SolveInput): SolveOutcome {
  const built = lineConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const context = built.context;
  const aux = auxiliaryPlane(input, context.faces, built.point, built.line, built.ends, 'α');
  if ('error' in aux) return { ok: false, error: aux.error };
  if (!built.ends.every((end) => onBoundary(aux.polygon, end.position))) return { ok: false, error: MISMATCH };
  return {
    ok: true,
    solution: {
      question: getTaskSpec('construct-parallel-line').title,
      steps: [...aux.steps, parallelInLine(built, aux)],
      answerText: built.answerText,
      answerTex: built.answerTex,
      cues: lineCues(built),
      warnings: [],
    },
  };
}

function parallelInLine(built: LineConstruction, aux: AuxPlane): SolutionStep {
  const [a, b] = built.line;
  const k = escapeName(built.point.name);
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const lineTex = `${escapeName(a.name)}${escapeName(b.name)}`;
  const found = built.edge
    ? `Это ребро ${built.segment.display} фигуры.`
    : `Она пересекает границу многоугольника ${aux.name.display} в точках ${built.ends.map((end) => displayName(end.name)).join(' и ')}: ${built.places}.`;
  return {
    id: 'parallel-in-plane',
    title: `Прямая через ${displayName(built.point.name)} параллельно ${lineName}`,
    lines: [
      `\\ell\\ni ${k},\\quad \\ell\\parallel ${lineTex},\\quad \\ell\\subset${aux.how.tex}`,
      `\\ell\\cap\\partial(${aux.name.tex})=\\{${built.ends.map((end) => escapeName(end.name)).join(',\\ ')}\\}`,
    ],
    note: `В плоскости ${aux.how.display} через ${displayName(built.point.name)} есть ровно одна прямая, параллельная ${lineName}. ${found}`,
    cues: [
      { kind: 'plane', plane: aux.plane, outline: [...aux.polygon], color: 'aux' },
      ...lineCues(built),
    ],
  };
}

/* ─────────────────────────────── the projection of a point ─────────────────────────────── */

/** The face whose plane is the plane of projection, if it is one. */
function faceOfPlane(faces: readonly FigureFace[], plane: Plane): FigureFace | null {
  return faces.find((face) => face.positions.every((corner) => radIsZero(vDot(plane.normal, vSub(corner, plane.point))))) ?? null;
}

function solveProjectionTraces(input: SolveInput): SolveOutcome {
  const built = projectionConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const question = getTaskSpec('construct-projection').title;
  const done = (steps: SolutionStep[]): SolveOutcome => ({
    ok: true,
    solution: { question, steps, answerText: built.answerText, answerTex: built.answerTex, cues: projectionCues(built), warnings: [] },
  });
  const { point, given, image } = built;
  const p = escapeName(point.name);
  const planeName = given.name.display;
  if (built.inPlane) {
    return done([{
      id: 'point-in-plane',
      title: 'Точка лежит в плоскости',
      lines: [`${p}\\in${planeTex(given)}`],
      note: `Точка ${displayName(point.name)} лежит в плоскости ${planeName}: проектировать её нечем, её проекция — она сама.`,
      cues: [{ kind: 'point', at: point.position, label: displayName(point.name), color: 'result' }],
    }]);
  }
  const face = faceOfPlane(built.context.faces, given.plane);
  if (!face) return { ok: false, error: `Метод следов не проектирует на плоскость ${planeName}: он умеет это только для грани фигуры. ${CHOOSE_COORDINATE}` };
  const [a, b] = built.direction;
  if (vIsZero(vCross(vSub(point.position, a.position), vSub(b.position, a.position)))) {
    return { ok: false, error: `Метод следов не проектирует эту точку: она лежит на прямой проектирования. ${CHOOSE_COORDINATE}` };
  }
  const aux = auxiliaryPlane(input, built.context.faces, point, built.direction, [image], 'β');
  if ('error' in aux) return { ok: false, error: aux.error };

  // The trace of the auxiliary plane on the plane of projection: the side of its polygon lying in it.
  const inProjection = (at: V3): boolean => radIsZero(vDot(given.plane.normal, vSub(at, given.plane.point)));
  const sideIndex = aux.polygon.findIndex((from, index) => inProjection(from) && inProjection(aux.polygon[(index + 1) % aux.polygon.length]));
  if (sideIndex < 0) {
    return { ok: false, error: `Метод следов не строит эту проекцию: плоскость через ${displayName(point.name)} и прямую ${displayName(a.name)}${displayName(b.name)} не режет грань ${planeName}, и следа на плоскости проекции нет. ${CHOOSE_COORDINATE}` };
  }
  const from = aux.polygon[sideIndex];
  const to = aux.polygon[(sideIndex + 1) % aux.polygon.length];
  if (!vIsZero(vCross(vSub(image.position, from), vSub(to, from)))) return { ok: false, error: MISMATCH };
  const trace = joined([aux.labels[sideIndex], aux.labels[(sideIndex + 1) % aux.polygon.length]]);
  const leg = vSub(to, from);
  const onSide = radSign(vDot(vSub(image.position, from), leg)) >= 0 && radSign(vDot(vSub(image.position, to), leg)) <= 0;
  const lineName = `${displayName(a.name)}${displayName(b.name)}`;
  const imageName = displayName(image.name);
  const projectionCue: Cue = { kind: 'plane', plane: given.plane, outline: [...face.positions], color: 'aux' };
  const traceCue: Cue = { kind: 'segment', from, to, color: 'aux', label: trace.display };
  const auxCue: Cue = { kind: 'plane', plane: aux.plane, outline: [...aux.polygon], color: 'aux' };

  const traceStep: SolutionStep = {
    id: 'trace-on-plane',
    title: 'След на плоскости проекции',
    lines: [`${aux.how.tex}\\cap${planeTex(given)}=${trace.tex}`],
    note: `Плоскость ${aux.how.display} пересекает плоскость проекции ${planeName} по прямой ${trace.display}: сторона многоугольника ${aux.name.display}, лежащая в грани ${planeName}, — след на этой грани.`,
    cues: [auxCue, projectionCue, traceCue],
  };
  const parallelStep: SolutionStep = {
    id: 'parallel-in-plane',
    title: `Прямая через ${displayName(point.name)} параллельно ${lineName}`,
    lines: [
      `\\ell\\ni ${p},\\quad \\ell\\parallel ${escapeName(a.name)}${escapeName(b.name)},\\quad \\ell\\subset${aux.how.tex}`,
      `${escapeName(image.name)}=\\ell\\cap ${trace.tex}`,
    ],
    note: `В плоскости ${aux.how.display} через ${displayName(point.name)} есть ровно одна прямая, параллельная ${lineName}. Она пересекает след ${trace.display}${onSide ? '' : ' (на его продолжении, вне стороны многоугольника)'} в точке ${imageName}: ${built.place}.`,
    cues: [auxCue, traceCue, ...projectionCues(built)],
  };
  return done([...aux.steps, traceStep, parallelStep]);
}

/** The trace method for the two construction tasks. */
export function solveConstructionTraces(kind: TaskKind, input: SolveInput): SolveOutcome {
  const context = constructionContext(input);
  if (typeof context === 'string') return { ok: false, error: context };
  return kind === 'construct-projection' ? solveProjectionTraces(input) : solveLineTraces(input);
}
