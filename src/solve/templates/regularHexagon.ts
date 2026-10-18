/** Directed equalities retain the teacher's chord names and their checked orientation. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function regularHexagonProfile(app: Application, consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return ['regular.hexagon-directions', 'regular.hexagon-centre-directions'].includes(app.binding.kind)
    ? app.outputs.filter((_, i) => consumed.get(app.id)?.has(i)).length
    : null;
}
export const regularHexagonNoteProfile = (app: Application): number | null =>
  ['regular.hexagon-directions', 'regular.hexagon-centre-directions'].includes(app.binding.kind) ? 275 : null;

export function createRegularHexagonTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (app.binding.kind !== 'regular.hexagon-directions' && app.binding.kind !== 'regular.hexagon-centre-directions') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw Error('Regular hexagon application is outside its checked proof');
    const g = createSectionGeometry(context);
    g.contour(app.binding.cycle);
    math.neededOutputs(app).forEach(g.claim);
    g.notes.push(
      tr(
        'Правильный шестиугольник состоит из шести равносторонних треугольников с общей вершиной в центре. Его противоположные стороны равны и параллельны; диагональ между противоположными вершинами параллельна соответствующей стороне и вдвое длиннее её.',
      ),
    );
    return g.finish(tr('Свойства правильного шестиугольника'));
  };
}
