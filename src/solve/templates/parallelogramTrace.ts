/** Signed similarity equations for the independently checked parallelogram trace theorem. */
import { tr } from '../../i18n/messages';
import { RAD_ONE, RAD_ZERO, radSub } from '../../math/rad';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import { parallelogramTraceCarriers } from '../rules/sectionParallelogramTrace';
import { createSectionGeometry } from './sectionIncidence';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';

export function parallelogramTraceProfile(app: Application): number | null {
  return app.rule === 'section.parallelogram-trace-direction' || app.rule === 'section.parallelogram-trace-division' ? 9 : null;
}
export function parallelogramTraceNoteProfile(app: Application): number | null {
  return parallelogramTraceProfile(app) === null ? null : 220;
}
export function createParallelogramTraceTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, _math: MathRuntime): AngleFragmentRenderer {
  const apps = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const b = app.binding;
    if (b.kind !== 'section.parallelogram-trace-direction' && b.kind !== 'section.parallelogram-trace-division') return null;
    if (app.snapshot !== snapshot.id || apps.get(app.id) !== app) throw Error('Face trace fragment is outside its checked proof');
    const g = createSectionGeometry(context),
      inputs = app.premises.map((ref) => apps.get(ref.app)!.outputs[ref.output]);
    const [u, v] = parallelogramTraceCarriers(b);
    const shares = [u, v].map((edge, i) => {
      const point = i === 0 ? b.first : b.second;
      if (edge.includes(point)) return point === edge[0] ? RAD_ZERO : RAD_ONE;
      const d = inputs.find(
        (claim) =>
          claim.kind === 'division' &&
          claim.point === point &&
          ((claim.a === edge[0] && claim.b === edge[1]) || (claim.a === edge[1] && claim.b === edge[0])),
      );
      if (!d || d.kind !== 'division') throw Error('Face trace presentation requires both retained edge shares');
      return d.a === edge[0] ? d.t : radSub(RAD_ONE, d.t);
    });
    const [p, q] = shares;
    g.contour(b.cycle);
    const fraction = (from: string, point: string, to: string) =>
      `\\dfrac{\\overline{${g.segment([from, point])}}}{\\overline{${g.segment([from, to])}}}`;
    g.value(`p=${fraction(u[0], b.first, u[1])}`, p);
    g.value(`q=${fraction(v[0], b.second, v[1])}`, q);
    if (b.kind === 'section.parallelogram-trace-direction') {
      g.add(b.mode === 'adjacent' ? 'p\\ne 0' : 'p\\ne q');
      app.outputs.forEach(g.claim);
      g.notes.push(
        tr('Если секущая параллельна указанной стороне параллелограмма, теорема Фалеса даёт исключённое равенство направленных долей.'),
      );
      return g.finish(tr('Направление секущей на грани'));
    }
    const [a, c, , e] = b.cycle,
      r = b.point;
    const target = parallelogramTraceCarriers(b)[2];
    g.add(`x=${fraction(target[0], r, target[1])}`);
    if (target.includes(r)) {
      const answer = app.outputs[0];
      if (answer.kind !== 'division') throw Error('Missing checked endpoint trace share');
      g.add(b.mode === 'adjacent' ? 'x=q\\cdot\\dfrac{p-1}{p}' : 'x=\\dfrac{p}{p-q}');
      g.value('x', answer.t);
      g.claim(answer);
      for (const claim of app.outputs.slice(1)) g.claim(claim);
      g.notes.push(
        tr(
          'Формула направленных долей в параллелограмме даёт 0 или 1. Значит, след проходит через указанный конец стороны; сохраняем имя этой вершины.',
        ),
      );
      return g.finish(tr('Доля точки пересечения на грани'));
    }

    const triangle = (points: readonly string[]) => `\\triangle ${g.polygon(points)}`;
    if (b.mode === 'adjacent') {
      g.add(`${triangle([b.first, c, r])}\\sim ${triangle([b.first, a, b.second])}`);
      g.add(`\\dfrac{\\overline{${g.segment([c, r])}}}{\\overline{${g.segment([a, b.second])}}}=\\dfrac{p-1}{p}`);
      g.add('\\dfrac{x}{q}=\\dfrac{p-1}{p}');
      g.add('x=q\\cdot\\dfrac{p-1}{p}');
    } else {
      g.add(`${triangle([r, a, b.first])}\\sim ${triangle([r, e, b.second])}`);
      g.add(`\\dfrac{\\overline{${g.segment([r, a])}}}{\\overline{${g.segment([r, e])}}}=\\dfrac{p}{q}`);
      g.add('\\dfrac{x}{x-1}=\\dfrac{p}{q}');
      g.add('x=\\dfrac{p}{p-q}');
    }
    const answer = app.outputs[0];
    if (answer.kind !== 'division') throw Error('Missing nondegenerate checked face trace share');
    // The scalar x is the target's signed share; the final row names its carrier explicitly.
    g.claim(answer);
    g.notes.push(
      tr(
        'Параллельные стороны параллелограмма задают подобные треугольники. Направленные отношения сохраняют знак при внешнем пересечении; x — искомая доля на стороне.',
      ),
    );
    return g.finish(tr('Доля точки пересечения на грани'));
  };
}
