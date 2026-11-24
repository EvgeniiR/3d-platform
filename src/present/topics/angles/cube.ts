import { add, cross, mid, scale, sub, unit, type Vec } from '../../../geometry/vec';
import { mix } from '../../fx/geo';
import type { State } from '../../engine/timeline';
import {
  arc,
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramView,
} from '../../stage/diagram';
import { degreeText, point, stroke, tag } from './drawing';
import { clamp, CUBE, CUBE_FACES, CUBE_VERTICES, lineCopy, unfoldLeft } from './model';

function equalityMark(a: Vec, b: Vec, visible: number): DiagramLine {
  const perpendicular = unit(cross([1, 1, 1], sub(b, a)))!;
  const centre = mid(a, b);
  return stroke(add(centre, scale(perpendicular, -0.14)), add(centre, scale(perpendicular, 0.14)), 'gold', 3.2, visible);
}

export function cubeFrame(s: State, step: string): DiagramFrame {
  const { A, B, C, D, E, F } = CUBE;
  const unfolded = unfoldLeft(s.unfold);
  const left = unfolded.d;
  const lines: DiagramLine[] = [stroke(E, B, 'copper', 3.5)];
  const points: DiagramPoint[] = [point(E, 'ink'), point(B, 'copper')];
  const labels: DiagramLabel[] = [tag(E, 'E', 'ink', [0, -15]), tag(B, 'B', 'copper', [10, 15])];
  const faces: DiagramFace[] = [];
  const handles: DiagramHandle[] = [];
  const rows: Record<string, string> = {};
  const diagonalVis = 1 - s.skewVis;
  if (diagonalVis > 0.01) {
    faces.push(
      { points: [A, B, F, E], tone: 'copper', opacity: (0.19 * (1 - s.triangle) + 0.12 * s.bookAside) * diagonalVis, outline: true },
      {
        points: [A, E, unfolded.h, left],
        tone: 'teal',
        opacity: (0.19 * (1 - s.triangle) + 0.12 * s.bookAside) * diagonalVis,
        outline: true,
      },
    );
    lines.push(stroke(E, left, 'teal', 3.5, diagonalVis));
    points.push({ ...point(left, 'teal'), opacity: diagonalVis });
    labels.push({ ...tag(left, s.unfold > 0.001 ? 'D′' : 'D', 'teal', [-11, 13]), opacity: diagonalVis });
  }
  if (s.triangle > 0.005) {
    const t = s.triangle;
    lines.push(stroke(B, mix(B, D, t), 'gold', 3.2, t));
    faces.push({ points: [E, B, D], tone: 'gold', opacity: t * 0.19 });
    lines.push(equalityMark(E, B, t), equalityMark(E, D, t), equalityMark(B, D, t));
  }
  if (s.triangle > 0.8 || s.bookAside > 0.8) {
    const atE = Math.abs(unfolded.angle - 90) < 1e-7 ? rightAngle(E, B, left, 0.26, 'gold') : arc(E, B, left, 0.46, 'gold');
    lines.push({ ...atE, width: 2.5 });
    rows.diagonals = degreeText(unfolded.angle);
  }
  if (s.skewVis > 0.005) {
    const copy = lineCopy(s.crossing, s.transport);
    // Both incident faces of the bottom rear edge face away from every camera on this shot.
    lines.push({ ...stroke(D, C, 'teal', 3.3, s.skewVis), dashed: true });
    points.push({ ...point(D, 'teal'), opacity: s.skewVis }, { ...point(C, 'teal'), opacity: s.skewVis });
    labels.push({ ...tag(D, 'D', 'teal', [-10, -12]), opacity: s.skewVis }, { ...tag(C, 'C', 'teal', [11, -10]), opacity: s.skewVis });
    if (s.squareRule > 0.005) {
      lines.push(stroke(A, B, 'teal', 2.7, s.squareRule));
      faces.push({ points: [A, B, F, E], tone: 'copper', opacity: 0.13 * s.squareRule });
      labels.push({ ...tag(A, 'A', 'teal', [-11, 10]), opacity: s.squareRule });
    }
    if (s.transport > 0.005) {
      lines.push(
        { ...stroke(D, copy.left, 'muted', 1.2), dashed: true },
        { ...stroke(C, copy.right, 'muted', 1.2), dashed: true },
        { ...stroke(copy.left, copy.right, 'teal', 3.2), arrow: true },
      );
      if (s.transport > 0.9999) {
        const nearB = s.crossing > 0.6;
        lines.push({ ...arc(copy.at, nearB ? E : B, nearB ? copy.left : copy.right, 0.67, 'gold'), width: 2.8 });
        rows.skew = '45°';
        points.push(point(copy.at, 'gold'));
        labels.push(tag(copy.at, 'P', 'gold', [3, 18]));
        if (step === 'skew-lines') {
          handles.push({
            at: copy.at,
            tone: 'gold',
            move: (hand, initial) => ({ crossing: clamp(initial.crossing + hand.deltaAlong(E, B), 0.15, 0.85) }),
          });
        }
      }
    }
  }
  const baseEye: Vec = [-3.5, -5.2, 3.1];
  // The higher right-hand view keeps the complete rear edge DC clear of the front diagonal EB.
  const foldedEye = mix(baseEye, [2, -3.5, 6], s.skewVis);
  const eye = mix(foldedEye, [0.1, -5.3, 2.1], s.unfold);
  const centre: Vec = [0, 0, 1.1];
  const opacity = (0.23 - 0.07 * s.faceOn) * (1 - s.bookAside);
  const radius = 2.4 - 0.22 * s.faceOn + 0.15 * s.unfold;
  const views: DiagramView[] = [
    {
      rect: [0, 0, 1 - 0.46 * s.faceOn - 0.41 * s.squareRule, 1],
      radius,
      target: add(centre, [-s.unfold, -0.65 * s.unfold, 0]),
      eye,
      solids: opacity < 0.002 ? [] : [{ vertices: CUBE_VERTICES, faces: CUBE_FACES, tone: 'muted', opacity }],
      faces,
      lines,
      labels,
      points,
      handles,
    },
  ];
  if (s.faceOn > 0.005) {
    const t = s.faceOn;
    const triangleCentre = scale(add(add(E, B), D), 1 / 3);
    const up = unit([-1, -1, 2])!;
    views.push({
      rect: [0.56, 0.06, 0.43, 0.88],
      target: triangleCentre,
      eye: [-1, -1, -1],
      up,
      radius: 2.24,
      faces: [{ points: [E, B, D], tone: 'gold', opacity: 0.17 * t }],
      lines: [
        stroke(E, B, 'copper', 3.6),
        stroke(E, D, 'teal', 3.6),
        stroke(B, D, 'gold', 3.6),
        equalityMark(E, B, 1),
        equalityMark(E, D, 1),
        equalityMark(B, D, 1),
        arc(E, B, D, 0.52, 'gold'),
      ].map((line) => ({ ...line, opacity: t })),
      labels: [
        tag(E, 'E', 'ink', [0, -16]),
        tag(B, 'B', 'copper', [10, 13]),
        tag(D, 'D', 'teal', [-10, 13]),
        tag(add(E, scale(up, -0.88)), '60°', 'gold', [0, 0]),
        { ...tag(add(triangleCentre, scale(up, -1.57)), 'Треугольник BED', 'ink', [0, 0]), size: 22 },
      ].map((label) => ({ ...label, opacity: t })),
    });
  }
  if (s.squareRule > 0.005) {
    const t = s.squareRule;
    const strokes = [
      stroke(A, B, 'teal', 3.6),
      stroke(B, F, 'ink', 2.5),
      stroke(F, E, 'ink', 2.5),
      stroke(E, A, 'ink', 2.5),
      stroke(E, B, 'copper', 3.6),
      rightAngle(B, A, F, 0.16, 'ink'),
    ];
    const squareLabels = [
      tag(A, 'A', 'teal', [-8, 11]),
      tag(B, 'B', 'ink', [9, 11]),
      tag(F, 'F', 'ink', [9, -10]),
      tag(E, 'E', 'copper', [-8, -11]),
      { ...tag([0, A[1], 2.72], 'Квадрат ABFE', 'ink', [0, 0]), size: 23 },
    ];
    if (s.bisect > 0.005) {
      strokes.push({ ...arc(B, A, E, 0.64, 'gold'), opacity: s.bisect }, { ...arc(B, E, F, 0.8, 'gold'), opacity: s.bisect });
      const labelAt = (angle: number): Vec => [B[0] - 1.14 * Math.cos(angle), B[1], 1.14 * Math.sin(angle)];
      squareLabels.push(
        ...[Math.PI / 8, (3 * Math.PI) / 8].map((a) => ({ ...tag(labelAt(a), '45°', 'gold', [0, 0]), opacity: s.bisect, size: 20 })),
      );
    }
    views.push({
      rect: [0.61, 0.05, 0.38, 0.88],
      target: [0, A[1], 1.23],
      eye: [0, -1, 0],
      up: [0, 0, 1],
      radius: 1.64,
      faces: [{ points: [A, B, F, E], tone: 'copper', opacity: 0.16 * t }],
      lines: strokes.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * t })),
      labels: squareLabels.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * t })),
    });
  }
  return {
    views,
    rows,
    instruction: step === 'skew-lines' ? 'Перемещайте P по диагонали EB.' : undefined,
  };
}
