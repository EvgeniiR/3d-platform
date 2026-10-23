/** School area fragments retain every matched ratio and every interior-fan sector. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { RAD_ONE, radSign, radSqrt, radSub } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { sumLines, sumOfPieces } from '../helpers';
import { homothetyRatios } from '../rules/homothetyRatios';
import { interiorFanTriangles } from '../rules/interiorFanArea';
import type { AngleFragmentProfile, AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export const areaCarrierProfile: AngleFragmentProfile = (app) => {
  if (app.rule !== app.binding.kind) return null;
  if (app.binding.kind === 'area.triangle-homothety') return 7;
  return app.binding.kind === 'section.area-interior-fan' ? 2 * Math.ceil(app.binding.cycle.length / 2) + 3 : null;
};
export function areaCarrierNoteProfile(app: Application): number | null {
  if (areaCarrierProfile(app, new Map()) === null) return null;
  return app.binding.kind === 'area.triangle-homothety' ? 215 : 270;
}

export function createAreaCarrierTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (areaCarrierProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Area carrier fragment is outside its checked proof');
    const g = createSectionGeometry(context),
      inputs = math.premises(app),
      output = app.outputs[0];
    if (app.binding.kind === 'area.triangle-homothety') {
      const b = app.binding,
        source = inputs[0],
        ratios = homothetyRatios(snapshot, b.apex, b.first, b.second, inputs);
      if (source.kind !== 'triangle-area-sq' || output.kind !== 'triangle-area-sq' || !ratios)
        throw Error('Missing checked triangle homothety evidence');
      const lhs = `S_{${g.polygon(b.first)}}`,
        reference = `S_{${g.polygon(b.second)}}`,
        t = ratios.scale;
      for (const [at, division] of ratios.divisions.entries()) {
        const ratio = `\\dfrac{\\overline{${g.segment([b.apex, b.first[at]])}}}{\\overline{${g.segment([b.apex, b.second[at]])}}}`;
        const normalized = division.a === b.apex ? '' : `1-${valueInContextTex(division.t, 'subtrahend')}=`;
        g.add(`${ratio}=${normalized}t=${radToTex(t)}`);
      }
      g.contour(b.first);
      g.contour(b.second);
      g.add(`\\triangle ${g.polygon(b.first)}\\sim\\triangle ${g.polygon(b.second)},\\quad k=|t|`);
      g.add(`${lhs}=t^{2}\\cdot ${reference}`);
      g.add(`${lhs}=${valueInContextTex(t, 'power-base')}^{2}\\cdot ${valueInContextTex(rootValue(source.value), 'factor')}`);
      g.add(`${lhs}=${rootValue(output.value).tex}`);
      g.notes.push(
        tr(
          'Три доказанные направленные доли от общего центра одинаковы. Соответствующие треугольники подобны с коэффициентом |t|; их площади относятся как t², в том числе при отрицательном t.',
        ),
      );
      return g.finish(`${tr('Площадь при гомотетии')}: ${b.first.map(g.names.plain).join('')}`);
    }
    if (app.binding.kind !== 'section.area-interior-fan' || output.kind !== 'polygon-area-sq')
      throw Error('Missing checked interior fan area');
    const b = app.binding,
      division = inputs[1];
    if (
      inputs[0].kind !== 'convex-polygon' ||
      division.kind !== 'division' ||
      division.point !== b.centre ||
      radSign(division.t) <= 0 ||
      radSign(radSub(RAD_ONE, division.t)) <= 0
    )
      throw Error('Missing strict diagonal membership');
    const areas = interiorFanTriangles(b.cycle, b.centre).map((triangle) => {
      const claim = inputs.find(
        (input): input is Extract<Claim, { kind: 'triangle-area-sq' }> =>
          input.kind === 'triangle-area-sq' &&
          factKey({ kind: 'noncollinear', triangle: input.triangle }) === factKey({ kind: 'noncollinear', triangle }),
      );
      const value = claim && radSqrt(claim.value);
      if (!claim || !value || radSign(value) <= 0) throw Error('Missing a positive checked fan sector');
      return { triangle, value };
    });
    const lhs = `S_{${g.polygon(b.cycle)}}`;
    g.add(
      `\\dfrac{\\overline{${g.segment([division.a, b.centre])}}}{\\overline{${g.segment([division.a, division.b])}}}=t=${radToTex(division.t)}`,
    );
    g.add('0<t<1');
    for (const row of sumLines(
      lhs,
      areas.map(({ triangle }) => `S_{${g.polygon(triangle)}}`),
      null,
    ))
      g.add(row);
    for (const row of sumOfPieces(
      lhs,
      areas.map(({ value }) => exactValue(value)),
      rootValue(output.value).tex,
    ))
      g.add(row);
    g.contour(b.cycle);
    for (const { triangle } of areas) g.contour(triangle);
    g.notes.push(
      tr(
        'Точка лежит строго между несоседними вершинами строго выпуклого многоугольника, поэтому находится внутри него. Отрезки к вершинам разбивают многоугольник на все указанные треугольники без перекрытий; складываем их доказанные площади.',
      ),
    );
    return g.finish(tr('Площадь многоугольника {{0}}', [b.cycle.map(g.names.plain).join('')]));
  };
}
