import { add, dist, mid, scale, sub, unit, type Vec } from '../../../geometry/vec';
import { mix } from '../../fx/geo';
import type { State } from '../../engine/timeline';
import {
  arc,
  rightAngle,
  type DiagramChoiceGroup,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramView,
} from '../../stage/diagram';
import { comparisonPlate } from './angleComparison';
import { degreeText, point, stroke, tag } from './drawing';
import { clamp, degrees, inclination, O, radians, ROD_LENGTH, snap } from './model';

function orbit(radius: number, vertical: boolean): Vec[] {
  const start = vertical ? 0 : -180;
  const end = vertical ? 90 : 180;
  return Array.from({ length: 33 }, (_, i) => {
    const t = radians(start + ((end - start) * i) / 32);
    return [radius * Math.cos(t), vertical ? 0 : radius * Math.sin(t), vertical ? radius * Math.sin(t) : 0];
  });
}

function sideProfile(a: Vec, foot: Vec, lift: number, visibility: number): DiagramView {
  const flat = a[2] < 1e-7;
  const upright = foot[0] < 1e-7;
  const lifted = lift > 0.0001;
  const aTop = add(a, [0, 0, lift]);
  const oTop: Vec = [0, 0, lift];
  const base: Vec = [-0.4, 0, 0];
  const guide: Vec = [0.85, 0, 0];
  const lines: DiagramLine[] = [{ ...stroke(base, [2.56, 0, 0], 'blue', 2.1), dashed: true }, stroke(oTop, aTop, 'copper', 3.6)];
  const labels: DiagramLabel[] = [
    { ...tag([1.08, 0, 2.65], 'Вид сбоку', 'ink', [0, 0]), size: 22 },
    tag(O, upright ? 'O = H' : 'O', 'ink', [-9, 15]),
    tag(aTop, lifted ? 'A′' : flat ? 'A = H' : 'A', 'copper', [9, -14]),
  ];
  const faces: DiagramFace[] = [];
  if (!upright && (!flat || lifted)) {
    lines.push(stroke(O, foot, 'teal', 3.1), { ...stroke(foot, aTop, 'gold', 2.1), dashed: true });
    labels.push(tag(foot, 'H', 'teal', [9, 15]));
    const markSize = Math.min(0.17, 0.42 * foot[0], 0.42 * aTop[2]);
    if (markSize > 0.023) lines.push(rightAngle(foot, O, aTop, markSize, 'gold'));
  }
  if (!flat && !upright) {
    faces.push({ points: [O, foot, a], tone: 'teal', opacity: 0.16 * visibility });
    lines.push(arc(O, foot, a, 0.47, 'teal'));
  }
  if (upright) lines.push(rightAngle(O, guide, aTop, 0.22, 'gold'));
  if (lifted) {
    lines.push({ ...stroke(O, oTop, 'gold', 2.1), dashed: true });
    labels.push(tag(oTop, 'O′', 'copper', [-9, -13]));
  }
  return {
    rect: [0.52, 0.07, 0.47, 0.86],
    target: [1.08, 0, 1.1],
    eye: [0, -1, 0],
    radius: 1.76,
    faces,
    lines: lines.map((line) => ({ ...line, opacity: (line.opacity ?? 1) * visibility })),
    labels: labels.map((label) => ({ ...label, opacity: visibility })),
  };
}

function rayChoices(bearing: number): DiagramChoiceGroup {
  return {
    label: 'Направление луча OQ',
    options: [
      { id: 'ray-along', label: 'Вдоль OH', set: { bearing: 0 }, selected: bearing === 0 },
      { id: 'ray-across', label: 'Поперёк OH', set: { bearing: 90 }, selected: Math.abs(bearing) === 90 },
      { id: 'ray-opposite', label: 'Против OH', set: { bearing: 180 }, selected: Math.abs(bearing) === 180 },
    ],
  };
}

function elevationChoices(elevation: number): DiagramChoiceGroup {
  return {
    label: 'Положение прямой OA',
    options: [
      { id: 'elevation-flat', label: 'В плоскости', set: { elevation: 0 }, selected: elevation === 0 },
      { id: 'elevation-inclined', label: 'Наклонная OA', set: { elevation: 45 }, selected: elevation === 45 },
      { id: 'elevation-upright', label: 'Перпендикуляр', set: { elevation: 90 }, selected: elevation === 90 },
    ],
  };
}

export function inclinationFrame(s: State, step: string): DiagramFrame {
  const { a, foot, q, projected, comparison } = inclination(s.elevation, s.bearing);
  const flat = s.elevation < 1e-7;
  const upright = s.elevation > 90 - 1e-7;
  const comparisonRadius = upright ? 2.38 : 2.38 + (projected - 2.38) * s.equalRadii;
  const comparisonEnd = scale(unit(q)!, comparisonRadius);
  const faces: DiagramFace[] = [
    {
      points: [
        [-2.57, -2.57, 0],
        [2.65, -2.57, 0],
        [2.65, 2.57, 0],
        [-2.57, 2.57, 0],
      ],
      tone: 'blue',
      opacity: 0.25,
      outline: true,
    },
  ];
  const lifted = s.parallelLift > 0.0001;
  const highO: Vec = [0, 0, s.parallelLift];
  const highA = add(a, highO);
  const lines: DiagramLine[] = [stroke(highO, highA, 'copper', 3.8)];
  const points: DiagramPoint[] = [point(O, 'ink'), point(highA, 'copper')];
  const labels: DiagramLabel[] = [
    tag(O, upright && s.foot > 0.99 ? 'O = H' : 'O', 'ink', [-13, 15]),
    tag(highA, lifted ? 'A′' : flat && s.foot > 0.99 ? 'A = H' : 'A', 'copper', [7, -16]),
    tag([2.61, 2.35, 0], 'π', 'blue', [4, 0]),
  ];
  if (lifted) {
    lines.push({ ...stroke(O, highO, 'gold', 1.8), dashed: true }, { ...stroke(foot, highA, 'gold', 1.8), dashed: true });
    if (s.parallelLift > 0.12) lines.push(rightAngle(foot, O, highA, 0.12, 'gold'));
    points.push(point(highO, 'copper'), point(foot, 'teal'));
    labels.push(tag(highO, 'O′', 'copper', [-12, -10]), tag(foot, 'H', 'teal', [10, 16]));
  }
  // The proof asks for a geometric justification. Its two measured answers return only after the second Check.
  const showMeasures = s.proofActive < 0.005 || s.proofAnswer > 0.99;
  const rows: Record<string, string> = {};
  const handles: DiagramHandle[] = [];
  if (s.foot > 0.005) {
    const v = s.foot;
    if (!flat) lines.push({ ...stroke(a, mix(a, foot, v), 'gold', 2, v * (1 - s.proofTriangle)), dashed: true });
    if (!upright) {
      lines.push(stroke(O, mix(O, foot, v), 'teal', 3.1, v));
      if (!flat) {
        faces.push({ points: [O, foot, a], tone: 'teal', opacity: 0.12 * v });
        // Limit the right-angle mark to the remaining sides near a coincident endpoint.
        const size = Math.min(0.18, 0.43 * projected, 0.43 * a[2]);
        if (size > 0.025) lines.push({ ...rightAngle(foot, O, a, size, 'gold'), opacity: v * (1 - s.proofTriangle) });
        lines.push({ ...arc(O, foot, a, 0.47, 'teal'), width: 2.4, opacity: v * (1 - s.compare) });
        labels.push({ ...tag(foot, 'H', 'teal', [10, 15]), opacity: v });
        points.push({ ...point(foot, 'teal'), opacity: v });
      }
    } else {
      // The vertical rod makes a right angle with every line in the plane through O.
      const guide: Vec = [0.9, 0, 0];
      lines.push({ ...stroke(O, guide, 'muted', 2.1), dashed: true }, rightAngle(O, guide, a, 0.22, 'gold'));
    }
    if (showMeasures && v > 0.99) rows.inclination = degreeText(s.elevation);
  }
  if (s.compare > 0.005) {
    const v = s.compare;
    lines.push(
      { points: orbit(comparisonRadius, false), tone: 'gold', dashed: true, opacity: v * 0.48 },
      { ...stroke(O, comparisonEnd, 'gold', 2.6, v), arrow: true },
    );
    labels.push({ ...tag(comparisonEnd, 'Q', 'gold', [11, -12]), opacity: v });
    if (showMeasures && v > 0.99) rows.comparison = degreeText(comparison);
    if (step === 'choose-ray') {
      handles.push({
        at: comparisonEnd,
        tone: 'gold',
        move: (hand, initial) => {
          const p = hand.onPlane(O, [0, 0, 1]);
          return { bearing: p ? snap(degrees(Math.atan2(p[1], p[0])), [-180, -90, 0, 90, 180], 3) : initial.bearing };
        },
      });
    }
  }
  if (step === 'vertical' && s.verticalLab > 0.01) {
    lines.push({ points: orbit(ROD_LENGTH, true), dashed: true, tone: 'copper', opacity: 0.45 * s.verticalLab });
    handles.push({
      at: a,
      tone: 'copper',
      move: (hand, initial) => {
        const p = hand.onPlane(O, [0, 1, 0]);
        return { elevation: p ? snap(clamp(degrees(Math.atan2(p[2], p[0])), 0, 90), [0, 30, 45, 60, 90], 2.25) : initial.elevation };
      },
      settle: (held) => ({
        held: { elevation: held.elevation },
        answer:
          held.elevation === 90
            ? 'Перпендикуляр проектируется в точку O. Его угол с плоскостью равен 90°.'
            : held.elevation === 0
              ? 'Прямая лежит в плоскости. Её угол с этой плоскостью равен 0°.'
              : 'У наклонной есть ненулевая проекция. Угол между OA и OH измеряет её наклон к плоскости.',
      }),
    });
  }
  const instruction =
    step === 'choose-ray'
      ? 'Потяните за Q, чтобы повернуть луч в плоскости.'
      : step === 'vertical'
        ? 'Поднимайте или опускайте A.'
        : undefined;
  const focus = s.proofView;
  const planeBack = unit(sub(comparisonEnd, foot));
  // With global z up, this line of sight makes HQ horizontal and HA vertical at their true lengths.
  const squareEye: Vec = planeBack ? [planeBack[1], -planeBack[0], 0] : [0, -1, 0];
  const centre = mid(mid(foot, comparisonEnd), add(mid(foot, comparisonEnd), [0, 0, a[2]]));
  const soften = <T extends { opacity?: number }>(item: T): T => ({ ...item, opacity: (item.opacity ?? 1) * (1 - focus) });
  const mainLines = lines.map(soften);
  const mainFaces = faces.map(soften);
  const mainLabels = labels.map((label) => (['A', 'H', 'Q'].includes(String(label.text)) ? label : soften(label)));
  const mainPoints = points.map(soften);
  if (s.proofTriangle > 0.005 && planeBack && a[2] > 1e-7) {
    const v = s.proofTriangle;
    mainLines.push(stroke(a, foot, 'teal', 3.4, v), stroke(foot, comparisonEnd, 'ink', 2.6, v), stroke(a, comparisonEnd, 'gold', 3.5, v), {
      ...rightAngle(foot, a, comparisonEnd, Math.min(0.25, a[2] / 3, dist(foot, comparisonEnd) / 3), 'ink'),
      opacity: v * s.rightKnown,
    });
    mainFaces.push({ points: [a, foot, comparisonEnd], tone: 'teal', opacity: 0.11 * v });
    mainPoints.push(...[point(a, 'copper'), point(foot, 'teal'), point(comparisonEnd, 'gold')].map((p) => ({ ...p, opacity: v })));
    if (focus > 0.005) {
      mainLabels.push(
        { ...tag(add(centre, [0, 0, 1.44]), 'Треугольник AHQ', 'ink', [0, 0]), opacity: focus },
        { ...tag(add(centre, [0, 0, -1.24]), s.rightKnown > 0.99 ? '∠AHQ = 90°, AQ > AH' : 'AH ⟂ π', 'ink', [0, 0]), opacity: focus },
      );
    }
  }
  const main: DiagramView = {
    rect: [0, 0, 1 - Math.max(0.505 * s.compare, 0.5 * s.projectionProfile), 1],
    target: mix([0.16, 0, 0.69], centre, focus),
    eye: mix([3, -6.4, 3.3], scale(squareEye, 7), focus),
    radius: 2.72 - 1.03 * focus,
    faces: mainFaces,
    lines: mainLines,
    labels: mainLabels,
    points: mainPoints,
    handles,
  };
  const views: DiagramView[] = [main];
  if (s.projectionProfile > 0.005) views.push(sideProfile(a, foot, s.parallelLift, s.projectionProfile));
  if (s.compare > 0.005 && dist(O, comparisonEnd) > 1e-7) {
    views.push(comparisonPlate(a, foot, comparisonEnd, s.elevation, comparison, s.compare, s.equalRadii, s.oppositeSides, showMeasures));
  }
  const choices =
    step === 'choose-ray' && s.proofActive < 0.005
      ? [rayChoices(s.bearing)]
      : step === 'vertical' && s.verticalLab > 0.99
        ? [elevationChoices(s.elevation)]
        : undefined;
  return { views, rows, instruction, choices };
}
