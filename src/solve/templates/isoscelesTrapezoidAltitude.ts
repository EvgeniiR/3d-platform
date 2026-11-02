/** The checked equal-leg argument displays its altitude before the area formula uses it. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radDiv, radFromInt, radSub, radSquare } from '../../math/rad';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { isoscelesTrapezoidRoles } from '../rules/isoscelesTrapezoidAltitude';
import { createSectionGeometry } from './sectionIncidence';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

export const isoscelesTrapezoidAltitudeProfile = (app: Application): number | null =>
  app.binding.kind === 'metric.isosceles-trapezoid-altitude' ? 8 : null;
export function createIsoscelesTrapezoidAltitudeTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'metric.isosceles-trapezoid-altitude') return null;
    if (archive.get(app.id) !== app || app.snapshot !== snapshot.id) throw Error('Trapezoid altitude is outside its checked proof');
    const g = createSectionGeometry(context),
      roles = isoscelesTrapezoidRoles(b)!;
    const inputs = math.premises(app).slice(3) as Extract<Claim, { kind: 'length-sq' }>[];
    const [a, c, leg] = inputs.map((claim) => rootValue(claim.value));
    const output = app.outputs[0];
    if (output.kind !== 'length-sq' || !a.exact || !c.exact) throw Error('Missing checked trapezoid altitude');
    const offset = radDiv(radSub(a.exact, c.exact), radFromInt(2))!;
    const base = g.segment(b.bases[0]),
      short = g.segment(b.bases[1]);
    const height = g.segment([b.vertex, b.foot]),
      horizontal = g.segment([roles.near, b.foot]);
    const side = g.segment(roles.legs.find((line) => line.includes(b.vertex))!);
    g.contour(b.cycle);
    g.add(`${base}\\parallel ${short}`);
    g.add(`${g.segment(roles.legs[0])}=${g.segment(roles.legs[1])}=${leg.tex}`);
    g.add(`${horizontal}=\\dfrac{${base}-${short}}{2}`);
    g.add(`${horizontal}=\\dfrac{${a.tex}-${c.tex}}{2}=${radToTex(offset)}`);
    g.add(`${height}^{2}=${side}^{2}-${horizontal}^{2}`);
    g.add(`${height}^{2}=${radToTex(inputs[2].value)}-${valueInContextTex(radSquare(offset), 'factor')}=${radToTex(output.value)}`);
    g.add(`${height}=${rootValue(output.value).tex}`);
    g.notes.push(
      tr(
        'Основания параллельны, а боковые стороны равны: трапеция равнобедренная. Высоты от концов меньшего основания отсекают на большем основании равные отрезки; каждый равен полуразности оснований. Находим высоту по теореме Пифагора.',
      ),
    );
    return g.finish(tr('Высота равнобедренной трапеции'));
  };
}
