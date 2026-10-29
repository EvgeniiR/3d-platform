/** Explicit intrinsic-measure altitude triangle: no unowned midpoint is named or drawn. */
import { tr } from '../../i18n/messages';
import { exactValue, radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radFromInt, radMul, radMulRat } from '../../math/rad';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import { productSubstitutionTex } from '../helpers';
import { pyramidInradiusFactor } from '../rules/pyramidAltitude';
import { createSectionGeometry } from './sectionIncidence';
import type { AngleFragmentRenderer } from './angleTypes';

const TRIANGLE_NOTE =
  'Здесь ρ — радиус вписанной окружности основания, l — заданная апофема. Апофема оканчивается в середине стороны. Отрезок от центра основания к этой середине лежит в основании и перпендикулярен высоте; применяем теорему Пифагора.';
const RADIUS_NOTES = {
  3: 'Радиус вписанной окружности равностороннего треугольника — треть его высоты; высоту находим по теореме Пифагора.',
  4: 'В квадрате радиус вписанной окружности равен половине стороны.',
  6: 'Шесть центральных треугольников равносторонние; радиус вписанной окружности — их высота.',
} as const;
export function pyramidAltitudeProfile(app: Application, snapshot: ProofSnapshot): number | null {
  if (app.binding.kind !== 'pyramid.apothem-height') return null;
  const f = snapshot.figure;
  if (f?.kind !== 'regular-pyramid' || f.mode !== 'side-apothem') throw Error('Missing checked apothem source');
  const sideSquared = radMul(f.side, f.side),
    apothemSquared = radMul(f.apothem, f.apothem);
  // This finite fragment cannot display longer scalar sums within its nine-row contract.
  // Reject the candidate before any mathematics is printed instead of inventing a row estimate.
  if (sideSquared.terms.length > 2 || apothemSquared.terms.length > 2 || f.apothem.terms.length > 2)
    throw Error('Intrinsic altitude scalar sums exceed the printed theorem envelope');
  const radiusSum = sideSquared.terms.length > 1,
    heightSum = radiusSum || radMul(f.apothem, f.apothem).terms.length > 1;
  return 5 + Number(f.base.length !== 4) + 2 * Number(radiusSum) + Number(heightSum);
}
export function pyramidAltitudeNoteProfile(app: Application, snapshot: ProofSnapshot): number | null {
  if (app.binding.kind !== 'pyramid.apothem-height') return null;
  const f = snapshot.figure;
  if (f?.kind !== 'regular-pyramid' || !(f.base.length in RADIUS_NOTES)) throw Error('Missing supported regular base');
  const reason = RADIUS_NOTES[f.base.length as keyof typeof RADIUS_NOTES];
  return Math.max(...(['ru', 'en'] as const).map((locale) => `${tr(reason, [], locale)} ${tr(TRIANGLE_NOTE, [], locale)}`.length));
}
export function createPyramidAltitudeTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  math: { premises(app: Application): readonly Claim[] },
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'pyramid.apothem-height') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Altitude fragment is outside its checked proof');
    pyramidAltitudeProfile(app, snapshot);
    const f = snapshot.figure,
      inputs = math.premises(app),
      side = inputs[3],
      height = app.outputs[0];
    if (f?.kind !== 'regular-pyramid' || f.mode !== 'side-apothem' || side?.kind !== 'length-sq' || height?.kind !== 'length-sq')
      throw Error('Missing original apothem or checked altitude evidence');
    const n = f.base.length as keyof typeof RADIUS_NOTES,
      factor = pyramidInradiusFactor(n);
    if (!factor) throw Error('Missing inradius identity');
    const g = createSectionGeometry(context),
      a = g.segment(side.segment),
      h = g.segment([b.apex, b.centre]),
      radiusSquared = radMulRat(side.value, factor),
      givenSquared = radMul(f.apothem, f.apothem),
      rFormula = n === 3 ? `\\dfrac{${a}^{2}}{12}` : n === 4 ? `\\dfrac{${a}^{2}}4` : `\\dfrac{3${a}^{2}}4`,
      substitute =
        n === 6
          ? `\\dfrac{${productSubstitutionTex([exactValue(radFromInt(3)), exactValue(side.value)])}}4`
          : `\\dfrac{${radToTex(side.value)}}{${n === 3 ? 12 : 4}}`;
    if (n === 3) g.add(`\\rho=\\dfrac13\\cdot\\dfrac{\\sqrt3}{2}\\cdot ${a}=\\dfrac{${a}\\sqrt3}{6}`);
    if (n === 6) g.add(`\\rho^{2}=${a}^{2}-\\left(\\dfrac{${a}}2\\right)^{2}`);
    if (side.value.terms.length > 1) {
      g.add(`\\rho^{2}=${rFormula}`);
      g.add(`\\rho^{2}=${substitute}`);
      g.add(`\\rho^{2}=${radToTex(radiusSquared)}`);
    } else g.add(`\\rho^{2}=${rFormula}=${substitute}=${radToTex(radiusSquared)}`);
    g.add(`l=${radToTex(f.apothem)}`);
    g.add(`${h}^{2}=l^{2}-\\rho^{2}`);
    const subtraction = `${valueInContextTex(givenSquared, 'subtrahend')}-${valueInContextTex(radiusSquared, 'subtrahend')}`;
    if (givenSquared.terms.length > 1 || radiusSquared.terms.length > 1) {
      g.add(`${h}^{2}=${subtraction}`);
      g.add(`${h}^{2}=${radToTex(height.value)}`);
    } else g.add(`${h}^{2}=${subtraction}=${radToTex(height.value)}`);
    g.add(`${h}=${rootValue(height.value).tex}`);
    g.contour(f.base);
    g.notes.push(tr(RADIUS_NOTES[n]), tr(TRIANGLE_NOTE));
    return g.finish(tr('Высота пирамиды {{0}}', [g.names.plain(b.apex)]));
  };
}
