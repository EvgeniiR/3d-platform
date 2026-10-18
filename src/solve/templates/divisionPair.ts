/** Signed-share school formula on a common oriented carrier. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, RAD_ZERO, radEq, radSub } from '../../math/rad';
import { vEq } from '../../math/vec3';
import type { Claim, LineRef } from '../claim/types';
import type { AngleFragmentProfile, AngleTemplateFactory } from './angleTypes';
import { createMathNames } from './math';
import { productSubstitutionTex } from '../helpers';

export const divisionPairFormulaProfile: AngleFragmentProfile = (app) => (app.binding.kind === 'metric.division-pair' ? 5 : null);

export const createDivisionPairTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  if (proof.snapshot !== snapshot.id) throw new Error('Division-pair template needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (archive.get(app.id) !== app) throw new Error('Division-pair template received an application outside its checked proof');
    const binding = app.binding;
    if (binding.kind !== 'metric.division-pair') return null;
    const { first, second, a, b } = binding;
    const names = createMathNames(context.naming, context.onUse),
      { plainLine, line } = names;
    const premises = math.premises(app);
    const share = (point: string) => {
      if (point === a || point === b) return point === a ? RAD_ZERO : RAD_ONE;
      const division = premises.find(
        (claim): claim is Extract<Claim, { kind: 'division' }> => claim.kind === 'division' && claim.point === point,
      );
      if (!division) throw new Error('Division-pair template needs its checked share premise');
      return division.a === a ? division.t : radSub(RAD_ONE, division.t);
    };
    const t = share(first),
      u = share(second);
    const base = premises.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
    const output = app.outputs.find((claim): claim is Extract<Claim, { kind: 'length-sq' }> => claim.kind === 'length-sq');
    if (!base || !output) throw new Error('Division-pair template needs checked base and result lengths');
    const carrier = line([a, b]),
      segment = line([first, second]);
    const directed = (point: string, symbol: string, value: typeof t) => {
      if (point === a || point === b) return `${symbol}=${radToTex(value)}`;
      // The directed share is sound notation, but the rigor ratchet forbids a bare `t=` (a parameter of the line); the ratio is printed first and the share named after it.
      return `\\dfrac{\\overline{${line([a, point])}}}{\\overline{${carrier}}}=${symbol}=${radToTex(value)}`;
    };
    const segments = new Map<string, LineRef>();
    const retain = (pair: LineRef) => {
      if (!vEq(proof.points[pair[0]], proof.points[pair[1]])) segments.set([...pair].sort().join('\0'), pair);
    };
    retain([a, b]);
    retain([first, second]);
    for (const [point, value] of [
      [first, t],
      [second, u],
    ] as const) {
      if (!radEq(value, RAD_ZERO)) retain([a, point]);
      if (!radEq(value, RAD_ONE)) retain([b, point]);
    }
    return {
      title: context.title ?? tr('Длина {{0}} на прямой {{1}}', [plainLine(first, second), plainLine(a, b)]),
      lines: [
        directed(first, 't', t),
        directed(second, 'u', u),
        `${segment}^{2}=(t-u)^{2}${carrier}^{2}`,
        `${segment}^{2}=${productSubstitutionTex([`\\left(${radToTex(t)}-${valueInContextTex(u, 'factor')}\\right)^{2}`, base.value])}`,
        `${segment}=${rootValue(output.value).tex}`,
      ],
      notes: [
        tr(
          'Доли t и u отсчитываем от {{0}} к {{1}}. Длина {{2}} равна |t−u| длины {{3}}; формула верна и для точек на продолжении отрезка.',
          [names.plain(a), names.plain(b), plainLine(first, second), plainLine(a, b)],
        ),
      ],
      segments: [...segments.values()],
      planes: [],
      uses: names.uses(),
    };
  };
};
