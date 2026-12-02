import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radEq, radFromRat, radMul, radSquare, radSub, type Rad } from '../../math/rad';
import { rat } from '../../math/rational';
import { canonicalLine } from './identity';
import type { LineRef } from './types';
import type { SemanticInference } from './semanticExplanationTypes';

interface Names {
  plain(ids: readonly string[]): string;
  line(ids: LineRef): string;
  plainPlane(id: string): string;
}

const translatedDivisions = (names: Names, firstAxis: LineRef, secondAxis: LineRef, points: LineRef) =>
  tr(
    'Точки {{0}} и {{1}} заданы одной и той же направленной долей. Поэтому перенос отрезка {{2}} на {{3}} переводит {{0}} в {{1}}. Направленные отрезки {{4}} и {{5}} равны.',
    [
      names.plain([points[0]]),
      names.plain([points[1]]),
      names.plain(firstAxis),
      names.plain(secondAxis),
      names.plain(points),
      names.plain([firstAxis[0], secondAxis[0]]),
    ],
  );

/** The equal-height segment is the first leg. Reading both positions from the same end
 * makes their difference the second leg, including points on the extensions of the sides. */
export function parallelHeightsReading(inference: SemanticInference, names: Names, inferences: ReadonlyMap<string, SemanticInference>) {
  const b = inference.binding;
  if (b.kind === 'section.scale-length' || b.kind === 'metric.equal-segment') {
    const equality = inference.premises.find(({ claim }) => claim.kind === 'equal-directed-segments');
    const transfer = equality && inferences.get(equality.evidence.app)?.binding;
    const known = inference.premises.find(({ claim }) => claim.kind === 'length-sq')?.claim;
    if (transfer?.kind !== 'section.parallel-division-transfer' || known?.kind !== 'length-sq') return;
    return {
      note: translatedDivisions(names, [transfer.a, transfer.b], [transfer.p, transfer.q], [transfer.h, transfer.m]),
      rows: (segment: LineRef, value: Rad) => [`${names.line(segment)}=${names.line(known.segment)}=${rootValue(value).tex}`],
    };
  }
  if (b.kind !== 'metric.parallel-heights') return;
  const premises = inference.premises.map(({ claim }) => claim);
  const share = (p: string, start: string, end: string) => {
    const d = premises.find((c) => c.kind === 'division' && c.point === p && [c.a, c.b].includes(start) && [c.a, c.b].includes(end));
    return d?.kind === 'division' ? (d.a === start ? d.t : radSub(RAD_ONE, d.t)) : undefined;
  };
  const measured = (a: string, z: string) => {
    const c = premises.find((c) => c.kind === 'length-sq' && c.segment.includes(a) && c.segment.includes(z));
    return c?.kind === 'length-sq' ? c.value : undefined;
  };
  const s = share(b.first, b.firstFoot, b.firstTop),
    t = share(b.second, b.secondFoot, b.secondTop);
  const base = measured(b.firstFoot, b.secondFoot),
    edge = measured(b.firstFoot, b.firstTop);
  if (!s || !t || !base || !edge) return;
  const across: LineRef = [b.first, b.helper],
    baseLine: LineRef = canonicalLine([b.firstFoot, b.secondFoot]),
    rise: LineRef = [b.helper, b.second];
  const rectangle = names.plain([b.secondFoot, b.secondTop, b.firstTop, b.firstFoot]);
  const shape = tr(
    'Отрезки {{0}} и {{1}} равны и параллельны. Отрезок {{0}} перпендикулярен плоскости ({{4}}), в которой лежит {{2}}. Значит, параллелограмм {{3}} — прямоугольник.',
    [
      names.plain([b.secondFoot, b.secondTop]),
      names.plain([b.firstFoot, b.firstTop]),
      names.plain(baseLine),
      rectangle,
      names.plainPlane(b.plane),
    ],
  );
  const relation = radEq(s, radFromRat(rat(1, 2)))
    ? tr('Отрезок {{0}} соединяет середины противоположных сторон, поэтому он параллелен и равен {{1}}.', [
        names.plain(across),
        names.plain(baseLine),
      ])
    : translatedDivisions(names, [b.firstFoot, b.firstTop], [b.secondFoot, b.secondTop], across);
  const sameLevel = b.helper === b.second;
  const note = [
    shape,
    relation,
    ...(sameLevel
      ? []
      : [
          tr('Так как {{0}} лежит на {{1}}, получаем {{2}} ⟂ {{0}}.', [
            names.plain(rise),
            names.plain([b.secondFoot, b.secondTop]),
            names.plain(across),
          ]),
        ]),
  ].join(' ');
  return {
    note,
    rows: (segment: LineRef, value: Rad) => {
      const side = names.line(segment),
        cross = names.line(across),
        difference = names.line(rise);
      const footRow = `${cross}=${names.line(baseLine)}=${rootValue(base).tex}`;
      if (sameLevel) return [footRow];
      const delta = radMul(radSquare(radSub(s, t)), edge);
      return [
        footRow,
        `${difference}=\\left|${radToTex(s)}-${valueInContextTex(t, 'subtrahend')}\\right|\\cdot ${valueInContextTex(rootValue(edge), 'factor')}=${rootValue(delta).tex}`,
        `${side}^{2}=${cross}^{2}+${difference}^{2}=${radToTex(base)}+${valueInContextTex(delta, 'factor')}=${radToTex(value)}`,
        `${side}=${rootValue(value).tex}`,
      ];
    },
  };
}
