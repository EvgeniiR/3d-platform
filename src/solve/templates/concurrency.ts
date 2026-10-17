/** A qualitative terminal fragment for three checked strict division witnesses. */
import { tr } from '../../i18n/messages';
import type { Application, ProofSnapshot, ReplayedProof } from '../claim/types';
import type { AngleFragmentRenderer, MathRuntime } from './angleTypes';
import { createSectionGeometry } from './sectionIncidence';

export function concurrencyProfile(app: Application, _consumed: ReadonlyMap<string, ReadonlySet<number>>): number | null {
  return app.rule === 'position.concurrent' && app.binding.kind === 'position.concurrent' ? 6 : null;
}

export function concurrencyNoteProfile(app: Application): number | null {
  return concurrencyProfile(app, new Map()) === null ? null : 173;
}

export function createConcurrencyTemplate(snapshot: ProofSnapshot, proof: ReplayedProof, math: MathRuntime): AngleFragmentRenderer {
  const archive = new Map(proof.applications.map((app) => [app.id, app]));
  return (app, context) => {
    const binding = app.binding;
    if (concurrencyProfile(app, new Map()) === null || binding.kind !== 'position.concurrent') return null;
    if (app.snapshot !== snapshot.id || archive.get(app.id) !== app) throw Error('Concurrency fragment is outside its checked proof');
    const g = createSectionGeometry(context),
      inputs = math.premises(app);
    for (const [index, segment] of binding.segments.entries()) {
      const division = inputs[index];
      if (division?.kind !== 'division' || division.point !== binding.point) throw Error('Missing checked concurrency division');
      g.add(`0<\\dfrac{\\overline{${g.segment([segment[0], binding.point])}}}{\\overline{${g.segment(segment)}}}<1`);
    }
    const nonparallel = inputs[3];
    if (nonparallel?.kind !== 'not-parallel-directions') throw Error('Missing checked concurrency directions');
    const [first, second, third] = binding.segments.map((segment) => g.segment(segment)),
      point = g.names.tex(binding.point);
    g.add(`\\overrightarrow{${first}}\\nparallel\\overrightarrow{${second}}`);
    g.add(`[${first}]\\cap[${second}]=\\{${point}\\}`);
    g.add(`${point}\\in[${third}]`);
    g.notes.push(
      tr(
        'Доказанные доли строго между нулём и единицей помещают одну и ту же точку внутри каждого отрезка. Непараллельность первых двух прямых гарантирует единственность общей точки.',
      ),
    );
    return g.finish(context.title || tr('Общая точка трёх отрезков'));
  };
}
