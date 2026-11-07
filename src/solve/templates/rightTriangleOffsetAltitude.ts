import { tr } from '../../i18n/messages';
import { radToTex, rootValue } from '../../math/format';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { ratioSubstitutionTex } from '../helpers';
import { exactValue } from '../../math/format';
import { createSectionGeometry } from './sectionIncidence';
export const rightTriangleOffsetAltitudeProfile = (app: Application): number | null =>
  app.binding.kind === 'metric.right-triangle-offset-altitude' ? 5 : null;
export function createRightTriangleOffsetAltitudeTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'metric.right-triangle-offset-altitude') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Offset altitude is outside its checked proof');
    const [u, v, w] = math.premises(app).slice(4),
      out = app.outputs[0];
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq' || out.kind !== 'length-sq')
      throw Error('Missing offset-altitude metrics');
    const g = createSectionGeometry(context),
      height = g.segment([b.point, b.foot]),
      offset = g.segment([b.point, b.a]),
      leg = g.segment([b.right, b.b]),
      hyp = g.segment([b.a, b.b]);
    g.contour([b.right, b.a, b.b]);
    g.add(`\\dfrac{${height}}{${offset}}=\\dfrac{${leg}}{${hyp}}`);
    g.add(`${height}^{2}=\\dfrac{${offset}^{2}\\cdot ${leg}^{2}}{${hyp}^{2}}`);
    g.add(`${height}^{2}=${ratioSubstitutionTex([u.value, v.value], exactValue(w.value))}`);
    g.add(`${height}^{2}=${radToTex(out.value)}`);
    g.add(`${height}=${rootValue(out.value).tex}`);
    g.notes.push(
      tr(
        'Подобие прямоугольных треугольников даёт одинаковый синус угла между прямыми. Поэтому отношение высоты к расстоянию вдоль катета равно отношению противолежащего катета к гипотенузе, в том числе на продолжении.',
      ),
    );
    return g.finish(tr('Высота в прямоугольном треугольнике'));
  };
}
