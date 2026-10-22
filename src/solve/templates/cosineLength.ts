/** A signed cosine substitution split into at most two summands per formula row. */
import { tr } from '../../i18n/messages';
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radAdd, radSub } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames, type createMathTemplate, type MathApplicationContext, type MathFragment } from './math';

export function cosineLengthProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return app.binding.kind === 'length.cosine' ? 9 : null;
}
export function cosineLengthNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  return app.binding.kind === 'length.cosine' ? 340 : null;
}
export function renderCosineLength(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  if (proof.snapshot !== snapshot.id) throw new Error('Cosine length needs its checked snapshot');
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app: Application, context: MathApplicationContext): MathFragment | null => {
    if (app.binding.kind !== 'length.cosine') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw new Error('Cosine length is outside its checked proof');
    const [u, v, angle] = math.premises(app),
      [answer] = app.outputs;
    if (u?.kind !== 'length-sq' || v?.kind !== 'length-sq' || angle?.kind !== 'angle' || answer?.kind !== 'length-sq')
      throw new Error('Cosine length needs all three checked premises and its result');
    const { at, first, second } = app.binding;
    const names = createMathNames(context.naming, context.onUse),
      { line, tex, plainLine } = names;
    const ab = line([at, first]),
      ac = line([at, second]),
      bc = line([first, second]);
    const sum = radAdd(u.value, v.value),
      product = radSub(sum, answer.value);
    const signedCosine = `${angle.value.cosSign < 0 ? '-' : ''}${rootValue(angle.value.cosSquared).tex}`;
    return {
      title: context.title ?? tr('Теорема косинусов: {{0}}', [plainLine(first, second)]),
      lines: [
        `\\theta=\\angle ${tex(first)}${tex(at)}${tex(second)}`,
        `u=${ab}^{2}=${radToTex(u.value)}`,
        `v=${ac}^{2}=${radToTex(v.value)}`,
        `\\cos\\theta=${signedCosine}`,
        `S=u+v=${valueInContextTex(u.value, 'subtrahend')}+${valueInContextTex(v.value, 'subtrahend')}=${radToTex(sum)}`,
        `P=2\\sqrt{uv}\\cos\\theta=${radToTex(product)}`,
        `${bc}^{2}=S-P`,
        `${bc}^{2}=${valueInContextTex(sum, 'subtrahend')}-${valueInContextTex(product, 'subtrahend')}`,
        `${bc}^{2}=${radToTex(answer.value)}`,
      ],
      notes: [
        tr(
          'Используем доказанные квадраты двух сторон и угол между лучами. В теореме косинусов сначала складываем квадраты сторон, затем вычитаем удвоенное произведение длин и косинуса угла; знак косинуса сохраняем.',
        ),
      ],
      segments: [
        [at, first],
        [at, second],
        [first, second],
      ],
      planes: [],
      uses: names.uses(),
    };
  };
}
