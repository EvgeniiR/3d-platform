import { add, mid, scale } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import type { DiagramFrame, DiagramView } from '../../stage/diagram';
import { A, B, C, HEIGHT, UP, bearing, cubeFaces, cubeVertices, onRay, prismFaces, prismVertices, top } from './model';
import { angleMark, dotMark, label, polygon, rulers, stroke } from './rulers';

const X = bearing(0);
const Y = bearing(90);
const OBLIQUE = bearing(60);
const CUBE_BASE = cubeVertices.slice(0, 4);

function body(cube: boolean, reveal: number): DiagramView {
  const base = cube ? CUBE_BASE : [A, B, C];
  const second = cube ? Y : OBLIQUE;
  const axes = rulers(A, X, second, [3.3, 3.3, cube ? 3.3 : 2.45], false);
  const lines = [
    ...axes.lines,
    { ...angleMark(A, X, UP, true, 1.15), opacity: reveal },
    { ...angleMark(A, second, UP, true, 0.72), opacity: reveal },
    { ...angleMark(A, X, second, cube, 0.79), opacity: reveal },
  ];
  const labels = [
    ...axes.labels,
    label(A, 'A', [-17, 20]),
    label(cube ? [0, 2, 4] : top(mid(A, C), HEIGHT), cube ? 'Куб' : 'Прямая призма', [0, -26], 'ink', 27),
  ];
  return {
    rect: [cube ? 0 : 0.5, 0.01, 0.5, 0.57],
    target: [0, 1.65, cube ? 2.06 : 1.22],
    radius: 3.37,
    eye: [5.4, -7, 5.6],
    solids: [
      {
        vertices: cube ? cubeVertices : prismVertices(HEIGHT),
        faces: cube ? cubeFaces : prismFaces,
        tone: 'blue',
        opacity: 0.69,
        fillOpacity: 0.22,
      },
    ],
    faces: [polygon(base, 'teal', 0.21)],
    lines,
    points: [dotMark(A, 'gold', 5)],
    labels,
  };
}

function plan(cube: boolean, reveal: number): DiagramView {
  const base = cube ? CUBE_BASE : [A, B, C];
  const second = cube ? Y : OBLIQUE;
  const arc = angleMark(A, X, second, cube, 1.08);
  const angleLabel = onRay(A, bearing(cube ? 45 : 30), 1.7);
  return {
    rect: [cube ? 0 : 0.5, 0.57, 0.5, 0.43],
    target: [0, 1.9, 0],
    radius: 2.83,
    eye: UP,
    up: Y,
    faces: [polygon(base, 'teal', 0.14)],
    lines: [
      { points: [...base, A], tone: 'muted', width: 2.1 },
      stroke(A, B, 'copper', 3.8),
      stroke(A, cube ? CUBE_BASE[3] : C, 'teal', 3.8),
      { ...arc, opacity: reveal },
    ],
    points: [dotMark(A, 'gold', 5), dotMark(B), dotMark(cube ? CUBE_BASE[3] : C)],
    labels: [
      label(A, 'A', [-16, 16]),
      label(B, 'B', [13, 15]),
      label(cube ? CUBE_BASE[3] : C, cube ? 'D' : 'C', [-8, -13]),
      label(add(mid(A, B), scale(Y, -0.44)), 'Вид сверху', [0, 15], 'muted', 19),
      { ...label(angleLabel, cube ? '90°' : '60°', [5, 0], cube ? 'teal' : 'gold', 27), opacity: reveal },
    ],
  };
}

export function comparison(s: State): DiagramFrame {
  const sides = 'AB = BC = CA';
  return {
    views: [body(true, s.angleMark), body(false, s.angleMark), plan(true, s.angleMark), plan(false, s.angleMark)],
    rows: s.angleMark > 0.99 ? { sides, unitRule: '1 по x = 1 по y = 1 по z' } : { sides },
  };
}
