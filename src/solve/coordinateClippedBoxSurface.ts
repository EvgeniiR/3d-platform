import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, rootValue, vecToTex, valueInContextTex } from '../math/format';
import { RAD_ONE, radCmp, radEq, radIsZero, radMul, radMulRat, radSign, radSub, radSum } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vDot, vEq, vLenSq, vSub } from '../math/vec3';
import type { PolyhedronMeasures } from '../model/polyhedronMeasures';
import { clippedRectangleCompletion, coordinateFaceArea, vectorRatio } from './coordinateFaceArea';
import type { CoordinateOperations } from './coordinateOperations';
import { freshPointName, sumOfPieces, vectorTex } from './helpers';
import { vectorLine } from './planeSteps';
import type { Cue, Pt, SolutionStep } from './types';

const PAIRS = [
  [0, 1],
  [0, 2],
  [1, 2],
] as const;
const BASIS_BITS = [1, 2, 4] as const;

function sameCorners(one: readonly V3[], other: readonly V3[]): boolean {
  return one.length === other.length && one.every((point) => other.some((corner) => vEq(point, corner)));
}

/** Recover all six rectangular carriers and the three strict edge cuts from the actual hull. */
function restoredBox(faces: PolyhedronMeasures['faces'], points: readonly Pt[], displayCycle: (face: readonly V3[]) => readonly V3[]) {
  const clipped = faces.filter(({ polygon }) => polygon.length === 5);
  const intact = faces.filter(({ polygon }) => polygon.length === 4);
  const cuts = faces.filter(({ polygon }) => polygon.length === 3);
  if (faces.length !== 7 || clipped.length !== 3 || intact.length !== 3 || cuts.length !== 1) return null;
  const pointAt = (position: V3) => points.find((point) => vEq(point.position, position));
  const completion = clipped.map(({ polygon, area }) => {
    const corners = polygon.map(pointAt);
    return corners.every((point) => point !== undefined) ? clippedRectangleCompletion(corners, area) : null;
  });
  if (!completion.every((item) => item !== null)) return null;
  const origin = completion[0].missing;
  if (!completion.every(({ missing }) => vEq(missing, origin))) return null;
  const adjacent = completion
    .flatMap(({ corners }) => corners.slice(1))
    .filter((point, i, all) => all.findIndex((other) => vEq(point.position, other.position)) === i);
  if (adjacent.length !== 3 || pointAt(origin)) return null;
  const basis = adjacent.map(({ position }) => vSub(position, origin));
  if (basis.some((direction) => radIsZero(vLenSq(direction))) || !PAIRS.every(([a, b]) => radIsZero(vDot(basis[a], basis[b])))) return null;
  const grid = Array.from({ length: 8 }, (_, mask) =>
    basis.reduce((position, direction, i) => (mask & BASIS_BITS[i] ? vAdd(position, direction) : position), origin),
  );
  const boxFaces = BASIS_BITS.flatMap((bit) => [0, bit].map((value) => grid.filter((_, mask) => (mask & bit) === value)));
  const restoredFaces = [
    ...intact.map(({ polygon }) => polygon),
    ...completion.map(({ corners, missing }) => [...corners.map(({ position }) => position), missing]),
  ];
  if (!boxFaces.every((face) => restoredFaces.filter((candidate) => sameCorners(face, candidate)).length === 1)) return null;

  const cutFace = cuts[0];
  const cut = displayCycle(cutFace.polygon).map(pointAt);
  if (!cut.every((point) => point !== undefined)) return null;
  const edgeCuts = basis.flatMap((edge) => {
    const found = cut
      .map((point) => ({ point, share: vectorRatio(vSub(point.position, origin), edge) }))
      .find(({ share }) => share && radSign(share) > 0 && radCmp(share, RAD_ONE) < 0);
    return found?.share ? [{ ...found, share: found.share }] : [];
  });
  if (edgeCuts.length !== 3 || new Set(edgeCuts.map(({ point }) => point.id)).size !== 3) return null;
  const combinations = [3, 5, 6, 7].map((mask) => ({ mask, point: pointAt(grid[mask]) }));
  if (!combinations.every((item) => item.point !== undefined)) return null;
  return { origin, adjacent, basis, combinations, edgeCuts, cut, cutFace, seed: completion[0].corners };
}

/** Subtract the three right triangles from the verified original box, then add the cut face. */
export function clippedBoxSurfaceSteps(
  measures: PolyhedronMeasures,
  points: readonly Pt[],
  reservedNames: readonly Pt[],
  operations: CoordinateOperations,
  displayCycle: (face: readonly V3[]) => readonly V3[],
  finalCues: Cue[],
  stepId: (id: string) => string,
): SolutionStep[] | null {
  const box = restoredBox(measures.faces, points, displayCycle);
  if (!box) return null;
  const { origin, adjacent, basis, combinations, edgeCuts, cut, cutFace, seed } = box;
  const squares = basis.map(vLenSq);
  const edges = squares.map(rootValue);
  const lengths = edges.map(({ exact }) => exact);
  const fullAreas = PAIRS.map(([a, b]) => rootValue(radMul(squares[a], squares[b])).exact);
  const legs = edgeCuts.map(({ point }) => vLenSq(vSub(point.position, origin)));
  const removedAreas = PAIRS.map(([a, b]) => rootValue(radMulRat(radMul(legs[a], legs[b]), rat(1n, 4n))));
  const removedExact = removedAreas.map(({ exact }) => exact);
  const keptExact = measures.faces.filter((face) => face !== cutFace).map(({ area }) => area.exact);
  if (
    !lengths.every((length) => length !== null) ||
    !fullAreas.every((area) => area !== null) ||
    !removedExact.every((area) => area !== null) ||
    !keptExact.every((area) => area !== null)
  )
    return null;
  const fullArea = radMulRat(radSum(...fullAreas), rat(2n));
  const removedArea = radSum(...removedExact);
  if (!radEq(radSum(...keptExact), radSub(fullArea, removedArea))) return null;

  const restoredName = freshPointName(reservedNames, ['O', 'Q', 'T', 'X']);
  const corner: Pt = { id: 'coordinate-clipped-box-corner', name: restoredName, position: origin };
  const tex = (point: Pt) => escapeName(point.name);
  const display = (point: Pt) => displayName(point.name);
  const segment = (a: Pt, b: Pt) => tex(a) + tex(b);
  const reference = (point: Pt) => `\\mathbf r_{${tex(point)}}`;
  const toward = (point: Pt) => vectorTex(corner, point);
  const rays = adjacent.map(toward);
  const cornerCue: Cue = { kind: 'point', at: origin, label: display(corner), color: 'b' };
  const edgeCue = (point: Pt, color: 'a' | 'b', dashed = false): Cue => ({
    kind: 'segment',
    from: origin,
    to: point.position,
    label: display(corner) + display(point),
    color,
    dashed,
  });
  const boxCues = [cornerCue, ...adjacent.map((point) => edgeCue(point, 'a', true))];
  const restoredRectangle = [corner, seed[1], seed[0], seed[2]];
  const rectangleLabel = restoredRectangle.map(display).join('');
  const cutName = cut.map(tex).join('');
  const cutLabel = cut.map(display).join('');
  const cutCue: Cue = { kind: 'polygon', points: [...cutFace.polygon], label: cutLabel, color: 'result' };
  const removedCues: Cue[] = [
    ...edgeCuts.map(({ point }) => edgeCue(point, 'b', true)),
    ...PAIRS.map(([a, b]): Cue => {
      const points = [corner, edgeCuts[a].point, edgeCuts[b].point];
      return { kind: 'polygon', points: points.map(({ position }) => position), label: points.map(display).join(''), color: 'aux' };
    }),
  ];
  const cutAreaName = `S_{${cutName}}`;
  const cutId = 'polyhedron-cut-box-face';
  const cutArea = coordinateFaceArea(
    cut.map((point) => operations.point(point.position, display(point))),
    cutAreaName,
    cutFace.area,
    operations,
    stepId(cutId),
  );
  if (!cutArea) return null;
  const plane = ['\\xi', '\\eta', '\\zeta'].map((variable, i) => `\\dfrac{${variable}}{${radToTex(edgeCuts[i].share)}}`).join('+');
  const fullName = 'S_0';
  const removedName = 'S_1';
  const cube = squares.every((square) => radEq(square, squares[0]));
  const numericEdges = lengths.map((length) => valueInContextTex(length, 'factor'));
  const formula = (sides: readonly string[]) =>
    cube
      ? `6\\cdot ${valueInContextTex(sides[0], 'power-base')}^2`
      : `2\\left(${PAIRS.map(([a, b]) => `${sides[a]}\\cdot ${sides[b]}`).join('+')}\\right)`;
  const legLabels = edgeCuts.map(({ point }) => segment(corner, point));
  const legValues = legs.map((squared) => valueInContextTex(rootValue(squared), 'factor'));
  const triangles = PAIRS.map(([a, b]) => `S_{${tex(corner)}${tex(edgeCuts[a].point)}${tex(edgeCuts[b].point)}}`);
  return [
    {
      id: 'polyhedron-restore-box',
      title: tr('Восстанавливаем срезанную вершину'),
      lines: [
        `${reference(corner)}=${reference(seed[1])}+${reference(seed[2])}-${reference(seed[0])}=${vecToTex(origin)}`,
        ...adjacent.map((point, i) => vectorLine(corner, point, basis[i])),
        ...PAIRS.map(([a, b]) => `${rays[a]}\\cdot ${rays[b]}=0`),
      ],
      note: tr(
        'Достраиваем прямоугольник {{0}}, находя его четвёртую вершину {{1}}. Три восстановленных ребра из {{1}} попарно перпендикулярны.',
        [rectangleLabel, display(corner)],
      ),
      cues: [
        ...boxCues,
        { kind: 'polygon', points: restoredRectangle.map(({ position }) => position), label: rectangleLabel, color: 'aux' },
      ],
      defines: display(corner),
    },
    {
      id: 'polyhedron-verify-box-cut',
      title: tr('Параллелепипед и его срез'),
      lines: [
        ...combinations.map(({ mask, point }) => `${toward(point!)}=${rays.filter((_, i) => mask & BASIS_BITS[i]).join('+')}`),
        ...edgeCuts.map(({ point, share }, i) => `${toward(point)}=${radToTex(share)}${rays[i]}`),
        `${plane}=1`,
      ],
      note: tr(
        'Первые равенства проверяют вершины параллелепипеда. Координаты ξ, η, ζ — доли вдоль трёх рёбер из {{0}}. У каждой вершины, кроме {{0}}, хотя бы одна доля равна 1, а отсечки меньше 1. Поэтому левая часть уравнения больше 1, и плоскость срезает только угол при {{0}}.',
        [display(corner)],
      ),
      cues: [...boxCues, cutCue, ...edgeCuts.map(({ point }) => edgeCue(point, 'b'))],
    },
    {
      id: 'polyhedron-removed-box-area',
      title: tr('Площадь до среза и три удалённых треугольника'),
      lines: [
        `${fullName}=${formula(adjacent.map((point) => segment(corner, point)))}`,
        `${fullName}=${formula(numericEdges)}=${radToTex(fullArea)}`,
        ...PAIRS.map(
          ([a, b], i) =>
            `${triangles[i]}=\\dfrac{${legLabels[a]}\\cdot ${legLabels[b]}}2=\\dfrac{${legValues[a]}\\cdot ${legValues[b]}}2=${removedAreas[i].tex}`,
        ),
        ...sumOfPieces(removedName, removedAreas, radToTex(removedArea)),
      ],
      note: tr(
        'S₀ — площадь полной поверхности до среза. Каждая удалённая часть — прямоугольный треугольник на двух отрезках из {{0}}. Их площади дают S₁.',
        [display(corner)],
      ),
      cues: [...boxCues, ...removedCues],
    },
    {
      id: cutId,
      title: tr('Площадь новой грани {{0}}', [cutLabel]),
      lines: cutArea.lines,
      note: cutArea.note,
      cues: [cutCue, ...cutArea.cues],
    },
    {
      id: 'polyhedron-surface',
      title: tr('Площадь полной поверхности'),
      lines: [
        `S=${fullName}-${removedName}+${cutAreaName}`,
        `S=${radToTex(fullArea)}-${valueInContextTex(removedArea, 'subtrahend')}+${cutFace.area.tex}=${measures.surface.tex}`,
      ],
      note: tr('Из площади исходной поверхности вычитаем три удалённых треугольника и прибавляем площадь новой грани.'),
      cues: finalCues,
    },
  ];
}
