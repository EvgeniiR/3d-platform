import { tr } from '../i18n/messages';
import { displayName, radToPlain } from '../math/format';
import { radEq } from '../math/rad';
import type { MeasureScale } from '../math/dimension';
import { coordsStep } from './planeSteps';
import { coordinateSymbols } from './dimensions';
import type { Pt, SolutionStep } from './types';

/** How many points one coordinate table lists before it continues in the next step. */
export const TABLE_ROWS = 6;

/** Keep the coordinate table complete while each selected step fits a classroom panel. */
export function coordinateListSteps(points: readonly Pt[], scale?: MeasureScale | null): SolutionStep[] {
  const seen = new Set<string>();
  points = points.filter((point) => {
    if (seen.has(point.id)) return false;
    seen.add(point.id);
    return true;
  });
  if (points.length <= TABLE_ROWS) return points.length ? [coordsStep([...points])] : [];
  const steps: SolutionStep[] = [];
  // The tables are of equal length, to within one point: seven points are two tables of four and three, never six and one.
  const count = Math.ceil(points.length / TABLE_ROWS);
  const base = Math.floor(points.length / count),
    larger = points.length % count;
  for (let table = 0, start = 0; table < count; table += 1) {
    const batch = points.slice(start, (start += base + (table < larger ? 1 : 0)));
    const names = batch.map((point) => displayName(point.name)).join(', ');
    const constantAxis =
      batch.length > 1
        ? (['z', 'y', 'x'] as const).find((axis) => batch.every((point) => radEq(point.position[axis], batch[0].position[axis])))
        : undefined;
    const step = coordsStep([...batch]);
    steps.push({
      ...step,
      id: table === 0 ? 'coords' : `coords-${steps.length + 1}`,
      title: batch.length === 1 ? tr('Координаты точки {{0}}', [names]) : tr('Координаты точек {{0}}', [names]),
      note:
        batch.length === 1
          ? tr('Координаты точки {{0}} записаны в той же прямоугольной системе координат.', [names])
          : constantAxis
            ? tr('У точек {{0}} одинакова координата {{1}} = {{2}}; остальные координаты выписаны для каждой точки.', [
                names,
                coordinateSymbols(scale)[['x', 'y', 'z'].indexOf(constantAxis)],
                radToPlain(batch[0].position[constantAxis]),
              ])
            : tr('Координаты точек {{0}} записаны в той же прямоугольной системе координат.', [names]),
    });
  }
  return steps;
}
