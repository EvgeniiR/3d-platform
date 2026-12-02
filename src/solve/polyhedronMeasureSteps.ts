import { CoordinateOperations } from './coordinateOperations';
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
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { faceRefsForDisplay } from '../model/sceneNames';
import { radAbs, radEq, radIsZero, radMul, radMulRat, radSquare } from '../math/rad';
import {
  displayName,
  exactValue,
  lengthAnswer,
  radToTex,
  rootSumValue,
  rootValue,
  valueInContextTex,
  vecToTex,
  type RootSumTerm,
  type RootValue,
} from '../math/format';
import { rat } from '../math/rational';
import { type V3, vAdd, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import {
  abbreviatedLabel,
  abbreviatedName,
  areaFromVectorLines,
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
import { coordinateSymbols } from './dimensions';
import { squareFrustumMeasureSteps } from './squareFrustumMeasure';

import type { Cue, CueColor, Pt, SolutionStep, SolveOutcome, SolveInput } from './types';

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
      ? tr(
          'Используем уже найденные векторные произведения с учётом порядка сомножителей. Длина их согласованной суммы равна удвоенной площади грани.',
        )
      : note;
  const faces = input.faces ?? [];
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
      lines.push(...coordinateCrossLines(cross, piece));
    }
    if (corners.length > 3) lines.push(...sumLines(vector, pieces, null), `${vector}=${vecToTex(polygonAreaVector(cycle))}`);
    return lines;
  };
  const surfaceCues = polyhedronFaceCues(faces, 'result');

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
              question: tr('Площадь полной поверхности многогранника{{0}}', [figureName ? ` ${figureName}` : '']),
              steps,
              answerTex: `S = ${lengthAnswer(measures.surface)}`,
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
  const noteBaseArea =
    solid?.cycle.length === 3
      ? triangleArea()
      : tr(
          'Разбиваем основание на треугольники с общей вершиной и складываем векторные произведения их сторон: длина суммы — удвоенная площадь основания. Площадь равна половине этой длины.',
        );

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
    const derivation = areaFromVectorLines('u', areaName, vector);
    const structural = structuralPolygonAreaVectorLines(cycle.map(labelAt), cycle, '\\vec{u}');
    const cues: Cue[] = [
      ...baseCue('a'),
      ...cycle.map((corner): Cue => ({ kind: 'point', at: corner, label: labelAt(corner).display, color: 'aux' })),
    ];
    const vectorLines = areaVectorLines('\\vec{u}', baseFace!, 'polyhedron-base-area');
    const split = !!structural || physicalRows([...vectorLines, ...derivation.lines.slice(1)]) > 9;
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
        lines: split ? vectorLines : [...vectorLines, ...derivation.lines.slice(1)],
        note: structural?.note ?? areaNote('polyhedron-base-area', noteBaseArea),
        cues,
      },
    ];
    if (split)
      steps.push({
        id: 'polyhedron-base-area-value',
        title: tr('Площадь основания {{0}}', [baseLabel]),
        lines: derivation.lines.slice(1),
        note: tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.'),
        cues,
      });
    return { area: derivation.area, steps };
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
          const foot = footOnPlane(far, { point: first, normal: vector });
          const heightCues: Cue[] = foot ? [{ kind: 'segment', from: far, to: foot, color: 'result', label: 'h', dashed: true }] : [];
          return [
            {
              id: 'polyhedron-base-area',
              title: tr('Площадь основания {{0}}', [baseLabel]),
              lines: [
                `${areaName}=\\dfrac{${labelAt(origin.position).tex}${labelAt(x.position).tex}\\cdot ${labelAt(origin.position).tex}${labelAt(y.position).tex}}{2}`,
                `${areaName}=\\dfrac{${factorTex(a)}\\cdot ${factorTex(b)}}{2}=${radToTex(area)}`,
              ],
              note: tr('Угол при вершине {{0}} прямой, поэтому площадь основания равна половине произведения длин катетов.', [
                displayName(origin.name),
              ]),
              cues: [
                ...baseCue('a'),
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
            note: tr('Высота призмы h дана в условии. Объём равен произведению площади основания на h.'),
            cues: surfaceCues,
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
    const axes = (['x', 'y', 'z'] as const).filter((axis) => !radIsZero(vector[axis]));
    const lengthU = rootValue(vLenSq(vector));
    const height = axes.length === 1 ? exactValue(radAbs(vSub(far, first)[axes[0]])) : divideByRoot(radAbs(numerator), lengthU);
    const heightTex = height.tex;
    const symbol = coordinateSymbols(input.scale)[['x', 'y', 'z'].indexOf(axes[0] ?? 'z')];
    const foot = footOnPlane(far, { point: first, normal: vector });
    const heightCues: Cue[] = [...baseCue('a'), { kind: 'point', at: far, label: labelAt(far).display, color: 'b' }];
    if (foot)
      heightCues.push(
        { kind: 'segment', from: far, to: foot, color: 'result', label: 'h', dashed: true },
        { kind: 'point', at: foot, color: 'result' },
      );
    const heightStep: SolutionStep =
      axes.length === 1
        ? {
            id: 'polyhedron-height',
            title: lifted === 'prism' ? tr('Высота призмы') : tr('Высота пирамиды'),
            lines: [
              `h=\\left|${symbol}_{${end}}-${symbol}_{${start}}\\right|=\\left|${radToTex(far[axes[0]])}-${radToTex(first[axes[0]])}\\right|=${heightTex}`,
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
    return [...coordinateSteps(input, [...ring, farPoint]), ...areaSteps, heightStep, volumeStep];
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
    if (!solid || !rightPrism) return null;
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
    const lateral = rootSumValue(termsOf(heightLength.lengthSquared));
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
    const total = 2 * area.approx + lateral.approx;
    if (Math.abs(total - measures.surface.approx) > 1e-9 * (1 + Math.abs(total))) return null;
    const { steps: areaSteps } = baseAreaStep();
    const lateralStep: SolutionStep = {
      id: 'polyhedron-lateral-surface',
      title: tr('Площадь боковой поверхности'),
      lines: [
        ...sideLines,
        ...sumOfPieces(
          'P',
          sides.map((side) => rootValue(side.square)),
          perimeter.tex,
        ),
        ...heightLength.lines,
        `P\\cdot H=${valueInContextTex(perimeter, 'factor')}\\cdot ${valueInContextTex(heightLength.value, 'factor')}=${lateral.tex}`,
      ],
      note: tr(
        'Боковые рёбра перпендикулярны основанию, поэтому боковые грани — прямоугольники высоты H, равной боковому ребру. Их площади в сумме дают периметр основания P, умноженный на H.',
      ),
      cues: [
        ...baseCue('aux'),
        ...sides.map((side): Cue => ({ kind: 'segment', from: side.from, to: side.to, color: 'a' })),
        { kind: 'segment', from: first, to: far, color: 'b', label: 'H' },
      ],
    };
    const totalStep: SolutionStep = {
      id: 'polyhedron-surface',
      title: tr('Площадь полной поверхности'),
      lines: [`S=2S_{${baseName}}+P\\cdot H`, ...sumOfPieces('S', [area, area, lateral], measures.surface.tex)],
      note: tr('Площадь полной поверхности призмы равна удвоенной площади основания плюс площадь боковой поверхности.'),
      cues: surfaceCues,
    };
    return [...coordinateSteps(input, [...ring, farPoint]), ...areaSteps, lateralStep, totalStep];
  };

  /** Every face once, with the faces known to be equal to it; the sum collects them into multiples. */
  const facesSurface = (): SolutionStep[] => {
    const groups: { faces: (typeof measures.faces)[number][]; reason: string | null }[] = [];
    for (const face of [...measures.faces].sort((one, other) => byFigureOrder(one.polygon, other.polygon))) {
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
    const steps: SolutionStep[] = coordinateSteps(input, points);
    groups.forEach((group, index) => {
      const names = group.faces.map((face) => `S_{${faceName(face.polygon)}}`);
      const symbol = groups.length > 1 ? `u_{${index + 1}}` : 'u';
      const first = group.faces[0];
      const derivation = areaFromVectorLines(symbol, names[0], polygonAreaVector(displayCycle(first.polygon)));
      const owner = index === 0 ? 'polyhedron-face-areas' : `polyhedron-face-areas-${index + 1}`;
      const vectorLines = areaVectorLines(`\\vec{${symbol}}`, first.polygon, owner);
      const structural = structuralPresentations.get(owner);
      const cues = measuredFaceCues([{ name: faceLabel(first.polygon), faces: group.faces.map((face) => face.polygon) }]);
      const closing = [
        ...derivation.lines.slice(1),
        ...(names.length > 1
          ? [`${names.length > 2 ? `${names[0]} = \\ldots ` : `${names[0]} `}= ${names.at(-1)} = ${first.area.tex}`]
          : []),
      ];
      const split = !!structural || physicalRows([...vectorLines, ...closing]) > 9;
      if (split)
        steps.push({
          id: owner,
          title: tr('Векторная площадь грани {{0}}', [faceLabel(first.polygon)]),
          lines: vectorLines,
          note: structural?.note ?? areaNote(owner, triangleArea()),
          cues,
        });
      steps.push({
        id: split ? `${owner}-value` : owner,
        title: tr('Площадь грани {{0}}', [faceLabel(first.polygon)]),
        lines: [...(split ? [] : vectorLines), ...closing],
        note:
          (split
            ? tr('Вектор u имеет длину, равную удвоенной площади. Вычисляем его длину и делим на два.')
            : areaNote(
                owner,
                displayCycle(first.polygon).length === 3
                  ? triangleArea()
                  : tr(
                      'Разбиваем грань на треугольники с общей вершиной и складываем векторные произведения их сторон: длина суммы — удвоенная площадь грани. Площадь равна половине этой длины.',
                    ),
              )) + (group.reason ? ` ${group.reason}` : ''),
        cues,
      });
    });
    steps.push({
      id: 'polyhedron-surface',
      title: tr('Площадь полной поверхности'),
      lines: sumOfPieces(
        'S',
        measures.faces.map((face) => face.area),
        measures.surface.tex,
      ),
      note: tr(
        'Площадь полной поверхности многогранника равна сумме площадей всех его граней; площади равных граней записаны с множителем.',
      ),
      cues: surfaceCues,
    });
    return steps;
  };

  const frustum = squareFrustumMeasureSteps(input, requested, faces, positions, measures, faceName);
  if (frustum) return answer(frustum);
  if (requested === 'surface') return answer(rightPrismSurface() ?? facesSurface());
  const routed = liftedVolume();
  if (routed) return answer(routed);
  const steps: SolutionStep[] = coordinateSteps(input, points);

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
    ...measuredFaceCues(
      pyramidGroups.map((group) => ({
        name: `${apex.display}${faceLabel(group.pieces[0].face.polygon)}`,
        faces: group.pieces.map((piece) => piece.face.polygon),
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
  pyramidGroups.forEach((group, index) => {
    const names = group.pieces.map((piece) => `V_{${apex.tex}${faceName(piece.face.polygon)}}`);
    const piece = group.pieces[0];
    const vector = `\\vec{u_{${index + 1}}}`;
    const corner = displayCycle(piece.face.polygon)[0];
    const toCorner = `\\overrightarrow{${apex.tex}${labelAt(corner).tex}}`;
    steps.push({
      id: `polyhedron-pyramid-vector-${index + 1}`,
      title: tr('Векторное произведение для грани {{0}}', [faceLabel(piece.face.polygon)]),
      lines: areaVectorLines(vector, piece.face.polygon, `polyhedron-pyramid-vector-${index + 1}`),
      note: areaNote(
        `polyhedron-pyramid-vector-${index + 1}`,
        displayCycle(piece.face.polygon).length === 3
          ? tr(
              'Векторное произведение двух сторон треугольника перпендикулярно его плоскости, а по длине равно удвоенной площади треугольника.',
            )
          : tr(
              'Разбиваем грань на треугольники с общей вершиной. Складываем векторные произведения их сторон в порядке обхода: они направлены одинаково, и длина суммы равна удвоенной площади грани.',
            ),
      ),
      cues: measuredFaceCues([{ name: faceLabel(piece.face.polygon), faces: group.pieces.map((piece) => piece.face.polygon) }]),
    });
    steps.push({
      id: `polyhedron-pyramid-${index + 1}`,
      title: tr('Объём пирамиды {{0}}', [`${apex.display}${faceLabel(piece.face.polygon)}`]),
      lines: [
        `${names[0]}=\\dfrac16\\left|${vector}\\cdot${toCorner}\\right|`,
        `${names[0]}=${quotientSubstitutionTex([{ tex: radToTex(radAbs(piece.sixTimesVolume)) }], ['6'])}=${radToTex(piece.volume)}`,
        // The other pyramids of the group are computed the same way, each with the modulus of its own mixed product.
        ...group.pieces
          .slice(1)
          .map(
            (other, at) =>
              `${names[at + 1]}=${quotientSubstitutionTex([{ tex: radToTex(radAbs(other.sixTimesVolume)) }], ['6'])}=${radToTex(other.volume)}`,
          ),
      ],
      note:
        group.pieces.length > 1
          ? tr(
              'Длина вектора u равна удвоенной площади грани. Скалярное произведение с вектором к вершине умножает её на высоту, поэтому шестая часть модуля даёт объём. Остальные пирамиды группы считаются так же — по своим векторам.',
            )
          : tr(
              'Длина вектора u равна удвоенной площади грани. Скалярное произведение с вектором к вершине умножает её на высоту, поэтому шестая часть модуля даёт объём.',
            ),
      cues: [
        { kind: 'point', at: measures.apex, label: apex.display, color: 'b' },
        ...measuredFaceCues([
          { name: `${apex.display}${faceLabel(piece.face.polygon)}`, faces: group.pieces.map((piece) => piece.face.polygon) },
        ]),
        ...group.pieces
          .flatMap((piece) => piece.face.polygon)
          .map((corner) => ({ kind: 'segment' as const, from: measures.apex, to: corner, color: 'aux' as const })),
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
    note: tr('Складываем объёмы пирамид разбиения; объёмы равных пирамид записаны с множителем.'),
    cues: surfaceCues,
  });
  return answer(steps);
}
