import { expect, it } from 'vitest';
import { cross, dist, dot, length, mid, sub, type Vec } from '../../../geometry/vec';
import { compile, stateAt } from '../../engine/timeline';
import { compileShow, goToPart, opening, pressNext, shellOf } from '../../engine/player';
import { mix } from '../../fx/geo';
import { viewCamera } from '../../stage/diagramGeometry';
import { sectionFrame } from './frame';
import { BASE, BRANCHES, STEPS } from './story';
import { A, B, C, D, CENTRE, CUBE, EVENT_LEVEL, EVENT_STOPS, EVENT_VERTEX, FACES, HEX, P, SWEEP_NORMAL, U, cubeSection } from './model';
import { topic } from './topic';

it('locates every chosen edge midpoint in the perpendicular bisector plane and supplies both midsegment constructions', () => {
  const edges = [
    [1, 3],
    [2, 3],
    [2, 6],
    [4, 6],
    [4, 5],
    [1, 5],
  ];
  for (const [i, [nearA, nearC1]] of edges.entries()) {
    const a = CUBE[nearA],
      c = CUBE[nearC1],
      middle = HEX[i];
    expect(mid(a, c)).toEqual(middle);
    expect(dist(CUBE[0], a)).toBe(1);
    expect(dist(c, CUBE[7])).toBe(1);
    expect(dot(sub(CUBE[0], a), sub(middle, a))).toBe(0);
    expect(dot(sub(CUBE[7], c), sub(middle, c))).toBe(0);
    expect(dist(CUBE[0], middle)).toBe(dist(CUBE[7], middle));
  }
  const b = CUBE[1],
    c = CUBE[3],
    d = CUBE[2],
    a1 = CUBE[4];
  expect(mid(b, c)).toEqual(P);
  expect(mid(c, d)).toEqual(U);
  expect(mid(c, a1)).toEqual(CENTRE);
  expect(dist(P, U) * 2).toBe(dist(b, d));
  expect(dist(CENTRE, P) * 2).toBe(dist(b, a1));
  expect(dist(b, d)).toBe(dist(b, a1));
});

it('constructs every radius as the midsegment adjoining a body diagonal and a cube edge', () => {
  for (const radiusEnd of HEX) {
    const [edge] = CUBE.flatMap((a, i) =>
      CUBE.slice(i + 1)
        .filter((b) => dist(a, b) === 1 && dist(mid(a, b), radiusEnd) === 0)
        .map((b) => [a, b]),
    );
    for (const [end, other] of [edge, [edge[1], edge[0]]]) {
      const opposite = CUBE.find((corner) => dist(end, corner) === Math.sqrt(3))!;
      expect(mid(end, opposite)).toEqual(CENTRE);
      expect(dist(other, opposite)).toBe(Math.SQRT2);
      expect(FACES.some((face) => face.some((i) => CUBE[i] === other) && face.some((i) => CUBE[i] === opposite))).toBe(true);
      expect(length(cross(sub(radiusEnd, CENTRE), sub(other, opposite)))).toBe(0);
      expect(dist(CENTRE, radiusEnd) * 2).toBe(dist(other, opposite));
    }
  }
  for (const [index, a] of HEX.entries()) {
    const b = HEX[(index + 1) % HEX.length];
    const faces = FACES.filter((indices) => a.some((value, axis) => b[axis] === value && indices.every((i) => CUBE[i][axis] === value)));
    expect(faces).toHaveLength(1);
    const square = faces[0].map((i) => CUBE[i]);
    const shared = square.find((corner) => dist(corner, a) === 0.5 && dist(corner, b) === 0.5)!;
    const outer = [a, b].map((m) => square.find((corner) => corner !== shared && dist(m, corner) === 0.5)!);
    expect(outer.map((corner) => mid(shared, corner))).toEqual([a, b]);
    expect(dist(outer[0], outer[1])).toBe(Math.SQRT2);
    expect(dist(a, b) * 2).toBe(dist(outer[0], outer[1]));
  }
});

it('compares OP and OU with actual diagonals of equal cube faces', () => {
  const state = { ...BASE, proof: 4, witness: 1 };
  const choices = sectionFrame(state, 'radius').choices![0].options;
  for (const [i, option] of choices.entries()) {
    const frame = sectionFrame({ ...state, ...option.set }, 'radius');
    const [space, trueShape] = frame.views;
    const [name, at, corner, equation] = i === 0 ? ['P', P, CUBE[1], 'OP = BA₁/2'] : ['U', U, CUBE[2], 'OU = DA₁/2'];
    expect(frame.rows?.length).toBe(equation);
    expect(space.faces![0].points).toHaveLength(4);
    expect(space.faces![0].points).toEqual(expect.arrayContaining([corner, CUBE[4]]));
    expect(frame.choices![0].options.filter((choice) => choice.selected).map((choice) => choice.id)).toEqual([option.id]);
    for (const view of [space, trueShape]) {
      expect(view.labels?.find((label) => label.text === name)?.at).toBe(at);
      expect(view.lines?.find((line) => line.tone === 'teal')?.points).toEqual([at, CENTRE]);
      expect(view.lines?.find((line) => line.tone === 'gold')?.points).toEqual([corner, CUBE[4]]);
    }
  }
});

it('places the construction and proof drawings on their intended sides of the classroom holds', () => {
  let state = BASE;
  for (const step of STEPS) {
    const tl = compile(step.actions, step.entry ?? state);
    const holds = tl.holds.map((h) => stateAt(tl, h.at));
    if (step.id === 'projection') {
      expect(tl.questions[0].time).toBe(0);
      expect(holds[0]).toMatchObject({ project: 1, throughP: 1, drops: 0, extension: 0, split: 0, flat: 0 });
      expect(holds[1]).toMatchObject({ drops: 1, extension: 0 });
      expect(tl.end).toMatchObject({ drops: 1, extension: 1 });
    }
    if (['midpoints', 'midplane', 'side', 'radius'].includes(step.id)) {
      expect(holds).toHaveLength(1);
      expect(holds[0].witness).toBe(0);
      expect(tl.end.witness).toBe(1);
      expect(sectionFrame(tl.end, step.id).views.length).toBeGreaterThan(1);
    }
    if (step.id === 'vertex-event') {
      const frame = sectionFrame(holds[1], step.id);
      expect(holds[1].share * 9).toBe(EVENT_LEVEL);
      expect(frame.rows).toMatchObject({ sides: '4', faceContact: 'Точка D' });
      for (const view of frame.views) expect(view.points?.some((p) => p.tone === 'gold' && p.at === EVENT_VERTEX)).toBe(true);
      expect(sectionFrame(tl.end, step.id).rows).toMatchObject({ sides: '5', faceContact: 'Пятая сторона' });
    }
    if (step.id === 'maximum') {
      const branch = compile(BRANCHES.contacts.actions, tl.end);
      expect(branch.holds.map((h) => sectionFrame(stateAt(branch, h.at), step.id, 'contacts').rows?.sides ?? null)).toEqual([
        null,
        null,
        '4',
      ]);
      expect(branch.holds.map((h) => stateAt(branch, h.at).support)).toEqual([0, 1, 2]);
    }
    if (step.id === 'finish') {
      expect(sectionFrame(holds[0], step.id).rows?.sides).toBeUndefined();
      expect(sectionFrame(holds[0], step.id).views[0].labels?.some((label) => label.text === 'T')).toBe(false);
      expect(sectionFrame(tl.end, step.id).rows).toMatchObject({ sides: '3', tetraCounts: '3, 4' });
      const branch = compile(BRANCHES.corner.actions, tl.end);
      const stop = stateAt(branch, branch.holds[0].at);
      expect(stop.corner).toBe(1);
      expect(sectionFrame(stop, step.id).rows).toEqual({});
      expect(sectionFrame(branch.end, step.id).rows?.sides).toBe('3');
    }
    state = tl.end;
  }
});

it('keeps the corner section on exactly the three apex edges and visibly clear of the projection of BC', () => {
  for (let i = 1; i <= 55; i++) {
    const height = i / 100;
    const view = sectionFrame({ ...BASE, scene: 2, corner: 1, cornerHeight: height }, 'finish').views[0];
    const camera = viewCamera({ x: 0, y: 0, width: 940, height: 580 }, view);
    const [b, c] = [B, C].map(camera.project);
    const [a, d] = [A, D].map(camera.project);
    const px = a[0] + (d[0] - a[0]) * height,
      py = a[1] + (d[1] - a[1]) * height;
    const gap = Math.abs((c[0] - b[0]) * (py - b[1]) - (c[1] - b[1]) * (px - b[0])) / Math.hypot(c[0] - b[0], c[1] - b[1]);
    expect(gap).toBeGreaterThan(85);
    const cuts = view.points!.map((p) => p.at);
    for (const [j, base] of [A, B, C].entries()) expect(dist(base, cuts[j]) / dist(base, D)).toBeCloseTo(height, 11);
    expect(view.lines![0].hiddenBySolid).toBe(true);
  }
});

it('matches both endpoints and the shared midpoint to the same vertices on the rotated cube and both face drawings', () => {
  for (const [witness, middle] of [
    [0, 'M'],
    [1, 'U'],
  ] as const) {
    const [cube, first, second] = sectionFrame({ ...BASE, proof: 2, witness }, 'midplane').views;
    for (const [name, corner, detail] of [
      ['D', CUBE[2], first],
      ['C', CUBE[3], second],
    ] as const) {
      for (const view of [cube, detail]) {
        expect(view.labels?.find((label) => label.text === name)?.at).toEqual(corner);
        expect(view.labels?.find((label) => label.text === middle)?.at).toEqual(U);
      }
    }
  }
});

it('keeps the offset plane handle reachable for the entire sweep on two classroom formats', () => {
  for (const width of [908, 1450]) {
    for (let i = -3; i <= 103; i++) {
      const s = { ...BASE, scene: 1, tilt: 1, share: i / 100 };
      const cube = sectionFrame(s, 'sweep').views[0];
      const camera = viewCamera({ x: 0, y: 0, width, height: 620 }, cube);
      const [x, y] = camera.project(cube.handles![0].at);
      expect(x).toBeGreaterThan(camera.rect.x + 19);
      expect(x).toBeLessThan(camera.rect.x + camera.rect.width - 19);
      expect(y).toBeGreaterThan(camera.rect.y + 19);
      expect(y).toBeLessThan(camera.rect.y + camera.rect.height - 19);
    }
  }
});

it('separates the rear midpoint from unrelated cube edges and exposes all six midpoints in the plane proof', () => {
  const plate = { x: 0, y: 0, width: 940, height: 580 };
  const opening = sectionFrame(BASE, 'open').views[0];
  const camera = viewCamera(plate, opening);
  const q = camera.project(HEX[2]);
  for (const [i, a] of CUBE.entries())
    for (const [j, b] of CUBE.entries()) {
      if (j <= i || dist(a, b) !== 1 || (i === 2 && j === 6)) continue;
      const [from, to] = [a, b].map(camera.project);
      const dx = to[0] - from[0],
        dy = to[1] - from[1];
      const t = Math.max(0, Math.min(1, ((q[0] - from[0]) * dx + (q[1] - from[1]) * dy) / (dx * dx + dy * dy)));
      expect(Math.hypot(q[0] - from[0] - t * dx, q[1] - from[1] - t * dy)).toBeGreaterThan(60);
    }
  const proof = sectionFrame({ ...BASE, proof: 2, witness: 1 }, 'midplane').views[0];
  const tips = HEX.map(viewCamera(plate, proof).project);
  for (const [i, a] of tips.entries()) for (const b of tips.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(85);
});

it('enters the independent investigations at their original givens and ends the main route with all four examples', () => {
  const show = compileShow(topic);
  expect(show.partEntries.map((entry) => (entry === undefined ? undefined : STEPS[entry].id))).toEqual([
    'open',
    'tilt',
    'projection',
    'midpoints',
    'tetrahedron',
  ]);
  for (const part of [1, 2, 3, 4]) {
    const position = goToPart(show, opening(show), part);
    const view = shellOf(show, position);
    expect(view.question).toBe(STEPS[position.step].question);
    expect(view.answer).toBeNull();
    expect(pressNext(show, position).step).toBe(position.step);
  }
  const end = STEPS.findIndex((step) => step.id === 'maximum');
  const position = { ...opening(show), step: end, time: show.timelines[end].duration, entering: undefined };
  expect(shellOf(show, position).canGoNext).toBe(false);
  expect(pressNext(show, position)).toBe(position);
  const frame = sectionFrame(show.timelines[end].end, 'maximum');
  expect(frame.views.slice(1).map((view) => view.faces?.[0].points.length)).toEqual([3, 4, 5, 6]);
  for (const [i, option] of frame.choices![0].options.entries()) {
    const selected = sectionFrame({ ...show.timelines[end].end, ...option.set }, 'maximum');
    expect(selected.rows?.sides).toBe(String(i + 3));
    expect(selected.views.slice(1).filter((view) => view.faces?.[0].tone === 'gold')).toEqual([selected.views[i + 1]]);
  }
});

it('matches the highlighted intersection on the face, in the cube and in the face-on section for every event position', () => {
  const plate = { x: 0, y: 0, width: 908, height: 620 };
  const shares = [...EVENT_STOPS.map((stop) => stop.share), ...Array.from({ length: 81 }, (_, i) => (2.61 + i * 0.013) / 9)];
  for (const share of shares) {
    const frame = sectionFrame({ ...BASE, scene: 1, tilt: 1, share }, 'vertex-event');
    const level = share * 9;
    const [cube, flat, face] = frame.views;
    const readings = [cube, flat, face].map((view) => view.lines?.find((line) => line.tone === 'gold' && line.width === 6)?.points);
    for (const view of frame.views) {
      const camera = viewCamera(plate, view);
      for (const at of view.points!.map((point) => point.at)) {
        const [x, y] = camera.project(at);
        expect(x).toBeGreaterThan(camera.rect.x + 8);
        expect(x).toBeLessThan(camera.rect.x + camera.rect.width - 8);
        expect(y).toBeGreaterThan(camera.rect.y + 8);
        expect(y).toBeLessThan(camera.rect.y + camera.rect.height - 8);
      }
    }
    if (level <= EVENT_LEVEL) {
      expect(readings).toEqual([undefined, undefined, undefined]);
    } else {
      const edge = readings[0]!;
      expect(readings).toEqual([edge, edge, edge]);
      expect(edge.every((point) => point[1] === 1)).toBe(true);
      const contour = cubeSection(SWEEP_NORMAL, level);
      expect(edge.every((point) => contour.some((tip) => dist(point, tip) < 1e-12))).toBe(true);
    }
  }
});

it('keeps the new tetrahedron section on three distinct faces and short of the opposite face', () => {
  for (let i = 18; i <= 82; i++) {
    const r = i / 100;
    const s = { ...BASE, scene: 2, transfer: 1, r, tetraLines: 1, tetraFill: 1 };
    const [cube, plate] = sectionFrame(s, 'finish').views;
    const expected: Vec[] = [mix(A, B, 0.5), mix(A, C, 0.25), mix(A, D, r)];
    const section = plate.faces![0].points;
    expect(section).toEqual(expected);
    const normal = cross(sub(section[1], section[0]), sub(section[2], section[0]));
    expect(length(normal)).toBeGreaterThan(0);
    expect(length(cross(normal, plate.eye!))).toBeCloseTo(0, 12);
    const fromPlane = (at: Vec) => dot(sub(at, section[0]), normal);
    for (const corner of [B, C, D]) expect(fromPlane(corner) * fromPlane(A)).toBeLessThan(0);
    for (const [j, line] of plate.lines!.entries()) {
      expect(cube.lines).toContainEqual(expect.objectContaining({ points: line.points, tone: line.tone }));
      expect(line.points).toEqual([section[j], section[(j + 1) % 3]]);
    }
  }
});
