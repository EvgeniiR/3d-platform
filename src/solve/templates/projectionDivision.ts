/** The retained feet and signed division determine the projected share. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function projectionDivisionProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return app.rule === 'projection.division' && app.binding.kind === app.rule ? 9 : null;
}
export function projectionDivisionNoteProfile(app: Application): number | null {
  return projectionDivisionProfile(app, new Map()) === null ? null : 181;
}
export function createProjectionDivisionTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    if (projectionDivisionProfile(app, new Map()) === null) return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Projection division is outside its checked proof');
    if (app.binding.kind !== 'projection.division') return null;
    const g = createSectionGeometry(context),
      b = app.binding,
      inputs = math.premises(app),
      division = inputs[0];
    if (division.kind !== 'division') throw Error('Missing retained division');
    // Only actual correspondences are shown, including membership certificates for identity feet.
    for (const claim of inputs.slice(1)) {
      if (claim.kind !== 'foot-plane' && claim.kind !== 'in-plane') throw Error('Missing retained projection correspondence');
      const foot = claim.kind === 'foot-plane' ? claim.foot : claim.point;
      g.add(`\\operatorname{pr}_{(${g.plane(claim.plane)})}${g.names.tex(claim.point)}=${g.names.tex(foot)}`);
      if (claim.point !== foot) g.segment([claim.point, foot]);
    }
    const share = (point: string, a: string, end: string) =>
      `\\dfrac{\\overline{${g.segment([a, point])}}}{\\overline{${g.segment([a, end])}}}`;
    g.claim(division);
    const original = share(b.point, b.a, b.b);
    if (division.a !== b.a) g.add(`${original}=1-${share(division.point, division.a, division.b)}`);
    g.add(`${share(b.foot, b.firstFoot, b.secondFoot)}=${original}`);
    g.claim(app.outputs[0]);
    g.notes.push(
      tr(
        'Ортогональная проекция сохраняет направленную долю точки на прямой, если прямая не проецируется в точку. Используем доказанные соответствия точек и их проекций.',
      ),
    );
    return g.finish(context.title || tr('Проекция деления отрезка {{0}}', [g.names.plainLine(b.a, b.b)]));
  };
}
