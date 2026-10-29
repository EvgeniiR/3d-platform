/** Chord decompositions and area sums render only independently checked applications. */
import { tr } from '../../i18n/messages';
import { exactValue, rootValue } from '../../math/format';
import { radSqrt } from '../../math/rad';
import { factKey } from '../claim/identity';
import type { Claim, Cycle, LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedLabel, abbreviatedName, sumLines, sumOfPieces } from '../helpers';
import type { AngleFragmentProfile, AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createMathNames } from './math';

export const polygonPartitionProfile: AngleFragmentProfile = (app) => {
  switch (app.binding.kind) {
    case 'section.polygon-partition':
      return Math.ceil(app.binding.parts.length / 2);
    case 'section.area-partition':
      return 2 * Math.ceil(app.binding.parts.length / 2) + 1;
    default:
      return null;
  }
};

export function createPolygonPartitionTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (polygonPartitionProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Polygon partition fragment application is outside its checked proof');
    const binding = app.binding;
    if (binding.kind !== 'section.polygon-partition' && binding.kind !== 'section.area-partition') return null;
    const names = createMathNames(context.naming, context.onUse),
      { plain, tex } = names;
    const area = (cycle: Cycle) => `S_{${abbreviatedName(cycle.map(tex))}}`;
    const label = abbreviatedLabel(binding.cycle.map(plain));
    const segments: LineRef[] = [];
    for (const cycle of [binding.cycle, ...binding.parts])
      for (let i = 0; i < cycle.length; i++) {
        segments.push([cycle[i], cycle[(i + 1) % cycle.length]]);
        plain(cycle[i]);
      }
    const lines: string[] = sumLines(area(binding.cycle), binding.parts.map(area), null);
    const inputs = math.premises(app);
    if (binding.kind === 'section.area-partition') {
      const output = app.outputs.find((c): c is Extract<Claim, { kind: 'polygon-area-sq' }> => c.kind === 'polygon-area-sq');
      if (!output) throw new Error('Polygon partition sum needs its checked area output');
      const cycleKey = (cycle: Cycle) => factKey({ kind: 'convex-polygon', cycle });
      const values = binding.parts.map((part) => {
        const input = inputs.find(
          (c) =>
            (c.kind === 'polygon-area-sq' && cycleKey(c.cycle) === cycleKey(part)) ||
            (c.kind === 'triangle-area-sq' && part.length === 3 && cycleKey(c.triangle) === cycleKey(part)),
        );
        if (!input || (input.kind !== 'polygon-area-sq' && input.kind !== 'triangle-area-sq'))
          throw new Error('Polygon partition sum needs every checked piece area');
        const root = radSqrt(input.value);
        if (!root) throw new Error('Polygon partition sum needs supported exact area roots');
        return exactValue(root);
      });
      lines.push(...sumOfPieces(area(binding.cycle), values, rootValue(output.value).tex));
    }
    return {
      title:
        context.title ||
        (binding.kind === 'section.polygon-partition'
          ? tr('Разбиение многоугольника {{0}}', [label])
          : tr('Площадь многоугольника {{0}}', [label])),
      lines,
      notes: [
        tr(
          'Диагонали выпуклого многоугольника разбивают его на указанные выпуклые части без перекрытий и пропусков; площадь многоугольника равна сумме их площадей.',
        ),
      ],
      segments,
      planes: [],
      uses: names.uses(),
    };
  };
}
