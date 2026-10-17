/** Direction theorems render their retained mathematical evidence, independently of a goal. */
import { tr } from '../../i18n/messages';
import type { Application, Claim, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function parallelPropertiesProfile(
  app: Application,
  _consumed: ReadonlyMap<string, ReadonlySet<number>>,
  premises?: readonly Claim[],
): number | null {
  if (app.rule !== app.binding.kind) return null;
  if (app.rule === 'regular.parallel-chords') return 1;
  if (app.rule !== 'parallel.transitive') return null;
  // A consumer may pass the checked retained claims; references alone cannot identify coefficient rows.
  return premises?.length === 2 &&
    premises.every(
      (claim) =>
        claim.kind === 'parallel-directions' ||
        claim.kind === 'equal-directed-segments' ||
        (claim.kind === 'directed-scale' && claim.scale.terms.length <= 1),
    )
    ? 3
    : 9;
}
export function parallelPropertiesNoteProfile(app: Application): number | null {
  if (parallelPropertiesProfile(app, new Map()) === null) return null;
  return app.rule === 'regular.parallel-chords' ? 181 : 104;
}
export function createParallelPropertiesTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (parallelPropertiesProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Parallel property is outside its checked proof');
    const g = createSectionGeometry(context);
    const direction = (claim: Claim) => {
      if (claim.kind === 'parallel-directions')
        g.add(`\\overrightarrow{${g.segment(claim.first)}}\\parallel\\overrightarrow{${g.segment(claim.second)}}`);
      else g.claim(claim);
    };
    let title: string;
    switch (app.binding.kind) {
      case 'regular.parallel-chords': {
        const [regular] = math.premises(app);
        if (regular.kind !== 'regular-polygon' && regular.kind !== 'square') throw Error('Missing retained regularity evidence');
        g.contour(regular.cycle);
        title = `${tr('Параллельные хорды правильного многоугольника')}: ${g.polygon(regular.cycle)}`;
        g.notes.push(
          tr(
            'В правильном многоугольнике середины дуг, стягиваемых этими хордами, лежат на одном диаметре. Обе хорды перпендикулярны этому диаметру, поэтому их направления параллельны.',
          ),
        );
        break;
      }
      case 'parallel.transitive':
        math.premises(app).forEach(direction);
        title = tr('Параллельность через общее направление');
        g.notes.push(tr('Если два ненулевых направления параллельны одному и тому же направлению, то они параллельны между собой.'));
        break;
      default:
        return null;
    }
    app.outputs.forEach(direction);
    return g.finish(context.title || title);
  };
}
