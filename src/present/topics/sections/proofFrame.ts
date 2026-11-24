import { add, centroid, cross, reject, scale, sub, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { mix } from '../../fx/geo';
import {
  rightAngle,
  type DiagramFace,
  type DiagramFrame,
  type DiagramLabel,
  type DiagramLine,
  type DiagramPoint,
  type DiagramView,
  type Tone,
} from '../../stage/diagram';
import { CENTRE, CUBE, DIAGONAL, FACES, HEX, P, Q, R, U, cuttingSheet } from './model';

const [A, B, D, C, A1] = CUBE;
const C1 = CUBE[7];
const FULL_CUBE = { vertices: CUBE, faces: FACES, tone: 'copper' as const, opacity: 0.67, fillOpacity: 0.39 };
const LEFT: DiagramView = { rect: [0, 0.025, 0.51, 0.95], target: CENTRE, eye: [3.3, -4.5, 2.9], radius: 0.96, solids: [FULL_CUBE] };
const EDGE_MIDS = [
  [1, 3],
  [2, 3],
  [2, 6],
  [4, 6],
  [4, 5],
  [1, 5],
] as const;
const NAMES = ['P', 'U', 'Q', 'V', 'R', 'W'] as const;
const mark = (at: Vec, text: string, offset: readonly [number, number], tone: Tone = 'ink'): DiagramLabel => ({ at, text, offset, tone });
const line = (a: Vec, b: Vec, tone: Tone, width: number, opacity = 1): DiagramLine => ({ points: [a, b], tone, width, opacity });
const outline = (p: readonly Vec[], tone: Tone, width: number): DiagramLine => ({ points: [...p, p[0]], tone, width });

function legComparison(
  far: Vec,
  foot: Vec,
  middle: Vec,
  tipName: string,
  footName: string,
  middleName: string,
  upper: boolean,
  amount: number,
): DiagramView {
  const vertices = [far, foot, middle];
  const outward = unit(cross(sub(far, foot), sub(middle, foot)))!;
  const tone = upper ? 'gold' : 'blue';
  return {
    rect: [0.55, upper ? 0.015 : 0.515, 0.43, 0.465],
    radius: 0.57,
    minWidth: 1.46,
    target: mix(mix(far, foot, 0.5), middle, 0.12),
    eye: outward,
    up: sub(middle, foot),
    faces: [{ points: vertices, tone, opacity: 0.15, outline: false }],
    lines: [outline(vertices, tone, 3), rightAngle(foot, far, middle, 0.09, tone), line(far, middle, 'teal', 4.8, amount)],
    points: vertices.map((at) => ({ at, radius: 4.5, tone })),
    labels: [
      mark(far, tipName, [11, 12]),
      mark(foot, footName, [-12, 12]),
      mark(middle, middleName, [-10, -14]),
      mark(mix(far, foot, 0.5), 'a', [0, 15], tone),
      mark(mix(foot, middle, 0.5), 'a/2', [-23, 0], tone),
    ],
  };
}

function midpointFrame(s: State): DiagramFrame {
  const all = s.proof === 2,
    middle = all ? U : P,
    foot = all ? D : B,
    midName = all ? (s.witness > 0.8 ? 'U' : 'M') : 'P';
  const leftFaces: DiagramFace[] = [];
  const leftLines: DiagramLine[] = [],
    leftPoints: DiagramPoint[] = [];
  const names: DiagramLabel[] = [mark(A, 'A', [-14, 10]), mark(C1, 'C₁', [12, -14])];
  const aTriangle = [A, foot, middle],
    cTriangle = [C1, C, middle];
  if (!all) {
    leftFaces.push({ points: aTriangle, tone: 'gold', opacity: 0.27 }, { points: cTriangle, tone: 'blue', opacity: 0.26 });
    leftLines.push(
      outline(aTriangle, 'gold', 3),
      outline(cTriangle, 'blue', 3),
      line(A, middle, 'teal', 4, s.witness),
      line(C1, middle, 'teal', 4, s.witness),
    );
    leftPoints.push({ at: P, radius: 6, tone: 'gold' });
    names.push(mark(B, 'B', [9, 17]), mark(C, 'C', [16, 12]), mark(P, 'P', [-12, 19], 'gold'));
  } else {
    leftLines.push(line(A, C1, 'blue', 2.5));
    for (const [a, b] of EDGE_MIDS) {
      if (CUBE[a] === D && CUBE[b] === C) {
        // DM and CM are the short legs of the two face triangles drawn alongside this cube.
        leftLines.push(
          { points: [D, U], tone: 'gold', width: 3.6, hiddenBySolid: true },
          { points: [U, C], tone: 'blue', width: 3.6, hiddenBySolid: true },
        );
      } else leftLines.push({ points: [CUBE[a], CUBE[b]], tone: 'gold', width: 3.6, hiddenBySolid: true });
    }
    leftPoints.push({ at: D, tone: 'gold', radius: 4.5 }, { at: C, tone: 'blue', radius: 4.5 });
    names.push(mark(D, 'D', [-18, 20]), mark(C, 'C', [17, 14]));
    for (const [i, at] of HEX.entries()) {
      const given = at === P || at === Q || at === R;
      leftPoints.push({ at, radius: given ? 6.5 : 5, tone: given ? 'gold' : 'teal' });
      if (given || s.witness > 0.8)
        names.push(mark(at, NAMES[i], [i % 2 === 0 ? 13 : -14, i % 3 === 0 ? 16 : -13], given ? 'gold' : 'teal'));
    }
    if (s.witness <= 0.8) names.push(mark(U, 'M', [-13, -14], 'teal'));
    if (s.witness > 0) {
      leftFaces.push(
        { points: cuttingSheet(DIAGONAL, 1.5), tone: 'blue', opacity: 0.12 * s.witness },
        { points: HEX, tone: 'teal', opacity: 0.33 * s.witness },
      );
      leftLines.push({ ...outline(HEX, 'teal', 3.8), opacity: s.witness }, line(U, CENTRE, 'blue', 3, s.witness), {
        ...rightAngle(CENTRE, C1, U, 0.1, 'blue'),
        opacity: s.witness,
      });
      leftPoints.push({ at: CENTRE, radius: 5, tone: 'blue', opacity: s.witness });
      names.push({ ...mark(CENTRE, 'O', [10, -15], 'blue'), opacity: s.witness });
    }
  }
  const amount = all ? 1 : s.witness;
  return {
    views: [
      { ...LEFT, eye: all ? [3.6, -0.8, 3.2] : LEFT.eye, faces: leftFaces, lines: leftLines, points: leftPoints, labels: names },
      legComparison(A, foot, middle, 'A', all ? 'D' : 'B', midName, true, amount),
      legComparison(C1, C, middle, 'C₁', 'C', midName, false, amount),
    ],
    rows: amount > 0.98 ? { length: all ? (s.witness > 0.8 ? 'AU = C₁U' : 'AM = C₁M') : 'AP = C₁P' } : {},
  };
}

/** Equal parts of one parent side have the same mark; the two sides can have different lengths. */
function halfMarks(a: Vec, b: Vec, normal: Vec, double: boolean): DiagramLine[] {
  const direction = unit(sub(b, a))!;
  const across = scale(unit(cross(normal, direction))!, 0.035);
  const result: DiagramLine[] = [];
  for (const fraction of [0.25, 0.75]) {
    for (const offset of double ? [-0.023, 0.023] : [0]) {
      const p = add(mix(a, b, fraction), scale(direction, offset));
      result.push(line(sub(p, across), add(p, across), 'ink', 2));
    }
  }
  return result;
}

function midlineFrame(s: State): DiagramFrame {
  const radius = s.proof === 4;
  const useU = radius && s.radiusPoint === 1;
  const base = useU ? D : B;
  const first = useU ? U : P;
  const far = radius ? A1 : D;
  const second = radius ? CENTRE : U;
  const baseName = useU ? 'D' : 'B';
  const firstName = useU ? 'U' : 'P';
  const farName = radius ? 'A₁' : 'D';
  const secondName = radius ? 'O' : 'U';
  const triangle = [base, C, far];
  const normal = unit(cross(sub(base, C), sub(far, C)))!;
  const up = reject(sub(C, base), unit(sub(far, base))!);
  const faces: DiagramFace[] = [{ points: triangle, tone: 'blue', opacity: 0.18, outline: false }];
  const lines: DiagramLine[] = [outline(triangle, 'blue', 3), line(base, far, 'gold', 4.5, s.witness), line(first, second, 'teal', 4.8)];
  const points: DiagramPoint[] = [
    { at: first, tone: 'teal', radius: 6 },
    { at: second, tone: 'teal', radius: 6 },
  ];
  const labels: DiagramLabel[] = [
    mark(C, 'C', [2, -17]),
    mark(base, baseName, [-12, 14]),
    mark(far, farName, [12, 15]),
    mark(first, firstName, [-14, 6], 'teal'),
    mark(second, secondName, [13, -12], 'teal'),
  ];
  const plate: DiagramView = {
    rect: [0.54, 0.08, 0.44, 0.84],
    radius: 0.96,
    minWidth: 1.9,
    target: centroid(triangle),
    eye: normal,
    up,
    faces,
    lines: [...lines, ...halfMarks(C, base, normal, false), ...halfMarks(C, far, normal, true)],
    points,
    labels,
  };
  const spatialLabels = [
    mark(C, 'C', [14, 10]),
    mark(base, baseName, [12, 15]),
    mark(far, farName, [-12, -13]),
    mark(first, firstName, [12, 14], 'teal'),
    mark(second, secondName, [-12, -14], 'teal'),
  ];
  const equality = radius ? `O${firstName} = ${baseName}A₁/2` : 'PU = BD/2';
  const square = FACES.map((face) => face.map((i) => CUBE[i])).find((face) => face.includes(base) && face.includes(far))!;
  const spatial: DiagramView = {
    ...LEFT,
    faces: [{ points: square, tone: 'gold', opacity: 0.18 * s.witness, outline: false }, ...faces],
    lines,
    points,
    labels: spatialLabels,
  };
  return {
    views: [spatial, plate],
    rows: s.witness > 0.98 ? { length: equality } : {},
    choices: radius
      ? [
          {
            label: 'Из центра O',
            options: [
              { id: 'op', label: 'OP', set: { radiusPoint: 0 }, selected: !useU },
              { id: 'ou', label: 'OU', set: { radiusPoint: 1 }, selected: useU },
            ],
          },
        ]
      : undefined,
  };
}

export function proofFrame(s: State): DiagramFrame {
  return s.proof <= 2 ? midpointFrame(s) : midlineFrame(s);
}
