/** Convexity of an orthogonal image follows from the checked, noncollapsed affine projection. */
import { tr } from '../../i18n/messages';
import type { LineRef, ProofSnapshot, ReplayedProof } from '../claim/types';
import { abbreviatedLabel } from '../helpers';
import type { AngleFragmentProfile, AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createMathNames } from './math';

export const polygonProjectionProfile: AngleFragmentProfile = (app) => (app.binding.kind === 'polygon.projection-convex' ? 0 : null);
export function createPolygonProjectionTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, _math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (app.binding.kind !== 'polygon.projection-convex') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app)
      throw new Error('Polygon projection fragment application is outside its checked proof');
    const { cycle, projected, first, second } = app.binding;
    const names = createMathNames(context.naming, context.onUse),
      { plain, plane, plainPlane } = names;
    const sourceLabel = abbreviatedLabel(cycle.map(plain)),
      targetLabel = abbreviatedLabel(projected.map(plain));
    const segments: LineRef[] = [];
    for (const polygon of [cycle, projected])
      for (let i = 0; i < polygon.length; i++) segments.push([polygon[i], polygon[(i + 1) % polygon.length]]);
    for (let i = 0; i < cycle.length; i++) if (cycle[i] !== projected[i]) segments.push([cycle[i], projected[i]]);
    plane(first);
    plane(second);
    return {
      title: context.title ?? tr('Выпуклость проекции {{0}}', [targetLabel]),
      lines: [],
      notes: [
        tr(
          'Ненулевой косинус угла между плоскостями означает, что ортогональная проекция на ({{0}}) невырождена и сохраняет выпуклость и порядок вершин многоугольника {{1}}.',
          [plainPlane(second), sourceLabel],
        ),
      ],
      segments,
      planes: [first, second],
      uses: names.uses(),
    };
  };
}
