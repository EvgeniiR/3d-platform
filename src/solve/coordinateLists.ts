import { tr } from '../i18n/messages';
import { displayName, radToPlain } from '../math/format';
import { radEq } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { coordsStep } from './planeSteps';
import { coordinateSymbols } from './dimensions';
import type { Pt, SolutionStep } from './types';

/** Keep the coordinate table complete while each selected step fits a classroom panel. */
export function coordinateListSteps(points: readonly Pt[], scale?: MeasureScale | null): SolutionStep[] {
  const seen = new Set<string>();
  points = points.filter(point => {
    if (seen.has(point.id)) return false;
    seen.add(point.id);
    return true;
  });
  if (points.length <= 6) return points.length ? [coordsStep([...points])] : [];
  const steps: SolutionStep[] = [];
  for (let start = 0; start < points.length; start += 6) {
    const batch = points.slice(start, start + 6);
    const names = batch.map(point => displayName(point.name)).join(', ');
    const constantAxis = (['z', 'y', 'x'] as const).find(axis => batch.every(point => radEq(point.position[axis], batch[0].position[axis])));
    const step = coordsStep([...batch]);
    steps.push({ ...step, id: start === 0 ? 'coords' : `coords-${steps.length + 1}`,
      title: tr('Координаты точек {{0}}', [names]),
      note: constantAxis
        ? tr('У точек {{0}} одинакова координата {{1}} = {{2}}; остальные координаты выписаны для каждой точки.', [names, coordinateSymbols(scale)[['x', 'y', 'z'].indexOf(constantAxis)], radToPlain(batch[0].position[constantAxis])])
        : tr('Координаты точек {{0}} записаны в той же прямоугольной системе координат.', [names]),
    });
  }
  return steps;
}
