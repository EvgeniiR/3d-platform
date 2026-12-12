import { boundarySymbol, pyramidSymbol } from './templates/symbolFigures';
import { classifyPolygon } from '../geometry/polygonKind';
import { tr } from '../i18n/messages';
import { displayName, exactValue, radToTex, rootValue, valueInContextTex } from '../math/format';
import { radAdd, radDiv, radEq, radMul, radMulRat, radSign, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { type V3, vAdd, vCentroid, vCross, vEq, vLenSq, vMid, vParallel, vScale, vSub } from '../math/vec3';
import type { PolyhedronMeasures } from '../model/polyhedronMeasures';
import { factorTex, sumOfPieces } from './helpers';
import type { Cue, SolutionStep, SolveInput } from './types';

const HALF = rat(1n, 2n);
const THIRD = rat(1n, 3n);

/** Verify a right square frustum and its corresponding corners in the actual hull. */
function squareFrustum(faces: readonly V3[][], vertices: readonly V3[]) {
  if (faces.length !== 6 || vertices.length !== 8 || faces.some((face) => face.length !== 4)) return null;
  const squares = faces.filter((face) => classifyPolygon(face).code === 'square');
  if (squares.length !== 2 || squares[0].some((vertex) => squares[1].some((other) => vEq(vertex, other)))) return null;
  const sideSquared = (face: V3[]) => vLenSq(vSub(face[1], face[0]));
  const [base, top] = radSign(radSub(sideSquared(squares[0]), sideSquared(squares[1]))) > 0 ? squares : [...squares].reverse();
  const a = radSqrt(sideSquared(base)),
    b = radSqrt(sideSquared(top));
  if (!a || !b || radSign(radSub(a, b)) <= 0) return null;
  const k = radDiv(b, a);
  if (!k) return null;
  const lower = vCentroid(base),
    upper = vCentroid(top),
    axis = vSub(upper, lower);
  const normal = vCross(vSub(base[1], base[0]), vSub(base[2], base[0]));
  if (!vParallel(axis, normal) || radSign(vLenSq(axis)) <= 0) return null;
  const corresponding = base.map((point) => vAdd(upper, vScale(vSub(point, lower), k)));
  if (!corresponding.every((point) => top.some((vertex) => vEq(vertex, point)))) return null;
  const sides = base.map((corner, index) => {
    const next = (index + 1) % base.length;
    const side = [corner, base[next], corresponding[next], corresponding[index]];
    return faces.find((face) => side.every((point) => face.some((vertex) => vEq(vertex, point))));
  });
  if (!sides.every((face) => face !== undefined)) return null;
  const height = radSqrt(vLenSq(axis));
  return height && { base, top, lower, upper, a, b, k, height, sides, corresponding };
}

export function squareFrustumMeasureSteps(
  input: SolveInput,
  requested: 'volume' | 'surface',
  faces: readonly V3[][],
  positions: readonly V3[],
  measures: PolyhedronMeasures,
  faceName: (face: readonly V3[]) => string,
): SolutionStep[] | null {
  const frustum = squareFrustum(faces, positions);
  if (!frustum) return null;
  const { base, top, a, b, k, height, sides, corresponding, lower, upper } = frustum;
  const baseArea = vLenSq(vSub(base[1], base[0])),
    topArea = vLenSq(vSub(top[1], top[0]));
  const firstArea = `S_{${faceName(base)}}`,
    secondArea = `S_{${faceName(top)}}`;
  const areaLabel = (index: number, named: string) => (requested === 'surface' ? `S_${index}=${named}` : named);
  const baseCues: Cue[] = [
    { kind: 'polygon', points: base, color: 'a' },
    { kind: 'polygon', points: top, color: 'b' },
  ];
  const axisCue: Cue = { kind: 'segment', from: lower, to: upper, color: 'aux', label: 'h' };
  const bases = [base, top].map((face, i) => boundarySymbol(`S${i + 1}`, [face]));
  const baseStep: SolutionStep = {
    id: 'polyhedron-frustum-bases',
    title: tr('Площади квадратных оснований'),
    lines: [
      `s_1=${radToTex(a)},\\quad s_2=${radToTex(b)},\\quad h=${radToTex(height)}`,
      `${areaLabel(1, firstArea)}=s_1^2=${factorTex(a)}^2=${radToTex(baseArea)}`,
      `${areaLabel(2, secondArea)}=s_2^2=${factorTex(b)}^2=${radToTex(topArea)}`,
    ],
    note: tr(
      'Ось через центры перпендикулярна плоскостям обоих квадратов, а их соответствующие стороны параллельны. Обозначим сторону большего квадрата через s₁, сторону меньшего через s₂, а расстояние между основаниями через h.',
    ),
    cues: [...baseCues, axisCue],
    symbolFigures: bases,
  };

  if (requested === 'volume') {
    const extension = radDiv(a, radSub(a, b));
    if (!extension) return null;
    const wholeHeight = radMul(height, extension),
      cutHeight = radSub(wholeHeight, height);
    const whole = radMulRat(radMul(baseArea, wholeHeight), THIRD);
    const cut = radMulRat(radMul(topArea, cutHeight), THIRD);
    if (!radEq(radSub(whole, cut), measures.volume)) return null;
    const apex = vAdd(lower, vScale(vSub(upper, lower), extension));
    if (!corresponding.every((point, index) => vParallel(vSub(apex, point), vSub(point, base[index])))) return null;
    const heightCues: Cue[] = [
      { kind: 'segment', from: lower, to: apex, color: 'a', label: 'H' },
      { kind: 'segment', from: upper, to: apex, color: 'b', label: 'H − h' },
    ];
    const occupied = new Set([...(input.allPoints ?? []), ...(input.scene?.points ?? [])].map((point) => displayName(point.name)));
    let apexName = 'P';
    for (let index = 1; occupied.has(apexName); index += 1) apexName = displayName(`P${index}`);
    return [
      baseStep,
      {
        id: 'polyhedron-frustum-apex',
        title: tr('Высоты двух пирамид'),
        lines: [
          `\\dfrac{H-h}{H}=\\dfrac{s_2}{s_1}=\\dfrac{${radToTex(b)}}{${radToTex(a)}}=${radToTex(k)}`,
          `H=\\dfrac{h}{1-\\frac{s_2}{s_1}}=${radToTex(wholeHeight)},\\qquad H-h=${radToTex(cutHeight)}`,
        ],
        note: tr(
          'Продлим боковые рёбра до общей вершины {{0}}. Обозначим высоту большей пирамиды через H. Высота меньшей равна H − h. По подобию пирамид с параллельными основаниями отношение высот равно отношению соответствующих сторон оснований.',
          [apexName],
        ),
        definedPoints: [apexName],
        cues: [
          ...baseCues,
          axisCue,
          ...heightCues,
          { kind: 'point', at: apex, label: apexName, color: 'result' },
          ...corresponding.map((point): Cue => ({ kind: 'segment', from: point, to: apex, color: 'aux' })),
        ],
      },
      {
        id: 'polyhedron-frustum-volume',
        title: tr('Объём усечённой пирамиды'),
        lines: [
          `V_1=\\dfrac{1}{3}${firstArea}H=\\dfrac{${factorTex(baseArea)}\\cdot${factorTex(wholeHeight)}}{3}=${radToTex(whole)}`,
          `V_2=\\dfrac{1}{3}${secondArea}(H-h)=\\dfrac{${factorTex(topArea)}\\cdot${factorTex(cutHeight)}}{3}=${radToTex(cut)}`,
          `V=V_1-V_2=${radToTex(whole)}-${factorTex(cut)}=${radToTex(measures.volume)}`,
        ],
        note: tr('Вычислим V₁ и V₂ для большей и меньшей пирамид с общей вершиной. Их разность даёт объём усечённой пирамиды.'),
        cues: [...baseCues, ...heightCues, ...sides.map((face): Cue => ({ kind: 'polygon', points: face, color: 'result' }))],
        symbolFigures: [base, top].map((face, i) => pyramidSymbol(i + 1, face, apex)),
      },
    ];
  }

  const lowerMid = vMid(base[0], base[1]),
    upperMid = vMid(corresponding[0], corresponding[1]);
  const projection = vSub(upperMid, vSub(upper, lower));
  const halfGap = radMulRat(radSub(a, b), HALF);
  const slantSq = radAdd(vLenSq(vSub(upper, lower)), vLenSq(vSub(lowerMid, projection)));
  const slant = rootValue(slantSq);
  const mean = radMulRat(radAdd(a, b), HALF);
  const sideArea = rootValue(radMul(radMul(mean, mean), slantSq));
  if (!sides.every((face) => measures.faces.some((entry) => entry.polygon === face && radEq(entry.area.underRoot, sideArea.underRoot))))
    return null;
  const sideName = `S_{${faceName(sides[0])}}`;
  const sumOfBases = radAdd(baseArea, topArea);
  const surfaceSum = `S=\\left(${radToTex(baseArea)}+${radToTex(topArea)}\\right)+4\\cdot${valueInContextTex(sideArea, 'factor')}=${measures.surface.tex}`;
  const totalRows =
    surfaceSum.length <= 72 ? [surfaceSum] : sumOfPieces('S', [exactValue(sumOfBases), ...sides.map(() => sideArea)], measures.surface.tex);
  return [
    baseStep,
    {
      id: 'polyhedron-frustum-slant',
      title: tr('Высота боковой трапеции'),
      lines: [
        `d=\\dfrac{s_1-s_2}{2}=\\dfrac{${radToTex(a)}-${factorTex(b)}}{2}=${radToTex(halfGap)}`,
        `l^2=h^2+d^2=${factorTex(height)}^2+${factorTex(halfGap)}^2=${radToTex(slantSq)},\\quad l=${slant.tex}`,
      ],
      note: tr(
        'Плоскость через ось и середины параллельных сторон перпендикулярна этим сторонам. Она делит боковую грань на зеркальные половины, поэтому трапеция равнобедренная, а отрезок между серединами — её высота l. В этой плоскости катеты равны h и разности апофем оснований d.',
      ),
      cues: [
        { kind: 'polygon', points: sides[0], color: 'a' },
        { kind: 'segment', from: lowerMid, to: upperMid, color: 'result', label: 'l' },
        { kind: 'segment', from: projection, to: upperMid, color: 'b', label: 'h' },
        { kind: 'segment', from: lowerMid, to: projection, color: 'aux', label: 'd' },
        { kind: 'angle', at: projection, toward1: lowerMid, toward2: upperMid, color: 'aux' },
      ],
    },
    {
      id: 'polyhedron-frustum-side',
      title: tr('Площадь боковой трапеции'),
      lines: [
        `${sideName}=\\dfrac{s_1+s_2}{2}l`,
        `${sideName}=\\dfrac{${radToTex(a)}+${radToTex(b)}}{2}\\cdot${slant.tex}=${sideArea.tex}`,
      ],
      note: tr(
        'Площадь трапеции равна произведению полусуммы её оснований на высоту. Поворот на 90° вокруг оси совмещает соседние боковые грани, поэтому все четыре имеют эту площадь.',
      ),
      cues: sides.map((face): Cue => ({ kind: 'polygon', points: face, color: 'result' })),
    },
    {
      id: 'polyhedron-frustum-surface',
      title: tr('Площадь полной поверхности'),
      lines: [`S=S_1+S_2+4\\cdot ${sideName}`, ...totalRows],
      note: tr('К сумме S₁ + S₂ площадей оснований прибавим площади четырёх равных боковых граней.'),
      cues: [...baseCues, ...sides.map((face): Cue => ({ kind: 'polygon', points: face, color: 'result' }))],
      symbolFigures: bases,
    },
  ];
}
