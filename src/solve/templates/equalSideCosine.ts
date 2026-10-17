/** A compact cosine substitution supported by three checked equal positive sides. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { RAD_ONE, radDiv, radEq, radFromInt, radSign } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { createMathNames } from './math';
import type { AngleFragmentRenderer } from './angleTypes';

export function checkedEqualSideCosine(app: Application, proof: ReplayedProof): boolean {
  if (app.binding.kind !== 'angle.cosine') return false;
  const archive = new Map(proof.applications.map((member) => [member.id, member]));
  if (archive.get(app.id) !== app) return false;
  const sides = app.premises.map((ref) => archive.get(ref.app)?.outputs[ref.output]).filter((claim) => claim?.kind === 'length-sq');
  const angle = app.outputs.find((claim) => claim.kind === 'angle');
  return (
    sides.length === 3 &&
    sides.every((side) => radSign(side.value) > 0 && radEq(side.value, sides[0].value)) &&
    angle?.value.cosSign === 1 &&
    radEq(angle.value.cosSquared, radDiv(RAD_ONE, radFromInt(4))!)
  );
}
export function equalSideCosineProfile(app: Application, proof: ReplayedProof): 3 | null {
  return checkedEqualSideCosine(app, proof) ? 3 : null;
}
export function createEqualSideCosineTemplate(snapshot: ProofSnapshot, proof: ReplayedProof): AngleFragmentRenderer {
  return (app, context) => {
    if (!checkedEqualSideCosine(app, proof)) return null;
    if (app.snapshot !== snapshot.id || proof.snapshot !== snapshot.id) throw Error('Equal-side cosine is outside its checked snapshot');
    if (app.binding.kind !== 'angle.cosine') throw Error('Expected cosine binding');
    const { at, a, b } = app.binding,
      names = createMathNames(context.naming, context.onUse),
      { tex, line, plainLine } = names;
    const angle = app.outputs.find((claim) => claim.kind === 'angle')!;
    return {
      title: context.title || tr('Косинус угла {{0}}', [names.plain(a) + names.plain(at) + names.plain(b)]),
      lines: [
        `\\theta=\\angle ${tex(a)}${tex(at)}${tex(b)}`,
        `\\cos\\theta=\\dfrac{2${line([at, a])}^{2}-${line([a, b])}^{2}}{2${line([at, a])}^{2}}`,
        `\\cos\\theta=\\dfrac{2-1}{2}=${rootValue(angle.value.cosSquared).tex}`,
      ],
      notes: [
        tr(
          'Равенство {{0}} = {{1}} = {{2}} доказано. В теореме косинусов объединяем равные слагаемые и сокращаем на квадрат общей длины.',
          [plainLine(at, a), plainLine(at, b), plainLine(a, b)],
        ),
      ],
      segments: [
        [at, a],
        [at, b],
        [a, b],
      ],
      planes: [],
      uses: names.uses(),
      angles: [{ at, first: a, second: b }],
    };
  };
}
