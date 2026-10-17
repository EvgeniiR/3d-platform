/** A diameter incidence is an inline consequence of the already established centre. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createMathNames } from './math';

export function regularDiameterProfile(app: Application): number | null {
  return app.rule === 'regular.diameter-incidence' ? 0 : null;
}

export function createRegularDiameterTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, { naming, title = '', onUse }) => {
    if (app.rule !== 'regular.diameter-incidence') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Diameter fragment application is outside its checked proof');
    const binding = app.binding;
    if (binding.kind !== 'regular.diameter-incidence' || !math.premises(app).some((claim) => claim.kind === 'polygon-centre'))
      throw new Error('Diameter fragment requires its checked centre');
    const names = createMathNames(naming, onUse);
    const centre = names.plain(binding.centre),
      diameter = names.plainLine(...binding.diameter);
    return {
      title: title || tr('Диаметр правильного многоугольника'),
      lines: [],
      notes: [
        tr('Противоположные вершины правильного многоугольника лежат на одном диаметре, поэтому центр {{0}} принадлежит прямой {{1}}.', [
          centre,
          diameter,
        ]),
      ],
      segments: [binding.diameter],
      planes: [],
      uses: names.uses(),
    };
  };
}
