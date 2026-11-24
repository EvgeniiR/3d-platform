import { length, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import type { DiagramHandle, DiagramLine, DiagramPoint, DiagramLabel, DiagramFrame } from '../../stage/diagram';
import { IN_PLANE_DIRECTIONS, M, constrainInPlane, planeSection, sampleInPlane } from './model';
import { arrow, dotMark, label, stroke } from './rulers';

function directionHandle(point: Vec, s: State): DiagramHandle {
  return {
    at: point,
    tone: 'gold',
    label: 'P',
    move(hand) {
      const at = hand.onPlane(M, planeSection(s.height).normal);
      return at ? constrainInPlane(at, s.height) : {};
    },
  };
}

/** The two views share the vector and its components. The yz view discards only the x component. */
export function drawPlaneDirection(s: State, side: boolean, branch?: string) {
  const at = sampleInPlane(s.planeX, s.planeT, s.height);
  const [, y, z] = at;
  const q: Vec = [0, y, z];
  const base: Vec = [0, y, 0];
  const lines: DiagramLine[] = [];
  const labels: DiagramLabel[] = [];
  const points: DiagramPoint[] = [];
  const handles: DiagramHandle[] = [];
  const color = 'gold';
  if (side) {
    if (s.planeT > 0.01) {
      lines.push(arrow(M, q, color, 4.9), stroke(M, base, 'teal', 3.2), stroke(base, q, 'blue', 3.2, true));
      points.push(dotMark(q, color, 5));
      labels.push(label(q, s.planeX === 0 ? 'P' : 'P₀', [-12, -18], color));
      labels.push(label([0, y * 0.56, 0], 'Δy', [0, 18], 'teal', 19));
      labels.push(label([0, y, z * 0.53], 'Δz', [20, -1], 'blue', 19));
    } else if (s.planeT === 0) {
      labels.push(label(M, 'P₀ = M', [25, -24], color, 20));
    }
  } else {
    if (length(at) > 1e-6) lines.push(arrow(M, at, color, 4.7));
    if (Math.abs(s.planeX) > 0.01 && s.planeT > 0.01) {
      lines.push(stroke(q, at, 'copper', 2.5, true));
      // Keep the key fixed above the spatial view while the point and its label follow the hand.
      labels.push(label([0, 1.55, 3.71], 'Пунктир · Δx', [0, -19], 'copper', 20));
    }
    if (s.normal === 1 && !branch) handles.push(directionHandle(at, s));
    if (!handles.length) {
      points.push(dotMark(at, color, 5));
      labels.push(label(at, 'P', [10, -12], color, 23));
    }
  }
  return { lines, labels, points, handles };
}

export function directionChoices(s: State): NonNullable<DiagramFrame['choices']> {
  return [
    {
      label: 'Направление в плоскости',
      options: IN_PLANE_DIRECTIONS.map(({ id, label, x, t }) => ({
        id,
        label,
        set: { planeX: x, planeT: t },
        selected: Math.abs(s.planeX - x) < 1e-8 && Math.abs(s.planeT - t) < 1e-8,
      })),
    },
  ];
}
