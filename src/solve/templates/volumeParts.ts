/** Volume-part formulas read the retained partition and metric premises of checked applications. */
import { convexHullFaces } from '../../geometry/hull';
import { tr } from '../../i18n/messages';
import { rootValue } from '../../math/format';
import { RAD_ONE, radSub } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedName, productSubstitutionTex, quotientSubstitutionTex } from '../helpers';
import { volumeCutDivisions, volumePartVertices } from '../rules/volumeParts';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

const NOTES = {
  'volume.selected-tetrahedron': 'Выбранное тело — этот тетраэдр; его объём уже доказан.',
  'volume.tetrahedron-cut':
    'Плоскость через три внутренние точки рёбер отделяет общую вершину. Две выпуклые части имеют общую грань и непересекающиеся внутренности. Три последовательные замены вершины умножают объём на произведение доказанных долей.',
  'volume.partition-ratio':
    'Доказанное разбиение даёт объём остатка как разность объёмов целого и малой части. Делим положительные объёмы в указанном порядке.',
  'volume.part-scale': 'Умножаем независимо доказанный объём целого на доказанное отношение объёма выбранной части к нему.',
  'volume.ratio-identity':
    'В числителе и знаменателе выбрано одно и то же невырожденное тело. Отношение его объёма к самому себе равно единице.',
} as const;

export function volumePartsProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  switch (app.binding.kind) {
    case 'volume.selected-tetrahedron':
    case 'volume.ratio-identity':
      return 1;
    case 'volume.part-scale':
      return 3;
    case 'volume.tetrahedron-cut':
      return 6;
    case 'volume.partition-ratio':
      return 7;
    default:
      return null;
  }
}
export function volumePartsNoteProfile(app: Application, _snapshot: ProofSnapshot): number | null {
  const bounds = {
    'volume.selected-tetrahedron': 75,
    'volume.tetrahedron-cut': 237,
    'volume.partition-ratio': 152,
    'volume.part-scale': 117,
    'volume.ratio-identity': 110,
  };
  if (!(app.binding.kind in NOTES)) return null;
  const kind = app.binding.kind as keyof typeof NOTES;
  return Math.max(NOTES[kind].length, bounds[kind]);
}

export function createVolumePartsTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (volumePartsProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Volume-part application is outside its checked proof');
    const g = createSectionGeometry(context),
      binding = app.binding,
      inputs = math.premises(app);
    const volume = (vertices: readonly string[]) => `V_{${abbreviatedName(vertices.map(g.names.tex))}}`;
    const cue = (vertices: readonly string[]) => {
      // Hull topology supplies drawing edges only; all mathematical values come from the proof.
      const hull = convexHullFaces(vertices.map((id) => ({ id, position: context.naming.point(id).position })));
      if (hull.warning || hull.coincident.length || hull.onFace.length) throw Error('Invalid checked volume-part drawing');
      hull.faces.forEach(g.contour);
    };
    const output = app.outputs.find((claim) => claim.kind === 'polyhedron-volume-sq' || claim.kind === 'volume-ratio');
    if (!output || (output.kind !== 'polyhedron-volume-sq' && output.kind !== 'volume-ratio')) throw Error('Missing volume-part result');
    let title = context.title ?? '';
    switch (binding.kind) {
      case 'volume.selected-tetrahedron':
        title ||= tr('Объём выбранного тетраэдра');
        g.add(`${volume(binding.tetra)}=${rootValue(output.value).tex}`);
        cue(binding.tetra);
        break;
      case 'volume.tetrahedron-cut': {
        title ||= tr('Три доли объёма тетраэдра');
        const evidence = volumeCutDivisions(binding.tetra, binding.cut, inputs);
        if (!evidence) throw Error('Missing checked strict cut divisions');
        const parts = volumePartVertices(binding.tetra, binding.cut),
          fractions = binding.cut.map(
            (point, i) => `\\dfrac{${g.segment([binding.tetra[0], point])}}{${g.segment([binding.tetra[0], binding.tetra[i + 1]])}}`,
          );
        fractions.forEach((fraction, i) => g.value(fraction, evidence.shares[i]));
        const lhs = `\\dfrac{${volume(parts.small)}}{${volume(parts.whole)}}`;
        g.add(`${lhs}=${fractions.join('\\cdot ')}`);
        g.add(`${lhs}=${productSubstitutionTex(evidence.shares)}`);
        g.value(lhs, output.value);
        cue(parts.whole);
        cue(parts.small);
        cue(parts.remainder);
        break;
      }
      case 'volume.partition-ratio': {
        title ||= tr('Отношение объёмов частей');
        const proved = inputs[1];
        if (proved.kind !== 'volume-ratio') throw Error('Missing checked small-to-whole ratio');
        const parts = volumePartVertices(binding.tetra, binding.cut),
          weights = { whole: RAD_ONE, small: proved.value, remainder: radSub(RAD_ONE, proved.value) };
        const symbolic = { whole: '1', small: 'r', remainder: '(1-r)' };
        g.value(`r=\\dfrac{${volume(parts.small)}}{${volume(parts.whole)}}`, proved.value);
        g.add(`${volume(parts.remainder)}=${volume(parts.whole)}-${volume(parts.small)}`);
        g.value('1-r', weights.remainder);
        const lhs = `\\dfrac{${volume(parts[binding.numerator])}}{${volume(parts[binding.denominator])}}`;
        g.add(`${lhs}=\\dfrac{${symbolic[binding.numerator]}}{${symbolic[binding.denominator]}}`);
        g.add(
          `${lhs}=${quotientSubstitutionTex([{ tex: g.coefficient(weights[binding.numerator]) }], [g.coefficient(weights[binding.denominator])])}`,
        );
        g.value(lhs, output.value);
        Object.values(parts).forEach(cue);
        break;
      }
      case 'volume.part-scale': {
        title ||= tr('Объём по доказанной доле');
        const [ratio, measured] = inputs;
        if (
          ratio.kind !== 'volume-ratio' ||
          (measured.kind !== 'tetra-volume-sq' && measured.kind !== 'solid-volume-sq' && measured.kind !== 'polyhedron-volume-sq')
        )
          throw Error('Missing checked volume ratio or whole volume');
        const lhs = volume(binding.target);
        g.add(`${lhs}=\\dfrac{${lhs}}{${volume(binding.whole)}}\\cdot ${volume(binding.whole)}`);
        g.add(`${lhs}=${productSubstitutionTex([ratio.value, rootValue(measured.value)])}`);
        g.add(`${lhs}=${rootValue(output.value).tex}`);
        cue(binding.target);
        cue(binding.whole);
        break;
      }
      case 'volume.ratio-identity':
        title ||= tr('Отношение объёма тела к себе');
        g.add(`\\dfrac{${volume(binding.vertices)}}{${volume(binding.vertices)}}=1`);
        cue(binding.vertices);
        break;
      default:
        return null;
    }
    g.notes.push(tr(NOTES[binding.kind]));
    const fragment = g.finish(title);
    if (fragment.lines.reduce((rows, line) => rows + line.split('\\\\').length, 0) > volumePartsProfile(app, new Map())!)
      throw Error('Volume-part fragment exceeds its physical row profile');
    return fragment;
  };
}
