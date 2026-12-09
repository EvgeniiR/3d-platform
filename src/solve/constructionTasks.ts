import { tr } from '../i18n/messages';
/**
 * The construction tasks “Construct a line through a point parallel to a line” and “Construct the projection of a point in a line's direction”: the answer is the construction itself (D-072).
 *
 * The solver asks the very planner behind the drawing press (`planChord`, `planImage` in
 * `src/model/parallelPlans.ts`), so the letters of the solution are the letters the press will
 * give the points, and a refusal is the press's own sentence. Both methods name the same
 * constructed points and their locations on the figure. The coordinate method finds and
 * reports the coordinates of a projection, while the trace method constructs it in the
 * auxiliary plane the textbook draws (`constructionTraces.ts`). The solver imports the model
 * only, never `src/app`.
 */

import { planeFromPoints } from '../geometry/section';
import { displayName, escapeName, radToTex, valueInContextTex, vecToTex } from '../math/format';
import { RAD_ONE, radAdd, radCmp, radDiv, radIsZero, radNeg, radSign, radSub } from '../math/rad';
import { type V3, vAdd, vCross, vDot, vEq, vIsZero, vScale, vSub } from '../math/vec3';
import { computeFigure, type FigureFace } from '../model/figure';
import { locationOnSurface, type ChordEnd } from '../model/parallelLine';
import { planChord, planImage, type PlacedEnd } from '../model/parallelPlans';
import { resolveScene } from '../model/resolveScene';
import { faceName, faceRefsForDisplay, lineEndsForDisplay, lineNameForDisplay } from '../model/sceneNames';
import type { PointDef, Scene } from '../model/types';
import { coordinateSymbols } from './dimensions';
import { affineCoefficients, prepareAffineCoordinates } from './affineCoordinates';
import { coordsTex, linearInT, vectorTex } from './helpers';
import { affinePointCoordinateRow, coordinateSteps, divisionParameterReading } from './constructedPoints';
import { partsRatio } from './templates/math';
import { planeOfSlot, planeRecordOf } from './givenPlane';
import { cuttingPlaneStep } from './planeSteps';

import {
  fitNote,
  fitsNote,
  getTaskSpec,
  type Cue,
  type GivenPlane,
  type Pt,
  type SolutionStep,
  type SolveOutcome,
  type TaskKind,
  type SolveInput,
} from './types';

/** What the planners work on: the scene, and the figure's faces with the ids the scene gives them. */
export interface ConstructionContext {
  scene: Scene;
  faces: FigureFace[];
}

export function constructionContext(input: SolveInput): ConstructionContext | string {
  const blocked = input.surfaceError ?? tr('Для построения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин');
  if (!input.scene) return tr('Построение выполняется на чертеже, а у этой задачи чертежа нет');
  if (!input.faces || input.faces.length === 0) return blocked;
  const faces = computeFigure(input.scene, resolveScene(input.scene)).faces;
  return faces.length === 0 ? blocked : { scene: input.scene, faces };
}

/** A point of a scene as the solver holds points. */
function ptOf(scene: Scene, id: string, position: V3): Pt {
  return { id, name: scene.points.find((point) => point.id === id)?.name ?? id, position };
}

const texOf = (point: Pt): string => escapeName(point.name);

/** «KM», in the order the figure names a line: the ends' display order, both as words and as TeX. */
function lineWords(scene: Scene, a: Pt, b: Pt): { display: string; tex: string } {
  const [first, second] = lineEndsForDisplay(scene, a.id, b.id);
  const byId = new Map([a, b].map((point) => [point.id, point]));
  return {
    display: lineNameForDisplay(scene, a.id, b.id),
    tex: `${texOf(byId.get(first) as Pt)}${texOf(byId.get(second) as Pt)}`,
  };
}

/** The exact factor `k` of `v = k·base`, for vectors already known to be parallel. */
function factorOf(v: V3, base: V3): ReturnType<typeof radDiv> {
  const axis = (['x', 'y', 'z'] as const).find((name) => !radIsZero(base[name]));
  return axis === undefined ? null : radDiv(v[axis], base[axis]);
}

/** «MN = k·AB» — or plain parallelism where the factor has no closed form. */
function proportionalLine(from: Pt, to: Pt, base: readonly [Pt, Pt]): string {
  const factor = vIsZero(vCross(vSub(to.position, from.position), vSub(base[1].position, base[0].position)))
    ? factorOf(vSub(to.position, from.position), vSub(base[1].position, base[0].position))
    : null;
  return factor === null
    ? `${vectorTex(from, to)}\\parallel${vectorTex(base[0], base[1])}`
    : `${vectorTex(from, to)}=${valueInContextTex(factor, 'factor')}\\cdot${vectorTex(base[0], base[1])}`;
}

/** Is the place strictly inside the convex body: on the inner side of every face plane. */
function insideBody(faces: readonly FigureFace[], at: V3): boolean {
  const corners = faces.flatMap((face) => face.positions);
  return faces.every((face) => {
    const [a, b] = face.positions;
    const plane = face.positions
      .slice(2)
      .map((c) => planeFromPoints(a, b, c))
      .find((found) => found !== null);
    if (!plane) return false;
    const inner = corners.map((corner) => radSign(vDot(plane.normal, vSub(corner, a)))).find((sign) => sign !== 0);
    return inner !== undefined && radSign(vDot(plane.normal, vSub(at, a))) === inner;
  });
}

/** Where a constructed point stands on the figure, in words: «вершина B₁», «точка M на ребре BC», … */
function placeWords(scene: Scene, faces: readonly FigureFace[], name: string, at: V3, known?: ChordEnd | null): string {
  const end = known === undefined ? locationOnSurface(faces, at) : known;
  if (end === null) return insideBody(faces, at) ? tr('точка {{0}} внутри фигуры', [name]) : tr('точка {{0}} вне фигуры', [name]);
  switch (end.kind) {
    case 'vertex':
      return tr('вершина {{0}}', [name]);
    case 'edge':
      return tr('точка {{0}} на ребре {{1}}', [name, lineNameForDisplay(scene, end.a, end.b)]);
    case 'face':
      return tr('точка {{0}} в грани {{1}}', [name, faceName(scene, end.refs)]);
  }
}

/** A point of the answer that the derivation steps find: a virtual copy carrying its definition. */
function derivedCopy(scene: Scene, id: string, name: string, at: V3, def: PointDef): { pt: Pt; point: Scene['points'][number] } {
  const rawName = scene.points.find((point) => point.id === id)?.name ?? name;
  return { pt: { id: `derived-${id}`, name: rawName, position: at }, point: { id: `derived-${id}`, name: rawName, role: 'aux', def } };
}

/* ─────────────────────────────── a line through a point ─────────────────────────────── */

export interface LineConstruction {
  context: ConstructionContext;
  /** The scene with the points of the ends added: the letters of the answer. */
  scene: Scene;
  point: Pt;
  line: readonly [Pt, Pt];
  /** The two ends of the drawn segment; the given point itself where it is an end. */
  ends: readonly [Pt, Pt];
  placed: readonly [PlacedEnd, PlacedEnd];
  /** The segment is an edge of the figure. */
  edge: boolean;
  /** The given point is one of the ends. */
  pointIsEnd: boolean;
  segment: { display: string; tex: string };
  /** Where the ends other than the given point stand, in words: «точка M на ребре BC». */
  places: string;
  answerText: string;
  answerTex: string;
}

export function lineConstruction(input: SolveInput): LineConstruction | string {
  const context = constructionContext(input);
  if (typeof context === 'string') return context;
  const [point] = input.slots.point ?? [];
  const [a, b] = input.slots.line ?? [];
  if (!point || !a || !b) return tr('Не заполнено: нужны точка и прямая');
  const plan = planChord(context.scene, resolveScene(context.scene), context.faces, point.id, [a.id, b.id]);
  if (!plan.ok) return plan.reason;
  const scene = plan.scene;
  const ends = plan.ends.map((end) => ptOf(scene, end.id, end.at)) as unknown as readonly [Pt, Pt];
  const pointIsEnd = ends.some((end) => end.id === point.id);
  // The given point is named first, as «KM» reads; otherwise the ends run in the order of the line.
  const ordered = pointIsEnd && ends[1].id === point.id ? ([ends[1], ends[0]] as const) : ends;
  const segment = pointIsEnd
    ? { display: `${displayName(ordered[0].name)}${displayName(ordered[1].name)}`, tex: `${texOf(ordered[0])}${texOf(ordered[1])}` }
    : lineWords(scene, ends[0], ends[1]);
  const direction = lineWords(scene, a, b);
  const answerTex = pointIsEnd
    ? `${segment.tex}\\parallel ${direction.tex}`
    : `${segment.tex}\\parallel ${direction.tex},\\ ${texOf(point)}\\in ${segment.tex}`;
  const places = plan.ends
    .filter((end) => end.id !== point.id)
    .map((end) =>
      placeWords(
        scene,
        context.faces,
        displayName(ends[plan.ends.indexOf(end)].name),
        end.at,
        end.on.kind === 'point' ? undefined : end.on,
      ),
    )
    .join(', ');
  const answerText = plan.edge
    ? tr('Искомая прямая — ребро {{0}}', [segment.display])
    : tr('Искомая прямая — {{0}}: {{1}}', [segment.display, places]);
  return {
    context,
    scene,
    point,
    line: [a, b],
    ends,
    placed: plan.ends,
    edge: plan.edge,
    pointIsEnd,
    segment,
    places,
    answerText,
    answerTex,
  };
}

/** The final drawing of the line's answer, and the cues the closing step adds to its own. */
export function lineCues(built: LineConstruction): Cue[] {
  const [a, b] = built.line;
  const [first, second] = built.ends;
  return [
    { kind: 'segment', from: first.position, to: second.position, color: 'result', label: built.segment.display },
    ...built.ends
      .filter((end) => end.id !== built.point.id)
      .map((end): Cue => ({ kind: 'point', at: end.position, label: displayName(end.name), color: 'result' })),
    { kind: 'point', at: built.point.position, label: displayName(built.point.name), color: 'b' },
    { kind: 'line', through: a.position, direction: vSub(b.position, a.position), color: 'a', label: lineWords(built.scene, a, b).display },
  ];
}

/** «Искомая прямая»: the ends of the segment and that it is parallel to the given line. */
function lineResultStep(built: LineConstruction): SolutionStep {
  const [first, second] = built.ends;
  const [a, b] = built.line;
  const lines = [proportionalLine(first, second, [a, b])];
  if (!built.pointIsEnd) lines.push(`${texOf(built.point)}\\in ${built.segment.tex}`);
  const name = lineWords(built.scene, a, b).display;
  return {
    id: 'construction-line',
    title: tr('Искомая прямая'),
    lines,
    note: tr('Искомая прямая проходит через {{0}} и имеет направление {{1}}. На рисунке она показана отрезком {{2}}{{3}}.', [
      displayName(built.point.name),
      name,
      built.segment.display,
      built.edge ? tr(': это ребро фигуры') : `: ${built.places}`,
    ]),
    cues: lineCues(built),
  };
}

/* ─────────────────────────────── the projection of a point ─────────────────────────────── */

export interface ProjectionConstruction {
  context: ConstructionContext;
  scene: Scene;
  point: Pt;
  direction: readonly [Pt, Pt];
  given: GivenPlane;
  /** The image as a point of the scene the planner built; the given point itself when it is in the plane. */
  image: Pt;
  surface: ChordEnd | null;
  def: PointDef;
  inPlane: boolean;
  answerText: string;
  answerTex: string;
}

/** The plane as TeX: a plane through three points in brackets, a plane by parallelism as its field writes it. */
export function planeTex(given: GivenPlane): string {
  return given.form === 'points' ? `(${given.name.tex})` : given.name.tex;
}

export function projectionConstruction(input: SolveInput): ProjectionConstruction | string {
  const context = constructionContext(input);
  if (typeof context === 'string') return context;
  const [point] = input.slots.point ?? [];
  const [a, b] = input.slots.direction ?? [];
  if (!point || !a || !b) return tr('Не заполнено: нужны точка и направление проектирования');
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const plan = planImage(context.scene, point.id, [a.id, b.id], planeRecordOf(given));
  if (!plan.ok) return plan.reason;
  const scene = plan.scene;
  const image = ptOf(scene, plan.id, plan.at);
  const direction = lineWords(scene, a, b);
  const name = displayName(point.name);
  if (plan.inPlane) {
    return {
      context,
      scene,
      point,
      direction: [a, b],
      given,
      image,
      surface: null,
      def: plan.def,
      inPlane: true,
      answerText: tr('Точка {{0}} лежит в плоскости {{1}}: её проекция — она сама', [name, given.name.display]),
      answerTex: `${texOf(point)}\\in${planeTex(given)}`,
    };
  }
  const imageName = displayName(image.name);
  const surface = locationOnSurface(context.faces, plan.at);
  const place = placeWords(scene, context.faces, imageName, plan.at, surface);
  return {
    context,
    scene,
    point,
    direction: [a, b],
    given,
    image,
    surface,
    def: plan.def,
    inPlane: false,
    answerText: tr('Проекция точки {{0}} — {{1}}', [name, place]),
    answerTex: `${texOf(point)}${texOf(image)}\\parallel ${direction.tex},\\ ${texOf(image)}\\in${planeTex(given)}`,
  };
}

/** The cues of the projection's answer: the line through the point along the direction, the image, the given objects. */
export function projectionCues(built: ProjectionConstruction): Cue[] {
  const [a, b] = built.direction;
  const { name, plane } = built.given;
  const face = built.context.faces.find(({ positions }) =>
    positions.every((position) => radIsZero(vDot(plane.normal, vSub(position, plane.point)))),
  );
  return [
    { kind: 'plane', plane, ...(face ? { outline: face.positions } : {}), color: 'aux', label: name.display },
    ...(built.inPlane
      ? []
      : [
          {
            kind: 'segment',
            from: built.point.position,
            to: built.image.position,
            color: 'result',
            label: displayName(built.point.name) + displayName(built.image.name),
          } as Cue,
        ]),
    { kind: 'point', at: built.image.position, label: displayName(built.image.name), color: 'result' },
    ...(built.inPlane ? [] : [{ kind: 'point', at: built.point.position, label: displayName(built.point.name), color: 'b' } as Cue]),
    { kind: 'line', through: a.position, direction: vSub(b.position, a.position), color: 'a', label: lineWords(built.scene, a, b).display },
  ];
}

/** «Проекция точки»: the image lies on the line through the point parallel to the direction, and in the plane. */
function projectionResultStep(built: ProjectionConstruction): SolutionStep {
  const { point, image, direction, given } = built;
  if (built.inPlane) {
    const [through] = given.through;
    return {
      id: 'point-in-plane',
      title: tr('Точка лежит в плоскости'),
      lines: [`\\vec n\\cdot${vectorTex(through, point)}=0`],
      note: tr('Вектор {{0}}{{1}} перпендикулярен нормали плоскости {{2}}: точка {{3}} лежит в ней, и её проекция — она сама.', [
        displayName(through.name),
        displayName(point.name),
        given.name.display,
        displayName(point.name),
      ]),
      cues: projectionCues(built),
    };
  }
  return {
    id: 'construction-image',
    title: tr('Проекция точки'),
    lines: [proportionalLine(point, image, direction), `${texOf(image)}\\in${planeTex(given)}`],
    note: tr(
      '{{0}} лежит на прямой через {{1}} параллельно {{2}} и в плоскости {{3}}. Эта прямая пересекает плоскость в единственной точке, поэтому {{0}} — искомая проекция.',
      [displayName(image.name), displayName(point.name), lineWords(built.scene, direction[0], direction[1]).display, given.name.display],
    ),
    cues: projectionCues(built),
  };
}

/* ─────────────────────────────── the coordinate method ─────────────────────────────── */

/** The coordinate steps of a construction: the given points, the crossings found one by one, the closing step. */
function coordinateConstruction(
  input: SolveInput,
  scene: Scene,
  listed: readonly Pt[],
  derived: readonly ReturnType<typeof derivedCopy>[],
): SolutionStep[] {
  const virtual: Scene = { ...scene, points: [...scene.points, ...derived.map((copy) => copy.point)] };
  const steps = coordinateSteps(
    { ...input, scene: virtual, allPoints: [...(input.allPoints ?? []), ...derived.map((copy) => copy.pt)] },
    listed,
  );
  return steps;
}

/** In a tetrahedron, a line parallel to an edge changes only the two coefficients at that edge's vertices. */
function tetrahedronChordSteps(input: SolveInput, built: LineConstruction): SolutionStep[] | null {
  const {
    point,
    line: [a, b],
    ends,
    placed,
    scene,
  } = built;
  if (built.context.faces.length !== 4 || built.pointIsEnd || placed.some((end) => end.on.kind !== 'face')) return null;
  const frame = prepareAffineCoordinates(input, [point], a.id);
  if (frame?.source !== 'tetrahedron' || frame.basis[0].id !== a.id || !frame.basis.slice(1).some((vertex) => vertex.id === b.id))
    return null;
  const [c, d] = frame.basis.slice(1).filter((vertex) => vertex.id !== b.id);
  const basis = frame.position(point);
  const weights = [basis.x, basis.y, basis.z];
  const bWeight = weights[frame.basis.findIndex((vertex) => vertex.id === b.id) - 1];
  const cWeight = weights[frame.basis.indexOf(c) - 1];
  const dWeight = weights[frame.basis.indexOf(d) - 1];
  const aWeight = weights.reduce(radSub, RAD_ONE);
  if ([aWeight, bWeight, cWeight, dWeight].some((weight) => radSign(weight) <= 0)) return null;

  const direction = vSub(b.position, a.position);
  const lower = radNeg(bWeight);
  if (
    !vEq(vAdd(point.position, vScale(direction, lower)), ends[0].position) ||
    !vEq(vAdd(point.position, vScale(direction, aWeight)), ends[1].position)
  )
    return null;

  const [first, second] = ends;
  const faceCues = [
    [a, c, d],
    [b, c, d],
  ].map((vertices): Extract<Cue, { kind: 'polygon' }> => ({
    kind: 'polygon',
    points: vertices.map((vertex) => vertex.position),
    color: 'aux',
    label: faceName(
      scene,
      vertices.map((vertex) => vertex.id),
    ),
    filled: false,
  }));
  const [lowerFace, upperFace] = faceCues.map((cue) => cue.label!);
  const cues = lineCues(built);
  const pointTex = texOf(point);
  const moving = [
    `\\left(${linearInT(aWeight, radNeg(RAD_ONE))}\\right)${texOf(a)}`,
    `\\left(${linearInT(bWeight, RAD_ONE)}\\right)${texOf(b)}`,
    `${radToTex(cWeight)}${texOf(c)}`,
    `${radToTex(dWeight)}${texOf(d)}`,
  ];
  return [
    ...frame.steps(),
    {
      id: 'tetrahedron-line-interval',
      title: tr('Часть прямой внутри тетраэдра'),
      lines: [
        `X(t)=${pointTex}+t\\,${vectorTex(a, b)}`,
        `X(t)=${moving.join('+')}`,
        `${linearInT(aWeight, radNeg(RAD_ONE))}\\ge0,\\quad ${linearInT(bWeight, RAD_ONE)}\\ge0`,
        `${radToTex(lower)}\\le t\\le ${radToTex(aWeight)}`,
      ],
      note: tr(
        'Точка принадлежит тетраэдру тогда и только тогда, когда её коэффициенты при вершинах неотрицательны и в сумме дают 1. При движении вдоль ребра {{0}} меняются только два коэффициента, а их сумма сохраняется.',
        [lineWords(scene, a, b).display],
      ),
      cues: cues.filter((cue) => cue.kind !== 'point' || cue.color !== 'result'),
    },
    {
      id: 'construction-line',
      title: tr('Концы отрезка в тетраэдре'),
      lines: [
        `t=${radToTex(lower)}:\\quad ${texOf(first)}=${pointTex}-${valueInContextTex(bWeight, 'factor')}\\,${vectorTex(a, b)}`,
        coordsTex(first),
        `t=${radToTex(aWeight)}:\\quad ${texOf(second)}=${pointTex}+${radToTex(aWeight)}\\,${vectorTex(a, b)}`,
        coordsTex(second),
        built.answerTex,
      ],
      note: tr(
        'В нижней границе обнуляется коэффициент при вершине {{0}}, поэтому {{1}} лежит в грани {{2}}. В верхней границе обнуляется коэффициент при {{3}}, поэтому {{4}} лежит в грани {{5}}. Координаты концов записываем в исходной системе.',
        [displayName(b.name), displayName(first.name), lowerFace, displayName(a.name), displayName(second.name), upperFace],
      ),
      cues: [...faceCues, ...cues],
    },
  ];
}

function solveLineCoordinate(input: SolveInput): SolveOutcome {
  const built = lineConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const derived = built.placed.flatMap((end, index) =>
    end.def === null ? [] : [derivedCopy(built.scene, end.id, built.ends[index].name, end.at, end.def)],
  );
  const listed = [
    built.point,
    ...built.line,
    ...built.ends.flatMap((end, index) => (end.id === built.point.id || built.placed[index].def !== null ? [] : [end])),
    ...derived.map((copy) => copy.pt),
  ];
  const steps = tetrahedronChordSteps(input, built) ?? [
    ...coordinateConstruction(input, built.scene, listed, derived),
    ...coordinateLineResultSteps(built),
  ];
  return {
    ok: true,
    solution: {
      question: getTaskSpec('construct-parallel-line').title,
      steps: renameDerived(steps),
      answerText: built.answerText,
      answerTex: built.answerTex,
      cues: lineCues(built),
      warnings: [],
    },
  };
}

/** Keep a single face-membership check with the conclusion when both fit on the same card. */
function coordinateLineResultSteps(built: LineConstruction): SolutionStep[] {
  const conclusion = lineResultStep(built);
  const faceSteps = built.placed.flatMap((end, index): SolutionStep[] => {
    if (end.on.kind !== 'face' || end.id === built.point.id) return [];
    const point = built.ends[index];
    const reading = faceTriangleReading(built.context, built.scene, point, end.on.refs);
    if (!reading) return [];
    return [{ id: `construction-line-face-${index}`, title: tr('Положение точки {{0}} на грани', [displayName(point.name)]), ...reading }];
  });
  const [face] = faceSteps;
  if (faceSteps.length === 1) {
    const note = `${face.note} ${conclusion.note}`;
    if (fitsNote(note)) {
      return [{ ...conclusion, lines: [...face.lines, ...conclusion.lines], note, cues: [...face.cues, ...conclusion.cues] }];
    }
  }
  return [...faceSteps.map((step) => ({ ...step, cues: [...step.cues, ...conclusion.cues] })), conclusion];
}

/** In triangle ABC, a point on AB projects along BC onto AC with its original directed fraction from A. */
function projectedDivisionSteps(input: SolveInput, built: ProjectionConstruction): SolutionStep[] | null {
  const { context, given, point, direction, image } = built;
  const def = context.scene.points.find((candidate) => candidate.id === point.id)?.def;
  if (!def || (def.kind !== 'midpoint' && def.kind !== 'ratio' && (def.kind !== 'on-line' || def.axis !== undefined))) return null;
  const origin = given.through.find((end) => end.id === def.a || end.id === def.b);
  if (!origin) return null;
  const farId = origin.id === def.a ? def.b : def.a;
  const far = direction.find((end) => end.id === farId);
  const target = direction.find((end) => end.id !== farId);
  if (!far || !target || !given.through.some((end) => end.id === target.id) || vEq(origin.position, target.position)) return null;
  const division = divisionParameterReading(def, origin.id === def.b);
  if (!division || vEq(point.position, far.position)) return null;
  const { t } = division;
  const onRay = (end: Pt) => vAdd(origin.position, vScale(vSub(end.position, origin.position), t));
  if (!vEq(onRay(far), point.position) || !vEq(onRay(target), image.position)) return null;

  const segment = (a: Pt, b: Pt) => `${texOf(a)}${texOf(b)}`;
  const name = (p: Pt) => displayName(p.name);
  const onTarget = vectorTex(origin, image),
    onSource = vectorTex(origin, point);
  const cues = projectionCues(built);
  const ratio = partsRatio(t);
  const construction = ratio
    ? tr('Разделим {{0}} точкой {{1}} в отношении {{2}} от {{3}}, как {{4}} делит {{5}}.', [
        name(origin) + name(target),
        name(image),
        ratio,
        name(origin),
        name(point),
        name(origin) + name(far),
      ])
    : tr('На прямой {{0}} отложим от {{1}} вектор t·{{0}} и назовём его конец {{2}}.', [
        name(origin) + name(target),
        name(origin),
        name(image),
      ]);
  // An authored coordinate already appears in its substitution. Template and constructed coordinates keep their derivations.
  const coordinatesGiven =
    !context.scene.template &&
    [origin, target].every((end) => context.scene.points.find((candidate) => candidate.id === end.id)?.def.kind === 'coords');
  return [
    ...(coordinatesGiven ? [] : coordinateSteps(input, [origin, target])),
    {
      id: 'construction-image',
      title: tr('Построение проекции в треугольнике {{0}}', [name(origin) + name(far) + name(target)]),
      lines: [
        `${division.row},\\quad ${onSource}=t\\,${vectorTex(origin, far)}`,
        `${onTarget}=t\\,${vectorTex(origin, target)}`,
        `${vectorTex(point, image)}=${onTarget}-${onSource}=t\\,${vectorTex(far, target)}`,
        ...(ratio ? [`${segment(origin, image)}:${segment(image, target)}=${ratio}`] : []),
      ],
      note: tr('{{0}} Тогда {{1}} параллельна {{2}}, а {{3}} лежит в плоскости {{4}}. Значит, {{3}} — искомая проекция.', [
        construction,
        name(point) + name(image),
        name(far) + name(target),
        name(image),
        given.name.display,
      ]),
      cues: [
        ...cues,
        { kind: 'segment', from: origin.position, to: far.position, color: 'b' },
        { kind: 'segment', from: origin.position, to: target.position, color: 'aux' },
        { kind: 'point', at: origin.position, label: name(origin), color: 'aux' },
      ],
      ...(context.scene.points.some((candidate) => candidate.id === image.id) ? {} : { defines: name(image) }),
    },
    {
      id: 'image-coordinates',
      title: tr('Координаты точки {{0}}', [name(image)]),
      lines: [affinePointCoordinateRow(image, origin, target, t)],
      note: tr('Прибавим к координатам {{0}} соответствующие координаты вектора {{1}}, умноженные на найденную долю.', [
        name(origin),
        name(origin) + name(target),
      ]),
      cues,
    },
  ];
}

/** A triangle inside the bounded face explains its location independently of plane membership. */
function faceTriangleReading(
  context: ConstructionContext,
  scene: Scene,
  image: Pt,
  refs: readonly string[],
): Pick<SolutionStep, 'lines' | 'note' | 'cues'> | null {
  const face = context.faces.find(({ ids }) => ids.length === refs.length && ids.every((id) => refs.includes(id)));
  if (!face) return null;
  const corners = faceRefsForDisplay(scene, face.ids).map((id) => ptOf(scene, id, face.positions[face.ids.indexOf(id)]));
  const a = corners[0];
  for (let i = 1; i < corners.length - 1; i++) {
    const b = corners[i];
    const c = corners[i + 1];
    const coefficients = affineCoefficients([vSub(b.position, a.position), vSub(c.position, a.position)], vSub(image.position, a.position));
    if (!coefficients) continue;
    const [s, t] = coefficients;
    const sum = radAdd(s, t);
    if (radSign(s) < 0 || radSign(t) < 0 || radCmp(sum, RAD_ONE) > 0) continue;
    const triangle = [a, b, c];
    const pointName = displayName(image.name);
    const triangleName = triangle.map((point) => displayName(point.name)).join('');
    const side = displayName(b.name) + displayName(c.name);
    return {
      lines: [
        `${vectorTex(a, image)}=${radToTex(s)}\\cdot${vectorTex(a, b)}+${radToTex(t)}\\cdot${vectorTex(a, c)}`,
        `${radToTex(s)}+${radToTex(t)}=${radToTex(sum)}\\le 1`,
      ],
      note: tr(
        'Проверим положение точки на грани. Делим неотрицательные коэффициенты на их сумму и получаем точку стороны {{0}}. Сумма не больше 1, поэтому {{1}} лежит на отрезке от {{2}} до этой точки, в треугольнике {{3}} грани {{4}}.',
        [side, pointName, displayName(a.name), triangleName, faceName(scene, face.ids)],
      ),
      cues: [
        { kind: 'polygon', points: triangle.map((point) => point.position), color: 'aux', filled: false },
        ...triangle.map((point): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'aux' })),
      ],
    };
  }
  return null;
}

/** Positive affine weights at the four hull vertices certify strict tetrahedral interior. */
function tetrahedronInteriorProjection(built: ProjectionConstruction): SolutionStep | null {
  const { image, scene } = built;
  const { faces } = built.context;
  if (faces.length !== 4 || faces.some((face) => face.ids.length !== 3)) return null;
  const corners = new Map(faces.flatMap((face) => face.ids.map((id, i) => [id, face.positions[i]] as const)));
  if (corners.size !== 4) return null;
  const vertices = scene.points.flatMap(({ id }) => {
    const position = corners.get(id);
    return position ? [ptOf(scene, id, position)] : [];
  });
  if (vertices.length !== 4) return null;
  const [origin, ...other] = vertices;
  const coefficients = affineCoefficients(
    other.map((vertex) => vSub(vertex.position, origin.position)),
    vSub(image.position, origin.position),
  );
  if (!coefficients) return null;
  const weights = [coefficients.reduce(radSub, RAD_ONE), ...coefficients];
  if (weights.some((weight) => radSign(weight) <= 0)) return null;
  const names = vertices.map(texOf);
  const weightNames = names.map((name) => `\\lambda_{${name}}`);
  return {
    id: 'construction-image-interior',
    title: tr('Положение точки {{0}} в тетраэдре', [displayName(image.name)]),
    lines: [
      `${texOf(image)}=${names.map((name, index) => `${weightNames[index]}${name}`).join('+')}`,
      `(${weightNames.join(',')})=\\left(${weights.map(radToTex).join(';\\,')}\\right)`,
      `${weightNames.join('+')}=1`,
    ],
    note: tr(
      'В записи точки {{0}} через вершины тетраэдра все коэффициенты положительны и в сумме дают 1. Поэтому {{0}} строго внутри тетраэдра.',
      [displayName(image.name)],
    ),
    cues: [
      ...projectionCues(built),
      ...vertices.map((vertex): Cue => ({ kind: 'point', at: vertex.position, label: displayName(vertex.name), color: 'aux' })),
    ],
  };
}

function solveProjectionCoordinate(input: SolveInput): SolveOutcome {
  const built = projectionConstruction(input);
  if (typeof built === 'string') return { ok: false, error: built };
  const { point, direction, given, image } = built;
  let steps = built.inPlane ? null : projectedDivisionSteps(input, built);
  if (built.inPlane) {
    // The plane is not cutting anything: it is the plane the point is projected onto.
    const cutting = cuttingPlaneStep(given, input.scale, undefined, {
      id: 'cutting-plane',
      title: tr('Плоскость {{0}}', [given.name.display]),
      pointsNote: tr('Плоскость задаём уравнением — по нему находим проекцию точки.'),
    });
    steps = [
      ...coordinateConstruction(input, built.scene, [point, ...given.through], []),
      ...(cutting ? [{ ...cutting.step, cues: mutePlane(cutting.step.cues) }] : []),
      projectionResultStep(built),
    ];
  } else if (!steps) {
    const copy = derivedCopy(built.scene, image.id, image.name, image.position, built.def);
    steps = [
      ...coordinateConstruction(input, built.scene, [point, ...direction, copy.pt], [copy]).map((step) => ({
        ...step,
        cues: step.id === `derive-${copy.pt.id}` ? projectionCues(built) : mutePlane(step.cues),
        note:
          step.id === 'coords'
            ? tr('Прямая проектирования проходит через {{0}} параллельно {{1}}.', [
                displayName(point.name),
                lineWords(built.scene, ...direction).display,
              ])
            : step.note,
      })),
      projectionResultStep(built),
    ];
  }
  if (!built.inPlane && !built.surface) {
    const interior = tetrahedronInteriorProjection(built);
    if (interior) steps.push(interior);
    const vertices = built.context.faces.flatMap((face) => face.positions);
    const axis = (['z', 'x', 'y'] as const).find((key) => {
      const deviations = vertices.map((at) => radCmp(image.position[key], at[key]));
      return deviations.length && (deviations.every((sign) => sign > 0) || deviations.every((sign) => sign < 0));
    });
    if (axis) {
      const above = radCmp(image.position[axis], vertices[0][axis]) > 0;
      const extremum = vertices.reduce((bound, at) =>
        (above ? radCmp(at[axis], bound[axis]) > 0 : radCmp(at[axis], bound[axis]) < 0) ? at : bound,
      );
      const symbol = coordinateSymbols(input.scale)[(['x', 'y', 'z'] as const).indexOf(axis)];
      const last = steps[steps.length - 1];
      steps[steps.length - 1] = {
        ...last,
        lines: [
          ...last.lines,
          `${symbol}_{${texOf(image)}}=${radToTex(image.position[axis])}${above ? '>' : '<'}${radToTex(extremum[axis])}=${symbol}_{\\mathrm{${above ? 'max' : 'min'}}}`,
        ],
        note: tr(
          'Точка {{0}} — единственное пересечение прямой проектирования с плоскостью. Её координата выходит за диапазон координат вершин, поэтому она вне выпуклого многогранника.',
          [displayName(image.name)],
        ),
      };
    }
  }
  const reading = built.surface?.kind === 'face' ? faceTriangleReading(built.context, built.scene, image, built.surface.refs) : null;
  if (reading) {
    const last = steps[steps.length - 1];
    steps[steps.length - 1] = {
      ...last,
      lines: [...last.lines, ...reading.lines],
      note: fitNote(`${last.note} ${reading.note}`, `${tr('Единственная точка пересечения — искомая проекция.')} ${reading.note}`),
      cues: [...last.cues, ...reading.cues],
    };
  }
  return {
    ok: true,
    solution: {
      question: getTaskSpec('construct-projection').title,
      steps: renameDerived(steps),
      answerText: built.answerText,
      answerTex: built.inPlane ? built.answerTex : `${texOf(image)}${vecToTex(image.position)},\\quad ${built.answerTex}`,
      cues: projectionCues(built),
      warnings: [],
    },
  };
}

/** The plane of the projection is the background of the picture: only the direction and the point are accents. */
function mutePlane(cues: readonly Cue[]): Cue[] {
  return cues.map((cue) => (cue.kind === 'plane' ? { ...cue, color: 'aux' as const } : cue));
}

/** The derivation of a copied point is the step of the point itself: `derive-derived-M` is `derive-M`. */
function renameDerived(steps: readonly SolutionStep[]): SolutionStep[] {
  return steps.map((step) =>
    step.id.startsWith('derive-derived-') ? { ...step, id: `derive-${step.id.slice('derive-derived-'.length)}` } : step,
  );
}

export function solveConstructionCoordinate(kind: TaskKind, input: SolveInput): SolveOutcome {
  return kind === 'construct-projection' ? solveProjectionCoordinate(input) : solveLineCoordinate(input);
}
