import { add, scale, unit, type Vec } from '../../../geometry/vec';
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
  type DiagramSolid,
  type DiagramView,
} from '../../stage/diagram';
import { degreeText, point, stroke, tag } from './drawing';
import { book, clamp, CUT_STATION, degrees, HALF_SPINE, O, PAGE_WIDTH, snap, SQUARE_CUT } from './model';

const COVER_FACES = [
  [0, 1, 2, 3],
  [7, 6, 5, 4],
  [0, 4, 5, 1],
  [1, 5, 6, 2],
  [2, 6, 7, 3],
  [3, 7, 4, 0],
] as const;

/** A stack of paper and its rigid cover rotate together. Their inner top edge is the hinge. */
function leaf(side: number, x: number, z: number) {
  const across: Vec = [(side * x) / PAGE_WIDTH, 0, z / PAGE_WIDTH];
  const down: Vec = [(side * z) / PAGE_WIDTH, 0, -x / PAGE_WIDTH];
  const at = (distance: number, y: number, thickness: number): Vec => add(add(scale(across, distance), [0, y, 0]), scale(down, thickness));
  const corners = (margin: number, thickness: number): Vec[] => [
    at(0, -HALF_SPINE - margin, thickness),
    at(PAGE_WIDTH + margin, -HALF_SPINE - margin, thickness),
    at(PAGE_WIDTH + margin, HALF_SPINE + margin, thickness),
    at(0, HALF_SPINE + margin, thickness),
  ];
  const solids: DiagramSolid[] = [
    { vertices: [...corners(0.065, 0.112), ...corners(0.065, 0.185)], faces: COVER_FACES, tone: 'copper', opacity: 0.8 },
    { vertices: [...corners(0, 0), ...corners(0, 0.112)], faces: COVER_FACES, tone: 'muted', opacity: 0.58 },
  ];
  const lines: DiagramLine[] = [stroke(at(0, -HALF_SPINE, 0.06), at(PAGE_WIDTH, -HALF_SPINE, 0.06), 'muted', 0.8, 0.65)];
  // Ink on the page makes its orientation legible while the cutting plane tilts independently.
  const printed = (u: number, v: number): Vec => at(u, v, -0.002);
  const rule = (u: number, v: number, end: number) => stroke(printed(u, v), printed(end, v), 'ink', 0.85, 0.25);
  if (side < 0) {
    const p = printed(0.48, 0.9),
      q = printed(1.75, 0.9),
      r = printed(1.38, 0.04);
    lines.push(
      { points: [p, q, r, p], tone: 'ink', width: 1.1, opacity: 0.33 },
      { ...stroke(r, printed(1.38, 0.9), 'ink', 0.85, 0.26), dashed: true },
      rule(0.38, -0.49, 1.78),
      rule(0.38, -0.69, 1.58),
      rule(0.38, -0.89, 1.72),
    );
  } else {
    for (const [v, end] of [
      [1.04, 1.24],
      [0.68, 1.77],
      [0.5, 1.69],
      [0.32, 1.8],
      [0.14, 1.48],
      [-0.26, 1.7],
      [-0.44, 1.76],
      [-0.62, 1.3],
    ]) {
      lines.push(rule(0.35, v, end));
    }
  }
  return { solids, lines };
}

export function bookFrame(s: State, step: string): DiagramFrame {
  const b = book(s.opening, s.shear, s.station);
  const minus = leaf(-1, b.x, b.z);
  const plus = leaf(1, b.x, b.z);
  const spineStart: Vec = [0, -HALF_SPINE, 0],
    spineEnd: Vec = [0, HALF_SPINE, 0];
  const lines: DiagramLine[] = [...minus.lines, ...plus.lines, stroke(spineStart, spineEnd, 'copper', 3.2)];
  const labels: DiagramLabel[] = [];
  const points: DiagramPoint[] = [];
  const faces: DiagramFace[] = [];
  const handles: DiagramHandle[] = [];
  const rows: Record<string, string> = {};
  const inset = s.inset;
  if (s.cutVis > 0.01) {
    const w = b.x + 0.24;
    const head = b.z + 0.33;
    faces.push({
      points: [b.slicePoint(-w, -0.17), b.slicePoint(w, -0.17), b.slicePoint(w, head), b.slicePoint(-w, head)],
      tone: 'teal',
      opacity: 0.17 * s.cutVis,
      outline: true,
    });
    lines.push(stroke(b.o, b.a, 'teal', 3.4, s.cutVis), stroke(b.o, b.b, 'teal', 3.4, s.cutVis));
    points.push(...[b.o, b.a, b.b].map((at) => ({ ...point(at, 'teal'), opacity: s.cutVis })));
    labels.push(
      { ...tag(b.o, 'O', 'ink', [-31, 17]), opacity: s.cutVis },
      { ...tag(b.a, 'A', 'teal', [-10, -12]), opacity: s.cutVis },
      { ...tag(b.b, 'B', 'teal', [10, -12]), opacity: s.cutVis },
    );
    if (Math.abs(s.shear) < 1e-7) {
      // Place the two squares on opposite sides of O along the same hinge.
      lines.push(
        { ...rightAngle(b.o, b.a, spineEnd, 0.38, 'gold'), width: 3.25, opacity: s.firstSquare },
        { ...rightAngle(b.o, b.b, spineStart, 0.38, 'gold'), width: 3.25, opacity: s.secondSquare },
      );
    } else if (s.trueVis > 0.99) {
      lines.push({ ...stroke(b.o, b.left, 'gold', 2.25), dashed: true }, { ...stroke(b.o, b.right, 'gold', 2.25), dashed: true });
    }
    if (s.spine > 0.005) {
      lines.push(stroke(spineStart, spineEnd, 'gold', 3.25, s.spine));
      labels.push({ ...tag(spineEnd, 'общее ребро ℓ', 'gold', [17, -20]), opacity: s.spine, size: 22 });
    }
    if (s.slideRef > 0.01) {
      const other = book(s.opening, 0, CUT_STATION);
      lines.push(...[other.a, other.b].map((end) => ({ ...stroke(other.o, end, 'teal', 1.6, 0.67 * s.slideRef), dashed: true })));
    }
    if (s.measure > 0.99) rows.section = degreeText(b.traceAngle);
  }
  if (s.trueVis > 0.99) rows.opening = degreeText(s.opening);
  if (s.planes > 0.99) rows.planes = degreeText(b.planeAngle);

  let instruction: string | undefined;
  let choices: readonly DiagramChoiceGroup[] | undefined;
  if (step === 'oblique-cut') {
    const z = b.z + 0.33;
    const base = book(s.opening, 0, s.station);
    const end = book(s.opening, 1.8, s.station);
    const gripX = b.x * 0.54;
    const from = base.slicePoint(gripX, z),
      to = end.slicePoint(gripX, z);
    handles.push({
      at: b.slicePoint(gripX, z),
      tone: 'teal',
      label: 'Срез',
      move: (hand, initial) => ({ shear: snap(clamp(initial.shear + 1.8 * hand.deltaAlong(from, to), 0, 1.8), [0, SQUARE_CUT], 0.046) }),
    });
    instruction = 'Потяните за плоскость среза, чтобы её повернуть.';
    if (s.trueVis > 0.99) {
      choices = [
        {
          label: 'Секущая плоскость',
          options: [
            { id: 'cut-oblique', label: 'Косой срез', set: { shear: SQUARE_CUT }, selected: s.shear === SQUARE_CUT },
            { id: 'cut-normal', label: 'Поперёк корешка', set: { shear: 0 }, selected: s.shear === 0 },
          ],
        },
      ];
    }
  } else if (step === 'slide-cut') {
    handles.push({
      at: b.slicePoint(b.x * 0.6, b.z + 0.3),
      tone: 'teal',
      label: 'Срез',
      move: (hand, initial) => ({ station: clamp(initial.station + 2 * HALF_SPINE * hand.deltaAlong(spineStart, spineEnd), -1.52, 1.52) }),
    });
    instruction = 'Двигайте срез вдоль корешка и сравнивайте направления лучей на страницах.';
  } else if (step === 'book-opening') {
    const y = -1.4;
    handles.push({
      at: [b.x, y, b.z],
      tone: 'copper',
      label: 'Страница',
      move: (hand, initial) => {
        const p = hand.onPlane([0, y, 0], [0, 1, 0]);
        return { opening: p ? snap(clamp(2 * degrees(Math.atan2(p[0], p[2])), 30, 150), [60, 90, 120], 2.5) : initial.opening };
      },
    });
    instruction = 'Потяните край страницы.';
    if (s.planes > 0.99) {
      choices = [
        {
          label: 'Раскрытие книги',
          options: [60, 90, 120, 150].map((opening) => ({
            id: `opening-${opening}`,
            label: degreeText(opening),
            set: { opening },
            selected: s.opening === opening,
          })),
        },
      ];
    }
  }
  const main: DiagramView = {
    rect: [0, 0, 1 - 0.35 * inset, 1],
    target: [0, 0, 0.6],
    eye: [2.4, -5.8, 4.3],
    radius: 2.82,
    solids: [...minus.solids, ...plus.solids],
    faces,
    lines,
    labels,
    points,
    handles,
  };
  if (inset < 0.015) return { views: [main], rows, choices, instruction };
  const { faceOnA: a, faceOnB: end } = b;
  const rayLines = [stroke(O, a, 'teal', 3), stroke(O, end, 'teal', 3)];
  const insetLabels: DiagramLabel[] = [
    tag(O, 'O', 'ink', [0, 15]),
    tag(a, 'A', 'teal', [-9, -12]),
    tag(end, 'B', 'teal', [9, -12]),
    { ...tag([0, 2.3, 0], 'Вид прямо на срез', 'ink', [0, 0]), size: 22 },
  ];
  if (s.measure > 0.01) {
    const mark = Math.abs(b.traceAngle - 90) < 1e-7 ? rightAngle(O, a, end, 0.29, 'teal') : arc(O, a, end, 0.49, 'teal');
    rayLines.push({ ...mark, width: 2.5, opacity: s.measure });
    insetLabels.push({ ...tag([0, 0.65, 0], degreeText(b.traceAngle), 'teal', [0, -8]), opacity: s.measure });
  }
  if (s.planes > 0.01) {
    const extension = scale(a, -0.79);
    rayLines.push(
      { ...stroke(O, extension, 'gold', 1.8, s.planes), dashed: true },
      { ...stroke(O, scale(end, -0.79), 'gold', 1.8, s.planes), dashed: true },
    );
    if (s.opening > 90.001) {
      rayLines.push({ ...arc(O, end, extension, 0.68, 'gold'), opacity: s.planes });
      const bisector = unit(add(unit(end)!, unit(extension)!))!;
      insetLabels.push({ ...tag(scale(bisector, 1.02), degreeText(b.planeAngle), 'gold', [9, 3]), opacity: s.planes });
    }
  }
  const detail: DiagramView = {
    rect: [0.67, 0.07, 0.32, 0.84],
    target: [0, s.planes > 0.01 ? 0.45 : 0.78, 0],
    eye: [0, 0, 1],
    up: [0, 1, 0],
    radius: 2.18,
    lines: rayLines.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * inset })),
    labels: insetLabels.map((l) => ({ ...l, opacity: (l.opacity ?? 1) * inset })),
    points: [O, a, end].map((at) => ({ ...point(at, 'teal'), opacity: inset })),
  };
  return { views: [main, detail], rows, choices, instruction };
}
