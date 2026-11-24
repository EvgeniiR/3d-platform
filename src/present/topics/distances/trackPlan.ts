import type { State } from '../../engine/timeline';
import type { DiagramView } from '../../stage/diagram';
import { dashed, label, line, point } from './drawing';
import { lower, M, project, trackPair, upper } from './model';

/** Orthographic plan of α at a fixed world scale. Neither b nor Q belongs in this view. */
export function trackPlan(state: State): DiagramView {
  const { s, t, p, foot, shadow } = trackPair(state);
  const pair = state.pairVisible;
  const aStart = lower(-5.8);
  const aEnd = lower(5.8);
  const bStart = project(upper(-5.8));
  const bEnd = project(upper(5.8));
  const lines = [line(aStart, aEnd, 'teal', 3), dashed(bStart, bEnd, 1, 'copper')];
  const points = [point(M, 'gold', 5, state.meeting)];
  const labels = [
    { ...label([0, 6.32, 0], 'В плоскости α', 'ink', 0, 0), size: 23 },
    label(aEnd, 'a', 'teal', 10, -12),
    label(bStart, 'b′', 'copper', -12, 13),
  ];
  const meetingName = s === 0 && t === 0 ? 'M = P = Q′' : s === 0 ? 'M = P' : t === 0 ? 'M = Q′' : 'M';
  labels.push(label(M, pair > 0.5 ? meetingName : 'M', 'gold', -20, 17, state.meeting));
  if (pair > 0) {
    if (shadow > 1e-9) lines.push(line(p, foot, 'teal', 4.1, pair));
    if (s !== 0) {
      points.push(point(p, 'teal', 4.7, pair));
      labels.push(label(p, 'P', 'teal', s < 0 ? -4 : 10, 17, pair));
    }
    if (t !== 0) {
      points.push(point(foot, 'copper', 4.7, pair));
      labels.push(label(foot, 'Q′', 'copper', 14, t < 0 ? -11 : -7, pair));
    }
  }
  return {
    rect: [0.62, 0, 0.375, state.profile > 0 ? 1 - 0.49 * state.profile : 1],
    radius: 6.2,
    eye: [0, 0, 1],
    up: [0, 1, 0],
    target: [0, 0.62, 0],
    lines,
    points,
    labels,
  };
}
