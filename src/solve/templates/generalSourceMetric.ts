/** Compact cosine calculation for the finite general-source measure families. */
import { radToTex, rootValue, valueInContextTex } from '../../math/format';
import { radAdd, radSub } from '../../math/rad';
import type { ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames, type createMathTemplate } from './math';
import { renderCosineLength } from './cosineLength';
export function renderGeneralSourceCosine(snapshot: ProofSnapshot, proof: ReplayedProof, math: ReturnType<typeof createMathTemplate>) {
  const render = renderCosineLength(snapshot, proof, math);
  return ((app, context) => {
    const result = render(app, context);
    if (!result || app.binding.kind !== 'length.cosine') return result;
    const [first, second, angle] = math.premises(app),
      output = app.outputs[0];
    if (first.kind !== 'length-sq' || second.kind !== 'length-sq' || angle.kind !== 'angle' || output.kind !== 'length-sq')
      throw Error('Missing checked cosine metric');
    const names = createMathNames(context.naming, context.onUse),
      b = app.binding,
      a = names.line([b.at, b.first]),
      c = names.line([b.at, b.second]),
      d = names.line([b.first, b.second]),
      sum = radAdd(first.value, second.value),
      product = radSub(sum, output.value);
    return {
      ...result,
      lines: [
        `\\theta=\\angle ${names.tex(b.first)}${names.tex(b.at)}${names.tex(b.second)},\\quad \\cos\\theta=${angle.value.cosSign < 0 ? '-' : ''}${rootValue(angle.value.cosSquared).tex}`,
        `U=${a}^{2}+${c}^{2}=${valueInContextTex(first.value, 'subtrahend')}+${valueInContextTex(second.value, 'subtrahend')}=${radToTex(sum)}`,
        `P=2\\cdot ${a}\\cdot ${c}\\cos\\theta=${radToTex(product)}`,
        `${d}^{2}=U-P=${valueInContextTex(sum, 'subtrahend')}-${valueInContextTex(product, 'subtrahend')}`,
        `${d}^{2}=${radToTex(output.value)}`,
        `${d}=${rootValue(output.value).tex}`,
      ],
    };
  }) as typeof render;
}
