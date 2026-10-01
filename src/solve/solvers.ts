/**
 * Решатели задач координатно-векторным методом.
 *
 * Каждый решатель возвращает не только ответ, но и полную цепочку выкладок —
 * от координат точек до упрощения корней — и список подсказок, которые
 * подсвечиваются в 3D-сцене на соответствующем шаге.
 *
 * У каждого шага есть устойчивый `id`. Заголовок — видимая подпись, id — то, чем шаг
 * остаётся при пересчёте решения. Правило: один и тот же математический шаг в задаче
 * одного вида всегда получает один id, а шаг, который в другой ветке заменяет этот,
 * получает другой — это другой шаг, а не тот же самый в новом виде. Одинаковые id
 * в разных видах задач не мешают: шаги сопоставляются только внутри одного решения.
 */

import { polygonName } from '../geometry/polygonKind';
import { crossSection, footOnPlane, planeFromPoints, polygonArea, polygonAreaVector, type Plane, type SectionResult } from '../geometry/section';
import type { BodyGeometry } from '../model/bodies';
import { solidSection } from '../model/solidSection';
import { measuresOfSolid } from '../model/solidMeasures';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { faceRefsForDisplay } from '../model/scene';
import { roundDimensionEvidence } from './roundDimensions';
import { bodyGenitiveName } from '../tasks/bodyStatement';
import { pointOnRim, pointOnSphereAngle } from '../model/bodySurface';
import { RAD_ONE, RAD_ZERO, type Rad, radAbs, radDiv, radEq, radFromRat, radIsOne, radIsZero, radMul, radNeg, radSign, radSub, radToNumber } from '../math/rad';
import {
  planeEquationTex,
  radToTex,
  rootValue,
  valueInContextTex,
  toSmallestIntegers,
  vecToTex,
  displayName,
  escapeName,
  exactValue,
  lengthAnswer,
  piAnswer,
  piValue,
  piValueTex,
  rootSumValue,
  type RootValue,
} from '../math/format';
import { rat, ratMul } from '../math/rational';
import { type V3, vAdd, vCross, vDot, vIsZero, vLenSq, vScale, vScaleRat, vSub, vTriple, vCentroid, vEq } from '../math/vec3';
import {
  abbreviatedName,
  abbreviatedLabel,
  absTex,
  productSubstitutionTex,
  nameAmong,
  sectionLabels,
  type PolygonLabel,
  angleFromValue,
  areaFromVectorLines,
  crossDeterminantTex,
  divideByRoot,
  divideRoots,
  type ExactOrApprox,
  freshPointName,
  MEETING_POINT_NAMES,
  dotSubstitutionLines,
  factorTex,
  lengthDerivation,
  polygonAreaLines,
  productOfLengths,
  ratioAnswerTex,
  sectionAreaNote,
  quotientSubstitutionTex,
  scaleExact,
  sumOfPieces,
  tripleDeterminantTex,
  valueAnswerTex,
  vectorTex,
  signedSumTex,
  substitutedTerm,
} from './helpers';
import { FIGURE_TARGET, getTaskSpec, isPolyhedronId, threePointPlaneOnly, type Cue, type CueColor, type GivenPlane, type Pt, type SolutionStep, type SolveOutcome, type TaskKind } from './types';
import { constructedSection, contactPlace, sectionKindSteps } from './sectionKind';
import { constructedPair, pairCues, pairLabels, pairPlaneStep, parallelPlanesStep, parallelSectionsGate, recoloured, retinted } from './parallelSections';
import { meetingLines, meetingPlace, relateLines } from './lineMeeting';
import { divisionRatio, meetingDistance, meetingPointName, planeMeetingLines, segmentMeetsPlane, segmentPlaneRefusal } from './segmentPlane';
import { coordinateSteps } from './constructedPoints';
import { cuttingPlaneStep, normalOfPlane, planeOutline, vectorLine } from './planeSteps';
import { claimRefusal, isClaimKind } from './claims';
import { solveProof } from './proofSolvers';
import { solveConstructionCoordinate } from './constructionTasks';
import { solveConstructionTraces } from './constructionTraces';
import { solveSchool } from './school';
import { solveTraces } from './traces';
import { withStepViews } from './stepViews';
import { parallelPlaneSlot, planeOfSlot } from './givenPlane';
import { solutionQuestion } from './question';
import { polyhedronKindSteps } from './polyhedronKind';
import { cylinderLevelSectionPremises, sectionCenterName } from './roundSectionProof';
import { roundAxialAreaLines, roundCircleRadiusSteps, roundSectionPlaneStep } from './roundSectionDerivation';
import type { Scene } from '../model/types';
import type { SolutionMethod } from './types';
import type { MeasureScale } from '../math/dimension';
import { applyMeasureScale, coordinateSymbols } from './dimensions';

export interface SolveInput {
  method?: SolutionMethod;
  /** Semantic definitions and template parameters used as school-proof premises. */
  scene?: Scene;
  slots: Record<string, Pt[]>;
  /** Грани фигуры в порядке обхода — нужны для сечения. */
  faces?: V3[][];
  /** Почему геометрические операции над поверхностью фигуры заблокированы. */
  surfaceError?: string | null;
  /**
   * By slot key: a point the slot names that the figure could not place, as the sentence
   * that says why (`slotsToPoints`). Such a point is missing from `slots`, and the refusal
   * names it rather than counting the points that are left.
   */
  unresolved?: Record<string, string>;
  /** Все точки сцены — по ним подписываются вершины сечения. */
  allPoints?: Pt[];
  /** Круглые тела сцены — их можно выбрать предметом сечения. */
  bodies?: { id: string; label: string; geometry: BodyGeometry }[];
  /** Polyhedra on chosen points (`polyhedronSolveInputs`): measured and named, never cut (D-001). */
  polyhedra?: { id: string; label: string; /** The letters of its vertices in the order they were chosen. */ name: string; faces: V3[][]; error: string | null }[];
  /** Что именно сечём: `figure`, идентификатор тела или многогранника на точках. */
  targets?: Record<string, string>;
  /** Величина, в которой записаны длины сцены; координаты — её безразмерные коэффициенты. */
  scale?: MeasureScale | null;
  /**
   * By slot key: a plane field holding a plane given by parallelism (D-097), read by
   * `slotsToPoints` — its construction, or why it fixes no plane. Such a field's `slots` entry
   * holds only the points the plane passes through. A field of three points is not here:
   * `planeOfSlot` reads it from `slots`, so an input built by hand needs nothing more.
   */
  planes?: Record<string, GivenPlane | string>;
}

// The one reader of a plane field for every method; it lives beside `givenPlane`.
export { parallelPlaneSlot, planeOfSlot } from './givenPlane';

export function solve(kind: TaskKind, input: SolveInput): SolveOutcome {
  const spec = getTaskSpec(kind);
  for (const slot of spec.slots) {
    // Слот выбора тела хранит не точки, и проверять его точечными правилами нечем:
    // его значение разбирает сам решатель задачи.
    if (slot.target) continue;
    // A plane given by parallelism is checked as the construction it is, by the resolution
    // that fixes it (`planeOfSlot`), and only where the field accepts one: every other plane
    // field keeps three points and says so.
    if (slot.plane && parallelPlaneSlot(input, slot.key)) {
      if (!slot.planeDefinitions) return { ok: false, error: threePointPlaneOnly(slot) };
      const given = planeOfSlot(input, slot.key);
      if (typeof given === 'string') return { ok: false, error: given };
      continue;
    }
    const chosen = input.slots[slot.key] ?? [];
    if (chosen.length !== slot.count) {
      // A point the teacher named but the figure cannot place is short for its own reason.
      const unresolved = input.unresolved?.[slot.key];
      if (unresolved) return { ok: false, error: unresolved };
      return { ok: false, error: `Не заполнено: ${slot.label.toLowerCase()} — нужно точек: ${slot.count}` };
    }
    const ids = new Set(chosen.map((p) => p.id));
    if (ids.size !== chosen.length) {
      return { ok: false, error: `${slot.label}: точки не должны повторяться` };
    }
    // A line or plane must exist geometrically, even when coincident points have
    // different ids. Every method receives the same validated mathematical domain.
    if (slot.count === 2 && vEq(chosen[0].position, chosen[1].position)) {
      return { ok: false, error: `${slot.label}: точки прямой совпадают` };
    }
    if (slot.plane && !planeFromPoints(chosen[0].position, chosen[1].position, chosen[2].position)) {
      return { ok: false, error: `${slot.label}: три точки лежат на одной прямой и не задают плоскость` };
    }
  }

  if (kind === 'section-kind' || kind === 'construct-section') {
    const refusal = sectionKindGate(input);
    if (refusal) return { ok: false, error: refusal };
  }
  if (kind === 'construct-parallel-sections') {
    const pair = parallelSectionsGate(input);
    if (typeof pair === 'string') return { ok: false, error: pair };
  }
  // A proof task is refused unless its claim holds; every method then proves a true claim (`claims.ts`).
  const refusal = segmentPlaneGate(kind, input) ?? (isClaimKind(kind) ? claimRefusal(kind, input) : null);
  if (refusal !== null) return { ok: false, error: refusal };

  const outcome = input.method === 'traces'
    ? (isConstructionTask(kind) ? solveConstructionTraces(kind, input) : solveTraces(kind, input))
    : input.method && input.method !== 'coordinate'
      ? solveSchool(kind, input, input.method)
      : solveCoordinate(kind, input);
  if (!outcome.ok) return outcome;
  // Every method's steps are looked at by the same rules, so the geometric and the
  // coordinate explanation of one angle stand the class at one place (`stepViews.ts`).
  const solution = {
    ...withStepViews(kind, input.slots, planesOf(kind, input), outcome.solution),
    question: solutionQuestion(kind, input, outcome.solution.question),
    method: input.method ?? ('coordinate' as const),
  };
  return { ok: true, solution: input.scale ? applyMeasureScale(solution, kind, input.scale) : solution };
}

/**
 * The refusals of the two plane-and-segment questions, decided once before any method runs:
 * every method then sees only a configuration that has an answer (`segmentPlane.ts`).
 */
function segmentPlaneGate(kind: TaskKind, input: SolveInput): string | null {
  if (kind !== 'segment-plane-ratio' && kind !== 'segment-plane-length') return null;
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const [from] = input.slots.from;
  const [to] = input.slots.to;
  return segmentPlaneRefusal(kind, segmentMeetsPlane(from.position, to.position, given.plane), {
    from: displayName(from.name),
    to: displayName(to.name),
    plane: given.name.display,
  });
}

/** The two tasks whose answer is a point construction: a line through a point, the projection of a point. */
const isConstructionTask = (kind: TaskKind): boolean => kind === 'construct-parallel-line' || kind === 'construct-projection';

/** Every plane field of the task that fixes a plane, read by `planeOfSlot`. */
function planesOf(kind: TaskKind, input: SolveInput): Record<string, GivenPlane> {
  const planes: Record<string, GivenPlane> = {};
  for (const slot of getTaskSpec(kind).slots) {
    if (!slot.plane) continue;
    const given = planeOfSlot(input, slot.key);
    if (typeof given !== 'string') planes[slot.key] = given;
  }
  return planes;
}

function solveCoordinate(kind: TaskKind, input: SolveInput): SolveOutcome {
  switch (kind) {
    case 'angle-lines':
      return solveAngleLines(input);
    case 'angle-line-plane':
      return solveAngleLinePlane(input);
    case 'angle-planes':
      return solveAnglePlanes(input);
    case 'dihedral-edge':
      return solveDihedralEdge(input);
    case 'distance-point-plane':
      return solveDistancePointPlane(input);
    case 'distance-point-line':
      return solveDistancePointLine(input);
    case 'distance-skew-lines':
      return solveDistanceSkewLines(input);
    case 'segment-length':
      return solveSegmentLength(input);
    case 'segment-ratio':
      return solveSegmentRatio(input);
    case 'lines-position':
      return solveLinesPosition(input);
    case 'prove-lines-parallel':
    case 'prove-line-plane-parallel':
    case 'prove-planes-parallel':
    case 'prove-lines-skew':
    case 'prove-segments-concurrent':
      return solveProof(kind, input);
    case 'segment-plane-ratio':
    case 'segment-plane-length':
      return solveSegmentPlane(input, kind);
    case 'plane-equation':
      return solvePlaneEquation(input);
    case 'triangle-area':
      return solveTriangleArea(input);
    case 'tetrahedron-volume':
      return solveTetrahedronVolume(input);
    case 'solid-volume':
      return solveSolidMeasure(input, 'volume');
    case 'solid-surface-area':
      return solveSolidMeasure(input, 'surface');
    case 'polyhedron-kind':
      return solvePolyhedronKind(input);
    case 'section':
      return solveSection(input);
    case 'section-kind':
      return solveSectionKind(input);
    case 'construct-section':
      return solveConstructSection(input);
    case 'construct-parallel-sections':
      return solveConstructParallelSections(input);
    case 'construct-parallel-line':
    case 'construct-projection':
      return solveConstructionCoordinate(kind, input);
    default:
      return { ok: false, error: 'Этот тип задачи пока не поддерживается' };
  }
}

/**
 * How far a direction arrow reaches.
 *
 * A normal and a cross product are defined up to a positive factor: the coordinates the
 * solver happens to hold are one representative of a direction, not a length the drawing
 * is about. Drawn at that length the arrow can dwarf the figure — `n⃗ = (0; −48; 18√3)` is
 * fifty-seven units over a prism eight across, and since the camera reaches far enough to
 * frame every cue, the prism arrives on screen as a blob with its six vertex labels
 * stacked on one another. Whether the reduction to integral coordinates happened to
 * succeed is not something the class should be able to see.
 *
 * The arrow is therefore halved or doubled until it is between a quarter and a half of the
 * figure — exact arithmetic throughout, the factor a power of two, and the direction
 * untouched. `FIGURE_SPAN` is the widest the figure gets along an axis; a scene with
 * nothing to measure against leaves the vector alone.
 */
function figureSpan(points: readonly Pt[] | undefined): number {
  if (!points || points.length < 2) return 0;
  return Math.max(...(['x', 'y', 'z'] as const).map((axis) => {
    const along = points.map((point) => radToNumber(point.position[axis]));
    return Math.max(...along) - Math.min(...along);
  }));
}

function arrowTip(from: V3, direction: V3, points: readonly Pt[] | undefined): V3 {
  const span = figureSpan(points);
  const length = Math.sqrt(radToNumber(vLenSq(direction)));
  if (!(length > 0) || !(span > 0)) return vAdd(from, direction);
  let factor = rat(1n);
  let drawn = length;
  // Bounded either way: a direction is never zero here, so the halving and the doubling
  // each terminate, and the guard keeps a degenerate span from spinning the loop.
  for (let step = 0; step < 64 && drawn > span * 0.5; step += 1) { factor = ratMul(factor, rat(1n, 2n)); drawn /= 2; }
  for (let step = 0; step < 64 && drawn < span * 0.25; step += 1) { factor = ratMul(factor, rat(2n)); drawn *= 2; }
  return vAdd(from, vScaleRat(direction, factor));
}

// ───────────────── volume and total surface area of the chosen solid ─────────────────

function solveSolidMeasure(input: SolveInput, requested: 'volume' | 'surface'): SolveOutcome {
  const task = requested === 'volume' ? 'solid-volume' : 'solid-surface-area';
  // The same two task kinds measure either the polyhedron or a round body. The field
  // holds `figure` for the polyhedron, exactly as the section task's target does, and an
  // empty field means the polyhedron too — that is what a figure scene starts with.
  const target = input.targets?.[task] ?? FIGURE_TARGET;
  if (target === FIGURE_TARGET) return solvePolyhedronMeasure(input, requested);
  if (isPolyhedronId(target)) {
    // A polyhedron on chosen points is measured exactly as the figure is: the same argument over its own faces.
    const found = polyhedronOf(input, target);
    if (typeof found === 'string') return { ok: false, error: found };
    return solvePolyhedronMeasure({ ...input, faces: found.faces, surfaceError: null }, requested);
  }
  const body = input.bodies?.find((candidate) => candidate.id === target);
  if (!body) return { ok: false, error: 'Выбранное тело больше не существует или не вычисляется' };
  const measures = measuresOfSolid(body.geometry);
  const radius = rootValue(measures.radiusSq);
  const definition = input.scene?.bodies.find(candidate => candidate.id === body.id);
  const evidence = input.scene && definition ? roundDimensionEvidence(input.scene, definition, body.geometry) : null;
  if (evidence?.error) return { ok: false, error: evidence.error };
  const far = body.geometry.kind === 'sphere'
    ? null
    : body.geometry.kind === 'cylinder'
      ? body.geometry.top
      : body.geometry.apex;
  const base = body.geometry.kind === 'sphere' ? null : body.geometry.base;
  const dimensionLines = evidence?.radiusDerived ? [] : ['r^2=' + radToTex(measures.radiusSq) + ',\\qquad r=' + radius.tex];
  if (measures.heightSq && !evidence?.heightDerived) {
    dimensionLines.push('h^2=' + radToTex(measures.heightSq) + ',\\qquad h=' + rootValue(measures.heightSq).tex);
  }
  if (measures.slantSq && requested === 'surface') {
    dimensionLines.push('l^2=r^2+h^2=' + signedSumTex([substitutedTerm(measures.radiusSq), substitutedTerm(measures.heightSq ?? RAD_ZERO)])
      + '=' + radToTex(measures.slantSq) + ',\\qquad l=' + rootValue(measures.slantSq).tex);
  }
  const height = measures.heightSq ? rootValue(measures.heightSq) : null;
  const slant = measures.slantSq ? rootValue(measures.slantSq) : null;
  /*
   * The dimensions the step states, drawn on the body it states them about.
   *
   * The height alone used to stand there while the lines named the radius too, and the
   * cone's slant — the one length the step actually derives — was drawn nowhere at all
   * beside a sentence calling it the hypotenuse of a triangle nobody saw. The rim point
   * comes from the same chart the axial section and «точка на окружности основания» use,
   * so the radius is drawn along the meridian the rest of the platform already commits
   * to rather than along one chosen here. A sphere has no meridian to choose (D-083) and
   * its radius goes up its distinguished axis instead.
   */
  const rim = body.geometry.kind === 'sphere'
    ? pointOnSphereAngle(body.geometry, rat(90n), rat(0n))
    : pointOnRim(body.geometry, 'base', rat(0n));
  const centre = body.geometry.kind === 'sphere' ? body.geometry.center : body.geometry.base;
  const lengths = (color: CueColor, derived: CueColor): Cue[] => [
    ...(typeof rim === 'string' ? [] : [{ kind: 'segment' as const, from: centre, to: rim, color, label: 'r' }]),
    ...(base && far ? [{ kind: 'segment' as const, from: base, to: far, color, label: 'h' }] : []),
    ...(slant && far && typeof rim !== 'string'
      ? [{ kind: 'segment' as const, from: rim, to: far, color: derived, label: 'l' }]
      : []),
  ];
  /*
   * The step about the lengths shows the lengths; the step about the body shows the body.
   *
   * The two used to share one set — the solid painted crimson and a single unlabelled
   * height beside it — so the step deriving the cone's slant drew neither the slant nor
   * the legs its sentence calls a right triangle. The body stays the crimson answer
   * («Объём тела» promises that accent, `taskFieldAccent`), but only in the step that
   * measures it; while the lengths are being read it is the background they are read on.
   */
  const dimensionCues: Cue[] = [{ kind: 'body', id: body.id, color: 'aux' }, ...lengths('a', 'result')];
  const resultCues: Cue[] = [{ kind: 'body', id: body.id, color: 'result' }, ...lengths('aux', 'aux')];
  const dimensions: SolutionStep = {
    id: 'solid-dimensions-' + body.geometry.kind,
    title: body.geometry.kind === 'sphere' ? 'Радиус шара' : 'Размеры тела',
    lines: dimensionLines,
    note: [...(evidence?.notes ?? ['Размеры вычислены из точного определения тела.']),
      ...(measures.slantSq && requested === 'surface'
        ? ['Образующая конуса — гипотенуза прямоугольного треугольника с катетами r и h.'] : []),
    ].join(' '),
    cues: dimensionCues,
  };

  const factor = rootSumValue(requested === 'volume' ? measures.volumeFactor : measures.surfaceFactor);
  const value = piValue(factor);
  const kind = body.geometry.kind;
  /*
   * A body's formula is stated in letters, substituted, and only then answered.
   *
   * These three printed the rule and the result with nothing between them — `V=πr²h=20π`
   * — while the dimension step directly above them substituted honestly and the round
   * section below them did too. The radius enters as `r²`, the value the model holds and
   * the step above introduces (D-003): squaring a radical back out of `r` would be a
   * calculation the class has to trust. The rule and its substitution take a line each,
   * because a body's surface already states three equal forms before it answers.
   */
  const sum = (first: RootValue, second: RootValue) => `${first.tex}+${second.tex}`;
  const symbol = requested === 'volume' ? 'V' : 'S';
  const [rule, substituted] = requested === 'volume'
    ? kind === 'cylinder'
      ? ['\\pi r^2h', productSubstitutionTex(['\\pi', measures.radiusSq, height!])]
      : kind === 'cone'
        ? ['\\dfrac{1}{3}\\pi r^2h', productSubstitutionTex(['\\dfrac{1}{3}', '\\pi', measures.radiusSq, height!])]
        : ['\\dfrac{4}{3}\\pi r^3', productSubstitutionTex(['\\dfrac{4}{3}', '\\pi', measures.radiusSq, radius])]
    : kind === 'cylinder'
      ? ['2\\pi r^2+2\\pi rh=2\\pi r(r+h)', productSubstitutionTex(['2', '\\pi', radius, sum(radius, height!)])]
      : kind === 'cone'
        ? ['\\pi r^2+\\pi rl=\\pi r(r+l)', productSubstitutionTex(['\\pi', radius, sum(radius, slant!)])]
        : ['4\\pi r^2', productSubstitutionTex(['4', '\\pi', measures.radiusSq])];
  const calculation: SolutionStep = {
    id: 'solid-' + requested + '-' + kind,
    title: requested === 'volume' ? 'Объём' : 'Полная поверхность',
    lines: [`${symbol}=${rule}`, `${symbol}=${substituted}=${piValueTex(value)}`],
    note: requested === 'surface'
      ? 'Полная поверхность включает боковую поверхность и все основания тела. Подставляем найденные размеры; π остаётся в ответе.'
      : kind === 'sphere' ? 'Подставляем радиус шара; π остаётся в ответе.' : 'Подставляем радиус и высоту; π остаётся в ответе.',
    cues: resultCues,
  };

  return {
    ok: true,
    solution: {
      // The body is named, not described: its own sizes are the statement's business and
      // stand in it already, and a heading that repeats them is read before every step.
      question: (requested === 'volume' ? 'Объём' : 'Площадь полной поверхности') + ' '
        + (input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label),
      steps: [...(evidence?.steps ?? []), ...(dimensionLines.length > 0 ? [dimensions] : []), calculation],
      answerTex: (requested === 'volume' ? 'V' : 'S') + ' = ' + piAnswer(value),
      cues: resultCues,
      warnings: evidence?.warnings ?? [],
    },
  };
}

/* ─────────────────────── polyhedron volume and surface ─────────────────────── */

/**
 * Distinct vertices of the hull, with one label apiece.
 *
 * `sectionLabels` numbers its unnamed points from one, so it must see every vertex of the
 * figure at once: called face by face it would hand out `P₁` twice over and the steps
 * would name two different corners the same way.
 */
function polyhedronVertices(faces: readonly V3[][], known: Pt[] | undefined): {
  positions: V3[];
  points: Pt[];
  labelAt: (position: V3) => PolygonLabel;
} {
  const positions: V3[] = [];
  for (const face of faces) {
    for (const corner of face) if (!positions.some((seen) => vEq(seen, corner))) positions.push(corner);
  }
  // The figure is read out in the order the scene lists its points — A, B, C, D, A₁ … —
  // and not in the order the hull happened to report its faces. The rest keep the order
  // they were found in; `sort` is stable, so that order survives.
  if (known) {
    const rank = (position: V3) => {
      const index = known.findIndex((point) => vEq(point.position, position));
      return index === -1 ? known.length : index;
    };
    positions.sort((one, other) => rank(one) - rank(other));
  }
  const labels = sectionLabels(positions, known);
  const points = positions.map((position, index) =>
    known?.find((point) => vEq(point.position, position))
      ?? { id: `figure-vertex-${index}`, name: labels[index].display, position });
  return {
    positions,
    points,
    labelAt: (position) => labels[positions.findIndex((seen) => vEq(seen, position))],
  };
}

/** Cue set naming the whole surface: every face of the figure, in one colour. */
function polyhedronFaceCues(faces: readonly V3[][], color: CueColor): Cue[] {
  return faces.map((face) => ({ kind: 'polygon', points: [...face], color }));
}

/**
 * The faces a step measures, told apart on the drawing.
 *
 * Painting every face one colour draws the whole figure and says nothing: a step naming
 * `S_{ABCDEF}` and `S_{AA₁B₁B}` used to highlight all eight faces of a hexagonal prism
 * alike, and nothing on the screen said which of them either symbol meant. Faces of one
 * area share a colour — they are one line of the step — and neighbouring groups alternate
 * so the base is never the colour of the side beside it. The face the line is written for
 * carries the name it is written under, abbreviated by the rule the formula uses.
 */
function measuredFaceCues(groups: readonly { name: string; faces: readonly (readonly V3[])[] }[]): Cue[] {
  return groups.flatMap((group, index) => group.faces.map((face, at): Cue => ({
    kind: 'polygon',
    points: [...face],
    color: index % 2 === 0 ? 'a' : 'b',
    ...(at === 0 ? { label: group.name } : {}),
  })));
}

/** The polyhedron on points a task names, or the sentence that says why there is none to measure. */
function polyhedronOf(input: SolveInput, id: string): NonNullable<SolveInput['polyhedra']>[number] | string {
  const found = input.polyhedra?.find((candidate) => candidate.id === id);
  if (!found) return 'Выбранный многогранник больше не существует';
  if (found.error !== null) return found.error;
  return found;
}

/**
 * The name of a polyhedron: the school kind, read off the exact coordinates of its vertices.
 *
 * The figure and a polyhedron on chosen points are named by one argument
 * (`polyhedronKindSteps`); what differs is only where the faces come from.
 */
function solvePolyhedronKind(input: SolveInput): SolveOutcome {
  const target = input.targets?.['polyhedron-kind'] ?? FIGURE_TARGET;
  let faces = input.faces ?? [];
  let name: string | null = null;
  if (target !== FIGURE_TARGET) {
    if (!isPolyhedronId(target)) return { ok: false, error: 'Вид определяется у многогранника: выберите фигуру или многогранник на точках' };
    const found = polyhedronOf(input, target);
    if (typeof found === 'string') return { ok: false, error: found };
    faces = found.faces;
    name = found.name;
  }
  if (faces.length === 0) {
    return {
      ok: false,
      error: input.surfaceError ?? 'Для определения вида нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин',
    };
  }
  const order = polyhedronVertices(faces, input.allPoints);
  const indexed = faces.map((face) => face.map((corner) => order.positions.findIndex((seen) => vEq(seen, corner))));
  const labels = order.positions.map((position) => order.labelAt(position));
  // The figure is named by its vertices in scene order, and only when every corner is a named point.
  if (name === null) {
    const named = (input.allPoints ?? []).filter((point, index, all) =>
      order.positions.some((position) => vEq(position, point.position))
      && all.findIndex((other) => vEq(other.position, point.position)) === index);
    name = named.length === order.positions.length ? named.map((point) => displayName(point.name)).join('') : '';
  }
  const kind = polyhedronKindSteps(order.positions, indexed, labels, name);
  return {
    ok: true,
    solution: {
      question: `Вид многогранника${name ? ` ${name}` : ''}`,
      steps: [...coordinateSteps(input, order.points), ...kind.steps],
      answerTex: kind.answerTex,
      answerText: kind.answerText,
      cues: kind.cues,
      warnings: [],
    },
  };
}

/**
 * Volume and total surface area of the figure itself.
 *
 * Both are read off `measuresOfPolyhedron`, the same exact core the «Фигура» card writes
 * its numbers from, so the panel and the class see one computation. What the solver adds
 * is the argument: which faces, which tetrahedra, and the sum.
 */
function solvePolyhedronMeasure(input: SolveInput, requested: 'volume' | 'surface'): SolveOutcome {
  const faces = input.faces ?? [];
  const order = polyhedronVertices(faces, input.allPoints);
  const measures = faces.length === 0 ? null : measuresOfPolyhedron(faces, order.positions[0]);
  if (!measures) {
    // A scene of round bodies alone has no polyhedron to measure, and «операция доступна
    // только для многогранника» would be an odd thing to say with a cone on screen: the
    // field is what needs filling in, and the refusal says so.
    const hasFigure = input.scene?.points.some((point) => point.role === 'vertex') ?? true;
    if (!hasFigure && (input.bodies?.length ?? 0) > 0) {
      return { ok: false, error: 'В сцене нет многогранника — выберите круглое тело в поле задачи' };
    }
    return {
      ok: false,
      error: input.surfaceError
        ?? 'Для объёма и площади поверхности нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин',
    };
  }

  const { positions, points, labelAt } = order;
  /*
   * A face is named the way the rest of the platform names it — the canonical traversal
   * `faceRefsForDisplay` chooses — so the face the inspector calls ABCD is not called
   * DCBA in the solution. The hull's contour order is kept only when a corner of the face
   * is not a point of the scene, which that rule has no names for.
   */
  const displayCycle = (face: readonly V3[]): readonly V3[] => {
    const ids = face.map((corner) => input.allPoints?.find((point) => vEq(point.position, corner)));
    if (!input.scene || !ids.every((point) => point !== undefined)) return face;
    const byId = new Map(ids.map((point) => [point.id, point]));
    return faceRefsForDisplay(input.scene, ids.map((point) => point.id)).map((id) => (byId.get(id) as Pt).position);
  };
  const faceName = (face: readonly V3[]) => abbreviatedName(displayCycle(face).map((corner) => labelAt(corner).tex));
  /** The same face on the drawing, where a label is read as text rather than typeset. */
  const faceLabel = (face: readonly V3[]) => abbreviatedLabel(displayCycle(face).map((corner) => labelAt(corner).display));
  /*
   * The order the faces are listed and chained in.
   *
   * `S_{AA₁B₁B} = … = S_{EE₁F₁F}` ended a chain of all six lateral faces of a prism on
   * the fifth of them, because the list ran in the order the hull happened to report its
   * facets. The order is the figure's own instead: a face is ranked by its vertices as
   * the scene numbers them, read round the cycle the face is named by — so the sides
   * follow the base's vertices, `AA₁B₁B` opens the chain and `AA₁F₁F` closes it.
   */
  const faceRank = (face: readonly V3[]): number[] =>
    displayCycle(face).map((corner) => positions.findIndex((seen) => vEq(seen, corner)));
  /*
   * A face's primary key for that order: its lowest vertex, unless the very next rank is
   * missing from it.
   *
   * `AA₁F₁F` and `AA₁B₁B` both touch the hexagon's lowest vertex, A — comparing `faceRank`
   * lexicographically therefore tied them at its very first entry, and the tie survived
   * into the second one too, because both cycles happen to carry on to A₁ before they
   * part ways: `AA₁F₁F` sorted second, right after `AA₁B₁B`, instead of last. Only
   * `AA₁B₁B` also touches the next vertex, B: the face that keeps counting up from the
   * low end owns it, and the face that only reaches it by wrapping around from the high
   * end is ranked by its own second-lowest vertex instead — exactly where a wrap belongs,
   * after every face that counts up normally. A face with no wrap (or with several
   * unrelated low vertices, as a tetrahedron's faces do) is unaffected: its own lowest
   * vertex is always followed by the next one somewhere in the set, since a genuine chain
   * never skips a member.
   */
  const chainKey = (ranks: readonly number[]): number => {
    const sorted = [...ranks].sort((a, b) => a - b);
    return sorted[1] === sorted[0] + 1 ? sorted[0] : sorted[1];
  };
  const byFigureOrder = (one: readonly V3[], other: readonly V3[]) => {
    const first = faceRank(one);
    const second = faceRank(other);
    const key = chainKey(first) - chainKey(second);
    if (key !== 0) return key;
    for (let at = 0; at < Math.min(first.length, second.length); at += 1) {
      if (first[at] !== second[at]) return first[at] - second[at];
    }
    return first.length - second.length;
  };
  // The figure is named the way the statement names it — by its vertices in scene order —
  // and only when every corner of the hull really is a named point of the scene. A hull
  // vertex with no point behind it would turn the question into «многогранник ABP₁».
  const named = (input.allPoints ?? []).filter((point, index, all) =>
    positions.some((position) => vEq(position, point.position))
    && all.findIndex((other) => vEq(other.position, point.position)) === index);
  const figureName = named.length === positions.length
    ? named.map((point) => displayName(point.name)).join('')
    : '';
  const surfaceCues = polyhedronFaceCues(faces, 'result');
  const steps: SolutionStep[] = coordinateSteps(input, points);

  if (requested === 'surface') {
    /*
     * Faces of equal area are measured once and named together.
     *
     * Every face is computed, and each is measured the same way; what is grouped is the
     * writing. A twelve-gonal prism has fourteen faces and two areas, and fourteen
     * derivations of the same two numbers is a column nobody reads — the school argument
     * writes 2S_осн + S_бок for exactly that reason, and this side says it the same way.
     */
    const grouped: { faces: (typeof measures.faces)[number][] }[] = [];
    for (const face of [...measures.faces].sort((one, other) => byFigureOrder(one.polygon, other.polygon))) {
      const same = grouped.find((group) => radEq(group.faces[0].area.underRoot, face.area.underRoot));
      if (same) same.faces.push(face);
      else grouped.push({ faces: [face] });
    }
    const groups = grouped.map((group) => ({
      names: group.faces.map((face) => faceName(face.polygon)),
      polygons: group.faces.map((face) => face.polygon),
      face: group.faces[0],
    }));
    steps.push({
      id: 'polyhedron-face-areas',
      title: 'Площади граней',
      lines: groups.flatMap((group, index) => {
        const names = group.names.map((name) => `S_{${name}}`);
        // One symbol per group: a solution may not give the same name two values.
        const derivation = areaFromVectorLines(`u_{${index + 1}}`, names[0], polygonAreaVector(group.face.polygon));
        return [
          ...derivation.lines,
          // The equal faces are named, not listed: two names and an ellipsis is the whole
          // chain a twelve-gonal prism can carry, and the multiplicity is in the total.
          ...(names.length > 1
            ? [`${names.length > 2 ? `${names[0]} = \\ldots ` : `${names[0]} `}= ${names[names.length - 1]} = ${group.face.area.tex}`]
            : []),
        ];
      }),
      note:
        'Грани построены как выпуклая оболочка вершин. Каждая грань разбивается на треугольники с общей вершиной; '
        + 'сумма их векторных произведений — вектор u, длина которого равна удвоенной площади грани. Половина длины '
        + 'этого вектора и есть площадь. Грани, у которых она совпала, посчитаны так же и записаны одной строкой.',
      cues: measuredFaceCues(groups.map((group) => ({ name: faceLabel(group.face.polygon), faces: group.polygons }))),
    });
    steps.push({
      id: 'polyhedron-surface',
      title: 'Полная поверхность',
      lines: sumOfPieces('S', measures.faces.map((face) => face.area), measures.surface.tex),
      note: 'Полная поверхность многогранника — сумма площадей всех его граней; равные грани собраны в кратные.',
      cues: surfaceCues,
    });
    return {
      ok: true,
      solution: {
        question: `Площадь полной поверхности многогранника${figureName ? ` ${figureName}` : ''}`,
        steps,
        answerTex: `S = ${lengthAnswer(measures.surface)}`,
        cues: surfaceCues,
        warnings: [],
      },
    };
  }

  const apex = labelAt(measures.apex);
  // The figure's own order, the same `byFigureOrder` the face areas above are grouped and
  // chained by — so a hexagonal prism's pyramids are read in the order its faces already are.
  const orderedPyramids = [...measures.pyramids].sort((one, other) => byFigureOrder(one.face.polygon, other.face.polygon));
  /*
   * Pyramids of equal volume are derived once and named together.
   *
   * A twelve-gonal prism has eleven pieces of this decomposition — ten lateral pyramids
   * pairing up by the prism's own symmetry, plus the base — but only six distinct volumes,
   * exactly as its fourteen faces are two areas. Listing every piece regardless printed
   * three lines apiece for a number the very next step already collects into a multiple;
   * «Площади граней» above answers the same question for faces, and this groups pyramids
   * the same way it does. Each piece still owns its own `u⃗` and its own vector to the
   * apex, so only the first member of a group is actually derived — the rest are named
   * equal to it, the way two equal faces are, rather than re-derived from their own
   * (different) vectors for a value already on the screen.
   */
  const pyramidGroups: { pieces: typeof orderedPyramids }[] = [];
  for (const piece of orderedPyramids) {
    const same = pyramidGroups.find((group) => radEq(group.pieces[0].volume, piece.volume));
    if (same) same.pieces.push(piece);
    else pyramidGroups.push({ pieces: [piece] });
  }
  const decompositionCues: Cue[] = [
    { kind: 'point', at: measures.apex, label: apex.display, color: 'b' },
    // Each group carries the name its representative line is written under, so the class
    // can tell which of the distinct pyramids the line in front of them measures.
    ...measuredFaceCues(pyramidGroups.map((group) => ({
      name: `${apex.display}${faceLabel(group.pieces[0].face.polygon)}`,
      faces: group.pieces.map((piece) => piece.face.polygon),
    }))),
    ...orderedPyramids
      .flatMap((piece) => piece.face.polygon)
      .filter((corner, index, all) => all.findIndex((other) => vEq(other, corner)) === index)
      .map((corner): Cue => ({ kind: 'segment', from: measures.apex, to: corner, color: 'aux' })),
  ];
  /*
   * Up to three lines per distinct piece of the figure — per pyramid, not per triangle of
   * its fan.
   *
   * The numerator used to stand alone: `V_{ABCS} = 144/6 = 24`, where 144 is the modulus
   * of a mixed product that is written nowhere, named nowhere and appears nowhere else in
   * the solution. Twelve determinants — a hexagonal prism's fan — is not the answer
   * either; they are wider than the explanation column and nobody reads a wall of them.
   *
   * The face's own area vector is: `u⃗` is the sum of the fan's cross products, so
   * `u⃗ · AP⃗` over any corner `P` of the face telescopes into exactly that mixed-product
   * sum, and `|u⃗|` is twice the area while `|u⃗ · AP⃗|/|u⃗|` is the height — the identity
   * is `⅓S·h` written in coordinates. It is the same `u⃗` the total surface derives face
   * by face, one narrow line, and the class can check every number in it against the
   * coordinates of the first step.
   */
  const pieceLines = pyramidGroups.flatMap((group, index) => {
    const names = group.pieces.map((piece) => `V_{${apex.tex}${faceName(piece.face.polygon)}}`);
    const piece = group.pieces[0];
    const vector = `\\vec{u_{${index + 1}}}`;
    const corner = displayCycle(piece.face.polygon)[0];
    const toCorner = `\\overrightarrow{${apex.tex}${labelAt(corner).tex}}`;
    return [
      `${vector} = ${vecToTex(polygonAreaVector(piece.face.polygon))}`,
      `${names[0]} = \\dfrac{1}{6}\\left|${vector} \\cdot ${toCorner}\\right|`,
      `${names[0]} = \\dfrac{${radToTex(radAbs(piece.sixTimesVolume))}}{6} = ${radToTex(piece.volume)}`,
      // The equal pyramids are named, not re-derived: two names and an ellipsis is the
      // whole chain a twelve-gonal prism's pairs can carry, the same rule the equal faces
      // above are written with.
      ...(names.length > 1
        ? [`${names.length > 2 ? `${names[0]} = \\ldots ` : `${names[0]} `}= ${names[names.length - 1]} = ${radToTex(piece.volume)}`]
        : []),
    ];
  });
  steps.push({
    id: 'polyhedron-pyramids',
    title: 'Разбиение на пирамиды',
    lines: pieceLines,
    // The decomposition's own claim comes first: the pieces fill the figure and do not
    // overlap, which is why their sum is the volume. The grouping is a remark after it —
    // that the equal pieces were computed and not merely asserted equal — and the budget
    // is what it has left, so it is the clause that gets shortened rather than the reason.
    note:
      `Берём вершину ${apex.display}: каждая грань, которой она не принадлежит, даёт с ней пирамиду; `
      + 'вместе они без наложений заполняют многогранник. Вектор u грани — сумма векторных произведений её '
      + 'треугольников: его длина вдвое больше площади, а умножение на вектор к вершине добавляет высоту. '
      + 'Шестая часть модуля — объём пирамиды; равные посчитаны так же.',
    cues: decompositionCues,
  });
  steps.push({
    id: 'polyhedron-volume',
    title: 'Объём',
    lines: sumOfPieces('V', orderedPyramids.map((piece) => exactValue(piece.volume)), radToTex(measures.volume)),
    note: 'Складываем объёмы пирамид разбиения; равные пирамиды собраны в кратные.',
    cues: surfaceCues,
  });
  return {
    ok: true,
    solution: {
      question: `Объём многогранника${figureName ? ` ${figureName}` : ''}`,
      steps,
      answerTex: `V = ${lengthAnswer(exactValue(measures.volume))}`,
      cues: surfaceCues,
      warnings: [],
    },
  };
}


// ─────────────────────────── общие части решения ───────────────────────────

/** Проекция точки на прямую, заданную точкой и направлением. */
function footOnLine(point: V3, origin: V3, direction: V3): V3 | null {
  const t = radDiv(vDot(vSub(point, origin), direction), vDot(direction, direction));
  if (t === null) return null;
  return vAdd(origin, vScale(direction, t));
}

/**
 * A substituted quotient of one already-signed quantity over one already-formatted
 * denominator — a length, or several lengths already joined by `\cdot` — without
 * stacking one bar over another.
 *
 * Every coordinate angle, distance and volume below divides exactly this shape: an
 * absolute scalar, vector or triple product over the length or lengths that normalize
 * it, and either side can already be a fraction — a cube of edge 4 with a point a third
 * of the way along a diagonal produces `4√3/3` as a length. `quotientSubstitutionTex`
 * (`./helpers`) is where the `\dfrac`-or-colon choice is made; wrapping the numerator in
 * `[{tex}]` asks for the shape it wants without repeating that decision at each call site.
 */
function dividedTex(numeratorTex: string, denominatorTex: string): string {
  return quotientSubstitutionTex([{ tex: numeratorTex }], [denominatorTex]);
}

// ─────────────────────────────── углы ───────────────────────────────

/** A line/plane angle uses non-obtuse directions; an oriented dihedral does not. */
function nonObtuseDirection(first: V3, second: V3): { direction: V3; reversed: boolean } {
  const reversed = radSign(vDot(first, second)) < 0;
  return { direction: reversed ? vScale(second, radFromRat(rat(-1n))) : second, reversed };
}

function solveAngleLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [b1, b2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(b2.position, b1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: 'Точки прямой совпадают' };

  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, b1, b2]);

  /*
   * Чертёж трёх средних шагов.
   *
   * Скалярное произведение и длины — арифметика над координатами этих самых векторов,
   * и предмет разговора у них тот же. Свой набор подсказок есть у каждого шага, поэтому
   * общий набор объявлен один раз: два шага об одном не должны расходиться картинкой.
   */
  const directionCues: Cue[] = [
    { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
  ];

  steps.push({
    id: 'direction-vectors',
    title: 'Направляющие векторы',
    lines: [vectorLine(a1, a2, a), vectorLine(b1, b2, b)],
    note: 'Направляющий вектор прямой — разность координат конца и начала.',
    cues: directionCues,
  });

  const dot = vDot(a, b);
  steps.push({
    id: 'dot-product',
    title: 'Скалярное произведение',
    lines: [
      ...dotSubstitutionLines(`${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)}`, a, b, dot),
    ],
    note:
      'Скалярное произведение в координатах — сумма произведений одноимённых координат. '
      + 'Оно же равно произведению длин на косинус угла, поэтому и даёт числитель формулы косинуса.'
      + (radIsZero(dot) ? ' Здесь оно равно нулю — значит, прямые перпендикулярны.' : ''),
    cues: directionCues,
  });

  const lengthA = lengthDerivation(vectorTex(a1, a2), a);
  const lengthB = lengthDerivation(vectorTex(b1, b2), b);
  steps.push({
    id: 'lengths',
    title: 'Длины векторов',
    lines: [...lengthA.lines, ...lengthB.lines],
    note:
      'Длина вектора — корень из суммы квадратов его координат: это теорема Пифагора, применённая дважды. '
      + 'Обе длины понадобятся в знаменателе формулы косинуса.',
    cues: directionCues,
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthB.value.exact
      ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthB.value, 'factor')}`
      : denominator.tex;

  const chosen = nonObtuseDirection(a, b);
  const translated = vAdd(a1.position, chosen.direction);
  const transferredName = chosen.reversed
    ? `${displayName(b2.name)}${displayName(b1.name)}`
    : `${displayName(b1.name)}${displayName(b2.name)}`;
  steps.push({
    id: 'cos-angle',
    title: 'Косинус угла',
    lines: [
      `\\cos\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot ${vectorTex(b1, b2)}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right| \\cdot \\left|${vectorTex(b1, b2)}\\right|} = ${dividedTex(absTex(dot), productTex)} = ${cos.tex}`,
    ],
    note:
      'Модуль в числителе нужен потому, что угол между прямыми не превышает 90°. ' +
      (chosen.reversed
        ? `Скалярное произведение отрицательно: берём противоположный вектор ${transferredName} той же прямой и той же длины. Его переносим к началу первого, чтобы отметить угол φ, не превышающий 90°.`
        : `Вектор ${transferredName} переносим к началу первого. Его направление сохраняется, а исходная прямая показана пунктиром.`),
    cues: [
      { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'vector', from: a1.position, to: translated, color: 'b', label: transferredName },
      { kind: 'segment', from: b1.position, to: b2.position, color: 'b', dashed: true },
      { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Угол между прямыми ${displayName(a1.name)}${displayName(a2.name)} и ${displayName(b1.name)}${displayName(b2.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        { kind: 'segment', from: b1.position, to: b2.position, color: 'b', label: `${displayName(b1.name)}${displayName(b2.name)}` },
        { kind: 'vector', from: a1.position, to: translated, color: 'b', label: transferredName },
        { kind: 'angle', at: a1.position, toward1: a2.position, toward2: translated, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

function solveAngleLinePlane(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.line;
  const [p, q, r] = input.slots.plane;
  const a = vSub(a2.position, a1.position);
  if (vIsZero(a)) return { ok: false, error: 'Точки прямой совпадают' };
  const normal = normalOfPlane(p, q, r, 'n');
  if (!normal) return { ok: false, error: 'Три точки плоскости лежат на одной прямой' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, p, q, r]);

  const lineCue: Cue = {
    kind: 'vector',
    from: a1.position,
    to: a2.position,
    color: 'a',
    label: `${displayName(a1.name)}${displayName(a2.name)}`,
  };
  const planeCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'b', label: 'n' },
  ];

  steps.push({
    id: 'line-direction',
    title: 'Направляющий вектор прямой',
    lines: [vectorLine(a1, a2, a)],
    note:
      'Направляющий вектор прямой — разность координат конца и начала. Он задаёт направление прямой, '
      + 'и угол зависит только от него, а не от того, какие две точки прямой взяты.',
    cues: [lineCue],
  });

  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    note: normal.note,
    cues: planeCues,
  });

  const dot = vDot(a, normal.normal);
  const lengthA = lengthDerivation(vectorTex(a1, a2), a);
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: 'Скалярное произведение и длины',
    lines: [
      ...dotSubstitutionLines(`${vectorTex(a1, a2)} \\cdot \\vec{n}`, a, normal.normal, dot),
      ...lengthA.lines,
      ...lengthN.lines,
    ],
    note:
      'Скалярное произведение — сумма произведений одноимённых координат, длина каждого вектора — корень из '
      + 'суммы квадратов его координат. Это числитель и знаменатель формулы следующего шага.',
    // Перемножаются направляющий вектор и нормаль — оба и стоят на чертеже: шаг
    // арифметический, но говорит он ровно про эти два вектора.
    cues: [lineCue, ...planeCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthN.lengthSquared);
  const sin = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthN.value.exact ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthN.value, 'factor')}` : denominator.tex;

  const footB = footOnPlane(a2.position, plane);
  const footA = footOnPlane(a1.position, plane);
  const projectionCues: Cue[] = [];
  if (footA && footB) {
    const projection = vSub(footB, footA);
    if (vIsZero(projection)) {
      projectionCues.push(
        { kind: 'vector', from: footA, to: vAdd(footA, a), color: 'a' },
        { kind: 'vector', from: footA, to: vAdd(footA, vSub(q.position, p.position)), color: 'aux', label: `${displayName(p.name)}${displayName(q.name)}` },
        { kind: 'angle', at: footA, toward1: vAdd(footA, a), toward2: vAdd(footA, vSub(q.position, p.position)), color: 'result', label: 'φ' },
      );
    } else {
      const projected = vAdd(a1.position, projection);
      projectionCues.push(
        { kind: 'segment', from: a2.position, to: footB, color: 'aux', dashed: true },
        { kind: 'vector', from: a1.position, to: projected, color: 'aux', label: 'проекция' },
        { kind: 'angle', at: a1.position, toward1: a2.position, toward2: projected, color: 'result', label: 'φ' },
      );
    }
  }

  steps.push({
    id: 'sin-angle',
    title: 'Синус угла',
    lines: [
      `\\sin\\varphi = \\dfrac{\\left|${vectorTex(a1, a2)} \\cdot \\vec{n}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right| \\cdot \\left|\\vec{n}\\right|}`,
      `\\sin\\varphi = ${dividedTex(absTex(dot), productTex)} = ${sin.tex}`,
    ],
    note:
      'Нормаль перпендикулярна плоскости, поэтому угол между прямой и нормалью, взятый от 0° до 90°, дополняет искомый до 90°. ' +
      (footA && footB && vEq(footA, footB)
        ? `Проекция прямой — одна точка: прямая перпендикулярна плоскости. В этой точке переносим направление ${displayName(p.name)}${displayName(q.name)} внутри плоскости и отмечаем прямой угол φ.`
        : 'На чертеже φ — угол между направляющим вектором и его ненулевой проекцией на плоскость.'),
    cues: [
      { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b' },
      { kind: 'segment', from: a1.position, to: a2.position, color: 'a' },
      ...projectionCues,
    ],
  });

  const angle = angleFromValue('arcsin', sin);
  return {
    ok: true,
    solution: {
      question: `Угол между прямой ${displayName(a1.name)}${displayName(a2.name)} и плоскостью ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'b' },
        { kind: 'segment', from: a1.position, to: a2.position, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
        ...projectionCues,
      ],
      warnings: [],
    },
  };
}

function solveAnglePlanes(input: SolveInput): SolveOutcome {
  const [p1, q1, r1] = input.slots.plane1;
  const [p2, q2, r2] = input.slots.plane2;
  const first = normalOfPlane(p1, q1, r1, 'n_1');
  const second = normalOfPlane(p2, q2, r2, 'n_2');
  if (!first) return { ok: false, error: 'Точки первой плоскости лежат на одной прямой' };
  if (!second) return { ok: false, error: 'Точки второй плоскости лежат на одной прямой' };

  const planeA: Plane = { point: p1.position, normal: first.normal };
  const planeB: Plane = { point: p2.position, normal: second.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [p1, q1, r1, p2, q2, r2]);

  const firstCues: Cue[] = [
    { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
    { kind: 'vector', from: p1.position, to: arrowTip(p1.position, first.normal, input.allPoints), color: 'a', label: 'n₁' },
  ];
  const secondCues: Cue[] = [
    { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
    { kind: 'vector', from: p2.position, to: arrowTip(p2.position, second.normal, input.allPoints), color: 'b', label: 'n₂' },
  ];

  steps.push({
    id: 'normal-1',
    title: 'Нормаль первой плоскости',
    lines: [
      vectorLine(p1, q1, vSub(q1.position, p1.position)),
      vectorLine(p1, r1, vSub(r1.position, p1.position)),
      ...first.lines,
    ],
    note: first.note,
    cues: firstCues,
  });

  steps.push({
    id: 'normal-2',
    title: 'Нормаль второй плоскости',
    lines: [
      vectorLine(p2, q2, vSub(q2.position, p2.position)),
      vectorLine(p2, r2, vSub(r2.position, p2.position)),
      ...second.lines,
    ],
    note: second.note,
    cues: secondCues,
  });

  const dot = vDot(first.normal, second.normal);
  const lengthA = lengthDerivation('\\vec{n_1}', first.normal);
  const lengthB = lengthDerivation('\\vec{n_2}', second.normal);
  steps.push({
    id: 'dot-and-lengths',
    title: 'Скалярное произведение и длины нормалей',
    lines: [
      ...dotSubstitutionLines('\\vec{n_1} \\cdot \\vec{n_2}', first.normal, second.normal, dot),
      ...lengthA.lines,
      ...lengthB.lines,
    ],
    note:
      'Скалярное произведение нормалей — сумма произведений одноимённых координат, длина каждой — корень из '
      + 'суммы квадратов её координат. Отсюда получится косинус угла между нормалями.',
    // Обе нормали разом: именно их координаты перемножаются в этой строке.
    cues: [...firstCues, ...secondCues],
  });

  const denominator = productOfLengths(lengthA.lengthSquared, lengthB.lengthSquared);
  const cos = divideByRoot(radAbs(dot), denominator);
  const productTex =
    lengthA.value.exact && lengthB.value.exact ? `${valueInContextTex(lengthA.value, 'factor')}\\cdot${valueInContextTex(lengthB.value, 'factor')}` : denominator.tex;

  const anchor = vCentroid([p1.position, q1.position, r1.position]);
  const tip1 = arrowTip(anchor, first.normal, input.allPoints);
  const chosen = nonObtuseDirection(first.normal, second.normal);
  const tip2 = arrowTip(anchor, chosen.direction, input.allPoints);
  const secondNormalLabel = chosen.reversed ? '−n₂' : 'n₂';
  steps.push({
    id: 'cos-planes',
    title: 'Косинус угла между плоскостями',
    lines: [
      `\\cos\\varphi = \\dfrac{\\left|\\vec{n_1} \\cdot \\vec{n_2}\\right|}{\\left|\\vec{n_1}\\right| \\cdot \\left|\\vec{n_2}\\right|} = ${dividedTex(absTex(dot), productTex)} = ${cos.tex}`,
    ],
    note:
      'Угол между плоскостями лежит от 0° до 90°. ' +
      (chosen.reversed
        ? 'Скалярное произведение отрицательно: вместо n₂ выбираем противоположную нормаль −n₂. Она перпендикулярна той же плоскости и имеет ту же длину; показанный угол φ между n₁ и −n₂ соответствует модулю в формуле.'
        : 'Нормали переносим к общему началу, сохраняя их направления. Показанный угол φ совпадает с углом между плоскостями.'),
    cues: [
      { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
      { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
      { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
      { kind: 'vector', from: anchor, to: tip2, color: 'b', label: secondNormalLabel },
      { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Угол между плоскостями ${displayName(p1.name)}${displayName(q1.name)}${displayName(r1.name)} и ${displayName(p2.name)}${displayName(q2.name)}${displayName(r2.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'plane', plane: planeA, outline: planeOutline(p1, q1, r1), color: 'a' },
        { kind: 'plane', plane: planeB, outline: planeOutline(p2, q2, r2), color: 'b' },
        { kind: 'vector', from: anchor, to: tip1, color: 'a', label: 'n₁' },
        { kind: 'vector', from: anchor, to: tip2, color: 'b', label: secondNormalLabel },
        { kind: 'angle', at: anchor, toward1: tip1, toward2: tip2, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

function solveDihedralEdge(input: SolveInput): SolveOutcome {
  const [m, n] = input.slots.edge;
  const [first] = input.slots.p1;
  const [second] = input.slots.p2;
  const edge = vSub(n.position, m.position);
  if (vIsZero(edge)) return { ok: false, error: 'Точки ребра совпадают' };

  const edgeLengthSquared = vDot(edge, edge);
  const perpendicular = (point: Pt): { vector: V3; k: Rad | null; foot: V3 | null } => {
    const along = vDot(vSub(point.position, m.position), edge);
    const k = radDiv(along, edgeLengthSquared);
    if (k === null) {
      // Без деления: берём вектор, пропорциональный перпендикуляру — угол тот же.
      const scaled = vSub(vScale(vSub(point.position, m.position), edgeLengthSquared), vScale(edge, along));
      return { vector: scaled, k: null, foot: null };
    }
    const foot = vAdd(m.position, vScale(edge, k));
    return { vector: vSub(point.position, foot), k, foot };
  };

  const u = perpendicular(first);
  const v = perpendicular(second);
  if (vIsZero(u.vector) || vIsZero(v.vector)) {
    return { ok: false, error: 'Выбранная точка лежит на самом ребре — возьмите точку внутри грани' };
  }

  const steps: SolutionStep[] = coordinateSteps(input, [m, n, first, second]);

  steps.push({
    id: 'edge-and-face-points',
    title: 'Ребро и точки в гранях',
    lines: [
      vectorLine(m, n, edge),
      vectorLine(m, first, vSub(first.position, m.position)),
      vectorLine(m, second, vSub(second.position, m.position)),
    ],
    note: 'Двугранный угол измеряется между перпендикулярами к ребру, проведёнными в каждой грани.',
    cues: [
      { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
      { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
      { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
    ],
  });

  const exactFeet = u.k !== null && v.k !== null && u.foot !== null && v.foot !== null;
  const perpendicularLines: string[] = [];
  if (exactFeet) {
    perpendicularLines.push(
      `\\vec{u} = ${vectorTex(m, first)} - \\dfrac{${vectorTex(m, first)} \\cdot ${vectorTex(m, n)}}{\\left|${vectorTex(
        m,
        n,
      )}\\right|^2}\\cdot${vectorTex(m, n)}`,
      `\\vec{u} = ${vecToTex(u.vector)}`,
      `\\vec{v} = ${vectorTex(m, second)} - \\dfrac{${vectorTex(m, second)} \\cdot ${vectorTex(
        m,
        n,
      )}}{\\left|${vectorTex(m, n)}\\right|^2}\\cdot${vectorTex(m, n)}`,
      `\\vec{v} = ${vecToTex(v.vector)}`,
    );
  } else {
    perpendicularLines.push(`\\vec{u} = ${vecToTex(u.vector)}`, `\\vec{v} = ${vecToTex(v.vector)}`);
  }

  const anchor = u.foot ?? m.position;
  const uTip = vAdd(anchor, u.vector);
  const vTip = vAdd(anchor, v.vector);

  steps.push({
    id: 'perpendiculars',
    title: 'Перпендикуляры к ребру',
    lines: perpendicularLines,
    note: exactFeet
      ? 'Из вектора убираем составляющую вдоль ребра — остаётся перпендикуляр к ребру, лежащий в грани.'
      : 'Взяты векторы, пропорциональные перпендикулярам: угол между ними тот же.',
    cues: [
      { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
    ],
  });

  const dot = vDot(u.vector, v.vector);
  const lengthU = lengthDerivation('\\vec{u}', u.vector);
  const lengthV = lengthDerivation('\\vec{v}', v.vector);
  const denominator = productOfLengths(lengthU.lengthSquared, lengthV.lengthSquared);
  const cos = divideByRoot(dot, denominator);
  const productTex =
    lengthU.value.exact && lengthV.value.exact ? `${valueInContextTex(lengthU.value, 'factor')}\\cdot${valueInContextTex(lengthV.value, 'factor')}` : denominator.tex;

  steps.push({
    id: 'cos-dihedral',
    title: 'Косинус двугранного угла',
    lines: [
      ...dotSubstitutionLines('\\vec{u} \\cdot \\vec{v}', u.vector, v.vector, dot),
      ...lengthU.lines,
      ...lengthV.lines,
      `\\cos\\varphi = \\dfrac{\\vec{u} \\cdot \\vec{v}}{\\left|\\vec{u}\\right| \\cdot \\left|\\vec{v}\\right|} = ${dividedTex(radToTex(dot), productTex)} = ${cos.tex}`,
    ],
    note:
      'Здесь модуль не ставим: знак косинуса и должен показать, тупой угол или острый. ' +
      (radIsZero(dot) ? 'Косинус равен нулю — двугранный угол прямой.' : radSign(dot) < 0 ? 'Косинус отрицательный — двугранный угол тупой.' : 'Косинус положительный — угол острый.'),
    cues: [
      { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
      { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
      { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
    ],
  });

  const angle = angleFromValue('arccos', cos);
  return {
    ok: true,
    solution: {
      question: `Двугранный угол при ребре ${displayName(m.name)}${displayName(n.name)} между гранями с точками ${displayName(first.name)} и ${displayName(second.name)}`,
      steps,
      answerTex: `\\varphi = ${angle.tex}`,
      cues: [
        { kind: 'segment', from: m.position, to: n.position, color: 'aux', label: `${displayName(m.name)}${displayName(n.name)}` },
        { kind: 'polygon', points: [m.position, n.position, first.position], color: 'a', filled: true },
        { kind: 'polygon', points: [m.position, n.position, second.position], color: 'b', filled: true },
        { kind: 'vector', from: anchor, to: uTip, color: 'a', label: 'u' },
        { kind: 'vector', from: anchor, to: vTip, color: 'b', label: 'v' },
        { kind: 'angle', at: anchor, toward1: uTip, toward2: vTip, color: 'result', label: 'φ' },
      ],
      warnings: [],
    },
  };
}

// ───────────────────────────── расстояния ─────────────────────────────

function solveDistancePointPlane(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, 'n');
  if (!normal) return { ok: false, error: 'Три точки плоскости лежат на одной прямой' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const steps: SolutionStep[] = coordinateSteps(input, [m, p, q, r]);

  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    note: normal.note,
    cues: [
      { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
      { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'a', label: 'n' },
    ],
  });

  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);

  const numerator = vDot(normal.normal, vSub(m.position, p.position));
  const lengthN = lengthDerivation('\\vec{n}', normal.normal);
  const distance = divideByRoot(radAbs(numerator), lengthN.value);

  /*
   * Искомый перпендикуляр. Он посчитан до шагов, а не после них, потому что шаг, на
   * котором d получено, показывает именно его: числовая подстановка — это и есть ответ,
   * и обрывать на ней чертёж значило бы заканчивать решение пустой доской.
   */
  const foot = footOnPlane(m.position, plane);
  const resultCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  if (integers) {
    const [A, B, C, D] = integers;
    steps.push({
      id: 'plane-equation',
      title: 'Уравнение плоскости',
      lines: [
        `${planeEquationTex(A, B, C, D, coordinateSymbols(input.scale))}`,
      ],
      note: 'Коэффициенты A, B, C — это координаты нормали, а D находится подстановкой любой точки плоскости.',
      cues: [{ kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' }],
    });
    steps.push({
      id: 'substitute-distance',
      title: 'Подстановка точки в формулу расстояния',
      note:
        `Левая часть уравнения в точке ${displayName(m.name)} — скалярное произведение нормали на вектор от плоскости `
        + 'к точке, то есть его проекция на нормаль, увеличенная в |n| раз. Деление на |n| оставляет длину '
        + 'перпендикуляра, а модуль снимает зависимость от стороны плоскости.'
        + (radIsZero(numerator) ? ' Числитель равен нулю: точка лежит в плоскости, расстояние равно нулю.' : ''),
      lines: [
        `d = \\dfrac{\\left|A ${coordinateSymbols(input.scale)[0]}_0 + B ${coordinateSymbols(input.scale)[1]}_0 + C ${coordinateSymbols(input.scale)[2]}_0 + D\\right|}{\\sqrt{A^2+B^2+C^2}}`,
        `d = ${dividedTex(
          `\\left|${substituteEquation(A, B, C, D, m.position)}\\right|`,
          `\\sqrt{${squaresOfIntegersTex([A, B, C])}}`,
        )} = ${distance.tex}`,
      ],
      cues: resultCues,
    });
  } else {
    steps.push({
      id: 'distance-via-projection',
      title: 'Расстояние через проекцию на нормаль',
      lines: [
        `d = \\dfrac{\\left|${vectorTex(p, m)} \\cdot \\vec{n}\\right|}{\\left|\\vec{n}\\right|}`,
        ...dotSubstitutionLines(`${vectorTex(p, m)} \\cdot \\vec{n}`, vSub(m.position, p.position), normal.normal, numerator),
        ...lengthN.lines,
        `d = ${dividedTex(absTex(numerator), lengthN.value.tex)} = ${distance.tex}`,
      ],
      note:
        `Перпендикуляр из точки ${displayName(m.name)} к плоскости идёт вдоль нормали, поэтому расстояние — длина `
        + `проекции вектора ${displayName(p.name)}${displayName(m.name)} на нормаль. Скалярное произведение даёт её, умноженную на |n|: `
        + 'делим на |n| и берём модуль. Уравнение плоскости не выписываем — у нормали нет целых координат.'
        + (radIsZero(numerator) ? ' Числитель равен нулю: точка лежит в плоскости, расстояние равно нулю.' : ''),
      cues: resultCues,
    });
  }

  return {
    ok: true,
    solution: {
      question: `Расстояние от точки ${displayName(m.name)} до плоскости ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

/** Подстановка координат точки в Ax + By + Cz + D: 2·0 − 1·4 + 2·6 − 4 */
function substituteEquation(a: bigint, b: bigint, c: bigint, d: bigint, point: V3): string {
  const parts: string[] = [];
  const push = (coefficient: bigint, value: Rad) => {
    if (coefficient === 0n) return;
    const sign = coefficient < 0n ? '-' : parts.length === 0 ? '' : '+';
    const abs = coefficient < 0n ? -coefficient : coefficient;
    const multiplier = abs === 1n ? '' : `${abs}\\cdot`;
    parts.push(`${sign}${multiplier}${factorTex(value)}`);
  };
  push(a, point.x);
  push(b, point.y);
  push(c, point.z);
  if (d !== 0n) {
    parts.push(`${d < 0n ? '-' : parts.length === 0 ? '' : '+'}${d < 0n ? -d : d}`);
  }
  return parts.length > 0 ? parts.join('') : '0';
}

/** A² + B² + C² с корректными скобками у отрицательных коэффициентов. */
function squaresOfIntegersTex(values: bigint[]): string {
  return values.map((v) => (v < 0n ? `\\left(${v}\\right)^2` : `${v}^2`)).join('+');
}

function solveDistancePointLine(input: SolveInput): SolveOutcome {
  const [m] = input.slots.point;
  const [a1, a2] = input.slots.line;
  const direction = vSub(a2.position, a1.position);
  if (vIsZero(direction)) return { ok: false, error: 'Точки прямой совпадают' };

  const am = vSub(m.position, a1.position);
  const cross = vCross(am, direction);
  const steps: SolutionStep[] = coordinateSteps(input, [m, a1, a2]);

  // Прямая и вектор к точке: то, что перемножается векторно на следующем шаге.
  const setupCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'vector', from: a1.position, to: m.position, color: 'b' },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];

  // Искомый перпендикуляр считается до шагов: им заканчивается решение, и шаг «Расстояние»
  // показывает его, а не пустой чертёж.
  const foot = footOnLine(m.position, a1.position, direction);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'point', at: m.position, label: displayName(m.name), color: 'b' },
  ];
  if (foot) {
    resultCues.push({ kind: 'segment', from: m.position, to: foot, color: 'result', label: 'd', dashed: true });
    resultCues.push({ kind: 'point', at: foot, color: 'result' });
  }

  steps.push({
    id: 'direction-and-offset',
    title: 'Направляющий вектор и вектор к точке',
    lines: [vectorLine(a1, a2, direction), vectorLine(a1, m, am)],
    note: `Берём любую точку прямой (здесь ${displayName(a1.name)}) и вектор от неё к данной точке.`,
    cues: setupCues,
  });

  const lengthCross = lengthDerivation('\\vec{w}', cross);
  const lengthDirection = lengthDerivation(vectorTex(a1, a2), direction);
  steps.push({
    id: 'cross-product',
    title: 'Векторное произведение',
    lines: [
      `\\vec{w} = ${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}`,
      `\\vec{w} = ${crossDeterminantTex(am, direction)}`,
      `\\vec{w} = ${vecToTex(cross)}`,
      ...lengthCross.lines,
      ...lengthDirection.lines,
    ],
    note: 'Длина векторного произведения — площадь параллелограмма; разделив её на основание, получаем высоту.',
    cues: setupCues,
  });

  const exactDistance = divideRoots(lengthCross.value, lengthDirection.value);

  steps.push({
    id: 'distance',
    title: 'Расстояние',
    lines: [
      `d = \\dfrac{\\left|${vectorTex(a1, m)} \\times ${vectorTex(a1, a2)}\\right|}{\\left|${vectorTex(
        a1,
        a2,
      )}\\right|} = ${dividedTex(lengthCross.value.tex, lengthDirection.value.tex)} = ${exactDistance.tex}`,
    ],
    note:
      'Площадь параллелограмма равна произведению основания на высоту, поэтому высота — частное его площади и '
      + 'основания. Основание здесь — сама прямая, а высота и есть расстояние от точки до неё.',
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: `Расстояние от точки ${displayName(m.name)} до прямой ${displayName(a1.name)}${displayName(a2.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(exactDistance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

function solveDistanceSkewLines(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const a = vSub(a2.position, a1.position);
  const b = vSub(c2.position, c1.position);
  if (vIsZero(a) || vIsZero(b)) return { ok: false, error: 'Точки прямой совпадают' };

  const normal = vCross(a, b);
  if (vIsZero(normal)) {
    return {
      ok: false,
      // One policy for the three arguments: a method refuses only where its own argument
      // degenerates, says which one, and names the argument that answers instead.
      error: 'Прямые параллельны: их направляющие векторы коллинеарны, и векторное произведение, на котором держится этот вывод, равно нулю. Расстояние между параллельными прямыми находит геометрический метод.',
    };
  }

  const ac = vSub(c1.position, a1.position);
  const triple = vTriple(ac, a, b);
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, c1, c2]);

  // Три вектора, но две роли: направляющие задают направления прямых, а третий соединяет
  // взятые на них точки. Заголовок называет обе — направляющим вектором прямой он не
  // является ни для одной из них, а без него смешанное произведение не составить.
  steps.push({
    id: 'direction-vectors',
    title: 'Направляющие векторы и вектор между точками прямых',
    lines: [vectorLine(a1, a2, a), vectorLine(c1, c2, b), vectorLine(a1, c1, ac)],
    note:
      'Направляющий вектор прямой — разность координат конца и начала; он задаёт направление, но не положение прямой. '
      + `Поэтому к двум направляющим добавлен вектор ${displayName(a1.name)}${displayName(c1.name)}, соединяющий взятые на прямых точки. `
      + 'На этих трёх векторах строится параллелепипед, через который и считается расстояние.',
    cues: [
      { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
      { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
      { kind: 'vector', from: a1.position, to: c1.position, color: 'aux', label: `${displayName(a1.name)}${displayName(c1.name)}` },
    ],
  });

  const lengthNormal = lengthDerivation('\\vec{n}', normal);
  steps.push({
    id: 'common-perpendicular',
    title: 'Общий перпендикуляр',
    lines: [
      `\\vec{n} = \\vec{a} \\times \\vec{b}`,
      `\\vec{n} = ${crossDeterminantTex(a, b)}`,
      `\\vec{n} = ${vecToTex(normal)}`,
      ...lengthNormal.lines,
    ],
    note: 'Векторное произведение направляющих векторов перпендикулярно обеим прямым — это направление общего перпендикуляра.',
    // The vector this step produces is what the step is about: drawn in the muted role it
    // was the only thing on the screen and still read as background.
    cues: [{ kind: 'vector', from: a1.position, to: arrowTip(a1.position, normal, input.allPoints), color: 'result', label: 'a×b' }],
  });

  // Общий перпендикуляр — ответ этой задачи, и находится он до шага, который его считает.
  const perpendicular = commonPerpendicular(a1.position, a, c1.position, b);
  const resultCues: Cue[] = [
    { kind: 'line', through: a1.position, direction: a, color: 'a', label: `${displayName(a1.name)}${displayName(a2.name)}` },
    { kind: 'line', through: c1.position, direction: b, color: 'b', label: `${displayName(c1.name)}${displayName(c2.name)}` },
  ];
  if (perpendicular) {
    resultCues.push({ kind: 'segment', from: perpendicular[0], to: perpendicular[1], color: 'result', label: 'd' });
    resultCues.push({ kind: 'point', at: perpendicular[0], color: 'result' });
    resultCues.push({ kind: 'point', at: perpendicular[1], color: 'result' });
  }

  const distance = divideByRoot(radAbs(triple), lengthNormal.value);
  steps.push({
    id: 'distance',
    title: 'Расстояние',
    lines: [
      `d = \\dfrac{\\left|\\left(${vectorTex(a1, c1)}, \\vec{a}, \\vec{b}\\right)\\right|}{\\left|\\vec{a} \\times \\vec{b}\\right|}`,
      `\\left(${vectorTex(a1, c1)}, \\vec{a}, \\vec{b}\\right) = ${tripleDeterminantTex(ac, a, b)}`,
      `\\left(${vectorTex(a1, c1)}, \\vec{a}, \\vec{b}\\right) = ${radToTex(triple)}`,
      `d = ${dividedTex(absTex(triple), lengthNormal.value.tex)} = ${distance.tex}`,
    ],
    note: radIsZero(triple)
      ? 'Смешанное произведение равно нулю — прямые лежат в одной плоскости и пересекаются.'
      : 'Смешанное произведение — объём параллелепипеда; делим его на площадь основания и получаем высоту.',
    cues: resultCues,
  });

  return {
    ok: true,
    solution: {
      question: `Расстояние между прямыми ${displayName(a1.name)}${displayName(a2.name)} и ${displayName(c1.name)}${displayName(c2.name)}`,
      steps,
      answerTex: `d = ${valueAnswerTex(distance)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

/** Концы общего перпендикуляра двух скрещивающихся прямых (для чертежа). */
function commonPerpendicular(p1: V3, d1: V3, p2: V3, d2: V3): [V3, V3] | null {
  const w = vSub(p1, p2);
  const a = vDot(d1, d1);
  const b = vDot(d1, d2);
  const c = vDot(d2, d2);
  const d = vDot(d1, w);
  const e = vDot(d2, w);
  const denominator = radSub(radMul(a, c), radMul(b, b));
  if (radIsZero(denominator)) return null;
  const t = radDiv(radSub(radMul(b, e), radMul(c, d)), denominator);
  const s = radDiv(radSub(radMul(a, e), radMul(b, d)), denominator);
  if (t === null || s === null) return null;
  return [vAdd(p1, vScale(d1, t)), vAdd(p2, vScale(d2, s))];
}

// ──────────────── длины и отношения: отрезок, два отрезка ────────────────

/** A segment's name inside a formula: `AB`, `AC_{1}`. */
function segmentTex(from: Pt, to: Pt): string {
  return `${escapeName(from.name)}${escapeName(to.name)}`;
}

function segmentLabel(from: Pt, to: Pt): string {
  return `${displayName(from.name)}${displayName(to.name)}`;
}

function solveSegmentLength(input: SolveInput): SolveOutcome {
  const [a, b] = input.slots.segment;
  const v = vSub(b.position, a.position);
  if (vIsZero(v)) return { ok: false, error: 'Точки отрезка совпадают' };

  const name = segmentTex(a, b);
  const label = segmentLabel(a, b);
  const length = lengthDerivation(vectorTex(a, b), v);
  const resultCues: Cue[] = [{ kind: 'segment', from: a.position, to: b.position, color: 'result', label }];
  return {
    ok: true,
    solution: {
      question: `Длина отрезка ${label}`,
      steps: [
        ...coordinateSteps(input, [a, b]),
        {
          id: 'segment-vector',
          title: `Вектор ${label}`,
          lines: [vectorLine(a, b, v)],
          note: 'Координаты вектора — разности координат конца и начала отрезка.',
          cues: [{ kind: 'vector', from: a.position, to: b.position, color: 'a', label }],
        },
        {
          id: 'segment-length',
          title: 'Длина отрезка',
          lines: length.lines,
          note: `Длина отрезка ${label} равна длине вектора ${label}, а она — корню из суммы квадратов его координат: это теорема Пифагора, применённая дважды.`,
          cues: resultCues,
        },
      ],
      answerTex: `${name} = ${lengthAnswer(length.value)}`,
      cues: resultCues,
      warnings: [],
    },
  };
}

function solveSegmentRatio(input: SolveInput): SolveOutcome {
  const [p, q] = input.slots.s1;
  const [c, m] = input.slots.s2;
  const u = vSub(q.position, p.position);
  const w = vSub(m.position, c.position);
  if (vIsZero(u) || vIsZero(w)) return { ok: false, error: 'Точки отрезка совпадают' };

  const first = segmentTex(p, q);
  const second = segmentTex(c, m);
  const cues: Cue[] = [
    { kind: 'vector', from: p.position, to: q.position, color: 'a', label: segmentLabel(p, q) },
    { kind: 'vector', from: c.position, to: m.position, color: 'b', label: segmentLabel(c, m) },
  ];
  const steps: SolutionStep[] = coordinateSteps(input, [p, q, c, m]);

  /*
   * Parallel segments: the vectors are collinear and the ratio is the factor between them,
   * which needs no lengths at all — `PQ = 2·CM` says it in one line where two square roots
   * would have to be divided back into the same number.
   */
  let value: ExactOrApprox | null = null;
  if (vIsZero(vCross(u, w))) {
    const axis = (['x', 'y', 'z'] as const).find((key) => !radIsZero(w[key]))!;
    const k = radDiv(u[axis], w[axis]);
    if (k !== null) {
      value = { exact: radAbs(k), tex: radToTex(radAbs(k)), approx: Math.abs(radToNumber(k)) };
      steps.push({
        id: 'collinear-vectors',
        title: `Векторы ${segmentLabel(p, q)} и ${segmentLabel(c, m)} коллинеарны`,
        lines: [
          `${vectorTex(p, q)} = ${vecToTex(u)}`,
          `${vectorTex(c, m)} = ${vecToTex(w)}`,
          `${vectorTex(p, q)} = k\\,${vectorTex(c, m)}`,
          `k = ${dividedTex(radToTex(u[axis]), radToTex(w[axis]))} = ${radToTex(k)}`,
          `\\dfrac{${first}}{${second}} = \\left|k\\right| = ${value.tex}`,
        ],
        note: 'Векторы сонаправлены или противоположны, поэтому один получается из другого умножением на число k; отношение длин равно его модулю.',
        cues,
      });
    }
  }
  if (value === null) {
    const one = lengthDerivation(vectorTex(p, q), u);
    const two = lengthDerivation(vectorTex(c, m), w);
    value = divideRoots(one.value, two.value);
    steps.push({
      id: 'first-length',
      title: `Длина ${segmentLabel(p, q)}`,
      lines: one.lines,
      note: 'Длина вектора — корень из суммы квадратов его координат.',
      cues: [cues[0]],
    });
    steps.push({
      id: 'second-length',
      title: `Длина ${segmentLabel(c, m)}`,
      lines: two.lines,
      note: 'Так же находим длину второго отрезка.',
      cues: [cues[1]],
    });
    steps.push({
      id: 'lengths-ratio',
      title: 'Отношение длин',
      lines: [`\\dfrac{${first}}{${second}} = ${dividedTex(one.value.tex, two.value.tex)} = ${value.tex}`],
      note: 'Делим длину первого отрезка на длину второго.',
      cues,
    });
  }
  return {
    ok: true,
    solution: {
      question: `Отношение длин отрезков ${segmentLabel(p, q)} и ${segmentLabel(c, m)}`,
      steps,
      answerTex: ratioAnswerTex(first, second, value),
      cues,
      warnings: [],
    },
  };
}

function solveLinesPosition(input: SolveInput): SolveOutcome {
  const [a1, a2] = input.slots.l1;
  const [c1, c2] = input.slots.l2;
  const u = vSub(a2.position, a1.position);
  const v = vSub(c2.position, c1.position);
  if (vIsZero(u) || vIsZero(v)) return { ok: false, error: 'Точки прямой совпадают' };

  const first = segmentLabel(a1, a2);
  const second = segmentLabel(c1, c2);
  const firstTex = segmentTex(a1, a2);
  const secondTex = segmentTex(c1, c2);
  const relation = relateLines(a1.position, u, c1.position, v);
  if (relation.kind === 'inexpressible') {
    return { ok: false, error: `Точку пересечения прямых ${first} и ${second} не удаётся записать точно.` };
  }

  const ac = vSub(c1.position, a1.position);
  const lineCues: Cue[] = [
    { kind: 'line', through: a1.position, direction: u, color: 'a', label: first },
    { kind: 'line', through: c1.position, direction: v, color: 'b', label: second },
  ];
  const between = vectorTex(a1, c1);
  const betweenCue = (color: CueColor): Cue[] => (vIsZero(ac) ? [] : [{ kind: 'vector', from: a1.position, to: c1.position, color, label: segmentLabel(a1, c1) }]);
  const steps: SolutionStep[] = coordinateSteps(input, [a1, a2, c1, c2]);

  steps.push({
    id: 'direction-vectors',
    title: 'Направляющие векторы',
    lines: [`\\vec{a}=${vectorLine(a1, a2, u)}`, `\\vec{b}=${vectorLine(c1, c2, v)}`],
    note: 'Направляющий вектор прямой — разность координат конца и начала. Прямые параллельны или совпадают ровно тогда, когда их направляющие векторы коллинеарны.',
    cues: [...lineCues, { kind: 'vector', from: a1.position, to: a2.position, color: 'a', label: first }, { kind: 'vector', from: c1.position, to: c2.position, color: 'b', label: second }],
  });

  const directions = vCross(u, v);
  const collinear = vIsZero(directions);
  steps.push({
    id: 'directions-cross',
    title: 'Коллинеарны ли направления',
    lines: [`\\vec{a}\\times\\vec{b}=${crossDeterminantTex(u, v)}`, `\\vec{a}\\times\\vec{b}=${vecToTex(directions)}`],
    note: collinear
      ? 'Векторное произведение равно нулю: направляющие векторы коллинеарны, прямые параллельны или совпадают.'
      : 'Векторное произведение не равно нулю: направляющие векторы не коллинеарны, поэтому прямые не параллельны и не совпадают.',
    cues: lineCues,
  });

  let answerText: string;
  let answerTex: string;
  const resultCues: Cue[] = [...lineCues];

  if (relation.kind === 'coincident' || relation.kind === 'parallel') {
    const shifted = vCross(ac, u);
    const same = relation.kind === 'coincident';
    steps.push({
      id: 'parallel-or-same',
      title: 'Параллельны или совпадают',
      lines: [`${between}=${vecToTex(ac)}`, `${between}\\times\\vec{a}=${vecToTex(shifted)}`],
      note: same
        ? `Произведение равно нулю: точка ${displayName(c1.name)} лежит на прямой ${first}, поэтому прямые ${first} и ${second} совпадают.`
        : `Произведение не равно нулю: точка ${displayName(c1.name)} не лежит на прямой ${first}, поэтому прямые ${first} и ${second} параллельны и различны.`,
      cues: [...lineCues, ...betweenCue('aux')],
    });
    answerText = same ? `Прямые ${first} и ${second} совпадают` : `Прямые ${first} и ${second} параллельны`;
    answerTex = same ? `${escapeName(c1.name)},${escapeName(c2.name)}\\in ${firstTex}` : `${firstTex}\\parallel ${secondTex}`;
  } else if (relation.kind === 'skew') {
    steps.push({
      id: 'mixed-product',
      title: 'Смешанное произведение',
      lines: [
        `${between}=${vecToTex(ac)}`,
        `\\left(${between},\\vec{a},\\vec{b}\\right)=${tripleDeterminantTex(ac, u, v)}=${radToTex(relation.triple)}`,
      ],
      note: `Смешанное произведение не равно нулю: три вектора не лежат в одной плоскости, поэтому и прямые ${first} и ${second} не лежат в одной плоскости. Не параллельные и не пересекающиеся прямые скрещиваются.`,
      cues: [...lineCues, ...betweenCue('aux')],
    });
    answerText = `Прямые ${first} и ${second} скрещиваются`;
    answerTex = `\\left(${between},${vectorTex(a1, a2)},${vectorTex(c1, c2)}\\right)\\ne 0`;
  } else {
    steps.push({
      id: 'mixed-product',
      title: 'Смешанное произведение',
      lines: [
        `${between}=${vecToTex(ac)}`,
        `\\left(${between},\\vec{a},\\vec{b}\\right)=${tripleDeterminantTex(ac, u, v)}=0`,
      ],
      note: `Смешанное произведение равно нулю: векторы лежат в одной плоскости, значит, прямые ${first} и ${second} лежат в одной плоскости. Они не параллельны, поэтому пересекаются.`,
      cues: [...lineCues, ...betweenCue('aux')],
    });
    // The point the lines share is named the way the scene names it, or gets a fresh letter.
    const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
    const sceneName = nameAmong(known)(relation.point);
    const name = sceneName ?? freshPointName(known, MEETING_POINT_NAMES);
    const nameTex = escapeName(name);
    const place = meetingPlace(relation.t);
    resultCues.push({ kind: 'point', at: relation.point, label: displayName(name), color: 'result' });
    steps.push({
      id: 'meeting-point',
      title: 'Точка пересечения',
      lines: meetingLines(a1, a2, c1, c2, relation, nameTex),
      note: `Общая точка — решение уравнения ${displayName(a1.name)} + t·a = ${displayName(c1.name)} + s·b: умножив его векторно на b, исключаем s и находим параметр t. Подставив t в уравнение прямой ${first}, получаем координаты точки; она лежит и на прямой ${second}.`,
      cues: [...lineCues, { kind: 'point', at: relation.point, label: displayName(name), color: 'result' }],
      ...(sceneName === null ? { defines: displayName(name) } : {}),
    });
    if (sceneName !== null) {
      answerText = `Прямые ${first} и ${second} пересекаются в точке ${displayName(name)}`;
      answerTex = `${firstTex}\\cap ${secondTex}=${nameTex}`;
    } else {
      const where = place === 'on-segment'
        ? `на отрезке ${first}`
        : `на продолжении отрезка ${first} за точкой ${displayName(place === 'beyond-b' ? a2.name : a1.name)}`;
      answerText = `Прямые ${first} и ${second} пересекаются в точке ${displayName(name)} — ${where}`;
      answerTex = `${firstTex}\\cap ${secondTex}=${nameTex},\\quad ${vectorTex(a1, { ...a1, name })}=${radToTex(relation.t)}\\,${vectorTex(a1, a2)}`;
    }
  }

  return {
    ok: true,
    solution: {
      question: `Взаимное расположение прямых ${first} и ${second}`,
      steps,
      answerText,
      answerTex,
      cues: resultCues,
      warnings: [],
    },
  };
}

/** `a + b·t` as a formula: a zero part is left out, a unit coefficient is not written. */
function linearInT(a: Rad, b: Rad): string {
  if (radIsZero(b)) return radToTex(a);
  const negative = radSign(b) < 0;
  const size = negative ? radNeg(b) : b;
  const term = `${radIsOne(size) ? '' : valueInContextTex(size, 'factor')}t`;
  if (radIsZero(a)) return negative ? `-${term}` : term;
  return `${radToTex(a)}${negative ? '-' : '+'}${term}`;
}

/**
 * «Отношение, в котором плоскость делит отрезок» and «Длина отрезка до точки пересечения
 * с плоскостью»: one derivation of where the line of the segment meets the plane, and two
 * ways to end it. The refusals were decided before this runs (`segmentPlaneGate`), so the
 * meeting exists and, for the ratio, lies inside the segment.
 */
function solveSegmentPlane(input: SolveInput, kind: 'segment-plane-ratio' | 'segment-plane-length'): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [a] = input.slots.from;
  const [b] = input.slots.to;
  const meeting = segmentMeetsPlane(a.position, b.position, given.plane);
  if (!meeting.ok) {
    return { ok: false, error: segmentPlaneRefusal(kind, meeting, { from: displayName(a.name), to: displayName(b.name), plane: given.name.display }) ?? 'Точка пересечения не найдена' };
  }
  const cutting = cuttingPlaneStep(given, input.scale, undefined, {
    id: 'plane-equation',
    title: `Плоскость ${given.name.display}`,
    pointsNote: 'Нормаль перпендикулярна двум векторам плоскости, а точка плоскости — любая из трёх заданных.',
  });
  if (!cutting) return { ok: false, error: 'Плоскость не определена' };

  const planeName = given.name.display;
  const label = segmentLabel(a, b);
  const line = segmentTex(a, b);
  const u = vSub(b.position, a.position);
  const known = [...(input.allPoints ?? []), ...Object.values(input.slots).flat()];
  // The meeting point is named as the scene names it, or gets a fresh letter. A meeting at
  // the start is the start itself, and a second name for it would say nothing.
  const { name, fromScene } = meetingPointName(known, meeting);
  const sceneName = fromScene ? name : null;
  const display = displayName(name);
  const nameTex = escapeName(name);
  const [p0] = given.through;

  const planeCue = cutting.step.cues[0];
  const lineCues: Cue[] = [
    { kind: 'line', through: a.position, direction: u, color: 'b', label },
    { kind: 'segment', from: a.position, to: b.position, color: 'b', label },
  ];
  const meetingCue: Cue = { kind: 'point', at: meeting.point, label: display, color: 'result' };

  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [...cutting.points, a, b]),
    cutting.step,
    {
      id: 'line-parameter',
      title: `Прямая ${label} в параметрической форме`,
      lines: [
        vectorLine(a, b, u),
        `X(t)=${escapeName(a.name)}+t\\,${vectorTex(a, b)}`,
        `X(t)=\\left(${linearInT(a.position.x, u.x)};\\ ${linearInT(a.position.y, u.y)};\\ ${linearInT(a.position.z, u.z)}\\right)`,
      ],
      note: `Точка X(t) прямой ${label}: при t = 0 это ${displayName(a.name)}, при t = 1 — ${displayName(b.name)}, между ними лежит отрезок.`,
      cues: lineCues,
    },
    {
      id: 'meeting-parameter',
      title: 'Точка пересечения с плоскостью',
      lines: planeMeetingLines(a, { tex: vectorTex(a, b), vec: u }, p0, cutting.normal, meeting, nameTex),
      note: `Точка ${display} прямой лежит в плоскости ${planeName}, когда вектор от точки ${displayName(p0.name)} плоскости к ней перпендикулярен нормали. Это линейное уравнение относительно t.`,
      cues: [planeCue, ...lineCues, meetingCue],
      ...(sceneName === null ? { defines: display } : {}),
    },
  ];

  const start = displayName(a.name);
  const end = displayName(b.name);
  const first = `${escapeName(a.name)}${nameTex}`;
  const second = `${nameTex}${escapeName(b.name)}`;
  const atStart = vEq(a.position, meeting.point);
  const partCue = (from: V3, to: V3, text: string): Cue => ({ kind: 'segment', from, to, color: 'result', label: text });
  let answerTex: string;
  let closing: Cue[];

  if (kind === 'segment-plane-ratio') {
    const rest = radSub(RAD_ONE, meeting.t);
    const value = divisionRatio(meeting.t);
    if (value === null) return { ok: false, error: 'Отношение не удаётся записать точно' };
    closing = [partCue(a.position, meeting.point, `${start}${display}`), partCue(meeting.point, b.position, `${display}${end}`)];
    steps.push({
      id: 'division-ratio',
      title: `Отношение ${start}${display} : ${display}${end}`,
      lines: [`\\dfrac{${first}}{${second}}=\\dfrac{t}{1-t}=${dividedTex(radToTex(meeting.t), radToTex(rest))}=${value.tex}`],
      note: `Параметр t — доля отрезка ${label} от ${start} до ${display}: ${start}${display} = t·${label}, а ${display}${end} = (1 − t)·${label}. Точка ${display} лежит внутри отрезка, 0 < t < 1.`,
      cues: [planeCue, ...closing, meetingCue],
    });
    answerTex = ratioAnswerTex(first, second, value);
  } else {
    const length = lengthDerivation(vectorTex(a, b), u);
    const distance = meetingDistance(meeting.t, length.lengthSquared);
    const where = meeting.where === 'from'
      ? `Плоскость проходит через ${start}: точка пересечения совпадает с ${start}, длина равна нулю.`
      : meeting.where === 'inside' ? `Точка ${display} лежит на отрезке ${label}.`
        : meeting.where === 'to' ? `Точка ${display} совпадает с ${end}.`
          : `Точка ${display} лежит на продолжении отрезка ${label} за точкой ${meeting.where === 'before' ? start : end}.`;
    closing = atStart ? [] : [partCue(a.position, meeting.point, `${start}${display}`)];
    steps.push({
      id: 'meeting-distance',
      title: `Длина ${start}${display}`,
      lines: [
        ...length.lines,
        `${first}=\\left|t\\right|\\cdot ${line}=${productSubstitutionTex([radAbs(meeting.t), length.value])}=${distance.tex}`,
      ],
      note: `${start}${display} = |t|·${label}, ведь ${display} = ${start} + t·${label}. ${where}`,
      cues: [planeCue, ...closing, meetingCue],
    });
    answerTex = `${first} = ${lengthAnswer(distance)}`;
  }

  return {
    ok: true,
    solution: {
      question: kind === 'segment-plane-ratio'
        ? `Отношение, в котором плоскость ${planeName} делит отрезок ${label}, считая от ${start}`
        : `Длина отрезка от ${start} до точки пересечения прямой ${label} с плоскостью ${planeName}`,
      steps,
      answerTex,
      cues: [planeCue, { kind: 'segment', from: a.position, to: b.position, color: 'b', label }, ...closing, meetingCue],
      warnings: [],
    },
  };
}

// ──────────────────── плоскости, площади, объёмы ────────────────────

function solvePlaneEquation(input: SolveInput): SolveOutcome {
  const [p, q, r] = input.slots.plane;
  const normal = normalOfPlane(p, q, r, 'n');
  if (!normal) return { ok: false, error: 'Три точки лежат на одной прямой — плоскость не определена' };

  const plane: Plane = { point: p.position, normal: normal.normal };
  const dValue = radNeg(vDot(normal.normal, p.position));
  const integers = toSmallestIntegers([normal.normal.x, normal.normal.y, normal.normal.z, dValue]);

  const planeCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a' },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'a', label: 'n' },
  ];
  // Готовое уравнение: нормаль становится ответом, поэтому меняет роль цвета.
  const answerCues: Cue[] = [
    { kind: 'plane', plane, outline: planeOutline(p, q, r), color: 'a', label: `${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}` },
    { kind: 'vector', from: p.position, to: arrowTip(p.position, normal.normal, input.allPoints), color: 'result', label: 'n' },
  ];
  const pointCue = (point: Pt): Cue => ({ kind: 'point', at: point.position, label: displayName(point.name), color: 'b' });

  const steps: SolutionStep[] = coordinateSteps(input, [p, q, r]);
  steps.push({
    id: 'plane-normal',
    title: 'Нормаль плоскости',
    lines: [
      vectorLine(p, q, vSub(q.position, p.position)),
      vectorLine(p, r, vSub(r.position, p.position)),
      ...normal.lines,
    ],
    // The «Уравнение плоскости» step that follows says the coefficients are the normal's
    // coordinates; repeating it here made the longest note in the whole task book.
    note: normal.note,
    cues: planeCues,
  });

  let answerTex: string;
  if (integers) {
    const [A, B, C, D] = integers;
    steps.push({
      id: 'free-term',
      title: 'Свободный член',
      lines: [
        `D = -\\vec{n} \\cdot \\overrightarrow{O${escapeName(p.name)}} = ${radToTex(dValue)}`,
        planeEquationTex(A, B, C, D, coordinateSymbols(input.scale)),
      ],
      note: `D находим подстановкой координат любой точки плоскости в уравнение A${coordinateSymbols(input.scale)[0]} + B${coordinateSymbols(input.scale)[1]} + C${coordinateSymbols(input.scale)[2]} + D = 0.`,
      // Подставляется именно эта точка — она и выделена среди трёх.
      cues: [...planeCues, pointCue(p)],
    });
    steps.push({
      id: 'check',
      title: 'Проверка',
      lines: [p, q, r].map(
        (point) => `${escapeName(point.name)}:\\ ${substituteEquation(A, B, C, D, point.position)} = 0`,
      ),
      note: 'Подставляем каждую из трёх точек — все они должны обращать уравнение в верное равенство.',
      cues: [...planeCues, pointCue(p), pointCue(q), pointCue(r)],
    });
    answerTex = planeEquationTex(A, B, C, D, coordinateSymbols(input.scale));
  } else {
    const n = normal.normal;
    const [x, y, z] = coordinateSymbols(input.scale);
    answerTex = `${factorTex(n.x)}${x} + ${factorTex(n.y)}${y} + ${factorTex(n.z)}${z} + ${factorTex(dValue)} = 0`;
    steps.push({
      id: 'plane-equation',
      title: 'Уравнение плоскости',
      lines: [answerTex],
      note:
        `Точка (${coordinateSymbols(input.scale).join('; ')}) лежит в плоскости тогда и только тогда, когда вектор из ${displayName(p.name)} в неё `
        + 'перпендикулярен нормали, то есть их скалярное произведение равно нулю. Раскрыв его по координатам, получаем '
        + 'уравнение первой степени: коэффициенты при переменных — координаты нормали, свободный член — их скалярное '
        + `произведение с ${displayName(p.name)} со знаком минус. У этой нормали нет целых координат, поэтому коэффициенты остаются с корнями.`,
      cues: answerCues,
    });
  }

  return {
    ok: true,
    solution: {
      question: `Уравнение плоскости ${displayName(p.name)}${displayName(q.name)}${displayName(r.name)}`,
      steps,
      answerTex,
      cues: answerCues,
      warnings: [],
    },
  };
}

function solveTriangleArea(input: SolveInput): SolveOutcome {
  const [a, b, c] = input.slots.tri;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const cross = vCross(ab, ac);

  // Треугольник и два вектора из общей вершины: их произведение и считает площадь.
  const sideCues: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'a', filled: true },
    { kind: 'vector', from: a.position, to: b.position, color: 'a' },
    { kind: 'vector', from: a.position, to: c.position, color: 'b' },
  ];

  const steps: SolutionStep[] = coordinateSteps(input, [a, b, c]);
  steps.push({
    id: 'side-vectors',
    title: 'Векторы сторон',
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac)],
    note:
      `Две стороны треугольника берём как векторы из общей вершины ${displayName(a.name)} — разности координат конца и начала. `
      + 'Треугольник — половина построенного на них параллелограмма.',
    cues: sideCues,
  });

  if (vIsZero(cross)) {
    /*
     * Треугольника нет — и показать надо именно это: два сонаправленных вектора из общей
     * вершины. Пустой чертёж «нет площади» не объясняет, а прячет причину.
     */
    const collinearCues: Cue[] = [
      { kind: 'vector', from: a.position, to: b.position, color: 'a', label: `${displayName(a.name)}${displayName(b.name)}` },
      { kind: 'vector', from: a.position, to: c.position, color: 'b', label: `${displayName(a.name)}${displayName(c.name)}` },
      { kind: 'point', at: a.position, label: displayName(a.name), color: 'result' },
      { kind: 'point', at: b.position, label: displayName(b.name), color: 'result' },
      { kind: 'point', at: c.position, label: displayName(c.name), color: 'result' },
    ];
    return {
      ok: true,
      solution: {
        question: `Площадь треугольника ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}`,
        steps: [
          ...steps,
          {
            id: 'degenerate-cross-product',
            title: 'Векторное произведение',
            lines: [`${vectorTex(a, b)} \\times ${vectorTex(a, c)} = \\vec{0}`],
            note: 'Векторное произведение нулевое — точки лежат на одной прямой, треугольника нет.',
            cues: collinearCues,
          },
        ],
        answerTex: 'S = 0',
        cues: collinearCues,
        warnings: [],
      },
    };
  }

  const lengthCross = lengthDerivation('\\vec{w}', cross);
  // S = ½|AB × AC|, поэтому под корнем берём четверть квадрата длины.
  const area = rootValue(radMul(lengthCross.lengthSquared, radFromRat(rat(1n, 4n))));

  steps.push({
    id: 'cross-product',
    title: 'Векторное произведение',
    lines: [
      `\\vec{w} = ${vectorTex(a, b)} \\times ${vectorTex(a, c)}`,
      `\\vec{w} = ${crossDeterminantTex(ab, ac)}`,
      `\\vec{w} = ${vecToTex(cross)}`,
      ...lengthCross.lines,
    ],
    note: 'Длина векторного произведения равна площади параллелограмма на этих векторах.',
    cues: sideCues,
  });

  steps.push({
    id: 'area',
    title: 'Площадь',
    lines: [
      `S = \\dfrac{1}{2}\\left|${vectorTex(a, b)} \\times ${vectorTex(a, c)}\\right| = \\dfrac{1}{2}\\cdot${
        valueInContextTex(lengthCross.value, 'factor')
      } = ${area.tex}`,
    ],
    note: 'Треугольник занимает половину параллелограмма, построенного на тех же двух сторонах, — берём половину его площади.',
    cues: [{ kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true }],
  });

  return {
    ok: true,
    solution: {
      question: `Площадь треугольника ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
        { kind: 'vector', from: a.position, to: b.position, color: 'a' },
        { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      ],
      warnings: [],
    },
  };
}

function solveTetrahedronVolume(input: SolveInput): SolveOutcome {
  const [a, b, c, d] = input.slots.tetra;
  const ab = vSub(b.position, a.position);
  const ac = vSub(c.position, a.position);
  const ad = vSub(d.position, a.position);
  const triple = vTriple(ab, ac, ad);

  const steps: SolutionStep[] = coordinateSteps(input, [a, b, c, d]);
  steps.push({
    id: 'edge-vectors',
    title: 'Векторы из одной вершины',
    lines: [vectorLine(a, b, ab), vectorLine(a, c, ac), vectorLine(a, d, ad)],
    note:
      `Три ребра тетраэдра, выходящие из вершины ${displayName(a.name)}, берём как векторы — разности координат конца и начала. `
      + 'На них строится параллелепипед, шестую часть объёма которого и занимает тетраэдр.',
    cues: [
      { kind: 'vector', from: a.position, to: b.position, color: 'a' },
      { kind: 'vector', from: a.position, to: c.position, color: 'b' },
      { kind: 'vector', from: a.position, to: d.position, color: 'aux' },
    ],
  });

  const faces: Cue[] = [
    { kind: 'polygon', points: [a.position, b.position, c.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, b.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [a.position, c.position, d.position], color: 'result', filled: true },
    { kind: 'polygon', points: [b.position, c.position, d.position], color: 'result', filled: true },
  ];

  steps.push({
    id: 'triple-product',
    title: 'Смешанное произведение',
    lines: [
      `\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right) = ${tripleDeterminantTex(
        ab,
        ac,
        ad,
      )}`,
      `\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right) = ${radToTex(triple)}`,
    ],
    note: radIsZero(triple)
      ? 'Смешанное произведение равно нулю — четыре точки лежат в одной плоскости, объём нулевой.'
      : 'Модуль смешанного произведения — объём параллелепипеда на этих трёх векторах.',
    cues: faces,
  });

  const volume = scaleExact(radAbs(triple), rat(1n, 6n));
  steps.push({
    id: 'volume',
    title: 'Объём',
    lines: [
      `V = \\dfrac{1}{6}\\left|\\left(${vectorTex(a, b)}, ${vectorTex(a, c)}, ${vectorTex(a, d)}\\right)\\right|`,
      `V = ${dividedTex(absTex(triple), '6')} = ${volume.tex}`,
    ],
    note: 'Объём тетраэдра — шестая часть объёма параллелепипеда.',
    cues: faces,
  });

  return {
    ok: true,
    solution: {
      question: `Объём тетраэдра ${displayName(a.name)}${displayName(b.name)}${displayName(c.name)}${displayName(d.name)}`,
      steps,
      answerTex: `V = ${valueAnswerTex(volume)}`,
      cues: faces,
      warnings: [],
    },
  };
}

// ─────────────────────────────── сечения ───────────────────────────────

function solveSection(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const [p] = given.through;
  const planeName = given.name.display;
  const target = input.targets?.section ?? FIGURE_TARGET;
  if (target !== FIGURE_TARGET) {
    const body = input.bodies?.find((item) => item.id === target);
    if (!body) return { ok: false, error: 'Выбранное тело больше не существует' };
    return solveBodySection(input, body);
  }
  if (!input.faces || input.faces.length === 0) {
    return {
      ok: false,
      error: input.surfaceError ?? 'Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин',
    };
  }
  const head = figureSectionHead(input, given);
  if (!head.ok) return head;
  const { plane, section, cutting, steps, opening, context } = head;
  const { area } = section;
  const normal = cutting?.normal ?? null;

  if (section.kind !== 'polygon') {
    const contact = section.kind === 'point' ? [section.point] : section.endpoints;
    const vertices = input.faces.flat().filter((point, index, all) => all.findIndex(other => vEq(point, other)) === index);
    const vertexLabels = sectionLabels(vertices, input.allPoints);
    const labels = contact.map(point => vertexLabels[vertices.findIndex(vertex => vEq(vertex, point))]);
    const contactCues: Cue[] = [
      ...(section.kind === 'segment' ? [{ kind: 'segment' as const, from: section.endpoints[0], to: section.endpoints[1], color: 'result' as const }] : []),
      ...contact.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color: 'result' })),
    ];
    const contactName = labels.map(label => label.display).join('');
    steps.splice(0, opening, ...coordinateSteps(input, [...(cutting?.points ?? given.through), ...vertices.map((position, index) =>
      input.allPoints?.find(point => vEq(point.position, position)) ?? {
        id: `section-vertex-${index}`, name: vertexLabels[index].display, position,
      })]));
    steps.push({
      id: 'section-contact',
      title: section.kind === 'point' ? 'Касание в вершине' : 'Касание по ребру',
      lines: [
        ...vertices.map((vertex, index) => `\\vec n\\cdot\\overrightarrow{${escapeName(p.name)}${vertexLabels[index].tex}}=${radToTex(vDot(normal!, vSub(vertex, p.position)))}`),
        `\\alpha\\cap\\mathcal P=${section.kind === 'point' ? `\\{${labels[0].tex}\\}` : labels.map(label => label.tex).join('')}`,
      ],
      note: `Скалярное произведение нормали и вектора от точки ${displayName(p.name)} до вершины равно нулю ровно для вершин в плоскости. Все найденные значения имеют один знак или равны нулю. Выпуклый многогранник целиком лежит в соответствующем полупространстве; в плоскости остаётся только ${section.kind === 'point' ? `вершина ${contactName}` : `ребро ${contactName}, соединяющее вершины с нулевыми значениями`}.`,
      cues: contactCues,
    }, {
      id: 'section-contact-area',
      title: 'Площадь пересечения',
      lines: ['S = 0'],
      note: `${section.kind === 'point' ? 'Точка' : 'Отрезок'} не образует невырожденного многоугольника и имеет нулевую площадь в плоскости.`,
      cues: contactCues,
    });
    return { ok: true, solution: {
      question: `Сечение плоскостью ${planeName}`,
      steps, answerTex: 'S = 0',
      cues: [cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' }, ...context.cues, ...contactCues],
      warnings: context.warnings,
    } };
  }
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  steps.push(sectionPolygonStep(polygon, labels, section.coincidesWithFace));

  const derivation = polygonAreaLines(labels.map((label) => label.tex), polygon);
  steps.push({
    id: 'section-area',
    title: 'Площадь сечения',
    lines: derivation.lines,
    note: sectionAreaNote(labels[0].display, polygon.length),
    cues: [{ kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });

  return {
    ok: true,
    solution: {
      question: `Сечение плоскостью ${planeName}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/** What every polyhedron section starts from: the plane, its step, the exact crossing and the other bodies' sections. */
type FigureSectionHead =
  | { ok: false; error: string }
  | {
    ok: true;
    plane: Plane;
    section: SectionResult;
    cutting: ReturnType<typeof cuttingPlaneStep>;
    /** «Координаты» and, for a plane that is not three points, the step that finds it. */
    steps: SolutionStep[];
    /** How many of `steps` open the solution — the coordinates and the points derived before them. */
    opening: number;
    context: { cues: Cue[]; warnings: string[] };
  };

/**
 * The prefix of the area task and of the kind task on a polyhedron: the given points, the
 * plane step, the crossing itself. `section`'s printed output is pinned by a snapshot
 * (`sectionOutput.test.ts`) — this is one code path for both tasks, not a copy.
 */
function figureSectionHead(
  input: SolveInput,
  given: GivenPlane,
  /** How the plane step is named, and whether the coordinates open the solution (the second plane of a pair adds none). */
  look?: { step: { id: string; title: string; pointsNote: string; normal?: 'n' | 'n_1' | 'n_2' }; coordinates: boolean },
): FigureSectionHead {
  const plane = given.plane;
  const outcome = crossSection(input.faces ?? [], plane);
  if (!outcome.ok) return { ok: false, error: outcome.error };
  const section = outcome.section;
  const cutting = cuttingPlaneStep(given, input.scale, section.kind === 'polygon' ? section.polygon : undefined, look?.step);
  const steps: SolutionStep[] = look?.coordinates === false
    ? []
    : coordinateSteps(input, given.through.length === 3 ? given.through : cutting?.points ?? given.through);
  // The steps that open the solution: the coordinates, and the points a scene derives before them.
  const opening = steps.length;
  if (cutting) steps.push(cutting.step);
  return { ok: true, plane, section, cutting, steps, opening, context: otherSections(input, plane, null) };
}

/** «Вершины сечения»: the corners of a section polygon with their coordinates. */
function sectionPolygonStep(polygon: readonly V3[], labels: readonly PolygonLabel[], coincidesWithFace: boolean): SolutionStep {
  return {
    id: 'section-polygon',
    title: 'Вершины сечения',
    lines: polygon.map((point, index) => `${labels[index].tex}${vecToTex(point)}`),
    note:
      'На каждом ребре многогранника ищем точку, где меняется знак подстановки в уравнение плоскости — ' +
      'это и есть вершина сечения. Затем точки соединяются по грани. ' +
      `Сечение — ${polygonName(polygon.length)} (вершин: ${polygon.length}).` + (coincidesWithFace ? ' Секущая плоскость совпадает с плоскостью грани.' : ''),
    cues: [
      { kind: 'polygon', points: [...polygon], color: 'result', filled: true },
      ...polygon.map((point, index) => ({ kind: 'point', at: point, label: labels[index].display, color: 'result' }) as Cue),
    ],
  };
}

/**
 * What every method refuses alike for «Вид сечения»: no polyhedron, or a plane that only touches
 * it. A point or a segment has no kind; the sentence says where the contact is.
 */
function sectionKindGate(input: SolveInput): string | null {
  if (!input.faces || input.faces.length === 0) {
    return input.surfaceError ?? 'Для сечения нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин';
  }
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return given;
  const outcome = crossSection(input.faces, given.plane);
  if (!outcome.ok) return outcome.error;
  const { section } = outcome;
  if (section.kind === 'polygon') return null;
  return `Плоскость касается многогранника ${contactPlace(input, section)}: сечения-многоугольника нет.`;
}

/** «Вид сечения» by the coordinate method: the section of the area task, then the kind of its polygon. */
function solveSectionKind(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const head = figureSectionHead(input, given);
  if (!head.ok) return head;
  const { plane, section, cutting, steps, context } = head;
  if (section.kind !== 'polygon') return { ok: false, error: sectionKindGate(input) ?? 'Сечения-многоугольника нет.' };
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  steps.push(sectionPolygonStep(polygon, labels, section.coincidesWithFace));
  const kind = sectionKindSteps(polygon, labels);
  return {
    ok: true,
    solution: {
      question: `Вид сечения плоскостью ${given.name.display}`,
      steps: [...steps, ...kind.steps],
      answerTex: kind.answerTex,
      answerText: kind.answerText,
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/**
 * «Построить сечение» by the coordinate method: the section of the area task and its corners —
 * the answer is the section itself, named by its corners and by the kind of polygon it is.
 * The specific kind (a rectangle, a trapezoid) is another task's question (`section-kind`).
 */
function solveConstructSection(input: SolveInput): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const head = figureSectionHead(input, given);
  if (!head.ok) return head;
  const { plane, section, cutting, steps, context } = head;
  if (section.kind !== 'polygon') return { ok: false, error: sectionKindGate(input) ?? 'Сечения-многоугольника нет.' };
  const { polygon } = section;
  const labels = sectionLabels(polygon, input.allPoints);
  steps.push(sectionPolygonStep(polygon, labels, section.coincidesWithFace));
  return {
    ok: true,
    solution: {
      question: `Сечение плоскостью ${given.name.display}`,
      steps,
      ...constructedSection(polygon, labels),
      cues: [
        cutting?.step.cues[0] ?? { kind: 'plane', plane, color: 'a' },
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: context.warnings,
    },
  };
}

/**
 * «Построить параллельные сечения через две прямые» by the coordinate method: the plane
 * through each line parallel to the other, the polygon each cuts out of the figure, and the
 * fact that the two planes are parallel. The answer is the pair of sections, the same for
 * every method.
 */
function solveConstructParallelSections(input: SolveInput): SolveOutcome {
  const pair = parallelSectionsGate(input);
  if (typeof pair === 'string') return { ok: false, error: pair };
  const { alpha, beta, alphaPolygon, betaPolygon } = pair;
  const first = figureSectionHead(input, alpha, { step: pairPlaneStep(alpha, false), coordinates: true });
  if (!first.ok) return first;
  const second = figureSectionHead(input, beta, { step: pairPlaneStep(beta, true), coordinates: false });
  if (!second.ok) return second;
  if (!first.cutting || !second.cutting || first.section.kind !== 'polygon' || second.section.kind !== 'polygon') {
    return { ok: false, error: 'Сечения-многоугольника нет.' };
  }
  const labels = pairLabels(input, pair);

  const alphaCue = first.cutting.step.cues[0];
  const betaCue = recoloured(second.cutting.step.cues, 'a', 'b')[0];
  const steps: SolutionStep[] = [
    ...first.steps,
    { ...retinted(sectionPolygonStep(alphaPolygon, labels.alpha, first.section.coincidesWithFace), 'a'), title: 'Вершины первого сечения' },
    { ...second.cutting.step, cues: [betaCue] },
    { ...retinted(sectionPolygonStep(betaPolygon, labels.beta, second.section.coincidesWithFace), 'b'), id: 'beta-section-polygon', title: 'Вершины второго сечения' },
    parallelPlanesStep(alpha, beta, first.cutting.normal, second.cutting.normal, alphaCue, betaCue,
      pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta).filter((cue) => cue.kind === 'polygon')),
  ];

  return {
    ok: true,
    solution: {
      question: getTaskSpec('construct-parallel-sections').title,
      steps,
      ...constructedPair(labels.alpha, labels.beta),
      cues: [alphaCue, betaCue, ...pairCues(alphaPolygon, labels.alpha, betaPolygon, labels.beta), ...first.context.cues, ...second.context.cues],
      warnings: [...first.context.warnings, ...second.context.warnings],
    },
  };
}

/** Match the renderer's primitive to the exact intersection dimension. */
function polyhedronSectionCues(section: SectionResult, color: 'result' | 'aux', all?: Pt[]): Cue[] {
  if (section.kind === 'polygon') return [{ kind: 'polygon', points: section.polygon, color }];
  const points = section.kind === 'point' ? [section.point] : section.endpoints;
  const labels = sectionLabels(points, all);
  return [
    ...(section.kind === 'segment' ? [{ kind: 'segment' as const, from: section.endpoints[0], to: section.endpoints[1], color }] : []),
    ...points.map((at, index): Cue => ({ kind: 'point', at, label: labels[index].display, color })),
  ];
}

/**
 * Sections of every other body intersected by the same plane.
 *
 * A section task has one answer for its selected target, but the drawing must show the
 * complete geometry. A plane through a cube and its inscribed sphere intersects both.
 * Other intersections therefore use a muted color as context rather than as results.
 */
function otherSections(
  input: SolveInput,
  plane: Plane,
  exceptId: string | null,
): { cues: Cue[]; warnings: string[] } {
  const cues: Cue[] = [];
  const warnings: string[] = [];

  if (exceptId !== null && input.faces && input.faces.length > 0) {
    const outcome = crossSection(input.faces, plane);
    if (outcome.ok) cues.push(...polyhedronSectionCues(outcome.section, 'aux', input.allPoints));
  }

  for (const body of input.bodies ?? []) {
    if (body.id === exceptId) continue;
    const cut = solidSection(body.geometry, plane);
    if (!cut.ok) {
      if (!cut.reason.includes('не пересекает') && !cut.reason.includes('невырожденного сечения нет') && !cut.reason.includes('вырождается')) {
        warnings.push(`Дополнительное сечение «${body.label}» не показано: ${cut.reason}.`);
      }
      continue;
    }
    cues.push(cut.section.kind === 'circle'
      ? {
          kind: 'circle',
          center: cut.section.center,
          normal: cut.section.normal,
          radiusSq: cut.section.radiusSq,
          color: 'aux',
        }
      : { kind: 'polygon', points: cut.section.polygon, color: 'aux' });
  }
  return { cues, warnings };
}

/** Explain exact round-body sections, preferring available geometric premises. */
function solveBodySection(
  input: SolveInput,
  body: { id: string; label: string; geometry: BodyGeometry },
): SolveOutcome {
  const given = planeOfSlot(input, 'plane');
  if (typeof given === 'string') return { ok: false, error: given };
  const plane = given.plane;
  const selected = given.through;
  const planeName = given.name.display;

  const cut = solidSection(body.geometry, plane);
  if (!cut.ok) return { ok: false, error: `Сечение не построено: ${cut.reason}` };

  const definition = input.scene?.bodies.find(candidate => candidate.id === body.id);
  // A transverse cylinder section uses its radius, independently of the axis length.
  // Axial sections and non-base cone circles also consume the body's height.
  const needsHeight = body.geometry.kind !== 'sphere' && (cut.section.kind === 'polygon'
    || (body.geometry.kind === 'cone' && !vEq(cut.section.center, body.geometry.base)));
  const evidence = input.scene && definition
    ? roundDimensionEvidence(input.scene, definition, body.geometry, { height: needsHeight })
    : null;
  if (evidence?.error) return { ok: false, error: evidence.error };
  // A plane given by parallelism has no three points to read a level or a cross product from:
  // it is stated as the construction it is, and the level premises (three chosen points on
  // generatrices) do not apply to it.
  const parallel = given.form !== 'points';
  const cutting = parallel ? cuttingPlaneStep(given, input.scale, cut.section.kind === 'polygon' ? cut.section.polygon : undefined) : null;
  if (parallel && !cutting) return { ok: false, error: 'Плоскость сечения не определена' };
  const levelPremises = parallel ? null : cylinderLevelSectionPremises(input.scene, body, selected);
  const planeSteps = cutting ? [...coordinateSteps(input, cutting.points), cutting.step] : [...coordinateSteps(input, selected), roundSectionPlaneStep(plane, selected, input.scale)];
  const steps: SolutionStep[] = [...(evidence?.steps ?? []), ...(levelPremises ?? planeSteps)];
  const planeCue: Cue = cutting?.step.cues[0] ?? { kind: 'plane', plane, ...(parallel ? {} : { outline: planeOutline(selected[0], selected[1], selected[2]) }), color: 'a' };

  if (cut.section.kind === 'circle') {
    const { center, normal, radiusSq } = cut.section;
    const radius = rootValue(radiusSq);
    const area = piValue(exactValue(radiusSq));
    const centerName = sectionCenterName(input.allPoints ?? cutting?.points ?? selected, input.scene);
    if (levelPremises) steps.push({
      id: 'body-section-circle', title: 'Сечение — круг',
      lines: [`R = r = ${lengthAnswer(radius)}`],
      note: `${displayName(centerName)} — точка пересечения оси цилиндра с плоскостью сечения. Сечение, параллельное основаниям или совпадающее с основанием, — равный основанию круг с центром в этой точке.`,
      cues: [planeCue, { kind: 'point', at: center, label: displayName(centerName), color: 'result' }],
    });
    else {
      const radiusSteps = roundCircleRadiusSteps(body.geometry, plane, center, centerName, radiusSq, input.scale);
      if (!radiusSteps) return { ok: false, error: 'Положение сечения на оси не выражается точно.' };
      steps.push(...radiusSteps.map((step, index) => index === radiusSteps.length - 1
        ? { ...step, note: `${cut.note} ${step.note ?? ''}`.trim() } : step));
    }
    steps.push({
      id: 'body-section-area',
      title: 'Площадь сечения',
      // The radius is substituted, not merely named: a step that prints the formula and
      // the answer leaves the class no arithmetic to follow.
      lines: [`S = \\pi R^2 = \\pi\\cdot${valueInContextTex(radius.tex, 'power-base')}^2 = ${piValueTex(area)}`],
      note: 'Площадь круга считается по его радиусу; π остаётся в ответе, а не заменяется десятичной дробью.',
      cues: [{ kind: 'circle', center, normal, radiusSq, color: 'result' }],
    });
    const context = otherSections(input, plane, body.id);
    return {
      ok: true,
      solution: {
        // The body is named, not described, and the cutting plane is named beside it:
        // sizes already stand in the statement three lines above (bodyGenitiveName).
        question: `Сечение ${input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label} плоскостью ${planeName}`,
        steps,
        answerTex: `S = ${piAnswer(area)}`,
        cues: [
          planeCue,
          ...context.cues,
          { kind: 'circle', center, normal, radiusSq, color: 'result' },
        ],
        warnings: [...(evidence?.warnings ?? []), ...context.warnings],
      },
    };
  }

  const polygon: V3[] = cut.section.polygon;
  const area = polygonArea(polygon);
  if (body.geometry.kind === 'sphere') return { ok: false, error: 'Сечение шара должно быть кругом.' };
  const far = body.geometry.kind === 'cylinder' ? body.geometry.top : body.geometry.apex;
  steps.push({
    id: 'body-section-polygon',
    title: 'Осевое сечение',
    lines: [`\\vec b=${vecToTex(body.geometry.base)}`, `\\vec f=${vecToTex(far)}`, 'd=2r'],
    note: `Здесь b — радиус-вектор центра нижнего основания, f — ${body.geometry.kind === 'cone' ? 'вершины' : 'центра верхнего основания'}, а d — диаметр основания. Оба конца оси удовлетворяют найденному уравнению α, значит ось лежит в плоскости сечения. ${cut.note} Ось прямого кругового тела перпендикулярна основанию, значит перпендикулярна и его диаметру в этой плоскости.`,
    cues: [planeCue, { kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });
  steps.push({
    id: 'body-section-area',
    title: 'Площадь сечения',
    lines: roundAxialAreaLines(body.geometry, area.tex),
    note: body.geometry.kind === 'cylinder'
      ? 'Осевое сечение — прямоугольник со сторонами 2r и h: диаметр основания и образующая цилиндра. Его площадь равна произведению этих сторон.'
      : 'Осевое сечение — равнобедренный треугольник с основанием 2r. Ось конуса перпендикулярна диаметру основания и является высотой этого треугольника, равной h. Применяем формулу половины произведения основания и высоты.',
    cues: [{ kind: 'polygon', points: polygon, color: 'result', filled: true }],
  });
  const context = otherSections(input, plane, body.id);
  return {
    ok: true,
    solution: {
      // Same heading shape as the circular branch above: body first, cutting plane second.
      question: `Сечение ${input.scene && definition ? bodyGenitiveName(input.scene, definition) : body.label} плоскостью ${planeName}`,
      steps,
      answerTex: `S = ${lengthAnswer(area)}`,
      cues: [
        planeCue,
        ...context.cues,
        { kind: 'polygon', points: polygon, color: 'result', filled: true },
      ],
      warnings: [...(evidence?.warnings ?? []), ...context.warnings],
    },
  };
}
