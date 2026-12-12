import { CoordinateOperations } from './coordinateOperations';
import { coordinateBipyramidVolume, coordinateBoxFaceCentreVolume, coordinatePolygonBipyramidVolume } from './coordinateBipyramidVolume';
import { coordinatePrismDivisionVolume } from './coordinatePrismDivisionVolume';
import { coordinateRoundTetrahedron } from './coordinateRoundTetrahedron';
import { coordinateRoundVolume } from './coordinateRoundVolume';
import { coordinateParallelepipedSurface } from './coordinateParallelepipedSurface';
import { coordinateTetrahedronDivisionSurface } from './coordinateTetrahedronDivisionSurface';
import { midpointOctahedronProof } from './midpointPolyhedron';
import { tr } from '../i18n/messages';
/**
 * Volume and total surface area of the figure itself, by the coordinate-vector method.
 *
 * Both are read off `measuresOfPolyhedron`, the same exact core the «Фигура» card writes its
 * numbers from, so the panel and the class see one computation. What this module adds is the
 * argument, and the argument follows the figure: a prism or a pyramid is measured the way a
 * prism or a pyramid is (base area and height; base and lateral surface), and only a polyhedron
 * without such structure is cut into pyramids on its faces.
 */

import { classifyPolyhedron } from '../geometry/polyhedronKind';
import { footOnPlane, polygonAreaVector } from '../geometry/section';
import { boundarySymbol } from './templates/symbolFigures';
import { measuresOfPolyhedron, polyhedronSurfaceTerms } from '../model/polyhedronMeasures';
import { figureFollowsTemplate } from '../model/sceneTemplate';
import { faceRefsForDisplay } from '../model/sceneNames';
import { radAbs, radEq, radIsZero, radMul, radMulRat, radNeg, radSqrtRat, radSquare } from '../math/rad';
import {
  displayName,
  exactValue,
  lengthAnswer,
  linearFormTex,
  radToTex,
  rootSumValue,
  rootValue,
  toSmallestIntegers,
  valueInContextTex,
  vecToTex,
  type RootSumTerm,
  type RootValue,
} from '../math/format';
import { rat } from '../math/rational';
import { type V3, vAdd, vDot, vEq, vLenSq, vParallel, vSub } from '../math/vec3';
import {
  abbreviatedLabel,
  abbreviatedName,
  areaFromVectorLines,
  coordsTex,
  structuralPolygonAreaVectorLines,
  coordinateCrossLines,
  divideByRoot,
  dotSubstitutionLines,
  factorTex,
  lengthDerivation,
  quotientSubstitutionTex,
  sumLines,
  sumOfPieces,
  vectorTex,
} from './helpers';
import { coordinateSteps } from './constructedPoints';
import { templateCoordinateSteps } from './templateCoordinates';
import { polyhedronVertices } from './polyhedronKind';
import { namedPlane } from './planeNames';
import { designatedMeasureBases, lateralMeasureRefusal } from './solidMeasureOptions';
import { FIGURE_TARGET } from './types';
import { coordinateSymbols } from './dimensions';
import { squareFrustumMeasureSteps } from './squareFrustumMeasure';
import { coordinateFaceArea } from './coordinateFaceArea';
import { supportingPlaneInequality } from './planeSteps';
import { clippedBoxSurfaceSteps } from './coordinateClippedBoxSurface';

import type { Cue, CueColor, Pt, SolutionStep, SolveOutcome, SolveInput } from './types';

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
  return groups.flatMap((group, index) =>
    group.faces.map((face, at): Cue => ({
      kind: 'polygon',
      points: [...face],
      color: index % 2 === 0 ? 'a' : 'b',
      ...(at === 0 ? { label: group.name } : {}),
    })),
  );
}

/**
 * Volume and total surface area of the figure itself.
 *
 * Both are read off `measuresOfPolyhedron`, the same exact core the «Фигура» card writes
 * its numbers from, so the panel and the class see one computation. What the solver adds
 * is the argument: which faces, which tetrahedra, and the sum.
 */
export function solvePolyhedronMeasure(
  input: SolveInput,
  requested: 'volume' | 'surface',
  operations = new CoordinateOperations(input),
  suffix = '',
  sourcePoints?: readonly Pt[] | null,
): SolveOutcome {
  operations.assertSource(input);
  const stepId = (id: string) => `${id}${suffix}`;
  const physicalRows = (lines: readonly string[]) => lines.reduce((sum, line) => sum + 1 + (line.match(/\\\\/g)?.length ?? 0), 0);
  const areaNote = (id: string, note: string) =>
    operations.reusesAt(stepId(id))
      ? tr('Используем уже найденные векторные произведения с учётом порядка сомножителей.') + ' ' + note
      : note;
  const faces = input.faces ?? [];
  const directHull = !!input.scene && (!input.scene.template || !figureFollowsTemplate(input.scene));
  const deriveHull = !!input.scene && (sourcePoints !== undefined || directHull);
  const axes = ['x', 'y', 'z'] as const;
  const measurePoints = sourcePoints ?? input.allPoints;
  const order = polyhedronVertices(faces, measurePoints);
  const measures = faces.length === 0 ? null : measuresOfPolyhedron(faces, order.positions[0]);
  if (!measures) {
    // A scene of round bodies alone has no polyhedron to measure, and «операция доступна
    // только для многогранника» would be an odd thing to say with a cone on screen: the
    // field is what needs filling in, and the refusal says so.
    const hasFigure = input.scene?.points.some((point) => point.role === 'vertex') ?? true;
    if (!hasFigure && (input.bodies?.length ?? 0) > 0) {
      return { ok: false, error: tr('В сцене нет многогранника — выберите круглое тело в поле задачи') };
    }
    return {
      ok: false,
      error:
        input.surfaceError ?? tr('Для объёма и площади поверхности нужна замкнутая выпуклая фигура — добавьте не меньше четырёх вершин'),
    };
  }

  const { positions, points, labelAt } = order;
  const lateral = requested === 'surface' && input.solidMeasure?.surface === 'lateral';
  const baseFaces: readonly (readonly V3[] | undefined)[] = lateral
    ? designatedMeasureBases(input.scene, input.targets?.['solid-surface-area'] ?? FIGURE_TARGET).map((base) => {
        const corners = base.map((id) => input.allPoints?.find((point) => point.id === id)?.position);
        return faces.find((face) => face.length === base.length && face.every((at) => corners.some((corner) => corner && vEq(corner, at))));
      })
    : [];
  if (lateral && (!baseFaces.length || baseFaces.some((base) => !base))) return { ok: false, error: lateralMeasureRefusal() };
  const measuredFaces = lateral ? measures.faces.filter((face) => !baseFaces.includes(face.polygon)) : measures.faces;
  const measuredArea = lateral ? rootSumValue(polyhedronSurfaceTerms(measuredFaces)) : measures.surface;
  const surfaceSymbol = lateral ? 'S_{\\mathrm{lat}}' : 'S';
  const surfaceTitle = lateral ? tr('Площадь боковой поверхности') : tr('Площадь полной поверхности');
  /*
   * A face is named the way the rest of the platform names it — the canonical traversal
   * `faceRefsForDisplay` chooses — so the face the inspector calls ABCD is not called
   * DCBA in the solution. The hull's contour order is kept only when a corner of the face
   * is not a point of the scene, which that rule has no names for. A face the task itself
   * names (`planeNames`) is written in the order the task gives.
   */
  const displayCycle = (face: readonly V3[]): readonly V3[] => {
    const named = namedPlane(face, input.planeNames);
    if (named) return named.map((point) => point.position);
    const ids = face.map((corner) => input.allPoints?.find((point) => vEq(point.position, corner)));
    if (!input.scene || !ids.every((point) => point !== undefined)) return face;
    const byId = new Map(ids.map((point) => [point.id, point]));
    return faceRefsForDisplay(
      input.scene,
      ids.map((point) => point.id),
    ).map((id) => (byId.get(id) as Pt).position);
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
  const faceRank = (face: readonly V3[]): number[] => displayCycle(face).map((corner) => positions.findIndex((seen) => vEq(seen, corner)));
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
  const named = (measurePoints ?? []).filter(
    (point, index, all) =>
      positions.some((position) => vEq(position, point.position)) &&
      all.findIndex((other) => vEq(other.position, point.position)) === index,
  );
  const figureName = named.length === positions.length ? named.map((point) => displayName(point.name)).join('') : '';
  const fanAreaNote = () =>
    tr(
      'Диагонали из одной вершины делят выпуклый многоугольник на треугольники. При одинаковом порядке обхода векторные произведения сонаправлены, поэтому длина их суммы равна удвоенной площади.',
    );
  const fanDiagonals = (face: readonly V3[], owner: string): Cue[] => {
    if (structuralPresentations.has(owner)) return [];
    const cycle = displayCycle(face);
    return cycle.slice(2, -1).map((to) => ({
      kind: 'segment',
      from: cycle[0],
      to,
      color: 'aux',
      label: `${labelAt(cycle[0]).display}${labelAt(to).display}`,
    }));
  };
  const structuralPresentations = new Map<string, { cues: Cue[]; defines?: string; note: string }>();
  const areaVectorLines = (vector: string, polygon: readonly V3[], owner: string): string[] => {
    const cycle = displayCycle(polygon);
    const corners = cycle.map((position) => operations.point(position, labelAt(position).display));
    const structural = structuralPolygonAreaVectorLines(cycle.map(labelAt), cycle, vector, operations, stepId(owner));
    if (structural) {
      structuralPresentations.set(owner, structural);
      return structural.lines;
    }
    const lines: string[] = [];
    const pieces: string[] = [];
    const constantAxis = directHull ? axes.findIndex((axis) => cycle.every((point) => radEq(point[axis], cycle[0][axis]))) : -1;
    for (let i = 1; i + 1 < corners.length; i += 1) {
      const cross = operations.cross([corners[0], corners[i]], [corners[0], corners[i + 1]], stepId(owner));
      const piece =
        corners.length === 3
          ? vector
          : `\\vec{w}_{${corners
              .slice(0, 1)
              .concat(corners.slice(i, i + 2))
              .map((p) => labelAt(p.position).tex)
              .join('')}}`;
      pieces.push(piece);
      if (constantAxis < 0 || !cross.use.establishes) {
        lines.push(...coordinateCrossLines(cross, piece));
        continue;
      }
      const u = vSub(corners[i].position, corners[0].position);
      const v = vSub(corners[i + 1].position, corners[0].position);
      const a = axes[(constantAxis + 1) % 3];
      const b = axes[(constantAxis + 2) % 3];
      const determinant = `${factorTex(u[a])}\\cdot ${factorTex(v[b])}-${factorTex(u[b])}\\cdot ${factorTex(v[a])}`;
      const components = axes.map((_, index) => (index === constantAxis ? determinant : '0'));
      const { symbol } = cross.operation;
      lines.push(
        `${symbol}=${vectorTex(corners[0], corners[i])}\\times${vectorTex(corners[0], corners[i + 1])}`,
        `${symbol}=\\left(${components.join(';\\ ')}\\right)=${vecToTex(cross.raw)}`,
        ...(symbol === piece ? [] : [`${piece}=${symbol}`]),
      );
    }
    if (corners.length > 3) lines.push(...sumLines(vector, pieces, null), `${vector}=${vecToTex(polygonAreaVector(cycle))}`);
    return lines;
  };
  const areaValue = (symbol: string, areaName: string, vector: V3) => {
    const derivation = areaFromVectorLines(symbol, areaName, vector);
    const components = axes.filter((axis) => !radIsZero(vector[axis]));
    if (!directHull || components.length !== 1) return { area: derivation.area, lines: derivation.lines.slice(1) };
    const component = vector[components[0]];
    const norm = radToTex(radAbs(component));
    return {
      area: derivation.area,
      lines: [
        `\\left|\\vec{${symbol}}\\right|=\\left|${radToTex(component)}\\right|=${norm}`,
        `${areaName}=\\dfrac{${norm}}{2}=${derivation.area.tex}`,
      ],
    };
  };
  const surfaceCues: Cue[] = measuredFaces.map(({ polygon: face }) => ({
    kind: 'polygon',
    points: [...face],
    color: 'result',
    ...(requested === 'surface' && directHull && faces.length <= 8 ? { label: faceLabel(face) } : {}),
  }));

  const answer = (rawSteps: SolutionStep[]): SolveOutcome => {
    const steps = rawSteps.map((step) => {
      const structural = structuralPresentations.get(step.id);
      const presented = structural
        ? { ...step, cues: [...step.cues, ...structural.cues], ...(structural.defines ? { defines: structural.defines } : {}) }
        : step;
      return presented.id.startsWith('polyhedron-') ? { ...presented, id: stepId(presented.id) } : presented;
    });
    return {
      ok: true,
      solution:
        requested === 'surface'
          ? {
              coordinateOperations: operations.evidence(),
              question: tr(lateral ? 'Площадь боковой поверхности многогранника{{0}}' : 'Площадь полной поверхности многогранника{{0}}', [
                figureName ? ` ${figureName}` : '',
              ]),
              steps,
              answerTex: `${surfaceSymbol} = ${lengthAnswer(measuredArea)}`,
              cues: surfaceCues,
              warnings: [],
            }
          : {
              coordinateOperations: operations.evidence(),
              question: tr('Объём многогранника{{0}}', [figureName ? ` ${figureName}` : '']),
              steps,
              answerTex: `V = ${lengthAnswer(exactValue(measures.volume))}`,
              cues: surfaceCues,
              warnings: [],
            },
    };
  };

  /*
   * What the exact classifier says the figure is: a prism over `base` with the ring `top` above
   * it, a pyramid on `base` with an `apex`, or neither. Only an exact reading is used, so the
   * formulas below hold for the figure on the board and nothing is assumed from its name.
   */
  const indexed = faces.map((face) => face.map((corner) => positions.findIndex((seen) => vEq(seen, corner))));
  const kind = classifyPolyhedron(positions, indexed);
  // A tetrahedron is a pyramid on any of its faces: the face opposite the last vertex is taken.
  const tetrahedron = kind.apex === null && kind.top.length === 0 && positions.length === 4 && faces.length === 4;
  const apexIndex = kind.apex ?? (tetrahedron ? positions.length - 1 : null);
  const lifted = kind.top.length > 0 ? ('prism' as const) : apexIndex !== null ? ('pyramid' as const) : null;
  const ringFace = (ring: readonly number[]) =>
    faces.find(
      (face) => face.length === ring.length && face.every((corner) => ring.includes(positions.findIndex((seen) => vEq(seen, corner)))),
    );
  // Of a prism's two bases the one the task names is the base the argument is written for.
  const swapBases =
    kind.top.length > 0 &&
    !!input.planeNames &&
    namedPlane(ringFace(kind.top) ?? [], input.planeNames) !== null &&
    namedPlane(ringFace(kind.base) ?? [], input.planeNames) === null;
  const baseRing = swapBases ? kind.top : kind.base;
  const farRing = swapBases ? kind.base : kind.top;
  const baseFace =
    baseRing.length > 0
      ? ringFace(baseRing)
      : tetrahedron
        ? faces.find((face) => !face.some((corner) => vEq(corner, positions[apexIndex!])))
        : undefined;

  /** The base read round in the figure's own order, the corner the height starts from and the far corner above it. */
  const solid = (() => {
    if (!lifted || !baseFace) return null;
    const cycle = [...displayCycle(baseFace)];
    const firstIndex = positions.findIndex((seen) => vEq(seen, cycle[0]));
    const farIndex = lifted === 'pyramid' ? apexIndex : farRing[baseRing.indexOf(firstIndex)];
    if (farIndex === null || farIndex === undefined || farIndex < 0) return null;
    const ring = cycle.map((corner) => points[positions.findIndex((seen) => vEq(seen, corner))]);
    const vector = polygonAreaVector(cycle);
    if (radIsZero(vLenSq(vector))) return null;
    return { cycle, ring, first: cycle[0], far: positions[farIndex], farPoint: points[farIndex], vector };
  })();
  const baseName = baseFace ? faceName(baseFace) : '';
  const baseLabel = baseFace ? faceLabel(baseFace) : '';
  const baseCue = (color: CueColor): Cue[] => (baseFace ? [{ kind: 'polygon', points: [...baseFace], color, label: baseLabel }] : []);
  // A triangle is not cut into triangles: its one cross product is the whole argument.
  const triangleArea = () => tr('Площадь треугольника равна половине длины векторного произведения векторов двух его сторон.');
  const noteBaseArea = solid?.cycle.length === 3 ? triangleArea() : fanAreaNote();

  /** The base area step shared by the volume and the surface of a prism or a pyramid. */
  const baseAreaStep = (): { steps: SolutionStep[]; area: RootValue } => {
    const { cycle, vector } = solid!;
    const areaName = `S_{${baseName}}`;
    const corners = displayCycle(cycle).map((position) => operations.point(position, labelAt(position).display));
    const established = sourcePoints === null ? undefined : operations.knownArea(corners);
    if (established) {
      const area = rootValue(operations.measureArea(corners, vector, stepId('polyhedron-base-area'), areaName).squared);
      return {
        area,
        steps: [
          {
            id: 'polyhedron-base-area',
            title: tr('Площадь основания {{0}}', [baseLabel]),
            lines: [`${areaName}=${established.symbol === areaName ? '' : established.symbol + '='}${area.tex}`],
            note: tr('Площадь этого многоугольника уже найдена выше; используем её.'),
            cues: [...baseCue('a'), ...cycle.map((at): Cue => ({ kind: 'point', at, label: labelAt(at).display, color: 'aux' }))],
          },
        ],
      };
    }
    const derivation = areaValue('u', areaName, vector);
    const structural = structuralPolygonAreaVectorLines(cycle.map(labelAt), cycle, '\\vec{u}');
    const cues: Cue[] = [
      ...baseCue('a'),
      ...cycle.map((corner): Cue => ({ kind: 'point', at: corner, label: labelAt(corner).display, color: 'aux' })),
    ];
    const vectorLines = areaVectorLines('\\vec{u}', baseFace!, 'polyhedron-base-area');
    const split = (!!structural && !directHull) || physicalRows([...vectorLines, ...derivation.lines]) > 9;
    if (sourcePoints !== null) {
      const measured = operations.measureArea(
        corners,
        vector,
        stepId(split ? 'polyhedron-base-area-value' : 'polyhedron-base-area'),
        areaName,
      );
      if (!radEq(measured.squared, radMulRat(vLenSq(vector), rat(1n, 4n)))) throw Error('Coordinate base-area scalar mismatch');
    }
    const steps: SolutionStep[] = [
      {
        id: 'polyhedron-base-area',
        title: split ? tr('Векторная площадь основания {{0}}', [baseLabel]) : tr('Площадь основания {{0}}', [baseLabel]),
        lines: split ? vectorLines : [...vectorLines, ...derivation.lines],
        note: structural?.note ?? areaNote('polyhedron-base-area', noteBaseArea),
        cues: [...cues, ...fanDiagonals(baseFace!, 'polyhedron-base-area')],
      },
    ];
    if (split)
      steps.push({
        id: 'polyhedron-base-area-value',
        title: tr('Площадь основания {{0}}', [baseLabel]),
        lines: derivation.lines,
        note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
        cues,
      });
    return { area: derivation.area, steps };
  };

  const explicitlyGiven = (points: readonly Pt[]) =>
    points.every((point) => input.scene?.points.some(({ id, def }) => id === point.id && def.kind === 'coords'));

  // In a scene given by coordinates, establish the prism from the entire matched base pair.
  const prismTranslation = (): { vertices: Pt[]; steps: SolutionStep[] } | undefined => {
    if (!deriveHull || lifted !== 'prism' || !solid) return undefined;
    const opposite = ringFace(farRing)!;
    const pairs = solid.ring.map((corner) => {
      const at = positions.findIndex((point) => vEq(point, corner.position));
      return [corner, points[farRing[baseRing.indexOf(at)]]] as const;
    });
    const shift = vSub(pairs[0][1].position, pairs[0][0].position);
    const rawNormal = solid.vector;
    const end = vDot(rawNormal, opposite[0]);
    const start = vDot(rawNormal, solid.first);
    const lowerPlane = toSmallestIntegers([rawNormal.x, rawNormal.y, rawNormal.z, radNeg(start)]);
    const upperPlane = toSmallestIntegers([rawNormal.x, rawNormal.y, rawNormal.z, radNeg(end)]);
    const vars = coordinateSymbols(input.scale);
    const planeRow =
      lowerPlane && upperPlane
        ? linearFormTex(lowerPlane[0], lowerPlane[1], lowerPlane[2], lowerPlane[3], vars) +
          '=0,\\qquad ' +
          linearFormTex(upperPlane[0], upperPlane[1], upperPlane[2], upperPlane[3], vars) +
          '=0'
        : '\\vec n\\cdot\\vec r=' + radToTex(start) + ',\\qquad \\vec n\\cdot\\vec r=' + radToTex(end);
    const planesAreDistinct = !vEq(solid.first, solid.far) && !radEq(start, end);
    const perpendicular = vParallel(shift, rawNormal);
    const chunks = Array.from({ length: Math.ceil(pairs.length / 6) }, (_, index) => pairs.slice(index * 6, (index + 1) * 6));
    return {
      vertices: pairs.map(([, top]) => top),
      steps: chunks.map((group, index) => ({
        id: index === 0 ? 'polyhedron-prism-translation' : `polyhedron-prism-translation-${index + 1}`,
        title: chunks.length === 1 ? tr('Основания призмы') : tr('Параллельный перенос основания, часть {{0}}', [index + 1]),
        lines: [
          ...group.map(([from, to]) => `${vectorTex(from, to)}=${vecToTex(shift)}`),
          ...(index === chunks.length - 1 && planesAreDistinct && requested === 'surface'
            ? [...(lowerPlane && upperPlane ? [] : ['\\vec n=' + vecToTex(rawNormal)]), planeRow]
            : []),
        ],
        note:
          index === chunks.length - 1
            ? requested === 'surface' && planesAreDistinct
              ? perpendicular
                ? tr(
                    'Подстановка координат даёт две разные параллельные плоскости. Равные векторы переносят основание {{0}} в {{1}} и параллельны нормали к основаниям. Значит, выпуклая оболочка — прямая призма.',
                    [baseLabel, faceLabel(opposite)],
                  )
                : tr(
                    'Подстановка координат даёт две разные параллельные плоскости. Равные векторы переносят основание {{0}} в {{1}}, поэтому выпуклая оболочка — призма.',
                    [baseLabel, faceLabel(opposite)],
                  )
              : tr(
                  'Все выписанные векторы равны. Один параллельный перенос переводит основание {{0}} в {{1}}, поэтому их выпуклая оболочка — призма.',
                  [baseLabel, faceLabel(opposite)],
                )
            : tr('Вычитаем координаты начала из координат конца, чтобы найти векторы между соответствующими вершинами.'),
        cues: [
          ...baseCue('a'),
          { kind: 'polygon', points: [...opposite], label: faceLabel(opposite), color: 'b' },
          ...group.map(([from, to]): Cue => ({ kind: 'vector', from: from.position, to: to.position, color: 'aux' })),
        ],
      })),
    };
  };

  // ── volume: S·h of a prism, S·h/3 of a pyramid ──
  const liftedVolume = (): SolutionStep[] | null => {
    if (!solid) return null;
    const { first, far, farPoint, vector, ring } = solid;
    if (lifted === 'pyramid' && ring.length === 3) {
      const given = templateCoordinateSteps(input, [...ring, farPoint], 'right-pyramid-volume').rightPyramidMeasure;
      if (given && given.apex.id === farPoint.id && given.base.every(({ id }) => ring.some((point) => point.id === id))) {
        const [origin, x, y] = given.base;
        const [a, b] = given.legs;
        const h = given.height;
        const area = radMulRat(radMul(a, b), rat(1n, 2n));
        if (
          radEq(radSquare(area), radMulRat(vLenSq(vector), rat(1n, 4n))) &&
          radEq(radMulRat(radMul(area, h), rat(1n, 3n)), measures.volume)
        ) {
          const areaName = `S_{${baseName}}`;
          const firstLeg = labelAt(origin.position).tex + labelAt(x.position).tex;
          const secondLeg = labelAt(origin.position).tex + labelAt(y.position).tex;
          const symbols = coordinateSymbols(input.scale);
          const foot = footOnPlane(far, { point: first, normal: vector });
          const heightCues: Cue[] = foot ? [{ kind: 'segment', from: far, to: foot, color: 'result', label: 'h', dashed: true }] : [];
          return [
            {
              id: 'polyhedron-base-area',
              title: tr('Площадь основания {{0}}', [baseLabel]),
              lines: [
                `${coordsTex(x)},\\quad ${coordsTex(y)}`,
                `${areaName}=\\dfrac{${firstLeg}\\cdot ${secondLeg}}{2}=\\dfrac{${factorTex(a)}\\cdot ${factorTex(b)}}{2}=${radToTex(area)}`,
              ],
              note: tr(
                'Начало координат — {{0}}. Оси O{{1}} и O{{2}} направляем вдоль катетов. Их длины читаем по ненулевым координатам. Площадь равна половине произведения катетов.',
                [displayName(origin.name), symbols[0], symbols[1]],
              ),
              cues: [
                ...baseCue('a'),
                { kind: 'coordinate-frame', color: 'aux' },
                { kind: 'vector', from: origin.position, to: x.position, color: 'a' },
                { kind: 'vector', from: origin.position, to: y.position, color: 'b' },
                { kind: 'angle', at: origin.position, toward1: x.position, toward2: y.position, color: 'result' },
                ...given.base.map(({ position, name }): Cue => ({ kind: 'point', at: position, label: displayName(name), color: 'aux' })),
              ],
            },
            {
              id: 'polyhedron-volume',
              title: tr('Объём'),
              lines: [
                `h=${radToTex(h)}`,
                `V=\\dfrac{${areaName}\\cdot h}{3}`,
                `V=\\dfrac{${factorTex(area)}\\cdot ${factorTex(h)}}{3}=${radToTex(measures.volume)}`,
              ],
              note: tr('Высота h дана. Объём пирамиды равен трети произведения площади основания на высоту.'),
              cues: [...baseCue('a'), ...heightCues, { kind: 'point', at: far, label: displayName(farPoint.name), color: 'b' }],
            },
          ];
        }
      }
    }
    if (lifted === 'prism' && ring.length === 4) {
      const frame = templateCoordinateSteps(input, ring, 'trapezoid-volume');
      const trapezoid = frame.trapezoidMeasure;
      if (
        trapezoid &&
        radEq(radSquare(trapezoid.area), radMulRat(vLenSq(vector), rat(1n, 4n))) &&
        radEq(radMul(trapezoid.area, trapezoid.prismHeight), measures.volume)
      ) {
        const [long, short, height] = trapezoid.areaFactors.map(factorTex);
        const [longBase, shortBase] = trapezoid.bases;
        const area = radToTex(trapezoid.area);
        const prismHeight = radToTex(trapezoid.prismHeight);
        const heightLabel = labelAt(first).display + labelAt(far).display;
        return [
          ...frame.steps,
          {
            id: 'polyhedron-base-area',
            title: tr('Площадь основания {{0}}', [baseLabel]),
            lines: [
              `S_{${baseName}}=\\dfrac{${longBase}+${shortBase}}{2}\\cdot k`,
              `S_{${baseName}}=\\dfrac{${long}+${short}}{2}\\cdot ${height}=${area}`,
            ],
            note: tr('Площадь трапеции равна произведению полусуммы оснований на высоту k.'),
            cues: [...baseCue('a'), ...frame.steps[0].cues],
          },
          {
            id: 'polyhedron-volume',
            title: tr('Объём'),
            lines: [
              `h=${prismHeight}`,
              `V=S_{${baseName}}\\cdot h=${factorTex(trapezoid.area)}\\cdot ${factorTex(trapezoid.prismHeight)}=${radToTex(measures.volume)}`,
            ],
            note: tr('Боковое ребро {{0}} показывает высоту призмы h. Объём равен произведению площади основания на h.', [heightLabel]),
            cues: [...surfaceCues, { kind: 'segment', from: first, to: far, label: heightLabel, color: 'result' }],
          },
        ];
      }
    }
    const reach = vSub(far, first);
    const numerator = vDot(vector, reach);
    const divisor = lifted === 'prism' ? 2n : 6n;
    // |u·AA₁|/2 (prism) or /6 (pyramid) is the volume; if it were not, the formula below would not apply.
    if (radIsZero(numerator) || !radEq(measures.volume, radMulRat(radAbs(numerator), rat(1n, divisor)))) return null;
    const { steps: areaSteps, area } = baseAreaStep();
    const start = labelAt(first).tex,
      end = labelAt(far).tex;
    const normalAxes = axes.filter((axis) => !radIsZero(vector[axis]));
    const lengthU = rootValue(vLenSq(vector));
    const height = normalAxes.length === 1 ? exactValue(radAbs(vSub(far, first)[normalAxes[0]])) : divideByRoot(radAbs(numerator), lengthU);
    const heightTex = height.tex;
    const symbol = coordinateSymbols(input.scale)[axes.indexOf(normalAxes[0] ?? 'z')];
    const foot = footOnPlane(far, { point: first, normal: vector });
    const heightCues: Cue[] = [...baseCue('a'), { kind: 'point', at: far, label: labelAt(far).display, color: 'b' }];
    if (foot)
      heightCues.push(
        { kind: 'segment', from: far, to: foot, color: 'result', label: 'h', dashed: true },
        { kind: 'point', at: foot, color: 'result' },
      );
    const heightStep: SolutionStep =
      normalAxes.length === 1
        ? {
            id: 'polyhedron-height',
            title: lifted === 'prism' ? tr('Высота призмы') : tr('Высота пирамиды'),
            lines: [
              `h=\\left|${symbol}_{${end}}-${symbol}_{${start}}\\right|=\\left|${radToTex(far[normalAxes[0]])}-${radToTex(first[normalAxes[0]])}\\right|=${heightTex}`,
            ],
            note:
              lifted === 'prism'
                ? tr(
                    'Основание лежит в плоскости {{0}} = const, противоположное — в параллельной ей плоскости; высота призмы — расстояние между ними, то есть разность координат {{0}}.',
                    [symbol],
                  )
                : tr(
                    'Основание лежит в плоскости {{0}} = const; высота пирамиды — расстояние от вершины до этой плоскости, то есть разность координат {{0}}.',
                    [symbol],
                  ),
            cues: heightCues,
          }
        : {
            id: 'polyhedron-height',
            title: lifted === 'prism' ? tr('Высота призмы') : tr('Высота пирамиды'),
            lines: [
              `h=\\dfrac{\\left|\\vec u\\cdot\\overrightarrow{${start}${end}}\\right|}{\\left|\\vec u\\right|}`,
              ...dotSubstitutionLines(`\\vec u\\cdot\\overrightarrow{${start}${end}}`, vector, reach, numerator),
              `h=${quotientSubstitutionTex([{ tex: radToTex(radAbs(numerator)) }], [lengthU.tex])}=${heightTex}`,
            ],
            note: tr('Вектор u перпендикулярен основанию, поэтому высота — длина проекции вектора {{0}} на u, то есть |u·{{0}}|/|u|.', [
              `${displayName(ring[0].name)}${displayName(farPoint.name)}`,
            ]),
            cues: heightCues,
          };
    const volumeStep: SolutionStep = {
      id: 'polyhedron-volume',
      title: tr('Объём'),
      lines:
        lifted === 'prism'
          ? [
              `V=S_{${baseName}}\\cdot h`,
              `V=${valueInContextTex(area, 'factor')}\\cdot ${valueInContextTex(height, 'factor')}=${radToTex(measures.volume)}`,
            ]
          : [
              `V=\\dfrac{1}{3}S_{${baseName}}\\cdot h`,
              `V=\\dfrac{1}{3}\\cdot ${valueInContextTex(area, 'factor')}\\cdot ${valueInContextTex(height, 'factor')}=${radToTex(measures.volume)}`,
            ],
      note:
        lifted === 'prism'
          ? tr('Объём призмы равен произведению площади основания на высоту.')
          : tr('Объём пирамиды равен трети произведения площади основания на высоту.'),
      cues: surfaceCues,
    };
    const translation = prismTranslation();
    return [
      ...coordinateSteps(input, [...ring, ...(translation?.vertices ?? [farPoint])]),
      ...(translation?.steps ?? []),
      ...areaSteps,
      heightStep,
      volumeStep,
    ];
  };

  // ── surface ──
  /** How two faces are known to have one area, when they are: a translation or a central symmetry maps one to the other. */
  const related = (one: readonly V3[], other: readonly V3[]): 'shift' | 'symmetry' | null => {
    const n = one.length;
    if (other.length !== n) return null;
    for (let k = 0; k < n; k += 1)
      for (const direction of [1, -1]) {
        const at = (i: number) => other[(((k + direction * i) % n) + n) % n];
        const shift = vSub(at(0), one[0]);
        if (one.every((corner, i) => vEq(at(i), vAdd(corner, shift)))) return 'shift';
        const sum = vAdd(at(0), one[0]);
        if (one.every((corner, i) => vEq(at(i), vSub(sum, corner)))) return 'symmetry';
      }
    return null;
  };
  const apexPosition = apexIndex !== null ? positions[apexIndex] : null;
  const touchesApex = (face: readonly V3[]) => apexPosition !== null && face.some((corner) => vEq(corner, apexPosition));
  const regularFaces = kind.code === 'regular-tetrahedron' || kind.code === 'regular-octahedron';
  const regularPyramid = kind.code === 'regular-pyramid' || kind.code === 'regular-triangular-pyramid';
  /** Why two faces share one area, in the figure's own terms; `null` when nothing says they do. */
  const sameArea = (one: readonly V3[], other: readonly V3[]): string | null => {
    if (regularFaces) return tr('Все грани правильного многогранника равны.');
    if (regularPyramid && touchesApex(one) && touchesApex(other)) return tr('Боковые грани правильной пирамиды равны.');
    const rule = related(one, other);
    if (rule === 'shift') return tr('Равные грани получаются параллельным переносом.');
    if (rule === 'symmetry') return tr('Равные грани симметричны относительно центра фигуры.');
    return null;
  };
  const rightPrism =
    lifted === 'prism' &&
    ['cube', 'regular-prism', 'rectangular-parallelepiped', 'right-parallelepiped', 'right-prism'].includes(kind.code);

  /** 2·S_base + P·H: a right prism's lateral faces are rectangles of height H over the sides of the base. */
  const rightPrismSurface = (): SolutionStep[] | null => {
    if (!solid || !rightPrism || (lateral && !baseFaces.includes(baseFace))) return null;
    const { cycle, first, far, farPoint, ring } = solid;
    const sides = cycle.map((corner, index) => {
      const next = cycle[(index + 1) % cycle.length];
      const vector = vSub(next, corner);
      return { name: `${labelAt(corner).tex}${labelAt(next).tex}`, vector, square: vLenSq(vector), from: corner, to: next };
    });
    const reach = vSub(far, first);
    const heightLength = lengthDerivation(`${vectorTex(ring[0], farPoint)}`, reach);
    const area = rootValue(radMulRat(vLenSq(solid.vector), rat(1n, 4n)));
    const groups: { sides: typeof sides }[] = [];
    for (const side of sides) {
      const same = groups.find((group) => radEq(group.sides[0].square, side.square));
      if (same) same.sides.push(side);
      else groups.push({ sides: [side] });
    }
    const termsOf = (scale: typeof heightLength.lengthSquared | null): RootSumTerm[] =>
      groups.map((group) => ({
        coefficient: rat(BigInt(group.sides.length)),
        radicand: scale === null ? group.sides[0].square : radMul(group.sides[0].square, scale),
      }));
    const perimeter = rootSumValue(termsOf(null));
    const lateralArea = rootSumValue(termsOf(heightLength.lengthSquared));
    const sideLines = groups.flatMap((group) => {
      const own = lengthDerivation(`\\overrightarrow{${group.sides[0].name}}`, group.sides[0].vector);
      const value = rootValue(group.sides[0].square);
      const chain =
        group.sides.length > 1
          ? [
              `${group.sides.length > 3 ? `${group.sides[0].name}=\\ldots=${group.sides.at(-1)!.name}` : group.sides.map((side) => side.name).join('=')}=${value.tex}`,
            ]
          : [];
      return [...own.lines, ...chain];
    });
    // The total is checked against the exact core before it is written down.
    const total = 2 * area.approx + lateralArea.approx;
    if (lateral ? lateralArea.tex !== measuredArea.tex : Math.abs(total - measures.surface.approx) > 1e-9 * (1 + Math.abs(total)))
      return null;
    const perimeterFigure = boundarySymbol('P', [cycle], false);
    const lateralStep: SolutionStep = {
      id: 'polyhedron-lateral-surface',
      symbolFigures: [perimeterFigure],
      title: tr('Площадь боковой поверхности'),
      lines: [
        ...sideLines,
        ...sumOfPieces(
          'P',
          sides.map((side) => rootValue(side.square)),
          perimeter.tex,
        ),
        ...heightLength.lines,
        `${lateral ? `${surfaceSymbol}=` : ''}P\\cdot H=${valueInContextTex(perimeter, 'factor')}\\cdot ${valueInContextTex(heightLength.value, 'factor')}=${lateralArea.tex}`,
      ],
      note: tr(
        'Боковые рёбра перпендикулярны основанию, поэтому боковые грани — прямоугольники высоты H, равной боковому ребру. Их площади в сумме дают периметр основания P, умноженный на H.',
      ),
      cues: [
        ...(lateral ? surfaceCues : baseCue('aux')),
        ...sides.map((side): Cue => ({ kind: 'segment', from: side.from, to: side.to, color: 'a' })),
        { kind: 'segment', from: first, to: far, color: 'b', label: 'H' },
      ],
    };
    const totalStep: SolutionStep = {
      id: 'polyhedron-surface',
      symbolFigures: [perimeterFigure],
      title: tr('Площадь полной поверхности'),
      lines: [`S=2S_{${baseName}}+P\\cdot H`, ...sumOfPieces('S', [area, area, lateralArea], measures.surface.tex)],
      note: tr('Площадь полной поверхности призмы равна удвоенной площади основания плюс площадь боковой поверхности.'),
      cues: surfaceCues,
    };
    const translation = prismTranslation();
    return [
      ...(translation && explicitlyGiven([...ring, ...translation.vertices])
        ? []
        : coordinateSteps(input, [...ring, ...(translation?.vertices ?? [farPoint])])),
      ...(translation?.steps ?? []),
      ...(lateral ? [lateralStep] : [...baseAreaStep().steps, lateralStep, totalStep]),
    ];
  };

  const boundarySteps = (): SolutionStep[] => {
    if (!deriveHull) return [];
    const edgeIncidence = new Map<string, number>();
    for (const face of indexed)
      for (const [i, from] of face.entries()) {
        const to = face[(i + 1) % face.length];
        const edge = from < to ? `${from},${to}` : `${to},${from}`;
        edgeIncidence.set(edge, (edgeIncidence.get(edge) ?? 0) + 1);
      }
    if ([...edgeIncidence.values()].some((count) => count !== 2)) return [];

    const rows = [...faces].sort(byFigureOrder).map((face) => {
      const inequality = supportingPlaneInequality(face, positions, coordinateSymbols(input.scale));
      return inequality === null ? null : { face, row: `${faceName(face)}:\\quad ${inequality}` };
    });
    if (rows.some((row) => row === null)) return [];
    const witnessed = rows.filter((row) => row !== null);
    const chunks = Array.from({ length: Math.ceil(witnessed.length / 6) }, (_, index) => witnessed.slice(index * 6, (index + 1) * 6));
    return chunks.map((chunk, index) => ({
      id: index === 0 ? 'polyhedron-supporting-planes' : `polyhedron-supporting-planes-${index + 1}`,
      title: chunks.length === 1 ? tr('Опорные плоскости граней') : tr('Опорные плоскости граней, часть {{0}}', [index + 1]),
      lines: chunk.map(({ row }) => row),
      note:
        index === chunks.length - 1
          ? tr(
              'У вершин каждой грани выполняется равенство, у остальных — строгое неравенство. Каждое ребро принадлежит двум указанным граням, поэтому они замыкают всю поверхность.',
            )
          : tr('Подстановка координат даёт равенство в вершинах указанной грани и строгое неравенство в остальных вершинах.'),
      cues: measuredFaceCues(chunk.map(({ face }) => ({ name: faceLabel(face), faces: [face] }))),
    }));
  };

  /** Every face once, with the faces known to be equal to it; the sum collects them into multiples. */
  const facesSurface = (): SolutionStep[] => {
    const groups: { faces: (typeof measures.faces)[number][]; reason: string | null }[] = [];
    for (const face of [...measuredFaces].sort((one, other) => byFigureOrder(one.polygon, other.polygon))) {
      let placed = false;
      for (const group of groups) {
        const reason = sameArea(group.faces[0].polygon, face.polygon);
        if (reason === null) continue;
        group.faces.push(face);
        group.reason ??= reason;
        placed = true;
        break;
      }
      if (!placed) groups.push({ faces: [face], reason: null });
    }
    const steps: SolutionStep[] = [...coordinateSteps(input, points), ...boundarySteps()];
    groups.forEach((group, index) => {
      const names = group.faces.map((face) => `S_{${faceName(face.polygon)}}`);
      const symbol = groups.length > 1 ? `u_{${index + 1}}` : 'u';
      const first = group.faces[0];
      const owner = index === 0 ? 'polyhedron-face-areas' : `polyhedron-face-areas-${index + 1}`;
      const cues = measuredFaceCues([{ name: faceLabel(first.polygon), faces: group.faces.map((face) => face.polygon) }]);
      const equalAreas =
        names.length > 1 ? [`${names.length > 2 ? `${names[0]} = \\ldots ` : `${names[0]} `}= ${names.at(-1)} = ${first.area.tex}`] : [];
      const reason = group.reason ? ` ${group.reason}` : '';
      const cycle = displayCycle(first.polygon);
      const metric = directHull
        ? coordinateFaceArea(
            cycle.map((position) => operations.point(position, labelAt(position).display)),
            names[0],
            first.area,
            operations,
            stepId(owner),
          )
        : null;
      if (metric) {
        steps.push({
          id: owner,
          title: tr('Площадь грани {{0}}', [faceLabel(first.polygon)]),
          lines: [...metric.lines, ...equalAreas],
          note: areaNote(owner, metric.note) + reason,
          cues: [...cues, ...metric.cues],
        });
        return;
      }
      const derivation = areaValue(symbol, names[0], polygonAreaVector(cycle));
      const vectorLines = areaVectorLines(`\\vec{${symbol}}`, first.polygon, owner);
      const structural = structuralPresentations.get(owner);
      const faceAreaNote = cycle.length === 3 ? triangleArea() : fanAreaNote();
      const closing = [...derivation.lines, ...equalAreas];
      const split = (!!structural && !directHull) || physicalRows([...vectorLines, ...closing]) > 9;
      if (split)
        steps.push({
          id: owner,
          title: tr('Векторная площадь грани {{0}}', [faceLabel(first.polygon)]),
          lines: vectorLines,
          note: structural?.note ?? areaNote(owner, faceAreaNote),
          cues: [...cues, ...fanDiagonals(first.polygon, owner)],
        });
      steps.push({
        id: split ? `${owner}-value` : owner,
        title: tr('Площадь грани {{0}}', [faceLabel(first.polygon)]),
        lines: [...(split ? [] : vectorLines), ...closing],
        note:
          (split
            ? tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.')
            : areaNote(owner, faceAreaNote)) + reason,
        cues: split ? cues : [...cues, ...fanDiagonals(first.polygon, owner)],
      });
    });
    steps.push({
      id: 'polyhedron-surface',
      title: surfaceTitle,
      lines: [
        ...(directHull && faces.length <= 8
          ? sumLines(
              surfaceSymbol,
              groups.flatMap((group) => group.faces.map((face) => `S_{${faceName(face.polygon)}}`)),
              null,
            )
          : []),
        ...sumOfPieces(
          surfaceSymbol,
          measuredFaces.map((face) => face.area),
          measuredArea.tex,
        ),
      ],
      note: lateral
        ? tr('Площадь боковой поверхности равна сумме площадей боковых граней.')
        : tr('Площадь полной поверхности многогранника равна сумме площадей его граней. Приводим подобные слагаемые.'),
      cues: surfaceCues,
    });
    return steps;
  };

  if (lateral) return answer(rightPrismSurface() ?? facesSurface());
  const frustum = squareFrustumMeasureSteps(input, requested, faces, positions, measures, faceName);
  if (frustum) return answer(frustum);
  if (requested === 'surface') {
    const midpoint = sourcePoints && kind.code === 'regular-octahedron' ? midpointOctahedronProof(input, points, faces) : undefined;
    if (midpoint) {
      const side = midpoint.side;
      const area = radMulRat(radMul(radSquare(side), radSqrtRat(rat(3n))), rat(1n, 4n));
      const total = radMulRat(area, rat(8n));
      if (measures.surface.exact && radEq(measures.surface.exact, total)) {
        const representative = midpoint.face.map((point) => point.position);
        const label = faceLabel(representative);
        const areaName = `S_{${faceName(representative)}}`;
        return answer([
          ...midpoint.steps,
          {
            id: 'polyhedron-surface',
            title: tr('Площадь полной поверхности'),
            lines: [
              `${areaName}=\\dfrac{\\sqrt{3}}4\\cdot${valueInContextTex(side, 'power-base')}^2=${radToTex(area)}`,
              `S=8${areaName}=8\\cdot${valueInContextTex(area, 'factor')}=${radToTex(total)}`,
            ],
            note: tr(
              'У октаэдра восемь равносторонних треугольников с одной и той же длиной стороны. Находим площадь грани {{0}} и умножаем на восемь.',
              [label],
            ),
            cues: faces.map((face) => ({
              kind: 'polygon',
              points: [...face],
              label: faceLabel(face),
              color: representative.every((corner) => face.some((point) => vEq(point, corner))) ? 'a' : 'aux',
            })),
          },
        ]);
      }
    }
    const dividedTetrahedron = sourcePoints ? coordinateTetrahedronDivisionSurface(input, points, measures) : null;
    if (dividedTetrahedron) return answer(dividedTetrahedron);
    const parallelepiped =
      kind.code === 'parallelepiped'
        ? coordinateParallelepipedSurface(
            input,
            baseRing.map((index) => points[index]),
            farRing.map((index) => points[index]),
            measures,
          )
        : null;
    if (parallelepiped) return answer(parallelepiped);
    const clipped = directHull
      ? clippedBoxSurfaceSteps(measures, points, input.allPoints ?? points, operations, displayCycle, surfaceCues, stepId)
      : null;
    return answer(clipped ? [...coordinateSteps(input, points), ...clipped] : (rightPrismSurface() ?? facesSurface()));
  }
  const dividedPrism =
    sourcePoints && lifted === 'prism' && kind.base.length === 3 ? coordinatePrismDivisionVolume(input, points, measures.volume) : null;
  if (dividedPrism) return answer(dividedPrism);
  const roundBodies = input.scene?.bodies.length ?? 0;
  // A ratio shares its measurement prelude. Keep the short proof on a single round source.
  if (roundBodies > 0 && (!suffix || roundBodies === 1) && lifted && solid && sourcePoints !== null) {
    const tetra = points.length === 4 ? coordinateRoundTetrahedron(input, points, measures.volume, surfaceCues) : null;
    if (tetra) return answer(tetra);
    // A cube or a tetrahedron may have several equally valid base faces. The circular
    // source decides which one to use without depending on hull or point ordering.
    const baseCandidates = [baseFace!, ...faces.filter((face) => face !== baseFace && face.length === solid.ring.length)];
    const roundShapes = baseCandidates.map((face) => {
      const base = displayCycle(face).map((position) => points[positions.findIndex((corner) => vEq(position, corner))]);
      const opposite = points.filter((point) => !base.includes(point));
      return lifted === 'pyramid' ? { base, apex: opposite[0] } : { base, top: opposite };
    });
    const round = coordinateRoundVolume(input, roundShapes, measures.volume, surfaceCues, operations, stepId);
    if (round) return answer(round);
  }
  const routed = liftedVolume();
  if (routed) return answer(routed);
  const faceCentres = sourcePoints && coordinateBoxFaceCentreVolume(input, points, indexed, measures.volume);
  if (faceCentres) return answer(faceCentres);
  const bipyramid =
    sourcePoints !== null &&
    (directHull || kind.code === 'regular-octahedron') &&
    (coordinateBipyramidVolume(input, points, measures.volume, operations, stepId) ??
      coordinatePolygonBipyramidVolume(input, points, faces, measures.volume));
  if (bipyramid) return answer(bipyramid);
  const steps: SolutionStep[] = [...coordinateSteps(input, points), ...boundarySteps()];

  const apex = labelAt(measures.apex);
  // The figure's own order, the same `byFigureOrder` the face areas above are grouped and
  // chained by — so a hexagonal prism's pyramids are read in the order its faces already are.
  const orderedPyramids = [...measures.pyramids].sort((one, other) => byFigureOrder(one.face.polygon, other.face.polygon));
  // An equal final number does not supply a proof of equal volumes; retain each pyramid's own products.
  const decompositionCues: Cue[] = [
    { kind: 'point', at: measures.apex, label: apex.display, color: 'b' },
    ...measuredFaceCues(
      orderedPyramids.map((piece) => ({
        name: faceLabel(piece.face.polygon),
        faces: [piece.face.polygon],
      })),
    ),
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
  steps.push({
    id: 'polyhedron-pyramids',
    title: tr('Разбиение на пирамиды'),
    // The pieces are named, so the split is a statement the class can check against the faces, not a rule left to the reader.
    lines: [
      'V=\\sum_i V_i,\\qquad V_i=\\dfrac13 S_i h_i',
      ...(orderedPyramids.length <= 6
        ? sumLines(
            'V',
            orderedPyramids.map((piece) => `V_{${apex.tex}${faceName(piece.face.polygon)}}`),
            null,
          )
        : []),
    ],
    note: tr(
      'Берём вершину {{0}}: каждая грань, которой она не принадлежит, даёт с ней пирамиду; вместе эти пирамиды без наложений заполняют выпуклый многогранник.',
      [apex.display],
    ),
    cues: decompositionCues,
  });
  orderedPyramids.forEach((piece, index) => {
    const name = `V_{${apex.tex}${faceName(piece.face.polygon)}}`;
    const owner = `polyhedron-pyramid-vector-${index + 1}`;
    const base = labelAt(displayCycle(piece.face.polygon)[0]);
    const baseCues = measuredFaceCues([{ name: faceLabel(piece.face.polygon), faces: [piece.face.polygon] }]);
    const vector = `\\vec{u_{${index + 1}}}`;
    const corner = displayCycle(piece.face.polygon)[0];
    const toCorner = `\\overrightarrow{${apex.tex}${labelAt(corner).tex}}`;
    steps.push({
      id: owner,
      title: tr('Векторное произведение для грани {{0}}', [faceLabel(piece.face.polygon)]),
      lines: areaVectorLines(vector, piece.face.polygon, owner),
      note: structuralPresentations.get(owner)?.note ?? areaNote(owner, piece.face.polygon.length === 3 ? triangleArea() : fanAreaNote()),
      cues: [...baseCues, ...fanDiagonals(piece.face.polygon, owner)],
    });
    steps.push({
      id: `polyhedron-pyramid-${index + 1}`,
      title: tr('Объём пирамиды {{0}}', [`${apex.display}${faceLabel(piece.face.polygon)}`]),
      lines: [
        `${name}=\\dfrac16\\left|${vector}\\cdot${toCorner}\\right|`,
        `${name}=${quotientSubstitutionTex([{ tex: radToTex(radAbs(piece.sixTimesVolume)) }], ['6'])}=${radToTex(piece.volume)}`,
      ],
      note: tr(
        'Длина вектора u равна удвоенной площади грани. Модуль скалярного произведения с вектором от вершины к грани равен удвоенной площади, умноженной на высоту. Делим на шесть и получаем объём.',
      ),
      cues: [
        { kind: 'point', at: measures.apex, label: apex.display, color: 'b' },
        ...baseCues,
        ...piece.face.polygon.map((position): Cue => ({
          kind: 'segment',
          from: measures.apex,
          to: position,
          color: vEq(position, corner) ? 'b' : 'aux',
          ...(vEq(position, corner) ? { label: apex.display + base.display } : {}),
        })),
      ],
    });
  });
  steps.push({
    id: 'polyhedron-volume',
    title: tr('Объём'),
    lines: sumOfPieces(
      'V',
      orderedPyramids.map((piece) => exactValue(piece.volume)),
      radToTex(measures.volume),
    ),
    note: orderedPyramids.some((piece, index) => orderedPyramids.slice(0, index).some((other) => radEq(piece.volume, other.volume)))
      ? tr('Складываем объёмы пирамид разбиения; равные числовые слагаемые записаны с множителем.')
      : tr('Складываем объёмы пирамид разбиения.'),
    cues: surfaceCues,
  });
  return answer(steps);
}
