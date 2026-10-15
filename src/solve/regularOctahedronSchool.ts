import { tr } from '../i18n/messages';
import { displayName, exactValue, lengthAnswer, radToTex, rootValue, valueInContextTex } from '../math/format';
import { radEq, radFromInt, radMulRat, radSqrt, radSub } from '../math/rad';
import { rat } from '../math/rational';
import { measuresOfPolyhedron } from '../model/polyhedronMeasures';
import { equalPyramidsVolume } from './bipyramidVolume';
import { SchoolProof } from './schoolProof';
import { combineSteps, segmentCue, texPoint, texSegment } from './schoolText';
import { SchoolProofError } from './schoolProofError';

import type { Cue, Solution, SolveInput } from './types';

/** A regular octahedron is two equal square pyramids, by its defining symmetry. */
export function octahedronVolumeSolution(proof: SchoolProof, input: SolveInput): Solution {
  if (proof.templateId !== 'octahedron') throw new SchoolProofError(tr('Для этого разложения нужен правильный октаэдр.'));
  const [a, b, c, d, upper, lower] = proof.vertices;
  const ring = [a, b, c, d];
  const name = ring.map(texPoint).join('');
  const plain = ring.map((point) => displayName(point.name)).join('');
  const edge = proof.length(a, b),
    diagonal = proof.length(a, c);
  const center = proof.divide(a, c, radMulRat(radFromInt(1), rat(1n, 2n)), 'O');
  const area = edge.sq;
  const radiusSq = radMulRat(diagonal.sq, rat(1n, 4n));
  const heightSq = radSub(edge.sq, radiusSq),
    height = radSqrt(heightSq);
  if (!height) throw new SchoolProofError(tr('Высота пирамиды не выражается в поддерживаемых точных числах.'));
  const baseCue: Cue = { kind: 'polygon', points: ring.map((point) => point.position), color: 'a', filled: true };
  const cues: Cue[] = [baseCue, segmentCue(upper, center, 'result'), segmentCue(lower, center, 'result')];
  const decomposition = proof.step(
    tr('Две квадратные пирамиды'),
    [`${proof.figureName() ? `${proof.figureName()}=` : ''}${texPoint(upper)}${name}\\cup ${texPoint(lower)}${name}`],
    tr(
      'Четыре вершины {{0}} правильного октаэдра образуют квадрат. Две остальные вершины лежат по разные стороны его плоскости; октаэдр состоит из двух равных пирамид с этим общим основанием.',
      [plain],
    ),
    [baseCue, ...ring.flatMap((point) => [segmentCue(upper, point, 'b'), segmentCue(lower, point, 'b')])],
  );
  const centerStep = proof.step(
    tr('Центр квадратного сечения'),
    [
      `${texPoint(center)}=${texSegment(a, c)}\\cap ${texSegment(b, d)}`,
      `${texSegment(a, center)}=${texSegment(center, c)},\\quad ${texSegment(b, center)}=${texSegment(center, d)}`,
    ],
    tr('Диагонали квадрата пересекаются и делятся пополам. Их общая середина — центр основания обеих пирамид.'),
    [baseCue, segmentCue(a, c), segmentCue(b, d), { kind: 'point', at: center.position, label: displayName(center.name), color: 'aux' }],
    { defines: center },
  );
  const perpendicular = proof.step(
    tr('Высоты двух пирамид'),
    [
      `${texSegment(upper, a)}=${texSegment(upper, c)},\\quad ${texSegment(upper, b)}=${texSegment(upper, d)}`,
      `${texSegment(upper, center)}\\perp ${texSegment(a, c)},\\quad ${texSegment(upper, center)}\\perp ${texSegment(b, d)}`,
      `${texSegment(upper, center)}\\perp (${name}),\\quad h=${texSegment(upper, center)}=${texSegment(lower, center)}`,
    ],
    tr(
      'Медиана равнобедренного треугольника является высотой. Поэтому отрезок к центру перпендикулярен обеим диагоналям квадрата, а значит, его плоскости. Для второй вершины рассуждение такое же; высоты равны по симметрии.',
    ),
    cues,
  );
  const heightStep = proof.step(
    tr('Длина высоты пирамиды'),
    [
      `${texSegment(a, center)}^2=\\dfrac{${texSegment(a, c)}^2}{4}=${radToTex(radiusSq)}`,
      `h^2=${texSegment(upper, a)}^2-${texSegment(a, center)}^2=${radToTex(edge.sq)}-${valueInContextTex(radiusSq, 'subtrahend')}=${radToTex(heightSq)}`,
      `h=${rootValue(heightSq).tex}`,
    ],
    tr(
      'В прямоугольном треугольнике с вершиной пирамиды и центром основания гипотенуза — ребро октаэдра. По теореме Пифагора находим высоту.',
    ),
    [segmentCue(upper, a), segmentCue(a, center), segmentCue(upper, center, 'result')],
  );
  const areaStep = proof.step(
    tr('Площадь квадратного основания'),
    [`S_{${name}}=${texSegment(a, b)}^2=${radToTex(area)}`],
    tr('Сторона квадратного сечения равна ребру октаэдра, поэтому площадь основания равна квадрату этого ребра.'),
    [baseCue, segmentCue(a, b, 'result')],
  );
  const result = equalPyramidsVolume(proof, name, area, height, cues);
  const exact = input.faces && measuresOfPolyhedron(input.faces);
  if (exact && !radEq(exact.volume, result.value)) throw new SchoolProofError(tr('Школьный вывод объёма не совпал с точной моделью.'));
  return {
    question: tr('Объём многогранника {{0}}', [proof.vertices.map((point) => displayName(point.name)).join('')]),
    steps: combineSteps([decomposition], edge.steps, diagonal.steps, [centerStep, perpendicular, heightStep, areaStep, result.step]),
    answerTex: `V = ${lengthAnswer(exactValue(result.value))}`,
    cues,
    warnings: [],
  };
}
