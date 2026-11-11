/** A line contained in a plane cannot contain a point proved outside the plane. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function incidenceSeparationProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  if (app.rule !== app.binding.kind) return null;
  return app.rule === 'incidence.noncollinear-plane' ? 3 : app.rule === 'incidence.convex-triangle' ? 1 : null;
}
export function incidenceSeparationNoteProfile(app: Application): number | null {
  return incidenceSeparationProfile(app, new Map()) === null ? null : 115;
}
export function createIncidenceSeparationTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (incidenceSeparationProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Incidence separation is outside its checked proof');
    if (app.binding.kind === 'incidence.convex-triangle') {
      const g = createSectionGeometry(context),
        [noncollinear] = math.premises(app);
      if (noncollinear.kind !== 'noncollinear') throw Error('Missing retained noncollinearity');
      // The premise is the earlier step's conclusion; this step states what it gives, the triangle itself.
      g.contour(app.binding.triangle);
      g.add(`\\triangle ${g.polygon(app.binding.triangle)}`);
      g.notes.push(tr('Три точки, не лежащие на одной прямой, образуют невырожденный треугольник; как всякий треугольник, он выпуклый.'));
      return g.finish(context.title || tr('Невырожденный треугольник'));
    }
    if (app.binding.kind !== 'incidence.noncollinear-plane') return null;
    const g = createSectionGeometry(context),
      [first, second, outside] = math.premises(app);
    if (first.kind !== 'in-plane' || second.kind !== 'in-plane' || outside.kind !== 'not-in-plane')
      throw Error('Missing retained separation evidence');
    g.add(`${g.names.tex(first.point)},${g.names.tex(second.point)}\\in (${g.plane(first.plane)})`);
    g.add(`${g.names.tex(outside.point)}\\notin (${g.plane(outside.plane)})`);
    g.claim(app.outputs[0]);
    g.notes.push(tr('Прямая через две точки плоскости лежит в этой плоскости. Третья точка вне плоскости не может лежать на этой прямой.'));
    return g.finish(context.title || tr('Три точки не лежат на одной прямой'));
  };
}
