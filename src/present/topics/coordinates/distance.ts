import { add, cross, dot, mid, scale, sub, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramHandle,
  type DiagramLine,
  type DiagramText,
  type DiagramView,
} from '../../stage/diagram';
import { A, ALTITUDE, B, C, HEIGHT, M, PRISM_EYE, UP, clamp, detent, onRay, planeSection, prismFaces, prismVertices, top } from './model';
import { triple, valueOf } from './readings';
import { arrow, dotMark, label, polygon, rulers, stroke } from './rulers';

const MAX_H = 4.2,
  MIN_H = 0.75;
const X: Vec = [1, 0, 0],
  Y: Vec = [0, 1, 0];
const diagonalAxis: Vec = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];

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
      return { height: detent(clamp(initial.height + change, MIN_H, MAX_H), [1, 2, 3, 4], 0.055) };
    },
  };
}

function namedLength(name: string, magnitude: number): string {
  const value = valueOf(magnitude);
  return name + (value.startsWith('≈') ? ' ' : ' = ') + value;
}

function planeView(s: State, step: string, side: boolean): DiagramView {
  const { peak, foot, normal, diagonal, byNormal } = planeSection(s.height);
  const upperM = top(M, s.height);
  const symbolicHeight = step === 'height-law';
  const lines: DiagramLine[] = [],
    faces: DiagramFace[] = [];
  const points = [dotMark(C, 'copper'), dotMark(M), dotMark(peak, 'teal')];
  const labels = [label(M, 'M', [-23, 21]), label(C, 'C', [13, 17])];
  const handles: DiagramHandle[] = [];
  if (!side || step !== 'height') labels.push(label(peak, 'C′', [1, -21], 'teal'));
  const deriving = step === 'slice' || step === 'plane' || step === 'normal' || step === 'unit-normal';
  const dimensions = step === 'slice' || step === 'plane' || step === 'section' || step === 'height-law' || step === 'height';

  if (!side) {
    faces.push(polygon([A, B, peak], 'teal', 0.34));
    lines.push(stroke(A, B, 'copper', 3.1), stroke(A, peak, 'teal', 2.8), stroke(B, peak, 'teal', 2.8));
    points.push(dotMark(A), dotMark(B));
    labels.push(
      label(A, 'A', [-16, 13]),
      label(B, 'B', [12, 14]),
      label(add(scale(peak, 0.28), [0.58, 0, 0]), 'ABC′', [12, 10], 'teal', 20),
    );
    if (deriving) {
      const axes = rulers(M, X, Y, [2.55, 1.04, 1.22], false);
      lines.push(...axes.lines);
      labels.push(...axes.labels);
    }
  }
  if (s.slice > 0) {
    const reveal = s.slice;
    if (deriving || step === 'foot') {
      faces.push(polygon([M, C, peak, upperM], 'gold', (side ? 0.1 : 0.19) * reveal));
      lines.push(
        { ...stroke(M, upperM, 'blue', 1.8, true), opacity: reveal },
        { ...stroke(upperM, peak, 'blue', 1.8, true), opacity: reveal },
      );
      if ((side && step === 'slice') || (!side && step === 'foot')) labels.push({ ...label(upperM, 'M′', [-10, -13]), opacity: reveal });
    }
    lines.push({ ...stroke(M, C, 'teal', 2.6), opacity: reveal }, { ...stroke(C, peak, 'blue', 2.6), opacity: reveal });
    if (side && reveal > 0.6) {
      labels.push(label([0, 1.72, 4.58], 'Сечение x = 0', [0, -6], 'muted', 19));
      if (deriving) {
        lines.push(arrow(M, [0, 4.11, 0], 'teal', 2.2), arrow(M, [0, 0, 2.78], 'blue', 2.2));
        labels.push(label([0, 4.11, 0], 'y', [13, 4], 'teal'), label([0, 0, 2.78], 'z', [-7, -13], 'blue'));
      }
    }
  }
  // The same line is the trace of the sloping plane in both views.
  lines.push(stroke(M, peak, 'teal', side ? 3.4 : 3.1));
  if (side && (dimensions || s.triangle > 0)) lines.push(rightAngle(C, M, peak, 0.18, 'ink'));
  if (side && dimensions) {
    labels.push(
      label(mid(M, C), 'MC = 2√3', [0, 27], 'teal', 19),
      label(mid(C, peak), symbolicHeight ? 'CC′ = h' : namedLength('CC′', s.height), [38, 2], 'blue', 19),
    );
  }
  if (step === 'plane' && s.trace > 0) {
    const q = scale(peak, 0.53 * s.trace),
      base: Vec = [0, q[1], 0];
    const onZ: Vec = [0, 0, q[2]];
    lines.push(stroke(base, q, 'blue', 1.8, true), stroke(onZ, q, 'teal', 1.8, true));
    points.push(dotMark(q, 'gold'));
    if (side) labels.push(label(q, 'Q', [-9, -17], 'gold'));
    if (!side && s.extend > 0) {
      const to: Vec = [0.86 * s.extend, q[1], q[2]];
      lines.push(arrow(q, to, 'gold', 3.5));
      points.push(dotMark(to, 'gold'));
    }
  }
  if (!symbolicHeight && (s.normal > 0 || s.ghost > 0)) {
    const originalLength = 2,
      actualLength = originalLength + (1 - originalLength) * s.unit;
    const dir = scale(normal, s.flip),
      end = onRay(M, dir, actualLength * s.normal);
    if (s.ghost > 0) lines.push({ ...stroke(M, onRay(M, normal, originalLength), 'muted', 2.3, true), opacity: 0.75 * s.ghost });
    if (s.normal > 0) {
      lines.push(arrow(M, end, 'red', 3.6));
      if (s.unit === 0 || s.unit === 1)
        labels.push({
          ...label(end, s.unit === 1 ? 'e' : s.flip === -1 ? '−n' : 'n', s.flip < 0 ? [-30, -25] : [26, 17], 'red', 21),
          opacity: s.normal,
        });
      if (deriving) {
        lines.push({ ...rightAngle(M, peak, onRay(M, dir, 1), 0.24, 'red'), opacity: s.normal });
        if (!side && step === 'normal') lines.push({ ...rightAngle(M, B, onRay(M, dir, 1), 0.22, 'red'), opacity: s.normal });
      }
      if (step === 'unit-normal' && s.unit < 1 && side) {
        const half = onRay(M, normal, 1),
          along = scale(peak, 0.1 / diagonal);
        lines.push({ ...stroke(sub(half, along), add(half, along), 'red', 2.3), opacity: 1 - s.unit });
      }
    }
  }
  if (!symbolicHeight && s.foot > 0) {
    const end = add(C, scale(sub(foot, C), s.foot));
    lines.push(stroke(C, end, 'copper', 4.3));
    if (s.foot > 0.99) {
      lines.push(rightAngle(foot, C, peak, 0.17, 'copper'));
      points.push(dotMark(foot, 'copper'));
      labels.push(label(foot, 'F', [-17, -17], 'copper'));
    }
  }
  if (s.across > 0 && step === 'foot' && !side) {
    const span = 0.98 * s.across,
      p = onRay(foot, X, span);
    lines.push(stroke(onRay(foot, X, -span), p, 'gold', 2.5, true), rightAngle(foot, p, C, 0.17, 'gold'));
    labels.push(label(p, 'ℓ ∥ AB', [21, -11], 'gold', 19));
  }
  if (s.decompose > 0 && (step === 'normal-distance' || step === 'section')) {
    const first = Math.min(1, 2 * s.decompose),
      second = Math.max(0, 2 * s.decompose - 1);
    lines.push(arrow(M, scale(foot, first), 'teal', 4.1));
    if (second > 0) {
      const fc = sub(C, foot),
        start = scale(foot, 1 - s.project),
        end = add(start, scale(fc, second));
      lines.push(arrow(foot, add(foot, scale(fc, second)), 'copper', 3.6), {
        ...arrow(start, end, 'red', 4),
        opacity: Math.max(0.01, s.project),
      });
      if (s.project > 0.01) {
        const g = onRay(M, normal, byNormal);
        lines.push({ ...stroke(C, g, 'muted', 1.9, true), opacity: s.project });
        if (s.project > 0.98 && side) {
          points.push(dotMark(g, 'red'));
          labels.push(label(g, 'G', [15, 17], 'red'));
          lines.push(rightAngle(g, C, M, 0.16, 'red'));
        }
      }
    }
  }
  if (s.triangle > 0) {
    faces.push(polygon([M, C, peak], 'gold', s.triangle * (side ? 0.2 : 0.25)));
    if (side && !symbolicHeight)
      labels.push({ ...label(scale(peak, 0.34), namedLength('MC′', diagonal), [-11, -28], 'teal', 19), opacity: s.triangle });
    if (step === 'section' && s.compare > 0) {
      lines.push({ ...stroke(M, peak, 'gold', 3.6), opacity: s.compare }, { ...stroke(C, foot, 'copper', 4.2), opacity: s.compare });
    }
  }
  if (side && step === 'height') {
    lines.push(stroke(top(C, MIN_H), top(C, MAX_H), 'muted', 1.4, true));
    handles.push(liftHandle(peak));
  }
  if (side)
    return {
      rect: [0.57, 0, 0.43, 1],
      target: [0, 1.7, 1.27],
      eye: sideDirection(UP, s.slice),
      up: sideDirection(Y, s.slice),
      radius: 3.58,
      lines,
      faces,
      points,
      labels,
      handles,
    };
  return {
    rect: [0, 0, 0.57, 1],
    target: [0, 1.55, 1.05],
    eye: PRISM_EYE,
    radius: 3.58,
    solids: [{ vertices: prismVertices(s.height), faces: prismFaces, tone: 'blue', opacity: 0.61, fillOpacity: 0.25 }],
    lines,
    faces,
    points,
    labels,
  };
}

export function distanceFrame(s: State, step: string): DiagramFrame {
  const rows: Record<string, DiagramText> = {};
  const section = planeSection(s.height),
    equation = s.flip > 0 ? 'y − √3z = 0' : '−y + √3z = 0';
  if (step === 'slice') {
    rows.targetPlane = '(ABC′)';
    rows.sectionPlane = 'x = 0';
    if (s.slice === 1) rows.verify = 'AB ⟂ MC, AB ⟂ MM′';
  } else if (step === 'plane') {
    rows.sectionPlane = 'x = 0';
    if (s.trace === 1) rows.slope = 'Δy = 2√3, Δz = 2';
    if (s.extend > 0.99) rows.plane = 'y = √3z';
  } else if (step === 'normal' || step === 'unit-normal') {
    rows.plane = equation;
    if (s.normal > 0.99) {
      rows.normal = triple([0, s.flip, -Math.sqrt(3) * s.flip]);
      if (step === 'normal') {
        rows.pair = s.flip > 0 ? 'n · (A→B) = 0' : '(−n) · (A→B) = 0';
        rows.verify = s.flip > 0 ? 'n · (M→C′) = 2√3 − 2√3 = 0' : '(−n) · (M→C′) = −2√3 + 2√3 = 0';
      }
      if (step === 'unit-normal' && s.unit > 0) rows.normalLength = '|n| = √(1 + 3) = 2';
    }
    if (s.unit === 1) rows.unitVector = 'e = n/2, |e| = 1';
  } else if (step === 'foot') {
    rows.sectionPlane = 'AB ⟂ (MCC′)';
    if (s.foot === 1) rows.directions = 'CF ⟂ MC′';
    if (s.across === 1) {
      rows.verify = 'CF ⟂ ℓ, ℓ ∥ AB';
      rows.projected = 'd(C, ABC′) = CF';
    }
  } else if (step === 'normal-distance') {
    rows.unitVector = 'e = n/2';
    if (s.decompose === 1) rows.sumVectors = '(M→C) = (M→F) + (F→C)';
    if (s.project === 1) rows.projection = '(M→F) · e = 0, (F→C) · e = CF';
    if (s.measured === 1) rows.projected = '|(M→C) · n| / 2 = 2√3/2 = √3';
  } else if (step === 'section') {
    rows.hypotenuse = '√(12 + 4) = 4';
    if (s.compare > 0.99) {
      rows.twiceArea = 'MC · CC′ = MC′ · CF';
      rows.area = '2√3 · 2 / 4 = √3';
    }
  } else if (step === 'height-law') {
    rows.sectionPlane = 'x = 0';
    if (s.general > 0.99) {
      rows.slope = 'y/(2√3) = z/h';
      rows.plane = 'hy − 2√3z = 0';
      if (s.height === HEIGHT) rows.specialHeight = '2y − 2√3z = 0 ⇒ y − √3z = 0';
    }
  } else {
    rows.plane = 'hy − 2√3z = 0';
    rows.normal = triple([0, s.height, -ALTITUDE]);
    rows.projected = valueOf(section.byNormal);
    rows.area = valueOf(section.byArea);
  }
  return {
    views: [planeView(s, step, false), planeView(s, step, true)],
    rows,
    instruction: step === 'height' ? 'На виде сбоку поднимайте и опускайте вершину C′.' : undefined,
  };
}
