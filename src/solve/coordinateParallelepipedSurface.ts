import { tr } from '../i18n/messages';
import { displayName, escapeName, radToTex, vecToTex } from '../math/format';
import { radEq, radIsZero } from '../math/rad';
import { vAdd, vCross, vEq, vLenSq, vSub, vTriple } from '../math/vec3';
import type { PolyhedronMeasures } from '../model/polyhedronMeasures';
import { coordinateSteps } from './constructedPoints';
import { lengthDerivation, sumOfPieces, vectorTex } from './helpers';
import type { Cue, Pt, SolutionStep, SolveInput } from './types';

const tex = (point: Pt) => escapeName(point.name);
const title = (points: readonly Pt[]) => points.map(({ name }) => displayName(name)).join('');
const arrow = (from: Pt, to: Pt): Cue => ({
  kind: 'vector',
  from: from.position,
  to: to.position,
  label: title([from, to]),
  color: 'result',
});

/** Three generating edges account for all eight vertices and both faces in each area pair. */
export function coordinateParallelepipedSurface(
  input: SolveInput,
  base: readonly Pt[],
  top: readonly Pt[],
  measures: PolyhedronMeasures,
): SolutionStep[] | null {
  if (base.length !== 4 || top.length !== 4 || measures.faces.length !== 6) return null;
  const [a, b, c, d] = base;
  const [a1, b1, c1, d1] = top;
  const far = [b, d, a1];
  const [u, v, w] = far.map(({ position }) => vSub(position, a.position));
  const mixedProduct = vTriple(u, v, w);
  if (radIsZero(mixedProduct)) return null;
  const labels = ['u', 'v', 'w'];
  const sums = [
    { point: c, offset: vAdd(u, v), terms: ['u', 'v'] },
    { point: b1, offset: vAdd(u, w), terms: ['u', 'w'] },
    { point: d1, offset: vAdd(v, w), terms: ['v', 'w'] },
    { point: c1, offset: vAdd(vAdd(u, v), w), terms: labels },
  ];
  if (sums.some(({ point, offset }) => !vEq(point.position, vAdd(a.position, offset)))) return null;

  // The binary sums show exactly which translation takes a face to its opposite.
  const pairs = [
    { first: [a, b, c, d], second: [a1, b1, c1, d1], generators: [0, 1], shift: 2 },
    { first: [a, b, b1, a1], second: [d, c, c1, d1], generators: [0, 2], shift: 1 },
    { first: [a, d, d1, a1], second: [b, c, c1, b1], generators: [1, 2], shift: 0 },
  ];
  const faceAt = (corners: readonly Pt[]) =>
    measures.faces.find(
      ({ polygon }) => polygon.length === 4 && polygon.every((vertex) => corners.some(({ position }) => vEq(position, vertex))),
    );
  const checked = pairs.map(({ first, second, generators: [i, j], shift }) => {
    const firstFace = faceAt(first);
    const secondFace = faceAt(second);
    const basis = [u, v, w];
    const normal = vCross(basis[i], basis[j]);
    const square = vLenSq(normal);
    return firstFace && secondFace && radEq(square, firstFace.area.underRoot) && radEq(square, secondFace.area.underRoot)
      ? { first, second, i, j, shift, normal }
      : null;
  });
  if (!checked.every((pair) => pair !== null)) return null;

  const vector = (a: string) => `\\vec{${a}}`;
  const face = (points: readonly Pt[], color: 'a' | 'b'): Cue => ({
    kind: 'polygon',
    points: points.map(({ position }) => position),
    label: title(points),
    color,
  });
  const areaName = (points: readonly Pt[]) => `S_{${points.map(tex).join('')}}`;
  const offsets = sums.map(({ point, terms }) => `${tex(point)}=${tex(a)}+${terms.map(vector).join('+')}`);
  const axes = [u, v, w];
  const steps: SolutionStep[] = [
    ...coordinateSteps(input, [a, ...far, ...sums.map(({ point }) => point)]),
    {
      id: 'polyhedron-parallelepiped-edges',
      title: tr('Параллелепипед на трёх векторах'),
      lines: [
        ...far.map((point, index) => `${vector(labels[index])}=${vectorTex(a, point)}=${vecToTex(axes[index])}`),
        offsets.slice(0, 2).join(',\\quad '),
        offsets.slice(2).join(',\\quad '),
        `\\vec u\\cdot(\\vec v\\times\\vec w)=${radToTex(mixedProduct)}\\ne0`,
      ],
      note: tr(
        'Три ребра из {{0}} линейно независимы. Восемь вершин получаются, если прибавлять или не прибавлять каждый из трёх векторов. Фиксируя один из трёх коэффициентов равным 0 или 1, получаем две противоположные грани.',
        [displayName(a.name)],
      ),
      cues: far.map((point) => arrow(a, point)),
    },
  ];
  checked.forEach((pair, index) => {
    const { first, second, i, j, shift, normal } = pair;
    const normalName = `\\vec{n}_{${index + 1}}`;
    const determinant = [axes[i], axes[j]].map(({ x, y, z }) => [x, y, z].map(radToTex).join('&')).join('\\\\');
    const norm = lengthDerivation(normalName, normal, true);
    steps.push({
      id: `polyhedron-parallelepiped-area-${index + 1}`,
      title: tr('Площади граней {{0}} и {{1}}', [title(first), title(second)]),
      lines: [
        `${normalName}=${vector(labels[i])}\\times${vector(labels[j])}`,
        `${normalName}=\\begin{vmatrix}\\vec i&\\vec j&\\vec k\\\\${determinant}\\end{vmatrix}=${vecToTex(normal)}`,
        norm.lines[0],
        `${areaName(first)}=${areaName(second)}=\\left|${normalName}\\right|=${norm.value.tex}`,
      ],
      note: tr(
        'Длина векторного произведения равна площади параллелограмма на этих рёбрах. Перенос на вектор {{0}} совмещает противоположные грани, поэтому их площади равны.',
        [labels[shift]],
      ),
      cues: [face(first, 'a'), face(second, 'b'), arrow(a, far[i]), arrow(a, far[j])],
    });
  });
  return [
    ...steps,
    {
      id: 'polyhedron-surface',
      title: tr('Площадь полной поверхности'),
      lines: sumOfPieces(
        'S',
        measures.faces.map(({ area }) => area),
        measures.surface.tex,
      ),
      note: tr('Складываем площади трёх пар противоположных граней.'),
      cues: checked.flatMap(({ first, second }) => [face(first, 'a'), face(second, 'b')]),
    },
  ];
}
