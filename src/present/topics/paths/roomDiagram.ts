import { placeAt } from '../../../geometry/unfold';
import { add, cross, dist, dot, mid, scale, unit, type Vec } from '../../../geometry/vec';
import type { State } from '../../engine/timeline';
import { drawn } from '../../fx/read';
import type { DiagramFace, DiagramHandle, DiagramLabel, DiagramLine, DiagramPoint, DiagramView, Tone } from '../../stage/diagram';
import {
  chartPoint,
  develop,
  endDrawing,
  fly,
  foldedPrefix,
  foldedRoute,
  roomCorners,
  ROOM_FACES,
  snapHeight,
  SPIDER,
  stripFor,
  wrap,
  type Chain,
  type Development,
} from './model';

const FRONT: Vec = [0.48, -1, 0.52];
const FOLD_EYE: Vec = [1.25, -1, 0.46];
const FLAT: Vec = [0, 0, 1];
const VERTICAL: Vec = [0, 0, 1];
const NORTH: Vec = [0, 1, 0];
export const WALL_TONES: readonly Tone[] = ['blue', 'teal', 'gold', 'muted'];
export const FAMILY_TONES: readonly Tone[] = ['blue', 'teal', 'copper'];
const faces = ['потолок', 'боковая стена', 'пол', 'боковая стена'];
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const blend = (a: Vec, b: Vec, t: number): Vec => add(scale(a, 1 - t), scale(b, t));

/** Centre the whole paper, including the swing of the far end about the moving hinges. */
export function fit(points: readonly Vec[], eye: Vec, up: Vec, padding = 1.18): DiagramView {
  const normal = unit(eye)!;
  const right = unit(cross(up, normal))!;
  const vertical = cross(normal, right);
  const range = (axis: Vec) => {
    const values = points.map((p) => dot(p, axis));
    return [Math.min(...values), Math.max(...values)];
  };
  const [left, end] = range(right),
    [low, high] = range(vertical),
    [back, front] = range(normal);
  const target = add(add(scale(right, (left + end) / 2), scale(vertical, (low + high) / 2)), scale(normal, (back + front) / 2));
  return { target, eye, up, radius: ((high - low) * padding) / 2, minWidth: (end - left) * padding };
}

const ends = (a: Vec, b: Vec, short = false): DiagramLabel[] => [
  { at: a, text: short ? 'A' : 'A · паук', offset: [-20, -25], tone: 'copper', size: short ? 22 : 25 },
  { at: b, text: short ? 'B' : 'B · муха', offset: [25, -23], tone: 'teal', size: short ? 22 : 25 },
];

const endpointMarks = (a: Vec, b: Vec): DiagramPoint[] => [
  { at: a, tone: 'copper', radius: 6.2 },
  { at: b, tone: 'teal', radius: 6.2 },
];

/** Place a name outside its endpoint. The leader goes to the side, clear of the short edge crossing. */
export function endpointLeaders(labels: DiagramLabel[], lines: DiagramLine[], a: Vec, b: Vec, right: Vec, short = false): void {
  for (const [index, source, side, tone] of [
    [0, a, -1, 'copper'],
    [1, b, 1, 'teal'],
  ] as const) {
    const tip = add(source, scale(right, side * (short ? 3.3 : 2.1)));
    lines.push({ points: [source, tip], tone, width: short ? 1.5 : 1.8 });
    labels[index] = { ...labels[index], at: tip, offset: [side * (short ? 13 : 43), 0] };
  }
}

function traced(route: readonly Vec[], progress: number, tone: Tone, hiddenBySolid = false): DiagramLine[] {
  if (progress <= 0) return [];
  return [{ points: drawn(route, progress), tone, width: 4.3, hiddenBySolid }];
}

export function roomView(state: State, step: string, routes: readonly Development[] = [], selection?: Development): DiagramView {
  const strip = selection?.strip;
  const vertices = roomCorners();
  const b = fly(state.height);
  const labels = ends(SPIDER, b, Boolean(selection));
  const lines: DiagramLine[] = [];
  const points = endpointMarks(SPIDER, b);
  const mirror = step === 'mirror';
  const eye = mirror ? FOLD_EYE : FRONT;
  const right = unit(cross(VERTICAL, eye))!;
  endpointLeaders(labels, lines, SPIDER, b, right, Boolean(selection));
  for (const east of [false, true])
    for (const shape of endDrawing(east)) {
      lines.push({ points: shape, tone: east ? 'teal' : 'copper', width: 2 });
    }
  if (strip) {
    for (const [end, wall] of [
      [0, strip.walls[0]],
      [1, strip.walls.at(-1)!],
    ]) {
      const belt = ROOM_FACES[2 + wrap(wall)];
      const hinge = ROOM_FACES[end].filter((corner) => belt.includes(corner)).map((corner) => vertices[corner]);
      lines.push({ points: hinge, tone: 'gold', width: 2.5, hiddenBySolid: true });
    }
  }
  if (step === 'room' || step === 'chord') {
    labels.push(
      { at: mid(vertices[3], vertices[7]), text: '30', offset: [0, 22], tone: 'ink', size: 25 },
      { at: mid(vertices[6], vertices[7]), text: '12', offset: [18, 18], tone: 'ink', size: 25 },
      { at: mid(vertices[0], vertices[3]), text: '12', offset: [-25, 5], tone: 'ink', size: 25 },
    );
    for (const [source, edge] of [
      [SPIDER, [0, 6, 12]],
      [b, [30, 6, 0]],
    ] as [Vec, Vec][]) {
      lines.push({ points: [source, edge], tone: 'gold', width: 3 });
      labels.push({ at: mid(source, edge), text: '1', tone: 'gold', size: 23, offset: source === SPIDER ? [20, -6] : [-20, 5] });
    }
  }
  if (step === 'chord' && state.trace > 0) {
    lines.push({ points: drawn([SPIDER, b], state.trace), tone: 'red', width: 3.5, dashed: true });
    if (state.trace >= 0.5) {
      const middle = mid(SPIDER, b),
        foot: Vec = [middle[0], middle[1], 0];
      points.push({ at: middle, tone: 'red', radius: 5 });
      lines.push({ points: drawn([middle, foot], clamp(2 * state.trace - 1)), tone: 'gold', dashed: true, width: 2.2 });
      if (state.trace === 1) labels.push({ at: mid(middle, foot), text: '6', tone: 'gold', size: 24, offset: [18, 0] });
    }
  }
  if (mirror) {
    const section: Vec[] = [
      [0, 6, 0],
      [30, 6, 0],
      [30, 6, 12],
      [0, 6, 12],
      [0, 6, 0],
    ];
    lines.push({ points: section, tone: 'teal', dashed: true, width: 2.3 });
  }
  routes.forEach((item, i) => {
    const { route } = foldedRoute(item, 0);
    const tone = step === 'move-fly' ? FAMILY_TONES[item.strip.chain.count - 1] : i === 0 ? 'copper' : 'blue';
    if (mirror && state.trace > 0) lines.push({ points: drawn(route, state.trace), tone, width: 3.7, dashed: i === 1 });
    else lines.push(...traced(route, state.trace, tone, true));
    if (state.trace >= 1)
      for (const [j, at] of route.slice(1, -1).entries()) {
        points.push({ at, tone, radius: mirror ? 4.7 : selection ? 4 : 3.5 });
        if (selection) labels.push(crossingLabel(at, j));
      }
  });
  if (selection && !selection.valid && state.trace > 0) {
    const prefix = foldedPrefix(selection);
    if (prefix) {
      lines.push(...traced(prefix.route, clamp(state.trace / prefix.until), 'copper', true));
      if (state.trace > prefix.until) {
        const at = prefix.route.at(-1)!;
        lines.push(...prefix.edges.map((edge): DiagramLine => ({ points: edge, tone: 'red', width: 3.1, hiddenBySolid: true })));
        points.push({ at, tone: 'red', radius: 5.5 });
        const up = cross(eye, right);
        labels.push(exitLabel(at, [16, dot(b, up) >= dot(at, up) ? 22 : -22]));
      }
    }
  }
  const handles: DiagramHandle[] = [];
  if (step === 'move-fly') {
    lines.push({ points: [fly(1), fly(6)], tone: 'teal', width: 2.6 });
    for (const z of [1, 2, 3, 4, 5, 6]) {
      const tick = add(fly(z), [0, 0.65, 0]);
      lines.push({ points: [add(fly(z), [0, -0.65, 0]), tick], tone: 'teal', width: 1.6 });
    }
    handles.push({
      at: b,
      tone: 'teal',
      move: (hand, initial) => ({
        height: snapHeight(initial.height + hand.deltaAlong(fly(1), fly(6)) * 5),
      }),
    });
  }
  return {
    ...fit(vertices, eye, VERTICAL, 1.3),
    solids: [{ vertices, faces: ROOM_FACES, tone: 'blue', opacity: 0.75, fillOpacity: 0.25 }],
    faces: [
      { points: ROOM_FACES[0].map((i) => vertices[i]), tone: 'copper', opacity: 0.1 },
      { points: ROOM_FACES[1].map((i) => vertices[i]), tone: 'teal', opacity: 0.1 },
      ...(strip?.walls.map((wall): DiagramFace => ({
        points: ROOM_FACES[2 + wrap(wall)].map((i) => vertices[i]),
        tone: WALL_TONES[wrap(wall)],
        opacity: 0.16,
        outline: true,
      })) ?? []),
    ],
    lines,
    points,
    labels,
    handles,
  };
}

export const crossingLabel = (at: Vec, index: number): DiagramLabel => ({
  at,
  text: ['C₁', 'C₂', 'C₃', 'C₄', 'C₅'][index],
  tone: 'copper',
  offset: [0, -15],
  size: 20,
});

export const exitLabel = (at: Vec, offset: DiagramLabel['offset'] = [16, -18]): DiagramLabel => ({
  at,
  text: 'X',
  tone: 'red',
  size: 22,
  offset,
});

export function stripView(state: State, step: string, chain: Chain): DiagramView {
  const strip = stripFor(chain);
  const dev = develop(strip, state.height);
  const opening = state.open;
  const { panels, route, placements } = foldedRoute(dev, opening);
  const last = panels.length - 1;
  const a = route[0],
    b = route[route.length - 1];
  const folding = step === 'fold-back';
  const eye = blend(folding ? FOLD_EYE : FRONT, FLAT, opening);
  // A slight side view keeps both terminal crossings apart during the fold.
  const viewEye = folding ? add(eye, [0.6 * Math.sin(Math.PI * opening), 0, 0]) : eye;
  const up = blend(VERTICAL, NORTH, opening);
  const right = unit(cross(up, viewEye))!;
  const selectedWalls = strip.walls.map(wrap);
  const facets: DiagramFace[] = panels.map((points, i) => ({
    points,
    tone: i === 0 ? 'copper' : i === last ? 'teal' : WALL_TONES[selectedWalls[i - 1]],
    opacity: i === 0 || i === last ? 0.14 : 0.19,
    outline: true,
  }));
  const labels: DiagramLabel[] =
    step === 'workspace'
      ? [
          { at: a, text: 'P', tone: 'copper', offset: [-20, 17], size: 23 },
          { at: b, text: 'Q', tone: 'teal', offset: [18, -17], size: 23 },
        ]
      : ends(a, b, step === 'bad-net');
  const points = endpointMarks(a, b);
  const lines: DiagramLine[] = [];
  if (folding || step === 'five-faces' || step === 'finish') endpointLeaders(labels, lines, a, b, right);
  for (const i of [0, last]) {
    for (const line of endDrawing(i === last)) {
      const marks = line.map((p) => placeAt(placements[i], chartPoint(strip.net.faces[i], p)));
      lines.push({ points: marks, tone: i === 0 ? 'copper' : 'teal', width: 2.1 });
    }
  }
  if (step !== 'bad-net') {
    lines.push(...traced(route, state.trace, 'copper'));
    const total = Math.sqrt(dev.length2);
    let traveled = 0;
    for (let i = 1; i < route.length - 1; i++) {
      traveled += dist(route[i - 1], route[i]);
      if (traveled > state.trace * total + 1e-8) break;
      const active = folding && state.seams > i - 1 && state.seams < i;
      points.push({ at: route[i], tone: active ? 'gold' : 'copper', radius: active ? 6 : 4.5 });
      if (active) {
        const left = strip.net.faces[i - 1],
          rightFace = strip.net.faces[i];
        const edge = left.ids
          .filter((id) => rightFace.ids.includes(id))
          .map((id) => placeAt(placements[i - 1], left.flat[left.ids.indexOf(id)]));
        lines.push({ points: edge, tone: 'gold', width: 3.1 });
      }
    }
  }
  // Give the traversed long faces their usual room names, fixed to the same material patches.
  if (opening > 0.83 && step !== 'bad-net') {
    selectedWalls.forEach((wall, j) => {
      if (step === 'workspace' && wall !== 0) return;
      const local = strip.net.faces[j + 1].flat;
      const middle = placeAt(placements[j + 1], step === 'four-faces' && wall === 0 ? [21.5, 2] : [local[0][0] + 6.1, local[0][1] + 8.8]);
      labels.push({ at: middle, text: faces[wall], tone: 'muted', size: 21, opacity: clamp((opening - 0.83) / 0.17) });
    });
  }
  if (step === 'bad-net') {
    const lastFace = strip.net.faces[last],
      previous = strip.net.faces[last - 1];
    const edge = lastFace.ids
      .filter((id) => previous.ids.includes(id))
      .map((id) => placeAt(placements[last], lastFace.flat[lastFace.ids.indexOf(id)]));
    lines.push({ points: edge, tone: 'teal', width: 4.2 });
    if (state.trace === 0) lines.push({ points: [a, b], tone: 'muted', width: 2.2, dashed: true });
  }
  if (step === 'bad-net' && state.trace > 0) {
    const root = placements[1];
    const [start, finish] = [dev.points[0], dev.points.at(-1)!];
    const atU = (u: number): Vec => placeAt(root, [u, start[1] + ((finish[1] - start[1]) * (u - start[0])) / (finish[0] - start[0])]);
    const nextEdgeV = Math.max(strip.walls.at(-1)!, strip.walls.at(-2)!) * 12;
    const uReenter = start[0] + ((nextEdgeV - start[1]) * (finish[0] - start[0])) / (finish[1] - start[1]);
    const wrong = atU(30),
      reentry = atU(uReenter);
    const chord = [a, wrong, reentry, b];
    let left = state.trace * dist(a, b);
    for (let i = 0; i < 3 && left > 0; i++) {
      const segment = [chord[i], chord[i + 1]],
        length = dist(segment[0], segment[1]);
      lines.push({
        points: drawn(segment, clamp(left / length)),
        tone: i === 1 ? 'red' : 'copper',
        width: i === 1 ? 4.8 : 3.3,
        dashed: i === 1,
      });
      left -= length;
    }
    if (state.trace >= 1) {
      points.push({ at: wrong, tone: 'red', radius: 5 }, { at: reentry, tone: 'red', radius: 5 });
      labels.push({ at: mid(wrong, reentry), text: 'разрыв', tone: 'red', offset: [53, 10], size: 19 });
    }
  }
  if (step === 'workspace') {
    const junctions = ['M', 'N', 'K', 'L'];
    for (let i = 0; i < junctions.length; i++) {
      labels.push({
        at: route[i + 1],
        text: junctions[i],
        tone: i < 2 ? 'blue' : 'muted',
        offset: i === 0 ? [10, -22] : i === 3 ? [-12, 21] : [0, -20],
        size: 22,
      });
    }
    lines.push({ points: drawn(route.slice(1, 3), state.reveal), tone: 'blue', width: 5.6 });
    if (state.reveal > 0) {
      const at = (u: number, v: number) => placeAt(placements[1], [u, v]);
      labels.push(
        { at: at(0, 3), text: 'u = 0', tone: 'muted', size: 20, offset: [0, 13], opacity: state.reveal },
        { at: at(23, 12), text: 'v = 12', tone: 'muted', size: 20, offset: [0, 15], opacity: state.reveal },
        { at: a, text: 'v = 6', tone: 'muted', size: 20, offset: [-22, -17], opacity: state.reveal },
      );
      if (state.proof > 0) {
        const projection = at(7, 6);
        lines.push({ points: [a, projection, route[2]], tone: 'teal', width: 2.6, dashed: true, opacity: state.proof });
        labels.push(
          { at: mid(a, projection), text: '8', tone: 'teal', size: 22, offset: [0, 15], opacity: state.proof },
          { at: mid(projection, route[2]), text: '6', tone: 'teal', size: 22, offset: [17, 0], opacity: state.proof },
        );
      }
    }
  }
  if (step === 'ceiling' && opening < 0.8) {
    const ceiling = panels[1];
    const opacity = clamp(1 - opening / 0.8);
    labels.push(
      { at: mid(ceiling[0], ceiling[1]), text: '30', tone: 'ink', size: 22, offset: [0, 18], opacity },
      { at: mid(ceiling[1], ceiling[2]), text: '12', tone: 'ink', size: 22, offset: [20, 5], opacity },
    );
    const ends = [
      [a, placeAt(placements[1], [0, 6]), '1'],
      [b, placeAt(placements[1], [30, 6]), '11'],
    ] as const;
    for (const [point, seam, text] of ends) {
      lines.push({ points: [point, seam], tone: 'gold', width: 2.1, opacity });
      labels.push({ at: mid(point, seam), text, tone: 'gold', size: 22, offset: [13, 2], opacity });
    }
  }
  const showLegs = state.legs > 0 && opening >= 0.99999 && step !== 'bad-net';
  if (showLegs) {
    const [start, finish] = [dev.points[0], dev.points.at(-1)!];
    if (selectedWalls.length === 1) {
      const at = (u: number) => placeAt(placements[1], [u, 3.4]);
      for (const [u, word] of [
        [-0.5, '1'],
        [15, '30'],
        [35.5, '11'],
      ] as const)
        labels.push({ at: at(u), text: word, tone: 'ink', size: 20, opacity: state.legs });
    } else {
      const c = placeAt(placements[1], [finish[0], start[1]]);
      lines.push({ points: [a, c, b], tone: 'blue', width: 2, dashed: true, opacity: state.legs });
      const turn = (u: number, v: number) => placeAt(placements[1], [finish[0] + u, start[1] + v]);
      lines.push({ points: [turn(-1.2, 0), turn(-1.2, 1.2), turn(0, 1.2)], tone: 'blue', width: 1.7, opacity: state.legs });
      if (step === 'four-faces') {
        const at = (u: number, v: number) => placeAt(placements[1], [u, v]);
        // The 37-unit span meets the two end seams; the 17-unit span meets the ceiling–side seam.
        for (const u of [start[0], 0, 30, finish[0]])
          lines.push({ points: [at(u, 5.48), at(u, 6.52)], tone: 'blue', width: 2, opacity: state.legs });
        for (const v of [6, 12, 23]) lines.push({ points: [at(35.48, v), at(36.52, v)], tone: 'blue', width: 2, opacity: state.legs });
        for (const [u, t] of [
          [-0.5, '1'],
          [15, '30'],
          [33, '6'],
        ] as const)
          labels.push({ at: at(u, 3.9), text: t, tone: 'blue', size: 23, opacity: state.legs });
        for (const [v, t] of [
          [9, '6'],
          [17.5, '11'],
        ] as const)
          labels.push({ at: at(38, v), text: t, tone: 'blue', size: 23, opacity: state.legs });
      } else {
        labels.push(
          { at: mid(a, c), text: String(finish[0] - start[0]), tone: 'blue', offset: [0, 15], opacity: state.legs },
          { at: mid(c, b), text: String(finish[1] - start[1]), tone: 'blue', offset: [17, 0], opacity: state.legs },
        );
      }
    }
  }
  return { ...fit(panels.flat(), viewEye, up, folding ? 1.24 : 1.18), faces: facets, labels, lines, points };
}

/** The hand operates a separate strip so its hit ring can never cover a material edge crossing. */
export function foldControl(opening: number): DiagramView {
  const a: Vec = [-8, 0, 0],
    b: Vec = [8, 0, 0],
    at: Vec = [16 * opening - 8, 0, 0];
  return {
    rect: [0.09, 0.84, 0.82, 0.16],
    eye: FLAT,
    up: NORTH,
    radius: 1.5,
    minWidth: 23,
    lines: [{ points: [a, b], tone: 'ink', width: 2.4 }],
    points: [
      { at: a, tone: 'muted', radius: 3 },
      { at: b, tone: 'muted', radius: 3 },
    ],
    labels: [
      { at: a, text: 'Комната', tone: 'ink', offset: [-76, 0], size: 22 },
      { at: b, text: 'Развёртка', tone: 'ink', offset: [76, 0], size: 22 },
    ],
    handles: [
      {
        at,
        tone: 'teal',
        move: (hand, initial) => {
          const horizontal = hand.deltaAlong(a, b),
            vertical = hand.deltaAlong([0, -8, 0], [0, 8, 0]);
          return { open: clamp(initial.open + (Math.abs(vertical) > Math.abs(horizontal) ? vertical : horizontal)) };
        },
      },
    ],
  };
}
