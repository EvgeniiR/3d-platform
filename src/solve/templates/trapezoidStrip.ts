/** Both trapezoid formulas and the full-height addition remain explicit in the area proof. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import type { Claim, Cycle, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedLabel, abbreviatedName, quotientSubstitutionTex } from '../helpers';
import type { AngleFragmentProfile, AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createMathNames } from './math';

export const trapezoidStripProfile: AngleFragmentProfile = (app) => (app.binding.kind === 'section.area-trapezoid-strip' ? 9 : null);
export function createTrapezoidStripTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (app.binding.kind !== 'section.area-trapezoid-strip') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Trapezoid strip fragment is outside its checked proof');
    const b = app.binding,
      inputs = math.premises(app);
    const [outer, middle, , height] = inputs.slice(7);
    if (outer?.kind !== 'length-sq' || middle?.kind !== 'length-sq' || height?.kind !== 'length-sq')
      throw Error('Trapezoid strip needs the retained outer/shared base and full height');
    const output = app.outputs.find((c): c is Extract<Claim, { kind: 'polygon-area-sq' }> => c.kind === 'polygon-area-sq');
    if (!output) throw Error('Trapezoid strip needs its checked area output');
    const names = createMathNames(context.naming, context.onUse);
    const area = (cycle: Cycle) => `S_{${abbreviatedName(cycle.map(names.tex))}}`;
    const lhs = area(b.cycle),
      first = area(b.parts[0]),
      second = area(b.parts[1]);
    const numerator = `\\left(${rootValue(outer.value).tex}+${rootValue(middle.value).tex}\\right)\\cdot ${rootValue(height.value).tex}`;
    const segments: LineRef[] = [];
    for (const part of b.parts) part.forEach((point, i) => segments.push([point, part[(i + 1) % part.length]]));
    segments.push(b.transversal);
    return {
      title: context.title ?? tr('Площадь двух трапеций {{0}}', [abbreviatedLabel(b.cycle.map(names.plain))]),
      lines: [
        `b=${names.line(b.bases[0])}=${names.line(b.bases[2])},\\quad c=${names.line(b.bases[1])}`,
        `H=${names.line(b.transversal)},\\quad ${names.line(b.transversal)}\\perp ${names.line(b.bases[0])}`,
        `${first}=\\dfrac{b+c}{2}h_{1}`,
        `${second}=\\dfrac{b+c}{2}h_{2}`,
        'h_{1}+h_{2}=H',
        `${lhs}=${first}+${second}`,
        `${lhs}=\\dfrac{b+c}{2}H`,
        `${lhs}=${quotientSubstitutionTex([{ tex: numerator }], ['2'])}`,
        `${lhs}=${rootValue(output.value).tex}`,
      ],
      notes: [
        tr(
          'Общая сторона делит выпуклый многоугольник на две трапеции с равными внешними основаниями. Сумма высот h₁+h₂ равна перпендикуляру H между внешними основаниями. Складываем формулы площади и выносим общий множитель.',
        ),
      ],
      segments,
      planes: [],
      uses: names.uses(),
    };
  };
}
