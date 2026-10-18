import { tr } from '../../i18n/messages';
import { radAdd, radSub } from '../../math/rad';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createSectionGeometry } from './sectionIncidence';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
export function sectionParallelogramAreaProfile(app: Application): number | null {
  return app.rule === 'section.rhombus-diagonals' ? 1 : app.rule === 'section.area-parallelogram' ? 8 : null;
}
export function sectionParallelogramAreaNoteProfile(app: Application): number | null {
  return sectionParallelogramAreaProfile(app) === null ? null : 210;
}
export function createSectionParallelogramAreaTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionParallelogramAreaProfile(app) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Parallelogram area is outside its checked proof');
    const g = createSectionGeometry(context),
      b = app.binding;
    if (b.kind !== 'section.rhombus-diagonals' && b.kind !== 'section.area-parallelogram') return null;
    g.contour(b.cycle);
    const [a, c, d, e] = b.cycle;
    if (b.kind === 'section.rhombus-diagonals') {
      g.add(`${g.segment([a, d])}\\perp ${g.segment([c, e])}`);
      g.notes.push(
        tr(
          'Диагонали ромба делятся пополам. В равнобедренном треугольнике медиана к основанию является высотой, поэтому диагонали ромба перпендикулярны.',
        ),
      );
      return g.finish(tr('Диагонали ромба {{0}}', [g.polygon(b.cycle)]));
    }
    const [u, v, w] = math.premises(app).slice(2),
      out = app.outputs[0];
    if (u.kind !== 'length-sq' || v.kind !== 'length-sq' || w.kind !== 'length-sq' || out.kind !== 'polygon-area-sq')
      throw Error('Missing parallelogram side evidence');
    const x = g.segment([a, c]),
      y = g.segment([c, d]),
      z = g.segment([a, d]),
      area = `S_{${g.polygon(b.cycle)}}`;
    g.add(`u=${x}^{2}=${radToTex(u.value)},\\quad v=${y}^{2}=${radToTex(v.value)}`);
    const delta = radSub(radAdd(u.value, v.value), w.value);
    g.add(`w=${z}^{2}=${radToTex(w.value)},\\quad p=u+v`);
    g.add(`d=p-w=${radToTex(delta)}`);
    g.add(`\\theta=\\angle ${g.names.tex(a)}${g.names.tex(c)}${g.names.tex(d)},\\quad \\cos\\theta=\\dfrac{d}{2${x}\\cdot ${y}}`);
    g.add(`${area}=${x}\\cdot ${y}\\sin\\theta`);
    g.add(`${area}^{2}=uv-\\dfrac{d^{2}}4`);
    g.add(
      `${area}^{2}=${valueInContextTex(u.value, 'factor')}\\cdot ${valueInContextTex(v.value, 'factor')}-\\dfrac{${valueInContextTex(delta, 'power-base')}^{2}}4=${radToTex(out.value)}`,
    );
    g.add(`${area}=${rootValue(out.value).tex}`);
    g.notes.push(
      tr(
        'Теорема косинусов в треугольнике из двух сторон и диагонали даёт косинус угла. Площадь параллелограмма равна произведению сторон на синус угла; используем sin²θ=1−cos²θ.',
      ),
    );
    return g.finish(tr('Площадь параллелограмма {{0}}', [g.polygon(b.cycle)]));
  };
}
