/** Drawing rays must represent the requested angle, including orientation and endpoint cases. */
import { expect, it } from 'vitest';
import { displayName } from '../math/format';
import { parseExact } from '../math/parse';
import { radEq, radMul, radSign, radSub } from '../math/rad';
import { vCross, vDot, vEq, vIsZero, vLenSq, vSub, type V3 } from '../math/vec3';
import { resolveScene } from '../model/resolveScene';
import { computeFigure, slotsToPoints, toSolvePoints } from '../model/figure';
import { LIBRARY, loadLibraryTask } from '../tasks/library';
import { solve } from './solvers';
import { slotIds, type Pt, type TaskKind, type SolveInput } from './types';
const kinds: TaskKind[] = ['angle-lines', 'angle-planes', 'angle-line-plane', 'dihedral-edge'];
const permutations = <T>(xs: T[]): T[][] =>
  xs.length ? xs.flatMap((x, i) => permutations(xs.filter((_, j) => i !== j)).map((t) => [x, ...t])) : [[]];
function oracle(kind: TaskKind, slots: Record<string, Pt[]>) {
  const direction = (points: Pt[]) => vSub(points[1].position, points[0].position);
  const normal = (points: Pt[]) => vCross(direction(points), vSub(points[2].position, points[0].position));
  let a: V3, b: V3;
  if (kind === 'angle-lines') {
    a = direction(slots.l1);
    b = direction(slots.l2);
  } else if (kind === 'angle-planes') {
    a = normal(slots.plane1);
    b = normal(slots.plane2);
  } else if (kind === 'angle-line-plane') {
    a = direction(slots.line);
    b = normal(slots.plane);
  } else {
    const edge = direction(slots.edge);
    a = vCross(edge, vCross(vSub(slots.p1[0].position, slots.edge[0].position), edge));
    b = vCross(edge, vCross(vSub(slots.p2[0].position, slots.edge[0].position), edge));
  }
  const dot = vDot(a, b),
    denominator = radMul(vLenSq(a), vLenSq(b)),
    squared = radMul(dot, dot);
  return {
    numerator: kind === 'angle-line-plane' ? radSub(denominator, squared) : squared,
    denominator,
    sign: kind === 'dihedral-edge' ? radSign(dot) : null,
  };
}
function check(kind: TaskKind, input: SolveInput) {
  const result = solve(kind, { ...input, method: 'coordinate' });
  expect(result.ok, result.ok ? '' : result.error).toBe(true);
  if (!result.ok) throw Error(result.error);
  const expected = oracle(kind, input.slots);
  for (const group of [result.solution.cues, ...result.solution.steps.map((step) => step.cues)])
    for (const cue of group) {
      if (cue.kind !== 'angle') continue;
      const a = vSub(cue.toward1, cue.at),
        b = vSub(cue.toward2, cue.at);
      expect(vIsZero(a) || vIsZero(b)).toBe(false);
      const dot = vDot(a, b);
      if (expected.sign === null) expect(radSign(dot)).toBeGreaterThanOrEqual(0);
      else expect(radSign(dot)).toBe(expected.sign);
      expect(radEq(radMul(radMul(dot, dot), expected.denominator), radMul(expected.numerator, radMul(vLenSq(a), vLenSq(b))))).toBe(true);
    }
  expect(result.solution.cues.some((cue) => cue.kind === 'angle')).toBe(true);
  return result.solution;
}
it('preserves every catalogue angle under all endpoint and plane argument permutations', () => {
  for (const task of LIBRARY.filter((task) => kinds.includes(task.kind))) {
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const scene = loaded.loaded.scene,
      geometry = computeFigure(scene, resolveScene(scene)),
      points = toSolvePoints(geometry),
      slots = slotsToPoints(loaded.loaded.slots, points).slots;
    const keys = Object.keys(slots);
    let variants: Record<string, Pt[]>[] = [{}];
    for (const key of keys)
      variants = variants.flatMap((partial) => permutations(slots[key]).map((order) => ({ ...partial, [key]: order })));
    const baseline = check(task.kind, { slots });
    for (const variant of variants) expect(check(task.kind, { slots: variant }).answerTex).toBe(baseline.answerTex);
  }
});
it('keeps exact ray angles under reflections, axis permutations, radical scales and zero/right-angle boundaries', () => {
  const point = (name: string, x: string, y: string, z: string): Pt => ({
    id: name,
    name,
    position: { x: parseExact(x), y: parseExact(y), z: parseExact(z) },
  });
  for (const scale of ['1/3', '4', '√2'])
    for (const s of ['-1', '1'])
      for (const permutation of permutations(['x', 'y', 'z'] as const)) {
        const transform = (p: Pt): Pt => ({
          ...p,
          position: {
            x: radMul(p.position[permutation[0]], parseExact(scale)),
            y: radMul(p.position[permutation[1]], parseExact(s)),
            z: p.position[permutation[2]],
          },
        });
        const [A, B, C, D, E, F] = [
          point('A', '0', '0', '0'),
          point('B', '1', '0', '0'),
          point('C', '0', '1', '0'),
          point('D', '0', '0', '1'),
          point('E', '-1', '1', '1'),
          point('F', '0', '-1', '1'),
        ].map(transform);
        for (const slots of [
          { l1: [A, B], l2: [A, E] },
          { l1: [A, B], l2: [B, A] },
          { l1: [A, B], l2: [A, C] },
        ])
          check('angle-lines', { slots });
        for (const plane2 of [
          [C, B, A],
          [A, B, D],
          [A, B, F],
        ])
          check('angle-planes', { slots: { plane1: [A, B, C], plane2 } });
        for (const line of [
          [A, D],
          [D, A],
          [A, B],
          [A, F],
          [F, A],
        ])
          check('angle-line-plane', { slots: { line, plane: [A, B, C] } });
        for (const p2 of [D, F, C]) check('dihedral-edge', { slots: { edge: [A, B], p1: [C], p2: [p2] } });
      }
});
it('explains reversed directions by their actual names and retains right/obtuse dihedral meaning', () => {
  for (const id of [
    'school-prism3-diagonal-base-edge',
    'school-box-oblique-plane',
    'school-pyramid4-opposite-lateral-lines',
    'cube-planes-angle',
  ]) {
    const task = LIBRARY.find((t) => t.id === id)!;
    const loaded = loadLibraryTask(task);
    if (!loaded.ok) throw Error(loaded.error);
    const scene = loaded.loaded.scene,
      points = toSolvePoints(computeFigure(scene, resolveScene(scene))),
      solution = check(task.kind, { slots: slotsToPoints(loaded.loaded.slots, points).slots });
    const step = solution.steps.at(-1)!;
    expect(step.note).toContain('противоположн');
    if (task.kind === 'angle-planes') expect(step.cues.some((cue) => cue.kind === 'vector' && cue.label === '−n₂')).toBe(true);
    else {
      const endpoints = slotIds(loaded.loaded.slots.l2);
      expect(step.cues.some((cue) => cue.kind === 'vector' && cue.label === [...endpoints].reverse().map(displayName).join(''))).toBe(true);
    }
  }
});

it('labels the authored planes and witnesses the vectors used to find their normals', () => {
  const point = (name: string, x: number, y: number, z: number): Pt => ({
    id: name,
    name,
    position: { x: parseExact(String(x)), y: parseExact(String(y)), z: parseExact(String(z)) },
  });
  const plane1 = [point('K', 2, 0, 0), point('L', 0, 4, 0), point('M1', 1, 4, 3)];
  const plane2 = [point('P', 1, 1, 3), point('Q', 2, 4, 1), point('R', 5, 4, 1)];
  const solution = check('angle-planes', { slots: { plane1, plane2 } });
  for (const [index, points] of [plane1, plane2].entries()) {
    const [p, ...ends] = points;
    const normal = solution.steps.find(({ id }) => id === 'normal-' + (index + 1))!;
    expect(normal.cues).toContainEqual(expect.objectContaining({ kind: 'plane', label: index === 0 ? 'KLM₁' : 'PQR' }));
    for (const end of ends) {
      const cue = normal.cues.find((cue) => cue.kind === 'vector' && cue.label === displayName(p.name) + displayName(end.name));
      expect(cue?.kind === 'vector' && vEq(cue.from, p.position) && vEq(cue.to, end.position)).toBe(true);
    }
  }
  expect(
    solution.steps
      .at(-1)
      ?.cues.filter((cue) => cue.kind === 'plane')
      .map(({ label }) => label),
  ).toEqual(['KLM₁', 'PQR']);
});
