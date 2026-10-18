/** Checked ratio conclusions preserve the actual metric or directed-relation reading. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { radAbs, radEq, radSign, radSquare } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { quotientSubstitutionTex } from '../helpers';
import { directedScaleValue } from '../rules/sectionRatios';
import type { AngleFragmentProfile, AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

const NOTES = {
  'measure.ratio-lengths': 'Обе длины положительны. Квадрат их отношения равен отношению доказанных квадратов длин.',
  'measure.ratio-scale':
    'Доказанное равенство направленных отрезков задаёт отношение положительных длин: оно равно модулю коэффициента с учётом порядка отрезков.',
} as const;

/** Conservative envelope includes scalar definitions and the shared exact-sum wrapping. */
export const measureReadingProfile: AngleFragmentProfile = (app) =>
  app.binding.kind === 'measure.ratio-lengths' || app.binding.kind === 'measure.ratio-scale' ? 9 : null;

/** Fixed bilingual notes contain no variable labels or metric values. */
export function measureReadingNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  switch (app.binding.kind) {
    case 'measure.ratio-lengths':
      return Math.max(NOTES['measure.ratio-lengths'].length, 98);
    case 'measure.ratio-scale':
      return Math.max(NOTES['measure.ratio-scale'].length, 152);
    default:
      return null;
  }
}

export function createMeasureReadingTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const binding = app.binding;
    if (binding.kind !== 'measure.ratio-lengths' && binding.kind !== 'measure.ratio-scale') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Measure reading is outside its checked proof');
    const output = app.outputs[0];
    if (output?.kind !== 'length-ratio-sq') throw Error('Measure reading needs its checked ratio output');
    const inputs = math.premises(app),
      g = createSectionGeometry(context),
      numerator = g.segment(binding.numerator),
      denominator = g.segment(binding.denominator),
      lhs = `\\dfrac{${numerator}}{${denominator}}`,
      squared = `\\left(${lhs}\\right)^{2}`;
    if (binding.kind === 'measure.ratio-lengths') {
      const [first, second] = inputs;
      if (first?.kind !== 'length-sq' || second?.kind !== 'length-sq') throw Error('Ratio reading needs both retained squared lengths');
      inputs.forEach(g.claim);
      g.add(`${squared}=\\dfrac{${numerator}^{2}}{${denominator}^{2}}`);
      g.add(`${squared}=${quotientSubstitutionTex([{ tex: g.coefficient(first.value) }], [g.coefficient(second.value)])}`);
    } else {
      const relation = inputs[0];
      if (relation?.kind !== 'directed-scale' && relation?.kind !== 'equal-directed-segments')
        throw Error('Ratio reading needs its retained directed relation');
      const scale = directedScaleValue(relation, binding.numerator, binding.denominator);
      if (!scale) throw Error('Directed relation does not match the requested ratio');
      g.claim(relation);
      if (radSign(scale) === 0 || !radEq(radSquare(scale), output.value))
        throw Error('Directed ratio needs a nonzero checked scale with the retained squared value');
      g.value(lhs, radAbs(scale));
    }
    if (binding.kind === 'measure.ratio-lengths') {
      g.value(squared, output.value);
      const answer = rootValue(output.value);
      if (answer.exact) g.value(lhs, answer.exact);
      else g.add(`${lhs}=\\sqrt{${g.coefficient(output.value)}}`);
    }
    g.notes.push(tr(NOTES[binding.kind]));
    const fragment = g.finish(
      context.title ??
        tr('Отношение длин {{0}} и {{1}}', [
          binding.numerator.map(g.names.plain).join(''),
          binding.denominator.map(g.names.plain).join(''),
        ]),
    );
    if (fragment.lines.reduce((count, row) => count + row.split('\\\\').length, 0) > 9)
      throw Error('Measure reading exceeds its physical row envelope');
    return fragment;
  };
}
