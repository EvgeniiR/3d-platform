/** Explicit direction rows keep standalone section metric reasons attached to their own facts. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { parallelRelationTex } from './parallelRelation';
import { createSectionGeometry } from './sectionIncidence';
export const sectionMetricDirectionProfile = (app: Application): number | null =>
  app.binding.kind === 'perpendicular.plane-direction' ? 1 : app.binding.kind === 'perpendicular.parallel-normal' ? 3 : null;
export function createSectionMetricDirectionTemplate(
  snapshot: ProofSnapshot,
  proof: ReplayedProof,
  _math: MathRuntime,
): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (sectionMetricDirectionProfile(app) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Section direction is outside its checked proof');
    const b = app.binding,
      g = createSectionGeometry(context);
    if (b.kind === 'perpendicular.plane-direction') {
      const first = g.segment(b.normal),
        second = g.segment(b.line);
      g.plane(b.plane);
      g.add(`${first}\\perp ${second}`);
      g.notes.push(tr('Перпендикуляр к плоскости перпендикулярен направлениям прямых в ней.'));
      return g.finish(tr('Перпендикулярные направления {{0}} и {{1}}', [g.names.plainLine(...b.normal), g.names.plainLine(...b.line)]));
    }
    if (b.kind === 'perpendicular.parallel-normal') {
      const normal = g.segment(b.normal),
        line = g.segment(b.line),
        plane = g.plane(b.plane);
      const carrier = archive.get(app.premises[0]?.app)?.binding;
      const collinear = carrier?.kind === 'parallel.on-line';
      const relation = collinear
        ? `${carrier.first.map(g.names.tex).join(',')}\\in ${g.segment(carrier.second)}`
        : parallelRelationTex(b.line, b.normal, { line: g.segment, tex: g.names.tex });
      [`${normal}\\perp (${plane})`, ...(relation ? [relation] : []), `${line}\\perp (${plane})`].forEach(g.add);
      g.notes.push(
        collinear || b.line.some((point) => b.normal.includes(point))
          ? tr('Точки лежат на одной прямой, перпендикулярной плоскости.')
          : tr('Прямая, параллельная перпендикуляру к плоскости, также перпендикулярна этой плоскости.'),
      );
      return g.finish(tr('Перпендикуляр к плоскости'));
    }
    return null;
  };
}
