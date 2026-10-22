/** Projection fragments retain their complete plane and connector witnesses in every step. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function parallelProjectionProfile(app: Application): number | null {
  switch (app.binding.kind) {
    case 'construction.parallel-plane-intersection':
      return 3;
    case 'projection.parallel-division':
      return 3;
    case 'projection.parallel-line':
      return 2;
    case 'projection.parallel-segment':
      return 3;
    case 'incidence.replace-carrier':
    case 'incidence.replace-collinear':
      return 1;
    default:
      return null;
  }
}
export function renderParallelProjection(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    const authored =
      b.kind === 'source.admit' &&
      app.outputs.some(
        (c) =>
          (c.kind === 'parallel-directions' || c.kind === 'on-line' || c.kind === 'in-plane') &&
          snapshot.sources[b.source]?.origin.kind === 'point-definition',
      );
    if (!authored && parallelProjectionProfile(app) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Projection fragment is outside its checked proof');
    const g = createSectionGeometry(context);
    let title = tr('Параллельное проектирование');
    switch (b.kind) {
      case 'source.admit':
        app.outputs.forEach((c) => g.claim(c));
        title = tr('Заданные пересечения и параллельность');
        g.notes.push(tr('Используем принадлежность и параллельность, заданные построением точек.'));
        break;
      case 'construction.parallel-plane-intersection':
        g.plane(b.plane);
        g.segment([b.through, b.point]);
        g.segment(b.direction);
        app.outputs.forEach((c) => g.claim(c));
        title = tr('Проекция точки {{0}}', [g.names.plain(b.through)]);
        g.notes.push(tr('Параллель заданного направления через точку пересекает плоскость в единственной точке.'));
        break;
      case 'projection.parallel-division':
      case 'projection.parallel-line':
        for (const [p, f] of [
          [b.a, b.firstFoot],
          [b.b, b.secondFoot],
          [b.point, b.foot],
        ])
          if (p !== f) g.segment([p, f]);
        g.segment([b.a, b.b]);
        g.segment([b.firstFoot, b.secondFoot]);
        g.plane(b.plane);
        math
          .premises(app)
          .filter((c) => c.kind === 'division' || (c.kind === 'on-line' && c.point === b.point))
          .forEach((c) => g.claim(c));
        app.outputs.filter((c) => c.kind !== 'on-line' || b.kind === 'projection.parallel-line').forEach((c) => g.claim(c));
        title =
          b.kind === 'projection.parallel-division'
            ? tr('Проекция деления отрезка {{0}}', [g.names.plainLine(b.a, b.b)])
            : tr('Проекция прямой {{0}}', [g.names.plainLine(b.a, b.b)]);
        g.notes.push(tr('Параллельное проектирование сохраняет коллинеарность и направленные доли.'));
        break;
      case 'projection.parallel-segment':
        g.segment(b.first);
        g.segment(b.second);
        g.segment(b.reference);
        for (let i = 0; i < 2; i++) g.segment([b.first[i], b.second[i]]);
        g.plane(b.plane);
        app.outputs.forEach((c) => g.claim(c));
        title = tr('Параллелограмм {{0}}', [[...b.first, ...[...b.second].reverse()].map((p) => g.names.plain(p)).join('')]);
        g.notes.push(
          tr('Отрезок параллелен плоскости проектирования, поэтому он и его проекция — противоположные стороны параллелограмма.'),
        );
        break;
      case 'incidence.replace-carrier':
        title = tr('Прямые {{0}} и {{1}} совпадают', [g.names.plainLine(...b.line), g.names.plainLine(...b.carrier)]);
        app.outputs.forEach((c) => g.claim(c));
        g.notes.push(
          tr('Две различные точки определяют прямую; замена точки на той же прямой сохраняет принадлежность и неколлинеарность.'),
        );
        break;
      case 'incidence.replace-collinear':
        app.outputs.forEach((c) => g.claim(c));
        g.notes.push(
          tr('Две различные точки определяют прямую; замена точки на той же прямой сохраняет принадлежность и неколлинеарность.'),
        );
        break;
      default:
        return null;
    }
    return g.finish(context.title || title);
  };
}
