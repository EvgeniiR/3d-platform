import { add, cross, dot, mid, scale, sub, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramText,
  type DiagramView,
} from '../../stage/diagram';
import {
  A,
  B,
  C,
  HEIGHT,
  HEIGHT_RANGE,
  M,
  PRISM_EYE,
  TRANSFER_HEIGHT,
  UP,
  clamp,
  detent,
  onRay,
  planeSection,
  prismFaces,
  prismVertices,
  sampleInPlane,
  top,
} from './model';
import { directionChoices, drawPlaneDirection } from './planeDirection';
import { namedLength, triple, valueOf } from './readings';
import { arrow, dotMark, label, polygon, rulers, stroke } from './rulers';

const [MIN_H, MAX_H] = HEIGHT_RANGE;
const X: Vec = [1, 0, 0];
const Y: Vec = [0, 1, 0];
const diagonalAxis: Vec = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
const REFERENCE_SECTION = planeSection(HEIGHT);

interface Drawing {
  lines: DiagramLine[];
  faces: DiagramFace[];
  points: DiagramPoint[];
  labels: DiagramLabel[];
  handles: DiagramHandle[];
}

/** The 120° cyclic rotation carries the top view (x, y) to the side view (y, z). */
function sideDirection(vector: Vec, t: number): Vec {
  if (t === 1) return [vector[2], vector[0], vector[1]];
  const a = (t * 2 * Math.PI) / 3;
  return add(
    add(scale(vector, Math.cos(a)), scale(cross(diagonalAxis, vector), Math.sin(a))),
    scale(diagonalAxis, dot(diagonalAxis, vector) * (1 - Math.cos(a))),
  );
}

function liftHandle(peak: Vec): DiagramHandle {
  return {
    at: peak,
    tone: 'teal',
    label: 'C′',
    move(hand, initial) {
      const change = hand.deltaAlong(C, top(C, 1));
      return { height: detent(clamp(initial.height + change, MIN_H, MAX_H), [1, 2, 3, 4, 5, 6], 0.055) };
    },
  };
}

function drawSection(s: State, step: string, side: boolean, drawing: Drawing) {
  const { lines, faces, labels, points } = drawing;
  const peak = top(C, s.height);
  const upperM = top(M, s.height);
  const axesVisible = step === 'plane' || step === 'normal';
  if (!side) {
    faces.push(polygon([A, B, peak], 'teal', step === 'normal' ? 0.37 : 0.28));
    lines.push(stroke(A, B, 'copper', 3), stroke(A, peak, 'teal', 2.7), stroke(B, peak, 'teal', 2.7));
    points.push(dotMark(A), dotMark(B));
    labels.push(label(A, 'A', [-16, 13]), label(B, 'B', [12, 14]));
    if (axesVisible) {
      const axes = rulers(M, X, Y, [2.59, 1.35, 1.57], false);
      lines.push(...axes.lines);
      labels.push(...axes.labels);
    }
  }
  lines.push(stroke(M, C, 'teal', 2.35), stroke(C, peak, 'blue', 2.35), stroke(M, peak, 'teal', side ? 3.5 : 2.8));
  if (step === 'plane' || step === 'foot') {
    const fade = (side ? 0.12 : 0.2) * s.slice;
    faces.push(polygon([M, C, peak, upperM], 'gold', fade));
    lines.push(
      { ...stroke(M, upperM, 'blue', 1.6, true), opacity: s.slice },
      { ...stroke(upperM, peak, 'blue', 1.6, true), opacity: s.slice },
    );
    if (side) labels.push({ ...label(upperM, 'M′', [-18, -8]), opacity: s.slice });
  }
  if (side && s.slice > 0.92) {
    if (axesVisible) {
      lines.push(arrow(M, [0, 4.22, 0], 'teal', 2.2), arrow(M, [0, 0, 2.83], 'blue', 2.2));
      labels.push(label([0, 4.22, 0], 'y', [14, 4], 'teal'), label([0, 0, 2.83], 'z', [-9, -12], 'blue'));
    }
    if (step === 'plane' || step === 'height' || step === 'section') {
      lines.push(rightAngle(C, M, peak, 0.22, 'ink'));
      labels.push(
        label(step === 'height' ? scale(C, 0.72) : mid(M, C), 'MC = 2√3', [0, 24], 'teal', 19),
        label(mid(C, peak), namedLength('CC′', s.height), [51, 3], 'blue', 19),
      );
    }
  }
}

function drawTrace(s: State, side: boolean, drawing: Drawing) {
  const { lines, labels, points } = drawing;
  if (s.trace <= 0) return;
  const q = sampleInPlane(0, 0.56 * s.trace, s.height);
  const base: Vec = [0, q[1], 0];
  const onZ: Vec = [0, 0, q[2]];
  lines.push(stroke(base, q, 'blue', 2.6, true), stroke(onZ, q, 'teal', 2.6, true));
  points.push(dotMark(q, 'gold'));
  if (side) labels.push(label(q, 'Q', [-9, -17], 'gold'));
  if (!side && s.extend > 0) {
    const range = (2 - 2 * (q[2] / s.height)) * s.extend;
    const to: Vec = [range, q[1], q[2]];
    lines.push(stroke([-range, q[1], q[2]], q, 'gold', 3.1), arrow(q, to, 'gold', 3.9));
    points.push(dotMark(to, 'gold'));
    labels.push({ ...label(to, 'x', [13, 6], 'gold'), opacity: s.extend });
  }
}

function drawNormal(s: State, side: boolean, drawing: Drawing, projectionOnly: boolean) {
  const { lines, labels } = drawing;
  const { peak, normal, diagonal } = planeSection(s.height);
  const actualLength = 2 - s.unit;
  const direction = scale(normal, s.flip);
  const end = onRay(M, direction, actualLength * s.normal);
  if (s.ghost > 0) lines.push({ ...stroke(M, onRay(M, normal, 2), 'muted', 2.5, true), opacity: 0.75 * s.ghost });
  if (s.normal <= 0) return;
  lines.push(arrow(M, end, 'red', side ? 4.1 : 3.7));
  if (s.unit === 0 || s.unit === 1) {
    const offset: [number, number] = s.flip < 0 ? [-25, -17] : [18, 15];
    labels.push({ ...label(end, s.unit === 1 ? 'e' : s.flip === -1 ? '−n' : 'n', offset, 'red', 24), opacity: s.normal });
  }
  if (!projectionOnly) {
    lines.push({ ...rightAngle(M, peak, onRay(M, direction, 1), 0.24, 'red'), opacity: s.normal });
    if (!side) lines.push({ ...rightAngle(M, B, onRay(M, direction, 1), 0.26, 'red'), opacity: s.normal });
  } else if (s.unit < 1) {
    const half = onRay(M, normal, 1);
    const along = scale(peak, 0.11 / diagonal);
    lines.push({ ...stroke(sub(half, along), add(half, along), 'red', 2.4), opacity: 1 - s.unit });
  }
}

function drawPerpendicular(s: State, step: string, side: boolean, drawing: Drawing) {
  const { lines, labels, points } = drawing;
  const { peak, foot } = planeSection(s.height);
  const progress = step === 'height' ? s.heightRead : s.foot;
  if (progress <= 0) return;
  const end = add(C, scale(sub(foot, C), progress));
  lines.push(stroke(C, end, 'copper', 4.35));
  if (progress > 0.99) {
    lines.push(rightAngle(foot, C, peak, 0.19, 'copper'));
    points.push(dotMark(foot, 'copper', 5));
    labels.push(label(foot, 'F', [-12, -19], 'copper'));
  }
  if (step === 'foot' && !side && s.across > 0) {
    const span = 1.12 * s.across;
    const p = onRay(foot, X, span);
    lines.push(stroke(onRay(foot, X, -span), p, 'gold', 3, true), rightAngle(foot, p, C, 0.22, 'gold'));
    labels.push(label(p, 'ℓ ∥ AB', [21, -13], 'gold', 20));
  }
}

function drawProjection(s: State, side: boolean, drawing: Drawing) {
  const { lines, points, labels } = drawing;
  const { foot, normal, byNormal } = planeSection(s.height);
  if (s.decompose > 0) {
    const first = Math.min(1, 2 * s.decompose);
    const second = Math.max(0, 2 * s.decompose - 1);
    lines.push(arrow(M, scale(foot, first), 'teal', 4.6));
    if (second > 0) {
      const fc = sub(C, foot);
      const start = scale(foot, 1 - s.project);
      lines.push(arrow(foot, add(foot, scale(fc, second)), 'copper', 3.9));
      if (s.project > 0) {
        lines.push(arrow(start, add(start, scale(fc, second)), 'red', 4.6));
        const g = onRay(M, normal, byNormal);
        lines.push({ ...stroke(C, g, 'muted', 2, true), opacity: s.project });
        if (s.project > 0.98 && side) {
          points.push(dotMark(g, 'red'));
          labels.push(label(g, 'G', [13, 14], 'red'));
          lines.push(rightAngle(g, C, M, 0.18, 'red'));
        }
      }
    }
  }
}

function drawArea(s: State, side: boolean, drawing: Drawing) {
  const { lines, faces, labels } = drawing;
  const { peak, foot, diagonal } = planeSection(s.height);
  faces.push(polygon([M, C, peak], 'gold', side ? 0.28 : 0.18));
  const base = s.areaBase;
  lines.push(
    { ...stroke(M, C, 'gold', 4.5), opacity: 1 - base },
    { ...stroke(C, peak, 'copper', 4.5), opacity: 1 - base },
    { ...stroke(M, peak, 'gold', 4.5), opacity: base },
    { ...stroke(C, foot, 'copper', 4.5), opacity: base },
  );
  if (side) labels.push(label(scale(peak, 0.36), namedLength('MC′', diagonal), [-14, -26], 'gold', 21));
}

function drawHeight(s: State, side: boolean, drawing: Drawing) {
  const { lines, labels, handles } = drawing;
  const peak = top(C, s.height);
  if (s.height !== HEIGHT) {
    lines.push(stroke(M, REFERENCE_SECTION.peak, 'muted', 2.5, true));
    if (s.heightRead > 0) lines.push({ ...stroke(C, REFERENCE_SECTION.foot, 'muted', 2.8, true), opacity: s.heightRead });
    if (side && Math.abs(s.height - HEIGHT) > 0.6) labels.push(label(REFERENCE_SECTION.peak, 'Исходная высота · 2', [89, 3], 'muted', 18));
  }
  if (side && s.heightRead === 1) {
    const section = planeSection(s.height);
    const raised = s.height >= HEIGHT;
    // When their tips nearly meet, a single label keeps the common direction readable.
    if (dot(section.normal, REFERENCE_SECTION.normal) < Math.cos(Math.PI / 18)) {
      lines.push({ ...arrow(M, REFERENCE_SECTION.normal, 'muted', 2.6), dashed: true });
      labels.push(label(REFERENCE_SECTION.normal, 'e₀', [7, raised ? 11 : -13], 'muted', 20));
    }
    lines.push(arrow(M, section.normal, 'red', 3.5));
    labels.push(
      label(section.normal, 'e', [13, raised ? -7 : 12], 'red', 21),
      label(scale(peak, 0.61), namedLength('MC′', section.diagonal), [-22, -18], 'teal', 19),
    );
    lines.push(stroke(top(C, MIN_H), top(C, MAX_H), 'muted', 1.7, true));
    handles.push(liftHandle(peak));
  }
}

function planeView(s: State, step: string, side: boolean, branch?: string): DiagramView {
  const peak = top(C, s.height);
  const height = step === 'height';
  const drawing: Drawing = {
    lines: [],
    faces: [],
    points: [dotMark(C, 'copper'), dotMark(M), dotMark(peak, 'teal')],
    labels: [label(M, 'M', [-21, 21]), label(C, 'C', [13, 16])],
    handles: [],
  };
  const { lines, labels, points, handles } = drawing;
  if (!height || !side || s.heightRead < 1) labels.push(label(peak, 'C′', [2, -19], 'teal'));
  drawSection(s, step, side, drawing);

  if (step === 'plane') drawTrace(s, side, drawing);
  if (step === 'normal') {
    const direction = drawPlaneDirection(s, side, branch);
    lines.push(...direction.lines);
    labels.push(...direction.labels);
    points.push(...direction.points);
    handles.push(...direction.handles);
    drawNormal(s, side, drawing, false);
  }
  if (step === 'foot' || step === 'normal-distance' || height || (step === 'section' && s.areaBase > 0.9))
    drawPerpendicular(s, step, side, drawing);
  if (step === 'normal-distance') {
    if (side && s.project < 0.02) drawNormal(s, true, drawing, true);
    drawProjection(s, side, drawing);
  }
  if (step === 'section') drawArea(s, side, drawing);
  if (height) drawHeight(s, side, drawing);

  if (side) {
    if (step === 'plane' && s.slice > 0.92) labels.push(label([0, 1.72, 3.33], 'Сечение x = 0', [0, -19], 'muted', 20));
    if (step === 'normal') labels.push(label([0, 1.72, 3.33], 'Вид вдоль x', [0, -19], 'muted', 20));
    return {
      ...drawing,
      rect: [0.52, 0, 0.48, 1],
      target: [0, 1.68, height ? 2.73 : 0.97],
      eye: sideDirection(UP, s.slice),
      up: sideDirection(Y, s.slice),
      radius: height ? 4.16 : 3.1,
    };
  }
  return {
    ...drawing,
    rect: [0, 0, 0.52, 1],
    target: [0, 1.55, height ? 2.54 : 0.92],
    eye: PRISM_EYE,
    radius: height ? 4.12 : 3.12,
    solids: [{ vertices: prismVertices(s.height), faces: prismFaces, tone: 'blue', opacity: 0.64, fillOpacity: 0.23 }],
  };
}

function heightReadings(s: State): Record<string, DiagramText> {
  const { coefficients, byNormal, byArea } = planeSection(s.height);
  if (s.heightRead < 0.99) return {};
  const slope = 'y/(2√3) = z/h';
  if (s.height === TRANSFER_HEIGHT)
    return {
      slope,
      plane: '6y − 2√3z = 0',
      normal: triple(coefficients),
      projected: '|6 · 2√3| / (4√3) = 3',
      area: '2√3 · 6 / (4√3) = 3',
    };
  if (s.height === HEIGHT)
    return {
      slope,
      plane: 'y − √3z = 0',
      normal: triple([0, 1, -Math.sqrt(3)]),
      projected: '2√3 / 2 = √3',
      area: '2√3 · 2 / 4 = √3',
    };
  return {
    slope,
    plane: 'hy − 2√3z = 0',
    normal: triple(coefficients),
    projected: valueOf(byNormal),
    area: valueOf(byArea),
  };
}

export function distanceFrame(s: State, step: string, branch?: string): DiagramFrame {
  let rows: Record<string, DiagramText> = {};
  let choices: DiagramFrame['choices'];
  let instruction: DiagramText | undefined;
  if (step === 'plane') {
    if (s.slice === 1) rows.sectionPlane = 'x = 0';
    if (s.trace === 1) rows.slope = 'Δy = 2√3, Δz = 2';
    if (s.extend > 0.99) rows.plane = 'y = √3z';
  } else if (step === 'normal') {
    rows.plane = s.flip > 0 ? 'y − √3z = 0' : '−y + √3z = 0';
    rows.planeVector = triple(sampleInPlane(s.planeX, s.planeT, s.height));
    const coefficients = triple([0, s.flip, -Math.sqrt(3) * s.flip]);
    if (s.normal > 0.99 || branch === 'opposite') {
      rows.normal = coefficients;
      rows.verify = s.flip > 0 ? 'n · (M→P)\n= Δy − √3Δz = 0' : '(−n) · (M→P)\n= −Δy + √3Δz = 0';
      if (!branch) {
        instruction = 'Перетащите P в треугольнике ABC′ или выберите направление.';
        choices = directionChoices(s);
      }
    } else if (s.normalTrial === 1) {
      rows.coefficients = coefficients;
      rows.verify = '√3 − √3 · 1 = 0';
    }
  } else if (step === 'foot') {
    rows.sectionPlane = 'AB ⟂ (MCC′)';
    if (s.foot === 1) rows.directions = 'CF ⟂ MC′';
    if (s.across === 1) {
      rows.verify = 'CF ⟂ ℓ, ℓ ∥ AB';
      rows.projected = 'd(C, ABC′) = CF';
    }
  } else if (step === 'normal-distance') {
    if (s.decompose === 1) rows.sumVectors = '(M→C) = (M→F) + (F→C)';
    if (s.unit === 1) rows.unitVector = 'e = n / √(1 + 3) = n / 2';
    if (s.project === 1) {
      rows.projection = '(M→F) · e = 0';
      rows.projected = '|(M→C) · e| = 2√3 / 2 = √3';
    }
  } else if (step === 'section') {
    rows.hypotenuse = '√(12 + 4) = 4';
    if (s.compare > 0.99) {
      rows.twiceArea = 'MC · CC′ = MC′ · CF';
      rows.area = '2√3 · 2 / 4 = √3';
      choices = [
        {
          label: 'Основание треугольника',
          options: [
            { id: 'leg', label: 'Катет MC', set: { areaBase: 0 }, selected: s.areaBase === 0 },
            { id: 'diagonal', label: 'Гипотенуза MC′', set: { areaBase: 1 }, selected: s.areaBase === 1 },
          ],
        },
      ];
    }
  } else if (step === 'height') {
    rows = heightReadings(s);
    if (s.heightRead === 1) {
      instruction = 'На виде сбоку поднимайте и опускайте вершину C′.';
      choices = [
        {
          label: 'Высота призмы',
          options: [HEIGHT, TRANSFER_HEIGHT].map((height) => ({
            id: String(height),
            label: 'h = ' + height,
            set: { height },
            selected: s.height === height,
          })),
        },
      ];
    }
  }
  return {
    views: [planeView(s, step, false, branch), planeView(s, step, true, branch)],
    rows,
    instruction,
    choices,
  };
}
