import type { Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { arc, reading, rightAngle, type DiagramLine, type DiagramView } from '../../stage/diagram';
import { dashed, label, line, point } from './drawing';
import { lower, M, project, segmentPair, trackPair, upper } from './model';

const K = lower(3);
const T = project(upper(5));
const xy = (x: number, y: number): Vec => [x, y, 0];

/** The extension lines name both ends of each dimension even as P slides past K. */
function dimension(end: number, level: number, tone: 'teal' | 'muted'): DiagramLine[] {
  return [
    line(xy(0, level), xy(end, level), tone, 1.6),
    line(xy(0, level - 0.09), xy(0, level + 0.09), tone, 2.8),
    line(xy(end, level - 0.09), xy(end, level + 0.09), tone, 2.8),
    dashed(xy(end, -0.08), xy(end, level), 0.48, tone),
  ];
}

/** Everything in this view belongs to α. Q appears only on the companion spatial drawing. */
export function segmentPlan(state: State): DiagramView {
  const { p, s, foot } = trackPair(state);
  const reveal = state.segmentFoot;
  const mp = reading(s, 2);
  const lines = [
    line(lower(-0.3), lower(5.25), 'teal', 2.8),
    line(project(upper(-1.15)), project(upper(5.8)), 'copper', 2.2),
    line(lower(2), lower(5), 'teal', 5),
    line(project(upper(-1)), project(upper(4)), 'copper', 4.5),
    line(K, T, 'muted'),
    rightAngle(K, M, T, 0.22, 'muted'),
    arc(M, K, T, 0.48, 'gold'),
    ...dimension(3, -1.15, 'muted'),
    ...dimension(s, -0.44, 'teal'),
  ];
  const points = [
    point(M, 'gold', 4),
    point(K, 'muted', 3.7),
    point(T, 'copper', 3.7),
    point(p, 'teal', 5),
    point(lower(2), 'teal', 3.5),
    point(lower(5), 'teal', 3.5),
    point(project(upper(-1)), 'copper', 3.5),
    point(project(upper(4)), 'copper', 3.5),
  ];
  const labels = [
    { ...label(xy(2.15, 5.42), 'В плоскости α', 'ink', 0, 0), size: 25 },
    label(M, 'M', 'gold', -14, -6),
    label(K, 'K', 'ink', 17, -17),
    label(T, 'T', 'ink', 15, -5),
    label(lower(5.25), 'a', 'teal', 13, 0),
    label(project(upper(5.8)), 'b′', 'copper', -15, -8),
    label(p, 'P', 'teal', 1, 17),
    label(xy(1.5, -1.15), 'MK = 3', 'muted', 0, 15),
    label(xy(s / 2, -0.44), mp.startsWith('≈') ? `MP ${mp}` : `MP = ${mp}`, 'teal', 0, 13),
    label(xy(3, 2), 'KT = 4', 'ink', 43, 0),
    label(xy(1.88, 2.5), 'MT = 5', 'copper', -47, -7),
  ];
  if (reveal > 0) {
    lines.push(line(p, foot, 'gold', 4.5, reveal), { ...rightAngle(foot, p, M, 0.22, 'gold'), opacity: reveal });
    points.push(point(foot, 'gold', 4, reveal));
    labels.push(label(foot, 'Q′', 'gold', -13, -10, reveal));
  }
  return {
    rect: [0.53, 0.01, 0.465, 0.98],
    eye: [0, 0, 1],
    up: [0, 1, 0],
    target: [2.4, 1.9, 0],
    radius: 3.62,
    lines,
    points,
    labels,
    handles:
      reveal === 1 && state.segmentDone === 0
        ? [
            {
              at: p,
              tone: 'teal',
              move: (hand, initial) => segmentPair(initial.s + hand.deltaAlong(lower(0), lower(1))),
            },
          ]
        : [],
  };
}
