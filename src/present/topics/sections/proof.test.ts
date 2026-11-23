import { expect, it } from 'vitest';
import { dist, dot, mid, sub } from '../../../geometry/vec';
import { compile, stateAt } from '../../engine/timeline';
import { viewCamera } from '../../stage/diagramGeometry';
import { sectionFrame } from './frame';
import { BASE, BRANCHES, STEPS } from './story';
import { A, B, C, D, CENTRE, CUBE, HEX, P, U } from './model';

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

it('places the construction and proof drawings on their intended sides of the classroom holds', () => {
  let state = BASE;
  for (const step of STEPS) {
    const tl = compile(step.actions, state);
    const holds = tl.holds.map((h) => stateAt(tl, h.at));
    if (step.id === 'projection') {
      expect(tl.questions[0].time).toBe(0);
      expect(holds[0]).toMatchObject({ project: 1, throughP: 1, drops: 0, extension: 0, split: 0, flat: 0 });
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
      expect(holds[1].share * 9).toBe(3);
      expect(frame.rows?.sides).toBe('4');
      for (const view of frame.views) expect(view.points?.some((p) => p.tone === 'blue' && p.at === CUBE[2])).toBe(true);
      expect(sectionFrame(tl.end, step.id).rows?.sides).toBe('5');
    }
    if (step.id === 'maximum') {
      const branch = compile(BRANCHES.contacts.actions, tl.end);
      expect(branch.holds.map((h) => sectionFrame(stateAt(branch, h.at), step.id).rows?.sides ?? null)).toEqual([null, null, '4']);
      expect(branch.holds.map((h) => stateAt(branch, h.at).support)).toEqual([0, 1, 2]);
    }
    if (step.id === 'finish') {
      expect(sectionFrame(tl.end, step.id).rows).toEqual({ cubeCounts: '3, 4, 5, 6', tetraCounts: '3, 4' });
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
