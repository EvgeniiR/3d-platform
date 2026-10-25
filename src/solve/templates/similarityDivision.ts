/** Similarity is printable independently of the later perpendicular that consumes its parallel. */
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { RAD_ONE, radAbs, radSub } from '../../math/rad';
import { productSubstitutionTex, segmentLengthsTitle } from '../helpers';
import { createMathNames } from './math';
import type { AngleTemplateFactory } from './angleTypes';

export const createSimilarityDivisionTemplate: AngleTemplateFactory = (snapshot, proof, math) => {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (app.binding.kind !== 'similarity.parallel-division') return null;
    if (proof.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Similarity is outside its checked proof');
    const b = app.binding,
      names = createMathNames(context.naming, context.onUse);
    const share = math.premises(app).find((claim) => claim.kind === 'division' && claim.point === b.point);
    const base = math.premises(app).find((claim) => claim.kind === 'length-sq');
    const measured = app.outputs.find((claim) => claim.kind === 'length-sq');
    if (share?.kind !== 'division' || base?.kind !== 'length-sq' || measured?.kind !== 'length-sq')
      throw Error('Similarity needs its retained division and measured sides');
    const t = share.a === b.vertex ? share.t : radSub(RAD_ONE, share.t);
    const actual = names.line([b.point, b.image]),
      original = names.line([b.first, b.second]);
    return {
      title: context.title || segmentLengthsTitle([names.plainLine(b.point, b.image)]),
      lines: [
        `${actual}\\parallel ${original},\\quad ${actual}=${productSubstitutionTex([radAbs(t), rootValue(base.value)])}=${rootValue(measured.value).tex}`,
      ],
      notes: [tr('Равные направленные доли на двух сторонах угла дают подобные треугольники и параллельный отрезок.')],
      segments: [
        [b.vertex, b.first],
        [b.vertex, b.second],
        [b.point, b.image],
        [b.first, b.second],
      ],
      planes: [],
      uses: names.uses(),
    };
  };
};
