/** Common-edge homothety is the mathematical witness; hulls supply drawing contours only. */
import { convexHullFaces } from '../../geometry/hull';
import { tr } from '../../i18n/messages';
import { RAD_ONE, radSub } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedName, quotientSubstitutionTex } from '../helpers';
import { pyramidCutDivisions, pyramidPartVertices } from '../rules/pyramidParts';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

const PYRAMID_PART_NOTES = {
  'volume.pyramid-cut':
    'Равные доли четырёх боковых рёбер задают гомотетию с центром в вершине пирамиды. Сечение параллельно основанию; площади относятся как квадрат доли, высоты — как доля, объёмы — как её куб. Плоскость разделяет пирамиду на две выпуклые части с общей гранью.',
  'volume.pyramid-partition-ratio':
    'Объём остатка равен разности объёмов целого и малой пирамиды. Делим положительные объёмы в указанном порядке.',
} as const;
export function pyramidPartsNoteProfile(app: Application): number | null {
  if (app.rule === 'volume.pyramid-whole') return 0;
  if (!(app.rule in PYRAMID_PART_NOTES)) return null;
  const text = PYRAMID_PART_NOTES[app.rule as keyof typeof PYRAMID_PART_NOTES];
  return Math.max(...(['ru', 'en'] as const).map((locale) => tr(text, [], locale).length));
}
export function createPyramidPartsTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Set(proof.applications);
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'volume.pyramid-cut' && b.kind !== 'volume.pyramid-partition-ratio' && b.kind !== 'volume.pyramid-whole') return null;
    if (app.snapshot !== snapshot.id || !archive.has(app)) throw Error('Pyramid part application is outside its checked proof');
    const g = createSectionGeometry(context);
    if (b.kind === 'volume.pyramid-whole') return g.finish('');
    const parts = pyramidPartVertices(b.apex, b.base, b.cut),
      volume = (vertices: readonly string[]) => `V_{${abbreviatedName(vertices.map(g.names.tex))}}`;
    const cue = (vertices: readonly string[]) => {
      const hull = convexHullFaces(vertices.map((id) => ({ id, position: context.naming.point(id).position })));
      if (hull.warning || hull.coincident.length || hull.onFace.length) throw Error('Invalid pyramid part drawing');
      hull.faces.forEach(g.contour);
    };
    const output = app.outputs.find((c) => c.kind === 'volume-ratio');
    if (!output || output.kind !== 'volume-ratio') throw Error('Missing pyramid part ratio');
    const inputs = math.premises(app);
    let title: string;
    if (b.kind === 'volume.pyramid-cut') {
      title = tr('Гомотетия и объёмы пирамид');
      const evidence = pyramidCutDivisions(b.apex, b.base, b.cut, inputs);
      if (!evidence) throw Error('Missing four equal strict edge shares');
      g.value('t', evidence.share);
      b.cut.forEach((id, i) => g.value(`\\dfrac{${g.segment([b.apex, id])}}{${g.segment([b.apex, b.base[i]])}}`, evidence.share));
      g.add(`(${b.cut.map(g.names.tex).join('')})\\parallel(${b.base.map(g.names.tex).join('')})`);
      const lhs = `\\dfrac{${volume(parts.small)}}{${volume(parts.whole)}}`;
      g.add(`${lhs}=t^{2}\\cdot t=t^{3}`);
      g.add(`${lhs}=(${g.coefficient(evidence.share)})^{3}`);
      g.value(lhs, output.value);
    } else {
      title = tr('Отношение объёмов частей');
      const proved = inputs[1];
      if (proved.kind !== 'volume-ratio') throw Error('Missing checked cubic ratio');
      const weights = { whole: RAD_ONE, small: proved.value, remainder: radSub(RAD_ONE, proved.value) },
        lhs = `\\dfrac{${volume(parts[b.numerator])}}{${volume(parts[b.denominator])}}`;
      g.value(`r=\\dfrac{${volume(parts.small)}}{${volume(parts.whole)}}`, proved.value);
      g.add(`${volume(parts.remainder)}=${volume(parts.whole)}-${volume(parts.small)}`);
      g.value('1-r', weights.remainder);
      g.add(`${lhs}=${quotientSubstitutionTex([{ tex: g.coefficient(weights[b.numerator]) }], [g.coefficient(weights[b.denominator])])}`);
      g.value(lhs, output.value);
    }
    Object.values(parts).forEach(cue);
    g.notes.push(tr(PYRAMID_PART_NOTES[b.kind]));
    return g.finish(title);
  };
}
