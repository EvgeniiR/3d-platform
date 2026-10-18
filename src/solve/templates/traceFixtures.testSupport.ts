/** Source inputs for the unchanged trace construction, target-plane and ratio contracts. */
import { LIBRARY } from '../../tasks/library';
import { libraryInput } from '../../tasks/libraryCorpus.testSupport';
import { vEq } from '../../math/vec3';
import { readFigure } from '../figureParallels';
import { traceConstruction, traceOnPlane } from '../traces';
import { constructionRatios } from '../sectionVertexRatios';
import type { SolutionStep } from '../types';

export interface TraceTeachingSample {
  id: string;
  output: unknown;
  steps: SolutionStep[];
}
export function traceTeachingSamples(): TraceTeachingSample[] {
  const output: TraceTeachingSample[] = [];
  const projections = new Set([
    'cube-section-hexagon',
    'supplement1-cube-parallel-bc1',
    'supplement1-cube-parallel-a1bc1',
    'supplement1-cube-parallel-d1cek',
    'supplement1-prism-parallel-bcc1',
    'supplement1-pyramid-abk',
  ]);
  for (const task of LIBRARY) {
    if (task.kind !== 'section' && task.kind !== 'section-kind' && task.kind !== 'construct-section') continue;
    const { input } = libraryInput(task);
    if (!input.faces?.length) continue;
    const constructed = traceConstruction(input);
    output.push({
      id: `construction/${task.id}`,
      output: constructed,
      steps: constructed.ok ? constructed.routes.flatMap((route) => route.steps) : [],
    });
    if (!constructed.ok || !projections.has(task.id)) continue;
    const ratios = constructionRatios(
      input,
      { steps: constructed.steps, known: constructed.known, built: constructed.built },
      { figure: readFigure(input.scene, input.faces), names: [] },
    );
    output.push({ id: `ratio/${task.id}`, output: ratios, steps: ratios.ratios.flatMap((r) => r.steps) });
    for (const [index, face] of input.faces.slice(0, 3).entries()) {
      const points = face.map((at) => input.allPoints!.find((point) => vEq(point.position, at))!);
      if (points.some((point) => !point)) throw Error('Missing native face carrier');
      const trace = traceOnPlane(input, { kind: 'face', points });
      output.push({ id: `plane/${task.id}/${index}`, output: trace, steps: trace.ok ? trace.steps : [] });
    }
  }
  return output;
}
