/** Explicit equal-height right triangle; signed edge shares determine the height difference. */
import { tr } from '../../i18n/messages';
import { rootValue, radToTex } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radAbs, radMul, radSquare, radSub } from '../../math/rad';
import type { Claim } from '../claim/types';
import { createMathNames } from './math';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';

export const parallelHeightsProfile: AngleFragmentProfile = (app) => (app.rule === 'metric.parallel-heights' ? 7 : null);
export const createParallelHeightsTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'metric.parallel-heights') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Parallel heights template needs its checked application');
    const { line, plain, plainLine, plane } = createMathNames(context.naming, context.onUse),
      premises = math.premises(app);
    const length = (a: string, b: string) =>
      premises.find(
        (claim): claim is Extract<Claim, { kind: 'length-sq' }> =>
          claim.kind === 'length-sq' && claim.segment.includes(a) && claim.segment.includes(b),
      )!.value;
    const share = (point: string, foot: string, top: string) => {
      if (point === foot) return RAD_ZERO;
      if (point === top) return RAD_ONE;
      const d = premises.find(
        (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
      )!;
      return d.a === foot ? d.t : radSub(RAD_ONE, d.t);
    };
    const shareTex = (point: string, foot: string, top: string) => {
      if (point === foot) return '0';
      if (point === top) return '1';
      const d = premises.find(
        (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
      )!;
      return d.a === foot ? radToTex(d.t) : `1-\\left(${radToTex(d.t)}\\right)`;
    };
    const firstShare = share(b.first, b.firstFoot, b.firstTop),
      secondShare = share(b.second, b.secondFoot, b.secondTop),
      height = length(b.firstFoot, b.firstTop),
      base = length(b.firstFoot, b.secondFoot),
      difference = radAbs(radSub(secondShare, firstShare)),
      rise = rootValue(radMul(radSquare(difference), height)),
      result = app.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq')!,
      side = line([b.first, b.second]),
      horizontal = line([b.first, b.helper]),
      vertical = line([b.helper, b.second]),
      footLine = line([b.firstFoot, b.secondFoot]);
    const lines: string[] = [],
      notes: string[] = [];

    if (b.helper !== b.second) {
      lines.push(
        `${horizontal}=${footLine}=${rootValue(base).tex}`,
        `${vertical}=\\left|(${shareTex(b.second, b.secondFoot, b.secondTop)})-(${shareTex(b.first, b.firstFoot, b.firstTop)})\\right|\\cdot ${rootValue(height).tex}=${rise.tex}`,
        `${horizontal}\\perp ${vertical}`,
        `${side}^{2}=${horizontal}^{2}+${vertical}^{2}`,
        `${side}^{2}=\\left(${rootValue(base).tex}\\right)^2+\\left(${rise.tex}\\right)^2=${radToTex(result.value)}`,
        `${side}=${rootValue(result.value).tex}`,
      );
    } else lines.push(`${side}=${footLine}=${rootValue(base).tex}`);
    if (b.helper === b.second)
      notes.push(
        tr(
          'Точки {{0}} и {{1}} имеют равные направленные доли на равных одинаково направленных перпендикулярах к плоскости. Поэтому соединяющий их отрезок параллелен и равен отрезку между основаниями перпендикуляров.',
          [plain(b.first), plain(b.second)],
        ),
      );
    else
      notes.push(
        tr(
          '{{0}} и {{1}} — равные сонаправленные перпендикуляры к ({{2}}). Равные направленные доли дают {{3}} ∥ {{4}} и {{3}}={{4}}. Значит, {{3}} ⟂ {{5}}; {{5}} — разность высот. Применяем теорему Пифагора.',
          [
            plainLine(b.firstFoot, b.firstTop),
            plainLine(b.secondFoot, b.secondTop),
            plane(b.plane),
            plainLine(b.first, b.helper),
            plainLine(b.firstFoot, b.secondFoot),
            plainLine(b.helper, b.second),
          ],
        ),
      );
    return {
      title: tr('Длина отрезка {{0}}', [plainLine(b.first, b.second)]),
      lines,
      notes,
      segments: [
        [b.first, b.second],
        [b.first, b.helper],
        [b.helper, b.second],
        [b.firstFoot, b.secondFoot],
        [b.firstFoot, b.firstTop],
        [b.secondFoot, b.secondTop],
      ],
      planes: [b.plane],
      uses: [b.first, b.second, b.firstFoot, b.secondFoot, b.firstTop, b.secondTop, b.helper],
    };
  };
};
